# Turns a source into embedded chunks. Everything fetched is untrusted text.
class KnowledgeIngest
  MAX_CHUNKS = 5_000
  CHUNK = 1_200
  TEXT_FILES = /\.(md|mdx|txt|rst|adoc|rb|py|ts|tsx|js|jsx|go|rs|java|cs|kt|swift|c|h|cpp|sql|yml|yaml|toml|json)\z/i

  def initialize(source)
    @source = source
    @config = source.config
    @organisation_id = source.project.organisation_id
  end

  def call
    @source.update!(status: "indexing", message: nil)
    chunks = documents.flat_map { |title, text| split(text).map { |part| "#{title}\n#{part}" } }.first(MAX_CHUNKS)
    raise ArgumentError, "The source has no text." if chunks.empty?

    model, vectors = Embeddings.call(chunks)
    KnowledgeSource.transaction do
      ActiveRecord::Base.connection.exec_delete("DELETE FROM knowledge_chunks WHERE source_id = $1", "clear", [ @source.id ])
      chunks.zip(vectors).each do |content, vector|
        ActiveRecord::Base.connection.exec_insert(
          "INSERT INTO knowledge_chunks (source_id, project_id, content, embedding, model) VALUES ($1, $2, $3, $4::vector, $5)",
          "chunk", [ @source.id, @source.project_id, content, Embeddings.literal(vector), model ])
      end
      @source.update!(status: "ready", chunk_count: chunks.size)
    end
  rescue StandardError => e
    @source.update!(status: "failed", message: e.message.to_s[0, 250])
  end

  private

  def split(text)
    text.to_s.encode("UTF-8", invalid: :replace, undef: :replace).delete("\u0000").split(/\n\s*\n/)
      .each_with_object([ +"" ]) do |paragraph, parts|
        paragraph.scan(/.{1,#{CHUNK}}/m) do |piece|
          parts << +"" if parts.last.length + piece.length > CHUNK
          parts.last << piece << "\n\n"
        end
      end.map(&:strip).reject(&:empty?)
  end

  # [[title, text], ...]
  def documents
    case @source.kind
    when "text" then [ [ @source.name, @config.fetch("content") ] ]
    when "pdf" then pdf
    when "rest" then rest
    when "repository" then repository
    when "database" then database
    end
  end

  def pdf
    reader = PDF::Reader.new(StringIO.new(@config.fetch("content").unpack1("m0")))
    reader.pages.first(500).map.with_index(1) { |page, number| [ "#{@source.name} page #{number}", page.text ] }
  end

  def rest
    headers = {}
    headers["Authorization"] = "Bearer #{SecretRef.resolve(@organisation_id, @config['credentialRef'])}" if @config["credentialRef"].present?
    [ [ @source.name, Egress.get(@config.fetch("url"), headers:) ] ]
  end

  def repository
    files = GitRepository.new(@organisation_id, url: @config.fetch("url"), branch: @config["branch"],
      credential_ref: @config["credentialRef"], directory: @config["directory"]).read
    files.select { |path, _| path.match?(TEXT_FILES) }.to_a
  end

  # The connection string is a secret reference, and the query runs in a read-only transaction.
  def database
    connection = PG.connect(SecretRef.resolve(@organisation_id, @config.fetch("credentialRef")))
    begin
      connection.exec("BEGIN TRANSACTION READ ONLY")
      connection.exec("SET LOCAL statement_timeout = '30s'")
      # The extended protocol accepts exactly one statement, so the query cannot end the transaction itself.
      rows = connection.exec_params("SELECT * FROM (#{@config.fetch('query')}\n) AS source LIMIT 5000", [])
      rows.map.with_index(1) { |row, i| [ "#{@source.name} row #{i}", row.map { |k, v| "#{k}: #{v}" }.join("\n") ] }
    ensure
      connection.close
    end
  end
end
