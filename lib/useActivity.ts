"use client";

import { useCallback, useEffect, useState } from "react";
import type { ActivityEvent } from "./activity";

export function useActivity(tick: number) {
  const [events, setEvents] = useState<ActivityEvent[]>([]);
  const [last, setLast] = useState<Record<string, ActivityEvent>>({});

  const refresh = useCallback(async () => {
    try {
      const r = await fetch("/api/activity?limit=60", { cache: "no-store" });
      if (!r.ok) return;
      const j = await r.json();
      setEvents(j.events ?? []);
      setLast(j.last ?? {});
    } catch {}
  }, []);

  // Small delay so the server has finished writing the log after a save.
  useEffect(() => {
    const t = setTimeout(refresh, 300);
    return () => clearTimeout(t);
  }, [tick, refresh]);

  return { events, last };
}

export const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
