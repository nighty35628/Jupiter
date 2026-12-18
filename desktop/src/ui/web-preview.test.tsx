// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { setLang } from "../i18n";
import { AssistantMsg } from "./thread";
import { PreviewContext, resolvePreview, WebPreviewPane, parsePreview } from "./web-preview";
import type { OutgoingCommand } from "../protocol";

afterEach(cleanup);
const page = { type: "web-preview", path: "report.html", title: "Report", workspace: "abc" };
const send = vi.fn(async (cmd: OutgoingCommand) => {
  if (cmd.cmd === "preview_url")
    resolvePreview({
      type: "$preview_url",
      requestId: cmd.requestId,
      url: "http://127.0.0.1:4567/" + (cmd.interactive ? "page" : "thumb") + "/abcd",
    });
});
it("keeps the preview outside the collapsed tools and runs scripts only in the opened pane", async () => {
  setLang("en");
  const open = vi.fn();
  const s = {
    kind: "tool" as const,
    callId: "a",
    args: "{}",
    name: "write_file",
    ok: true,
    startedAt: 0,
    result: "ok",
  };
  const noop = () => {};
  const ui = render(
    <PreviewContext.Provider value={{ send, open }}>
      <AssistantMsg
        pending={false}
        pendingConfirms={[]}
        onApproveConfirm={noop}
        onRejectConfirm={noop}
        onAlwaysAllowConfirm={noop}
        segments={[s, { ...s, callId: "b", name: "present_preview", result: JSON.stringify(page) }]}
      />
    </PreviewContext.Provider>,
  );
  const thumb = await screen.findByTitle("Report");
  expect(thumb.getAttribute("sandbox")).toBe("");
  expect(open).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Open Report" }));
  expect(open).toHaveBeenCalledWith(page);
  ui.unmount();
  const pane = render(
    <PreviewContext.Provider value={{ send, open }}>
      <WebPreviewPane page={page} />
    </PreviewContext.Provider>,
  );
  expect((await screen.findByTitle("Report")).getAttribute("sandbox")).toBe("allow-scripts");
  fireEvent.click(screen.getByText("Refresh"));
  await waitFor(() => expect(send).toHaveBeenCalledTimes(3));
  pane.rerender(
    <PreviewContext.Provider value={{ send, open }}>
      <WebPreviewPane page={{ ...page }} />
    </PreviewContext.Provider>,
  );
  await waitFor(() => expect(send).toHaveBeenCalledTimes(4));
  expect(parsePreview("invalid")).toBeNull();
});
