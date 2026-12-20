import type { Usage } from "../client.js";
import { loadContextTokens, loadPricingOverride } from "../config.js";
import { DEFAULT_CONTEXT_TOKENS } from "../context-budget.js";

export { DEFAULT_CONTEXT_TOKENS } from "../context-budget.js";

/** Current DeepSeek off-peak USD rates per 1M tokens. */
export const DEEPSEEK_PRICING: Record<
  string,
  { inputCacheHit: number; inputCacheMiss: number; output: number }
> = {
  "deepseek-flash": { inputCacheHit: 0.003, inputCacheMiss: 0.15, output: 0.6 },
  "deepseek-v4-flash": { inputCacheHit: 0.003, inputCacheMiss: 0.15, output: 0.6 },
  "deepseek-v4-flash-vision-exp": { inputCacheHit: 0.003, inputCacheMiss: 0.15, output: 0.6 },
  "deepseek-v4-pro": { inputCacheHit: 0.022, inputCacheMiss: 0.66, output: 1.98 },
  // Deprecated aliases remain mapped to Flash for legacy transcript replay only.
  "deepseek-chat": { inputCacheHit: 0.007, inputCacheMiss: 0.22, output: 0.66 },
  "deepseek-reasoner": { inputCacheHit: 0.007, inputCacheMiss: 0.22, output: 0.66 },
};

export const DEEPSEEK_PEAK_PRICING: typeof DEEPSEEK_PRICING = Object.fromEntries(
  Object.entries(DEEPSEEK_PRICING).map(([model, pricing]) => [
    model,
    {
      inputCacheHit: pricing.inputCacheHit * 2,
      inputCacheMiss: pricing.inputCacheMiss * 2,
      output: pricing.output * 2,
    },
  ]),
) as typeof DEEPSEEK_PRICING;

export type ModelPricing = (typeof DEEPSEEK_PRICING)[string];

export interface ProviderPricingContext {
  providerId?: string;
  now?: number;
}

export function isDeepSeekPeakTime(now = Date.now()): boolean {
  const date = new Date(now);
  const hour = date.getUTCHours();
  return (
    date.getUTCDay() > 0 &&
    date.getUTCDay() < 6 &&
    ((hour >= 1 && hour < 4) || (hour >= 6 && hour < 10))
  );
}

export function pricingFor(
  model: string,
  path?: string,
  context: ProviderPricingContext = {},
): ModelPricing | undefined {
  const official = !context.providerId || context.providerId === "deepseek-official";
  const defaults = official
    ? (isDeepSeekPeakTime(context.now) ? DEEPSEEK_PEAK_PRICING : DEEPSEEK_PRICING)[model]
    : undefined;
  const override = loadPricingOverride(path)[model];
  if (!override) return defaults;
  const pricing = { ...defaults, ...override };
  if (
    pricing.inputCacheHit === undefined ||
    pricing.inputCacheMiss === undefined ||
    pricing.output === undefined
  ) {
    return undefined;
  }
  return pricing as ModelPricing;
}

/** Reference Claude Sonnet 4.6 pricing (USD per 1M tokens). */
export const CLAUDE_SONNET_PRICING = { input: 3.0, output: 15.0 };

/** Legacy prompt-side caps, NOT total-window specifications. Use request budgeting for C - R - S. */
export const DEEPSEEK_CONTEXT_TOKENS: Record<string, number> = {
  "deepseek-flash": 1_000_000,
  "deepseek-v4-flash": 1_000_000,
  "deepseek-v4-flash-vision-exp": 1_000_000,
  "deepseek-v4-pro": 1_000_000,
  "deepseek-chat": 1_000_000,
  "deepseek-reasoner": 1_000_000,
};

/** Resolve the legacy input cap: user config -> compatibility table -> estimated fallback. */
const builtinContextCaps = new Map(Object.entries(DEEPSEEK_CONTEXT_TOKENS));

/** Only declared/extended caps constrain a provider; built-in names do not establish its capacity. */
export function declaredContextInputLimit(model: string, configPath?: string): number | undefined {
  const configured = loadContextTokens(configPath)[model];
  if (typeof configured === "number" && configured > 0) return configured;
  const extended = DEEPSEEK_CONTEXT_TOKENS[model];
  return extended !== builtinContextCaps.get(model) ? extended : undefined;
}

export function resolveContextTokens(model: string, configPath?: string): number {
  const userOverride = loadContextTokens(configPath)[model];
  if (userOverride && userOverride > 0) return userOverride;
  return DEEPSEEK_CONTEXT_TOKENS[model] ?? DEFAULT_CONTEXT_TOKENS;
}

/** Maximum turns retained in memory before old entries are rolled into carryover.
 *  Each TurnStats holds usage + cost + model — at N=200 this caps memory at ~50KB. */
export const MAX_TURNS = 200;

export function costUsd(
  model: string,
  usage: Usage,
  path?: string,
  context: ProviderPricingContext = {},
): number {
  const p = pricingFor(model, path, context);
  if (!p) return 0;
  return (
    (usage.promptCacheHitTokens * p.inputCacheHit +
      usage.promptCacheMissTokens * p.inputCacheMiss +
      usage.completionTokens * p.output) /
    1_000_000
  );
}

/** Input-side cost only (prompt, cache hit + miss). Used for the panel breakdown. */
export function inputCostUsd(
  model: string,
  usage: Usage,
  path?: string,
  context: ProviderPricingContext = {},
): number {
  const p = pricingFor(model, path, context);
  if (!p) return 0;
  return (
    (usage.promptCacheHitTokens * p.inputCacheHit +
      usage.promptCacheMissTokens * p.inputCacheMiss) /
    1_000_000
  );
}

/** Output-side cost only (completion tokens). Used for the panel breakdown. */
export function outputCostUsd(
  model: string,
  usage: Usage,
  path?: string,
  context: ProviderPricingContext = {},
): number {
  const p = pricingFor(model, path, context);
  if (!p) return 0;
  return (usage.completionTokens * p.output) / 1_000_000;
}

export function cacheSavingsUsd(
  model: string,
  hitTokens: number,
  path?: string,
  context: ProviderPricingContext = {},
): number {
  if (hitTokens <= 0) return 0;
  const p = pricingFor(model, path, context);
  if (!p) return 0;
  return (hitTokens * (p.inputCacheMiss - p.inputCacheHit)) / 1_000_000;
}

export function claudeEquivalentCost(usage: Usage): number {
  return (
    (usage.promptTokens * CLAUDE_SONNET_PRICING.input +
      usage.completionTokens * CLAUDE_SONNET_PRICING.output) /
    1_000_000
  );
}

export interface TurnStats {
  turn: number;
  model: string;
  usage: Usage;
  cost: number;
  cacheHitRatio: number;
  /** False means cost is only a known lower bound because a request ended without usage. */
  usageComplete?: boolean;
  /** Prompt tokens from the final request, distinct from aggregate billable prompt tokens. */
  contextPromptTokens?: number;
  providerId?: string;
  recordedAt?: number;
}

export interface SessionSummary {
  turns: number;
  totalCostUsd: number;
  totalInputCostUsd: number;
  /** Output-side (completion) cost aggregated across the session. */
  totalOutputCostUsd: number;
  /** @deprecated Claude reference; kept for benchmarks + replay compat, no longer surfaced in the TUI. */
  claudeEquivalentUsd: number;
  /** @deprecated. Same as claudeEquivalentUsd — synthetic ratio, not a real measurement. */
  savingsVsClaudePct: number;
  cacheHitRatio: number;
  /** Floor estimate for next call — actual cost = this + user delta + new tool outputs. */
  lastPromptTokens: number;
  lastTurnCostUsd: number;
}

export class SessionStats {
  readonly turns: TurnStats[] = [];
  /** Cost from prior runs of a resumed session, restored from session meta. */
  private _carryoverCost = 0;
  private externalInputCost = 0;
  private externalOutputCost = 0;
  /** Turn count from prior runs of a resumed session. */
  private _carryoverTurns = 0;
  private _carryoverCacheHit = 0;
  private _carryoverCacheMiss = 0;
  private _carryoverCompletion = 0;
  /** Last turn's promptTokens before exit — surfaced via summary() until the next live turn lands. */
  private _carryoverLastPromptTokens = 0;

  constructor(private readonly pricingContext: ProviderPricingContext = {}) {}

  /** Seed totals from a resumed session's persisted meta — only call once at construction. */
  seedCarryover(opts: {
    totalCostUsd?: number;
    turnCount?: number;
    cacheHitTokens?: number;
    cacheMissTokens?: number;
    totalCompletionTokens?: number;
    lastPromptTokens?: number;
  }): void {
    if (typeof opts.totalCostUsd === "number" && opts.totalCostUsd > 0) {
      this._carryoverCost = opts.totalCostUsd;
    }
    if (typeof opts.turnCount === "number" && opts.turnCount > 0) {
      this._carryoverTurns = opts.turnCount;
    }
    if (typeof opts.cacheHitTokens === "number" && opts.cacheHitTokens > 0) {
      this._carryoverCacheHit = opts.cacheHitTokens;
    }
    if (typeof opts.cacheMissTokens === "number" && opts.cacheMissTokens > 0) {
      this._carryoverCacheMiss = opts.cacheMissTokens;
    }
    if (typeof opts.totalCompletionTokens === "number" && opts.totalCompletionTokens > 0) {
      this._carryoverCompletion = opts.totalCompletionTokens;
    }
    if (typeof opts.lastPromptTokens === "number" && opts.lastPromptTokens > 0) {
      this._carryoverLastPromptTokens = opts.lastPromptTokens;
    }
  }

  /** Cumulative cache hit tokens across carryover + current turns. */
  get cumulativeCacheHitTokens(): number {
    let hit = this._carryoverCacheHit;
    for (const t of this.turns) hit += t.usage.promptCacheHitTokens;
    return hit;
  }

  /** Cumulative cache miss tokens across carryover + current turns. */
  get cumulativeCacheMissTokens(): number {
    let miss = this._carryoverCacheMiss;
    for (const t of this.turns) miss += t.usage.promptCacheMissTokens;
    return miss;
  }

  /** Cumulative completion (output) tokens across carryover + current turns. */
  get cumulativeCompletionTokens(): number {
    let comp = this._carryoverCompletion;
    for (const t of this.turns) comp += t.usage.completionTokens;
    return comp;
  }

  /** Authoritative session totals, including model calls inside tools. */
  sessionUsage() {
    return {
      totalCostUsd: this.totalCost,
      cacheHitTokens: this.cumulativeCacheHitTokens,
      cacheMissTokens: this.cumulativeCacheMissTokens,
      totalCompletionTokens: this.cumulativeCompletionTokens,
    };
  }

  reset(): void {
    this.turns.length = 0;
    this.externalInputCost = 0;
    this.externalOutputCost = 0;
    this._carryoverCost = 0;
    this._carryoverTurns = 0;
    this._carryoverCacheHit = 0;
    this._carryoverCacheMiss = 0;
    this._carryoverCompletion = 0;
    this._carryoverLastPromptTokens = 0;
  }

  record(
    turn: number,
    model: string,
    usage: Usage,
    meta: { usageComplete?: boolean; contextPromptTokens?: number } = {},
  ): TurnStats {
    const recordedAt = Date.now();
    const cost = costUsd(model, usage, undefined, {
      ...this.pricingContext,
      now: recordedAt,
    });
    const stats: TurnStats = {
      turn,
      model,
      usage,
      cost,
      cacheHitRatio: usage.cacheHitRatio,
      ...meta,
      providerId: this.pricingContext.providerId,
      recordedAt,
    };
    this.turns.push(stats);
    this.trimOldTurns();
    return stats;
  }

  /** Fold external usage (e.g. subagent child-loop) into session totals without creating a turn entry. (#2008) */
  recordExternal(model: string, usage: Usage, providerId?: string, costOverride?: number): void {
    const context = {
      ...this.pricingContext,
      ...(providerId ? { providerId } : {}),
      now: Date.now(),
    };
    if (costOverride === undefined) {
      this.externalInputCost += inputCostUsd(model, usage, undefined, context);
      this.externalOutputCost += outputCostUsd(model, usage, undefined, context);
    }
    this._carryoverCost += costOverride ?? costUsd(model, usage, undefined, context);
    this._carryoverCacheHit += usage.promptCacheHitTokens;
    this._carryoverCacheMiss += usage.promptCacheMissTokens;
    this._carryoverCompletion += usage.completionTokens;
  }

  /** Drop oldest turns beyond MAX_TURNS, folding their costs into carryover so
   *  session totals remain accurate even after trimming. */
  private trimOldTurns(): void {
    if (this.turns.length <= MAX_TURNS) return;
    const excess = this.turns.length - MAX_TURNS;
    const dropped = this.turns.splice(0, excess);
    for (const t of dropped) {
      this._carryoverCost += t.cost;
      this._carryoverCacheHit += t.usage.promptCacheHitTokens;
      this._carryoverCacheMiss += t.usage.promptCacheMissTokens;
      this._carryoverCompletion += t.usage.completionTokens;
    }
    this._carryoverTurns += excess;
  }

  get totalCost(): number {
    return this._carryoverCost + this.turns.reduce((sum, t) => sum + t.cost, 0);
  }

  get totalClaudeEquivalent(): number {
    return this.turns.reduce((sum, t) => sum + claudeEquivalentCost(t.usage), 0);
  }

  get savingsVsClaude(): number {
    const c = this.totalClaudeEquivalent;
    return c > 0 ? 1 - this.totalCost / c : 0;
  }

  get totalInputCost(): number {
    return this.turns.reduce(
      (sum, t) =>
        sum +
        inputCostUsd(t.model, t.usage, undefined, {
          providerId: t.providerId,
          now: t.recordedAt,
        }),
      this.externalInputCost,
    );
  }

  get totalOutputCost(): number {
    return this.turns.reduce(
      (sum, t) =>
        sum +
        outputCostUsd(t.model, t.usage, undefined, {
          providerId: t.providerId,
          now: t.recordedAt,
        }),
      this.externalOutputCost,
    );
  }

  get aggregateCacheHitRatio(): number {
    let hit = this._carryoverCacheHit;
    let miss = this._carryoverCacheMiss;
    for (const t of this.turns) {
      hit += t.usage.promptCacheHitTokens;
      miss += t.usage.promptCacheMissTokens;
    }
    const denom = hit + miss;
    return denom > 0 ? hit / denom : 0;
  }

  summary(): SessionSummary {
    const last = this.turns[this.turns.length - 1];
    return {
      turns: this.turns.length + this._carryoverTurns,
      totalCostUsd: round(this.totalCost, 6),
      totalInputCostUsd: round(this.totalInputCost, 6),
      totalOutputCostUsd: round(this.totalOutputCost, 6),
      claudeEquivalentUsd: round(this.totalClaudeEquivalent, 6),
      savingsVsClaudePct: round(this.savingsVsClaude * 100, 2),
      cacheHitRatio: round(this.aggregateCacheHitRatio, 4),
      lastPromptTokens:
        last?.contextPromptTokens ?? last?.usage.promptTokens ?? this._carryoverLastPromptTokens,
      lastTurnCostUsd: round(last?.cost ?? 0, 6),
    };
  }
}

function round(n: number, digits: number): number {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
}
