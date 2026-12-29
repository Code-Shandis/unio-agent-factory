module Api
  module V1
    class ProposalsController < BaseController
      def index = render(json: project.proposals.order(created_at: :desc).limit(20).map(&:summary_json))

      # Starts an AI builder run; the proposal appears when it succeeds.
      def create
        instruction = params.require(:instruction).to_s[0, 20_000]
        current = project.file_map
        execution = project.executions.create!(user: current_user, kind: "builder", digest: UnioPackaging.digest(current),
          input: ProposalBuilder.input_for(project, instruction),
          request: { files: ProposalBuilder.files_for_builder, project_files: current })
        audit("builder.requested", "#{project.name}/#{execution.id}")
        ExecutionJob.perform_later(execution.id)
        render json: execution.summary, status: :accepted
      end

      def apply
        proposal = scoped(Proposal)
        target = proposal.project
        target.with_lock do
          return problem(409, "proposal.state", "This proposal was already handled.") unless proposal.status == "pending"
          return problem(409, "concurrency.conflict", "The project changed since this proposal was made.") unless target.digest == proposal.base_digest

          Version.snapshot!(target, current_user, "Before AI change")
          proposal.file_changes.each do |change|
            file = target.files.find_or_initialize_by(path: change["path"])
            change["after"].nil? ? file.destroy! : file.update!(content: change["after"])
          end
          Version.snapshot!(target, current_user, "AI builder: #{proposal.summary}")
          proposal.update!(status: "applied")
        end
        audit("proposal.applied", proposal.id)
        render json: proposal.summary_json
      end

      def reject
        proposal = scoped(Proposal)
        proposal.update!(status: "rejected") if proposal.status == "pending"
        render json: proposal.summary_json
      end
    end
  end
end
