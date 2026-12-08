import { NextRequest } from "next/server";

function parsePositiveInt(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
}

// Modest on purpose: this should stop a spam script hammering the endpoint,
// not get in the way of someone pasting a lot of legitimate text in one sitting.
// Configurable via env vars for anyone self-hosting who wants a different balance.
const WINDOW_MINUTES = parsePositiveInt(
  process.env.CARBONATE_RATE_LIMIT_WINDOW_MINUTES,
  10
);
const WINDOW_MS = WINDOW_MINUTES * 60 * 1000;
const MAX_REQUESTS_PER_WINDOW = parsePositiveInt(
  process.env.CARBONATE_RATE_LIMIT_MAX_REQUESTS,
  20
);

interface Bucket {
  count: number;
  windowStart: number;
}

declare global {
  var __carbonateRateLimit: Map<string, Bucket> | undefined;
}

function getBuckets(): Map<string, Bucket> {
  if (!global.__carbonateRateLimit) {
    global.__carbonateRateLimit = new Map();
  }
  return global.__carbonateRateLimit;
}

/** Occasional cleanup so the map doesn't grow forever on a long-running process. */
function purgeStale(buckets: Map<string, Bucket>, now: number) {
  for (const [key, bucket] of buckets) {
    if (now - bucket.windowStart > WINDOW_MS) {
      buckets.delete(key);
    }
  }
}

function trustedProxyHops(): number {
  // Read per call (not at module load) so tests can vary it.
  const raw = process.env.CARBONATE_TRUSTED_PROXY_HOPS?.trim();
  const parsed = Number(raw);
  return raw && Number.isInteger(parsed) && parsed >= 0 ? parsed : 1;
}

/**
 * Works out the client IP from proxy headers.
 *
 * Each proxy appends the address it received the request from to the right
 * of X-Forwarded-For, so anything a client puts in the header itself ends up
 * on the left. Trusting the leftmost entry lets a client pick any IP and dodge
 * the rate limit. Instead, count CARBONATE_TRUSTED_PROXY_HOPS entries from the
 * right (default 1: a single reverse proxy or platform load balancer).
 *
 * Next.js doesn't expose the socket address, so with 0 hops (no proxy) there
 * is no trustworthy IP and every request shares one bucket.
 */
export function getClientIp(req: NextRequest): string {
  const hops = trustedProxyHops();
  if (hops === 0) return "unknown";

  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    const chain = forwarded
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);
    if (chain.length > 0) {
      return chain[Math.max(0, chain.length - hops)];
    }
  }

  // nginx-style proxies set X-Real-IP themselves, overwriting any client value.
  const realIp = req.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;

  return "unknown";
}

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSeconds: number;
}

export function checkRateLimit(key: string): RateLimitResult {
  const now = Date.now();
  const buckets = getBuckets();
  purgeStale(buckets, now);

  const bucket = buckets.get(key);

  if (!bucket || now - bucket.windowStart > WINDOW_MS) {
    buckets.set(key, { count: 1, windowStart: now });
    return { allowed: true, retryAfterSeconds: 0 };
  }

  if (bucket.count >= MAX_REQUESTS_PER_WINDOW) {
    const retryAfterSeconds = Math.ceil(
      (bucket.windowStart + WINDOW_MS - now) / 1000
    );
    return { allowed: false, retryAfterSeconds };
  }

  bucket.count += 1;
  return { allowed: true, retryAfterSeconds: 0 };
}
