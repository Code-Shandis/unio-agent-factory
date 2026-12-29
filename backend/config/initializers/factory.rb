jwt_key = ENV["JWT_SIGNING_KEY"].to_s
if jwt_key.length < 32
  raise "JWT_SIGNING_KEY must be at least 32 characters." if Rails.env.production?

  jwt_key = "dev-only-signing-key-not-for-production-use"
end
Rails.application.config.x.jwt_key = jwt_key
Sidekiq.configure_server { |c| c.redis = { url: ENV.fetch("REDIS_URL", "redis://localhost:6379/0") } }
Sidekiq.configure_client { |c| c.redis = { url: ENV.fetch("REDIS_URL", "redis://localhost:6379/0") } }
