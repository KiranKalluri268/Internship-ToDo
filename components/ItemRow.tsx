"use client";

import { ReactNode, useEffect, useRef, useState } from "react";
import { Item } from "@/lib/types";
import { WeekKey } from "@/lib/weeks";
import { MAX_TAGS, MAX_TAG_LEN, PRESET_TAGS, cleanTags, tagClass } from "@/lib/tags";
import { MAX_COMMENT, reasonTag } from "@/lib/comments";
import { useComments } from "./CommentsContext";
import Span from "./Span";
import WeekSelect from "./WeekSelect";

interface Props {
  item: Item;
  now: WeekKey;
  onToggle: () => void;
  onRename: (t: string) => void;
  onMove: (w: WeekKey | null) => void;
  /** Timeline only: take the item off the timeline (back to unplanned). */
  onUnplan?: () => void;
  onTags: (tags: string[]) => void;
  /** Expand the item and focus its comment box. */
  onComment: () => void;
  onDelete: () => void;
  onOpen?: () => void;
  expanded?: boolean;
  hint?: string;
  showWeek?: boolean;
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
  const [menuOpen, setMenuOpen] = useState(false);
  const [tagsOpen, setTagsOpen] = useState(false);
  const [tagDraft, setTagDraft] = useState("");
  const tags = p.item.tags ?? [];
  const { counts, add: addComment } = useComments();
  const comments = counts?.[p.item.id]?.n ?? 0;
  // After adding Blocked/Waiting, offer to post the reason as a comment.
  const [reasonFor, setReasonFor] = useState<string | null>(null);
  const [reasons, setReasons] = useState<Record<string, string>>({}); // one draft per tag
  const reason = reasonFor ? reasons[reasonFor] ?? "" : "";
  const setReason = (tag: string, text: string) => setReasons((r) => ({ ...r, [tag]: text }));
  const [reasonBusy, setReasonBusy] = useState(false);
  const [reasonError, setReasonError] = useState("");
  const hasTag = (t: string) => tags.some((x) => x.toLowerCase() === t.toLowerCase());
  const addTag = (t: string) => {
    const next = cleanTags([...tags, t]);
    p.onTags(next);
    const r = reasonTag(t);
    if (r && !hasTag(r) && next.length > tags.length) {
      setReasonFor(r);
      setReasonError("");
    }
  };
  /** Finish with one tag's prompt, going back to another that still has unposted text. */
  const nextReason = (from: string) => {
    setReasonError("");
    setReasonFor((cur) => (cur === from ? Object.keys(reasons).find((k) => k !== from && reasons[k].trim()) ?? null : cur));
  };
  const toggleTag = (t: string) => {
    if (!hasTag(t)) return addTag(t);
    p.onTags(tags.filter((x) => x.toLowerCase() !== t.toLowerCase()));
    const r = reasonTag(t);
    if (r) {
      setReason(r, "");
      if (r === reasonFor) nextReason(r);
    }
  };
  const postReason = async () => {
    const text = reason.trim();
    if (!text || !reasonFor || reasonBusy) return;
    setReasonBusy(true);
    setReasonError("");
    try {
      await addComment(p.item.id, text, reasonFor);
      setReason(reasonFor, "");
      nextReason(reasonFor);
    } catch (e) {
      setReasonError(e instanceof Error ? e.message : "Couldn't post the comment."); // the text stays in the box
    } finally {
      setReasonBusy(false);
    }
  };
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const away = (e: PointerEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setMenuOpen(false);
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [menuOpen]);

  const run = (fn: () => void) => {
    setMenuOpen(false);
    fn();
  };

  const commit = () => {
    const t = draft.trim();
    if (t && t !== p.item.title) p.onRename(t);
    setEditing(false);
  };

  return (
    <div
      title={p.hint}
      className={`row ${done ? "is-done" : ""} ${p.className ?? ""}`}
      // The whole row is the click target; controls inside it keep their own behaviour.
      onClick={(e) => {
        if (!p.onOpen || editing) return;
        if ((e.target as HTMLElement).closest("button, input, select, a, label, .handle, .menu")) return;
        p.onOpen();
      }}
    >
      {p.lead}
      <div
        className={"row-main" + (p.onOpen ? " clickable" : "")}
        {...(p.onOpen && !editing
          ? {
              role: "button",
              tabIndex: 0,
              "aria-expanded": !!p.expanded,
              onKeyDown: (e: React.KeyboardEvent) => {
                if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
                  e.preventDefault();
                  p.onOpen!();
                }
              },
            }
          : {})}
      >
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
        {p.item.notes && <span className="note-dot" title="Has notes" aria-label="Has notes">≡</span>}
        {comments > 0 && (
          <span className="comment-count" title={`${comments} comment${comments > 1 ? "s" : ""}`}>
            💬 {comments}
          </span>
        )}
        {tags.map((t) => (
          <span key={t} className={"tag " + tagClass(t)}>
            {t}
          </span>
        ))}
        {p.tag}
        <Span item={p.item} now={p.now} always={p.showWeek} />
      </div>
      <div className="row-actions">
        <div className="menu" ref={menuRef}>
          <button
            className="ic"
            onClick={() => {
              setTagsOpen(false);
              if (!reason.trim()) setReasonFor(null);
              setMenuOpen((o) => !o);
            }}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            title="More actions"
          >
            ⋯
          </button>
          {menuOpen && <div className="menu-backdrop" onClick={() => setMenuOpen(false)} />}
          {menuOpen && (
            <div className="menu-pop" role="menu">
              <button role="menuitem" onClick={() => run(p.onToggle)}>
                {done ? "✗ Mark as not completed" : "✓ Mark as completed"}
              </button>
              {p.onUp && (
                <button role="menuitem" disabled={!p.canUp} onClick={() => run(p.onUp!)}>
                  ↑ Move up
                </button>
              )}
              {p.onDown && (
                <button role="menuitem" disabled={!p.canDown} onClick={() => run(p.onDown!)}>
                  ↓ Move down
                </button>
              )}
              <button role="menuitem" onClick={() => run(p.onComment)}>
                💬 Comment
              </button>
              <button role="menuitem" aria-expanded={tagsOpen} onClick={() => setTagsOpen((o) => !o)}>
                # Tags{tags.length ? ` (${tags.length})` : ""}
              </button>
              {tagsOpen && (
                <div className="tag-panel">
                  <div className="tag-presets">
                    {PRESET_TAGS.map((t) => (
                      <button
                        key={t}
                        type="button"
                        className={"tag " + tagClass(t) + (hasTag(t) ? " on" : "")}
                        aria-pressed={hasTag(t)}
                        onClick={() => toggleTag(t)}
                      >
                        {hasTag(t) ? "✓ " : ""}
                        {t}
                      </button>
                    ))}
                  </div>
                  {tags
                    .filter((t) => !PRESET_TAGS.some((x) => x.toLowerCase() === t.toLowerCase()))
                    .map((t) => (
                      <button key={t} type="button" className="tag t-plain on" onClick={() => toggleTag(t)} title="Remove tag">
                        ✓ {t} ×
                      </button>
                    ))}
                  {reasonFor && (
                    <div className="reason">
                      <label>
                        {reasonFor === "Blocked" ? "Why is it blocked?" : "What is it waiting for?"} (optional)
                        <input
                          autoFocus
                          value={reason}
                          maxLength={MAX_COMMENT}
                          readOnly={reasonBusy}
                          placeholder="Adds a comment"
                          onChange={(e) => setReason(reasonFor, e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              postReason();
                            }
                          }}
                        />
                      </label>
                      <button type="button" className="btn small primary" disabled={reasonBusy || !reason.trim()} onClick={postReason}>
                        {reasonBusy ? "Posting…" : "Post"}
                      </button>
                      {reasonError && <p className="comment-error" role="alert">{reasonError}</p>}
                    </div>
                  )}
                  <input
                    value={tagDraft}
                    maxLength={MAX_TAG_LEN}
                    placeholder="custom"
                    disabled={tags.length >= MAX_TAGS}
                    onChange={(e) => setTagDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && tagDraft.trim()) {
                        e.preventDefault();
                        addTag(tagDraft);
                        setTagDraft("");
                      }
                    }}
                  />
                </div>
              )}
              <label className="menu-field">
                <span>Week</span>
                <WeekSelect
                  value={p.item.plannedWeek}
                  allowNone={!p.onUnplan}
                  now={p.now}
                  onChange={(w) => run(() => p.onMove(w))}
                  disabled={done}
                  title={done ? "Un-complete to move" : "Move to another week"}
                />
              </label>
              {p.onUnplan && !done && (
                <button role="menuitem" onClick={() => run(p.onUnplan!)}>
                  Remove from timeline
                </button>
              )}
              <button role="menuitem" className="danger" onClick={() => run(p.onDelete)}>
                Delete
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
