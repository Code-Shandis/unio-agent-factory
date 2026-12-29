# The AI builder is itself an agent run on the runtime. Its output is a *proposal*: reviewed, then applied.
module ProposalBuilder
  OUTPUT_SCHEMA = {
    type: "object", additionalProperties: false, required: %w[summary files deletions],
    properties: {
      summary: { type: "string" },
      files: { type: "array", items: { type: "object", additionalProperties: false, required: %w[path content],
                                        properties: { path: { type: "string" }, content: { type: "string" } } } },
      deletions: { type: "array", items: { type: "string" } }
    }
  }.freeze

  module_function

  def files_for_builder
    spec = {
      identity: { name: "agent-builder", description: "Builds agents", version: "1.0.0" },
      intelligence: { provider: ENV.fetch("BUILDER_PROVIDER", "anthropic"), model: ENV.fetch("BUILDER_MODEL", "claude-opus-5-6"),
                      effort: "high", maxOutputTokens: 32_000, outputFormat: "json" },
      outputSchema: OUTPUT_SCHEMA,
      limits: { maxSteps: 2, timeoutSeconds: 600, maxTotalTokens: 500_000 }
    }
    files = { "agent.json" => JSON.generate(spec), "instructions/system.md" => File.read(Rails.root.join("app/prompts/builder.md")) }
    # Only used when BUILDER_PROVIDER=scripted (tests).
    files["tests/script.json"] = ENV["BUILDER_SCRIPT"] if ENV["BUILDER_SCRIPT"]
    files
  end

  def input_for(project, instruction)
    "<current_files>\n#{JSON.generate(project.file_map)}\n</current_files>\n\n<request>\n#{instruction}\n</request>"
  end

  def call(execution)
    project = execution.project
    output = JSON.parse(execution.result.fetch("output"))
    current = execution.request["project_files"]
    proposed = current.dup
    changes = []
    Array(output["files"]).each do |file|
      path, content = file.values_at("path", "content")
      raise ArgumentError, "Builder proposed an unsafe path." unless path.to_s.match?(UnioPackaging::PATH)
      next if current[path] == content

      changes << { path:, before: current[path], after: content }
      proposed[path] = content
    end
    Array(output["deletions"]).each do |path|
      next unless current.key?(path) && path != UnioPackaging::SPEC_PATH

      changes << { path:, before: current[path], after: nil }
      proposed.delete(path)
    end
    project.proposals.create!(execution:, base_digest: UnioPackaging.digest(current), summary: output["summary"].to_s,
      file_changes: changes, issues: UnioPackaging::Validator.call(proposed).map(&:to_h))
  end
end
