# frozen_string_literal: true

module UnioPackaging
  # Generates target-specific files from a *validated* canonical project. The canonical spec is never modified.
  module Exporters
    TARGETS = %w[unio portable vscode vscode-plugin].freeze
    PLUGIN_SCHEMA = "https://agent-plugins.org/schemas/1.0.0/plugin.schema.json"

    module_function

    def call(target, files)
      errors = Validator.call(files).select { |i| i.severity == "error" }
      raise ArgumentError, "Project is invalid: #{errors.map(&:message).join(' ')}" if errors.any?

      spec = UnioPackaging.parse_spec(files)
      case target
      when "vscode" then vscode(spec, files)
      when "vscode-plugin" then plugin(spec, files)
      when "portable" then with_manifest(spec, files, "portable", files.reject { |p, _| p == "manifest.json" })
      when "unio" then with_manifest(spec, files, "unio-mcp", files.reject { |p, _| p == "manifest.json" })
      else raise ArgumentError, "Unknown target '#{target}'."
      end
    end

    # Deterministic zip: same input, same bytes, so checksums are reproducible.
    def zip(files)
      Zip.write_zip64_support = false if Zip.respond_to?(:write_zip64_support=)
      stamp = Zip::DOSTime.utc(2000, 1, 1)
      buffer = Zip::OutputStream.write_buffer do |out|
        files.sort.each do |path, body|
          entry = Zip::Entry.new("-", path)
          entry.time = stamp
          out.put_next_entry(entry)
          out.write(body)
        end
      end
      buffer.string
    end

    def with_manifest(spec, _source, target, files)
      identity = spec.fetch("identity")
      manifest = {
        "contract" => "unio.agent-package/v1", "target" => target,
        "agent" => identity.slice("id", "name", "displayName", "description", "version", "category", "tags"),
        "specification" => SCHEMA_VERSION, "entry" => SPEC_PATH,
        "requires" => {
          "mcpServers" => Array(spec["mcpServers"]).map { |s| s.slice("name", "url", "transport", "command") },
          "secrets" => Array(spec["mcpServers"]).filter_map { |s| s["credentialRef"] },
          "modelProvider" => spec.dig("intelligence", "provider"), "model" => spec.dig("intelligence", "model")
        },
        "files" => files.sort.map { |path, body| { "path" => path, "sha256" => Digest::SHA256.hexdigest(body), "bytes" => body.bytesize } },
        "contentDigest" => UnioPackaging.digest(files)
      }
      files.merge("manifest.json" => "#{JSON.pretty_generate(manifest)}\n")
    end

    def vscode(spec, files)
      out = {}
      agent_files(spec, files).each { |name, body| out[".github/agents/#{name}.agent.md"] = body }
      Array(spec["skills"]).each { |skill| copy_tree(files, "skills/#{skill}/", ".github/skills/#{skill}/", out) }
      servers = mcp_servers(spec)
      out[".mcp.json"] = json("mcpServers" => servers) if servers.any?
      out
    end

    def plugin(spec, files)
      identity = spec.fetch("identity")
      out = {
        "plugin.json" => json({
          "$schema" => PLUGIN_SCHEMA, "name" => identity["name"], "version" => identity["version"],
          "description" => identity["description"], "keywords" => Array(identity["tags"])
        }),
        "README.md" => readme(spec)
      }
      agent_files(spec, files).each { |name, body| out["com.github.copilot/agents/#{name}.agent.md"] = body }
      Array(spec["skills"]).each { |skill| copy_tree(files, "skills/#{skill}/", "skills/#{skill}/", out) }
      servers = mcp_servers(spec)
      out["mcp.json"] = json("mcpServers" => servers) if servers.any?
      out
    end

    def copy_tree(files, from, to, out)
      files.each { |path, body| out[to + path.delete_prefix(from)] = body if path.start_with?(from) }
    end

    # No secrets are exported: authentication is left to the client (OAuth / prompted inputs).
    def mcp_servers(spec)
      # STDIO servers name a command on the UNIO runtime, which means nothing on another machine.
      Array(spec["mcpServers"]).reject { |s| s["transport"] == "stdio" }.to_h { |s| [s["name"], { "type" => "http", "url" => s["url"] }] }
    end

    def agent_files(spec, files)
      identity = spec.fetch("identity")
      team = Array(spec["team"])
      root = {
        "name" => identity["name"], "description" => identity["description"],
        "argument-hint" => identity["argumentHint"],
        "tools" => tool_refs(spec, Array(spec["tools"]).map { |t| t["name"] }, team.any?),
        "agents" => (team.map { |m| m["name"] } if team.any?),
        "handoffs" => (team.map { |m| { "label" => "Hand off to #{m['name']}", "agent" => m["name"], "prompt" => "Continue this task as #{m['name']}.", "send" => false } } if team.any?)
      }
      body = files.fetch(INSTRUCTIONS_PATH).strip
      body += approval_note(spec)
      out = { identity["name"] => agent_md(root, body) }
      team.each do |member|
        delegates = Array(member["delegatesTo"])
        head = {
          "name" => member["name"], "description" => member["description"],
          "tools" => tool_refs(spec, Array(member["tools"]), delegates.any?),
          "agents" => (delegates if delegates.any?), "user-invocable" => false
        }
        out[member["name"]] = agent_md(head, member["instructions"].strip)
      end
      out
    end

    # VS Code tool references: built-in aliases, or <mcp server>/<tool>.
    def tool_refs(spec, names, delegates)
      by_name = Array(spec["tools"]).to_h { |t| [t["name"], t] }
      refs = names.filter_map do |name|
        tool = by_name[name]
        next "#{tool['server']}/#{name}" if tool && tool["kind"] == "mcp"

        "search" if name == "knowledge_search"
      end
      refs << "agent" if delegates
      refs.uniq
    end

    def approval_note(spec)
      sensitive = Array(spec["tools"]).select { |t| t["approval"] == "always" }.map { |t| t["name"] }
      return "" if sensitive.empty?

      "\n\nAsk the user for explicit approval before calling: #{sensitive.join(', ')}."
    end

    def agent_md(header, body)
      "#{YAML.dump(header.compact, line_width: -1)}---\n\n#{body}\n"
    end

    def readme(spec)
      identity = spec.fetch("identity")
      "# #{identity['displayName'] || identity['name']}\n\n#{identity['description']}\n\n" \
      "Version #{identity['version']}. Generated by UNIO Agent Factory.\n\n" \
      "Install in VS Code with **Chat: Install Plugin from Source** and select this folder.\n"
    end

    def json(value) = "#{JSON.pretty_generate(value)}\n"
  end
end
