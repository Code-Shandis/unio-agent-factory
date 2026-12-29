module Api
  module V1
    class ProjectsController < BaseController
      def index
        render json: Access.visible(current_user).includes(:owner).order(:name).map { |p| summary(p) }
      end

      def show = render(json: summary(project))

      def create
        name = params.require(:name).to_s
        created = Project.transaction do
          record = current_org.projects.create!(name:, owner: current_user)
          UnioPackaging::Template.files(name:, id: record.id, description: params[:description].presence || "An agent called #{name}.")
            .each { |path, content| record.files.create!(path:, content:) }
          apply_template(record) if params[:templateId].present?
          Version.snapshot!(record, current_user, "Initial version")
          record
        end
        audit("project.created", created.name)
        render json: summary(created), status: :created
      end

      def destroy
        return problem(403, "forbidden", "Only the owner or an administrator can delete a project.") unless
          current_user.role == "admin" || project.owner_id == current_user.id
        return problem(409, "project.released", "A project with published releases cannot be deleted.") if
          project.releases.where(status: "published").exists?

        Project.transaction do
          project.releases.destroy_all
          project.knowledge_sources.destroy_all
          [ project.proposals, project.executions, project.memory_entries, project.all_files, project.branches, project.reviews, project.project_grants ].each { |r| r.delete_all(:delete_all) }
          project.versions.delete_all
          project.delete
        end
        audit("project.deleted", project.name)
        head :no_content
      end

      # POST may overlay unsaved drafts for live validation; nothing is stored.
      def validation
        drafts = params[:files].respond_to?(:to_unsafe_h) ? params[:files].to_unsafe_h.transform_values(&:to_s) : {}
        files = project.file_map(branch).merge(drafts)
        render json: { issues: UnioPackaging::Validator.call(files).map(&:to_h), stage: project.stage, digest: UnioPackaging.digest(files) }
      end

      def export
        files = UnioPackaging::Exporters.call(params.require(:target), project.file_map(branch))
        return render(json: { files: }) if params[:as] == "json"

        send_data UnioPackaging::Exporters.zip(files), filename: "#{project.name}-#{params[:target]}.zip", type: "application/zip"
      rescue ArgumentError => e
        problem(422, "export.invalid", e.message)
      end

      def discover
        server = Array((UnioPackaging.parse_spec(project.file_map) || {})["mcpServers"]).find { |s| s["name"] == params.require(:server) }
        return problem(404, "not_found", "That server is not configured in agent.json.") unless server

        render json: RuntimeClient.new.discover(current_org.id, server)
      end

      def memory
        render json: project.memory_entries.where("expires_at > ?", Time.current).order(:created_at)
          .as_json(only: %i[id content expires_at created_at])
      end

      def clear_memory
        project.memory_entries.delete_all
        audit("memory.cleared", project.name)
        head :no_content
      end

      private

      # A template supplies the files; the identity stays that of the new project.
      def apply_template(record)
        template = Template.where(organisation_id: current_org.id).or(Template.where(visibility: "public")).find(params[:templateId])
        files = template.files.dup
        spec = JSON.parse(files.fetch(UnioPackaging::SPEC_PATH))
        spec["identity"] = spec.fetch("identity").merge("id" => record.id, "name" => record.name, "displayName" => record.name.tr("-", " ").capitalize)
        files[UnioPackaging::SPEC_PATH] = "#{JSON.pretty_generate(spec)}\n"
        record.replace_files!(files)
        template.increment!(:uses)
      end

      def summary(record)
        { id: record.id, name: record.name, owner: record.owner.email, stage: record.stage, role: Access.role(current_user, record), updatedAt: record.updated_at }
      end
    end
  end
end
