# J-002: Entity relationship diagram

- Date: 19 December 2026
- Contributor/agent: Codex (AI-assisted), at Manoj's request
- Branch / issue / PR: `docs/entity-relationship-diagram` from `origin/develop`, targeting `develop`; ER diagram documentation PR
- Summary: Added the ER diagram to `docs/data-model.md`, covering all 34 tables and 63 foreign-key constraints in migration `0001`. Added a cardinality legend, composite-key and relationship notes, scheduling constraints, and a list of all 10 derived views. Linked the model from the root README and documentation index.
- Decisions: Document the current SQL schema. Keep proposed migration `0002` changes separate until they exist in a migration. Show key columns and selected identifying attributes to keep the diagram readable; preserve optional references, identifying relationships, and the booking-to-job-card unique relationship.
- Database and migrations: No schema change. No database, migration, seed, generated type, or runtime configuration changes.
- Checks and results: Compared the diagram with parsed migration `0001`: all 34 tables, primary-key and foreign-key columns, documented types and single-column unique keys, and all 63 foreign-key relationships match. Verified nullability, identifying lines, and one-to-one cardinality; all 10 views are listed. Edited Markdown file links and the README diagram anchor resolve. `git diff --check` passed. Mermaid structure was checked; visual rendering was not run because no local Mermaid renderer is installed.
- Follow-ups: Update the diagram with future migrations and add table-by-table column and index details as modules are implemented.
