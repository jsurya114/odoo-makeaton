#!/bin/sh
# Enforces feature branch → develop → main (CONTRIBUTING.md §1).
# Usage: scripts/ci/check-target.sh <source-branch> <target-branch>
set -eu

source_branch="$1"
target_branch="$2"

if [ "$target_branch" = main ]; then
  [ "$source_branch" = develop ] && exit 0
  echo "✖ Only develop may open a pull request into main. Target develop instead." >&2
  exit 1
fi

.githooks/check-branch-name "$source_branch"
