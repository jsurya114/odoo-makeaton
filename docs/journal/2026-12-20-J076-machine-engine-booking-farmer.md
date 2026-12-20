# J-076: Engine fields show when adding a machine, and one farmer box when booking

- Date: 20 December 2026
- Contributor/agent: Manoj PN with Claude Code (AI-assisted)
- Branch / issue / PR: `fix/machine-engine-booking-farmer`
- Summary:
  - Adding a machine: the engine section (hour meter, last service, service interval) used to appear only after a tractor or harvester was picked, so staff thought it was missing. It now shows from the start and hides only when an implement is picked, which still clears anything typed in it.
  - New booking: the separate "Find a farmer" search box and "Farmer" dropdown are now one box. Staff type a name or phone and tap a match; typing again drops the farmer and their field. A booking opened from a request still starts with the caller picked.
- Decisions: Only `MachineForm.tsx`, `BookingForm.tsx` and the English and Hindi strings changed. The API and schemas were already right: a tractor added with 350 hours, last service at 300 and a 200-hour interval saved all three.
- Database and migrations: None.
- Checks and results: `npm run check` passes (API 483, shared 219, web build).
- Follow-ups: Check both forms in a browser at 375 px and 1280 px.
