import { NextRequest, NextResponse } from "next/server";
import { createPaste, type ExpiryOption } from "@/lib/db";
import { newPasteId, newVoidToken } from "@/lib/id";
import { LANGUAGES } from "@/lib/languages";
import { checkRateLimit, getClientIp } from "@/lib/rateLimit";
import {
  MAX_CONTENT_BYTES,
  MAX_ENCRYPTED_CHARS,
  MAX_VIEWS,
  formatBytes,
} from "@/lib/constants";
import { isEncryptedBlob } from "@/lib/e2e";
import { siteOrigin } from "@/lib/site";

const VALID_EXPIRY: ExpiryOption[] = ["never", "1h", "1d", "1w", "1m"];
const VALID_LANGUAGES = new Set<string>(LANGUAGES.map((l) => l.value));

/** Fields common to both upload styles, before validation. */
interface RawInput {
  content: unknown;
  title: unknown;
  language: unknown;
  expiresIn: unknown;
  maxViews: unknown;
  burnAfterRead: unknown;
  encrypted: unknown;
}

/**
 * Two ways in:
 * - JSON (`Content-Type: application/json`), used by the web form. Responds
 *   with JSON: { id, url, voidToken }.
 * - Anything else is treated as the raw paste body, for terminal use:
 *     curl --data-binary @file.py "https://host/api/pastes?lang=python&expires=1d&views=1"
 *   Responds with the URL as plain text, plus X-Paste-Id and X-Void-Token
 *   headers. Options: title, lang, expires (1h|1d|1w|1m|never), views (1..100).
 */
export async function POST(req: NextRequest) {
  const isJson = (req.headers.get("content-type") ?? "").includes("application/json");
  const fail = (message: string, status: number, headers?: HeadersInit) =>
    isJson
      ? NextResponse.json({ error: message }, { status, headers })
      : new NextResponse(`error: ${message}\n`, {
          status,
          headers: { "Content-Type": "text/plain; charset=utf-8", ...headers },
        });

  const rateLimit = checkRateLimit(getClientIp(req));
  if (!rateLimit.allowed) {
    return fail(
      "Slow down — too many slips printed from here recently. Try again shortly.",
      429,
      { "Retry-After": String(rateLimit.retryAfterSeconds) }
    );
  }

  let input: RawInput;
  if (isJson) {
    try {
      const body = await req.json();
      input = {
        content: body?.content,
        title: body?.title,
        language: body?.language,
        expiresIn: body?.expiresIn,
        maxViews: body?.maxViews,
        burnAfterRead: body?.burnAfterRead,
        encrypted: body?.encrypted,
      };
    } catch {
      return fail("Malformed request.", 400);
    }
  } else {
    // Refuse obviously oversized uploads before reading them into memory.
    const declared = Number(req.headers.get("content-length"));
    if (Number.isFinite(declared) && declared > MAX_CONTENT_BYTES) {
      return fail(`That's too long for one slip (${formatBytes(MAX_CONTENT_BYTES)} max).`, 413);
    }
    const q = req.nextUrl.searchParams;
    const views = q.get("views");
    input = {
      content: await req.text(),
      title: q.get("title"),
      language: q.get("lang") ?? q.get("language"),
      expiresIn: q.get("expires"),
      maxViews: views === null ? undefined : Number(views),
      burnAfterRead: q.get("burn") === "1" || q.get("burn") === "true",
      encrypted: false,
    };
  }

  const encrypted = input.encrypted === true;
  const content = typeof input.content === "string" ? input.content : "";

  if (encrypted) {
    if (!isEncryptedBlob(content)) {
      return fail("Encrypted slips must be uploaded as a v1 ciphertext blob.", 400);
    }
    if (content.length > MAX_ENCRYPTED_CHARS) {
      return fail(`That's too long for one slip (${formatBytes(MAX_CONTENT_BYTES)} max).`, 413);
    }
  } else {
    if (!content.trim()) {
      return fail("There's nothing to print — paste some text first.", 400);
    }
    if (Buffer.byteLength(content, "utf8") > MAX_CONTENT_BYTES) {
      return fail(`That's too long for one slip (${formatBytes(MAX_CONTENT_BYTES)} max).`, 413);
    }
  }

  // An encrypted slip's title and language travel inside the ciphertext, so
  // anything sent alongside it in the clear is dropped.
  const title =
    !encrypted && typeof input.title === "string" && input.title.trim()
      ? input.title.trim().slice(0, 120)
      : null;

  const language = encrypted
    ? null
    : typeof input.language === "string" && VALID_LANGUAGES.has(input.language)
      ? input.language
      : "plaintext";

  const expiresIn: ExpiryOption =
    typeof input.expiresIn === "string" &&
    VALID_EXPIRY.includes(input.expiresIn as ExpiryOption)
      ? (input.expiresIn as ExpiryOption)
      : "1w";

  let maxViews: number | null = null;
  if (input.maxViews !== undefined && input.maxViews !== null) {
    if (
      typeof input.maxViews !== "number" ||
      !Number.isInteger(input.maxViews) ||
      input.maxViews < 1 ||
      input.maxViews > MAX_VIEWS
    ) {
      return fail(`Reads allowed must be a whole number from 1 to ${MAX_VIEWS}.`, 400);
    }
    maxViews = input.maxViews;
  } else if (input.burnAfterRead === true) {
    maxViews = 1;
  }

  const id = newPasteId();
  const voidToken = newVoidToken();
  createPaste({ id, title, content, language, expiresIn, maxViews, encrypted, voidToken });

  const url = `${siteOrigin(req)}/p/${id}`;
  if (isJson) {
    return NextResponse.json({ id, url, voidToken }, { status: 201 });
  }
  return new NextResponse(`${url}\n`, {
    status: 201,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "X-Paste-Id": id,
      "X-Void-Token": voidToken,
    },
  });
}
