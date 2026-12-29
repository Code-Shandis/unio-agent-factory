class ProjectFile < ApplicationRecord
  MAX_BYTES = 1_000_000
  belongs_to :project
  validates :path, format: { with: UnioPackaging::PATH }, uniqueness: { scope: %i[project_id branch] }
  validate { errors.add(:content, "is larger than 1 MB") if content.to_s.bytesize > MAX_BYTES }
end
