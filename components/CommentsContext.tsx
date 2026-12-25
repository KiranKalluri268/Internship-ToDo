"use client";

import { MutableRefObject, ReactNode, createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { CommentView, ThreadInfo } from "@/lib/comments";

interface CommentsApi {
  /** Thread info per item, or null until loaded. */
  counts: Record<string, ThreadInfo> | null;
  /** Changes on every refresh. */
  tick: number;
  /** Unposted text per item, kept while its row is closed. */
  drafts: MutableRefObject<Record<string, string>>;
  /** Item whose comment box should take focus once it is on screen. */
  focusId: string | null;
  setFocusId: (id: string | null) => void;
  /** Both reject with a readable message if the server refuses. */
  add: (itemId: string, text: string, tag?: string) => Promise<CommentView>;
  remove: (id: string) => Promise<void>;
}

const Ctx = createContext<CommentsApi | null>(null);

export function useComments() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useComments must be used inside CommentsProvider");
  return c;
}

async function call(url: string, init: RequestInit) {
  const r = await fetch(url, init).catch(() => {
    throw new Error("Couldn't reach the server.");
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "Something went wrong.");
  return j;
}

/** `tick` refreshes the counts; `onChange` runs after a comment is added or deleted. */
export function CommentsProvider({ tick, onChange, children }: { tick: number; onChange: () => void; children: ReactNode }) {
  const [counts, setCounts] = useState<Record<string, ThreadInfo> | null>(null);
  const drafts = useRef<Record<string, string>>({});
  const [focusId, setFocusId] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    fetch("/api/comments", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => alive && j && setCounts(j.counts ?? {}))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [tick]);

  const add = useCallback(
    async (itemId: string, text: string, tag?: string) => {
      const j = await call("/api/comments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemId, text, tag }),
      });
      onChange();
      return j.comment as CommentView;
    },
    [onChange]
  );

  const remove = useCallback(
    async (id: string) => {
      await call(`/api/comments?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      onChange();
    },
    [onChange]
  );

  const value = useMemo(() => ({ counts, tick, drafts, focusId, setFocusId, add, remove }), [counts, tick, focusId, add, remove]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
