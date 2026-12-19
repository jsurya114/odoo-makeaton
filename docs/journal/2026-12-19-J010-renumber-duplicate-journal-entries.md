# J-010: Renumber duplicate journal entries

- Date: 19 December 2026
- Contributor/agent: Jayasurya, with Claude (AI-assisted)
- Branch / issue / PR: `docs/renumber-journal-entries` → `develop`; PR pending
- Summary: Pull requests #19 and #20 both merged a `J002` entry, and #19 and #22 both merged a `J006` entry, so two journal numbers each named two entries. Renamed the two entries from #19 and corrected their headings, so every number is used once. `J002-shared-farmer-field-rules` is now `J007`, and `J006-id-and-area-coercion-fix` is now `J008`. The `corrects J-002` reference inside J-008 now says `J-007`.
- Decisions: Renumbered only the entries from #19, so the entries by Manoj (J-002) and Jasil (J-006) keep their numbers and any links to them. No text other than the heading and that one reference changed. `J009` is already used by #23, so the new numbers are `J007`, `J008` and this entry, `J010`. This is the renumbering that `docs/journal/README.md` asks for when two entries share a number.
- Database and migrations: No schema change.
- Checks and results: Every number from J001 to J010 now names exactly one file (counted with `ls docs/journal | grep -o "J[0-9]*" | sort | uniq -c`). A search finds no remaining reference to the old names of the two renamed files, and `git status` shows both as renames, so their history is kept.
- Follow-ups: Pick the next free number from `origin/develop` as well as from your own branch before adding an entry. Open branches that add entries may need the same fix.
