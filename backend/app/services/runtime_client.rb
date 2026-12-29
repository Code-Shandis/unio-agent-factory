# HTTP client for the isolated agent runtime. Agent execution never happens inside Rails.
class RuntimeClient
  Error = Class.new(StandardError)

  def initialize(url: ENV.fetch("RUNTIME_URL", "http://localhost:8090"), token: ENV["RUNTIME_TOKEN"].to_s)
    @url = url
    @token = token
  end

  def start_run(payload) = call(Net::HTTP::Post, "/v1/runs", payload).fetch("id")
  def start_evaluation(payload) = call(Net::HTTP::Post, "/v1/evaluations", payload).fetch("id")
  def job(id) = call(Net::HTTP::Get, "/v1/runs/#{id}")
  def cancel(id) = call(Net::HTTP::Post, "/v1/runs/#{id}/cancel", {})
  def pause(id) = call(Net::HTTP::Post, "/v1/runs/#{id}/pause", {})
  def embed(texts) = call(Net::HTTP::Post, "/v1/embeddings", { texts: })
  def discover(org_id, server) = call(Net::HTTP::Post, "/v1/mcp/discover", { orgId: org_id, server: })

  private

  def call(type, path, body = nil)
    uri = URI.join(@url, path)
    request = type.new(uri)
    request["Authorization"] = "Bearer #{@token}"
    if body
      request["Content-Type"] = "application/json"
      request.body = JSON.generate(body)
    end
    response = Net::HTTP.start(uri.host, uri.port, use_ssl: uri.scheme == "https", open_timeout: 5, read_timeout: 60) { |h| h.request(request) }
    value = JSON.parse(response.body)
    raise Error, value["error"] || "Runtime returned HTTP #{response.code}." unless response.is_a?(Net::HTTPSuccess)

    value
  rescue IOError, SystemCallError, SocketError, Timeout::Error, JSON::ParserError => e
    raise Error, "Agent runtime unavailable: #{e.message}"
  end
end
