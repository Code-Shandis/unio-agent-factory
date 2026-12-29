# Semantic memory holds facts the agent saved; episodic memory holds what happened in earlier runs.
module Memory
  module_function

  def remember(project, kind, content, days)
    model, (vector,) = Embeddings.call([ content ])
    entry = project.memory_entries.create!(kind:, content:, model:, expires_at: days.days.from_now)
    ActiveRecord::Base.connection.exec_update("UPDATE memory_entries SET embedding = $1::vector WHERE id = $2", "embed",
      [ Embeddings.literal(vector), entry.id ])
  end

  def recall(project, query)
    return [] unless project.memory_entries.where("expires_at > ?", Time.current).exists?

    model, (vector,) = Embeddings.call([ query.to_s[0, 4000] ])
    { "semantic" => 20, "episodic" => 5 }.flat_map do |kind, limit|
      Embeddings.nearest(<<~SQL, [ project.id, kind, Embeddings.literal(vector), model, limit ]).map { |r| r["content"] }
        SELECT content FROM memory_entries
        WHERE project_id = $1 AND kind = $2 AND expires_at > now()
        ORDER BY CASE WHEN model = $4 THEN embedding <=> $3::vector ELSE 2 END NULLS LAST, created_at DESC LIMIT $5
      SQL
    end
  end
end
