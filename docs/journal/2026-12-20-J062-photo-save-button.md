# J-062: Save button after choosing a job photo

## What changed

On the operator's finished job, taking a photo no longer sends it straight away. The photo shows as a preview with **Save photo** and **Cancel**. Save sends it; if the signal fails, the preview stays with the reason and Save sends it again. This replaces the old "Try again" list. No API or database change.

## Why

A wrong or blurry photo was sent the moment it was taken, and could then only be removed. The operator now checks it first.

## Checked

`npm run check` passes.
