Rails.application.configure do
  config.eager_load = true
  config.enable_reloading = false
  config.action_dispatch.show_exceptions = :none
  config.log_level = :fatal
  config.after_initialize { ActiveJob::Base.queue_adapter = :test }
end
