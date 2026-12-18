# Desktop inline edit and resend

[Interaction and delivery design](../specs/2026-12-18-inline-message-edit-design.md)

- [x] Reproduce the pencil action that copied text and images into the bottom composer after stopping a generation.
- [x] Scope the edit to a conversation and a message. Render an accessible, localized editor in `UserMsg` with keyboard handling, image removal and bounded text growth.
- [x] Reuse the send path with a fresh client ID and direct confirmed delivery failures back to the editor.
- [x] Exercise cancel, keyboard input, IME confirmation, one-time submission, stop, failed delivery, image handling, scroll following and session isolation in seven React integration tests.
- [x] Build the desktop renderer and run the full repository verification.
- [x] In the isolated macOS desktop lab, edit an older message, test multiline cancellation, send by button and keyboard with the offline model, then stop the stream with both an empty composer and an independent draft. Check a 23-line paste after the list has measured the editor.
- [x] Reopen the existing real-model conversation, cancel and reopen its editor without sending a request.
- [x] The user tested the experimental build and accepted inline editing together with [draft preservation on stop](2026-12-18-stop-draft.md) on 2026-12-18.

## Verification

```sh
npm --prefix desktop run build
npx vitest run desktop/src/App.streaming.test.tsx -t 'inline message editing'
VITEST_MIN_FORKS=1 VITEST_MAX_FORKS=5 npm run verify
```

The desktop build passed. All seven focused tests passed. The full run passed 6,566 tests across 557 files with 11 skipped. Paid inference was left to the user.
