#!/usr/bin/env bash
# Creates a fresh test database with the Supabase stub + migrations, then runs the DB tests.
# Usage: PGURL=postgresql://postgres@localhost:5432 ./scripts/test-db.sh
set -euo pipefail
PGURL="${PGURL:-postgresql://postgres@localhost:5432}"
DB="payfollow_test"
psql "$PGURL/postgres" -v ON_ERROR_STOP=1 -q -c "drop database if exists $DB" -c "create database $DB"
psql "$PGURL/$DB" -v ON_ERROR_STOP=1 -q -f tests/db/supabase-stub.sql
for f in supabase/migrations/*.sql; do psql "$PGURL/$DB" -v ON_ERROR_STOP=1 -q -f "$f"; done
TEST_DATABASE_URL="$PGURL/$DB" npx vitest run tests/db
