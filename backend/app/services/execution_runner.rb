# Drives one execution on the runtime and persists its trace while it runs.
class ExecutionRunner
  DEADLINE = 1000

  def initialize(runtime: RuntimeClient.new, interval: 0.5)
    @runtime = runtime
    @interval = interval
  end

  def call(execution)
    return unless execution.status == "queued"

    execution.update!(status: "running")
    id = execution.kind == "test" ? @runtime.start_evaluation(payload(execution)) : @runtime.start_run(payload(execution))
    execution.update!(runtime_id: id)
    finish(execution, poll(execution, id))
  rescue RuntimeClient::Error, ArgumentError, KeyError, JSON::ParserError => e
    execution.update!(status: "failed", result: { "error" => e.message })
  end

  private

  def payload(execution)
    project = execution.project
    request = execution.request
    base = { orgId: project.organisation_id, files: request["files"] }
    return base.merge(cases: JSON.parse(request["files"].fetch(UnioPackaging::SUITE_PATH)).fetch("cases")) if execution.kind == "test"

    memory = execution.kind == "playground" ? Memory.recall(project, execution.input) : []
    base.merge(input: execution.input, memory:, approvals: request["approvals"], resume: request["resume"], recording: request["recording"],
      breakpoints: request["breakpoints"], knowledge: knowledge(execution)).compact
  end

  def knowledge(execution)
    project = execution.project
    return unless execution.kind == "playground" && project.knowledge_sources.where(status: "ready").exists?

    { url: "#{ENV.fetch('INTERNAL_URL', 'http://api:8080')}/internal/knowledge/#{project.id}", token: InternalController.token(project.id) }
  end

  def poll(execution, id)
    deadline = Time.current + DEADLINE
    seen = 0
    prior = execution.trace
    loop do
      job = @runtime.job(id)
      if job["trace"].size > seen
        seen = job["trace"].size
        execution.update_columns(trace: prior + job["trace"], updated_at: Time.current)
      end
      return job unless job["status"] == "running"

      if Time.current > deadline
        @runtime.cancel(id)
        raise RuntimeClient::Error, "Execution exceeded the platform deadline."
      end
      sleep @interval
    end
  end

  def finish(execution, job)
    result = job["result"] || {}
    status =
      if execution.kind == "test" then result["passed"] ? "succeeded" : "failed"
      else job["status"]
      end
    execution.update!(status:, result: result.except("trace"))
    remember(execution, result) if execution.kind == "playground"
    ProposalBuilder.call(execution) if execution.kind == "builder" && status == "succeeded"
  end

  def remember(execution, result)
    spec = UnioPackaging.parse_spec(execution.request["files"]) || {}
    days = spec.dig("memory", "retentionDays").to_i.clamp(1, 365)
    return unless spec.dig("memory", "persistent")

    Array(result["memoryWrites"]).first(20).each { |content| Memory.remember(execution.project, "semantic", content.to_s[0, 1000], days) }
    return unless execution.status == "succeeded"

    episode = "On #{Date.current}, asked: #{execution.input.truncate(300)} Answered: #{result['output'].to_s.truncate(500)}"
    Memory.remember(execution.project, "episodic", episode, days)
  rescue RuntimeClient::Error => e
    Rails.logger.warn("Memory was not saved: #{e.message}")
  end
end
