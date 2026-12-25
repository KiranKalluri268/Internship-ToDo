import { timingSafeEqual } from "crypto";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { z } from "zod";
import { addComment, commentCounts, listComments, mutateTasks, readTasks } from "@/lib/db";
import { MAX_COMMENT } from "@/lib/comments";
import * as ops from "@/lib/ops";
import { MCP_ACTOR, actorName, mcpActor, type Actor } from "@/lib/activity";
import type { Task } from "@/lib/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 30;

const text = (t: string, isError = false) => ({ content: [{ type: "text" as const, text: t }], isError });

async function run(fn: () => Promise<string>) {
  try {
    return text(await fn());
  } catch (e) {
    if (e instanceof ops.UserError) return text(e.message, true);
    console.error("[mcp]", e);
    return text("Server error: " + (e instanceof Error && e.message.startsWith("MONGODB_URI") ? e.message : "database unavailable."), true);
  }
}

const weekDoc = 'Week like "Dec W3", "2026-12-3", "this week", "next week" or "+2 weeks". Weeks: W1=days 1-7, W2=8-14, W3=15-21, W4=22-end.';

function buildServer(actor: Actor) {
  const mutate = <R extends { tasks: Task[] }>(fn: (t: Task[]) => R) => mutateTasks(fn, actor);
  const server = new McpServer({ name: "timeline-tasks", version: "1.0.0" });
  const ref = z.string().describe("Task/subtask id (from list_tasks) or its title (must match uniquely).");
  const parent = z.string().optional().describe("Parent task id/title, to disambiguate a subtask whose title appears in several tasks.");

  server.registerTool(
    "list_tasks",
    {
      description: "List tasks and subtasks with ids, status (unplanned/planned/moved/overdue/done), start/planned/done weeks, and the number of comments if any.",
      inputSchema: {
        status: z.enum(["all", "open", "done", "overdue", "moved", "planned", "unplanned"]).optional().describe("Filter. Default all."),
        week: z.string().optional().describe("Only items currently sitting in this week. " + weekDoc),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ status, week }) =>
      run(async () => {
        const now = ops.nowWeek();
        const [tasks, comments] = await Promise.all([readTasks(), commentCounts()]);
        return JSON.stringify(ops.listView(tasks, now, { status, week: week ? ops.parseWeek(week, now) : undefined, comments }), null, 1);
      })
  );

  server.registerTool(
    "add_task",
    { description: "Create a task. Without a week it is unplanned.", inputSchema: { title: z.string().min(1), start_week: z.string().optional().describe("Omit to leave it unplanned. " + weekDoc) } },
    async ({ title, start_week }) =>
      run(async () => {
        const wk = start_week ? ops.parseWeekOrNone(start_week) : null;
        return (await mutate((t) => ops.addTask(t, title, wk))).message;
      })
  );

  server.registerTool(
    "add_subtask",
    {
      description: "Add a subtask to a task. Without a week, the first subtask takes its task's week (it replaces the task on the timeline); later ones are unplanned.",
      inputSchema: { task: ref, title: z.string().min(1), start_week: z.string().optional().describe(weekDoc + ' Pass "none" to leave it unplanned.') },
    },
    async ({ task, title, start_week }) =>
      run(async () => {
        const wk = start_week ? ops.parseWeekOrNone(start_week) : undefined;
        return (await mutate((t) => ops.addSubtask(t, task, title, wk))).message;
      })
  );

  server.registerTool(
    "set_done",
    {
      description: "Mark a task or subtask done (done week = current week) or not done. Tasks and subtasks are completed independently.",
      inputSchema: { ref, parent, done: z.boolean().optional().describe("Default true.") },
    },
    async ({ ref, parent, done }) =>
      run(async () => {
        const now = ops.nowWeek();
        return (await mutate((t) => ops.setDone(t, ref, done ?? true, now, parent))).message;
      })
  );

  server.registerTool(
    "move_to_week",
    {
      description: "Reschedule an item to another week (it shows as moved), or pass \"none\" to make it unplanned. Not allowed for done items.",
      inputSchema: { ref, parent, week: z.string().describe(weekDoc + ' Or "none" to remove it from the timeline.') },
    },
    async ({ ref, parent, week }) =>
      run(async () => {
        const wk = ops.parseWeekOrNone(week);
        return (await mutate((t) => ops.moveToWeek(t, ref, wk, parent))).message;
      })
  );

  server.registerTool(
    "rename",
    { description: "Rename a task or subtask.", inputSchema: { ref, parent, title: z.string().min(1) } },
    async ({ ref, parent, title }) => run(async () => (await mutate((t) => ops.rename(t, ref, title, parent))).message)
  );

  server.registerTool(
    "set_notes",
    {
      description: "Set the free-text notes/details of a task or subtask (replaces existing notes; empty text clears them).",
      inputSchema: { ref, parent, notes: z.string().max(5000) },
    },
    async ({ ref, parent, notes }) => run(async () => (await mutate((t) => ops.setNotes(t, ref, notes, parent))).message)
  );

  server.registerTool(
    "set_tags",
    {
      description: "Replace the tags of a task or subtask (max 8, 24 chars each; empty list clears). Common tags: Urgent, Important, Blocked, Waiting, Review, Idea.",
      inputSchema: { ref, parent, tags: z.array(z.string().max(60)).max(20) },
    },
    async ({ ref, parent, tags }) => run(async () => (await mutate((t) => ops.setTags(t, ref, tags, parent))).message)
  );

  server.registerTool(
    "add_comment",
    {
      description: "Add a comment to the thread of a task or subtask, e.g. a progress update or why it is blocked. Existing comments are kept.",
      inputSchema: { ref, parent, text: z.string().trim().min(1).max(MAX_COMMENT) },
    },
    async ({ ref, parent, text }) =>
      run(async () => {
        const f = ops.find(await readTasks(), ref, parent);
        const item = f.sub ?? f.task;
        if (!(await addComment(item.id, text, actor))) throw new ops.UserError(`"${item.title}" was just deleted.`);
        return `Commented on "${item.title}".`;
      })
  );

  server.registerTool(
    "list_comments",
    {
      description: "Read the comment thread of a task or subtask, oldest first.",
      inputSchema: { ref, parent },
      annotations: { readOnlyHint: true },
    },
    async ({ ref, parent }) =>
      run(async () => {
        const f = ops.find(await readTasks(), ref, parent);
        const item = f.sub ?? f.task;
        const comments = (await listComments(item.id)).map((c) => ({ author: actorName(c.author), at: c.at, ...(c.tag ? { tag: c.tag } : {}), text: c.text }));
        return JSON.stringify({ id: item.id, title: item.title, comments }, null, 1);
      })
  );

  server.registerTool(
    "reorder",
    {
      description: "Move a task (among tasks) or subtask (within its task) to a 1-based position.",
      inputSchema: { ref, parent, position: z.number().int().min(1) },
    },
    async ({ ref, parent, position }) => run(async () => (await mutate((t) => ops.reorder(t, ref, position, parent))).message)
  );

  return server;
}

const same = (x: string, y: string) => {
  const a = Buffer.from(x);
  const b = Buffer.from(y);
  return a.length === b.length && timingSafeEqual(a, b);
};

/**
 * Resolves who is calling from the bearer token.
 * MCP_USERS="Alice:token1,Bob:token2" gives each person their own token and name.
 * MCP_TOKEN (shared) is still accepted and shows up as plain "MCP".
 */
function identify(req: Request): Actor | null {
  const got = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!got) return null;
  for (const entry of (process.env.MCP_USERS ?? "").split(",")) {
    const i = entry.indexOf(":");
    if (i < 1) continue;
    const token = entry.slice(i + 1).trim();
    if (token.length >= 16 && same(got, token)) return mcpActor(entry.slice(0, i).trim());
  }
  const shared = process.env.MCP_TOKEN;
  if (shared && shared.length >= 16 && same(got, shared)) return MCP_ACTOR;
  return null;
}

async function handle(req: Request): Promise<Response> {
  const configured = (process.env.MCP_TOKEN?.length ?? 0) >= 16 || !!process.env.MCP_USERS;
  if (!configured)
    return Response.json({ error: "Set MCP_TOKEN or MCP_USERS (tokens min 16 chars) in your environment." }, { status: 503 });
  const actor = identify(req);
  if (!actor) return Response.json({ error: "Unauthorized" }, { status: 401, headers: { "WWW-Authenticate": "Bearer" } });
  const server = buildServer(actor);
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  return transport.handleRequest(req);
}

export const POST = handle;
export const GET = handle;
export const DELETE = handle;
