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
