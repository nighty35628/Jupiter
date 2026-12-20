import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DeepSeekClient } from "../src/client.js";
import { writeConfig } from "../src/config.js";
import { appendDesktopAssistantFinalUsage } from "../src/desktop/usage-log.js";
import { CacheFirstLoop } from "../src/loop.js";
import { ImmutablePrefix } from "../src/memory/runtime.js";
import { loadSessionMeta } from "../src/memory/session.js";
import { aggregateUsage, readUsageLog } from "../src/telemetry/usage.js";
import { ToolRegistry } from "../src/tools.js";
import { DEEPSEEK_NATIVE_SEARCH_ENDPOINT, registerWebTools } from "../src/tools/web.js";

let home: string;
let tools: ToolRegistry;
const openLoops = new Set<CacheFirstLoop>();
const session = "native-search-usage";
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "jupiter-native-usage-"));
  vi.stubEnv("HOME", home);
  vi.stubEnv("USERPROFILE", home);
  vi.stubEnv("DEEPSEEK_API_KEY", "changed-after-tab-opened");
  vi.stubEnv("DEEPSEEK_SEARCH_API_KEY", "retired-search-key");
  const configPath = join(home, "config.json");
  writeConfig(
    { webSearchEngine: "deepseek-native", deepseekSearchApiKey: "old-config" },
    configPath,
  );
  tools = registerWebTools(new ToolRegistry(), { configPath });
});
afterEach(() => {
  for (const loop of openLoops) loop.dispose();
  openLoops.clear();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  rmSync(home, { recursive: true, force: true });
});

function createLoop(name: string, apiKey = "active-model", baseUrl = "https://api.deepseek.com") {
  const auth: string[] = [];
  const client = new DeepSeekClient({
    apiKey,
    baseUrl,
    fetch: async (_url, init) => {
      auth.push(new Headers(init?.headers).get("authorization") ?? "");
      const first = auth.length === 1;
      const call = {
        id: "search-1",
        type: "function",
        function: {
          name,
          arguments: JSON.stringify({
            query: "sample",
            ...(name === "web_research" ? { maxFetches: 0 } : {}),
          }),
        },
      };
      const n = auth.length;
      return Response.json({
        choices: [
          {
            index: 0,
            message: {
              role: "assistant",
              content: first ? "" : "final answer",
              tool_calls: first ? [call] : undefined,
            },
            finish_reason: first ? "tool_calls" : "stop",
          },
        ],
        usage: {
          prompt_tokens: 100 * n,
          prompt_cache_hit_tokens: 40 * n,
          prompt_cache_miss_tokens: 60 * n,
          completion_tokens: 10 * n,
          total_tokens: 110 * n,
        },
      });
    },
  });
  const loop = new CacheFirstLoop({
    client,
    tools,
    stream: false,
    session,
    model: "deepseek-flash",
    prefix: new ImmutablePrefix({ system: "search", toolSpecs: tools.specs() }),
  });
  openLoops.add(loop);
  return { loop, auth };
}

function stubSearch() {
  const network = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) =>
    Response.json({
      content: [
        {
          type: "web_search_tool_result",
          content: [{ type: "web_search_result", title: "Result", url: "https://example.org/" }],
        },
      ],
      usage: {
        input_tokens: 10,
        cache_read_input_tokens: 3,
        cache_creation_input_tokens: 2,
        output_tokens: 4,
      },
    }),
  );
  vi.stubGlobal("fetch", network);
  return network;
}

describe("Web Tools in the desktop model loop", () => {
  it.each(["web_search", "web_research"])(
    "bills %s exactly once to the running model account",
    async (name) => {
      const network = stubSearch();
      const { loop, auth } = createLoop(name);
      const roles: string[] = [];
      for await (const event of loop.step("lookup")) {
        roles.push(event.role);
        appendDesktopAssistantFinalUsage(event, session);
        if (event.role === "tool") {
          expect(event.content).toContain("Result");
          expect(loadSessionMeta(session)).toMatchObject({
            cacheHitTokens: 43,
            cacheMissTokens: 72,
            totalCompletionTokens: 14,
            lastPromptTokens: 100,
          });
        }
      }
      expect(roles).toContain("tool");
      expect(auth).toEqual(["Bearer active-model", "Bearer active-model"]);
      expect(network).toHaveBeenCalledTimes(1);
      const [url, init] = network.mock.calls[0]!;
      expect(url).toBe(DEEPSEEK_NATIVE_SEARCH_ENDPOINT);
      expect(new Headers(init?.headers).get("x-api-key")).toBe("active-model");
      const rows = readUsageLog().filter((row) => row.session === session);
      expect(rows).toHaveLength(3);
      expect(rows.filter((row) => row.kind === "auxiliary")).toMatchObject([
        {
          providerId: "deepseek-official",
          promptTokens: 15,
          completionTokens: 4,
          cacheHitTokens: 3,
          cacheMissTokens: 12,
          auxiliary: { provider: "deepseek-native" },
        },
      ]);
      expect(rows.every((row) => row.costUsd > 0)).toBe(true);
      expect(JSON.stringify(rows)).not.toContain("active-model");
      const totals = aggregateUsage(rows).buckets[0]!;
      expect(totals.promptTokens + totals.completionTokens).toBe(349);
      expect(loop.stats.sessionUsage()).toMatchObject({
        cacheHitTokens: 123,
        cacheMissTokens: 192,
        totalCompletionTokens: 34,
      });
      expect(loop.stats.totalCost).toBeCloseTo(totals.costUsd, 10);
      expect(loop.stats.totalInputCost + loop.stats.totalOutputCost).toBeCloseTo(
        totals.costUsd,
        10,
      );
      expect(loop.stats.summary().lastPromptTokens).toBe(200);
      expect(loop.stats.turns).toHaveLength(2);
      loop.dispose();
      openLoops.delete(loop);
      const resumed = createLoop(name, "new-model-key").loop;
      expect(resumed.stats.sessionUsage()).toEqual(loop.stats.sessionUsage());
    },
  );

  it("keeps search usage if execution stops before the final answer", async () => {
    stubSearch();
    const { loop, auth } = createLoop("web_search");
    for await (const event of loop.step("lookup")) {
      appendDesktopAssistantFinalUsage(event, session);
      if (event.role === "tool") break;
    }
    expect(auth).toHaveLength(1);
    loop.dispose();
    openLoops.delete(loop);
    expect(createLoop("web_search").loop.stats.sessionUsage()).toMatchObject({
      cacheHitTokens: 43,
      cacheMissTokens: 72,
      totalCompletionTokens: 14,
    });
  });

  it.each(["web_search", "web_research"])(
    "uses Bing without credentials for third-party %s",
    async (name) => {
      const network = vi.fn(
        async (_url: string, _init?: RequestInit) => new Response("<html></html>"),
      );
      vi.stubGlobal("fetch", network);
      const { loop } = createLoop(name, "gateway-only", "https://gateway.example/v1");
      await loop.run("lookup");
      expect(network).toHaveBeenCalled();
      for (const [url, init] of network.mock.calls) {
        expect(new URL(url).hostname).toMatch(/(^|\.)bing\.com$/);
        expect(new Headers(init?.headers).has("authorization")).toBe(false);
      }
      expect(readUsageLog().filter((row) => row.kind === "auxiliary")).toHaveLength(0);
    },
  );
});
