module Api
  module V1
    class TeamsController < BaseController
      before_action :require_admin, except: :index

      def index
        render json: current_org.teams.includes(:users).order(:name).map { |t| { id: t.id, name: t.name, members: t.users.map(&:public_attributes) } }
      end

      def create
        team = current_org.teams.create!(name: params.require(:name))
        audit("team.created", team.name)
        render json: { id: team.id, name: team.name, members: [] }, status: :created
      end

      def add_member
        team = current_org.teams.find(params[:id])
        user = current_org.users.find_by!(email: params.require(:email).to_s.downcase)
        team.team_memberships.find_or_create_by!(user:)
        audit("team.member_added", team.name, email: user.email)
        head :no_content
      end

      def remove_member
        team = current_org.teams.find(params[:id])
        team.team_memberships.where(user_id: params.require(:user_id)).delete_all
        audit("team.member_removed", team.name)
        head :no_content
      end

      def destroy
        team = current_org.teams.find(params[:id])
        ProjectGrant.where(team_id: team.id).delete_all
        team.destroy!
        audit("team.deleted", team.name)
        head :no_content
      end
    end
  end
end
