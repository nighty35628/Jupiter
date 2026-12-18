# Edit a user message in its original position

## Interaction

Clicking the pencil on a complete user message opens a non-modal editor in place of that bubble. The editor starts with the original text and images. The user can revise the text and remove images. The bottom composer stays available for an independent next question.

- **Cancel** or **Escape** restores the original bubble and returns focus to its pencil.
- **Send** or **Enter** submits the revision as a new turn. The editor explains this before submission. The original question, subsequent replies and workspace changes remain intact. Rollback remains a separate action.
- **Shift+Enter** inserts a newline. Confirming text with an input method must leave the editor open.
- A blank draft without images cannot be sent. Submission waits for a ready, idle conversation. The user can keep editing during generation.
- While editing, the transcript allows the panel to grow without forcing a jump to the last message. Long text scrolls within the editor. The footer wraps in a narrow window.

## State and delivery

Each tab holds one transient edit, scoped by conversation draft key and message key. Virtualized rows can unmount without losing the text. Changing the conversation or removing the source message dismisses its edit. Truncated history must be loaded before editing. Closing the application discards unsent inline edits.

The editor reuses the existing request dispatcher with a new client ID. Ordinary edits use normal chat mode and carry only their own image references. Explicit slash commands keep their existing routing. The bottom composer's one-shot choices, text, image list and dictation belong to its own draft.

When the transport reports a definite send failure or the backend rejects the matching request before accepting it, the edit can reopen at its source. A newer edit takes priority. Acknowledged requests and ambiguous failures never trigger an automatic resend. There are no changes to the RPC schema, persisted history or model configuration.
