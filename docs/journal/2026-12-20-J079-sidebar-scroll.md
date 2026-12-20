# J-079: Keep the sign-out card in view in a long side menu

- Date: 2026-12-20
- Contributor/agent: Jasil M with Claude Code
- Branch / issue / PR: `fix/sidebar-scroll` / reported on the owner portal / PR to follow
- Summary: The owner's side menu is long, so on a window of ordinary height the user card with Sign out fell below the screen and could not be reached. The menu now scrolls inside the side panel and the user card stays pinned at the bottom.
- Decisions: Only the desktop side panel changed. The phone menu already scrolls with the page and shows the user card after the links.
- Database and migrations: No database change.
- Checks and results: Typecheck, tests and build pass. Checked in the browser as the owner at 1280 by 640: the menu scrolls and Sign out is visible.
- Follow-ups: None.
