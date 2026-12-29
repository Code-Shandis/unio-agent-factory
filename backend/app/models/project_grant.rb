class ProjectGrant < ApplicationRecord
  belongs_to :project
  belongs_to :user, optional: true
  belongs_to :team, optional: true
  validates :role, inclusion: { in: User::ROLES }
end
