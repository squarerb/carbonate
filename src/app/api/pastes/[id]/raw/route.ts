import { NextRequest, NextResponse } from "next/server";
import { peekPaste } from "@/lib/db";

// Raw text is served from the app's own origin, so stop browsers from ever
// sniffing it as HTML, and keep it out of search engines.
const SAFE_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "X-Robots-Tag": "noindex, nofollow",
};

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const paste = peekPaste(id);

  if (!paste) {
    return NextResponse.json(
      { error: "This slip has expired or was already read." },
      { status: 404, headers: SAFE_HEADERS }
    );
  }

  // A GET must never use up a view, because link-preview bots and
  // prefetchers issue GETs too. View-limited slips are revealed only through
  // the view page's Reveal button. Encrypted slips can only be read by a
  // browser that has the key from the link's #fragment.
  if (paste.maxViews !== null || paste.encrypted) {
    const why = paste.encrypted ? "is end-to-end encrypted" : "has a read limit";
    return NextResponse.json(
      { error: `This slip ${why}. Open /p/${paste.id} in a browser to read it.` },
      { status: 403, headers: SAFE_HEADERS }
    );
  }

  return new NextResponse(paste.content, {
    headers: { "Content-Type": "text/plain; charset=utf-8", ...SAFE_HEADERS },
  });
}
