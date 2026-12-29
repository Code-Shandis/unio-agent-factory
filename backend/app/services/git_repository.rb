require "open3"
require "tmpdir"

# Runs the git CLI against a project's remote, in a throwaway clone. No hooks, no shell, no system config.
class GitRepository
  Error = Class.new(StandardError)
  MAX_FILES = 200

  def initialize(organisation_id, url:, branch:, credential_ref: nil, directory: "")
    @url = url.to_s
    @branch = branch.presence || "main"
    @directory = directory.to_s.delete_prefix("/").delete_suffix("/")
    raise Error, "Invalid branch name." unless @branch.match?(%r{\A(?!-)(?!.*\.\.)[A-Za-z0-9._/-]{1,100}\z})
    raise Error, "Invalid directory." unless @directory.empty? || "#{@directory}/x".match?(UnioPackaging::PATH)

    check_url!
    @env = { "GIT_TERMINAL_PROMPT" => "0", "GIT_CONFIG_NOSYSTEM" => "1", "GIT_CONFIG_GLOBAL" => "/dev/null",
             "GIT_ALLOW_PROTOCOL" => allow_file? ? "https:file" : "https" }
    # The token travels in the environment, never in the URL or the process arguments.
    if credential_ref.present?
      header = "Authorization: Basic #{[ "x-access-token:#{SecretRef.resolve(organisation_id, credential_ref)}" ].pack('m0')}"
      @env.merge!("GIT_CONFIG_COUNT" => "1", "GIT_CONFIG_KEY_0" => "http.extraHeader", "GIT_CONFIG_VALUE_0" => header)
    end
  end

  # Text files under the configured directory, keyed by project path.
  def read
    clone do |dir|
      base = File.join(dir, @directory)
      Dir.glob("**/*", File::FNM_DOTMATCH, base: base).sort.each_with_object({}) do |path, files|
        full = File.join(base, path)
        next if path.start_with?(".git/") || File.symlink?(full) || !File.file?(full) || File.size(full) > ProjectFile::MAX_BYTES
        next unless path.match?(UnioPackaging::PATH)

        content = File.binread(full).force_encoding(Encoding::UTF_8)
        files[path] = content if content.valid_encoding? && !content.include?("\u0000")
        raise Error, "The repository has more than #{MAX_FILES} files." if files.size > MAX_FILES
      end
    end
  end

  # Makes the configured directory match the project and pushes one commit. Returns the commit id.
  def write(files, message:, author:)
    clone do |dir|
      base = File.join(dir, @directory)
      raise Error, "The directory is a symbolic link." if File.symlink?(base)

      git(dir, "rm", "-r", "-q", "--ignore-unmatch", "--", @directory) unless @directory.empty?
      files.each do |path, content|
        target = File.expand_path(path, base)
        raise Error, "Unsafe path #{path}." unless target.start_with?(File.expand_path(base) + "/") && !path.start_with?(".git/")

        ancestors = path.split("/").each_with_object([]) { |part, list| list << File.join(list.last || base, part) }
        raise Error, "#{path} goes through a symbolic link." if ancestors.any? { |a| File.symlink?(a) }

        FileUtils.mkdir_p(File.dirname(target))
        File.write(target, content)
      end
      git(dir, "add", "-A")
      if git(dir, "status", "--porcelain").present?
        git(dir, "-c", "user.name=#{author}", "-c", "user.email=#{author}", "commit", "-q", "-m", message)
        git(dir, "push", "-q", "origin", "HEAD:refs/heads/#{@branch}")
      end
      git(dir, "rev-parse", "HEAD").strip
    end
  end

  private

  def allow_file? = ENV["UNIO_GIT_ALLOW_FILE"] == "true"

  def check_url!
    return if allow_file? && @url.start_with?("file://")

    Egress.check!(@url)
  rescue Egress::Blocked, URI::Error => e
    raise Error, e.message
  end

  def clone
    Dir.mktmpdir do |dir|
      git(dir, "clone", "-q", "--depth", "1", "--no-single-branch", "--", @url, dir)
      if git(dir, "ls-remote", "--heads", "origin", @branch).present?
        git(dir, "checkout", "-q", "-B", @branch, "origin/#{@branch}")
      else
        git(dir, "checkout", "-q", "--orphan", @branch) 
      end
      yield dir
    end
  end

  def git(dir, *args)
    out, err, status = Open3.capture3(@env, "timeout", "60", "git", "-C", dir, "-c", "core.hooksPath=/dev/null", "-c", "http.followRedirects=false", *args)
    raise Error, "git #{args.reject { |a| a.start_with?('-') }.first} failed: #{err.lines.last.to_s.strip[0, 200]}" unless status.success?

    out
  end
end
