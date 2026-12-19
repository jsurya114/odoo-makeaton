# J-036: README with the hackathon, the problem and the team

- Date: 19 December 2026
- Contributor/agent: Jasil M, with Claude (AI-assisted)
- Branch / issue / PR: `docs/readme-hackathon-and-team` → `develop`; PR #26
- Summary: Rewrote the README: hackathon details, the client brief and rates, the team with GitHub handles and what each owns, the design rule, the stack, the repository layout, setup, working rules and a document index. After review: removed the claim that the database refuses booking past a service interval (it only flags machines due), changed the clone address to `odoo-makeaton/agri-rental-mgmt`, filled in each member's areas from issue #18, marked `apps/api` and `apps/web` as planned, added copy-paste `createdb` and `psql` commands, and softened the money claim.
- Decisions: The database section uses plain `psql` loops because the `db:*` scripts are not on `develop` yet (PR #33); replace them with `npm run db:reset` once that merges. The journal number is J017 because J011 to J016 are used by other open pull requests. The spelling "Jayasoorya" follows the team lead's instruction; the GitHub handle is `jsurya114`.
- Database and migrations: None.
- Checks and results: Ran the README's database commands on a fresh PostgreSQL 15 database: migrations and seed apply and the 17 checks print PASS. Every relative link in the README resolves.
- Follow-ups: Once PR #28 merges, say that booking past a service interval is refused. Confirm the spelling of Jayasoorya's name.

## Update: merged with develop

- PR #28 and #31 merged, so the README now says a machine cannot be booked past its service interval, `apps/api` exists, there are 11 views and 37 checks. Linked the data dictionary.
