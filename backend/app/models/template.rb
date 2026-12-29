class Template < ApplicationRecord
  VISIBILITY = %w[organisation public].freeze
  belongs_to :organisation
  belongs_to :author, class_name: "User"
  validates :name, presence: true, length: { maximum: 100 }, uniqueness: { scope: :organisation_id }
  validates :description, length: { maximum: 1000 }
  validates :visibility, inclusion: { in: VISIBILITY }

  def summary = { id:, name:, description:, category:, visibility:, uses:, author: organisation.name, createdAt: created_at }
end
