import { NextResponse } from "next/server";
import { currentUser } from "@/auth";
import { lastEdits, recentActivity } from "@/lib/db";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: Request) {
  if (!(await currentUser())) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const url = new URL(req.url);
  const itemId = url.searchParams.get("itemId") ?? undefined;
  const limit = Number(url.searchParams.get("limit") ?? 50) || 50;
  try {
    const events = await recentActivity(limit, itemId);
    return NextResponse.json(itemId ? { events } : { events, last: await lastEdits() }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[api/activity]", e);
    return NextResponse.json({ error: "Could not load activity." }, { status: 500 });
  }
}
