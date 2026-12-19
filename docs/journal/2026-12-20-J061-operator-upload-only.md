# J-061: Finished job shows photos and a Save button only

- Date: 20 December 2026
- Contributor/agent: Jayasurya with Claude Code (AI-assisted)
- Branch / issue / PR: `feat/operator-upload-only` / no issue (requested: keep only the upload button) / PR to `develop`
- Summary: On a finished job the operator's phone shows the photos, the "Add another photo" button and, as soon as there is one photo, a **Save** button. Save shows "Photos saved" and goes back to the day. The "Farmer confirms" and "Farmer disagrees" buttons and the hand-the-phone text are removed from that screen.
- Decisions: Photos are still sent the moment they are taken, so Save only closes the job screen. The farmer's answer is taken by the office on the Finished jobs screen (`/review`), which keeps the same Confirm and Dispute buttons (`ConfirmPanel`), so the operator can no longer answer for the farmer. The heading is now "Photos of the finished work" (English and Hindi).
- Database and migrations: None.
- Checks and results: `npm run check` passes. Not clicked through in a browser.
