class Review < ApplicationRecord
  STATUSES = %w[pending approved changes_requested].freeze
  belongs_to :project
  belongs_to :version
  belongs_to :requested_by, class_name: "User"
  belongs_to :reviewer, class_name: "User", optional: true
  validates :status, inclusion: { in: STATUSES }

  def summary
    { id:, status:, comment:, version: version.number, digest: version.digest, requestedBy: requested_by.email,
      reviewer: reviewer&.email, createdAt: created_at }
  end
end
