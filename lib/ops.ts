// Pure task operations used by the MCP server. All functions return a new tasks array.
import type { ThreadInfo } from "./comments";
import { Task, Subtask, Item, locWeek, withoutSub } from "./types";
import { cleanTags } from "./tags";
import { WeekKey, mk, parse, shortLabel, shiftWeek } from "./weeks";

export { shiftWeek };
export class UserError extends Error {}

const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** Current week in the app's timezone (APP_TZ, default Asia/Kolkata). */
export function nowWeek(date = new Date()): WeekKey {
  const tz = process.env.APP_TZ || "Asia/Kolkata";
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" })
    .formatToParts(date)
    .reduce<Record<string, string>>((a, p) => ((a[p.type] = p.value), a), {});
  return mk(+parts.year, +parts.month - 1, Math.min(4, Math.ceil(+parts.day / 7)));
}

/** Accepts "2026-12-3", "Dec W3", "Dec 2026 W3", "this week", "next week", "last week", "+2 weeks". */
export function parseWeek(input: string, now = nowWeek()): WeekKey {
  const s = input.trim().toLowerCase();
  if (/^\d{4}-\d{2}-[1-4]$/.test(s)) return s;
  if (["this week", "current", "now", "this"].includes(s)) return now;
  if (s === "next week" || s === "next") return shiftWeek(now, 1);
  if (s === "last week" || s === "previous week") return shiftWeek(now, -1);
  let r = s.match(/^([+-]\d+)\s*weeks?$/);
  if (r) return shiftWeek(now, parseInt(r[1], 10));
  r = s.match(/^([a-z]{3})[a-z]*\.?\s*(\d{4})?\s*,?\s*(?:w|wk|week)\s*-?\s*([1-4])$/);
  if (r) {
    const mi = MONTHS.indexOf(r[1]);
    if (mi >= 0) {
      const cur = parse(now);
      // No year given: a month earlier than the current one means next year.
      const y = r[2] ? +r[2] : mi < cur.m ? cur.y + 1 : cur.y;
      return mk(y, mi, +r[3]);
    }
  }
  throw new UserError(`Couldn't understand week "${input}". Use e.g. "2026-12-3", "Dec W3", "this week", "next week", "+2 weeks".`);
}

export const weekLabel = (k: WeekKey | null) => (k ? `${shortLabel(k)} (${k})` : "unplanned");

const NONE = ["none", "unplanned", "no week", "unschedule", "backlog"];
/** Like parseWeek, but "none"/"unplanned" gives null. */
export function parseWeekOrNone(input: string, now = nowWeek()): WeekKey | null {
  return NONE.includes(input.trim().toLowerCase()) ? null : parseWeek(input, now);
}

type Found = { task: Task; sub?: Subtask };

export function find(tasks: Task[], ref: string, parentRef?: string): Found {
  const q = ref.trim().toLowerCase();
  let scope = tasks;
  if (parentRef) {
    const p = find(tasks, parentRef);
    if (p.sub) throw new UserError(`"${parentRef}" is a subtask, not a task.`);
    scope = [p.task];
  }
  const all: Found[] = scope.flatMap((t) => [{ task: t }, ...t.subtasks.map((s) => ({ task: t, sub: s }))]);
  const byId = all.filter((f) => (f.sub ?? f.task).id === ref);
  if (byId.length) return byId[0];
  const exact = all.filter((f) => (f.sub ?? f.task).title.toLowerCase() === q);
  const hits = exact.length ? exact : all.filter((f) => (f.sub ?? f.task).title.toLowerCase().includes(q));
  if (hits.length === 1) return hits[0];
  if (hits.length === 0) throw new UserError(`No task or subtask matches "${ref}". Use list_tasks to see ids.`);
  throw new UserError(
    `"${ref}" is ambiguous. Matches: ` +
      hits.map((f) => `${(f.sub ?? f.task).id} ("${(f.sub ?? f.task).title}"${f.sub ? ` in "${f.task.title}"` : ""})`).join("; ") +
      ". Retry with an id."
  );
}

const patch = (tasks: Task[], f: Found, fn: (i: Item) => Item): Task[] =>
  tasks.map((t) =>
    t.id !== f.task.id
      ? t
      : f.sub
      ? { ...t, subtasks: t.subtasks.map((s) => (s.id === f.sub!.id ? (fn(s) as Subtask) : s)) }
      : (fn(t) as Task)
  );

const name = (f: Found) => `"${(f.sub ?? f.task).title}"`;

export function addTask(tasks: Task[], title: string, week: WeekKey | null) {
  const t: Task = { id: uid(), title: title.trim(), startWeek: week, plannedWeek: week, doneWeek: null, subtasks: [], open: true };
  return { tasks: [...tasks, t], message: `Added task "${t.title}" (${t.id}) ${week ? ` starting ${weekLabel(week)}` : " (unplanned)"}.` };
}

export function addSubtask(tasks: Task[], parentRef: string, title: string, chosen?: WeekKey | null) {
  const p = find(tasks, parentRef);
  if (p.sub) throw new UserError(`"${parentRef}" is a subtask; subtasks can't be nested.`);
  // The first subtask replaces the task on the timeline, so by default it takes over the task's week and place.
  const first = !p.task.subtasks.length && !p.task.doneWeek;
  const week = chosen !== undefined ? chosen : first ? p.task.plannedWeek : null;
  const order = first && week && week === p.task.plannedWeek ? p.task.tlOrder : undefined;
  const s: Subtask = {
    id: uid(), title: title.trim(), startWeek: week, plannedWeek: week, doneWeek: null, tlOrder: order ?? Date.now(),
  };
  return {
    tasks: tasks.map((t) => (t.id === p.task.id ? { ...t, open: true, subtasks: [...t.subtasks, s] } : t)),
    message: `Added subtask "${s.title}" (${s.id}) to "${p.task.title}"${week ? ` starting ${weekLabel(week)}` : " (unplanned)"}.`,
  };
}

export function setDone(tasks: Task[], ref: string, done: boolean, now: WeekKey, parentRef?: string) {
  const f = find(tasks, ref, parentRef);
  const item = f.sub ?? f.task;
  if (done && item.doneWeek) throw new UserError(`${name(f)} is already done (${weekLabel(item.doneWeek)}).`);
  if (!done && !item.doneWeek) throw new UserError(`${name(f)} isn't marked done.`);
  return {
    tasks: patch(tasks, f, (i) => ({ ...i, doneWeek: done ? now : null })),
    message: done ? `Marked ${name(f)} done in ${weekLabel(now)}.` : `Marked ${name(f)} as not done.`,
  };
}

export function moveToWeek(tasks: Task[], ref: string, week: WeekKey | null, parentRef?: string) {
  const f = find(tasks, ref, parentRef);
  const item = f.sub ?? f.task;
  if (item.doneWeek) throw new UserError(`${name(f)} is done; mark it not done before moving it.`);
  return {
    tasks: patch(tasks, f, (i) => ({ ...i, plannedWeek: week, startWeek: i.startWeek ?? week })),
    message: week
      ? `Moved ${name(f)} from ${weekLabel(item.plannedWeek)} to ${weekLabel(week)}${
          item.startWeek && week !== item.startWeek ? ` (started ${weekLabel(item.startWeek)})` : ""
        }.`
      : `Moved ${name(f)} out of the timeline (now unplanned).`,
  };
}

export function setNotes(tasks: Task[], ref: string, notes: string, parentRef?: string) {
  const f = find(tasks, ref, parentRef);
  const v = notes.trim().slice(0, 5000);
  return { tasks: patch(tasks, f, (i) => ({ ...i, notes: v || undefined })), message: v ? `Updated notes on ${name(f)}.` : `Cleared notes on ${name(f)}.` };
}

export function setTags(tasks: Task[], ref: string, tags: string[], parentRef?: string) {
  const f = find(tasks, ref, parentRef);
  const t = cleanTags(tags);
  return {
    tasks: patch(tasks, f, (i) => ({ ...i, tags: t.length ? t : undefined })),
    message: t.length ? `Tags on ${name(f)}: ${t.join(", ")}.` : `Cleared tags on ${name(f)}.`,
  };
}

export function rename(tasks: Task[], ref: string, title: string, parentRef?: string) {
  const f = find(tasks, ref, parentRef);
  return { tasks: patch(tasks, f, (i) => ({ ...i, title: title.trim() })), message: `Renamed ${name(f)} to "${title.trim()}".` };
}

export function remove(tasks: Task[], ref: string, parentRef?: string) {
  const f = find(tasks, ref, parentRef);
  if (f.sub)
    return {
      tasks: tasks.map((t) => (t.id === f.task.id ? withoutSub(t, f.sub!.id) : t)),
      message: `Deleted subtask ${name(f)}.`,
    };
  const n = f.task.subtasks.length;
  return {
    tasks: tasks.filter((t) => t.id !== f.task.id),
    message: `Deleted task ${name(f)}${n ? ` and its ${n} subtask${n > 1 ? "s" : ""}` : ""}.`,
  };
}

/** position is 1-based among siblings (tasks, or the parent's subtasks). */
export function reorder(tasks: Task[], ref: string, position: number, parentRef?: string) {
  const f = find(tasks, ref, parentRef);
  const move = <T extends { id: string }>(arr: T[], id: string): T[] => {
    const from = arr.findIndex((x) => x.id === id);
    const to = Math.min(Math.max(position, 1), arr.length) - 1;
    const copy = arr.slice();
    const [x] = copy.splice(from, 1);
    copy.splice(to, 0, x);
    return copy;
  };
  const next = f.sub
    ? tasks.map((t) => (t.id === f.task.id ? { ...t, subtasks: move(t.subtasks, f.sub!.id) } : t))
    : move(tasks, f.task.id);
  return { tasks: next, message: `Moved ${name(f)} to position ${position}.` };
}

export type Status = "done" | "overdue" | "moved" | "planned" | "unplanned";
export const statusOf = (i: Item, now: WeekKey): Status =>
  i.doneWeek ? "done" : !i.plannedWeek ? "unplanned" : i.plannedWeek < now ? "overdue" : i.plannedWeek !== i.startWeek ? "moved" : "planned";

const view = (i: Item, now: WeekKey, comments = 0) => ({
  id: i.id,
  title: i.title,
  status: statusOf(i, now),
  start: i.startWeek ? weekLabel(i.startWeek) : null,
  planned: weekLabel(i.plannedWeek),
  done: i.doneWeek ? weekLabel(i.doneWeek) : null,
  ...(i.notes ? { notes: i.notes } : {}),
  ...(i.tags?.length ? { tags: i.tags } : {}),
  ...(comments ? { comments } : {}),
});

export function listView(tasks: Task[], now: WeekKey, opts: { status?: string; week?: WeekKey; comments?: Record<string, ThreadInfo> }) {
  const keep = (i: Item) => {
    const st = statusOf(i, now);
    if (opts.status && opts.status !== "all" && (opts.status === "open" ? st === "done" : st !== opts.status)) return false;
    if (opts.week && locWeek(i) !== opts.week) return false;
    return true;
  };
  const filtering = (opts.status && opts.status !== "all") || !!opts.week;
  const out = tasks
    .map((t) => {
      const subs = t.subtasks.filter(keep).map((s) => view(s, now, opts.comments?.[s.id]?.n));
      return { ...view(t, now, opts.comments?.[t.id]?.n), subtasks: subs, _own: keep(t) };
    })
    .filter((t) => !filtering || t._own || t.subtasks.length)
    .map(({ _own, ...t }) => t);
  return { current_week: weekLabel(now), tasks: out };
}
