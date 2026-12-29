class IngestJob < ActiveJob::Base
  discard_on ActiveRecord::RecordNotFound

  def perform(id) = KnowledgeIngest.new(KnowledgeSource.find(id)).call
end
