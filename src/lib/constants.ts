const DEFAULT_MAX_CONTENT_BYTES = 512 * 1024; // 512KB — plenty for text/code, keeps sqlite happy

function parsePositiveInt(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
}

// Configurable via NEXT_PUBLIC_MAX_CONTENT_BYTES so it's baked into the client
// bundle at build time — this constant is shared by the client-side byte
// counter (PasteForm) and the server-side check (the API route), and both
// need to agree on the same number without a network round trip.
export const MAX_CONTENT_BYTES = parsePositiveInt(
  process.env.NEXT_PUBLIC_MAX_CONTENT_BYTES,
  DEFAULT_MAX_CONTENT_BYTES
);

/**
 * Upper bound on an end-to-end encrypted blob. The server can't measure the
 * plaintext, so it allows for base64url (4/3), the small JSON header (title up
 * to 120 chars), the IV, the GCM tag and the "v1.." framing.
 */
export const MAX_ENCRYPTED_CHARS =
  Math.ceil(((MAX_CONTENT_BYTES + 1024) * 4) / 3) + 64;

/** Choices offered for "reads allowed"; the API accepts any 1..MAX_VIEWS. */
export const VIEW_LIMIT_OPTIONS = [1, 2, 3, 5, 10] as const;
export const MAX_VIEWS = 100;

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

