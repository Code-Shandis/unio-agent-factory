# Three-way merge by whole file: a path changed differently on both sides is a conflict for a person to resolve.
module Merge
  module_function

  def call(base:, ours:, theirs:, resolutions: {})
    merged = {}
    conflicts = []
    (base.keys | ours.keys | theirs.keys).sort.each do |path|
      b, o, t = base[path], ours[path], theirs[path]
      value =
        if o == t then o
        elsif o == b then t
        elsif t == b then o
        elsif resolutions[path] == "ours" then o
        elsif resolutions[path] == "theirs" then t
        else
          conflicts << { path:, base: b, ours: o, theirs: t }
          o
        end
      merged[path] = value unless value.nil?
    end
    [ merged, conflicts ]
  end
end
