#!/bin/sh
# Checks the migration rules (docs/engineering-standards.md §9). With a base, also checks
# that merged migrations are untouched, that new ones continue the numbering, and that
# docs/data-model.md changes with the schema.
# Usage: scripts/ci/check-migrations.sh [base]
set -eu

base="${1:-}"
failed=0
fail() { echo "✖ $1" >&2; failed=1; }

# 0007 becomes 7. A leading zero would otherwise read as octal.
to_number() { printf '%s' "$1" | sed 's/^0*//; s/^$/0/'; }

for file in db/migrations/*; do
  printf '%s' "$(basename "$file")" | grep -Eq '^[0-9]{4}_[a-z0-9]+(_[a-z0-9]+)*\.sql$' ||
    fail "$file must be named NNNN_what_changed.sql"
done

duplicates="$(ls db/migrations | cut -c1-4 | sort | uniq -d | tr '\n' ' ')"
[ -z "$duplicates" ] || fail "Migration number used twice: $duplicates. Renumber the newer one."

if [ -n "$base" ]; then
  edited="$(git diff --name-only --no-renames --diff-filter=MD "$base...HEAD" -- db/migrations)"
  [ -z "$edited" ] || fail "Merged migrations never change. Add a new one instead of editing: $edited"

  # A new migration must come after every migration already on the base. A lower number would
  # run first on a fresh database, but last on a database that already applied the others.
  last="$(git ls-tree -r --name-only "$base" -- db/migrations | sed 's|.*/||' | cut -c1-4 | sort | tail -n 1)"
  expected=$(($(to_number "${last:-0}") + 1))
  for file in $(git diff --name-only --diff-filter=A "$base...HEAD" -- db/migrations | sort); do
    number="$(basename "$file" | cut -c1-4)"
    case "$number" in *[!0-9]*) continue ;; esac   # a badly named file is reported above
    [ "$(to_number "$number")" -eq "$expected" ] ||
      fail "$file must be numbered $(printf '%04d' "$expected"): numbers continue from the last one on the base, with no gaps"
    expected=$(($(to_number "$number") + 1))
  done

  if [ -n "$(git diff --name-only "$base...HEAD" -- db/migrations)" ] &&
    [ -z "$(git diff --name-only "$base...HEAD" -- docs/data-model.md)" ]; then
    fail "Update docs/data-model.md in the same change as the migration"
  fi
fi

exit "$failed"
