class Proposal < ApplicationRecord
  belongs_to :project
  belongs_to :execution

  def summary_json
    { id:, status:, summary:, changes: file_changes, issues:, baseDigest: base_digest, createdAt: created_at }
  end
end
