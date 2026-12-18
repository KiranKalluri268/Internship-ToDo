"use client";

import { useMemo } from "react";
import { WeekKey, addMonths, monthKey, monthLabel, monthRange, rangeLabel, weeksOfMonth } from "@/lib/weeks";

interface Props {
  value: WeekKey | null;
  /** Offer an "Unplanned" choice (value null). */
  allowNone?: boolean;
  now: WeekKey;
  onChange: (w: WeekKey | null) => void;
  disabled?: boolean;
  title?: string;
}

export default function WeekSelect({ value, allowNone, now, onChange, disabled, title }: Props) {
  const months = useMemo(() => {
    const nowM = monthKey(now);
    let lo = addMonths(nowM, -3);
    let hi = addMonths(nowM, 12);
    if (value) {
      const vm = monthKey(value);
      if (vm < lo) lo = vm;
      if (vm > hi) hi = vm;
    }
    return monthRange(lo, hi);
  }, [now, value]);

  return (
    <select
      className="wsel"
      value={value ?? ""}
      disabled={disabled}
      title={title}
      onChange={(e) => onChange(e.target.value || null)}
    >
      {allowNone && <option value="">Unplanned</option>}
      {months.map((m) => (
        <optgroup key={m} label={monthLabel(m)}>
          {weeksOfMonth(m).map((w) => (
            <option key={w} value={w}>
              Week {w.slice(-1)} ({rangeLabel(w)}){w === now ? " • now" : ""}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}
