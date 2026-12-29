class AddEnterpriseFeatures < ActiveRecord::Migration[8.1]
  def change
    enable_extension "vector"
    add = ->(name, &block) { create_table(name, id: :uuid, &block) }

    change_column_null :users, :password_digest, true
    add_column :users, :oidc_subject, :string
    add_index :users, :oidc_subject, unique: true

    add_column :projects, :visibility, :string, null: false, default: "organisation"
    add_column :projects, :require_review, :boolean, null: false, default: false
    add_column :projects, :git, :jsonb, null: false, default: {}

    add_column :project_files, :branch, :string, null: false, default: "main"
    remove_index :project_files, %i[project_id path], unique: true
    add_index :project_files, %i[project_id branch path], unique: true

    add.(:branches) do |t|
      t.references :project, type: :uuid, null: false, foreign_key: { on_delete: :cascade }
      t.references :created_by, type: :uuid, null: false, foreign_key: { to_table: :users }
      t.string :name, null: false
      t.jsonb :base_files, null: false
      t.timestamps
      t.index %i[project_id name], unique: true
    end
    add.(:teams) do |t|
      t.references :organisation, type: :uuid, null: false, foreign_key: true
      t.string :name, null: false
      t.timestamps
      t.index %i[organisation_id name], unique: true
    end
    add.(:team_memberships) do |t|
      t.references :team, type: :uuid, null: false, foreign_key: { on_delete: :cascade }
      t.references :user, type: :uuid, null: false, foreign_key: { on_delete: :cascade }
      t.index %i[team_id user_id], unique: true
    end
    add.(:project_grants) do |t|
      t.references :project, type: :uuid, null: false, foreign_key: { on_delete: :cascade }
      t.references :user, type: :uuid, foreign_key: { on_delete: :cascade }
      t.references :team, type: :uuid, foreign_key: { on_delete: :cascade }
      t.string :role, null: false
      t.check_constraint "(user_id IS NULL) <> (team_id IS NULL)", name: "grant_has_one_subject"
    end
    add.(:reviews) do |t|
      t.references :project, type: :uuid, null: false, foreign_key: { on_delete: :cascade }
      t.references :version, type: :uuid, null: false, foreign_key: { on_delete: :cascade }
      t.references :requested_by, type: :uuid, null: false, foreign_key: { to_table: :users }
      t.references :reviewer, type: :uuid, foreign_key: { to_table: :users }
      t.string :status, null: false, default: "pending"
      t.text :comment, null: false, default: ""
      t.timestamps
    end
    add.(:templates) do |t|
      t.references :organisation, type: :uuid, null: false, foreign_key: true
      t.references :author, type: :uuid, null: false, foreign_key: { to_table: :users }
      t.string :name, null: false
      t.string :description, null: false, default: ""
      t.string :category, null: false, default: "general"
      t.string :visibility, null: false, default: "organisation"
      t.jsonb :files, null: false
      t.integer :uses, null: false, default: 0
      t.timestamps
      t.index %i[organisation_id name], unique: true
    end
    add.(:knowledge_sources) do |t|
      t.references :project, type: :uuid, null: false, foreign_key: { on_delete: :cascade }
      t.string :name, null: false
      t.string :kind, null: false
      t.jsonb :config, null: false, default: {}
      t.string :status, null: false, default: "queued"
      t.string :message
      t.integer :chunk_count, null: false, default: 0
      t.timestamps
      t.index %i[project_id name], unique: true
    end
    add.(:knowledge_chunks) do |t|
      t.references :source, type: :uuid, null: false, foreign_key: { to_table: :knowledge_sources, on_delete: :cascade }
      t.references :project, type: :uuid, null: false, foreign_key: { on_delete: :cascade }
      t.text :content, null: false
      t.column :embedding, "vector(384)", null: false
      t.string :model, null: false
    end

    add_column :memory_entries, :kind, :string, null: false, default: "semantic"
    add_column :memory_entries, :embedding, "vector(384)"
    add_column :memory_entries, :model, :string
  end
end
