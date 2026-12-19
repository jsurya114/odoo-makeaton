#!/bin/sh
# Checks the work journal rules (docs/journal/README.md). With a base, also checks that
# the change adds an entry and leaves the older ones alone.
# Usage: scripts/ci/check-journal.sh [base]
set -eu

base="${1:-}"
failed=0
fail() { echo "✖ $1" >&2; failed=1; }

for file in docs/journal/*.md; do
  name="$(basename "$file")"
  [ "$name" = README.md ] && continue

  if ! printf '%s' "$name" | grep -Eq '^[0-9]{4}-[0-9]{2}-[0-9]{2}-J[0-9]{3}-[a-z0-9]+(-[a-z0-9]+)*\.md$'; then
    fail "$name must be named YYYY-MM-DD-JNNN-short-topic.md"
    continue
  fi

  number="$(printf '%s' "$name" | cut -c13-15)"
  head -n 1 "$file" | grep -q "^# J-$number: " || fail "$name must start with '# J-$number: '"
  grep -q '^- Database and migrations: .' "$file" || fail "$name must state its database impact"
done

duplicates="$(ls docs/journal | grep -oE '\-J[0-9]{3}-' | sort | uniq -d | tr '\n-' '  ')"
[ -z "$duplicates" ] || fail "Journal number used twice: $duplicates. Renumber your entry."

if [ -n "$base" ]; then
  git diff --name-only --diff-filter=A "$base...HEAD" -- docs/journal | grep -q . ||
    fail "Add a journal entry for this change (docs/journal/README.md)"

  # Renames are allowed, because clashing numbers are fixed by renumbering.
  changed="$(git diff --name-only -M --diff-filter=MD "$base...HEAD" -- 'docs/journal/*-J*.md')"
  [ -z "$changed" ] || fail "Journal entries are append-only. Add a new entry instead of changing: $changed"
fi

exit "$failed"
