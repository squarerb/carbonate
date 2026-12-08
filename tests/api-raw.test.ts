import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "@/app/api/pastes/[id]/raw/route";
import { createPaste, peekPaste } from "@/lib/db";

function rawRequest(id: string) {
  return new NextRequest(`http://localhost/api/pastes/${id}/raw`);
}

describe("GET /api/pastes/[id]/raw", () => {
  it("returns plain text content for an existing paste", async () => {
    createPaste({
      id: "RAW1-TEST",
      title: null,
      content: "plain text body",
      language: "plaintext",
      expiresIn: "never",
      maxViews: null,
    });

    const res = await GET(rawRequest("RAW1-TEST"), {
      params: Promise.resolve({ id: "RAW1-TEST" }),
    });

    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toContain("text/plain");
    expect(await res.text()).toBe("plain text body");
    expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(res.headers.get("X-Robots-Tag")).toContain("noindex");
  });

  it("returns 404 for a missing paste", async () => {
    const res = await GET(rawRequest("NOPE-0000"), {
      params: Promise.resolve({ id: "NOPE-0000" }),
    });
    expect(res.status).toBe(404);
  });

  it("refuses a burn-after-read paste without consuming it", async () => {
    createPaste({
      id: "BURN-RAW1",
      title: null,
      content: "read me once",
      language: "plaintext",
      expiresIn: "never",
      maxViews: 1,
    });

    // Repeated GETs (e.g. a link-preview bot) must neither leak nor burn it.
    for (let i = 0; i < 2; i++) {
      const res = await GET(rawRequest("BURN-RAW1"), {
        params: Promise.resolve({ id: "BURN-RAW1" }),
      });
      expect(res.status).toBe(403);
      expect(await res.text()).not.toContain("read me once");
    }

    expect(peekPaste("BURN-RAW1")?.content).toBe("read me once");
  });

  it("refuses an encrypted paste", async () => {
    createPaste({
      id: "ENCR-RAW1",
      title: null,
      content: "v1.AAAAAAAAAAAAAAAA.AAAAAAAAAAAAAAAAAAAAAA",
      language: null,
      expiresIn: "never",
      maxViews: null,
      encrypted: true,
    });
    const res = await GET(rawRequest("ENCR-RAW1"), {
      params: Promise.resolve({ id: "ENCR-RAW1" }),
    });
    expect(res.status).toBe(403);
    expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
  });
});
