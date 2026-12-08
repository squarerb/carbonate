import { afterEach, describe, expect, it, vi } from "vitest";
import {
  consumeView,
  createPaste,
  peekPaste,
  viewsLeft,
  voidPaste,
} from "@/lib/db";

function makePaste(overrides: Partial<Parameters<typeof createPaste>[0]> = {}) {
  return createPaste({
    id: overrides.id ?? `TEST-${Math.random().toString(36).slice(2, 8)}`,
    title: overrides.title ?? null,
    content: overrides.content ?? "hello world",
    language: overrides.language ?? "plaintext",
    expiresIn: overrides.expiresIn ?? "never",
    maxViews: overrides.maxViews ?? null,
    encrypted: overrides.encrypted,
    voidToken: overrides.voidToken,
  });
}

describe("createPaste / peekPaste / consumeView", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("stores and returns a paste unchanged", () => {
    const created = makePaste({ content: "console.log(1)", language: "javascript" });
    const fetched = peekPaste(created.id);

    expect(fetched?.content).toBe("console.log(1)");
    expect(fetched?.language).toBe("javascript");
    expect(fetched?.maxViews).toBeNull();
    expect(fetched?.encrypted).toBe(false);
  });

  it("returns null for an ID that was never created", () => {
    expect(peekPaste("NOPE-0000")).toBeNull();
    expect(consumeView("NOPE-0000")).toBeNull();
  });

  it("a never-expiring paste survives an arbitrary amount of time", () => {
    const created = makePaste({ expiresIn: "never" });
    expect(created.expiresAt).toBeNull();

    vi.useFakeTimers();
    vi.setSystemTime(Date.now() + 365 * 24 * 60 * 60 * 1000); // +1 year

    expect(peekPaste(created.id)).not.toBeNull();
  });

  it("an expired paste is treated as missing by both reads", () => {
    const a = makePaste({ expiresIn: "1h" });
    const b = makePaste({ expiresIn: "1h", maxViews: 3 });

    vi.useFakeTimers();
    vi.setSystemTime(Date.now() + 2 * 60 * 60 * 1000); // past the 1h expiry

    expect(peekPaste(a.id)).toBeNull();
    expect(consumeView(b.id)).toBeNull();
  });

  it("a one-read paste is readable exactly once", () => {
    const created = makePaste({ content: "burn me", maxViews: 1 });

    const first = consumeView(created.id);
    expect(first?.content).toBe("burn me");
    expect(first && viewsLeft(first)).toBe(0);

    expect(consumeView(created.id)).toBeNull();
  });

  it("a view-limited paste counts down, then is destroyed", () => {
    const created = makePaste({ maxViews: 3 });

    expect(viewsLeft(consumeView(created.id)!)).toBe(2);
    expect(viewsLeft(peekPaste(created.id)!)).toBe(2);
    expect(viewsLeft(consumeView(created.id)!)).toBe(1);
    expect(viewsLeft(consumeView(created.id)!)).toBe(0);
    expect(peekPaste(created.id)).toBeNull();
  });

  it("an unlimited paste is never used up", () => {
    const created = makePaste();
    for (let i = 0; i < 5; i++) {
      expect(consumeView(created.id)?.views).toBe(0);
    }
    expect(peekPaste(created.id)).not.toBeNull();
  });

  it("peekPaste never uses up a view", () => {
    const created = makePaste({ content: "still here", maxViews: 1 });

    expect(peekPaste(created.id)?.content).toBe("still here");
    expect(peekPaste(created.id)?.content).toBe("still here");
    expect(consumeView(created.id)?.content).toBe("still here");
    expect(peekPaste(created.id)).toBeNull();
  });
});

describe("voidPaste", () => {
  it("deletes a paste given its void token", () => {
    const created = makePaste({ voidToken: "secret-token" });
    expect(voidPaste(created.id, "secret-token")).toBe("voided");
    expect(peekPaste(created.id)).toBeNull();
  });

  it("refuses a wrong token and leaves the paste alone", () => {
    const created = makePaste({ voidToken: "secret-token" });
    expect(voidPaste(created.id, "wrong-token")).toBe("forbidden");
    expect(peekPaste(created.id)).not.toBeNull();
  });

  it("refuses pastes created without a token", () => {
    const created = makePaste();
    expect(voidPaste(created.id, "anything")).toBe("forbidden");
  });

  it("reports a missing paste", () => {
    expect(voidPaste("NOPE-0000", "anything")).toBe("not_found");
  });
});
