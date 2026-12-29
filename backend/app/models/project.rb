class Project < ApplicationRecord
  belongs_to :organisation
  belongs_to :owner, class_name: "User"
  # `files` is main. Branch copies are reached through all_files.
  has_many :files, -> { where(branch: "main") }, class_name: "ProjectFile"
  has_many :all_files, class_name: "ProjectFile"
  has_many :branches
  has_many :reviews
  has_many :project_grants
  has_many :knowledge_sources
  has_many :versions
  has_many :executions
  has_many :releases
  has_many :proposals
  has_many :memory_entries
  validates :name, format: { with: UnioPackaging::NAME, message: "must be lowercase words joined by hyphens" },
                   length: { maximum: 64 }, uniqueness: { scope: :organisation_id }

  def file_map(branch = "main") = all_files.where(branch:).to_h { |f| [f.path, f.content] }

  # Makes main exactly these files, keeping revision numbers moving for files that change.
  def replace_files!(map)
    existing = all_files.where(branch: "main").index_by(&:path)
    map.each do |path, content|
      file = existing.delete(path) || all_files.new(branch: "main", path:)
      file.update!(content:) if file.new_record? || file.content != content
    end
    existing.each_value(&:destroy!)
    touch
  end

  def digest = UnioPackaging.digest(file_map)

  def issues = UnioPackaging::Validator.call(file_map).map(&:to_h)

  # Derived from facts about the current content, so it can never go stale.
  def stage
    current = digest
    release = releases.joins(:version).where(versions: { digest: current }).order(:created_at).last
    return release.status if release
    return "draft" if issues.any? { |i| i["severity"] == "error" }

    executions.where(kind: "test", digest: current, status: "succeeded").exists? ? "tested" : "validated"
  end
end
