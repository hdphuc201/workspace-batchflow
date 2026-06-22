# ADR-0001 - Use WXT

## Status

Accepted by master plan.

## Date

2026-06-22

## Context

Workspace BatchFlow is a Chrome extension that needs Manifest V3 support, a side panel UI, a background service worker, typed frontend code, and a build workflow suitable for extension packaging.

The master plan requires WXT, Manifest V3, React, strict TypeScript, and pnpm.

## Decision

Use WXT as the extension framework.

Phase 1 will scaffold WXT with React and strict TypeScript using pnpm. No backend is added in Phase 1.

## Consequences

- Extension entrypoints follow WXT conventions.
- Manifest V3 service worker lifecycle must be treated as unreliable for long-running in-memory state.
- Job state must be persisted and recoverable.
- Build, dev, and packaging commands will be defined after the scaffold exists.
