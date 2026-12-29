# What a user may do with one project. Organisation admins and the owner can do everything. A restricted
# project is visible only through a grant; otherwise the organisation role applies, raised by any grant.
module Access
  Forbidden = Class.new(StandardError)
  RANK = { "viewer" => 1, "developer" => 2, "admin" => 3 }.freeze

  module_function

  def role(user, project)
    return "admin" if user.role == "admin" || project.owner_id == user.id

    teams = TeamMembership.where(user_id: user.id).select(:team_id)
    granted = project.project_grants.where(user_id: user.id).or(project.project_grants.where(team_id: teams)).pluck(:role)
    granted << user.role if project.visibility == "organisation"
    granted.max_by { |r| RANK.fetch(r) }
  end

  def visible(user)
    projects = user.organisation.projects
    return projects if user.role == "admin"

    teams = TeamMembership.where(user_id: user.id).select(:team_id)
    granted = ProjectGrant.where(user_id: user.id).or(ProjectGrant.where(team_id: teams)).select(:project_id)
    projects.where(visibility: "organisation").or(projects.where(owner_id: user.id)).or(projects.where(id: granted))
  end
end
