#!/bin/sh
# Enforces feature branch → develop → main (CONTRIBUTING.md §1).
# Usage: scripts/ci/check-target.sh <source-branch> <target-branch> <source-repo> <target-repo>
set -eu

source_branch="$1"
target_branch="$2"
source_repo="$3"
target_repo="$4"

if [ "$target_branch" = main ]; then
  # The repository is public, so a fork could also call its branch "develop".
  [ "$source_branch" = develop ] && [ "$source_repo" = "$target_repo" ] && exit 0
  echo "✖ Only this repository's develop may open a pull request into main. Target develop instead." >&2
  exit 1
fi

.githooks/check-branch-name "$source_branch"
