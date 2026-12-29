class Branch < ApplicationRecord
  belongs_to :project
  belongs_to :created_by, class_name: "User"
  validates :name, format: { with: UnioPackaging::NAME }, length: { maximum: 64 }, exclusion: { in: %w[main] }, uniqueness: { scope: :project_id }
end
