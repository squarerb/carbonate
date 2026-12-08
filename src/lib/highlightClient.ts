import { highlightWith } from "@/lib/highlightCore";

/**
 * Browser-side highlighting, needed for end-to-end encrypted pastes, which the
 * server can't read. It loads highlight.js's "common" build only when needed,
 * and that build covers every language in languages.ts.
 */
export async function highlightInBrowser(
  content: string,
  language: string | null
): Promise<string> {
  const { default: hljs } = await import("highlight.js/lib/common");
  return highlightWith(hljs, content, language);
}
