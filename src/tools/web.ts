/** web_search uses the configured backend; web_fetch sniffs HTML to text. */

import { createHash, randomUUID } from "node:crypto";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { parse as parseHtml } from "node-html-parser";
import {
  type DeepSeekNativeCredential,
  type ResolvedDeepSeekSearchCredential,
  type ResolvedEndpoint,
  type WebFetchEngine,
  type WebSearchEngine,
  loadBaiduApiKey,
  loadBraveApiKey,
  loadEndpoint,
  loadExaApiKey,
  loadMetasoApiKey,
  loadOllamaApiKey,
  loadPerplexityApiKey,
  loadTavilyApiKey,
  webFetchEngine as loadWebFetchEngine,
  webSearchEndpoint as loadWebSearchEndpoint,
  webSearchEngine as loadWebSearchEngine,
  readConfig,
  resolveDeepSeekNativeCredential,
  resolveDeepSeekSearchCredential,
} from "../config.js";
import { t } from "../i18n/index.js";
import type { AuxiliaryUsageReport, ServiceCallReport, ToolRegistry } from "../tools.js";
import { fetchDeepSeek, searchDeepSeek } from "./deepseek-service.js";
import { nativeSearchEndpoint } from "./native-search-context.js";
import { abortable, discardWebBody, readWebBody, withWebDeadline } from "./web-response.js";

/** Captured synchronously before any network await; never stored in logs or results. */
interface WebCallSnapshot {
  readonly engine: WebSearchEngine;
  readonly fetchEngine: WebFetchEngine;
  readonly endpoint: string;
  readonly nativeCredential?: DeepSeekNativeCredential;
  readonly credential: Readonly<ResolvedDeepSeekSearchCredential>;
  readonly ollamaApiKey?: string;
}

function snapshotWebCall(configPath?: string, fetchOverride?: WebFetchEngine): WebCallSnapshot {
  const model = nativeSearchEndpoint.getStore() ?? loadEndpoint(configPath);
  const engine = loadWebSearchEngine(configPath, model);
  const mode = fetchOverride ?? loadWebFetchEngine(configPath);
  // Only legacy Fetch follows an old Ollama preference. Search always uses the model endpoint.
  const fetchEngine =
    mode === "legacy" && readConfig(configPath).webSearchEngine === "ollama" ? "ollama" : mode;
  return Object.freeze({
    engine,
    fetchEngine,
    endpoint: loadWebSearchEndpoint(configPath),
    nativeCredential:
      engine === "deepseek-native" ? resolveDeepSeekNativeCredential(configPath, model) : undefined,
    credential:
      engine === "deepseek" || fetchEngine === "deepseek"
        ? Object.freeze(resolveDeepSeekSearchCredential(configPath))
        : { state: "unavailable" as const },
    ollamaApiKey: loadOllamaApiKey(configPath),
  });
}

export interface SearchResult {
  title: string;
  url: string;
  snippet: string;
  /** AI-generated answer text — set by AI-native engines (Perplexity, Exa); undefined for traditional engines. */
  answer?: string;
}

export interface PageContent {
  url: string;
  title?: string;
  text: string;
  /** True when the extracted text was clipped to fit the cap. */
  truncated: boolean;
}

export interface WebFetchOptions {
  engine?: WebFetchEngine;
  snapshot?: WebCallSnapshot;
  onServiceCall?: (report: ServiceCallReport) => void;
  /** Max bytes of extracted text. Defaults to 32_000 to match tool-result cap. */
  maxChars?: number;
  /** Timeout in ms. Defaults to 15_000. */
  timeoutMs?: number;
  /** Config path for provider-specific keys. Defaults to ~/.jupiter/config.json. */
  configPath?: string;
  signal?: AbortSignal;
}

export interface WebSearchOptions {
  snapshot?: WebCallSnapshot;
  timeoutMs?: number;
  onServiceCall?: (report: ServiceCallReport) => void;
  topK?: number;
  signal?: AbortSignal;
  /** Config path for provider-specific keys. Defaults to ~/.jupiter/config.json. */
  configPath?: string;
  /** Backend engine. DeepSeek Web Tools are used when the setting is unset. */
  engine?: WebSearchEngine;
  /** Base URL for SearXNG. Default http://localhost:8080. */
  endpoint?: string;
  /** Receives billable usage from search engines that issue an auxiliary model call. */
  onAuxiliaryUsage?: (report: AuxiliaryUsageReport) => void;
}

const DEFAULT_FETCH_MAX_CHARS = 32_000;
const DEFAULT_FETCH_TIMEOUT_MS = 15_000;
const DEFAULT_TOPK = 5;
/** Bytes cap applied before `resp.text()` — char cap can't fire until the body is fully buffered. */
const FETCH_MAX_BYTES = 10 * 1024 * 1024;
// Real-browser UA. Most search backends gate obvious scraper UAs; a stock
// Chrome string clears the fast-path block.
const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
// cn.bing.com over www.bing.com — CN endpoint returns raw URLs in the
// HTML; the international endpoint wraps them in `bing.com/ck/a?u=a1<base64>`
// click-tracking redirects we'd have to decode per result.
const BING_ENDPOINT = "https://cn.bing.com/search";
const BING_INTL_ENDPOINT = "https://www.bing.com/search";
const METASO_ENDPOINT = "https://metaso.cn/api/v1";
const BAIDU_AI_SEARCH_ENDPOINT = "https://qianfan.baidubce.com/v2/ai_search/web_search";
const TAVILY_ENDPOINT = "https://api.tavily.com/search";
const PERPLEXITY_ENDPOINT = "https://api.perplexity.ai/chat/completions";
const EXA_ENDPOINT = "https://api.exa.ai/answer";
const BRAVE_ENDPOINT = "https://api.search.brave.com/res/v1/web/search";
const OLLAMA_WEB_SEARCH_ENDPOINT = "https://ollama.com/api/web_search";
const OLLAMA_WEB_FETCH_ENDPOINT = "https://ollama.com/api/web_fetch";
export const DEEPSEEK_NATIVE_SEARCH_ENDPOINT = "https://api.deepseek.com/anthropic/v1/messages";
export const DEEPSEEK_NATIVE_SEARCH_MODEL = "deepseek-flash";
export const DEEPSEEK_NATIVE_SEARCH_MAX_TOKENS = 2048;
const DEEPSEEK_NATIVE_SEARCH_TIMEOUT_MS = 120_000;
const FETCH_MAX_REDIRECTS = 5;

/** Pick a status-specific webErrors key so the model gets an actionable hint, not a bare status. */
function searchStatusError(status: number): string {
  if (status === 429) return t("webErrors.rateLimit429");
  if (status === 403) return t("webErrors.forbidden403");
  if (status >= 500 && status <= 599) return t("webErrors.serverError5xx", { status });
  return t("webErrors.status", { status });
}

function fetchStatusError(status: number, url: string): string {
  if (status === 429) return t("webErrors.fetchRateLimit429", { url });
  if (status === 403) return t("webErrors.fetchForbidden403", { url });
  if (status >= 500 && status <= 599) return t("webErrors.fetchServerError5xx", { status, url });
  return t("webErrors.fetchStatus", { status, url });
}

function parseIpv4(address: string): number | null {
  const parts = address.split(".");
  if (parts.length !== 4) return null;
  let out = 0;
  for (const part of parts) {
    if (!/^\d+$/.test(part)) return null;
    const n = Number(part);
    if (!Number.isInteger(n) || n < 0 || n > 255) return null;
    out = (out << 8) + n;
  }
  return out >>> 0;
}

function ipv4InRange(value: number, base: string, bits: number): boolean {
  const parsed = parseIpv4(base);
  if (parsed === null) return false;
  const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
  return (value & mask) === (parsed & mask);
}

function isPrivateIpv4(address: string): boolean {
  const value = parseIpv4(address);
  if (value === null) return false;
  return (
    ipv4InRange(value, "0.0.0.0", 8) ||
    ipv4InRange(value, "10.0.0.0", 8) ||
    ipv4InRange(value, "100.64.0.0", 10) ||
    ipv4InRange(value, "127.0.0.0", 8) ||
    ipv4InRange(value, "169.254.0.0", 16) ||
    ipv4InRange(value, "172.16.0.0", 12) ||
    ipv4InRange(value, "192.0.0.0", 24) ||
    ipv4InRange(value, "192.0.2.0", 24) ||
    ipv4InRange(value, "192.168.0.0", 16) ||
    ipv4InRange(value, "198.18.0.0", 15) ||
    ipv4InRange(value, "198.51.100.0", 24) ||
    ipv4InRange(value, "203.0.113.0", 24) ||
    ipv4InRange(value, "224.0.0.0", 4) ||
    ipv4InRange(value, "240.0.0.0", 4)
  );
}

function normalizeIpv6(address: string): string {
  return address.toLowerCase().replace(/(^|:)0+([0-9a-f])/g, "$1$2");
}

function isPrivateIpv6(address: string): boolean {
  const normalized = normalizeIpv6(address);
  const mapped = /^::ffff:(?:0+:)?(\d+\.\d+\.\d+\.\d+)$/i.exec(normalized);
  if (mapped) return isPrivateIpv4(mapped[1]!);
  const mappedHex = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(normalized);
  if (mappedHex) {
    const high = Number.parseInt(mappedHex[1]!, 16);
    const low = Number.parseInt(mappedHex[2]!, 16);
    return isPrivateIpv4(`${high >>> 8}.${high & 255}.${low >>> 8}.${low & 255}`);
  }
  return (
    normalized === "::" ||
    normalized === "::1" ||
    normalized.startsWith("fc") ||
    normalized.startsWith("fd") ||
    normalized.startsWith("fe8") ||
    normalized.startsWith("fe9") ||
    normalized.startsWith("fea") ||
    normalized.startsWith("feb") ||
    normalized.startsWith("ff")
  );
}

function isInternalAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return isPrivateIpv4(address);
  if (family === 6) return isPrivateIpv6(address);
  return false;
}

async function assertPublicHttpUrl(rawUrl: string): Promise<URL> {
  const url = new URL(rawUrl);
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error(`web_fetch refuses non-HTTP URL: ${url.protocol}`);
  }

  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local")) {
    throw new Error(`web_fetch refuses internal or reserved host: ${host}`);
  }
  const literal = isIP(host);
  if (literal) {
    if (isInternalAddress(host)) {
      throw new Error(`web_fetch refuses internal or reserved host: ${host}`);
    }
    return url;
  }

  // Primary: system DNS
  const sysAddrs = (await lookup(host, { all: true, verbatim: true })).map((e) => e.address);

  if (sysAddrs.length === 0) {
    throw new Error(`web_fetch refuses internal or reserved host: ${host}`);
  }

  if (sysAddrs.some(isInternalAddress)) {
    throw new Error(`web_fetch refuses internal or reserved host: ${host}`);
  }

  return url;
}

function redirectLocation(resp: Response, currentUrl: string): string | null {
  if (resp.status < 300 || resp.status > 399) return null;
  const location = resp.headers.get("location");
  if (!location) return null;
  return new URL(location, currentUrl).toString();
}

/** Distinguishes "truly 0 results" from "layout changed / blocked" so callers can tell. */
export async function webSearch(
  query: string,
  opts: WebSearchOptions = {},
): Promise<SearchResult[]> {
  if (opts.engine === "deepseek") {
    return searchDeepSeek(query, clampInt(opts.topK, 1, 50, DEFAULT_TOPK), {
      credential: opts.snapshot?.credential ?? resolveDeepSeekSearchCredential(opts.configPath),
      signal: opts.signal,
      timeoutMs: opts.timeoutMs,
      onServiceCall: opts.onServiceCall,
    });
  }
  if (opts.engine === "deepseek-native") {
    return searchDeepSeekNative(query, opts);
  }
  if (opts.engine === "metaso") {
    return searchMetaso(query, opts);
  }
  if (opts.engine === "baidu") {
    return searchBaidu(query, opts);
  }
  if (opts.engine === "searxng") {
    return searchSearxng(query, opts);
  }
  if (opts.engine === "tavily") {
    return searchTavily(query, opts);
  }
  if (opts.engine === "perplexity") {
    return searchPerplexity(query, opts);
  }
  if (opts.engine === "exa") {
    return searchExa(query, opts);
  }
  if (opts.engine === "ollama") {
    return searchOllama(query, opts);
  }
  if (opts.engine === "brave") {
    return searchBrave(query, opts);
  }
  if (opts.engine === "bing-intl") {
    return searchBing(query, opts, BING_INTL_ENDPOINT);
  }
  return searchBing(query, opts);
}

interface DeepSeekCitation {
  url?: unknown;
  cited_text?: unknown;
}

interface DeepSeekNativeContentBlock {
  type?: unknown;
  content?: unknown;
  citations?: unknown;
}

interface DeepSeekNativeResponse {
  content?: unknown;
  usage?: {
    input_tokens?: unknown;
    output_tokens?: unknown;
    cache_read_input_tokens?: unknown;
    cache_creation_input_tokens?: unknown;
  };
}

export type DeepSeekNativeRuntimeCredentialStatus =
  | {
      state: DeepSeekNativeCredential["state"];
      keySource?: "main";
    }
  | {
      state: "last_request_failed";
      keySource: "main";
      message: string;
    };

interface DeepSeekNativeFailure {
  keySource: "main";
  keyFingerprint: string;
  message: string;
}

const deepSeekNativeFailures = new Map<string, DeepSeekNativeFailure>();

function deepSeekNativeScope(configPath?: string): string {
  return configPath ?? "<default>";
}

function keyFingerprint(apiKey: string): string {
  return createHash("sha256").update(apiKey).digest("hex").slice(0, 16);
}

function recordDeepSeekNativeFailure(
  configPath: string | undefined,
  keySource: "main",
  apiKey: string,
  message: string,
): void {
  deepSeekNativeFailures.set(deepSeekNativeScope(configPath), {
    keySource,
    keyFingerprint: keyFingerprint(apiKey),
    message,
  });
}

export function deepSeekNativeCredentialStatus(
  configPath?: string,
  model?: ResolvedEndpoint,
): DeepSeekNativeRuntimeCredentialStatus {
  const credential = resolveDeepSeekNativeCredential(configPath, model);
  const failure = deepSeekNativeFailures.get(deepSeekNativeScope(configPath));
  if (
    failure &&
    credential.apiKey &&
    credential.source === failure.keySource &&
    keyFingerprint(credential.apiKey) === failure.keyFingerprint
  ) {
    return {
      state: "last_request_failed",
      keySource: failure.keySource,
      message: failure.message,
    };
  }
  return { state: credential.state, keySource: credential.source };
}

function numericUsage(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : 0;
}

function parseDeepSeekNativeResults(payload: DeepSeekNativeResponse, topK: number): SearchResult[] {
  if (!Array.isArray(payload.content)) {
    throw new Error("DeepSeek native search returned an invalid content payload");
  }
  const blocks = payload.content as DeepSeekNativeContentBlock[];
  const resultBlocks = blocks.filter((block) => block?.type === "web_search_tool_result");
  if (resultBlocks.length === 0) {
    throw new Error(
      "DeepSeek native search returned no web_search_tool_result blocks; native search may not have run",
    );
  }

  const snippets = new Map<string, string>();
  for (const block of blocks) {
    if (block?.type !== "text" || !Array.isArray(block.citations)) continue;
    for (const citation of block.citations as DeepSeekCitation[]) {
      if (
        typeof citation?.url === "string" &&
        typeof citation.cited_text === "string" &&
        citation.url.length > 0 &&
        citation.cited_text.length > 0 &&
        !snippets.has(citation.url)
      ) {
        snippets.set(citation.url, citation.cited_text);
      }
    }
  }

  const seen = new Set<string>();
  const results: SearchResult[] = [];
  for (const block of resultBlocks) {
    if (!Array.isArray(block.content)) {
      throw new Error("DeepSeek native search returned a malformed web_search_tool_result block");
    }
    for (const item of block.content as Array<Record<string, unknown>>) {
      if (item?.type !== "web_search_result") {
        if (typeof item?.type === "string" && item.type.includes("error")) {
          throw new Error("DeepSeek native search returned a tool result error");
        }
        continue;
      }
      if (typeof item.url !== "string" || seen.has(item.url)) continue;
      let parsed: URL;
      try {
        parsed = new URL(item.url);
      } catch {
        continue;
      }
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") continue;
      seen.add(item.url);
      results.push({
        title: typeof item.title === "string" && item.title ? item.title : item.url,
        url: item.url,
        snippet: snippets.get(item.url) ?? "",
      });
      if (results.length >= topK) return results;
    }
  }
  return results;
}

async function searchDeepSeekNative(
  query: string,
  opts: WebSearchOptions = {},
): Promise<SearchResult[]> {
  const topK = Math.max(1, Math.min(10, opts.topK ?? DEFAULT_TOPK));
  const credential =
    opts.snapshot?.nativeCredential ??
    resolveDeepSeekNativeCredential(opts.configPath, nativeSearchEndpoint.getStore());
  if (credential.state === "unsupported_endpoint") {
    throw new Error("DeepSeek Web Tools requires the official DeepSeek model endpoint.");
  }
  if (!credential.apiKey) {
    throw new Error("Connect the main DeepSeek model in model settings to use Web Tools.");
  }
  if (opts.signal?.aborted) {
    recordDeepSeekNativeFailure(
      opts.configPath,
      credential.source,
      credential.apiKey,
      "DeepSeek native search was cancelled",
    );
    throw new Error("DeepSeek native search was cancelled");
  }

  const requestId = randomUUID();
  const body = {
    model: DEEPSEEK_NATIVE_SEARCH_MODEL,
    max_tokens: DEEPSEEK_NATIVE_SEARCH_MAX_TOKENS,
    messages: [
      {
        role: "user",
        content: [{ type: "text", text: `Perform a web search for the query: ${query}` }],
      },
    ],
    tools: [
      {
        type: "deepseek_web_search",
        name: "deepseek_web_search",
      },
    ],
  } as const;
  const timeoutSignal = AbortSignal.timeout(DEEPSEEK_NATIVE_SEARCH_TIMEOUT_MS);
  const signal = opts.signal ? AbortSignal.any([opts.signal, timeoutSignal]) : timeoutSignal;

  try {
    const response = await fetch(DEEPSEEK_NATIVE_SEARCH_ENDPOINT, {
      method: "POST",
      redirect: "error",
      headers: {
        "x-api-key": credential.apiKey,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify(body),
      signal,
    });
    if (!response.ok) {
      if (response.status === 401) {
        throw new Error(
          "DeepSeek Web Tools (401) rejected the main model API key. Check model settings and any DEEPSEEK_API_KEY override. No separate search key is required.",
        );
      }
      if (response.status === 403) {
        throw new Error(
          "DeepSeek Web Tools (403) denied access. Check the main model account permissions.",
        );
      }
      if (response.status === 402) {
        throw new Error("DeepSeek Web Tools failed (402). Check the main model account balance.");
      }
      if (response.status === 429) {
        throw new Error("DeepSeek native search rate limit exceeded");
      }
      if (response.status >= 500) {
        throw new Error(`DeepSeek native search service error (${response.status})`);
      }
      throw new Error(`DeepSeek native search failed (${response.status})`);
    }

    let payload: DeepSeekNativeResponse;
    try {
      payload = (await response.json()) as DeepSeekNativeResponse;
    } catch (err) {
      throw new Error(
        `DeepSeek native search returned malformed JSON: ${err instanceof Error ? err.message : String(err)}`,
      );
    }

    if (payload.usage && opts.onAuxiliaryUsage) {
      const input = numericUsage(payload.usage.input_tokens);
      const output = numericUsage(payload.usage.output_tokens);
      const cacheHit = numericUsage(payload.usage.cache_read_input_tokens);
      const cacheCreation = numericUsage(payload.usage.cache_creation_input_tokens);
      opts.onAuxiliaryUsage({
        provider: "deepseek-native",
        operation: "web_search",
        requestId,
        model: DEEPSEEK_NATIVE_SEARCH_MODEL,
        promptTokens: input + cacheHit + cacheCreation,
        completionTokens: output,
        cacheHitTokens: cacheHit,
        cacheMissTokens: input + cacheCreation,
      });
    }

    const results = parseDeepSeekNativeResults(payload, topK);
    deepSeekNativeFailures.delete(deepSeekNativeScope(opts.configPath));
    return results;
  } catch (err) {
    const message = signal.aborted
      ? opts.signal?.aborted
        ? "DeepSeek native search was cancelled"
        : "DeepSeek native search timed out"
      : err instanceof Error
        ? err.message
        : String(err);
    recordDeepSeekNativeFailure(opts.configPath, credential.source, credential.apiKey, message);
    throw new Error(message);
  }
}

async function searchBing(
  query: string,
  opts: WebSearchOptions = {},
  endpoint = BING_ENDPOINT,
): Promise<SearchResult[]> {
  const topK = Math.max(1, Math.min(10, opts.topK ?? DEFAULT_TOPK));
  const resp = await fetch(`${endpoint}?q=${encodeURIComponent(query)}`, {
    headers: {
      "User-Agent": USER_AGENT,
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9",
      "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
    },
    signal: opts.signal,
    redirect: "follow",
  });
  if (!resp.ok) throw new Error(searchStatusError(resp.status));
  const html = await resp.text();
  const results = parseBingResults(html).slice(0, topK);
  if (results.length === 0) {
    if (/no results found|did not match any documents/i.test(html)) return [];
    if (/captcha|verify you are human|access denied|forbidden/i.test(html)) {
      throw new Error(t("webErrors.bingBlocked"));
    }
    throw new Error(
      t("webErrors.bingNoResults", {
        chars: html.length,
        preview: html.slice(0, 120).replace(/\s+/g, " "),
      }),
    );
  }
  return results;
}

/** Parse + validate a SearXNG endpoint. Returns origin (protocol + host). */
function normalizeSearxngEndpoint(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw.includes("://") ? raw : `http://${raw}`);
  } catch {
    throw new Error(t("webErrors.invalidEndpoint", { endpoint: raw }));
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error(t("webErrors.endpointMustBeHttp", { protocol: url.protocol }));
  }
  return url.origin;
}

async function searchSearxng(query: string, opts: WebSearchOptions = {}): Promise<SearchResult[]> {
  const topK = Math.max(1, Math.min(10, opts.topK ?? DEFAULT_TOPK));
  const baseUrl = normalizeSearxngEndpoint(opts.endpoint ?? "http://localhost:8080");

  // JSON API is often blocked by SearXNG's default limiter; HTML always works.
  const url = `${baseUrl}/search?format=html&q=${encodeURIComponent(query)}`;
  let resp: Response;
  try {
    resp = await fetch(url, {
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "text/html",
      },
      signal: opts.signal,
    });
  } catch (err) {
    if (err instanceof TypeError && (err as Error).message.includes("fetch")) {
      throw new Error(
        t("webErrors.cannotReach", { endpoint: opts.endpoint ?? "http://localhost:8080" }),
      );
    }
    throw err;
  }
  if (!resp.ok) throw new Error(searchStatusError(resp.status));
  const html = await resp.text();
  const results = parseSearxngHtmlResults(html).slice(0, topK);
  if (results.length === 0) {
    if (/no results found|did not match any documents/i.test(html)) return [];
    throw new Error(t("webErrors.searxngNoResults", { chars: html.length }));
  }
  return results;
}

interface MetasoWebpage {
  title: string;
  link: string;
  snippet?: string;
  summary?: string;
  score?: string;
  position?: number;
  date?: string;
}

interface MetasoSearchResponse {
  credits?: number;
  total?: number;
  webpages?: MetasoWebpage[];
  code?: number;
  message?: string;
}

async function searchMetaso(query: string, opts: WebSearchOptions = {}): Promise<SearchResult[]> {
  const topK = Math.max(1, Math.min(100, opts.topK ?? DEFAULT_TOPK));
  const apiKey = loadMetasoApiKey(opts.configPath);
  if (!apiKey) throw new Error(t("webErrors.metasoMissingKey"));

  let resp: Response;
  try {
    resp = await fetch(`${METASO_ENDPOINT}/search`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        q: query,
        scope: "webpage",
        size: topK,
      }),
      signal: opts.signal,
      redirect: "error",
    });
  } catch (err) {
    if (err instanceof TypeError && (err as Error).message.includes("fetch")) {
      throw new Error(t("webErrors.cannotReach", { endpoint: METASO_ENDPOINT }));
    }
    throw err;
  }

  const raw = await resp.text();
  let data: MetasoSearchResponse;
  try {
    data = JSON.parse(raw) as MetasoSearchResponse;
  } catch {
    throw new Error(t("webErrors.metasoParseError", { status: resp.status }));
  }

  if (!resp.ok) {
    if (resp.status === 401 || resp.status === 403) {
      throw new Error(t("webErrors.metasoUnauthorized"));
    }
    if (resp.status === 429) {
      throw new Error(t("webErrors.metasoRateLimit"));
    }
    throw new Error(t("webErrors.metasoServerError", { status: resp.status }));
  }

  if (data.code === 3003) {
    throw new Error(t("webErrors.metasoDailyLimit"));
  }
  if (data.code === 2005) {
    throw new Error(t("webErrors.metasoUnauthorized"));
  }
  if (data.code && data.code !== 0) {
    throw new Error(
      t("webErrors.metasoApiError", { code: data.code, message: data.message ?? "" }),
    );
  }

  const webpages = data.webpages ?? [];
  if (webpages.length === 0) {
    return [];
  }

  return webpages.slice(0, topK).map((wp) => ({
    title: wp.title,
    url: wp.link,
    snippet: wp.snippet ?? wp.summary ?? "",
  }));
}

interface BaiduReference {
  title?: string;
  url?: string;
  content?: string;
  snippet?: string;
}

interface BaiduSearchResponse {
  references?: BaiduReference[];
}

async function searchBaidu(query: string, opts: WebSearchOptions = {}): Promise<SearchResult[]> {
  const topK = Math.max(1, Math.min(10, opts.topK ?? DEFAULT_TOPK));
  const apiKey = loadBaiduApiKey(opts.configPath);
  if (!apiKey) throw new Error(t("webErrors.baiduMissingKey"));

  let resp: Response;
  try {
    resp = await fetch(BAIDU_AI_SEARCH_ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        messages: [{ role: "user", content: query }],
      }),
      signal: opts.signal,
      redirect: "error",
    });
  } catch (err) {
    if (err instanceof TypeError && (err as Error).message.includes("fetch")) {
      throw new Error(t("webErrors.cannotReach", { endpoint: BAIDU_AI_SEARCH_ENDPOINT }));
    }
    throw err;
  }

  const raw = await resp.text();
  let data: BaiduSearchResponse;
  try {
    data = raw ? (JSON.parse(raw) as BaiduSearchResponse) : {};
  } catch {
    throw new Error(t("webErrors.baiduParseError", { status: resp.status }));
  }

  if (!resp.ok) {
    if (resp.status === 401 || resp.status === 403) {
      throw new Error(t("webErrors.baiduUnauthorized"));
    }
    if (resp.status === 429) throw new Error(t("webErrors.baiduRateLimit"));
    throw new Error(t("webErrors.baiduServerError", { status: resp.status }));
  }

  return (data.references ?? [])
    .filter((r) => typeof r.title === "string" && typeof r.url === "string")
    .slice(0, topK)
    .map((r) => ({
      title: r.title!,
      url: r.url!,
      snippet: r.content ?? r.snippet ?? "",
    }));
}

interface TavilyResultItem {
  title: string;
  url: string;
  content?: string;
  score?: number;
}

interface TavilySearchResponse {
  results?: TavilyResultItem[];
  // Tavily error responses use { detail: { error: "..." } } shape.
  detail?: { error?: string } | string;
}

async function searchTavily(query: string, opts: WebSearchOptions = {}): Promise<SearchResult[]> {
  const topK = Math.max(1, Math.min(20, opts.topK ?? DEFAULT_TOPK));
  const apiKey = loadTavilyApiKey();
  if (!apiKey) throw new Error(t("webErrors.tavilyMissingKey"));

  let resp: Response;
  try {
    resp = await fetch(TAVILY_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        api_key: apiKey,
        query,
        search_depth: "basic",
        max_results: topK,
        include_answer: false,
        include_raw_content: false,
        include_images: false,
      }),
      signal: opts.signal,
      redirect: "error",
    });
  } catch (err) {
    if (err instanceof TypeError && (err as Error).message.includes("fetch")) {
      throw new Error(t("webErrors.cannotReach", { endpoint: TAVILY_ENDPOINT }));
    }
    throw err;
  }

  if (!resp.ok) {
    if (resp.status === 401 || resp.status === 403) {
      throw new Error(t("webErrors.tavilyUnauthorized"));
    }
    if (resp.status === 429) throw new Error(t("webErrors.tavilyRateLimit"));
    throw new Error(t("webErrors.tavilyServerError", { status: resp.status }));
  }

  let data: TavilySearchResponse;
  try {
    data = (await resp.json()) as TavilySearchResponse;
  } catch {
    throw new Error(t("webErrors.tavilyParseError", { status: resp.status }));
  }

  const results = data.results ?? [];
  return results.slice(0, topK).map((r) => ({
    title: r.title,
    url: r.url,
    snippet: r.content ?? "",
  }));
}

interface PerplexityChoice {
  message?: { content?: string };
}

interface PerplexityResponse {
  choices?: PerplexityChoice[];
  citations?: unknown[];
}

async function searchPerplexity(
  query: string,
  opts: WebSearchOptions = {},
): Promise<SearchResult[]> {
  const topK = Math.max(1, Math.min(20, opts.topK ?? DEFAULT_TOPK));
  const apiKey = loadPerplexityApiKey();
  if (!apiKey) throw new Error(t("webErrors.perplexityMissingKey"));

  let resp: Response;
  try {
    resp = await fetch(PERPLEXITY_ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "sonar",
        messages: [{ role: "user", content: query }],
        max_tokens: 1024,
        return_related_questions: false,
      }),
      signal: opts.signal,
      redirect: "error",
    });
  } catch (err) {
    if (err instanceof TypeError && (err as Error).message.includes("fetch")) {
      throw new Error(t("webErrors.cannotReach", { endpoint: PERPLEXITY_ENDPOINT }));
    }
    throw err;
  }

  if (!resp.ok) {
    if (resp.status === 401 || resp.status === 403) {
      throw new Error(t("webErrors.perplexityUnauthorized"));
    }
    if (resp.status === 429) throw new Error(t("webErrors.perplexityRateLimit"));
    throw new Error(t("webErrors.perplexityServerError", { status: resp.status }));
  }

  const raw = await resp.text();
  let data: PerplexityResponse;
  try {
    data = JSON.parse(raw) as PerplexityResponse;
  } catch {
    throw new Error(t("webErrors.perplexityParseError", { status: resp.status }));
  }

  const answer = data.choices?.[0]?.message?.content ?? "";
  const citations = Array.isArray(data.citations) ? data.citations : [];

  const results: SearchResult[] = [];

  // First entry carries the AI answer
  if (answer) {
    results.push({ title: answer, url: "", snippet: "", answer });
  }

  const count = Math.min(citations.length, topK);
  for (let i = 0; i < count; i++) {
    const c = citations[i];
    if (typeof c === "string") {
      results.push({ title: `Source ${i + 1}`, url: c, snippet: "" });
    } else if (
      c &&
      typeof c === "object" &&
      typeof (c as Record<string, unknown>).url === "string"
    ) {
      const item = c as Record<string, unknown>;
      results.push({
        title: typeof item.title === "string" ? item.title : `Source ${i + 1}`,
        url: item.url as string,
        snippet: "",
      });
    }
  }

  return results;
}

interface ExaCitation {
  url?: string;
  title?: string;
  text?: string;
  publishedDate?: string;
}

interface ExaAnswerResponse {
  answer?: string;
  citations?: ExaCitation[];
}

async function searchExa(query: string, opts: WebSearchOptions = {}): Promise<SearchResult[]> {
  const topK = Math.max(1, Math.min(20, opts.topK ?? DEFAULT_TOPK));
  const apiKey = loadExaApiKey();
  if (!apiKey) throw new Error(t("webErrors.exaMissingKey"));

  let resp: Response;
  try {
    resp = await fetch(EXA_ENDPOINT, {
      method: "POST",
      headers: {
        "x-api-key": apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ query, text: true }),
      signal: opts.signal,
      redirect: "error",
    });
  } catch (err) {
    if (err instanceof TypeError && (err as Error).message.includes("fetch")) {
      throw new Error(t("webErrors.cannotReach", { endpoint: EXA_ENDPOINT }));
    }
    throw err;
  }

  if (!resp.ok) {
    if (resp.status === 401 || resp.status === 403) {
      throw new Error(t("webErrors.exaUnauthorized"));
    }
    if (resp.status === 429) throw new Error(t("webErrors.exaRateLimit"));
    throw new Error(t("webErrors.exaServerError", { status: resp.status }));
  }

  const raw = await resp.text();
  let data: ExaAnswerResponse;
  try {
    data = JSON.parse(raw) as ExaAnswerResponse;
  } catch {
    throw new Error(t("webErrors.exaParseError", { status: resp.status }));
  }

  const answer = data.answer ?? "";
  const citations = data.citations ?? [];

  const results: SearchResult[] = [];

  // First entry carries the AI answer
  if (answer) {
    results.push({ title: answer, url: "", snippet: "", answer });
  }

  const count = Math.min(citations.length, topK);
  for (let i = 0; i < count; i++) {
    const c = citations[i]!;
    if (!c.url) continue;
    results.push({
      title: c.title || `Source ${i + 1}`,
      url: c.url,
      snippet: c.text ?? "",
    });
  }

  return results;
}

interface OllamaSearchItem {
  title?: string;
  url?: string;
  content?: string;
}

interface OllamaSearchResponse {
  results?: OllamaSearchItem[];
}

async function searchOllama(query: string, opts: WebSearchOptions = {}): Promise<SearchResult[]> {
  const topK = Math.max(1, Math.min(10, opts.topK ?? DEFAULT_TOPK));
  const apiKey = loadOllamaApiKey(opts.configPath);
  if (!apiKey) {
    throw new Error(t("webErrors.ollamaMissingKey"));
  }

  let resp: Response;
  try {
    resp = await fetch(OLLAMA_WEB_SEARCH_ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({ query, max_results: topK }),
      signal: opts.signal,
      redirect: "error",
    });
  } catch (err) {
    if (err instanceof TypeError && (err as Error).message.includes("fetch")) {
      throw new Error(t("webErrors.cannotReach", { endpoint: OLLAMA_WEB_SEARCH_ENDPOINT }));
    }
    throw err;
  }

  if (!resp.ok) {
    if (resp.status === 401 || resp.status === 403) {
      throw new Error(t("webErrors.ollamaUnauthorized"));
    }
    if (resp.status === 429) {
      throw new Error(t("webErrors.ollamaRateLimit"));
    }
    throw new Error(
      t("webErrors.ollamaServerError", { status: resp.status, url: OLLAMA_WEB_SEARCH_ENDPOINT }),
    );
  }

  let data: OllamaSearchResponse;
  try {
    data = (await resp.json()) as OllamaSearchResponse;
  } catch {
    throw new Error(
      t("webErrors.ollamaParseError", { status: resp.status, url: OLLAMA_WEB_SEARCH_ENDPOINT }),
    );
  }

  return (data.results ?? []).slice(0, topK).map((r, i) => ({
    title: r.title || `Result ${i + 1}`,
    url: r.url || "",
    snippet: r.content ?? "",
  }));
}

interface BraveWebResult {
  title?: string;
  url?: string;
  description?: string;
}

interface BraveSearchResponse {
  web?: {
    results?: BraveWebResult[];
  };
}

async function searchBrave(query: string, opts: WebSearchOptions = {}): Promise<SearchResult[]> {
  const topK = Math.max(1, Math.min(20, opts.topK ?? DEFAULT_TOPK));
  const apiKey = loadBraveApiKey(opts.configPath);
  if (!apiKey) throw new Error(t("webErrors.braveMissingKey"));

  const url = `${BRAVE_ENDPOINT}?q=${encodeURIComponent(query)}&count=${topK}`;

  let resp: Response;
  try {
    resp = await fetch(url, {
      headers: {
        Accept: "application/json",
        "Accept-Encoding": "gzip",
        "X-Subscription-Token": apiKey,
      },
      signal: opts.signal,
      redirect: "error",
    });
  } catch (err) {
    if (err instanceof TypeError && (err as Error).message.includes("fetch")) {
      throw new Error(t("webErrors.cannotReach", { endpoint: BRAVE_ENDPOINT }));
    }
    throw err;
  }

  if (!resp.ok) {
    if (resp.status === 401 || resp.status === 403) {
      throw new Error(t("webErrors.braveUnauthorized"));
    }
    if (resp.status === 429) {
      throw new Error(t("webErrors.braveRateLimit"));
    }
    throw new Error(t("webErrors.braveServerError", { status: resp.status }));
  }

  const raw = await resp.text();
  let data: BraveSearchResponse;
  try {
    data = JSON.parse(raw) as BraveSearchResponse;
  } catch {
    throw new Error(t("webErrors.braveParseError", { status: resp.status }));
  }

  const results = data.web?.results ?? [];
  return results.slice(0, topK).map((r) => ({
    title: r.title ?? "",
    url: r.url ?? "",
    snippet: r.description ?? "",
  }));
}

interface OllamaFetchResponse {
  title?: string;
  content?: string;
  links?: string[];
}

async function webFetchOllama(
  url: string,
  opts: WebFetchOptions = {},
): Promise<PageContent & { links?: string[] }> {
  const apiKey = opts.snapshot ? opts.snapshot.ollamaApiKey : loadOllamaApiKey(opts.configPath);
  if (!apiKey) {
    throw new Error(t("webErrors.fetchOllamaMissingKey"));
  }

  return withWebDeadline(
    opts.timeoutMs ?? DEFAULT_FETCH_TIMEOUT_MS,
    opts.signal,
    async (signal) => {
      const resp = await abortable(
        fetch(OLLAMA_WEB_FETCH_ENDPOINT, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({ url }),
          signal,
          redirect: "error",
        }),
        signal,
      );

      if (!resp.ok) {
        discardWebBody(resp);
        if (resp.status === 401 || resp.status === 403) {
          throw new Error(t("webErrors.fetchOllamaUnauthorized"));
        }
        if (resp.status === 429) {
          throw new Error(t("webErrors.fetchOllamaRateLimit"));
        }
        throw new Error(t("webErrors.fetchOllamaServerError", { status: resp.status, url }));
      }

      let data: OllamaFetchResponse;
      const raw = await readWebBody(resp, FETCH_MAX_BYTES, signal);
      try {
        data = JSON.parse(raw) as OllamaFetchResponse;
      } catch {
        throw new Error(t("webErrors.fetchOllamaParseError", { status: resp.status, url }));
      }

      const maxChars = opts.maxChars ?? DEFAULT_FETCH_MAX_CHARS;
      const text = data.content ?? "";
      return {
        url,
        title: data.title,
        text: text.length > maxChars ? text.slice(0, maxChars) : text,
        truncated: text.length > maxChars,
        links: data.links,
      };
    },
  );
}

/** Parse SearXNG HTML search results using node-html-parser. */
export function parseSearxngHtmlResults(html: string): SearchResult[] {
  const root = parseHtml(html);
  const results: SearchResult[] = [];

  // Try <article class="result"> first (default SearXNG theme)
  const articles = root.querySelectorAll("article.result, div.result");
  if (articles.length > 0) {
    for (const article of articles) {
      const link = article.querySelector("h3 a, h4 a, a[href^='http']");
      if (!link) continue;
      const href = link.getAttribute("href");
      if (!href) continue;
      const title = link.textContent.trim();
      if (!title) continue;
      let snippet = "";
      for (const p of article.querySelectorAll("p")) {
        const text = p.textContent.trim();
        if (text.length > 10 && !text.includes(title)) {
          snippet = text;
          break;
        }
      }
      if (!snippet) {
        const cs = article.querySelector(".content, .result-content, [class*='snippet']");
        if (cs) snippet = cs.textContent.trim();
      }
      results.push({ title, url: href, snippet });
    }
    return results;
  }

  // Fallback: <h3><a href> pairs directly
  for (const a of root.querySelectorAll("h3 a[href]")) {
    const href = a.getAttribute("href");
    if (!href || href.startsWith("#")) continue;
    const title = a.textContent.trim();
    if (!title) continue;
    let snippet = "";
    const p = a.parentNode?.parentNode?.querySelector("p");
    if (p) snippet = p.textContent.trim();
    results.push({ title, url: href, snippet });
  }
  return results;
}

/** Decode Bing /ck/a click-tracking redirects to the real target. www.bing.com (bing-intl) emits
 *  these as root-relative `/ck/a?…` hrefs, so resolve against a base before parsing (a bare
 *  `new URL("/ck/a?…")` throws); the `u=a1…` value is base64url, often unpadded. */
function unwrapBingUrl(href: string): string {
  if (!/\/ck\/a\b/.test(href)) return href;
  try {
    const u = new URL(href, BING_INTL_ENDPOINT).searchParams.get("u");
    if (!u) return href;
    const b64 = u.startsWith("a1") ? u.slice(2) : u;
    const decoded = Buffer.from(b64, "base64url").toString("utf-8");
    if (/^https?:\/\//i.test(decoded)) return decoded;
  } catch {
    // ignore decode errors and fall back to raw href
  }
  return href;
}

/** Title-anchor + snippet-paragraph passes paired positionally — robust to attribute reorder. */
export function parseBingResults(html: string): SearchResult[] {
  // DOM walk rather than regex — `<li[^>]*\bclass\b[^>]*>` triggers
  // polynomial backtracking on adversarial input (CodeQL js/polynomial-redos).
  const root = parseHtml(html);
  const results: SearchResult[] = [];
  for (const li of root.querySelectorAll("li.b_algo")) {
    const anchor = li.querySelector("h2 a[href]");
    if (!anchor) continue;
    const href = unwrapBingUrl(anchor.getAttribute("href") || "");
    if (!href) continue;
    const title = anchor.textContent.trim();
    if (!title) continue;
    const cap = li.querySelector("div.b_caption p");
    const snippet = cap ? cap.textContent.trim().replace(/\s+/g, " ") : "";
    results.push({ title, url: href, snippet });
  }
  return results;
}

export async function webFetch(url: string, opts: WebFetchOptions = {}): Promise<PageContent> {
  const snapshot = opts.snapshot ?? snapshotWebCall(opts.configPath, opts.engine);
  const selected = opts.engine && opts.engine !== "legacy" ? opts.engine : snapshot.fetchEngine;
  const engine = selected === "legacy" ? "http" : selected;
  if (engine === "ollama") return webFetchOllama(url, { ...opts, snapshot });
  if (engine === "deepseek") {
    return withWebDeadline(
      opts.timeoutMs ?? DEFAULT_FETCH_TIMEOUT_MS,
      opts.signal,
      async (signal) => {
        if (url.length > 8192) throw new Error("DeepSeek fetch URL exceeds 8192 characters");
        const parsed = new URL(url);
        if (parsed.username || parsed.password)
          throw new Error("DeepSeek fetch refuses URL credentials");
        await abortable(assertPublicHttpUrl(url), signal);
        const data = await fetchDeepSeek(url, {
          credential: snapshot.credential,
          signal,
          callerSignal: opts.signal ?? null,
          timeoutMs: opts.timeoutMs,
          onServiceCall: opts.onServiceCall,
        });
        const maxChars = opts.maxChars ?? DEFAULT_FETCH_MAX_CHARS;
        return {
          url,
          title: data.title,
          text: data.content.slice(0, maxChars),
          truncated: data.content.length > maxChars,
        };
      },
    );
  }
  const maxChars = opts.maxChars ?? DEFAULT_FETCH_MAX_CHARS;
  const timeoutMs = opts.timeoutMs ?? DEFAULT_FETCH_TIMEOUT_MS;
  return withWebDeadline(
    timeoutMs,
    opts.signal,
    async (signal) => {
      let resp: Response;
      let currentUrl = url;
      for (let redirects = 0; ; redirects++) {
        const parsed = await abortable(assertPublicHttpUrl(currentUrl), signal);
        signal.throwIfAborted();
        resp = await abortable(
          fetch(parsed, {
            headers: { "User-Agent": USER_AGENT, Accept: "text/html,text/plain,*/*" },
            signal,
            redirect: "manual",
          }),
          signal,
        );
        const nextUrl = redirectLocation(resp, parsed.toString());
        if (!nextUrl) break;
        discardWebBody(resp);
        if (redirects >= FETCH_MAX_REDIRECTS) {
          throw new Error(`web_fetch redirect limit exceeded for ${url}`);
        }
        currentUrl = nextUrl;
      }
      if (!resp.ok) {
        discardWebBody(resp);
        throw new Error(fetchStatusError(resp.status, url));
      }
      const contentType = resp.headers.get("content-type") ?? "";
      const raw = await readWebBody(resp, FETCH_MAX_BYTES, signal);
      const title = extractTitle(raw);
      const text = contentType.includes("text/html") ? htmlToText(raw) : raw;
      const truncated = text.length > maxChars;
      const finalText = truncated
        ? `${text.slice(0, maxChars)}\n\n[… truncated ${text.length - maxChars} chars …]`
        : text;
      return { url: currentUrl, title, text: finalText, truncated };
    },
    new Error(t("webErrors.fetchTimeout", { ms: timeoutMs, url })),
  );
}

/** Hard cap so the per-request HTML budget stays linear-time even on adversarial pages. */
const MAX_HTML_INPUT = 5 * 1024 * 1024;

const STRIP_BLOCK_TAGS = "script, style, noscript, nav, footer, aside, svg";

/** Block-level tags that should produce a paragraph break in the extracted text. */
const BLOCK_BREAK_TAGS = new Set([
  "p",
  "div",
  "br",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "li",
  "tr",
  "section",
  "article",
]);

export function htmlToText(html: string): string {
  const input = html.length > MAX_HTML_INPUT ? html.slice(0, MAX_HTML_INPUT) : html;
  // Real HTML parser — sidesteps the well-known regex anti-patterns
  // (`<X[\s\S]*?</X>`, `<[^>]+>`) CodeQL flags as bad-tag-filter and
  // incomplete-multi-character-sanitization.
  const root = parseHtml(input);
  for (const node of root.querySelectorAll(STRIP_BLOCK_TAGS)) node.remove();

  const out: string[] = [];
  walkExtract(root, out);
  let s = out.join("");
  s = decodeHtmlEntities(s);
  s = s.replace(/[ \t]+/g, " ");
  s = s.replace(/\n[ \t]+/g, "\n");
  s = s.replace(/\n{3,}/g, "\n\n");
  return s.trim();
}

interface WalkableNode {
  nodeType: number;
  rawText?: string;
  text?: string;
  rawTagName?: string;
  childNodes: WalkableNode[];
}

function walkExtract(node: WalkableNode, out: string[]): void {
  // nodeType 3 = TEXT_NODE; 1 = ELEMENT_NODE per node-html-parser.
  if (node.nodeType === 3) {
    out.push(node.rawText ?? node.text ?? "");
    return;
  }
  const tag = node.rawTagName?.toLowerCase();
  const isBreak = tag !== undefined && BLOCK_BREAK_TAGS.has(tag);
  if (isBreak) out.push("\n");
  for (const child of node.childNodes) walkExtract(child, out);
  if (isBreak) out.push("\n");
}

function stripHtml(s: string): string {
  return parseHtml(s).text;
}

const HTML_ENTITIES: Readonly<Record<string, string>> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

/** Single-pass decode — the previous chained `replace`s decoded `&amp;lt;` into `<` because `&amp;` ran before `&lt;`. */
function decodeHtmlEntities(s: string): string {
  return s.replace(/&(#\d+|#x[0-9a-fA-F]+|\w+);/g, (raw, name: string) => {
    if (name.startsWith("#x") || name.startsWith("#X")) {
      const code = Number.parseInt(name.slice(2), 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : raw;
    }
    if (name.startsWith("#")) {
      const code = Number.parseInt(name.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : raw;
    }
    return HTML_ENTITIES[name.toLowerCase()] ?? raw;
  });
}

function extractTitle(html: string): string | undefined {
  const m = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (!m?.[1]) return undefined;
  return m[1].replace(/\s+/g, " ").trim() || undefined;
}

export interface WebToolsOptions {
  /** Default top-K for `web_search` when the model doesn't specify. */
  defaultTopK?: number;
  /** Byte cap for `web_fetch` extracted text. */
  maxFetchChars?: number;
  /** Default number of pages `web_research` fetches after search. */
  defaultResearchFetches?: number;
  /** Config path to read at tool-call time. Defaults to ~/.jupiter/config.json. */
  configPath?: string;
}

export function registerWebTools(registry: ToolRegistry, opts: WebToolsOptions = {}): ToolRegistry {
  const defaultTopK = opts.defaultTopK ?? DEFAULT_TOPK;
  const maxFetchChars = opts.maxFetchChars ?? DEFAULT_FETCH_MAX_CHARS;
  const defaultResearchFetches = opts.defaultResearchFetches ?? 3;

  registry.register({
    name: "web_search",
    description:
      "Low-level web search. Returns ranked results with title, url, and snippet only. Prefer web_research for ordinary research because it searches, fetches, dedupes, and summarizes in one model-visible tool result. Use web_search directly only when snippets are enough or you need to choose one URL before a targeted web_fetch.",
    readOnly: true,
    parallelSafe: true,
    parameters: {
      type: "object",
      properties: {
        query: { type: "string", description: "Natural-language search query." },
        topK: {
          type: "integer",
          description: `Number of results to return. Default ${defaultTopK}.`,
        },
      },
      required: ["query"],
    },
    fn: async (args: { query: string; topK?: number }, ctx) => {
      // Bind the route and credentials to this dispatch in case the active model changes.
      const snapshot = snapshotWebCall(opts.configPath);
      const results = await webSearch(args.query, {
        topK: args.topK ?? defaultTopK,
        signal: ctx?.signal,
        engine: snapshot.engine,
        endpoint: snapshot.endpoint,
        snapshot,
        configPath: opts.configPath,
        onAuxiliaryUsage: ctx?.reportAuxiliaryUsage,
        onServiceCall: ctx?.reportServiceCall,
      });
      return formatSearchResults(args.query, results);
    },
  });

  registry.register({
    name: "web_fetch",
    description:
      "Low-level fetch for one specific URL. Downloads visible text content (HTML pages get scripts/styles/nav stripped). Prefer web_research for query-style research to avoid repeated search/fetch loops; use web_fetch only when the exact URL is already known and needs direct inspection.",
    readOnly: true,
    parallelSafe: true,
    parameters: {
      type: "object",
      properties: {
        url: { type: "string", description: "Absolute http:// or https:// URL." },
      },
      required: ["url"],
    },
    fn: async (args: { url: string }, ctx) => {
      if (!/^https?:\/\//i.test(args.url)) {
        throw new Error(t("webErrors.fetchInvalidUrl"));
      }
      const page: PageContent & { links?: string[] } = await webFetch(args.url, {
        maxChars: maxFetchChars,
        signal: ctx?.signal,
        configPath: opts.configPath,
        snapshot: snapshotWebCall(opts.configPath),
        onServiceCall: ctx?.reportServiceCall,
      });
      const header = page.title ? `${page.title}\n${page.url}` : page.url;
      const links = page.links?.length ? `\n\nlinks:\n${page.links.join("\n")}` : "";
      return `${header}\n\n${page.text}${links}`;
    },
  });

  registry.register({
    name: "web_research",
    description:
      "Search the web and fetch a bounded set of the most relevant pages in one model-visible tool result. Prefer this over repeated web_search + web_fetch loops for research, comparisons, current facts, releases, prices, docs, and news. Returns source list plus short page excerpts; use web_fetch only when you need one specific URL in full.",
    readOnly: true,
    parallelSafe: true,
    parameters: {
      type: "object",
      properties: {
        query: { type: "string", description: "Natural-language research query." },
        topK: {
          type: "integer",
          description: `Search results to consider. Default ${defaultTopK}; capped by the active search engine.`,
        },
        maxFetches: {
          type: "integer",
          description: `Number of result pages to fetch. Default ${defaultResearchFetches}; capped at 8. Use 0 for search-only.`,
        },
        maxCharsPerPage: {
          type: "integer",
          description:
            "Excerpt cap per fetched page. Default 2400 chars; lower this for broad scans, raise slightly for source-heavy work.",
        },
      },
      required: ["query"],
    },
    fn: async (
      args: { query: string; topK?: number; maxFetches?: number; maxCharsPerPage?: number },
      ctx,
    ) => {
      const snapshot = snapshotWebCall(opts.configPath);
      const topK = clampInt(args.topK, 1, 10, defaultTopK);
      const maxFetches = clampInt(args.maxFetches, 0, 8, defaultResearchFetches);
      const maxCharsPerPage = clampInt(args.maxCharsPerPage, 400, maxFetchChars, 2400);
      const results = dedupeSearchResults(
        await webSearch(args.query, {
          topK,
          signal: ctx?.signal,
          engine: snapshot.engine,
          endpoint: snapshot.endpoint,
          snapshot,
          configPath: opts.configPath,
          onAuxiliaryUsage: ctx?.reportAuxiliaryUsage,
          onServiceCall: ctx?.reportServiceCall,
        }),
      );
      const fetchable = results.filter((r) => /^https?:\/\//i.test(r.url)).slice(0, maxFetches);
      const fetched = await Promise.all(
        fetchable.map(async (result) => {
          try {
            const page = await webFetch(result.url, {
              maxChars: maxCharsPerPage,
              signal: ctx?.signal,
              configPath: opts.configPath,
              snapshot,
              onServiceCall: ctx?.reportServiceCall,
            });
            return { result, page };
          } catch (err) {
            ctx?.signal?.throwIfAborted();
            return { result, error: (err as Error).message };
          }
        }),
      );
      ctx?.signal?.throwIfAborted();
      return formatResearchResult(args.query, results, fetched);
    },
  });

  return registry;
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(value)));
}

function dedupeSearchResults(results: SearchResult[]): SearchResult[] {
  const seen = new Set<string>();
  const out: SearchResult[] = [];
  for (const result of results) {
    const key = result.url || `${result.title}\n${result.snippet}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(result);
  }
  return out;
}

function formatResearchResult(
  query: string,
  results: SearchResult[],
  fetched: Array<{ result: SearchResult; page?: PageContent; error?: string }>,
): string {
  const fetchedByUrl = new Map(fetched.map((entry) => [entry.result.url, entry]));
  const fetchedCount = fetched.filter((entry) => entry.page).length;
  const failedCount = fetched.filter((entry) => entry.error).length;
  const lines: string[] = [
    `web_research: ${query}`,
    `search results: ${results.length}`,
    `fetched pages: ${fetchedCount}`,
  ];
  if (failedCount > 0) lines.push(`fetch failures: ${failedCount}`);
  lines.push("", "sources:");

  results.forEach((result, index) => {
    const entry = fetchedByUrl.get(result.url);
    const page = entry?.page;
    const title = page?.title || result.title || result.url || "(untitled)";
    lines.push(`[${index + 1}] ${title}`);
    if (result.url) lines.push(result.url);
    if (result.snippet) lines.push(`snippet: ${result.snippet}`);
    if (page) {
      lines.push("excerpt:");
      lines.push(page.text);
    } else if (entry?.error) {
      lines.push(`fetch error: ${entry.error}`);
    } else if (result.answer) {
      lines.push("answer:");
      lines.push(result.answer);
    } else {
      lines.push("(not fetched)");
    }
    lines.push("");
  });
  return lines.join("\n").trimEnd();
}

export function formatSearchResults(query: string, results: SearchResult[]): string {
  const lines: string[] = [`query: ${query}`];

  // Check if the first result carries an AI answer (Perplexity/Exa)
  const hasAnswer = results.length > 0 && results[0]?.url === "" && results[0]?.answer;

  if (hasAnswer) {
    lines.push("\nanswer:");
    lines.push(`  ${results[0]!.answer}`);
    const sources = results.slice(1);
    lines.push(`\nsources (${sources.length}):`);
    sources.forEach((r, i) => {
      lines.push(`\n${i + 1}. ${r.title}`);
      lines.push(`   ${r.url}`);
      if (r.snippet) lines.push(`   ${r.snippet}`);
    });
  } else {
    lines.push(`\nresults (${results.length}):`);
    results.forEach((r, i) => {
      lines.push(`\n${i + 1}. ${r.title}`);
      lines.push(`   ${r.url}`);
      if (r.snippet) lines.push(`   ${r.snippet}`);
    });
  }

  return lines.join("\n");
}
