# Stop generation without resubmitting the prompt

A delivered question belongs to the conversation. Stopping an answer leaves an empty composer empty and preserves any new text or images. Stop, keyboard interruption and /abort share the same cancellation callback. It sends abort without editing the composer.

Keep a recovery candidate in the originating tab for user_input and ask_light. On $turn_complete, restore only when unacceptedClientId matches the candidate and the latest composer has neither text nor images. A definite transport failure also permits recovery. An accepted turn, an ambiguous failure or an unrelated response never authorizes an automatic restore. Reconcile pending image receipts so discarded attachments cannot be restored after reopening. Preserve history rows that have no client ID.

The experiment keeps the existing backend protocol, manual editing and queue controls. It adds no retry buttons or new model calls. Manual verification covers a normal stop and a stop while composing the next question. Automated tests cover preflight cancellation, attachment-only recovery, mismatched IDs and protection of a newer draft.

## Draft ownership across tabs

Bind recovery to the originating draft when submitting a prompt. Follow the existing temporary-key handoff when the new tab receives a conversation ID. Opening a second chat while the current tab is busy must keep the original pending submission available. An acknowledgement retires only the matching candidate. A matching cancellation consumes its recovery once and clears the associated image receipt in the same draft update. A newer receipt or any user-entered text or images take precedence.
