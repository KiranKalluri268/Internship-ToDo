"use client";

import { Fragment, ReactNode, useEffect, useMemo, useState } from "react";
import {
  CollisionDetection,
  DndContext,
  DragEndEvent,
  DragMoveEvent,
  DragOverEvent,
  DragOverlay,
  PointerSensor,
  KeyboardSensor,
  pointerWithin,
  rectIntersection,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { Subtask, Task, locWeek } from "@/lib/types";
import { Actions } from "@/lib/store";
import { WeekKey, addMonths, monthKey, monthLabel, monthRange, rangeLabel, shortLabel, weeksOfMonth } from "@/lib/weeks";
import Notes from "./Notes";
import ItemRow from "./ItemRow";
import Collapse from "./Collapse";
import ActivityFeed, { ItemHistory } from "./ActivityFeed";
import { actorName, type ActivityEvent } from "@/lib/activity";
import { when } from "@/lib/useActivity";

type Entry = { task: Task; sub: Subtask };
const WEEK = "week:";

// Prefer the item under the pointer (insert before it); otherwise the week container.
const collision: CollisionDetection = (args) => {
  const p = pointerWithin(args);
  const hits = p.length ? p : rectIntersection(args);
  const item = hits.find((h) => !String(h.id).startsWith(WEEK));
  if (item) return [item];
  const wk = hits.find((h) => String(h.id).startsWith(WEEK));
  return wk ? [wk] : [];
};

function WeekBox({ id, className, children }: { id: string; className: string; children: ReactNode }) {
  const { setNodeRef } = useDroppable({ id: WEEK + id });
  return (
    <div ref={setNodeRef} className={className}>
      {children}
    </div>
  );
}

function TlItem({ entry, now, actions, last, tick, first, lastInWeek, open: showHist, onOpen }: { open: boolean; onOpen: () => void; first: boolean; lastInWeek: boolean; entry: Entry; now: WeekKey; actions: Actions; last?: ActivityEvent; tick: number }) {
  const { task, sub } = entry;
  const done = !!sub.doneWeek;
  const drag = useDraggable({ id: sub.id, disabled: done });
  const drop = useDroppable({ id: sub.id });
  const handle = done ? (
    <span className="handle off" title="Completed items can't be moved">⠿</span>
  ) : (
    <span className="handle" ref={drag.setActivatorNodeRef} title="Drag to another week" {...drag.attributes} {...drag.listeners}>
      ⠿
    </span>
  );
  return (
    <div
      className="tl-item"
      ref={(n) => {
        drag.setNodeRef(n);
        drop.setNodeRef(n);
      }}
      style={{ opacity: drag.isDragging ? 0.35 : 1 }}
    >
      <ItemRow
        item={sub}
        now={now}
        lead={handle}
        tag={<span className="ptag">{task.title}</span>}
        onToggle={() => actions.toggle(task.id, sub.id)}
        onRename={(t) => actions.rename(task.id, sub.id, t)}
        onMove={(wk) => (wk ? actions.moveInTimeline(task.id, sub.id, wk, null) : actions.moveWeek(task.id, sub.id, null))}
        onTags={(tg) => actions.setTags(task.id, sub.id, tg)}
        onUnplan={() => actions.moveWeek(task.id, sub.id, null)}
        onDelete={() => actions.remove(task.id, sub.id)}
        onUp={() => actions.nudgeInTimeline(sub.id, -1)}
        onDown={() => actions.nudgeInTimeline(sub.id, 1)}
        canUp={!first}
        canDown={!lastInWeek}
        onOpen={onOpen}
        expanded={showHist}
        hint={last ? `Last edit: ${actorName(last.actor)} ${last.summary} · ${when(last.at)}` : undefined}
      />
      <Collapse open={showHist}>
        <div className="meta">
          <Notes value={sub.notes} onSave={(v) => actions.setNotes(task.id, sub.id, v)} />
          <ItemHistory itemId={sub.id} tick={tick} />
        </div>
      </Collapse>
    </div>
  );
}

/** Footer of a week: pick unplanned subtasks to schedule here, and carry unfinished work forward. */
function WeekFooter({ week, now, unplanned, unfinished, onPick, onRoll }: {
  week: WeekKey;
  now: WeekKey;
  unplanned: Entry[];
  unfinished: number;
  onPick: (e: Entry) => void;
  onRoll: () => void;
}) {
  const [open, setOpen] = useState(false);
  const byTask = new Map<string, Entry[]>();
  for (const e of unplanned) byTask.set(e.task.id, [...(byTask.get(e.task.id) ?? []), e]);
  return (
    <div className="week-foot">
      <div className="week-foot-actions">
        <button type="button" className="btn ghost small" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          {open ? "Close" : "+ Add task"}
        </button>
        {week <= now && unfinished > 0 && (
          <button type="button" className="btn ghost small" onClick={onRoll} title="Move everything not done to the next week">
            Move {unfinished} unfinished to next week →
          </button>
        )}
      </div>
      <Collapse open={open}>
        <div className="picker">
          {unplanned.length === 0 ? (
            <p className="picker-empty">No unplanned subtasks. Add subtasks in the Tasks tab and leave their week as Unplanned.</p>
          ) : (
            [...byTask.values()].map((list) => (
              <div key={list[0].task.id} className="picker-group">
                <div className="picker-task">{list[0].task.title}</div>
                {list.map((e) => (
                  <button
                    key={e.sub.id}
                    type="button"
                    className="picker-item"
                    onClick={() => {
                      onPick(e);
                      if (unplanned.length === 1) setOpen(false);
                    }}
                  >
                    <span>+</span> {e.sub.title}
                  </button>
                ))}
              </div>
            ))
          )}
        </div>
      </Collapse>
    </div>
  );
}

function WeekProgress({ entries, now }: { entries: Entry[]; now: WeekKey }) {
  const wk = entries.filter((e) => locWeek(e.sub) === now);
  const done = wk.filter((e) => e.sub.doneWeek).length;
  const pct = wk.length ? Math.round((done / wk.length) * 100) : 0;
  const all = wk.length > 0 && done === wk.length;
  const line = !wk.length
    ? "Nothing planned this week yet."
    : all
      ? "Everything done this week. Great work!"
      : done === 0
        ? "Fresh week. Pick one task and get the first win."
        : `${wk.length - done} to go. Keep the momentum.`;
  return (
    <div className={"progress" + (all ? " all" : "")}>
      <div className="progress-top">
        <strong>
          This week: {done} of {wk.length} done
        </strong>
        <span>{line}</span>
      </div>
      <div className="bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <i style={{ width: pct + "%" }} />
      </div>
    </div>
  );
}

export default function TimelineView({
  tasks,
  actions,
  now,
  events,
  last,
  tick,
}: {
  tasks: Task[];
  actions: Actions;
  now: WeekKey;
  events: ActivityEvent[];
  last: Record<string, ActivityEvent>;
  tick: number;
}) {
  // Exactly where a drop would land: in `week`, before item `before` (null = at the end).
  const [target, setTarget] = useState<{ week: WeekKey; before: string | null } | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [openSub, setOpenSub] = useState<string | null>(null); // only one subtask expanded at a time
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  useEffect(() => {
    try {
      setCollapsed(new Set(JSON.parse(localStorage.getItem("collapsedWeeks") ?? "[]")));
    } catch {}
  }, []);
  const toggleWeek = (w: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      next.has(w) ? next.delete(w) : next.add(w);
      try {
        localStorage.setItem("collapsedWeeks", JSON.stringify([...next]));
      } catch {}
      return next;
    });
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor)
  );

  const entries = useMemo<Entry[]>(
    () => tasks.flatMap((task) => task.subtasks.map((sub) => ({ task, sub }))),
    [tasks]
  );

  const months = useMemo(() => {
    const nowM = monthKey(now);
    let lo = nowM;
    let hi = addMonths(nowM, 2);
    for (const { sub } of entries) {
      for (const w of [sub.startWeek, locWeek(sub)]) {
        if (!w) continue;
        const m = monthKey(w);
        if (m < lo) lo = m;
        if (m > hi) hi = m;
      }
    }
    return monthRange(lo, hi);
  }, [entries, now]);

  const inWeek = (w: WeekKey) =>
    entries.filter((e) => locWeek(e.sub) === w).sort((a, b) => a.sub.tlOrder - b.sub.tlOrder);
  const ghosts = (w: WeekKey) => entries.filter((e) => e.sub.startWeek === w && locWeek(e.sub) && locWeek(e.sub) !== w);
  const unplanned = entries.filter((e) => !locWeek(e.sub));

  /** Work out the insertion point from the pointer: upper half of a row = before it, lower half = after it. */
  const dropTarget = (e: DragMoveEvent | DragOverEvent | DragEndEvent) => {
    const { over, active } = e;
    if (!over) return null;
    const id = String(over.id);
    if (id.startsWith(WEEK)) return { week: id.slice(WEEK.length), before: null };
    const t = entries.find((x) => x.sub.id === id);
    if (!t || id === String(active.id)) return null;
    const week = locWeek(t.sub);
    if (!week) return null;
    const ev = e.activatorEvent as Partial<PointerEvent>;
    const tr = active.rect.current.translated;
    const y = typeof ev.clientY === "number" ? ev.clientY + e.delta.y : tr ? tr.top + tr.height / 2 : null;
    if (y === null || y < over.rect.top + over.rect.height / 2) return { week, before: id };
    const rest = inWeek(week).filter((x) => x.sub.id !== active.id);
    const i = rest.findIndex((x) => x.sub.id === id);
    return { week, before: rest[i + 1]?.sub.id ?? null };
  };

  const end = (e: DragEndEvent) => {
    const t = dropTarget(e);
    setTarget(null);
    setActiveId(null);
    const a = entries.find((x) => x.sub.id === e.active.id);
    if (t && a) actions.moveInTimeline(a.task.id, a.sub.id, t.week, t.before);
  };

  if (entries.length === 0)
    return (
      <>
        <ActivityFeed events={events} />
        <p className="empty">No subtasks yet. Add subtasks in the Tasks tab, then schedule them here with "+ Add task" on any week.</p>
      </>
    );

  const activeEntry = entries.find((e) => e.sub.id === activeId);

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collision}
      onDragStart={(e) => setActiveId(String(e.active.id))}
      onDragMove={(e) => setTarget(dropTarget(e))}
      onDragOver={(e) => setTarget(dropTarget(e))}
      onDragCancel={() => {
        setTarget(null);
        setActiveId(null);
      }}
      onDragEnd={end}
    >
      <WeekProgress entries={entries} now={now} />
      <ActivityFeed events={events} />
      {months.map((m) => {
        const inMonth = entries.filter((e) => { const l = locWeek(e.sub); return !!l && monthKey(l) === m; });
        const doneCount = inMonth.filter((e) => e.sub.doneWeek).length;
        return (
          <section key={m} className="month">
            <h2>
              {monthLabel(m)}
              <small>
                {doneCount}/{inMonth.length} done
              </small>
            </h2>
            {weeksOfMonth(m).map((w) => {
              const list = inWeek(w);
              const gl = ghosts(w);
              const shut = collapsed.has(w);
              return (
                <WeekBox
                  key={w}
                  id={w}
                  className={`week ${list.length === 0 && gl.length === 0 ? "is-empty" : ""} ${w === now ? "current" : ""}`}
                >
                  <h3>
                    <button
                      type="button"
                      className="week-toggle"
                      aria-expanded={!shut}
                      onClick={() => toggleWeek(w)}
                      title={shut ? "Expand week" : "Collapse week"}
                    >
                      <span className="chev">{shut ? "▸" : "▾"}</span>
                      Week {w.slice(-1)} <span>({rangeLabel(w)})</span>
                      {w === now && <em>this week</em>}
                      {shut && list.length > 0 && (
                        <span className="week-count">
                          {list.filter((e) => e.sub.doneWeek).length}/{list.length} done
                        </span>
                      )}
                    </button>
                  </h3>
                  <Collapse open={!shut}>
                    <>
                  {list.length === 0 && gl.length === 0 && <div className="drop-empty">Empty</div>}
                  {list.map((entry, i) => (
                    <Fragment key={entry.sub.id}>
                      {activeId && target?.week === w && target.before === entry.sub.id && <div className="drop-line" />}
                      <TlItem open={openSub === entry.sub.id} onOpen={() => setOpenSub((o) => (o === entry.sub.id ? null : entry.sub.id))} first={i === 0} lastInWeek={i === list.length - 1} entry={entry} now={now} actions={actions} last={last[entry.sub.id]} tick={tick} />
                    </Fragment>
                  ))}
                  {activeId && target?.week === w && target.before === null && <div className="drop-line" />}
                  {gl.map(({ task, sub }) => (
                    <div key={"g" + sub.id} className="ghost">
                      ↗ <b>{sub.title}</b> started here —{" "}
                      {sub.doneWeek ? `completed ${shortLabel(sub.doneWeek)}` : `moved to ${sub.plannedWeek ? shortLabel(sub.plannedWeek) : "unplanned"}`}
                      <span className="ptag">{task.title}</span>
                    </div>
                  ))}
                  <WeekFooter
                    week={w}
                    now={now}
                    unplanned={unplanned}
                    unfinished={list.filter((e) => !e.sub.doneWeek).length}
                    onPick={(e) => actions.moveInTimeline(e.task.id, e.sub.id, w, null)}
                    onRoll={() => actions.rollOver(w)}
                  />
                    </>
                  </Collapse>
                </WeekBox>
              );
            })}
          </section>
        );
      })}
      <DragOverlay>
        {activeEntry ? <div className="row overlay">{activeEntry.sub.title}</div> : null}
      </DragOverlay>
    </DndContext>
  );
}
