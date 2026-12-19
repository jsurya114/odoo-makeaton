#!/bin/sh
# Refuses files that must not be in git, by name: .env files, dependencies, build output and
# uploads (CONTRIBUTING.md §4). It does not read file contents, so it is not a secret scanner:
# a credential written into ordinary source or .env.example would pass. With a base, it also
# checks every new commit, because a file that was added and then deleted stays in the history.
# Usage: scripts/ci/check-files.sh [base]
set -eu

base="${1:-}"

# -z stops git from quoting unusual file names, which would hide them from the pattern.
list_files() {
  git ls-files -z
  # -m also lists files that only a merge commit brought in.
  [ -z "$base" ] || git log -m -z --format= --name-only --no-renames --diff-filter=A "$base..HEAD"
}

forbidden="$(list_files | tr '\0' '\n' | sort -u |
  grep -E '(^|/)(\.env(\..+)?|node_modules/.*|dist/.*|coverage/.*|uploads/.*|\.DS_Store)$' |
  grep -vE '(^|/)\.env\.example$' || true)"

if [ -n "$forbidden" ]; then
  printf '✖ These files must not be committed, not even in an earlier commit:\n%s\n' "$forbidden" >&2
  echo "  Replace any secret they held, then remove them from the branch (CONTRIBUTING.md §9)." >&2
  exit 1
fi
