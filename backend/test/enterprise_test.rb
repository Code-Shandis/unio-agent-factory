# frozen_string_literal: true

require_relative "flow_test"

class EnterpriseTest < FlowTest
  # Reuse the helpers, not the parent's tests.
  FlowTest.public_instance_methods(false).grep(/\Atest_/).each { |name| undef_method name }

  def add_user(role)
    email = "u-#{SecureRandom.hex(4)}@example.test"
    post "/api/v1/users", params: { email:, password: "correct-horse-battery", role: }, headers: @auth, as: :json
    assert_response :created
    post "/api/v1/auth/login", params: { email:, password: "correct-horse-battery" }, as: :json
    [ { "Authorization" => "Bearer #{response.parsed_body['accessToken']}" }, email ]
  end

  def api(verb, path, body = nil, as: @auth, status: nil)
    send(verb, "/api/v1#{path}", **{ params: body, headers: as, as: (body ? :json : nil) }.compact)
    status ? assert_response(status) : assert_response(:success)
    response.parsed_body if response.media_type.to_s.include?("json")
  end

  def test_restricted_projects_and_grants
    developer, email = add_user("developer")
    viewer, viewer_email = add_user("viewer")
    api(:put, "/projects/#{@project}/access", { visibility: "restricted" })
    api(:get, "/projects/#{@project}", nil, as: developer, status: :not_found)
    assert_empty api(:get, "/projects", nil, as: developer)

    api(:post, "/projects/#{@project}/grants", { email:, role: "viewer" })
    api(:get, "/projects/#{@project}/files", nil, as: developer)
    api(:put, "/projects/#{@project}/files", { path: "docs/a.md", content: "x" }, as: developer, status: :forbidden)
    api(:put, "/projects/#{@project}/access", { visibility: "organisation" }, as: developer, status: :forbidden)

    # A team grant can raise an organisation viewer on one project only.
    api(:post, "/teams", { name: "builders" })
    team = api(:get, "/teams").first["id"]
    api(:post, "/teams/#{team}/members", { email: viewer_email })
    api(:put, "/projects/#{@project}/files", { path: "docs/a.md", content: "x" }, as: viewer, status: :not_found)
    api(:post, "/projects/#{@project}/grants", { team: "builders", role: "developer" })
    api(:put, "/projects/#{@project}/files", { path: "docs/a.md", content: "x" }, as: viewer)
    api(:post, "/projects", { name: "nope" }, as: viewer, status: :forbidden)
    api(:post, "/teams", { name: "mine" }, as: viewer, status: :forbidden)
  end

  def test_branches_merge_with_conflicts
    api(:post, "/projects/#{@project}/branches", { name: "feature" })
    readme = api(:get, "/projects/#{@project}/files?branch=feature").find { |f| f["path"] == "docs/README.md" }
    api(:put, "/projects/#{@project}/files?branch=feature", { path: "docs/README.md", content: "theirs", revision: readme["revision"] })
    api(:put, "/projects/#{@project}/files?branch=feature", { path: "docs/new.md", content: "added" })
    assert_nil file("docs/new.md")
    save("docs/README.md", "ours")

    conflict = api(:post, "/projects/#{@project}/branches/feature/merge", {}, status: :conflict)
    assert_equal [ "docs/README.md" ], conflict["conflicts"].map { |c| c["path"] }
    api(:post, "/projects/#{@project}/branches/feature/merge", { resolutions: { "docs/README.md" => "theirs" } })
    assert_equal "theirs", file("docs/README.md")["content"]
    assert_equal "added", file("docs/new.md")["content"]
    assert_empty api(:get, "/projects/#{@project}/branches")
    api(:get, "/projects/#{@project}/files?branch=feature", nil, status: :not_found)
  end

  def test_reviews_gate_releases
    developer, = add_user("developer")
    api(:put, "/projects/#{@project}/access", { requireReview: true })
    review = api(:post, "/projects/#{@project}/reviews", { comment: "please" }, as: developer)
    api(:patch, "/reviews/#{review['id']}", { status: "approved" }, as: developer, status: :forbidden)
    api(:patch, "/reviews/#{review['id']}", { status: "approved" })
    project = Project.find(@project)
    assert project.reviews.joins(:version).where(status: "approved", versions: { digest: project.digest }).exists?
  end

  def test_templates_and_marketplace
    save("instructions/system.md", "From the template.")
    template = api(:post, "/templates", { projectId: @project, name: "starter-#{SecureRandom.hex(3)}", visibility: "public" })
    other = register("elsewhere")
    listed = api(:get, "/templates", nil, as: other).find { |t| t["id"] == template["id"] }
    assert_equal false, listed["own"]
    created = api(:post, "/projects", { name: "from-template", templateId: template["id"] }, as: other)
    files = api(:get, "/projects/#{created['id']}/files", nil, as: other)
    assert_equal "From the template.", files.find { |f| f["path"] == "instructions/system.md" }["content"]
    assert_equal "from-template", JSON.parse(files.find { |f| f["path"] == "agent.json" }["content"]).dig("identity", "name")
    api(:delete, "/templates/#{template['id']}", nil, as: other, status: :not_found)
  end

  def test_git_push_and_pull
    remote = Dir.mktmpdir
    system("git", "init", "-q", "--bare", "-b", "main", remote, exception: true)
    ENV["UNIO_GIT_ALLOW_FILE"] = "true"
    api(:put, "/projects/#{@project}/git", { url: "file://#{remote}", branch: "main", directory: "agent" })
    commit = api(:post, "/projects/#{@project}/git/push", {})["commit"]
    assert_match(/\A\h{40}\z/, commit)
    assert_equal commit, api(:post, "/projects/#{@project}/git/push", {})["commit"], "nothing changed, no new commit"
    branch = api(:post, "/projects/#{@project}/git/pull", {})["branch"]
    paths = api(:get, "/projects/#{@project}/files?branch=#{branch}").map { |f| f["path"] }
    assert_includes paths, "agent.json"
    ENV.delete("UNIO_GIT_ALLOW_FILE")
    api(:put, "/projects/#{@project}/git", { url: "file://#{remote}" }, status: :unprocessable_entity)
    api(:put, "/projects/#{@project}/git", { url: "https://127.0.0.1/x.git" }, status: :unprocessable_entity)
  end

  def minimal_pdf(text)
    stream = "BT /F1 12 Tf 72 720 Td (#{text}) Tj ET"
    objects = [ "<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
      "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
      "<< /Length #{stream.bytesize} >>\nstream\n#{stream}\nendstream", "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>" ]
    out = +"%PDF-1.4\n"
    offsets = objects.each_with_index.map { |body, i| out.bytesize.tap { out << "#{i + 1} 0 obj\n#{body}\nendobj\n" } }
    xref = out.bytesize
    out << "xref\n0 6\n0000000000 65535 f \n" << offsets.map { |o| format("%010d 00000 n \n", o) }.join
    out << "trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n#{xref}\n%%EOF"
  end

  def test_knowledge_sources_and_search
    org = Project.find(@project).organisation_id.delete("-").upcase
    ENV["UNIO_SECRET_#{org}_DSN"] = ENV.fetch("DATABASE_URL")
    add = lambda do |name, kind, config|
      perform_enqueued_jobs { api(:post, "/projects/#{@project}/knowledge", { name:, kind:, config: }) }
      KnowledgeSource.find_by!(project_id: @project, name:)
    end
    assert_equal "ready", add.("handbook", "text", { content: "Releases need a rollback plan.\n\nBananas are yellow." }).status
    assert_equal "ready", add.("paper", "pdf", { content: [ minimal_pdf("Quarterly budget approval process") ].pack("m0") }).status
    assert_equal "ready", add.("rows", "database", { credentialRef: "env:DSN", query: "SELECT 'zebra migration window' AS note" }).status
    blocked = add.("internal", "rest", { url: "https://169.254.169.254/latest" })
    assert_equal "failed", blocked.status
    writing = add.("sneaky", "database", { credentialRef: "env:DSN", query: "SELECT 1) x; DELETE FROM users; --" })
    assert_equal "failed", writing.status

    search = lambda do |query|
      post "/internal/knowledge/#{@project}", params: { query: }, headers: { "Authorization" => "Bearer #{InternalController.token(@project)}" }, as: :json
      response.parsed_body["hits"].first["source"]
    end
    assert_equal "paper", search.("budget approval")
    assert_equal "rows", search.("zebra window")
    post "/internal/knowledge/#{SecureRandom.uuid}", params: { query: "x" }, headers: { "Authorization" => "Bearer #{InternalController.token(@project)}" }, as: :json
    assert_response :forbidden
    post "/internal/knowledge/#{@project}", params: { query: "x" }, headers: @auth, as: :json
    assert_response :unauthorized
  end

  def test_memory_breakpoints_stream_and_openapi
    edit_spec do |s|
      s["intelligence"] = { "provider" => "scripted", "model" => "x" }
      s["memory"] = { "persistent" => true }
      s["tools"] = [ { "name" => "current_time", "kind" => "builtin" }, { "name" => "memory_save", "kind" => "builtin" } ]
    end
    save("tests/script.json", JSON.generate(JSON.parse(file("agent.json")["content"]).dig("identity", "name") => [
      { toolCalls: [ { name: "memory_save", input: { fact: "The user likes short answers." } } ] },
      { toolCalls: [ { name: "current_time" } ] }, { text: "done" } ]), revision: nil)
    perform_enqueued_jobs { api(:post, "/projects/#{@project}/executions", { kind: "playground", input: "hi", breakpoints: [ "current_time" ] }) }
    id = response.parsed_body["id"]
    paused = execution(id)
    assert_equal "paused", paused["status"]
    perform_enqueued_jobs { api(:post, "/executions/#{id}/approve", { approvals: { paused["approvals"].first["id"] => true } }) }
    assert_equal "succeeded", execution(id)["status"]

    kinds = api(:get, "/projects/#{@project}/memory").map { |m| m["content"] }
    assert kinds.any? { |c| c.include?("short answers") }
    assert kinds.any? { |c| c.include?("asked: hi") }
    assert_includes Memory.recall(Project.find(@project), "short answers").join, "short answers"

    get "/api/v1/executions/#{id}/stream", headers: @auth
    assert_includes response.body, "event: status"
    assert_includes response.body, "event: trace"

    get "/openapi/v1.json"
    assert_response :success
    assert_operator response.parsed_body["paths"].size, :>, 50
    missing = Openapi.operations.map(&:last).reject { |key| Openapi::SUMMARIES.key?(key) }
    assert_empty missing, "every route needs a summary"
  end
end
