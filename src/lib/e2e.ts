/**
 * End-to-end encryption for pastes, using WebCrypto (works in browsers and in
 * Node 22+, so it's unit-testable).
 *
 * The browser encrypts before upload and puts the key in the URL fragment
 * (`/p/ID#<key>`). Browsers never send the fragment to the server, so the
 * server only ever stores the ciphertext blob below.
 *
 * Blob format: "v1.<iv>.<ciphertext>", both base64url. The plaintext is a
 * one-line JSON header ({ title, language }), a newline, then the content
 * verbatim. The content isn't JSON-encoded, because escaping can multiply its
 * size and break the size cap.
 */

export interface E2EPayload {
  title: string | null;
  language: string | null;
  content: string;
}

const IV_BYTES = 12;
const KEY_BYTES = 32;

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(value: string): Uint8Array<ArrayBuffer> {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base64 + "=".repeat((4 - (base64.length % 4)) % 4));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** 12-byte IV → 16 base64url chars; ciphertext includes the 16-byte GCM tag. */
const BLOB_PATTERN = /^v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{22,}$/;
/** A 32-byte key → 43 base64url chars. */
const KEY_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export function isEncryptedBlob(value: string): boolean {
  return BLOB_PATTERN.test(value);
}

export function isValidKey(value: string): boolean {
  return KEY_PATTERN.test(value);
}

/** Pulls the key out of a URL fragment such as "#abc…" (or returns null). */
export function keyFromHash(hash: string): string | null {
  const key = hash.replace(/^#/, "");
  return isValidKey(key) ? key : null;
}

async function importKey(key: string): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", fromBase64Url(key), "AES-GCM", false, [
    "encrypt",
    "decrypt",
  ]);
}

export function generateKey(): string {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(KEY_BYTES)));
}

export async function encryptPayload(
  payload: E2EPayload,
  key: string
): Promise<string> {
  const header = JSON.stringify({ title: payload.title, language: payload.language });
  const plaintext = new TextEncoder().encode(`${header}\n${payload.content}`);
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    await importKey(key),
    plaintext
  );
  return `v1.${toBase64Url(iv)}.${toBase64Url(new Uint8Array(ciphertext))}`;
}

/** Throws if the key is wrong or the blob was tampered with (GCM auth fails). */
export async function decryptPayload(blob: string, key: string): Promise<E2EPayload> {
  if (!isEncryptedBlob(blob)) throw new Error("Not an encrypted slip.");
  const [, iv, ciphertext] = blob.split(".");
  const plaintext = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: fromBase64Url(iv) },
    await importKey(key),
    fromBase64Url(ciphertext)
  );
  const text = new TextDecoder().decode(plaintext);
  const newline = text.indexOf("\n");
  const header = JSON.parse(text.slice(0, newline)) as {
    title: string | null;
    language: string | null;
  };
  return {
    title: header.title ?? null,
    language: header.language ?? null,
    content: text.slice(newline + 1),
  };
}
