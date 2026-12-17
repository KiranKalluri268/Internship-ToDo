import { ObjectId } from "mongodb";
import { activityCollection, stateCollection } from "./mongo";
import { Task } from "./types";
import { Actor, ActivityEvent, DraftEvent, diffTasks } from "./activity";

const DOC_ID = "main";

export async function readTasks(): Promise<Task[]> {
  const col = await stateCollection();
  const doc = await col.findOne({ _id: DOC_ID });
  return (doc?.tasks as Task[]) ?? [];
}

async function logEvents(drafts: DraftEvent[], actor: Actor) {
  if (!drafts.length) return;
  try {
    const col = await activityCollection();
    const at = new Date();
    await col.insertMany(drafts.map((d) => ({ ...d, at, actor })));
  } catch (e) {
    console.error("[activity] failed to log", e); // never fail the edit because logging failed
  }
}

/** Replace the whole list (used by the web UI) and record what changed. */
export async function replaceTasks(tasks: Task[], actor: Actor) {
  const col = await stateCollection();
  const before = await col.findOneAndUpdate(
    { _id: DOC_ID },
    { $set: { tasks, updatedAt: new Date() }, $inc: { rev: 1 } },
    { upsert: true, returnDocument: "before" }
  );
  await logEvents(diffTasks((before?.tasks as Task[]) ?? [], tasks), actor);
}

/** Read-modify-write with optimistic concurrency (retries if someone else saved in between). */
export async function mutateTasks<R extends { tasks: Task[] }>(fn: (tasks: Task[]) => R, actor: Actor): Promise<R> {
  const col = await stateCollection();
  for (let attempt = 0; attempt < 6; attempt++) {
    const doc = await col.findOne({ _id: DOC_ID });
    const prev = (doc?.tasks as Task[]) ?? [];
    const result = fn(prev);
    const now = new Date();
    if (!doc) {
      try {
        await col.insertOne({ _id: DOC_ID, tasks: result.tasks, rev: 1, updatedAt: now });
        await logEvents(diffTasks(prev, result.tasks), actor);
        return result;
      } catch {
        continue; // lost a creation race
      }
    }
    const filter = doc.rev === undefined ? { _id: DOC_ID, rev: { $exists: false } } : { _id: DOC_ID, rev: doc.rev };
    const r = await col.updateOne(filter, { $set: { tasks: result.tasks, updatedAt: now }, $inc: { rev: 1 } });
    if (r.matchedCount === 1) {
      await logEvents(diffTasks(prev, result.tasks), actor);
      return result;
    }
  }
  throw new Error("Could not save: too many concurrent edits. Try again.");
}

const toEvent = (d: { _id: ObjectId } & Record<string, any>): ActivityEvent => ({
  id: String(d._id),
  at: new Date(d.at).toISOString(),
  actor: d.actor,
  action: d.action,
  itemId: d.itemId,
  itemTitle: d.itemTitle,
  taskId: d.taskId,
  taskTitle: d.taskTitle,
  isSub: d.isSub,
  from: d.from,
  to: d.to,
  summary: d.summary,
});

export async function recentActivity(limit = 50, itemId?: string): Promise<ActivityEvent[]> {
  const col = await activityCollection();
  const docs = await col
    .find(itemId ? { itemId } : {})
    .sort({ at: -1, _id: -1 })
    .limit(Math.min(Math.max(limit, 1), 200))
    .toArray();
  return docs.map((d) => toEvent(d as any));
}

/** Most recent event per item: { [itemId]: event } */
export async function lastEdits(): Promise<Record<string, ActivityEvent>> {
  const col = await activityCollection();
  const rows = await col
    .aggregate([
      { $match: { itemId: { $ne: null } } },
      { $sort: { at: -1, _id: -1 } },
      { $group: { _id: "$itemId", doc: { $first: "$$ROOT" } } },
    ])
    .toArray();
  return Object.fromEntries(rows.map((r) => [String(r._id), toEvent(r.doc as any)]));
}
