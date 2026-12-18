import { useId, useLayoutEffect, useRef } from "react";
import type { MessageDraft } from "../../../src/attachments/types";
import { t, useLang } from "../i18n";
import { I } from "../icons";
import { ImageAttachmentView } from "./image-attachments";
import "./inline-message-editor.css";

export type InlineMessageEditorProps = {
  draft: MessageDraft;
  disabled: boolean;
  onChange: (draft: MessageDraft) => void;
  onCancel: () => void;
  onSend: () => void;
};

export function InlineMessageEditor({ draft, disabled, onChange, onCancel, onSend }: InlineMessageEditorProps) {
  useLang();
  const titleId = useId();
  const hintId = useId();
  const dialog = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const composing = useRef(false);
  const compositionEnded = useRef(-Infinity);
  const canSend = !disabled && Boolean(draft.text.trim() || draft.attachments?.length);

  useLayoutEffect(() => {
    const field = input.current;
    if (!field) return;
    field.style.height = "auto";
    field.style.height = `${field.scrollHeight}px`;
  }, [draft.text]);

  useLayoutEffect(() => {
    const field = input.current;
    const panel = dialog.current;
    if (!field || !panel) return;
    field.focus({ preventScroll: true });
    field.setSelectionRange(field.value.length, field.value.length);
    // Wait for the virtual list to measure a growing editor before revealing it.
    let frame = 0;
    const reveal = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (document.activeElement === field) panel.scrollIntoView?.({ block: "nearest" });
      });
    };
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(reveal);
    observer?.observe(panel);
    reveal();
    return () => {
      observer?.disconnect();
      cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <div
      ref={dialog}
      className="inline-message-editor"
      role="dialog"
      aria-labelledby={titleId}
      aria-describedby={hintId}
      onKeyDown={(event) => {
        if (event.key !== "Escape" && event.key !== "Enter") return;
        event.stopPropagation();
        // WebKit can finish Chinese composition just before the confirming Enter.
        if (composing.current || event.nativeEvent.isComposing || event.keyCode === 229) return;
        if (event.key === "Escape") {
          event.preventDefault();
          onCancel();
        } else if (event.target === input.current && !event.shiftKey) {
          event.preventDefault();
          if (canSend && !event.repeat && Date.now() - compositionEnded.current >= 50) onSend();
        }
      }}
    >
      <label className="inline-edit-title" id={titleId} htmlFor={titleId + "-input"}>
        <I.pencil size={13} /> {t("thread.editTitle")}
      </label>
      <textarea
        id={titleId + "-input"}
        ref={input}
        rows={2}
        value={draft.text}
        aria-describedby={hintId}
        onCompositionStart={() => { composing.current = true; }}
        onCompositionEnd={() => {
          composing.current = false;
          compositionEnded.current = Date.now();
        }}
        onChange={(event) => onChange({ ...draft, text: event.target.value })}
      />
      {draft.attachments?.length ? (
        <div className="image-attachments">
          {draft.attachments.map((image) => (
            <ImageAttachmentView
              key={image.id}
              image={image}
              onRemove={() => onChange({
                ...draft,
                attachments: draft.attachments?.filter((item) => item.id !== image.id),
              })}
            />
          ))}
        </div>
      ) : null}
      <div className="inline-edit-footer">
        <span id={hintId}>{t("thread.editHint")}</span>
        <div className="inline-edit-actions">
          <button type="button" onClick={onCancel}>{t("thread.cancel")}</button>
          <button type="button" className="inline-edit-send" disabled={!canSend} onClick={onSend}>
            <I.send size={14} /> {t("thread.sendFeedback")}
          </button>
        </div>
      </div>
    </div>
  );
}
