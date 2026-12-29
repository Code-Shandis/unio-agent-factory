module Api
  module V1
    # Who may see and change one project, and whether releases need a review.
    class GrantsController < BaseController
      before_action(only: %i[update create destroy]) { authorise!(project, "admin") }

      def index
        grants = project.project_grants.includes(:user, :team).map do |g|
          { id: g.id, role: g.role, user: g.user&.email, team: g.team&.name }
        end
        render json: { visibility: project.visibility, requireReview: project.require_review, role: Access.role(current_user, project), grants: }
      end

      def update
        visibility = params[:visibility].presence || project.visibility
        return problem(422, "validation", "visibility must be organisation or restricted.") unless %w[organisation restricted].include?(visibility)

        review = params.key?(:requireReview) ? params[:requireReview] == true : project.require_review
        project.update!(visibility:, require_review: review)
        audit("project.access", project.name, visibility:, requireReview: review)
        head :no_content
      end

      def create
        subject = if params[:email].present?
          { user: current_org.users.find_by!(email: params[:email].to_s.downcase) }
        else
          { team: current_org.teams.find_by!(name: params.require(:team)) }
        end
        grant = project.project_grants.find_or_initialize_by(subject)
        grant.update!(role: params.require(:role))
        audit("project.grant", project.name, role: grant.role)
        head :no_content
      end

      def destroy
        project.project_grants.find(params[:id]).destroy!
        audit("project.grant_removed", project.name)
        head :no_content
      end
    end
  end
end
