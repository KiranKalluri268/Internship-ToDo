import { NextResponse } from "next/server";
import { currentUser } from "@/auth";
import { readTasks, replaceTasks } from "@/lib/db";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAX_BYTES = 2_000_000;
const unauthorized = () => NextResponse.json({ error: "Not signed in." }, { status: 401 });

function fail(e: unknown) {
  const msg = e instanceof Error && e.message.startsWith("MONGODB_URI") ? e.message : "Could not reach the database.";
  console.error("[api/tasks]", e);
  return NextResponse.json({ error: msg }, { status: 500 });
}

export async function GET() {
  if (!(await currentUser())) return unauthorized();
  try {
    return NextResponse.json({ tasks: await readTasks() }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return fail(e);
  }
}

export async function PUT(req: Request) {
  const user = await currentUser();
  if (!user) return unauthorized();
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
    await replaceTasks(tasks, { name: user.name, email: user.email, kind: "user" });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
