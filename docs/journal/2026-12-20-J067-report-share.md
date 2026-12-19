# J-067: Share the owner's numbers with a read-only link

- Date: 20 December 2026
- Contributor/agent: Manoj PN with Claude Code (AI-assisted)
- Branch / issue / PR: `feat/report-share` / issue #71
- Summary: On the dashboard, the owner opens **Share** and makes a link to one report (season summary, profit by machine or dues by village) for 1 to 30 days; it is copied at once and listed with copy and revoke buttons. The link opens `/share/<token>`, a page without a sign-in that shows that report for the season running today, using the dashboard's own cards and tables.
- Decisions:
  - A link always shows the current season, so the owner never shares a half day by mistake, and the page needs no picker.
  - Shared reports hold only totals by machine and by village, never farmer names or phones.
  - Unknown, malformed, expired and revoked links, and a part the report does not show, all get the same `404 LINK_NOT_FOUND`. `Referrer-Policy: no-referrer` and `no-store` keep the token out of other sites and caches.
  - Revoking deletes the row; `audit_log` keeps who made and revoked each link.
  - `MachineTable` and `VillageDuesTable` now take their page as a prop, so the dashboard and the shared page reuse them instead of copying them.
- Database and migrations: None; `report_share` is in `0001`. The seeded owner summary link from `0004_demo_data.sql` opens on the new page.
- Checks and results: `npm run check` passes (API 437, shared 214, web build). Against the demo database: making, listing, opening without a login, the machines and dues pages, a dues-only link refusing the machines page, revoking (then 404), and the two audit rows.
- Follow-ups: Check the shared page at 375 px and 1280 px in a browser.
