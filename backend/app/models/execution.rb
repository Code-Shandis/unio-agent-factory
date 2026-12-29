class Execution < ApplicationRecord
  KINDS = %w[playground replay test builder].freeze
  FINISHED = %w[succeeded failed cancelled].freeze
  belongs_to :project
  belongs_to :user
  validates :kind, inclusion: { in: KINDS }
  validates :input, length: { maximum: 200_000 }

  def summary = { id:, kind:, status:, input: input.truncate(200), digest:, createdAt: created_at }

  def details
    summary.merge(input:, trace:, result: result.except("trace", "resume"), approvals: result["pendingApprovals"] || [], breakpoints: request["breakpoints"] || [])
  end
end
