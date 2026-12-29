module Api
  module V1
    class VersionsController < BaseController
      def index = render(json: project.versions.includes(:author).order(number: :desc).map(&:summary))

      def show
        version = project.versions.find(params[:id])
        render json: version.summary.merge(files: version.files)
      end

      def create
        render json: Version.snapshot!(project, current_user, params[:message]).summary, status: :created
      end

      # Rollback. The current content is snapshotted first, so it is itself reversible.
      def restore
        version = project.versions.find(params[:id])
        Project.transaction do
          Version.snapshot!(project, current_user, "Before restoring ##{version.number}")
          project.files.where.not(path: version.files.keys).delete_all
          version.files.each do |path, content|
            file = project.files.find_or_initialize_by(path:)
            file.update!(content:)
          end
          Version.snapshot!(project, current_user, "Restored ##{version.number}")
        end
        audit("version.restored", "#{project.name}##{version.number}")
        head :no_content
      end
    end
  end
end
