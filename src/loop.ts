import { type ChatFinishReason, type DeepSeekClient, Usage } from "./client.js";
import {
  type ReasoningEffort,
  loadHistorySummaryTimeoutMs,
  readConfig,
  resolveHistorySummaryTimeoutMs,
} from "./config.js";
import type { PauseGate } from "./core/pause-gate.js";
import { pauseGate as defaultPauseGate } from "./core/pause-gate.js";
import { type HookPayload, type ResolvedHook, runHooks } from "./hooks.js";
import {
  DEFAULT_MAX_RESULT_CHARS,
  DEFAULT_MAX_RESULT_TOKENS,
  truncateForModel,
  truncateForModelByTokens,
} from "./mcp/registry.js";

import {
  ContextManager,
  type FoldResult,
  MANUAL_COMPACT_KEEP_RECENT_TOKENS,
  TURN_START_FOLD_THRESHOLD,
  pruneOldToolResultsForModelContext,
} from "./context-manager.js";
import { InflightSet } from "./core/inflight.js";
import { t } from "./i18n/index.js";
import {
  compactionRequestTokens,
  isCompactionContextError,
  providerContextBudget,
} from "./loop/compaction.js";
import { addUsage, planPrefixContinuation } from "./loop/continuation.js";
import { type RunOneToolCallResult, dispatchToolCallsChunked } from "./loop/dispatch.js";
import {
  errorMeta,
  formatLoopError,
  is4xxError,
  is5xxError,
  isDeepSeekHost,
  probeDeepSeekReachable,
} from "./loop/errors.js";
import { type ForceSummaryContext, forceSummaryAfterGuard } from "./loop/force-summary.js";
import {
  fixToolCallPairing,
  healLoadedMessages,
  healLoadedMessagesByTokens,
  stampMissingReasoningForThinkingMode,
} from "./loop/healing.js";
import { hookWarnings, safeParseToolArgs } from "./loop/hook-events.js";
import { buildAssistantMessage, buildSyntheticAssistantMessage } from "./loop/messages.js";
import { stripDroppableReasoningContent } from "./loop/reasoning-retention.js";
import {
  looksLikeCompleteJson,
  shrinkOversizedToolCallArgsByTokens,
  shrinkOversizedToolResults,
  shrinkOversizedToolResultsByTokens,
} from "./loop/shrink.js";
import { getStreamFailureState, streamModelResponse } from "./loop/streaming.js";
import {
  isThinkingModeModel,
  stripHallucinatedToolMarkup,
  thinkingModeForModel,
} from "./loop/thinking.js";
import {
  type LoopEvent,
  createModelRequestId,
  ensureToolCallIdentity,
  getToolCallIdentity,
  toolCallEventFields,
} from "./loop/types.js";
import { PersistentLoopSessionStorage } from "./memory/compaction-checkpoint.js";
import type { LoopSessionStorage } from "./memory/loop-session-storage.js";
import { AppendOnlyLog, type ImmutablePrefix, VolatileScratch } from "./memory/runtime.js";
import { SessionWriterLease } from "./memory/session-writer-lock.js";
import {
  type SessionMeta,
  type SessionProviderBinding,
  appendSessionMessage,
  archiveSession,
  loadSessionMessages,
  loadSessionMeta,
  patchSessionMeta,
  rewriteSession,
  sessionPath,
} from "./memory/session.js";
import {
  type ToolExecutionJournal,
  openToolExecutionJournal,
  toolExecutionJournalPath,
  toolExecutionOutcomeFromResult,
} from "./memory/tool-execution-journal.js";
import { sanitizeProviderErrorText } from "./provider-http-error.js";
import { createProviderModelMetadataIdentity } from "./provider-model-metadata.js";
import { type RepairReport, ToolCallRepair } from "./repair/index.js";
import { SessionStats, type TurnStats, costUsd, pricingFor } from "./telemetry/stats.js";
import { appendServiceCall, appendUsage } from "./telemetry/usage.js";
import { type AuxiliaryUsageReport, type ToolDefinitionSnapshot, ToolRegistry } from "./tools.js";
import { nativeSearchEndpoint } from "./tools/native-search-context.js";
import { ReadTracker } from "./tools/read-tracker.js";
import type { ChatMessage, ToolCall } from "./types.js";

export const MID_TURN_STEER_WRAPPER =
  "[Mid-turn steer queued by the user. Do not treat this as a new task; use it only as additional guidance for the current task after completing the current step.]";

function formatSteerUserMessage(content: string): string {
  return [MID_TURN_STEER_WRAPPER, content].join("\n");
}

export {
  fixToolCallPairing,
  formatLoopError,
  healLoadedMessages,
  healLoadedMessagesByTokens,
  isThinkingModeModel,
  looksLikeCompleteJson,
  shrinkOversizedToolCallArgsByTokens,
  shrinkOversizedToolResults,
  shrinkOversizedToolResultsByTokens,
  stampMissingReasoningForThinkingMode,
  stripHallucinatedToolMarkup,
  thinkingModeForModel,
};
export type { EventRole, LoopEvent } from "./loop/types.js";
export type { LoopSessionStorage } from "./memory/loop-session-storage.js";

function chatMessagesEqual(a: ChatMessage[], b: ChatMessage[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (JSON.stringify(a[i]) !== JSON.stringify(b[i])) return false;
  }
  return true;
}

function countUserTurns(messages: readonly ChatMessage[]): number {
  return messages.reduce((count, message) => (message.role === "user" ? count + 1 : count), 0);
}

function toolJournalFailureResult(
  stage: "open" | "intent" | "result",
  detail: string | null,
  outcomeUnknown: boolean,
): string {
  return JSON.stringify({
    error: outcomeUnknown
      ? "The tool may have executed, but Jupiter could not durably record its result. The outcome is unknown; do not retry automatically."
      : "Jupiter could not durably record this tool execution, so the tool was not run.",
    journalStage: stage,
    outcome: outcomeUnknown ? "unknown" : "not_started",
    ...(detail ? { detail } : {}),
  });
}

export interface CacheFirstLoopOptions {
  client: DeepSeekClient;
  prefix: ImmutablePrefix;
  tools?: ToolRegistry;
  model?: string;
  stream?: boolean;
  thinkingEnabled?: boolean;
  autoContinueDeepSeek?: boolean;
  reasoningEffort?: ReasoningEffort;
  /** Soft USD cap — warns at 80%, refuses next turn at 100%. Opt-in (default no cap). */
  budgetUsd?: number;
  historySummaryTimeoutMs?: number;
  session?: string;
  /** Isolated per-run persistence; its owner holds the shared session writer lease. */
  sessionStorage?: LoopSessionStorage;
  /** Host-owned resource admission, covering hooks and tool execution as one scope. */
  toolExecutionScope?: (call: ToolCall, signal: AbortSignal) => Promise<(result?: string) => void>;
  /** Stable logical session identity used to prevent two desktop/web runtimes from writing it. */
  sessionWriterKey?: string;
  /** Stable owner within this process. Rebuilding one tab may re-enter its own lease. */
  sessionWriterOwnerId?: string;
  /** Immutable provider identity for this runtime/session. */
  providerBinding?: SessionProviderBinding;
  /** PreToolUse + PostToolUse only — UserPromptSubmit / Stop live at the App boundary. */
  hooks?: ResolvedHook[];
  /** `cwd` reported to hooks; `jupiter code` sets this to the sandbox root, not shell home. */
  hookCwd?: string;
  /** PauseGate bridge — defaults to singleton, injectable for tests. */
  confirmationGate?: PauseGate;
  /** Re-runs the prompt builder (applyMemoryStack / codeSystemPrompt) on /new so JUPITER.md edits take effect without a restart. Accepting a cache miss is the price. */
  rebuildSystem?: () => string;
}

export interface ReconfigurableOptions {
  model?: string;
  stream?: boolean;
  thinkingEnabled?: boolean;
  /** V4 thinking mode only; deepseek-chat ignores. */
  reasoningEffort?: ReasoningEffort;
}

export interface LoopAbortOptions {
  /** Explicit user interrupts can discard the unfinished turn so the next prompt starts clean. */
  discardCurrentTurn?: boolean;
}

export interface LoopStepOptions {
  /** Host-provided help for this request only; never enters the session log. */
  requestContext?: string | (() => string);
  attachments?: import("./attachments/types.js").ImageAttachment[];
  clientId?: string;
  onUserPersisted?: (turn: number) => void;
  onUserPersistFailed?: (turn: number) => void;
}

function shrinkMessageForRetention(message: ChatMessage): ChatMessage {
  if (message.role !== "assistant" || !Array.isArray(message.tool_calls)) return message;
  return (
    shrinkOversizedToolCallArgsByTokens([message], DEFAULT_MAX_RESULT_TOKENS).messages[0] ?? message
  );
}

export class CacheFirstLoop {
  readonly client: DeepSeekClient;
  readonly prefix: ImmutablePrefix;
  readonly tools: ToolRegistry;
  readonly log: AppendOnlyLog;
  readonly scratch = new VolatileScratch();
  readonly stats: SessionStats;
  readonly repair: ToolCallRepair;
  private readonly allowedToolNames = new Set<string>();
  private turnDefinitions: ReadonlyMap<string, ToolDefinitionSnapshot> | null = null;
  private requestContext: LoopStepOptions["requestContext"];
  private stepActive = false;
  private activeTurnUser: ChatMessage | null = null;
  private manualCompaction: { controller: AbortController; promise: Promise<FoldResult> } | null =
    null;
  private readonly activeImageIds = new Set<string>();
  private readonly historySummaryTimeoutMs: number;
  /** Provider total-window reserves learned by committed folds; runtime-only, per model. */
  private readonly compactionOutputCaps = new Map<string, number>();
  /** Files the model has read this session; gates edit_file / multi_edit so SEARCH text matches on-disk bytes. Cleared on fold / mechanical truncate (the model's byte-level view of the elided history is gone). In-memory only — naturally empty on resume. */
  readonly readTracker = new ReadTracker();

  // Mutable via configure() — slash commands in the TUI / library callers tweak
  // these mid-session so users don't have to restart.
  model: string;
  stream: boolean;
  thinkingEnabled: boolean;
  autoContinueDeepSeek: boolean;
  reasoningEffort: ReasoningEffort;
  budgetUsd: number | null;
  /** One-shot 80% warning latch — cleared by setBudget so a bump re-arms at the new boundary. */
  private _budgetWarned = false;
  private _sessionName: string | null;
  private sessionStorage: LoopSessionStorage | null;
  private readonly toolExecutionScope: CacheFirstLoopOptions["toolExecutionScope"];
  private _sessionWriterKey: string | null;
  private readonly _sessionWriterOwnerId: string | null;
  private _sessionWriterLease: SessionWriterLease | null = null;
  private _sessionEpoch = 0;
  private _toolJournal: ToolExecutionJournal | null = null;
  private _toolJournalError: string | null = null;
  private _retryableModelFailure: { turn: number; sessionEpoch: number } | null = null;
  private readonly _providerBinding: SessionProviderBinding | null;

  hooks: ResolvedHook[];
  hookCwd: string;

  /** PauseGate bridge — defaults to singleton, injectable for tests. */
  readonly confirmationGate: PauseGate;

  /** Number of messages that were pre-loaded from the session file. */
  readonly resumedMessageCount: number;

  private readonly _rebuildSystem: (() => string) | null;

  private _turn = 0;
  private _streamPreference: boolean;
  /** Threaded through HTTP + every tool dispatch so Esc cancels in-flight work, not after. */
  private _turnAbort: AbortController = new AbortController();
  private _discardAbortRequested = false;
  /** Authoritative running-id set — UI cards consult this instead of trusting end-event delivery. Insert at dispatch entry, delete in finally. */
  private readonly _inflight = new InflightSet();

  /** Typeahead steer messages set by the UI; step() consumes one at each iter boundary. */
  private readonly _steerQueue: string[] = [];

  /** Set true when a steer was consumed this turn; cleared on next step() entry. */
  private _steerConsumed = false;

  /** UI calls this to inject a mid-turn steer message without aborting the current turn.
   *  New text resets steerConsumed because a fresh steer is queued. */
  steer(text: string | null): void {
    if (text === null) {
      this._steerQueue.length = 0;
      return;
    }
    this._steerQueue.push(text);
    this._steerConsumed = false;
  }

  /** True when a steer was consumed this turn (UI gate to avoid double-submit). */
  get steerConsumed(): boolean {
    return this._steerConsumed;
  }

  private _turnSelfCorrected = false;
  private _foldedThisTurn = false;
  private context!: ContextManager;

  /** Subscribe API so UI hooks can derive `running` from finally-guaranteed insertions. */
  get inflight(): InflightSet {
    return this._inflight;
  }

  get currentTurn(): number {
    return this._turn;
  }

  constructor(opts: CacheFirstLoopOptions) {
    this.client = opts.client;
    this.historySummaryTimeoutMs =
      opts.historySummaryTimeoutMs === undefined
        ? loadHistorySummaryTimeoutMs()
        : resolveHistorySummaryTimeoutMs(opts.historySummaryTimeoutMs);
    this.stats = new SessionStats({ providerId: opts.client.providerId });
    this.prefix = opts.prefix;
    this.tools = opts.tools ?? new ToolRegistry();
    this._sessionName = opts.session ?? null;
    this.sessionStorage = opts.sessionStorage ?? null;
    this.toolExecutionScope = opts.toolExecutionScope;
    this._sessionWriterKey = opts.sessionWriterKey ?? null;
    this._sessionWriterOwnerId = opts.sessionWriterOwnerId ?? null;
    this._providerBinding = opts.providerBinding ?? null;
    if (
      !this.sessionStorage &&
      this._sessionName &&
      this._sessionWriterKey &&
      this._sessionWriterOwnerId
    ) {
      this._sessionWriterLease = SessionWriterLease.acquire({
        key: this._sessionWriterKey,
        ownerId: this._sessionWriterOwnerId,
        label: this._sessionName,
      });
    }
    if (!this.sessionStorage && this._sessionName)
      this.sessionStorage = new PersistentLoopSessionStorage(this._sessionName, {
        ownerId: this._sessionWriterOwnerId ?? undefined,
      });
    this.sessionStorage?.beginRules?.(
      JSON.stringify({ system: this.prefix.system, shots: this.prefix.fewShots }),
    );
    this.bindToolJournal(this._sessionName);
    for (const [model, limit] of Object.entries(this.loadMeta().contextLimits ?? {})) {
      if (limit.binding === this.contextLimitBinding()) this.client.learnContextLimit(model, limit);
    }
    this.log = new AppendOnlyLog({
      ...(this.sessionStorage
        ? { fullHistory: [] }
        : { sessionPath: this.sessionName ? sessionPath(this.sessionName) : undefined }),
    });
    this.model = opts.model ?? "deepseek-flash";
    this.thinkingEnabled = opts.thinkingEnabled ?? true;
    this.autoContinueDeepSeek = opts.autoContinueDeepSeek ?? false;
    this.reasoningEffort = opts.reasoningEffort ?? "high";
    this.budgetUsd =
      typeof opts.budgetUsd === "number" && opts.budgetUsd > 0 ? opts.budgetUsd : null;

    this.hooks = opts.hooks ?? [];
    this.hookCwd = opts.hookCwd ?? process.cwd();
    this.confirmationGate = opts.confirmationGate ?? defaultPauseGate;
    this._rebuildSystem = opts.rebuildSystem ?? null;

    this._streamPreference = opts.stream ?? true;
    this.stream = this._streamPreference;

    for (const spec of this.prefix.toolSpecs) this.allowedToolNames.add(spec.function.name);
    // Storm breaker clears its window on mutating calls so read → edit → verify isn't a storm.
    const registry = this.tools;
    const isStormExempt = (call: ToolCall): boolean => {
      const name = call.function?.name;
      if (!name) return false;
      return (this.turnDefinitions?.get(name) ?? registry.get(name))?.stormExempt === true;
    };
    this.repair = new ToolCallRepair({
      allowedToolNames: this.allowedToolNames,
      isMutating: (call) => this.isMutating(call),
      isStormExempt,
      stormThreshold: parsePositiveIntEnv(process.env.JUPITER_STORM_THRESHOLD),
      stormWindow: parsePositiveIntEnv(process.env.JUPITER_STORM_WINDOW),
    });

    // Heal-on-load: oversized tool results would 400 the next call before the user types.
    if (this.sessionStorage || this.sessionName) {
      const loadedPrior = this.sessionStorage
        ? this.sessionStorage.loadMessages()
        : loadSessionMessages(this.sessionName!);
      let prior = loadedPrior;
      let recoveredToolResults = 0;
      if (
        this._toolJournal &&
        (!this.sessionStorage || this.sessionStorage instanceof PersistentLoopSessionStorage)
      ) {
        try {
          this._toolJournal.recoverIncompleteExecutions();
          const repaired = this._toolJournal.repairDanglingToolCalls(prior);
          prior = repaired.messages;
          recoveredToolResults = repaired.repairedCount;
        } catch (requestError) {
          const err = requestError;
          this._toolJournal = null;
          this._toolJournalError = (err as Error).message;
        }
      }
      const shrunk = healLoadedMessagesByTokens(prior, DEFAULT_MAX_RESULT_TOKENS);
      // Thinking-mode sessions still need tool-call reasoning_content, while stale
      // plain-turn reasoning can be dropped before it bloats long-session requests.
      const stamped = stampMissingReasoningForThinkingMode(shrunk.messages, this.model);
      const pruned = stripDroppableReasoningContent(stamped.messages);
      const messages = pruned.messages;
      const healedCount = shrunk.healedCount + stamped.stampedCount;
      const tokensSaved = shrunk.tokensSaved;
      this.log.initWindow(messages);
      this.resumedMessageCount = messages.length;
      this._turn = this.sessionStorage?.rawUserTurns ?? countUserTurns(messages);
      // Carry forward cumulative cost / turn count so the TUI's session
      // total continues across resumes; otherwise each restart resets to $0.
      if (messages.length > 0) {
        const meta = this.loadMeta();
        this.stats.seedCarryover({
          totalCostUsd: meta.totalCostUsd,
          turnCount: meta.turnCount,
          cacheHitTokens: meta.cacheHitTokens,
          cacheMissTokens: meta.cacheMissTokens,
          totalCompletionTokens: meta.totalCompletionTokens,
          lastPromptTokens: meta.lastPromptTokens,
        });
      }
      if (
        (healedCount > 0 || pruned.prunedCount > 0 || recoveredToolResults > 0) &&
        !chatMessagesEqual(loadedPrior, messages)
      ) {
        // Persist healed log so the same break isn't re-noticed every restart.
        this.persistRewrite(messages, "context");
        if (healedCount > 0) {
          process.stderr.write(
            `▸ session "${this.sessionName}": healed ${healedCount} entr${healedCount === 1 ? "y" : "ies"}${tokensSaved > 0 ? ` (shrunk ${tokensSaved.toLocaleString()} tokens of oversized tool output/arguments)` : " (dropped dangling tool_calls tail)"}. ${this.sessionStorage ? "Updated working history." : "Rewrote session file."}\n`,
          );
        }
        if (recoveredToolResults > 0) {
          process.stderr.write(
            `▸ session "${this.sessionName}": recovered ${recoveredToolResults} interrupted tool result${recoveredToolResults === 1 ? "" : "s"} without retrying side effects.\n`,
          );
        }
      }
    } else {
      this.resumedMessageCount = 0;
    }

    this.context = new ContextManager({
      client: this.client,
      log: this.log,
      stats: this.stats,
      getSessionBinding: () => ({
        sessionName: this._sessionName,
        epoch: this._sessionEpoch,
      }),
      getAbortSignal: () => this._turnAbort.signal,
      getCurrentTurn: () => this._turn,
      getInputLimit: (model) => this.getRequestBudget(model).inputLimit,
      getEarlyCompactionTokens: () => {
        const value = readConfig().earlyCompactionTokens;
        return value === null
          ? null
          : typeof value === "number" && Number.isSafeInteger(value) && value >= 1024
            ? value
            : 160_000;
      },
      getProtectedHistoryStart: () => {
        if (!this.stepActive || !this.activeTurnUser) return undefined;
        const user = this.activeTurnUser;
        const rows = this.log.toFullHistory();
        const index = user.turnId
          ? rows.findIndex((message) => message.turnId === user.turnId)
          : rows.findLastIndex(
              (message) =>
                message.role === "user" &&
                (user.clientId
                  ? message.clientId === user.clientId
                  : JSON.stringify(message) === JSON.stringify(user)),
            );
        return index < 0 ? 0 : index;
      },
      getSystemPrompt: () => this.prefix.system,
      getToolSpecs: () => this.prefix.toolSpecs,
      getFewShots: () => this.prefix.fewShots,
      getActiveImageIds: () => (this.stepActive ? [...this.activeImageIds] : []),
      buildReplacementMessages: (history) => this.withRequestPrefix(history),
      onFoldOutputCap: (model, maxTokens) => {
        this.compactionOutputCaps.set(
          model,
          Math.min(this.compactionOutputCaps.get(model) ?? Number.POSITIVE_INFINITY, maxTokens),
        );
      },
      summaryTimeoutMs: this.historySummaryTimeoutMs,
      ...(this.sessionStorage
        ? {
            persistMessages: (messages: ChatMessage[], reason: "context" | "history") =>
              this.sessionStorage!.rewriteMessages(messages, reason),
            persistForcedSummary: (summary: ChatMessage, replacesTail: boolean) => {
              if (replacesTail && this.sessionStorage!.replaceTailMessage) {
                return this.sessionStorage!.replaceTailMessage(summary) ?? undefined;
              }
              if (!replacesTail) {
                return this.sessionStorage!.appendMessage(summary) ?? undefined;
              }
              this.sessionStorage!.rewriteMessages(
                [...this.log.toFullHistory().slice(0, -1), summary],
                "history",
              );
            },
          }
        : {}),
      onLogRewrite: () => this.readTracker.reset(),
      onFold: (before, head, summary, signal) => {
        this.sessionStorage?.recordFold?.({ before, head, summary, signal });
        if (this.sessionStorage instanceof PersistentLoopSessionStorage)
          this.sessionStorage.publishCompaction(signal);
      },
      onSummaryUsage: (model, usage, complete) => {
        this.patchMeta(this.stats.sessionUsage());
        appendUsage({
          session: this.sessionName,
          model,
          providerId: this.client.providerId,
          usage,
          usageKnown: complete,
          costKnown:
            complete && !!pricingFor(model, undefined, { providerId: this.client.providerId }),
          kind: "auxiliary",
          auxiliary: {
            provider: this.client.providerId ?? "provider",
            operation: "compaction",
            requestId: createModelRequestId(),
          },
        });
      },
    });
  }

  get sessionName(): string | null {
    return this._sessionName;
  }

  /** Repoint all session-bound persistence. Renames keep the logical epoch; real session switches advance it. */
  rebindSession(
    sessionName: string | null,
    opts: { logicalSessionChanged?: boolean; sessionWriterKey?: string } = {},
  ): void {
    if (sessionName && this.sessionStorage instanceof PersistentLoopSessionStorage)
      this.sessionStorage.rebind(sessionName);
    if (opts.logicalSessionChanged) {
      this.manualCompaction?.controller.abort();
      this.activeImageIds.clear();
    }
    const nextWriterKey = sessionName
      ? (opts.sessionWriterKey ??
        (opts.logicalSessionChanged ? `session:${sessionName}` : this._sessionWriterKey))
      : null;
    let nextLease = this._sessionWriterLease;
    if (
      !this.sessionStorage &&
      this._sessionWriterOwnerId &&
      nextWriterKey &&
      nextWriterKey !== this._sessionWriterKey
    ) {
      nextLease = SessionWriterLease.acquire({
        key: nextWriterKey,
        ownerId: this._sessionWriterOwnerId,
        label: sessionName ?? "session",
      });
    } else if (!nextWriterKey) {
      nextLease = null;
    }
    if (opts.logicalSessionChanged) {
      this._sessionEpoch++;
      this._retryableModelFailure = null;
    }
    if (nextLease !== this._sessionWriterLease) this._sessionWriterLease?.release();
    this._sessionWriterLease = nextLease;
    this._sessionWriterKey = nextWriterKey;
    this._sessionName = sessionName;
    if (this.sessionStorage instanceof PersistentLoopSessionStorage) {
      if (sessionName) {
        this.bindToolJournal(sessionName);
      } else {
        this.sessionStorage.dispose();
        this.sessionStorage = null;
      }
    }
    if (this.sessionStorage) return;
    this.log.setSessionPath(sessionName ? sessionPath(sessionName) : null);
    if (sessionName && this._toolJournal && !opts.logicalSessionChanged) {
      this._toolJournal.rebindPath(toolExecutionJournalPath(sessionName));
      this._toolJournalError = null;
    } else {
      this.bindToolJournal(sessionName);
    }
  }

  dispose(): void {
    this.abort();
    if (this.sessionStorage instanceof PersistentLoopSessionStorage) this.sessionStorage.dispose();
    this._sessionWriterLease?.release();
    this._sessionWriterLease = null;
  }

  private bindToolJournal(sessionName: string | null): void {
    this._toolJournal = null;
    this._toolJournalError = null;
    if (this.sessionStorage) {
      this._toolJournal = this.sessionStorage.journal;
      return;
    }
    if (!sessionName) return;
    try {
      this._toolJournal = openToolExecutionJournal(sessionName);
    } catch (err) {
      this._toolJournalError = err instanceof Error ? err.message : String(err);
    }
  }

  /** Replace older turns with one summary message; keep tail within keepRecentTokens budget. */
  async compactHistory(opts?: {
    keepRecentTokens?: number;
    requireTailBoundary?: boolean;
    signal?: AbortSignal;
  }): Promise<FoldResult> {
    return this.context.fold(this.model, opts);
  }

  /** User-triggered compaction should shrink ordinary long sessions, not wait for model-window pressure. */
  async manualCompactHistory(): Promise<FoldResult> {
    if (this.stepActive || this.manualCompaction)
      throw new Error("Cannot compact while a task or another compaction is running");
    const controller = new AbortController();
    const promise = this.compactHistory({
      keepRecentTokens: MANUAL_COMPACT_KEEP_RECENT_TOKENS,
      signal: controller.signal,
    });
    const operation = { controller, promise };
    this.manualCompaction = operation;
    try {
      return await promise;
    } finally {
      if (this.manualCompaction === operation) this.manualCompaction = null;
    }
  }

  /** Real-time token count of the current log — forwarded to Desktop for meter refresh. */
  getCurrentLogTokens(): number {
    return this.context.getLogTokens();
  }

  private loadMeta(): SessionMeta {
    return this.sessionStorage
      ? this.sessionStorage.loadMeta()
      : this.sessionName
        ? loadSessionMeta(this.sessionName)
        : {};
  }

  private patchMeta(patch: Partial<SessionMeta>): void {
    if (this.sessionStorage) this.sessionStorage.patchMeta(patch);
    else if (this.sessionName) patchSessionMeta(this.sessionName, patch);
  }

  private persistRewrite(messages: ChatMessage[], reason: "context" | "history"): void {
    if (this.sessionStorage) {
      this.sessionStorage.rewriteMessages(messages, reason);
      return;
    }
    if (this.sessionName) {
      try {
        rewriteSession(this.sessionName, messages);
      } catch {
        // Preserve the CLI's best-effort in-memory recovery on disk failures.
      }
    }
  }

  appendAndPersist(message: ChatMessage): boolean {
    const retained = shrinkMessageForRetention(message);
    if (this.stepActive)
      for (const image of retained.attachments ?? []) this.activeImageIds.add(image.id);
    if (this.sessionStorage) {
      const stored = this.sessionStorage.appendMessage(retained);
      this.log.append(stored ?? retained);
      return true;
    }
    if (retained.attachments?.length) {
      if (!this.sessionName) throw new Error("Image messages require a saved session");
      appendSessionMessage(this.sessionName, retained);
      this.log.append(retained);
      return true;
    }
    this.log.append(retained);
    if (this.sessionName) {
      try {
        appendSessionMessage(this.sessionName, retained);
        return true;
      } catch {
        /* disk full or permission denied shouldn't kill the chat */
      }
    }
    return false;
  }

  beginLightAsk(
    userInput: string,
    opts: LoopStepOptions = {},
  ): { turn: number; persisted: boolean } {
    this.ensureSessionProviderBinding();
    if (opts.attachments?.length && !this.client.supportsImages(this.model))
      throw new Error("This model does not support images. Select a vision model first.");
    this._retryableModelFailure = null;
    const persisted = this.appendAndPersist({
      role: "user",
      content: userInput,
      ...(opts.attachments?.length ? { attachments: opts.attachments } : {}),
      ...(opts.clientId ? { clientId: opts.clientId } : {}),
    });
    this._turn++;
    return {
      turn: this._turn,
      persisted,
    };
  }

  recordLightAskResponse(args: {
    assistantContent: string;
    model: string;
    usage: Usage;
    reasoningContent?: string | null;
  }): TurnStats {
    this.appendAndPersist(
      buildAssistantMessage(args.assistantContent, [], args.model, args.reasoningContent ?? null),
    );
    const turnStats = this.stats.record(this._turn, args.model, args.usage);
    if (this.sessionStorage || this.sessionName) {
      try {
        this.patchMeta({
          ...this.stats.sessionUsage(),
          lastPromptTokens: args.usage.promptTokens,
        });
      } catch {
        /* Best-effort; don't crash lightweight Ask on a metadata write failure. */
      }
    }
    return turnStats;
  }

  recordLightAskExchange(args: {
    userInput: string;
    assistantContent: string;
    model: string;
    usage: Usage;
    reasoningContent?: string | null;
  }): TurnStats {
    this.beginLightAsk(args.userInput);
    return this.recordLightAskResponse(args);
  }

  /** Swap the just-appended assistant entry — used by self-correction to restore the original tool_calls without dropping reasoning_content. */
  private replaceTailAssistantMessage(message: ChatMessage): void {
    const retained = shrinkMessageForRetention(message);
    const entries = this.log.toFullHistory();
    const tail = entries[entries.length - 1];
    if (!tail || tail.role !== "assistant") return;
    const kept = entries.slice(0, -1);
    kept.push(retained);
    if (this.sessionStorage?.replaceTailMessage) {
      kept[kept.length - 1] = this.sessionStorage.replaceTailMessage(retained) ?? retained;
    } else this.persistRewrite(kept, "history");
    this.log.compactInPlace(kept);
  }

  /** "New chat" — drops in-memory messages, archives the on-disk transcript so it survives in Sessions, keeps sessionName so the prefix cache stays warm. Re-runs the system-prompt builder if one was wired (issue #778: JUPITER.md edits otherwise need a restart). */
  clearLog(): { dropped: number; archived: string | null; systemRebuilt: boolean } {
    const dropped = this.log.totalLength;
    if (this.sessionStorage && !(this.sessionStorage instanceof PersistentLoopSessionStorage))
      this.sessionStorage.rewriteMessages([], "history");
    this.log.compactInPlace([]);
    let archived: string | null = null;
    const priorToolJournal = this._toolJournal;
    if (
      this.sessionName &&
      (!this.sessionStorage || this.sessionStorage instanceof PersistentLoopSessionStorage)
    ) {
      try {
        archived = archiveSession(this.sessionName);
        if (archived === null) rewriteSession(this.sessionName, []);
      } catch {
        /* disk issue shouldn't block the in-memory clear */
      }
      if (archived !== null) {
        priorToolJournal?.rebindPath(toolExecutionJournalPath(archived));
      }
      if (this.sessionStorage instanceof PersistentLoopSessionStorage) {
        this.sessionStorage.dispose();
        this.sessionStorage = new PersistentLoopSessionStorage(this.sessionName, {
          ownerId: this._sessionWriterOwnerId ?? undefined,
        });
        this.sessionStorage.rewriteMessages([], "history");
      }
      this.bindToolJournal(this.sessionName);
    }
    this.scratch.reset();
    this._inflight.clear();
    this.stats.reset();
    this._turn = 0;
    this._retryableModelFailure = null;
    this._budgetWarned = false;
    // Drain leftover steer text — otherwise the first step() after /new
    // injects it as a user message and the next turn leaks prior intent.
    this._steerQueue.length = 0;
    this._steerConsumed = false;
    let systemRebuilt = false;
    if (this._rebuildSystem) {
      try {
        systemRebuilt = this.prefix.replaceSystem(this._rebuildSystem());
      } catch {
        /* builder threw — keep prior system rather than crash /new */
      }
    }
    this.sessionStorage?.beginRules?.(
      JSON.stringify({ system: this.prefix.system, shots: this.prefix.fewShots }),
    );
    return { dropped, archived, systemRebuilt };
  }

  /** `/cwd` follow-through — archives the previous session, drops in-memory state, repoints sessionName, and rebuilds the system prompt against whatever the rebuilder closure now resolves (the caller is expected to have already updated the root the closure reads). */
  switchWorkspace(opts: { sessionName: string }): { dropped: number; archived: string | null } {
    const dropped = this.log.totalLength;
    if (this.sessionStorage && !(this.sessionStorage instanceof PersistentLoopSessionStorage))
      this.sessionStorage.rewriteMessages([], "history");
    let archived: string | null = null;
    const priorToolJournal = this._toolJournal;
    if (
      this.sessionName &&
      (!this.sessionStorage || this.sessionStorage instanceof PersistentLoopSessionStorage)
    ) {
      try {
        archived = archiveSession(this.sessionName);
        if (archived === null) rewriteSession(this.sessionName, []);
      } catch {
        /* disk issue shouldn't block the in-memory swap */
      }
      if (archived !== null) {
        priorToolJournal?.rebindPath(toolExecutionJournalPath(archived));
      }
    }
    this.log.compactInPlace([]);
    this.scratch.reset();
    this._inflight.clear();
    this._steerQueue.length = 0;
    this._steerConsumed = false;
    this.rebindSession(opts.sessionName, { logicalSessionChanged: true });
    if (this._rebuildSystem) {
      try {
        this.prefix.replaceSystem(this._rebuildSystem());
      } catch {
        /* builder threw — keep prior system rather than crash /cwd */
      }
    }
    this.sessionStorage?.beginRules?.(
      JSON.stringify({ system: this.prefix.system, shots: this.prefix.fewShots }),
    );
    return { dropped, archived };
  }

  configure(opts: ReconfigurableOptions): void {
    if (opts.model !== undefined) this.model = opts.model;
    if (opts.stream !== undefined) {
      this._streamPreference = opts.stream;
      this.stream = opts.stream;
    }
    if (opts.thinkingEnabled !== undefined) this.thinkingEnabled = opts.thinkingEnabled;
    if (opts.reasoningEffort !== undefined) this.reasoningEffort = opts.reasoningEffort;
  }

  /** `null` disables the cap; any change re-arms the 80% warning. */
  setBudget(usd: number | null): void {
    this.budgetUsd = typeof usd === "number" && usd > 0 ? usd : null;
    this._budgetWarned = false;
  }

  /** UI surface — model id of the call about to run (or running) right now. */
  get currentCallModel(): string {
    return this.model;
  }

  /** A call counts as mutating when its definition reports `readOnly !== true` and any dynamic `readOnlyCheck` doesn't override that for these args. */
  private isMutating(call: ToolCall): boolean {
    const name = call.function?.name;
    if (!name) return false;
    const def = this.turnDefinitions?.get(name) ?? this.tools.get(name);
    if (!def) return false;
    if (def.readOnlyCheck) {
      let args: Record<string, unknown> = {};
      try {
        args = JSON.parse(call.function?.arguments ?? "{}") ?? {};
      } catch {
        // Malformed args → fall through to the static flag below; the
        // dynamic check would've thrown anyway.
      }
      try {
        if (def.readOnlyCheck(args as never)) return false;
      } catch (err) {
        // Mirror tools.ts: surface buggy readOnlyCheck instead of silently
        // falling through to the static flag.
        process.stderr.write(`readOnlyCheck for ${name} threw: ${(err as Error).message}\n`);
      }
    }
    return def.readOnly !== true;
  }

  private async runOneToolCall(call: ToolCall, signal: AbortSignal): Promise<RunOneToolCallResult> {
    if (!this.toolExecutionScope) return this.runScopedToolCall(call, signal);
    signal.throwIfAborted();
    const release = await this.toolExecutionScope(call, signal);
    let outcome: RunOneToolCallResult | undefined;
    try {
      signal.throwIfAborted();
      outcome = await this.runScopedToolCall(call, signal);
      return outcome;
    } finally {
      release(outcome?.result);
    }
  }

  private async runScopedToolCall(
    call: ToolCall,
    signal: AbortSignal,
  ): Promise<RunOneToolCallResult> {
    const name = call.function?.name ?? "";
    const args = call.function?.arguments ?? "{}";
    const parsedArgs = safeParseToolArgs(args);
    const definition = this.turnDefinitions?.get(name);
    if (this.turnDefinitions && !definition) {
      return {
        preWarnings: [],
        postWarnings: [],
        result: JSON.stringify({ error: `${name}: unavailable in this turn's tool snapshot` }),
      };
    }
    const journal = this._toolJournal;
    if (this.sessionName && !journal) {
      return {
        preWarnings: [],
        postWarnings: [],
        result: toolJournalFailureResult("open", this._toolJournalError, false),
      };
    }
    let executionId: string | null = null;
    if (journal) {
      try {
        executionId = journal.recordIntent({
          turn: this._turn,
          // Recovery joins the transcript by provider ID, not the UI/inflight identity.
          callId: call.id || this.inflightIdFor(call),
          toolName: name,
          args,
        });
      } catch (err) {
        return {
          preWarnings: [],
          postWarnings: [],
          result: toolJournalFailureResult("intent", (err as Error).message, false),
        };
      }
    }
    this._inflight.add(this.inflightIdFor(call));
    try {
      const preReport = await runHooks({
        hooks: this.hooks,
        payload: {
          event: "PreToolUse",
          cwd: this.hookCwd,
          toolName: name,
          toolArgs: parsedArgs,
        },
      });
      const preWarnings = [...hookWarnings(preReport.outcomes, this._turn)];

      if (preReport.blocked) {
        const blocking = preReport.outcomes[preReport.outcomes.length - 1];
        const reason = (
          blocking?.stderr ||
          blocking?.stdout ||
          "blocked by PreToolUse hook"
        ).trim();
        const result = `[hook block] ${blocking?.hook.command ?? "<unknown>"}\n${reason}`;
        if (journal && executionId) {
          try {
            journal.recordResult(executionId, "blocked_before_execution", result);
          } catch (err) {
            return {
              preWarnings,
              postWarnings: [],
              result: toolJournalFailureResult("result", (err as Error).message, false),
            };
          }
        }
        return {
          preWarnings,
          postWarnings: [],
          result,
        };
      }

      let executionStarted = false;
      const toolImages: NonNullable<ChatMessage["attachments"]> = [];
      const dispatch = () =>
        this.tools.dispatch(name, args, {
          definition,
          reportImage: this.client.supportsImages(this.model)
            ? (image) => {
                if (toolImages.length >= 12) throw new Error("Tool image limit exceeded");
                toolImages.push(image);
              }
            : undefined,
          allowedImageIds: new Set(
            this.log
              .toFullHistory()
              .flatMap((message) => [
                ...(message.attachments ?? []),
                ...(message.sourceAttachments ?? []),
              ])
              .map((image) => image.id),
          ),
          signal,
          maxResultTokens: DEFAULT_MAX_RESULT_TOKENS,
          confirmationGate: this.confirmationGate,
          readTracker: this.readTracker,
          rootDir: this.hookCwd,
          reportAuxiliaryUsage: (report) => this.recordAuxiliaryUsage(report),
          reportServiceCall: (report) => appendServiceCall({ session: this.sessionName, report }),
          onExecutionStarted:
            journal && executionId
              ? () => {
                  journal.recordExecutionStarted(executionId!);
                  executionStarted = true;
                }
              : undefined,
        });
      const result =
        name === "web_search" || name === "web_research"
          ? await nativeSearchEndpoint.run(
              { baseUrl: this.client.baseUrl, apiKey: this.client.apiKey },
              dispatch,
            )
          : await dispatch();

      if (journal && executionId) {
        try {
          journal.recordResult(
            executionId,
            executionStarted
              ? (toolExecutionOutcomeFromResult(result) ?? "returned")
              : "rejected_before_execution",
            result,
          );
        } catch (err) {
          return {
            preWarnings,
            postWarnings: [],
            result: toolJournalFailureResult("result", (err as Error).message, executionStarted),
          };
        }
      }

      const postReport = await runHooks({
        hooks: this.hooks,
        payload: {
          event: "PostToolUse",
          cwd: this.hookCwd,
          toolName: name,
          toolArgs: parsedArgs,
          toolResult: result,
        },
      });
      const postWarnings = [...hookWarnings(postReport.outcomes, this._turn)];

      return {
        preWarnings,
        postWarnings,
        result,
        ...(toolImages.length ? { attachments: toolImages } : {}),
      };
    } finally {
      this._inflight.delete(this.inflightIdFor(call));
    }
  }

  private recordAuxiliaryUsage(report: AuxiliaryUsageReport): void {
    const usage = new Usage(
      report.promptTokens,
      report.completionTokens,
      report.promptTokens + report.completionTokens,
      report.cacheHitTokens,
      report.cacheMissTokens,
    );
    // Keep the operation in auxiliary metadata but price Web Tools as an official model call.
    const providerId =
      report.provider === "deepseek-native" ? "deepseek-official" : `auxiliary:${report.provider}`;
    this.stats.recordExternal(report.model, usage, providerId);
    // The user may stop before the next model turn. Save the billed usage now,
    // leaving the conversation's context length and turn count unchanged.
    try {
      this.patchMeta(this.stats.sessionUsage());
    } catch {
      // Still write the usage log if the session store is unavailable.
    }
    appendUsage({
      session: this.sessionName ?? null,
      model: report.model,
      providerId,
      usage,
      kind: "auxiliary",
      auxiliary: {
        provider: report.provider,
        operation: report.operation,
        requestId: report.requestId,
      },
    });
  }

  /** Stable per-call id used as the inflight key AND threaded into tool_start / tool events so the UI matches them up. */
  private inflightIdFor(call: ToolCall): string {
    const localCallId = getToolCallIdentity(call)?.localCallId;
    if (localCallId) return localCallId;
    if (call.id) return call.id;
    const fallback = (call as { _inflightFallback?: string })._inflightFallback;
    if (fallback) return fallback;
    const generated = `inflight-${++this._inflightCounter}`;
    (call as { _inflightFallback?: string })._inflightFallback = generated;
    return generated;
  }
  private _inflightCounter = 0;

  private buildMessages(persistHealing = true): ChatMessage[] {
    const healedMessages = persistHealing
      ? this.healActiveLogBeforeSend()
      : stripDroppableReasoningContent(
          shrinkOversizedToolCallArgsByTokens(
            healLoadedMessages(this.log.toFullHistory(), DEFAULT_MAX_RESULT_CHARS).messages,
            DEFAULT_MAX_RESULT_TOKENS,
          ).messages,
        ).messages;
    return this.withRequestPrefix(pruneOldToolResultsForModelContext(healedMessages));
  }

  private withRequestPrefix(history: ChatMessage[]): ChatMessage[] {
    const requestContext =
      typeof this.requestContext === "function" ? this.requestContext() : this.requestContext;
    return [
      ...this.prefix.toMessages(),
      ...history,
      ...(requestContext ? [{ role: "system" as const, content: requestContext }] : []),
    ];
  }

  private compactionMaxTokens(model: string, requested?: number): number | undefined {
    const learned = this.compactionOutputCaps.get(model);
    return learned === undefined ? requested : Math.min(learned, requested ?? learned);
  }

  getRequestBudget(model = this.model, maxTokens = this.compactionMaxTokens(model)) {
    return this.client.getRequestBudget({
      model,
      maxTokens,
      thinking: thinkingModeForModel(model, this.thinkingEnabled),
      reasoningEffort: this.reasoningEffort,
    });
  }

  private contextLimitBinding(): string {
    return createHash("sha256")
      .update(JSON.stringify(createProviderModelMetadataIdentity(this.client)))
      .digest("hex");
  }

  private rememberContextLimit(
    model: string,
    limit: { contextWindowTokens?: number; inputTokenLimit?: number },
  ): void {
    this.client.learnContextLimit(model, limit);
    const limits = this.loadMeta().contextLimits ?? {};
    const binding = this.contextLimitBinding();
    const previous = limits[model]?.binding === binding ? limits[model] : undefined;
    const merged = { ...previous, binding };
    for (const key of ["contextWindowTokens", "inputTokenLimit"] as const) {
      const value = limit[key];
      if (typeof value === "number" && Number.isSafeInteger(value) && value > 0)
        merged[key] = Math.min(previous?.[key] ?? Number.POSITIVE_INFINITY, value);
    }
    this.patchMeta({ contextLimits: { ...limits, [model]: merged } });
  }

  private healActiveLogBeforeSend(): ChatMessage[] {
    const current = this.log.toFullHistory();
    const healed = healLoadedMessages(current, DEFAULT_MAX_RESULT_CHARS);
    const argsShrunk = shrinkOversizedToolCallArgsByTokens(
      healed.messages,
      DEFAULT_MAX_RESULT_TOKENS,
    );
    const pruned = stripDroppableReasoningContent(argsShrunk.messages);
    if (healed.healedCount === 0 && argsShrunk.healedCount === 0 && pruned.prunedCount === 0) {
      return current;
    }
    this.persistRewrite(pruned.messages, "context");
    this.log.compactInPlace(pruned.messages);
    return pruned.messages;
  }

  abort(opts: LoopAbortOptions = {}): void {
    if (this.manualCompaction && !this.stepActive) {
      this.manualCompaction.controller.abort();
      return;
    }
    if (opts.discardCurrentTurn) this._discardAbortRequested = true;
    this._turnAbort.abort();
  }

  private resetAbortState(): void {
    this._turnAbort = new AbortController();
    this._discardAbortRequested = false;
  }

  private discardLogFrom(index: number): void {
    this._retryableModelFailure = null;
    if (this.sessionStorage?.discardCurrentTurn) {
      this.sessionStorage.discardCurrentTurn();
      const preserved = this.sessionStorage.loadMessages();
      this.log.compactInPlace(preserved);
      this._turn = this.sessionStorage?.rawUserTurns ?? countUserTurns(preserved);
      return;
    }
    const preserved = this.log
      .toFullHistory()
      .slice(0, index)
      .map((m) => ({ ...m }));
    this.persistRewrite(preserved, "history");
    this.log.compactInPlace(preserved);
    this._turn = this.sessionStorage?.rawUserTurns ?? countUserTurns(preserved);
  }

  /** Drop the last user message + everything after; caller re-sends. Persists to session file. */
  retryLastUser(): string | null {
    return this.retryLastDraft()?.text ?? null;
  }

  retryLastDraft(): import("./attachments/types.js").MessageDraft | null {
    this._retryableModelFailure = null;
    const entries = this.sessionStorage?.loadRawMessages?.() ?? this.log.toFullHistory();
    let lastUserIdx = -1;
    for (let i = entries.length - 1; i >= 0; i--) {
      if (entries[i]!.role === "user") {
        lastUserIdx = i;
        break;
      }
    }
    if (lastUserIdx < 0) return null;
    const raw = entries[lastUserIdx]!.content;
    const userText = typeof raw === "string" ? raw : "";
    if (this.sessionStorage?.discardCurrentTurn) {
      this.sessionStorage.discardCurrentTurn();
      const preserved = this.sessionStorage.loadMessages();
      this.log.compactInPlace(preserved);
      this._turn = this.sessionStorage?.rawUserTurns ?? countUserTurns(preserved);
      return {
        text: userText,
        ...(entries[lastUserIdx]!.attachments?.length
          ? { attachments: entries[lastUserIdx]!.attachments }
          : {}),
      };
    }
    const preserved = entries.slice(0, lastUserIdx).map((m) => ({ ...m }));
    this.persistRewrite(preserved, "history");
    this.log.compactInPlace(preserved);
    this._turn = this.sessionStorage?.rawUserTurns ?? countUserTurns(preserved);
    return {
      text: userText,
      ...(entries[lastUserIdx]!.attachments?.length
        ? { attachments: entries[lastUserIdx]!.attachments }
        : {}),
    };
  }

  /** Drop the latest user prompt and everything after it. Persists to session file. */
  rollbackLatestTurn(): boolean {
    this._retryableModelFailure = null;
    const entries = this.sessionStorage?.loadRawMessages?.() ?? this.log.toFullHistory();
    let lastUserIdx = -1;
    for (let i = entries.length - 1; i >= 0; i--) {
      if (entries[i]!.role === "user") {
        lastUserIdx = i;
        break;
      }
    }
    if (lastUserIdx < 0) return false;
    const preserved = entries.slice(0, lastUserIdx).map((m) => ({ ...m }));
    this.persistRewrite(preserved, "history");
    this.log.compactInPlace(preserved);
    this._turn = this.sessionStorage?.rawUserTurns ?? countUserTurns(preserved);
    return true;
  }

  rollbackLatestResponse(): boolean {
    return this.rollbackLatestTurn();
  }

  /** Preserve the selected UI turn and drop everything after it. Persists to session file. */
  rollbackToTurn(target: {
    turn: number;
    role: "user" | "assistant";
  }): boolean {
    this._retryableModelFailure = null;
    if (!Number.isInteger(target.turn) || target.turn < 1) return false;
    const entries = this.sessionStorage?.loadRawMessages?.() ?? this.log.toFullHistory();
    let turn = 0;
    let targetUserIdx = -1;
    let nextUserIdx = entries.length;

    for (let i = 0; i < entries.length; i++) {
      if (entries[i]!.role !== "user") continue;
      turn += 1;
      if (turn === target.turn) {
        targetUserIdx = i;
        continue;
      }
      if (turn === target.turn + 1) {
        nextUserIdx = i;
        break;
      }
    }

    if (targetUserIdx < 0) return false;
    const cutoff = target.role === "user" ? targetUserIdx + 1 : nextUserIdx;
    if (cutoff >= entries.length) return false;

    const preserved = entries.slice(0, cutoff).map((m) => ({ ...m }));
    this.persistRewrite(preserved, "history");
    this.log.compactInPlace(preserved);
    this._turn = this.sessionStorage?.rawUserTurns ?? countUserTurns(preserved);
    return true;
  }

  /** Rewind to the N-th user turn (0-indexed). Drops that turn + everything after. */
  rewindToUserTurn(userTurnIndex: number): string | null {
    return this.rewindToUserDraft(userTurnIndex)?.text ?? null;
  }

  rewindToUserDraft(userTurnIndex: number): import("./attachments/types.js").MessageDraft | null {
    this._retryableModelFailure = null;
    const entries = this.sessionStorage?.loadRawMessages?.() ?? this.log.toFullHistory();
    let count = 0;
    let targetIdx = -1;
    for (let i = 0; i < entries.length; i++) {
      if (entries[i]!.role !== "user") continue;
      if (count === userTurnIndex) {
        targetIdx = i;
        break;
      }
      count++;
    }
    if (targetIdx < 0) return null;
    const raw = entries[targetIdx]!.content;
    const userText = typeof raw === "string" ? raw : "";
    const preserved = entries.slice(0, targetIdx).map((m) => ({ ...m }));
    this.persistRewrite(preserved, "history");
    this.log.compactInPlace(preserved);
    this._turn = this.sessionStorage?.rawUserTurns ?? countUserTurns(preserved);
    return {
      text: userText,
      ...(entries[targetIdx]!.attachments?.length
        ? { attachments: entries[targetIdx]!.attachments }
        : {}),
    };
  }

  lastUserText(): string | null {
    const entries = this.sessionStorage?.loadRawMessages?.() ?? this.log.toFullHistory();
    for (let i = entries.length - 1; i >= 0; i--) {
      const entry = entries[i]!;
      if (entry.role !== "user") continue;
      return typeof entry.content === "string" ? entry.content : "";
    }
    return null;
  }

  canRetryFailedModelRequest(): boolean {
    return (
      this._retryableModelFailure?.turn === this._turn &&
      this._retryableModelFailure.sessionEpoch === this._sessionEpoch
    );
  }

  retryFailedModelRequest(opts: LoopStepOptions = {}): AsyncGenerator<LoopEvent> {
    if (!this.canRetryFailedModelRequest()) {
      throw new Error("There is no retryable failed model request in the current turn.");
    }
    this._retryableModelFailure = null;
    return this.runWithSnapshot("", opts, true);
  }

  step(userInput: string, opts: LoopStepOptions = {}): AsyncGenerator<LoopEvent> {
    this._retryableModelFailure = null;
    return this.runWithSnapshot(userInput, opts, false);
  }

  /** Update request contracts at a turn boundary without replacing history, stats or journals. */
  refreshToolset(system?: string): void {
    if (this.stepActive) throw new Error("Cannot refresh tools during an active turn");
    const specs = this.tools.specs();
    if (JSON.stringify(specs) !== JSON.stringify(this.prefix.toolSpecs)) {
      for (const spec of [...this.prefix.toolSpecs]) this.prefix.removeTool(spec.function.name);
      for (const spec of specs) this.prefix.addTool(spec);
    }
    if (system !== undefined && this.prefix.replaceSystem(system)) {
      this.manualCompaction?.controller.abort();
      this.sessionStorage?.beginRules?.(
        JSON.stringify({ system: this.prefix.system, shots: this.prefix.fewShots }),
      );
      if (this.sessionStorage) this.log.compactInPlace(this.sessionStorage.loadMessages());
      this.readTracker.reset();
    }
    this.allowedToolNames.clear();
    for (const spec of specs) this.allowedToolNames.add(spec.function.name);
  }

  private async *runWithSnapshot(
    input: string,
    opts: LoopStepOptions,
    retry: boolean,
  ): AsyncGenerator<LoopEvent> {
    if (this.manualCompaction) {
      this.manualCompaction.controller.abort();
      await this.manualCompaction.promise;
    }
    if (this.stepActive) throw new Error("A turn is already running");
    this.stepActive = true;
    this.turnDefinitions = this.tools.captureDefinitions();
    this.requestContext = opts.requestContext;
    const abortBeforeStep = this._turnAbort;
    try {
      yield* this.runStep(input, opts, retry);
    } finally {
      // A consumer may close at delta/drop before runStep's abort handler is reached.
      if (this._turnAbort !== abortBeforeStep) this.resetAbortState();
      this.stepActive = false;
      this.turnDefinitions = null;
      this.requestContext = undefined;
    }
  }

  private async *runStep(
    userInput: string,
    opts: LoopStepOptions,
    resumeFailedRequest: boolean,
  ): AsyncGenerator<LoopEvent> {
    this.ensureSessionProviderBinding();
    if (opts.attachments?.length) {
      if (!this.client.supportsImages(this.model))
        throw new Error("This model does not support images. Select a vision model first.");
      for (const image of opts.attachments) await this.client.attachmentStore.get(image.id);
    }
    // Reset per-turn flags.
    this._steerConsumed = false;

    // Budget gate runs FIRST, before any per-turn state mutation, so a
    // refusal leaves the loop unchanged and the user can correct the
    // cap and re-issue. Default `null` short-circuits the whole check
    // so the no-budget path is one comparison, no behavior delta.
    if (this.budgetUsd !== null) {
      const spent = this.stats.totalCost;
      if (spent >= this.budgetUsd) {
        const message = t("loop.budgetExhausted", {
          spent: spent.toFixed(4),
          cap: this.budgetUsd.toFixed(2),
        });
        yield {
          turn: this._turn,
          role: "error",
          content: "",
          error: message,
          errorDetail: {
            name: "BudgetExhausted",
            message,
            retryable: false,
            recoverable: false,
          },
        };
        this._steerQueue.length = 0;
        return;
      }
      if (!this._budgetWarned && spent >= this.budgetUsd * 0.8) {
        this._budgetWarned = true;
        yield {
          turn: this._turn,
          role: "warning",
          content: t("loop.budget80Pct", {
            spent: spent.toFixed(4),
            cap: this.budgetUsd.toFixed(2),
          }),
        };
      }
    }
    if (!resumeFailedRequest) {
      this.activeImageIds.clear();
      this._turn++;
    }
    if (this._turn < 1) throw new Error("Cannot retry a model request before the first user turn.");
    const turnSessionEpoch = this._sessionEpoch;
    const turnNumber = this._turn;
    this.scratch.reset();
    // A fresh user turn is a new intent — don't let StormBreaker's
    // old sliding window of (name, args) signatures keep blocking
    // calls that are now legitimately on-task. The window repopulates
    // naturally as this turn's tool calls flow through.
    if (!resumeFailedRequest) {
      this.repair.resetStorm();
      this._turnSelfCorrected = false;
      this._foldedThisTurn = false;
    }
    // Fresh controller for this turn: the prior step's signal has
    // already fired (or stayed clean); either way we don't want its
    // state to bleed into the new turn.
    //
    // Edge case — `loop.abort()` may have been called BEFORE step()
    // ran (race: caller fires abort during async setup, but step()
    // hadn't been awaited yet). Naively reassigning _turnAbort would
    // silently drop that abort. Forward the prior aborted state into
    // the fresh controller so the iter-0 check still bails out. This
    // is load-bearing for subagents: the parent's onParentAbort
    // listener calls childLoop.abort(), which can fire before
    // childLoop.step() has reached the `for await` line below.
    const carryAbort = this._turnAbort.signal.aborted;
    this._turnAbort = new AbortController();
    if (carryAbort) this._turnAbort.abort();
    const signal = this._turnAbort.signal;
    // Persist the user message before the first API round-trip so a
    // mid-stream abort or a session switch doesn't drop the prompt and
    // leave a new session orphaned without a .jsonl on disk (issue #943
    // — sidebar globs .jsonl files, so an unpersisted new session vanishes
    // when the user navigates away before the model responds). A failed
    // first round-trip still leaves the message in the log; the user can
    // /retry without re-typing.
    const turnStartLogIndex = this.log.totalLength;
    if (!resumeFailedRequest) {
      let userPersisted: boolean;
      try {
        userPersisted = this.appendAndPersist({
          role: "user",
          content: userInput,
          ...(opts.attachments?.length ? { attachments: opts.attachments } : {}),
          ...(opts.clientId ? { clientId: opts.clientId } : {}),
        });
      } catch (error) {
        this._turn--;
        opts.onUserPersistFailed?.(this._turn + 1);
        throw error;
      }
      try {
        if (userPersisted) opts.onUserPersisted?.(this._turn);
        else opts.onUserPersistFailed?.(this._turn);
      } catch {
        // A UI acknowledgement failure must not cancel the turn.
      }
      this.activeTurnUser = this.log.toFullHistory().at(-1) ?? null;
    }
    const toolSpecs = this.prefix.tools();
    const rateLimitState = { shown: false };

    // Turn-start fold: covers cases the post-response check can't see — terminal
    // prior turn (no tool_calls → no decideAfterUsage), session restore from
    // disk, huge user paste. Fires only above TURN_START_FOLD_THRESHOLD; the
    // post-response 75% trigger handles routine growth.
    {
      const turnStart = this.context.estimateTurnStart(
        this.buildMessages(false),
        this.prefix.toolSpecs,
        this.model,
      );
      if (turnStart.ratio > TURN_START_FOLD_THRESHOLD) {
        yield {
          turn: this._turn,
          role: "status",
          content: t("loop.turnStartFoldStatus"),
          activity: "compaction",
          activityState: "running",
        };
        const result = await this.context.fold(this.model, {
          requireTailBoundary: true,
        });
        if (result.folded) {
          this._foldedThisTurn = true;
          yield {
            turn: this._turn,
            role: "warning",
            content: t("loop.turnStartFolded", {
              estimate: turnStart.estimateTokens.toLocaleString(),
              ctxMax: turnStart.ctxMax.toLocaleString(),
              pct: Math.round(turnStart.ratio * 100),
              beforeMessages: result.beforeMessages,
              afterMessages: result.afterMessages,
            }),
            activity: "compaction",
            activityState: "complete",
          };
        } else {
          yield {
            turn: this._turn,
            role: "status",
            content: t("loop.compactionUnchanged"),
            activity: "compaction",
            activityState: "complete",
          };
        }
        const afterFold = this.context.estimateTurnStart(
          this.buildMessages(false),
          this.prefix.toolSpecs,
          this.model,
        );
        if (afterFold.ratio >= 1 && !signal.aborted) {
          const message =
            "The conversation still exceeds this model's context window. Compaction did not create enough room; use a larger-context model or reduce the input.";
          yield {
            turn: this._turn,
            role: "error",
            content: "",
            error: message,
            errorDetail: {
              name: "ContextWindowExceeded",
              message,
              retryable: false,
              recoverable: true,
            },
          };
          return;
        }
      }
    }

    for (let iter = 0; ; iter++) {
      if (signal.aborted) {
        // Reset in finally — the consumer (desktop runTurn) breaks the
        // for-await on its own aborter between our yields, which calls
        // generator.return() and skips post-yield straight-line code.
        // Without finally the reset is lost and carryAbort locks every
        // future step() at iter 0.
        try {
          const discardTurn = this._discardAbortRequested;
          const stoppedMsg = discardTurn
            ? "[aborted by user (Esc) — interrupted turn discarded. Ask again when ready.]"
            : "[aborted by user (Esc) — no summary produced. Ask again or /retry when ready; prior tool output is still in the log.]";
          if (discardTurn) {
            this.discardLogFrom(turnStartLogIndex);
          } else {
            this.appendAndPersist(buildSyntheticAssistantMessage(stoppedMsg, this.model));
          }
          yield {
            turn: this._turn,
            role: "assistant_final",
            content: stoppedMsg,
            forcedSummary: true,
          };
          yield { turn: this._turn, role: "done", content: stoppedMsg };
        } finally {
          this.resetAbortState();
        }
        this._steerQueue.length = 0;
        return;
      }
      // Bridge the silence between the PREVIOUS iter's tool result and
      // THIS iter's first streaming byte. R1 can spend 20-90s reasoning
      // about tool output before the first delta lands, and prior to
      // this hint the UI had nothing to render. Only emit on iter > 0
      // because iter 0's "thinking" phase is already covered by the
      // streaming row / StreamingAssistant's placeholder.
      //
      // Wording is explicit about the two things happening: the tool
      // result IS being uploaded (it's now part of the next prompt) and
      // the model IS thinking. Users were reading "thinking about the
      // tool result" as the model-only phase, but the wait also covers
      // the upload round-trip.
      if (iter > 0) {
        yield {
          turn: this._turn,
          role: "status",
          content: t("loop.toolUploadStatus"),
        };
      }
      let messages = this.buildMessages();

      if (this._steerQueue.length > 0) {
        const steer = this._steerQueue.shift()!;
        this._steerConsumed = this._steerQueue.length === 0;
        this.appendAndPersist({
          role: "user",
          content: formatSteerUserMessage(steer),
        });
        messages = this.buildMessages();
        yield {
          turn: this._turn,
          role: "steer",
          content: steer,
        };
      }

      if (iter > 0) {
        const pressure = this.context.estimateTurnStart(messages, toolSpecs, this.model);
        if (pressure.ratio >= TURN_START_FOLD_THRESHOLD) {
          yield {
            turn: this._turn,
            role: "status",
            content: t("loop.turnStartFoldStatus"),
            activity: "compaction",
            activityState: "running",
          };
          const folded = await this.context.fold(this.model, { requireTailBoundary: true, signal });
          if (folded.folded) this._foldedThisTurn = true;
          messages = this.buildMessages();
          yield {
            turn: this._turn,
            role: "status",
            content: folded.folded ? "Context compacted." : t("loop.compactionUnchanged"),
            activity: "compaction",
            activityState: "complete",
          };
        }
      }

      let assistantContent = "";
      let reasoningContent = "";
      let toolCalls: ToolCall[] = [];
      let usage: TurnStats["usage"] | null = null;
      let usageComplete = false;
      let finishReason: ChatFinishReason = "unknown";
      const modelRequestId = createModelRequestId();
      let contextRecoveryAttempted = false;
      let requestMaxTokens = this.getRequestBudget().maxTokens;

      for (;;) {
        try {
          if (this.stream) {
            const result = yield* streamModelResponse({
              client: this.client,
              model: this.model,
              messages,
              toolSpecs,
              signal,
              activeImageIds: [...this.activeImageIds],
              thinkingEnabled: this.thinkingEnabled,
              reasoningEffort: this.reasoningEffort,
              turn: this._turn,
              requestId: modelRequestId,
              maxTokens: requestMaxTokens,
              disableRetry: contextRecoveryAttempted,
            });
            assistantContent = result.assistantContent;
            reasoningContent = result.reasoningContent;
            toolCalls = result.toolCalls;
            usage = result.usage;
            usageComplete = result.usageComplete;
            finishReason = result.finishReason;
          } else {
            const callModel = this.model;
            const resp = await this.client.chat({
              model: callModel,
              maxTokens: requestMaxTokens,
              disableRetry: contextRecoveryAttempted,
              messages,
              tools: toolSpecs.length ? toolSpecs : undefined,
              signal,
              activeImageIds: [...this.activeImageIds],
              thinking: thinkingModeForModel(callModel, this.thinkingEnabled),
              reasoningEffort: this.thinkingEnabled ? this.reasoningEffort : undefined,
            });
            assistantContent = resp.content;
            reasoningContent = resp.reasoningContent ?? "";
            toolCalls = resp.toolCalls;
            usage = resp.usage;
            usageComplete = resp.usageComplete;
            finishReason = resp.finishReason;
          }
          break;
        } catch (requestError) {
          let err = requestError;
          // An aborted signal here is almost always our own doing —
          // either Esc, or App.tsx calling `loop.abort()` to switch to a
          // queued synthetic input (ShellConfirm "always allow", PlanConfirm
          // approve, etc.). The DeepSeek client's fetch path translates
          // the abort into a generic `AbortError("This operation was
          // aborted")`, which used to bubble up here and render as a
          // scary red "error" row even though nothing actually broke.
          // Treat it as a clean early-exit instead: the next turn (queued
          // synthetic OR user re-prompt) starts immediately and gets to
          // produce its own answer.
          if (signal.aborted) {
            // Reset in finally — same rationale as the iter-start handler:
            // if the consumer breaks the for-await before draining `done`,
            // generator.return() would skip a bare post-yield reset and
            // leave carryAbort locked on the next step().
            if (this._discardAbortRequested) this.discardLogFrom(turnStartLogIndex);
            try {
              yield { turn: this._turn, role: "done", content: "" };
            } finally {
              this.resetAbortState();
            }
            this._steerQueue.length = 0;
            return;
          }
          const contextError = isCompactionContextError(err);
          const progress = getStreamFailureState(err);
          const emitted = !!(
            progress?.sawContent ||
            progress?.sawReasoning ||
            progress?.sawToolDelta
          );
          if (contextError && !emitted && !contextRecoveryAttempted) {
            contextRecoveryAttempted = true;
            try {
              yield {
                turn: this._turn,
                role: "status",
                content: t("loop.turnStartFoldStatus"),
                activity: "compaction",
                activityState: "running",
              };
              const failedRequest = { model: this.model, messages, maxTokens: requestMaxTokens };
              const learned = providerContextBudget(err, failedRequest);
              if (learned)
                this.rememberContextLimit(
                  this.model,
                  learned.kind === "total"
                    ? { contextWindowTokens: learned.totalTokens }
                    : { inputTokenLimit: learned.promptTokens },
                );
              const before = await compactionRequestTokens(this.client, {
                ...failedRequest,
                tools: toolSpecs,
                signal,
              });
              const reducedOutput =
                learned?.kind === "total" && failedRequest.maxTokens !== requestMaxTokens;
              if (reducedOutput) requestMaxTokens = failedRequest.maxTokens;
              const folded = await this.context.fold(this.model, {
                requireTailBoundary: true,
                keepRecentTokens: 0,
                signal,
              });
              messages = this.buildMessages();
              const after = await compactionRequestTokens(this.client, {
                model: this.model,
                messages,
                tools: toolSpecs,
                signal,
              });
              yield {
                turn: this._turn,
                role: "status",
                content: folded.folded
                  ? "Context compacted; retrying the same request."
                  : t("loop.compactionUnchanged"),
                activity: "compaction",
                activityState: "complete",
              };
              if (
                !signal.aborted &&
                this._sessionEpoch === turnSessionEpoch &&
                this._turn === turnNumber &&
                (after < before || reducedOutput)
              )
                continue;
            } catch (recoveryError) {
              if (!signal.aborted) err = recoveryError;
            }
            if (signal.aborted) {
              if (this._discardAbortRequested) this.discardLogFrom(turnStartLogIndex);
              try {
                yield { turn: this._turn, role: "done", content: "" };
              } finally {
                this.resetAbortState();
              }
              this._steerQueue.length = 0;
              return;
            }
          }
          const upstreamHost = this.client.baseUrl;
          const dsHost = isDeepSeekHost(upstreamHost);
          const probe =
            is5xxError(err) && dsHost ? await probeDeepSeekReachable(this.client) : undefined;
          const cause = err instanceof Error ? err : new Error(String(err));
          const status = (cause as Error & { status?: number }).status;
          const retryable =
            !emitted &&
            (contextError || !is4xxError(cause) || status === 408 || status === 429) &&
            cause.name !== "AbortError";
          if (retryable && this._sessionEpoch === turnSessionEpoch && this._turn === turnNumber) {
            this._retryableModelFailure = {
              turn: turnNumber,
              sessionEpoch: turnSessionEpoch,
            };
          }
          const { code, phase } = errorMeta(cause);
          const safeCauseMessage = sanitizeProviderErrorText(cause.message, {
            knownSecrets: [this.client.apiKey],
            maxChars: 4096,
          });
          yield {
            turn: this._turn,
            role: "error",
            content: "",
            error: sanitizeProviderErrorText(
              formatLoopError(err as Error, probe, { upstreamHost }),
              {
                knownSecrets: [this.client.apiKey],
                maxChars: 4096,
              },
            ),
            errorDetail: {
              name: cause.name,
              message: safeCauseMessage,
              phase,
              code,
              retryable,
              recoverable: false,
            },
          };
          this._steerQueue.length = 0;
          return;
        }
      }

      let billableUsage = usage;
      toolCalls.forEach((call, index) => ensureToolCallIdentity(call, modelRequestId, index));
      let contextUsage = usage;
      let billableUsageComplete = usageComplete;
      let continuationAttempted = false;
      const continuationPlan = planPrefixContinuation({
        enabled:
          this.autoContinueDeepSeek &&
          this._sessionEpoch === turnSessionEpoch &&
          this._turn === turnNumber &&
          !signal.aborted,
        baseUrl: this.client.baseUrl,
        dialect: this.client.dialect === "deepseek" ? "deepseek" : "openai-compatible",
        model: this.model,
        finishReason,
        messages,
        assistantContent,
        reasoningContent,
        toolCalls,
        usage,
        budget: this.getRequestBudget(this.model, requestMaxTokens),
      });
      const firstCallCost = costUsd(this.model, usage ?? new Usage(), undefined, {
        providerId: this.client.providerId,
      });
      const continuationWithinBudget =
        this.budgetUsd === null || this.stats.totalCost + firstCallCost < this.budgetUsd;

      if (continuationPlan && continuationWithinBudget) {
        continuationAttempted = true;
        yield {
          turn: this._turn,
          role: "status",
          content: t("loop.prefixContinuationStatus"),
        };
        try {
          if (this.stream) {
            const continued = yield* streamModelResponse({
              client: this.client,
              model: this.model,
              messages: continuationPlan.messages,
              toolSpecs: [],
              signal,
              activeImageIds: [...this.activeImageIds],
              thinkingEnabled: this.thinkingEnabled,
              reasoningEffort: this.reasoningEffort,
              maxTokens: this.compactionMaxTokens(this.model, continuationPlan.maxTokens),
              betaPrefix: true,
              disableRetry: true,
              turn: this._turn,
              requestId: createModelRequestId(),
            });
            assistantContent += continued.assistantContent;
            reasoningContent += continued.reasoningContent;
            finishReason = continued.finishReason;
            billableUsage = addUsage(billableUsage, continued.usage);
            contextUsage = continued.usage ?? contextUsage;
            billableUsageComplete = billableUsageComplete && continued.usageComplete;
          } else {
            const continued = await this.client.chat({
              model: this.model,
              messages: continuationPlan.messages,
              signal,
              activeImageIds: [...this.activeImageIds],
              thinking: thinkingModeForModel(this.model, this.thinkingEnabled),
              reasoningEffort: this.thinkingEnabled ? this.reasoningEffort : undefined,
              maxTokens: this.compactionMaxTokens(this.model, continuationPlan.maxTokens),
              betaPrefix: true,
              disableRetry: true,
            });
            assistantContent += continued.content;
            reasoningContent += continued.reasoningContent ?? "";
            finishReason = continued.finishReason;
            billableUsage = addUsage(billableUsage, continued.usage);
            contextUsage = continued.usage;
            billableUsageComplete = billableUsageComplete && continued.usageComplete;
          }
        } catch (err) {
          if (signal.aborted) {
            if (this._discardAbortRequested) this.discardLogFrom(turnStartLogIndex);
            try {
              yield { turn: this._turn, role: "done", content: "" };
            } finally {
              this.resetAbortState();
            }
            this._steerQueue.length = 0;
            return;
          }
          billableUsageComplete = false;
          yield {
            turn: this._turn,
            role: "warning",
            severity: "high",
            content: t("loop.prefixContinuationFailed"),
          };
        }
      }

      if (this._sessionEpoch !== turnSessionEpoch || this._turn !== turnNumber) {
        this._steerQueue.length = 0;
        return;
      }

      // Attribute under the actual model used (escalated → pro, else
      // this.model) so cost/usage logs reflect reality.
      const turnStats = this.stats.record(this._turn, this.model, billableUsage ?? new Usage(), {
        usageComplete: billableUsageComplete,
        contextPromptTokens: contextUsage?.promptTokens ?? 0,
      });

      // Carry cumulative stats across app restarts.
      if (this.sessionStorage || this.sessionName) {
        try {
          const last =
            this.stats.turns.length > 0 ? this.stats.turns[this.stats.turns.length - 1] : null;
          this.patchMeta({
            ...this.stats.sessionUsage(),
            lastPromptTokens: contextUsage?.promptTokens ?? last?.usage.promptTokens,
          });
        } catch {
          // Best-effort; don't crash the turn loop on a write failure.
        }
      }

      this.scratch.reasoning = reasoningContent || null;

      const {
        calls: repairedCalls,
        report,
        droppedCalls,
      } = this.repair.process(
        toolCalls,
        reasoningContent || null,
        assistantContent || null,
        modelRequestId,
      );

      this.appendAndPersist(
        buildAssistantMessage(assistantContent, repairedCalls, this.model, reasoningContent),
      );

      yield {
        turn: this._turn,
        role: "assistant_final",
        content: assistantContent,
        reasoningContent: reasoningContent || undefined,
        stats: turnStats,
        repair: report,
        requestId: modelRequestId,
      };

      for (const { call, reason } of droppedCalls) {
        yield {
          turn: this._turn,
          role: "tool_call_drop",
          content: reason,
          toolName: call.function.name,
          ...toolCallEventFields(call),
          terminalState: "dropped",
        };
      }

      const allSuppressed =
        report.stormsBroken > 0 && repairedCalls.length === 0 && toolCalls.length > 0;

      // First all-suppressed storm: rewrite tail with the original tool_calls
      // (so the next prompt shows what was attempted), stub tool responses to
      // keep the API contract, and continue the iter — model gets one shot to
      // self-correct before the loud-warning path takes over.
      if (allSuppressed && !this._turnSelfCorrected) {
        this._turnSelfCorrected = true;
        this.replaceTailAssistantMessage(
          buildAssistantMessage(assistantContent, toolCalls, this.model, reasoningContent),
        );
        for (const call of toolCalls) {
          this.appendAndPersist({
            role: "tool",
            tool_call_id: call.id ?? "",
            name: call.function?.name ?? "",
            content:
              "[repeat-loop guard] this call was suppressed because it was identical to a previous call in this turn. Earlier results for it are above — try a meaningfully different approach, or stop and answer if you have enough.",
          });
        }
        yield {
          turn: this._turn,
          role: "warning",
          severity: "low",
          content: t("loop.repeatToolCallWarning"),
        };
        continue;
      }

      if (report.stormsBroken > 0) {
        const noteTail = report.notes.length ? ` — ${report.notes[report.notes.length - 1]}` : "";
        const phrase = allSuppressed
          ? t("loop.stormStuck")
          : t("loop.stormSuppressed", { count: report.stormsBroken });
        yield {
          turn: this._turn,
          role: "warning",
          severity: allSuppressed ? "high" : "low",
          content: `${phrase}${noteTail}`,
        };
      }

      if (repairedCalls.length === 0) {
        const finishWarning = finishReasonWarning(finishReason, continuationAttempted);
        if (finishWarning) {
          yield {
            turn: this._turn,
            role: "warning",
            severity: "high",
            content: finishWarning,
          };
        }
        if (this._steerQueue.length > 0) {
          continue;
        }
        if (allSuppressed) {
          yield* forceSummaryAfterGuard(this.summaryContext(), { reason: "stuck" });
          this._steerQueue.length = 0;
          return;
        }
        if (yield* this.handlePostUsageContextDecision(contextUsage)) {
          this._steerQueue.length = 0;
          return;
        }
        yield { turn: this._turn, role: "done", content: assistantContent };
        this._steerQueue.length = 0;
        return;
      }

      if (yield* this.handlePostUsageContextDecision(contextUsage, repairedCalls)) {
        this._steerQueue.length = 0;
        return;
      }

      yield* dispatchToolCallsChunked(repairedCalls, {
        turn: this._turn,
        signal,
        isParallelSafe: (name) => this.tools.isParallelSafe(name),
        inflightIdFor: (call) => this.inflightIdFor(call),
        inflightAdd: (id) => this._inflight.add(id),
        inflightDelete: (id) => this._inflight.delete(id),
        runOne: (call, sig) => this.runOneToolCall(call, sig),
        appendAndPersist: (m) => this.appendAndPersist(m),
        rateLimitState,
      });
    }
    // Unreachable — the for-loop above is unbounded. The model exits the
    // loop via return statements when it produces no more tool calls,
    // when the context guard fires, when an abort fires, or when a fatal
    // error escapes the inner try blocks.
  }

  private ensureSessionProviderBinding(): void {
    if ((!this.sessionName && !this.sessionStorage) || !this._providerBinding) return;
    const meta = this.loadMeta();
    const existing = meta.provider;
    if (
      existing &&
      (existing.endpointIdentity !== this._providerBinding.endpointIdentity ||
        existing.dialect !== this._providerBinding.dialect)
    ) {
      throw new Error(
        `This session is bound to ${existing.label} and cannot be sent to ${this._providerBinding.label}. Start a new conversation to use the new provider.`,
      );
    }
    if (!existing || existing.model !== this.model) {
      this.patchMeta({
        provider: { ...this._providerBinding, model: this.model },
      });
    }
  }

  private async *handlePostUsageContextDecision(
    usage: TurnStats["usage"] | null,
    pendingCalls: ToolCall[] = [],
  ): AsyncGenerator<LoopEvent, boolean, unknown> {
    // Context-management decision after each turn's response.
    // ContextManager owns the policy; loop renders the events.
    const decision = this.context.decideAfterUsage(usage, this.model, this._foldedThisTurn);
    if (decision.kind === "fold") {
      this._foldedThisTurn = true;
      const before = decision.promptTokens;
      const ctxMax = decision.ctxMax;
      const aggressiveTag = decision.aggressive ? t("loop.aggressiveTag") : "";
      yield {
        turn: this._turn,
        role: "status",
        content: t("loop.compactingHistoryStatus", { aggressiveTag }),
        activity: "compaction",
        activityState: "running",
      };
      const result = await this.compactHistory({ keepRecentTokens: decision.tailBudget });
      if (result.folded) {
        yield {
          turn: this._turn,
          role: "warning",
          content: t(
            decision.aggressive ? "loop.aggressivelyFoldedHistory" : "loop.foldedHistory",
            {
              before: before.toLocaleString(),
              ctxMax: ctxMax.toLocaleString(),
              pct: Math.round((before / ctxMax) * 100),
              beforeMessages: result.beforeMessages,
              afterMessages: result.afterMessages,
              summaryChars: result.summaryChars,
            },
          ),
          activity: "compaction",
          activityState: "complete",
        };
      } else {
        yield {
          turn: this._turn,
          role: "status",
          content: t("loop.compactionUnchanged"),
          activity: "compaction",
          activityState: "complete",
        };
      }
    }
    return false;
  }

  private summaryContext(): ForceSummaryContext {
    const epoch = this._sessionEpoch;
    const revision = this.log.revision;
    return {
      client: this.client,
      signal: this._turnAbort.signal,
      buildMessages: () => this.buildMessages(false),
      activeImageIds: [...this.activeImageIds],
      summaryTimeoutMs: this.historySummaryTimeoutMs,
      appendAndPersist: (m) =>
        this._sessionEpoch === epoch &&
        this.log.revision === revision &&
        this.context.commitForcedSummary(m, this._sessionName),
      recordStats: (model, usage) => this.stats.record(this._turn, model, usage),
      turn: this._turn,
      model: this.model,
    };
  }

  async run(userInput: string, onEvent?: (ev: LoopEvent) => void): Promise<string> {
    let final = "";
    for await (const ev of this.step(userInput)) {
      onEvent?.(ev);
      if (ev.role === "assistant_final") final = ev.content;
      if (ev.role === "done") break;
    }
    return final;
  }
}

function finishReasonWarning(
  reason: ChatFinishReason,
  continuationAttempted: boolean,
): string | null {
  if (reason === "length") {
    return t(
      continuationAttempted
        ? "loop.finishLengthAfterContinuationWarning"
        : "loop.finishLengthWarning",
    );
  }
  if (reason === "content_filter") return t("loop.finishContentFilterWarning");
  if (reason === "insufficient_system_resource") return t("loop.finishResourceWarning");
  if (reason === "unknown") return t("loop.finishUnknownWarning");
  return null;
}

function parsePositiveIntEnv(raw: string | undefined): number | undefined {
  if (!raw) return undefined;
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}
import { createHash } from "node:crypto";
