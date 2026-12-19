#!/bin/sh
# Proves that each CI script refuses what it should and accepts what it should, using
# throwaway repositories. Run it after changing any script in scripts/ci.
# Usage: scripts/ci/test.sh
set -eu

root="$(cd "$(dirname "$0")/../.." && pwd)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
failures=0

# expect <pass|fail> <label> <command...>
expect() {
  want="$1"; label="$2"; shift 2
  if "$@" >/dev/null 2>&1; then got=pass; else got=fail; fi
  if [ "$got" = "$want" ]; then
    echo "  ok     $label"
  else
    echo "  WRONG  $label (wanted $want, got $got)"
    failures=$((failures + 1))
  fi
}

# A new repository with the real scripts and hooks and one commit to compare against.
new_repo() {
  rm -rf "$work/repo"; mkdir -p "$work/repo"; cd "$work/repo"
  git init -q; git config user.name test; git config user.email test@example.invalid
  git config commit.gpgsign false
  mkdir -p scripts .githooks db/migrations docs/journal
  cp -R "$root/scripts/ci" scripts/
  cp "$root/.githooks/commit-msg" "$root/.githooks/scopes" "$root/.githooks/check-branch-name" .githooks/
  printf -- '-- baseline\n' > db/migrations/0001_initial.sql
  printf 'model\n' > docs/data-model.md
  printf '# J-001: First\n\n- Database and migrations: None.\n' > docs/journal/2026-12-19-J001-first.md
  git add -A; git commit -q -m "chore(repo): baseline"
  base="$(git rev-parse HEAD)"
}
save() { git add -A -f; git commit -q -m "$1"; }

echo "Target and branch name"
new_repo
expect fail "a feature branch into main"        scripts/ci/check-target.sh feat/x main o/r o/r
expect pass "develop into main"                 scripts/ci/check-target.sh develop main o/r o/r
expect fail "a fork's develop into main"        scripts/ci/check-target.sh develop main fork/r o/r
expect pass "a feature branch into develop"     scripts/ci/check-target.sh feat/x develop o/r o/r
expect fail "a badly named branch"              scripts/ci/check-target.sh Feature/My_Work develop o/r o/r

echo "Pull request title"
expect pass "a feature title"                   scripts/ci/check-title.sh "feat(repo): add the booking board"
expect pass "a breaking change title"           scripts/ci/check-title.sh "feat(repo)!: change the outbox"
expect fail "a vague title"                     scripts/ci/check-title.sh "update"
expect fail "an unknown scope"                  scripts/ci/check-title.sh "feat(nothing): add x"
expect fail "a generated merge title"           scripts/ci/check-title.sh "Merge arbitrary text that does not follow conventions"
expect fail "an autosquash title"               scripts/ci/check-title.sh "fixup! final"
expect fail "a generated revert title"          scripts/ci/check-title.sh 'Revert "feat: x"'
expect fail "shell code in a title"             scripts/ci/check-title.sh '$(touch pwned) `touch pwned`'
[ ! -e pwned ] || { echo "  WRONG  a title was executed"; failures=$((failures + 1)); }

echo "Commit messages"
new_repo; git commit -q --allow-empty -m "feat(repo): add a thing" -m "Body text."
expect pass "a good commit"                     scripts/ci/check-commits.sh "$base"
git commit -q --allow-empty -m "Fixed bug"
expect fail "a vague commit"                    scripts/ci/check-commits.sh "$base"

echo "Forbidden files"
new_repo; printf 'A=1\n' > .env.example; save "chore(repo): example"
expect pass ".env.example"                      scripts/ci/check-files.sh "$base"
printf 'A=1\n' > .env; save "chore(repo): env"
expect fail "a committed .env"                  scripts/ci/check-files.sh "$base"
git rm -q .env; save "chore(repo): remove env"
expect fail "a .env added then deleted"         scripts/ci/check-files.sh "$base"
new_repo; git switch -q -c side; git commit -q --allow-empty -m "chore(repo): side"; git switch -q -
git merge -q --no-ff --no-commit side >/dev/null 2>&1; printf 'A=1\n' > .env; git add -f .env; git commit -q -m "Merge side"
git rm -q .env; save "chore(repo): remove env"
expect fail "a .env that only a merge added"    scripts/ci/check-files.sh "$base"

echo "Journal"
new_repo; printf 'x\n' >> docs/journal/2026-12-19-J001-first.md; save "docs(journal): edit"
expect fail "an old entry edited, none added"   scripts/ci/check-journal.sh "$base"
new_repo; printf '# J-002: Second\n\n- Database and migrations: None.\n' > docs/journal/2026-12-19-J002-second.md; save "docs(journal): add"
expect pass "a new entry"                       scripts/ci/check-journal.sh "$base"
printf '# J-002: Again\n\n- Database and migrations: None.\n' > docs/journal/2026-12-19-J002-again.md; save "docs(journal): clash"
expect fail "a number used twice"               scripts/ci/check-journal.sh "$base"
new_repo; printf 'a\n' > other.txt; save "chore(repo): other"
expect fail "no entry added"                    scripts/ci/check-journal.sh "$base"

echo "Migrations"
new_repo; printf -- '-- two\n' > db/migrations/0002_two.sql; printf 'm\n' >> docs/data-model.md; save "feat(repo): two"
expect pass "the next number"                   scripts/ci/check-migrations.sh "$base"
new_repo; printf -- '-- zero\n' > db/migrations/0000_before_baseline.sql; printf 'm\n' >> docs/data-model.md; save "feat(repo): zero"
expect fail "a number below the last one"       scripts/ci/check-migrations.sh "$base"
new_repo; printf -- '-- three\n' > db/migrations/0003_gap.sql; printf 'm\n' >> docs/data-model.md; save "feat(repo): gap"
expect fail "a skipped number"                  scripts/ci/check-migrations.sh "$base"
new_repo; printf -- '-- two\n' > db/migrations/0002_two.sql; save "feat(repo): two"
expect fail "a migration without data-model"    scripts/ci/check-migrations.sh "$base"
new_repo; printf -- '-- edit\n' >> db/migrations/0001_initial.sql; printf 'm\n' >> docs/data-model.md; save "feat(repo): edit"
expect fail "an edited merged migration"        scripts/ci/check-migrations.sh "$base"
new_repo; printf -- '-- two\n' > db/migrations/0001_other.sql; printf 'm\n' >> docs/data-model.md; save "feat(repo): dup"
expect fail "a number used twice"               scripts/ci/check-migrations.sh "$base"

if [ "$failures" -ne 0 ]; then
  echo "✖ $failures CI script check(s) gave the wrong answer" >&2
  exit 1
fi
echo "All CI script checks gave the right answer."
