class User < ApplicationRecord
  ROLES = %w[admin developer viewer].freeze
  belongs_to :organisation
  has_secure_password validations: false
  normalizes :email, with: ->(v) { v.strip.downcase }
  validates :email, presence: true, uniqueness: true, format: /\A[^@\s]+@[^@\s]+\z/
  validates :password, length: { minimum: 12, maximum: 72 }, allow_nil: true
  validate { errors.add(:password, "is required") if password_digest.blank? && oidc_subject.blank? }
  validates :role, inclusion: { in: ROLES }

  def public_attributes = { id:, email:, role:, organisation: organisation.name }
end
