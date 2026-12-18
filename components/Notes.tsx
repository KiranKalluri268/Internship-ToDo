"use client";

import { useEffect, useRef, useState } from "react";

export const MAX_NOTES = 5000;

/** Free-text details for a task or subtask. Click to edit; saves when focus leaves. */
export default function Notes({ value, onSave }: { value?: string; onSave: (v: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value ?? "");
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!editing) setDraft(value ?? "");
  }, [value, editing]);

  useEffect(() => {
    const el = ref.current;
    if (!editing || !el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, [editing]);

  useEffect(() => {
    const el = ref.current;
    if (el) {
      el.style.height = "auto";
      el.style.height = el.scrollHeight + "px";
    }
  }, [draft, editing]);

  const commit = () => {
    setEditing(false);
    const v = draft.trim();
    if (v !== (value ?? "")) onSave(v);
  };

  if (editing)
    return (
      <div className="notes editing">
        <textarea
          ref={ref}
          value={draft}
          maxLength={MAX_NOTES}
          rows={3}
          placeholder="Details, links, anything worth remembering…"
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              setDraft(value ?? "");
              setEditing(false);
            } else if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) commit();
          }}
        />
        <small>Saves when you click away · Esc cancels</small>
      </div>
    );

  return (
    <button type="button" className={"notes" + (value ? "" : " empty")} onClick={() => setEditing(true)} title="Click to edit notes">
      {value || "+ Add notes"}
    </button>
  );
}
