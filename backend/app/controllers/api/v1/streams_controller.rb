module Api
  module V1
    # Server-sent events: each new trace event as it arrives, then the final state.
    class StreamsController < BaseController
      include ActionController::Live

      def show
        execution = scoped(Execution)
        response.headers["Content-Type"] = "text/event-stream"
        response.headers["Cache-Control"] = "no-store"
        response.headers["X-Accel-Buffering"] = "no"
        sent = 0
        # Bounded so a stream can never pin a server thread; clients reconnect if the run is longer.
        120.times do
          execution = Execution.uncached { Execution.find(execution.id) }
          execution.trace.drop(sent).each { |event| write("trace", event) }
          sent = execution.trace.size
          break unless %w[queued running].include?(execution.status)

          sleep 0.5
          response.stream.write(": keep-alive\n\n")
        end
        write("status", { status: execution.status })
      rescue ActionController::Live::ClientDisconnected, IOError
        nil
      ensure
        response.stream.close if response.committed? || response.headers["Content-Type"] == "text/event-stream"
      end

      private

      def write(event, data) = response.stream.write("event: #{event}\ndata: #{JSON.generate(data)}\n\n")
    end
  end
end
