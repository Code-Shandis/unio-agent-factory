module Api
  module V1
    # Shared templates within an organisation, and a marketplace of the public ones.
    class TemplatesController < BaseController
      def index
        scope = Template.where(organisation_id: current_org.id).or(Template.where(visibility: "public"))
        render json: scope.includes(:organisation).order(uses: :desc, name: :asc).limit(200)
          .map { |t| t.summary.merge(own: t.organisation_id == current_org.id) }
      end

      def show
        template = visible.find(params[:id])
        render json: template.summary.merge(files: template.files)
      end

      def create
        source = authorise!(Access.visible(current_user).find(params.require(:projectId)), "developer")
        visibility = params[:visibility].presence || "organisation"
        return problem(403, "forbidden", "Only an administrator can publish outside the organisation.") if visibility == "public" && current_user.role != "admin"

        files = source.file_map
        errors = UnioPackaging::Validator.call(files).select { |i| i.severity == "error" }
        return problem(422, "agent.invalid", errors.map(&:message).join(" ")) if errors.any?

        template = current_org.templates.create!(author: current_user, name: params.require(:name), files:, visibility:,
          description: params[:description].to_s, category: params[:category].presence || "general")
        audit("template.published", template.name, visibility:)
        render json: template.summary, status: :created
      end

      def destroy
        template = current_org.templates.find(params[:id])
        return problem(403, "forbidden", "Only the author or an administrator can remove a template.") unless
          current_user.role == "admin" || template.author_id == current_user.id

        template.destroy!
        audit("template.removed", template.name)
        head :no_content
      end

      private

      def visible = Template.where(organisation_id: current_org.id).or(Template.where(visibility: "public"))
    end
  end
end
