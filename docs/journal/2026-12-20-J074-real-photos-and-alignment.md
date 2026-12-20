# J-074: Real farm photos and layout alignment

- Date: 20 December 2026
- Contributor/agent: Jasil M with Claude Code (AI-assisted)
- Branch / issue / PR: `feat/ui-photos` / no issue / PR #94 to `develop`
- Summary: The sign-in and overview images are now sharp, openly licensed photos, and the screens line up at phone, tablet, laptop and desktop widths in English and Hindi.
- Decisions:
  - Photos come from the WordPress Photo Directory (CC0) and Wikimedia Commons (CC BY-SA 4.0). Authors, sources and licences are listed in `apps/web/src/assets/CREDITS.md`.
  - `DataTable` shows each row as a card below 1280 px (two columns from 1024 px) instead of scrolling sideways; a new `dense` option tightens cell padding on wide screens.
  - Machines merges type and service interval into other cells; Spare parts shows the reorder level under the stock count; the waiting list moves its reason under the badge. Two new strings, `machines.serviceEvery` and `workshop.reorderAt`, in English and Hindi.
  - Operator job cards and the partner equipment cards were tidied for phones.
- Database and migrations: No schema change.
- Checks and results: `npm run check` passes. Owner, operator and partner screens checked at 375, 768, 1024, 1280 and 1440 px in English and Hindi.
- Follow-ups: The committed lockfile has no macOS native binaries (rollup, lightningcss, Tailwind oxide, esbuild), so a Mac install needs them added by hand.
