import { stateCollection } from "./mongo";
import { Task } from "./types";

const DOC_ID = "main";

export async function readTasks(): Promise<Task[]> {
  const col = await stateCollection();
  const doc = await col.findOne({ _id: DOC_ID });
  return (doc?.tasks as Task[]) ?? [];
}

/** Read-modify-write with optimistic concurrency (retries if someone else saved in between). */
export async function mutateTasks<R extends { tasks: Task[] }>(fn: (tasks: Task[]) => R): Promise<R> {
  const col = await stateCollection();
  for (let attempt = 0; attempt < 6; attempt++) {
    const doc = await col.findOne({ _id: DOC_ID });
    const result = fn((doc?.tasks as Task[]) ?? []);
    const now = new Date();
    if (!doc) {
      try {
        await col.insertOne({ _id: DOC_ID, tasks: result.tasks, rev: 1, updatedAt: now });
        return result;
      } catch {
        continue; // lost a creation race
      }
    }
    const filter = doc.rev === undefined ? { _id: DOC_ID, rev: { $exists: false } } : { _id: DOC_ID, rev: doc.rev };
    const r = await col.updateOne(filter, { $set: { tasks: result.tasks, updatedAt: now }, $inc: { rev: 1 } });
    if (r.matchedCount === 1) return result;
  }
  throw new Error("Could not save: too many concurrent edits. Try again.");
}
