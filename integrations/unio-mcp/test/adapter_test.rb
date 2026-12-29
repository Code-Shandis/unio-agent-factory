# frozen_string_literal: true

require "minitest/autorun"
require "socket"
require_relative "../lib/unio_mcp_adapter"

class AdapterTest < Minitest::Test
  KEY = "k" * 32

  # A stand-in for UNIO MCP, used only to exercise the client.
  def with_server(responses)
    server = TCPServer.new("127.0.0.1", 0)
    seen = []
    thread = Thread.new do
      responses.each do |status, body|
        socket = server.accept
        head = +""
        head << socket.gets until head.end_with?("\r\n\r\n")
        socket.read(head[/content-length: (\d+)/i, 1].to_i)
        seen << head
        socket.write "HTTP/1.1 #{status} X\r\nContent-Type: application/json\r\nContent-Length: #{body.bytesize}\r\nConnection: close\r\n\r\n#{body}"
        socket.close
      end
    end
    yield UnioMcpAdapter::Client.new(base_url: "http://127.0.0.1:#{server.addr[1]}", token: "t", signing_key: KEY, backoff: 0), seen
  ensure
    thread&.kill
    server&.close
  end

  def publish(client)
    client.publish(manifest: {}, package_base64: "", checksum: "c", idempotency_key: "idem", correlation_id: "corr")
  end

  def test_reports_missing_endpoint
    with_server([[200, '{"paths":{"/api/v1/mcp-servers":{}}}']]) do |client, _|
      assert_raises(UnioMcpAdapter::MissingEndpoint) { publish(client) }
    end
  end

  def test_publishes_signed_idempotent_and_retries
    openapi = '{"paths":{"/api/v1/agent-packages":{}}}'
    with_server([[200, openapi], [503, "{}"], [201, '{"id":"r1"}']]) do |client, seen|
      assert_equal "r1", publish(client)["id"]
      assert_match(/idempotency-key: idem/i, seen.last)
      assert_match(/x-unio-signature: sha256=/i, seen.last)
    end
  end

  def test_webhook_verification
    now = 1_000_000
    good = UnioMcpAdapter.signature(KEY, now, "{}")
    assert UnioMcpAdapter.valid_webhook?(KEY, timestamp: now, signature: good, body: "{}", now: now)
    refute UnioMcpAdapter.valid_webhook?(KEY, timestamp: now, signature: good, body: "{ }", now: now)
    refute UnioMcpAdapter.valid_webhook?(KEY, timestamp: now, signature: good, body: "{}", now: now + 301)
  end
end
