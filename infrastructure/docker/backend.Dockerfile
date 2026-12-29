# Build context: repository root.
FROM ruby:4.0-slim AS build
RUN apt-get update -qq && apt-get install -y --no-install-recommends build-essential libpq-dev libyaml-dev git
ENV BUNDLE_PATH=/usr/local/bundle
WORKDIR /app/backend
COPY agent-packaging ../agent-packaging
COPY integrations/unio-mcp ../integrations/unio-mcp
COPY backend/Gemfile* ./
RUN bundle install --jobs 4

FROM ruby:4.0-slim
RUN apt-get update -qq && apt-get install -y --no-install-recommends libpq5 libyaml-0-2 git ca-certificates && rm -rf /var/lib/apt/lists/* \
 && useradd --system --uid 1654 --no-create-home app
ENV BUNDLE_PATH=/usr/local/bundle RAILS_ENV=production
WORKDIR /app/backend
COPY --from=build /usr/local/bundle /usr/local/bundle
COPY agent-packaging ../agent-packaging
COPY integrations/unio-mcp ../integrations/unio-mcp
COPY backend ./
USER app
EXPOSE 8080
CMD ["bundle", "exec", "puma", "-C", "config/puma.rb"]
