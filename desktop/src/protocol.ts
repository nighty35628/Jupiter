import type { ImageAttachment } from "../../src/attachments/types";
import type { ScheduledCommand, ScheduledTasksEvent } from "../../src/scheduler/types";
import type { ProviderProbeResult, SettingsSaveResult } from "../../src/desktop/provider-settings-state";
import type {
  TranscriptDisplayTruncation,
  TranscriptElisionSegment,
} from "../../src/desktop/transcript-budget";
import type { WorkflowEvent, WorkflowRun } from "../../src/workflows/types";
import type { WebFetchEngine, WebSearchEngine } from "../../src/tools/web-config";

export type { WorkflowRun };

export type ReadyEvent = { type: "$ready" };
export type ProtocolErrorEvent = { type: "$error"; message: string };
export type TurnCompleteEvent = { type: "$turn_complete"; unacceptedClientId?: string };

export type PromptPredictionEvent =
  | { type: "$prompt_prediction_eligible"; completionId: string }
  | { type: "$prompt_prediction"; completionId: string; text: string | null };
export type PathAccessRequiredEvent = {
  type: "$path_access_required";
  id: number;
  path: string;
  intent: "read" | "write";
  toolName: string;
  sandboxRoot: string;
  allowPrefix: string;
  prompt?: import("@jupiter/core-utils").ApprovalPrompt;
};

export type ConfirmRequiredEvent = {
  type: "$confirm_required";
  id: number;
  kind: "run_command" | "run_background";
  command: string;
  prompt?: import("@jupiter/core-utils").ApprovalPrompt;
};

export type ConfirmationChoice =
  | { type: "deny"; denyContext?: string }
  | { type: "run_once" }
  | { type: "always_allow"; prefix: string };

export type ChoiceOption = {
  id: string;
  title: string;
  summary?: string;
};

export type ChoiceRequiredEvent = {
  type: "$choice_required";
  id: number;
  question: string;
  options: ChoiceOption[];
  allowCustom: boolean;
};

export type ChoiceVerdict =
  | { type: "pick"; optionId: string }
  | { type: "text"; text: string }
  | { type: "cancel" };

export type PlanRequiredEvent = {
  type: "$plan_required";
  id: number;
  plan: string;
  steps?: unknown[];
  summary?: string;
};

export type PlanVerdict =
  | { type: "approve"; feedback?: string }
  | { type: "refine"; feedback?: string }
  | { type: "cancel"; feedback?: string };

export type PlanStep = {
  id: string;
  title: string;
  action: string;
  risk?: "low" | "med" | "high";
};

export type CheckpointRequiredEvent = {
  type: "$checkpoint_required";
  id: number;
  stepId: string;
  title?: string;
  result: string;
  notes?: string;
  completed: number;
  total: number;
};

export type CheckpointVerdict =
  | { type: "continue" }
  | { type: "revise"; feedback?: string }
  | { type: "stop" };

export type RevisionRequiredEvent = {
  type: "$revision_required";
  id: number;
  reason: string;
  remainingSteps: PlanStep[];
  summary?: string;
};

export type RevisionVerdict = { type: "accepted" } | { type: "rejected" } | { type: "cancelled" };

export type StepCompletedEvent = {
  type: "$step_completed";
  stepId: string;
  title?: string;
  result: string;
  notes?: string;
};

export type PlanClearedEvent = { type: "$plan_cleared" };

export type SessionListItem = {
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

export type SessionsEvent = {
  type: "$sessions";
  items: SessionListItem[];
};

export type ArchivedSessionsEvent = {
  type: "$archived_sessions";
  items: SessionListItem[];
};

export type ExternalSessionSource = "claude" | "codex";

export type ExternalSessionApp = {
  source: ExternalSessionSource;
  label: string;
  root: string;
  available: boolean;
  sessionCount: number;
  latestMtime?: string;
};

export type ExternalSessionCandidate = {
  source: ExternalSessionSource;
  label: string;
  path: string;
  name: string;
  summary?: string;
  workspace?: string;
  messageCount: number;
  mtime: string;
  imported: boolean;
  subagent: boolean;
};

export type ExternalSessionSelection = {
  source: ExternalSessionSource;
  path: string;
};

export type SessionImportSourcesEvent = {
  type: "$session_import_sources";
  apps: ExternalSessionApp[];
  candidates?: ExternalSessionCandidate[];
};

export type SessionImportResultEvent = {
  type: "$session_import_result";
  imported: number;
  skipped: number;
  failed: number;
};

export type MentionResultsEvent = {
  type: "$mention_results";
  nonce: number;
  query: string;
  results: string[];
};

export type MentionPreviewEvent = {
  type: "$mention_preview";
  nonce: number;
  path: string;
  head: string;
  totalLines: number;
};

export type SourceSearchResult = {
  kind: "web";
  title: string;
  url: string;
  snippet: string;
};

export type SourceSearchResultsEvent = {
  type: "$source_search_results";
  nonce: number;
  query: string;
  results: SourceSearchResult[];
  error?: string;
};

export type SourceIngestResultEvent = {
  type: "$source_ingest_result";
  nonce: number;
  url: string;
  title?: string;
  text?: string;
  truncated?: boolean;
  fetchedAt?: number;
  error?: string;
};

export type LibrarySource = {
  id: string;
  kind: "web" | "file";
  title: string;
  url?: string;
  path?: string;
  snippet?: string;
  contentText?: string;
  contentFetchedAt?: number;
  contentTruncated?: boolean;
  contentError?: string;
  ingestStatus?: "pending" | "done" | "error";
  addedAt: number;
  updatedAt?: number;
};

export type LibrarySourcesEvent = {
  type: "$library_sources";
  workspaceDir: string;
  sources: LibrarySource[];
};

export type StorageCleanupTier = "safe" | "optional" | "review";
export type StorageCleanupKind = "cache" | "conversation" | "library" | "workspace" | "config";

export type StorageItem = {
  id: string;
  tier: StorageCleanupTier;
  kind?: StorageCleanupKind;
  title: string;
  description: string;
  path?: string;
  sizeBytes: number;
  cleanup: "delete" | "none";
};

export type StorageScanEvent = {
  type: "$storage_scan";
  scannedAt: number;
  totalBytes: number;
  safeBytes: number;
  optionalBytes: number;
  reviewBytes: number;
  items: StorageItem[];
};

export type StorageCleanupEvent = {
  type: "$storage_cleanup";
  freedBytes: number;
  results: Array<{
    id: string;
    title?: string;
    sizeBytes?: number;
    status: "cleaned" | "skipped" | "failed";
    error?: string;
  }>;
  scan: StorageScanEvent;
};

export type TabOpenedEvent = {
  type: "$tab_opened";
  sessionId?: string;
  conversationViewId?: string;
  sessionTitle?: string;
  workspaceDir: string;
  /** True when the frontend should focus this tab (user-opened, or the restored focused tab). */
  active?: boolean;
  /** True when the tab has an in-flight agent turn in the backend. */
  busy?: boolean;
  /** Session being restored into a newly opened tab; used to avoid focusing an empty shell before the snapshot arrives. */
  restoringSession?: string;
};

export type TabClosedEvent = {
  type: "$tab_closed";
};

export type McpSpecStatus = "configured" | "handshake" | "connected" | "failed" | "disabled";

export type McpSpecInfo = {
  raw: string;
  name: string | null;
  transport: "stdio" | "sse" | "streamable-http";
  summary: string;
  parseError?: string;
  status: McpSpecStatus;
  statusReason?: string;
  toolCount?: number;
};

export type McpSpecsEvent = {
  type: "$mcp_specs";
  specs: McpSpecInfo[];
  bridged: boolean;
};

export type SubagentRunStatus = "running" | "done" | "failed";

export type SubagentRunInfo = {
  runId: string;
  parentSession?: string;
  sessionName?: string;
  task: string;
  skillName?: string;
  model?: string;
  status: SubagentRunStatus;
  phase?: "exploring" | "summarising";
  iter?: number;
  elapsedMs?: number;
  summary?: string;
  error?: string;
  turns?: number;
  costUsd?: number;
  outputChars?: number;
  reasoningChars?: number;
  toolReadChars?: number;
};

export type SubagentEvent = {
  type: "$subagent_event";
  kind: "start" | "progress" | "end" | "phase" | "stream-progress";
  runId: string;
  parentSession?: string;
  sessionName?: string;
  task: string;
  skillName?: string;
  model?: string;
  iter?: number;
  elapsedMs?: number;
  summary?: string;
  error?: string;
  turns?: number;
  costUsd?: number;
  phase?: "exploring" | "summarising";
  outputChars?: number;
  reasoningChars?: number;
  toolReadChars?: number;
};

export type SkillScope = "project" | "custom" | "global" | "builtin";

export type SkillInfo = {
  name: string;
  description: string;
  scope: SkillScope;
  path: string;
  runAs: "inline" | "subagent";
  model?: string;
};

export type SkillRootInfo = {
  dir: string;
  scope: SkillScope;
  status: "ok" | "missing" | "not-directory" | "unreadable";
  priority: number;
};

export type SkillsEvent = {
  type: "$skills";
  items: SkillInfo[];
  roots?: SkillRootInfo[];
};

export type ContextDiagnosticsInfo = {
  images?: {
    attached: number;
    retained: number;
    request: number;
    omitted: number;
    estimatedTokens: number;
    transport?: string;
  };
  systemTokens: number;
  toolsTokens: number;
  logTokens: number;
  inputTokens: number;
  memoryTokens: number;
  summaryTokens: number;
  /** Total model window; output reserve is separate from system/tool tokens. */
  ctxMax: number;
  outputReserveTokens?: number;
  inputLimit?: number;
  budgetEstimated?: boolean;
  budgetSource?: string;
  toolsCount: number;
  logMessages: number;
  topTools: Array<{ name: string; tokens: number; turn: number }>;
  lastPromptTokens: number;
  lastCacheHitTokens: number;
  lastCacheMissTokens: number;
  sessionCacheHitRatio: number;
  totalCostUsd: number;
  turns: number;
};

export type CtxBreakdownEvent = {
  type: "$ctx_breakdown";
  reservedTokens: number;
  /** Current log token count (real-time) — sent after /compact to refresh the meter. */
  logTokens?: number;
} & Partial<ContextDiagnosticsInfo>;

export type UsageHistoryDay = {
  day: string;
  turns: number;
  promptTokens: number;
  completionTokens: number;
  cacheHitTokens: number;
  cacheMissTokens: number;
  costUsd: number;
  claudeEquivUsd: number;
  cacheSavingsUsd: number;
  costKnown?: boolean;
  unknownCostCalls?: number;
  serviceCalls?: number;
};

export type UsageHistoryMonth = {
  month: string;
  label: string;
  start: number;
  end: number;
  total: UsageHistoryDay;
  days: UsageHistoryDay[];
};

export type UsageHistoryEvent = {
  type: "$usage_history";
  generatedAt: number;
  recordCount: number;
  months: UsageHistoryMonth[];
};

export type MemoryEntryInfo = {
  kind: "project_file" | "global_file" | "structured";
  name: string;
  scope: "project" | "global";
  path: string;
  description: string;
  type?: string;
  priority?: "low" | "medium" | "high";
  expires?: "project_end";
};

export type MemoryWriteInput = {
  path?: string;
  name: string;
  scope: "project" | "global";
  type: "user" | "feedback" | "project" | "reference" | (string & {});
  description: string;
  body: string;
  priority?: "low" | "medium" | "high";
  expires?: "project_end";
};

export type MemoryEvent = {
  type: "$memory";
  entries: MemoryEntryInfo[];
};

export type MemoryDetail = MemoryEntryInfo & {
  body: string;
  createdAt?: string;
};

export type MemoryDetailEvent = {
  type: "$memory_detail";
  detail: MemoryDetail;
};

export type RetryResultEvent = {
  type: "$retry_result";
  text: string;
  attachments?: ImageAttachment[];
};

export type BtwResultEvent = {
  type: "$btw_result";
  question: string;
  answer: string;
  clientId?: string;
};

export type JobInfo = {
  id: number;
  tabId: string;
  sessionLabel: string;
  command: string;
  pid: number | null;
  running: boolean;
  exitCode: number | null;
  startedAt: number;
  outputTail: string;
  spawnError?: string;
};

export type JobsEvent = {
  type: "$jobs";
  items: JobInfo[];
};

export type LoadedSegment =
  | { kind: "text"; text: string }
  | { kind: "reasoning"; text: string }
  | TranscriptElisionSegment
  | {
      kind: "tool";
      attachments?: ImageAttachment[];
      callId: string;
      name: string;
      args: string;
      result?: string;
      ok?: boolean;
    };

export type RollbackRef = { turn: number; role: "user" | "assistant" };

export type SessionHistory = {
  generation: string;
  beforeCursor?: string;
  hasMore: boolean;
  totalTurns: number;
  sourceSize: number;
};

export type HistoryOmission = { byteLength: number; exportRequired: boolean };

export type ConversationTurnIdentity = { turnId?: string; conversationViewId?: string };

export type LoadedMessage = ConversationTurnIdentity & { rollbackRef?: RollbackRef | null; historyOmission?: HistoryOmission } & (
  | {
      kind: "user";
      attachments?: ImageAttachment[];
      clientId?: string;
      text: string;
      turn: number;
      messageId: string;
      displayTruncated?: TranscriptDisplayTruncation;
    }
  | {
      kind: "assistant";
      turn: number;
      messageId: string;
      segments: LoadedSegment[];
      pending: false;
      displayTruncated?: boolean;
    });

export type LoadedSessionFile = { path: string; status: "c" | "m" };

export type SessionSnapshotMeta = {
  sessionId: string;
  conversationViewId?: string;
  defaultConversationViewId?: string;
  sessionTitle?: string;
  historyVersion?: number;
  bindingId: number;
  requestId?: string;
  reason: "load" | "restore" | "resync" | "compact" | "rollback" | "new";
  payloadBytes: number;
  truncated: boolean;
};

export type SessionLoadedEvent = {
  type: "$session_loaded";
  name: string;
  /** True when this snapshot is rehydrating a session whose turn is still running. */
  busy?: boolean;
  runtimeReady?: boolean;
  history?: SessionHistory;
  messages: LoadedMessage[];
  snapshot: SessionSnapshotMeta;
  sessionFiles: LoadedSessionFile[];
  carryover: {
    totalCostUsd: number;
    cacheHitTokens: number;
    cacheMissTokens: number;
    totalCompletionTokens: number;
  };
};

export type SessionReconciledEvent = Omit<SessionLoadedEvent, "type"> & {
  type: "$session_reconciled";
};

export type SharedSessionUpdatedEvent = {
  type: "$shared_session_updated";
  sessionId: string;
  historyVersion: number;
  sourceViewId: string;
  sourceTurnId?: string;
};

export type SessionTurnLoadedEvent = {
  type: "$session_turn_loaded";
  name: string;
  sessionId: string;
  bindingId: number;
  requestId: string;
  turn: number;
  generation?: string;
  error?: string;
  messages: LoadedMessage[];
};

export type SessionHistoryPageEvent = {
  type: "$session_history_page";
  name: string;
  sessionId: string;
  bindingId: number;
  requestId: string;
  messages: LoadedMessage[];
  history?: SessionHistory;
  error?: string;
  reset?: boolean;
};

export type SessionActionLabels = {
  user: string;
  assistant: string;
  reasoning: string;
  tool: string;
};

export type SessionActionResultEvent = {
  type: "$session_action_result";
  requestId: string;
  action: "copy" | "export";
  ok: boolean;
  error?: string;
  content?: string;
};

export type TurnCommittedEvent = {
  type: "$turn_committed";
  name: string;
  sessionId: string;
  bindingId: number;
  turn: number;
  clientId?: string;
  turnId?: string;
  conversationViewId?: string;
  sessionFiles: LoadedSessionFile[];
  carryover: SessionLoadedEvent["carryover"];
};

export type SessionRenamedEvent = {
  type: "$session_renamed";
  previousName: string;
  name: string;
  sessionId: string;
  bindingId: number;
};

export type SessionEmptyEvent = {
  type: "$session_empty";
  name: string;
  sizeBytes: number;
};

export type NeedsSetupEvent = {
  type: "$needs_setup";
  reason: "no_api_key";
};

export type EditMode = "review" | "auto" | "yolo" | "plan";

export type ReasoningEffort = "low" | "medium" | "high" | "max";
export type ReasoningSelection = "off" | ReasoningEffort;

export function displayReasoningSelection(
  selection: ReasoningSelection,
  choices: readonly ReasoningSelection[],
): ReasoningSelection {
  return choices.includes("max") && selection === "low" ? "medium" : selection;
}

export function parseReasoningSelection(
  selection: ReasoningSelection,
  choices: readonly ReasoningSelection[],
): ReasoningSelection {
  return choices.includes("max") && selection === "medium" ? "low" : selection;
}

export type WebSearchEngineName = WebSearchEngine;

export type DeepSeekNativeCredentialStatus =
  | {
      state:
        | "ready_reusing_main_key"
        | "needs_dedicated_key"
        | "ready_with_dedicated_key"
        | "unavailable";
      keySource?: "dedicated" | "main";
    }
  | {
      state: "last_request_failed";
      keySource: "dedicated" | "main";
      message: string;
    };

export type BrowserAutomationStatus =
  | {
      state: "available";
      browser: "chrome" | "edge" | "chromium";
      name: string;
      executablePath: string;
      launchMode?: "system";
    }
  | { state: "unavailable"; reason?: "no-browser" };

export type OptionalComponentStatus = {
  id:
    | "browser-chrome"
    | "browser-edge"
    | "browser-chromium"
    | "libreoffice"
    | "ffmpeg"
    | "tesseract"
    | "pandoc"
    | "cua-driver";
  name: string;
  capability:
    | "browser-automation"
    | "office-preview"
    | "media-processing"
    | "ocr"
    | "document-conversion"
    | "computer-use";
  state: "available" | "missing" | "unsupported";
  version?: string;
  executablePath?: string;
  homepageUrl?: string;
  installHint?: string;
  recommended?: boolean;
};

export type OptionalComponentsEvent = {
  type: "$optional_components";
  items: OptionalComponentStatus[];
};

export type ComputerUseStatus = {
  state:
    | "disabled"
    | "unsupported-surface"
    | "unsupported-model"
    | "driver-missing"
    | "idle"
    | "starting"
    | "ready"
    | "busy"
    | "fault";
  reason?: string;
  permissions: {
    screen: "unknown" | "verified" | "denied";
    input: "unknown" | "verified" | "denied";
  };
  owner?: string;
};

export type SkillPackSourceInfo = {
  id: string;
  name: string;
  url: string;
  trusted: boolean;
};

export type SettingsEvent = {
  promptPredictionsEnabled?: boolean;
  type: "$settings";
  settingsRevision?: number;
  serverInstanceId?: string;
  providerVersion?: string;
  requestId?: string;
  reasoningEffort: ReasoningEffort;
  thinkingEnabled: boolean;
  reasoningChoices: ReasoningSelection[];
  editMode: EditMode;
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
  webSearchEngine?: WebSearchEngineName;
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
  contextTokens?: Record<string, number>;
  /** Undefined uses 160000; null disables early compaction, not capacity recovery. */
  earlyCompactionTokens?: number | null;
  libraryRetrievalMode?: "off" | "on_demand" | "always";
  showSystemEvents?: boolean;
  showAiVisibleDetails?: boolean;
  processCardsDefaultOpen?: boolean;
  memoryConfirmWrites?: boolean;
  memoryGlobalEnabled?: boolean;
  /** Desktop prompt-history entries seeded on tab load, most-recent-first (#2051). */
  promptHistory?: string[];
  version: string;
};

export type ProviderTestResultEvent = ProviderProbeResult;
export type SettingsSaveResultEvent = SettingsSaveResult;

export type QQSettingsEvent = {
  type: "$qq_settings";
  appId?: string;
  appSecret?: string;
  sandbox: boolean;
  enabled: boolean;
  configured: boolean;
  runtimeState: "disconnected" | "connecting" | "connected" | "failed";
  lastError?: string;
  appIdPreview?: string;
  access: string;
};

export type FeishuSettingsEvent = {
  type: "$feishu_settings";
  appId?: string;
  appSecret?: string;
  enabled: boolean;
  configured: boolean;
  requireMentionInGroup: boolean;
  runtimeState: "disconnected" | "connecting" | "connected" | "failed";
  lastError?: string;
  appIdPreview?: string;
};

export type DingTalkSettingsEvent = {
  type: "$dingtalk_settings";
  clientId?: string;
  clientSecret?: string;
  enabled: boolean;
  configured: boolean;
  requireMentionInGroup: boolean;
  runtimeState: "disconnected" | "connecting" | "connected" | "failed";
  lastError?: string;
  clientIdPreview?: string;
};

export type UpdateReleaseUrls = {
  gitee: string;
  github: string;
};

export type UpdateCheckEvent =
  | {
      type: "$update_check";
      mode: "auto" | "manual";
      status: "checking";
      currentVersion: string;
      releaseUrls: UpdateReleaseUrls;
    }
  | {
      type: "$update_check";
      mode: "auto" | "manual";
      status: "available";
      currentVersion: string;
      latestVersion: string;
      releaseTag?: string;
      releaseName?: string;
      source?: "gitee" | "github";
      releaseUrls: UpdateReleaseUrls;
    }
  | {
      type: "$update_check";
      mode: "auto" | "manual";
      status: "up_to_date";
      currentVersion: string;
      latestVersion: string;
      releaseTag?: string;
      source?: "gitee" | "github";
      releaseUrls: UpdateReleaseUrls;
    }
  | {
      type: "$update_check";
      mode: "auto" | "manual";
      status: "suppressed";
      reason: "disabled" | "skipped";
      currentVersion: string;
      latestVersion?: string;
      releaseTag?: string;
      source?: "gitee" | "github";
      releaseUrls: UpdateReleaseUrls;
    }
  | {
      type: "$update_check";
      mode: "auto" | "manual";
      status: "error";
      currentVersion: string;
      message: string;
      releaseUrls: UpdateReleaseUrls;
    };

export type BalanceInfoItem = {
  currency: string;
  total: number;
  granted?: number;
  toppedUp?: number;
};

export type BalanceEvent = {
  type: "$balance";
  currency: string;
  total: number;
  isAvailable: boolean;
  balanceInfos: BalanceInfoItem[];
};

export type SettingsPatch = {
  promptPredictionsEnabled?: boolean;
  expectedProviderVersion?: string;
  vision?: boolean;
  imageTransport?: "auto" | "inline";
  reasoningEffort?: ReasoningEffort;
  thinkingEnabled?: boolean;
  editMode?: EditMode;
  budgetUsd?: number | null;
  baseUrl?: string;
  apiKey?: string;
  providerDialect?: "auto" | "deepseek" | "openai-compatible";
  workspaceDir?: string;
  recentWorkspaces?: string[];
  model?: string;
  editor?: string;
  desktopCloseBehavior?: "closeToTray" | "closeToQuit";
  webSearchEngine?: WebSearchEngineName;
  webFetchEngine?: WebFetchEngine;
  webSearchEndpoint?: string | null;
  metasoApiKey?: string | null;
  baiduApiKey?: string | null;
  tavilyApiKey?: string | null;
  perplexityApiKey?: string | null;
  exaApiKey?: string | null;
  ollamaApiKey?: string | null;
  braveApiKey?: string | null;
  deepseekSearchApiKey?: string | null;
  subagentModels?: Record<string, "flash" | "pro">;
  skillPackSources?: SkillPackSourceInfo[];
  /** Per-model context-window override (tokens). Keys are model ids; values are the prompt-side token cap. */
  contextTokens?: Record<string, number>;
  /** Positive integer >= 1024; null selects capacity-only compaction. */
  earlyCompactionTokens?: number | null;
  libraryRetrievalMode?: "off" | "on_demand" | "always";
  showSystemEvents?: boolean;
  showAiVisibleDetails?: boolean;
  processCardsDefaultOpen?: boolean;
  memoryConfirmWrites?: boolean;
  memoryGlobalEnabled?: boolean;
  computerUseEnabled?: boolean;
  computerUsePermissionMode?: "standard" | "bounded" | "unrestricted";
  /** Persisted prompt-history entries to update on each send (#2051). */
  promptHistory?: string[];
};

export type QQConfigPatch = {
  appId?: string;
  appSecret?: string;
  sandbox: boolean;
};

export type FeishuConfigPatch = {
  appId?: string;
  appSecret?: string;
  requireMentionInGroup?: boolean;
};

export type DingTalkConfigPatch = {
  clientId?: string;
  clientSecret?: string;
  requireMentionInGroup?: boolean;
};

export type UserMessageEvent = ConversationTurnIdentity & {
  attachments?: ImageAttachment[];
  type: "user.message";
  id: number;
  ts: string;
  turn: number;
  text: string;
  clientId?: string;
};

export type ModelTurnStartedEvent = ConversationTurnIdentity & {
  type: "model.turn.started";
  id: number;
  ts: string;
  turn: number;
  model: string;
  reasoningEffort: ReasoningEffort;
  prefixHash: string;
};

export type ModelDeltaEvent = ConversationTurnIdentity & {
  type: "model.delta";
  id: number;
  ts: string;
  turn: number;
  channel: "content" | "reasoning" | "tool_args";
  text: string;
  batchCount?: number;
};

export type Usage = {
  prompt_tokens?: number;
  completion_tokens?: number;
  total_tokens?: number;
  prompt_cache_hit_tokens?: number;
  prompt_cache_miss_tokens?: number;
};

export type ModelFinalEvent = ConversationTurnIdentity & {
  type: "model.final";
  id: number;
  ts: string;
  turn: number;
  content: string;
  reasoningContent?: string;
  usage?: Usage;
  costUsd?: number;
  forcedSummary?: boolean;
};

type ToolEventMetadata = ConversationTurnIdentity & {
  requestId?: string;
  localCallId?: string;
  providerCallId?: string;
  toolCallIndex?: number;
  outputChars?: number;
  reasoningChars?: number;
  toolArgsChars?: number;
};

export type ToolPreparingEvent = ToolEventMetadata & {
  type: "tool.preparing";
  id: number;
  ts: string;
  turn: number;
  callId: string;
  name: string;
  toolCallArgsChars?: number;
  toolCallReadyCount?: number;
};

export type ToolProgressEvent = ToolEventMetadata & {
  type: "tool.progress";
  id: number;
  ts: string;
  turn: number;
  callId: string;
  name: string;
  phase: "preparing" | "running";
  toolCallArgsChars?: number;
  toolCallReadyCount?: number;
};

export type ToolIntentEvent = ToolEventMetadata & {
  type: "tool.intent";
  id: number;
  ts: string;
  turn: number;
  callId: string;
  name: string;
  args: string;
};

export type ToolResultEvent = ToolEventMetadata & {
  attachments?: ImageAttachment[];
  type: "tool.result";
  id: number;
  ts: string;
  turn: number;
  callId: string;
  ok: boolean;
  output: string;
  terminalState?: "completed" | "failed" | "dropped" | "cancelled";
  executed?: boolean;
};

export type StatusEvent = {
  type: "status";
  activity?: "compaction";
  activityState?: "running" | "complete";
  id: number;
  ts: string;
  turn: number;
  text: string;
};

export type CompactResultEvent =
  | {
      type: "$compact_result";
      folded: true;
      beforeMessages: number;
      afterMessages: number;
      summaryChars: number;
      reason?: string;
      totalTokens?: number;
      headTokens?: number;
      tailTokens?: number;
      tailBudget?: number;
    }
  | {
      type: "$compact_result";
      folded: false;
      beforeMessages: number;
      afterMessages: number;
      summaryChars: number;
      reason?: string;
      totalTokens?: number;
      headTokens?: number;
      tailTokens?: number;
      tailBudget?: number;
    };

export type WarningEvent = {
  type: "warning";
  id: number;
  ts: string;
  turn: number;
  text: string;
  severity: "low" | "high";
};

export type KernelErrorEvent = {
  type: "error";
  id: number;
  ts: string;
  turn: number;
  message: string;
  recoverable: boolean;
  name?: string;
  code?: string;
  phase?: string;
  retryable?: boolean;
};

export type WorkflowRunEvent = WorkflowEvent;

export type IncomingEvent = { tabId?: string } & (
  | { type: "$preview_url"; requestId: string; url?: string }
  | ScheduledTasksEvent
  | PromptPredictionEvent
  | ReadyEvent
  | ProtocolErrorEvent
  | TurnCompleteEvent
  | ConfirmRequiredEvent
  | PathAccessRequiredEvent
  | ChoiceRequiredEvent
  | PlanRequiredEvent
  | SessionsEvent
  | ArchivedSessionsEvent
  | SessionImportSourcesEvent
  | SessionImportResultEvent
  | SessionLoadedEvent
  | SessionReconciledEvent
  | SharedSessionUpdatedEvent
  | SessionHistoryPageEvent
  | SessionTurnLoadedEvent
  | SessionActionResultEvent
  | TurnCommittedEvent
  | SessionRenamedEvent
  | SessionEmptyEvent
  | NeedsSetupEvent
  | SettingsEvent
  | ProviderTestResultEvent
  | SettingsSaveResultEvent
  | QQSettingsEvent
  | FeishuSettingsEvent
  | DingTalkSettingsEvent
  | UpdateCheckEvent
  | BalanceEvent
  | CheckpointRequiredEvent
  | RevisionRequiredEvent
  | StepCompletedEvent
  | PlanClearedEvent
  | MentionResultsEvent
  | MentionPreviewEvent
  | SourceSearchResultsEvent
  | SourceIngestResultEvent
  | LibrarySourcesEvent
  | StorageScanEvent
  | StorageCleanupEvent
  | OptionalComponentsEvent
  | TabOpenedEvent
  | TabClosedEvent
  | McpSpecsEvent
  | SubagentEvent
  | SkillsEvent
  | CtxBreakdownEvent
  | UsageHistoryEvent
  | MemoryEvent
  | MemoryDetailEvent
  | JobsEvent
  | UserMessageEvent
  | ModelTurnStartedEvent
  | ModelDeltaEvent
  | ModelFinalEvent
  | ToolPreparingEvent
  | ToolProgressEvent
  | ToolIntentEvent
  | ToolResultEvent
  | CompactResultEvent
  | StatusEvent
  | WarningEvent
  | WorkflowRunEvent
  | KernelErrorEvent
  | RetryResultEvent
  | BtwResultEvent
);

export type OutgoingCommand = { tabId?: string } & (
  | { cmd: "preview_url"; requestId: string; path: string; workspace: string; interactive: boolean }
  | ScheduledCommand
  | { cmd: "desktop_resync"; historyPaging?: boolean }
  | { cmd: "prompt_prediction_get"; completionId: string }
  | { cmd: "prompt_prediction_dismiss"; completionId: string }
  | {
      cmd: "user_input";
      text: string;
      clientId?: string;
      displayText?: string;
      planOneShot?: boolean;
      imagePaths?: string[];
    }
  | { cmd: "ask_light"; text: string; clientId?: string; imagePaths?: string[] }
  | { cmd: "abort" }
  | { cmd: "confirm_response"; id: number; response: ConfirmationChoice }
  | { cmd: "choice_response"; id: number; response: ChoiceVerdict }
  | { cmd: "plan_response"; id: number; response: PlanVerdict }
  | { cmd: "checkpoint_response"; id: number; response: CheckpointVerdict }
  | { cmd: "revision_response"; id: number; response: RevisionVerdict }
  | { cmd: "session_list" }
  | { cmd: "session_list_archived" }
  | { cmd: "session_delete"; name: string }
  | { cmd: "session_archive"; name: string }
  | { cmd: "session_archive_many"; names: string[] }
  | { cmd: "session_restore_archived"; name: string }
  | { cmd: "session_delete_archived"; name: string }
  | { cmd: "session_clear_archived" }
  | {
      cmd: "session_load";
      name: string;
      workspaceDir?: string;
      openInNewTab?: boolean;
      requestId?: string;
      historyPaging?: boolean;
    }
  | { cmd: "session_turn_load"; name: string; turn: number; requestId: string; generation?: string; sessionId?: string; bindingId?: number }
  | { cmd: "session_history_page"; name: string; sessionId: string; bindingId: number; requestId: string; cursor?: string; generation?: string }
  | {
      cmd: "session_copy";
      name: string;
      requestId: string;
      turn?: number;
      labels: SessionActionLabels;
    }
  | {
      cmd: "session_export";
      name: string;
      path: string;
      requestId: string;
      labels: SessionActionLabels;
    }
  | { cmd: "session_rename"; name: string; title: string }
  | {
      cmd: "session_patch_meta";
      name: string;
      patch: {
        archivedAt?: number | null;
        pinnedAt?: number | null;
        lastReadAt?: number | null;
        lastAssistantCompletedAt?: number | null;
        manualUnread?: boolean | null;
      };
    }
  | { cmd: "session_mark_read"; name: string }
  | { cmd: "session_mark_unread"; name: string }
  | {
      cmd: "session_import";
      source: ExternalSessionSource;
      path: string;
      name?: string;
    }
  | { cmd: "session_import_scan" }
  | {
      cmd: "session_import_bulk";
      sources?: ExternalSessionSource[];
      items?: ExternalSessionSelection[];
    }
  | { cmd: "memory_read"; path: string }
  | { cmd: "memory_refresh" }
  | { cmd: "memory_delete"; path: string }
  | ({ cmd: "memory_save" } & MemoryWriteInput)
  | { cmd: "new_chat"; workspaceDir?: string; openInNewTab?: boolean }
  | { cmd: "setup_save_key"; key: string }
  | { cmd: "settings_sign_out" }
  | { cmd: "settings_get" }
  | {
      cmd: "provider_test";
      requestId: string;
      expectedProviderVersion?: string;
      baseUrl: string;
      apiKey?: string;
      model: string;
      providerDialect: "auto" | "deepseek" | "openai-compatible";
    }
  | { cmd: "context_diagnostics_get" }
  | ({ cmd: "settings_save"; requestId?: string } & SettingsPatch)
  | { cmd: "qq_status_get" }
  | { cmd: "qq_connect" }
  | { cmd: "qq_disconnect" }
  | ({ cmd: "qq_config_save" } & QQConfigPatch)
  | { cmd: "feishu_status_get" }
  | { cmd: "feishu_connect" }
  | { cmd: "feishu_disconnect" }
  | ({ cmd: "feishu_config_save" } & FeishuConfigPatch)
  | { cmd: "dingtalk_status_get" }
  | { cmd: "dingtalk_connect" }
  | { cmd: "dingtalk_disconnect" }
  | ({ cmd: "dingtalk_config_save" } & DingTalkConfigPatch)
  | { cmd: "update_check"; manual?: boolean }
  | { cmd: "update_skip"; version: string }
  | { cmd: "update_disable_prompts" }
  | { cmd: "mention_query"; query: string; nonce: number }
  | { cmd: "mention_preview"; path: string; nonce: number }
  | { cmd: "mention_picked"; path: string }
  | { cmd: "source_search"; query: string; nonce: number; topK?: number }
  | { cmd: "source_ingest"; url: string; nonce: number; title?: string }
  | { cmd: "library_list" }
  | { cmd: "library_add"; source: Omit<LibrarySource, "id" | "addedAt" | "updatedAt"> }
  | { cmd: "library_remove"; id: string }
  | { cmd: "library_refresh"; id: string }
  | { cmd: "storage_scan" }
  | { cmd: "storage_cleanup"; itemIds: string[] }
  | { cmd: "optional_components_get" }
  | { cmd: "workflow_cancel"; runId: string }
  | { cmd: "workflow_save_library"; runId: string }
  | { cmd: "tab_open"; workspaceDir?: string }
  | { cmd: "tab_parallel" }
  | { cmd: "tab_close" }
  | { cmd: "tab_activate"; tabId: string }
  | { cmd: "mcp_specs_get" }
  | { cmd: "mcp_specs_add"; spec: string }
  | { cmd: "mcp_specs_remove"; spec: string }
  | { cmd: "mcp_specs_enable"; name: string }
  | { cmd: "mcp_specs_disable"; name: string }
  | { cmd: "mcp_specs_reconnect" }
  | { cmd: "skills_get" }
  | { cmd: "skill_path_add"; path: string }
  | { cmd: "skill_path_remove"; path: string }
  | { cmd: "skill_create"; name: string; scope: "project" | "global" }
  | { cmd: "skill_model_set"; name: string; model: "flash" | "pro" | null }
  | { cmd: "skill_run"; name: string; args?: string }
  | { cmd: "jobs_list" }
  | { cmd: "jobs_stop"; jobId: number }
  | { cmd: "jobs_stop_all" }
  | { cmd: "compact_history" }
  | { cmd: "retry" }
  | { cmd: "retry_api" }
  | { cmd: "rollback_to_turn"; turn: number; role: "user" | "assistant"; historyGeneration?: string }
  | { cmd: "slash"; text: string; clientId?: string }
  | { cmd: "btw"; text: string; clientId?: string }
);
