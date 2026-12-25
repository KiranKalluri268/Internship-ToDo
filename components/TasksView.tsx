"use client";

import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, DragEndEvent } from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { ReactNode } from "react";
import { Subtask, Task } from "@/lib/types";
import { Actions } from "@/lib/store";
import { WeekKey } from "@/lib/weeks";
import AddForm from "./AddForm";
import { useState } from "react";
import ItemRow from "./ItemRow";
import Collapse from "./Collapse";
import { ItemHistory } from "./ActivityFeed";
import Notes from "./Notes";
import Comments from "./Comments";
import { useComments } from "./CommentsContext";
import { SortableBox } from "./Sortable";

function useDndSensors() {
  return useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );
}

function SubItem({ sub, handle, tick, open, onToggleOpen, onNotes, ...rest }: Omit<React.ComponentProps<typeof ItemRow>, "item" | "lead"> & { sub: Subtask; handle: ReactNode; tick: number; open: boolean; onToggleOpen: () => void; onNotes: (v: string) => void }) {
  return (
    <>
      <ItemRow {...rest} item={sub} lead={handle} className="sub-row" showWeek onOpen={onToggleOpen} expanded={open} />
      <Collapse open={open}>
        <div className="meta">
          <Notes value={sub.notes} onSave={onNotes} />
          <Comments itemId={sub.id} />
          <ItemHistory itemId={sub.id} tick={tick} />
        </div>
      </Collapse>
    </>
  );
}

export default function TasksView({ tasks, actions, now, tick }: { tasks: Task[]; actions: Actions; now: WeekKey; tick: number }) {
  const [openSub, setOpenSub] = useState<string | null>(null); // only one subtask expanded at a time
  const { setFocusId } = useComments();
  const outer = useDndSensors();
  const inner = useDndSensors();

  const onTaskEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    actions.reorderTasks(
      tasks.findIndex((t) => t.id === active.id),
      tasks.findIndex((t) => t.id === over.id)
    );
  };

  const onSubEnd = (t: Task) => ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    actions.reorderSubs(
      t.id,
      t.subtasks.findIndex((s) => s.id === active.id),
      t.subtasks.findIndex((s) => s.id === over.id)
    );
  };

  return (
    <div>
      <AddForm placeholder="New task…" now={now} onAdd={actions.addTask} />
      {tasks.length === 0 && <p className="empty">No tasks yet. Add one above.</p>}
      <DndContext sensors={outer} collisionDetection={closestCenter} onDragEnd={onTaskEnd}>
        <SortableContext items={tasks.map((t) => t.id)} strategy={verticalListSortingStrategy}>
          {tasks.map((t, ti) => {
            const doneSubs = t.subtasks.filter((s) => s.doneWeek).length;
            return (
              <SortableBox key={t.id} id={t.id} className="card">
                {(handle) => (
                  <>
                    <ItemRow
                      item={t}
                      now={now}
                      showWeek
                      onOpen={() => actions.toggleOpen(t.id)}
                      expanded={t.open}
                      className="task-row"
                      lead={
                        <>
                          {handle}
                          <button className="ic" onClick={() => actions.toggleOpen(t.id)} title="Expand / collapse">
                            {t.open ? "▾" : "▸"}
                          </button>
                        </>
                      }
                      tag={
                        t.subtasks.length > 0 ? (
                          <span className="count">
                            {doneSubs}/{t.subtasks.length} subtasks
                          </span>
                        ) : null
                      }
                      onToggle={() => actions.toggle(t.id)}
                      onRename={(title) => actions.rename(t.id, undefined, title)}
                      onMove={(w) => actions.moveWeek(t.id, undefined, w)}
                      onTags={(tg) => actions.setTags(t.id, undefined, tg)}
                      onComment={() => {
                        if (!t.open) actions.toggleOpen(t.id);
                        setFocusId(t.id);
                      }}
                      onDelete={() => confirm(`Delete "${t.title}" and its subtasks?`) && actions.remove(t.id)}
                      onUp={() => actions.reorderTasks(ti, ti - 1)}
                      onDown={() => actions.reorderTasks(ti, ti + 1)}
                      canUp={ti > 0}
                      canDown={ti < tasks.length - 1}
                    />
                    <Collapse open={t.open}>
                      <div className="subs">
                        <div className="task-notes">
                          <Notes value={t.notes} onSave={(v) => actions.setNotes(t.id, undefined, v)} />
                          <Comments itemId={t.id} />
                        </div>
                        <DndContext sensors={inner} collisionDetection={closestCenter} onDragEnd={onSubEnd(t)}>
                          <SortableContext items={t.subtasks.map((s) => s.id)} strategy={verticalListSortingStrategy}>
                            {t.subtasks.map((s, si) => (
                              <SortableBox key={s.id} id={s.id}>
                                {(h) => (
                                  <SubItem
                                    sub={s}
                                    handle={h}
                                    now={now}
                                    tick={tick}
                                    open={openSub === s.id}
                                    onToggleOpen={() => setOpenSub((o) => (o === s.id ? null : s.id))}
                                    onNotes={(v) => actions.setNotes(t.id, s.id, v)}
                                    onToggle={() => actions.toggle(t.id, s.id)}
                                    onRename={(title) => actions.rename(t.id, s.id, title)}
                                    onMove={(w) => actions.moveWeek(t.id, s.id, w)}
                                    onTags={(tg) => actions.setTags(t.id, s.id, tg)}
                                    onComment={() => {
                                      setOpenSub(s.id);
                                      setFocusId(s.id);
                                    }}
                                    onDelete={() => actions.remove(t.id, s.id)}
                                    onUp={() => actions.reorderSubs(t.id, si, si - 1)}
                                    onDown={() => actions.reorderSubs(t.id, si, si + 1)}
                                    canUp={si > 0}
                                    canDown={si < t.subtasks.length - 1}
                                  />
                                )}
                              </SortableBox>
                            ))}
                          </SortableContext>
                        </DndContext>
                        <AddForm
                          compact
                          placeholder="Add subtask…"
                          // The first subtask replaces the task on the timeline, so start from the task's week.
                          defaultWeek={!t.subtasks.length && !t.doneWeek ? t.plannedWeek : null}
                          now={now}
                          onAdd={(title, week) => actions.addSub(t.id, title, week)}
                        />
                      </div>
                    </Collapse>
                  </>
                )}
              </SortableBox>
            );
          })}
        </SortableContext>
      </DndContext>
    </div>
  );
}
