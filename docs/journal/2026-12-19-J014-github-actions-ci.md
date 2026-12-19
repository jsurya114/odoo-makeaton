# J-014: CI and delivery with GitHub Actions

- Date: 19 December 2026
- Contributor/agent: Jayasurya, with Claude (AI-assisted)
- Branch / issue / PR: `ci/github-actions` → `develop`; PR pending
- Summary: Added a GitHub Actions workflow that checks every pull request and merge, and saves a tested build from `main`. Reviews kept finding the same breaks by hand: repeated journal and migration numbers, and missing entries. Each rule is one small script in `scripts/ci/`.
- Decisions: CI reuses the `commit-msg` hook, and the branch name rule moved out of `pre-push` into `.githooks/check-branch-name` so both share it. Delivery stops at a downloadable build, because the plan rules out hosting. The workflow has read-only access, uses only GitHub's own actions, and passes the title and branch names through environment variables so they can't run as code. Because the repository is public, only its own `develop` may target `main`, not a fork's, and the file check reads every new commit, merges included, so a deleted secret is still found. `check-database.sh` reads the PASS and FAIL rows, because `check_constraints.sql` exits normally even when a rule fails. It can be replaced by the scripts from issue #2. `J011` to `J013` are taken by open pull requests.
- Database and migrations: No schema change. CI builds the schema in a throwaway PostgreSQL 15.
- Checks and results: The rules pass on `develop`, #28 and #29, and fail on #26 for its missing journal entry. With #28 and #29 merged together they report both the repeated `J011` and the repeated `0002`. Deliberately broken branches, titles, commits, files, journal entries and migrations are all refused. The database check gives 17 of 17 on PostgreSQL 17 locally, and fails when the double-booking constraint is removed.
- Follow-ups: After this merges, turn on branch protection for `main` and `develop` with these jobs as required checks, and allow only merge commits. Jasil approves GitHub Actions as an addition to the stack.
