"use client";

import { useEffect, useRef, useState } from "react";
import { MAX_COMMENT, type CommentView } from "@/lib/comments";
import { actorName } from "@/lib/activity";
import { tagClass } from "@/lib/tags";
import { when } from "@/lib/useActivity";
import { useComments } from "./CommentsContext";

const message = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong.");

/** The comment thread of a task or subtask, oldest first, with a box to add to it. */
export default function Comments({ itemId }: { itemId: string }) {
  const { counts, tick, drafts, add, remove, focusId, setFocusId } = useComments();
  // Reload only when the thread changes; undefined while counts are loading, "" when there are no comments.
  const info = counts?.[itemId];
  const rev = info ? `${info.n}:${info.last}` : counts ? "" : undefined;
  const [list, setList] = useState<CommentView[] | null>(null);
  const [draft, setDraftState] = useState(drafts.current[itemId] ?? "");
  const setDraft = (v: string) => {
    drafts.current[itemId] = v;
    setDraftState(v);
  };
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [loadFailed, setLoadFailed] = useState(false);
  const retry = loadFailed ? tick : 0; // after a failure, try again on the next refresh
  const box = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (rev === "") {
      setList([]);
      setLoadFailed(false);
      return;
    }
    let alive = true;
    fetch(`/api/comments?itemId=${encodeURIComponent(itemId)}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j) => {
        if (!alive) return;
        setList(j.comments ?? []);
        setLoadFailed(false);
      })
      .catch(() => alive && setLoadFailed(true));
    return () => {
      alive = false;
    };
  }, [itemId, rev, retry]);

  useEffect(() => {
    if (focusId !== itemId) return;
    setFocusId(null);
    box.current?.focus({ preventScroll: true });
    // Scroll once the expand animation has finished.
    setTimeout(() => box.current?.scrollIntoView({ block: "center", behavior: "smooth" }), 350);
  }, [focusId, itemId, setFocusId]);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = el.scrollHeight + 2 + "px";
  }, [draft]);

  const post = async () => {
    const text = draft.trim();
    if (!text || busy) return;
    setBusy(true);
    setError("");
    try {
      const c = await add(itemId, text);
      setList((l) => [...(l ?? []).filter((x) => x.id !== c.id), c]);
      setDraft("");
    } catch (e) {
      setError(message(e)); // the draft stays in the box
    } finally {
      setBusy(false);
    }
  };

  const del = async (c: CommentView) => {
    if (!confirm("Delete this comment?")) return;
    setError("");
    try {
      await remove(c.id);
      setList((l) => l && l.filter((x) => x.id !== c.id));
    } catch (e) {
      setError(message(e));
    }
  };

  return (
    <section className="comments" aria-label="Comments">
      <h4>Comments{list?.length ? ` (${list.length})` : ""}</h4>
      {list === null && !loadFailed && (
        <div className="skel-list" aria-busy="true" aria-label="Loading comments">
          <i /> <i />
        </div>
      )}
      {list === null && loadFailed && <p className="comment-error">Couldn&apos;t load comments.</p>}
      {!!list?.length && (
        <ul>
          {list.map((c) => (
            <li key={c.id}>
              <div className="comment-head">
                <b className={"who " + c.author.kind}>{actorName({ ...c.author, email: "" })}</b>
                <span className="when">{when(c.at)}</span>
                {c.tag && <span className={"tag " + tagClass(c.tag)}>{c.tag}</span>}
                {c.mine && (
                  <button type="button" className="comment-del" onClick={() => del(c)}>
                    Delete
                  </button>
                )}
              </div>
              <div className="comment-text">{c.text}</div>
            </li>
          ))}
        </ul>
      )}
      <div className="comment-new">
        <textarea
          ref={box}
          rows={1}
          value={draft}
          maxLength={MAX_COMMENT}
          readOnly={busy}
          placeholder="Add a comment…"
          aria-label="Add a comment"
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              post();
            }
          }}
        />
        <button type="button" className="btn small primary" disabled={busy || !draft.trim()} onClick={post}>
          {busy ? "Posting…" : "Post"}
        </button>
      </div>
      {error && <p className="comment-error" role="alert">{error}</p>}
    </section>
  );
}
