# The OpenAPI document is built from the route table, so it cannot list a route that does not exist
# or miss one that does (the tests require a summary for every route).
module Openapi
  SUMMARIES = {
    "ops#live" => "Liveness", "ops#ready" => "Readiness", "ops#metrics" => "Prometheus metrics", "ops#openapi" => "This document",
    "webhooks#unio" => "Signed status updates from UNIO MCP", "internal#knowledge" => "Knowledge search for the runtime (scoped token)",
    "auth#register" => "Create an organisation and its administrator", "auth#login" => "Sign in", "auth#me" => "Current user",
    "auth#users" => "List users", "auth#create_user" => "Add a user", "auth#audit_log" => "Audit trail",
    "sso#show" => "Which sign-in methods exist", "sso#start" => "Begin OpenID Connect sign-in", "sso#callback" => "OpenID Connect redirect",
    "sso#session_token" => "Exchange a sign-in code for a session",
    "teams#index" => "List teams", "teams#create" => "Create a team", "teams#destroy" => "Delete a team",
    "teams#add_member" => "Add a team member", "teams#remove_member" => "Remove a team member",
    "templates#index" => "Templates and marketplace", "templates#show" => "Read a template", "templates#create" => "Publish a project as a template",
    "templates#destroy" => "Remove a template",
    "projects#index" => "List agent projects", "projects#create" => "Create an agent project", "projects#show" => "Read a project",
    "projects#destroy" => "Delete a project", "files#index" => "List project files", "files#update" => "Save a file (optimistic locking)",
    "files#destroy" => "Delete a file", "projects#validation" => "Validate, optionally with unsaved drafts", "projects#export" => "Export for a target",
    "projects#discover" => "List an MCP server's tools", "projects#memory" => "Read agent memory", "projects#clear_memory" => "Clear agent memory",
    "branches#index" => "List branches", "branches#create" => "Branch from main", "branches#destroy" => "Delete a branch", "branches#merge" => "Merge into main",
    "reviews#index" => "List reviews", "reviews#create" => "Request a review", "reviews#update" => "Approve or request changes",
    "grants#index" => "Project access", "grants#create" => "Grant a user or team a role", "grants#destroy" => "Remove a grant",
    "grants#update" => "Set visibility and review policy",
    "git#show" => "Git settings", "git#update" => "Configure the remote", "git#push" => "Commit and push main", "git#pull" => "Pull into a new branch",
    "knowledge#index" => "List knowledge sources", "knowledge#create" => "Add and index a source", "knowledge#refresh" => "Re-index a source",
    "knowledge#destroy" => "Remove a source",
    "versions#index" => "List versions", "versions#show" => "Read a version", "versions#create" => "Snapshot", "versions#restore" => "Restore a version",
    "executions#index" => "List executions", "executions#create" => "Run or test", "executions#show" => "Read an execution",
    "executions#approve" => "Decide pending actions and resume", "executions#cancel" => "Cancel", "executions#pause" => "Pause",
    "executions#replay" => "Replay without calling anything", "streams#show" => "Live trace (server-sent events)",
    "releases#index" => "List releases", "releases#create" => "Build a release", "releases#package" => "Download the package",
    "releases#approve" => "Approve", "releases#publish" => "Publish to UNIO MCP", "releases#deploy" => "Request a deployment", "releases#sync" => "Refresh remote state",
    "proposals#index" => "List AI builder proposals", "proposals#create" => "Ask the AI builder", "proposals#apply" => "Apply a proposal", "proposals#reject" => "Reject a proposal",
    "integrations#health" => "UNIO MCP health", "integrations#servers" => "UNIO MCP servers"
  }.freeze

  PUBLIC = %w[ops#live ops#ready ops#metrics ops#openapi webhooks#unio auth#register auth#login sso#show sso#start sso#callback sso#session_token].freeze

  module_function

  def operations
    Rails.application.routes.routes.filter_map do |route|
      controller, action = route.defaults.values_at(:controller, :action)
      next unless controller && !controller.start_with?("rails/")

      path = route.path.spec.to_s.sub("(.:format)", "").gsub(/:(\w+)/, '{\1}')
      [ route.verb.downcase, path, "#{controller.delete_prefix('api/v1/')}##{action}" ]
    end.uniq { |verb, path, _| [ verb, path ] }
  end

  def document
    paths = {}
    operations.each do |verb, path, key|
      parameters = path.scan(/\{(\w+)\}/).flatten.map { |name| { name:, in: "path", required: true, schema: { type: "string" } } }
      (paths[path] ||= {})[verb] = {
        operationId: key.tr("#", "_") + (verb == "patch" ? "_patch" : ""), summary: SUMMARIES.fetch(key, key), tags: [ key.split("#").first ],
        parameters: parameters.presence, security: PUBLIC.include?(key) ? [] : [ { bearer: [] } ],
        responses: { "2XX" => { description: "Success" }, "4XX" => { "$ref" => "#/components/responses/Problem" } }
      }.compact
    end
    {
      openapi: "3.1.0", info: { title: "UNIO Agent Factory API", version: "v1" }, paths:,
      components: {
        securitySchemes: { bearer: { type: "http", scheme: "bearer", bearerFormat: "JWT" } },
        responses: { Problem: { description: "RFC 7807 problem", content: { "application/problem+json" => { schema: { "$ref" => "#/components/schemas/Problem" } } } } },
        schemas: { Problem: { type: "object", properties: { type: { type: "string" }, title: { type: "string" }, status: { type: "integer" }, code: { type: "string" }, correlationId: { type: "string" } } } }
      }
    }
  end
end
