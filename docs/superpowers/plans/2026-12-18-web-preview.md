# Desktop web preview experiment

[Design](../specs/2026-12-18-web-preview-design.md)

- [x] Register the desktop tool and validate workspace HTML.
- [x] Resolve temporary frame URLs through a desktop command. Keep snapshot storage bounded.
- [x] Render the card outside collapsed tool groups and open it in the context panel.
- [x] Exercise the desktop RPC and React components with deterministic fixtures. Run npm run verify and the desktop build.
- [x] Confirm the interaction on macOS and record remaining limits before a review.

## Local validation

- Full verify before the final same-file reopen adjustment passed 6,555 tests with 11 skipped. Desktop build and 4 focused tests passed after that adjustment.
- macOS Jupiter Lab with a deterministic offline model exercised real file writes, present_preview and desktop RPC. Opened the card, selected P0, requested a dark variant and reopened the same tab with updated content.
- Reopening reads the latest workspace file. Cards do not preserve historical file versions. No live provider, installer, or cross-platform validation in this experiment.
