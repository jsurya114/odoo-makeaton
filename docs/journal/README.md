# Work journal

This journal records repository and database work, so teammates and coding agents know what changed, why, and what is left.

## Required reading

Before every task, read this file, the five newest entries, and any entry related to the task, plus [Engineering standards](../engineering-standards.md). This applies to coding, reviewing, documentation and database changes.

## Recording work

- Add one numbered entry for each task that changes code, documentation, configuration or the database.
- Add it in the same branch and pull request as the work.
- Entries are append-only. Correct an earlier entry with a new one that links back to it.
- Record the task, contributor or agent, branch and PR, summary, decisions, database impact and checks with their results.
- Say explicitly when a task made **no** database change.
- No passwords, tokens, secrets or personal data.
- Git commits remain the exact record of file changes; the journal gives context.

## Entry template

Create `YYYY-MM-DD-JNNN-short-topic.md` in this folder, using the next free number:

```markdown
# J-NNN: Short topic

- Date:
- Contributor/agent:
- Branch / issue / PR:
- Summary:
- Decisions:
- Database and migrations:
- Checks and results:
- Follow-ups:
```

If two people pick the same number on parallel branches, the second to merge renumbers theirs.
