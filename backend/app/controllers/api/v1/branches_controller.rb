module Api
  module V1
    class BranchesController < BaseController
      def index
        render json: project.branches.includes(:created_by).order(:name).map { |b| { name: b.name, createdBy: b.created_by.email, createdAt: b.created_at } }
      end

      def create
        files = project.file_map
        record = Project.transaction do
          created = project.branches.create!(name: params.require(:name), created_by: current_user, base_files: files)
          files.each { |path, content| project.all_files.create!(branch: created.name, path:, content:) }
          created
        end
        audit("branch.created", "#{project.name}:#{record.name}")
        render json: { name: record.name }, status: :created
      end

      # Merges a branch into main. Conflicts are returned until each has a resolution of "ours" or "theirs".
      def merge
        record = project.branches.find_by!(name: params.require(:id))
        resolutions = params[:resolutions].respond_to?(:to_unsafe_h) ? params[:resolutions].to_unsafe_h : {}
        project.with_lock do
          merged, conflicts = Merge.call(base: record.base_files, ours: project.file_map, theirs: project.file_map(record.name), resolutions:)
          if conflicts.any?
            return render status: :conflict, json: { code: "merge.conflict", title: "Choose a side for each conflicting file.", status: 409, conflicts: }
          end

          Version.snapshot!(project, current_user, "Before merging #{record.name}")
          project.replace_files!(merged)
          Version.snapshot!(project, current_user, "Merge branch #{record.name}")
          remove(record)
        end
        audit("branch.merged", "#{project.name}:#{record.name}")
        head :no_content
      end

      def destroy
        record = project.branches.find_by!(name: params.require(:id))
        Project.transaction { remove(record) }
        audit("branch.deleted", "#{project.name}:#{record.name}")
        head :no_content
      end

      private

      def remove(record)
        project.all_files.where(branch: record.name).delete_all
        record.destroy!
      end
    end
  end
end
