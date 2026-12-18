"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Item, Subtask, Task, locWeek } from "./types";
import { cleanTags } from "./tags";
import { WeekKey, shiftWeek, weekOfDate } from "./weeks";

const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

function reorder<T>(arr: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= arr.length || to >= arr.length) return arr;
  const copy = arr.slice();
  const [x] = copy.splice(from, 1);
  copy.splice(to, 0, x);
  return copy;
}

export type Status = "loading" | "saved" | "saving" | "error" | "load-error";

export function useTasks() {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [status, setStatus] = useState<Status>("loading");
  const [error, setError] = useState("");
  const [tick, setTick] = useState(0); // bumps whenever data was loaded or saved (to refresh activity)
  const dirty = useRef(false);
  const inflight = useRef(false);
  const latest = useRef<Task[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Every user-driven change goes through here so we know when to save.
  const mutate = useCallback((u: (p: Task[]) => Task[]) => {
    dirty.current = true;
    setTasks((p) => {
      const n = u(p);
      latest.current = n;
      return n;
    });
  }, []);

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/tasks", { cache: "no-store" });
      const j = await r.json();
      if (r.status === 401) {
        window.location.href = "/login";
        return;
      }
      if (!r.ok) throw new Error(j.error || "Failed to load");
      if (dirty.current) return; // user changed something meanwhile; don't clobber
      latest.current = j.tasks;
      setTasks(j.tasks);
      setStatus("saved");
      setTick((n) => n + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load");
      setStatus((s) => (s === "loading" ? "load-error" : s));
    }
  }, []);

  const save = useCallback(async (keepalive = false) => {
    if (!dirty.current || inflight.current) return;
    dirty.current = false;
    inflight.current = true;
    setStatus("saving");
    try {
      const r = await fetch("/api/tasks", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tasks: latest.current }),
        keepalive,
      });
      if (r.status === 401) {
        window.location.href = "/login";
        return;
      }
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "Save failed");
      setStatus(dirty.current ? "saving" : "saved");
      setTick((n) => n + 1);
    } catch (e) {
      dirty.current = true; // retry on next change
      setError(e instanceof Error ? e.message : "Save failed");
      setStatus("error");
    } finally {
      inflight.current = false;
      if (dirty.current && !timer.current) timer.current = setTimeout(() => { timer.current = null; save(); }, 800);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Debounced save after changes.
  useEffect(() => {
    if (!dirty.current) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      timer.current = null;
      save();
    }, 500);
  }, [tasks, save]);

  // Flush on tab hide; refresh from DB when coming back (picks up other devices' edits).
  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === "hidden") save(true);
      else if (!dirty.current && !inflight.current) load();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [save, load]);

  // Pick up the other person's edits while this tab is open and idle.
  useEffect(() => {
    const id = setInterval(() => {
      if (document.visibilityState === "visible" && !dirty.current && !inflight.current) load();
    }, 20000);
    return () => clearInterval(id);
  }, [load]);

  const patchTask = (id: string, fn: (t: Task) => Task) => mutate((p) => p.map((t) => (t.id === id ? fn(t) : t)));

  const patchItem = (taskId: string, subId: string | undefined, fn: <T extends Item>(i: T) => T) =>
    mutate((p) =>
      p.map((t) => {
        if (t.id !== taskId) return t;
        if (!subId) return fn(t);
        return { ...t, subtasks: t.subtasks.map((s) => (s.id === subId ? fn(s) : s)) };
      })
    );

  const actions = useMemo(
    () => ({
      addTask: (title: string, week: WeekKey | null) =>
        mutate((p) => [
          ...p,
          { id: uid(), title, startWeek: week, plannedWeek: week, doneWeek: null, subtasks: [], open: true },
        ]),
      addSub: (taskId: string, title: string, week: WeekKey | null) =>
        patchTask(taskId, (t) => ({
          ...t,
          open: true,
          subtasks: [
            ...t.subtasks,
            { id: uid(), title, startWeek: week, plannedWeek: week, doneWeek: null, tlOrder: Date.now() },
          ],
        })),
      toggle: (taskId: string, subId?: string) =>
        patchItem(taskId, subId, (i) => ({ ...i, doneWeek: i.doneWeek ? null : weekOfDate(new Date()) })),
      rename: (taskId: string, subId: string | undefined, title: string) =>
        patchItem(taskId, subId, (i) => ({ ...i, title })),
      remove: (taskId: string, subId?: string) =>
        mutate((p) =>
          subId
            ? p.map((t) => (t.id === taskId ? { ...t, subtasks: t.subtasks.filter((s) => s.id !== subId) } : t))
            : p.filter((t) => t.id !== taskId)
        ),
      /** Plan an item for a week, or pass null to make it unplanned. */
      moveWeek: (taskId: string, subId: string | undefined, week: WeekKey | null) =>
        patchItem(taskId, subId, (i) => ({ ...i, plannedWeek: week, startWeek: i.startWeek ?? week })),
      setNotes: (taskId: string, subId: string | undefined, notes: string) =>
        patchItem(taskId, subId, (i) => ({ ...i, notes: notes || undefined })),
      setTags: (taskId: string, subId: string | undefined, tags: string[]) =>
        patchItem(taskId, subId, (i) => {
          const t = cleanTags(tags);
          return { ...i, tags: t.length ? t : undefined };
        }),
      toggleOpen: (taskId: string) => patchTask(taskId, (t) => ({ ...t, open: !t.open })),
      reorderTasks: (from: number, to: number) => mutate((p) => reorder(p, from, to)),
      reorderSubs: (taskId: string, from: number, to: number) =>
        patchTask(taskId, (t) => ({ ...t, subtasks: reorder(t.subtasks, from, to) })),
      /** Move a subtask to a week on the timeline, optionally before another subtask. */
      moveInTimeline: (taskId: string, subId: string, week: WeekKey, before: string | null) =>
        mutate((p) => {
          if (before === subId) return p;
          const next = p.map((t) =>
            t.id !== taskId
              ? t
              : { ...t, subtasks: t.subtasks.map((s) => (s.id === subId ? { ...s, plannedWeek: week, startWeek: s.startWeek ?? week } : s)) }
          );
          const all: Subtask[] = next.flatMap((t) => t.subtasks);
          const moving = all.find((s) => s.id === subId);
          if (!moving) return p;
          const items = all
            .filter((s) => s.id !== subId && locWeek(s) === week)
            .sort((a, b) => a.tlOrder - b.tlOrder);
          let idx = before ? items.findIndex((s) => s.id === before) : -1;
          if (idx < 0) idx = items.length;
          items.splice(idx, 0, moving);
          const order = new Map(items.map((s, i) => [s.id, i]));
          return next.map((t) => ({
            ...t,
            subtasks: t.subtasks.map((s) => (order.has(s.id) ? { ...s, tlOrder: order.get(s.id)! } : s)),
          }));
        }),
      /** Move every unfinished item of a week to the start of the next week, keeping their order. */
      rollOver: (from: WeekKey) =>
        mutate((p) => {
          const to = shiftWeek(from, 1);
          const all: Subtask[] = p.flatMap((t) => t.subtasks);
          const moving = all.filter((s) => !s.doneWeek && s.plannedWeek === from).sort((a, b) => a.tlOrder - b.tlOrder);
          if (!moving.length) return p;
          const ids = new Set(moving.map((s) => s.id));
          const existing = all.filter((s) => locWeek(s) === to).sort((a, b) => a.tlOrder - b.tlOrder);
          const order = new Map([...moving, ...existing].map((s, i) => [s.id, i]));
          return p.map((t) => ({
            ...t,
            subtasks: t.subtasks.map((s) => {
              const o = order.get(s.id);
              if (o === undefined) return s;
              return ids.has(s.id) ? { ...s, plannedWeek: to, startWeek: s.startWeek ?? to, tlOrder: o } : { ...s, tlOrder: o };
            }),
          }));
        }),
      /** Swap a subtask with its neighbour inside its timeline week. */
      nudgeInTimeline: (subId: string, dir: -1 | 1) =>
        mutate((p) => {
          const all: Subtask[] = p.flatMap((t) => t.subtasks);
          const cur = all.find((s) => s.id === subId);
          if (!cur) return p;
          const items = all.filter((s) => locWeek(s) === locWeek(cur)).sort((a, b) => a.tlOrder - b.tlOrder);
          const i = items.findIndex((s) => s.id === subId);
          const j = i + dir;
          if (j < 0 || j >= items.length) return p;
          [items[i], items[j]] = [items[j], items[i]];
          const order = new Map(items.map((s, k) => [s.id, k]));
          return p.map((t) => ({
            ...t,
            subtasks: t.subtasks.map((s) => (order.has(s.id) ? { ...s, tlOrder: order.get(s.id)! } : s)),
          }));
        }),
      replaceAll: (t: Task[]) => mutate(() => t),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  return { tasks, status, error, tick, retry: load, actions };
}

export type Actions = ReturnType<typeof useTasks>["actions"];
