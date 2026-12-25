import type { WeekKey } from "./weeks";

export interface Item {
  id: string;
  title: string;
  /** Week it was first planned for, or null if it has never been planned. */
  startWeek: WeekKey | null;
  /** Week it is currently planned for, or null while unplanned (not on the timeline). */
  plannedWeek: WeekKey | null;
  /** Week it was completed in, or null if not complete. */
  doneWeek: WeekKey | null;
  /** Free-text details. */
  notes?: string;
  /** Short labels. */
  tags?: string[];
}

export interface Subtask extends Item {
  /** Order within a timeline week. */
  tlOrder: number;
}

export interface Task extends Item {
  subtasks: Subtask[];
  /** Order within a timeline week, used while the task has no subtasks. */
  tlOrder?: number;
  open: boolean;
}

/** The week an item currently sits in on the timeline, or null if it isn't on it. */
export const locWeek = (i: Item): WeekKey | null => i.doneWeek ?? i.plannedWeek;

/** One row of the timeline: a subtask, or a whole task that has no subtasks. */
export interface TlEntry {
  task: Task;
  sub?: Subtask;
  /** The subtask, or the task itself. */
  item: Item;
  order: number;
}

/** Everything that can sit on the timeline. A task is represented by its subtasks once it has any. */
export const tlEntries = (tasks: Task[]): TlEntry[] =>
  tasks.flatMap((task): TlEntry[] =>
    task.subtasks.length
      ? task.subtasks.map((sub) => ({ task, sub, item: sub, order: sub.tlOrder }))
      : [{ task, item: task, order: task.tlOrder ?? Number.MAX_SAFE_INTEGER }] // never ordered: last
  );
