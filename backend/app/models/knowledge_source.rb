class KnowledgeSource < ApplicationRecord
  KINDS = %w[text pdf repository database rest].freeze
  belongs_to :project
  validates :name, format: { with: UnioPackaging::NAME }, length: { maximum: 64 }, uniqueness: { scope: :project_id }
  validates :kind, inclusion: { in: KINDS }

  # Uploaded content is not echoed back.
  def summary = { id:, name:, kind:, status:, message:, chunks: chunk_count, config: config.except("content"), updatedAt: updated_at }
end
