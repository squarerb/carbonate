import hljs from "highlight.js";
import { highlightWith } from "@/lib/highlightCore";

/** Server-side syntax highlighting; returns HTML safe to inject into <code>. */
export function highlight(content: string, language: string | null): string {
  return highlightWith(hljs, content, language);
}
