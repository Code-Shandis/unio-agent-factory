module Api
  module V1
    class ReleasesController < BaseController
      before_action :require_admin, only: %i[approve publish deploy]
      before_action :require_linked_organisation, only: %i[deploy sync]

      def index = render(json: project.releases.includes(:version, :requested_by, :approved_by).order(created_at: :desc).map(&:summary))

      def create
        release = ReleaseService.build(project, current_user)
        audit("release.built", "#{project.name}@#{release.agent_version}", checksum: release.checksum)
        render json: release.summary, status: :created
      end

      def package
        release = scoped(Release)
        send_data release.package, filename: "#{release.project.name}-#{release.agent_version}.zip", type: "application/zip"
      end

      def approve
        release = scoped(Release)
        release.with_lock { ReleaseService.approve(release, current_user) }
        audit("release.approved", release.id)
        render json: release.summary
      end

      def publish
        release = scoped(Release)
        release.with_lock do
          return problem(409, "release.state", "Approve the release first.") unless release.status == "approved"

          release.update!(status: "publishing", message: nil)
        end
        audit("release.publish_requested", release.id)
        PublishJob.perform_later(release.id, request.request_id)
        render json: release.summary, status: :accepted
      end

      def deploy
        release = scoped(Release)
        return problem(409, "release.state", "Publish the release first.") unless release.status == "published"

        result = UnioMcp.client.request_deployment(release.remote.fetch("id"), environment: params.require(:environment),
          idempotency_key: "#{release.id}:#{params[:environment]}")
        audit("release.deploy_requested", release.id, environment: params[:environment])
        render json: result, status: :accepted
      end

      def sync
        release = scoped(Release)
        release.update!(remote: UnioMcp.client.status(release.remote.fetch("id"))) if release.status == "published"
        render json: release.summary
      end

      private

      def require_linked_organisation
        problem(403, "unio_mcp.not_linked", "This organisation is not linked to UNIO MCP.") unless UnioMcp.linked?(current_org.id)
      end
    end
  end
end
