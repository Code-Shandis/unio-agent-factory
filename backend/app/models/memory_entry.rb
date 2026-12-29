class MemoryEntry < ApplicationRecord
  # Read and written through SQL in Memory; Active Record has no type for pgvector.
  self.ignored_columns += %w[embedding]
end
