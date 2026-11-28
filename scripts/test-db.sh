#!/usr/bin/env bash
# Repeatable, ISOLATED, NON-PERSISTENT local test database for BZNSS 2.0.
# Spins a throwaway Postgres (pgvector/pgvector:pg16 — same major as the platform
# and the CI service in .github/workflows/pr1-validation.yml), applies the real
# Prisma migrations, and runs the full Vitest suite incl. the DB-backed tests.
#
#   bash scripts/test-db.sh up      # create container + migrate + (optional) test
#   bash scripts/test-db.sh test    # run full vitest against the test DB
#   bash scripts/test-db.sh down    # stop + remove container (data gone)
#
# Requires: Docker daemon RUNNING (start Docker Desktop first). NEVER points at the
# deployed Coolify database. Credentials below are throwaway LOCAL TEST values
# (same as the committed CI workflow) — not production secrets.
set -euo pipefail

NAME="${NAME:-nx-iwork-testdb}"
IMAGE="${IMAGE:-pgvector/pgvector:pg16}"
PORT="${PORT:-5433}"           # 5433 to avoid clashing with a local 5432
PGUSER="${PGUSER:-postgres}"
PGPASS="${PGPASS:-postgres}"
PGDB="${PGDB:-bznss_test}"
export DATABASE_URL="postgresql://${PGUSER}:${PGPASS}@localhost:${PORT}/${PGDB}"
export ACTIVITY_TEST_DATABASE_URL="$DATABASE_URL"
export TEST_DATABASE_URL="$DATABASE_URL"

cmd="${1:-up}"

require_docker() {
  if ! docker info >/dev/null 2>&1; then
    echo "ERROR: Docker daemon is not running. Start Docker Desktop, then re-run." >&2
    exit 1
  fi
}

case "$cmd" in
  up)
    require_docker
    docker rm -f "$NAME" >/dev/null 2>&1 || true
    echo "starting $IMAGE as $NAME on :$PORT ..."
    docker run -d --name "$NAME" \
      -e POSTGRES_USER="$PGUSER" -e POSTGRES_PASSWORD="$PGPASS" -e POSTGRES_DB="$PGDB" \
      -p "${PORT}:5432" "$IMAGE" >/dev/null
    echo -n "waiting for postgres"
    for _ in $(seq 1 30); do
      if docker exec "$NAME" pg_isready -U "$PGUSER" >/dev/null 2>&1; then echo " ready"; break; fi
      echo -n "."; sleep 1
    done
    echo "applying prisma migrations (migrate deploy) ..."
    npx prisma migrate deploy
    echo "DB ready. DATABASE_URL=$DATABASE_URL"
    ;;
  test)
    require_docker
    echo "running full vitest against the test DB ..."
    npx vitest run
    ;;
  down)
    docker rm -f "$NAME" >/dev/null 2>&1 && echo "removed $NAME (data gone)" || echo "no container to remove"
    ;;
  *)
    echo "usage: bash scripts/test-db.sh [up|test|down]" >&2; exit 2;;
esac
