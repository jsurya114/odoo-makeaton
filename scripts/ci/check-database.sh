#!/bin/sh
# Builds the schema on an empty database and proves the hard rules hold.
# Connects with the standard PGHOST, PGUSER, PGPASSWORD and PGDATABASE variables.
# Usage: PGDATABASE=<empty-database> scripts/ci/check-database.sh
set -eu

for file in db/migrations/*.sql db/seeds/*.sql; do
  echo "Applying $file"
  psql -X --quiet --set ON_ERROR_STOP=1 --file "$file"
done

# The check script reports a broken rule as a FAIL row, not as an error, so read its output.
results="$(psql -X --set ON_ERROR_STOP=1 --file db/checks/check_constraints.sql)"
printf '%s\n' "$results"

if printf '%s\n' "$results" | grep -Eq '^ *FAIL '; then
  echo "✖ The database no longer enforces every hard rule (see the FAIL rows above)" >&2
  exit 1
fi
if ! printf '%s\n' "$results" | grep -Eq '^ *PASS '; then
  echo "✖ check_constraints.sql reported no results" >&2
  exit 1
fi
