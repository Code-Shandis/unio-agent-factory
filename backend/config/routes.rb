Rails.application.routes.draw do
  get "health/live", to: "ops#live"
  get "health/ready", to: "ops#ready"
  get "metrics", to: "ops#metrics"
  post "webhooks/unio-mcp", to: "webhooks#unio"
  post "internal/knowledge/:project_id", to: "internal#knowledge"
  get "openapi/v1.json", to: "ops#openapi", format: false

  namespace :api do
    namespace :v1 do
      post "auth/register", to: "auth#register"
      post "auth/login", to: "auth#login"
      get "auth/me", to: "auth#me"
      get "users", to: "auth#users"
      post "users", to: "auth#create_user"
      get "audit", to: "auth#audit_log"

      get "auth/providers", to: "sso#show"
      get "auth/oidc/start", to: "sso#start"
      get "auth/oidc/callback", to: "sso#callback"
      post "auth/sso", to: "sso#session_token"

      resources :teams, only: %i[index create destroy] do
        member do
          post "members", action: :add_member
          delete "members", action: :remove_member
        end
      end
      resources :templates, only: %i[index show create destroy]

      resources :projects, only: %i[index create show destroy] do
        member do
          get "files", to: "files#index"
          put "files", to: "files#update"
          delete "files", to: "files#destroy"
          get "validation"
          post "validation"
          get "export"
          post "discover"
          get "memory"
          delete "memory", action: :clear_memory
        end
        resources :branches, only: %i[index create destroy] do
          member { post "merge" }
        end
        resources :reviews, only: %i[index create]
        resources :grants, only: %i[index create destroy]
        put "access", to: "grants#update"
        resource :git, only: %i[show update], controller: "git" do
          post "push"
          post "pull"
        end
        get "knowledge", to: "knowledge#index"
        post "knowledge", to: "knowledge#create"
        post "knowledge/:id_source/refresh", to: "knowledge#refresh"
        delete "knowledge/:id_source", to: "knowledge#destroy"
        resources :versions, only: %i[index show create] do
          member { post "restore" }
        end
        resources :executions, only: %i[index create]
        resources :releases, only: %i[index create]
        resources :proposals, only: %i[index create]
      end
      resources :executions, only: %i[show] do
        member do
          post "approve"
          post "cancel"
          post "replay"
          post "pause"
          get "stream", to: "streams#show"
        end
      end
      resources :reviews, only: %i[update]
      resources :releases, only: [] do
        member do
          get "package"
          post "approve"
          post "publish"
          post "deploy"
          post "sync"
        end
      end
      resources :proposals, only: [] do
        member do
          post "apply"
          post "reject"
        end
      end
      get "integrations/unio/health", to: "integrations#health"
      get "integrations/unio/servers", to: "integrations#servers"
    end
  end
end
