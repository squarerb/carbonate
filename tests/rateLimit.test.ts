import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { checkRateLimit, getClientIp } from "@/lib/rateLimit";

function requestWith(headers: Record<string, string>) {
  return new NextRequest("http://localhost/api/pastes", { headers });
}

describe("getClientIp", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("ignores client-supplied X-Forwarded-For entries by default", () => {
    // The client claims 6.6.6.6; the proxy appended the real 203.0.113.7.
    const req = requestWith({ "x-forwarded-for": "6.6.6.6, 203.0.113.7" });
    expect(getClientIp(req)).toBe("203.0.113.7");
  });

  it("can't be dodged by rotating a spoofed X-Forwarded-For", () => {
    const a = getClientIp(requestWith({ "x-forwarded-for": "1.1.1.1, 203.0.113.7" }));
    const b = getClientIp(requestWith({ "x-forwarded-for": "2.2.2.2, 203.0.113.7" }));
    expect(a).toBe(b);
  });

  it("counts back the configured number of trusted proxy hops", () => {
    vi.stubEnv("CARBONATE_TRUSTED_PROXY_HOPS", "2");
    const req = requestWith({
      "x-forwarded-for": "6.6.6.6, 203.0.113.7, 10.0.0.2",
    });
    expect(getClientIp(req)).toBe("203.0.113.7");
  });

  it("uses the leftmost entry when the chain is shorter than the hop count", () => {
    vi.stubEnv("CARBONATE_TRUSTED_PROXY_HOPS", "3");
    expect(getClientIp(requestWith({ "x-forwarded-for": "203.0.113.7" }))).toBe(
      "203.0.113.7"
    );
  });

  it("ignores proxy headers entirely when hops is 0", () => {
    vi.stubEnv("CARBONATE_TRUSTED_PROXY_HOPS", "0");
    const req = requestWith({
      "x-forwarded-for": "203.0.113.7",
      "x-real-ip": "203.0.113.7",
    });
    expect(getClientIp(req)).toBe("unknown");
  });

  it("falls back to X-Real-IP, then to a shared bucket", () => {
    expect(getClientIp(requestWith({ "x-real-ip": "198.51.100.4" }))).toBe(
      "198.51.100.4"
    );
    expect(getClientIp(requestWith({}))).toBe("unknown");
  });

  it("falls back to the default for an invalid hop count", () => {
    vi.stubEnv("CARBONATE_TRUSTED_PROXY_HOPS", "abc");
    expect(
      getClientIp(requestWith({ "x-forwarded-for": "6.6.6.6, 203.0.113.7" }))
    ).toBe("203.0.113.7");
  });
});

describe("checkRateLimit", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("allows requests up to the limit, then blocks", () => {
    const key = "1.2.3.4";
    const results = Array.from({ length: 21 }, () => checkRateLimit(key));

    const allowedCount = results.filter((r) => r.allowed).length;
    const blockedCount = results.filter((r) => !r.allowed).length;

    expect(allowedCount).toBe(20);
    expect(blockedCount).toBe(1);
    expect(results[20].retryAfterSeconds).toBeGreaterThan(0);
  });

  it("tracks different keys independently", () => {
    for (let i = 0; i < 20; i++) {
      expect(checkRateLimit("ip-a").allowed).toBe(true);
    }
    // ip-a is now exhausted, but a different key should be unaffected.
    expect(checkRateLimit("ip-a").allowed).toBe(false);
    expect(checkRateLimit("ip-b").allowed).toBe(true);
  });

  it("resets once the window has passed", () => {
    const key = "resetting-ip";
    vi.useFakeTimers();

    for (let i = 0; i < 20; i++) {
      expect(checkRateLimit(key).allowed).toBe(true);
    }
    expect(checkRateLimit(key).allowed).toBe(false);

    vi.setSystemTime(Date.now() + 11 * 60 * 1000); // past the 10-minute window

    expect(checkRateLimit(key).allowed).toBe(true);
  });
});
