import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { open as openDialog, save as saveDialog } from "@tauri-apps/plugin-dialog";
import {
  isPermissionGranted as isNotificationPermissionGranted,
  requestPermission as requestNotificationPermission,
  sendNotification,
} from "@tauri-apps/plugin-notification";
import { openUrl } from "@tauri-apps/plugin-opener";
import {
  type ReactNode,
  memo,
  forwardRef,
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "react";
import { Virtuoso, type VirtuosoHandle, type ItemProps } from "react-virtuoso";
import { ChevronDown, ChevronRight, Copy } from "lucide-react";
import { createPortal } from "react-dom";
import type { WebFetchEngine, WebSearchEngine } from "../../src/tools/web-config";
import { CommandPalette, Toast, buildCommands, useCommandPalette } from "./CommandPalette";
import { PreviewContext, resolvePreview } from "./ui/web-preview";
import { WorkspaceProvider } from "./Markdown";
import { DESKTOP_CLI_SLASH_COMMANDS, isKnownDesktopCliSlash, parseDesktopSlash } from "./cli-slash";
import {
  installRendererDiagnostics,
  recordIncomingDiagnostic,
  recordUserSend,
  reportDesktopDiagnostic,
} from "./diagnostics";
import type { DingTalkDesktopSettingsState } from "./dingtalk-settings";
import {
  type FilePreview,
  type FilePreviewTarget,
  pathToFileUrl,
  readFilePreview,
  resolveWorkspacePath,
  revealFileInFolder,
} from "./file-preview";
export { pathToFileUrl } from "./file-preview";
import { BUILT_IN_WORKFLOWS } from "../../src/workflows/catalog";
import type { FeishuDesktopSettingsState } from "./feishu-settings";
import { getLang, getLangLabel, getSupportedLangs, setLang, t, useLang } from "./i18n";
import { I } from "./icons";
import {
  type ApprovalSnapshot,
  deriveDesktopNotifications,
  dispatchDesktopNotifications,
  shouldShowCompletionToast,
} from "./notifications";
import { parseOneShotPlanCommand } from "./one-shot-plan";
import { openExternalUrl } from "./open-external";
import {
  petIncomingAffectsActivity,
  petOutgoingWaitsForDelivery,
  reducePetIncoming,
  reducePetOutgoing,
} from "./pets/activity";
import { useDesktopPets } from "./pets/catalog";
import { usePetOverlayBridge } from "./pets/overlay-bridge";
import type { PetOverlaySnapshot } from "./pets/overlay-protocol";
import { compactPetTaskTitle, derivePetTaskActivities } from "./pets/overlay-state";
import type { DesktopPetUi, PetTabActivity } from "./pets/types";
import type {
  BrowserAutomationStatus,
  CheckpointVerdict,
  ChoiceVerdict,
  ConfirmationChoice,
  ComputerUseStatus,
  ContextDiagnosticsInfo,
  DeepSeekNativeCredentialStatus,
  ExternalSessionApp,
  ExternalSessionCandidate,
  ExternalSessionSelection,
  IncomingEvent,
  JobInfo,
  LibrarySource,
  LoadedMessage,
  McpSpecInfo,
  MemoryDetail,
  MemoryEntryInfo,
  OptionalComponentStatus,
  OutgoingCommand,
  PlanVerdict,
  RevisionVerdict,
  SettingsPatch,
  SkillInfo,
  SkillPackSourceInfo,
  SkillRootInfo,
  SourceIngestResultEvent,
  SourceSearchResultsEvent,
  StorageScanEvent,
  SubagentEvent,
  SubagentRunInfo,
  UpdateCheckEvent,
  UpdateReleaseUrls,
  UsageHistoryEvent,
  WorkflowRun,
} from "./protocol";
import { displayReasoningSelection, parseReasoningSelection } from "./protocol";
import type { QQDesktopSettingsState } from "./qq-settings";
import { RpcSendFailure, coerceRpcSendFailure, isDefinitelyUnsent } from "./rpc-send";
import {
  PANEL_SHORTCUT_MODES,
  matchDesktopShortcut,
  tabIndexFromShortcutAction,
} from "./shortcuts";
import {
  type SlashSettingsCommand,
  buildSlashSettingsDescriptors,
  parseSlashSettingsCommand,
} from "./slash-settings";
import {
  FONT_FAMILY,
  FONT_FAMILY_STACK,
  FONT_SCALE,
  FONT_SCALE_ZOOM,
  type FontFamily,
  type FontScale,
  THEME,
  type Theme,
  type ThemeStyle,
  defaultStyleForTheme,
  isFontFamily,
  isFontScale,
  isTheme,
  isThemeStyle,
  themeForStyle,
} from "./theme";
import { AboutModal } from "./ui/about";
import { AppContextMenu, positionAppContextMenu } from "./ui/app-context-menu";
import { SubagentRunCard, WorkflowRunCard, parseEditResult } from "./ui/cards";
import {
  Composer,
  type ComposerSendPayload,
  type EditMode as DesktopEditMode,
  type SlashCmd,
} from "./ui/composer";
import {
  nextContextInfoToggle,
  nextContextSidebarToggle,
  nextContextTabOpenVisibility,
  nextSideChatSend,
} from "./ui/context-chrome";
import {
  type BrowserOpenRequest,
  ContextInfoPopover,
  ContextPanel,
  type ContextPanelMode,
  type ContextPanelTab,
} from "./ui/context-panel";
import { JobsPop } from "./ui/jobs-pop";
import { JumpBar } from "./ui/jump-bar";
import { useElapsed } from "./ui/live";
import { makeInert } from "./ui/overlay-focus";
import { PlanProgressOverlay } from "./ui/plan-progress-overlay";
import { SettingsModal, useProviderSettingsDraft, type PageId as SettingsPageId } from "./ui/settings";
import { Sidebar } from "./ui/sidebar";
import { SourceSearchPopover } from "./ui/source-search-popover";
import { Splash, shouldShowSplash } from "./ui/splash";
import {
  StartupFailure,
  type StartupFailureState,
  coerceStartupFailure,
} from "./ui/startup-failure";
import { SettingsStatusCard } from "./ui/statusbar";
import { hasNativeWindow } from "./ui/surface";
import { usePromptPrediction } from "./use-prompt-prediction";
import { ThinkingBottomIndicator } from "./ui/thinking-indicator";
import {
  AssistantMsg,
  CheckpointApprovalCard,
  ChoiceApprovalCard,
  ConfirmApprovalCard,
  PathAccessApprovalCard,
  PlanApprovalCard,
  RevisionApprovalCard,
  TurnDivider,
  UserMsg,
} from "./ui/thread";
import { getThreadMaxWidth, getVisibleContextWidth } from "./ui/thread-layout";
import { createTranscriptProjector, retainRecentTranscript } from "./ui/transcript-elision";
import { useAutoCollapse } from "./ui/useAutoCollapse";
import { useDisableTextAssist } from "./ui/useDisableTextAssist";
import { useBottomResizable, useResizable } from "./ui/useResizable";
import { useWebDrawer } from "./ui/useWebDrawer";
import {
  WEB_LAYOUT_KEY,
  useWebLayout,
  webContextMaxWidth,
  webSideMaxWidth,
} from "./ui/useWebLayout";
import {
  TRANSCRIPT_BOTTOM_THRESHOLD,
  followVirtuosoHeightChange,
  isScrollElementNearBottom,
  scrollVirtuosoToBottom,
} from "./ui/virtuoso-scroll";
import { WorkdirPop } from "./ui/workdir-pop";
import { displayWorkspaceBasename, displayWorkspacePath } from "./workspace-display";
import { historyPageState, mergeHistoryMessages, replaceHistoryKeepingLiveTail, retainedHistoryTailIndex, upsertHistoryTurn, type HistoryPageState } from "./ui/history-page-state";

const RIGHT_SIDEBAR_COLLAPSE_WIDTH = 1120;
const LEFT_SIDEBAR_COLLAPSE_WIDTH = 760;
const DEEPSEEK_API_KEYS_URL = "https://platform.deepseek.com/api_keys";

function HistoryPagingHeader({ context }: { context?: { historyControl: ReactNode } }) {
  return context?.historyControl ? <div style={{ display: "flow-root" }}>{context.historyControl}</div> : null;
}

const TranscriptItem = forwardRef<HTMLDivElement, ItemProps<ChatMessage> & { context?: { historyControl: ReactNode } }>(
  function TranscriptItem({ item: _item, context: _context, style, ...props }, ref) {
    // Collapsed child margins are outside Virtuoso's measured row height.
    return <div {...props} ref={ref} style={{ ...style, display: "flow-root" }} />;
  },
);

const RESPONSIVE_STAGE = {
  WIDE: "wide",
  COMPACT: "compact",
  NARROW: "narrow",
} as const;

export type SettingsToastKind = "model" | "reasoningEffort" | "editMode" | "language";

export function shouldShowSettingsChangeToast(_kind: SettingsToastKind): boolean {
  return false;
}

type ResponsiveStage = (typeof RESPONSIVE_STAGE)[keyof typeof RESPONSIVE_STAGE];

function responsiveStage(width: number): ResponsiveStage {
  if (width < LEFT_SIDEBAR_COLLAPSE_WIDTH) return RESPONSIVE_STAGE.NARROW;
  if (width < RIGHT_SIDEBAR_COLLAPSE_WIDTH) return RESPONSIVE_STAGE.COMPACT;
  return RESPONSIVE_STAGE.WIDE;
}

export type AssistantSegment =
  | { kind: "compaction"; id: string; text: string; pending: boolean }
  | { kind: "text"; text: string }
  | { kind: "reasoning"; text: string }
  | { kind: "elision"; segmentCount: number; charCount: number }
  | {
      kind: "tool";
      attachments?: ImageAttachment[];
      callId: string;
      name: string;
      args: string;
      startedAt: number;
      result?: string;
      ok?: boolean;
      durationMs?: number;
      phase?: "preparing" | "running";
      argsChars?: number;
      terminalState?: "completed" | "failed" | "dropped" | "cancelled";
    };

import { type ImageAttachment, type MessageDraft, imageToken } from "../../src/attachments/types";
import type { QueuedComposerDraft } from "./ui/composer";
import { importImage, useImageDraft } from "./ui/image-attachments";
import { cancelSpeechDraft, useSpeechDraft } from "./speech/use-speech-draft";
import {
  acknowledgeImageSubmission,
  bindPromptRecovery,
  conversationDraftKey,
  handoffImageDraft,
  imageSubmissionId,
  migrateConversationDraft,
  readImageDraft,
  rememberImageSubmission,
  syncImageDraftReferences,
  writeImageDraft,
} from "./ui/image-draft-store";

export type SkillOrigin = {
  name: string;
  runAs: "inline" | "subagent";
};

export type ChatMessage =
  | {
      kind: "user";
      attachments?: ImageAttachment[];
      text: string;
      clientId: string;
      turn: number;
      turnId?: string;
      conversationViewId?: string;
      messageId?: string;
      displayTruncated?: { originalChars: number };
      rollbackable?: boolean;
      rollbackRef?: import("./protocol").RollbackRef | null;
      historyOmission?: import("./protocol").HistoryOmission;
      skill?: SkillOrigin;
    }
  | {
      kind: "assistant";
      turn: number;
      turnId?: string;
      conversationViewId?: string;
      segments: AssistantSegment[];
      pending: boolean;
      messageId?: string;
      displayTruncated?: boolean;
      rollbackRef?: import("./protocol").RollbackRef | null;
      historyOmission?: import("./protocol").HistoryOmission;
    }
  | { kind: "workflow"; run: WorkflowRun }
  | { kind: "subagent"; run: SubagentRunInfo }
  | { kind: "status"; text: string; id?: string; activity?: "compaction"; pending?: boolean }
  | { kind: "warning"; id: string; text: string; severity: "low" | "high" }
  | {
      kind: "error";
      message: string;
      id: string;
      turn?: number;
      recoverable?: boolean;
      retryable?: boolean;
    };

export type SideChatEntry = {
  id: string;
  question: string;
  answer?: string;
  status: "pending" | "done";
};

export type PendingConfirm = {
  id: number;
  kind: "run_command" | "run_background";
  command: string;
  prompt: import("@jupiter/core-utils").ApprovalPrompt;
};

export type PendingPathAccess = {
  id: number;
  path: string;
  intent: "read" | "write";
  toolName: string;
  sandboxRoot: string;
  allowPrefix: string;
  prompt: import("@jupiter/core-utils").ApprovalPrompt;
};

export type PendingChoice = {
  id: number;
  question: string;
  options: { id: string; title: string; summary?: string }[];
  allowCustom: boolean;
};

export type PendingPlan = {
  id: number;
  plan: string;
  summary?: string;
  steps?: PlanStep[];
};

export type PlanStep = {
  id: string;
  title: string;
  action: string;
  risk?: "low" | "med" | "high";
};

export type ActivePlan = {
  plan: string;
  summary?: string;
  steps: PlanStep[];
  completedStepIds: string[];
  stepResults: Record<string, string>;
};

export type PendingCheckpoint = {
  id: number;
  stepId: string;
  title?: string;
  result: string;
  notes?: string;
  completed: number;
  total: number;
};

export type PendingRevision = {
  id: number;
  reason: string;
  remainingSteps: PlanStep[];
  summary?: string;
};

export type UsageStats = {
  totalCostUsd: number;
  totalPromptTokens: number;
  totalCompletionTokens: number;
  cacheHitTokens: number;
  cacheMissTokens: number;
  lastCallCacheHit: number | null;
  lastCallCacheMiss: number | null;
  /** System prompt + tool specs — constant for the session, sent on tab open. */
  reservedTokens: number;
  /** Current conversation log tokens, refreshed by the desktop sidecar. */
  liveLogTokens: number;
  contextDiagnostics: ContextDiagnosticsInfo | null;
};

type WindowControls = Pick<
  ReturnType<typeof getCurrentWindow>,
  "isFullscreen" | "isMaximized" | "setFullscreen" | "toggleMaximize"
>;

export function readWindowExpanded(win: WindowControls, isMac: boolean): Promise<boolean> {
  return isMac ? win.isFullscreen() : win.isMaximized();
}

export function toggleWindowExpanded(
  win: WindowControls,
  isMac: boolean,
  expanded: boolean,
): Promise<void> {
  if (isMac) return win.setFullscreen(!expanded);
  return win.toggleMaximize();
}

export type SessionInfo = {
  name: string;
  path?: string;
  messageCount: number;
  mtime: string;
  summary?: string;
  workspace?: string;
  archivedAt?: number;
  pinnedAt?: number;
  unread?: boolean;
  workspaceStatus?: "matched" | "legacy_missing_meta";
};

export type Settings = {
  promptPredictionsEnabled?: boolean;
  settingsRevision?: number;
  serverInstanceId?: string;
  providerVersion?: string;
  reasoningEffort: "low" | "medium" | "high" | "max";
  thinkingEnabled?: boolean;
  reasoningChoices?: Array<"off" | "low" | "medium" | "high" | "max">;
  editMode: "review" | "auto" | "yolo" | "plan";
  budgetUsd: number | null;
  baseUrl?: string;
  apiKeyPrefix?: string;
  providerDialect?: "auto" | "deepseek" | "openai-compatible";
  providerLabel?: string;
  providerId?: string;
  officialDeepSeek?: boolean;
  supportsImages?: boolean;
  vision?: boolean;
  imageTransport?: "auto" | "inline";
  workspaceDir: string;
  recentWorkspaces: string[];
  model: string;
  editor?: string;
  desktopCloseBehavior?: "closeToTray" | "closeToQuit";
  webSearchEngine?: WebSearchEngine;
  webFetchEngine?: WebFetchEngine;
  webSearchEndpoint?: string;
  browserAutomation?: BrowserAutomationStatus;
  optionalComponents?: OptionalComponentStatus[];
  computerUseEnabled?: boolean;
  computerUsePermissionMode?: "standard" | "bounded" | "unrestricted";
  computerUseStatus?: ComputerUseStatus;
  skillPackSources?: SkillPackSourceInfo[];
  webSearchApiKeys?: {
    metaso?: string;
    baidu?: string;
    tavily?: string;
    perplexity?: string;
    exa?: string;
    ollama?: string;
    brave?: string;
    deepseekNative?: string;
  };
  deepseekNativeCredentialStatus?: DeepSeekNativeCredentialStatus;
  subagentModels?: Record<string, "flash" | "pro">;
  /** Per-model context-window override (tokens). */
  contextTokens?: Record<string, number>;
  earlyCompactionTokens?: number | null;
  libraryRetrievalMode?: "off" | "on_demand" | "always";
  showSystemEvents?: boolean;
  showAiVisibleDetails?: boolean;
  processCardsDefaultOpen?: boolean;
  memoryConfirmWrites?: boolean;
  memoryGlobalEnabled?: boolean;
  promptHistory?: string[];
  version: string;
};

function desktopEditMode(mode?: Settings["editMode"]): DesktopEditMode {
  return mode === "auto" || mode === "yolo" ? mode : "review";
}

export type BalanceInfoItem = {
  currency: string;
  total: number;
  granted?: number;
  toppedUp?: number;
};

export type Balance = {
  currency: string;
  total: number;
  isAvailable: boolean;
  infos: BalanceInfoItem[];
};

type MentionResults = { nonce: number; query: string; results: string[] };
type MentionPreviewState = {
  nonce: number;
  path: string;
  head: string;
  totalLines: number;
};

type State = {
  promptPrediction?: { completionId: string; text?: string | null };
  scheduledTasks?: import("../../src/scheduler/types").ScheduledTasksEvent;
  scheduledTaskResults?: Record<string, import("../../src/scheduler/types").ScheduledTaskReceipt>;
  ready: boolean;
  needsSetup: boolean;
  busy: boolean;
  transientStatus: string | null;
  model?: string;
  currentSession?: string;
  currentSessionId?: string;
  conversationViewId?: string;
  defaultConversationViewId?: string;
  sessionTitle?: string;
  activeTurnId?: string;
  historyVersion?: number;
  notifiedHistoryVersion?: number;
  sharedSessionUpdate?: { historyVersion: number; sourceViewId: string; sourceTurnId?: string };
  bindingId: number;
  pendingLoadRequestId?: string;
  history?: HistoryPageState;
  pendingTurnLoads: Record<number, string>;
  expandedTurns: number[];
  sessionActionResult: Extract<IncomingEvent, { type: "$session_action_result" }> | null;
  messages: ChatMessage[];
  pendingConfirms: PendingConfirm[];
  pendingPathAccess: PendingPathAccess[];
  pendingChoices: PendingChoice[];
  pendingPlans: PendingPlan[];
  pendingCheckpoints: PendingCheckpoint[];
  pendingRevisions: PendingRevision[];
  activePlan: ActivePlan | null;
  usage: UsageStats;
  usageHistory: UsageHistoryEvent | null;
  sessions: SessionInfo[];
  archivedSessions: SessionInfo[];
  externalImportSources: ExternalSessionApp[];
  externalImportCandidates: ExternalSessionCandidate[];
  settings: Settings | null;
  qq: QQDesktopSettingsState | null;
  feishu: FeishuDesktopSettingsState | null;
  dingtalk: DingTalkDesktopSettingsState | null;
  balance: Balance | null;
  mentionResults: MentionResults | null;
  mentionPreview: MentionPreviewState | null;
  mcpSpecs: McpSpecInfo[];
  mcpBridged: boolean;
  subagents: SubagentRunInfo[];
  skills: SkillInfo[];
  skillRoots: SkillRootInfo[];
  /** Files the agent has read or modified this session — paths as the tool args provided them. */
  sessionFiles: SessionFile[];
  memory: MemoryEntryInfo[];
  memoryDetail: MemoryDetail | null;
  librarySources: LibrarySource[];
  storageScan: StorageScanEvent | null;
  sourceSearchResults: SourceSearchResultsEvent | null;
  sourceIngestResult: SourceIngestResultEvent | null;
  providerTestResult?: Extract<IncomingEvent, { type: "$provider_test_result" }> | null;
  settingsSaveResult?: Extract<IncomingEvent, { type: "$settings_save_result" }> | null;
  settingsSaveResults?: Record<string, Extract<IncomingEvent, { type: "$settings_save_result" }>>;
  providerTestResults?: Record<string, Extract<IncomingEvent, { type: "$provider_test_result" }>>;
  providerConnectionLost?: boolean;
  retiredSettingsInstances?: string[];
  jobs: JobInfo[];
  /** Live "skill running" indicator — set when a `skill_run` RPC dispatches, cleared on `$turn_complete`. */
  activeSkill: SkillOrigin | null;
  /** Messages typed while busy=true — auto-sent FIFO once the current turn completes. Cleared on `clear`, `rpc_exit`, `session_loaded`. */
  queuedSends: (string | QueuedComposerDraft)[];
  /** Temporary blank-slate side questions shown only in the right sidebar. */
  sideChats: SideChatEntry[];
  /** Populated by $retry_result — component useEffect reads and sets composer draft. */
  retryText?: string;
  retryAttachments?: ImageAttachment[];
  retryNonce: number;
};

export type SessionFile = {
  path: string;
  /** "c": pulled into context (read_file). "m": modified by the agent (edit_file / write_file / multi_edit). */
  status: "c" | "m";
};

type LibrarySourceInput = Omit<LibrarySource, "id" | "addedAt">;

function libraryStorageKeyForWorkspace(workspaceDir?: string | null): string | null {
  if (!workspaceDir) return null;
  return `jupiter.library.sources:${workspaceDir}`;
}

export function pickEmptySuggestions(
  pool: readonly string[],
  count = 4,
  random: () => number = Math.random,
): string[] {
  const items = Array.from(new Set(pool.map((item) => item.trim()).filter(Boolean)));
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    const tmp = items[i];
    items[i] = items[j]!;
    items[j] = tmp!;
  }
  return items.slice(0, Math.max(0, Math.min(count, items.length)));
}

function librarySourceIdentity(source: LibrarySourceInput | LibrarySource): string {
  if (source.kind === "web") return `web:${source.url}`;
  return `file:${source.path}`;
}

function filePathToLibrarySource(path: string): LibrarySourceInput {
  const normalized = path.replace(/\\/g, "/");
  const title = normalized.split("/").filter(Boolean).pop() || normalized;
  return {
    kind: "file",
    title,
    path: normalized,
    snippet: normalized,
  };
}

function titleFromBrowserUrl(url: string): string {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === "file:") {
      return parsed.pathname.split("/").filter(Boolean).pop() || url;
    }
    return parsed.hostname || url;
  } catch {
    return url;
  }
}

function fileUrlToPath(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.protocol !== "file:") return null;
    const decodedPath = decodeURIComponent(url.pathname);
    if (url.hostname) return `//${url.hostname}${decodedPath}`;
    return decodedPath.replace(/^\/([A-Za-z]:\/)/, "$1");
  } catch {
    return null;
  }
}

function normalizeLibraryFilePath(path: string, workspaceDir?: string): string {
  const normalizedPath = path.replace(/\\/g, "/");
  const normalizedWorkspace = workspaceDir?.replace(/\\/g, "/").replace(/\/+$/, "");
  if (
    normalizedWorkspace &&
    (normalizedPath === normalizedWorkspace || normalizedPath.startsWith(`${normalizedWorkspace}/`))
  ) {
    return normalizedPath.slice(normalizedWorkspace.length).replace(/^\/+/, "") || ".";
  }
  return normalizedPath;
}

function stripLibraryFileReference(raw: string): string {
  let value = raw.trim().replace(/^@/, "");
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'")) ||
    (value.startsWith("`") && value.endsWith("`"))
  ) {
    value = value.slice(1, -1);
  }
  value = value.replace(/[),.;，。！？!?]+$/g, "");
  value = fileUrlToPath(value) ?? value;
  value = value.replace(/(?<!^[A-Za-z]):\d+$/g, "");
  return value.trim();
}

function shouldAddLibraryFilesFromText(text: string): boolean {
  const lower = text.toLowerCase();
  const hasLibraryTarget =
    lower.includes("library") ||
    lower.includes("source") ||
    text.includes("资料库") ||
    text.includes("資料庫");
  const hasAddIntent = /\b(add|save|import)\b/.test(lower) || /添加|加入|导入|導入|保存/.test(text);
  return hasLibraryTarget && hasAddIntent;
}

function extractLibraryFileReferences(text: string, workspaceDir?: string): string[] {
  if (!shouldAddLibraryFilesFromText(text)) return [];
  const seen = new Set<string>();
  const paths: string[] = [];
  const add = (raw: string) => {
    const stripped = stripLibraryFileReference(raw);
    if (!stripped || /^https?:\/\//i.test(stripped)) return;
    const normalized = normalizeLibraryFilePath(stripped, workspaceDir);
    if (!normalized || seen.has(normalized)) return;
    seen.add(normalized);
    paths.push(normalized);
  };

  for (const match of text.matchAll(/(?:^|\s)@("[^"]+"|'[^']+'|`[^`]+`|[^\s]+)/g)) {
    add(match[1] ?? "");
  }
  for (const match of text.matchAll(/file:\/\/[^\s]+/g)) {
    add(match[0]);
  }
  return paths;
}

function parseLibrarySources(raw: string | null): LibrarySource[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is LibrarySource => {
      if (!item || typeof item !== "object") return false;
      const source = item as Partial<LibrarySource>;
      if (typeof source.id !== "string") return false;
      if (typeof source.title !== "string") return false;
      if (typeof source.addedAt !== "number") return false;
      if (source.kind === "web") return typeof source.url === "string";
      if (source.kind === "file") return typeof source.path === "string";
      return false;
    });
  } catch {
    return [];
  }
}

export function tabBusyFromIncomingEvent(ev: IncomingEvent): boolean | null {
  switch (ev.type) {
    case "$tab_opened":
      return ev.busy ?? null;
    case "$session_loaded":
      return ev.busy ?? (ev.snapshot?.reason === "resync" ? null : false);
    case "$session_empty":
    case "$turn_complete":
      return false;
    case "user.message":
    case "model.turn.started":
    case "model.delta":
    case "model.final":
    case "tool.preparing":
    case "tool.progress":
    case "tool.intent":
    case "tool.result":
      return true;
    default:
      return null;
  }
}

type Action =
  | { t: "dismiss_prediction" }
  | { t: "dismiss_shared_update" }
  | {
      t: "send_user";
      text: string;
      clientId: string;
      rollbackable?: boolean;
      attachments?: ImageAttachment[];
    }
  | { t: "start_skill"; skill: SkillOrigin; args?: string; clientId: string }
  | { t: "incoming"; event: IncomingEvent }
  | { t: "set_busy"; busy: boolean }
  | { t: "rpc_exit"; code: number | null }
  | { t: "rpc_not_sent"; clientId: string }
  | { t: "clear" }
  | { t: "resolve_confirm"; id: number }
  | { t: "resolve_path_access"; id: number }
  | { t: "resolve_choice"; id: number }
  | { t: "resolve_plan"; id: number; verdict: PlanVerdict }
  | { t: "resolve_checkpoint"; id: number; verdict: CheckpointVerdict }
  | { t: "resolve_revision"; id: number; verdict: RevisionVerdict }
  | { t: "dismiss_plan" }
  | { t: "dismiss_error"; id: string }
  | { t: "begin_error_retry"; id: string; turn: number }
  | { t: "mention_results"; results: MentionResults }
  | { t: "mention_preview"; preview: MentionPreviewState }
  | { t: "enqueue_send"; text: string; payload?: ComposerSendPayload }
  | { t: "dequeue_send"; index: number }
  | { t: "prioritize_queued_send"; index: number }
  | { t: "shift_queued_send" }
  | { t: "restore_queued_sends"; queue: State["queuedSends"] }
  | { t: "begin_session_load"; requestId: string }
  | { t: "begin_history_page"; requestId: string }
  | { t: "history_page_failed"; requestId: string; error: string }
  | { t: "begin_turn_load"; turn: number; requestId: string }
  | { t: "cancel_turn_load"; turn: number; requestId: string }
  | { t: "expand_turn"; turn: number }
  | { t: "clear_session_action_result"; requestId: string }
  | { t: "side_chat_sent"; id: string; question: string }
  | { t: "settings_patch"; patch: SettingsPatch }
  | { t: "push_status"; text: string; activity?: "compaction" };

function sanitizeSettingsPatch(patch: SettingsPatch): Partial<Settings> {
  const {
    metasoApiKey: _metaso,
    baiduApiKey: _baidu,
    tavilyApiKey: _tavily,
    perplexityApiKey: _perplexity,
    exaApiKey: _exa,
    ollamaApiKey: _ollama,
    apiKey: _providerApiKey,
    expectedProviderVersion: _expectedProviderVersion,
    webSearchEndpoint,
    ...rest
  } = patch;
  const sanitized: Partial<Settings> = { ...rest };
  if (webSearchEndpoint !== undefined) {
    sanitized.webSearchEndpoint = webSearchEndpoint ?? undefined;
  }
  return sanitized;
}

function fallbackSkillDesc(skill: SkillInfo): string {
  const scope =
    skill.scope === "builtin"
      ? t("app.skill.scope.builtin")
      : skill.scope === "global"
        ? t("app.skill.scope.global")
        : t("app.skill.scope.project");
  const runAs =
    skill.runAs === "subagent" ? t("app.skill.runAs.subagent") : t("app.skill.runAs.inline");
  return t("app.skill.generic", { scope, runAs });
}

function isCommandEchoClientId(clientId: string): boolean {
  return /^(slash|btw|skill)-/.test(clientId);
}

function isRollbackableUserMessage(
  message: ChatMessage,
): message is Extract<ChatMessage, { kind: "user" }> {
  return (
    message.kind === "user" &&
    message.rollbackable !== false &&
    !isCommandEchoClientId(message.clientId)
  );
}

function isConversationTurnMessage(message: ChatMessage): boolean {
  return isRollbackableUserMessage(message) || (message.kind === "assistant" && !message.pending);
}

function latestConversationTurn(messages: ChatMessage[]): number {
  const lastTurn = messages.reduce((max, m) => {
    if (isRollbackableUserMessage(m) || m.kind === "assistant") return Math.max(max, m.turn);
    return max;
  }, 0);
  return lastTurn;
}

function nextMessageTurn(messages: ChatMessage[]): number {
  return latestConversationTurn(messages) + 1;
}

const fallbackMessageKeys = new WeakMap<object, string>();
let fallbackMessageSequence = 0;
function fallbackMessageKey(message: object): string {
  let key = fallbackMessageKeys.get(message);
  if (!key) {
    key = `local-${++fallbackMessageSequence}`;
    fallbackMessageKeys.set(message, key);
  }
  return key;
}

type MessageEdit = { scope: string; key: string; draft: MessageDraft };

export function chatMessageKey(message: ChatMessage | undefined, index: number): string {
  if (!message) return `missing-${index}`;
  switch (message.kind) {
    case "user":
      return message.turnId ? `user-turn-${message.turnId}` : `user-${message.messageId ?? message.clientId ?? message.turn}`;
    case "assistant":
      return message.turnId ? `assistant-turn-${message.turnId}` : `assistant-${message.messageId ?? fallbackMessageKey(message)}`;
    case "workflow":
      return `workflow-${message.run.id}`;
    case "subagent":
      return `subagent-${message.run.runId}`;
    case "warning":
      return `warning-${message.id}`;
    case "error":
      return `error-${message.id}`;
    case "status":
      return `status-${message.id ?? fallbackMessageKey(message)}`;
  }
}

export function canRollbackMessage(messages: ChatMessage[], index: number, busy: boolean): boolean {
  if (busy || index < 0 || index >= messages.length - 1) return false;
  const message = messages[index];
  if (!message || (message.kind !== "user" && message.kind !== "assistant")) return false;
  if (message.kind === "user" && !isRollbackableUserMessage(message)) return false;
  if (message.kind === "assistant" && message.pending) return false;
  if (message.rollbackRef === null) return false;
  if (message.historyOmission) return false;
  return messages.slice(index + 1).some(isConversationTurnMessage);
}

export function canRetryErrorMessage(
  messages: ChatMessage[],
  index: number,
  busy: boolean,
): boolean {
  if (busy || index < 0 || index >= messages.length) return false;
  const message = messages[index];
  if (message?.kind !== "error" || message.retryable !== true || message.turn === undefined) {
    return false;
  }
  return !messages
    .slice(index + 1)
    .some((later) => later.kind === "user" || later.kind === "assistant" || later.kind === "error");
}

export function rollbackTargetForMessage(
  messages: ChatMessage[],
  index: number,
): { turn: number; role: "user" | "assistant" } | null {
  const message = messages[index];
  if (!message || (message.kind !== "user" && message.kind !== "assistant")) return null;
  if (message.kind === "user" && !isRollbackableUserMessage(message)) return null;
  if (message.kind === "assistant" && message.pending) return null;
  if (message.historyOmission) return null;
  if (message.rollbackRef !== undefined) return message.rollbackRef;

  let turn = 0;
  for (let i = 0; i <= index; i++) {
    const current = messages[i];
    if (current && isRollbackableUserMessage(current)) turn += 1;
  }
  if (message.kind === "assistant" && turn === 0) return null;
  if (message.kind === "user" && turn < 1) return null;
  return { turn, role: message.kind };
}

let _errSeq = 0;
function nextErrorId(): string {
  _errSeq += 1;
  return `err-${Date.now().toString(36)}-${_errSeq}`;
}

function upsertWorkflowRunMessage(messages: ChatMessage[], run: WorkflowRun): ChatMessage[] {
  const index = messages.findIndex(
    (message) => message.kind === "workflow" && message.run.id === run.id,
  );
  if (index < 0) return [...messages, { kind: "workflow", run }];
  const next = [...messages];
  next[index] = { kind: "workflow", run };
  return next;
}

function upsertSubagentRunMessage(messages: ChatMessage[], run: SubagentRunInfo): ChatMessage[] {
  const index = messages.findIndex(
    (message) => message.kind === "subagent" && message.run.runId === run.runId,
  );
  if (index < 0) return [...messages, { kind: "subagent", run }];
  const next = [...messages];
  next[index] = { kind: "subagent", run };
  return next;
}

export function reduce(state: State, action: Action): State {
  const next = reduceRaw(state, action);
  const snapshotEvent = action.t === "incoming" && action.event.type === "$session_loaded" ? action.event : undefined;
  const ownCompletionResync = snapshotEvent?.snapshot?.reason === "resync" &&
    snapshotEvent.snapshot.sessionId === state.currentSessionId && snapshotEvent.snapshot.bindingId === state.bindingId &&
    snapshotEvent.snapshot.historyVersion !== undefined && snapshotEvent.snapshot.historyVersion === state.sharedSessionUpdate?.historyVersion &&
    state.sharedSessionUpdate.sourceViewId === state.conversationViewId &&
    snapshotEvent.messages.some((row) => row.kind === "assistant" && row.turnId === state.sharedSessionUpdate?.sourceTurnId && row.conversationViewId === state.conversationViewId);
  if (next.promptPrediction && (next.busy || !next.ready ||
    next.currentSessionId !== state.currentSessionId || next.bindingId !== state.bindingId ||
    next.settings?.model !== state.settings?.model || next.settings?.providerVersion !== state.settings?.providerVersion ||
    next.settings?.promptPredictionsEnabled === false || action.t === "begin_session_load" ||
    (action.t === "incoming" && (["$compact_result", "$session_empty"].includes(action.event.type) ||
      (action.event.type === "$session_loaded" && !ownCompletionResync))))) {
    return { ...next, promptPrediction: undefined };
  }
  return next;
}

function reduceRaw(state: State, action: Action): State {
  switch (action.t) {
    case "dismiss_prediction":
      return { ...state, promptPrediction: undefined };
    case "dismiss_shared_update":
      return { ...state, sharedSessionUpdate: undefined };
    case "send_user": {
      const rollbackable = action.rollbackable !== false;
      const turn = rollbackable
        ? nextMessageTurn(state.messages)
        : Math.max(1, latestConversationTurn(state.messages));
      return {
        ...state,
        busy: true,
        activeTurnId: undefined,
        messages: [
          ...state.messages,
          {
            kind: "user",
            text: action.text,
            ...(action.attachments?.length ? { attachments: action.attachments } : {}),
            clientId: action.clientId,
            messageId: action.clientId,
            turn,
            conversationViewId: state.conversationViewId,
            ...(rollbackable ? {} : { rollbackable: false }),
          },
        ],
      };
    }
    case "start_skill": {
      const argsLine = action.args ? ` ${action.args}` : "";
      return {
        ...state,
        busy: true,
        activeSkill: action.skill,
        messages: [
          ...state.messages,
          {
            kind: "user",
            text: `/${action.skill.name}${argsLine}`,
            clientId: action.clientId,
            messageId: action.clientId,
            turn: Math.max(1, latestConversationTurn(state.messages)),
            rollbackable: false,
            skill: action.skill,
          },
        ],
      };
    }
    case "rpc_exit":
      return {
        ...state,
        providerConnectionLost: true,
        providerTestResult: null,
        providerTestResults: {},
        settingsSaveResult: null,
        settingsSaveResults: {},
        ready: false,
        history: state.history ? { ...state.history, pending: undefined } : undefined,
        busy: false,
        transientStatus: null,
        activeSkill: null,
        queuedSends: [],
        sideChats: [],
        pendingConfirms: [],
        pendingPathAccess: [],
        pendingChoices: [],
        pendingPlans: [],
        pendingCheckpoints: [],
        pendingRevisions: [],
        messages: [
          ...settleOpenToolCards(state.messages, true),
          {
            kind: "error",
            message: `jupiter exited (code ${action.code ?? "?"})`,
            id: nextErrorId(),
          },
        ],
      };
    case "rpc_not_sent":
      return {
        ...state,
        busy: false,
        transientStatus: null,
        activeSkill: null,
        messages: state.messages.filter(
          (message) => !(message.kind === "user" && message.clientId === action.clientId),
        ),
      };
    case "incoming":
      return applyIncoming(state, action.event);
    case "set_busy":
      if (state.busy === action.busy) return state;
      return {
        ...state,
        busy: action.busy,
        transientStatus: action.busy ? state.transientStatus : null,
        activeSkill: action.busy ? state.activeSkill : null,
      };
    case "settings_patch":
      return state.settings
        ? {
            ...state,
            settings: {
              ...state.settings,
              ...sanitizeSettingsPatch(action.patch),
            },
          }
        : state;
    case "clear":
      return {
        ...state,
        busy: false,
        transientStatus: null,
        currentSession: undefined,
        currentSessionId: undefined,
        conversationViewId: undefined,
        defaultConversationViewId: undefined,
        sessionTitle: undefined,
        activeTurnId: undefined,
        historyVersion: undefined,
        notifiedHistoryVersion: undefined,
        sharedSessionUpdate: undefined,
        bindingId: state.bindingId + 1,
        pendingLoadRequestId: undefined,
        history: undefined,
        pendingTurnLoads: {},
        expandedTurns: [],
        messages: [],
        pendingConfirms: [],
        pendingPathAccess: [],
        pendingChoices: [],
        pendingPlans: [],
        pendingCheckpoints: [],
        pendingRevisions: [],
        activePlan: null,
        usage: zeroUsage(),
        sessionFiles: [],
        subagents: [],
        activeSkill: null,
        queuedSends: [],
        sideChats: [],
        librarySources: [],
        storageScan: null,
        sourceSearchResults: null,
        sourceIngestResult: null,
        providerTestResult: null,
        providerTestResults: {},
        retryNonce: 0,
      };
    case "resolve_confirm":
      return {
        ...state,
        pendingConfirms: state.pendingConfirms.filter((c) => c.id !== action.id),
      };
    case "resolve_path_access":
      return {
        ...state,
        pendingPathAccess: state.pendingPathAccess.filter((p) => p.id !== action.id),
      };
    case "resolve_choice":
      return {
        ...state,
        pendingChoices: state.pendingChoices.filter((c) => c.id !== action.id),
      };
    case "resolve_plan": {
      const removed = state.pendingPlans.find((p) => p.id === action.id);
      let activePlan = state.activePlan;
      if (removed && action.verdict.type === "approve") {
        const pendingSteps = (removed as PendingPlan & { steps?: PlanStep[] }).steps;
        activePlan = {
          plan: removed.plan,
          summary: removed.summary,
          steps: pendingSteps ?? [],
          completedStepIds: [],
          stepResults: {},
        };
      }
      return {
        ...state,
        pendingPlans: state.pendingPlans.filter((p) => p.id !== action.id),
        activePlan,
      };
    }
    case "resolve_checkpoint":
      return {
        ...state,
        pendingCheckpoints: state.pendingCheckpoints.filter((c) => c.id !== action.id),
      };
    case "resolve_revision": {
      const removed = state.pendingRevisions.find((r) => r.id === action.id);
      let activePlan = state.activePlan;
      if (removed && action.verdict.type === "accepted" && activePlan) {
        const doneIds = new Set(activePlan.completedStepIds);
        const keptDone = activePlan.steps.filter((s) => doneIds.has(s.id));
        activePlan = {
          ...activePlan,
          steps: [...keptDone, ...removed.remainingSteps],
        };
      }
      return {
        ...state,
        pendingRevisions: state.pendingRevisions.filter((r) => r.id !== action.id),
        activePlan,
      };
    }
    case "dismiss_plan":
      return { ...state, activePlan: null };
    case "dismiss_error":
      return {
        ...state,
        messages: state.messages.filter((m) => !(m.kind === "error" && m.id === action.id)),
      };
    case "begin_error_retry": {
      const target = state.messages.find(
        (message) =>
          message.kind === "error" &&
          message.id === action.id &&
          message.turn === action.turn &&
          message.retryable === true,
      );
      if (state.busy || !target) return state;
      return {
        ...state,
        busy: true,
        transientStatus: null,
        messages: [
          ...state.messages.filter(
            (message) => !(message.kind === "error" && message.id === action.id),
          ),
          {
            kind: "assistant",
            turn: action.turn,
            messageId: `a-retry-${action.turn}-${action.id}`,
            segments: [],
            pending: true,
          },
        ],
      };
    }
    case "mention_results":
      return { ...state, mentionResults: action.results };
    case "mention_preview":
      return { ...state, mentionPreview: action.preview };
    case "enqueue_send":
      return {
        ...state,
        queuedSends: [
          ...state.queuedSends,
          action.payload ? { text: action.text, payload: action.payload } : action.text,
        ],
      };
    case "dequeue_send":
      return {
        ...state,
        queuedSends: state.queuedSends.filter((_, i) => i !== action.index),
      };
    case "prioritize_queued_send": {
      const picked = state.queuedSends[action.index];
      if (!picked || action.index <= 0) return state;
      return {
        ...state,
        queuedSends: [picked, ...state.queuedSends.filter((_, i) => i !== action.index)],
      };
    }
    case "shift_queued_send":
      return { ...state, queuedSends: state.queuedSends.slice(1) };
    case "restore_queued_sends":
      return { ...state, queuedSends: action.queue };
    case "begin_session_load":
      return { ...state, pendingLoadRequestId: action.requestId, history: state.history ? { ...state.history, pending: undefined } : undefined };
    case "begin_history_page":
      if (!state.history?.hasMore || !state.history.beforeCursor || state.history.pending || state.pendingLoadRequestId) return state;
      return { ...state, history: { ...state.history, error: undefined, pending: {
        requestId: action.requestId, cursor: state.history.beforeCursor, generation: state.history.generation,
      } } };
    case "history_page_failed":
      if (state.history?.pending?.requestId !== action.requestId) return state;
      return { ...state, history: { ...state.history, pending: undefined, error: action.error } };
    case "expand_turn":
      return { ...state, expandedTurns: [...new Set([...state.expandedTurns, action.turn])] };
    case "begin_turn_load":
      return {
        ...state,
        pendingTurnLoads: { ...state.pendingTurnLoads, [action.turn]: action.requestId },
      };
    case "cancel_turn_load": {
      if (state.pendingTurnLoads[action.turn] !== action.requestId) return state;
      const pendingTurnLoads = { ...state.pendingTurnLoads };
      delete pendingTurnLoads[action.turn];
      return { ...state, pendingTurnLoads };
    }
    case "clear_session_action_result":
      return state.sessionActionResult?.requestId === action.requestId
        ? { ...state, sessionActionResult: null }
        : state;
    case "side_chat_sent":
      return {
        ...state,
        sideChats: [
          ...state.sideChats,
          { id: action.id, question: action.question, status: "pending" },
        ],
      };
    case "push_status":
      return {
        ...state,
        messages: [
          ...state.messages,
          {
            kind: "status",
            text: action.text,
            ...(action.activity === "compaction"
              ? { activity: "compaction" as const, pending: true, id: nextErrorId() }
              : {}),
          },
        ],
      };
  }
}

const READING_TOOLS = new Set(["read_file"]);
const MODIFYING_TOOLS = new Set(["edit_file", "write_file"]);

type FileStat = { filename: string; added: number; removed: number };
type FileStats = {
  entries: FileStat[];
  totalAdded: number;
  totalRemoved: number;
};

function countFileStats(segments: AssistantSegment[]): FileStats | null {
  const entries: FileStat[] = [];
  for (const s of segments) {
    if (s.kind !== "tool" || !s.result || s.ok === false) continue;
    if (s.name === "edit_file" || s.name === "multi_edit") {
      for (const f of parseEditResult(s.result)) {
        let added = 0;
        let removed = 0;
        for (const ln of f.lines) {
          if (ln.t === "add") added++;
          else if (ln.t === "rm") removed++;
        }
        entries.push({ filename: f.filename, added, removed });
      }
    } else if (s.name === "write_file") {
      let lines = 0;
      try {
        const parsed = JSON.parse(s.args);
        if (typeof parsed.content === "string") {
          lines = parsed.content.split("\n").length;
        }
      } catch {
        /* args unparseable */
      }
      let filename = "";
      try {
        filename = JSON.parse(s.args)?.path ?? "";
      } catch {
        /* ignore */
      }
      entries.push({ filename, added: lines, removed: 0 });
    }
  }
  if (entries.length === 0) return null;
  const totalAdded = entries.reduce((s, e) => s + e.added, 0);
  const totalRemoved = entries.reduce((s, e) => s + e.removed, 0);
  return { entries, totalAdded, totalRemoved };
}

function DiffStats({ stats }: { stats: FileStats }) {
  const [open, setOpen] = useState(false);
  const total = stats.entries.length;
  return (
    <div className="diff-stats">
      <button type="button" className="diff-stats-head" onClick={() => setOpen((v) => !v)}>
        <span className="ico">
          <I.diff size={11} />
        </span>
        <span>
          {total} {total === 1 ? "file" : "files"} changed · +{stats.totalAdded} / −
          {stats.totalRemoved} {stats.totalRemoved === 1 ? "line" : "lines"}
        </span>
        <span className="chev">{open ? <I.chev size={10} /> : <I.chevR size={10} />}</span>
      </button>
      {open ? (
        <div className="diff-stats-body">
          {stats.entries.map((e) => (
            <div key={e.filename} className="diff-stats-row">
              <span className="fn">{e.filename}</span>
              <span className="counts">
                <span className="add">+{e.added}</span>
                {e.removed > 0 ? <span className="rm"> / −{e.removed}</span> : null}
              </span>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function extractToolFiles(name: string, args: string): SessionFile[] {
  try {
    const parsed = JSON.parse(args) as { path?: unknown; edits?: unknown };
    if (READING_TOOLS.has(name) && typeof parsed?.path === "string") {
      return [{ path: parsed.path, status: "c" }];
    }
    if (MODIFYING_TOOLS.has(name) && typeof parsed?.path === "string") {
      return [{ path: parsed.path, status: "m" }];
    }
    if (name === "multi_edit" && Array.isArray(parsed?.edits)) {
      const out: SessionFile[] = [];
      const seen = new Set<string>();
      for (const e of parsed.edits as Array<{ path?: unknown }>) {
        if (typeof e?.path === "string" && !seen.has(e.path)) {
          seen.add(e.path);
          out.push({ path: e.path, status: "m" });
        }
      }
      return out;
    }
  } catch {
    // malformed args — skip; tool will error on the real side anyway
  }
  return [];
}

function mergeSessionFiles(existing: SessionFile[], adds: SessionFile[]): SessionFile[] {
  if (adds.length === 0) return existing;
  const next = [...existing];
  const indexByPath = new Map<string, number>();
  next.forEach((f, i) => indexByPath.set(f.path, i));
  let changed = false;
  for (const add of adds) {
    const idx = indexByPath.get(add.path);
    if (idx === undefined) {
      indexByPath.set(add.path, next.length);
      next.push(add);
      changed = true;
      continue;
    }
    const prev = next[idx];
    if (!prev || prev.status === "m") continue; // never downgrade m → c
    if (prev.status === add.status) continue;
    next[idx] = add;
    changed = true;
  }
  return changed ? next : existing;
}

function zeroUsage(): UsageStats {
  return {
    totalCostUsd: 0,
    totalPromptTokens: 0,
    totalCompletionTokens: 0,
    cacheHitTokens: 0,
    cacheMissTokens: 0,
    lastCallCacheHit: null,
    lastCallCacheMiss: null,
    reservedTokens: 0,
    liveLogTokens: 0,
    contextDiagnostics: null,
  };
}

function appendTextSegment(
  segments: AssistantSegment[],
  kind: "text" | "reasoning",
  text: string,
): AssistantSegment[] {
  const last = segments[segments.length - 1];
  if (last && last.kind === kind) {
    return [...segments.slice(0, -1), { ...last, text: last.text + text }];
  }
  return [...segments, { kind, text }];
}

function mergeFinalTextSegment(segments: AssistantSegment[], text: string): AssistantSegment[] {
  if (!text) return segments;
  let lastToolIndex = -1;
  for (let i = segments.length - 1; i >= 0; i--) {
    if (segments[i]?.kind === "tool" || segments[i]?.kind === "compaction") {
      lastToolIndex = i;
      break;
    }
  }
  for (let i = segments.length - 1; i > lastToolIndex; i--) {
    const segment = segments[i];
    if (segment?.kind !== "text") continue;
    if (segment.text === text) return segments;
    const next = [...segments];
    next[i] = { ...segment, text };
    return next;
  }
  return [...segments, { kind: "text", text }];
}

function mergeFinalReasoningSegment(
  segments: AssistantSegment[],
  text?: string,
): AssistantSegment[] {
  if (!text) return segments;
  let lastToolIndex = -1;
  for (let i = segments.length - 1; i >= 0; i--) {
    if (segments[i]?.kind === "tool" || segments[i]?.kind === "compaction") {
      lastToolIndex = i;
      break;
    }
  }
  for (let i = lastToolIndex + 1; i < segments.length; i++) {
    const segment = segments[i];
    if (segment?.kind !== "reasoning") continue;
    if (segment.text === text) return segments;
    const next = [...segments];
    next[i] = { ...segment, text };
    return next;
  }
  let insertAt = segments.length;
  for (let i = lastToolIndex + 1; i < segments.length; i++) {
    if (segments[i]?.kind === "text") {
      insertAt = i;
      break;
    }
  }
  return [...segments.slice(0, insertAt), { kind: "reasoning", text }, ...segments.slice(insertAt)];
}

function mergeFinalSegments(
  segments: AssistantSegment[],
  ev: { content: string; reasoningContent?: string },
): AssistantSegment[] {
  const withReasoning = mergeFinalReasoningSegment(segments, ev.reasoningContent);
  return mergeFinalTextSegment(withReasoning, ev.content);
}

function isAbortSyntheticFinal(ev: { content?: string; forcedSummary?: boolean }): boolean {
  return (
    ev.forcedSummary === true && /^\[aborted by user \(Esc\) — /.test((ev.content ?? "").trim())
  );
}

function sessionFilesForMessages(messages: ChatMessage[]): SessionFile[] {
  let sessionFiles: SessionFile[] = [];
  for (const m of messages) {
    if (m.kind !== "assistant") continue;
    for (const s of m.segments) {
      if (s.kind !== "tool") continue;
      sessionFiles = mergeSessionFiles(sessionFiles, extractToolFiles(s.name, s.args));
    }
  }
  return sessionFiles;
}

function settleOpenToolCards(messages: ChatMessage[], disconnected = false): ChatMessage[] {
  return messages.map((message) => {
    if (message.kind !== "assistant" || !message.segments.some((segment) => segment.kind === "tool" && segment.result === undefined)) return message;
    return { ...message, pending: false, segments: message.segments.map((segment) => {
      if (segment.kind !== "tool" || segment.result !== undefined) return segment;
      const terminalState = disconnected ? (segment.phase === "preparing" ? "dropped" : "failed") : "cancelled";
      return { ...segment, result: t(disconnected ? (segment.phase === "preparing" ? "cards.dropped" : "cards.connectionLost") : "cards.cancelled"), ok: false, terminalState };
    }) };
  });
}

export function applyIncoming(state: State, ev: IncomingEvent): State {
  const next = applyIncomingRaw(state, ev);
  if (ev.type !== "$turn_complete") return next;
  const messages = settleOpenToolCards(next.messages);
  return { ...next, messages: retainRecentTranscript(messages, new Set(next.expandedTurns)) };
}

type SessionSnapshotEvent = Extract<
  IncomingEvent,
  { type: "$session_loaded" | "$session_reconciled" }
>;

function loadedMessagesToChat(messages: LoadedMessage[], sessionId: string): ChatMessage[] {
  return messages.map((message) => {
    if (message.kind === "user") {
      return {
        kind: "user" as const,
        text: message.text,
        ...(message.attachments?.length ? { attachments: message.attachments } : {}),
        clientId: message.clientId ?? `loaded:${sessionId}:${message.messageId}`,
        messageId: message.messageId,
        turn: message.turn,
        turnId: message.turnId,
        conversationViewId: message.conversationViewId,
        displayTruncated: message.displayTruncated,
        ...(message.rollbackRef !== undefined ? { rollbackRef: message.rollbackRef } : {}),
        ...(message.historyOmission ? { historyOmission: message.historyOmission } : {}),
      };
    }
    const segments: AssistantSegment[] = message.segments.map((segment) => {
      if (segment.kind === "tool") {
        return {
          kind: "tool",
          callId: segment.callId,
          name: segment.name,
          args: segment.args,
          startedAt: 0,
          result: segment.result,
          attachments: segment.attachments,
          ok: segment.ok,
          durationMs: 0,
        };
      }
      return segment;
    });
    return {
      kind: "assistant" as const,
      turn: message.turn,
      turnId: message.turnId,
      conversationViewId: message.conversationViewId,
      messageId: message.messageId,
      segments,
      pending: false,
      displayTruncated: message.displayTruncated,
      ...(message.rollbackRef !== undefined ? { rollbackRef: message.rollbackRef } : {}),
      ...(message.historyOmission ? { historyOmission: message.historyOmission } : {}),
    };
  });
}

function applySessionSnapshot(
  state: State,
  ev: SessionSnapshotEvent,
  opts: { resetUi: boolean },
): State {
  const snapshot = ev.snapshot ?? {
    sessionId: `legacy:${ev.name}`,
    bindingId:
      state.currentSession && state.currentSession !== ev.name
        ? state.bindingId + 1
        : state.bindingId,
    reason: opts.resetUi ? ("load" as const) : ("resync" as const),
    payloadBytes: 0,
    truncated: false,
  };
  if (
    snapshot.requestId &&
    state.pendingLoadRequestId &&
    snapshot.requestId !== state.pendingLoadRequestId
  ) {
    return state;
  }
  if (snapshot.bindingId < state.bindingId) return state;
  if (state.pendingLoadRequestId && snapshot.reason === "resync") return state;
  const sameSession = state.currentSessionId === snapshot.sessionId;
  const minimumHistoryVersion = Math.max(state.historyVersion ?? -1, state.notifiedHistoryVersion ?? -1, state.sharedSessionUpdate?.historyVersion ?? -1);
  if (sameSession && snapshot.historyVersion !== undefined && snapshot.historyVersion < minimumHistoryVersion) return state;
  const conversationViewId = snapshot.conversationViewId ?? (sameSession ? state.conversationViewId : undefined) ?? "default";
  const sharedIdentity = {
    conversationViewId,
    defaultConversationViewId: snapshot.defaultConversationViewId ?? (sameSession ? state.defaultConversationViewId : undefined) ??
      (snapshot.conversationViewId === undefined && conversationViewId === "default" ? "default" : undefined),
    sessionTitle: snapshot.sessionTitle ?? (sameSession ? state.sessionTitle : undefined),
    historyVersion: snapshot.historyVersion ?? (sameSession ? state.historyVersion : undefined),
    notifiedHistoryVersion: sameSession ? state.notifiedHistoryVersion : undefined,
    sharedSessionUpdate: sameSession ? state.sharedSessionUpdate : undefined,
  };
  if (sameSession && ev.history && state.history?.retiredGenerations?.includes(ev.history.generation)) return state;
  const sameHistory = sameSession && !!ev.history && state.history?.generation === ev.history.generation;
  const rewritten = sameSession && !!ev.history && !!state.history && !sameHistory;
  const preserveRewrittenLive = rewritten && snapshot.bindingId === state.bindingId && state.busy && ev.busy !== false;
  const sessionName = ev.name;
  const loaded = loadedMessagesToChat(ev.messages, snapshot.sessionId);
  const keepCurrent = (sameSession || (!state.currentSessionId && state.currentSession === ev.name)) && !rewritten && shouldKeepCurrentMessagesForReconcile(state.messages, loaded);
  const merged = sameHistory ? mergeHistoryMessages(state.messages, loaded, chatMessageKey, keepCurrent, state.busy ? liveTurnIdentity(state, {}) : undefined) : undefined;
  const rewrittenMessages = preserveRewrittenLive ? replaceHistoryKeepingLiveTail(state.messages, loaded, chatMessageKey, liveTurnIdentity(state, {})) : undefined;
  const history: HistoryPageState | undefined = ev.history
    ? sameHistory
      ? { ...state.history!, totalTurns: Math.max(state.history!.totalTurns, ev.history.totalTurns),
          sourceSize: Math.max(state.history!.sourceSize, ev.history.sourceSize),
          firstItemIndex: state.history!.firstItemIndex - (merged?.prepended ?? 0),
          pending: snapshot.bindingId === state.bindingId ? state.history!.pending : undefined }
      : { ...historyPageState(ev.history), ...(preserveRewrittenLive && rewrittenMessages ? {
          viewId: state.history!.viewId ?? state.history!.generation,
          firstItemIndex: retainedHistoryTailIndex(state.messages, rewrittenMessages, state.history!.firstItemIndex, chatMessageKey),
        } : {}), retiredGenerations: rewritten
          ? [...(state.history?.retiredGenerations ?? []), state.history!.generation] : [] }
    : undefined;
  const usage = {
    ...zeroUsage(),
    totalCostUsd: ev.carryover.totalCostUsd,
    totalPromptTokens: ev.carryover.cacheHitTokens + ev.carryover.cacheMissTokens,
    totalCompletionTokens: ev.carryover.totalCompletionTokens ?? 0,
    cacheHitTokens: ev.carryover.cacheHitTokens,
    cacheMissTokens: ev.carryover.cacheMissTokens,
    lastCallCacheHit: state.usage.lastCallCacheHit,
    lastCallCacheMiss: state.usage.lastCallCacheMiss,
    reservedTokens: state.usage.reservedTokens,
    liveLogTokens: state.usage.liveLogTokens,
    contextDiagnostics: state.usage.contextDiagnostics,
  };
  if (!opts.resetUi) {
    const nextMessages = rewrittenMessages ?? merged?.messages ?? (keepCurrent
      ? state.messages
      : loaded);
    const sessionFiles = sessionFilesForMessages(nextMessages);
    return {
      ...state,
      ...sharedIdentity,
      ready: ev.runtimeReady ?? state.ready,
      busy: ev.busy ?? state.busy,
      history,
      pendingTurnLoads: rewritten || snapshot.bindingId !== state.bindingId ? {} : state.pendingTurnLoads,
      expandedTurns: rewritten ? [] : state.expandedTurns,
      currentSession: sessionName,
      currentSessionId: snapshot.sessionId,
      bindingId: snapshot.bindingId,
      pendingLoadRequestId: undefined,
      messages: nextMessages,
      usage,
      sessionFiles: ev.sessionFiles ?? sessionFiles,
      transientStatus: state.busy ? state.transientStatus : null,
    };
  }
  const keepLiveMessages =
    preserveRewrittenLive || (Boolean(ev.busy) && keepCurrent);
  const nextMessages = rewrittenMessages ?? merged?.messages ?? (keepLiveMessages ? state.messages : loaded);
  return {
    ...state,
    ...sharedIdentity,
    ready: ev.runtimeReady ?? state.ready,
    history,
    busy: ev.busy ?? false,
    transientStatus: keepLiveMessages ? state.transientStatus : null,
    currentSession: sessionName,
    currentSessionId: snapshot.sessionId,
    bindingId: snapshot.bindingId,
    pendingLoadRequestId: undefined,
    pendingTurnLoads: {},
    expandedTurns: [],
    messages: nextMessages,
    pendingConfirms: keepLiveMessages ? state.pendingConfirms : [],
    pendingPathAccess: keepLiveMessages ? state.pendingPathAccess : [],
    pendingChoices: keepLiveMessages ? state.pendingChoices : [],
    pendingPlans: keepLiveMessages ? state.pendingPlans : [],
    pendingCheckpoints: keepLiveMessages ? state.pendingCheckpoints : [],
    pendingRevisions: keepLiveMessages ? state.pendingRevisions : [],
    activePlan: keepLiveMessages ? state.activePlan : null,
    usage,
    sessionFiles: ev.sessionFiles ?? sessionFilesForMessages(nextMessages),
    subagents: keepLiveMessages ? state.subagents : [],
    activeSkill: ev.busy ? state.activeSkill : null,
    queuedSends:
      keepLiveMessages || state.currentSessionId === snapshot.sessionId ? state.queuedSends : [],
    sideChats: keepLiveMessages ? state.sideChats : [],
    retryNonce: keepLiveMessages ? state.retryNonce : 0,
  };
}

function assistantTextLengthForTurn(messages: ChatMessage[], turn: number): number {
  const assistant = [...messages].reverse().find((m) => m.kind === "assistant" && m.turn === turn);
  if (!assistant || assistant.kind !== "assistant") return 0;
  return assistant.segments.reduce((sum, segment) => {
    if (segment.kind === "text" || segment.kind === "reasoning") return sum + segment.text.length;
    if (segment.kind === "tool")
      return sum + segment.args.length + (segment.result ? segment.result.length : 0);
    return sum;
  }, 0);
}

function latestAssistantTurn(messages: ChatMessage[]): number {
  return messages.reduce((max, m) => (m.kind === "assistant" ? Math.max(max, m.turn) : max), 0);
}

function latestPendingAssistantTurn(messages: ChatMessage[]): number {
  return messages.reduce(
    (max, m) => (m.kind === "assistant" && m.pending ? Math.max(max, m.turn) : max),
    0,
  );
}

function latestUserIndexForTurn(messages: ChatMessage[], turn: number): number {
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i];
    if (message?.kind === "user" && message.turn === turn) return i;
  }
  return -1;
}

function latestAssistantIndexForLiveTurn(messages: ChatMessage[], turn: number, identity?: { turnId?: string; conversationViewId?: string }): number {
  if (identity?.turnId) {
    for (let i = messages.length - 1; i >= 0; i--) {
      const message = messages[i];
      if (message.kind === "assistant" && message.turnId === identity.turnId) return i;
    }
    return -1;
  }
  const userIndex = latestUserIndexForTurn(messages, turn);
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i];
    if (message?.kind !== "assistant" || message.turn !== turn) continue;
    if (identity?.conversationViewId && message.conversationViewId && identity.conversationViewId !== message.conversationViewId) continue;
    if (userIndex >= 0 && i < userIndex) continue;
    return i;
  }
  return -1;
}

function liveTurnIdentity(state: State, event: { turnId?: string; conversationViewId?: string }) {
  const turnId = event.turnId ?? state.activeTurnId;
  const conversationViewId = event.conversationViewId ?? state.conversationViewId;
  const user = state.busy ? [...state.messages].reverse().find((row) => row.kind === "user" &&
    (turnId ? row.turnId === turnId : row.rollbackRef === undefined && row.messageId === row.clientId && !row.clientId.startsWith("loaded:")) &&
    (!conversationViewId || !row.conversationViewId || row.conversationViewId === conversationViewId)) : undefined;
  return { turnId, conversationViewId, clientId: user?.kind === "user" ? user.clientId : undefined };
}

function shouldKeepCurrentMessagesForReconcile(
  current: ChatMessage[],
  loaded: ChatMessage[],
): boolean {
  const currentTurn = latestConversationTurn(current);
  const loadedTurn = latestConversationTurn(loaded);
  if (loadedTurn < currentTurn) return true;

  const currentAssistantTurn = latestAssistantTurn(current);
  const loadedAssistantTurn = latestAssistantTurn(loaded);
  const pendingAssistantTurn = latestPendingAssistantTurn(current);
  if (pendingAssistantTurn > 0) {
    if (loadedAssistantTurn < pendingAssistantTurn) return true;
    return (
      assistantTextLengthForTurn(loaded, pendingAssistantTurn) <=
      assistantTextLengthForTurn(current, pendingAssistantTurn)
    );
  }
  if (loadedAssistantTurn < currentAssistantTurn) return true;
  return (
    currentAssistantTurn > 0 &&
    loadedAssistantTurn === currentAssistantTurn &&
    assistantTextLengthForTurn(loaded, currentAssistantTurn) <
      assistantTextLengthForTurn(current, currentAssistantTurn)
  );
}

export function shouldShowThinkingFooter(messages: ChatMessage[], busy: boolean): boolean {
  if (!busy) return false;
  const pendingAssistant = [...messages].reverse().find((m) => m.kind === "assistant" && m.pending);
  if (!pendingAssistant || pendingAssistant.kind !== "assistant") return true;
  return !pendingAssistant.segments.some((segment) => {
    if (segment.kind === "tool") return true;
    if (segment.kind === "text") return segment.text.trim().length > 0;
    return false;
  });
}

export function reduceSubagentRuns(
  prev: SubagentRunInfo[],
  ev: SubagentEvent,
  currentSession?: string,
): SubagentRunInfo[] {
  if (currentSession && ev.parentSession && ev.parentSession !== currentSession) {
    return prev;
  }

  const idx = prev.findIndex((run) => run.runId === ev.runId);
  const current = idx >= 0 ? prev[idx] : undefined;
  if (!current && ev.kind !== "start" && ev.kind !== "end") return prev;

  const base: SubagentRunInfo = current ?? {
    runId: ev.runId,
    parentSession: ev.parentSession,
    sessionName: ev.sessionName,
    task: ev.task,
    skillName: ev.skillName,
    model: ev.model,
    status: ev.kind === "end" ? (ev.error ? "failed" : "done") : "running",
    phase: "exploring",
    iter: 0,
    elapsedMs: 0,
    outputChars: 0,
    reasoningChars: 0,
    toolReadChars: 0,
  };

  const next: SubagentRunInfo = {
    ...base,
    parentSession: ev.parentSession ?? base.parentSession,
    sessionName: ev.sessionName ?? base.sessionName,
    task: ev.task || base.task,
    skillName: ev.skillName ?? base.skillName,
    model: ev.model ?? base.model,
    status:
      ev.kind === "end"
        ? ev.error
          ? "failed"
          : "done"
        : ev.kind === "start"
          ? "running"
          : base.status,
    phase: ev.phase ?? base.phase,
    iter: ev.iter ?? base.iter,
    elapsedMs: ev.elapsedMs ?? base.elapsedMs,
    summary: ev.summary ?? base.summary,
    error: ev.error ?? base.error,
    turns: ev.turns ?? base.turns,
    costUsd: ev.costUsd ?? base.costUsd,
    outputChars: ev.outputChars ?? base.outputChars,
    reasoningChars: ev.reasoningChars ?? base.reasoningChars,
    toolReadChars: ev.toolReadChars ?? base.toolReadChars,
  };

  const out = [...prev];
  if (idx >= 0) out[idx] = next;
  else out.push(next);
  return out;
}

function numericProgress(value: unknown): number | undefined {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : undefined;
}

function applyIncomingRaw(state: State, ev: IncomingEvent): State {
  switch (ev.type) {
    case "$scheduled_tasks":
      return { ...state, scheduledTasks: ev, scheduledTaskResults: Object.fromEntries([...Object.entries(state.scheduledTaskResults ?? {}), [ev.requestId, { requestId: ev.requestId, workspaceDir: ev.workspaceDir, error: ev.error }]].slice(-32)) };
    case "$tab_opened":
      return {
        ...state,
        ...(ev.sessionId ? { currentSessionId: ev.sessionId } : {}),
        ...(ev.conversationViewId ? { conversationViewId: ev.conversationViewId } : {}),
        ...(ev.sessionTitle ? { sessionTitle: ev.sessionTitle } : {}),
      };
    case "$shared_session_updated": {
      if (ev.sessionId !== state.currentSessionId || state.pendingLoadRequestId ||
        ev.historyVersion <= Math.max(state.historyVersion ?? -1, state.notifiedHistoryVersion ?? -1, state.sharedSessionUpdate?.historyVersion ?? -1)) return state;
      return { ...state, promptPrediction: undefined,
        notifiedHistoryVersion: ev.historyVersion,
        sharedSessionUpdate: { historyVersion: ev.historyVersion, sourceViewId: ev.sourceViewId, sourceTurnId: ev.sourceTurnId } };
    }
    case "$prompt_prediction_eligible":
      return state.promptPrediction?.completionId === ev.completionId ? state :
        { ...state, promptPrediction: { completionId: ev.completionId } };
    case "$prompt_prediction":
      return state.promptPrediction?.completionId === ev.completionId ?
        { ...state, promptPrediction: { completionId: ev.completionId, text: ev.text } } : state;
    case "user.message": {
      if (ev.clientId) {
        const existingIndex = state.messages.findIndex(
          (m) => m.kind === "user" && m.clientId === ev.clientId,
        );
        if (existingIndex >= 0) {
          const messages = [...state.messages];
          const existing = messages[existingIndex]!;
          if (existing.kind === "user") {
            const existingUser = { ...existing };
            delete existingUser.rollbackable;
            messages[existingIndex] = {
              ...existingUser,
              text: ev.text,
              ...(ev.attachments?.length ? { attachments: ev.attachments } : {}),
              turn: ev.turn > 0 ? ev.turn : existing.turn,
              turnId: ev.turnId ?? existing.turnId,
              conversationViewId: ev.conversationViewId ?? existing.conversationViewId ?? state.conversationViewId,
            };
          }
          return { ...state, busy: true, activeTurnId: ev.turnId, messages };
        }
      }
      return {
        ...state,
        busy: true,
        activeTurnId: ev.turnId,
        messages: [
          ...state.messages,
          {
            kind: "user",
            text: ev.text,
            ...(ev.attachments?.length ? { attachments: ev.attachments } : {}),
            clientId: ev.clientId ?? `remote-${ev.id}`,
            messageId: ev.clientId ?? `remote-${ev.id}`,
            turn: ev.turn > 0 ? ev.turn : nextMessageTurn(state.messages),
            turnId: ev.turnId,
            conversationViewId: ev.conversationViewId ?? state.conversationViewId,
          },
        ],
      };
    }
    case "$ready":
      return { ...state, ready: true, needsSetup: false };
    case "$needs_setup":
      return { ...state, needsSetup: true, ready: false };
    case "workflow_started":
    case "workflow_phase_changed":
    case "workflow_log":
    case "workflow_agent_started":
    case "workflow_agent_updated":
    case "workflow_agent_completed":
    case "workflow_token_usage":
    case "workflow_waiting_approval":
    case "workflow_completed":
    case "workflow_failed":
    case "workflow_canceled":
      return { ...state, messages: upsertWorkflowRunMessage(state.messages, ev.run) };
    case "$turn_complete":
      // Clear pause-gate-tied modals too. By the time the loop emits
      // $turn_complete, anything still in these arrays is orphaned — the
      // tool call that opened it has either resolved (so it's gone already)
      // or the turn was aborted (so the model isn't coming back for it).
      // Without this, an Esc/abort during plan approval leaves the plan
      // card rendered AFTER state.messages forever; the queued user input
      // that drains next then appears above the zombie card (#1456).
      return {
        ...state,
        messages: state.messages.filter((message) =>
          !(ev.unacceptedClientId && message.kind === "user" && message.clientId === ev.unacceptedClientId),
        ).map((message) =>
          message.kind === "assistant" &&
          message.segments.some((segment) => segment.kind === "compaction" && segment.pending)
            ? {
                ...message,
                segments: message.segments.map((segment) =>
                  segment.kind === "compaction" && segment.pending
                    ? { ...segment, pending: false, text: t("app.compact.noopUnknown") }
                    : segment,
                ),
              }
            : message,
        ),
        busy: false,
        transientStatus: null,
        activeSkill: null,
        pendingConfirms: [],
        pendingPathAccess: [],
        pendingChoices: [],
        pendingPlans: [],
        pendingCheckpoints: [],
        pendingRevisions: [],
      };
    case "$confirm_required":
      return {
        ...state,
        pendingConfirms: [
          ...state.pendingConfirms.filter((item) => item.id !== ev.id),
          { id: ev.id, kind: ev.kind, command: ev.command, prompt: ev.prompt! },
        ],
      };
    case "$path_access_required":
      return {
        ...state,
        pendingPathAccess: [
          ...state.pendingPathAccess.filter((item) => item.id !== ev.id),
          {
            id: ev.id,
            path: ev.path,
            intent: ev.intent,
            toolName: ev.toolName,
            sandboxRoot: ev.sandboxRoot,
            allowPrefix: ev.allowPrefix,
            prompt: ev.prompt!,
          },
        ],
      };
    case "$choice_required":
      return {
        ...state,
        pendingChoices: [
          ...state.pendingChoices.filter((item) => item.id !== ev.id),
          {
            id: ev.id,
            question: ev.question,
            options: ev.options,
            allowCustom: ev.allowCustom,
          },
        ],
      };
    case "$plan_required": {
      const steps = Array.isArray(ev.steps) ? (ev.steps as PlanStep[]) : undefined;
      return {
        ...state,
        pendingPlans: [
          ...state.pendingPlans.filter((item) => item.id !== ev.id),
          {
            id: ev.id,
            plan: ev.plan,
            summary: ev.summary,
            ...(steps ? { steps } : {}),
          },
        ],
      };
    }
    case "$checkpoint_required":
      return {
        ...state,
        pendingCheckpoints: [
          ...state.pendingCheckpoints.filter((item) => item.id !== ev.id),
          {
            id: ev.id,
            stepId: ev.stepId,
            title: ev.title,
            result: ev.result,
            notes: ev.notes,
            completed: ev.completed,
            total: ev.total,
          },
        ],
      };
    case "$revision_required":
      return {
        ...state,
        pendingRevisions: [
          ...state.pendingRevisions.filter((item) => item.id !== ev.id),
          {
            id: ev.id,
            reason: ev.reason,
            remainingSteps: ev.remainingSteps,
            summary: ev.summary,
          },
        ],
      };
    case "$step_completed": {
      if (!state.activePlan) return state;
      const stepIds = new Set(state.activePlan.completedStepIds);
      stepIds.add(ev.stepId);
      return {
        ...state,
        activePlan: {
          ...state.activePlan,
          completedStepIds: [...stepIds],
          stepResults: {
            ...state.activePlan.stepResults,
            [ev.stepId]: ev.result,
          },
        },
      };
    }
    case "$plan_cleared":
      return {
        ...state,
        activePlan: null,
        pendingCheckpoints: [],
        pendingRevisions: [],
      };
    case "$sessions":
      return { ...state, sessions: ev.items };
    case "$archived_sessions":
      return { ...state, archivedSessions: ev.items };
    case "$session_import_sources":
      return {
        ...state,
        externalImportSources: ev.apps,
        externalImportCandidates: ev.candidates ?? [],
      };
    case "$session_import_result":
      return {
        ...state,
        messages: [
          ...state.messages,
          {
            kind: "status",
            text: t("sidebarPanel.importResult", {
              imported: ev.imported,
              skipped: ev.skipped,
              failed: ev.failed,
            }),
          },
        ],
      };
    case "$mcp_specs":
      return {
        ...state,
        mcpSpecs: Array.isArray(ev.specs) ? ev.specs : [],
        mcpBridged: Boolean(ev.bridged),
      };
    case "$subagent_event": {
      const subagents = reduceSubagentRuns(state.subagents, ev, state.currentSession);
      const run = subagents.find((entry) => entry.runId === ev.runId);
      return {
        ...state,
        subagents,
        messages: run ? upsertSubagentRunMessage(state.messages, run) : state.messages,
      };
    }
    case "$skills":
      return { ...state, skills: ev.items, skillRoots: ev.roots ?? [] };
    case "$ctx_breakdown": {
      const next: UsageStats = {
        ...state.usage,
        reservedTokens: ev.reservedTokens,
      };
      if (typeof ev.logTokens === "number") {
        next.liveLogTokens = ev.logTokens;
      }
      if (
        typeof ev.systemTokens === "number" &&
        typeof ev.toolsTokens === "number" &&
        typeof ev.logTokens === "number" &&
        typeof ev.memoryTokens === "number" &&
        typeof ev.summaryTokens === "number" &&
        typeof ev.ctxMax === "number" &&
        typeof ev.toolsCount === "number" &&
        typeof ev.logMessages === "number"
      ) {
        next.contextDiagnostics = {
          images: ev.images,
          systemTokens: ev.systemTokens,
          toolsTokens: ev.toolsTokens,
          logTokens: ev.logTokens,
          inputTokens: ev.inputTokens ?? 0,
          memoryTokens: ev.memoryTokens,
          summaryTokens: ev.summaryTokens,
          ctxMax: ev.ctxMax,
          outputReserveTokens: ev.outputReserveTokens,
          inputLimit: ev.inputLimit,
          budgetEstimated: ev.budgetEstimated,
          budgetSource: ev.budgetSource,
          toolsCount: ev.toolsCount,
          logMessages: ev.logMessages,
          topTools: ev.topTools ?? [],
          lastPromptTokens: ev.lastPromptTokens ?? 0,
          lastCacheHitTokens: ev.lastCacheHitTokens ?? 0,
          lastCacheMissTokens: ev.lastCacheMissTokens ?? 0,
          sessionCacheHitRatio: ev.sessionCacheHitRatio ?? 0,
          totalCostUsd: ev.totalCostUsd ?? 0,
          turns: ev.turns ?? 0,
        };
      }
      return { ...state, usage: next };
    }
    case "$usage_history": {
      const totals = ev.sessionUsage;
      if (!totals) return { ...state, usageHistory: ev };
      return {
        ...state,
        usageHistory: ev,
        usage: {
          ...state.usage,
          ...totals,
          totalPromptTokens: totals.cacheHitTokens + totals.cacheMissTokens,
        },
      };
    }
    case "$optional_components":
      return state.settings
        ? {
            ...state,
            settings: {
              ...state.settings,
              optionalComponents: ev.items,
            },
          }
        : state;
    case "$compact_result": {
      const compactStats =
        typeof ev.totalTokens === "number" && typeof ev.tailBudget === "number"
          ? ` ${t("app.compact.stats", {
              total: ev.totalTokens.toLocaleString(),
              budget: ev.tailBudget.toLocaleString(),
            })}`
          : "";
      const compactNoopReason =
        ev.reason === "empty"
          ? t("app.compact.noopEmpty")
          : ev.reason === "already-small"
            ? t("app.compact.noopAlreadySmall")
            : ev.reason === "tail-boundary-missing"
              ? t("app.compact.noopTailBoundary")
              : ev.reason === "insufficient-savings"
                ? t("app.compact.noopInsufficientSavings")
                : ev.reason === "summary-empty"
                  ? t("app.compact.noopSummaryEmpty")
                  : ev.reason === "summary-cancelled"
                    ? t("app.compact.cancelled")
                    : ev.reason === "summary-timeout"
                      ? t("app.compact.timedOut")
                      : ev.reason === "summary-invalid" || ev.reason === "summary-failed" || ev.reason === "persistence-failed"
                        ? t("app.compact.failedRetained")
                  : t("app.compact.noopUnknown");
      const text = ev.folded
        ? t("app.compact.done", {
            before: ev.beforeMessages,
            after: ev.afterMessages,
            chars: ev.summaryChars.toLocaleString(),
          })
        : `${compactNoopReason}${compactStats}`;
      const pendingIndex = state.messages.findIndex(
        (message) =>
          message.kind === "status" && message.activity === "compaction" && message.pending,
      );
      if (pendingIndex >= 0) {
        const messages = [...state.messages];
        messages[pendingIndex] = {
          ...(messages[pendingIndex] as Extract<ChatMessage, { kind: "status" }>),
          text,
          pending: false,
        };
        return { ...state, transientStatus: null, messages };
      }
      return {
        ...state,
        messages: [
          ...state.messages,
          {
            kind: "status",
            text,
          },
        ],
      };
    }
    case "$memory":
      return {
        ...state,
        memory: ev.entries,
        memoryDetail:
          state.memoryDetail && ev.entries.some((entry) => entry.path === state.memoryDetail?.path)
            ? state.memoryDetail
            : null,
      };
    case "$memory_detail":
      return { ...state, memoryDetail: ev.detail };
    case "$source_search_results":
      return { ...state, sourceSearchResults: ev };
    case "$source_ingest_result":
      return { ...state, sourceIngestResult: ev };
    case "$provider_test_result":
      if (state.providerConnectionLost || ev.serverInstanceId !== state.settings?.serverInstanceId) return state;
      return { ...state, providerTestResult: ev, providerTestResults: {
        ...Object.fromEntries(Object.entries(state.providerTestResults ?? {}).filter(([id]) => id !== ev.requestId).slice(-31)),
        [ev.requestId]: ev,
      } };
    case "$settings_save_result":
      if (state.providerConnectionLost || ev.serverInstanceId !== state.settings?.serverInstanceId) return state;
      return { ...state, settingsSaveResult: ev, settingsSaveResults: {
        ...Object.fromEntries(Object.entries(state.settingsSaveResults ?? {}).filter(([id]) => id !== ev.requestId).slice(-31)),
        [ev.requestId]: ev,
      } };
    case "$library_sources":
      return { ...state, librarySources: ev.sources };
    case "$storage_scan":
      return { ...state, storageScan: ev };
    case "$storage_cleanup":
      return { ...state, storageScan: ev.scan };
    case "$jobs":
      return { ...state, jobs: ev.items };
    case "$balance":
      return {
        ...state,
        balance: {
          currency: ev.currency,
          total: ev.total,
          isAvailable: ev.isAvailable,
          infos: ev.balanceInfos ?? [],
        },
      };
    case "$qq_settings":
      return {
        ...state,
        qq: {
          appId: ev.appId,
          appSecret: ev.appSecret,
          sandbox: ev.sandbox,
          enabled: ev.enabled,
          configured: ev.configured,
          runtimeState: ev.runtimeState,
          lastError: ev.lastError,
          appIdPreview: ev.appIdPreview,
          access: ev.access,
        },
      };
    case "$feishu_settings":
      return {
        ...state,
        feishu: {
          appId: ev.appId,
          appSecret: ev.appSecret,
          enabled: ev.enabled,
          configured: ev.configured,
          requireMentionInGroup: ev.requireMentionInGroup,
          runtimeState: ev.runtimeState,
          lastError: ev.lastError,
          appIdPreview: ev.appIdPreview,
        },
      };
    case "$dingtalk_settings":
      return {
        ...state,
        dingtalk: {
          clientId: ev.clientId,
          clientSecret: ev.clientSecret,
          enabled: ev.enabled,
          configured: ev.configured,
          requireMentionInGroup: ev.requireMentionInGroup,
          runtimeState: ev.runtimeState,
          lastError: ev.lastError,
          clientIdPreview: ev.clientIdPreview,
        },
      };
    case "$settings": {
      const incomingRevision = ev.settingsRevision ?? 0;
      if (state.providerConnectionLost && ev.serverInstanceId === state.settings?.serverInstanceId) return state;
      if (ev.serverInstanceId && state.retiredSettingsInstances?.includes(ev.serverInstanceId)) return state;
      const restarted = !!state.settings?.serverInstanceId && ev.serverInstanceId !== state.settings.serverInstanceId;
      if (!restarted && incomingRevision < (state.settings?.settingsRevision ?? -1)) return state;
      const prevWs = state.settings?.workspaceDir;
      const wsChanged = prevWs !== undefined && prevWs !== ev.workspaceDir;
      return {
        ...state,
        providerConnectionLost: false,
        retiredSettingsInstances: restarted
          ? [...(state.retiredSettingsInstances ?? []), state.settings!.serverInstanceId!]
          : state.retiredSettingsInstances,
        providerTestResult: restarted || ev.providerVersion !== state.settings?.providerVersion ? null : state.providerTestResult,
        providerTestResults: restarted || ev.providerVersion !== state.settings?.providerVersion ? {} : state.providerTestResults,
        settingsSaveResult: restarted ? null : state.settingsSaveResult,
        settingsSaveResults: restarted ? {} : state.settingsSaveResults,
        busy: wsChanged ? false : state.busy,
        messages: wsChanged ? [] : state.messages,
        history: wsChanged ? undefined : state.history,
        transientStatus: wsChanged ? null : state.transientStatus,
        pendingConfirms: wsChanged ? [] : state.pendingConfirms,
        pendingPathAccess: wsChanged ? [] : state.pendingPathAccess,
        pendingChoices: wsChanged ? [] : state.pendingChoices,
        pendingPlans: wsChanged ? [] : state.pendingPlans,
        pendingCheckpoints: wsChanged ? [] : state.pendingCheckpoints,
        pendingRevisions: wsChanged ? [] : state.pendingRevisions,
        activePlan: wsChanged ? null : state.activePlan,
        usage: wsChanged ? zeroUsage() : state.usage,
        sessionFiles: wsChanged ? [] : state.sessionFiles,
        subagents: wsChanged ? [] : state.subagents,
        retryNonce: wsChanged ? 0 : state.retryNonce,
        settings: {
          settingsRevision: incomingRevision,
          serverInstanceId: ev.serverInstanceId,
          providerVersion: ev.providerVersion,
          reasoningEffort: ev.reasoningEffort,
          thinkingEnabled: ev.thinkingEnabled,
          reasoningChoices: ev.reasoningChoices,
          editMode: ev.editMode,
          budgetUsd: ev.budgetUsd,
          baseUrl: ev.baseUrl,
          apiKeyPrefix: ev.apiKeyPrefix,
          providerDialect: ev.providerDialect,
          providerLabel: ev.providerLabel,
          providerId: ev.providerId,
          officialDeepSeek: ev.officialDeepSeek,
          supportsImages: ev.supportsImages,
          vision: ev.vision,
          imageTransport: ev.imageTransport,
          workspaceDir: ev.workspaceDir,
          recentWorkspaces: ev.recentWorkspaces,
          model: ev.model,
          editor: ev.editor,
          desktopCloseBehavior: ev.desktopCloseBehavior,
          webSearchEngine: ev.webSearchEngine,
          webFetchEngine: ev.webFetchEngine,
          webSearchEndpoint: ev.webSearchEndpoint,
          browserAutomation: ev.browserAutomation,
          optionalComponents: ev.optionalComponents,
          computerUseEnabled: ev.computerUseEnabled,
          computerUsePermissionMode: ev.computerUsePermissionMode,
          computerUseStatus: ev.computerUseStatus,
          skillPackSources: ev.skillPackSources,
          webSearchApiKeys: ev.webSearchApiKeys,
          deepseekNativeCredentialStatus: ev.deepseekNativeCredentialStatus,
          subagentModels: ev.subagentModels,
          contextTokens: ev.contextTokens,
          earlyCompactionTokens: ev.earlyCompactionTokens,
          libraryRetrievalMode: ev.libraryRetrievalMode,
          showSystemEvents: ev.showSystemEvents,
          showAiVisibleDetails: ev.showAiVisibleDetails,
          processCardsDefaultOpen: ev.processCardsDefaultOpen,
          memoryConfirmWrites: ev.memoryConfirmWrites,
          memoryGlobalEnabled: ev.memoryGlobalEnabled,
          promptHistory: ev.promptHistory,
          version: ev.version,
        },
      };
    }
    case "$session_loaded": {
      return applySessionSnapshot(state, ev, { resetUi: ev.snapshot?.reason !== "resync" });
    }
    case "$session_reconciled": {
      return applySessionSnapshot(state, ev, { resetUi: false });
    }
    case "$session_history_page": {
      const history = state.history;
      const pending = history?.pending;
      if (!history || !pending || state.pendingLoadRequestId ||
        ev.name !== state.currentSession || ev.sessionId !== state.currentSessionId ||
        ev.bindingId !== state.bindingId || ev.requestId !== pending.requestId ||
        pending.generation !== history.generation ||
        (ev.history && (history.retiredGenerations?.includes(ev.history.generation) ||
          (!ev.reset && ev.history.generation !== history.generation)))) return state;
      if (ev.error && !ev.reset) return { ...state, history: { ...history, pending: undefined, error: ev.error } };
      if (ev.reset && !ev.history) return state;
      const loaded = loadedMessagesToChat(ev.messages, ev.sessionId);
      const merged = ev.reset ? { messages: state.busy ? replaceHistoryKeepingLiveTail(state.messages, loaded, chatMessageKey, liveTurnIdentity(state, {})) : loaded, prepended: 0 }
        : mergeHistoryMessages(state.messages, loaded, chatMessageKey, true, state.busy ? liveTurnIdentity(state, {}) : undefined);
      return {
        ...state,
        messages: merged.messages,
        sessionFiles: mergeSessionFiles(state.sessionFiles, sessionFilesForMessages(merged.messages)),
        pendingTurnLoads: ev.reset ? {} : state.pendingTurnLoads,
        expandedTurns: ev.reset ? [] : state.expandedTurns,
        history: ev.reset
          ? { ...historyPageState(ev.history!), ...(state.busy ? {
              viewId: history.viewId ?? history.generation,
              firstItemIndex: retainedHistoryTailIndex(state.messages, merged.messages, history.firstItemIndex, chatMessageKey),
            } : {}), retiredGenerations: ev.history!.generation !== history.generation
              ? [...(history.retiredGenerations ?? []), history.generation] : history.retiredGenerations }
          : { ...history, ...ev.history, firstItemIndex: history.firstItemIndex - merged.prepended,
              sourceSize: Math.max(history.sourceSize, ev.history?.sourceSize ?? 0),
              totalTurns: Math.max(history.totalTurns, ev.history?.totalTurns ?? 0),
              pending: undefined, error: undefined },
      };
    }
    case "$session_turn_loaded": {
      if (
        ev.name !== state.currentSession ||
        ev.sessionId !== state.currentSessionId ||
        ev.bindingId !== state.bindingId ||
        state.pendingLoadRequestId ||
        (state.history && ev.generation !== undefined && ev.generation !== state.history.generation) ||
        state.pendingTurnLoads[ev.turn] !== ev.requestId
      ) {
        return state;
      }
      if (ev.error) {
        const pendingTurnLoads = { ...state.pendingTurnLoads };
        delete pendingTurnLoads[ev.turn];
        return { ...state, pendingTurnLoads, messages: [...state.messages, {
          kind: "error", id: `history-detail-${ev.requestId}`, message: ev.error, recoverable: true,
        }] };
      }
      const loaded = loadedMessagesToChat(ev.messages, ev.sessionId);
      const messages = upsertHistoryTurn(state.messages, loaded, ev.turn, chatMessageKey);
      const pendingTurnLoads = { ...state.pendingTurnLoads };
      delete pendingTurnLoads[ev.turn];
      return {
        ...state,
        messages,
        pendingTurnLoads,
        expandedTurns: [...new Set([...state.expandedTurns, ev.turn])],
      };
    }
    case "$session_action_result":
      return { ...state, sessionActionResult: ev };
    case "$turn_committed": {
      if (
        (state.currentSessionId && ev.sessionId !== state.currentSessionId) ||
        ev.bindingId < state.bindingId
      ) {
        return state;
      }
      return {
        ...state,
        currentSession: ev.name,
        currentSessionId: ev.sessionId,
        conversationViewId: ev.conversationViewId ?? state.conversationViewId ?? "default",
        bindingId: ev.bindingId,
        // The commit's turn is service-assigned, unlike the visible page position.
        messages: state.history ? state.messages.map((message) => {
          if ((message.kind !== "user" && message.kind !== "assistant") ||
            (ev.turnId ? message.turnId !== ev.turnId && !(message.kind === "user" && ev.clientId && message.clientId === ev.clientId) : message.turn !== ev.turn) ||
            message.rollbackRef !== undefined || message.historyOmission ||
            (message.kind === "user" && !isRollbackableUserMessage(message))) return message;
          return { ...message, turn: ev.turn, turnId: ev.turnId ?? message.turnId, rollbackRef: { turn: ev.turn, role: message.kind } };
        }) : state.messages,
        sessionFiles: ev.sessionFiles,
        usage: {
          ...state.usage,
          totalCostUsd: ev.carryover.totalCostUsd,
          totalPromptTokens: ev.carryover.cacheHitTokens + ev.carryover.cacheMissTokens,
          totalCompletionTokens: ev.carryover.totalCompletionTokens,
          cacheHitTokens: ev.carryover.cacheHitTokens,
          cacheMissTokens: ev.carryover.cacheMissTokens,
        },
      };
    }
    case "$session_renamed":
      if (
        ev.sessionId !== state.currentSessionId ||
        ev.bindingId !== state.bindingId ||
        state.currentSession !== ev.previousName
      ) {
        return state;
      }
      return { ...state, currentSession: ev.name };
    case "$session_empty": {
      // The sidecar successfully ran loadSessionMessages but the jsonl is
      // empty / all-malformed. Without this, the click looks like a no-op
      // because the chat just re-renders empty. Issue #1179.
      const sizeNote = ev.sizeBytes === 0 ? "0 bytes" : `${ev.sizeBytes} bytes, no valid entries`;
      return {
        ...state,
        messages: [
          ...state.messages,
          {
            kind: "error",
            message:
              `Session "${ev.name}" loaded with no messages (${sizeNote}). ` +
              `The file ~/.jupiter/sessions/${ev.name}.jsonl exists but couldn't be parsed — ` +
              `start a new chat or restore from .jsonl.bak if you have one.`,
            id: nextErrorId(),
          },
        ],
      };
    }
    case "$error":
    case "error": {
      // Kernel-level errors carry a `recoverable` flag — true for
      // storm-repair / repeat-loop warnings the loop already worked
      // around, false for hard failures. The desktop renders both as
      // dismissable cards but uses softer tone for the recoverable
      // ones so a session full of self-repaired loops doesn't look
      // like everything's on fire (#1456-followup).
      const recoverable = ev.type === "error" ? ev.recoverable : false;
      const retryable = ev.type === "error" ? ev.retryable === true : false;
      // An error card is not a lifecycle boundary: hooks and other async
      // cleanup may still be running. Only $turn_complete releases queued input.
      const settled = state.messages
        .filter((m) => !(m.kind === "status" && m.activity === "compaction" && m.pending))
        .map((m) => (m.kind === "assistant" && m.pending ? { ...m, pending: false } : m));
      return {
        ...state,
        pendingTurnLoads: {},
        transientStatus: null,
        messages: [
          ...settled,
          {
            kind: "error",
            message: ev.message,
            id: nextErrorId(),
            ...(ev.type === "error" ? { turn: ev.turn } : {}),
            recoverable,
            retryable,
          },
        ],
      };
    }
    case "model.turn.started":
      if (latestAssistantIndexForLiveTurn(state.messages, ev.turn, liveTurnIdentity(state, ev)) >= 0) {
        return { ...state, activeTurnId: ev.turnId ?? state.activeTurnId, model: ev.model, transientStatus: null };
      }
      return {
        ...state,
        model: ev.model,
        activeTurnId: ev.turnId ?? state.activeTurnId,
        transientStatus: null,
        messages: [
          ...state.messages,
          {
            kind: "assistant",
            turn: ev.turn,
            ...liveTurnIdentity(state, ev),
            messageId: `a-live-${ev.turnId ?? ev.turn}`,
            segments: [],
            pending: true,
          },
        ],
      };
    case "model.delta": {
      const assistantIndex = latestAssistantIndexForLiveTurn(state.messages, ev.turn, liveTurnIdentity(state, ev));
      if (assistantIndex >= 0) {
        const m = state.messages[assistantIndex]!;
        if (m.kind !== "assistant") return state;
        let updated = m;
        if (ev.channel === "content")
          updated = {
            ...m,
            segments: appendTextSegment(m.segments, "text", ev.text),
          };
        else if (ev.channel === "reasoning")
          updated = {
            ...m,
            segments: appendTextSegment(m.segments, "reasoning", ev.text),
          };
        const next = [...state.messages];
        next[assistantIndex] = updated;
        return { ...state, transientStatus: null, messages: next };
      }
      let segments: AssistantSegment[] = [];
      if (ev.channel === "content") segments = appendTextSegment(segments, "text", ev.text);
      else if (ev.channel === "reasoning")
        segments = appendTextSegment(segments, "reasoning", ev.text);
      if (segments.length === 0) return state;
      return {
        ...state,
        busy: true,
        transientStatus: null,
        messages: [
          ...state.messages,
          {
            kind: "assistant",
            turn: ev.turn,
            ...liveTurnIdentity(state, ev),
            messageId: `a-live-${ev.turnId ?? ev.turn}`,
            segments,
            pending: true,
          },
        ],
      };
    }
    case "model.final": {
      if (isAbortSyntheticFinal(ev)) {
        const assistantIndex = latestAssistantIndexForLiveTurn(state.messages, ev.turn, liveTurnIdentity(state, ev));
        if (assistantIndex < 0) return { ...state, transientStatus: null };
        const m = state.messages[assistantIndex]!;
        if (m.kind !== "assistant") return { ...state, transientStatus: null };
        const messages = [...state.messages];
        if (m.segments.length === 0) {
          messages.splice(assistantIndex, 1);
        } else {
          messages[assistantIndex] = { ...m, pending: false };
        }
        return { ...state, messages, transientStatus: null };
      }
      const u = ev.usage;
      const promptTokens =
        u?.prompt_tokens ?? (u?.prompt_cache_hit_tokens ?? 0) + (u?.prompt_cache_miss_tokens ?? 0);
      const callHit = u?.prompt_cache_hit_tokens ?? 0;
      const callMiss = u?.prompt_cache_miss_tokens ?? Math.max(0, promptTokens - callHit);
      const hasCall = promptTokens > 0 || callHit > 0 || callMiss > 0;
      const usage: UsageStats = {
        totalCostUsd: state.usage.totalCostUsd + (ev.costUsd ?? 0),
        totalPromptTokens: state.usage.totalPromptTokens + promptTokens,
        totalCompletionTokens: state.usage.totalCompletionTokens + (u?.completion_tokens ?? 0),
        cacheHitTokens: state.usage.cacheHitTokens + callHit,
        cacheMissTokens: state.usage.cacheMissTokens + callMiss,
        lastCallCacheHit: hasCall ? callHit : state.usage.lastCallCacheHit,
        lastCallCacheMiss: hasCall ? callMiss : state.usage.lastCallCacheMiss,
        reservedTokens: state.usage.reservedTokens,
        liveLogTokens: state.usage.liveLogTokens,
        contextDiagnostics: state.usage.contextDiagnostics,
      };
      let matchedAssistant = false;
      const assistantIndex = latestAssistantIndexForLiveTurn(state.messages, ev.turn, liveTurnIdentity(state, ev));
      if (assistantIndex >= 0) {
        const m = state.messages[assistantIndex]!;
        if (m.kind !== "assistant") return state;
        const segments = mergeFinalSegments(m.segments, ev);
        if (m.pending || segments !== m.segments) {
          const messages = [...state.messages];
          messages[assistantIndex] = { ...m, segments, pending: false };
          state = { ...state, messages };
        }
        matchedAssistant = true;
      }
      const finalSegments = mergeFinalSegments([], ev);
      if (!matchedAssistant && finalSegments.length > 0) {
        state = {
          ...state,
          messages: [
            ...state.messages,
            {
              kind: "assistant",
              turn: ev.turn,
              ...liveTurnIdentity(state, ev),
              messageId: `a-live-${ev.turnId ?? ev.turn}`,
              segments: finalSegments,
              pending: false,
            },
          ],
        };
      }
      return { ...state, transientStatus: null, usage };
    }
    case "tool.preparing": {
      for (let i = state.messages.length - 1; i >= 0; i--) {
        const m = state.messages[i]!;
        if (m.kind !== "assistant" || i !== latestAssistantIndexForLiveTurn(state.messages, ev.turn, liveTurnIdentity(state, ev))) continue;
        if (m.segments.some((s) => s.kind === "tool" && s.callId === ev.callId)) return state;
        const next = [...state.messages];
        next[i] = {
          ...m,
          segments: [
            ...m.segments,
            {
              kind: "tool" as const,
              callId: ev.callId,
              name: ev.name,
              args: "",
              startedAt: Date.now(),
              phase: "preparing",
              argsChars: numericProgress(ev.toolCallArgsChars),
            },
          ],
        };
        return { ...state, messages: next };
      }
      return state;
    }
    case "tool.progress": {
      for (let i = state.messages.length - 1; i >= 0; i--) {
        const message = state.messages[i]!;
        if (message.kind !== "assistant" || i !== latestAssistantIndexForLiveTurn(state.messages, ev.turn, liveTurnIdentity(state, ev))) continue;
        const index = message.segments.findIndex((segment) => segment.kind === "tool" && segment.callId === ev.callId);
        const segment = message.segments[index];
        if (segment?.kind !== "tool" || segment.result !== undefined) return state;
        const argsChars = Math.max(segment.argsChars ?? 0, numericProgress(ev.toolCallArgsChars) ?? 0);
        if (argsChars === segment.argsChars && ev.name === segment.name) return state;
        const segments = [...message.segments];
        segments[index] = { ...segment, name: ev.name, argsChars };
        const messages = [...state.messages];
        messages[i] = { ...message, segments };
        return { ...state, messages };
      }
      return state;
    }
    case "tool.intent": {
      const assistantIndex = latestAssistantIndexForLiveTurn(state.messages, ev.turn, liveTurnIdentity(state, ev));
      const assistant = state.messages[assistantIndex];
      if (assistant?.kind === "assistant" && assistant.segments.some((segment) => segment.kind === "tool" && segment.callId === ev.callId && segment.result !== undefined)) return state;
      const adds = extractToolFiles(ev.name, ev.args);
      let nextState = {
        ...state,
        sessionFiles: mergeSessionFiles(state.sessionFiles, adds),
      };
      for (let i = state.messages.length - 1; i >= 0; i--) {
        const m = state.messages[i]!;
        if (m.kind !== "assistant" || i !== assistantIndex) continue;
        const idx = m.segments.findIndex((s) => s.kind === "tool" && s.callId === ev.callId);
        if (idx >= 0) {
          const segs = [...m.segments];
          if (segs[idx]?.kind === "tool")
            segs[idx] = {
              ...(segs[idx] as AssistantSegment & { kind: "tool" }),
              name: ev.name,
              args: ev.args,
              phase: "running",
            };
          const msgs = [...nextState.messages];
          msgs[i] = { ...m, segments: segs };
          nextState = { ...nextState, messages: msgs };
        } else {
          const msgs = [...nextState.messages];
          msgs[i] = {
            ...m,
            segments: [
              ...m.segments,
              {
                kind: "tool" as const,
                callId: ev.callId,
                name: ev.name,
                args: ev.args,
                phase: "running",
                startedAt: Date.now(),
              },
            ],
          };
          nextState = { ...nextState, messages: msgs };
        }
        break;
      }
      return nextState;
    }
    case "tool.result": {
      for (let i = state.messages.length - 1; i >= 0; i--) {
        const m = state.messages[i]!;
        if (m.kind !== "assistant" || i !== latestAssistantIndexForLiveTurn(state.messages, ev.turn, liveTurnIdentity(state, ev))) continue;
        let mutated = false;
        const segs = m.segments.map((s) => {
          if (s.kind === "tool" && s.callId === ev.callId) {
            if (s.result !== undefined) return s;
            mutated = true;
            return {
              ...s,
              result: ev.output,
              attachments: ev.attachments,
              ok: ev.ok,
              terminalState: ev.terminalState ?? (ev.ok ? "completed" : "failed"),
              durationMs: Date.now() - s.startedAt,
            };
          }
          return s;
        });
        if (!mutated) continue;
        const next = [...state.messages];
        next[i] = { ...m, segments: segs };
        return { ...state, messages: next };
      }
      return state;
    }
    case "$retry_result":
      return {
        ...state,
        retryText: ev.text,
        retryAttachments: ev.attachments,
        retryNonce: state.retryNonce + 1,
      };
    case "$btw_result":
      if (ev.clientId) {
        const idx = state.sideChats.findIndex((item) => item.id === ev.clientId);
        if (idx >= 0) {
          const sideChats = [...state.sideChats];
          sideChats[idx] = {
            ...sideChats[idx],
            answer: ev.answer,
            status: "done",
          };
          return { ...state, sideChats };
        }
        return state;
      }
      return {
        ...state,
        busy: false,
        messages: [...state.messages, { kind: "status", text: `≫ btw\n${ev.answer}` }],
      };
    case "status":
      if (ev.activity === "compaction") {
        const index = latestAssistantIndexForLiveTurn(state.messages, ev.turn, liveTurnIdentity(state, {}));
        if (index >= 0) {
          const message = state.messages[index];
          if (message.kind !== "assistant") return state;
          const segments = [...message.segments];
          const pendingIndex = segments.findIndex(
            (segment) => segment.kind === "compaction" && segment.pending,
          );
          if (pendingIndex >= 0) {
            segments[pendingIndex] = {
              ...(segments[pendingIndex] as Extract<AssistantSegment, { kind: "compaction" }>),
              text: ev.text,
              pending: ev.activityState === "running",
            };
          } else {
            segments.push({
              kind: "compaction",
              id: `compact-${ev.id}`,
              text: ev.text,
              pending: ev.activityState === "running",
            });
          }
          const messages = [...state.messages];
          messages[index] = { ...message, segments };
          return { ...state, transientStatus: null, messages };
        }
        return {
          ...state,
          transientStatus: null,
          messages: [...state.messages, { kind: "status", id: `compact-${ev.id}`, text: ev.text }],
        };
      }
      return {
        ...state,
        transientStatus: ev.text,
      };
    case "warning":
      // High-severity only — eventize already drops "low". Inline divider only.
      if (ev.severity !== "high") return state;
      return {
        ...state,
        messages: [
          ...state.messages,
          {
            kind: "warning",
            id: `w-${ev.id}`,
            text: ev.text,
            severity: ev.severity,
          },
        ],
      };
    default:
      return state;
  }
}

export function formatWorkflowRunMarkdown(run: WorkflowRun): string {
  const lines = [
    `# ${run.title}`,
    "",
    `- Workflow: ${run.workflowId}@${run.workflowVersion}`,
    `- Status: ${run.status}`,
    `- Phase: ${run.phase ?? "-"}`,
    `- Started: ${run.startedAt}`,
    run.completedAt ? `- Completed: ${run.completedAt}` : null,
    `- Tokens: ${run.tokenUsage.total.toLocaleString()}`,
    "",
    "## Agents",
    "",
    ...run.agents.flatMap((agent) => [
      `### ${agent.label}`,
      "",
      `- Status: ${agent.status}`,
      `- Phase: ${agent.phase}`,
      `- Tokens: ${agent.tokenUsage.total.toLocaleString()}`,
      agent.summary ? `\n${agent.summary}` : "",
      agent.error ? `\nError: ${agent.error}` : "",
      "",
    ]),
  ].filter((line): line is string => line !== null);

  if (run.sources.length > 0) {
    lines.push("## Sources", "");
    for (const source of run.sources) {
      const target = source.url ?? source.path ?? "";
      lines.push(`- ${source.title}${target ? `: ${target}` : ""}`);
    }
    lines.push("");
  }
  if (run.result !== undefined) {
    lines.push("## Result", "", "```json", JSON.stringify(run.result, null, 2), "```", "");
  }
  if (run.error) {
    lines.push("## Error", "", run.error, "");
  }
  return `${lines.join("\n").trim()}\n`;
}

function sanitizeFilename(name: string): string {
  return (
    name
      .replace(/[<>:"/\\|?*\x00-\x1f]/g, "_")
      .replace(/^\.+/, "")
      .slice(0, 200) || "session"
  );
}

function defaultExportFilename(session: string): string {
  const safe = sanitizeFilename(session);
  return `${safe}.md`;
}

type TabAction = Action;
type TabDispatcher = (action: TabAction) => void;
type ApprovalResponseKind = "confirm" | "path" | "choice" | "plan" | "checkpoint" | "revision";

function approvalResponseKey(kind: ApprovalResponseKind, id: number): string {
  return `${kind}:${id}`;
}

function ApprovalResponseLock({
  locked,
  children,
}: {
  locked: boolean;
  children: ReactNode;
}) {
  return (
    <fieldset className="approval-response-lock" disabled={locked} aria-busy={locked}>
      {children}
    </fieldset>
  );
}

type TabRuntimeSnapshot = {
  currentSession?: string;
  sessionId?: string;
  conversationViewId?: string;
  sessionTitle?: string;
  busy: boolean;
  sessions: SessionInfo[];
  importSources: ExternalSessionApp[];
  importCandidates: ExternalSessionCandidate[];
  workspaceDir?: string;
  recentWorkspaces: string[];
  model?: string;
  hasMessages: boolean;
  contextInfoOpen: boolean;
  overlayOpen: boolean;
};

type TabRuntimeControls = {
  clearAbortDraft: (clientId?: string) => void;
  finishPrompt: (unacceptedClientId?: string) => void;
  openSettingsCard: () => void;
  openSettingsPage: (page?: SettingsPageId) => void;
  openCommandPalette: () => void;
  closeContextInfo: () => void;
  toggleContextPanel: () => void;
};

interface TabRuntimeProps {
  tabId: string;
  active: boolean;
  currency: "CNY" | "USD";
  registerDispatch: (tabId: string, d: TabDispatcher | null) => void;
  sendRpcToTab: (tabId: string, cmd: OutgoingCommand) => Promise<void>;
  rpcTransportAvailable: boolean;
  onRuntimeSnapshot: (tabId: string, snapshot: TabRuntimeSnapshot) => void;
  registerRuntimeControls: (tabId: string, controls: TabRuntimeControls | null) => void;
  onNewTab: () => void;
  onCloseTab: () => void;
  canCloseTab: boolean;
  theme: Theme;
  themeStyle: ThemeStyle;
  onSetTheme: (theme: Theme) => void;
  onSetThemeStyle: (style: ThemeStyle) => void;
  onToggleTheme: () => void;
  fontScale: FontScale;
  onSetFontScale: (scale: FontScale) => void;
  fontFamily: FontFamily;
  onSetFontFamily: (family: FontFamily) => void;
  customFontFamily: string;
  onSetCustomFontFamily: (family: string) => void;
  petUi: DesktopPetUi;
  sideCollapsed: boolean;
  ctxCollapsed: boolean;
  bottomCollapsed: boolean;
  sideWidth: number;
  ctxWidth: number;
  onCtxResizeDown: (e: React.MouseEvent) => void;
  onBottomResizeDown: (e: React.MouseEvent) => void;
  onToggleSide: () => void;
  onToggleCtx: () => void;
  onToggleBottom: () => void;
  onToggleCurrency: () => void;
  tabsList: TabMeta[];
  activeTabId: string;
  setActiveTabId: (id: string) => void;
  updateCheck: UpdateCheckViewState;
  onCheckUpdates: (manual: boolean) => void;
  onOpenUpdateRelease: (source: keyof UpdateReleaseUrls) => void;
}

function TabRuntimeInner({
  tabId,
  active,
  currency,
  registerDispatch,
  sendRpcToTab,
  rpcTransportAvailable,
  onRuntimeSnapshot,
  registerRuntimeControls,
  onNewTab,
  onCloseTab,
  canCloseTab,
  theme,
  themeStyle,
  onSetTheme,
  onSetThemeStyle,
  onToggleTheme,
  fontScale,
  onSetFontScale,
  fontFamily,
  onSetFontFamily,
  customFontFamily,
  onSetCustomFontFamily,
  petUi,
  sideCollapsed,
  ctxCollapsed,
  bottomCollapsed,
  sideWidth,
  ctxWidth,
  onCtxResizeDown,
  onBottomResizeDown,
  onToggleSide,
  onToggleCtx,
  onToggleBottom,
  onToggleCurrency,
  tabsList,
  activeTabId,
  setActiveTabId,
  updateCheck,
  onCheckUpdates,
  onOpenUpdateRelease,
}: TabRuntimeProps) {
  const [state, dispatch] = useReducer(reduce, {
    ready: false,
    needsSetup: false,
    busy: false,
    transientStatus: null,
    bindingId: 0,
    pendingTurnLoads: {},
    expandedTurns: [],
    sessionActionResult: null,
    messages: [],
    pendingConfirms: [],
    pendingPathAccess: [],
    pendingChoices: [],
    pendingPlans: [],
    pendingCheckpoints: [],
    pendingRevisions: [],
    activePlan: null,
    usage: zeroUsage(),
    usageHistory: null,
    sessions: [],
    archivedSessions: [],
    externalImportSources: [],
    externalImportCandidates: [],
    settings: null,
    qq: null,
    feishu: null,
    dingtalk: null,
    balance: null,
    mentionResults: null,
    mentionPreview: null,
    mcpSpecs: [],
    mcpBridged: false,
    subagents: [],
    skills: [],
    skillRoots: [],
    sessionFiles: [],
    memory: [],
    memoryDetail: null,
    librarySources: [],
    storageScan: null,
    sourceSearchResults: null,
    sourceIngestResult: null,
    providerTestResult: null,
    jobs: [],
    activeSkill: null,
    queuedSends: [],
    sideChats: [],
    retryNonce: 0,
  });
  useLang();
  useDisableTextAssist();
  const draftIdentityReady = !state.pendingLoadRequestId && (!state.currentSessionId || !!state.conversationViewId);
  const scopedDraftKey = state.currentSessionId && state.conversationViewId
    ? conversationDraftKey(state.currentSessionId, state.conversationViewId) : undefined;
  const previousDraftBinding = useRef<{ sessionId?: string; key: string }>({ key: `new:${tabId}` });
  const pendingDraftHandoff = useRef<string | undefined>(undefined);
  if (scopedDraftKey && previousDraftBinding.current.key === `new:${tabId}`) {
    pendingDraftHandoff.current = previousDraftBinding.current.key;
  }
  if (scopedDraftKey && pendingDraftHandoff.current && handoffImageDraft(pendingDraftHandoff.current, scopedDraftKey)) {
    pendingDraftHandoff.current = undefined;
  }
  const defaultConversationViewId = state.defaultConversationViewId;
  const draftStorageReady = draftIdentityReady && (!state.currentSessionId || !!defaultConversationViewId) && !pendingDraftHandoff.current;
  const queueHydratedKey = useRef<string | undefined>(undefined);
  // Migration is synchronous and idempotent; claim before the draft hook reads
  // its initial snapshot. Parallel views never read the legacy session key.
  if (draftStorageReady && state.ready && state.currentSessionId && state.conversationViewId) {
    const migrated = migrateConversationDraft(state.currentSessionId, state.conversationViewId, [
      ...(state.currentSession ? [state.currentSession] : []),
    ], defaultConversationViewId);
    if (migrated) queueHydratedKey.current = undefined;
  }
  const draftKey = pendingDraftHandoff.current ?? scopedDraftKey ?? `new:${tabId}`;
  previousDraftBinding.current = { sessionId: state.currentSessionId, key: draftKey };
  const {
    draft,
    setDraft,
    images: draftImages,
    setImages: setDraftImages,
    setIntake: setDraftIntake,
    intakePersisted,
    pending: pendingImageDraft,
  } = useImageDraft(draftKey);
  const [dropIntakes, setDropIntakes] = useState<Record<string, number>>({});
  const [androidShareStatus, setAndroidShareStatus] = useState<{ error: string | null; busy: boolean }>({ error: null, busy: false });
  useEffect(() => {
    if (document.documentElement.dataset.hostPlatform !== "android") return;
    const update = (event: Event) => setAndroidShareStatus((event as CustomEvent<{ error: string | null; busy: boolean }>).detail);
    window.addEventListener("jupiter:android-share-status", update);
    window.dispatchEvent(new Event("jupiter:android-share-status-request"));
    return () => window.removeEventListener("jupiter:android-share-status", update);
  }, []);
  const [expandedSharedReplies, setExpandedSharedReplies] = useState<Set<string>>(() => new Set());
  useEffect(() => {
    // Explicit enqueue already persists its own payload in onQueueWhileBusy.
    if (!draftStorageReady || !state.ready) return;
    if (queueHydratedKey.current !== draftKey) {
      queueHydratedKey.current = draftKey;
      dispatch({ t: "restore_queued_sends", queue: readImageDraft(draftKey).queue ?? [] });
      return;
    }
    writeImageDraft(draftKey, (value) => ({ ...value, queue: state.queuedSends }));
  }, [draftKey, draftStorageReady, state.ready, state.queuedSends]);
  const [oneShotPlanArmed, setOneShotPlanArmed] = useState(false);
  const [askArmed, setAskArmed] = useState(false);
  const [filePreview, setFilePreview] = useState<{
    target: FilePreviewTarget | null;
    preview: FilePreview | null;
    loading: boolean;
    error: string | null;
  }>({ target: null, preview: null, loading: false, error: null });
  const [contextTabState, setContextTabState] = useState<{
    tabs: ContextPanelTab[];
    activeId: string | null;
    history: string[];
  }>({ tabs: [], activeId: null, history: [] });
  const libraryStorageKey = useMemo(
    () => libraryStorageKeyForWorkspace(state.settings?.workspaceDir),
    [state.settings?.workspaceDir],
  );
  const librarySources = state.librarySources;
  const [librarySearchFocusNonce] = useState(0);
  const [sourceSearchOpen, setSourceSearchOpen] = useState(false);
  const [contextInfoOpen, setContextInfoOpen] = useState(false);
  const [toast, setToast] = useState<{ msg: string; yolo?: boolean } | null>(null);
  const [wdOpen, setWdOpen] = useState(false);
  const [wdAnchor, setWdAnchor] = useState<
    { top?: number; bottom?: number; left: number } | undefined
  >(undefined);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const speech = useSpeechDraft(draftKey, active, draftStorageReady, composerRef, state.bindingId);
  const contextTabIdRef = useRef(0);
  const browserRequestIdRef = useRef(0);
  const turnLoadRequestIdRef = useRef(0);
  const sessionActionRequestIdRef = useRef(0);
  const migratedLibraryStorageKeysRef = useRef<Set<string>>(new Set());
  const threadRef = useRef<HTMLDivElement>(null);
  const virtuosoRef = useRef<VirtuosoHandle>(null);
  const virtuosoScrollerRef = useRef<HTMLElement | null>(null);
  const optimisticBusyRef = useRef(false);
  const [virtuosoScroller, setVirtuosoScroller] = useState<HTMLElement | null>(null);
  const setTranscriptScroller = useCallback((node: HTMLElement | Window | null) => {
    const element = node instanceof HTMLElement ? node : null;
    virtuosoScrollerRef.current = element;
    setVirtuosoScroller((current) => (current === element ? current : element));
  }, []);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsPage, setSettingsPage] = useState<SettingsPageId>("general");
  useEffect(() => {
    if (!active) return;
    const openSpeechSettings = () => {
      setSettingsPage("general");
      setSettingsOpen(true);
    };
    window.addEventListener("jupiter:open-speech-settings", openSpeechSettings);
    return () => window.removeEventListener("jupiter:open-speech-settings", openSpeechSettings);
  }, [active]);
  const [settingsCardOpen, setSettingsCardOpen] = useState(false);
  const [predictionLocalOff, setPredictionLocalOff] = useState(false);
  const [predictionPreferenceRequest, setPredictionPreferenceRequest] = useState<string | null>(null);
  const settingsReturnFocus = useRef<HTMLElement | null>(null);
  const [jobsOpen, setJobsOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const previousApprovalSnapshotRef = useRef<ApprovalSnapshot>({
    confirms: [],
    pathAccess: [],
    choices: [],
    plans: [],
    checkpoints: [],
    revisions: [],
  });
  const [pendingApprovalResponses, setPendingApprovalResponses] = useState<Set<string>>(
    () => new Set(),
  );
  const pendingApprovalResponsesRef = useRef<Set<string>>(new Set());
  const wasBusyRef = useRef(false);
  const busyStartedAtRef = useRef<number | null>(null);
  // Keep the edit above the virtualized rows and separate from the bottom composer.
  const [messageEdit, setMessageEdit] = useState<MessageEdit | null>(null);
  const editKey = messageEdit?.key;
  const editScope = messageEdit?.scope;
  useEffect(() => {
    if (editKey && (editScope !== draftKey || !state.messages.some(
      (row, index) => row.kind === "user" && chatMessageKey(row, index) === editKey,
    ))) setMessageEdit(null);
  }, [editKey, editScope, draftKey, state.messages]);
  const abortDraftRef = useRef<ReturnType<typeof bindPromptRecovery> | null>(null);
  const checkedImageRecovery = useRef(new Set<string>());
  const clearAbortDraft = useCallback((clientId?: string) => {
    if (clientId && abortDraftRef.current?.clientId !== clientId) return;
    abortDraftRef.current = null;
  }, []);
  const finishPrompt = useCallback((unacceptedClientId?: string) => {
    const pending = abortDraftRef.current;
    if (unacceptedClientId && pending?.clientId !== unacceptedClientId) {
      acknowledgeImageSubmission(unacceptedClientId);
      return;
    }
    clearAbortDraft();
    if (unacceptedClientId) pending?.restore(unacceptedClientId);
  }, [clearAbortDraft]);
  useEffect(() => {
    if (!state.ready || !draftStorageReady || checkedImageRecovery.current.has(draftKey)) return;
    checkedImageRecovery.current.add(draftKey);
    if (!pendingImageDraft || state.busy || draft || draftImages.length) return;
    if (
      readImageDraft(draftKey).queue?.some(
        (item) => typeof item !== "string" && item.payload?.clientId === pendingImageDraft.clientId,
      )
    )
      return;
    setDraft(pendingImageDraft.draft.text);
    setDraftImages(pendingImageDraft.draft.attachments ?? []);
    setAskArmed(pendingImageDraft.ask);
    setOneShotPlanArmed(pendingImageDraft.plan);
  }, [
    pendingImageDraft,
    state.busy,
    state.ready,
    draftStorageReady,
    draft,
    draftImages.length,
    setDraft,
    setDraftImages,
    draftKey,
  ]);
  const openSettingsAt = useCallback((page: SettingsPageId = "general") => {
    if (!document.querySelector(".settings-card")) {
      settingsReturnFocus.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
    }
    setSettingsPage(page);
    setSettingsCardOpen(false);
    setSettingsOpen(true);
  }, []);
  const palette = useCommandPalette(active);
  const setPaletteOpen = palette.setOpen;
  useEffect(() => {
    if (!active || document.documentElement.dataset.hostPlatform !== "android") return;
    const back = (event: Event) => {
      if (event.defaultPrevented) return;
      if (settingsOpen) setSettingsOpen(false);
      else if (settingsCardOpen) setSettingsCardOpen(false);
      else if (aboutOpen) setAboutOpen(false);
      else if (jobsOpen) setJobsOpen(false);
      else if (wdOpen) setWdOpen(false);
      else if (palette.open) setPaletteOpen(false);
      else return;
      event.preventDefault();
    };
    window.addEventListener("jupiter:android-back", back);
    return () => window.removeEventListener("jupiter:android-back", back);
  }, [active, settingsOpen, settingsCardOpen, aboutOpen, jobsOpen, wdOpen, palette.open, setPaletteOpen]);
  useEffect(() => {
    onRuntimeSnapshot(tabId, {
      currentSession: state.currentSession,
      sessionId: state.currentSessionId,
      conversationViewId: state.conversationViewId,
      sessionTitle: state.sessionTitle,
      busy: state.busy,
      sessions: state.sessions,
      importSources: state.externalImportSources,
      importCandidates: state.externalImportCandidates,
      workspaceDir: state.settings?.workspaceDir,
      recentWorkspaces: state.settings?.recentWorkspaces ?? [],
      model: state.settings?.model ?? state.model,
      hasMessages: state.messages.length > 0,
      contextInfoOpen,
      overlayOpen:
        settingsOpen || settingsCardOpen || jobsOpen || aboutOpen || wdOpen || palette.open,
    });
  }, [
    contextInfoOpen,
    onRuntimeSnapshot,
    state.busy,
    state.currentSession,
    state.currentSessionId,
    state.conversationViewId,
    state.sessionTitle,
    state.externalImportCandidates,
    state.externalImportSources,
    state.messages.length,
    state.model,
    state.sessions,
    state.settings?.model,
    state.settings?.recentWorkspaces,
    state.settings?.workspaceDir,
    settingsOpen,
    settingsCardOpen,
    jobsOpen,
    aboutOpen,
    wdOpen,
    palette.open,
    tabId,
  ]);
  const activeContextTab = useMemo(
    () => contextTabState.tabs.find((tab) => tab.id === contextTabState.activeId) ?? null,
    [contextTabState.activeId, contextTabState.tabs],
  );
  const ensureContextTabVisible = useCallback(() => {
    const next = nextContextTabOpenVisibility({
      bottomCollapsed,
      sidebarCollapsed: ctxCollapsed,
      infoOpen: contextInfoOpen,
    });
    if (next.infoOpen !== contextInfoOpen) setContextInfoOpen(next.infoOpen);
    if (next.collapseBottom) onToggleBottom();
    if (next.expandSidebar) onToggleCtx();
  }, [bottomCollapsed, contextInfoOpen, ctxCollapsed, onToggleBottom, onToggleCtx]);
  const activateContextTab = useCallback((id: string) => {
    setContextTabState((current) => {
      if (!current.tabs.some((tab) => tab.id === id)) return current;
      return {
        ...current,
        activeId: id,
        history: [...current.history.filter((item) => item !== id), id],
      };
    });
  }, []);
  const openContextTab = useCallback((tab: Omit<ContextPanelTab, "id">) => {
    contextTabIdRef.current += 1;
    const id = `ctx-${contextTabIdRef.current}`;
    setContextTabState((current) => ({
      tabs: [...current.tabs, { ...tab, id }],
      activeId: id,
      history: [...current.history.filter((item) => item !== id), id],
    }));
    return id;
  }, []);
  const openContextPanelMode = useCallback(
    (mode: ContextPanelMode) => {
      setContextInfoOpen(false);
      if (mode === "home") {
        setContextTabState({ tabs: [], activeId: null, history: [] });
        return;
      }
      ensureContextTabVisible();
      if (
        mode === "files" ||
        mode === "library" ||
        mode === "sidechat" ||
        mode === "review" ||
        mode === "terminal"
      ) {
        const existing = contextTabState.tabs.find((tab) => tab.mode === mode);
        if (existing) {
          activateContextTab(existing.id);
          return;
        }
      }
      openContextTab({ mode });
    },
    [activateContextTab, contextTabState.tabs, ensureContextTabVisible, openContextTab],
  );
  const selectContextTab = useCallback(
    (id: string) => {
      activateContextTab(id);
    },
    [activateContextTab],
  );
  const closeContextTab = useCallback((id: string) => {
    setContextTabState((current) => {
      const closingIndex = current.tabs.findIndex((tab) => tab.id === id);
      if (closingIndex < 0) return current;
      const tabs = current.tabs.filter((tab) => tab.id !== id);
      const remainingIds = new Set(tabs.map((tab) => tab.id));
      const history = current.history.filter((item) => item !== id && remainingIds.has(item));
      if (current.activeId !== id) {
        return {
          tabs,
          history,
          activeId: tabs.some((tab) => tab.id === current.activeId)
            ? current.activeId
            : (tabs[tabs.length - 1]?.id ?? null),
        };
      }
      const previousActiveId = history[history.length - 1] ?? null;
      const fallbackActive =
        tabs[Math.min(closingIndex, tabs.length - 1)] ?? tabs[closingIndex - 1] ?? null;
      const activeId = previousActiveId ?? fallbackActive?.id ?? null;
      return {
        tabs,
        activeId,
        history: activeId ? [...history.filter((item) => item !== activeId), activeId] : [],
      };
    });
  }, []);

  useEffect(() => {
    registerDispatch(tabId, dispatch);
    return () => registerDispatch(tabId, null);
  }, [tabId, registerDispatch]);

  const sendRpc = useCallback(
    (cmd: OutgoingCommand) => {
      if ((cmd.cmd === "user_input" || cmd.cmd === "ask_light") && cmd.clientId) {
        recordUserSend(cmd.clientId);
      }
      return sendRpcToTab(tabId, cmd);
    },
    [sendRpcToTab, tabId],
  );
  useEffect(() => {
    if (state.ready && rpcTransportAvailable) syncImageDraftReferences(tabId);
  }, [state.ready, rpcTransportAvailable, tabId]);
  useEffect(() => {
    if (state.settings?.workspaceDir) sendRpc({ cmd: "library_list" });
  }, [sendRpc, state.settings?.workspaceDir]);
  useEffect(() => {
    if (!libraryStorageKey || migratedLibraryStorageKeysRef.current.has(libraryStorageKey)) return;
    migratedLibraryStorageKeysRef.current.add(libraryStorageKey);
    const legacySources = parseLibrarySources(localStorage.getItem(libraryStorageKey));
    for (const source of legacySources) {
      const { id: _id, addedAt: _addedAt, updatedAt: _updatedAt, ...input } = source;
      sendRpc({ cmd: "library_add", source: input });
    }
  }, [libraryStorageKey, sendRpc]);
  const addLibrarySource = useCallback(
    (source: LibrarySourceInput) => {
      const identity = librarySourceIdentity(source);
      if (librarySources.some((item) => librarySourceIdentity(item) === identity)) return;
      sendRpc({ cmd: "library_add", source });
    },
    [librarySources, sendRpc],
  );
  const importLibraryFiles = useCallback(() => {
    void (async () => {
      const selected = await openDialog({
        multiple: true,
        directory: false,
      });
      const paths = Array.isArray(selected)
        ? selected
        : typeof selected === "string"
          ? [selected]
          : [];
      for (const path of paths) {
        addLibrarySource(
          filePathToLibrarySource(normalizeLibraryFilePath(path, state.settings?.workspaceDir)),
        );
      }
    })().catch((err) => {
      console.error("library file import failed", err);
    });
  }, [addLibrarySource, state.settings?.workspaceDir]);
  const addLibraryFilesFromMessage = useCallback(
    (text: string) => {
      for (const path of extractLibraryFileReferences(text, state.settings?.workspaceDir)) {
        addLibrarySource(filePathToLibrarySource(path));
      }
    },
    [addLibrarySource, state.settings?.workspaceDir],
  );
  const removeLibrarySource = useCallback(
    (id: string) => {
      sendRpc({ cmd: "library_remove", id });
    },
    [sendRpc],
  );
  const searchLibrarySources = useCallback(
    (query: string, nonce: number, topK = 6) =>
      sendRpc({ cmd: "source_search", query, nonce, topK }),
    [sendRpc],
  );
  const markOptimisticBusy = useCallback(() => {
    optimisticBusyRef.current = true;
  }, []);
  const sendWithRecovery = useCallback(
    (
      cmd: OutgoingCommand,
      opts: { clientId: string; restoreDraft?: string; restoreImages?: ImageAttachment[] },
      edit?: MessageEdit,
    ): void => {
      const prompt = {
        clientId: opts.clientId,
        text: opts.restoreDraft ?? "",
        attachments: opts.restoreImages,
      };
      // An undelivered edit belongs back on its source bubble, never in the composer.
      const recovery = edit
        ? { clientId: opts.clientId, restore: () => setMessageEdit((current) => current ?? edit) }
        : bindPromptRecovery(draftKey, prompt);
      const isPrompt = cmd.cmd === "user_input" || cmd.cmd === "ask_light";
      if (isPrompt && !edit) {
        rememberImageSubmission(
          draftKey,
          opts.clientId,
          { text: opts.restoreDraft ?? cmd.text, attachments: opts.restoreImages },
          { ask: cmd.cmd === "ask_light", plan: cmd.cmd === "user_input" && cmd.planOneShot },
        );
      }
      if (isPrompt) abortDraftRef.current = recovery;
      void sendRpc(cmd).catch((failure) => {
        if (!isDefinitelyUnsent(failure)) return;
        if (isPrompt && abortDraftRef.current !== recovery) return;
        optimisticBusyRef.current = false;
        dispatch({ t: "rpc_not_sent", clientId: opts.clientId });
        clearAbortDraft(opts.clientId);
        recovery.restore(opts.clientId);
      });
    },
    [clearAbortDraft, sendRpc, draftKey],
  );
  const isTabBusy = useCallback(() => state.busy || optimisticBusyRef.current, [state.busy]);

  const queryMentions = useCallback(
    (query: string, nonce: number) => sendRpc({ cmd: "mention_query", query, nonce }),
    [sendRpc],
  );
  const previewMention = useCallback(
    (path: string, nonce: number) => sendRpc({ cmd: "mention_preview", path, nonce }),
    [sendRpc],
  );
  const markMentionPicked = useCallback(
    (path: string) => sendRpc({ cmd: "mention_picked", path }),
    [sendRpc],
  );
  const previewFile = useCallback(
    (target: FilePreviewTarget) => {
      const workspaceDir = state.settings?.workspaceDir;
      ensureContextTabVisible();
      const tabId = openContextTab({
        mode: "preview",
        title: target.path.split(/[\\/]/).filter(Boolean).pop() || target.path,
        filePreview: null,
        filePreviewLoading: true,
        filePreviewError: null,
        filePreviewPath: target.path,
      });
      setFilePreview({ target, preview: null, loading: true, error: null });
      void readFilePreview(target.path, workspaceDir).then(
        (preview) => {
          setContextTabState((current) => ({
            ...current,
            tabs: current.tabs.map((tab) =>
              tab.id === tabId
                ? {
                    ...tab,
                    title: preview.name || tab.title,
                    filePreview: preview,
                    filePreviewLoading: false,
                    filePreviewError: null,
                    filePreviewPath: target.path,
                  }
                : tab,
            ),
          }));
          setFilePreview({ target, preview, loading: false, error: null });
        },
        (err) => {
          const message = err instanceof Error ? err.message : String(err);
          setContextTabState((current) => ({
            ...current,
            tabs: current.tabs.map((tab) =>
              tab.id === tabId
                ? {
                    ...tab,
                    filePreview: null,
                    filePreviewLoading: false,
                    filePreviewError: message,
                    filePreviewPath: target.path,
                  }
                : tab,
            ),
          }));
          setFilePreview({
            target,
            preview: null,
            loading: false,
            error: message,
          });
        },
      );
    },
    [ensureContextTabVisible, openContextTab, state.settings?.workspaceDir],
  );
  const openBrowserUrl = useCallback(
    (url: string) => {
      ensureContextTabVisible();
      browserRequestIdRef.current += 1;
      const request: BrowserOpenRequest = { id: browserRequestIdRef.current, url };
      openContextTab({
        mode: "browser",
        title: titleFromBrowserUrl(url),
        browserRequest: request,
      });
    },
    [ensureContextTabVisible, openContextTab],
  );
  const openSubagentSidebarTab = useCallback(
    (sessionName: string) => {
      const run = state.subagents.find((entry) => entry.sessionName === sessionName);
      if (!run) return;
      ensureContextTabVisible();
      const existing = contextTabState.tabs.find(
        (tab) =>
          tab.mode === "subagent" &&
          (tab.subagentRun?.sessionName === sessionName || tab.subagentRun?.runId === run.runId),
      );
      if (existing) {
        activateContextTab(existing.id);
        return;
      }
      openContextTab({
        mode: "subagent",
        title: run.task,
        subagentRun: run,
      });
    },
    [
      activateContextTab,
      contextTabState.tabs,
      ensureContextTabVisible,
      openContextTab,
      state.subagents,
    ],
  );
  useEffect(() => {
    setContextTabState((current) => {
      let changed = false;
      const tabs = current.tabs.map((tab) => {
        if (tab.mode !== "subagent" || !tab.subagentRun) return tab;
        const latest = state.subagents.find(
          (run) =>
            run.runId === tab.subagentRun?.runId ||
            (tab.subagentRun?.sessionName && run.sessionName === tab.subagentRun.sessionName),
        );
        if (!latest || latest === tab.subagentRun) return tab;
        changed = true;
        return {
          ...tab,
          title: latest.task || tab.title,
          subagentRun: latest,
        };
      });
      return changed ? { ...current, tabs } : current;
    });
  }, [state.subagents]);
  const revealLibraryFileSource = useCallback(
    (path: string) => {
      void revealFileInFolder(path, state.settings?.workspaceDir).catch((err) =>
        console.error("reveal library source failed", err),
      );
    },
    [state.settings?.workspaceDir],
  );
  const openLibrarySearch = useCallback(() => {
    setContextInfoOpen(false);
    setSourceSearchOpen(true);
  }, []);
  const openHtmlFileInBrowser = useCallback(
    (target: FilePreviewTarget) => {
      const absPath = resolveWorkspacePath(target.path, state.settings?.workspaceDir);
      openBrowserUrl(pathToFileUrl(absPath));
    },
    [openBrowserUrl, state.settings?.workspaceDir],
  );
  useEffect(() => {
    setFilePreview({
      target: null,
      preview: null,
      loading: false,
      error: null,
    });
    setContextTabState({ tabs: [], activeId: null, history: [] });
    setContextInfoOpen(false);
    setSourceSearchOpen(false);
  }, [state.currentSession, state.settings?.workspaceDir]);
  const showContextInfo = useCallback(() => {
    const next = nextContextInfoToggle({
      infoOpen: contextInfoOpen,
      sidebarCollapsed: ctxCollapsed,
    });
    if (next.collapseSidebar) onToggleCtx();
    if (next.infoOpen && !bottomCollapsed) onToggleBottom();
    setContextInfoOpen(next.infoOpen);
  }, [bottomCollapsed, contextInfoOpen, ctxCollapsed, onToggleBottom, onToggleCtx]);
  const toggleContextPanel = useCallback(() => {
    const next = nextContextSidebarToggle({
      infoOpen: contextInfoOpen,
      sidebarCollapsed: ctxCollapsed,
    });
    if (next.panelMode) openContextPanelMode(next.panelMode);
    setContextInfoOpen(next.infoOpen);
    if (ctxCollapsed && !bottomCollapsed) onToggleBottom();
    onToggleCtx();
  }, [
    bottomCollapsed,
    contextInfoOpen,
    ctxCollapsed,
    openContextPanelMode,
    onToggleBottom,
    onToggleCtx,
  ]);
  const toggleBottomPanel = useCallback(() => {
    const expandingBottom = bottomCollapsed;
    if (expandingBottom) {
      setContextInfoOpen(false);
      if (!ctxCollapsed) onToggleCtx();
    }
    onToggleBottom();
  }, [bottomCollapsed, ctxCollapsed, onToggleBottom, onToggleCtx]);
  useEffect(() => {
    registerRuntimeControls(tabId, {
      clearAbortDraft,
      finishPrompt,
      openSettingsCard: () => setSettingsCardOpen((open) => !open),
      openSettingsPage: openSettingsAt,
      openCommandPalette: () => setPaletteOpen(true),
      closeContextInfo: () => setContextInfoOpen(false),
      toggleContextPanel,
    });
    return () => registerRuntimeControls(tabId, null);
  }, [
    clearAbortDraft,
    finishPrompt,
    openSettingsAt,
    registerRuntimeControls,
    setPaletteOpen,
    tabId,
    toggleContextPanel,
  ]);
  const saveSettings = useCallback(
    (patch: SettingsPatch) => {
      const requestId = crypto.randomUUID();
      sendRpc({ cmd: "settings_save", requestId, ...patch });
      return requestId;
    },
    [sendRpc],
  );
  const applySettingsPatch = useCallback(
    (patch: SettingsPatch) => {
      const providerPatch = patch.expectedProviderVersion !== undefined || patch.baseUrl !== undefined ||
        patch.apiKey !== undefined || patch.providerDialect !== undefined || patch.vision !== undefined || patch.imageTransport !== undefined;
      if (!providerPatch) dispatch({ t: "settings_patch", patch });
      const requestId = saveSettings(patch);
      if (patch.promptPredictionsEnabled !== undefined) {
        setPredictionLocalOff(!patch.promptPredictionsEnabled);
        setPredictionPreferenceRequest(requestId);
      }
      return requestId;
    },
    [saveSettings],
  );
  const clearPrediction = useCallback(() => dispatch({ t: "dismiss_prediction" }), []);
  const predictionUi = usePromptPrediction({
    candidate: state.promptPrediction, active, ready: state.ready && draftIdentityReady, busy: state.busy,
    enabled: !predictionLocalOff && state.settings?.promptPredictionsEnabled !== false,
    blocked: speech.pending || settingsOpen || settingsCardOpen || state.pendingConfirms.length > 0 ||
      state.pendingChoices.length > 0 || state.pendingPlans.length > 0 || state.pendingPathAccess.length > 0 ||
      state.pendingCheckpoints.length > 0 || state.pendingRevisions.length > 0,
    hasDraft: !!draft || draftImages.length > 0 || !!pendingImageDraft || (dropIntakes[draftKey] ?? 0) > 0 || state.queuedSends.length > 0,
    transportAvailable: rpcTransportAvailable, send: sendRpc, clear: clearPrediction,
  });
  useEffect(() => {
    if (settingsOpen) {
      cancelSpeechDraft(draftKey);
      sendRpc({ cmd: "settings_get" });
      sendRpc({ cmd: "context_diagnostics_get" });
    }
    if (active) window.dispatchEvent(new Event("jupiter:speech-settings"));
  }, [settingsOpen, sendRpc, draftKey, active]);
  const loadQQSettings = useCallback(() => sendRpc({ cmd: "qq_status_get" }), [sendRpc]);
  const connectQQ = useCallback(() => sendRpc({ cmd: "qq_connect" }), [sendRpc]);
  const disconnectQQ = useCallback(() => sendRpc({ cmd: "qq_disconnect" }), [sendRpc]);
  const saveQQConfig = useCallback(
    (patch: { appId?: string; appSecret?: string; sandbox: boolean }) =>
      sendRpc({ cmd: "qq_config_save", ...patch }),
    [sendRpc],
  );
  const loadFeishuSettings = useCallback(() => sendRpc({ cmd: "feishu_status_get" }), [sendRpc]);
  const connectFeishu = useCallback(() => sendRpc({ cmd: "feishu_connect" }), [sendRpc]);
  const disconnectFeishu = useCallback(() => sendRpc({ cmd: "feishu_disconnect" }), [sendRpc]);
  const saveFeishuConfig = useCallback(
    (patch: { appId?: string; appSecret?: string; requireMentionInGroup?: boolean }) =>
      sendRpc({ cmd: "feishu_config_save", ...patch }),
    [sendRpc],
  );
  const loadDingTalkSettings = useCallback(
    () => sendRpc({ cmd: "dingtalk_status_get" }),
    [sendRpc],
  );
  const connectDingTalk = useCallback(() => sendRpc({ cmd: "dingtalk_connect" }), [sendRpc]);
  const disconnectDingTalk = useCallback(() => sendRpc({ cmd: "dingtalk_disconnect" }), [sendRpc]);
  const saveDingTalkConfig = useCallback(
    (patch: { clientId?: string; clientSecret?: string; requireMentionInGroup?: boolean }) =>
      sendRpc({ cmd: "dingtalk_config_save", ...patch }),
    [sendRpc],
  );
  const testProvider = useCallback(
    (input: {
      baseUrl: string;
      apiKey?: string;
      model: string;
      providerDialect: "auto" | "deepseek" | "openai-compatible";
      expectedProviderVersion?: string;
    }) => {
      const requestId = crypto.randomUUID();
      sendRpc({ cmd: "provider_test", requestId, ...input });
      return requestId;
    },
    [sendRpc],
  );
  const signOutApiKey = useCallback(() => sendRpc({ cmd: "settings_sign_out" }), [sendRpc]);
  const providerDraft = useProviderSettingsDraft(state.settings, state.settingsSaveResult, state.providerTestResult,
    { saves: state.settingsSaveResults, probes: state.providerTestResults, disconnected: state.providerConnectionLost });
  const refreshOptionalComponents = useCallback(
    () => sendRpc({ cmd: "optional_components_get" }),
    [sendRpc],
  );
  const refreshArchivedSessions = useCallback(
    () => sendRpc({ cmd: "session_list_archived" }),
    [sendRpc],
  );
  const scanStorage = useCallback(() => sendRpc({ cmd: "storage_scan" }), [sendRpc]);
  const cleanStorage = useCallback(
    (itemIds: string[]) => sendRpc({ cmd: "storage_cleanup", itemIds }),
    [sendRpc],
  );
  const addMcpSpec = useCallback(
    (spec: string) => sendRpc({ cmd: "mcp_specs_add", spec }),
    [sendRpc],
  );
  const removeMcpSpec = useCallback(
    (spec: string) => sendRpc({ cmd: "mcp_specs_remove", spec }),
    [sendRpc],
  );
  const enableMcpSpec = useCallback(
    (name: string) => sendRpc({ cmd: "mcp_specs_enable", name }),
    [sendRpc],
  );
  const disableMcpSpec = useCallback(
    (name: string) => sendRpc({ cmd: "mcp_specs_disable", name }),
    [sendRpc],
  );
  const reconnectMcpSpecs = useCallback(() => sendRpc({ cmd: "mcp_specs_reconnect" }), [sendRpc]);
  const addSkillPath = useCallback(
    (path: string) => sendRpc({ cmd: "skill_path_add", path }),
    [sendRpc],
  );
  const removeSkillPath = useCallback(
    (path: string) => sendRpc({ cmd: "skill_path_remove", path }),
    [sendRpc],
  );
  const createSkill = useCallback(
    (name: string, scope: "project" | "global") => sendRpc({ cmd: "skill_create", name, scope }),
    [sendRpc],
  );
  const setSkillModel = useCallback(
    (name: string, model: "flash" | "pro" | null) =>
      sendRpc({ cmd: "skill_model_set", name, model }),
    [sendRpc],
  );
  const newChat = useCallback(() => {
    if (!isTabBusy()) clearAbortDraft();
    setOneShotPlanArmed(false);
    setAskArmed(false);
    sendRpc({ cmd: "new_chat", openInNewTab: isTabBusy() });
    if (!isTabBusy()) dispatch({ t: "clear" });
  }, [clearAbortDraft, isTabBusy, sendRpc]);

  const pickWorkspace = useCallback(async () => {
    try {
      const picked = await openDialog({
        directory: true,
        multiple: false,
        title: t("workdir.title"),
        defaultPath: state.settings?.workspaceDir,
      });
      if (typeof picked === "string" && picked.length > 0) {
        clearAbortDraft();
        saveSettings({ workspaceDir: picked });
      }
    } catch (err) {
      console.error("pickWorkspace failed", err);
    }
  }, [clearAbortDraft, saveSettings, state.settings?.workspaceDir]);

  const flashToast = useCallback((msg: string, opts?: { yolo?: boolean; duration?: number }) => {
    setToast({ msg, yolo: opts?.yolo });
    window.setTimeout(() => setToast(null), opts?.duration ?? 1600);
  }, []);
  useEffect(() => {
    if (!predictionPreferenceRequest) return;
    const result = state.settingsSaveResults?.[predictionPreferenceRequest];
    const failed = () => {
      setPredictionLocalOff(true);
      setPredictionPreferenceRequest(null);
      flashToast(t("composer.predictionSaveFailed"), { duration: 6000 });
    };
    if (result?.settings?.status === "success") {
      setPredictionPreferenceRequest(null);
      return;
    }
    if (result && result.settings?.status !== "pending") { failed(); return; }
    const timer = window.setTimeout(failed, 15_000);
    return () => window.clearTimeout(timer);
  }, [predictionPreferenceRequest, state.settingsSaveResults, flashToast]);
  useEffect(() => {
    const result = state.sessionActionResult;
    if (!result) return;
    if (result.ok) {
      flashToast(result.action === "copy" ? t("app.toast.copiedMd") : t("app.toast.exportedMd"));
    } else {
      flashToast(
        result.action === "copy"
          ? t("app.toast.copyFailed", { error: result.error ?? "unknown error" })
          : t("app.toast.exportFailed", { error: result.error ?? "unknown error" }),
      );
    }
    dispatch({ t: "clear_session_action_result", requestId: result.requestId });
  }, [flashToast, state.sessionActionResult]);

  const applyReasoningEffort = useCallback(
    (selection: "off" | Settings["reasoningEffort"]) => {
      const choices = state.settings?.reasoningChoices ?? [];
      const resolved = parseReasoningSelection(selection, choices);
      if (resolved === "off") {
        applySettingsPatch({ thinkingEnabled: false });
      } else {
        applySettingsPatch({ thinkingEnabled: true, reasoningEffort: resolved });
      }
      if (shouldShowSettingsChangeToast("reasoningEffort")) {
        flashToast(
          t("app.toast.effortSwitched", {
            effort: displayReasoningSelection(resolved, choices),
          }),
        );
      }
    },
    [applySettingsPatch, flashToast, state.settings?.reasoningChoices],
  );

  const applyEditMode = useCallback(
    (mode: Settings["editMode"]) => {
      applySettingsPatch({ editMode: mode });
      if (mode === "yolo" && shouldShowSettingsChangeToast("editMode")) {
        flashToast(t("app.yolo.toast"), { yolo: true, duration: 3000 });
      } else if (shouldShowSettingsChangeToast("editMode")) {
        flashToast(t("app.toast.modeSwitched", { mode: t(`editMode.${mode}` as any) }));
      }
    },
    [applySettingsPatch, flashToast],
  );

  const applySlashSettingsCommand = useCallback(
    (command: SlashSettingsCommand) => {
      if (command.type === "reasoningEffort") {
        applyReasoningEffort(command.reasoningEffort);
      } else {
        applyEditMode(command.editMode);
      }
    },
    [applyEditMode, applyReasoningEffort],
  );

  // Drag-and-drop: dropping files/folders onto the window inserts them
  // as @-mentions in the draft (relative to workspaceDir when inside it).
  // activeRef gates the handler — without it, a single drop hits every
  // mounted tab's draft (issue #1027, exposed once #1063 restored tabs).
  const dropActiveRef = useRef(active);
  useEffect(() => {
    dropActiveRef.current = active;
  }, [active]);
  useEffect(() => {
    if (document.documentElement.dataset.hostPlatform === "android" &&
        (!active || !state.ready || !draftStorageReady)) return;
    const ws = state.settings?.workspaceDir;
    let unlisten: (() => void) | null = null;
    let cancelled = false;
    void (async () => {
      try {
        const mod = await import("@tauri-apps/api/webview");
        if (cancelled) return;
        const webview = mod.getCurrentWebview();
        const handle = await webview.onDragDropEvent((event) => {
          if (!dropActiveRef.current) return;
          if (event.payload.type === "enter") {
            document.body.style.setProperty("--drop-overlay-label", `"${t("dragDrop.overlay")}"`);
            document.body.dataset.dragOver = "1";
            return;
          }
          if (event.payload.type === "leave") {
            delete document.body.dataset.dragOver;
            return;
          }
          if (event.payload.type !== "drop") return;
          delete document.body.dataset.dragOver;
          const initialPaths = event.payload.paths ?? [];
          const drop = event.payload as typeof event.payload & {
            files?: File[]; text?: string; intakeId?: string; complete?: (persistDraft: () => void) => void;
          };
          const webFiles = drop.files ?? [];
          const sharedText = drop.text ?? "";
          if (drop.intakeId && intakePersisted(drop.intakeId)) {
            drop.complete?.(() => {
              if (!intakePersisted(drop.intakeId!)) throw new Error("Android share draft receipt is missing");
            });
            return Promise.resolve();
          }
          if (!initialPaths.length && !webFiles.length && !sharedText) return;
          if (initialPaths.length + webFiles.length + draftImages.length > 12) {
            flashToast(
              getLang() === "zh-CN" ? "一次最多添加 12 个附件" : "At most 12 attachments per drop",
            );
            return drop.intakeId ? Promise.resolve() : undefined;
          }
          setDropIntakes((counts) => ({ ...counts, [draftKey]: (counts[draftKey] ?? 0) + 1 }));
          const uploadedTokens: string[] = [];
          // The bound draft setters belong to the session active at drop time.
          return (async () => {
            const paths = [...initialPaths];
            const webImages = new Set<string>();
            for (const file of webFiles) {
              const path = await invoke<string>("web_upload_file", { file });
              if (drop.intakeId && /^jupiter-file:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(path)) uploadedTokens.push(path);
              paths.push(path);
              if (file.type.startsWith("image/")) webImages.add(path);
            }
            const imagePaths = paths.filter(
              (path) => webImages.has(path) || /^jupiter-image:/.test(path) || /\.(png|jpe?g|webp|gif)$/i.test(path),
            );
            const images: ImageAttachment[] = [];
            for (const path of imagePaths.slice(0, 12)) images.push(await importImage(path, tabId));
            const mentions = paths
              .filter((path) => !imagePaths.includes(path))
              .map((p) => {
                const norm = p.replace(/\\/g, "/");
                if (ws) {
                  const wsNorm = ws.replace(/\\/g, "/").replace(/\/+$/, "");
                  if (norm === wsNorm || norm.startsWith(`${wsNorm}/`)) {
                    return norm.slice(wsNorm.length).replace(/^\/+/, "") || ".";
                  }
                }
                return norm;
              });
            const appendImages = (current: ImageAttachment[]) => {
              const next = [...current, ...images.filter((image) => !current.some((item) => item.id === image.id))];
              if (drop.intakeId && next.length > 12) throw new Error("At most 12 attachments per drop");
              return next.slice(0, 12);
            };
            const appendText = (d: string) => {
              const text = sharedText ? `${d}${d ? "\n" : ""}${sharedText}` : d;
              const prefix = text.trim() ? `${text.replace(/\s+$/, "")} ` : "";
              const next = mentions.length ? `${prefix}${mentions.map((m) => `@${m}`).join(" ")} ` : text;
              if (drop.intakeId && next.length > 2 * 1024 * 1024) throw new Error("Android share draft is too large");
              return next;
            };
            if (drop.intakeId) {
              let applied = false;
              setDraftIntake(drop.intakeId, (current) => {
                const next = { ...current, text: appendText(current.text), attachments: appendImages(current.attachments ?? []) };
                applied = true;
                return next;
              });
              if (!applied) throw new Error("Android share draft setter did not complete");
              drop.complete?.(() => {
                if (!intakePersisted(drop.intakeId!)) throw new Error("Android share draft receipt is missing");
              });
            } else {
              if (images.length) setDraftImages(appendImages);
              if (sharedText || mentions.length) setDraft(appendText);
            }
            for (const m of mentions) markMentionPicked(m);
            composerRef.current?.focus();
          })()
            .catch(async (error) => {
              let cleanupError: unknown;
              if (drop.intakeId) {
                for (const path of uploadedTokens) {
                  try {
                    // Receipt persistence transfers ownership to the draft, even if later UI/ack work fails.
                    if (intakePersisted(drop.intakeId)) break;
                    await invoke("web_upload_remove", { path });
                  } catch (failure) {
                    cleanupError = failure;
                  }
                }
              }
              flashToast(`Image/file attachment failed: ${(error as Error).message}${cleanupError ? `; upload cleanup failed: ${String(cleanupError)}` : ""}`);
            })
            .finally(() =>
              setDropIntakes((counts) => ({
                ...counts,
                [draftKey]: Math.max(0, (counts[draftKey] ?? 1) - 1),
              })),
            );
        });
        if (cancelled) handle();
        else unlisten = handle;
      } catch (err) {
        console.error("drag-drop listen failed", err);
      }
    })();
    return () => {
      cancelled = true;
      unlisten?.();
      delete document.body.dataset.dragOver;
    };
  }, [
    state.settings?.workspaceDir,
    markMentionPicked,
    setDraft,
    setDraftImages,
    setDraftIntake,
    intakePersisted,
    tabId,
    flashToast,
    draftKey,
    draftImages.length,
    active,
    state.ready,
    draftStorageReady,
  ]);

  const send = useCallback(
    (override?: string, payload?: ComposerSendPayload, edit?: MessageEdit) => {
      const sendOptimisticRpc = (cmd: OutgoingCommand, opts: Parameters<typeof sendWithRecovery>[1]) =>
        sendWithRecovery(cmd, opts, edit);
      if (!edit) cancelSpeechDraft(draftKey);
      const text = (override ?? draft).trim();
      const hiddenMentions = payload?.hiddenMentions?.filter(Boolean) ?? [];
      const images = payload?.attachments ?? [];
      const imagePaths = images.map((image) => imageToken(image.id));
      if (
        (!text && hiddenMentions.length === 0 && images.length === 0) ||
        !state.ready ||
        !draftIdentityReady ||
        !rpcTransportAvailable ||
        state.busy ||
        optimisticBusyRef.current ||
        dropIntakes[draftKey]
      )
        return;
      if (images.length && !state.settings?.supportsImages) {
        dispatch({
          t: "push_status",
          text:
            getLang() === "zh-CN"
              ? "请先选择支持图片的模型，附件已保留。"
              : "Select a vision model first. Your attachments have been kept.",
        });
        return;
      }
      if (images.length && text.startsWith("/") && !/^\/(ask|plan)\s+\S/.test(text)) {
        dispatch({
          t: "push_status",
          text: "Images can accompany a message, /ask question, or /plan task. Remove the other slash command before sending.",
        });
        return;
      }

      const settingsCommand = parseSlashSettingsCommand(text);
      if (settingsCommand) {
        applySlashSettingsCommand(settingsCommand);
        if (override === undefined) setDraft("");
        return true;
      }

      const oneShotPlanCommand = parseOneShotPlanCommand(text);
      if (oneShotPlanCommand) {
        if (oneShotPlanCommand.type === "arm") {
          setOneShotPlanArmed(true);
          dispatch({
            t: "push_status",
            text:
              getLang() === "zh-CN"
                ? "▸ /plan 已开启：下一条普通消息只生成计划/spec，不执行；确认后下一轮再执行。"
                : "▸ /plan armed: the next normal message will produce a spec/plan only. It will not execute until you approve in a later message.",
          });
          if (override === undefined) setDraft("");
          return true;
        }
        if (oneShotPlanCommand.type === "cancel") {
          setOneShotPlanArmed(false);
          dispatch({
            t: "push_status",
            text: getLang() === "zh-CN" ? "▸ /plan 已取消。" : "▸ /plan cancelled.",
          });
          if (override === undefined) setDraft("");
          return true;
        }

        const clientId =
          payload?.clientId ??
          imageSubmissionId(draftKey, { text, attachments: images }) ??
          `plan-${crypto.randomUUID()}`;
        const planText = hiddenMentions.length
          ? `${oneShotPlanCommand.text}\n\n${hiddenMentions.map((mention) => `@${mention}`).join(" ")}`
          : oneShotPlanCommand.text;
        if (!edit) setOneShotPlanArmed(false);
        markOptimisticBusy();
        dispatch({ t: "send_user", text: planText, clientId, attachments: images });
        sendOptimisticRpc(
          {
            cmd: "user_input",
            text: planText,
            clientId,
            planOneShot: true,
            imagePaths,
          },
          { clientId, restoreImages: images, restoreDraft: planText },
        );
        if (override === undefined) setDraftImages([]);
        if (override === undefined) setDraft("");
        return true;
      }

      // /btw <question> — route to side-question RPC instead of user_input.
      // Empty payload used to silently swallow the keystroke (#1370); surface
      // the usage hint as a status message so the user knows what's expected.
      // The full /btw line is echoed via send_user so the typed text appears
      // immediately and busy=true gives a thinking indicator while the side
      // call runs (#1470).
      const btwMatch = /^\/btw(?:\s+([\s\S]+))?$/.exec(text);
      if (btwMatch) {
        const question = btwMatch[1]?.trim() ?? "";
        if (!question) {
          dispatch({ t: "push_status", text: t("app.btwUsage") });
          if (override === undefined) setDraft("/btw ");
          return;
        }
        const clientId = `btw-${Date.now()}`;
        markOptimisticBusy();
        dispatch({ t: "send_user", text, clientId, rollbackable: false });
        sendOptimisticRpc(
          { cmd: "btw", text: question, clientId },
          { clientId, ...(override === undefined ? { restoreDraft: text } : {}) },
        );
        if (override === undefined) setDraft("");
        return true;
      }

      const askMatch = /^\/ask(?:\s+([\s\S]+))?$/.exec(text);
      if (askMatch) {
        const question = askMatch[1]?.trim() ?? "";
        if (!question) {
          dispatch({
            t: "push_status",
            text: getLang() === "zh-CN" ? "▸ 用法：/ask 你的问题" : "▸ Usage: /ask your question",
          });
          if (override === undefined) setDraft("/ask ");
          return;
        }
        if (hiddenMentions.length > 0) {
          dispatch({
            t: "push_status",
            text:
              getLang() === "zh-CN"
                ? "询问模式不能读取普通文件，请切换到 Agent 模式；附件已保留。"
                : "Ask mode cannot read ordinary files. Switch to Agent mode; your attachments were kept.",
          });
          return;
        }
        const clientId =
          payload?.clientId ??
          imageSubmissionId(draftKey, { text, attachments: images }) ??
          `ask-${crypto.randomUUID()}`;
        if (!edit) setAskArmed(false);
        markOptimisticBusy();
        dispatch({ t: "send_user", text: question, clientId, attachments: images });
        sendOptimisticRpc(
          { cmd: "ask_light", text: question, clientId, imagePaths },
          { clientId, restoreImages: images, restoreDraft: text },
        );
        if (override === undefined) setDraftImages([]);
        if (override === undefined) setDraft("");
        return true;
      }

      if (/^\/compact(?:\s|$)/.test(text)) {
        dispatch({ t: "push_status", text: t("app.compact.starting"), activity: "compaction" });
        sendRpc({ cmd: "compact_history" });
        if (override === undefined) setDraft("");
        return true;
      }

      const slash = parseDesktopSlash(text);
      if (slash) {
        if (isKnownDesktopCliSlash(slash.cmd)) {
          const clientId = `slash-${Date.now()}`;
          markOptimisticBusy();
          dispatch({ t: "send_user", text, clientId, rollbackable: false });
          sendOptimisticRpc(
            { cmd: "slash", text, clientId },
            { clientId, ...(override === undefined ? { restoreDraft: text } : {}) },
          );
          if (override === undefined) setDraft("");
          return true;
        }
      }

      const skillMatch = text.match(/^\/([a-zA-Z0-9_-]+)(\s+.*)?$/);
      if (skillMatch) {
        const [, name, args] = skillMatch;
        if (name === "search-engine" || name === "se") {
          openSettingsAt("mcp");
          if (override === undefined) setDraft("");
          return true;
        }
        if (name === "skill" || name === "skills") {
          openSettingsAt("skills");
          if (override === undefined) setDraft("");
          return true;
        }
        const skill = state.skills.find((s) => s.name === name);
        if (skill) {
          const clientId = `skill-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
          const trimmedArgs = args?.trim() ?? "";
          markOptimisticBusy();
          dispatch({
            t: "start_skill",
            skill: { name: skill.name, runAs: skill.runAs },
            args: trimmedArgs,
            clientId,
          });
          sendOptimisticRpc(
            {
              cmd: "skill_run",
              name: skill.name,
              args: trimmedArgs || undefined,
            },
            { clientId, ...(override === undefined ? { restoreDraft: text } : {}) },
          );
          if (override === undefined) setDraft("");
          return true;
        }
      }

      const clientId =
        payload?.clientId ??
        imageSubmissionId(draftKey, { text, attachments: images }) ??
        `c-${crypto.randomUUID()}`;
      const askFirst = payload?.ask ?? askArmed;
      if (askFirst) {
        if (hiddenMentions.length > 0) {
          dispatch({
            t: "push_status",
            text:
              getLang() === "zh-CN"
                ? "询问模式不能读取普通文件，请切换到 Agent 模式；附件已保留。"
                : "Ask mode cannot read ordinary files. Switch to Agent mode; your attachments were kept.",
          });
          return;
        }
        if (!edit) setAskArmed(false);
        markOptimisticBusy();
        dispatch({ t: "send_user", text, clientId, attachments: images });
        sendOptimisticRpc(
          { cmd: "ask_light", text, clientId, imagePaths },
          { clientId, restoreImages: images, restoreDraft: text },
        );
        if (override === undefined) setDraftImages([]);
        if (override === undefined) setDraft("");
        return true;
      }
      const planFirst = payload?.plan ?? oneShotPlanArmed;
      if (!edit && oneShotPlanArmed) setOneShotPlanArmed(false);
      const hiddenMentionText = hiddenMentions.map((mention) => `@${mention}`).join(" ");
      const wireText = text
        ? hiddenMentionText
          ? `${text}\n\n${hiddenMentionText}`
          : text
        : hiddenMentionText;
      const displayText =
        text ||
        (hiddenMentions.length > 0
          ? getLang() === "zh-CN"
            ? "文件附件"
            : "File attachment"
          : getLang() === "zh-CN"
            ? "图片附件"
            : "Image attachment");
      addLibraryFilesFromMessage(wireText);
      markOptimisticBusy();
      dispatch({ t: "send_user", text: displayText, clientId, attachments: images });
      sendOptimisticRpc(
        {
          cmd: "user_input",
          text: wireText,
          displayText,
          clientId,
          planOneShot: planFirst,
          imagePaths,
        },
        {
          clientId,
          restoreImages: images,
          restoreDraft: text || hiddenMentionText,
        },
      );
      if (override === undefined) setDraftImages([]);
      if (override === undefined) setDraft("");
      return true;
    },
    [
      draft,
      state.ready,
      state.busy,
      state.skills,
      rpcTransportAvailable,
      sendRpc,
      sendWithRecovery,
      draftIdentityReady,
      markOptimisticBusy,
      addLibraryFilesFromMessage,
      applySlashSettingsCommand,
      openSettingsAt,
      oneShotPlanArmed,
      askArmed,
      setDraft,
      setDraftImages,
      state.settings?.supportsImages,
      dropIntakes,
      draftKey,
    ],
  );

  const abort = useCallback(() => {
    setOneShotPlanArmed(false);
    setAskArmed(false);
    sendRpc({ cmd: "abort" });
  }, [sendRpc]);

  const prioritizeQueuedSend = useCallback(
    (index: number) => {
      if (!state.queuedSends[index]) return;
      dispatch({ t: "prioritize_queued_send", index });
      if (state.busy) sendRpc({ cmd: "abort" });
    },
    [sendRpc, state.busy, state.queuedSends],
  );

  useEffect(() => {
    if (!state.busy) clearAbortDraft();
  }, [clearAbortDraft, state.busy]);

  const clearConversation = useCallback(() => {
    clearAbortDraft();
    setOneShotPlanArmed(false);
    dispatch({ t: "clear" });
  }, [clearAbortDraft]);

  // When /retry returns the last user text, set it as the composer draft
  useEffect(() => {
    if (state.retryNonce > 0 && state.retryText !== undefined) {
      setDraft(state.retryText);
      setDraftImages(state.retryAttachments ?? []);
      composerRef.current?.focus();
    }
    // Only fire when retryNonce changes — retryText alone would re-fire on re-renders
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.retryNonce]);

  const retryApiFailure = useCallback(
    (id: string, turn: number) => {
      dispatch({ t: "begin_error_retry", id, turn });
      void sendRpc({ cmd: "retry_api" }).catch(() => {
        dispatch({ t: "set_busy", busy: false });
      });
    },
    [sendRpc],
  );

  const rollbackToMessage = useCallback(
    (turn: number, role: "user" | "assistant") => {
      clearAbortDraft();
      sendRpc({ cmd: "rollback_to_turn", turn, role, historyGeneration: state.history?.generation });
    },
    [clearAbortDraft, sendRpc, state.history?.generation],
  );
  const loadFullTurn = useCallback(
    (turn: number) => {
      const messages = state.messages.filter(
        (message) =>
          (message.kind === "user" || message.kind === "assistant") && message.turn === turn,
      );
      if (
        messages.length &&
        messages.every(
          (message) =>
            !(
              (message.kind === "user" || message.kind === "assistant") &&
              (message.displayTruncated || message.historyOmission)
            ),
        )
      ) {
        dispatch({ t: "expand_turn", turn });
        return;
      }
      if (!state.currentSession) return;
      turnLoadRequestIdRef.current += 1;
      const requestId = `turn-${tabId}-${turn}-${turnLoadRequestIdRef.current}`;
      dispatch({ t: "begin_turn_load", turn, requestId });
      void sendRpc({
        cmd: "session_turn_load",
        name: state.currentSession,
        turn,
        requestId,
        sessionId: state.currentSessionId,
        bindingId: state.bindingId,
        generation: state.history?.generation,
      }).catch(() => dispatch({ t: "cancel_turn_load", turn, requestId }));
    },
    [sendRpc, state.currentSession, state.currentSessionId, state.bindingId, state.history?.generation, state.messages, tabId],
  );
  const copyFullTurn = useCallback(
    (turn: number) => {
      if (!state.currentSession) return Promise.reject(new Error("no active session"));
      sessionActionRequestIdRef.current += 1;
      return sendRpc({
        cmd: "session_copy",
        name: state.currentSession,
        turn,
        requestId: `copy-${tabId}-${sessionActionRequestIdRef.current}`,
        labels: {
          user: t("app.exportUserLabel"),
          assistant: "Jupiter",
          reasoning: t("app.exportReasoningSummary"),
          tool: t("app.exportToolLabel"),
        },
      });
    },
    [sendRpc, state.currentSession, tabId],
  );

  useEffect(() => {
    if (!state.busy) optimisticBusyRef.current = false;
  }, [state.busy]);
  useEffect(() => {
    if (
      state.busy ||
      optimisticBusyRef.current ||
      !state.ready ||
      !draftStorageReady ||
      !rpcTransportAvailable ||
      state.queuedSends.length === 0 ||
      queueHydratedKey.current !== draftKey
    )
      return;
    const next = state.queuedSends[0];
    if (!next) return;
    const accepted = typeof next === "string" ? send(next) : send(next.text, next.payload);
    if (accepted) dispatch({ t: "shift_queued_send" });
  }, [rpcTransportAvailable, state.busy, state.ready, state.queuedSends, send, draftKey, draftStorageReady]);
  const sendSideChat = useCallback(
    (text: string) => {
      const next = nextSideChatSend({ text, ready: state.ready && rpcTransportAvailable });
      if (!next) return;
      const id = `side-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      dispatch({ t: "side_chat_sent", id, question: next.question });
      sendRpc({ cmd: "btw", text: next.question, clientId: id });
    },
    [rpcTransportAvailable, sendRpc, state.ready],
  );

  useEffect(() => {
    const currentSnapshot: ApprovalSnapshot = {
      confirms: state.pendingConfirms.map((c) => ({
        id: c.id,
        command: c.command,
      })),
      pathAccess: state.pendingPathAccess.map((p) => ({
        id: p.id,
        path: p.path,
        intent: p.intent,
      })),
      choices: state.pendingChoices.map((c) => ({
        id: c.id,
        question: c.question,
      })),
      plans: state.pendingPlans.map((p) => ({
        id: p.id,
        summary: p.summary,
        plan: p.plan,
      })),
      checkpoints: state.pendingCheckpoints.map((c) => ({
        id: c.id,
        title: c.title,
        result: c.result,
      })),
      revisions: state.pendingRevisions.map((r) => ({
        id: r.id,
        summary: r.summary,
        reason: r.reason,
      })),
    };
    const previousSnapshot = previousApprovalSnapshotRef.current;
    const wasBusy = wasBusyRef.current;
    const busyDurationMs =
      wasBusy && !state.busy && busyStartedAtRef.current
        ? Date.now() - busyStartedAtRef.current
        : 0;

    if (state.busy && busyStartedAtRef.current === null) {
      busyStartedAtRef.current = Date.now();
    } else if (!state.busy) {
      busyStartedAtRef.current = null;
    }

    previousApprovalSnapshotRef.current = currentSnapshot;
    wasBusyRef.current = state.busy;

    void getCurrentWindow()
      .isFocused()
      .catch(() => true)
      .then((focused) => {
        if (
          shouldShowCompletionToast({
            wasBusy,
            isBusy: state.busy,
            busyDurationMs,
            focused,
          })
        ) {
          flashToast(t("app.toast.taskComplete"), { duration: 2400 });
        }
        const notifications = deriveDesktopNotifications({
          previous: previousSnapshot,
          current: currentSnapshot,
          wasBusy,
          isBusy: state.busy,
          busyDurationMs,
          focused,
        });
        void dispatchDesktopNotifications(notifications, {
          isFocused: async () => focused,
          isPermissionGranted: isNotificationPermissionGranted,
          requestPermission: requestNotificationPermission,
          sendNotification,
        });
      });
  }, [
    flashToast,
    state.busy,
    state.pendingChoices,
    state.pendingCheckpoints,
    state.pendingConfirms,
    state.pendingPathAccess,
    state.pendingPlans,
    state.pendingRevisions,
  ]);

  const submitApprovalResponse = useCallback(
    (key: string, cmd: OutgoingCommand, resolve: () => void) => {
      if (!rpcTransportAvailable || pendingApprovalResponsesRef.current.has(key)) return;
      const nextPending = new Set(pendingApprovalResponsesRef.current);
      nextPending.add(key);
      pendingApprovalResponsesRef.current = nextPending;
      setPendingApprovalResponses(nextPending);
      void sendRpc(cmd).then(
        () => {
          const settled = new Set(pendingApprovalResponsesRef.current);
          settled.delete(key);
          pendingApprovalResponsesRef.current = settled;
          setPendingApprovalResponses(settled);
          resolve();
        },
        () => {
          // Delivery is unknown. Keep the approval visibly locked until a
          // domain event or rpc:exit proves what happened.
        },
      );
    },
    [rpcTransportAvailable, sendRpc],
  );

  useEffect(() => {
    const live = new Set<string>([
      ...state.pendingConfirms.map((item) => approvalResponseKey("confirm", item.id)),
      ...state.pendingPathAccess.map((item) => approvalResponseKey("path", item.id)),
      ...state.pendingChoices.map((item) => approvalResponseKey("choice", item.id)),
      ...state.pendingPlans.map((item) => approvalResponseKey("plan", item.id)),
      ...state.pendingCheckpoints.map((item) => approvalResponseKey("checkpoint", item.id)),
      ...state.pendingRevisions.map((item) => approvalResponseKey("revision", item.id)),
    ]);
    const nextPending = new Set(
      [...pendingApprovalResponsesRef.current].filter((key) => live.has(key)),
    );
    if (
      nextPending.size === pendingApprovalResponsesRef.current.size &&
      [...nextPending].every((key) => pendingApprovalResponsesRef.current.has(key))
    )
      return;
    pendingApprovalResponsesRef.current = nextPending;
    setPendingApprovalResponses(nextPending);
  }, [
    state.pendingCheckpoints,
    state.pendingChoices,
    state.pendingConfirms,
    state.pendingPathAccess,
    state.pendingPlans,
    state.pendingRevisions,
  ]);

  const resolveConfirm = useCallback(
    (id: number, response: ConfirmationChoice) => {
      submitApprovalResponse(
        approvalResponseKey("confirm", id),
        { cmd: "confirm_response", id, response },
        () => dispatch({ t: "resolve_confirm", id }),
      );
    },
    [submitApprovalResponse],
  );
  const onApproveConfirm = useCallback(
    (id: number) => resolveConfirm(id, { type: "run_once" }),
    [resolveConfirm],
  );
  const onRejectConfirm = useCallback(
    (id: number) => resolveConfirm(id, { type: "deny" }),
    [resolveConfirm],
  );
  const onAlwaysAllowConfirm = useCallback(
    (id: number, prefix: string) => resolveConfirm(id, { type: "always_allow", prefix }),
    [resolveConfirm],
  );
  const resolvePathAccess = useCallback(
    (id: number, response: ConfirmationChoice) => {
      submitApprovalResponse(
        approvalResponseKey("path", id),
        { cmd: "confirm_response", id, response },
        () => dispatch({ t: "resolve_path_access", id }),
      );
    },
    [submitApprovalResponse],
  );
  const resolveChoice = useCallback(
    (id: number, response: ChoiceVerdict) => {
      submitApprovalResponse(
        approvalResponseKey("choice", id),
        { cmd: "choice_response", id, response },
        () => dispatch({ t: "resolve_choice", id }),
      );
    },
    [submitApprovalResponse],
  );
  const resolvePlan = useCallback(
    (id: number, response: PlanVerdict) => {
      submitApprovalResponse(
        approvalResponseKey("plan", id),
        { cmd: "plan_response", id, response },
        () => dispatch({ t: "resolve_plan", id, verdict: response }),
      );
    },
    [submitApprovalResponse],
  );
  const resolveCheckpoint = useCallback(
    (id: number, response: CheckpointVerdict) => {
      submitApprovalResponse(
        approvalResponseKey("checkpoint", id),
        { cmd: "checkpoint_response", id, response },
        () => dispatch({ t: "resolve_checkpoint", id, verdict: response }),
      );
    },
    [submitApprovalResponse],
  );
  const resolveRevision = useCallback(
    (id: number, response: RevisionVerdict) => {
      submitApprovalResponse(
        approvalResponseKey("revision", id),
        { cmd: "revision_response", id, response },
        () => dispatch({ t: "resolve_revision", id, verdict: response }),
      );
    },
    [submitApprovalResponse],
  );

  const projectTranscript = useMemo(() => createTranscriptProjector<ChatMessage>(), []);
  const messageItems = useMemo(
    () => projectTranscript(state.messages, new Set(state.expandedTurns)),
    [state.messages, state.expandedTurns],
  );
  const jumpMessages = useMemo(() => {
    const used = new Set<number>();
    let last = state.messages.reduce((max, row) => row.kind === "user" ? Math.max(max, row.turn) : max, 0);
    // A live branch may still have a provisional display number already used
    // by a newly committed turn. Keep JumpBar's existing numeric interface.
    return state.messages.map((row) => {
      if (row.kind !== "user") return row;
      if (used.has(row.turn)) return { ...row, turn: ++last };
      used.add(row.turn);
      return row;
    });
  }, [state.messages]);
  const transcriptFollowRef = useRef(true);
  const historyPageInFlightRef = useRef(false);
  const readingOlderHistoryRef = useRef(false);
  const historyPageRequestIdRef = useRef(0);
  useEffect(() => {
    historyPageInFlightRef.current = Boolean(state.history?.pending);
  }, [state.history?.pending]);
  const followFrameIdsRef = useRef<number[]>([]);

  const [showJumpButton, setShowJumpButton] = useState(false);
  const cancelScheduledTranscriptFollow = useCallback(() => {
    for (const id of followFrameIdsRef.current) window.cancelAnimationFrame(id);
    followFrameIdsRef.current = [];
  }, []);
  const requestTranscriptFollow = useCallback(
    (smooth = false, followUpFrames = 8) => {
      if (!transcriptFollowRef.current) return false;
      const didScroll = scrollVirtuosoToBottom(virtuosoRef, messageItems.length, smooth);
      if (!didScroll) return false;
      setShowJumpButton(false);
      cancelScheduledTranscriptFollow();

      let remaining = followUpFrames;
      const tick = () => {
        if (!transcriptFollowRef.current) return;
        scrollVirtuosoToBottom(virtuosoRef, messageItems.length, false);
        if (remaining <= 0) return;
        remaining -= 1;
        followFrameIdsRef.current.push(window.requestAnimationFrame(tick));
      };
      followFrameIdsRef.current.push(window.requestAnimationFrame(tick));
      return true;
    },
    [cancelScheduledTranscriptFollow, messageItems.length],
  );
  useEffect(() => cancelScheduledTranscriptFollow, [cancelScheduledTranscriptFollow]);
  useEffect(() => {
    transcriptFollowRef.current = true;
    readingOlderHistoryRef.current = false;
    setShowJumpButton(false);
  }, [state.currentSession, state.history?.generation]);
  const loadOlderHistory = useCallback(() => {
    const history = state.history;
    if (!history?.hasMore || !history.beforeCursor || history.pending || historyPageInFlightRef.current ||
      !state.currentSession || !state.currentSessionId || state.pendingLoadRequestId || !rpcTransportAvailable) return;
    historyPageInFlightRef.current = true;
    readingOlderHistoryRef.current = true;
    transcriptFollowRef.current = false;
    cancelScheduledTranscriptFollow();
    const requestId = `history-${tabId}-${++historyPageRequestIdRef.current}`;
    dispatch({ t: "begin_history_page", requestId });
    void sendRpc({ cmd: "session_history_page", name: state.currentSession,
      sessionId: state.currentSessionId, bindingId: state.bindingId, requestId,
      cursor: history.beforeCursor, generation: history.generation,
    }).catch((error: unknown) => dispatch({ t: "history_page_failed", requestId, error: String(error) }));
  }, [state.history, state.currentSession, state.currentSessionId, state.bindingId, state.pendingLoadRequestId, rpcTransportAvailable, cancelScheduledTranscriptFollow, sendRpc, tabId]);
  const scrollToBottom = useCallback(
    (smooth = true) => {
      readingOlderHistoryRef.current = false;
      transcriptFollowRef.current = true;
      requestTranscriptFollow(smooth, 3);
    },
    [requestTranscriptFollow],
  );

  const beginMessageEdit = (key: string, draft: MessageDraft) => {
    predictionUi.dismiss();
    cancelScheduledTranscriptFollow();
    transcriptFollowRef.current = false;
    setMessageEdit({ scope: draftKey, key, draft });
  };
  const submitMessageEdit = (edit: MessageEdit) => {
    if (edit.scope !== draftKey) return;
    const accepted = send(edit.draft.text, {
      clientId: `c-${crypto.randomUUID()}`,
      attachments: edit.draft.attachments,
      ask: false,
      plan: false,
    }, edit);
    if (accepted) {
      setMessageEdit(null);
      scrollToBottom();
    }
  };

  const handleTranscriptBottomState = useCallback((atBottom: boolean) => {
    if (readingOlderHistoryRef.current) return;
    if (atBottom) {
      transcriptFollowRef.current = true;
      setShowJumpButton(false);
      return;
    }
    setShowJumpButton(!transcriptFollowRef.current);
  }, []);

  useEffect(() => {
    const el = virtuosoScroller;
    if (!el) return;

    let pendingFrame = 0;
    const updateAfterGesture = () => {
      transcriptFollowRef.current = false;
      if (pendingFrame) window.cancelAnimationFrame(pendingFrame);
      pendingFrame = window.requestAnimationFrame(() => {
        pendingFrame = 0;
        const atBottom = isScrollElementNearBottom(el);
        transcriptFollowRef.current = atBottom;
        if (atBottom && !historyPageInFlightRef.current) readingOlderHistoryRef.current = false;
        setShowJumpButton(!atBottom);
      });
    };

    let dragging = false;
    const onScrollDuringDrag = () => {
      const atBottom = isScrollElementNearBottom(el);
      transcriptFollowRef.current = atBottom;
      setShowJumpButton(!atBottom);
    };
    const onPointerDown = () => {
      updateAfterGesture();
      if (dragging) return;
      dragging = true;
      el.addEventListener("scroll", onScrollDuringDrag, { passive: true });
    };
    const endDrag = () => {
      if (!dragging) return;
      dragging = false;
      el.removeEventListener("scroll", onScrollDuringDrag);
      updateAfterGesture();
    };

    el.addEventListener("wheel", updateAfterGesture, { passive: true });
    el.addEventListener("touchmove", updateAfterGesture, { passive: true });
    el.addEventListener("keydown", updateAfterGesture);
    el.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointerup", endDrag);
    window.addEventListener("pointercancel", endDrag);
    return () => {
      if (pendingFrame) window.cancelAnimationFrame(pendingFrame);
      el.removeEventListener("wheel", updateAfterGesture);
      el.removeEventListener("touchmove", updateAfterGesture);
      el.removeEventListener("keydown", updateAfterGesture);
      el.removeEventListener("pointerdown", onPointerDown);
      el.removeEventListener("scroll", onScrollDuringDrag);
      window.removeEventListener("pointerup", endDrag);
      window.removeEventListener("pointercancel", endDrag);
    };
  }, [virtuosoScroller]);

  const wasTranscriptBusyRef = useRef(state.busy);
  useEffect(() => {
    if (wasTranscriptBusyRef.current !== state.busy) {
      if (editKey || readingOlderHistoryRef.current) {
        wasTranscriptBusyRef.current = state.busy;
        return;
      }
      transcriptFollowRef.current = true;
      const id = window.requestAnimationFrame(() => requestTranscriptFollow(true, 8));
      wasTranscriptBusyRef.current = state.busy;
      return () => window.cancelAnimationFrame(id);
    }
    wasTranscriptBusyRef.current = state.busy;
  }, [state.busy, requestTranscriptFollow, editKey]);

  useEffect(() => {
    if (editKey || !state.busy || messageItems.length === 0) return;
    const id = window.requestAnimationFrame(() => {
      requestTranscriptFollow(false, 8);
    });
    return () => window.cancelAnimationFrame(id);
  }, [
    state.busy,
    editKey,
    messageItems,
    state.pendingCheckpoints.length,
    state.pendingChoices.length,
    state.pendingConfirms.length,
    state.pendingPathAccess.length,
    state.pendingPlans.length,
    state.pendingRevisions.length,
    requestTranscriptFollow,
  ]);

  useEffect(() => {
    if (!transcriptFollowRef.current || messageItems.length === 0) return;
    const id = window.requestAnimationFrame(() => requestTranscriptFollow(false, 6));
    return () => window.cancelAnimationFrame(id);
  }, [
    ctxCollapsed,
    ctxWidth,
    sideCollapsed,
    sideWidth,
    state.pendingCheckpoints.length,
    state.pendingChoices.length,
    state.pendingConfirms.length,
    state.pendingPathAccess.length,
    state.pendingPlans.length,
    state.pendingRevisions.length,
    messageItems.length,
    requestTranscriptFollow,
  ]);

  // Persist the transcript scroll offset per session so a restart reopens
  // the conversation where the user left it (#1244).
  useEffect(() => {
    const el = virtuosoScroller;
    const session = state.currentSession;
    if (!el || !session) return;
    const key = `jupiter.scroll.${session}`;
    let timer: ReturnType<typeof setTimeout>;
    const onScroll = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const atBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 80;
        if (atBottom) localStorage.removeItem(key);
        else localStorage.setItem(key, String(Math.round(el.scrollTop)));
      }, 250);
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      el.removeEventListener("scroll", onScroll);
      clearTimeout(timer);
    };
  }, [state.currentSession, virtuosoScroller]);

  useEffect(() => {
    if (!active) return;
    if (!jobsOpen) return;
    sendRpc({ cmd: "jobs_list" });
    const id = window.setInterval(() => sendRpc({ cmd: "jobs_list" }), 1500);
    return () => window.clearInterval(id);
  }, [active, jobsOpen, sendRpc]);

  useEffect(() => {
    if (!active) return;
    if (state.busy) return;
    sendRpc({ cmd: "jobs_list" });
  }, [active, state.busy, sendRpc]);

  useEffect(() => {
    if (!active) return;
    loadQQSettings();
    loadFeishuSettings();
    loadDingTalkSettings();
  }, [active, loadDingTalkSettings, loadQQSettings, loadFeishuSettings]);

  useEffect(() => {
    // Every TabRuntime stays mounted (display:none on inactive), so each registers its own keydown — without this gate Cmd+N would fire newChat() in every tab and wipe the inactive ones' sessions.
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const mod = e.ctrlKey || e.metaKey;
      const shortcut = matchDesktopShortcut(e);
      if (settingsOpen || (settingsCardOpen && shortcut !== "settings")) return;
      const panelMode = shortcut ? PANEL_SHORTCUT_MODES[shortcut] : undefined;
      if (mod && (e.key === "a" || e.key === "A")) {
        const tag = (e.target as HTMLElement)?.tagName;
        if (tag !== "INPUT" && tag !== "TEXTAREA") e.preventDefault();
        return;
      }
      if (shortcut === "focus-composer") {
        e.preventDefault();
        composerRef.current?.focus();
      } else if (shortcut === "new-chat") {
        e.preventDefault();
        newChat();
      } else if (shortcut === "pick-workspace") {
        e.preventDefault();
        setWdAnchor(undefined);
        setWdOpen((v) => !v);
      } else if (shortcut === "settings") {
        e.preventDefault();
        if (settingsCardOpen) setSettingsCardOpen(false);
        else setSettingsCardOpen(true);
      } else if (shortcut === "keyboard-shortcuts") {
        e.preventDefault();
        openSettingsAt("shortcuts");
      } else if (shortcut === "jobs") {
        e.preventDefault();
        setJobsOpen((v) => !v);
      } else if (shortcut === "toggle-bottom-bar") {
        e.preventDefault();
        toggleBottomPanel();
      } else if (panelMode) {
        e.preventDefault();
        openContextPanelMode(panelMode);
      } else if (shortcut === "stop-current-run" && state.busy) {
        if (settingsOpen || settingsCardOpen || aboutOpen || jobsOpen || wdOpen || palette.open)
          return;
        e.preventDefault();
        abort();
      } else if (e.key === "Escape" && state.busy) {
        const target = e.target as HTMLElement | null;
        if (target?.tagName === "INPUT" || target?.tagName === "TEXTAREA") return;
        // A modal is open — let its own Esc handler close it (#1670).
        if (settingsOpen || settingsCardOpen || aboutOpen || jobsOpen || wdOpen) return;
        e.preventDefault();
        abort();
      } else if (e.key === "Enter" && !mod && !e.shiftKey && !e.altKey) {
        // Defer to any control that already handles Enter — native inputs/buttons,
        // ARIA button/link widgets (sidebar rows, file pills), or anything that called
        // preventDefault — so we only grant when focus is on inert layout (#2015).
        if (e.defaultPrevented) return;
        const target = e.target as HTMLElement | null;
        if (
          target?.isContentEditable ||
          target?.closest('input, textarea, button, select, a, [role="button"], [role="link"]')
        ) {
          return;
        }
        if (settingsOpen || settingsCardOpen || aboutOpen || jobsOpen || wdOpen) return;
        // Enter grants the pending authorization prompt (run once), matching the
        // TUI where Enter confirms the highlighted choice (#1962).
        const confirm = state.pendingConfirms.at(-1);
        if (confirm) {
          e.preventDefault();
          resolveConfirm(confirm.id, { type: "run_once" });
          return;
        }
        const pathAccess = state.pendingPathAccess.at(-1);
        if (pathAccess) {
          e.preventDefault();
          resolvePathAccess(pathAccess.id, { type: "run_once" });
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [
    active,
    state.busy,
    state.pendingConfirms,
    state.pendingPathAccess,
    resolveConfirm,
    resolvePathAccess,
    abort,
    newChat,
    openContextPanelMode,
    openSettingsAt,
    toggleBottomPanel,
    settingsOpen,
    settingsCardOpen,
    aboutOpen,
    jobsOpen,
    wdOpen,
    palette.open,
  ]);

  const commands = buildCommands({
    newChat: () => {
      newChat();
      flashToast(t("app.toast.newSession"));
    },
    clearChat: () => {
      clearConversation();
      flashToast(t("app.toast.cleared"));
    },
    focusComposer: () => composerRef.current?.focus(),
    openSettings: () => setSettingsCardOpen(true),
    about: () => setAboutOpen(true),
    abort,
    copyLast: () => {
      const last = [...state.messages].reverse().find((m) => m.kind === "assistant");
      if (!last || last.kind !== "assistant") return;
      const text = last.segments
        .filter((s): s is { kind: "text"; text: string } => s.kind === "text")
        .map((s) => s.text)
        .join("\n\n")
        .trim();
      if (text) {
        void navigator.clipboard.writeText(text);
        flashToast(t("app.toast.copied"));
      }
    },
    conversationCopy: () => {
      conversationCopy();
    },
    exportMarkdown: () => {
      exportConversation();
    },
    pickWorkspace,
    newTab: onNewTab,
    closeTab: onCloseTab,
    busy: state.busy,
    canCloseTab,
    hasMessages: state.messages.length > 0,
    workflowCommands: BUILT_IN_WORKFLOWS.map((workflow) => ({
      id: `workflow-${workflow.id}`,
      label: `Workflow: ${workflow.title}`,
      hint: workflow.description,
      run: () => {
        setDraft(`/workflow start ${workflow.id} `);
        composerRef.current?.focus();
      },
    })),
  });

  const slashSettingCommands: SlashCmd[] = buildSlashSettingsDescriptors().map(
    ({ cmd, action }) => ({
      cmd,
      desc:
        action.type === "editMode"
          ? t("app.cmd.setMode", {
              mode: t(`editMode.${action.editMode}` as any),
            })
          : t("app.cmd.setEffort", { effort: action.reasoningEffort }),
      run: () => applySlashSettingsCommand(action),
    }),
  );

  const slashCommands: SlashCmd[] = [
    {
      cmd: "/help",
      desc: t("app.cmd.help"),
      run: () => {
        setDraft("/");
        composerRef.current?.focus();
      },
    },
    { cmd: "/new", desc: t("app.cmd.newSession"), run: () => newChat() },
    {
      cmd: "/clear",
      desc: t("app.cmd.clearChat"),
      run: () => clearConversation(),
    },
    { cmd: "/abort", desc: t("app.cmd.abort"), run: () => abort() },
    {
      cmd: "/copy",
      desc: t("app.cmd.copyLast"),
      run: () => {
        const last = [...state.messages].reverse().find((m) => m.kind === "assistant");
        if (last?.kind === "assistant") {
          const text = last.segments
            .filter((s): s is { kind: "text"; text: string } => s.kind === "text")
            .map((s) => s.text)
            .join("\n\n");
          if (text) {
            void navigator.clipboard.writeText(text);
            flashToast(t("app.toast.copied"));
          }
        }
      },
    },
    {
      cmd: "/model",
      desc: t("app.cmd.switchModel"),
      run: () => openSettingsAt("models"),
    },
    {
      cmd: "/search-engine",
      desc: t("app.cmd.searchEngine"),
      run: () => openSettingsAt("mcp"),
    },
    {
      cmd: "/skill",
      desc: t("app.cmd.skill"),
      run: () => openSettingsAt("skills"),
    },
    {
      cmd: "/skills",
      desc: t("app.cmd.skill"),
      run: () => openSettingsAt("skills"),
    },
    ...slashSettingCommands,
    { cmd: "/theme", desc: t("app.cmd.toggleTheme"), run: onToggleTheme },
    {
      cmd: "/currency",
      desc: t("app.cmd.toggleCurrency"),
      run: onToggleCurrency,
    },
    {
      cmd: "/lang",
      desc: t("app.cmd.toggleLang"),
      run: () => {
        const langs = getSupportedLangs();
        const next = langs[(langs.indexOf(getLang()) + 1) % langs.length] ?? "en";
        setLang(next);
        const langName = getLangLabel(next);
        if (shouldShowSettingsChangeToast("language")) {
          flashToast(t("app.toast.langSwitched", { lang: langName }));
        }
      },
    },
    {
      cmd: "/export",
      desc: t("app.cmd.exportMd"),
      run: () => exportConversation(),
    },
    {
      cmd: "/compact",
      desc: t("app.cmd.compact"),
      run: () => {
        dispatch({ t: "push_status", text: t("app.compact.starting"), activity: "compaction" });
        sendRpc({ cmd: "compact_history" });
      },
    },
    {
      cmd: "/retry",
      desc: t("app.cmd.retry"),
      run: () => sendRpc({ cmd: "retry" }),
    },
    {
      cmd: "/btw",
      desc: t("app.cmd.btw"),
      run: () => {
        // Sets the draft to /btw so the user can type their question.
        // The send() handler detects the /btw prefix and routes to the btw RPC.
        setDraft("/btw ");
        composerRef.current?.focus();
      },
    },
    ...state.skills.map((s) => ({
      cmd: `/${s.name}`,
      desc: s.description?.trim() || fallbackSkillDesc(s),
      insertOnly: true,
      run: () => {
        dispatch({
          t: "start_skill",
          skill: { name: s.name, runAs: s.runAs },
          clientId: `skill-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        });
        sendRpc({ cmd: "skill_run", name: s.name });
      },
    })),
  ];
  const slashCommandNames = new Set(slashCommands.map((command) => command.cmd.replace(/^\//, "")));
  const cliSlashCommands: SlashCmd[] = DESKTOP_CLI_SLASH_COMMANDS.filter(
    (spec) => !slashCommandNames.has(spec.cmd),
  ).map((spec) => ({
    cmd: `/${spec.cmd}`,
    desc: spec.argsHint ? `${spec.argsHint} · ${spec.summary}` : spec.summary,
    insertOnly: true,
    run: () => {
      setDraft(`/${spec.cmd} `);
      composerRef.current?.focus();
    },
  }));
  const allSlashCommands = [...slashCommands, ...cliSlashCommands];

  const elapsed = useElapsed(state.busy);
  const workspaceLabel = state.settings?.workspaceDir
    ? displayWorkspaceBasename(state.settings.workspaceDir)
    : "Jupiter";
  const session = (() => {
    if (state.currentSession) {
      const s = state.sessions.find((x) => x.name === state.currentSession);
      if (s?.summary?.trim()) return s.summary.trim();
    }
    if (state.sessionTitle?.trim()) return state.sessionTitle.trim();
    const firstUser = state.messages.find((m) => m.kind === "user" && (!state.history || m.turn === 1));
    if (firstUser && firstUser.kind === "user") {
      const cleaned = firstUser.text.replace(/\s+/g, " ").trim();
      if (cleaned) return cleaned.length > 60 ? `${cleaned.slice(0, 60)}…` : cleaned;
    }
    if (state.currentSession) {
      const m = state.currentSession.match(/^desktop-(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})/);
      if (m)
        return t("app.session.format", {
          month: m[2],
          day: m[3],
          hour: m[4],
          minute: m[5],
        });
      if (state.history) return state.currentSession;
    }
    return state.messages.length === 0
      ? t("app.session.new", { workspace: workspaceLabel })
      : workspaceLabel;
  })();

  const openWorkspacePickerFromComposer = (anchor: {
    top?: number;
    bottom?: number;
    left: number;
  }) => {
    setWdAnchor(anchor);
    setWdOpen(true);
  };

  const handleEmptySuggestion = (text: string) => {
    const trimmed = text.trim();
    if (trimmed.startsWith("/")) {
      const cmd = trimmed.split(/\s+/)[0] ?? "";
      const match = allSlashCommands.find((s) => s.cmd === cmd);
      if (match) {
        match.run();
        return;
      }
    }
    send(text);
  };

  const composerEffortChoices = state.settings?.reasoningChoices ?? ["low", "medium", "high"];
  const configuredEffort = state.settings?.reasoningEffort ?? "high";
  const composerReasoningSelection =
    state.settings?.thinkingEnabled === false
      ? "off"
      : composerEffortChoices.includes(configuredEffort)
        ? configuredEffort
        : "high";

  const renderComposer = (variant: "default" | "hero" = "default") => (
    <Composer
      prediction={predictionUi.prediction}
      onPredictionAccept={predictionUi.dismiss}
      onPredictionDismiss={predictionUi.dismiss}
      onPredictionUnavailable={predictionUi.dismiss}
      predictionNotice={predictionUi.notice}
      onPredictionNoticeSeen={predictionUi.markNoticeSeen}
      onDisablePredictions={() => { predictionUi.dismiss(); applySettingsPatch({ promptPredictionsEnabled: false }); }}
      key={draftKey}
      speech={speech}
      tabId={tabId}
      images={draftImages}
      onImagesChange={setDraftImages}
      supportsImages={state.settings?.supportsImages === true}
      intakePending={dropIntakes[draftKey] ?? 0}
      draft={draft}
      setDraft={setDraft}
      onSend={(payload) => send(undefined, payload)}
      onAbort={abort}
      disabled={!state.ready || !draftIdentityReady || !rpcTransportAvailable}
      busy={state.busy}
      busyLabel={state.busy ? t("app.thinkingNow") : undefined}
      busyElapsedMs={elapsed}
      textareaRef={composerRef}
      modelLabel={state.settings?.model ?? "deepseek-flash"}
      reasoningEffort={composerReasoningSelection}
      effortChoices={composerEffortChoices}
      onModelChange={(model) => {
        applySettingsPatch({ model });
        if (shouldShowSettingsChangeToast("model")) {
          flashToast(t("app.toast.modelSwitched", { model }));
        }
      }}
      onEffortChange={applyReasoningEffort}
      editMode={desktopEditMode(state.settings?.editMode)}
      onEditModeChange={applyEditMode}
      planArmed={oneShotPlanArmed}
      onPlanArmedChange={setOneShotPlanArmed}
      askArmed={askArmed}
      onAskArmedChange={setAskArmed}
      workspaceDir={state.settings?.workspaceDir}
      slashCommands={allSlashCommands}
      onMentionQuery={queryMentions}
      onMentionPreview={previewMention}
      onMentionPicked={markMentionPicked}
      mentionResults={state.mentionResults}
      onOpenSourceSearch={openLibrarySearch}
      variant={variant}
      workspacePickerLabel={variant === "hero" ? workspaceLabel : undefined}
      onOpenWorkspacePicker={variant === "hero" ? openWorkspacePickerFromComposer : undefined}
      queuedSends={state.queuedSends}
      onQueueWhileBusy={(text, payload) => {
        cancelSpeechDraft(draftKey);
        const frozen = { ...payload, clientId: `q-${crypto.randomUUID()}` };
        writeImageDraft(draftKey, (value) => ({
          ...value,
          queue: [...state.queuedSends, { text, payload: frozen }],
        }));
        dispatch({ t: "enqueue_send", text, payload: frozen });
        setDraft("");
        setDraftImages([]);
        setAskArmed(false);
        setOneShotPlanArmed(false);
      }}
      onDequeueSend={(index) => dispatch({ t: "dequeue_send", index })}
      onPrioritizeQueuedSend={prioritizeQueuedSend}
      initialHistory={state.settings?.promptHistory}
      onHistoryPush={(entry) => {
        // Use saveSettings (RPC only, no local state patch) so the
        // sentinel [entry] is never written into state.settings and
        // historyRef is not transiently reset. The backend merges
        // against the freshly-loaded persisted list and re-emits
        // $settings with the merged result (#2051).
        saveSettings({ promptHistory: [entry] });
      }}
    />
  );

  const exportConversation = useCallback(async () => {
    if (state.messages.length === 0 || !state.currentSession) {
      flashToast(t("app.toast.emptySession"));
      return;
    }
    try {
      const filename = defaultExportFilename(session);
      const path = await saveDialog({
        defaultPath: filename,
        filters: [{ name: "Markdown", extensions: ["md"] }],
        title: t("app.toast.exportDialogTitle"),
      });
      if (!path) return;
      sessionActionRequestIdRef.current += 1;
      await sendRpc({
        cmd: "session_export",
        name: state.currentSession,
        path,
        requestId: `export-${tabId}-${sessionActionRequestIdRef.current}`,
        labels: {
          user: t("app.exportUserLabel"),
          assistant: "Jupiter",
          reasoning: t("app.exportReasoningSummary"),
          tool: t("app.exportToolLabel"),
        },
      });
    } catch (err) {
      console.error("export failed", err);
      flashToast(t("app.toast.exportFailed", { error: String(err) }));
    }
  }, [state.messages.length, state.currentSession, session, flashToast, sendRpc, tabId]);

  const exportWorkflowRun = useCallback(
    async (run: WorkflowRun) => {
      try {
        const filename = defaultExportFilename(run.title || run.id);
        const path = await saveDialog({
          defaultPath: filename,
          filters: [{ name: "Markdown", extensions: ["md"] }],
          title: t("app.toast.exportDialogTitle"),
        });
        if (!path) return;
        await invoke("write_text_file", { path, content: formatWorkflowRunMarkdown(run) });
        flashToast(t("app.toast.exportedMd"));
      } catch (err) {
        console.error("workflow export failed", err);
        flashToast(t("app.toast.exportFailed", { error: String(err) }));
      }
    },
    [flashToast],
  );

  const conversationCopy = useCallback(() => {
    if (state.messages.length === 0 || !state.currentSession) {
      flashToast(t("app.toast.emptySession"));
      return;
    }
    sessionActionRequestIdRef.current += 1;
    void sendRpc({
      cmd: "session_copy",
      name: state.currentSession,
      requestId: `copy-${tabId}-${sessionActionRequestIdRef.current}`,
      labels: {
        user: t("app.exportUserLabel"),
        assistant: "Jupiter",
        reasoning: t("app.exportReasoningSummary"),
        tool: t("app.exportToolLabel"),
      },
    }).catch((err) => {
      flashToast(t("app.toast.copyFailed", { error: String(err) }));
    });
  }, [state.messages.length, state.currentSession, flashToast, sendRpc, tabId]);

  const thinkingFooterVisible = shouldShowThinkingFooter(state.messages, state.busy);
  const historyControl = state.history?.hasMore || state.history?.pending || state.history?.error ? (
    <div className="thread-inner" data-history-partial={state.history.hasMore || undefined}>
      <div className="transcript-elision-notice" style={{ flexWrap: "wrap" }} aria-busy={Boolean(state.history.pending)}>
        <span role={state.history.error ? "alert" : "status"}>
          {t((state.history.error ? "thread.historyLoadFailed" : "thread.historyPartial") as Parameters<typeof t>[0])}
        </span>
        <button type="button" disabled={Boolean(state.history.pending) || !!state.pendingLoadRequestId || !rpcTransportAvailable}
          onClick={loadOlderHistory}>
          {state.history.error ? <I.refresh /> : null}
          {state.history.pending ? t("thread.loadingHistory" as Parameters<typeof t>[0])
            : state.history.error ? t("app.retryApiRequest") : t("thread.loadOlderHistory" as Parameters<typeof t>[0])}
        </button>
      </div>
    </div>
  ) : null;
  const threadVirtuosoComponents = useMemo(
    () => ({
      Item: TranscriptItem,
      Header: HistoryPagingHeader,
      Footer: () => (
        <div className="thread-bottom-spacer">
          <ThinkingBottomIndicator active={thinkingFooterVisible} />
        </div>
      ),
    }),
    [thinkingFooterVisible],
  );

  return (
    <PreviewContext.Provider value={{
      send: sendRpc,
      open: (page) => {
        ensureContextTabVisible();
        const existing = contextTabState.tabs.find(t => t.webPreview?.path === page.path && t.webPreview.workspace === page.workspace);
        if (existing) {
          setContextTabState(current => ({
            ...current,
            tabs: current.tabs.map(tab => tab.id === existing.id
              ? { ...tab, title: page.title, webPreview: { ...page } }
              : tab),
          }));
          activateContextTab(existing.id);
        } else {
          openContextTab({ mode: "browser", title: page.title, webPreview: page });
        }
      },
    }}>
    <WorkspaceProvider
      value={{
        dir: state.settings?.workspaceDir,
        editor: state.settings?.editor,
        onPreviewFile: previewFile,
        onOpenBrowserUrl: openBrowserUrl,
        onOpenHtmlFile: openHtmlFileInBrowser,
      }}
    >
      <>
        {active ? (
          <>
            <TitleBar
              session={session}
              model={state.settings?.model}
              sideOn={!sideCollapsed}
              ctxOn={!ctxCollapsed}
              contextInfoOn={contextInfoOpen}
              bottomBarOn={!bottomCollapsed}
              onToggleSide={onToggleSide}
              onToggleCtx={toggleContextPanel}
              onShowContextInfo={showContextInfo}
              onToggleBottomBar={toggleBottomPanel}
              onOpenCommands={() => palette.setOpen(true)}
              onOpenSettings={() => openSettingsAt("general")}
              onCopy={conversationCopy}
              onExport={exportConversation}
              onClear={clearConversation}
              hasMessages={state.messages.length > 0}
            />

            <TabBar
              tabs={tabsList}
              activeId={activeTabId}
              setActive={setActiveTabId}
              onClose={(id) => {
                if (tabsList.length <= 1) return;
                void sendRpcToTab(id, { cmd: "tab_close" });
              }}
              onNew={onNewTab}
              onParallel={(id) => { void sendRpcToTab(id, { cmd: "tab_parallel" }); }}
              parallelDisabled={!rpcTransportAvailable}
              singleTab={tabsList.length <= 1}
            />
          </>
        ) : null}

        <main
          className="main"
          style={{ display: active ? undefined : "none", position: "relative" }}
        >
          {androidShareStatus.error && <div className="shared-session-notice" role="alert" style={{ flexWrap: "wrap" }}>
            <span style={{ flexBasis: "100%" }}>{getLang() === "zh-CN" ? "分享处理未完成，原始内容已保留。" : "Share processing is incomplete. The original is retained."} {androidShareStatus.error}</span>
            <button type="button" className="btn" style={{ minHeight: 44 }} disabled={androidShareStatus.busy || !state.ready || !draftStorageReady}
              title={getLang() === "zh-CN" ? "重试分享" : "Retry share"}
              onClick={() => window.dispatchEvent(new Event("jupiter:android-share-retry"))}>
              <I.refresh size={14} />{getLang() === "zh-CN" ? "重试分享" : "Retry share"}
            </button>
            <button type="button" className="btn" style={{ minHeight: 44 }} disabled={androidShareStatus.busy}
              title={getLang() === "zh-CN" ? "丢弃暂存分享" : "Discard staged share"}
              onClick={() => window.dispatchEvent(new Event("jupiter:android-share-discard"))}>
              <I.trash size={14} />{getLang() === "zh-CN" ? "丢弃暂存分享" : "Discard staged share"}
            </button>
          </div>}
          <div role="group" aria-label={state.history?.hasMore ? t("thread.historyPartial" as Parameters<typeof t>[0]) : undefined}
            title={state.history?.hasMore ? t("thread.historyPartial" as Parameters<typeof t>[0]) : undefined}>
            <JumpBar messages={jumpMessages} virtuosoRef={virtuosoRef} />
          </div>
          {state.needsSetup ? (
            <NeedsSetupView
              workspaceDir={state.settings?.workspaceDir}
              onPickWorkspace={pickWorkspace}
              onSubmit={(key) => sendRpc({ cmd: "setup_save_key", key })}
            />
          ) : (
            <>
              <MainHead
                session={session}
                busy={state.busy}
                hasMessages={state.messages.length > 0}
                onAbort={abort}
                onCopy={conversationCopy}
                onExport={exportConversation}
              />
              {state.sharedSessionUpdate && state.sharedSessionUpdate.sourceViewId !== state.conversationViewId ? (
                <div className="shared-session-notice" role="status">
                  <Copy size={13} aria-hidden="true" />
                  <span>{t(state.busy ? "app.tab.sharedUpdatedWhileRunning" : "app.tab.sharedUpdated")}</span>
                  <button type="button" className="icon-btn" title={t("app.tab.dismissUpdate")} aria-label={t("app.tab.dismissUpdate")}
                    onClick={() => dispatch({ t: "dismiss_shared_update" })}><I.x size={12} /></button>
                </div>
              ) : null}
              <div className="thread" ref={threadRef}>
                {state.messages.length === 0 ? (
                  <div className="thread-inner thread-inner--standalone">
                    {historyControl}
                    <EmptyState
                      onPick={handleEmptySuggestion}
                      workspaceDir={state.settings?.workspaceDir}
                      composer={renderComposer("hero")}
                    />
                  </div>
                ) : (
                  <Virtuoso
                    key={`${state.currentSessionId ?? "local"}:${state.history?.viewId ?? state.history?.generation ?? "legacy"}`}
                    ref={virtuosoRef}
                    scrollerRef={setTranscriptScroller}
                    style={{ position: "absolute", inset: 0 }}
                    data={messageItems}
                    context={{ historyControl }}
                    firstItemIndex={state.history?.firstItemIndex ?? 0}
                    initialTopMostItemIndex={state.history ? Math.max(0, messageItems.length - 1) : 0}
                    startReached={() => { if (!state.history?.error) loadOlderHistory(); }}
                    computeItemKey={(index, item) => chatMessageKey(item, index)}
                    atBottomThreshold={TRANSCRIPT_BOTTOM_THRESHOLD}
                    followOutput={() => (!editKey && transcriptFollowRef.current ? "auto" : false)}
                    atBottomStateChange={handleTranscriptBottomState}
                    totalListHeightChanged={() => {
                      // Resizing an inline editor must not pull the transcript to its tail.
                      if (editKey) return;
                      const didFollow = transcriptFollowRef.current
                        ? requestTranscriptFollow(false, 8)
                        : followVirtuosoHeightChange(
                            virtuosoRef,
                            messageItems.length,
                            transcriptFollowRef.current,
                          );
                      if (didFollow) setShowJumpButton(false);
                    }}
                    components={threadVirtuosoComponents}
                    itemContent={(absoluteIndex, m) => {
                      const index = absoluteIndex - (state.history?.firstItemIndex ?? 0);
                      if (!m) return null;
                      if (m.kind === "user") {
                        const key = chatMessageKey(m, absoluteIndex);
                        const editing = messageEdit?.scope === draftKey && messageEdit.key === key;
                        const rollbackAvailable = canRollbackMessage(
                          state.messages,
                          index,
                          state.busy,
                        );
                        const rollbackTarget = rollbackTargetForMessage(state.messages, index);
                        return (
                          <div className="thread-inner" data-turn={m.turn}>
                            <TurnDivider label={`turn ${m.turn}`} />
                            {m.conversationViewId ? (
                              <div className="turn-source" data-conversation-view-id={m.conversationViewId}>
                                <Copy size={11} aria-hidden="true" />
                                <span>{m.conversationViewId === state.conversationViewId ? t("app.tab.currentView") :
                                  t("app.tab.otherView")}</span>
                              </div>
                            ) : null}
                            <UserMsg
                              text={m.text}
                              attachments={m.attachments}
                              skill={m.skill}
                              onEdit={m.historyOmission || m.displayTruncated || messageEdit ? undefined : () =>
                                beginMessageEdit(key, { text: m.text, attachments: m.attachments })}
                              editor={editing ? {
                                draft: messageEdit.draft,
                                disabled: state.busy || !state.ready || !draftIdentityReady ||
                                  !rpcTransportAvailable || Boolean(dropIntakes[draftKey]),
                                onChange: (draft) => setMessageEdit({ ...messageEdit, draft }),
                                onCancel: () => setMessageEdit(null),
                                onSend: () => submitMessageEdit(messageEdit),
                              } : undefined}
                              rollbackAvailable={rollbackAvailable}
                              onRollback={() => {
                                if (rollbackTarget)
                                  rollbackToMessage(rollbackTarget.turn, rollbackTarget.role);
                              }}
                            />
                            {m.displayTruncated || m.historyOmission ? (
                              <div className="transcript-elision-notice" style={{ flexWrap: "wrap" }} data-history-omission={m.historyOmission ? true : undefined}>
                                <span>{t("thread.historyFolded")}</span>
                                <button
                                  type="button"
                                  disabled={!m.historyOmission?.exportRequired && Boolean(state.pendingTurnLoads[m.turn])}
                                  onClick={() => m.historyOmission?.exportRequired ? void exportConversation() : loadFullTurn(m.turn)}
                                >
                                  {m.historyOmission?.exportRequired ? t("app.header.exportMd") : state.pendingTurnLoads[m.turn]
                                    ? t("thread.loadingFullTurn")
                                    : t("thread.loadFullTurn")}
                                </button>
                              </div>
                            ) : null}
                          </div>
                        );
                      }
                      if (m.kind === "assistant") {
                        const sharedReplyKey = `${state.currentSessionId}:${m.turnId ?? m.messageId ?? m.turn}`;
                        const foreignReply = Boolean(m.conversationViewId && state.conversationViewId &&
                          m.conversationViewId !== state.conversationViewId && !m.pending);
                        const sharedReplyOpen = expandedSharedReplies.has(sharedReplyKey);
                        const toggleSharedReply = () => setExpandedSharedReplies((previous) => {
                          const next = new Set(previous);
                          if (next.has(sharedReplyKey)) next.delete(sharedReplyKey); else next.add(sharedReplyKey);
                          return next;
                        });
                        const sharedReplyControl = foreignReply ? (
                          <button type="button" className="shared-reply-toggle" aria-expanded={sharedReplyOpen}
                            onClick={toggleSharedReply}>
                            {sharedReplyOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                            <span>{t(sharedReplyOpen ? "app.tab.hideReply" : "app.tab.showReply")}</span>
                          </button>
                        ) : null;
                        if (foreignReply && !sharedReplyOpen) return <div className="thread-inner shared-reply-collapsed">{sharedReplyControl}</div>;
                        const rollbackAvailable = canRollbackMessage(
                          state.messages,
                          index,
                          state.busy,
                        );
                        const stats = !m.pending ? countFileStats(m.segments) : null;
                        const rollbackTarget = rollbackTargetForMessage(state.messages, index);
                        return (
                          <div className="thread-inner">
                            {sharedReplyControl}
                            <AssistantMsg
                              segments={m.segments}
                              pending={m.pending}
                              model={state.model}
                              onApproveConfirm={onApproveConfirm}
                              onRejectConfirm={onRejectConfirm}
                              onAlwaysAllowConfirm={onAlwaysAllowConfirm}
                              pendingConfirms={
                                rpcTransportAvailable
                                  ? state.pendingConfirms.filter(
                                      (confirm) =>
                                        !pendingApprovalResponses.has(
                                          approvalResponseKey("confirm", confirm.id),
                                        ),
                                    )
                                  : []
                              }
                              rollbackAvailable={rollbackAvailable}
                              onRollback={() => {
                                if (rollbackTarget)
                                  rollbackToMessage(rollbackTarget.turn, rollbackTarget.role);
                              }}
                              processCardsDefaultOpen={
                                state.settings?.processCardsDefaultOpen ?? false
                              }
                              onLoadFullTurn={
                                m.displayTruncated && !m.historyOmission ? () => loadFullTurn(m.turn) : undefined
                              }
                              loadingFullTurn={Boolean(state.pendingTurnLoads[m.turn])}
                              onCopyFull={
                                m.displayTruncated && !m.historyOmission?.exportRequired ? () => copyFullTurn(m.turn) : undefined
                              }
                            />
                            {m.historyOmission ? (
                              <div className="transcript-elision-notice" style={{ flexWrap: "wrap" }} data-history-omission>
                                <span>{t("thread.historyFolded")}</span>
                                <button type="button" disabled={!m.historyOmission.exportRequired && Boolean(state.pendingTurnLoads[m.turn])}
                                  onClick={() => m.historyOmission?.exportRequired ? void exportConversation() : loadFullTurn(m.turn)}>
                                  {m.historyOmission.exportRequired ? t("app.header.exportMd") : state.pendingTurnLoads[m.turn]
                                    ? t("thread.loadingFullTurn") : t("thread.loadFullTurn")}
                                </button>
                              </div>
                            ) : null}
                            {stats ? <DiffStats stats={stats} /> : null}
                          </div>
                        );
                      }
                      if (m.kind === "workflow") {
                        return (
                          <div className="thread-inner">
                            <WorkflowRunCard
                              run={m.run}
                              defaultOpen={state.settings?.processCardsDefaultOpen ?? false}
                              onCancel={(runId) => sendRpc({ cmd: "workflow_cancel", runId })}
                              onSaveToLibrary={(runId) =>
                                sendRpc({ cmd: "workflow_save_library", runId })
                              }
                              onInsertResult={() => {
                                setDraft((current) => {
                                  const markdown = formatWorkflowRunMarkdown(m.run).trim();
                                  return current.trim()
                                    ? `${current.trimEnd()}\n\n${markdown}`
                                    : markdown;
                                });
                                composerRef.current?.focus();
                              }}
                              onExportMarkdown={() => {
                                void exportWorkflowRun(m.run);
                              }}
                              onCopyResult={() => {
                                void navigator.clipboard.writeText(
                                  formatWorkflowRunMarkdown(m.run),
                                );
                                flashToast(t("app.toast.copiedMd"));
                              }}
                            />
                          </div>
                        );
                      }
                      if (m.kind === "subagent") {
                        return (
                          <div className="thread-inner">
                            <SubagentRunCard
                              run={m.run}
                              defaultOpen={state.settings?.processCardsDefaultOpen ?? false}
                            />
                          </div>
                        );
                      }
                      if (m.kind === "status") {
                        return (
                          <div className="thread-inner">
                            <div className="sys-event-row">
                              <span className="line" />
                              <span className="label">{m.text}</span>
                              <span className="line" />
                            </div>
                          </div>
                        );
                      }
                      if (m.kind === "warning") {
                        return (
                          <div className="thread-inner">
                            <div className="warning-card" data-severity={m.severity}>
                              {m.text}
                            </div>
                          </div>
                        );
                      }
                      if (m.kind === "error") {
                        const retryAvailable = canRetryErrorMessage(
                          state.messages,
                          index,
                          state.busy,
                        );
                        return (
                          <div className="thread-inner">
                            <div className="error-card">
                              <span>{m.message}</span>
                              {retryAvailable && m.turn !== undefined ? (
                                <button
                                  type="button"
                                  className="error-card-retry"
                                  onClick={() => retryApiFailure(m.id, m.turn!)}
                                  title={t("app.retryApiRequest")}
                                >
                                  <I.rotate size={12} />
                                  <span>{t("app.retryApiRequest")}</span>
                                </button>
                              ) : null}
                            </div>
                          </div>
                        );
                      }
                      return null;
                    }}
                  />
                )}
                {showJumpButton ? (
                  <button
                    className="thread-jump-bottom"
                    onClick={() => scrollToBottom(true)}
                    title={t("app.jumpToBottom") ?? "Jump to bottom"}
                    aria-label={t("app.jumpToBottom") ?? "Jump to bottom"}
                  >
                    <I.chev size={16} />
                  </button>
                ) : null}
              </div>

              {state.activePlan ? (
                <PlanProgressOverlay
                  key={`${state.currentSessionId ?? tabId}:${state.activePlan.plan}`}
                  plan={state.activePlan}
                  onDismiss={state.busy ? undefined : () => dispatch({ t: "dismiss_plan" })}
                />
              ) : null}

              {state.pendingPlans.length > 0 ||
              state.pendingCheckpoints.length > 0 ||
              state.pendingRevisions.length > 0 ||
              state.pendingConfirms.length > 0 ||
              state.pendingPathAccess.length > 0 ||
              state.pendingChoices.length > 0 ||
              !state.ready ? (
                <div className="pending-approvals">
                  {state.pendingPlans.map((p) => (
                    <ApprovalResponseLock
                      key={`pp-${p.id}`}
                      locked={
                        !rpcTransportAvailable ||
                        pendingApprovalResponses.has(approvalResponseKey("plan", p.id))
                      }
                    >
                      <PlanApprovalCard
                        p={p}
                        onApprove={() => resolvePlan(p.id, { type: "approve" })}
                        onRefine={() => resolvePlan(p.id, { type: "refine" })}
                        onCancel={() => resolvePlan(p.id, { type: "cancel" })}
                      />
                    </ApprovalResponseLock>
                  ))}
                  {state.pendingCheckpoints.map((c) => (
                    <ApprovalResponseLock
                      key={`cp-${c.id}`}
                      locked={
                        !rpcTransportAvailable ||
                        pendingApprovalResponses.has(approvalResponseKey("checkpoint", c.id))
                      }
                    >
                      <CheckpointApprovalCard
                        c={c}
                        onContinue={() => resolveCheckpoint(c.id, { type: "continue" })}
                        onRevise={() => resolveCheckpoint(c.id, { type: "revise" })}
                        onStop={() => resolveCheckpoint(c.id, { type: "stop" })}
                      />
                    </ApprovalResponseLock>
                  ))}
                  {state.pendingRevisions.map((r) => (
                    <ApprovalResponseLock
                      key={`rv-${r.id}`}
                      locked={
                        !rpcTransportAvailable ||
                        pendingApprovalResponses.has(approvalResponseKey("revision", r.id))
                      }
                    >
                      <RevisionApprovalCard
                        r={r}
                        onAccept={() => resolveRevision(r.id, { type: "accepted" })}
                        onReject={() => resolveRevision(r.id, { type: "rejected" })}
                      />
                    </ApprovalResponseLock>
                  ))}
                  {state.pendingConfirms.map((c) => (
                    <ApprovalResponseLock
                      key={`cc-${c.id}`}
                      locked={
                        !rpcTransportAvailable ||
                        pendingApprovalResponses.has(approvalResponseKey("confirm", c.id))
                      }
                    >
                      <ConfirmApprovalCard
                        prompt={c.prompt}
                        onAllow={() => resolveConfirm(c.id, { type: "run_once" })}
                        onAlwaysAllow={(prefix) =>
                          resolveConfirm(c.id, { type: "always_allow", prefix })
                        }
                        onDeny={() => resolveConfirm(c.id, { type: "deny" })}
                      />
                    </ApprovalResponseLock>
                  ))}
                  {state.pendingPathAccess.map((p) => (
                    <ApprovalResponseLock
                      key={`pa-${p.id}`}
                      locked={
                        !rpcTransportAvailable ||
                        pendingApprovalResponses.has(approvalResponseKey("path", p.id))
                      }
                    >
                      <PathAccessApprovalCard
                        prompt={p.prompt}
                        onAllow={() => resolvePathAccess(p.id, { type: "run_once" })}
                        onAlwaysAllow={(prefix) =>
                          resolvePathAccess(p.id, {
                            type: "always_allow",
                            prefix,
                          })
                        }
                        onDeny={() => resolvePathAccess(p.id, { type: "deny" })}
                      />
                    </ApprovalResponseLock>
                  ))}
                  {state.pendingChoices.map((c) => (
                    <ApprovalResponseLock
                      key={`ch-${c.id}`}
                      locked={
                        !rpcTransportAvailable ||
                        pendingApprovalResponses.has(approvalResponseKey("choice", c.id))
                      }
                    >
                      <ChoiceApprovalCard
                        c={c}
                        onPick={(optionId) => resolveChoice(c.id, { type: "pick", optionId })}
                        onCancel={() => resolveChoice(c.id, { type: "cancel" })}
                      />
                    </ApprovalResponseLock>
                  ))}
                  {!state.ready ? (
                    <div
                      style={{
                        padding: 12,
                        color: "var(--muted)",
                        fontFamily: "Geist Mono, monospace",
                        fontSize: 11,
                      }}
                    >
                      {t("app.connecting")}
                    </div>
                  ) : null}
                </div>
              ) : null}

              {state.messages.length > 0 ? renderComposer() : null}
              <SourceSearchPopover
                open={sourceSearchOpen}
                sources={librarySources}
                sourceSearch={state.sourceSearchResults}
                onClose={() => setSourceSearchOpen(false)}
                onSourceSearch={searchLibrarySources}
                onAddSource={addLibrarySource}
                onOpenWebSource={openBrowserUrl}
                onPreviewFileSource={(path) => previewFile({ path })}
                onRevealFileSource={revealLibraryFileSource}
              />
            </>
          )}
        </main>

        {active ? (
          <>
            {(!ctxCollapsed || contextInfoOpen) && bottomCollapsed ? (
              <div
                className="resize-handle"
                data-side="right"
                data-dragging={undefined}
                role="separator"
                aria-orientation="vertical"
                aria-label={t("app.resizeContextSidebar")}
                title={t("app.resizeContextSidebar")}
                tabIndex={0}
                onMouseDown={onCtxResizeDown}
              />
            ) : null}
            {!bottomCollapsed ? (
              <div
                className="resize-handle"
                data-side="bottom"
                data-dragging={undefined}
                role="separator"
                aria-orientation="horizontal"
                aria-label={t("app.resizeBottomBar")}
                title={t("app.resizeBottomBar")}
                tabIndex={0}
                onMouseDown={onBottomResizeDown}
              />
            ) : null}
            <ContextPanel
              settings={state.settings}
              usage={state.usage}
              mcpSpecs={state.mcpSpecs}
              mcpBridged={state.mcpBridged}
              subagents={state.subagents}
              sessionFiles={state.sessionFiles}
              memory={state.memory}
              memoryDetail={state.memoryDetail}
              librarySources={librarySources}
              librarySearchFocusNonce={librarySearchFocusNonce}
              sourceSearch={state.sourceSearchResults}
              selectedFilePreview={filePreview.preview}
              filePreviewLoading={filePreview.loading}
              filePreviewError={filePreview.error}
              filePreviewPath={filePreview.target?.path ?? null}
              tabs={contextTabState.tabs}
              activeTabId={contextTabState.activeId}
              onTabSelect={selectContextTab}
              onTabClose={closeContextTab}
              onNewTabMode={openContextPanelMode}
              onCloseSidebar={() => {
                if (!bottomCollapsed) {
                  toggleBottomPanel();
                  return;
                }
                if (!ctxCollapsed) onToggleCtx();
              }}
              onMentionQuery={queryMentions}
              onMentionPicked={markMentionPicked}
              mentionResults={state.mentionResults}
              sideChats={state.sideChats}
              sideChatBusy={state.sideChats.some((entry) => entry.status === "pending")}
              sideChatDisabled={!state.ready || !rpcTransportAvailable}
              onSideChatSend={sendSideChat}
              visible={bottomCollapsed ? !ctxCollapsed && !contextInfoOpen : !bottomCollapsed}
              placement={bottomCollapsed ? "side" : "bottom"}
              onOpenSubagent={openSubagentSidebarTab}
              onReadMemory={(path) => sendRpc({ cmd: "memory_read", path })}
              onSourceSearch={searchLibrarySources}
              onAddLibrarySource={addLibrarySource}
              onRemoveLibrarySource={removeLibrarySource}
              onImportLibraryFiles={importLibraryFiles}
              onOpenWebSource={openBrowserUrl}
              onRevealFileSource={revealLibraryFileSource}
              onPreviewFile={previewFile}
              onOpenHtmlFile={openHtmlFileInBrowser}
            />
            <ContextInfoPopover
              open={contextInfoOpen}
              settings={state.settings}
              usage={state.usage}
              mcpSpecs={state.mcpSpecs}
              mcpBridged={state.mcpBridged}
              subagents={state.subagents}
              sessionFiles={state.sessionFiles}
              memory={state.memory}
              memoryDetail={state.memoryDetail}
              activePath={
                activeContextTab?.filePreview?.path ??
                activeContextTab?.filePreviewPath ??
                filePreview.preview?.path ??
                filePreview.target?.path ??
                null
              }
              onOpenSubagent={openSubagentSidebarTab}
              onReadMemory={(path) => sendRpc({ cmd: "memory_read", path })}
              onPreviewFile={previewFile}
            />

            {settingsCardOpen ? (
              <SettingsStatusCard
                returnFocus={settingsReturnFocus}
                balance={state.balance}
                usage={state.usage}
                currency={currency}
                theme={theme}
                themeStyle={themeStyle}
                jobs={state.jobs}
                jobsOpen={jobsOpen}
                onToggleJobs={() => {
                  setJobsOpen((v) => !v);
                  setSettingsCardOpen(false);
                }}
                onSetThemeStyle={onSetThemeStyle}
                onToggleTheme={onToggleTheme}
                onToggleCurrency={onToggleCurrency}
                onOpenSettings={() => openSettingsAt("general")}
                onClose={() => setSettingsCardOpen(false)}
              />
            ) : null}

            <CommandPalette
              open={palette.open}
              onClose={() => palette.setOpen(false)}
              commands={commands}
            />

            <WorkdirPop
              open={wdOpen}
              onClose={() => setWdOpen(false)}
              recent={state.settings?.recentWorkspaces ?? []}
              current={state.settings?.workspaceDir}
              anchor={wdAnchor}
              onPick={(path) => {
                clearAbortDraft();
                saveSettings({ workspaceDir: path });
              }}
              onBrowse={pickWorkspace}
              onRemoveRecent={(path) => {
                const nextRecent = (state.settings?.recentWorkspaces ?? []).filter(
                  (p) => p !== path,
                );
                applySettingsPatch({ recentWorkspaces: nextRecent });
              }}
            />

            {aboutOpen ? (
              <AboutModal
                onClose={() => setAboutOpen(false)}
                updateCheck={updateCheck}
                onCheckUpdates={onCheckUpdates}
                onOpenRelease={onOpenUpdateRelease}
              />
            ) : null}

            {settingsOpen && state.settings ? (
              <SettingsModal
                returnFocus={settingsReturnFocus}
                settings={predictionLocalOff ? { ...state.settings, promptPredictionsEnabled: false } : state.settings}
                balance={state.balance}
                usage={state.usage}
                usageHistory={state.usageHistory}
                currency={currency}
                theme={theme}
                themeStyle={themeStyle}
                onSetTheme={onSetTheme}
                onSetThemeStyle={onSetThemeStyle}
                fontScale={fontScale}
                onSetFontScale={onSetFontScale}
                fontFamily={fontFamily}
                onSetFontFamily={onSetFontFamily}
                customFontFamily={customFontFamily}
                onSetCustomFontFamily={onSetCustomFontFamily}
                petUi={petUi}
                scheduledTasks={state.scheduledTasks}
                scheduledTaskResults={state.scheduledTaskResults}
                onScheduledCommand={sendRpc}
                onOpenScheduledSession={(name) => { setSettingsOpen(false); void sendRpc({ cmd: "session_load", name, workspaceDir: state.settings!.workspaceDir }); }}
                active={active}
                initialPage={settingsPage}
                mcpSpecs={state.mcpSpecs}
                mcpBridged={state.mcpBridged}
                skills={state.skills}
                skillRoots={state.skillRoots}
                memory={state.memory}
                memoryDetail={state.memoryDetail}
                archivedSessions={state.archivedSessions}
                storageScan={state.storageScan}
                qq={state.qq}
                feishu={state.feishu}
                dingtalk={state.dingtalk}
                onClose={() => setSettingsOpen(false)}
                onSave={applySettingsPatch}
                onTestProvider={testProvider}
                providerTestResult={state.providerTestResult}
                providerDraft={providerDraft}
                onSignOutApiKey={signOutApiKey}
                onLoadQQ={loadQQSettings}
                onConnectQQ={connectQQ}
                onDisconnectQQ={disconnectQQ}
                onSaveQQConfig={saveQQConfig}
                onOpenQQApplyLink={() =>
                  openUrl("https://q.qq.com/qqbot/openclaw/login.html").catch(() => undefined)
                }
                onLoadFeishu={loadFeishuSettings}
                onConnectFeishu={connectFeishu}
                onDisconnectFeishu={disconnectFeishu}
                onSaveFeishuConfig={saveFeishuConfig}
                onOpenFeishuApplyLink={() =>
                  openUrl("https://open.feishu.cn/app").catch(() => undefined)
                }
                onLoadDingTalk={loadDingTalkSettings}
                onConnectDingTalk={connectDingTalk}
                onDisconnectDingTalk={disconnectDingTalk}
                onSaveDingTalkConfig={saveDingTalkConfig}
                onOpenDingTalkApplyLink={() =>
                  openUrl("https://open-dev.dingtalk.com/").catch(() => undefined)
                }
                onPickWorkspace={pickWorkspace}
                onAddMcpSpec={addMcpSpec}
                onRemoveMcpSpec={removeMcpSpec}
                onEnableMcpSpec={enableMcpSpec}
                onDisableMcpSpec={disableMcpSpec}
                onReconnectMcpSpecs={reconnectMcpSpecs}
                onRefreshOptionalComponents={refreshOptionalComponents}
                onAddSkillPath={addSkillPath}
                onRemoveSkillPath={removeSkillPath}
                onCreateSkill={createSkill}
                onSetSkillModel={setSkillModel}
                onReadMemory={(path) => sendRpc({ cmd: "memory_read", path })}
                onRefreshMemory={() => sendRpc({ cmd: "memory_refresh" })}
                onDeleteMemory={(path) => sendRpc({ cmd: "memory_delete", path })}
                onSaveMemory={(input) => sendRpc({ cmd: "memory_save", ...input })}
                onRefreshArchivedSessions={refreshArchivedSessions}
                onRestoreArchivedSession={(name) =>
                  sendRpc({ cmd: "session_restore_archived", name })
                }
                onDeleteArchivedSession={(name) =>
                  sendRpc({ cmd: "session_delete_archived", name })
                }
                onClearArchivedSessions={() => sendRpc({ cmd: "session_clear_archived" })}
                onScanStorage={scanStorage}
                onCleanStorage={cleanStorage}
                onOpenAbout={() => {
                  setSettingsOpen(false);
                  setAboutOpen(true);
                }}
              />
            ) : null}

            <JobsPop
              open={jobsOpen}
              onClose={() => setJobsOpen(false)}
              jobs={state.jobs}
              onStop={(jobId) => sendRpc({ cmd: "jobs_stop", jobId })}
              onStopAll={() => sendRpc({ cmd: "jobs_stop_all" })}
            />

            <Toast message={toast} />

            <AppContextMenu
              workspaceDir={state.settings?.workspaceDir}
              editor={state.settings?.editor}
              onPreviewFile={previewFile}
              onOpenHtmlFile={openHtmlFileInBrowser}
            />
          </>
        ) : null}
      </>
    </WorkspaceProvider>
    </PreviewContext.Provider>
  );
}

function WinMinimize() {
  return (
    <svg width="10" height="1" viewBox="0 0 10 1" aria-hidden>
      <rect width="10" height="1" fill="currentColor" />
    </svg>
  );
}
function WinMaximize() {
  return (
    <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden>
      <rect
        x="0.5"
        y="0.5"
        width="9"
        height="9"
        fill="none"
        stroke="currentColor"
        strokeWidth="1"
      />
    </svg>
  );
}
function WinRestore() {
  return (
    <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden>
      <rect
        x="2.5"
        y="0.5"
        width="7"
        height="7"
        fill="none"
        stroke="currentColor"
        strokeWidth="1"
      />
      <rect
        x="0.5"
        y="2.5"
        width="7"
        height="7"
        fill="var(--bg-2, #eee)"
        stroke="currentColor"
        strokeWidth="1"
      />
    </svg>
  );
}
function WinClose() {
  return (
    <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden>
      <line
        x1="0.5"
        y1="0.5"
        x2="9.5"
        y2="9.5"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
      <line
        x1="9.5"
        y1="0.5"
        x2="0.5"
        y2="9.5"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function shouldSkipInactiveTabRuntimeRender(
  prev: { tabId: string; active: boolean },
  next: { tabId: string; active: boolean },
): boolean {
  if (prev.tabId !== next.tabId) return false;
  if (prev.active !== next.active) return false;
  if (prev.active || next.active) return false;
  return true;
}

function areTabRuntimePropsEqual(prev: TabRuntimeProps, next: TabRuntimeProps): boolean {
  return shouldSkipInactiveTabRuntimeRender(prev, next);
}

const TabRuntime = memo(TabRuntimeInner, areTabRuntimePropsEqual);

function TitleBar({
  session,
  model,
  sideOn,
  ctxOn,
  contextInfoOn,
  bottomBarOn,
  onToggleSide,
  onToggleCtx,
  onShowContextInfo,
  onToggleBottomBar,
  onOpenCommands,
  onOpenSettings,
  onCopy,
  onExport,
  onClear,
  hasMessages,
}: {
  session: string;
  model?: string;
  sideOn: boolean;
  ctxOn: boolean;
  contextInfoOn: boolean;
  bottomBarOn: boolean;
  onToggleSide: () => void;
  onToggleCtx: () => void;
  onShowContextInfo: () => void;
  onToggleBottomBar: () => void;
  onOpenCommands: () => void;
  onOpenSettings: () => void;
  onCopy: () => void;
  onExport: () => void;
  onClear: () => void;
  hasMessages: boolean;
}) {
  useLang();
  const [menuOpen, setMenuOpen] = useState(false);
  const [isMaximized, setIsMaximized] = useState(false);
  const moreWrapRef = useRef<HTMLDivElement>(null);
  const isMac = document.documentElement.dataset.platform === "macos";
  const nativeWindow = hasNativeWindow();

  useEffect(() => {
    if (!nativeWindow) return;
    const win = getCurrentWindow();
    const syncWindowState = async () => {
      setIsMaximized(await readWindowExpanded(win, isMac));
    };
    void syncWindowState();
    let unlisten: (() => void) | undefined;
    win
      .listen("tauri://resize", async () => {
        await syncWindowState();
      })
      .then((fn) => {
        unlisten = fn;
      });
    let fullscreenUnlisten: (() => void) | undefined;
    win
      .listen("tauri://fullscreen", async () => {
        await syncWindowState();
      })
      .then((fn) => {
        fullscreenUnlisten = fn;
      });
    return () => {
      unlisten?.();
      fullscreenUnlisten?.();
    };
  }, [isMac, nativeWindow]);

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (moreWrapRef.current && !moreWrapRef.current.contains(e.target as Node))
        setMenuOpen(false);
    };
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, [menuOpen]);

  const win = getCurrentWindow();

  return (
    <header className="titlebar">
      {/* left: sidebar toggle + brand */}
      <div className="tb-left">
        <button
          type="button"
          className="iconbtn"
          data-on={sideOn}
          title={t("app.titlebar.sidebar")}
          aria-expanded={sideOn}
          onClick={onToggleSide}
        >
          <I.panel_l size={14} />
        </button>
        <div className="tb-meta" data-tauri-drag-region={nativeWindow || undefined}>
          <div className="brand" data-tauri-drag-region={nativeWindow || undefined}>
            <span className="mark" />
            <span className="brand-name">Jupiter</span>
          </div>
          {session && (
            <div className="crumbs" data-tauri-drag-region={nativeWindow || undefined}>
              <span className="sep">/</span>
              <span className="cur">{model ?? "—"}</span>
            </div>
          )}
        </div>
      </div>

      {/* center: drag region */}
      <span className="grow" data-tauri-drag-region={nativeWindow || undefined} />

      {/* right: panel toggles + more + window controls */}
      <div className="tb-right">
        <button
          type="button"
          className="iconbtn"
          data-on={contextInfoOn}
          title={t("contextPanel.showInfo")}
          aria-label={t("contextPanel.showInfo")}
          aria-expanded={contextInfoOn}
          onClick={onShowContextInfo}
        >
          <I.info size={14} />
        </button>
        <button
          type="button"
          className="iconbtn"
          data-on={bottomBarOn}
          title={t("contextPanel.toggleBottomBar")}
          aria-label={t("contextPanel.toggleBottomBar")}
          aria-expanded={bottomBarOn}
          onClick={onToggleBottomBar}
        >
          <I.panel_b size={14} />
        </button>
        <button
          type="button"
          className="iconbtn"
          data-on={ctxOn}
          title={t("contextPanel.toggleRightSidebar")}
          aria-label={t("contextPanel.toggleRightSidebar")}
          aria-expanded={ctxOn}
          onClick={onToggleCtx}
        >
          <I.panel_r size={14} />
        </button>

        <div ref={moreWrapRef} style={{ position: "relative" }}>
          <button
            type="button"
            className="iconbtn"
            title={t("app.titlebar.more")}
            onClick={() => setMenuOpen((v) => !v)}
          >
            <I.more size={14} />
          </button>
          {menuOpen ? (
            <div
              className="popup"
              style={{
                top: "calc(100% + 6px)",
                right: 0,
                left: "auto",
                bottom: "auto",
                width: 220,
              }}
            >
              <div className="popup-list">
                <div
                  className="popup-item"
                  onClick={() => {
                    onOpenCommands();
                    setMenuOpen(false);
                  }}
                >
                  <span className="ico">
                    <I.search size={12} />
                  </span>
                  <div className="nm">
                    <span>{t("app.titlebar.commandPalette")}</span>
                  </div>
                </div>
                <div
                  className="popup-item"
                  onClick={() => {
                    if (hasMessages) onCopy();
                    setMenuOpen(false);
                  }}
                  style={{ opacity: hasMessages ? 1 : 0.5 }}
                >
                  <span className="ico">
                    <I.copy size={12} />
                  </span>
                  <div className="nm">
                    <span>{t("app.titlebar.copyMd")}</span>
                  </div>
                </div>
                <div
                  className="popup-item"
                  onClick={() => {
                    if (hasMessages) onExport();
                    setMenuOpen(false);
                  }}
                  style={{ opacity: hasMessages ? 1 : 0.5 }}
                >
                  <span className="ico">
                    <I.download size={12} />
                  </span>
                  <div className="nm">
                    <span>{t("app.titlebar.exportMd")}</span>
                  </div>
                </div>
                <div
                  className="popup-item"
                  onClick={() => {
                    onClear();
                    setMenuOpen(false);
                  }}
                >
                  <span className="ico">
                    <I.x size={12} />
                  </span>
                  <div className="nm">
                    <span>{t("app.titlebar.clearChat")}</span>
                  </div>
                </div>
                <div
                  className="popup-item"
                  onClick={() => {
                    onOpenSettings();
                    setMenuOpen(false);
                  }}
                >
                  <span className="ico">
                    <I.cog size={12} />
                  </span>
                  <div className="nm">
                    <span>{t("app.titlebar.settings")}</span>
                  </div>
                </div>
              </div>
            </div>
          ) : null}
        </div>

        {/* window controls — use onMouseDown+stopPropagation so the drag region doesn't swallow the event */}
        {isMac || !nativeWindow ? null : (
          <div className="win-controls">
            <button
              type="button"
              className="win-ctrl"
              title={t("app.titlebar.minimize")}
              onMouseDown={(e) => {
                e.stopPropagation();
                win.minimize();
              }}
            >
              <WinMinimize />
            </button>
            <button
              type="button"
              className="win-ctrl"
              title={isMaximized ? t("app.titlebar.restore") : t("app.titlebar.maximize")}
              onMouseDown={(e) => {
                e.stopPropagation();
                void toggleWindowExpanded(win, false, isMaximized);
              }}
            >
              {isMaximized ? <WinRestore /> : <WinMaximize />}
            </button>
            <button
              type="button"
              className="win-ctrl close"
              title={t("app.titlebar.close")}
              onMouseDown={(e) => {
                e.stopPropagation();
                win.close();
              }}
            >
              <WinClose />
            </button>
          </div>
        )}
      </div>
    </header>
  );
}

export function TabBar({
  tabs,
  activeId,
  setActive,
  onClose,
  onNew,
  onParallel,
  parallelDisabled,
  singleTab,
}: {
  tabs: TabMeta[];
  activeId: string;
  setActive: (id: string) => void;
  onClose: (id: string) => void;
  onNew: () => void;
  onParallel: (id: string) => void;
  parallelDisabled?: boolean;
  singleTab?: boolean;
}) {
  useLang();
  const [menu, setMenu] = useState<{ tabId: string; left: number; top: number; target: HTMLElement } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuTab = menu ? tabs.find((tab) => tab.id === menu.tabId) : undefined;
  const dismissMenu = useCallback((restoreFocus = false) => {
    if (restoreFocus) menu?.target.focus();
    setMenu(null);
  }, [menu]);
  useEffect(() => {
    if (!menu) return;
    menuRef.current?.querySelector<HTMLButtonElement>("button")?.focus();
    const down = (event: MouseEvent) => { if (!menuRef.current?.contains(event.target as Node)) dismissMenu(); };
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); dismissMenu(true); }
      else if (event.key === "Tab") dismissMenu();
    };
    const close = () => dismissMenu();
    window.addEventListener("mousedown", down);
    window.addEventListener("keydown", key);
    window.addEventListener("resize", close);
    return () => { window.removeEventListener("mousedown", down); window.removeEventListener("keydown", key); window.removeEventListener("resize", close); };
  }, [menu, dismissMenu]);
  const openMenu = (target: HTMLElement, tabId: string, left: number, top: number) => {
    setMenu({ tabId, target, ...positionAppContextMenu({ left, top }, { width: 320, height: 46 }) });
  };
  return (
    <div className="tabbar" role="tablist" aria-label={t("app.tab.tabsLabel")}>
      {tabs.map((tab) => {
        const ws = tab.workspaceDir ?? "";
        const peers = tab.sessionId ? tabs.filter((item) => item.sessionId === tab.sessionId) : [];
        const shared = new Set(peers.map((peer) => peer.conversationViewId).filter(Boolean)).size > 1;
        const ordinal = peers.findIndex((item) => item.id === tab.id) + 1;
        const titleLabel = shared ? tab.sessionTitle || displayWorkspaceBasename(ws) : displayWorkspaceBasename(ws);
        const viewLabel = t("app.tab.viewNumber", { number: Math.max(1, ordinal) });
        const label = shared ? `${titleLabel} · ${viewLabel}` : titleLabel;
        return (
          <div
            key={tab.id}
            className="tab"
            role="tab"
            tabIndex={tab.id === activeId ? 0 : -1}
            aria-selected={tab.id === activeId}
            aria-label={label}
            data-active={tab.id === activeId}
            data-session-id={tab.sessionId}
            data-conversation-view-id={tab.conversationViewId}
            onClick={() => setActive(tab.id)}
            onContextMenu={(event) => { event.preventDefault(); event.stopPropagation(); openMenu(event.currentTarget, tab.id, event.clientX, event.clientY); }}
            onKeyDown={(event) => {
              if (event.target !== event.currentTarget) return;
              if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) {
                event.preventDefault(); const rect = event.currentTarget.getBoundingClientRect(); openMenu(event.currentTarget, tab.id, rect.left, rect.bottom);
              } else if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) {
                event.preventDefault(); const index = tabs.findIndex((item) => item.id === tab.id);
                const next = event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 : (index + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
                setActive(tabs[next].id);
                (event.currentTarget.parentElement?.children[next] as HTMLElement | undefined)?.focus();
              } else if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setActive(tab.id); }
            }}
            title={displayWorkspacePath(ws, label)}
          >
            <span className="dot" data-state={tab.busy ? "running" : "idle"} />
            <span className="label">{titleLabel}</span>
            {shared ? <span className="tab-view-number">{viewLabel}</span> : null}
            {!singleTab ? (
              <button
                type="button"
                className="close"
                aria-label={t("app.tab.closeTab")}
                onClick={(e) => {
                  e.stopPropagation();
                  onClose(tab.id);
                }}
              >
                <I.x size={11} />
              </button>
            ) : null}
          </div>
        );
      })}
      <div className="tab newtab" title={t("app.tab.newTabTitle")} onClick={onNew}>
        <I.plus size={12} />
        <span className="newtab-label">{t("app.tab.newTab")}</span>
      </div>
      {menu && menuTab ? createPortal(
        <div ref={menuRef} role="menu" className="app-context-menu shared-tab-menu" style={{ left: menu.left, top: menu.top }}>
          <button type="button" role="menuitem" disabled={parallelDisabled || !menuTab.sessionId || !menuTab.conversationViewId}
            onClick={() => { onParallel(menu.tabId); dismissMenu(true); }}>
            <Copy size={13} aria-hidden="true" /><span>{t("app.tab.parallel")}</span>
          </button>
        </div>, document.body) : null}
    </div>
  );
}

function MainHead({
  session,
  busy,
  hasMessages,
  onAbort,
  onCopy,
  onExport,
}: {
  session: string;
  busy: boolean;
  hasMessages: boolean;
  onAbort: () => void;
  onCopy: () => void;
  onExport: () => void;
}) {
  useLang();
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const exportMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!exportMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setExportMenuOpen(false);
      }
    };
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, [exportMenuOpen]);

  return (
    <div className="main-head">
      <div className="title-wrap">
        <h1>
          <span className="editable">{session}</span>
          {busy ? (
            <span className="pill" style={{ color: "var(--accent)" }}>
              <span className="dot" />
              <span className="shimmer">{t("app.header.running")}</span>
            </span>
          ) : null}
        </h1>
      </div>
      <span className="grow" />
      <div ref={exportMenuRef} className="head-action-wrap">
        <button
          type="button"
          className="h-btn"
          onClick={() => setExportMenuOpen((v) => !v)}
          disabled={!hasMessages}
          title={`${t("app.header.copy")} / ${t("app.header.export")}`}
        >
          <I.download size={12} /> {t("app.header.export")} <I.chev size={12} />
        </button>
        {exportMenuOpen ? (
          <div
            className="popup"
            style={{
              top: "calc(100% + 6px)",
              right: 0,
              left: "auto",
              bottom: "auto",
              width: 230,
            }}
          >
            <div className="popup-list">
              <div
                className="popup-item"
                onClick={() => {
                  onCopy();
                  setExportMenuOpen(false);
                }}
              >
                <span className="ico">
                  <I.copy size={12} />
                </span>
                <div className="nm">
                  <span>{t("app.header.copyMd")}</span>
                </div>
              </div>
              <div
                className="popup-item"
                onClick={() => {
                  onExport();
                  setExportMenuOpen(false);
                }}
              >
                <span className="ico">
                  <I.download size={12} />
                </span>
                <div className="nm">
                  <span>{t("app.header.exportMd")}</span>
                </div>
              </div>
            </div>
          </div>
        ) : null}
      </div>
      {busy ? (
        <button type="button" className="h-btn primary" onClick={onAbort}>
          <I.stop size={12} /> {t("app.header.abort")}
        </button>
      ) : null}
    </div>
  );
}

function EmptyState({
  onPick,
  workspaceDir,
  composer,
}: {
  onPick: (text: string) => void;
  workspaceDir?: string;
  composer: ReactNode;
}) {
  const lang = useLang();
  const suggestions = useMemo(
    () =>
      pickEmptySuggestions([
        t("app.empty.suggestion0"),
        t("app.empty.suggestion1"),
        t("app.empty.suggestion2"),
        t("app.empty.suggestion3"),
        t("app.empty.suggestion4"),
        t("app.empty.suggestion5"),
        t("app.empty.suggestion6"),
        t("app.empty.suggestion7"),
        t("app.empty.suggestion8"),
        t("app.empty.suggestion9"),
      ]),
    [lang],
  );
  const wsLabel = workspaceDir ? displayWorkspaceBasename(workspaceDir) : null;
  return (
    <div className="empty-state">
      <div className="empty-logo" />
      <div className="empty-title">{t("app.empty.welcome")}</div>
      <div className="empty-sub">
        {wsLabel ? (
          <>
            {t("app.empty.currentWorkspace")}
            <code>{wsLabel}</code>
          </>
        ) : (
          t("app.empty.selectWorkspace")
        )}
      </div>
      {composer}
      <div className="empty-suggestions">
        {suggestions.map((s) => (
          <button key={s} type="button" className="empty-suggestion" onClick={() => onPick(s)}>
            {s}
          </button>
        ))}
      </div>
    </div>
  );
}

export function NeedsSetupView({
  workspaceDir,
  onPickWorkspace,
  onSubmit,
}: {
  workspaceDir?: string;
  onPickWorkspace: () => void;
  onSubmit: (key: string) => void;
}) {
  useLang();
  const [key, setKey] = useState("");
  return (
    <div
      style={{
        flex: 1,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        padding: 24,
        gap: 18,
      }}
    >
      <div style={{ fontSize: 18, fontWeight: 600 }}>{t("app.setup.welcome")}</div>
      <div
        style={{
          fontSize: 12.5,
          color: "var(--muted)",
          maxWidth: 400,
          textAlign: "center",
        }}
      >
        {t("app.setup.description")}
      </div>
      <div
        style={{
          width: "min(420px, 100%)",
          display: "flex",
          flexDirection: "column",
          gap: 10,
        }}
      >
        <div className="setting-row" style={{ borderBottom: "none" }}>
          <div className="l">
            <div className="n">{t("app.setup.workspace")}</div>
            <div className="h">
              {displayWorkspacePath(workspaceDir, t("app.setup.notSelected"))}
            </div>
          </div>
          <button type="button" className="btn" onClick={onPickWorkspace}>
            {t("app.setup.choose")}
          </button>
        </div>
        <input
          className="field mono"
          type="password"
          value={key}
          onChange={(e) => setKey(e.target.value)}
          aria-label={t("app.setup.apiKeyLabel")}
          placeholder={t("app.setup.apiKeyPlaceholder")}
          style={{ width: "100%" }}
        />
        <div
          style={{
            border: "1px solid var(--border)",
            borderRadius: 12,
            background: "var(--panel)",
            color: "var(--muted)",
            padding: "11px 12px",
            display: "flex",
            gap: 10,
            alignItems: "flex-start",
          }}
        >
          <I.info size={15} style={{ marginTop: 1, flex: "0 0 auto" }} />
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ fontSize: 12.5, fontWeight: 650, color: "var(--fg)" }}>
              {t("app.setup.apiKeyHintTitle")}
            </div>
            <div style={{ fontSize: 12, lineHeight: 1.5, marginTop: 3 }}>
              {t("app.setup.apiKeyHintBody")}
            </div>
            <button
              type="button"
              className="btn ghost"
              style={{ marginTop: 7, padding: "4px 0", height: "auto" }}
              onClick={() => openUrl(DEEPSEEK_API_KEYS_URL).catch(() => undefined)}
              aria-label={t("app.setup.openApiKeysAria")}
            >
              <I.link size={13} />
              {t("app.setup.openApiKeys")}
            </button>
          </div>
        </div>
        <button
          type="button"
          className="btn primary"
          disabled={!key.trim()}
          onClick={() => onSubmit(key.trim())}
        >
          {t("app.setup.saveAndStart")}
        </button>
      </div>
    </div>
  );
}

function UpdateOverlay({
  update,
  onOpenRelease,
  onSkip,
  onDisablePrompts,
  onDismiss,
}: {
  update: AvailableUpdateEvent;
  onOpenRelease: (source: keyof UpdateReleaseUrls) => void;
  onSkip: () => void;
  onDisablePrompts: () => void;
  onDismiss: () => void;
}) {
  useLang();
  return (
    <div className="update-overlay" aria-live="polite">
      <div className="plan-banner update-overlay-card">
        <span className="ico">
          <I.rotate size={14} />
        </span>
        <div className="body">
          <div className="t">
            {t("app.update.available", {
              current: update.currentVersion,
              latest: update.latestVersion,
            })}
          </div>
          <div className="s">{t("app.update.openReleaseHint")}</div>
        </div>
        <div className="prog">
          <button type="button" onClick={() => onOpenRelease("gitee")}>
            {t("app.update.openGitee")}
          </button>
          <button type="button" onClick={() => onOpenRelease("github")}>
            {t("app.update.openGithub")}
          </button>
          <button type="button" onClick={onSkip}>
            {t("app.update.skipVersion")}
          </button>
          <button type="button" onClick={onDisablePrompts}>
            {t("app.update.disablePrompts")}
          </button>
          <button type="button" onClick={onDismiss}>
            {t("app.update.later")}
          </button>
        </div>
      </div>
    </div>
  );
}

type TabMeta = { id: string; workspaceDir?: string; busy?: boolean; sessionId?: string; conversationViewId?: string; sessionTitle?: string };
type AvailableUpdateEvent = Extract<UpdateCheckEvent, { status: "available" }>;
type UpdateCheckViewState =
  | UpdateCheckEvent
  | {
      type: "$update_check";
      mode: "manual";
      status: "idle";
      currentVersion: string;
      releaseUrls: UpdateReleaseUrls;
    };

const DEFAULT_UPDATE_RELEASE_URLS: UpdateReleaseUrls = {
  gitee: "https://gitee.com/nighty35628/jupiter/releases",
  github: "https://github.com/nighty35628/Jupiter/releases/latest",
};
const APP_VERSION = typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "0.0.0";

export function App() {
  const webSurface = !hasNativeWindow();
  const language = useLang();
  const [tabs, setTabs] = useState<TabMeta[]>([]);
  const [activeTabId, setActiveTabId] = useState<string>("");
  const [splashOn, setSplashOn] = useState<boolean>(() => shouldShowSplash());
  const [startupFailure, setStartupFailure] = useState<StartupFailureState | null>(null);
  const [startupRetryNonce, setStartupRetryNonce] = useState(0);
  const [rpcTransportFailure, setRpcTransportFailure] = useState<RpcSendFailure | null>(null);
  const [runtimeSnapshots, setRuntimeSnapshots] = useState<Record<string, TabRuntimeSnapshot>>({});
  const [petActivityByTab, setPetActivityByTab] = useState<Record<string, PetTabActivity>>({});
  const petActivityByTabRef = useRef(petActivityByTab);
  petActivityByTabRef.current = petActivityByTab;
  const petUi = useDesktopPets();
  const [sidebarSessions, setSidebarSessions] = useState<SessionInfo[]>([]);
  const [sidebarImportSources, setSidebarImportSources] = useState<ExternalSessionApp[]>([]);
  const [sidebarImportCandidates, setSidebarImportCandidates] = useState<
    ExternalSessionCandidate[]
  >([]);
  const dispatchersRef = useRef<Map<string, TabDispatcher>>(new Map());
  const pendingEventsRef = useRef<Map<string, TabAction[]>>(new Map());
  const runtimeControlsRef = useRef<Map<string, TabRuntimeControls>>(new Map());
  const rpcSendQueueRef = useRef<Promise<void>>(Promise.resolve());
  const rpcTransportFailureRef = useRef<RpcSendFailure | null>(null);
  const startupStderrRef = useRef<string[]>([]);
  const tabsRef = useRef<TabMeta[]>([]);
  const knownTabIdsRef = useRef<Set<string>>(new Set());
  const pendingRestoredFocusRef = useRef<Set<string>>(new Set());
  const sessionLoadRequestIdRef = useRef(0);
  useEffect(() => installRendererDiagnostics(), []);
  useEffect(() => {
    tabsRef.current = tabs;
    knownTabIdsRef.current = new Set(tabs.map((tab) => tab.id));
  }, [tabs]);

  const [pendingUpdate, setPendingUpdate] = useState<AvailableUpdateEvent | null>(null);
  const [updateCheck, setUpdateCheck] = useState<UpdateCheckViewState>({
    type: "$update_check",
    mode: "manual",
    status: "idle",
    currentVersion: APP_VERSION,
    releaseUrls: DEFAULT_UPDATE_RELEASE_URLS,
  });
  const [currency, setCurrency] = useState<"CNY" | "USD">(() => {
    const v = localStorage.getItem("jupiter.currency");
    return v === "USD" ? "USD" : "CNY";
  });
  const [theme, setTheme] = useState<Theme>(() => {
    const v = localStorage.getItem("jupiter.theme");
    const style = localStorage.getItem("jupiter.themeStyle");
    if (isThemeStyle(style)) return themeForStyle(style);
    return isTheme(v) ? v : THEME.LIGHT;
  });
  const [themeStyle, setThemeStyle] = useState<ThemeStyle>(() => {
    const style = localStorage.getItem("jupiter.themeStyle");
    if (isThemeStyle(style)) return style;
    const storedTheme = localStorage.getItem("jupiter.theme");
    return defaultStyleForTheme(isTheme(storedTheme) ? storedTheme : THEME.LIGHT);
  });
  const [fontScale, setFontScale] = useState<FontScale>(() => {
    const v = localStorage.getItem("jupiter.fontScale");
    return isFontScale(v) ? v : FONT_SCALE.MEDIUM;
  });
  const [fontFamily, setFontFamily] = useState<FontFamily>(() => {
    const v = localStorage.getItem("jupiter.fontFamily");
    return isFontFamily(v) ? v : FONT_FAMILY.SANS;
  });
  const [customFontFamily, setCustomFontFamily] = useState<string>(() => {
    return localStorage.getItem("jupiter.customFontFamily") ?? "";
  });
  const {
    collapsed: desktopSideCollapsed,
    toggle: onToggleSide,
    requireCollapsed: requireSideCollapsed,
    releaseCollapsed: releaseSideCollapsed,
  } = useAutoCollapse("jupiter.sideCollapsed");
  const {
    collapsed: desktopCtxCollapsed,
    toggle: onToggleCtx,
    requireCollapsed: requireCtxCollapsed,
    releaseCollapsed: releaseCtxCollapsed,
  } = useAutoCollapse("jupiter.ctxCollapsed");
  const {
    collapsed: bottomCollapsed,
    toggle: onToggleBottom,
    requireCollapsed: requireBottomCollapsed,
  } = useAutoCollapse("jupiter.bottomCollapsed", true);

  const [viewportWidth, setViewportWidth] = useState(() => window.innerWidth);
  const [viewportHeight, setViewportHeight] = useState(() => window.innerHeight);
  const layoutScale = webSurface ? FONT_SCALE_ZOOM[fontScale] : 1;
  const layoutWidth = viewportWidth / layoutScale;
  const webLayout = useWebLayout(webSurface, layoutWidth, activeTabId);
  const sideCollapsed = webSurface ? webLayout.sideCollapsed : desktopSideCollapsed;
  const ctxCollapsed = webSurface ? webLayout.ctxCollapsed : desktopCtxCollapsed;
  const activeRuntimeSnapshot = activeTabId ? runtimeSnapshots[activeTabId] : undefined;
  const activeContextInfoOpen = activeRuntimeSnapshot?.contextInfoOpen ?? false;
  const rightDocked =
    webLayout.stage === "wide" && (activeContextInfoOpen || (!ctxCollapsed && bottomCollapsed));
  const { width: sideWidth, onMouseDown: onSideResizeDown } = useResizable(
    "side",
    sideCollapsed,
    false,
    webSurface
      ? {
          maxWidth: webSideMaxWidth(layoutWidth, rightDocked),
          scale: layoutScale,
          persistKey: `${WEB_LAYOUT_KEY}sideWidth`,
        }
      : undefined,
  );
  const { width: ctxWidth, onMouseDown: onCtxResizeDown } = useResizable(
    "ctx",
    ctxCollapsed,
    true,
    webSurface
      ? {
          maxWidth: webContextMaxWidth(layoutWidth, sideCollapsed ? 0 : sideWidth),
          scale: layoutScale,
          persistKey: `${WEB_LAYOUT_KEY}ctxWidth`,
        }
      : undefined,
  );
  const { height: bottomHeight, onMouseDown: onBottomResizeDown } = useBottomResizable(
    bottomCollapsed,
    webSurface
      ? {
          maxHeight: Math.max(
            80,
            Math.min((viewportHeight / layoutScale) * 0.65, viewportHeight / layoutScale - 320),
          ),
          scale: layoutScale,
          persistKey: `${WEB_LAYOUT_KEY}bottomHeight`,
        }
      : undefined,
  );
  const webNarrow = webSurface && webLayout.stage === "narrow";
  const closeWebDrawers = useCallback(() => {
    if (!webSurface || webLayout.stage === "wide") return;
    webLayout.closeDrawers();
    runtimeControlsRef.current.get(activeTabId)?.closeContextInfo();
  }, [webSurface, webLayout.stage, webLayout.closeDrawers, activeTabId]);
  const toggleWebSide = useCallback(() => {
    if (!webSurface) {
      onToggleSide();
      return;
    }
    if (webNarrow) runtimeControlsRef.current.get(activeTabId)?.closeContextInfo();
    webLayout.toggleSide();
  }, [webSurface, webNarrow, activeTabId, onToggleSide, webLayout.toggleSide]);
  const toggleWebContext = useCallback(() => {
    if (webSurface) webLayout.toggleContext();
    else onToggleCtx();
  }, [webSurface, webLayout.toggleContext, onToggleCtx]);
  useEffect(() => {
    if (webSurface && activeContextInfoOpen) webLayout.closeDrawers();
  }, [webSurface, activeContextInfoOpen, webLayout.closeDrawers]);
  const webDrawer = !webSurface
    ? null
    : webNarrow && !sideCollapsed
      ? "side"
      : webLayout.stage !== "wide" && activeContextInfoOpen
        ? "info"
        : webLayout.stage !== "wide" && !ctxCollapsed && bottomCollapsed
          ? "ctx"
          : null;
  useWebDrawer(webDrawer, closeWebDrawers, activeRuntimeSnapshot?.overlayOpen ?? false);
  useEffect(() => {
    if (document.documentElement.dataset.hostPlatform !== "android") return;
    const back = (event: Event) => {
      if (event.defaultPrevented) return;
      if (webDrawer) closeWebDrawers();
      else if (!bottomCollapsed) onToggleBottom();
      else return;
      event.preventDefault();
    };
    window.addEventListener("jupiter:android-back", back);
    return () => window.removeEventListener("jupiter:android-back", back);
  }, [webDrawer, closeWebDrawers, bottomCollapsed, onToggleBottom]);
  useEffect(() => {
    if (!webSurface) return;
    const selectors = [
      ...(sideCollapsed ? [".sidebar"] : []),
      ...(bottomCollapsed && (ctxCollapsed || activeContextInfoOpen)
        ? ['.ctx[data-placement="side"]']
        : []),
      ...(!activeContextInfoOpen ? [".context-info-popover"] : []),
    ];
    return makeInert(
      selectors.flatMap((selector) => Array.from(document.querySelectorAll<HTMLElement>(selector))),
    );
  }, [
    webSurface,
    sideCollapsed,
    ctxCollapsed,
    activeContextInfoOpen,
    bottomCollapsed,
    activeTabId,
  ]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.dataset.themeStyle = themeStyle;
    localStorage.setItem("jupiter.theme", theme);
    localStorage.setItem("jupiter.themeStyle", themeStyle);
  }, [theme, themeStyle]);

  useEffect(() => {
    let raf = 0;
    let prevStage: ResponsiveStage | null = null;

    const sync = () => {
      raf = 0;
      const width = window.innerWidth;
      setViewportWidth(width);
      setViewportHeight(window.innerHeight);
      if (webSurface) return;
      const next = responsiveStage(width);
      if (prevStage === next) return;
      const prev = prevStage;
      prevStage = next;

      if (next === RESPONSIVE_STAGE.WIDE) {
        releaseCtxCollapsed();
        releaseSideCollapsed();
      } else if (next === RESPONSIVE_STAGE.COMPACT) {
        // Only force ctx collapse when entering compact from wider — coming
        // from narrow, the user may have manually opened ctx and we keep that.
        if (prev === null || prev === RESPONSIVE_STAGE.WIDE) requireCtxCollapsed();
        requireBottomCollapsed();
        releaseSideCollapsed();
      } else {
        requireCtxCollapsed();
        requireBottomCollapsed();
        requireSideCollapsed();
      }
    };

    const onResize = () => {
      if (raf) return;
      raf = window.requestAnimationFrame(sync);
    };

    sync();
    window.addEventListener("resize", onResize);
    return () => {
      if (raf) window.cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
    };
  }, [
    webSurface,
    requireBottomCollapsed,
    requireCtxCollapsed,
    releaseCtxCollapsed,
    requireSideCollapsed,
    releaseSideCollapsed,
  ]);

  useEffect(() => {
    // Chromium webview supports `zoom`; scales every px-based size without touching CSS rules.
    document.documentElement.style.setProperty("zoom", String(FONT_SCALE_ZOOM[fontScale]));
    document.documentElement.style.setProperty("--web-scale", String(FONT_SCALE_ZOOM[fontScale]));
    localStorage.setItem("jupiter.fontScale", fontScale);
  }, [fontScale]);

  useEffect(() => {
    const custom = customFontFamily.trim();
    const stack =
      fontFamily === FONT_FAMILY.CUSTOM && custom
        ? custom
        : (FONT_FAMILY_STACK[fontFamily] ?? FONT_FAMILY_STACK.sans);
    document.documentElement.style.setProperty("--font-sans", stack);
    localStorage.setItem("jupiter.fontFamily", fontFamily);
    localStorage.setItem("jupiter.customFontFamily", customFontFamily);
  }, [fontFamily, customFontFamily]);

  useEffect(() => {
    const onCur = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (detail === "CNY" || detail === "USD") setCurrency(detail);
    };
    window.addEventListener("jupiter:currency", onCur);
    return () => window.removeEventListener("jupiter:currency", onCur);
  }, []);

  const deliverToTab = useCallback((tabId: string, action: TabAction) => {
    const dispatch = dispatchersRef.current.get(tabId);
    if (dispatch) {
      dispatch(action);
      return true;
    } else {
      const buf = pendingEventsRef.current.get(tabId) ?? [];
      buf.push(action);
      pendingEventsRef.current.set(tabId, buf);
      return false;
    }
  }, []);

  const updatePetFromIncoming = useCallback((tabId: string, event: IncomingEvent) => {
    if (!petIncomingAffectsActivity(event)) return;
    setPetActivityByTab((current) => {
      const previous = current[tabId];
      const next = reducePetIncoming(previous, event);
      return next === previous ? current : { ...current, [tabId]: next };
    });
  }, []);

  const updatePetFromOutgoing = useCallback(
    (tabId: string, command: OutgoingCommand, expectedCompletionSequence?: number) => {
      setPetActivityByTab((current) => {
        const previous = current[tabId];
        if (
          expectedCompletionSequence !== undefined &&
          (previous?.completionSequence ?? 0) !== expectedCompletionSequence
        ) {
          return current;
        }
        const next = reducePetOutgoing(previous, command);
        return next === previous ? current : { ...current, [tabId]: next };
      });
    },
    [],
  );

  const registerDispatch = useCallback((tabId: string, d: TabDispatcher | null) => {
    if (d) {
      dispatchersRef.current.set(tabId, d);
      const buf = pendingEventsRef.current.get(tabId);
      if (buf && buf.length > 0) {
        for (const action of buf) d(action);
        pendingEventsRef.current.delete(tabId);
      }
      if (buf?.some((action) => action.t === "incoming" && action.event.type === "$session_loaded") && pendingRestoredFocusRef.current.delete(tabId)) {
        setActiveTabId(tabId);
      }
    } else {
      dispatchersRef.current.delete(tabId);
    }
  }, []);

  const invokeRpcLine = useCallback((line: string, label: string): Promise<void> => {
    const blocked = rpcTransportFailureRef.current;
    if (blocked) {
      return Promise.reject(
        new RpcSendFailure(
          "blocked",
          `RPC send blocked after transport failure: ${blocked.message}`,
          blocked,
        ),
      );
    }
    return invoke("rpc_send", { line })
      .then(() => undefined)
      .catch((err) => {
        const failure = coerceRpcSendFailure(err);
        rpcTransportFailureRef.current = failure;
        setRpcTransportFailure(failure);
        console.error(`${label} failed`, err);
        throw failure;
      });
  }, []);

  const enqueueRpcLine = useCallback(
    (line: string, label: string): Promise<void> => {
      const write = (): Promise<void> => invokeRpcLine(line, label);
      const current = rpcSendQueueRef.current;
      const next = current.then(write, write);
      rpcSendQueueRef.current = next.catch(() => {});
      return next;
    },
    [invokeRpcLine],
  );

  const sendRpcToTab = useCallback(
    (tabId: string, cmd: OutgoingCommand): Promise<void> => {
      if (!tabId) {
        const failure = new RpcSendFailure("unknown", "RPC tab id is missing");
        const rejected = Promise.reject<void>(failure);
        void rejected.catch(() => undefined);
        return rejected;
      }
      const updateAfterDelivery = petOutgoingWaitsForDelivery(cmd);
      const expectedCompletionSequence =
        petActivityByTabRef.current[tabId]?.completionSequence ?? 0;
      if (!updateAfterDelivery) updatePetFromOutgoing(tabId, cmd);
      const payload = { tabId, ...cmd };
      const line = JSON.stringify(payload);
      const delivery = enqueueRpcLine(line, cmd.cmd);
      if (updateAfterDelivery) {
        void delivery
          .then(() => updatePetFromOutgoing(tabId, cmd, expectedCompletionSequence))
          .catch(() => undefined);
      }
      return delivery;
    },
    [enqueueRpcLine, updatePetFromOutgoing],
  );

  const onRuntimeSnapshot = useCallback((tabId: string, snapshot: TabRuntimeSnapshot) => {
    setRuntimeSnapshots((prev) => {
      const current = prev[tabId];
      if (
        current &&
        current.currentSession === snapshot.currentSession &&
        current.sessionId === snapshot.sessionId &&
        current.conversationViewId === snapshot.conversationViewId &&
        current.sessionTitle === snapshot.sessionTitle &&
        current.busy === snapshot.busy &&
        current.sessions === snapshot.sessions &&
        current.importSources === snapshot.importSources &&
        current.importCandidates === snapshot.importCandidates &&
        current.workspaceDir === snapshot.workspaceDir &&
        current.recentWorkspaces === snapshot.recentWorkspaces &&
        current.model === snapshot.model &&
        current.hasMessages === snapshot.hasMessages &&
        current.contextInfoOpen === snapshot.contextInfoOpen &&
        current.overlayOpen === snapshot.overlayOpen
      ) {
        return prev;
      }
      return { ...prev, [tabId]: snapshot };
    });
  }, []);

  const registerRuntimeControls = useCallback(
    (tabId: string, controls: TabRuntimeControls | null) => {
      if (controls) runtimeControlsRef.current.set(tabId, controls);
      else runtimeControlsRef.current.delete(tabId);
    },
    [],
  );

  const retryStartup = useCallback(() => {
    setStartupRetryNonce((n) => n + 1);
  }, []);

  const sendGlobalRpc = useCallback(
    (cmd: OutgoingCommand) => {
      void enqueueRpcLine(JSON.stringify(cmd), cmd.cmd).catch(() => undefined);
    },
    [enqueueRpcLine],
  );

  const checkForUpdates = useCallback(
    (manual: boolean) => {
      sendGlobalRpc({ cmd: "update_check", manual });
    },
    [sendGlobalRpc],
  );

  const openUpdateRelease = useCallback(
    (source: keyof UpdateReleaseUrls) => {
      const urls =
        updateCheck.status === "available" ||
        updateCheck.status === "up_to_date" ||
        updateCheck.status === "suppressed" ||
        updateCheck.status === "checking" ||
        updateCheck.status === "error"
          ? updateCheck.releaseUrls
          : DEFAULT_UPDATE_RELEASE_URLS;
      openExternalUrl(urls[source]).catch(() => undefined);
    },
    [updateCheck],
  );

  const skipPendingUpdate = useCallback(() => {
    if (!pendingUpdate) return;
    sendGlobalRpc({ cmd: "update_skip", version: pendingUpdate.latestVersion });
    setPendingUpdate(null);
  }, [pendingUpdate, sendGlobalRpc]);

  const disableUpdatePrompts = useCallback(() => {
    sendGlobalRpc({ cmd: "update_disable_prompts" });
    setPendingUpdate(null);
  }, [sendGlobalRpc]);

  useEffect(() => {
    let cancelled = false;
    let acceptingSubscriptions = true;
    const cleanups: Array<() => void> = [];

    const setup = async () => {
      startupStderrRef.current = [];
      setStartupFailure(null);
      const subscriptionPromises = [
        listen<{ data: string }>("rpc:event", (e) => {
          try {
            const ev = JSON.parse(e.payload.data) as IncomingEvent;
            if (ev.type === "$preview_url") {
              resolvePreview(ev);
              return;
            }
            if (ev.type === "user.message" && ev.clientId) {
              if (ev.tabId) runtimeControlsRef.current.get(ev.tabId)?.clearAbortDraft(ev.clientId);
              acknowledgeImageSubmission(ev.clientId);
            }
            if (ev.type === "$session_loaded" || ev.type === "$session_reconciled") {
              for (const message of ev.messages)
                if (message.kind === "user" && message.clientId)
                  acknowledgeImageSubmission(message.clientId);
            }
            recordIncomingDiagnostic(ev, e.payload.data.length);
            const tabId = ev.tabId;

            if (ev.type === "$turn_complete" && tabId) {
              const controls = runtimeControlsRef.current.get(tabId);
              if (controls) controls.finishPrompt(ev.unacceptedClientId);
              else if (ev.unacceptedClientId) acknowledgeImageSubmission(ev.unacceptedClientId);
            }

            if (ev.type === "$update_check") {
              setUpdateCheck(ev);
              if (ev.mode === "auto" && ev.status === "available") {
                setPendingUpdate(ev);
              }
              return;
            }

            if (ev.type === "$tab_opened" && tabId) {
              updatePetFromIncoming(tabId, ev);
              knownTabIdsRef.current.add(tabId);
              const delayRestoredFocus = Boolean(ev.active && ev.restoringSession);
              if (delayRestoredFocus) {
                pendingRestoredFocusRef.current.add(tabId);
              }
              setTabs((prev) =>
                prev.some((t) => t.id === tabId)
                  ? prev.map((t) =>
                      t.id === tabId
                        ? {
                            ...t,
                            workspaceDir: ev.workspaceDir,
                            sessionId: ev.sessionId ?? t.sessionId,
                            conversationViewId: ev.conversationViewId ?? t.conversationViewId,
                            sessionTitle: ev.sessionTitle ?? t.sessionTitle,
                            busy: ev.busy ?? t.busy,
                          }
                        : t,
                    )
                  : [
                      ...prev,
                      {
                        id: tabId,
                        workspaceDir: ev.workspaceDir,
                        sessionId: ev.sessionId,
                        conversationViewId: ev.conversationViewId,
                        sessionTitle: ev.sessionTitle,
                        busy: ev.busy,
                      },
                    ],
              );
              deliverToTab(tabId, { t: "incoming", event: ev });
              if (ev.busy !== undefined) {
                deliverToTab(tabId, { t: "set_busy", busy: ev.busy });
              }
              // Focus the tab the backend marked active (user-opened, or the
              // restored focused tab); otherwise keep focus, but make sure
              // *some* tab is active during a multi-tab restore.
              setActiveTabId((prev) =>
                ev.active || !prev ? (delayRestoredFocus && prev ? prev : tabId) : prev,
              );
              return;
            }
            if (ev.type === "$tab_closed" && tabId) {
              knownTabIdsRef.current.delete(tabId);
              setTabs((prev) => prev.filter((t) => t.id !== tabId));
              setActiveTabId((prev) => {
                if (prev !== tabId) return prev;
                const remaining = tabsRef.current.filter((t) => t.id !== tabId);
                return remaining[0]?.id ?? "";
              });
              setRuntimeSnapshots((prev) => {
                if (!(tabId in prev)) return prev;
                const next = { ...prev };
                delete next[tabId];
                return next;
              });
              setPetActivityByTab((prev) => {
                if (!(tabId in prev)) return prev;
                const next = { ...prev };
                delete next[tabId];
                return next;
              });
              dispatchersRef.current.delete(tabId);
              pendingEventsRef.current.delete(tabId);
              runtimeControlsRef.current.delete(tabId);
              return;
            }

            if (tabId && !knownTabIdsRef.current.has(tabId) && !dispatchersRef.current.has(tabId)) {
              return;
            }

            if (tabId) updatePetFromIncoming(tabId, ev);

            if (ev.type === "$settings" && tabId) {
              setTabs((prev) =>
                prev.map((t) => (t.id === tabId ? { ...t, workspaceDir: ev.workspaceDir } : t)),
              );
            }

            if (ev.type === "$sessions") {
              setSidebarSessions(ev.items);
            }

            if (ev.type === "$session_import_sources") {
              setSidebarImportSources(ev.apps);
              setSidebarImportCandidates(ev.candidates ?? []);
            }

            if (
              ev.type === "$sessions" ||
              ev.type === "$archived_sessions" ||
              ev.type === "$session_import_sources"
            ) {
              const ids = new Set([
                ...(tabId ? [tabId] : []),
                ...tabsRef.current.map((t) => t.id),
                ...dispatchersRef.current.keys(),
              ]);
              for (const id of ids) {
                deliverToTab(id, { t: "incoming", event: ev });
              }
              return;
            }

            if (ev.type === "$jobs") {
              for (const id of dispatchersRef.current.keys()) {
                deliverToTab(id, { t: "incoming", event: ev });
              }
              return;
            }

            const target = tabId;
            if (target) {
              const busy = tabBusyFromIncomingEvent(ev);
              if (busy !== null) {
                setTabs((prev) => {
                  let changed = false;
                  const next = prev.map((tab) => {
                    if (tab.id !== target || tab.busy === busy) return tab;
                    changed = true;
                    return { ...tab, busy };
                  });
                  return changed ? next : prev;
                });
              }
              if (ev.type === "$mention_results") {
                deliverToTab(target, {
                  t: "mention_results",
                  results: {
                    nonce: ev.nonce,
                    query: ev.query,
                    results: ev.results,
                  },
                });
                return;
              }
              if (ev.type === "$mention_preview") {
                deliverToTab(target, {
                  t: "mention_preview",
                  preview: {
                    nonce: ev.nonce,
                    path: ev.path,
                    head: ev.head,
                    totalLines: ev.totalLines,
                  },
                });
                return;
              }
              const delivered = deliverToTab(target, { t: "incoming", event: ev });
              if (
                ev.type === "$session_loaded" &&
                pendingRestoredFocusRef.current.has(target) &&
                delivered
              ) {
                pendingRestoredFocusRef.current.delete(target);
                setActiveTabId(target);
              }
            }
          } catch {
            console.error("bad rpc:event line", e.payload.data);
          }
        }),
        listen<{ data: string }>("rpc:stderr", (e) => {
          startupStderrRef.current = [...startupStderrRef.current, e.payload.data].slice(-12);
          setStartupFailure((prev) =>
            prev
              ? coerceStartupFailure(
                  prev.details[0] ?? t("app.startupFailedUnknown"),
                  startupStderrRef.current,
                )
              : prev,
          );
          console.warn("[jupiter stderr]", e.payload.data);
        }),
        listen<{ code: number | null }>("rpc:exit", (e) => {
          reportDesktopDiagnostic({ name: "rpc_exit", code: e.payload.code ?? -1 });
          const failure = new RpcSendFailure(
            "unknown",
            `Jupiter core exited (code ${e.payload.code ?? "?"}); pending command delivery is unknown`,
          );
          rpcTransportFailureRef.current = failure;
          setRpcTransportFailure(failure);
          rpcSendQueueRef.current = Promise.resolve();
          if (dispatchersRef.current.size === 0) {
            setStartupFailure(
              coerceStartupFailure(
                new Error(`jupiter exited (code ${e.payload.code ?? "?"})`),
                startupStderrRef.current,
              ),
            );
          }
          for (const dispatch of dispatchersRef.current.values()) {
            dispatch({ t: "rpc_exit", code: e.payload.code });
          }
          setPetActivityByTab((current) => {
            const next: Record<string, PetTabActivity> = {};
            for (const [tabId, activity] of Object.entries(current)) {
              next[tabId] = {
                ...activity,
                busy: false,
                activeToolCalls: [],
                pendingApprovals: [],
                skillRunning: false,
              };
            }
            return next;
          });
        }),
      ];
      for (const subscription of subscriptionPromises) {
        void subscription.then(
          (unsubscribe) => {
            if (cancelled || !acceptingSubscriptions) unsubscribe();
            else cleanups.push(unsubscribe);
          },
          () => undefined,
        );
      }
      try {
        await Promise.all(subscriptionPromises);
      } catch (error) {
        acceptingSubscriptions = false;
        for (const cleanup of cleanups.splice(0)) cleanup();
        throw error;
      }
      if (cancelled) {
        return;
      }
      try {
        await invoke("rpc_spawn");
        rpcTransportFailureRef.current = null;
        setRpcTransportFailure(null);
        rpcSendQueueRef.current = Promise.resolve();
        // WebView reload (DevTools F5, host respawn) keeps the Node child
        // alive but loses every $tab_opened / $settings / $needs_setup that
        // already fired. Ask the desktop server to re-emit them.
        if (!cancelled) {
          await enqueueRpcLine(JSON.stringify({ cmd: "desktop_resync", historyPaging: true }), "desktop_resync");
        }
      } catch (err) {
        if (!cancelled) {
          const failure =
            err instanceof RpcSendFailure
              ? err
              : new RpcSendFailure("not_spawned", String(err), err);
          rpcTransportFailureRef.current = failure;
          setRpcTransportFailure(failure);
          setStartupFailure(coerceStartupFailure(err, startupStderrRef.current));
          console.error("rpc_spawn failed", err);
        }
      }
    };
    void setup().catch((error) => {
      if (cancelled) return;
      setStartupFailure(coerceStartupFailure(error, startupStderrRef.current));
      console.error("desktop event setup failed", error);
    });
    return () => {
      cancelled = true;
      acceptingSubscriptions = false;
      for (const c of cleanups) c();
    };
  }, [deliverToTab, enqueueRpcLine, startupRetryNonce, updatePetFromIncoming]);

  // Tell the backend which tab is focused so a restart can reopen on it (#1244).
  useEffect(() => {
    if (!activeTabId) return;
    sendGlobalRpc({ cmd: "tab_activate", tabId: activeTabId });
  }, [activeTabId, sendGlobalRpc]);

  const openTab = useCallback(() => {
    sendGlobalRpc({ cmd: "tab_open" });
  }, [sendGlobalRpc]);

  const closeTab = useCallback(
    (id: string) => {
      if (tabs.length <= 1) return;
      void sendRpcToTab(id, { cmd: "tab_close" });
    },
    [sendRpcToTab, tabs.length],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.defaultPrevented ||
        document.querySelector(
          ".settings-card, .settings-mask, .jobs-mask, .about-mask, .wd-mask, .cmdk-mask",
        )
      )
        return;
      const shortcut = matchDesktopShortcut(e);
      const tabIndex = shortcut ? tabIndexFromShortcutAction(shortcut) : null;
      if (shortcut === "new-tab") {
        e.preventDefault();
        openTab();
      } else if (shortcut === "close-tab" && activeTabId && tabs.length > 1) {
        e.preventDefault();
        closeTab(activeTabId);
      } else if (shortcut === "switch-next-tab" || shortcut === "switch-prev-tab") {
        if (tabs.length <= 1) return;
        e.preventDefault();
        const idx = tabs.findIndex((t) => t.id === activeTabId);
        const next =
          shortcut === "switch-prev-tab"
            ? (idx - 1 + tabs.length) % tabs.length
            : (idx + 1) % tabs.length;
        const target = tabs[next];
        if (target) setActiveTabId(target.id);
      } else if (shortcut === "previous-tab" || shortcut === "next-tab") {
        if (tabs.length <= 1) return;
        e.preventDefault();
        const idx = tabs.findIndex((t) => t.id === activeTabId);
        const next =
          shortcut === "previous-tab"
            ? (idx - 1 + tabs.length) % tabs.length
            : (idx + 1) % tabs.length;
        const target = tabs[next];
        if (target) setActiveTabId(target.id);
      } else if (tabIndex !== null) {
        const target = tabs[tabIndex];
        if (!target) return;
        e.preventDefault();
        setActiveTabId(target.id);
      } else if (shortcut === "toggle-right-sidebar") {
        e.preventDefault();
        runtimeControlsRef.current.get(activeTabId)?.toggleContextPanel();
      } else if (shortcut === "toggle-left-sidebar") {
        e.preventDefault();
        toggleWebSide();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openTab, closeTab, activeTabId, tabs, toggleWebSide]);

  const onSetTheme = useCallback((nextTheme: Theme) => {
    setTheme(nextTheme);
    setThemeStyle(defaultStyleForTheme(nextTheme));
  }, []);

  const onSetThemeStyle = useCallback((nextStyle: ThemeStyle) => {
    setThemeStyle(nextStyle);
    setTheme(themeForStyle(nextStyle));
  }, []);

  const onToggleTheme = useCallback(() => {
    onSetTheme(theme === THEME.DARK ? THEME.LIGHT : THEME.DARK);
  }, [onSetTheme, theme]);

  const onToggleCurrency = useCallback(() => {
    setCurrency((c) => {
      const next = c === "CNY" ? "USD" : "CNY";
      localStorage.setItem("jupiter.currency", next);
      window.dispatchEvent(new CustomEvent("jupiter:currency", { detail: next }));
      return next;
    });
  }, []);

  const activeTabMeta = tabs.find((tab) => tab.id === activeTabId);
  const activeBusy = Boolean(activeRuntimeSnapshot?.busy || activeTabMeta?.busy);
  const activeWorkspaceDir = activeRuntimeSnapshot?.workspaceDir ?? activeTabMeta?.workspaceDir;
  const activeRecentWorkspaces = activeRuntimeSnapshot?.recentWorkspaces ?? [];
  const displayTabs = useMemo(
    () =>
      tabs.map((tab) => {
        const snapshot = runtimeSnapshots[tab.id];
        const workspaceDir = snapshot?.workspaceDir ?? tab.workspaceDir;
        const busy = snapshot?.busy ?? tab.busy;
        const sessionId = snapshot ? snapshot.sessionId : tab.sessionId;
        const conversationViewId = snapshot ? snapshot.conversationViewId : tab.conversationViewId;
        const sessionTitle = snapshot?.sessions.find((session) => session.name === snapshot.currentSession)?.summary ?? snapshot?.sessionTitle ?? tab.sessionTitle;
        if (workspaceDir === tab.workspaceDir && busy === tab.busy && sessionId === tab.sessionId && conversationViewId === tab.conversationViewId && sessionTitle === tab.sessionTitle) return tab;
        return { ...tab, workspaceDir, busy, sessionId, conversationViewId, sessionTitle };
      }),
    [runtimeSnapshots, tabs],
  );
  const sidebarSessionActivity = useMemo(() => {
    const activity: Record<string, { busy: boolean }> = {};
    for (const snapshot of Object.values(runtimeSnapshots)) {
      if (!snapshot.currentSession || !snapshot.busy) continue;
      activity[snapshot.currentSession] = { busy: true };
    }
    return activity;
  }, [runtimeSnapshots]);
  const petTaskActivities = useMemo(
    () =>
      derivePetTaskActivities(
        tabs.map((tab) => {
          const snapshot = runtimeSnapshots[tab.id];
          const session = snapshot?.currentSession
            ? snapshot.sessions.find((item) => item.name === snapshot.currentSession)
            : undefined;
          const workspaceDir = snapshot?.workspaceDir ?? tab.workspaceDir;
          const workspaceName = workspaceDir?.split(/[\\/]/).filter(Boolean).pop();
          const rawTitle =
            session?.summary || session?.name || workspaceName || t("pets.currentTask");
          const modifiedAt = session ? Date.parse(session.mtime) : Number.NaN;
          return {
            tabId: tab.id,
            title: compactPetTaskTitle(rawTitle, t("pets.currentTask")),
            active: tab.id === activeTabId,
            busy: Boolean(snapshot?.busy || tab.busy),
            modifiedAt: Number.isFinite(modifiedAt) ? modifiedAt : undefined,
            activity: petActivityByTab[tab.id],
          };
        }),
      ),
    [activeTabId, language, petActivityByTab, runtimeSnapshots, tabs],
  );
  const petOverlaySnapshot = useMemo<PetOverlaySnapshot>(
    () => ({
      version: 1,
      enabled: petUi.preferences.enabled,
      pet: petUi.selectedPet,
      activeTabId,
      activities: petTaskActivities,
      language,
      theme,
      themeStyle,
    }),
    [
      activeTabId,
      language,
      petTaskActivities,
      petUi.preferences.enabled,
      petUi.selectedPet,
      theme,
      themeStyle,
    ],
  );
  const openPetTask = useCallback((tabId: string) => {
    const target = tabsRef.current.some((tab) => tab.id === tabId)
      ? tabId
      : (tabsRef.current[0]?.id ?? "");
    if (target) setActiveTabId(target);
    const mainWindow = getCurrentWindow();
    void (async () => {
      try {
        await mainWindow.unminimize();
        await mainWindow.show();
        await mainWindow.setFocus();
      } catch {
        // The browser-only development preview has no native window to focus.
      }
    })();
  }, []);
  const openPetSettings = useCallback(() => {
    runtimeControlsRef.current.get(activeTabId)?.openSettingsPage("pets");
    openPetTask(activeTabId);
  }, [activeTabId, openPetTask]);
  const hidePet = useCallback(() => petUi.setEnabled(false), [petUi.setEnabled]);
  usePetOverlayBridge(petOverlaySnapshot, {
    onOpenTask: openPetTask,
    onOpenSettings: openPetSettings,
    onHide: hidePet,
  });
  const visibleSideWidth = sideCollapsed || webNarrow ? 0 : sideWidth;
  const visibleCtxWidth =
    webSurface && !rightDocked
      ? 0
      : getVisibleContextWidth({
          ctxCollapsed,
          contextInfoOpen: activeContextInfoOpen,
          ctxWidth,
        });
  const shellThreadMaxWidth = getThreadMaxWidth({
    viewportWidth: layoutWidth,
    visibleSide: visibleSideWidth,
    visibleCtx: visibleCtxWidth,
  });

  if (startupFailure && tabs.length === 0) {
    return <StartupFailure details={startupFailure.details} onRetry={retryStartup} />;
  }

  return (
    <>
      {tabs.length > 0 ? (
        <div
          className="app"
          data-theme={theme}
          data-theme-style={themeStyle}
          data-side-collapsed={sideCollapsed}
          data-ctx-collapsed={ctxCollapsed}
          data-bottom-collapsed={bottomCollapsed}
          data-context-info-open={activeContextInfoOpen}
          data-web-layout={webSurface ? webLayout.stage : undefined}
          data-web-drawer-open={webSurface ? webDrawer !== null : undefined}
          data-web-modal-open={webSurface ? activeRuntimeSnapshot?.overlayOpen : undefined}
          data-rpc-transport-failed={rpcTransportFailure ? true : undefined}
          style={{
            ["--side-width" as string]: `${visibleSideWidth}px`,
            ["--ctx-width" as string]: `${visibleCtxWidth}px`,
            ["--bottom-height" as string]: bottomCollapsed ? "0px" : `${bottomHeight}px`,
            ["--thread-max-width" as string]: `${shellThreadMaxWidth}px`,
            ["--composer-max-width" as string]: `${shellThreadMaxWidth}px`,
          }}
        >
          {rpcTransportFailure ? (
            <div className="rpc-transport-banner" role="alert" title={rpcTransportFailure.message}>
              <I.warn size={15} aria-hidden="true" />
              <span>
                {rpcTransportFailure.stage === "not_spawned"
                  ? t("app.rpcNotStarted")
                  : t("app.rpcDeliveryUnknown")}
              </span>
            </div>
          ) : null}
          <Sidebar
            sessions={sidebarSessions}
            sessionActivity={sidebarSessionActivity}
            importSources={sidebarImportSources}
            importCandidates={sidebarImportCandidates}
            activeName={activeRuntimeSnapshot?.currentSession}
            workspaceDir={activeWorkspaceDir}
            recentWorkspaces={activeRecentWorkspaces}
            onNewChat={(workspaceDir) => {
              if (!activeBusy) runtimeControlsRef.current.get(activeTabId)?.clearAbortDraft();
              sendRpcToTab(activeTabId, {
                cmd: "new_chat",
                workspaceDir,
                openInNewTab: activeBusy,
              });
              closeWebDrawers();
            }}
            onLoadSession={(name) => {
              if (!activeBusy) runtimeControlsRef.current.get(activeTabId)?.clearAbortDraft();
              sessionLoadRequestIdRef.current += 1;
              const requestId = `load-${activeTabId}-${sessionLoadRequestIdRef.current}`;
              if (!activeBusy) {
                deliverToTab(activeTabId, { t: "begin_session_load", requestId });
              }
              sendRpcToTab(activeTabId, {
                cmd: "session_load",
                historyPaging: true,
                name,
                workspaceDir:
                  sidebarSessions.find((session) => session.name === name)?.workspace ??
                  activeWorkspaceDir,
                openInNewTab: activeBusy,
                requestId,
              });
              closeWebDrawers();
            }}
            onDeleteSession={(name) => sendRpcToTab(activeTabId, { cmd: "session_delete", name })}
            onRenameSession={(name, title) =>
              sendRpcToTab(activeTabId, { cmd: "session_rename", name, title })
            }
            onPatchSessionMeta={(name, patch) =>
              sendRpcToTab(activeTabId, { cmd: "session_patch_meta", name, patch })
            }
            onMarkSessionRead={(name) =>
              sendRpcToTab(activeTabId, { cmd: "session_mark_read", name })
            }
            onMarkSessionUnread={(name) =>
              sendRpcToTab(activeTabId, { cmd: "session_mark_unread", name })
            }
            onArchiveSession={(name) => sendRpcToTab(activeTabId, { cmd: "session_archive", name })}
            onArchiveSessions={(names) =>
              sendRpcToTab(activeTabId, { cmd: "session_archive_many", names })
            }
            onRefreshImportSources={() => sendRpcToTab(activeTabId, { cmd: "session_import_scan" })}
            onImportDetectedSessions={(items: ExternalSessionSelection[]) =>
              sendRpcToTab(activeTabId, {
                cmd: "session_import_bulk",
                items,
              })
            }
            onImportSession={({ source, path, name }) =>
              sendRpcToTab(activeTabId, {
                cmd: "session_import",
                source,
                path,
                ...(name ? { name } : {}),
              })
            }
            onOpenSettings={() => {
              runtimeControlsRef.current.get(activeTabId)?.openSettingsCard();
            }}
            onOpenSettingsPage={(page) => {
              runtimeControlsRef.current.get(activeTabId)?.openSettingsPage(page);
            }}
            onOpenCommands={() => {
              runtimeControlsRef.current.get(activeTabId)?.openCommandPalette();
              closeWebDrawers();
            }}
            onRemoveWorkspace={(workspace) => {
              const nextRecent = activeRecentWorkspaces.filter((p) => p !== workspace);
              sendRpcToTab(activeTabId, { cmd: "settings_save", recentWorkspaces: nextRecent });
            }}
          />

          <button
            type="button"
            className="web-drawer-scrim"
            aria-label="Close panel"
            onClick={closeWebDrawers}
          />

          {!sideCollapsed ? (
            <div
              className="resize-handle"
              data-side="left"
              data-dragging={undefined}
              onMouseDown={onSideResizeDown}
            />
          ) : null}

          {tabs.map((t) => (
            <TabRuntime
              key={t.id}
              tabId={t.id}
              active={t.id === activeTabId}
              currency={currency}
              registerDispatch={registerDispatch}
              sendRpcToTab={sendRpcToTab}
              rpcTransportAvailable={!rpcTransportFailure}
              onRuntimeSnapshot={onRuntimeSnapshot}
              registerRuntimeControls={registerRuntimeControls}
              onNewTab={openTab}
              onCloseTab={() => closeTab(t.id)}
              canCloseTab={tabs.length > 1}
              theme={theme}
              themeStyle={themeStyle}
              onSetTheme={onSetTheme}
              onSetThemeStyle={onSetThemeStyle}
              onToggleTheme={onToggleTheme}
              fontScale={fontScale}
              onSetFontScale={setFontScale}
              fontFamily={fontFamily}
              onSetFontFamily={setFontFamily}
              customFontFamily={customFontFamily}
              onSetCustomFontFamily={setCustomFontFamily}
              petUi={petUi}
              sideCollapsed={sideCollapsed}
              ctxCollapsed={ctxCollapsed}
              bottomCollapsed={bottomCollapsed}
              sideWidth={sideWidth}
              ctxWidth={ctxWidth}
              onCtxResizeDown={onCtxResizeDown}
              onBottomResizeDown={onBottomResizeDown}
              onToggleSide={toggleWebSide}
              onToggleCtx={toggleWebContext}
              onToggleBottom={onToggleBottom}
              onToggleCurrency={onToggleCurrency}
              tabsList={displayTabs}
              activeTabId={activeTabId}
              setActiveTabId={setActiveTabId}
              updateCheck={updateCheck}
              onCheckUpdates={checkForUpdates}
              onOpenUpdateRelease={openUpdateRelease}
            />
          ))}
        </div>
      ) : null}
      {tabs.length > 0 && splashOn ? <Splash onDone={() => setSplashOn(false)} /> : null}
      {pendingUpdate ? (
        <UpdateOverlay
          update={pendingUpdate}
          onOpenRelease={openUpdateRelease}
          onSkip={skipPendingUpdate}
          onDisablePrompts={disableUpdatePrompts}
          onDismiss={() => setPendingUpdate(null)}
        />
      ) : null}
    </>
  );
}
