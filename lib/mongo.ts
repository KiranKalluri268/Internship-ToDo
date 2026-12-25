import { MongoClient } from "mongodb";

declare global {
  // eslint-disable-next-line no-var
  var _mongoClient: Promise<MongoClient> | undefined;
}

function client(): Promise<MongoClient> {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is not set. Add it to .env (see .env.example).");
  if (!global._mongoClient) {
    global._mongoClient = new MongoClient(uri).connect().catch((e) => {
      global._mongoClient = undefined; // allow retry on next request
      throw e;
    });
  }
  return global._mongoClient;
}

export interface StateDoc {
  _id: string;
  tasks: unknown[];
  rev?: number;
  updatedAt: Date;
}

export async function stateCollection() {
  const c = await client();
  // If MONGODB_DB is unset, the database named in the URI is used.
  return c.db(process.env.MONGODB_DB || undefined).collection<StateDoc>("state");
}

export interface ActivityDoc {
  at: Date;
  actor: { name: string; email: string; kind: "user" | "mcp" };
  action: string;
  itemId: string | null;
  itemTitle: string;
  taskId: string | null;
  taskTitle: string | null;
  isSub: boolean;
  from?: string;
  to?: string;
  summary: string;
}

let indexed = false;
export async function activityCollection() {
  const c = await client();
  const col = c.db(process.env.MONGODB_DB || undefined).collection<ActivityDoc>("activity");
  if (!indexed) {
    indexed = true;
    col.createIndex({ at: -1 }).catch(() => {});
    col.createIndex({ itemId: 1, at: -1 }).catch(() => {});
  }
  return col;
}

export interface CommentDoc {
  itemId: string;
  text: string;
  tag?: string;
  at: Date;
  author: ActivityDoc["actor"];
}

let commentsIndexed = false;
export async function commentsCollection() {
  const c = await client();
  const col = c.db(process.env.MONGODB_DB || undefined).collection<CommentDoc>("comments");
  if (!commentsIndexed) {
    commentsIndexed = true;
    col.createIndex({ itemId: 1, at: -1 }).catch(() => {});
  }
  return col;
}
