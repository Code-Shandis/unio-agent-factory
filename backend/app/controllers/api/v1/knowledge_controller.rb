module Api
  module V1
    class KnowledgeController < BaseController
      MAX_UPLOAD = 8_000_000

      def index = render(json: project.knowledge_sources.order(:name).map(&:summary))

      def create
        kind = params.require(:kind)
        config = params.require(:config).permit(:url, :branch, :directory, :credentialRef, :query, :content).to_h
        return problem(422, "validation", "Upload is larger than 8 MB.") if config["content"].to_s.bytesize > MAX_UPLOAD
        # Reading a database is as sensitive as holding its password.
        authorise!(project, "admin") if kind == "database"

        source = project.knowledge_sources.create!(name: params.require(:name), kind:, config:)
        audit("knowledge.added", "#{project.name}/#{source.name}", kind:)
        IngestJob.perform_later(source.id)
        render json: source.summary, status: :accepted
      end

      def refresh
        source = project.knowledge_sources.find(params[:id_source])
        authorise!(project, "admin") if source.kind == "database"
        source.update!(status: "queued")
        IngestJob.perform_later(source.id)
        render json: source.summary, status: :accepted
      end

      def destroy
        source = project.knowledge_sources.find(params[:id_source])
        source.destroy!
        audit("knowledge.removed", "#{project.name}/#{source.name}")
        head :no_content
      end
    end
  end
end
