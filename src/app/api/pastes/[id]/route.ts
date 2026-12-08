import { NextRequest, NextResponse } from "next/server";
import { voidPaste } from "@/lib/db";

/**
 * Voids (deletes) a paste early. Needs the void token returned when the paste
 * was created, as `Authorization: Bearer <token>` or `X-Void-Token: <token>`.
 */
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const auth = req.headers.get("authorization");
  const token =
    (auth?.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "") ||
    req.headers.get("x-void-token")?.trim() ||
    "";

  if (!token) {
    return NextResponse.json({ error: "Missing void token." }, { status: 401 });
  }

  switch (voidPaste(id, token)) {
    case "voided":
      return new NextResponse(null, { status: 204 });
    case "not_found":
      return NextResponse.json(
        { error: "This slip has expired or was already read." },
        { status: 404 }
      );
    case "forbidden":
      return NextResponse.json({ error: "That void token doesn't match." }, { status: 403 });
  }
}
