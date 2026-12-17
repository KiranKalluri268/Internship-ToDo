"use client";

import { ReactNode, useState } from "react";
import { Item } from "@/lib/types";
import { WeekKey } from "@/lib/weeks";
import Span from "./Span";
import WeekSelect from "./WeekSelect";

interface Props {
  item: Item;
  now: WeekKey;
  onToggle: () => void;
  onRename: (t: string) => void;
  onMove: (w: WeekKey) => void;
  onDelete: () => void;
  onUp?: () => void;
  onDown?: () => void;
  canUp?: boolean;
  canDown?: boolean;
  className?: string;
  lead?: ReactNode;
  tag?: ReactNode;
}

export default function ItemRow(p: Props) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(p.item.title);
  const done = !!p.item.doneWeek;

  const commit = () => {
    const t = draft.trim();
    if (t && t !== p.item.title) p.onRename(t);
    setEditing(false);
  };

  return (
    <div className={`row ${done ? "is-done" : ""} ${p.className ?? ""}`}>
      {p.lead}
      <input type="checkbox" checked={done} onChange={p.onToggle} aria-label="Mark complete" />
      <div className="row-main">
        {editing ? (
          <input
            className="edit"
            autoFocus
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === "Enter") commit();
              if (e.key === "Escape") setEditing(false);
            }}
          />
        ) : (
          <span
            className="title"
            title="Double-click to rename"
            onDoubleClick={() => {
              setDraft(p.item.title);
              setEditing(true);
            }}
          >
            {p.item.title}
          </span>
        )}
        {p.tag}
        <Span item={p.item} now={p.now} />
      </div>
      <div className="row-actions">
        <WeekSelect
          value={p.item.plannedWeek}
          now={p.now}
          onChange={p.onMove}
          disabled={done}
          title={done ? "Un-complete to move" : "Move to another week"}
        />
        {p.onUp && (
          <button className="ic" onClick={p.onUp} disabled={!p.canUp} title="Move up">
            ↑
          </button>
        )}
        {p.onDown && (
          <button className="ic" onClick={p.onDown} disabled={!p.canDown} title="Move down">
            ↓
          </button>
        )}
        <button className="ic danger" onClick={p.onDelete} title="Delete">
          ✕
        </button>
      </div>
    </div>
  );
}
