# J-086: Fence cookie-setting requests across account changes

- Date: 2026-12-20
- Contributor/agent: Jasil with Codex
- Branch / issue / PR: `feat/access-refresh-tokens` / PR #98
- Summary: Updated #98 with the merged farmer and meter changes, retained migration 0018, and blocked background protected requests during sign-in and sign-out. Serialize refresh and authentication cookie writes with browser Web Locks where available; reject stale-account refresh and logout on the server. Send the originating account ID on protected calls, and allow the header through CORS.
- Decisions: Keep the existing bounded refresh recovery grace period. Older browsers without Web Locks use the broadcast, cancellation and server identity checks.
- Database and migrations: No additional migration; login sessions follow the merged meter migrations 0016 and 0017.
- Checks and results: Added regression coverage for blocked transition writes and stale-account refresh/logout. Repository CI checks the combined branch.
- Follow-ups: Test multi-tab account changes and token expiry on real field phones.
