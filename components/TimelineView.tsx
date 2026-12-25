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
import { Task, TlEntry as Entry, locWeek, tlEntries } from "@/lib/types";
import { Actions } from "@/lib/store";
import { WeekKey, addMonths, monthKey, monthLabel, monthRange, rangeLabel, shortLabel, weeksOfMonth } from "@/lib/weeks";
import Notes from "./Notes";
import Comments from "./Comments";
import { useComments } from "./CommentsContext";
import ItemRow from "./ItemRow";
import Collapse from "./Collapse";
import ActivityFeed, { ItemHistory } from "./ActivityFeed";
import { actorName, type ActivityEvent } from "@/lib/activity";
import { when } from "@/lib/useActivity";

const WEEK = "week:";
const GRP = "grp:";

/** Split a week's ordered list into runs of neighbouring subtasks that share a parent task. */
function runsOf(list: Entry[]): Entry[][] {
  const out: Entry[][] = [];
  for (const e of list) {
    const cur = out[out.length - 1];
    if (cur && cur[0].task.id === e.task.id) cur.push(e);
    else out.push([e]);
  }
  return out;
}

/** A stable accent colour per task. */
function taskHue(id: string) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 360;
  return h;
}

function TlGroup({ id, run, shut, onToggle, children }: { id: string; run: Entry[]; shut: boolean; onToggle: () => void; children: ReactNode }) {
  const movable = run.some((e) => !e.item.doneWeek);
  const drag = useDraggable({ id, disabled: !movable });
  const done = run.filter((e) => e.item.doneWeek).length;
  const hue = taskHue(run[0].task.id);
  return (
    <div
      ref={drag.setNodeRef}
      className={`tl-group ${shut ? "shut" : ""}`}
      style={{ "--g": `hsl(${hue} 65% 45%)`, "--gbg": `hsl(${hue} 80% 97%)`, opacity: drag.isDragging ? 0.35 : 1 } as React.CSSProperties}
    >
      <div className="tl-group-head" onClick={onToggle} role="button" aria-expanded={!shut} title={shut ? "Expand group" : "Collapse group"}>
        {movable ? (
          <span className="handle" ref={drag.setActivatorNodeRef} title="Drag the whole group" onClick={(e) => e.stopPropagation()} {...drag.attributes} {...drag.listeners}>
            ⠿
          </span>
        ) : (
          <span className="handle off">⠿</span>
        )}
        <span className="chev">{shut ? "▸" : "▾"}</span>
        <b className="g-title">{run[0].task.title}</b>
        <span className="g-meta">
          {run.length} subtasks · {done}/{run.length} done
        </span>
      </div>
      <Collapse open={!shut}>
        <div className="tl-group-body">{children}</div>
      </Collapse>
    </div>
  );
}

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

function TlItem({ entry, now, actions, last, tick, first, lastInWeek, hideTag, open: showHist, onOpen }: { hideTag?: boolean; open: boolean; onOpen: () => void; first: boolean; lastInWeek: boolean; entry: Entry; now: WeekKey; actions: Actions; last?: ActivityEvent; tick: number }) {
  const { task, sub, item } = entry;
  const { setFocusId } = useComments();
  const done = !!item.doneWeek;
  const drag = useDraggable({ id: item.id, disabled: done });
  const drop = useDroppable({ id: item.id });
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
        item={item}
        className={sub ? undefined : "tl-task"}
        now={now}
        lead={handle}
        tag={hideTag || !sub ? undefined : <span className="ptag">{task.title}</span>}
        onToggle={() => actions.toggle(task.id, sub?.id)}
        onRename={(t) => actions.rename(task.id, sub?.id, t)}
        onMove={(wk) => (wk ? actions.moveInTimeline(item.id, wk, null) : actions.moveWeek(task.id, sub?.id, null))}
        onTags={(tg) => actions.setTags(task.id, sub?.id, tg)}
        onUnplan={() => actions.moveWeek(task.id, sub?.id, null)}
        onComment={() => {
          if (!showHist) onOpen();
          setFocusId(item.id);
        }}
        onDelete={() => (sub || confirm(`Delete "${task.title}"${task.subtasks.length ? " and its subtasks" : ""}?`)) && actions.remove(task.id, sub?.id)}
        onUp={() => actions.nudgeInTimeline(item.id, -1)}
        onDown={() => actions.nudgeInTimeline(item.id, 1)}
        canUp={!first}
        canDown={!lastInWeek}
        onOpen={onOpen}
        expanded={showHist}
        hint={last ? `Last edit: ${actorName(last.actor)} ${last.summary} · ${when(last.at)}` : undefined}
      />
      <Collapse open={showHist}>
        <div className="meta">
          <Notes value={item.notes} onSave={(v) => actions.setNotes(task.id, sub?.id, v)} />
          <Comments itemId={item.id} />
          <ItemHistory itemId={item.id} tick={tick} />
        </div>
      </Collapse>
    </div>
  );
}

/** Footer of a week: pick unplanned items to schedule here, and carry unfinished work forward. */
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
  // Tasks without subtasks share one group, listed first.
  const whole = unplanned.filter((e) => !e.sub);
  if (whole.length) byTask.set("", whole);
  for (const e of unplanned) if (e.sub) byTask.set(e.task.id, [...(byTask.get(e.task.id) ?? []), e]);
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
            <p className="picker-empty">Nothing unplanned. Add tasks or subtasks in the Tasks tab and leave their week as Unplanned.</p>
          ) : (
            [...byTask].map(([key, list]) => (
              <div key={key} className="picker-group">
                <div className="picker-task">{key ? list[0].task.title : "Tasks"}</div>
                {list.map((e) => (
                  <button
                    key={e.item.id}
                    type="button"
                    className="picker-item"
                    onClick={() => {
                      onPick(e);
                      if (unplanned.length === 1) setOpen(false);
                    }}
                  >
                    <span>+</span> {e.item.title}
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
  const wk = entries.filter((e) => locWeek(e.item) === now);
  const done = wk.filter((e) => e.item.doneWeek).length;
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
  const [shutGroups, setShutGroups] = useState<Set<string>>(new Set());
  const toggleGroup = (g: string) =>
    setShutGroups((prev) => {
      const next = new Set(prev);
      next.has(g) ? next.delete(g) : next.add(g);
      return next;
    });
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
    () => tlEntries(tasks),
    [tasks]
  );

  const months = useMemo(() => {
    const nowM = monthKey(now);
    let lo = nowM;
    let hi = addMonths(nowM, 2);
    for (const { item } of entries) {
      for (const w of [item.startWeek, locWeek(item)]) {
        if (!w) continue;
        const m = monthKey(w);
        if (m < lo) lo = m;
        if (m > hi) hi = m;
      }
    }
    return monthRange(lo, hi);
  }, [entries, now]);

  const inWeek = (w: WeekKey) =>
    entries.filter((e) => locWeek(e.item) === w).sort((a, b) => a.order - b.order);
  const ghosts = (w: WeekKey) => entries.filter((e) => e.item.startWeek === w && locWeek(e.item) && locWeek(e.item) !== w);
  const unplanned = entries.filter((e) => !locWeek(e.item));

  // Every multi-subtask run, by group id, so a whole group can be dragged.
  const groups = useMemo(() => {
    const byWeek = new Map<string, Entry[]>();
    for (const e of entries) {
      const w = locWeek(e.item);
      if (w) byWeek.set(w, [...(byWeek.get(w) ?? []), e]);
    }
    const m = new Map<string, Entry[]>();
    for (const list of byWeek.values())
      for (const run of runsOf(list.sort((a, b) => a.order - b.order)))
        if (run.length > 1) m.set(GRP + run[0].item.id, run);
    return m;
  }, [entries]);

  /** Work out the insertion point from the pointer: upper half of a row = before it, lower half = after it. */
  const dropTarget = (e: DragMoveEvent | DragOverEvent | DragEndEvent) => {
    const { over, active } = e;
    if (!over) return null;
    const id = String(over.id);
    if (id.startsWith(WEEK)) return { week: id.slice(WEEK.length), before: null };
    const moving = new Set((groups.get(String(active.id)) ?? []).map((x) => x.item.id).concat(String(active.id)));
    const t = entries.find((x) => x.item.id === id);
    if (!t || moving.has(id)) return null;
    const week = locWeek(t.item);
    if (!week) return null;
    const ev = e.activatorEvent as Partial<PointerEvent>;
    const tr = active.rect.current.translated;
    const y = typeof ev.clientY === "number" ? ev.clientY + e.delta.y : tr ? tr.top + tr.height / 2 : null;
    if (y === null || y < over.rect.top + over.rect.height / 2) return { week, before: id };
    const rest = inWeek(week).filter((x) => !moving.has(x.item.id));
    const i = rest.findIndex((x) => x.item.id === id);
    return { week, before: rest[i + 1]?.item.id ?? null };
  };

  const end = (e: DragEndEvent) => {
    const t = dropTarget(e);
    setTarget(null);
    setActiveId(null);
    const grp = groups.get(String(e.active.id));
    if (t && grp) {
      for (const x of grp) if (!x.item.doneWeek) actions.moveInTimeline(x.item.id, t.week, t.before);
      return;
    }
    const a = entries.find((x) => x.item.id === e.active.id);
    if (t && a) actions.moveInTimeline(a.item.id, t.week, t.before);
  };

  if (entries.length === 0)
    return (
      <>
        <ActivityFeed events={events} />
        <p className="empty">No tasks yet. Add some in the Tasks tab, then schedule them here with "+ Add task" on any week.</p>
      </>
    );

  const activeEntry = entries.find((e) => e.item.id === activeId);
  const activeGroup = activeId ? groups.get(activeId) : undefined;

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
        const inMonth = entries.filter((e) => { const l = locWeek(e.item); return !!l && monthKey(l) === m; });
        const doneCount = inMonth.filter((e) => e.item.doneWeek).length;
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
                          {list.filter((e) => e.item.doneWeek).length}/{list.length} done
                        </span>
                      )}
                    </button>
                  </h3>
                  <Collapse open={!shut}>
                    <>
                  {list.length === 0 && gl.length === 0 && <div className="drop-empty">Empty</div>}
                  {(() => {
                    let idx = 0;
                    const row = (entry: Entry, i: number, hideTag: boolean) => (
                      <Fragment key={entry.item.id}>
                        {activeId && target?.week === w && target.before === entry.item.id && <div className="drop-line" />}
                        <TlItem hideTag={hideTag} open={openSub === entry.item.id} onOpen={() => setOpenSub((o) => (o === entry.item.id ? null : entry.item.id))} first={i === 0} lastInWeek={i === list.length - 1} entry={entry} now={now} actions={actions} last={last[entry.item.id]} tick={tick} />
                      </Fragment>
                    );
                    return runsOf(list).map((run) => {
                      const start = idx;
                      idx += run.length;
                      if (run.length === 1) return row(run[0], start, false);
                      const gid = GRP + run[0].item.id;
                      return (
                        <TlGroup key={gid} id={gid} run={run} shut={shutGroups.has(gid)} onToggle={() => toggleGroup(gid)}>
                          {run.map((entry, k) => row(entry, start + k, true))}
                        </TlGroup>
                      );
                    });
                  })()}
                  {activeId && target?.week === w && target.before === null && <div className="drop-line" />}
                  {gl.map(({ task, sub, item }) => (
                    <div key={"g" + item.id} className="ghost">
                      ↗ <b>{item.title}</b> started here —{" "}
                      {item.doneWeek ? `completed ${shortLabel(item.doneWeek)}` : `moved to ${item.plannedWeek ? shortLabel(item.plannedWeek) : "unplanned"}`}
                      {sub && <span className="ptag">{task.title}</span>}
                    </div>
                  ))}
                  <WeekFooter
                    week={w}
                    now={now}
                    unplanned={unplanned}
                    unfinished={list.filter((e) => !e.item.doneWeek).length}
                    onPick={(e) => actions.moveInTimeline(e.item.id, w, null)}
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
        {activeGroup ? (
          <div className="row overlay">
            {activeGroup[0].task.title} · {activeGroup.length} subtasks
          </div>
        ) : activeEntry ? (
          <div className="row overlay">{activeEntry.item.title}</div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
