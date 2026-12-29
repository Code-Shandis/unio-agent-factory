#!/usr/bin/env sh
# Backend + packaging + adapter tests against real PostgreSQL and the real runtime. Run from the repository root.
set -eu
export MSYS_NO_PATHCONV=1
NET=unio-factory-test
cleanup() { docker rm -f unio-test-db unio-test-runtime >/dev/null 2>&1 || true; docker network rm $NET >/dev/null 2>&1 || true; }
trap cleanup EXIT
cleanup
docker network create $NET >/dev/null
docker build -q -f infrastructure/docker/runtime.Dockerfile -t unio-factory/runtime:test . >/dev/null
docker build -q --target build -f infrastructure/docker/backend.Dockerfile -t unio-factory/backend:test . >/dev/null
docker run -d --name unio-test-db --network $NET -e POSTGRES_PASSWORD=test -e POSTGRES_DB=factory pgvector/pgvector:pg17 >/dev/null
docker run -d --name unio-test-runtime --network $NET -e RUNTIME_TOKEN=test-runtime-token-0123456789 unio-factory/runtime:test >/dev/null
until docker exec unio-test-db pg_isready -h 127.0.0.1 -U postgres >/dev/null 2>&1; do sleep 1; done
ROOT="$(pwd -W 2>/dev/null || pwd)"
docker run --rm --network $NET -v "$ROOT:/src:ro" \
  -e RAILS_ENV=test -e DATABASE_URL=postgres://postgres:test@unio-test-db:5432/factory \
  -e RUNTIME_URL=http://unio-test-runtime:8090 -e RUNTIME_TOKEN=test-runtime-token-0123456789 \
  unio-factory/backend:test sh -c '
    unset BUNDLE_FROZEN
    cp -r /src/agent-packaging /src/integrations /src/backend /tmp/ && mkdir -p /tmp/w && cd /tmp && mv agent-packaging integrations backend w/ && cd w/backend
    export BUNDLE_GEMFILE=/tmp/w/backend/Gemfile
    bundle exec ruby bin/rails db:migrate && bundle exec ruby test/enterprise_test.rb &&
    bundle exec ruby /tmp/w/agent-packaging/test/packaging_test.rb && bundle exec ruby /tmp/w/integrations/unio-mcp/test/adapter_test.rb'
