class WebhooksController < ActionController::API
  def unio
    body = request.raw_post
    unless UnioMcpAdapter.valid_webhook?(ENV["UNIO_MCP_WEBHOOK_SECRET"], timestamp: request.headers["X-Unio-Timestamp"],
        signature: request.headers["X-Unio-Signature"], body:)
      return head :unauthorized
    end

    event = JSON.parse(body)
    WebhookReceipt.transaction do
      WebhookReceipt.create!(delivery_id: event.fetch("deliveryId"))
      release = Release.where("remote ->> 'id' = ?", event.fetch("packageId").to_s).first
      release&.update!(remote: release.remote.merge("status" => event["status"].to_s[0, 50]))
    end
    head :accepted
  rescue ActiveRecord::RecordNotUnique
    head :accepted
  rescue JSON::ParserError, KeyError
    head :bad_request
  end
end
