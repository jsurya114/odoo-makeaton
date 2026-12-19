#!/bin/sh
# Runs the commit-msg hook on every new commit, for anyone whose clone has no hooks.
# Usage: scripts/ci/check-commits.sh <base>
set -eu

base="$1"
message="$(mktemp)"
trap 'rm -f "$message"' EXIT
failed=0

for commit in $(git rev-list --no-merges "$base..HEAD"); do
  git log -1 --format=%B "$commit" > "$message"
  if ! .githooks/commit-msg "$message"; then
    echo "  Commit: $commit" >&2
    failed=1
  fi
done

exit "$failed"
