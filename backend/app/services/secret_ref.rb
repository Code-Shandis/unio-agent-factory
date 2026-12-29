# Same references and naming as the runtime: env:NAME resolves to UNIO_SECRET_<ORG HEX>_<NAME>.
module SecretRef
  module_function

  def resolve(organisation_id, ref)
    name = ref.to_s[/\Aenv:([A-Z0-9_]{1,64})\z/, 1]
    raise ArgumentError, "Credential references must be env:NAME." unless name

    ENV["UNIO_SECRET_#{organisation_id.delete('-').upcase}_#{name}"] || raise(ArgumentError, "Secret '#{name}' is not provisioned for this organisation.")
  end
end
