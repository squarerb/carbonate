import type { NextRequest } from "next/server";

/** Public origin for absolute links: NEXT_PUBLIC_SITE_URL, else the request's. */
export function siteOrigin(req: NextRequest): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/+$/, "");
  return configured || req.nextUrl.origin;
}
