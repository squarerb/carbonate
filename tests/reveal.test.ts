import { describe, expect, it } from "vitest";
import { revealPaste } from "@/app/p/[id]/actions";
import { createPaste } from "@/lib/db";

describe("revealPaste (sealed slip reveal action)", () => {
  it("returns highlighted content once for a one-read slip, then nothing", async () => {
    createPaste({
      id: "BURN-REV1",
      title: "hidden title",
      content: "<b>secret</b>",
      language: "plaintext",
      expiresIn: "never",
      maxViews: 1,
    });

    const first = await revealPaste("BURN-REV1");
    expect(first).toMatchObject({
      title: "hidden title",
      content: "<b>secret</b>",
      highlighted: "&lt;b&gt;secret&lt;/b&gt;",
      encrypted: false,
      viewsLeft: 0,
    });

    expect(await revealPaste("BURN-REV1")).toBeNull();
  });

  it("counts down a multi-read slip", async () => {
    createPaste({
      id: "LIMT-REV1",
      title: null,
      content: "x",
      language: "plaintext",
      expiresIn: "never",
      maxViews: 2,
    });
    expect((await revealPaste("LIMT-REV1"))?.viewsLeft).toBe(1);
    expect((await revealPaste("LIMT-REV1"))?.viewsLeft).toBe(0);
    expect(await revealPaste("LIMT-REV1")).toBeNull();
  });

  it("returns ciphertext without highlighting for encrypted slips", async () => {
    createPaste({
      id: "ENCR-REV1",
      title: null,
      content: "v1.AAAAAAAAAAAAAAAA.AAAAAAAAAAAAAAAAAAAAAA",
      language: null,
      expiresIn: "never",
      maxViews: 1,
      encrypted: true,
    });
    const slip = await revealPaste("ENCR-REV1");
    expect(slip?.encrypted).toBe(true);
    expect(slip?.highlighted).toBeNull();
  });

  it("returns null for a missing paste", async () => {
    expect(await revealPaste("NOPE-0000")).toBeNull();
  });
});
