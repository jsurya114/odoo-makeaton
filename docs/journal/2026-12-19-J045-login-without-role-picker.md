# J-045: Sign in without picking an account type

- Date: 19 December 2026
- Contributor/agent: Jayasoorya, with Claude (AI-assisted)
- Branch / issue / PR: `feat/login-without-role-picker` → `develop`; PR #58
- Summary: Removed the "Account type" dropdown from the login page. Every role (owner, staff, partner, operator) now signs in with a mobile number and one secret field labelled "Password or PIN". Removed the unused `auth.role`, `auth.loginMethods`, `auth.password`, `auth.pin` and their error keys in English and Hindi, and added `auth.secret` and `auth.secretError`.
- Decisions: The dropdown only changed the label and the error text; it sent nothing to the API. `POST /api/auth/login` already takes `{ phone, secret }`, checks the secret against the user's stored hash and returns the role read from the database (J019), and the overview page already sends operators to `/jobs` from that role. So the role is never chosen by the person signing in.
- Database and migrations: None.
- Checks and results: `npm run check` passes. `docs/api.md` now says the client sends no role.
- Follow-ups: None.

## Update: merged with develop after the UI redesign

- J-047 replaced the dropdown with a two-button "Staff or owner / Operator" picker on the new login page. Removed that picker too, with the operator-only numeric keyboard it switched on, so the redesigned page also has one form for every role.
