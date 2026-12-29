# frozen_string_literal: true

require "minitest/autorun"
require_relative "../lib/unio_packaging"

class PackagingTest < Minitest::Test
  P = UnioPackaging

  def files = P::Template.files(name: "code-reviewer", description: "Reviews code.", id: "a1")

  def with_spec
    f = files
    spec = JSON.parse(f["agent.json"])
    yield spec, f
    f["agent.json"] = JSON.generate(spec)
    f
  end

  def codes(f) = P::Validator.call(f).select { |i| i.severity == "error" }.map(&:code)

  def member(name, delegates = [])
    { "name" => name, "description" => "d", "instructions" => "i", "tools" => [], "delegatesTo" => delegates }
  end

  def test_template_is_valid = assert_empty(codes(files))

  def test_detects_committed_secret
    assert_includes codes(files.merge("src/a.txt" => "sk-ant-#{'a' * 30}")), "security.secret"
  end

  def test_rejects_traversal = assert_includes(codes(files.merge("../x" => "")), "file.path")

  def test_rejects_delegation_cycle
    assert_includes codes(with_spec { |s, _| s["team"] = [member("a", ["b"]), member("b", ["a"])] }), "team.cycle"
  end

  def test_rejects_limits_above_ceiling
    assert_includes codes(with_spec { |s, _| s["limits"]["maxSteps"] = 10_000 }), "limits.range"
  end

  def test_rejects_unknown_tool_server
    assert_includes codes(with_spec { |s, _| s["tools"] << { "name" => "q", "kind" => "mcp", "server" => "none" } }), "tool.server"
  end

  def test_vscode_export
    f = with_spec do |s, out|
      s["mcpServers"] = [{ "name" => "git", "url" => "https://example.com/mcp", "credentialRef" => "env:GIT_TOKEN" }]
      s["tools"] << { "name" => "diff", "kind" => "mcp", "server" => "git", "approval" => "always" }
      s["team"] = [member("tester")]
      s["skills"] = ["review"]
      out["skills/review/SKILL.md"] = "---\nname: review\ndescription: Review code.\n---\n\nSteps.\n"
    end
    out = P::Exporters.call("vscode", f)
    header = YAML.safe_load(out[".github/agents/code-reviewer.agent.md"].split("---\n")[1])
    assert_equal ["git/diff", "agent"], header["tools"]
    assert_equal ["tester"], header["agents"]
    assert out.key?(".github/agents/tester.agent.md")
    assert out.key?(".github/skills/review/SKILL.md")
    refute_includes out[".mcp.json"], "GIT_TOKEN"
  end

  def test_plugin_layout
    out = P::Exporters.call("vscode-plugin", files)
    assert_equal P::Exporters::PLUGIN_SCHEMA, JSON.parse(out["plugin.json"])["$schema"]
    assert out.key?("com.github.copilot/agents/code-reviewer.agent.md")
  end

  def test_unio_package_checksums_and_reproducible_zip
    out = P::Exporters.call("unio", files)
    manifest = JSON.parse(out["manifest.json"])
    manifest["files"].each { |e| assert_equal Digest::SHA256.hexdigest(out[e["path"]]), e["sha256"] }
    assert_equal P::Exporters.zip(out), P::Exporters.zip(out)
  end

  def test_invalid_project_cannot_be_exported
    assert_raises(ArgumentError) { P::Exporters.call("unio", files.merge("instructions/system.md" => "")) }
  end
end

class NewSpecFeaturesTest < Minitest::Test
  def project(spec, extra = {})
    base = { "schemaVersion" => "unio.agent/v1",
             "identity" => { "name" => "x", "description" => "d", "version" => "1.0.0", "purpose" => "p" },
             "intelligence" => { "provider" => "anthropic", "model" => "claude-opus-5-6", "strategy" => "reflect", "summarizeAfterTokens" => 50_000 } }
    { "agent.json" => JSON.generate(base.merge(spec)), "instructions/system.md" => "Help." }.merge(extra)
  end

  def errors(files) = UnioPackaging::Validator.call(files).select { |i| i.severity == "error" }.map(&:code)

  def test_code_tools_stdio_servers_vault_references_and_datasets
    spec = {
      "tools" => [{ "name" => "add", "kind" => "code", "source" => "tools/add.js", "description" => "Adds", "inputSchema" => {} },
                  { "name" => "board_write", "kind" => "builtin" }],
      "mcpServers" => [{ "name" => "local", "transport" => "stdio", "command" => "files", "credentialRef" => "vault:TOKEN" }]
    }
    suite = JSON.generate("cases" => [{ "name" => "n", "dataset" => "evaluations/datasets/d.jsonl", "assertions" => [{ "type" => "not_empty" }] }])
    files = project(spec, "tools/add.js" => "module.exports = () => 1", "evaluations/evaluation-suite.json" => suite,
                          "evaluations/datasets/d.jsonl" => %({"input":"a"}\n))
    assert_empty errors(files)
    assert_includes errors(files.except("tools/add.js")), "tool.source"
    assert_includes errors(files.merge("evaluations/datasets/d.jsonl" => "nope")), "tests.dataset"
    refute UnioPackaging::Exporters.call("vscode", files).key?(".mcp.json")
  end
end
