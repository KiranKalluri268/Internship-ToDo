import { NextResponse } from "next/server";
import { stateCollection } from "@/lib/mongo";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const DOC_ID = "main";
const MAX_BYTES = 2_000_000;

function fail(e: unknown) {
  const msg = e instanceof Error && e.message.startsWith("MONGODB_URI") ? e.message : "Could not reach the database.";
  console.error("[api/tasks]", e);
  return NextResponse.json({ error: msg }, { status: 500 });
}

export async function GET() {
  try {
    const col = await stateCollection();
    const doc = await col.findOne({ _id: DOC_ID });
    return NextResponse.json({ tasks: doc?.tasks ?? [] }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return fail(e);
  }
}

export async function PUT(req: Request) {
  let body: unknown;
  try {
    const text = await req.text();
    if (text.length > MAX_BYTES) return NextResponse.json({ error: "Payload too large." }, { status: 413 });
    body = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }
  const tasks = (body as { tasks?: unknown })?.tasks;
  if (!Array.isArray(tasks)) return NextResponse.json({ error: "`tasks` must be an array." }, { status: 400 });

  try {
    const col = await stateCollection();
    await col.updateOne({ _id: DOC_ID }, { $set: { tasks, updatedAt: new Date() }, $inc: { rev: 1 } }, { upsert: true });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
