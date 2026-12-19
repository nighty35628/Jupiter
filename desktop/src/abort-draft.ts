import type { MessageDraft } from "../../src/attachments/types";

export type PendingPrompt = MessageDraft & { clientId: string };

export function recoverUnacceptedPrompt(
  current: MessageDraft,
  pending: PendingPrompt | null,
  unacceptedClientId?: string,
): MessageDraft | null {
  if (!unacceptedClientId || pending?.clientId !== unacceptedClientId) return null;
  if (current.text || current.attachments?.length) return null;
  if (!pending.text && !pending.attachments?.length) return null;
  return { text: pending.text, attachments: pending.attachments };
}
