import { Item } from "@/lib/types";
import { WeekKey, shortLabel } from "@/lib/weeks";

/** Mini timeline: start week → moved-to / completed week. */
export default function Span({ item, now, always }: { item: Item; now: WeekKey; always?: boolean }) {
  const s = item.startWeek ? shortLabel(item.startWeek) : "";
  if (item.doneWeek) {
    const d = shortLabel(item.doneWeek);
    return (
      <span className="span done" title="Completed">
        {!item.startWeek || item.doneWeek === item.startWeek ? (
          <>✓ Done {d}</>
        ) : (
          <>
            {s} <i>→</i> ✓ Done {d}
          </>
        )}
      </span>
    );
  }
  if (!item.plannedWeek) {
    return always ? (
      <span className="span unplanned" title="Not on the timeline yet">
        Unplanned
      </span>
    ) : null;
  }
  if (item.plannedWeek !== item.startWeek) {
    return (
      <span className="span moved" title="Moved">
        {s} <i>→</i> Moved to {shortLabel(item.plannedWeek)}
      </span>
    );
  }
  const overdue = item.plannedWeek < now;
  if (!overdue && !always) return null; // on-schedule items need no badge
  return (
    <span className={"span " + (overdue ? "overdue" : "planned")}>
      {overdue ? "Overdue · " : "Planned "}
      {s}
    </span>
  );
}
