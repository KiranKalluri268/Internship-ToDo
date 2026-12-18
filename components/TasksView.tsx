"use client";

import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, DragEndEvent } from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { Task } from "@/lib/types";
import { Actions } from "@/lib/store";
import { WeekKey } from "@/lib/weeks";
import AddForm from "./AddForm";
import ItemRow from "./ItemRow";
import { SortableBox } from "./Sortable";

function useDndSensors() {
  return useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );
}

export default function TasksView({ tasks, actions, now }: { tasks: Task[]; actions: Actions; now: WeekKey }) {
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
                      onDelete={() => confirm(`Delete "${t.title}" and its subtasks?`) && actions.remove(t.id)}
                      onUp={() => actions.reorderTasks(ti, ti - 1)}
                      onDown={() => actions.reorderTasks(ti, ti + 1)}
                      canUp={ti > 0}
                      canDown={ti < tasks.length - 1}
                    />
                    {t.open && (
                      <div className="subs">
                        <DndContext sensors={inner} collisionDetection={closestCenter} onDragEnd={onSubEnd(t)}>
                          <SortableContext items={t.subtasks.map((s) => s.id)} strategy={verticalListSortingStrategy}>
                            {t.subtasks.map((s, si) => (
                              <SortableBox key={s.id} id={s.id}>
                                {(h) => (
                                  <ItemRow
                                    item={s}
                                    now={now}
                                    showWeek
                                    className="sub-row"
                                    lead={h}
                                    onToggle={() => actions.toggle(t.id, s.id)}
                                    onRename={(title) => actions.rename(t.id, s.id, title)}
                                    onMove={(w) => actions.moveWeek(t.id, s.id, w)}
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
                          now={now}
                          onAdd={(title, week) => actions.addSub(t.id, title, week)}
                        />
                      </div>
                    )}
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
