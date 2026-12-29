class ExecutionJob < ActiveJob::Base
  discard_on ActiveRecord::RecordNotFound

  def perform(id) = ExecutionRunner.new.call(Execution.find(id))
end
