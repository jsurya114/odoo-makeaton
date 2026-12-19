# J-006: Stop malformed ids and areas becoming valid input

- Date: 19 December 2026
- Contributor/agent: Jayasurya, with Claude (AI-assisted)
- Branch / issue / PR: `feat/shared-farmer-field-rules` → `develop`; PR #19, review by Jasil; corrects J-002
- Summary: `idSchema` and `fieldCreateSchema.enteredArea` used `z.coerce`, which turned `villageId: true` into 1, `villageId: [4]` into 4 and `enteredArea: [12]` into `'12'`. A malformed request could have attached a farmer to the wrong village or negotiated-rate group. The ids now convert only digit-only text, and the area converts only a real number to text. Everything else goes to the type check and is refused with the field's normal message.
- Decisions: Used `z.preprocess` with a `typeof` check, as the review suggested, instead of `z.coerce`. Digit-only text may have spaces around it, as before, because forms send ids as text. Text such as `"1e2"`, which `z.coerce` accepted as 100, is now refused too.
- Database and migrations: No schema change.
- Checks and results: `vitest run` 46 of 46 pass (24 before, 22 new regression tests); `tsc --noEmit` passes. Against the old schema code the new tests fail 11 of 22, so they catch the bug. A Node script ran each malformed input before and after the fix and showed `true`, `[4]` and `[12]` accepted before and refused after.
- Follow-ups: The API's `validate()` and the web forms should keep using these schemas and not add their own coercion.
