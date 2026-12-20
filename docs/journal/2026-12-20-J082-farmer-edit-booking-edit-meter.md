# J-082: Edit a farmer, edit or cancel a booking from the profile, and the machine meter follows the reading

- Date: 20 December 2026
- Contributor/agent: Jayasurya with Claude Code (AI-assisted)
- Branch / issue / PR: `fix/farmer-edit-booking-edit-meter`
- Summary:
  - Farmer profile has an Edit button (owner and staff): name, mobile number, village, language. If the farmer has a login, its name and number follow, and a new number ends their open sessions.
  - Each waiting or scheduled booking on the profile has "Edit or cancel": change the date, crop or size, give a slot, move up the list, or cancel. The slot, queue and cancel actions are the existing ones.
  - Machine engine hours now match the meter the operator typed: the record is the highest end reading seen, and a start reading far above the record is refused with a clear message.
- Decisions: Only the fields that changed are sent and written to `audit_log` (`farmer_updated`, `booking_edited`), so the log names what the office really edited. A new day for a waiting booking must fall in a season and moves the booking to it, keeping the agreed rate; a booking with a slot changes day only through reschedule. A booking's slot is still changed only through reschedule, so travel time and operator blocks stay in one place. The 500-hour allowance on the start reading catches a mistyped extra digit without blocking a machine whose record is a little behind.
- Database and migrations: `0016_meter_follows_reading.sql` replaces `advance_engine_hours_from_job_card()`: the record is the highest end reading seen (the same in any order, when a card is sent again or corrected), a start reading more than 500 hours above or 50 hours below it is refused, and the hours a card counted still come from the card. Check cases rewritten and added (116 pass). No table or column changes.
- Checks and results: `npm run check` passes; edited a farmer and a booking through the API and in the browser, and cancelled a booking through the API.
- Follow-ups: PR #98 (access and refresh tokens) also adds a migration; it takes the next number once this merges. This entry also renumbers develop's second J077 (release journal number) to J081 so the repository rules pass.
