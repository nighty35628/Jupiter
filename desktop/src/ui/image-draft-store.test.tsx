// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { ImageAttachment } from "../../../src/attachments/types";
import { useImageDraft } from "./image-attachments";
import {
  acknowledgeImageSubmission,
  bindPromptRecovery,
  handoffImageDraft,
  imageSubmissionId,
  readImageDraft,
  rememberImageSubmission,
  writeImageDraft,
} from "./image-draft-store";

const image: ImageAttachment = {
  kind: "image",
  id: "a".repeat(64),
  name: "test.png",
  mime: "image/png",
  width: 2,
  height: 1,
  bytes: 12,
};

describe("durable image drafts", () => {
  it("keeps late asynchronous image intake attached to the original session", () => {
    const key: string = crypto.randomUUID();
    const hook = renderHook(({ session }: { session: string }) => useImageDraft(session), {
      initialProps: { session: key },
    });
    const originalSetter = hook.result.current.setImages;
    hook.rerender({ session: `${key}other` });
    act(() => originalSetter([image]));
    expect(hook.result.current.images).toEqual([]);
    hook.rerender({ session: key });
    expect(hook.result.current.images).toEqual([image]);
    hook.unmount();
    const reopened = renderHook(() => useImageDraft(key));
    expect(reopened.result.current.images).toEqual([image]);
    reopened.unmount();
  });
  it("reuses the original unknown-delivery ID and removes it only on acknowledgement", () => {
    const key = crypto.randomUUID();
    const draft = { text: "", attachments: [image] };
    rememberImageSubmission(key, "stable-id", draft, { ask: true });
    expect(imageSubmissionId(key, draft)).toBe("stable-id");
    expect(imageSubmissionId(key, { ...draft, text: "different intent" })).toBeUndefined();
    writeImageDraft(key, (value) => ({ ...value, text: "next draft" }));
    expect(readImageDraft(key).pending?.ask).toBe(true);
    acknowledgeImageSubmission("stable-id");
    expect(readImageDraft(key).pending).toBeUndefined();
    expect(readImageDraft(key).text).toBe("next draft");
  });
  it("persists pure-image queue entries together with their mode and submission ID", () => {
    const key = crypto.randomUUID();
    const queue = [
      {
        text: "",
        payload: { attachments: [image], ask: true, plan: false, clientId: "queued-id" },
      },
    ];
    writeImageDraft(key, (value) => ({ ...value, queue }));
    expect(JSON.parse(localStorage.getItem(`jupiter.image-draft.v1:${key}`)!).queue).toEqual(queue);
  });
});

describe("prompt recovery ownership", () => {
  it("follows a temporary draft into its conversation without writing to a reused tab", () => {
    const tab = crypto.randomUUID();
    const conversation = crypto.randomUUID();
    const prompt = { clientId: "first", text: "original", attachments: [image] };
    rememberImageSubmission(tab, prompt.clientId, prompt, {});
    const recovery = bindPromptRecovery(tab, prompt);
    expect(handoffImageDraft(tab, conversation)).toBe(true);
    recovery.restore("unrelated");
    expect(readImageDraft(conversation).pending?.clientId).toBe("first");
    recovery.restore("first");
    expect(readImageDraft(conversation)).toEqual({ text: "original", attachments: [image] });
    expect(readImageDraft(tab).text).toBe("");
    writeImageDraft(conversation, () => ({ text: "" }));
    recovery.restore("first");
    expect(readImageDraft(conversation).text).toBe("");
  });

  it("leaves a newer image submission intact", () => {
    const key = crypto.randomUUID();
    const recovery = bindPromptRecovery(key, { clientId: "old", text: "old prompt" });
    rememberImageSubmission(key, "new", { text: "new", attachments: [image] }, {});
    recovery.restore("old");
    expect(readImageDraft(key).pending?.clientId).toBe("new");
    expect(readImageDraft(key).text).toBe("");
  });

  it("retires a rejected image receipt without changing new text or queue", () => {
    const key = crypto.randomUUID();
    const prompt = { clientId: "pending", text: "old", attachments: [image] };
    rememberImageSubmission(key, prompt.clientId, prompt, {});
    const recovery = bindPromptRecovery(key, prompt);
    writeImageDraft(key, (draft) => ({ ...draft, text: "next", queue: ["later"] }));
    recovery.restore(prompt.clientId);
    expect(readImageDraft(key)).toMatchObject({ text: "next", queue: ["later"] });
    expect(readImageDraft(key).pending).toBeUndefined();
    expect(readImageDraft(key).attachments).toEqual([]);
  });
});
