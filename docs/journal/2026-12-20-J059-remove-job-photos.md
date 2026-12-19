# J-059: Let the operator remove a job photo

- Date: 20 December 2026
- Contributor/agent: Jayasurya with Claude Code (AI-assisted)
- Branch / issue / PR: `feat/remove-job-photos` / no issue (reported: no way to delete a photo after uploading) / PR to `develop`
- Summary: The operator can now remove a photo they added by mistake. New `DELETE /job-cards/:id/photos/:photoId` (operator only, `204`), and a remove button on each photo of the operator's job screen, with a "Remove photo N?" confirmation, in English and Hindi. The office review screen is unchanged: it shows photos but has no remove button.
- Decisions: Removal is refused once the farmer has confirmed (`409 JOB_CONFIRMED`), the same rule that already blocks adding a photo, because the farmer has seen that evidence. Removing the first photo moves the card's evidence (`finished_field_photo_path`) to the next photo, or to none; the database already refuses a confirmation with no photo, so removing the last photo means adding another before confirming. The row, the evidence update and an `audit_log` row (`job_photo_removed`) are written in one transaction with the card locked; the file is deleted after commit, and a file that cannot be deleted is logged, not returned, because the row is already gone. Another operator's card answers `404`, as for every job-card route.
- Database and migrations: None.
- Checks and results: `npm run check` passes, with new service and route tests. Live on a scratch database: upload two photos, remove the first (evidence moves to the second, file deleted), remove again (404), remove the last (evidence cleared), staff gets 403, a confirmed card gives 409, another operator gets 404, audit rows written. Browser at 390 px: confirmation opens, the photo disappears, the count drops, no console errors.
- Follow-ups: A photo taken offline (PR #54) is not in the server list yet, so it cannot be removed here; #54 should let the operator discard a queued photo.
