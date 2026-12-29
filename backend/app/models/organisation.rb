class Organisation < ApplicationRecord
  has_many :users
  has_many :projects
  has_many :audit_events
  has_many :teams
  has_many :templates
end
