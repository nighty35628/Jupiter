# Desktop stop behavior

[Design](../specs/2026-12-18-stop-draft-design.md)

- [x] Replace synchronous rollback on stop with client-ID matched recovery.
- [x] Cover empty, text and image drafts in focused tests and exercise the real React composer with simulated RPC events.
- [x] Build the desktop renderer and check two interrupted streams in an isolated macOS Lab using an offline model.
- [x] Full verification passed with VITEST_MAX_FORKS=5 (6,555 passed, 11 skipped). The initial run timed out in the unrelated Android persistent upload suite. Its 22 tests also passed in isolation with the focused tests.
- [x] The user accepted the stop behavior and [inline editing](2026-12-18-inline-message-edit.md) together on 2026-12-18.

The desktop test showed a blank transcript until the window was resized. Both turns persisted and appeared after resizing. Track layout separately from stop behavior.

## Cross-tab regression

- [x] Reproduce against da018d8 using the new App streaming test. Opening another chat before preflight rejection left both composers empty.
- [x] Bind definite transport failure and unaccepted cancellation to the submission's draft. Verify the inactive tab recovers the prompt and the visible tab stays empty.
- [x] Cover reuse of temporary tab keys, duplicate responses, pending image replacement and queue preservation. Rebuild the desktop renderer.
- [x] Full verification with five test workers passed 6,559 tests with 11 skipped. The cross-tab scenario used simulated RPC events.
