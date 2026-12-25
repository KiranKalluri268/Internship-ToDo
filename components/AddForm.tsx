"use client";

import { useState } from "react";
import { WeekKey } from "@/lib/weeks";
import WeekSelect from "./WeekSelect";

export default function AddForm({
  placeholder,
  now,
  onAdd,
  compact,
  defaultWeek = null,
}: {
  placeholder: string;
  now: WeekKey;
  onAdd: (title: string, week: WeekKey | null) => void;
  compact?: boolean;
  /** Week preselected until the user picks one. */
  defaultWeek?: WeekKey | null;
}) {
  const [title, setTitle] = useState("");
  const [picked, setPicked] = useState<WeekKey | null | undefined>(undefined);
  const week = picked === undefined ? defaultWeek : picked;

  const submit = () => {
    const t = title.trim();
    if (!t) return;
    onAdd(t, week);
    setTitle("");
  };

  return (
    <form
      className={"add " + (compact ? "compact" : "")}
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={placeholder} />
      <WeekSelect value={week} allowNone now={now} onChange={setPicked} title="Week (leave unplanned to schedule later)" />
      <button type="submit" className="btn primary">
        Add
      </button>
    </form>
  );
}
