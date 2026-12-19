<!--
Title: the commit header format, at most 72 characters, e.g.
feat(bookings): reject a booking when the machine is already out
Target develop. Only develop opens pull requests into main.
Merge with "Create a merge commit" and delete the branch after (CONTRIBUTING.md §5).
-->

## What

<!-- One bullet per notable change. -->

-

## Why

Refs: <!-- PS-n from docs/requirements.md, or "none" for tooling and docs -->

## AI-assisted

<!-- engineering-standards.md §13: you have read every line and can explain it. -->

- [ ] Yes (tool: )
- [ ] No

## Standards checklist

<!-- docs/engineering-standards.md §16. Explain any box left unticked. -->

- [ ] Reuses shared schemas, helpers and components; adds no duplicate
- [ ] Lists are paginated (`listQuerySchema` / `paginate`) and backed by indexes
- [ ] Query keys from the module factory; mutations and SSE invalidate the right keys; no server caching of money or schedules
- [ ] Same Zod schema in the form and the API, with per-field messages
- [ ] Loading, error and empty states; theme tokens and shared components; checked at 375 px and 1280 px
- [ ] All text through `t()` with Hindi and English keys
- [ ] Data from the API and database; no hard-coded arrays
- [ ] File overviews present; no `any`, commented-out code, `console.log` or bare `TODO`

## How tested

<!-- npm run check, then the happy path, bad input and wrong role. Screenshot for UI changes. -->

-

## Database

- [ ] No schema change
- [ ] New migration in `db/migrations/`, types regenerated, check added for any hard rule, `docs/data-model.md` updated

## Docs and journal

- [ ] `docs/api.md` / `README.md` / `.env.example` / `docs/requirements.md` updated as needed
- [ ] Journal entry added in `docs/journal/`

## Limitations and follow-ups

-
