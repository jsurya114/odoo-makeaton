#!/bin/sh
# A pull request title follows the commit header format (CONTRIBUTING.md §5).
# Usage: scripts/ci/check-title.sh "<title>"
set -eu

message="$(mktemp)"
trap 'rm -f "$message"' EXIT

# The hook also wants a body for feat and fix, and extra lines for breaking changes
# and reverts. A title has none of those, so add them and let it judge the header.
printf '%s\n\nTitle check.\nThis reverts commit 0000000.\n\nBREAKING CHANGE: title check\n' "$1" > "$message"
.githooks/commit-msg "$message"
