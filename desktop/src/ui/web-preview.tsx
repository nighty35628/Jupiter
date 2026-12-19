import { Globe, RefreshCw, ArrowUpRight } from "lucide-react";
import { createContext, useContext, useEffect, useState } from "react";
import { useLang } from "../i18n";
import type { OutgoingCommand } from "../protocol";
import "./web-preview.css";

export type Preview = { title: string; path: string; workspace: string };
export type PreviewResponse = { type: "$preview_url"; requestId: string; url?: string };
export const PreviewContext = createContext<{
  send: (command: OutgoingCommand) => Promise<void>;
  open: (page: Preview) => void;
} | null>(null);

const pending = new Map<string, (url?: string) => void>();
export function resolvePreview(event: PreviewResponse) {
  pending.get(event.requestId)?.(event.url);
}

export function parsePreview(result: string): Preview | null {
  try {
    const page = JSON.parse(result);
    if (
      page?.type === "web-preview" &&
      typeof page.title === "string" &&
      typeof page.path === "string" &&
      typeof page.workspace === "string"
    )
      return page;
  } catch {}
  return null;
}

function usePage(page: Preview, interactive: boolean) {
  const send = useContext(PreviewContext)?.send;
  const [url, setUrl] = useState<string | null>();
  // Opening a card again should reload the file, even when the path is unchanged.
  const opened = interactive ? page : null;
  const [version, bump] = useState(0);
  useEffect(() => {
    if (!send) return;
    const requestId = crypto.randomUUID();
    setUrl(undefined);
    const finish = (value?: string) => {
      if (!pending.delete(requestId)) return;
      clearTimeout(timer);
      setUrl(
        value && /^http:\/\/127\.0\.0\.1:\d+\/(page|thumb)\/[\da-f-]+$/.test(value) ? value : null,
      );
    };
    const timer = setTimeout(finish, 8000);
    pending.set(requestId, finish);
    void send({
      cmd: "preview_url",
      requestId,
      path: page.path,
      workspace: page.workspace,
      interactive,
    }).catch(() => finish());
    return () => {
      pending.delete(requestId);
      clearTimeout(timer);
    };
  }, [send, page.path, page.workspace, version, interactive, opened]);
  return { url, reload: () => bump((n) => n + 1) };
}

const labels = {
  "zh-CN": ["网页预览", "打开", "刷新", "无法读取网页，请检查工作区和源文件。", "正在加载…"],
  en: ["Web preview", "Open", "Refresh", "Check the workspace and source file.", "Loading…"],
  de: ["Webvorschau", "Öffnen", "Aktualisieren", "Arbeitsbereich und Datei prüfen.", "Laden…"],
  ja: [
    "ウェブプレビュー",
    "開く",
    "更新",
    "ワークスペースとファイルを確認してください。",
    "読み込み中…",
  ],
};

export function WebPreviewCard({ page }: { page: Preview }) {
  const ctx = useContext(PreviewContext);
  const { url } = usePage(page, false);
  const [label, open] = labels[useLang()];
  return (
    <div className="wp-card">
      {url && (
        <div className="wp-thumb">
          <iframe
            src={url}
            sandbox=""
            referrerPolicy="no-referrer"
            title={page.title}
            tabIndex={-1}
            aria-hidden="true"
          />
          <button
            type="button"
            aria-label={open + " " + page.title}
            onClick={() => ctx?.open(page)}
          />
        </div>
      )}
      <button type="button" className="wp-link" onClick={() => ctx?.open(page)} title={page.path}>
        <Globe size={24} />
        <span>
          <strong>{page.title}</strong>
          <small>{label}</small>
        </span>
        <b>
          {open}
          <ArrowUpRight size={15} />
        </b>
      </button>
    </div>
  );
}

export function WebPreviewPane({ page }: { page: Preview }) {
  const { url, reload } = usePage(page, true);
  const [, , refresh, missing, loading] = labels[useLang()];
  return (
    <div className="wp-pane">
      <div>
        <span>{page.path}</span>
        <button type="button" onClick={reload}>
          <RefreshCw size={14} />
          {refresh}
        </button>
      </div>
      {url ? (
        <iframe src={url} title={page.title} sandbox="allow-scripts" referrerPolicy="no-referrer" />
      ) : (
        <p>{url === null ? missing : loading}</p>
      )}
    </div>
  );
}
