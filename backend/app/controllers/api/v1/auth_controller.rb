module Api
  module V1
    class AuthController < BaseController
      skip_before_action :authenticate, :require_write, only: %i[register login]
      rate_limit to: Integer(ENV.fetch("CREDENTIAL_RATE_LIMIT", 20)), within: 1.minute, only: %i[register login], store: ActiveSupport::Cache::MemoryStore.new, name: "credentials"
      before_action :require_admin, only: %i[users create_user audit_log]

      # Creates a new organisation with its first administrator.
      def register
        return problem(403, "registration.disabled", "Registration is disabled.") if ENV["ALLOW_REGISTRATION"] == "false"

        user = User.transaction do
          organisation = Organisation.create!(name: params.require(:organisation).to_s[0, 100])
          organisation.users.create!(email: params.require(:email), password: params.require(:password), role: "admin")
        end
        render json: session_for(user), status: :created
      end

      def login
        found = User.find_by(email: params[:email].to_s.strip.downcase)
        # authenticate_by keeps timing even for unknown emails; SSO-only accounts have no password.
        user = User.authenticate_by(email: found&.password_digest ? found.email : "nobody@invalid", password: params[:password].to_s)
        user ? render(json: session_for(user)) : problem(401, "unauthorized", "Wrong email or password.")
      end

      def me = render(json: current_user.public_attributes)

      def users = render(json: current_org.users.order(:email).map(&:public_attributes))

      def create_user
        user = current_org.users.create!(email: params.require(:email), password: params.require(:password), role: params.require(:role))
        audit("user.created", user.email, role: user.role)
        render json: user.public_attributes, status: :created
      end

      def audit_log
        render json: current_org.audit_events.order(created_at: :desc).limit(200)
          .as_json(only: %i[id user_id action subject details created_at])
      end

      private

      def session_for(user) = Sessions.issue(user)
    end
  end
end
