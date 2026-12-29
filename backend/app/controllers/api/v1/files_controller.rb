module Api
  module V1
    # Real project files with optimistic locking: a write must name the revision it was based on.
    class FilesController < BaseController
      def index
        render json: files.order(:path).map { |f| file_json(f) }
      end

      def update
        file = files.find_or_initialize_by(path: params.require(:path))
        if file.persisted? && params[:revision].to_s != file.lock_version.to_s
          return problem(409, "concurrency.conflict", "This file changed since you opened it. Reload before saving.")
        end
        return problem(422, "files.limit", "A project holds at most 200 files.") if file.new_record? && files.count >= 200

        file.content = params[:content].to_s
        file.save!
        project.touch
        audit("file.saved", "#{project.name}/#{file.path}")
        render json: file_json(file)
      end

      def destroy
        file = files.find_by!(path: params.require(:path))
        return problem(422, "files.required", "agent.json cannot be deleted.") if file.path == UnioPackaging::SPEC_PATH
        return problem(409, "concurrency.conflict", "This file changed since you opened it.") if params[:revision].to_s != file.lock_version.to_s

        file.destroy!
        audit("file.deleted", "#{project.name}/#{file.path}")
        head :no_content
      end

      private

      def files = project.all_files.where(branch:)

      def file_json(file) = { path: file.path, content: file.content, revision: file.lock_version }
    end
  end
end
