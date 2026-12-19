# J-035: Request inbox and outbox screens

- Date: 19 December 2026
- Contributor/agent: Jayasurya, with Claude (AI-assisted)
- Branch / issue / PR: `feat/requests-web` → `develop`; the screens half of issue #12 (the APIs are #40 and #41).
- Summary: Added the Requests screen (inbox, log a contact, call back) and the Outbox screen for staff and the owner. Requests lists who called, left a voice note or walked in, oldest first, with a filter by status and channel. A small form logs a missed call, call, voice note or walk-in, and a repeat from the same number joins its open request and says so. "Call back" marks the request called back and, for a number that belongs to no farmer, asks for a name and village and saves them as a farmer. The Outbox lists queued, sent and failed messages, newest first with "Load more", and has Sent and Failed buttons for queued ones.
- Decisions:
  - **The server decides who the caller is.** The list only shows a farmer once the request is linked, but the API links by phone number when staff call back. The first version of the dialog asked for a name and village whenever the list showed no farmer, which is wrong for a number already in the book (found while testing: 7000000001 belongs to Ramesh Patel). The dialog now sends the call-back first and shows the name and village form only when the API answers `FARMER_NEEDED`. The list says "Not linked yet" instead of "New caller" for the same reason.
  - **One log form, two routes.** `contactLogSchema` in `packages/shared` is the single rule for the form (phone, channel, optional note). The screen sends a missed call to `/requests/missed-call` and the other channels to `/requests`. The note box is hidden for a missed call, because that route takes no note and typed text would be thrown away.
  - **Times are shown in India time, with the clock.** New `formatInstantDateTime` in `packages/shared` (tested around midnight). When a farmer called matters, so the received time shows the hour.
  - **Cards on a phone.** The shared `DataTable` now stacks each row as a card with the column heading before each value below the tablet width, so the Call back and Sent buttons no longer sit off-screen in a sideways-scrolling table. The farmer list gets the same layout. The table roles are set so screen readers still read it as a table.
  - **Live refresh.** `request.changed` and `outbox.changed` refresh their screens through `lib/sse.ts`. Marking a message or calling back also refreshes the lists straight away.
  - **The outbox is a cursor list.** It follows the API (`{ items, nextCursor }`) with an infinite query and a "Load more" button. There is no total, so the page shows none.
- Not done, on purpose:
  - **"→ booking"** after a call back. It needs the booking engine (#8 and #38); the dialog links to the farmer's profile for now.
  - **Choosing the rental service** when logging a contact. There is no route that lists services yet; the service shows once a contact carries one.
  - Form error messages that come from the shared Zod schemas are English only (the same known follow-up as the farmer forms).
- Database and migrations: none.
- Checks and results: `npm run check` passes. Tried in the browser against the demo database at 1280 and 375 px, in Hindi: logging a missed call (7 became 8 requests), the same number again (joined, count stayed 8), a bad number refused, call back for a known farmer, call back for an unknown number (name and village by keyboard, farmer 1201 created), outbox marked sent (the next message moved up), "Load more" on sent history (20 became 40), and the farmer list unchanged on desktop.
- Follow-ups: a `rental_service` list route so the log form can name the service; the "→ booking" step when the booking engine lands; translated validation messages.
