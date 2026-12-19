#!/bin/sh
# Refuses secrets and generated output in git (CONTRIBUTING.md §4).
# Usage: scripts/ci/check-files.sh
set -eu

forbidden="$(git ls-files |
  grep -E '(^|/)(\.env(\..+)?|node_modules/.*|dist/.*|coverage/.*|uploads/.*|\.DS_Store)$' |
  grep -vE '(^|/)\.env\.example$' || true)"

if [ -n "$forbidden" ]; then
  printf '✖ These files must not be committed:\n%s\n' "$forbidden" >&2
  exit 1
fi
