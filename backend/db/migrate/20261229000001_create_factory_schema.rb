class CreateFactorySchema < ActiveRecord::Migration[8.1]
  def change
    enable_extension "pgcrypto"

    table = ->(name, &block) { create_table(name, id: :uuid, &block) }

    table.(:organisations) do |t|
      t.string :name, null: false
      t.timestamps
    end
    table.(:users) do |t|
      t.references :organisation, type: :uuid, null: false, foreign_key: true
      t.string :email, null: false, index: { unique: true }
      t.string :password_digest, null: false
      t.string :role, null: false, default: "developer"
      t.timestamps
    end
    table.(:projects) do |t|
      t.references :organisation, type: :uuid, null: false, foreign_key: true
      t.references :owner, type: :uuid, null: false, foreign_key: { to_table: :users }
      t.string :name, null: false
      t.timestamps
      t.index %i[organisation_id name], unique: true
    end
    table.(:project_files) do |t|
      t.references :project, type: :uuid, null: false, foreign_key: { on_delete: :cascade }
      t.string :path, null: false
      t.text :content, null: false, default: ""
      t.integer :lock_version, null: false, default: 0
      t.timestamps
      t.index %i[project_id path], unique: true
    end
    table.(:versions) do |t|
      t.references :project, type: :uuid, null: false, foreign_key: { on_delete: :cascade }
      t.references :author, type: :uuid, null: false, foreign_key: { to_table: :users }
      t.integer :number, null: false
      t.string :message, null: false
      t.jsonb :files, null: false
      t.string :digest, null: false
      t.datetime :created_at, null: false
      t.index %i[project_id number], unique: true
    end
    table.(:executions) do |t|
      t.references :project, type: :uuid, null: false, foreign_key: { on_delete: :cascade }
      t.references :user, type: :uuid, null: false, foreign_key: true
      t.string :kind, null: false
      t.string :status, null: false, default: "queued"
      t.text :input, null: false, default: ""
      t.jsonb :request, null: false, default: {}
      t.jsonb :result, null: false, default: {}
      t.jsonb :trace, null: false, default: []
      t.string :digest, null: false
      t.string :runtime_id
      t.timestamps
    end
    table.(:releases) do |t|
      t.references :project, type: :uuid, null: false, foreign_key: { on_delete: :cascade }
      t.references :version, type: :uuid, null: false, foreign_key: true
      t.references :requested_by, type: :uuid, null: false, foreign_key: { to_table: :users }
      t.references :approved_by, type: :uuid, foreign_key: { to_table: :users }
      t.string :status, null: false, default: "built"
      t.string :agent_version, null: false
      t.string :checksum, null: false
      t.binary :package, null: false
      t.jsonb :manifest, null: false
      t.jsonb :remote, null: false, default: {}
      t.string :message
      t.timestamps
      t.index %i[project_id agent_version], unique: true
    end
    table.(:proposals) do |t|
      t.references :project, type: :uuid, null: false, foreign_key: { on_delete: :cascade }
      t.references :execution, type: :uuid, null: false, foreign_key: { on_delete: :cascade }
      t.string :status, null: false, default: "pending"
      t.string :base_digest, null: false
      t.text :summary, null: false, default: ""
      t.jsonb :file_changes, null: false, default: []
      t.jsonb :issues, null: false, default: []
      t.timestamps
    end
    table.(:memory_entries) do |t|
      t.references :project, type: :uuid, null: false, foreign_key: { on_delete: :cascade }
      t.text :content, null: false
      t.datetime :expires_at, null: false
      t.datetime :created_at, null: false
    end
    table.(:audit_events) do |t|
      t.references :organisation, type: :uuid, null: false, foreign_key: true
      t.uuid :user_id
      t.string :action, null: false
      t.string :subject
      t.jsonb :details, null: false, default: {}
      t.datetime :created_at, null: false
    end
    create_table(:webhook_receipts) do |t|
      t.string :delivery_id, null: false, index: { unique: true }
      t.datetime :created_at, null: false
    end
  end
end
