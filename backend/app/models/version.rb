class Version < ApplicationRecord
  belongs_to :project
  belongs_to :author, class_name: "User"

  def readonly? = persisted?

  # Immutable snapshot. Reuses the latest version when nothing changed.
  def self.snapshot!(project, user, message)
    project.with_lock do
      files = project.file_map
      digest = UnioPackaging.digest(files)
      latest = project.versions.order(:number).last
      next latest if latest&.digest == digest

      project.versions.create!(author: user, message: message.to_s[0, 250].presence || "Snapshot",
        files:, digest:, number: (latest&.number || 0) + 1)
    end
  end

  def summary = { id:, number:, message:, digest:, author: author.email, createdAt: created_at }
end
