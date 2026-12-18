import {
  isWebFetchEngine,
  isWebSearchEngine,
  loadBaiduApiKey,
  loadBraveApiKey,
  loadExaApiKey,
  loadMetasoApiKey,
  loadOllamaApiKey,
  loadPerplexityApiKey,
  loadTavilyApiKey,
  readConfig,
  resolveDeepSeekNativeCredential,
  resolveDeepSeekSearchCredential,
  webFetchEngine,
  webSearchEndpoint,
  webSearchEngine,
  writeConfig,
} from "../../../../config.js";
import { t } from "../../../../i18n/index.js";
import type { SlashHandler } from "../dispatch.js";

export const handlers: Record<string, SlashHandler> = {
  "search-engine": (args, _loop, ctx) => {
    if (args[0] === "fetch") {
      const mode = args[1];
      if (!isWebFetchEngine(mode))
        return { info: t("handlers.webSearchEngine.fetchUsage", { engine: webFetchEngine() }) };
      const cfg = readConfig();
      cfg.webFetchEngine = mode;
      writeConfig(cfg);
      return { info: t("handlers.webSearchEngine.fetchConfirmed", { engine: mode }) };
    }
    const engine = args[0];
    if (!isWebSearchEngine(engine)) {
      return {
        info: [
          t("handlers.webSearchEngine.currentEngine", { engine: webSearchEngine() }),
          t("handlers.webSearchEngine.endpoint", { url: webSearchEndpoint() }),
          "",
          t("handlers.webSearchEngine.usageHeader"),
          t("handlers.webSearchEngine.usageBing"),
          t("handlers.webSearchEngine.usageBingIntl"),
          t("handlers.webSearchEngine.usageSearxng"),
          t("handlers.webSearchEngine.usageSearxngUrl"),
          t("handlers.webSearchEngine.usageMetaso"),
          t("handlers.webSearchEngine.usageBaidu"),
          t("handlers.webSearchEngine.usageTavily"),
          t("handlers.webSearchEngine.usagePerplexity"),
          t("handlers.webSearchEngine.usageExa"),
          t("handlers.webSearchEngine.usageOllama"),
          t("handlers.webSearchEngine.usageBrave"),
          t("handlers.webSearchEngine.usageDeepSeekNative"),
          t("handlers.webSearchEngine.usageDeepSeek"),
          t("handlers.webSearchEngine.fetchUsage", { engine: webFetchEngine() }),
          "",
          t("handlers.webSearchEngine.alias"),
          "",
          t("handlers.webSearchEngine.searxngInfo"),
          t("handlers.webSearchEngine.searxngInstall"),
        ].join("\n"),
      };
    }

    const cfg = readConfig();

    if (engine === "deepseek-native" && (args[1] || !resolveDeepSeekNativeCredential().apiKey)) {
      return { info: t("handlers.webSearchEngine.nativeModelRequired") };
    }
    const apiKeyEngines = new Set([
      "tavily",
      "perplexity",
      "exa",
      "metaso",
      "baidu",
      "ollama",
      "brave",
      "deepseek",
    ]);
    if (apiKeyEngines.has(engine)) {
      const KEY_LOADERS: Record<string, () => string | undefined> = {
        tavily: loadTavilyApiKey,
        perplexity: loadPerplexityApiKey,
        exa: loadExaApiKey,
        ollama: loadOllamaApiKey,
        brave: loadBraveApiKey,
        metaso: loadMetasoApiKey,
        baidu: loadBaiduApiKey,
        deepseek: () => resolveDeepSeekSearchCredential().apiKey,
      };
      const ENV_VARS: Record<string, string> = {
        tavily: "TAVILY_API_KEY",
        perplexity: "PERPLEXITY_API_KEY",
        exa: "EXA_API_KEY",
        ollama: "OLLAMA_API_KEY",
        brave: "BRAVE_SEARCH_API_KEY or BRAVE_API_KEY",
        metaso: "METASO_API_KEY",
        baidu: "BAIDU_API_KEY or QIANFAN_API_KEY",
        deepseek: "DEEPSEEK_SEARCH_API_KEY",
      };
      const CONFIG_KEYS: Record<string, string> = {
        tavily: "tavilyApiKey",
        perplexity: "perplexityApiKey",
        exa: "exaApiKey",
        ollama: "ollamaApiKey",
        brave: "braveApiKey",
        metaso: "metasoApiKey",
        baidu: "baiduApiKey",
        deepseek: "deepseekSearchApiKey",
      };
      const loadKey = KEY_LOADERS[engine] ?? loadMetasoApiKey;

      if (args[1]) {
        const envVar = ENV_VARS[engine] ?? `${engine.toUpperCase()}_API_KEY`;
        return { info: t("handlers.webSearchEngine.keyInlineRejected", { envVar }) };
      }

      const existingKey = loadKey();
      if (existingKey) {
        cfg.webSearchEngine = engine;
        writeConfig(cfg);
        return { info: t("handlers.webSearchEngine.confirmed", { engine, detail: "" }) };
      }

      const envVar = ENV_VARS[engine] ?? `${engine.toUpperCase()}_API_KEY`;
      return {
        info: t("handlers.webSearchEngine.keyNeeded", {
          engine,
          envVar,
          configKey: CONFIG_KEYS[engine] ?? `${engine}ApiKey`,
        }),
      };
    }

    cfg.webSearchEngine = engine;
    if (engine === "searxng" && args[1]) {
      const raw = args[1];
      cfg.webSearchEndpoint = raw.includes("://") ? raw : `http://${raw}`;
    }
    writeConfig(cfg);

    const detail =
      engine === "searxng"
        ? t("handlers.webSearchEngine.confirmedDetail", { endpoint: webSearchEndpoint() })
        : "";
    return { info: t("handlers.webSearchEngine.confirmed", { engine, detail }) };
  },
  se: (args, loop, ctx) => handlers["search-engine"]!(args, loop, ctx),
};
