module Sessions
  AUDIENCE = "unio-agent-factory"

  module_function

  def issue(user)
    token = JWT.encode({ sub: user.id, tid: user.organisation_id, iss: AUDIENCE, aud: AUDIENCE, exp: 8.hours.from_now.to_i },
      Rails.configuration.x.jwt_key, "HS256")
    { accessToken: token, user: user.public_attributes }
  end

  # Factory sessions, or an OAuth 2.1 access token from the configured issuer.
  def authenticate(token)
    claims, = JWT.decode(token.to_s, Rails.configuration.x.jwt_key, true, algorithm: "HS256", iss: AUDIENCE,
      verify_iss: true, aud: AUDIENCE, verify_aud: true, required_claims: %w[exp sub])
    User.find_by(id: claims["sub"])
  rescue JWT::DecodeError
    return nil unless Oidc.enabled? && ENV["OIDC_API_AUDIENCE"].present?

    begin
      claims = Oidc.verify(token.to_s, audience: ENV["OIDC_API_AUDIENCE"])
      User.find_by(oidc_subject: "#{Oidc.issuer}|#{claims['sub']}")
    rescue JWT::DecodeError, Oidc::Error
      nil
    end
  end
end
