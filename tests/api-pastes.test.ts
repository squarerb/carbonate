import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/pastes/route";
import { DELETE } from "@/app/api/pastes/[id]/route";
import { peekPaste } from "@/lib/db";
import { encryptPayload, generateKey } from "@/lib/e2e";
import { MAX_CONTENT_BYTES, MAX_ENCRYPTED_CHARS } from "@/lib/constants";

function postRequest(body: unknown) {
  return new NextRequest("http://localhost/api/pastes", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("POST /api/pastes", () => {
  it("rejects empty content", async () => {
    const res = await POST(postRequest({ content: "   " }));
    expect(res.status).toBe(400);
  });

  it("rejects content over the size cap", async () => {
    const res = await POST(
      postRequest({ content: "a".repeat(MAX_CONTENT_BYTES + 1) })
    );
    expect(res.status).toBe(413);
  });

  it("creates a paste and returns its ID", async () => {
    const res = await POST(postRequest({ content: "hello from a test" }));
    expect(res.status).toBe(201);

    const { id } = await res.json();
    expect(id).toMatch(/^[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/);

    const stored = peekPaste(id);
    expect(stored?.content).toBe("hello from a test");
  });

  it("falls back to safe defaults for invalid language/expiry", async () => {
    const res = await POST(
      postRequest({
        content: "test",
        language: "not-a-real-language",
        expiresIn: "not-a-real-option",
      })
    );
    const { id } = await res.json();
    const stored = peekPaste(id);

    expect(stored?.language).toBe("plaintext");
    expect(stored?.expiresAt).not.toBeNull(); // default expiry ("1w") is not "never"
  });

  it("treats the legacy burnAfterRead flag as a one-read limit", async () => {
    const res = await POST(
      postRequest({ content: "one time only", burnAfterRead: true })
    );
    const { id } = await res.json();
    expect(peekPaste(id)?.maxViews).toBe(1);
  });

  it("stores a view limit", async () => {
    const res = await POST(postRequest({ content: "x", maxViews: 5 }));
    const { id } = await res.json();
    expect(peekPaste(id)?.maxViews).toBe(5);
  });

  it.each([0, 101, 2.5, "3"])("rejects a view limit of %j", async (maxViews) => {
    const res = await POST(postRequest({ content: "x", maxViews }));
    expect(res.status).toBe(400);
  });

  it("returns a URL and a void token that can delete the paste", async () => {
    const res = await POST(postRequest({ content: "x" }));
    const { id, url, voidToken } = await res.json();
    expect(url).toBe(`http://localhost/p/${id}`);
    expect(voidToken).toMatch(/^[A-Za-z0-9_-]{32}$/);

    const del = await DELETE(
      new NextRequest(`http://localhost/api/pastes/${id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${voidToken}` },
      }),
      { params: Promise.resolve({ id }) }
    );
    expect(del.status).toBe(204);
    expect(peekPaste(id)).toBeNull();
  });

  it("stores an encrypted blob and drops cleartext title/language", async () => {
    const key = generateKey();
    const blob = await encryptPayload(
      { title: "t", language: "python", content: "print(1)" },
      key
    );
    const res = await POST(
      postRequest({ content: blob, encrypted: true, title: "leak", language: "python" })
    );
    expect(res.status).toBe(201);
    const { id } = await res.json();

    const stored = peekPaste(id);
    expect(stored).toMatchObject({ content: blob, encrypted: true, title: null, language: null });
  });

  it("rejects an encrypted upload that isn't a ciphertext blob", async () => {
    const res = await POST(postRequest({ content: "plain text", encrypted: true }));
    expect(res.status).toBe(400);
  });

  it("rejects an encrypted blob over the size cap", async () => {
    const blob = "v1.AAAAAAAAAAAAAAAA." + "A".repeat(MAX_ENCRYPTED_CHARS);
    const res = await POST(postRequest({ content: blob, encrypted: true }));
    expect(res.status).toBe(413);
  });

  it("stops accepting requests once the rate limit is hit", async () => {
    let lastStatus = 0;
    for (let i = 0; i < 21; i++) {
      const res = await POST(postRequest({ content: `paste ${i}` }));
      lastStatus = res.status;
    }
    expect(lastStatus).toBe(429);
  });
});

describe("POST /api/pastes from a terminal (raw body)", () => {
  function rawPost(body: string, query = "", headers: Record<string, string> = {}) {
    return new NextRequest(`http://localhost/api/pastes${query}`, {
      method: "POST",
      // curl --data-binary sends this content type by default.
      headers: { "Content-Type": "application/x-www-form-urlencoded", ...headers },
      body,
    });
  }

  it("takes the body verbatim and answers with the URL as text", async () => {
    const body = "a=1&b=2\n  keep   spacing\n";
    const res = await POST(rawPost(body));
    expect(res.status).toBe(201);
    expect(res.headers.get("Content-Type")).toContain("text/plain");

    const id = res.headers.get("X-Paste-Id")!;
    expect(await res.text()).toBe(`http://localhost/p/${id}\n`);
    expect(res.headers.get("X-Void-Token")).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(peekPaste(id)?.content).toBe(body);
  });

  it("reads options from the query string", async () => {
    const res = await POST(
      rawPost("print(1)", "?lang=python&expires=never&views=2&title=hello")
    );
    const stored = peekPaste(res.headers.get("X-Paste-Id")!);
    expect(stored).toMatchObject({
      language: "python",
      expiresAt: null,
      maxViews: 2,
      title: "hello",
    });
  });

  it("supports burn=1 as a one-read limit", async () => {
    const res = await POST(rawPost("x", "?burn=1"));
    expect(peekPaste(res.headers.get("X-Paste-Id")!)?.maxViews).toBe(1);
  });

  it("answers errors as plain text", async () => {
    const res = await POST(rawPost("   "));
    expect(res.status).toBe(400);
    expect(await res.text()).toMatch(/^error: /);
  });

  it("refuses an oversized upload by its Content-Length", async () => {
    const res = await POST(
      rawPost("x", "", { "Content-Length": String(MAX_CONTENT_BYTES + 1) })
    );
    expect(res.status).toBe(413);
  });

  it("uses NEXT_PUBLIC_SITE_URL for the returned link when set", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://slips.example/");
    try {
      const res = await POST(rawPost("x"));
      expect(await res.text()).toMatch(/^https:\/\/slips\.example\/p\//);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe("DELETE /api/pastes/[id]", () => {
  async function created() {
    const res = await POST(postRequest({ content: "x" }));
    return (await res.json()) as { id: string; voidToken: string };
  }
  function del(id: string, headers: Record<string, string>) {
    return DELETE(
      new NextRequest(`http://localhost/api/pastes/${id}`, { method: "DELETE", headers }),
      { params: Promise.resolve({ id }) }
    );
  }

  it("accepts the token in X-Void-Token", async () => {
    const { id, voidToken } = await created();
    expect((await del(id, { "X-Void-Token": voidToken })).status).toBe(204);
  });

  it("needs a token", async () => {
    const { id } = await created();
    expect((await del(id, {})).status).toBe(401);
  });

  it("refuses a wrong token", async () => {
    const { id } = await created();
    expect((await del(id, { Authorization: "Bearer nope" })).status).toBe(403);
    expect(peekPaste(id)).not.toBeNull();
  });

  it("404s for a missing paste", async () => {
    expect((await del("NOPE-0000", { Authorization: "Bearer x" })).status).toBe(404);
  });
});
