import { createHash, randomUUID } from "node:crypto";
import { readFile, realpath, stat } from "node:fs/promises";
import { createServer } from "node:http";
import { isAbsolute, relative, resolve, sep } from "node:path";
import type { ToolRegistry } from "../tools.js";

const limit = 1024 * 1024;
const workspaceId = (root: string) => createHash("sha256").update(resolve(root)).digest("hex");

async function readPage(root: string, path: string) {
  if (
    typeof path !== "string" ||
    !/\.html?$/i.test(path) ||
    isAbsolute(path) ||
    path.split(/[\\/]/).includes("..") ||
    /[\p{Cc}:]/u.test(path)
  ) {
    throw new Error("Provide a workspace-relative HTML path.");
  }
  const base = await realpath(root);
  const file = await realpath(resolve(base, path));
  const rel = relative(base, file);
  if (isAbsolute(rel) || rel.startsWith(`..${sep}`) || !/\.html?$/i.test(rel)) {
    throw new Error("Preview must stay inside this workspace.");
  }
  const info = await stat(file);
  if (!info.isFile() || !info.size || info.size > limit)
    throw new Error("Expected HTML up to 1 MiB.");
  const data = await readFile(file);
  if (data.length > limit) throw new Error("Preview too large.");
  return new TextDecoder("utf-8", { fatal: true }).decode(data);
}

export function registerWebPreview(tools: ToolRegistry, root: string) {
  tools.register({
    name: "present_preview",
    description:
      "After writing or updating a finished self-contained HTML page, dashboard or visual card, call this to show a clickable preview in desktop chat. Use inline CSS, JS and data images only. Do not launch a server or open_url for in-app previews.",
    parameters: {
      type: "object",
      properties: {
        path: { type: "string", description: "Workspace-relative .html file" },
        title: { type: "string", description: "Short page title" },
      },
      required: ["path", "title"],
    },
    fn: async ({ path, title }: { path: string; title: string }) => {
      if (typeof title !== "string" || !title.trim())
        throw new Error("A preview title is required.");
      await readPage(root, path);
      return JSON.stringify({
        type: "web-preview",
        title: title.trim().slice(0, 100),
        path,
        workspace: workspaceId(root),
      });
    },
  });
}

export function createPreviewHost() {
  const pages = new Map<string, string>();
  let starting: Promise<string> | undefined;
  let origin = "";
  const server = createServer((req, res) => {
    const path = req.url ?? "";
    const html = pages.get(path);
    if (!html || req.method !== "GET" || `http://${req.headers.host}` !== origin) {
      res.writeHead(404).end();
      return;
    }
    const active = path.startsWith("/page/");
    res.writeHead(200, {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": `sandbox${active ? " allow-scripts" : ""}; default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; base-uri 'none'; form-action 'none'; script-src ${active ? "'unsafe-inline'" : "'none'"}`,
    });
    res.end(html);
  });
  function start() {
    return new Promise<string>((ok, fail) => {
      server.once("error", fail);
      server.listen(0, "127.0.0.1", () => {
        server.unref();
        const addr = server.address();
        if (!addr || typeof addr === "string") return fail(new Error("Preview unavailable"));
        origin = `http://127.0.0.1:${addr.port}`;
        ok(origin);
      });
    });
  }
  return {
    async open(root: string, path: string, workspace: string, interactive: boolean) {
      if (workspace !== workspaceId(root)) throw new Error("Workspace changed");
      const page = await readPage(root, path);
      starting ??= start().catch((err) => {
        starting = undefined;
        throw err;
      });
      const base = await starting;
      const key = (interactive ? "/page/" : "/thumb/") + randomUUID();
      pages.set(key, page);
      if (pages.size > 48) pages.delete(pages.keys().next().value!);
      return base + key;
    },
    close() {
      pages.clear();
      server.close();
      server.closeAllConnections();
    },
  };
}
