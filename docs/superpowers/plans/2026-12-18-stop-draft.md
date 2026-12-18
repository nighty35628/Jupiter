# Desktop stop behavior

[Design](../specs/2026-12-18-stop-draft-design.md)

- [x] Replace synchronous rollback on stop with client-ID matched recovery.
- [x] Cover empty, text and image drafts in focused tests and exercise the real React composer with simulated RPC events.
- [x] Build the desktop renderer and check two interrupted streams in an isolated macOS Lab using an offline model.
- [x] Full verification passed with VITEST_MAX_FORKS=5 (6,555 passed, 11 skipped). The initial run timed out in the unrelated Android persistent upload suite. Its 22 tests also passed in isolation with the focused tests.
- [ ] Obtain user acceptance before opening a pull request.

The desktop test showed a blank transcript until the window was resized. Both turns persisted and appeared after resizing. Track layout separately from stop behavior.
