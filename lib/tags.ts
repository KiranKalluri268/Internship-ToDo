export const PRESET_TAGS = ["Urgent", "Important", "Blocked", "Waiting", "Review", "Idea"] as const;
export const MAX_TAGS = 8;
export const MAX_TAG_LEN = 24;

/** Trim, drop empties and case-insensitive duplicates, and enforce the limits. */
export function cleanTags(tags: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of tags) {
    const t = raw.trim().replace(/\s+/g, " ").slice(0, MAX_TAG_LEN);
    const k = t.toLowerCase();
    if (!t || seen.has(k)) continue;
    seen.add(k);
    out.push(t);
    if (out.length >= MAX_TAGS) break;
  }
  return out;
}

const PRESET_CLASS: Record<string, string> = {
  urgent: "t-red", important: "t-amber", blocked: "t-purple", waiting: "t-blue", review: "t-green", idea: "t-teal",
};
export const tagClass = (t: string) => PRESET_CLASS[t.toLowerCase()] ?? "t-plain";
