# frozen_string_literal: true

module UnioPackaging
  SCHEMA_VERSION = "unio.agent/v1"
  SPEC_PATH = "agent.json"
  INSTRUCTIONS_PATH = "instructions/system.md"
  SUITE_PATH = "evaluations/evaluation-suite.json"

  PROVIDERS = %w[anthropic openai azure_openai gemini openai_compatible scripted].freeze
  STRATEGIES = %w[single tool_loop plan_execute reflect].freeze
  EFFORTS = %w[low medium high xhigh max].freeze
  BUILTIN_TOOLS = %w[current_time knowledge_search memory_save board_write board_read send_message read_messages].freeze
  CODE_SOURCE = %r{\Atools/[A-Za-z0-9_\-]{1,64}\.js\z}
  CREDENTIAL_REF = /\A(env|vault):[A-Z0-9_]{1,64}\z/
  NAME = /\A[a-z0-9]+(-[a-z0-9]+)*\z/
  TOOL_NAME = /\A[A-Za-z0-9_-]{1,64}\z/
  SEMVER = /\A\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?\z/
  PATH = %r{\A(?!/)(?!.*(\A|/)\.\.?(/|\z))[A-Za-z0-9._\-/]{1,200}\z}

  # Hard platform ceilings. A spec may lower them, never raise them.
  LIMITS = {
    "maxSteps" => [1, 50, 10], "maxTotalTokens" => [1_000, 2_000_000, 200_000],
    "timeoutSeconds" => [5, 900, 120], "maxDelegationDepth" => [0, 3, 1],
    "maxParallelAgents" => [1, 8, 2], "maxAgentRuns" => [1, 32, 8]
  }.freeze

  # Digest of the whole project: identifies exactly what was tested, built and published.
  def self.digest(files)
    Digest::SHA256.hexdigest(files.sort.map { |path, body| "#{path}\0#{Digest::SHA256.hexdigest(body)}\n" }.join)
  end

  def self.parse_spec(files)
    value = JSON.parse(files.fetch(SPEC_PATH))
    value.is_a?(Hash) ? value : nil
  rescue KeyError, JSON::ParserError
    nil
  end
end
