class Release < ApplicationRecord
  belongs_to :project
  belongs_to :version
  belongs_to :requested_by, class_name: "User"
  belongs_to :approved_by, class_name: "User", optional: true

  def summary
    { id:, status:, agentVersion: agent_version, checksum:, manifest:, remote:, message:, version: version.number,
      requestedBy: requested_by.email, approvedBy: approved_by&.email, createdAt: created_at }
  end
end
