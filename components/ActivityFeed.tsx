"use client";

import { useEffect, useState } from "react";
import { actorName, type ActivityEvent } from "@/lib/activity";
import { when } from "@/lib/useActivity";

export function Who({ actor }: { actor: ActivityEvent["actor"] }) {
  return <b className={"who " + actor.kind}>{actorName(actor)}</b>;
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

const PAGE = 5;

/** Latest edits for one item, newest first, five at a time. */
export function ItemHistory({ itemId, tick }: { itemId: string; tick: number }) {
  const [shown, setShown] = useState(PAGE);
  const [events, setEvents] = useState<ActivityEvent[] | null>(null);

  useEffect(() => {
    let alive = true;
    // Ask for one extra so we know whether a "Load more" button is needed.
    fetch(`/api/activity?itemId=${encodeURIComponent(itemId)}&limit=${shown + 1}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => alive && setEvents(j.events ?? []))
      .catch(() => alive && setEvents([]));
    return () => {
      alive = false;
    };
  }, [itemId, tick, shown]);

  if (events === null)
    return (
      <div className="skel-list" aria-busy="true" aria-label="Loading history">
        <i /> <i /> <i />
      </div>
    );
  if (events.length === 0) return <p className="empty">No edits recorded.</p>;
  return (
    <div className="hist">
      <ul>
        {events.slice(0, shown).map((e) => (
          <EventLine key={e.id} e={e} />
        ))}
      </ul>
      {events.length > shown && (
        <button className="linkbtn" onClick={() => setShown((n) => n + PAGE)}>
          Load more
        </button>
      )}
    </div>
  );
}
