# Product Spec

## Product

Workspace BatchFlow collects, translates, organizes, and exports Google Workspace files from the browser tabs a user already has open.

## Core Workflow

1. Scan browser tabs.
2. Select Workspace files.
3. Inspect internal structure.
4. Select internal items.
5. Choose actions.
6. Duplicate safely.
7. Translate, optimize layout, or export.
8. Review results.
9. Copy all output links.

## Key Concepts

- Browser tab: a Chrome tab with a URL.
- Internal item: a sheet, document tab, child tab, slide, or future Workspace sub-item inside a file.

Avoid using "tab" alone when the UI or code could confuse browser tabs with internal items.

## Product Principles

- Do not modify source files by default.
- Show exactly which files and internal items will be processed.
- Use minimum permissions.
- Do not promise perfect layout preservation.
- Warn about unsupported or risky layout changes.
- One failed file must not fail the whole batch.
- Jobs should be resumable and retryable.
- Results should include a manifest and output links.
- Secrets must not appear in Git, logs, or diagnostics.
