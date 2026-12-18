// @vitest-environment jsdom

import { open as openDialog, save as saveDialog } from "@tauri-apps/plugin-dialog";
import { openUrl } from "@tauri-apps/plugin-opener";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { type CSSProperties, type ReactNode, forwardRef, useImperativeHandle } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const tauri = vi.hoisted(() => {
  const listeners = new Map<string, Array<(event: { payload: unknown }) => void>>();
  const listenFailures = new Set<string>();
  const defaultInvoke = (cmd: string, payload?: unknown) => {
    if (cmd === "rpc_spawn" || cmd === "rpc_send") return Promise.resolve();
    if (cmd === "read_file_preview") {
      const path =
        typeof payload === "object" && payload && "path" in payload
          ? String((payload as { path?: unknown }).path)
          : "untitled.txt";
      return Promise.resolve({
        path,
        absPath: `/tmp/jupiter-streaming-test/${path}`,
        name: path.split("/").filter(Boolean).pop() || path,
        kind: "text",
        bytes: 12,
        modifiedMs: null,
        text: "preview text",
        truncated: false,
      });
    }
    if (cmd.startsWith("plugin:")) return Promise.resolve();
    return Promise.resolve();
  };
  const invoke = vi.fn(defaultInvoke);
  return {
    listeners,
    listenFailures,
    invoke,
    defaultInvoke,
    emit(event: string, payload: unknown) {
      for (const handler of listeners.get(event) ?? []) handler({ payload });
    },
  };
});

const splashMockState = vi.hoisted(() => ({
  shouldShow: false,
  shouldShowCalls: 0,
}));

const transcriptMock = vi.hoisted(() => ({
  initialTopMostItemIndex: undefined as number | undefined,
  startReached: undefined as undefined | ((index: number) => void),
  followOutput: undefined as undefined | (() => unknown),
  atBottomStateChange: undefined as undefined | ((atBottom: boolean) => void),
  totalListHeightChanged: undefined as undefined | (() => void),
  scrollTo: vi.fn(),
  scrollToIndex: vi.fn(),
}));

vi.mock("@tauri-apps/api/core", () => ({
  convertFileSrc: (path: string) => `asset://localhost/${encodeURIComponent(path)}`,
  invoke: tauri.invoke,
}));

vi.mock("@tauri-apps/api/event", () => ({
  emitTo: vi.fn(() => Promise.resolve()),
  listen: vi.fn(async (event: string, handler: (event: { payload: unknown }) => void) => {
    if (tauri.listenFailures.has(event)) throw new Error(`listen failed: ${event}`);
    const bucket = tauri.listeners.get(event) ?? [];
    bucket.push(handler);
    tauri.listeners.set(event, bucket);
    return () => {
      const next = (tauri.listeners.get(event) ?? []).filter((item) => item !== handler);
      tauri.listeners.set(event, next);
    };
  }),
}));

vi.mock("@tauri-apps/api/window", () => ({
  getCurrentWindow: () => ({
    isFullscreen: vi.fn(() => Promise.resolve(false)),
    isMaximized: vi.fn(() => Promise.resolve(false)),
    isFocused: vi.fn(() => Promise.resolve(true)),
    setFullscreen: vi.fn(() => Promise.resolve()),
    toggleMaximize: vi.fn(() => Promise.resolve()),
    minimize: vi.fn(() => Promise.resolve()),
    unminimize: vi.fn(() => Promise.resolve()),
    show: vi.fn(() => Promise.resolve()),
    hide: vi.fn(() => Promise.resolve()),
    setFocus: vi.fn(() => Promise.resolve()),
    close: vi.fn(() => Promise.resolve()),
    listen: vi.fn(() => Promise.resolve(() => {})),
  }),
}));

vi.mock("@tauri-apps/api/webview", () => ({
  getCurrentWebview: () => ({
    onDragDropEvent: vi.fn(() => Promise.resolve(() => {})),
  }),
}));

vi.mock("@tauri-apps/plugin-dialog", () => ({
  open: vi.fn(() => Promise.resolve(null)),
  save: vi.fn(() => Promise.resolve(null)),
}));

vi.mock("@tauri-apps/plugin-notification", () => ({
  isPermissionGranted: vi.fn(() => Promise.resolve(false)),
  requestPermission: vi.fn(() => Promise.resolve("denied")),
  sendNotification: vi.fn(),
}));

vi.mock("@tauri-apps/plugin-opener", () => ({
  openUrl: vi.fn(() => Promise.resolve()),
}));

vi.mock("react-virtuoso", () => ({
  Virtuoso: forwardRef(function VirtuosoMock(
    props: {
      data?: unknown[];
      scrollerRef?: (element: HTMLElement | Window | null) => void;
      totalCount?: number;
      style?: CSSProperties;
      itemContent: (index: number, item?: unknown) => ReactNode;
      firstItemIndex?: number;
      initialTopMostItemIndex?: number;
      computeItemKey?: (index: number, item: unknown) => string;
      startReached?: (index: number) => void;
      followOutput?: () => unknown;
      atBottomStateChange?: (atBottom: boolean) => void;
      totalListHeightChanged?: () => void;
      components?: {
        Item?: (props: { children: ReactNode; style?: CSSProperties }) => ReactNode;
        Header?: (props: { context?: { historyControl: ReactNode } }) => ReactNode;
        Footer?: () => ReactNode;
      };
      context?: { historyControl: ReactNode };
    },
    ref,
  ) {
    useImperativeHandle(ref, () => ({ scrollTo: transcriptMock.scrollTo, scrollToIndex: transcriptMock.scrollToIndex }));
    transcriptMock.startReached = props.startReached;
    transcriptMock.initialTopMostItemIndex = props.initialTopMostItemIndex;
    transcriptMock.followOutput = props.followOutput;
    transcriptMock.atBottomStateChange = props.atBottomStateChange;
    transcriptMock.totalListHeightChanged = props.totalListHeightChanged;
    const items = props.data ?? Array.from({ length: props.totalCount ?? 0 }, () => undefined);
    const Item = props.components?.Item ?? "div";
    return (
      <div ref={props.scrollerRef} data-testid="virtuoso" data-first-item-index={props.firstItemIndex ?? 0} style={props.style}>
        {props.components?.Header ? <props.components.Header context={props.context} /> : null}
        {items.map((item, index) => (
          <Item key={props.computeItemKey?.(index + (props.firstItemIndex ?? 0), item) ?? index}
            data-item-index={index + (props.firstItemIndex ?? 0)}>
            {props.itemContent(index + (props.firstItemIndex ?? 0), item)}
          </Item>
        ))}
        {props.components?.Footer ? <props.components.Footer /> : null}
      </div>
    );
  }),
}));

vi.mock("./CommandPalette", () => ({
  CommandPalette: () => null,
  Toast: () => null,
  buildCommands: vi.fn(() => []),
  useCommandPalette: vi.fn(() => ({ open: false, setOpen: vi.fn() })),
}));

vi.mock("./Markdown", () => ({
  WorkspaceProvider: ({ children }: { children?: unknown }) => children ?? null,
  Markdown: ({ source }: { source: string }) => <>{source}</>,
}));

vi.mock("./ui/splash", () => ({
  Splash: ({ onDone }: { onDone: () => void }) => (
    <button type="button" data-testid="splash" onClick={onDone}>
      Jupiter splash
    </button>
  ),
  shouldShowSplash: () => {
    splashMockState.shouldShowCalls += 1;
    return splashMockState.shouldShow;
  },
}));

vi.mock("./theme", () => ({
  FONT_FAMILY: { SANS: "sans" },
  FONT_FAMILY_STACK: { sans: "sans-serif" },
  FONT_SCALE: { MEDIUM: "medium" },
  FONT_SCALE_ZOOM: { medium: 1 },
  THEME: { LIGHT: "light", DARK: "dark" },
  defaultStyleForTheme: vi.fn(() => "default"),
  isFontFamily: vi.fn((value) => value === "sans"),
  isFontScale: vi.fn((value) => value === "medium"),
  isTheme: vi.fn((value) => value === "light" || value === "dark"),
  isThemeStyle: vi.fn((value) => value === "default"),
  themeForStyle: vi.fn(() => "light"),
}));

HTMLCanvasElement.prototype.getContext = vi.fn() as never;
Element.prototype.scrollIntoView = vi.fn();
Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: vi.fn().mockImplementation((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })),
});

import { App, shouldSkipInactiveTabRuntimeRender } from "./App";
import { t } from "./i18n";
import { HISTORY_INDEX_ORIGIN } from "./ui/history-page-state";

async function emitRpc(line: Record<string, unknown>) {
  await act(async () => {
    tauri.emit("rpc:event", { data: JSON.stringify(line) });
    await Promise.resolve();
  });
}

async function emitBootstrap(
  tabId = "tab-1",
  workspaceDir = "/tmp/jupiter-streaming-test",
  opts: { busy?: boolean; promptHistory?: string[] } = {},
) {
  await emitRpc({
    type: "$tab_opened",
    tabId,
    workspaceDir,
    active: true,
    ...(opts.busy !== undefined ? { busy: opts.busy } : {}),
  });
  await waitFor(() =>
    expect(tauri.invoke).toHaveBeenCalledWith("rpc_send", {
      line: JSON.stringify({ cmd: "tab_activate", tabId }),
    }),
  );
  await emitRpc({
    type: "$settings",
    tabId,
    reasoningEffort: "high",
    editMode: "review",
    budgetUsd: null,
    workspaceDir,
    recentWorkspaces: [],
    model: "deepseek-v4-flash",
    subagentModels: {},
    contextTokens: {},
    showSystemEvents: true,
    processCardsDefaultOpen: false,
    memoryConfirmWrites: false,
    memoryGlobalEnabled: true,
    promptHistory: opts.promptHistory ?? [],
    version: "test",
  });
  await emitRpc({ type: "$ready", tabId });
}

function sentRpcCommands(): Array<Record<string, unknown>> {
  return tauri.invoke.mock.calls
    .filter((call) => call[0] === "rpc_send")
    .map((call) => JSON.parse((call[1] as { line: string }).line));
}

function contextTabTitles(): string[] {
  return Array.from(document.querySelectorAll(".ctx-tabs .ctx-tab-title")).map(
    (node) => node.textContent?.trim() ?? "",
  );
}

function contextTabByTitle(title: string): HTMLElement {
  const tabs = Array.from(document.querySelectorAll<HTMLElement>(".ctx-tab"));
  const tab = tabs.find(
    (item) => item.querySelector(".ctx-tab-title")?.textContent?.trim() === title,
  );
  if (!tab) throw new Error(`Missing context tab: ${title}`);
  return tab;
}

function clickContextTab(title: string) {
  fireEvent.click(contextTabByTitle(title));
}

function closeActiveContextTab() {
  const contextPanel = document.querySelector(".ctx");
  expect(contextPanel).toBeTruthy();
  fireEvent.click(
    within(contextPanel as HTMLElement).getByRole("button", {
      name: "Close",
    }),
  );
}

function activeApp(): HTMLElement {
  const app = Array.from(document.querySelectorAll<HTMLElement>(".app")).find(
    (item) => item.style.display !== "none",
  );
  if (!app) throw new Error("Missing active app");
  return app;
}

function visibleMain(): HTMLElement {
  const main = Array.from(activeApp().querySelectorAll<HTMLElement>(".main")).find(
    (item) => item.style.display !== "none",
  );
  if (!main) throw new Error("Missing visible main");
  return main;
}

const originalViewportWidth = window.innerWidth;
beforeEach(() => {
  delete document.documentElement.dataset.runtime;
  delete document.documentElement.dataset.nativeWindow;
  Object.defineProperty(window, "innerWidth", { value: originalViewportWidth, configurable: true });
  tauri.listeners.clear();
  tauri.listenFailures.clear();
  tauri.invoke.mockReset();
  tauri.invoke.mockImplementation(tauri.defaultInvoke);
  transcriptMock.scrollTo.mockClear();
  transcriptMock.scrollToIndex.mockClear();
  vi.mocked(openDialog).mockReset();
  vi.mocked(openDialog).mockResolvedValue(null as never);
  vi.mocked(saveDialog).mockReset();
  vi.mocked(saveDialog).mockResolvedValue(null);
  vi.mocked(openUrl).mockReset();
  vi.mocked(openUrl).mockResolvedValue(undefined);
  localStorage.clear();
  splashMockState.shouldShow = false;
  splashMockState.shouldShowCalls = 0;
  sessionStorage.setItem("jupiter.splash.shown", "1");
});

afterEach(() => {
  cleanup();
  delete document.documentElement.dataset.runtime;
  delete document.documentElement.dataset.nativeWindow;
  Object.defineProperty(window, "innerWidth", { value: originalViewportWidth, configurable: true });
});

describe("history paging UI wire", () => {
  const history = { generation: "g1", beforeCursor: "before-50", hasMore: true, totalTurns: 50, sourceSize: 1000 };
  const user = (turn: number) => ({ kind: "user", text: `history user ${turn}`, messageId: `hu${turn}`, turn, rollbackRef: { turn, role: "user" } });
  const snapshot = () => ({
    type: "$session_loaded", tabId: "tab-1", name: "paged", history, runtimeReady: false,
    snapshot: { sessionId: "sid", bindingId: 2, reason: "load", payloadBytes: 0, truncated: false },
    messages: [user(50)], sessionFiles: [],
    carryover: { totalCostUsd: 0, cacheHitTokens: 0, cacheMissTokens: 0, totalCompletionTokens: 0 },
  });
  const page = (requestId: unknown) => ({
    type: "$session_history_page", tabId: "tab-1", name: "paged", sessionId: "sid", bindingId: 2,
    requestId, messages: [user(49), user(50)], history: { ...history, beforeCursor: "before-49" },
  });
  const pageCommands = () => sentRpcCommands().filter((cmd) => cmd.cmd === "session_history_page");
  const olderButton = () => within(visibleMain()).getByRole("button", { name: t("thread.loadOlderHistory" as Parameters<typeof t>[0]) });
  const messageText = (turn: number) => within(screen.getByTestId("virtuoso")).getByText(`history user ${turn}`, { selector: ".msg-text" });
  async function start(overrides: Record<string, unknown> = {}) {
    render(<App />);
    await waitFor(() => expect(tauri.listeners.has("rpc:event")).toBe(true));
    await emitBootstrap();
    await emitRpc({ ...snapshot(), ...overrides });
  }

  it("opts into paging resync and waits for runtime readiness", async () => {
    await start();
    expect(sentRpcCommands()).toContainEqual({ cmd: "desktop_resync", historyPaging: true });
    expect(visibleMain().querySelector("textarea")?.disabled).toBe(true);
    await emitRpc({ type: "$ready", tabId: "tab-1" });
    expect(visibleMain().querySelector("textarea")?.disabled).toBe(false);
    expect(visibleMain().querySelector("[data-history-partial]")).not.toBeNull();
  });

  it("keeps a defined initial index after returning from paged history to a new chat", { retry: 0 }, async () => {
    await start();
    await emitRpc({ ...snapshot(), name: "fresh", history: undefined, messages: [], snapshot: { sessionId: "fresh-id", bindingId: 3, reason: "new", payloadBytes: 0, truncated: false } });
    await emitRpc({ type: "user.message", tabId: "tab-1", id: 1, ts: "now", turn: 1, clientId: "fresh-client", text: "new chat first question" });
    expect(within(visibleMain()).getByText("new chat first question", { selector: ".msg-text" })).toBeTruthy();
    expect(transcriptMock.initialTopMostItemIndex).toBe(0);
    await emitRpc({ type: "model.final", tabId: "tab-1", id: 2, ts: "now", turn: 1, content: "new chat first answer" });
    expect(within(visibleMain()).getByText("new chat first answer")).toBeTruthy();
  });

  it("contains transcript margins inside measured Virtuoso rows", async () => {
    await start();
    const row = messageText(50).closest<HTMLElement>("[data-item-index]")!;
    expect(row.style.display).toBe("flow-root");
  });

  it("keeps the mounted live row through a busy history rewrite", async () => {
    await start();
    await emitRpc({ type: "user.message", tabId: "tab-1", id: 1, ts: "now", turn: 51, clientId: "live-client", text: "history user 51" });
    await emitRpc({ type: "model.delta", tabId: "tab-1", id: 2, ts: "now", turn: 51, channel: "content", text: "active answer" });
    const row = messageText(51).closest("[data-item-index]");
    await emitRpc({ ...snapshot(), busy: true, history: { ...history, generation: "g2" }, messages: [user(2)] });
    expect(messageText(51).closest("[data-item-index]")).toBe(row);
    expect(within(visibleMain()).getByText("active answer")).toBeTruthy();
  });

  it("keeps programmatic follow active but lets a wheel gesture reach history paging", async () => {
    await start();
    const scroller = screen.getByTestId("virtuoso");
    Object.defineProperties(scroller, { scrollHeight: { value: 10_000, configurable: true }, clientHeight: { value: 800, configurable: true } });
    scroller.scrollTop = 9_200;
    fireEvent.scroll(scroller);
    scroller.scrollTop = 0;
    fireEvent.scroll(scroller);
    expect(transcriptMock.followOutput?.()).toBe("auto");
    fireEvent.wheel(scroller, { deltaY: -1 });
    await act(() => new Promise((resolve) => requestAnimationFrame(resolve)));
    transcriptMock.scrollTo.mockClear();
    await act(async () => transcriptMock.totalListHeightChanged?.());
    expect(transcriptMock.followOutput?.()).toBe(false);
    expect(transcriptMock.scrollTo).not.toHaveBeenCalled();
    await act(async () => transcriptMock.startReached?.(HISTORY_INDEX_ORIGIN));
    expect(pageCommands()).toHaveLength(1);
  });

  it.each([undefined, "Saved session title"])("keeps the session header stable across prepends (saved title: %s)", async (summary) => {
    await start();
    if (summary) await emitRpc({ type: "$sessions", tabId: "tab-1", items: [{ name: "paged", summary, messageCount: 100, mtime: "now" }] });
    const heading = () => visibleMain().querySelector(".main-head h1")!.textContent;
    expect(heading()).toBe(summary ?? "paged");
    fireEvent.click(olderButton());
    await waitFor(() => expect(pageCommands()).toHaveLength(1));
    await emitRpc(page(pageCommands()[0].requestId));
    expect(heading()).toBe(summary ?? "paged");
  });

  it("uses turn one as paged title fallback while preserving legacy first-user titles", async () => {
    await start({ history: undefined });
    expect(visibleMain().querySelector(".main-head h1")!.textContent).toBe("history user 50");
    await emitRpc({ ...snapshot(), messages: [user(1), user(50)] });
    expect(visibleMain().querySelector(".main-head h1")!.textContent).toBe("history user 1");
  });

  it("locks top paging to one request, retries the same cursor, and anchors stable rows", async () => {
    await start();
    const original = messageText(50).closest("[data-item-index]")!;
    const oldIndex = original.getAttribute("data-item-index");
    await act(async () => {
      transcriptMock.startReached?.(HISTORY_INDEX_ORIGIN);
      transcriptMock.startReached?.(HISTORY_INDEX_ORIGIN);
    });
    expect(pageCommands()).toHaveLength(1);
    expect(pageCommands()[0]).toMatchObject({ name: "paged", sessionId: "sid", bindingId: 2, cursor: "before-50", generation: "g1" });
    expect(visibleMain().querySelector("[aria-busy=true]")).not.toBeNull();
    const firstRequest = pageCommands()[0].requestId;
    await emitRpc({ ...page(firstRequest), error: "temporary read failure", messages: [], history: undefined });
    expect(within(visibleMain()).getByRole("alert").textContent).toBe(t("thread.historyLoadFailed" as Parameters<typeof t>[0]));
    await act(async () => transcriptMock.startReached?.(HISTORY_INDEX_ORIGIN));
    expect(pageCommands()).toHaveLength(1);
    fireEvent.click(within(visibleMain()).getByRole("button", { name: t("app.retryApiRequest") }));
    await waitFor(() => expect(pageCommands()).toHaveLength(2));
    expect(pageCommands()[1].cursor).toBe("before-50");
    await emitRpc(page(firstRequest));
    expect(screen.queryByText("history user 49")).toBeNull();
    transcriptMock.scrollTo.mockClear();
    await emitRpc(page(pageCommands()[1].requestId));
    expect(messageText(50).closest("[data-item-index]")).toBe(original);
    expect(original.getAttribute("data-item-index")).toBe(oldIndex);
    expect(screen.getByTestId("virtuoso").getAttribute("data-first-item-index")).toBe(String(HISTORY_INDEX_ORIGIN - 1));
    await act(async () => {
      transcriptMock.atBottomStateChange?.(true);
      transcriptMock.totalListHeightChanged?.();
    });
    expect(transcriptMock.followOutput?.()).toBe(false);
    expect(transcriptMock.scrollTo).not.toHaveBeenCalled();
    const rollback = messageText(49).closest(".thread-inner")!.querySelector<HTMLButtonElement>(".rollback-btn")!;
    expect(rollback.disabled).toBe(false);
    fireEvent.click(rollback);
    await waitFor(() => expect(sentRpcCommands()).toContainEqual(expect.objectContaining({ cmd: "rollback_to_turn", turn: 49, role: "user", historyGeneration: "g1" })));
  });

  it("sends binding and generation on detail requests and leaves failed detail retryable", async () => {
    await start({ messages: [{ ...user(50), displayTruncated: { originalChars: 9999 } }] });
    fireEvent.click(within(visibleMain()).getByRole("button", { name: t("thread.loadFullTurn") }));
    await waitFor(() => expect(sentRpcCommands().some((cmd) => cmd.cmd === "session_turn_load")).toBe(true));
    const detail = sentRpcCommands().find((cmd) => cmd.cmd === "session_turn_load")!;
    expect(detail).toMatchObject({ name: "paged", sessionId: "sid", bindingId: 2, generation: "g1", turn: 50 });
    await emitRpc({ type: "$session_turn_loaded", tabId: "tab-1", name: "paged", sessionId: "sid", bindingId: 2,
      requestId: detail.requestId, generation: "g1", turn: 50, messages: [], error: "Display limit exceeded" });
    expect(messageText(50)).toBeTruthy();
    expect(screen.getByText("Display limit exceeded")).toBeTruthy();
    expect((within(visibleMain()).getByRole("button", { name: t("thread.loadFullTurn") }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("surfaces transport failure while respecting the shared transport lock", async () => {
    await start();
    tauri.invoke.mockImplementation((cmd, payload): ReturnType<typeof tauri.defaultInvoke> => {
      if (cmd === "rpc_send" && JSON.parse((payload as { line: string }).line).cmd === "session_history_page") return Promise.reject<void>(new Error("offline"));
      return tauri.defaultInvoke(cmd, payload);
    });
    fireEvent.click(olderButton());
    await waitFor(() => expect(within(visibleMain()).getByRole("alert")).toBeTruthy());
    expect((within(visibleMain()).getByRole("button", { name: t("app.retryApiRequest") }) as HTMLButtonElement).disabled).toBe(true);
    expect(messageText(50)).toBeTruthy();
  });

  it("resets old pages on a correlated rewrite", async () => {
    await start();
    fireEvent.click(olderButton());
    await waitFor(() => expect(pageCommands()).toHaveLength(1));
    await emitRpc({ ...page(pageCommands()[0].requestId), error: "changed", messages: [], history: undefined });
    fireEvent.click(within(visibleMain()).getByRole("button", { name: t("app.retryApiRequest") }));
    await waitFor(() => expect(pageCommands()).toHaveLength(2));
    await emitRpc({ ...page(pageCommands()[1].requestId), reset: true, messages: [user(2)], history: { ...history, generation: "g2" } });
    expect(screen.queryByText("history user 50")).toBeNull();
    expect(messageText(2)).toBeTruthy();
    expect(screen.getByTestId("virtuoso").getAttribute("data-first-item-index")).toBe(String(HISTORY_INDEX_ORIGIN));
  });

  it.each([false, true])("keeps omitted user previews out of edit and rollback, exportRequired=%s", async (exportRequired) => {
    await start({ messages: [{ ...user(49), rollbackRef: null, historyOmission: { byteLength: 50_000_000, exportRequired } }, user(50)] });
    const row = messageText(49).closest(".thread-inner")!;
    expect(row.querySelector(".edit-btn")).toBeNull();
    expect(row.querySelector<HTMLButtonElement>(".rollback-btn")!.disabled).toBe(true);
    const notice = row.querySelector<HTMLElement>("[data-history-omission]")!;
    expect(within(notice).getByText(t("thread.historyFolded"))).toBeTruthy();
    if (exportRequired) {
      expect(within(notice).queryByRole("button", { name: t("thread.loadFullTurn") })).toBeNull();
      vi.mocked(saveDialog).mockResolvedValue("/tmp/paged-export.md");
      fireEvent.click(within(notice).getByRole("button", { name: t("app.header.exportMd") }));
      await waitFor(() => expect(sentRpcCommands()).toContainEqual(expect.objectContaining({ cmd: "session_export", name: "paged", path: "/tmp/paged-export.md" })));
      expect(sentRpcCommands().some((cmd) => cmd.cmd === "session_turn_load")).toBe(false);
    } else {
      fireEvent.click(within(notice).getByRole("button", { name: t("thread.loadFullTurn") }));
      await waitFor(() => expect(sentRpcCommands()).toContainEqual(expect.objectContaining({ cmd: "session_turn_load", turn: 49 })));
    }
  });

  it("carries omitted assistant metadata to an export-only folded notice", async () => {
    await start({ messages: [user(50), { kind: "assistant", turn: 50, messageId: "a50", pending: false,
      segments: [{ kind: "text", text: "bounded assistant preview" }], rollbackRef: null,
      historyOmission: { byteLength: 50_000_000, exportRequired: true } }] });
    const notice = visibleMain().querySelector<HTMLElement>("[data-history-omission]")!;
    expect(within(notice).getByRole("button", { name: t("app.header.exportMd") })).toBeTruthy();
    expect(within(visibleMain()).queryByRole("button", { name: t("thread.loadFullTurn") })).toBeNull();
  });
});

describe("Web workbench layout", () => {
  async function startWeb(width: number, busy = false) {
    document.documentElement.dataset.runtime = "web";
    document.documentElement.dataset.nativeWindow = "false";
    Object.defineProperty(window, "innerWidth", { value: width, configurable: true });
    render(<App />);
    await waitFor(() => expect(tauri.listeners.has("rpc:event")).toBe(true));
    await emitBootstrap("web-tab", "/tmp/web-layout", { busy });
  }

  async function resizeWeb(width: number) {
    Object.defineProperty(window, "innerWidth", { value: width, configurable: true });
    fireEvent(window, new Event("resize"));
    await act(() => new Promise((resolve) => requestAnimationFrame(resolve)));
  }

  it.each([375, 727, 1440])("keeps tool selection in the open bottom panel at width %s", { retry: 0 }, async (width) => {
    await startWeb(width);
    const app = activeApp();
    fireEvent.click(screen.getByRole("button", { name: "Toggle bottom bar" }));
    const assertBottom = (mode?: string) => {
      expect(app.dataset.bottomCollapsed).toBe("false");
      expect(app.dataset.ctxCollapsed).toBe("true");
      expect(app.dataset.webDrawerOpen).toBe("false");
      expect(app.querySelector(".ctx")?.getAttribute("data-placement")).toBe("bottom");
      if (mode) expect(app.querySelector(".ctx")?.getAttribute("data-mode")).toBe(mode);
    };
    assertBottom();
    fireEvent.click(within(app.querySelector(".ctx") as HTMLElement).getByText("Files"));
    assertBottom("files");
    for (const [label, mode] of [["Library", "library"], ["Side Chat", "sidechat"], ["Review", "review"], ["Terminal", "terminal"]]) {
      fireEvent.click(screen.getByRole("button", { name: "Add panel" }));
      fireEvent.click(screen.getByRole("menuitem", { name: label }));
      assertBottom(mode);
    }
    clickContextTab("Files");
    assertBottom("files");
    closeActiveContextTab();
    assertBottom("terminal");
  });

  it.each(["/tmp/target-workspace", undefined])(
    "includes workspace context when loading a sidebar session (workspace: %s)",
    async (workspace) => {
      await startWeb(1024);
      await emitRpc({
        type: "$sessions",
        tabId: "web-tab",
        items: [
          {
            name: "target-web-session",
            summary: "Target web chat",
            messageCount: 2,
            mtime: new Date().toISOString(),
            workspace,
            workspaceStatus: "ok",
          },
        ],
      });
      const sidebar = activeApp().querySelector<HTMLElement>(".sidebar")!;
      fireEvent.click(within(sidebar).getByText("Target web chat").closest(".session-item")!);
      await waitFor(() => {
        expect(sentRpcCommands()).toContainEqual(
          expect.objectContaining({
            cmd: "session_load",
            historyPaging: true,
            name: "target-web-session",
            workspaceDir: workspace ?? "/tmp/web-layout",
            openInNewTab: false,
          }),
        );
      });
    },
  );

  it("keeps the docked sidebar, draft and busy task through quick and full settings", async () => {
    await startWeb(727, true);
    const app = activeApp();
    const sidebar = app.querySelector(".sidebar")!;
    const composer = visibleMain().querySelector("textarea")!;
    fireEvent.change(composer, { target: { value: "unfinished draft" } });
    expect(app.dataset.webLayout).toBe("compact");
    expect(app.dataset.sideCollapsed).toBe("false");
    expect(app.querySelector(".win-controls")).toBeNull();
    expect(app.querySelector("[data-tauri-drag-region]")).toBeNull();
    const settingsButton = within(sidebar as HTMLElement).getByRole("button", { name: "Settings" });
    settingsButton.focus();
    fireEvent.click(settingsButton);
    const quick = screen.getByRole("dialog", { name: "Settings" });
    expect(quick.className).toBe("settings-card");
    expect(app.dataset.sideCollapsed).toBe("false");
    expect(sidebar.hasAttribute("inert")).toBe(true);
    fireEvent.click(within(quick).getByRole("button", { name: "Settings" }));
    expect(app.querySelector(".settings-card")).toBeNull();
    expect(app.querySelector(".settings-mask")).not.toBeNull();
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(app.querySelector(".settings-mask")).toBeNull();
    expect(app.querySelector(".sidebar")).toBe(sidebar);
    expect(visibleMain().querySelector("textarea")).toBe(composer);
    expect(composer.value).toBe("unfinished draft");
    expect(sidebar.hasAttribute("inert")).toBe(false);
    expect(document.activeElement).toBe(settingsButton);
    expect(sentRpcCommands().some((cmd) => cmd.cmd === "abort")).toBe(false);
    expect(localStorage.getItem("jupiter.web.layout.v1.sideCollapsed")).toBeNull();
    await resizeWeb(375);
    await resizeWeb(727);
    expect(app.querySelector(".sidebar")).toBe(sidebar);
    expect(composer.value).toBe("unfinished draft");
    expect(app.dataset.sideCollapsed).toBe("false");
  });

  it("closes narrow drawers with Esc without aborting, and restores settings to the open drawer", async () => {
    await startWeb(375, true);
    const app = activeApp();
    const sidebar = app.querySelector<HTMLElement>(".sidebar")!;
    expect(sidebar.hasAttribute("inert")).toBe(true);
    const toggle = screen.getByTitle("Sidebar");
    toggle.focus();
    fireEvent.click(toggle);
    expect(app.dataset.sideCollapsed).toBe("false");
    const settingsButton = within(sidebar).getByRole("button", { name: "Settings" });
    settingsButton.focus();
    fireEvent.click(settingsButton);
    expect(app.dataset.sideCollapsed).toBe("false");
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(app.querySelector(".settings-card")).toBeNull();
    expect(sidebar.hasAttribute("inert")).toBe(false);
    expect(app.dataset.sideCollapsed).toBe("false");
    expect(document.activeElement).toBe(settingsButton);
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(app.dataset.sideCollapsed).toBe("true");
    expect(sentRpcCommands().some((cmd) => cmd.cmd === "abort")).toBe(false);
    expect(localStorage.getItem("jupiter.web.layout.v1.sideCollapsed")).toBeNull();
  });

  it("treats compact info and right panels as overlays without taking away the left column", async () => {
    await startWeb(727);
    const app = activeApp();
    const sideWidth = app.style.getPropertyValue("--side-width");
    fireEvent.click(screen.getByRole("button", { name: "Show information" }));
    expect(app.dataset.webDrawerOpen).toBe("true");
    expect(app.style.getPropertyValue("--side-width")).toBe(sideWidth);
    expect(app.style.getPropertyValue("--ctx-width")).toBe("0px");
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(app.dataset.contextInfoOpen).toBe("false");
    fireEvent.click(screen.getByRole("button", { name: "Toggle right sidebar" }));
    expect(app.dataset.ctxCollapsed).toBe("false");
    expect(app.dataset.sideCollapsed).toBe("false");
    expect(app.style.getPropertyValue("--ctx-width")).toBe("0px");
    fireEvent.click(app.querySelector(".web-drawer-scrim")!);
    fireEvent.click(app.querySelector(".web-drawer-scrim")!);
    expect(app.dataset.ctxCollapsed).toBe("true");
    expect(localStorage.getItem("jupiter.web.layout.v1.ctxCollapsed")).toBeNull();
  });

  it("uses the same transient operations for keyboard panel toggles", async () => {
    await startWeb(375, true);
    const app = activeApp();
    fireEvent.keyDown(window, { key: "b", ctrlKey: true });
    expect(app.dataset.sideCollapsed).toBe("false");
    fireEvent.keyDown(window, { key: "b", ctrlKey: true, altKey: true });
    expect(app.dataset.sideCollapsed).toBe("true");
    expect(app.dataset.ctxCollapsed).toBe("false");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(app.dataset.ctxCollapsed).toBe("true");
    expect(localStorage.getItem("jupiter.sideCollapsed")).toBeNull();
    expect(localStorage.getItem("jupiter.ctxCollapsed")).toBeNull();
    expect(localStorage.getItem("jupiter.web.layout.v1.sideCollapsed")).toBeNull();
    expect(localStorage.getItem("jupiter.web.layout.v1.ctxCollapsed")).toBeNull();
    expect(sentRpcCommands().some((cmd) => cmd.cmd === "abort")).toBe(false);
  });

  it("preserves quick-settings shortcut toggling without leaking global tab actions", async () => {
    await startWeb(727);
    fireEvent.keyDown(window, { key: ",", ctrlKey: true });
    expect(activeApp().querySelector(".settings-card")).not.toBeNull();
    fireEvent.keyDown(window, { key: "t", ctrlKey: true });
    expect(sentRpcCommands().some((cmd) => cmd.cmd === "tab_open")).toBe(false);
    fireEvent.keyDown(window, { key: ",", ctrlKey: true });
    expect(activeApp().querySelector(".settings-card")).toBeNull();
  });

  it("keeps the drawer open when Esc dismisses jobs opened through settings", async () => {
    await startWeb(375, true);
    fireEvent.click(screen.getByTitle("Sidebar"));
    const sidebar = activeApp().querySelector<HTMLElement>(".sidebar")!;
    fireEvent.click(within(sidebar).getByRole("button", { name: "Settings" }));
    fireEvent.click(activeApp().querySelector(".settings-card-row")!);
    expect(activeApp().querySelector(".jobs-mask")).not.toBeNull();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(activeApp().querySelector(".jobs-mask")).toBeNull();
    expect(activeApp().dataset.sideCollapsed).toBe("false");
    expect(sentRpcCommands().some((cmd) => cmd.cmd === "abort")).toBe(false);
  });
});

describe("App streaming events", () => {
  it("anchors the transcript viewport without an unresolved flex percentage height", { retry: 0 }, async () => {
    render(<App />);
    await waitFor(() => expect(tauri.listeners.has("rpc:event")).toBe(true));
    await emitBootstrap("tab-viewport");
    await emitRpc({ type: "user.message", tabId: "tab-viewport", turn: 1, text: "viewport regression" });
    const scroller = screen.getByTestId("virtuoso");
    expect(scroller.style.position).toBe("absolute");
    expect(scroller.style.inset).toBe("0px");
    expect(scroller.style.height).toBe("");
    expect(within(scroller).getByText("viewport regression")).toBeTruthy();
  });

  it("cleans up listeners that registered before a sibling subscription fails", async () => {
    tauri.listenFailures.add("rpc:stderr");

    render(<App />);

    await waitFor(() =>
      expect(screen.getByRole("heading", { name: "Jupiter could not start" })).toBeTruthy(),
    );
    expect(tauri.listeners.get("rpc:event") ?? []).toHaveLength(0);
    expect(tauri.listeners.get("rpc:exit") ?? []).toHaveLength(0);
    expect(tauri.invoke).not.toHaveBeenCalledWith("rpc_spawn");
  });

  it("starts a blank chat with the composer centered and workspace picker in the composer", async () => {
    render(<App />);

    await waitFor(() => expect(tauri.listeners.has("rpc:event")).toBe(true));
    await emitBootstrap("tab-new", "/tmp/jupiter-streaming-test");

    expect(screen.getByText("What should we do in Jupiter today?")).toBeTruthy();
    expect(document.querySelector(".empty-state .composer-wrap--hero")).toBeTruthy();
    expect(document.querySelector(".main > .composer-wrap")).toBeNull();

    const workspaceButton = screen.getByRole("button", {
      name: /Switch workspace: jupiter-streaming-test/,
    });
    fireEvent.click(workspaceButton);

    expect(screen.getByText("Switch workspace")).toBeTruthy();
    expect(document.querySelector(".wd-pop")?.textContent).toContain("jupiter-streaming-test");
  });

  it("offers a one-click manual retry after a retryable API failure", async () => {
    render(<App />);

    await waitFor(() => expect(tauri.listeners.has("rpc:event")).toBe(true));
    await emitBootstrap("tab-retry", "/tmp/jupiter-streaming-test");
    await emitRpc({
      type: "user.message",
      tabId: "tab-retry",
      id: 1,
      ts: "2026-08-14T00:00:00.000Z",
      turn: 1,
      text: "hello",
    });
    await emitRpc({
      type: "error",
      tabId: "tab-retry",
      id: 2,
      ts: "2026-08-14T00:00:01.000Z",
      turn: 1,
      message: "connection refused",
      recoverable: false,
      retryable: true,
    });
    await emitRpc({ type: "$turn_complete", tabId: "tab-retry" });

    const retry = screen.getByRole("button", { name: "Retry request" });
    fireEvent.click(retry);

    await waitFor(() =>
      expect(sentRpcCommands()).toContainEqual({ tabId: "tab-retry", cmd: "retry_api" }),
    );
    expect(screen.queryByText("connection refused")).toBeNull();
    expect(visibleMain().querySelector(".msg.assistant")).toBeTruthy();
  });

  it("does not show recent prompt history as blank-chat suggestions", async () => {
    render(<App />);

    await waitFor(() => expect(tauri.listeners.has("rpc:event")).toBe(true));
    await emitBootstrap("tab-new", "/tmp/jupiter-streaming-test", {
      promptHistory: ["最近刚问过的私密问题"],
    });

    expect(screen.queryByText("最近刚问过的私密问题")).toBeNull();
    expect(document.querySelectorAll(".empty-suggestion")).toHaveLength(4);
  });

  it("does not open an external browser when switching the composer model", async () => {
    render(<App />);

    await waitFor(() => expect(tauri.listeners.has("rpc:event")).toBe(true));
    await emitBootstrap("tab-model", "/tmp/jupiter-streaming-test");

    const app = activeApp();
    const modelPill = app.querySelector<HTMLButtonElement>(".composer-model-wrap .model-pill");
    expect(modelPill).toBeTruthy();
    fireEvent.click(modelPill!);

    await waitFor(() => expect(app.querySelector(".composer-model-menu")).toBeTruthy());
    const proOption = Array.from(
      app.querySelectorAll<HTMLButtonElement>(".composer-model-option"),
    ).find((button) => button.textContent?.includes("deepseek-v4-pro"));
    expect(proOption).toBeTruthy();
    fireEvent.click(proOption!);

    expect(openUrl).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(sentRpcCommands()).toContainEqual(
        expect.objectContaining({
          cmd: "settings_save",
          model: "deepseek-v4-pro",
          tabId: "tab-model",
        }),
      ),
    );
  });

  it("does not open an external browser during startup or read-only desktop panels", async () => {
    render(<App />);

    await waitFor(() => expect(tauri.listeners.has("rpc:event")).toBe(true));
    await emitBootstrap("tab-no-browser", "/tmp/jupiter-streaming-test");

    expect(openUrl).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Show information" }));
    expect(screen.getByText("AI visible content")).toBeTruthy();
    expect(openUrl).not.toHaveBeenCalled();

    const moreButton = screen.getByTitle("More");
    fireEvent.click(moreButton);
    const morePopup = moreButton.parentElement;
    if (!morePopup) throw new Error("missing more popup wrapper");
    fireEvent.click(within(morePopup).getByText("Settings"));
    expect(screen.getByText("Current workspace")).toBeTruthy();
    expect(openUrl).not.toHaveBeenCalled();
  });

  it("provider settings retain RAM drafts across page/overlay reopen and clear only matching acknowledged keys", async () => {
    render(<App />);
    await waitFor(() => expect(tauri.listeners.has("rpc:event")).toBe(true));
    const tabId = "tab-provider-draft";
    await emitBootstrap(tabId);
    const providerSettings = { type: "$settings", tabId, serverInstanceId: "provider-server", providerVersion: "provider-server:1", settingsRevision: 12,
      reasoningEffort: "high", editMode: "review", budgetUsd: null,
      workspaceDir: "/tmp/jupiter-streaming-test", recentWorkspaces: [], model: "model-a",
      baseUrl: "https://relay.example/v1", providerId: "relay", providerDialect: "auto", version: "test" };
    await emitRpc(providerSettings);
    const open = () => {
      const more = screen.getByTitle("More");
      fireEvent.click(more);
      fireEvent.click(within(more.parentElement!).getByText("Settings"));
      fireEvent.click(screen.getByText("Models"));
    };
    open();
    fireEvent.change(screen.getByLabelText("API key"), { target: { value: "mock-first-key" } });
    fireEvent.change(screen.getByLabelText("Custom model id"), { target: { value: "draft-model" } });
    fireEvent.click(screen.getByText("General"));
    fireEvent.click(screen.getByText("Models"));
    expect((screen.getByLabelText("API key") as HTMLInputElement).value).toBe("mock-first-key");
    fireEvent.click(screen.getByRole("button", { name: "close" }));
    open();
    expect((screen.getByLabelText("Custom model id") as HTMLInputElement).value).toBe("draft-model");
    await emitRpc({ ...providerSettings, settingsRevision: 13, showSystemEvents: false });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(sentRpcCommands().some((command) => command.cmd === "settings_save")).toBe(true));
    const save = sentRpcCommands().filter((command) => command.cmd === "settings_save").at(-1);
    expect(save).toMatchObject({ expectedProviderVersion: "provider-server:1", apiKey: "mock-first-key", model: "draft-model" });
    expect((screen.getByLabelText("API key") as HTMLInputElement).value).toBe("mock-first-key");
    fireEvent.change(screen.getByLabelText("API key"), { target: { value: "mock-second-key" } });
    await emitRpc({ ...providerSettings, model: "draft-model", settingsRevision: 14, providerVersion: "provider-server:2" });
    await emitRpc({ type: "$settings_save_result", tabId, requestId: save!.requestId, status: "success", serverInstanceId: "provider-server", providerVersion: "provider-server:2", provider: { status: "success", providerVersion: "provider-server:2" } });
    expect((screen.getByLabelText("API key") as HTMLInputElement).value).toBe("mock-second-key");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(sentRpcCommands().filter((command) => command.cmd === "settings_save")).toHaveLength(2));
    const nextSave = sentRpcCommands().filter((command) => command.cmd === "settings_save").at(-1);
    expect(nextSave).toMatchObject({ expectedProviderVersion: "provider-server:2", apiKey: "mock-second-key" });
    await act(async () => {
      tauri.emit("rpc:event", { data: JSON.stringify({ type: "$settings_save_result", tabId, requestId: nextSave!.requestId, status: "success", serverInstanceId: "provider-server", providerVersion: "provider-server:3", provider: { status: "success", providerVersion: "provider-server:3" } }) });
      tauri.emit("rpc:event", { data: JSON.stringify({ type: "$settings_save_result", tabId, requestId: "unrelated", status: "success", serverInstanceId: "provider-server", providerVersion: "provider-server:3", settings: { status: "success" } }) });
      await Promise.resolve();
    });
    expect((screen.getByLabelText("API key") as HTMLInputElement).value).toBe("");
  }, 20_000);

  it.each([false, true])("provider save ack respects a newer settings batch and later edits: %s", { retry: 0 }, async (editInFlight) => {
    render(<App />);
    await waitFor(() => expect(tauri.listeners.has("rpc:event")).toBe(true));
    const tabId = "tab-provider-newer-save";
    await emitBootstrap(tabId);
    const providerSettings = { type: "$settings", tabId, serverInstanceId: "provider-server", providerVersion: "provider-server:1", settingsRevision: 12,
      reasoningEffort: "high", thinkingEnabled: false, reasoningChoices: [], editMode: "review", budgetUsd: null,
      workspaceDir: "/tmp/jupiter-streaming-test", recentWorkspaces: [], model: "model-a",
      baseUrl: "https://relay.example/v1", providerId: "relay", providerDialect: "auto", version: "test" };
    await emitRpc(providerSettings);
    const more = screen.getByTitle("More");
    fireEvent.click(more);
    fireEvent.click(within(more.parentElement!).getByText("Settings"));
    fireEvent.click(screen.getByText("Models"));
    fireEvent.change(screen.getByLabelText("Custom model id"), { target: { value: "submitted-model" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(sentRpcCommands().filter((command) => command.cmd === "settings_save")).toHaveLength(1));
    const save = sentRpcCommands().find((command) => command.cmd === "settings_save")!;
    expect(save.expectedProviderVersion).toBe("provider-server:1");
    if (editInFlight) fireEvent.change(screen.getByLabelText("Custom model id"), { target: { value: "later-edit" } });
    await act(async () => {
      for (const event of [
        { ...providerSettings, model: "submitted-model", settingsRevision: 13, providerVersion: "provider-server:2" },
        { type: "$settings_save_result", tabId, requestId: save.requestId, status: "success", serverInstanceId: "provider-server",
          providerVersion: "provider-server:2", provider: { status: "success", providerVersion: "provider-server:2" } },
        { ...providerSettings, model: "other-tab-model", settingsRevision: 14, providerVersion: "provider-server:3" },
      ]) tauri.emit("rpc:event", { data: JSON.stringify(event) });
      await Promise.resolve();
    });
    expect((screen.getByLabelText("Custom model id") as HTMLInputElement).value).toBe(editInFlight ? "later-edit" : "other-tab-model");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(sentRpcCommands().filter((command) => command.cmd === "settings_save")).toHaveLength(2));
    expect(sentRpcCommands().filter((command) => command.cmd === "settings_save").at(-1)).toMatchObject({
      model: editInFlight ? "later-edit" : "other-tab-model", expectedProviderVersion: "provider-server:3",
    });
  });

  it("provider settings accept restarted revision zero and ignore late events from retired servers", async () => {
    render(<App />);
    await waitFor(() => expect(tauri.listeners.has("rpc:event")).toBe(true));
    const tabId = "tab-provider-restart";
    await emitBootstrap(tabId);
    const settingsEvent = { type: "$settings", tabId, reasoningEffort: "high", editMode: "review", budgetUsd: null,
      workspaceDir: "/tmp/jupiter-streaming-test", recentWorkspaces: [], model: "model-a", baseUrl: "https://relay.example/v1",
      providerId: "relay", providerDialect: "auto", version: "test" };
    await emitRpc({ ...settingsEvent, serverInstanceId: "old", providerVersion: "old:1", settingsRevision: 20 });
    const more = screen.getByTitle("More");
    fireEvent.click(more);
    fireEvent.click(within(more.parentElement!).getByText("Settings"));
    fireEvent.click(screen.getByText("Models"));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(sentRpcCommands().some((command) => command.cmd === "settings_save")).toBe(true));
    const save = sentRpcCommands().filter((command) => command.cmd === "settings_save").at(-1);
    await emitRpc({ ...settingsEvent, serverInstanceId: "new", providerVersion: "new:1", settingsRevision: 0, model: "restarted-model" });
    expect(screen.getByText("Save outcome unknown. Refresh settings before trying again.")).toBeTruthy();
    expect((screen.getByLabelText("Custom model id") as HTMLInputElement).value).toBe("restarted-model");
    await emitRpc({ ...settingsEvent, serverInstanceId: "old", providerVersion: "old:2", settingsRevision: 21, model: "late-old-model" });
    await emitRpc({ type: "$settings_save_result", tabId, requestId: save!.requestId, status: "success", serverInstanceId: "old", providerVersion: "old:2", provider: { status: "success" } });
    expect((screen.getByLabelText("Custom model id") as HTMLInputElement).value).toBe("restarted-model");
    expect(screen.getByText("Save outcome unknown. Refresh settings before trying again.")).toBeTruthy();
  });

  it("provider settings show only the newest matching probe when replies arrive in a reversed batch", async () => {
    render(<App />);
    await waitFor(() => expect(tauri.listeners.has("rpc:event")).toBe(true));
    const tabId = "tab-provider-probe";
    await emitBootstrap(tabId);
    await emitRpc({ type: "$settings", tabId, serverInstanceId: "probe-server", providerVersion: "probe-server:1", settingsRevision: 1,
      reasoningEffort: "high", editMode: "review", budgetUsd: null, workspaceDir: "/tmp/jupiter-streaming-test", recentWorkspaces: [],
      model: "model-a", baseUrl: "https://relay.example/v1", providerId: "relay", providerDialect: "auto", version: "test" });
    const more = screen.getByTitle("More");
    fireEvent.click(more);
    fireEvent.click(within(more.parentElement!).getByText("Settings"));
    fireEvent.click(screen.getByText("Models"));
    fireEvent.click(screen.getByRole("button", { name: "Test connection" }));
    await waitFor(() => expect(sentRpcCommands().filter((command) => command.cmd === "provider_test")).toHaveLength(1));
    const first = sentRpcCommands().filter((command) => command.cmd === "provider_test")[0]!;
    fireEvent.change(screen.getByLabelText("Custom model id"), { target: { value: "model-b" } });
    fireEvent.click(screen.getByRole("button", { name: "Test connection" }));
    await waitFor(() => expect(sentRpcCommands().filter((command) => command.cmd === "provider_test")).toHaveLength(2));
    const second = sentRpcCommands().filter((command) => command.cmd === "provider_test")[1]!;
    const response = { type: "$provider_test_result", tabId, serverInstanceId: "probe-server", providerVersion: "probe-server:1",
      credentialSource: "saved", credentialVersion: "probe-server:1", status: "success", ok: true, message: "mock", validation: "chat",
      config: { baseUrl: "https://relay.example/v1", model: "model-b", providerDialect: "auto" } };
    await act(async () => {
      tauri.emit("rpc:event", { data: JSON.stringify({ ...response, requestId: second.requestId }) });
      tauri.emit("rpc:event", { data: JSON.stringify({ ...response, requestId: first.requestId, validation: "models", models: ["stale-model"] }) });
      await Promise.resolve();
    });
    expect(screen.getByText("Chat endpoint verified.")).toBeTruthy();
    expect(screen.queryByText("Models endpoint verified. Chat has not been tested.")).toBeNull();
    expect(document.querySelector('option[value="stale-model"]')).toBeNull();
    await act(async () => { tauri.emit("rpc:exit", { code: 0 }); await Promise.resolve(); });
    expect(screen.queryByText("Chat endpoint verified.")).toBeNull();
  });

  it("updates the top tab title when the workspace changes", async () => {
    render(<App />);

    await waitFor(() => expect(tauri.listeners.has("rpc:event")).toBe(true));
    await emitBootstrap("tab-one", "/tmp/Alpha");

    await waitFor(() => {
      expect(document.querySelector(".tabbar .tab .label")?.textContent).toBe("Alpha");
    });

    await emitRpc({
      type: "$settings",
      tabId: "tab-one",
      workspaceDir: "/tmp/Beta",
      recentWorkspaces: [],
      model: "deepseek-v4-flash",
    });

    await waitFor(() => {
      expect(document.querySelector(".tabbar .tab .label")?.textContent).toBe("Beta");
    });
  });

  it("shows a global update prompt with release-source and suppression actions", async () => {
    render(<App />);

    await waitFor(() => expect(tauri.listeners.has("rpc:event")).toBe(true));
    await emitBootstrap("tab-update", "/tmp/jupiter-streaming-test");

    await emitRpc({
      type: "$update_check",
      mode: "auto",
      status: "available",
      currentVersion: "0.99.9",
      latestVersion: "0.99.10",
      releaseUrls: {
        gitee: "https://gitee.com/nighty35628/jupiter/releases",
        github: "https://github.com/nighty35628/Jupiter/releases/latest",
      },
    });

    expect(screen.getByText(/0.99.9.*0.99.10|0.99.10.*0.99.9/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /gitee/i }));
    expect(openUrl).toHaveBeenCalledWith("https://gitee.com/nighty35628/jupiter/releases");

    fireEvent.click(screen.getByRole("button", { name: /skip this version|跳过当前版本/i }));
    await waitFor(() =>
      expect(sentRpcCommands()).toContainEqual({ cmd: "update_skip", version: "0.99.10" }),
    );

    await emitRpc({
      type: "$update_check",
      mode: "auto",
      status: "available",
      currentVersion: "0.99.9",
      latestVersion: "0.99.10",
      releaseUrls: {
        gitee: "https://gitee.com/nighty35628/jupiter/releases",
        github: "https://github.com/nighty35628/Jupiter/releases/latest",
      },
    });
    fireEvent.click(screen.getByRole("button", { name: /don't remind again|不再提示/i }));
    await waitFor(() =>
      expect(sentRpcCommands()).toContainEqual({ cmd: "update_disable_prompts" }),
    );
  });

  it("does not open a blank browser when update release URLs are empty", async () => {
    render(<App />);

    await waitFor(() => expect(tauri.listeners.has("rpc:event")).toBe(true));
    await emitBootstrap("tab-update-empty", "/tmp/jupiter-streaming-test");

    await emitRpc({
      type: "$update_check",
      mode: "auto",
      status: "available",
      currentVersion: "0.99.9",
      latestVersion: "0.99.10",
      releaseUrls: {
        gitee: "",
        github: "about:blank",
      },
    });

    vi.mocked(openUrl).mockClear();
    fireEvent.click(screen.getByRole("button", { name: /gitee/i }));
    fireEvent.click(screen.getByRole("button", { name: /github/i }));

    expect(openUrl).not.toHaveBeenCalled();
  });

  it("does not show the startup splash again when switching to a newly opened tab", async () => {
    splashMockState.shouldShow = true;
    render(<App />);

    await waitFor(() => expect(tauri.listeners.has("rpc:event")).toBe(true));
    await emitBootstrap("tab-one", "/tmp/ws");
    expect(screen.getByTestId("splash")).toBeTruthy();

    fireEvent.click(screen.getByTestId("splash"));
    expect(screen.queryByTestId("splash")).toBeNull();

    await emitRpc({
      type: "$tab_opened",
      tabId: "tab-two",
      workspaceDir: "/tmp/ws",
      active: true,
    });

    expect(screen.queryByTestId("splash")).toBeNull();
    expect(splashMockState.shouldShowCalls).toBe(1);
  });

  it("renders live reasoning and content deltas before final", async () => {
    render(<App />);

    await waitFor(() => expect(tauri.listeners.has("rpc:event")).toBe(true));
    await emitBootstrap();

    await emitRpc({
      type: "user.message",
      tabId: "tab-1",
      id: 1,
      ts: new Date().toISOString(),
      turn: 1,
      text: "hello",
      clientId: "c-test",
    });
    await waitFor(() => {
      expect(screen.getAllByText("hello").length).toBeGreaterThan(0);
    });

    await emitRpc({
      type: "model.turn.started",
      tabId: "tab-1",
      id: 2,
      ts: new Date().toISOString(),
      turn: 1,
      model: "deepseek-v4-flash",
      reasoningEffort: "high",
      prefixHash: "test-prefix",
    });
    expect(screen.getByRole("status").textContent).toBe("Thinking");
    await emitRpc({
      type: "model.delta",
      tabId: "tab-1",
      turn: 1,
      channel: "reasoning",
      text: "thinking live",
    });
    await emitRpc({
      type: "model.delta",
      tabId: "tab-1",
      turn: 1,
      channel: "content",
      text: "answer live",
    });

    await waitFor(() => {
      expect(document.body.textContent).toContain("answer live");
    });
    expect(screen.queryByText("thinking live")).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("applies model deltas during the same rpc event tick", async () => {
    render(<App />);

    await waitFor(() => expect(tauri.listeners.has("rpc:event")).toBe(true));
    await emitBootstrap();
    await emitRpc({
      type: "model.turn.started",
      tabId: "tab-1",
      id: 1,
      ts: new Date().toISOString(),
      turn: 1,
      model: "deepseek-v4-flash",
      reasoningEffort: "high",
      prefixHash: "test-prefix",
    });

    await emitRpc({
      type: "model.delta",
      tabId: "tab-1",
      turn: 1,
      channel: "content",
      text: "same tick",
    });

    expect(document.body.textContent).toContain("same tick");
  });

  it("keeps the stop button after a running tab is rehydrated", async () => {
    render(<App />);

    await waitFor(() => expect(tauri.listeners.has("rpc:event")).toBe(true));
    await emitBootstrap("tab-running", "/tmp/ws-running", { busy: true });
    await emitRpc({
      type: "$session_loaded",
      tabId: "tab-running",
      name: "desktop-running",
      busy: true,
      messages: [{ kind: "user", text: "still running" }],
      carryover: {
        totalCostUsd: 0,
        cacheHitTokens: 0,
        cacheMissTokens: 0,
        totalCompletionTokens: 0,
      },
    });

    await waitFor(() => {
      expect(within(activeApp()).getByTitle("stop")).toBeTruthy();
    });
  });

  it("does not focus a restoring session tab before its transcript arrives", async () => {
    render(<App />);

    await waitFor(() => expect(tauri.listeners.has("rpc:event")).toBe(true));
    await emitBootstrap("tab-running", "/tmp/ws-running");
    await emitRpc({
      type: "user.message",
      tabId: "tab-running",
      id: 1,
      ts: new Date().toISOString(),
      turn: 1,
      text: "running prompt",
      clientId: "c-running",
    });
    await emitRpc({
      type: "model.turn.started",
      tabId: "tab-running",
      id: 2,
      ts: new Date().toISOString(),
      turn: 1,
      model: "deepseek-v4-flash",
      reasoningEffort: "high",
      prefixHash: "test-prefix",
    });
    await waitFor(() => {
      expect(visibleMain().textContent).toContain("running prompt");
    });

    await emitRpc({
      type: "$tab_opened",
      tabId: "tab-history",
      workspaceDir: "/tmp/ws-history",
      active: true,
      restoringSession: "desktop-history",
    });

    expect(visibleMain().textContent).toContain("running prompt");
    expect(visibleMain().textContent).not.toContain("Welcome to Jupiter");

    await emitRpc({
      type: "$session_loaded",
      tabId: "tab-history",
      name: "desktop-history",
      messages: [{ kind: "user", text: "loaded history" }],
      carryover: {
        totalCostUsd: 0,
        cacheHitTokens: 0,
        cacheMissTokens: 0,
        totalCompletionTokens: 0,
      },
    });

    await waitFor(() => {
      expect(visibleMain().textContent).toContain("loaded history");
    });
  });

  it("keeps live in-flight content when a busy session snapshot arrives", async () => {
    render(<App />);

    await waitFor(() => expect(tauri.listeners.has("rpc:event")).toBe(true));
    await emitBootstrap("tab-running", "/tmp/ws-running");
    await emitRpc({
      type: "$session_loaded",
      tabId: "tab-running",
      name: "desktop-running",
      messages: [],
      carryover: {
        totalCostUsd: 0,
        cacheHitTokens: 0,
        cacheMissTokens: 0,
        totalCompletionTokens: 0,
      },
    });
    await emitRpc({
      type: "user.message",
      tabId: "tab-running",
      id: 1,
      ts: new Date().toISOString(),
      turn: 1,
      text: "running prompt",
      clientId: "c-running",
    });
    await emitRpc({
      type: "model.turn.started",
      tabId: "tab-running",
      id: 2,
      ts: new Date().toISOString(),
      turn: 1,
      model: "deepseek-v4-flash",
      reasoningEffort: "high",
      prefixHash: "test-prefix",
    });
    await emitRpc({
      type: "model.delta",
      tabId: "tab-running",
      id: 3,
      ts: new Date().toISOString(),
      turn: 1,
      channel: "content",
      text: "live answer",
    });

    await emitRpc({
      type: "$session_loaded",
      tabId: "tab-running",
      name: "desktop-running",
      busy: true,
      messages: [{ kind: "user", text: "running prompt" }],
      carryover: {
        totalCostUsd: 0,
        cacheHitTokens: 0,
        cacheMissTokens: 0,
        totalCompletionTokens: 0,
      },
    });

    expect(visibleMain().textContent).toContain("live answer");
    expect(within(activeApp()).getByTitle("stop")).toBeTruthy();
  });

  it("keeps live content and stop state when focusing an already-open running tab", async () => {
    render(<App />);

    await waitFor(() => expect(tauri.listeners.has("rpc:event")).toBe(true));
    await emitBootstrap("tab-running", "/tmp/ws-running");
    await emitRpc({
      type: "$session_loaded",
      tabId: "tab-running",
      name: "desktop-running",
      messages: [],
      carryover: {
        totalCostUsd: 0,
        cacheHitTokens: 0,
        cacheMissTokens: 0,
        totalCompletionTokens: 0,
      },
    });
    await emitRpc({
      type: "user.message",
      tabId: "tab-running",
      id: 1,
      ts: new Date().toISOString(),
      turn: 1,
      text: "running prompt",
      clientId: "c-running",
    });
    await emitRpc({
      type: "model.turn.started",
      tabId: "tab-running",
      id: 2,
      ts: new Date().toISOString(),
      turn: 1,
      model: "deepseek-v4-flash",
      reasoningEffort: "high",
      prefixHash: "test-prefix",
    });
    await emitRpc({
      type: "model.delta",
      tabId: "tab-running",
      id: 3,
      ts: new Date().toISOString(),
      turn: 1,
      channel: "content",
      text: "live answer",
    });

    await emitBootstrap("tab-history", "/tmp/ws-running");
    await emitRpc({
      type: "$session_loaded",
      tabId: "tab-history",
      name: "desktop-history",
      messages: [{ kind: "user", text: "loaded history" }],
      carryover: {
        totalCostUsd: 0,
        cacheHitTokens: 0,
        cacheMissTokens: 0,
        totalCompletionTokens: 0,
      },
    });
    await waitFor(() => {
      expect(visibleMain().textContent).toContain("loaded history");
    });

    await emitRpc({
      type: "$tab_opened",
      tabId: "tab-running",
      workspaceDir: "/tmp/ws-running",
      active: true,
      busy: true,
    });

    await waitFor(() => {
      expect(visibleMain().textContent).toContain("live answer");
    });
    expect(visibleMain().textContent).not.toContain("loaded history");
    expect(within(activeApp()).getByTitle("stop")).toBeTruthy();
  });

  it("drops late session snapshots for closed tabs before a tab id is reused", async () => {
    render(<App />);

    await waitFor(() => expect(tauri.listeners.has("rpc:event")).toBe(true));
    await emitBootstrap("tab-reused", "/tmp/ws-old");
    await emitRpc({
      type: "$session_loaded",
      tabId: "tab-reused",
      name: "desktop-old",
      messages: [{ kind: "user", text: "old prompt" }],
      carryover: {
        totalCostUsd: 0,
        cacheHitTokens: 0,
        cacheMissTokens: 0,
        totalCompletionTokens: 0,
      },
    });
    await waitFor(() => {
      expect(visibleMain().textContent).toContain("old prompt");
    });

    await emitRpc({ type: "$tab_closed", tabId: "tab-reused" });
    await emitRpc({
      type: "$session_loaded",
      tabId: "tab-reused",
      name: "desktop-stale",
      messages: [{ kind: "user", text: "stale closed prompt" }],
      carryover: {
        totalCostUsd: 0,
        cacheHitTokens: 0,
        cacheMissTokens: 0,
        totalCompletionTokens: 0,
      },
    });

    await emitBootstrap("tab-reused", "/tmp/ws-new");

    await waitFor(() => {
      expect(screen.getByText("What should we do in Jupiter today?")).toBeTruthy();
    });
    expect(document.body.textContent).not.toContain("stale closed prompt");
    expect(document.body.textContent).not.toContain("old prompt");
  });

  it("renders live subagent activity as an in-thread card", async () => {
    render(<App />);

    await waitFor(() => expect(tauri.listeners.has("rpc:event")).toBe(true));
    await emitBootstrap("tab-subagent", "/tmp/ws-subagent");
    await emitRpc({
      type: "user.message",
      tabId: "tab-subagent",
      id: 1,
      ts: new Date().toISOString(),
      turn: 1,
      text: "research this",
      clientId: "c-subagent",
    });
    await emitRpc({
      type: "model.turn.started",
      tabId: "tab-subagent",
      id: 2,
      ts: new Date().toISOString(),
      turn: 1,
      model: "deepseek-v4-flash",
      reasoningEffort: "high",
      prefixHash: "test-prefix",
    });
    await emitRpc({
      type: "$subagent_event",
      tabId: "tab-subagent",
      kind: "start",
      runId: "subagent-1",
      parentSession: "desktop-subagent",
      sessionName: "subagent-session-1",
      task: "Survey release blockers",
      skillName: "research",
      model: "deepseek-v4-flash",
    });

    expect(visibleMain().textContent).toContain("subagent");
    expect(visibleMain().textContent).toContain("Survey release blockers");
  });

  it("opens subagent details in a sidebar tab instead of loading the child session in main chat", async () => {
    render(<App />);

    await waitFor(() => expect(tauri.listeners.has("rpc:event")).toBe(true));
    await emitBootstrap("tab-subagent", "/tmp/ws-subagent");
    await emitRpc({
      type: "$subagent_event",
      tabId: "tab-subagent",
      kind: "start",
      runId: "subagent-1",
      parentSession: "desktop-subagent",
      sessionName: "subagent-session-1",
      task: "Survey release blockers",
      skillName: "research",
      model: "deepseek-v4-flash",
    });

    fireEvent.click(screen.getByRole("button", { name: "Show information" }));
    fireEvent.click(screen.getByRole("button", { name: "Open subagent: Survey release blockers" }));

    await waitFor(() => {
      expect(contextTabTitles()).toContain("Survey release blockers");
    });
    expect(document.querySelector(".ctx")?.getAttribute("data-mode")).toBe("subagent");
    expect(within(document.querySelector(".ctx") as HTMLElement).getByText("research")).toBeTruthy();
    expect(
      sentRpcCommands().some(
        (cmd) => cmd.cmd === "session_load" && cmd.name === "subagent-session-1",
      ),
    ).toBe(false);
  });

  it("keeps sidebar sessions synchronized across tab switches", async () => {
    render(<App />);

    await waitFor(() => expect(tauri.listeners.has("rpc:event")).toBe(true));
    await emitBootstrap("tab-one", "/tmp/ws-one");
    await emitBootstrap("tab-two", "/tmp/ws-one");
    await emitRpc({
      type: "$tab_opened",
      tabId: "tab-one",
      workspaceDir: "/tmp/ws-one",
      active: true,
    });
    await waitFor(() => {
      expect(tauri.invoke).toHaveBeenCalledWith("rpc_send", {
        line: JSON.stringify({ cmd: "tab_activate", tabId: "tab-one" }),
      });
    });

    await emitRpc({
      type: "$sessions",
      tabId: "tab-one",
      items: [
        {
          name: "desktop-shared",
          messageCount: 2,
          mtime: new Date().toISOString(),
          summary: "Shared sidebar chat",
          workspace: "/tmp/ws-one",
          workspaceStatus: "ok",
        },
      ],
    });

    await emitRpc({
      type: "$tab_opened",
      tabId: "tab-two",
      workspaceDir: "/tmp/ws-one",
      active: true,
    });

    await waitFor(() => {
      expect((activeApp().querySelector(".sidebar") as HTMLElement).textContent).toContain(
        "Shared sidebar chat",
      );
    });
  });

  it("keeps the same visible sidebar instance and scroll position when busy navigation switches tabs", async () => {
    render(<App />);

    await waitFor(() => expect(tauri.listeners.has("rpc:event")).toBe(true));
    await emitBootstrap("tab-running", "/tmp/ws");
    await emitRpc({
      type: "$sessions",
      tabId: "tab-running",
      items: Array.from({ length: 30 }, (_, index) => ({
        name: `desktop-${index}`,
        messageCount: 2,
        mtime: new Date(Date.now() - index * 1000).toISOString(),
        summary: index === 29 ? "Target old chat" : `Chat ${index}`,
        workspace: "/tmp/ws",
        workspaceStatus: "ok",
      })),
    });
    await emitRpc({
      type: "$session_loaded",
      tabId: "tab-running",
      name: "desktop-running",
      messages: [],
      carryover: {
        totalCostUsd: 0,
        cacheHitTokens: 0,
        cacheMissTokens: 0,
        totalCompletionTokens: 0,
      },
    });
    await emitRpc({
      type: "user.message",
      tabId: "tab-running",
      id: 1,
      ts: new Date().toISOString(),
      turn: 1,
      text: "running prompt",
      clientId: "c-running",
    });
    await emitRpc({
      type: "model.turn.started",
      tabId: "tab-running",
      id: 2,
      ts: new Date().toISOString(),
      turn: 1,
      model: "deepseek-v4-flash",
      reasoningEffort: "high",
      prefixHash: "test-prefix",
    });

    const sidebar = activeApp().querySelector(".sidebar") as HTMLElement;
    expect(sidebar).toBeTruthy();
    const list = sidebar.querySelector(".session-list") as HTMLElement;
    expect(list).toBeTruthy();
    list.scrollTop = 240;

    fireEvent.click(
      within(sidebar).getByText("Target old chat").closest(".session-item") as HTMLElement,
    );
    await emitRpc({
      type: "$tab_opened",
      tabId: "tab-target",
      workspaceDir: "/tmp/ws",
      active: true,
      busy: false,
    });
    await emitRpc({
      type: "$session_loaded",
      tabId: "tab-target",
      name: "desktop-29",
      messages: [{ kind: "user", text: "old prompt" }],
      carryover: {
        totalCostUsd: 0,
        cacheHitTokens: 0,
        cacheMissTokens: 0,
        totalCompletionTokens: 0,
      },
    });

    const nextSidebar = activeApp().querySelector(".sidebar") as HTMLElement;
    expect(nextSidebar).toBe(sidebar);
    expect((nextSidebar.querySelector(".session-list") as HTMLElement).scrollTop).toBe(240);
  });

  it("restores a running session by focusing its existing tab instead of reloading a snapshot", async () => {
    render(<App />);

    await waitFor(() => expect(tauri.listeners.has("rpc:event")).toBe(true));
    await emitBootstrap("tab-running", "/tmp/ws");
    await emitRpc({
      type: "$sessions",
      tabId: "tab-running",
      items: [
        {
          name: "desktop-running",
          messageCount: 2,
          mtime: new Date().toISOString(),
          summary: "Running chat",
          workspace: "/tmp/ws",
          workspaceStatus: "ok",
        },
        {
          name: "desktop-other",
          messageCount: 2,
          mtime: new Date().toISOString(),
          summary: "Other chat",
          workspace: "/tmp/ws",
          workspaceStatus: "ok",
        },
      ],
    });
    await emitRpc({
      type: "$session_loaded",
      tabId: "tab-running",
      name: "desktop-running",
      messages: [],
      carryover: {
        totalCostUsd: 0,
        cacheHitTokens: 0,
        cacheMissTokens: 0,
        totalCompletionTokens: 0,
      },
    });
    await emitRpc({
      type: "user.message",
      tabId: "tab-running",
      id: 1,
      ts: new Date().toISOString(),
      turn: 1,
      text: "running prompt",
      clientId: "c-running",
    });
    await emitRpc({
      type: "model.turn.started",
      tabId: "tab-running",
      id: 2,
      ts: new Date().toISOString(),
      turn: 1,
      model: "deepseek-v4-flash",
      reasoningEffort: "high",
      prefixHash: "test-prefix",
    });
    await emitRpc({
      type: "model.delta",
      tabId: "tab-running",
      id: 3,
      ts: new Date().toISOString(),
      turn: 1,
      channel: "content",
      text: "half streamed answer",
    });

    fireEvent.click(
      within(activeApp()).getByText("Other chat").closest(".session-item") as HTMLElement,
    );
    await emitRpc({
      type: "$tab_opened",
      tabId: "tab-other",
      workspaceDir: "/tmp/ws",
      active: true,
      busy: false,
    });
    await emitRpc({
      type: "$session_loaded",
      tabId: "tab-other",
      name: "desktop-other",
      messages: [{ kind: "user", text: "other prompt" }],
      carryover: {
        totalCostUsd: 0,
        cacheHitTokens: 0,
        cacheMissTokens: 0,
        totalCompletionTokens: 0,
      },
    });

    const sidebar = activeApp().querySelector(".sidebar") as HTMLElement;
    expect(sidebar).toBeTruthy();
    fireEvent.click(
      within(sidebar).getByText("Running chat").closest(".session-item") as HTMLElement,
    );
    await emitRpc({
      type: "$tab_opened",
      tabId: "tab-running",
      workspaceDir: "/tmp/ws",
      active: true,
      busy: true,
    });

    expect(visibleMain().textContent).toContain("half streamed answer");
    expect(within(activeApp()).getByTitle("stop")).toBeTruthy();
  });

  it("serializes rpc sends so sidebar navigation cannot overtake a submitted turn", async () => {
    render(<App />);

    await waitFor(() => expect(tauri.listeners.has("rpc:event")).toBe(true));
    await emitBootstrap();
    await emitRpc({
      type: "$sessions",
      tabId: "tab-1",
      items: [
        {
          name: "desktop-other",
          messageCount: 2,
          mtime: new Date().toISOString(),
          summary: "Other chat",
          workspace: "/tmp/jupiter-streaming-test",
          workspaceStatus: "ok",
        },
      ],
    });

    const sent: Array<Record<string, unknown>> = [];
    let resolveUserInput: (() => void) | null = null;
    tauri.invoke.mockClear();
    tauri.invoke.mockImplementation((cmd: string, payload?: unknown) => {
      if (cmd === "rpc_send") {
        const parsed = JSON.parse((payload as { line: string }).line);
        sent.push(parsed);
        if (parsed.cmd === "user_input") {
          return new Promise<void>((resolve) => {
            resolveUserInput = resolve;
          });
        }
      }
      return Promise.resolve();
    });

    const textarea = screen.getByPlaceholderText("Ask the agent / describe a task…");
    fireEvent.change(textarea, { target: { value: "start running" } });
    fireEvent.keyDown(textarea, { key: "Enter" });

    const otherSession = screen.getByText("Other chat").closest(".session-item") as HTMLElement;
    expect(otherSession).toBeTruthy();
    fireEvent.click(otherSession);

    await waitFor(() => {
      expect(sent.some((item) => item.cmd === "user_input")).toBe(true);
    });
    expect(sent.some((item) => item.cmd === "session_load")).toBe(false);

    await act(async () => {
      resolveUserInput?.();
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(
        sent
          .map((item) => item.cmd)
          .filter((cmd) => cmd === "user_input" || cmd === "session_load"),
      ).toEqual(["user_input", "session_load"]);
    });
  });

  it("restores the composer only when rpc_send proves the command was not sent", async () => {
    render(<App />);

    await waitFor(() => expect(tauri.listeners.has("rpc:event")).toBe(true));
    await emitBootstrap();
    tauri.invoke.mockImplementation(
      (cmd: string, payload?: unknown): ReturnType<typeof tauri.defaultInvoke> => {
        if (cmd === "rpc_send") {
          const parsed = JSON.parse((payload as { line: string }).line);
          if (parsed.cmd === "user_input") {
            return Promise.reject<void>({ stage: "not_spawned", message: "rpc not spawned" });
          }
        }
        return Promise.resolve();
      },
    );

    const textarea = screen.getByPlaceholderText(
      "Ask the agent / describe a task…",
    ) as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: "definitely unsent" } });
    fireEvent.keyDown(textarea, { key: "Enter" });

    await waitFor(() => expect(activeApp().querySelector(".rpc-transport-banner")).toBeTruthy());
    const restored = screen.getByPlaceholderText(
      "Ask the agent / describe a task…",
    ) as HTMLTextAreaElement;
    expect(restored.value).toBe("definitely unsent");
    expect(restored.disabled).toBe(true);
    expect(visibleMain().querySelector(".msg.user")).toBeNull();
  });

  it("keeps optimistic state and pauses further sends when delivery is unknown", async () => {
    render(<App />);

    await waitFor(() => expect(tauri.listeners.has("rpc:event")).toBe(true));
    await emitBootstrap();
    let userInputCalls = 0;
    tauri.invoke.mockImplementation(
      (cmd: string, payload?: unknown): ReturnType<typeof tauri.defaultInvoke> => {
        if (cmd === "rpc_send") {
          const parsed = JSON.parse((payload as { line: string }).line);
          if (parsed.cmd === "user_input") {
            userInputCalls++;
            return Promise.reject<void>({ stage: "flush_failed", message: "flush: broken pipe" });
          }
        }
        return Promise.resolve();
      },
    );

    const textarea = screen.getByPlaceholderText(
      "Ask the agent / describe a task…",
    ) as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: "delivery unknown" } });
    fireEvent.keyDown(textarea, { key: "Enter" });

    await waitFor(() => expect(activeApp().querySelector(".rpc-transport-banner")).toBeTruthy());
    const paused = screen.getByPlaceholderText(
      "Ask the agent / describe a task…",
    ) as HTMLTextAreaElement;
    expect(paused.value).toBe("");
    expect(paused.disabled).toBe(true);
    expect(visibleMain().textContent).toContain("delivery unknown");

    fireEvent.change(paused, { target: { value: "must stay paused" } });
    fireEvent.keyDown(paused, { key: "Enter" });
    await act(async () => Promise.resolve());
    expect(userInputCalls).toBe(1);
  });

  it("suspends the shared queue and rolls back a command blocked behind a failed write", { timeout: 20000 }, async () => {
    render(<App />);

    await waitFor(() => expect(tauri.listeners.has("rpc:event")).toBe(true));
    await emitBootstrap("tab-one", "/tmp/ws");
    await emitBootstrap("tab-two", "/tmp/ws");
    await emitRpc({
      type: "$tab_opened",
      tabId: "tab-one",
      workspaceDir: "/tmp/ws",
      active: true,
    });

    const sentUserInputs: string[] = [];
    let rejectFirst: ((reason?: unknown) => void) | undefined;
    tauri.invoke.mockImplementation((cmd: string, payload?: unknown) => {
      if (cmd === "rpc_send") {
        const parsed = JSON.parse((payload as { line: string }).line);
        if (parsed.cmd === "user_input") {
          sentUserInputs.push(parsed.text);
          if (parsed.text === "first tab") {
            return new Promise<void>((_resolve, reject) => {
              rejectFirst = reject;
            });
          }
        }
      }
      return Promise.resolve();
    });

    const firstComposer = within(visibleMain()).getByPlaceholderText(
      "Ask the agent / describe a task…",
    );
    fireEvent.change(firstComposer, { target: { value: "first tab" } });
    fireEvent.keyDown(firstComposer, { key: "Enter" });
    await waitFor(() => expect(sentUserInputs).toEqual(["first tab"]));

    await emitRpc({
      type: "$tab_opened",
      tabId: "tab-two",
      workspaceDir: "/tmp/ws",
      active: true,
    });
    const secondComposer = within(visibleMain()).getByPlaceholderText(
      "Ask the agent / describe a task…",
    );
    fireEvent.change(secondComposer, { target: { value: "second tab" } });
    fireEvent.keyDown(secondComposer, { key: "Enter" });
    await act(async () => Promise.resolve());
    expect(sentUserInputs).toEqual(["first tab"]);

    await act(async () => {
      rejectFirst?.({ stage: "write_failed", message: "write: broken pipe" });
      await Promise.resolve();
    });
    await waitFor(() => expect(activeApp().querySelector(".rpc-transport-banner")).toBeTruthy());
    expect(sentUserInputs).toEqual(["first tab"]);
    const blockedComposer = within(visibleMain()).getByPlaceholderText(
      "Ask the agent / describe a task…",
    ) as HTMLTextAreaElement;
    await waitFor(() => expect(blockedComposer.value).toBe("second tab"));
    expect(blockedComposer.disabled).toBe(true);
    expect(visibleMain().querySelector(".msg.user")).toBeNull();
  });

  it("locks an approval before writing and keeps it locked when delivery is unknown", async () => {
    render(<App />);

    await waitFor(() => expect(tauri.listeners.has("rpc:event")).toBe(true));
    await emitBootstrap();
    await emitRpc({
      type: "$confirm_required",
      tabId: "tab-1",
      id: 77,
      kind: "shell",
      command: "echo safe",
      prompt: {
        id: 77,
        kind: "shell",
        tone: "warn",
        title: "Run command",
        subtitle: "echo safe",
        preview: "echo safe",
        data: { prefix: "echo" },
        actions: [
          { id: "run_once", label: "Run once", kind: "allow_once" },
          { id: "deny", label: "Deny", kind: "reject" },
        ],
      },
    });

    let confirmCalls = 0;
    let rejectWrite: ((reason?: unknown) => void) | undefined;
    tauri.invoke.mockImplementation((cmd: string, payload?: unknown) => {
      if (cmd === "rpc_send") {
        const parsed = JSON.parse((payload as { line: string }).line);
        if (parsed.cmd === "confirm_response") {
          confirmCalls++;
          return new Promise<void>((_resolve, reject) => {
            rejectWrite = reject;
          });
        }
      }
      return Promise.resolve();
    });

    const approve = screen.getByRole("button", { name: "Run once" });
    fireEvent.click(approve);
    await waitFor(() => expect(confirmCalls).toBe(1));
    expect((approve.closest("fieldset") as HTMLFieldSetElement).disabled).toBe(true);

    await act(async () => {
      rejectWrite?.({ stage: "write_failed", message: "write: broken pipe" });
      await Promise.resolve();
    });
    await waitFor(() => expect(activeApp().querySelector(".rpc-transport-banner")).toBeTruthy());
    expect(screen.getByRole("button", { name: "Run once" })).toBeTruthy();
    fireEvent.click(approve);
    expect(confirmCalls).toBe(1);
  });

  it("tags a composer /btw request so the backend can complete its busy lifecycle", async () => {
    render(<App />);

    await waitFor(() => expect(tauri.listeners.has("rpc:event")).toBe(true));
    await emitBootstrap();
    tauri.invoke.mockClear();

    const textarea = screen.getByPlaceholderText("Ask the agent / describe a task…");
    fireEvent.change(textarea, { target: { value: "/btw what changed?" } });
    fireEvent.keyDown(textarea, { key: "Enter" });

    await waitFor(() => {
      const command = sentRpcCommands().find((item) => item.cmd === "btw");
      expect(command).toMatchObject({
        tabId: "tab-1",
        cmd: "btw",
        text: "what changed?",
      });
      expect(command?.clientId).toMatch(/^btw-\d+$/);
    });
  });

  it("skips parent-driven renders for tabs that remain hidden", () => {
    expect(
      shouldSkipInactiveTabRuntimeRender(
        { tabId: "tab-one", active: false },
        { tabId: "tab-one", active: false },
      ),
    ).toBe(true);
    expect(
      shouldSkipInactiveTabRuntimeRender(
        { tabId: "tab-one", active: true },
        { tabId: "tab-one", active: false },
      ),
    ).toBe(false);
  });

  it.each([
    ["accepted", false, "", ""],
    ["preflight", true, "", "original prompt"],
    ["new draft", true, "next question", "next question"],
    ["accepted with draft", false, "next question", "next question"],
  ] as const)("stops without immediate composer rollback: %s", async (_, rejected, next, expected) => {
    render(<App />);
    await waitFor(() => expect(tauri.listeners.has("rpc:event")).toBe(true));
    const tabId = "tab-stop";
    await emitBootstrap(tabId);
    const input = () => screen.getByPlaceholderText("Ask the agent / describe a task…") as HTMLTextAreaElement;
    fireEvent.change(input(), { target: { value: "original prompt" } });
    fireEvent.keyDown(input(), { key: "Enter" });
    const sent = () => sentRpcCommands().find((cmd) => cmd.cmd === "user_input");
    await waitFor(() => expect(sent()?.clientId).toBeTruthy());
    const clientId = sent()!.clientId;
    if (!rejected) await emitRpc({ type: "user.message", tabId, text: "original prompt", clientId });
    if (next) fireEvent.change(input(), { target: { value: next } });
    fireEvent.click(await screen.findByTitle("stop"));
    await waitFor(() => expect(sentRpcCommands().some((cmd) => cmd.cmd === "abort")).toBe(true));
    expect(input().value).toBe(next);
    await emitRpc({ type: "$turn_complete", tabId, unacceptedClientId: rejected ? clientId : undefined });
    await waitFor(() => expect(input().value).toBe(expected));
  });

  describe("inline message editing", () => {
    const tabId = "tab-inline";
    const composer = () => within(visibleMain()).getByPlaceholderText(
      "Ask the agent / describe a task…",
    ) as HTMLTextAreaElement;
    const pencil = () => screen.getByTitle("Edit this message and re-send");
    const dialog = () => screen.getByRole("dialog", { name: "Edit message" });
    const editor = () => within(dialog()).getByRole("textbox") as HTMLTextAreaElement;
    const submit = () => within(dialog()).getByRole("button", { name: "Send" }) as HTMLButtonElement;
    const prompts = () => sentRpcCommands().filter((cmd) => cmd.cmd === "user_input");
    async function openEdit(busy = false, withImage = false) {
      render(<App />);
      await waitFor(() => expect(tauri.listeners.has("rpc:event")).toBe(true));
      await emitBootstrap(tabId);
      await emitRpc({
        type: "user.message", tabId, id: 1, turn: 1, ts: "now", clientId: "original",
        text: "original question",
        ...(withImage ? { attachments: [{
          kind: "image", id: "a".repeat(64), mime: "image/png", name: "sample.png",
          width: 12, height: 10, bytes: 500,
        }] } : {}),
      });
      if (!busy) await emitRpc({ type: "$turn_complete", tabId });
      fireEvent.change(composer(), { target: { value: "my next draft" } });
      fireEvent.click(pencil());
    }

    it("replaces only the source bubble, focuses it and cancels without touching the composer", async () => {
      await openEdit();
      expect(editor().closest(".msg.user")).toBeTruthy();
      expect(document.activeElement).toBe(editor());
      expect(editor().value).toBe("original question");
      expect(visibleMain().querySelector(".msg.user .msg-text")).toBeNull();
      expect(composer().value).toBe("my next draft");
      fireEvent.change(editor(), { target: { value: "edited" } });
      fireEvent.keyDown(editor(), { key: "Escape" });
      expect(screen.getByText("original question", { selector: ".msg-text" })).toBeTruthy();
      expect(document.activeElement).toBe(pencil());
      fireEvent.click(pencil());
      expect(editor().value).toBe("original question");
      fireEvent.click(within(dialog()).getByRole("button", { name: "Cancel" }));
      expect(composer().value).toBe("my next draft");
      expect(prompts()).toEqual([]);
      expect(sentRpcCommands().some((cmd) => cmd.cmd === "rollback_to_turn")).toBe(false);
    });

    it("guards whitespace, IME confirmation and Shift+Enter, then submits once and preserves the next draft", async () => {
      await openEdit();
      fireEvent.change(editor(), { target: { value: "   " } });
      expect(submit().disabled).toBe(true);
      fireEvent.keyDown(editor(), { key: "Enter" });
      fireEvent.change(editor(), { target: { value: "第一行\n第二行" } });
      fireEvent.keyDown(editor(), { key: "Enter", shiftKey: true });
      fireEvent.keyDown(editor(), { key: "Enter", keyCode: 229 });
      fireEvent.compositionStart(editor());
      fireEvent.keyDown(editor(), { key: "Enter" });
      fireEvent.compositionEnd(editor());
      fireEvent.keyDown(editor(), { key: "Enter" });
      expect(prompts()).toEqual([]);
      fireEvent.click(submit());
      await waitFor(() => expect(prompts()).toHaveLength(1));
      expect(prompts()[0]).toMatchObject({ text: "第一行\n第二行", tabId, planOneShot: false });
      expect(prompts()[0].clientId).not.toBe("original");
      expect(screen.queryByRole("dialog", { name: "Edit message" })).toBeNull();
      expect(screen.getByText("original question", { selector: ".msg-text" })).toBeTruthy();
      expect(composer().value).toBe("my next draft");
      await emitRpc({ type: "user.message", tabId, turn: 2, text: "第一行\n第二行", clientId: prompts()[0].clientId });
      fireEvent.click(await screen.findByTitle("stop"));
      await emitRpc({ type: "$turn_complete", tabId });
      expect(composer().value).toBe("my next draft");
      expect(screen.queryByRole("dialog", { name: "Edit message" })).toBeNull();
    });

    it("recovers an unaccepted resend in the same bubble after Enter", async () => {
      await openEdit();
      fireEvent.change(editor(), { target: { value: "try this edit again" } });
      fireEvent.keyDown(editor(), { key: "Enter" });
      await waitFor(() => expect(prompts()).toHaveLength(1));
      await emitRpc({ type: "$turn_complete", tabId, unacceptedClientId: prompts()[0].clientId });
      expect(editor().value).toBe("try this edit again");
      expect(composer().value).toBe("my next draft");
    });

    it("restores an edit locally when the transport confirms it never sent the prompt", async () => {
      await openEdit();
      tauri.invoke.mockImplementation((cmd: string, payload?: unknown): ReturnType<typeof tauri.defaultInvoke> => {
        if (cmd === "rpc_send" && JSON.parse((payload as { line: string }).line).cmd === "user_input") {
          return Promise.reject<void>({ stage: "not_spawned", message: "rpc not spawned" });
        }
        return Promise.resolve();
      });
      fireEvent.change(editor(), { target: { value: "undelivered edit" } });
      fireEvent.click(submit());
      await waitFor(() => expect(activeApp().querySelector(".rpc-transport-banner")).toBeTruthy());
      expect(editor().value).toBe("undelivered edit");
      expect(submit().disabled).toBe(true);
      expect(composer().value).toBe("my next draft");
    });

    it("keeps a growing editor in view until the user sends and keeps the original image on resend", async () => {
      await openEdit(true, true);
      await emitRpc({
        type: "$settings", tabId, workspaceDir: "/tmp/jupiter-streaming-test",
        model: "vision-test", supportsImages: true,
      });
      fireEvent.change(editor(), { target: { value: "" } });
      await emitRpc({ type: "$turn_complete", tabId });
      expect(submit().disabled).toBe(false);
      transcriptMock.scrollToIndex.mockClear();
      transcriptMock.scrollTo.mockClear();
      act(() => {
        transcriptMock.atBottomStateChange?.(true);
        transcriptMock.totalListHeightChanged?.();
      });
      expect(transcriptMock.followOutput?.()).toBe(false);
      expect(transcriptMock.scrollToIndex).not.toHaveBeenCalled();
      expect(transcriptMock.scrollTo).not.toHaveBeenCalled();
      fireEvent.click(submit());
      await waitFor(() => expect(prompts()).toHaveLength(1));
      expect(prompts()[0]).toMatchObject({ text: "", imagePaths: [`jupiter-image:${"a".repeat(64)}`] });
      expect(composer().value).toBe("my next draft");
      expect(document.activeElement?.getAttribute("title")).not.toBe("Edit this message and re-send");
    });

    it("drops a stale editor when loading another session with a matching message ID", async () => {
      await openEdit();
      fireEvent.change(editor(), { target: { value: "only for the first conversation" } });
      await emitRpc({
        type: "$session_loaded", tabId, name: "another", conversationViewId: "main",
        snapshot: { sessionId: "sid-2", bindingId: 2, reason: "load", payloadBytes: 0, truncated: false },
        messages: [{ kind: "user", turn: 1, text: "second conversation", messageId: "original" }],
        carryover: { totalCostUsd: 0, cacheHitTokens: 0, cacheMissTokens: 0, totalCompletionTokens: 0 },
      });
      expect(screen.queryByRole("dialog", { name: "Edit message" })).toBeNull();
      expect(screen.getByText("second conversation", { selector: ".msg-text" })).toBeTruthy();
      fireEvent.click(pencil());
      expect(editor().value).toBe("second conversation");
      expect(prompts()).toEqual([]);
    });

    it("keeps attachment removal local and never submits while a turn is running", async () => {
      await openEdit(true, true);
      expect(submit().disabled).toBe(true);
      fireEvent.keyDown(editor(), { key: "Enter" });
      expect(prompts()).toEqual([]);
      fireEvent.click(within(dialog()).getByRole("button", { name: "Remove sample.png" }));
      expect(within(dialog()).queryByText("sample.png")).toBeNull();
      fireEvent.keyDown(editor(), { key: "Escape" });
      expect(sentRpcCommands().some((cmd) => cmd.cmd === "abort")).toBe(false);
      expect(screen.getByRole("button", { name: "Preview sample.png" })).toBeTruthy();
      expect(composer().value).toBe("my next draft");
    });
  });

  it("keeps an unaccepted prompt in the original tab when new chat opens another tab", async () => {
    render(<App />);
    await waitFor(() => expect(tauri.listeners.has("rpc:event")).toBe(true));
    const tabId = "tab-stop-original";
    await emitBootstrap(tabId);
    const input = () => within(visibleMain()).getByPlaceholderText(
      "Ask the agent / describe a task…",
    ) as HTMLTextAreaElement;
    fireEvent.change(input(), { target: { value: "original pending" } });
    fireEvent.keyDown(input(), { key: "Enter" });
    const sent = () => sentRpcCommands().find((cmd) => cmd.cmd === "user_input");
    await waitFor(() => expect(sent()?.clientId).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: /New chat/i }));
    await waitFor(() => expect(sentRpcCommands()).toContainEqual(
      expect.objectContaining({ cmd: "new_chat", openInNewTab: true }),
    ));
    await emitBootstrap("tab-stop-other");
    await emitRpc({ type: "$turn_complete", tabId, unacceptedClientId: sent()!.clientId });
    expect(input().value).toBe("");
    expect(screen.getAllByPlaceholderText("Ask the agent / describe a task…").map(
      (el) => (el as HTMLTextAreaElement).value,
    )).toContain("original pending");
  });

  it("aborts the current turn and sends the selected queued prompt when jumping ahead", async () => {
    render(<App />);

    await waitFor(() => expect(tauri.listeners.has("rpc:event")).toBe(true));
    await emitBootstrap();
    tauri.invoke.mockClear();

    await emitRpc({
      type: "user.message",
      tabId: "tab-1",
      id: 1,
      ts: new Date().toISOString(),
      turn: 1,
      text: "current prompt",
      clientId: "c-current",
    });
    await emitRpc({
      type: "model.turn.started",
      tabId: "tab-1",
      id: 1,
      ts: new Date().toISOString(),
      turn: 1,
      model: "deepseek-v4-flash",
      reasoningEffort: "high",
      prefixHash: "test-prefix",
    });

    const textarea = screen.getByPlaceholderText("Ask the agent / describe a task…");
    fireEvent.change(textarea, { target: { value: "first queued" } });
    fireEvent.keyDown(textarea, { key: "Enter" });
    fireEvent.change(textarea, { target: { value: "second queued" } });
    fireEvent.keyDown(textarea, { key: "Enter" });

    fireEvent.click(screen.getByRole("button", { name: "Jump ahead: second queued" }));

    await waitFor(() => {
      expect(tauri.invoke).toHaveBeenCalledWith("rpc_send", {
        line: JSON.stringify({ tabId: "tab-1", cmd: "abort" }),
      });
    });

    await emitRpc({
      type: "model.final",
      tabId: "tab-1",
      id: 2,
      ts: new Date().toISOString(),
      turn: 1,
      content:
        "[aborted by user (Esc) — no summary produced. Ask again or /retry when ready; prior tool output is still in the log.]",
      forcedSummary: true,
      usage: {},
      costUsd: 0,
    });

    expect(document.body.textContent).not.toContain("no summary produced");
    expect(document.body.textContent).not.toContain("Ask again or /retry");

    await emitRpc({ type: "$turn_complete", tabId: "tab-1" });

    await waitFor(() => {
      expect(
        tauri.invoke.mock.calls.some((call) => {
          const [cmd, payload] = call as [string, { line: string }];
          if (cmd !== "rpc_send") return false;
          const line = JSON.parse(payload.line);
          return line.cmd === "user_input" && line.text === "second queued";
        }),
      ).toBe(true);
    });
  });

  it("drains a pure-image Ask queue after a locally submitted turn completes", async () => {
    render(<App />);
    await waitFor(() => expect(tauri.listeners.has("rpc:event")).toBe(true));
    await emitBootstrap("tab-image-queue");
    await emitRpc({ type: "$settings", tabId: "tab-image-queue", model: "vision-test", supportsImages: true });
    const image = { kind: "image", id: "b".repeat(64), name: "queue.png", mime: "image/png", width: 2, height: 1, bytes: 3 };
    const textarea = screen.getByPlaceholderText("Ask the agent / describe a task…");
    fireEvent.change(textarea, { target: { value: "start locally" } });
    fireEvent.keyDown(textarea, { key: "Enter" });
    await waitFor(() => expect(sentRpcCommands().some((command) => command.cmd === "user_input" && command.text === "start locally")).toBe(true));
    await emitRpc({ type: "$retry_result", tabId: "tab-image-queue", text: "", attachments: [image] });
    fireEvent.click(screen.getByRole("button", { name: "Answer the next message directly" }));
    fireEvent.keyDown(screen.getByPlaceholderText("Ask the agent / describe a task…"), { key: "Enter" });
    await emitRpc({ type: "$turn_complete", tabId: "tab-image-queue" });
    await waitFor(() => expect(sentRpcCommands().some((command) => command.cmd === "ask_light" && command.text === "" && (command.imagePaths as string[])?.[0] === `jupiter-image:${image.id}`)).toBe(true));
    const sent = sentRpcCommands().find((command) => command.cmd === "ask_light")!;
    await emitRpc({ type: "user.message", tabId: "tab-image-queue", clientId: sent.clientId, turn: 2, text: "", attachments: [image], id: 2, ts: new Date().toISOString() });
    await emitRpc({ type: "$turn_complete", tabId: "tab-image-queue" });
    expect(sentRpcCommands().filter((command) => command.cmd === "ask_light")).toHaveLength(1);
    expect(document.querySelectorAll(".composer .image-attachment")).toHaveLength(0);
  });

  it("ingests web source text when adding a web search result", async () => {
    render(<App />);

    await waitFor(() => expect(tauri.listeners.has("rpc:event")).toBe(true));
    await emitBootstrap();
    tauri.invoke.mockClear();

    fireEvent.click(screen.getByRole("button", { name: "Search sources" }));
    fireEvent.change(screen.getByPlaceholderText("Search web or saved sources…"), {
      target: { value: "NotebookLM" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Search" }));

    let searchCommand: Record<string, unknown> | undefined;
    await waitFor(() => {
      searchCommand = sentRpcCommands().find((cmd) => cmd.cmd === "source_search");
      expect(searchCommand).toBeTruthy();
    });

    await emitRpc({
      type: "$source_search_results",
      tabId: "tab-1",
      nonce: searchCommand?.nonce,
      query: "NotebookLM",
      results: [
        {
          kind: "web",
          title: "NotebookLM",
          url: "https://notebooklm.google/",
          snippet: "AI notebook source grounding.",
        },
      ],
    });

    fireEvent.click(screen.getByRole("button", { name: "Add" }));

    let addCommand: Record<string, unknown> | undefined;
    await waitFor(() => {
      addCommand = sentRpcCommands().find((cmd) => cmd.cmd === "library_add");
      expect(addCommand).toMatchObject({
        cmd: "library_add",
        source: {
          kind: "web",
          url: "https://notebooklm.google/",
          title: "NotebookLM",
        },
      });
    });

    await emitRpc({
      type: "$library_sources",
      tabId: "tab-1",
      workspaceDir: "/tmp/jupiter-streaming-test",
      sources: [
        {
          id: "source-1",
          kind: "web",
          title: "NotebookLM",
          url: "https://notebooklm.google/",
          snippet: "AI notebook source grounding.",
          contentText: "Full page body with citation grounding.",
          contentFetchedAt: 1_780_000_000_000,
          contentTruncated: false,
          ingestStatus: "done",
          addedAt: 1,
        },
      ],
    });

    await waitFor(() => {
      expect(screen.getAllByText("NotebookLM").length).toBeGreaterThan(0);
    });
  });

  it("adds mentioned files to the library from a natural-language request", async () => {
    render(<App />);

    await waitFor(() => expect(tauri.listeners.has("rpc:event")).toBe(true));
    await emitBootstrap();

    const textarea = screen.getByPlaceholderText("Ask the agent / describe a task…");
    fireEvent.change(textarea, {
      target: { value: "请把 @docs/notes.md 加入资料库" },
    });
    fireEvent.keyDown(textarea, { key: "Enter" });

    await waitFor(() => {
      expect(
        sentRpcCommands().some(
          (cmd) =>
            cmd.cmd === "library_add" &&
            (cmd.source as { path?: string } | undefined)?.path === "docs/notes.md",
        ),
      ).toBe(true);
    });
  });

  it("sends natural-language compaction requests to the backend for model intent detection", async () => {
    render(<App />);

    await waitFor(() => expect(tauri.listeners.has("rpc:event")).toBe(true));
    await emitBootstrap();

    const textarea = screen.getByPlaceholderText("Ask the agent / describe a task…");
    fireEvent.change(textarea, {
      target: { value: "帮我压缩上下文" },
    });
    fireEvent.keyDown(textarea, { key: "Enter" });

    await waitFor(() => {
      expect(
        sentRpcCommands().some((cmd) => cmd.cmd === "user_input" && cmd.text === "帮我压缩上下文"),
      ).toBe(true);
    });
    expect(sentRpcCommands().some((cmd) => cmd.cmd === "compact_history")).toBe(false);
  });

  it("routes slash context compaction requests to the compact RPC with visible feedback", async () => {
    render(<App />);

    await waitFor(() => expect(tauri.listeners.has("rpc:event")).toBe(true));
    await emitBootstrap();

    const textarea = screen.getByPlaceholderText("Ask the agent / describe a task…");
    fireEvent.change(textarea, {
      target: { value: "/compact" },
    });
    fireEvent.keyDown(textarea, { key: "Enter" });

    await waitFor(() => {
      expect(sentRpcCommands().some((cmd) => cmd.cmd === "compact_history")).toBe(true);
    });
    expect(sentRpcCommands().some((cmd) => cmd.cmd === "slash")).toBe(false);
    expect(screen.getByText(/folding older turns into a summary/i)).toBeTruthy();

    await emitRpc({
      type: "$compact_result",
      tabId: "tab-1",
      folded: true,
      beforeMessages: 12,
      afterMessages: 4,
      summaryChars: 3456,
    });

    expect(screen.getByText(/folded 12 messages/i)).toBeTruthy();
  });

  it("imports local files into the library from the library panel", async () => {
    vi.mocked(openDialog).mockResolvedValue([
      "/tmp/jupiter-streaming-test/docs/imported.pdf",
    ] as never);
    render(<App />);

    await waitFor(() => expect(tauri.listeners.has("rpc:event")).toBe(true));
    await emitBootstrap();

    fireEvent.click(screen.getByText("Library"));
    fireEvent.click(screen.getByRole("button", { name: "Import files" }));

    await waitFor(() => {
      expect(
        sentRpcCommands().some(
          (cmd) =>
            cmd.cmd === "library_add" &&
            (cmd.source as { path?: string } | undefined)?.path === "docs/imported.pdf",
        ),
      ).toBe(true);
    });
  });

  it("keeps the library tab open when a saved web source opens in a new sidebar tab", async () => {
    render(<App />);

    await waitFor(() => expect(tauri.listeners.has("rpc:event")).toBe(true));
    await emitBootstrap();
    await emitRpc({
      type: "$library_sources",
      tabId: "tab-1",
      workspaceDir: "/tmp/jupiter-streaming-test",
      sources: [
        {
          id: "source-1",
          kind: "web",
          title: "NotebookLM",
          url: "https://notebooklm.google/",
          snippet: "AI notebook source grounding.",
          addedAt: 1,
        },
      ],
    });

    fireEvent.click(screen.getByText("Library"));
    fireEvent.click(screen.getByRole("button", { name: "Open source: NotebookLM" }));

    await waitFor(() => {
      expect(document.querySelector(".ctx")?.getAttribute("data-mode")).toBe("browser");
    });
    expect(within(document.querySelector(".ctx") as HTMLElement).getByText("Library")).toBeTruthy();

    clickContextTab("Library");
    fireEvent.click(screen.getByRole("button", { name: "Open source: NotebookLM" }));

    expect(contextTabTitles().filter((title) => title === "notebooklm.google")).toHaveLength(2);

    closeActiveContextTab();

    expect(document.querySelector(".ctx")?.getAttribute("data-mode")).toBe("library");
    expect(screen.getByRole("button", { name: "Open source: NotebookLM" })).toBeTruthy();
  });

  it("switches to an existing module tab instead of duplicating it", async () => {
    render(<App />);

    await waitFor(() => expect(tauri.listeners.has("rpc:event")).toBe(true));
    await emitBootstrap();

    fireEvent.click(screen.getByText("Library"));
    fireEvent.click(screen.getByRole("button", { name: "Add panel" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Files" }));
    fireEvent.click(screen.getByRole("button", { name: "Add panel" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Library" }));

    expect(document.querySelector(".ctx")?.getAttribute("data-mode")).toBe("library");
    expect(contextTabTitles().filter((title) => title === "Library")).toHaveLength(1);
    expect(contextTabTitles()).toEqual(["Library", "Files"]);
  });

  it("opens the same saved file source in a new preview tab every time", async () => {
    render(<App />);

    await waitFor(() => expect(tauri.listeners.has("rpc:event")).toBe(true));
    await emitBootstrap();
    await emitRpc({
      type: "$library_sources",
      tabId: "tab-1",
      workspaceDir: "/tmp/jupiter-streaming-test",
      sources: [
        {
          id: "source-file-1",
          kind: "file",
          title: "notes.md",
          path: "docs/notes.md",
          snippet: "docs/notes.md",
          addedAt: 1,
        },
      ],
    });

    fireEvent.click(screen.getByText("Library"));
    fireEvent.click(screen.getByRole("button", { name: "Open source: notes.md" }));

    await waitFor(() => {
      expect(document.querySelector(".ctx")?.getAttribute("data-mode")).toBe("preview");
    });

    clickContextTab("Library");
    fireEvent.click(screen.getByRole("button", { name: "Open source: notes.md" }));

    await waitFor(() => {
      expect(contextTabTitles().filter((title) => title === "notes.md")).toHaveLength(2);
    });
  });

  it("returns to the previously active sidebar tab when closing the current one", async () => {
    render(<App />);

    await waitFor(() => expect(tauri.listeners.has("rpc:event")).toBe(true));
    await emitBootstrap();

    fireEvent.click(screen.getByText("Library"));
    fireEvent.click(screen.getByRole("button", { name: "Add panel" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Files" }));
    fireEvent.click(screen.getByRole("button", { name: "Add panel" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Terminal" }));
    clickContextTab("Library");

    closeActiveContextTab();

    expect(document.querySelector(".ctx")?.getAttribute("data-mode")).toBe("terminal");
    expect(contextTabTitles()).toEqual(["Files", "Terminal"]);
  });
});
