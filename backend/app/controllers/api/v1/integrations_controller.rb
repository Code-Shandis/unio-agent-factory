module Api
  module V1
    class IntegrationsController < BaseController
      # The configured UNIO MCP token belongs to one UNIO tenant, so only the matching Factory organisation may use it.
      before_action :require_linked_organisation, only: :servers

      def health = render(json: UnioMcp.client.health)

      def servers = render(json: UnioMcp.client.mcp_servers(search: params[:search].presence))

      private

      def require_linked_organisation
        return if UnioMcp.linked?(current_org.id)

        problem(403, "unio_mcp.not_linked", "This organisation (#{current_org.id}) is not linked to UNIO MCP. Set UNIO_MCP_ORGANISATION_ID.")
      end
    end
  end
end
