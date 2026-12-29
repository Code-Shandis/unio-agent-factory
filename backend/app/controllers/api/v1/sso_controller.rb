module Api
  module V1
    class SsoController < BaseController
      include ActionController::Cookies
      skip_before_action :authenticate, :require_write
      rate_limit to: 30, within: 1.minute, store: ActiveSupport::Cache::MemoryStore.new, name: "sso"
      rescue_from(Oidc::Error, JWT::DecodeError, KeyError) { |e| redirect_to "/#sso_error=#{ERB::Util.url_encode(e.message[0, 200])}" }

      def show = render(json: { oidc: Oidc.enabled? })

      def start
        return problem(404, "not_found", "Single sign-on is not configured.") unless Oidc.enabled?

        state, nonce, verifier = Array.new(3) { SecureRandom.urlsafe_base64(48) }
        # The whole transaction is bound to this browser, which stops another site completing a sign-in.
        cookies[:unio_sso] = { value: flow.generate({ state:, nonce:, verifier: }, expires_in: 10.minutes),
                               httponly: true, same_site: :lax, secure: request.ssl?, path: "/api/v1/auth" }
        redirect_to Oidc.authorization_url(state:, nonce:, verifier:), allow_other_host: true
      end

      def callback
        saved = flow.verify(cookies[:unio_sso].to_s)&.symbolize_keys
        cookies.delete(:unio_sso, path: "/api/v1/auth")
        raise Oidc::Error, "The sign-in expired. Try again." unless saved && ActiveSupport::SecurityUtils.secure_compare(saved[:state], params[:state].to_s)

        claims = Oidc.exchange(code: params.require(:code), verifier: saved[:verifier], nonce: saved[:nonce])
        code = flow.generate({ user: Oidc.user_for(claims).id }, expires_in: 1.minute, purpose: :session)
        # A fragment never reaches server logs.
        redirect_to "/#sso=#{ERB::Util.url_encode(code)}"
      end

      def session_token
        data = flow.verify(params[:code].to_s, purpose: :session)
        return problem(401, "unauthorized", "The sign-in code is invalid or expired.") unless data

        render json: Sessions.issue(User.find(data.symbolize_keys[:user]))
      end

      private

      def flow
        ActiveSupport::MessageEncryptor.new(Digest::SHA256.digest("sso:#{Rails.configuration.x.jwt_key}"), serializer: JSON)
          .then { |encryptor| Sealed.new(encryptor) }
      end

      # Encrypted, expiring values that the browser can carry but neither read nor change.
      Sealed = Struct.new(:encryptor) do
        def generate(value, expires_in:, purpose: :flow) = encryptor.encrypt_and_sign(value, expires_in:, purpose:)

        def verify(token, purpose: :flow)
          encryptor.decrypt_and_verify(token, purpose:)
        rescue ActiveSupport::MessageEncryptor::InvalidMessage, ActiveSupport::MessageVerifier::InvalidSignature
          nil
        end
      end
    end
  end
end
