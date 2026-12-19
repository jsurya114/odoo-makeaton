# J-052: Village search from OpenStreetMap on the farmer form

- Date: 19 December 2026
- Contributor/agent: Claude (AI-assisted), for Jayasurya
- Branch / issue / PR: `feat/village-search-openstreetmap` → `develop`, for [issue #64](https://github.com/odoo-makeaton/agri-rental-mgmt/issues/64)
- Summary: The village picker on the add-farmer form now lists villages from OpenStreetMap under our own villages as staff type. Picking one in Indore, Dewas or Dhar saves it as a village (or reuses the one already saved) with its coordinates, and the farmer gets a valid `villageId`. Added `GET /api/villages/lookup` and `POST /api/villages` (owner and staff), `place-search.ts` (the map client), `villages.service.ts`, `villages.queries.ts` and `villages.routes.ts` in the farmers module, shared `villageLookupQuerySchema` and `villageCreateSchema`, `PlaceSuggestions.tsx` with `en`/`hi` strings, two settings in `.env.example`, and `docs/api.md`.
- Decisions:
  - **Photon, not Nominatim.** Nominatim's usage policy forbids search-as-you-type. Photon (komoot) is built for it over the same OpenStreetMap data and allows reasonable use. `PLACE_SEARCH_URL` can point at a self-hosted Photon instead.
  - **Through our API only.** The browser never calls the map, so CORS stays closed and the fair-use rules are kept in one place: a descriptive User-Agent with no personal details, at most one call a second (a caller that would wait over 3 seconds gets the fallback instead), a 4-second timeout, and a one-day cache of up to 500 searches.
  - **The map is a help, never a dependency.** An empty `PLACE_SEARCH_URL`, a timeout or an error gives `{ available: false }` and the picker keeps working from our own villages. This is how the change tries to fit engineering standards §15 (no maps API in the core flow); the lead decides whether it does.
  - **Only our districts can be saved.** A field's bigha size comes from its district (PS-4), so a place is matched to a `district` row by name (OSM `county`, then `district`, ignoring a trailing "District"). Places elsewhere are shown greyed out with "Outside our districts".
  - **No migration.** The existing `UNIQUE (district_id, name)` stops duplicates; the service also matches names without case before inserting and handles two staff saving the same place at once. An `osm_id` column was not needed.
  - **Only the add-farmer form searches the map** (`searchMap` prop). The farmers filter, field form and call-back dialog keep their current behaviour.
  - **No new dependency**: the built-in `fetch` and Zod parse the answer.
- Database and migrations: No schema change. No migration, seed or generated type changes. `POST /api/villages` inserts rows into `village`.
- Checks and results: `npm run check` (see the PR). New tests: the map client's request, filtering, cache, spacing, busy refusal and every failure mode with `fetch` mocked; the service's district matching, ordering, de-duplication, limit, fallback, reuse and race; the routes' roles, validation, `no-store` and `201`/`200`; the shared schemas; the config default and switch-off.
- Follow-ups: The lead to confirm the outside call fits Odoo's rules, or set `PLACE_SEARCH_URL=` empty for the demo. Hindi names are not fetched from the map, so saved villages have `name_hi` empty until someone adds it.
