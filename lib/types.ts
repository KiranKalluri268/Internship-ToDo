import type { WeekKey } from "./weeks";

export interface Item {
  id: string;
  title: string;
  /** Week it originally started in (never changes). */
  startWeek: WeekKey;
  /** Week it is currently planned for (differs from startWeek when moved). */
  plannedWeek: WeekKey;
  /** Week it was completed in, or null if not complete. */
  doneWeek: WeekKey | null;
}

export interface Subtask extends Item {
  /** Order within a timeline week. */
  tlOrder: number;
}

export interface Task extends Item {
  subtasks: Subtask[];
  open: boolean;
}

/** The week an item currently sits in on the timeline. */
export const locWeek = (i: Item): WeekKey => i.doneWeek ?? i.plannedWeek;
