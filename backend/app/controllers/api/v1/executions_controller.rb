module Api
  module V1
    class ExecutionsController < BaseController
      def index
        render json: project.executions.order(created_at: :desc).limit(100).map(&:summary)
      end

      def show = render(json: scoped(Execution).details)

      def create
        kind = params[:kind].presence || "playground"
        return problem(422, "validation", "kind must be playground or test.") unless %w[playground test].include?(kind)

        files = project.file_map(branch)
        errors = UnioPackaging::Validator.call(files).select { |i| i.severity == "error" }
        return problem(422, "agent.invalid", errors.map(&:message).join(" ")) if errors.any?

        breakpoints = Array(params[:breakpoints]).map(&:to_s).first(20)
        enqueue(project, kind:, input: params[:input].to_s, request: { files:, breakpoints: }.compact_blank, digest: UnioPackaging.digest(files))
      end

      # Human approval: resumes the paused run with the recorded decisions.
      def approve
        execution = scoped(Execution)
        execution.with_lock do
          return problem(409, "execution.state", "This execution is not waiting for you.") unless %w[awaiting_approval paused].include?(execution.status)

          pending = execution.result.fetch("pendingApprovals").map { |a| a["id"] }
          decisions = params.require(:approvals).to_unsafe_h
          unless pending.all? { |id| [true, false].include?(decisions[id]) }
            return problem(422, "validation", "Approve or reject every pending action.")
          end

          request = execution.request.merge("resume" => execution.result["resume"], "breakpoints" => breakpoints_for(execution),
            "approvals" => execution.request.fetch("approvals", {}).merge(decisions.slice(*pending)))
          execution.update!(status: "queued", request:)
        end
        audit("execution.approval", execution.id, approvals: params[:approvals].to_unsafe_h)
        ExecutionJob.perform_later(execution.id)
        render json: execution.summary, status: :accepted
      end

      def pause
        execution = scoped(Execution)
        return problem(409, "execution.state", "Only a running agent can be paused.") unless
          execution.status == "running" && execution.runtime_id && execution.kind == "playground"

        RuntimeClient.new.pause(execution.runtime_id)
        audit("execution.pause", execution.id)
        render json: execution.summary, status: :accepted
      end

      def cancel
        execution = scoped(Execution)
        if execution.status == "running" && execution.runtime_id
          RuntimeClient.new.cancel(execution.runtime_id)
        elsif !Execution::FINISHED.include?(execution.status)
          execution.update!(status: "cancelled")
        end
        render json: execution.summary, status: :accepted
      end

      # Safe replay: recorded model and tool responses; nothing external is called.
      def replay
        source = scoped(Execution)
        return problem(409, "execution.state", "Only finished agent runs can be replayed.") unless
          %w[playground replay].include?(source.kind) && Execution::FINISHED.include?(source.status)

        enqueue(source.project, kind: "replay", input: source.input, digest: source.digest,
          request: { files: source.request["files"], recording: source.trace })
      end

      private

      def breakpoints_for(execution)
        params.key?(:breakpoints) ? Array(params[:breakpoints]).map(&:to_s).first(20) : execution.request.fetch("breakpoints", [])
      end

      def enqueue(target, attributes)
        execution = target.executions.create!(attributes.merge(user: current_user))
        audit("execution.#{execution.kind}", "#{target.name}/#{execution.id}")
        ExecutionJob.perform_later(execution.id)
        render json: execution.summary, status: :accepted
      end
    end
  end
end
