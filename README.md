# Timeline Tasks

Next.js (App Router, TypeScript) app: Tasks with subtasks, each completable separately, reorderable, plus a month → week TimeLine of subtasks.

## Setup
1. Copy `.env.example` to `.env` and set `MONGODB_URI` (MongoDB Atlas free tier works).
2. Run:

```bash
pnpm install
pnpm dev     # http://localhost:3000
pnpm build && pnpm start
```

Deploy: push to GitHub, import into Vercel, and add `MONGODB_URI` under Project → Settings → Environment Variables. In Atlas, allow network access from anywhere (0.0.0.0/0) since Vercel IPs vary.

## Google sign-in
Only the emails listed in `ALLOWED_EMAILS` can sign in (checked on every request, so removing an email revokes access immediately).

1. Google Cloud Console → APIs & Services → OAuth consent screen: User type *External*; add the allowed emails as *Test users* (or publish the app; only basic `openid email profile` scopes are used).
2. Credentials → Create OAuth client ID → *Web application*. Authorized redirect URIs:
   - `https://<your-domain>/api/auth/callback/google`
   - `http://localhost:3000/api/auth/callback/google` (local dev)
3. Set `AUTH_SECRET`, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`, `ALLOWED_EMAILS` in `.env` and in your hosting environment variables, then redeploy.

The MCP endpoint is not behind Google sign-in; it uses its own bearer token.

## Activity history
Every change is recorded in the `activity` collection with who made it and what changed (added, renamed, completed, reopened, moved, reordered, deleted). The TimeLine tab shows a recent-activity feed, plus a "last edit" line and an expandable history under each subtask. Edits made through MCP are attributed to a separate MCP actor. The tab refreshes every ~20s while open and idle, so the other person's edits appear without a reload. If both of you edit at the same moment, the later save wins.

## How it works
- Weeks are day-based: W1 = 1–7, W2 = 8–14, W3 = 15–21, W4 = 22–end of month.
- Tasks and subtasks have a free-text **notes** field: expand an item and click "+ Add notes". Items with notes show a ≡ marker.
- Tags: open a row's ⋯ menu → **Tags** to toggle presets (Urgent, Important, Blocked, Waiting, Review, Idea) or type a custom one (up to 8 per item).
- Tasks and subtasks have a **comment** thread: expand an item, or use ⋯ → **Comment**. Adding the Blocked or Waiting tag offers to post the reason as a comment. You can delete your own comments. They are stored in a separate `comments` collection and are not part of Export JSON.
- Tasks and subtasks start **unplanned** unless you pick a week. Unplanned items stay off the TimeLine until you schedule them: use **+ Add task** at the bottom of any week, or set a week in the Tasks tab. **Remove from timeline** in a row's menu makes it unplanned again, and **Move N unfinished to next week** carries a past week's open items forward.
- A task **without subtasks** appears on the TimeLine as its own row. Once it has subtasks, they represent it there instead; the first one starts with the task's week, and deleting the last one gives its week back to the task (unless it was completed or unplanned). A completed task keeps its own row until one of its subtasks is scheduled.
- Once planned, its timeline chip shows:
  `Planned Dec W2` → `Dec W2 → Moved to Dec W4` → `Dec W2 → ✓ Done Dec W3` (done week = the week you ticked it).
- Move in the TimeLine tab by dragging an item (⠿) onto another week or onto another item to insert before it (or use its week dropdown).
- Reorder in the Tasks tab with ↑/↓ or by dragging the ⠿ handle. Double-click a title to rename.
- Data lives in MongoDB (collection `state`, one document). Changes autosave ~0.5s after you stop editing; the header shows Saved / Saving… / Not saved. Coming back to the tab refreshes from the DB, so edits from another device appear. Last write wins.
- Drag works on touch screens (grab the ⠿ handle). The app has no login: anyone with the URL can edit, so keep the URL private or add auth.
- Export/Import (JSON) is available as a backup.

## MCP server (manage tasks from an AI assistant)
Endpoint: `https://<your-app>/api/mcp` (Streamable HTTP, stateless). Every request needs the header `Authorization: Bearer <MCP_TOKEN>`.

1. Generate a token: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. Set it as `MCP_TOKEN` in `.env` and in your hosting environment (min. 16 chars).
   To attribute changes to individual people, set `MCP_USERS` instead (or as well): `MCP_USERS="Alice:<token>,Bob:<token>"`. Each person uses their own token, and the activity log shows e.g. "Alice (MCP)". The shared `MCP_TOKEN` shows as plain "MCP".
2. Deploy, then register the URL above as a remote MCP server / custom connector in your MCP client and add the request header `Authorization: Bearer <your token>`.
3. Tools: `list_tasks`, `add_task`, `add_subtask`, `set_done`, `move_to_week`, `rename`, `set_notes`, `set_tags`, `add_comment`, `list_comments`, `reorder`. Deleting is intentionally not exposed over MCP. Refer to items by id or by unique title. Weeks: `Dec W3`, `2026-12-3`, `this week`, `next week`, `+2 weeks`. Leave the week out of `add_task`/`add_subtask` to create unplanned items (a task's first subtask takes the task's week unless you pass `none`), and pass `none` to `move_to_week` to unplan one.

"This week" uses `APP_TZ` (default `Asia/Kolkata`). Changes made through MCP show up in the UI when you return to the tab or refresh.
