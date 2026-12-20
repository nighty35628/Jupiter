import {
  isWebFetchEngine,
  readConfig,
  webFetchEngine,
  webSearchEngine,
  writeConfig,
} from "../../../../config.js";
import { t } from "../../../../i18n/index.js";
import type { SlashHandler } from "../dispatch.js";

export const handlers: Record<string, SlashHandler> = {
  "search-engine": (args, loop) => {
    if (args[0] === "fetch") {
      const mode = args[1];
      if (!isWebFetchEngine(mode))
        return { info: t("handlers.webSearchEngine.fetchUsage", { engine: webFetchEngine() }) };
      const cfg = readConfig();
      cfg.webFetchEngine = mode;
      writeConfig(cfg);
      return { info: t("handlers.webSearchEngine.fetchConfirmed", { engine: mode }) };
    }
    return {
      info: [
        t("handlers.webSearchEngine.currentEngine", {
          engine: webSearchEngine(undefined, loop?.client),
        }),
        t("handlers.webSearchEngine.automatic"),
        t("handlers.webSearchEngine.fetchUsage", { engine: webFetchEngine() }),
      ].join("\n"),
    };
  },
  se: (args, loop, ctx) => handlers["search-engine"]!(args, loop, ctx),
};
