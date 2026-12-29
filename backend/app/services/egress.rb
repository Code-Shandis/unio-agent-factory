require "resolv"

# Guards requests the backend makes to addresses that users supply. The resolved address is returned so
# the caller connects to exactly what was checked, which defeats DNS rebinding.
module Egress
  Blocked = Class.new(StandardError)
  PRIVATE = %w[0.0.0.0/8 10.0.0.0/8 100.64.0.0/10 127.0.0.0/8 169.254.0.0/16 172.16.0.0/12 192.168.0.0/16 224.0.0.0/3
               ::1/128 ::/128 fc00::/7 fe80::/10 ff00::/8 64:ff9b::/96].map { |r| IPAddr.new(r) }.freeze

  module_function

  def check!(url, allow_private: ENV["UNIO_ALLOW_PRIVATE_SOURCES"] == "true")
    uri = URI.parse(url.to_s)
    raise Blocked, "Only https URLs are allowed." unless uri.is_a?(URI::HTTPS) || (allow_private && uri.is_a?(URI::HTTP))
    raise Blocked, "Credentials do not belong in URLs." if uri.userinfo

    addresses = Resolv.getaddresses(uri.hostname)
    raise Blocked, "#{uri.hostname} does not resolve." if addresses.empty?

    unless allow_private
      addresses.each do |a|
        ip = IPAddr.new(a.split("%").first)
        ip = ip.native if ip.ipv4_mapped?
        raise Blocked, "#{uri.hostname} is a private address." if PRIVATE.any? { |range| range.include?(ip) }
      end
    end
    [ uri, addresses.first ]
  end

  def get(url, headers: {}, limit: 5_000_000)
    uri, address = check!(url)
    http = Net::HTTP.new(uri.hostname, uri.port)
    http.ipaddr = address
    http.use_ssl = uri.scheme == "https"
    http.open_timeout = 5
    http.read_timeout = 30
    body = +""
    http.start do
      http.request(Net::HTTP::Get.new(uri, headers)) do |response|
        raise Blocked, "The source returned HTTP #{response.code}." unless response.is_a?(Net::HTTPSuccess)

        response.read_body do |part|
          body << part
          raise Blocked, "The response is larger than #{limit} bytes." if body.bytesize > limit
        end
      end
    end
    body
  end
end
