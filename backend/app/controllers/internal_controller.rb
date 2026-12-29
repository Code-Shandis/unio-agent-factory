# Called by the runtime during a run, with a token that opens one project's knowledge and nothing else.
class InternalController < ActionController::API
  AUDIENCE = "unio-knowledge"

  def self.token(project_id)
    JWT.encode({ sub: project_id, aud: AUDIENCE, exp: 20.minutes.from_now.to_i }, Rails.configuration.x.jwt_key, "HS256")
  end

  def knowledge
    claims, = JWT.decode(request.authorization.to_s.delete_prefix("Bearer "), Rails.configuration.x.jwt_key, true,
      algorithm: "HS256", aud: AUDIENCE, verify_aud: true, required_claims: %w[exp sub])
    return head :forbidden unless claims["sub"] == params[:project_id]

    model, (vector,) = Embeddings.call([ params.require(:query).to_s[0, 2000] ])
    rows = Embeddings.nearest(<<~SQL, [ claims["sub"], Embeddings.literal(vector), model ])
      SELECT s.name AS source, c.content AS text FROM knowledge_chunks c
      JOIN knowledge_sources s ON s.id = c.source_id
      WHERE c.project_id = $1 AND c.model = $3 ORDER BY c.embedding <=> $2::vector LIMIT 5
    SQL
    render json: { hits: rows }
  rescue JWT::DecodeError
    head :unauthorized
  end
end
