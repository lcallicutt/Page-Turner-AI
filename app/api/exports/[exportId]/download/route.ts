import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUserId } from "@/lib/auth/current-user";
import { readExportFile } from "@/lib/exports/export-service";
import { contentDisposition, mimeTypeFor } from "@/lib/exports/file-naming";

/**
 * Download a generated export.
 *
 * The file is streamed through this handler rather than served from a
 * storage URL. That is the whole point: a public blob URL is readable
 * forever by anyone who obtains it, and an unpublished manuscript
 * forwarded once would be exposed with no way to revoke it. Here, every
 * request re-checks the session and the ownership of the row.
 *
 * A file belonging to someone else, a deleted file, and a file that never
 * existed all answer 404 identically — the response never reveals which.
 */

const exportIdSchema = z.uuid();

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ exportId: string }> },
) {
  const userId = await getCurrentUserId();
  if (!userId) {
    return NextResponse.json(
      { ok: false, error: "You need to be signed in to do that." },
      { status: 401 },
    );
  }

  const { exportId } = await params;
  const parsed = exportIdSchema.safeParse(exportId);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: "Not found." }, { status: 404 });
  }

  // The ownership check lives in the service, so this route cannot skip
  // it and neither can any future caller.
  const file = await readExportFile(parsed.data, userId);
  if (!file) {
    return NextResponse.json({ ok: false, error: "Not found." }, { status: 404 });
  }

  return new NextResponse(new Uint8Array(file.bytes), {
    status: 200,
    headers: {
      "Content-Type": mimeTypeFor(file.type),
      "Content-Disposition": contentDisposition(file.fileName),
      "Content-Length": String(file.bytes.length),
      // A manuscript is private; no shared cache should ever hold it.
      "Cache-Control": "private, no-store, max-age=0",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
