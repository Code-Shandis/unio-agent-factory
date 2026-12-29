class PublishJob < ActiveJob::Base
  discard_on ActiveRecord::RecordNotFound

  def perform(id, correlation_id)
    release = Release.find(id)
    return unless release.status == "publishing"
    unless UnioMcp.linked?(release.project.organisation_id)
      return release.update!(status: "approved", message: "Blocked: this organisation (#{release.project.organisation_id}) is not linked to UNIO MCP.")
    end

    # The release id is the idempotency key: a retried job cannot register the agent twice.
    remote = UnioMcp.client.publish(manifest: release.manifest, package_base64: [release.package].pack("m0"),
      checksum: release.checksum, idempotency_key: release.id, correlation_id:)
    release.update!(status: "published", remote:, message: nil)
  rescue UnioMcpAdapter::MissingEndpoint, UnioMcpAdapter::NotConfigured => e
    release.update!(status: "approved", message: "Blocked: #{e.message}")
  rescue UnioMcpAdapter::Error => e
    release.update!(status: "approved", message: "Publish failed: #{e.message}")
  end
end
