module Api
  module V1
    class ReviewsController < BaseController
      def index = render(json: project.reviews.includes(:version, :requested_by, :reviewer).order(created_at: :desc).map(&:summary))

      # Asks for a review of the current content of main.
      def create
        version = Version.snapshot!(project, current_user, "Review request")
        review = project.reviews.create!(version:, requested_by: current_user, comment: params[:comment].to_s[0, 2000])
        audit("review.requested", project.name, version: version.number)
        render json: review.summary, status: :created
      end

      def update
        review = scoped(Review)
        status = params.require(:status)
        return problem(422, "validation", "status must be approved or changes_requested.") unless %w[approved changes_requested].include?(status)
        return problem(403, "forbidden", "You cannot review your own request.") if review.requested_by_id == current_user.id

        review.with_lock do
          return problem(409, "review.state", "This review is already decided.") unless review.status == "pending"

          review.update!(status:, reviewer: current_user, comment: params[:comment].to_s[0, 2000])
        end
        audit("review.#{status}", review.id)
        render json: review.summary
      end
    end
  end
end
