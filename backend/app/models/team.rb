class Team < ApplicationRecord
  belongs_to :organisation
  has_many :team_memberships
  has_many :users, through: :team_memberships
  validates :name, presence: true, length: { maximum: 100 }, uniqueness: { scope: :organisation_id }
end
