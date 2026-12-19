import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createPreviewHost, registerWebPreview } from "../src/desktop/web-preview.js";
import { ToolRegistry } from "../src/tools.js";

describe("desktop HTML delivery", () => {
  let dir: string;
  let root: string;
  let host: ReturnType<typeof createPreviewHost>;
  let tools: ToolRegistry;
  const present = (path = "card.html") => tools.get("present_preview")!.fn({ path, title: "Demo" });
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "jupiter-card-"));
    root = join(dir, "project");
    await mkdir(root);
    await writeFile(join(root, "card.html"), "<h1>Hello</h1>");
    tools = new ToolRegistry();
    registerWebPreview(tools, root);
    host = createPreviewHost();
  });
  afterEach(async () => {
    host.close();
    await rm(dir, { recursive: true, force: true });
  });
  it("keeps page contents out of history, serves a locked thumbnail and re-reads the source", async () => {
    const saved = await present();
    expect(saved).not.toContain("Hello");
    const { path, workspace } = JSON.parse(saved);
    const thumb = await fetch(await host.open(root, path, workspace, false));
    expect(await thumb.text()).toBe("<h1>Hello</h1>");
    expect(thumb.headers.get("content-security-policy")).toContain("script-src 'none'");
    await writeFile(join(root, path), "<h1>Changed</h1>");
    const page = await fetch(await host.open(root, path, workspace, true));
    expect(await page.text()).toContain("Changed");
    expect(page.headers.get("content-security-policy")).toContain("sandbox allow-scripts;");
    expect((await fetch(new URL("/", page.url))).status).toBe(404);
    await expect(host.open(dir, path, workspace, true)).rejects.toThrow("Workspace changed");
    await rm(join(root, path));
    await expect(host.open(root, path, workspace, false)).rejects.toThrow();
  });
  it("rejects unsupported paths and oversized HTML", async () => {
    await writeFile(join(dir, "outside.html"), "test");
    for (const path of [
      "../outside.html",
      join(root, "card.html"),
      "https://example.com",
      "data.txt",
    ])
      await expect(present(path)).rejects.toThrow();
    await writeFile(join(root, "large.html"), "X".repeat(1048577));
    await expect(present("large.html")).rejects.toThrow();
  });
  it("rejects directory links outside the workspace", async () => {
    await symlink(dir, join(root, "external"), "junction");
    await expect(present("external/outside.html")).rejects.toThrow();
    await writeFile(join(dir, "outside.html"), "test");
    await expect(present("external/outside.html")).rejects.toThrow("inside this workspace");
  });
});
