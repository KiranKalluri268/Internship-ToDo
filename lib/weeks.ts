// Week keys look like "2026-12-3" = December 2026, Week 3.
// Day-based weeks: W1 = 1-7, W2 = 8-14, W3 = 15-21, W4 = 22-end of month.
export type WeekKey = string;

const SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const FULL = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export const mk = (y: number, m: number, w: number): WeekKey =>
  `${y}-${String(m + 1).padStart(2, "0")}-${w}`;

export const parse = (k: WeekKey) => {
  const [y, m, w] = k.split("-").map(Number);
  return { y, m: m - 1, w };
};

export const weekOfDate = (d: Date): WeekKey =>
  mk(d.getFullYear(), d.getMonth(), Math.min(4, Math.ceil(d.getDate() / 7)));

const daysIn = (y: number, m: number) => new Date(y, m + 1, 0).getDate();

export const rangeLabel = (k: WeekKey) => {
  const { y, m, w } = parse(k);
  return `${(w - 1) * 7 + 1}–${w === 4 ? daysIn(y, m) : w * 7}`;
};

export const shortLabel = (k: WeekKey) => {
  const { m, w } = parse(k);
  return `${SHORT[m]} W${w}`;
};

export const monthKey = (k: WeekKey) => k.slice(0, 7);

export const monthLabel = (mkey: string) => {
  const [y, m] = mkey.split("-").map(Number);
  return `${FULL[m - 1]} ${y}`;
};

export const weeksOfMonth = (mkey: string): WeekKey[] => [1, 2, 3, 4].map((w) => `${mkey}-${w}`);

export const addMonths = (mkey: string, n: number): string => {
  const [y, m] = mkey.split("-").map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};

/** The week n weeks after (or before, if negative) the given one. */
export function shiftWeek(k: WeekKey, n: number): WeekKey {
  const { y, m, w } = parse(k);
  const total = w - 1 + n;
  const mm = addMonths(`${y}-${String(m + 1).padStart(2, "0")}`, Math.floor(total / 4));
  const [yy, mo] = mm.split("-").map(Number);
  return mk(yy, mo - 1, (((total % 4) + 4) % 4) + 1);
}

/** Contiguous list of month keys from a to b inclusive. */
export const monthRange = (a: string, b: string): string[] => {
  const out: string[] = [];
  let cur = a;
  while (cur <= b && out.length < 240) {
    out.push(cur);
    cur = addMonths(cur, 1);
  }
  return out;
};
