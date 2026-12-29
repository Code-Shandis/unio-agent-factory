class OpsController < ActionController::API
  def live = render(json: { status: "ok" })

  def ready
    ActiveRecord::Base.connection.execute("select 1")
    render json: { status: "ready" }
  rescue ActiveRecord::ActiveRecordError
    render json: { status: "unavailable" }, status: :service_unavailable
  end

  def openapi = render(json: Openapi.document)

  def metrics
    lines = []
    { "unio_factory_executions" => Execution.group(:kind, :status).count, "unio_factory_releases" => Release.group(:status).count }.each do |name, counts|
      lines << "# TYPE #{name} gauge"
      counts.each do |key, count|
        labels = Array(key).zip(name.end_with?("executions") ? %w[kind status] : %w[status]).map { |v, k| %(#{k}="#{v}") }
        lines << "#{name}{#{labels.join(',')}} #{count}"
      end
    end
    render plain: "#{lines.join("\n")}\n"
  end
end
