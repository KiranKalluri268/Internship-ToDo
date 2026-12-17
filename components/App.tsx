"use client";

import { useRef, useState } from "react";
import { useTasks } from "@/lib/store";
import { weekOfDate } from "@/lib/weeks";
import { useActivity } from "@/lib/useActivity";
import { signOut } from "next-auth/react";
import TasksView from "./TasksView";
import TimelineView from "./TimelineView";

const STATUS_TEXT = { loading: "Loading…", saved: "Saved", saving: "Saving…", error: "Not saved", "load-error": "" } as const;

export default function App({ user }: { user: { name: string; email: string; image?: string | null } }) {
  const { tasks, status, error, tick, retry, actions } = useTasks();
  const { events, last } = useActivity(tick);
  const [tab, setTab] = useState<"timeline" | "tasks">("timeline");
  const [now] = useState(() => weekOfDate(new Date()));
  const fileRef = useRef<HTMLInputElement>(null);

  if (status === "loading") return <main className="wrap"><p className="empty">Loading…</p></main>;

  if (status === "load-error")
    return (
      <main className="wrap">
        <h1>Timeline Tasks</h1>
        <div className="banner">
          <b>Couldn&apos;t load from the database.</b>
          <p>{error}</p>
          <button className="btn primary" onClick={retry}>
            Retry
          </button>
        </div>
      </main>
    );

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(tasks, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "timeline-tasks.json";
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const importJson = async (f: File) => {
    try {
      const data = JSON.parse(await f.text());
      if (!Array.isArray(data)) throw new Error();
      if (confirm("Replace all current tasks with this file?")) actions.replaceAll(data);
    } catch {
      alert("That file isn't a valid export.");
    }
  };

  return (
    <main className="wrap">
      <header>
        <h1>Timeline Tasks</h1>
        <div className="tools">
          <span className={"status " + status} title={status === "error" ? error : ""}>
            {STATUS_TEXT[status]}
          </span>
          <span className="user" title={user.email}>
            {user.image && /* eslint-disable-next-line @next/next/no-img-element */ <img src={user.image} alt="" referrerPolicy="no-referrer" />}
            {user.name}
          </span>
          <button className="btn" onClick={() => signOut({ callbackUrl: "/login" })}>Sign out</button>
          <button className="btn" onClick={exportJson}>Export</button>
          <button className="btn" onClick={() => fileRef.current?.click()}>Import</button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) importJson(f);
              e.target.value = "";
            }}
          />
        </div>
      </header>
      {status === "error" && <div className="banner small">Couldn&apos;t save: {error}. Will retry on your next change.</div>}
      <nav className="tabs">
        <button className={tab === "timeline" ? "on" : ""} onClick={() => setTab("timeline")}>
          TimeLine
        </button>
        <button className={tab === "tasks" ? "on" : ""} onClick={() => setTab("tasks")}>
          Tasks
        </button>
      </nav>
      {tab === "timeline" ? (
        <TimelineView tasks={tasks} actions={actions} now={now} events={events} last={last} tick={tick} />
      ) : (
        <TasksView tasks={tasks} actions={actions} now={now} />
      )}
    </main>
  );
}
