if ENV["OTEL_EXPORTER_OTLP_ENDPOINT"].present?
  require "opentelemetry/sdk"
  require "opentelemetry/exporter/otlp"
  require "opentelemetry/instrumentation/rails"
  require "opentelemetry/instrumentation/pg"
  require "opentelemetry/instrumentation/net/http"
  require "opentelemetry/instrumentation/sidekiq"

  OpenTelemetry::SDK.configure do |c|
    c.service_name = ENV.fetch("OTEL_SERVICE_NAME", "unio-factory-api")
    c.use "OpenTelemetry::Instrumentation::Rails"
    # SQL is obfuscated: statements carry project content.
    c.use "OpenTelemetry::Instrumentation::PG", { db_statement: :obfuscate }
    c.use "OpenTelemetry::Instrumentation::Net::HTTP"
    c.use "OpenTelemetry::Instrumentation::Sidekiq"
  end
end
