import { ObjectId, type WithId } from "mongodb";
import { activityCollection, commentsCollection, stateCollection, type CommentDoc } from "./mongo";
import type { Comment, ThreadInfo } from "./comments";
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

/** The activity-log fields identifying a task or subtask, or null if it doesn't exist. */
function locate(tasks: Task[], itemId: string) {
  for (const t of tasks) {
    if (t.id === itemId) return { itemId, itemTitle: t.title, taskId: null, taskTitle: null, isSub: false };
    const s = t.subtasks.find((x) => x.id === itemId);
    if (s) return { itemId, itemTitle: s.title, taskId: t.id, taskTitle: t.title, isSub: true };
  }
  return null;
}

const toComment = ({ _id, ...d }: WithId<CommentDoc>): Comment => ({
  id: String(_id),
  itemId: d.itemId,
  text: d.text,
  ...(d.tag ? { tag: d.tag } : {}),
  at: new Date(d.at).toISOString(),
  author: d.author,
});

/** An item's thread, oldest first (the latest 500). */
export async function listComments(itemId: string): Promise<Comment[]> {
  const col = await commentsCollection();
  const docs = await col.find({ itemId }).sort({ at: -1, _id: -1 }).limit(500).toArray();
  return docs.reverse().map(toComment);
}

/** Thread size and newest comment per item. */
export async function commentCounts(): Promise<Record<string, ThreadInfo>> {
  const col = await commentsCollection();
  const rows = await col.aggregate<{ _id: string; n: number; last: ObjectId }>([{ $group: { _id: "$itemId", n: { $sum: 1 }, last: { $max: "$_id" } } }]).toArray();
  return Object.fromEntries(rows.map((r) => [r._id, { n: r.n, last: String(r.last) }]));
}

/** Append a comment. Returns null if the item doesn't exist. */
export async function addComment(itemId: string, text: string, author: Actor, tag?: string): Promise<Comment | null> {
  const item = locate(await readTasks(), itemId);
  if (!item) return null;
  const col = await commentsCollection();
  const doc: CommentDoc = { itemId, text, ...(tag ? { tag } : {}), at: new Date(), author };
  const { insertedId } = await col.insertOne(doc);
  await logEvents([{ ...item, action: "commented", summary: `commented on "${item.itemTitle}"` }], author);
  return toComment({ ...doc, _id: insertedId });
}

/** Delete a comment written by this user. Returns false if there is no such comment. */
export async function deleteComment(id: string, actor: Actor): Promise<boolean> {
  if (!ObjectId.isValid(id)) return false;
  const col = await commentsCollection();
  const doc = await col.findOneAndDelete({ _id: new ObjectId(id), "author.email": actor.email, "author.kind": actor.kind });
  if (!doc) return false;
  try {
    const item = locate(await readTasks(), doc.itemId);
    if (item) await logEvents([{ ...item, action: "commented", summary: `deleted a comment on "${item.itemTitle}"` }], actor);
  } catch (e) {
    console.error("[activity] failed to log", e); // the comment is already deleted, so don't report a failure
  }
  return true;
}
