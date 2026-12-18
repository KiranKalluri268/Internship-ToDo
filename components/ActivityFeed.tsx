"use client";

import { useEffect, useState } from "react";
import type { ActivityEvent } from "@/lib/activity";
import { when } from "@/lib/useActivity";

export function Who({ actor }: { actor: ActivityEvent["actor"] }) {
  return <b className={"who " + actor.kind}>{actor.name}</b>;
}

export function EventLine({ e }: { e: ActivityEvent }) {
  return (
    <li>
      <span className="when">{when(e.at)}</span> <Who actor={e.actor} /> {e.summary}
    </li>
  );
}

export default function ActivityFeed({ events }: { events: ActivityEvent[] }) {
  return (
    <details className="feed">
      <summary>Recent activity ({events.length})</summary>
      {events.length === 0 ? (
        <p className="empty">No edits recorded yet.</p>
      ) : (
        <ul>
          {events.map((e) => (
            <EventLine key={e.id} e={e} />
          ))}
        </ul>
      )}
    </details>
  );
}

/** Expandable history for one item. */
export function ItemHistory({ itemId, tick, open: forceOpen }: { itemId: string; tick: number; open?: boolean }) {
  const [openState, setOpen] = useState(false);
  const open = forceOpen || openState;
  const [events, setEvents] = useState<ActivityEvent[] | null>(null);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    fetch(`/api/activity?itemId=${encodeURIComponent(itemId)}&limit=50`, { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => alive && setEvents(j.events ?? []))
      .catch(() => alive && setEvents([]));
    return () => {
      alive = false;
    };
  }, [open, itemId, tick]);

  return (
    <div className="hist">
      {!forceOpen && (
        <button className="linkbtn" onClick={() => setOpen((o) => !o)}>
          {open ? "Hide history" : "History"}
        </button>
      )}
      {open &&
        (events === null ? (
          <span className="empty"> Loading…</span>
        ) : events.length === 0 ? (
          <span className="empty"> No edits recorded.</span>
        ) : (
          <ul>
            {events.map((e) => (
              <EventLine key={e.id} e={e} />
            ))}
          </ul>
        ))}
    </div>
  );
}
