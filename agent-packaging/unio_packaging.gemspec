Gem::Specification.new do |s|
  s.name = "unio_packaging"
  s.version = "0.1.0"
  s.summary = "Canonical UNIO agent specification, validation and target-specific packaging"
  s.authors = ["UNIO"]
  s.files = Dir["lib/**/*.rb"]
  s.required_ruby_version = ">= 3.3"
  s.add_dependency "rubyzip", ">= 2.3"
  s.license = "Apache-2.0"
end
