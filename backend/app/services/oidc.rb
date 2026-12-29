# OpenID Connect sign-in (authorization code with PKCE) and OAuth 2.1 bearer tokens from the same issuer.
# OIDC_INTERNAL_URL lets the backend reach the issuer by another name than browsers use.
module Oidc
  Error = Class.new(StandardError)

  module_function

  def enabled? = ENV["OIDC_ISSUER"].present?
  def issuer = ENV.fetch("OIDC_ISSUER").chomp("/")

  def backchannel(url)
    internal = ENV["OIDC_INTERNAL_URL"].presence
    internal ? url.sub(%r{\Ahttps?://[^/]+}, internal.chomp("/")) : url
  end

  def get_json(url) = JSON.parse(Net::HTTP.get_response(URI(backchannel(url))).tap { |r| r.value }.body)

  def discovery
    @discovery ||= get_json("#{issuer}/.well-known/openid-configuration")
  rescue StandardError => e
    raise Error, "The identity provider is unreachable: #{e.message}"
  end

  def authorization_url(state:, nonce:, verifier:)
    challenge = Base64.urlsafe_encode64(Digest::SHA256.digest(verifier), padding: false)
    query = { response_type: "code", client_id: ENV.fetch("OIDC_CLIENT_ID"), redirect_uri: ENV.fetch("OIDC_REDIRECT_URI"),
              scope: "openid email profile", state:, nonce:, code_challenge: challenge, code_challenge_method: "S256" }
    "#{discovery.fetch('authorization_endpoint')}?#{URI.encode_www_form(query)}"
  end

  def exchange(code:, verifier:, nonce:)
    form = { grant_type: "authorization_code", code:, redirect_uri: ENV.fetch("OIDC_REDIRECT_URI"),
             client_id: ENV.fetch("OIDC_CLIENT_ID"), code_verifier: verifier }
    form[:client_secret] = ENV["OIDC_CLIENT_SECRET"] if ENV["OIDC_CLIENT_SECRET"].present?
    response = Net::HTTP.post_form(URI(backchannel(discovery.fetch("token_endpoint"))), form)
    raise Error, "The identity provider refused the sign-in." unless response.is_a?(Net::HTTPSuccess)

    claims = verify(JSON.parse(response.body).fetch("id_token"), audience: ENV.fetch("OIDC_CLIENT_ID"))
    raise Error, "The sign-in does not match this browser." unless claims["nonce"] == nonce

    claims
  end

  def verify(token, audience:)
    jwks = lambda do |options|
      @jwks = nil if options[:invalidate]
      @jwks ||= get_json(discovery.fetch("jwks_uri"))
    end
    JWT.decode(token, nil, true, algorithms: %w[RS256 ES256 PS256], jwks:, iss: issuer, verify_iss: true,
      aud: audience, verify_aud: true, required_claims: %w[exp sub]).first
  end

  # Matches the subject, else links a verified email, else provisions into the configured organisation.
  def user_for(claims)
    subject = "#{issuer}|#{claims.fetch('sub')}"
    user = User.find_by(oidc_subject: subject)
    return user if user

    email = claims["email"].to_s.downcase
    raise Error, "The identity provider did not confirm your email address." unless claims["email_verified"] == true && email.present?

    user = User.find_by(email:)
    if user
      raise Error, "That account belongs to a different sign-in." if user.oidc_subject

      user.update!(oidc_subject: subject)
      return user
    end
    organisation = Organisation.find_by(id: ENV["OIDC_ORGANISATION_ID"])
    raise Error, "No account exists for #{email}. Ask an administrator to add you." unless organisation

    organisation.users.create!(email:, oidc_subject: subject, role: ENV.fetch("OIDC_DEFAULT_ROLE", "viewer"))
  end
end
