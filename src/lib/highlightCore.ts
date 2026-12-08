import type { HLJSApi } from "highlight.js";

export function escapeHtml(content: string): string {
  return content
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/** Returns HTML safe to inject into <code>, whichever hljs build is passed. */
export function highlightWith(
  hljs: HLJSApi,
  content: string,
  language: string | null
): string {
  if (language && language !== "plaintext" && hljs.getLanguage(language)) {
    return hljs.highlight(content, { language }).value;
  }
  return escapeHtml(content);
}
