# The database image moved from Alpine (musl) to Debian (glibc) to get pgvector. Text indexes built under
# one collation library must be rebuilt under the other. Harmless on a new database.
class ReindexAfterImageChange < ActiveRecord::Migration[8.1]
  disable_ddl_transaction!

  def up = execute("REINDEX DATABASE")
  def down = nil
end
