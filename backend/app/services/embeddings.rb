# Vectors come from the runtime, which holds the provider keys. Stored with pgvector and compared by cosine distance.
module Embeddings
  module_function

  def call(texts, runtime: RuntimeClient.new)
    model = nil
    vectors = texts.each_slice(128).flat_map do |slice|
      result = runtime.embed(slice)
      model = result.fetch("model")
      result.fetch("vectors")
    end
    [ model, vectors ]
  end

  def literal(vector) = "[#{vector.map { |v| Float(v) }.join(',')}]"

  def nearest(sql, binds)
    ActiveRecord::Base.connection.exec_query(sql, "nearest", binds).to_a
  end
end
