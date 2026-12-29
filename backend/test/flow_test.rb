# frozen_string_literal: true

# End to end against real PostgreSQL and the real agent runtime (scripted provider, so no model calls).
ENV["RAILS_ENV"] = "test"
ENV["UNIO_MCP_URL"] = ""
ENV["CREDENTIAL_RATE_LIMIT"] = "1000"
require_relative "../config/environment"
require "rails/test_help"

class FlowTest < ActionDispatch::IntegrationTest
  include ActiveJob::TestHelper

  def register(org)
    post "/api/v1/auth/register", params: { organisation: org, email: "#{org}-#{SecureRandom.hex(4)}@example.test", password: "correct-horse-battery" }, as: :json
    assert_response :created
    { "Authorization" => "Bearer #{response.parsed_body['accessToken']}" }
  end

  def setup
    @auth = register("acme")
    post "/api/v1/projects", params: { name: "helper-#{SecureRandom.hex(3)}" }, headers: @auth, as: :json
    assert_response :created
    @project = response.parsed_body["id"]
  end

  def file(path)
    get "/api/v1/projects/#{@project}/files", headers: @auth
    response.parsed_body.find { |f| f["path"] == path }
  end

  def save(path, content, revision: file(path)&.fetch("revision"))
    put "/api/v1/projects/#{@project}/files", params: { path:, content:, revision: }, headers: @auth, as: :json
  end

  def edit_spec
    spec = JSON.parse(file("agent.json")["content"])
    yield spec
    save("agent.json", JSON.generate(spec))
    assert_response :success
  end

  def run_agent(kind, input = "hello")
    perform_enqueued_jobs do
      post "/api/v1/projects/#{@project}/executions", params: { kind:, input: }, headers: @auth, as: :json
    end
    assert_response :accepted
    execution(response.parsed_body["id"])
  end

  def execution(id)
    get "/api/v1/executions/#{id}", headers: @auth
    response.parsed_body
  end

  def test_requires_authentication_and_isolates_tenants
    get "/api/v1/projects"
    assert_response :unauthorized
    other = register("other")
    get "/api/v1/projects/#{@project}", headers: other
    assert_response :not_found
    get "/api/v1/projects/#{@project}/files", headers: other
    assert_response :not_found
    id = run_agent("playground")["id"]
    get "/api/v1/executions/#{id}", headers: other
    assert_response :not_found
  end

  def test_stale_write_is_rejected
    revision = file("docs/README.md")["revision"]
    save("docs/README.md", "one", revision:)
    assert_response :success
    save("docs/README.md", "two", revision:)
    assert_response :conflict
    assert_equal "one", file("docs/README.md")["content"]
  end

  def test_versions_restore
    original = file("instructions/system.md")["content"]
    save("instructions/system.md", "changed")
    get "/api/v1/projects/#{@project}/versions", headers: @auth
    first = response.parsed_body.last["id"]
    post "/api/v1/projects/#{@project}/versions/#{first}/restore", headers: @auth
    assert_response :no_content
    assert_equal original, file("instructions/system.md")["content"]
  end

  def test_run_test_release_and_blocked_publish
    post "/api/v1/projects/#{@project}/releases", headers: @auth
    assert_response :unprocessable_entity
    assert_match(/evaluation suite/, response.parsed_body["title"])

    edit_spec { |s| s["intelligence"] = { "provider" => "scripted", "model" => "test" } }
    run = run_agent("playground")
    assert_equal "succeeded", run["status"], run.inspect
    assert_equal "SCRIPTED: hello", run["result"]["output"]
    assert(run["trace"].any? { |e| e["type"] == "model_response" })

    assert_equal "succeeded", run_agent("test")["status"]
    post "/api/v1/projects/#{@project}/releases", headers: @auth
    assert_match(/scripted/, response.parsed_body["title"])

    # A releasable provider, with test evidence seeded for this digest: no real model is called here.
    edit_spec { |s| s["intelligence"] = { "provider" => "anthropic", "model" => "claude-opus-5-6" } }
    record = Project.find(@project)
    record.executions.create!(user: record.owner, kind: "test", status: "succeeded", digest: record.digest, result: { "passedCount" => 1, "total" => 1 })
    post "/api/v1/projects/#{@project}/releases", headers: @auth
    assert_response :created, response.body
    release = response.parsed_body["id"]

    post "/api/v1/releases/#{release}/publish", headers: @auth
    assert_response :conflict
    post "/api/v1/releases/#{release}/approve", headers: @auth
    assert_response :success
    perform_enqueued_jobs { post "/api/v1/releases/#{release}/publish", headers: @auth }
    assert_equal "approved", Release.find(release).status
    assert_match(/not linked/, Release.find(release).message)

    ENV["UNIO_MCP_ORGANISATION_ID"] = Release.find(release).project.organisation_id
    perform_enqueued_jobs { post "/api/v1/releases/#{release}/publish", headers: @auth }
    assert_match(/Set UNIO_MCP_URL/, Release.find(release).message)
    ENV.delete("UNIO_MCP_ORGANISATION_ID")

    get "/api/v1/releases/#{release}/package", headers: @auth
    assert_equal Release.find(release).checksum, Digest::SHA256.hexdigest(response.body)
  end

  def test_approval_resume_and_replay
    edit_spec do |s|
      s["intelligence"] = { "provider" => "scripted", "model" => "test" }
      s["tools"] = [{ "name" => "current_time", "kind" => "builtin", "approval" => "always" }]
    end
    save("tests/script.json", JSON.generate(s_name => [{ "toolCalls" => [{ "name" => "current_time" }] }, { "text" => "done" }]))
    paused = run_agent("playground")
    assert_equal "awaiting_approval", paused["status"], paused.inspect
    decisions = paused["approvals"].to_h { |a| [a["id"], true] }
    perform_enqueued_jobs { post "/api/v1/executions/#{paused['id']}/approve", params: { approvals: decisions }, headers: @auth, as: :json }
    finished = execution(paused["id"])
    assert_equal "succeeded", finished["status"], finished.inspect
    assert_equal "done", finished["result"]["output"]

    perform_enqueued_jobs { post "/api/v1/executions/#{paused['id']}/replay", headers: @auth }
    assert_equal "done", execution(response.parsed_body["id"])["result"]["output"]
  end

  def s_name = Project.find(@project).name

  def test_builder_proposal_is_reviewed_then_applied
    change = { summary: "Sharper instructions", files: [{ path: "instructions/system.md", content: "Be precise." }], deletions: ["agent.json"] }
    ENV["BUILDER_PROVIDER"] = "scripted"
    ENV["BUILDER_SCRIPT"] = JSON.generate("agent-builder" => [{ text: JSON.generate(change) }])
    perform_enqueued_jobs { post "/api/v1/projects/#{@project}/proposals", params: { instruction: "improve" }, headers: @auth, as: :json }
    get "/api/v1/projects/#{@project}/proposals", headers: @auth
    proposal = response.parsed_body.first
    assert proposal, Execution.where(kind: "builder").last.result.inspect
    assert_equal ["instructions/system.md"], proposal["changes"].map { |c| c["path"] }, "agent.json must not be deletable"
    refute_equal "Be precise.", file("instructions/system.md")["content"]
    post "/api/v1/proposals/#{proposal['id']}/apply", headers: @auth
    assert_response :success, response.body
    assert_equal "Be precise.", file("instructions/system.md")["content"]
  ensure
    ENV.delete("BUILDER_PROVIDER")
    ENV.delete("BUILDER_SCRIPT")
  end

  def test_exports_and_viewer_is_read_only
    get "/api/v1/projects/#{@project}/export", params: { target: "vscode", as: "json" }, headers: @auth
    assert_response :success
    assert(response.parsed_body["files"].keys.any? { |p| p.end_with?(".agent.md") })
    email = "viewer-#{SecureRandom.hex(4)}@example.test"
    post "/api/v1/users", params: { email:, password: "correct-horse-battery", role: "viewer" }, headers: @auth, as: :json
    assert_response :created, response.body
    post "/api/v1/auth/login", params: { email:, password: "correct-horse-battery" }, as: :json
    viewer = { "Authorization" => "Bearer #{response.parsed_body['accessToken']}" }
    post "/api/v1/projects", params: { name: "nope" }, headers: viewer, as: :json
    assert_response :forbidden
    get "/api/v1/audit", headers: @auth
    assert_response :success
  end

  def test_unsigned_webhook_is_rejected
    post "/webhooks/unio-mcp", params: "{}"
    assert_response :unauthorized
  end
end
