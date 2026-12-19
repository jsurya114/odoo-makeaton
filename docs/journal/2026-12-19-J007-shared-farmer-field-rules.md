# J-007: Shared farmer and field rules

- Date: 19 December 2026
- Contributor/agent: Jayasurya, with Claude (AI-assisted)
- Branch / issue / PR: `feat/shared-farmer-field-rules` → `develop`; issue #11; PR pending
- Summary: Added the npm workspace root and the `@dharti/shared` package with `AREA_UNITS` and `LANGUAGE_CODES` (mirroring the database enums), `toAcres()` for bigha to acre conversion, and the `farmerCreateSchema`, `fieldCreateSchema` and `phoneSchema` Zod schemas used by both the API and the forms.
- Decisions: `toAcres()` uses integer arithmetic on decimal strings and rounds half up, so it matches PostgreSQL's `round(numeric, 2)` and avoids float errors. A field that rounds to 0.00 acres is refused. The 500-acre limit is checked in the schema for acres; for bigha the farmers service checks it after conversion, because the factor depends on the district. The root `package.json` declares the `apps/*` and `packages/*` workspaces only; the full scaffold (#7, #15) adds the rest.
- Database and migrations: No schema change.
- Checks and results: `vitest run` 24 of 24 pass; `tsc --noEmit` passes; `toAcres()` matches PostgreSQL 16 `round(area × factor, 2)` in 8 of 8 cases.
- Follow-ups: The farmers and fields API and screen (#11) once the API skeleton (#7) and the React shell (#15) are on `develop`.
