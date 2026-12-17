"use client";

import { ReactNode } from "react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

/** Sortable wrapper; children receives the drag handle (works with mouse, touch and keyboard). */
export function SortableBox({
  id,
  className,
  children,
}: {
  id: string;
  className?: string;
  children: (handle: ReactNode) => ReactNode;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id });
  const handle = (
    <span className="handle" ref={setActivatorNodeRef} title="Drag to reorder" {...attributes} {...listeners}>
      ⠿
    </span>
  );
  return (
    <div
      ref={setNodeRef}
      className={className}
      style={{
        transform: CSS.Translate.toString(transform),
        transition,
        opacity: isDragging ? 0.5 : 1,
        position: "relative",
        zIndex: isDragging ? 5 : undefined,
      }}
    >
      {children(handle)}
    </div>
  );
}
