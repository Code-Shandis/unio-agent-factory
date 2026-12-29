module Api
  module V1
    class GitController < BaseController
      before_action { authorise!(project, "admin") if action_name == "update" }

      def show = render(json: project.git)

      def update
        settings = params.permit(:url, :branch, :directory, :credentialRef).to_h.compact_blank
        repository(settings) if settings.any? # validates before saving
        project.update!(git: settings)
        audit("git.configured", project.name)
        head :no_content
      end

      def push
        commit = repository.write(project.file_map, author: current_user.email,
          message: params[:message].to_s[0, 500].presence || "Update #{project.name} from UNIO Agent Factory")
        audit("git.pushed", project.name, commit:)
        render json: { commit: }
      end

      # Remote content lands in a new branch, to be reviewed and merged like any other change.
      def pull
        files = repository.read
        return problem(422, "git.empty", "The remote directory has no agent.json.") unless files.key?(UnioPackaging::SPEC_PATH)

        name = "git-#{Time.current.utc.strftime('%Y%m%d-%H%M%S')}"
        Project.transaction do
          project.branches.create!(name:, created_by: current_user, base_files: project.file_map)
          files.each { |path, content| project.all_files.create!(branch: name, path:, content:) }
        end
        audit("git.pulled", "#{project.name}:#{name}")
        render json: { branch: name }, status: :created
      end

      private

      def repository(settings = project.git)
        raise ArgumentError, "Set a repository URL first." if settings["url"].blank?

        GitRepository.new(current_org.id, url: settings["url"], branch: settings["branch"],
          credential_ref: settings["credentialRef"], directory: settings["directory"])
      end
    end
  end
end
