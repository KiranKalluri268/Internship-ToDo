import { NextResponse } from "next/server";
import { currentUser } from "@/auth";
import { addComment, commentCounts, deleteComment, listComments } from "@/lib/db";
import { MAX_COMMENT, reasonTag, type Comment, type CommentView } from "@/lib/comments";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const error = (msg: string, status: number) => NextResponse.json({ error: msg }, { status });
const unauthorized = () => error("Not signed in.", 401);

function fail(e: unknown) {
  console.error("[api/comments]", e);
  return error("Could not reach the database.", 500);
}

const view = (c: Comment, email: string): CommentView => ({
  ...c,
  author: { name: c.author.name, kind: c.author.kind },
  mine: c.author.kind === "user" && c.author.email === email,
});

/** With ?itemId=, that item's thread; without it, the number of comments per item. */
export async function GET(req: Request) {
  const user = await currentUser();
  if (!user) return unauthorized();
  const itemId = new URL(req.url).searchParams.get("itemId");
  try {
    const body = itemId
      ? { comments: (await listComments(itemId)).map((c) => view(c, user.email)) }
      : { counts: await commentCounts() };
    return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return fail(e);
  }
}

export async function POST(req: Request) {
  const user = await currentUser();
  if (!user) return unauthorized();
  const body = (await req.json().catch(() => null)) as { itemId?: unknown; text?: unknown; tag?: unknown } | null;
  const text = typeof body?.text === "string" ? body.text.trim() : "";
  if (typeof body?.itemId !== "string" || !text) return error("`itemId` and `text` are required.", 400);
  if (text.length > MAX_COMMENT) return error(`Comments can be at most ${MAX_COMMENT} characters.`, 400);
  const tag = typeof body.tag === "string" ? reasonTag(body.tag) : undefined;
  try {
    const c = await addComment(body.itemId, text, { name: user.name, email: user.email, kind: "user" }, tag);
    if (!c) return error("That item isn't saved yet or was deleted. Try again in a moment.", 404);
    return NextResponse.json({ comment: view(c, user.email) });
  } catch (e) {
    return fail(e);
  }
}

/** Only the author can delete a comment. */
export async function DELETE(req: Request) {
  const user = await currentUser();
  if (!user) return unauthorized();
  const id = new URL(req.url).searchParams.get("id") ?? "";
  try {
    const ok = await deleteComment(id, { name: user.name, email: user.email, kind: "user" });
    return ok ? NextResponse.json({ ok: true }) : error("Comment not found, or it isn't yours.", 404);
  } catch (e) {
    return fail(e);
  }
}
