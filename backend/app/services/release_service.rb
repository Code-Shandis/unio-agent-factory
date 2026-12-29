# Release pipeline. Each gate applies to the exact content digest being released.
module ReleaseService
  Blocked = Class.new(StandardError)

  module_function

  def build(project, user)
    files = project.file_map
    errors = UnioPackaging::Validator.call(files).select { |i| i.severity == "error" }
    raise Blocked, "Validation failed: #{errors.map(&:message).join(' ')}" if errors.any?

    spec = UnioPackaging.parse_spec(files)
    providers = [spec.dig("intelligence", "provider"), *Array(spec["team"]).map { |m| m.dig("intelligence", "provider") }]
    raise Blocked, "Agents using the scripted test provider cannot be released." if providers.include?("scripted")

    digest = UnioPackaging.digest(files)
    test = project.executions.where(kind: "test", digest:, status: "succeeded").order(:created_at).last
    raise Blocked, "Run the evaluation suite on this exact content and pass it before building." unless test

    if project.require_review && !project.reviews.joins(:version).where(status: "approved", versions: { digest: }).exists?
      raise Blocked, "This project requires an approved review of this exact content."
    end

    version = Version.snapshot!(project, user, "Release #{spec.dig('identity', 'version')}")
    raise Blocked, "The project changed during the build. Try again." unless version.digest == digest

    package = UnioPackaging::Exporters.call("unio", version.files)
    archive = UnioPackaging::Exporters.zip(package)
    manifest = JSON.parse(package.fetch("manifest.json")).merge(
      "organisationId" => project.organisation_id, "owner" => project.owner.email,
      "evidence" => { "testExecutionId" => test.id, "passed" => test.result["passedCount"], "total" => test.result["total"] })
    project.releases.create!(version:, requested_by: user, agent_version: spec.dig("identity", "version"),
      checksum: Digest::SHA256.hexdigest(archive), package: archive, manifest:)
  end

  def approve(release, user)
    raise Blocked, "Only a built release can be approved." unless release.status == "built"
    if ENV["REQUIRE_SEPARATE_APPROVER"] == "true" && release.requested_by_id == user.id
      raise Blocked, "A different administrator must approve this release."
    end

    release.update!(status: "approved", approved_by: user)
  end
end
