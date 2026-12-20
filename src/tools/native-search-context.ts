import { AsyncLocalStorage } from "node:async_hooks";
import type { ResolvedEndpoint } from "../config.js";

// A toolset may be shared by concurrent sessions. Bind the initiating model client
// for this dispatch only, without adding secrets to tool arguments or ToolCallContext.
export const nativeSearchEndpoint = new AsyncLocalStorage<ResolvedEndpoint>();
