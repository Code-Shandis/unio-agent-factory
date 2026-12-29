module UnioMcp
  def self.client
    UnioMcpAdapter::Client.new(base_url: ENV["UNIO_MCP_URL"], token: ENV["UNIO_MCP_TOKEN"], signing_key: ENV["UNIO_MCP_SIGNING_KEY"])
  end

  # The configured token acts for one UNIO tenant, so only the matching Factory organisation may use it.
  def self.linked?(organisation_id) = ENV["UNIO_MCP_ORGANISATION_ID"] == organisation_id
end
