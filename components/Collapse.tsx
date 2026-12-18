"use client";

import { ReactNode, useEffect, useState } from "react";

/** Animates height open/closed. Children stay mounted until the close animation ends. */
export default function Collapse({ open, children }: { open: boolean; children: ReactNode }) {
  const [mounted, setMounted] = useState(open);
  const [shown, setShown] = useState(open);
  // Once fully open, stop clipping so popovers (like the row menu) can overflow.
  const [settled, setSettled] = useState(open);

  useEffect(() => {
    if (open) {
      setMounted(true);
      const settle = setTimeout(() => setSettled(true), 340);
      // Two frames so the closed state paints before transitioning to open.
      let b = 0;
      const a = requestAnimationFrame(() => {
        b = requestAnimationFrame(() => setShown(true));
      });
      return () => {
        cancelAnimationFrame(a);
        cancelAnimationFrame(b);
        clearTimeout(settle);
      };
    }
    setSettled(false);
    setShown(false);
    const t = setTimeout(() => setMounted(false), 280);
    return () => clearTimeout(t);
  }, [open]);

  if (!mounted) return null;
  return (
    <div className={"collapse" + (shown ? " open" : "") + (settled ? " settled" : "")}>
      <div className="collapse-inner">{children}</div>
    </div>
  );
}
