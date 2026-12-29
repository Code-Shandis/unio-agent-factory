# frozen_string_literal: true

require "net/http"
require "json"
require "openssl"
require "securerandom"

# Talks to UNIO MCP over HTTP only. Never assumes an endpoint: agent endpoints are probed in UNIO's own
# OpenAPI document, and publishing is reported as blocked until UNIO MCP implements CONTRACT.md.
module UnioMcpAdapter
  class Error < StandardError; end
  class NotConfigured < Error; end
  class Unavailable < Error; end
  class MissingEndpoint < Error; end

  class Rejected < Error
    attr_reader :status, :code

    def initialize(status, code, message)
      @status = status
      @code = code
      super(message)
    end
  end

  PACKAGES_PATH = "/api/v1/agent-packages"
  TOLERANCE = 300

  def self.signature(key, timestamp, body)
    "sha256=#{OpenSSL::HMAC.hexdigest('SHA256', key, "#{timestamp}.#{body}")}"
  end

  def self.valid_webhook?(key, timestamp:, signature:, body:, now: Time.now.to_i)
    return false if key.to_s.length < 32 || (now - timestamp.to_i).abs > TOLERANCE

    expected = self.signature(key, timestamp.to_i, body)
    signature.to_s.bytesize == expected.bytesize && OpenSSL.fixed_length_secure_compare(signature.to_s, expected)
  end

  class Client
    def initialize(base_url:, token:, signing_key: nil, attempts: 3, backoff: 0.5)
      @base_url = base_url.to_s.chomp("/")
      @token = token.to_s
      @signing_key = signing_key.to_s
      @attempts = attempts
      @backoff = backoff
    end

    def configured? = !@base_url.empty? && !@token.empty?

    def health
      return { "status" => "not_configured" } unless configured?

      request(Net::HTTP::Get, "/health/ready")
      { "status" => "reachable", "agentRegistry" => agent_registry? ? "available" : "missing" }
    rescue Error => e
      { "status" => "unreachable", "detail" => e.message }
    end

    def agent_registry?
      request(Net::HTTP::Get, "/openapi/v1.json").fetch("paths", {}).key?(PACKAGES_PATH)
    end

    # Existing UNIO MCP endpoint.
    def mcp_servers(search: nil)
      query = URI.encode_www_form({ pageSize: 100, search: search }.compact)
      request(Net::HTTP::Get, "/api/v1/mcp-servers?#{query}")
    end

    # Proposed contract (CONTRACT.md). Idempotent: the same key never registers twice.
    def publish(manifest:, package_base64:, checksum:, idempotency_key:, correlation_id:)
      ensure_registry!
      request(Net::HTTP::Post, PACKAGES_PATH,
        body: { manifest: manifest, package: package_base64, sha256: checksum },
        headers: { "Idempotency-Key" => idempotency_key, "X-Correlation-ID" => correlation_id })
    end

    def status(remote_id)
      ensure_registry!
      request(Net::HTTP::Get, "#{PACKAGES_PATH}/#{URI.encode_www_form_component(remote_id)}")
    end

    def request_deployment(remote_id, environment:, idempotency_key:)
      ensure_registry!
      request(Net::HTTP::Post, "#{PACKAGES_PATH}/#{URI.encode_www_form_component(remote_id)}/deployments",
        body: { environment: environment }, headers: { "Idempotency-Key" => idempotency_key })
    end

    private

    def ensure_registry!
      return if agent_registry?

      raise MissingEndpoint, "UNIO MCP does not expose #{PACKAGES_PATH} yet. See integrations/unio-mcp/CONTRACT.md."
    end

    def request(type, path, body: nil, headers: {})
      raise NotConfigured, "Set UNIO_MCP_URL and UNIO_MCP_TOKEN." unless configured?

      uri = URI("#{@base_url}#{path}")
      message = type.new(uri)
      message["Authorization"] = "Bearer #{@token}"
      message["Accept"] = "application/json"
      message["X-Correlation-ID"] = SecureRandom.uuid
      headers.each { |k, v| message[k] = v }
      if body
        message["Content-Type"] = "application/json"
        message.body = JSON.generate(body)
        if @signing_key.length >= 32
          timestamp = Time.now.to_i
          message["X-Unio-Timestamp"] = timestamp.to_s
          message["X-Unio-Signature"] = UnioMcpAdapter.signature(@signing_key, timestamp, message.body)
        end
      end
      # Only reads and idempotent writes are retried.
      retryable = type == Net::HTTP::Get || headers.key?("Idempotency-Key")
      perform(uri, message, retryable ? @attempts : 1)
    end

    def perform(uri, message, attempts)
      tries = 0
      begin
        tries += 1
        response = Net::HTTP.start(uri.host, uri.port, use_ssl: uri.scheme == "https", open_timeout: 5, read_timeout: 30) { |h| h.request(message) }
        raise Unavailable, "UNIO MCP returned HTTP #{response.code}." if response.code.to_i >= 500 || response.code == "429"
      rescue Unavailable, IOError, SystemCallError, SocketError, Timeout::Error, OpenSSL::SSL::SSLError => e
        if tries < attempts
          sleep(@backoff * (2**(tries - 1)))
          retry
        end
        raise Unavailable, "UNIO MCP is unavailable: #{e.message}"
      end
      parse(response)
    end

    def parse(response)
      body = response.body.to_s.empty? ? {} : JSON.parse(response.body)
      return body if response.is_a?(Net::HTTPSuccess)

      details = body.is_a?(Hash) ? body : {}
      raise Rejected.new(response.code.to_i, details["code"], details["title"] || "UNIO MCP rejected the request (HTTP #{response.code}).")
    rescue JSON::ParserError
      raise Rejected.new(response.code.to_i, nil, "UNIO MCP returned a non-JSON response (HTTP #{response.code}).") unless response.is_a?(Net::HTTPSuccess)

      { "raw" => response.body }
    end
  end
end
