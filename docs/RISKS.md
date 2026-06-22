# Risks

| ID | Risk | Status | Mitigation |
|---|---|---|---|
| R-001 | Google API capabilities may not preserve every layout detail. | OPEN | Document support level, warn users, and add manual review. |
| R-002 | Manifest V3 service worker can stop during long jobs. | OPEN | Persist job state and test restart recovery. |
| R-003 | OAuth scopes may become too broad. | OPEN | Maintain scope matrix and add permissions only when required. |
| R-004 | Translation provider secrets could leak if handled in client incorrectly. | OPEN | Use explicit secret strategy and redact diagnostics. |
| R-005 | Large batches may hit quota or performance limits. | OPEN | Add limits, retry policy, progress state, and partial success behavior. |
