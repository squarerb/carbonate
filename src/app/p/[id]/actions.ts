"use server";

import { consumeView, viewsLeft } from "@/lib/db";
import { highlight } from "@/lib/highlight";

export interface RevealedPaste {
  title: string | null;
  language: string | null;
  /** The ciphertext blob when `encrypted` is true. */
  content: string;
  /** Server-highlighted HTML; null for encrypted slips (the browser does it). */
  highlighted: string | null;
  encrypted: boolean;
  /** Reads left after this one; 0 means this read destroyed the slip. */
  viewsLeft: number | null;
}

/**
 * Uses up one read of a view-limited paste. This is a server action, so it
 * only runs on an explicit POST from the "Reveal" button. A plain GET of
 * /p/[id] (such as a chat app unfurling the link) can't trigger it.
 */
export async function revealPaste(id: string): Promise<RevealedPaste | null> {
  const paste = consumeView(id);
  if (!paste) return null;
  return {
    title: paste.title,
    language: paste.language,
    content: paste.content,
    highlighted: paste.encrypted ? null : highlight(paste.content, paste.language),
    encrypted: paste.encrypted,
    viewsLeft: viewsLeft(paste),
  };
}
