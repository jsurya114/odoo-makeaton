# J-072: Guard offline jobs during account changes

- Date: 20 December 2026
- Contributor/agent: Jasil M with Codex (AI-assisted)
- Branch / issue / PR: `feat/offline-drafts` / #14 / #54
- Summary: Integrate the offline drafts feature with current develop and prevent a delayed job or authentication response from crossing an operator session boundary.
- Decisions:
  - Bind delayed form saves, each sync phase and draft acknowledgements to the originating session.
  - Stop the sender before a finish or conflict lookup when the operator has changed.
  - Serialise IndexedDB transitions and reject cancelled authentication and day-list responses. Invalidate the previous offline session as sign-in starts.
  - Do not show a success message if a draft was not saved.
- Database and migrations: None. Uses the existing unique job-card client UUID.
- Checks and results: Web regression suite (31 tests), all 103 PostgreSQL constraint checks and five real job-card integration tests passed on a scratch database.
- Follow-ups: Browser-based account-switch/offline smoke test; service worker remains out of scope as described in J-060.
