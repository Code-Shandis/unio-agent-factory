require_relative "boot"
require "rails"
require "active_record/railtie"
require "active_job/railtie"
require "action_controller/railtie"
require "rails/test_unit/railtie"
Bundler.require(*Rails.groups)

module Factory
  class Application < Rails::Application
    config.load_defaults 8.1
    config.api_only = true
    config.time_zone = "UTC"
    # Stateless bearer-token API: no cookies or sessions.
    config.secret_key_base = ENV.fetch("SECRET_KEY_BASE") { SecureRandom.hex(64) }
    config.hosts.clear
    config.active_job.queue_adapter = :sidekiq
    config.active_record.dump_schema_after_migration = false
    config.filter_parameters += %i[password token secret authorization code state credential]
    # Used only by the single sign-on handshake.
    config.middleware.use ActionDispatch::Cookies
    config.logger = ActiveSupport::TaggedLogging.new(ActiveSupport::Logger.new($stdout))
    config.log_tags = [:request_id]
  end
end
