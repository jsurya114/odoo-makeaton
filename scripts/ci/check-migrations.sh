#!/bin/sh
# Checks the migration rules (docs/engineering-standards.md §9). With a base, also checks
# that merged migrations are untouched and that docs/data-model.md changes with the schema.
# Usage: scripts/ci/check-migrations.sh [base]
set -eu

base="${1:-}"
failed=0
fail() { echo "✖ $1" >&2; failed=1; }

for file in db/migrations/*; do
  printf '%s' "$(basename "$file")" | grep -Eq '^[0-9]{4}_[a-z0-9]+(_[a-z0-9]+)*\.sql$' ||
    fail "$file must be named NNNN_what_changed.sql"
done

duplicates="$(ls db/migrations | cut -c1-4 | sort | uniq -d | tr '\n' ' ')"
[ -z "$duplicates" ] || fail "Migration number used twice: $duplicates. Renumber the newer one."

if [ -n "$base" ]; then
  edited="$(git diff --name-only --no-renames --diff-filter=MD "$base...HEAD" -- db/migrations)"
  [ -z "$edited" ] || fail "Merged migrations never change. Add a new one instead of editing: $edited"

  if [ -n "$(git diff --name-only "$base...HEAD" -- db/migrations)" ] &&
    [ -z "$(git diff --name-only "$base...HEAD" -- docs/data-model.md)" ]; then
    fail "Update docs/data-model.md in the same change as the migration"
  fi
fi

exit "$failed"
