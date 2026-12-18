import { describe, expect, it } from "vitest";
import { recoverUnacceptedPrompt } from "../desktop/src/abort-draft";

const image = {
  kind: "image" as const,
  id: "a".repeat(64),
  name: "draft.png",
  mime: "image/png" as const,
  width: 1,
  height: 1,
  bytes: 1,
};
const pending = { clientId: "first", text: "original", attachments: [image] };
const empty = { text: "" };

describe("desktop prompt recovery", () => {
  it("does not restore accepted text or images on completion", () => {
    expect(recoverUnacceptedPrompt(empty, pending)).toBeNull();
  });
  it("recovers text and images together only for a matching rejection", () => {
    expect(recoverUnacceptedPrompt(empty, pending, "first")).toEqual({
      text: "original",
      attachments: [image],
    });
  });
  it("can restore an image-only submission", () => {
    expect(recoverUnacceptedPrompt(empty, { ...pending, text: "" }, "first")?.attachments).toEqual([
      image,
    ]);
  });
  it("ignores an unrelated or cleared submission", () => {
    expect(recoverUnacceptedPrompt(empty, pending, "other")).toBeNull();
    expect(recoverUnacceptedPrompt(empty, null, "first")).toBeNull();
  });
  it.each([{ text: "new" }, { text: " " }, { text: "", attachments: [image] }])(
    "leaves a newer draft untouched: %j",
    (current) => {
      expect(recoverUnacceptedPrompt(current, pending, "first")).toBeNull();
    },
  );
});
