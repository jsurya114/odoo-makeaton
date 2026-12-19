# J-064: Partners sign up, list their equipment and see their wallet

- Date: 20 December 2026
- Contributor/agent: Manoj PN with Claude Code (AI-assisted)
- Branch / issue / PR: `feat/partner-portal` / issue #73
- Summary: A machine owner signs up as a partner from the sign-in page and is signed in. They list equipment: type, make and model, quantity, year, registration, condition, and for an engine the meter and the last service. The owner or staff approve a listing with the partner's share, which adds one bookable machine per unit, or reject it with a reason. The partner's wallet shows their share of every billed job on their machines, the payouts and the balance; the office records payouts on the new Partners screen.
- Decisions:
  - Approval by the owner **or** staff, as Manoj decided. Anyone can open the sign-up form, so nothing a partner lists can be booked before it is approved.
  - An approved unit becomes an ordinary `machine` row linked to its listing, so booking, service due and the dashboard work unchanged.
  - Earnings: a job's bill line is split evenly between the machines on that job; each partner machine earns its share of its part. The share is a whole percentage set at approval, 70% by default, and it never changes after approval, so past earnings never move.
  - A payout is refused when it is more than the balance. The partner row is locked first, so two payouts at once cannot overdraw it.
  - Sign-up takes no village, because the village list needs a sign-in.
  - Review fixes (Jasil and Jayasurya): the review table has 4 columns with Approve and Reject second, so they fit at 1280 px; `/events` now answers 403 to partners, because every event goes to every subscriber and anyone can sign up; the journal moved from J-060 to J-064, because #54 uses J-060 and `fix/booking-flow-links` uses J-063.
  - Known and accepted: sign-up answers `409 PHONE_TAKEN` for a registered phone, which sign-in does not reveal. The 5 sign-ups per address per hour limit keeps this small.
- Database and migrations: `0010_partner_equipment.sql` adds `partner`, `partner_equipment`, `partner_payout`, `machine.partner_equipment_id`, a trigger (meter only on an engine; a review is final), and the `partner_wallet_line` and `partner_wallet` views. `check_constraints.sql` has 16 new cases (85 pass). The demo seed gives Mahesh Patidar (9000000023, PIN 1234) a partner row and a tractor waiting for approval. `db-types.ts` and `data-dictionary.md` are regenerated and `data-model.md` is 0.8.
- Checks and results: `npm run check` passes (API 410, shared 210, web build). `db:reset` and `db:check` pass on PostgreSQL 15. A run against the live API covered sign-up, a duplicate phone, sign-in, adding equipment, an engine meter on a rotavator, approval (TR-09 and TR-10 created, with 100 h since service), approving twice, overpaying, and the audit log row.
- Follow-ups: Check the screens at 375 px and 1280 px in a browser. Partners cannot edit or withdraw a pending listing yet.
