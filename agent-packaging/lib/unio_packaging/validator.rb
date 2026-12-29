# frozen_string_literal: true

module UnioPackaging
  Issue = Struct.new(:severity, :code, :path, :message) do
    def to_h = { "severity" => severity, "code" => code, "path" => path, "message" => message }
  end

  # Structural, referential and safety validation of a project's files. Treats every input as untrusted.
  class Validator
    SECRET_PATTERNS = {
      "private key" => /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
      "Anthropic key" => /\bsk-ant-[A-Za-z0-9_-]{20,}/,
      "OpenAI-style key" => /\bsk-(proj-)?[A-Za-z0-9]{32,}/,
      "AWS access key" => /\bAKIA[0-9A-Z]{16}\b/,
      "GitHub token" => /\bgh[pousr]_[A-Za-z0-9]{36,}/,
      "Google API key" => /\bAIza[0-9A-Za-z_-]{35}\b/
    }.freeze

    def self.call(files) = new(files).call

    def initialize(files)
      @files = files
      @issues = []
    end

    def call
      check_paths
      scan_secrets
      spec = UnioPackaging.parse_spec(@files)
      if spec.nil?
        error "spec.unreadable", SPEC_PATH, "agent.json is missing or is not a JSON object."
      else
        check_spec(spec)
      end
      check_suite
      @issues
    end

    private

    def error(code, path, message) = @issues << Issue.new("error", code, path, message)
    def warn_(code, path, message) = @issues << Issue.new("warning", code, path, message)

    def hash_at(value, path)
      return value if value.is_a?(Hash)

      error "spec.type", path, "#{path} must be an object."
      {}
    end

    def list_at(value, path)
      return [] if value.nil?
      return value if value.is_a?(Array) && value.all? { |v| v.is_a?(Hash) }

      error "spec.type", path, "#{path} must be a list of objects."
      []
    end

    def check_paths
      @files.each_key { |path| error "file.path", path, "Unsafe file path." unless path.match?(PATH) }
    end

    def scan_secrets
      @files.each do |path, body|
        SECRET_PATTERNS.each do |label, pattern|
          error "security.secret", path, "Possible #{label} committed to the project." if body.match?(pattern)
        end
      end
    end

    def check_spec(spec)
      error "spec.version", "schemaVersion", "schemaVersion must be #{SCHEMA_VERSION}." unless spec["schemaVersion"] == SCHEMA_VERSION
      check_identity(hash_at(spec["identity"], "identity"))
      check_intelligence(hash_at(spec["intelligence"], "intelligence"), "intelligence")
      check_limits(hash_at(spec.fetch("limits", {}), "limits"))
      if @files[INSTRUCTIONS_PATH].to_s.strip.empty?
        error "instructions.missing", INSTRUCTIONS_PATH, "System instructions are required."
      end
      servers = check_servers(list_at(spec["mcpServers"], "mcpServers"))
      tools = check_tools(list_at(spec["tools"], "tools"), servers)
      check_skills(spec["skills"])
      check_knowledge(list_at(spec["knowledge"], "knowledge"), tools)
      team = check_team(list_at(spec["team"], "team"), spec, tools)
      check_workflow(spec["workflow"], team)
      %w[inputSchema outputSchema].each { |k| hash_at(spec[k], k) if spec.key?(k) }
      memory = hash_at(spec.fetch("memory", {}), "memory")
      if tools.include?("memory_save") && memory["persistent"] != true
        error "memory.disabled", "memory.persistent", "memory_save requires persistent memory."
      end
    end

    def check_identity(identity)
      error "identity.name", "identity.name", "Name must be lowercase words joined by hyphens (max 64)." unless
        identity["name"].to_s.match?(NAME) && identity["name"].to_s.length <= 64
      error "identity.version", "identity.version", "Version must be semantic, e.g. 1.0.0." unless identity["version"].to_s.match?(SEMVER)
      description = identity["description"].to_s.strip
      error "identity.description", "identity.description", "Description is required (max 1024)." if description.empty? || description.length > 1024
      warn_ "identity.purpose", "identity.purpose", "State the agent's purpose." if identity["purpose"].to_s.strip.empty?
    end

    def check_intelligence(config, path)
      error "model.provider", "#{path}.provider", "Provider must be one of #{PROVIDERS.join(', ')}." unless PROVIDERS.include?(config["provider"])
      error "model.id", "#{path}.model", "A model identifier is required." if config["model"].to_s.strip.empty?
      error "model.effort", "#{path}.effort", "effort must be one of #{EFFORTS.join(', ')}." if config.key?("effort") && !EFFORTS.include?(config["effort"])
      error "model.strategy", "#{path}.strategy", "strategy must be one of #{STRATEGIES.join(', ')}." if config.key?("strategy") && !STRATEGIES.include?(config["strategy"])
      threshold = config["summarizeAfterTokens"]
      error "model.summarize", "#{path}.summarizeAfterTokens", "summarizeAfterTokens must be an integer of at least 1000." if threshold && !(threshold.is_a?(Integer) && threshold >= 1000)
      if config["provider"] == "anthropic" && config.key?("temperature")
        error "model.temperature", "#{path}.temperature", "Current Claude models reject temperature; remove it and use effort."
      end
      warn_ "model.scripted", "#{path}.provider", "The scripted provider is for tests only and cannot be published." if config["provider"] == "scripted"
    end

    def check_limits(limits)
      limits.each do |key, value|
        next error("limits.cost", "limits.#{key}", "maxCostUsd must be a positive number.") if key == "maxCostUsd" && !(value.is_a?(Numeric) && value.positive?)
        next if key == "maxCostUsd"

        min, max, = LIMITS[key]
        next error("limits.unknown", "limits.#{key}", "Unknown limit.") unless min

        error "limits.range", "limits.#{key}", "#{key} must be an integer between #{min} and #{max}." unless value.is_a?(Integer) && value.between?(min, max)
      end
    end

    def unique(names, path)
      names.tally.each { |name, count| error "spec.duplicate", path, "Duplicate name '#{name}'." if count > 1 }
    end

    def check_servers(servers)
      unique(servers.map { |s| s["name"].to_s }, "mcpServers")
      servers.each do |server|
        path = "mcpServers.#{server['name']}"
        error "mcp.name", path, "Server names are lowercase words joined by hyphens." unless server["name"].to_s.match?(NAME)
        case server["transport"]
        when nil, "http"
          error "mcp.url", path, "HTTP servers need an http(s) URL." unless server["url"].to_s.match?(%r{\Ahttps?://[^\s@]+\z})
        when "stdio"
          error "mcp.command", path, "command names a server the runtime operator has allowed." unless server["command"].to_s.match?(NAME)
        else
          error "mcp.transport", path, "transport must be http or stdio."
        end
        ref = server["credentialRef"]
        error "mcp.credential", path, "credentialRef must be env:NAME or vault:NAME (a reference, never the secret)." if ref && !ref.to_s.match?(CREDENTIAL_REF)
      end
      servers.map { |s| s["name"].to_s }
    end

    def check_tools(tools, servers)
      names = tools.map { |t| t["name"].to_s }
      unique(names, "tools")
      tools.each do |tool|
        path = "tools.#{tool['name']}"
        error "tool.name", path, "Invalid tool name." unless tool["name"].to_s.match?(TOOL_NAME)
        case tool["kind"]
        when "builtin"
          error "tool.builtin", path, "Unknown built-in tool. Available: #{BUILTIN_TOOLS.join(', ')}." unless BUILTIN_TOOLS.include?(tool["name"])
        when "mcp"
          error "tool.server", path, "Tool references unknown MCP server '#{tool['server']}'." unless servers.include?(tool["server"])
        when "code"
          source = tool["source"].to_s
          error "tool.source", path, "Code tools need a source file such as tools/name.js." unless source.match?(CODE_SOURCE) && @files.key?(source)
          error "tool.schema", path, "Code tools need an inputSchema object and a description." unless tool["inputSchema"].is_a?(Hash) && !tool["description"].to_s.strip.empty?
        else
          error "tool.kind", path, "kind must be builtin, mcp or code."
        end
        error "tool.approval", path, "approval must be never or always." unless [nil, "never", "always"].include?(tool["approval"])
        timeout = tool["timeoutSeconds"]
        error "tool.timeout", path, "timeoutSeconds must be 1-300." if timeout && !(timeout.is_a?(Integer) && timeout.between?(1, 300))
        retries = tool["retries"]
        error "tool.retries", path, "retries must be 0-5." if retries && !(retries.is_a?(Integer) && retries.between?(0, 5))
      end
      names
    end

    def check_skills(skills)
      return if skills.nil?
      return error("spec.type", "skills", "skills must be a list of names.") unless skills.is_a?(Array) && skills.all?(String)

      skills.each do |name|
        path = "skills/#{name}/SKILL.md"
        next error("skill.name", path, "Invalid skill name.") unless name.match?(NAME) && name.length <= 64

        body = @files[path]
        next error("skill.missing", path, "Skill '#{name}' has no SKILL.md.") unless body

        meta = frontmatter(body)
        error "skill.frontmatter", path, "Frontmatter needs name (matching the folder) and description (max 1024)." unless
          meta && meta["name"] == name && !meta["description"].to_s.strip.empty? && meta["description"].to_s.length <= 1024
      end
    end

    def frontmatter(body)
      match = body.match(/\A---\r?\n(.*?)\r?\n---\r?\n/m)
      value = match && YAML.safe_load(match[1])
      value.is_a?(Hash) ? value : nil
    rescue Psych::Exception
      nil
    end

    def check_knowledge(sources, tools)
      sources.each do |source|
        path = source["path"].to_s
        error "knowledge.missing", "knowledge.#{source['name']}", "Knowledge file '#{path}' does not exist." unless path.start_with?("knowledge/") && @files.key?(path)
      end
      warn_ "knowledge.unused", "knowledge", "Knowledge is configured but knowledge_search is not assigned." if sources.any? && !tools.include?("knowledge_search")
    end

    def check_team(team, spec, tools)
      names = team.map { |m| m["name"].to_s }
      unique(names, "team")
      root = spec.dig("identity", "name").to_s
      team.each do |member|
        path = "team.#{member['name']}"
        error "team.name", path, "Member names are lowercase words joined by hyphens and differ from the root agent." unless member["name"].to_s.match?(NAME) && member["name"] != root
        error "team.instructions", path, "Each member needs a description and instructions." if member["description"].to_s.strip.empty? || member["instructions"].to_s.strip.empty?
        check_intelligence(hash_at(member["intelligence"], "#{path}.intelligence"), "#{path}.intelligence") if member.key?("intelligence")
        Array(member["tools"]).each { |t| error "team.tool", path, "Unknown tool '#{t}'." unless tools.include?(t) }
      end
      graph = team.to_h { |m| [m["name"].to_s, Array(m["delegatesTo"])] }
      graph.each { |from, targets| targets.each { |to| error "team.delegate", "team.#{from}", "Delegates to unknown member '#{to}'." unless graph.key?(to) } }
      error "team.cycle", "team", "Delegation between members forms a cycle." if cycle?(graph)
      warn_ "team.depth", "limits.maxDelegationDepth", "A team is defined but delegation depth is 0." if team.any? && spec.dig("limits", "maxDelegationDepth") == 0
      names
    end

    def check_workflow(workflow, team)
      return if workflow.nil?

      steps = list_at(hash_at(workflow, "workflow")["steps"], "workflow.steps")
      ids = steps.map { |s| s["id"].to_s }
      unique(ids, "workflow.steps")
      steps.each do |step|
        path = "workflow.#{step['id']}"
        error "workflow.id", path, "Step ids are lowercase words joined by hyphens." unless step["id"].to_s.match?(NAME)
        error "workflow.agent", path, "Unknown team member '#{step['agent']}'." unless team.include?(step["agent"])
        Array(step["dependsOn"]).each { |d| error "workflow.dependency", path, "Unknown step '#{d}'." unless ids.include?(d) }
        condition = step["when"]
        if condition && !(condition.is_a?(Hash) && Array(step["dependsOn"]).include?(condition["step"]) && condition["contains"].is_a?(String))
          error "workflow.condition", path, "when needs a 'step' listed in dependsOn and a 'contains' string."
        end
      end
      error "workflow.cycle", "workflow", "Workflow steps form a cycle." if cycle?(steps.to_h { |s| [s["id"].to_s, Array(s["dependsOn"])] })
    end

    def cycle?(graph)
      state = {}
      visit = lambda do |node|
        return state[node] == :open if state.key?(node)

        state[node] = :open
        found = Array(graph[node]).any? { |n| graph.key?(n) && visit.call(n) }
        state[node] = :done
        found
      end
      graph.keys.any? { |node| visit.call(node) }
    end

    def check_suite
      body = @files[SUITE_PATH]
      return warn_("tests.missing", SUITE_PATH, "No evaluation suite; the agent cannot be published.") unless body

      cases = JSON.parse(body)["cases"]
      ok = cases.is_a?(Array) && cases.any? && cases.all? { |c| c.is_a?(Hash) && c["name"] && (c.key?("input") || c["dataset"]) && c["assertions"].is_a?(Array) && c["assertions"].any? }
      return error("tests.shape", SUITE_PATH, "Suite needs a non-empty 'cases' list with name, input (or dataset) and assertions.") unless ok

      cases.filter_map { |c| c["dataset"] }.each { |path| check_dataset(path.to_s) }
    rescue JSON::ParserError, TypeError, NoMethodError
      error "tests.shape", SUITE_PATH, "Suite is not valid JSON."
    end

    def check_dataset(path)
      rows = @files[path].to_s.lines.reject { |l| l.strip.empty? }
      valid = rows.any? && rows.all? { |l| JSON.parse(l).key?("input") }
      error "tests.dataset", path, "A dataset is one JSON object with an input per line." unless valid
    rescue JSON::ParserError, NoMethodError
      error "tests.dataset", path, "A dataset is one JSON object with an input per line."
    end
  end
end
