module Api
  module V1
    # Tenant comes only from the authenticated user; every lookup is scoped through their organisation and,
    # for project resources, through their role in that project.
    class BaseController < ActionController::API
      rate_limit to: 600, within: 1.minute, store: ActiveSupport::Cache::MemoryStore.new
      before_action :authenticate
      before_action :require_write

      rescue_from(ActiveRecord::RecordNotFound) { problem(404, "not_found", "Not found.") }
      rescue_from(ActiveRecord::RecordInvalid) { |e| problem(422, "validation", e.record.errors.full_messages.to_sentence) }
      rescue_from(ActiveRecord::RecordNotUnique) { problem(409, "conflict.duplicate", "That already exists.") }
      rescue_from(ActiveRecord::StaleObjectError) { problem(409, "concurrency.conflict", "Someone else changed this. Reload and retry.") }
      rescue_from(ActionController::ParameterMissing) { |e| problem(400, "request.malformed", e.message) }
      rescue_from(Access::Forbidden) { problem(403, "forbidden", "Your role on this project does not allow that.") }
      rescue_from(ReleaseService::Blocked) { |e| problem(422, "release.blocked", e.message) }
      rescue_from(RuntimeClient::Error) { |e| problem(502, "runtime.unavailable", e.message) }
      rescue_from(UnioMcpAdapter::Error) { |e| problem(502, "unio_mcp.error", e.message) }
      rescue_from(GitRepository::Error, ArgumentError) { |e| problem(422, "validation", e.message) }

      # Controllers whose actions always concern one project; their role check happens at the lookup.
      PROJECT_SCOPED = %w[executions releases proposals reviews].freeze

      private

      attr_reader :current_user

      def current_org = current_user.organisation

      def authenticate
        @current_user = Sessions.authenticate(request.authorization.to_s[/\ABearer (.+)\z/i, 1])
        problem(401, "unauthorized", "Sign in first.") unless @current_user
      end

      def reading? = request.get? || action_name == "validation"

      def require_write
        return if performed? || reading? || current_user.role != "viewer"
        return if params[:project_id] || (params[:id] && (request.path.start_with?("/api/v1/projects/") || PROJECT_SCOPED.include?(controller_name)))

        problem(403, "forbidden", "Your role is read-only.")
      end

      def require_admin
        problem(403, "forbidden", "Administrator role required.") unless current_user.role == "admin"
      end

      def authorise!(target, needed = reading? ? "viewer" : "developer")
        raise Access::Forbidden unless Access::RANK.fetch(Access.role(current_user, target)) >= Access::RANK.fetch(needed)

        target
      end

      def project
        @project ||= authorise!(Access.visible(current_user).find(params[:project_id] || params[:id]))
      end

      def scoped(model)
        record = model.where(project_id: Access.visible(current_user).select(:id)).find(params[:id])
        authorise!(record.project)
        record
      end

      def branch
        name = params[:branch].presence || "main"
        raise ActiveRecord::RecordNotFound unless name == "main" || project.branches.exists?(name:)

        name
      end

      def audit(action, subject = nil, details = {})
        current_org.audit_events.create!(user_id: current_user.id, action:, subject: subject.to_s, details:)
      end

      def problem(status, code, title)
        render status:, content_type: "application/problem+json",
          json: { type: "https://unio.dev/problems/#{code}", title:, status:, code:, correlationId: request.request_id }
      end
    end
  end
end
