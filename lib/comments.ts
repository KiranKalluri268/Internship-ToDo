import type { Actor } from "./activity";

export const MAX_COMMENT = 2000;

/** Tags that offer to record a reason when they are added. */
export const REASON_TAGS = ["Blocked", "Waiting"] as const;
export const reasonTag = (t: string) => REASON_TAGS.find((x) => x.toLowerCase() === t.trim().toLowerCase());

export interface Comment {
  id: string;
  itemId: string;
  text: string;
  /** Set when the comment was written as the reason for a tag. */
  tag?: string;
  at: string; // ISO
  author: Actor;
}

/** Size of a thread, and its newest comment so readers can tell when it changed. */
export type ThreadInfo = { n: number; last: string };

/** A comment as sent to the browser. */
export type CommentView = Omit<Comment, "author"> & { author: Pick<Actor, "name" | "kind">; mine: boolean };
