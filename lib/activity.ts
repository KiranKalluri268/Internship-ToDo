import { Task } from "./types";
import { shortLabel } from "./weeks";

export interface Actor {
  name: string;
  email: string;
  kind: "user" | "mcp";
}

export type Action = "added" | "removed" | "renamed" | "completed" | "reopened" | "moved" | "reordered" | "noted" | "tagged" | "commented" | "bulk";

export interface ActivityEvent {
  id?: string;
  at: string; // ISO
  actor: Actor;
  action: Action;
  itemId: string | null;
  itemTitle: string;
  taskId: string | null;
  taskTitle: string | null;
  isSub: boolean;
  from?: string;
  to?: string;
  summary: string;
}

export type DraftEvent = Omit<ActivityEvent, "at" | "actor" | "id">;

/** Display name for edits made through the MCP connector. */
export const MCP_ACTOR: Actor = { name: "MCP", email: "mcp", kind: "mcp" };
/** Display name; entries logged under the old shared-token label show as plain "MCP". */
export const actorName = (a: Actor) => (a.kind === "mcp" && /^claude/i.test(a.name) ? "MCP" : a.name);
export const mcpActor = (name: string): Actor => ({ name: `${name} (MCP)`, email: "mcp", kind: "mcp" });

const q = (s: string) => `"${s}"`;

/** Compare two task lists and describe what changed, one event per change. */
export function diffTasks(before: Task[], after: Task[]): DraftEvent[] {
  const out: DraftEvent[] = [];
  const oldTasks = new Map(before.map((t) => [t.id, t]));
  const newTasks = new Map(after.map((t) => [t.id, t]));
  const oldSubs = new Map(before.flatMap((t) => t.subtasks.map((s) => [s.id, s] as const)));

  const ev = (
    action: DraftEvent["action"],
    item: { id: string; title: string },
    parent: Task | null,
    summary: string,
    extra: Partial<DraftEvent> = {}
  ) =>
    out.push({
      action,
      itemId: item.id,
      itemTitle: item.title,
      taskId: parent?.id ?? null,
      taskTitle: parent?.title ?? null,
      isSub: !!parent,
      summary,
      ...extra,
    });

  const compare = (o: Task["subtasks"][number] | Task, n: typeof o, parent: Task | null) => {
    const kind = parent ? "subtask" : "task";
    if (o.title !== n.title) ev("renamed", n, parent, `renamed ${kind} ${q(o.title)} to ${q(n.title)}`, { from: o.title, to: n.title });
    if ((o.notes ?? "") !== (n.notes ?? ""))
      ev("noted", n, parent, n.notes ? (o.notes ? `edited notes on ${q(n.title)}` : `added notes to ${q(n.title)}`) : `cleared notes on ${q(n.title)}`);
    {
      const ot = o.tags ?? [], nt = n.tags ?? [];
      const added = nt.filter((x) => !ot.includes(x)), gone = ot.filter((x) => !nt.includes(x));
      if (added.length) ev("tagged", n, parent, `tagged ${q(n.title)} ${added.map((x) => "#" + x).join(" ")}`);
      if (gone.length) ev("tagged", n, parent, `removed ${gone.map((x) => "#" + x).join(" ")} from ${q(n.title)}`);
    }
    if (!o.doneWeek && n.doneWeek) ev("completed", n, parent, `completed ${q(n.title)} in ${shortLabel(n.doneWeek)}`, { to: n.doneWeek });
    else if (o.doneWeek && !n.doneWeek) ev("reopened", n, parent, `reopened ${q(n.title)}`, { from: o.doneWeek });
    if (o.plannedWeek !== n.plannedWeek)
      ev("moved", n, parent, n.plannedWeek ? (o.plannedWeek ? `moved ${q(n.title)} from ${shortLabel(o.plannedWeek)} to ${shortLabel(n.plannedWeek)}` : `planned ${q(n.title)} for ${shortLabel(n.plannedWeek)}`) : `removed ${q(n.title)} from the timeline`, {
        from: o.plannedWeek ?? undefined,
        to: n.plannedWeek ?? undefined,
      });
  };

  for (const t of after) {
    const o = oldTasks.get(t.id);
    if (!o) {
      ev("added", t, null, `added task ${q(t.title)}${t.startWeek ? ` (starts ${shortLabel(t.startWeek)})` : ""}${t.subtasks.length ? ` with ${t.subtasks.length} subtasks` : ""}`, { to: t.startWeek ?? undefined });
      continue;
    }
    compare(o, t, null);
    const oSubIds = new Set(o.subtasks.map((s) => s.id));
    for (const s of t.subtasks) {
      const os = oldSubs.get(s.id);
      if (!os || !oSubIds.has(s.id)) ev("added", s, t, `added subtask ${q(s.title)} to ${q(t.title)}${s.startWeek ? ` (starts ${shortLabel(s.startWeek)})` : ""}`, { to: s.startWeek ?? undefined });
      else compare(os, s, t);
    }
    const nSubIds = new Set(t.subtasks.map((s) => s.id));
    for (const s of o.subtasks)
      if (!nSubIds.has(s.id)) ev("removed", s, t, `deleted subtask ${q(s.title)} from ${q(t.title)}`);
    const common = (a: { id: string }[], ids: Set<string>) => a.filter((x) => ids.has(x.id)).map((x) => x.id).join();
    if (common(o.subtasks, nSubIds) !== common(t.subtasks, oSubIds))
      ev("reordered", t, null, `reordered subtasks of ${q(t.title)}`);
  }
  for (const o of before)
    if (!newTasks.has(o.id))
      ev("removed", o, null, `deleted task ${q(o.title)}${o.subtasks.length ? ` and its ${o.subtasks.length} subtasks` : ""}`);

  const nIds = new Set(after.map((t) => t.id));
  const oIds = new Set(before.map((t) => t.id));
  const seq = (a: Task[], ids: Set<string>) => a.filter((t) => ids.has(t.id)).map((t) => t.id).join();
  if (seq(before, nIds) !== seq(after, oIds))
    out.push({ action: "reordered", itemId: null, itemTitle: "", taskId: null, taskTitle: null, isSub: false, summary: "reordered tasks" });

  if (out.length > 30)
    return [{ action: "bulk", itemId: null, itemTitle: "", taskId: null, taskTitle: null, isSub: false, summary: `made ${out.length} changes at once (e.g. import)` }];
  return out;
}
