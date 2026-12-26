import { revalidateTag } from "next/cache";
import { NextResponse, type NextRequest } from "next/server";
import { getAuditActorName, recordAdminAuditLog } from "@/lib/audit";
import { requireApiRole } from "@/lib/auth";
import { ensureSchemaReady, getSql } from "@/lib/db";
import { deleteStoredMedia } from "@/lib/media-storage";
import { isValidUuid } from "@/lib/validation";

export async function PATCH(request: NextRequest) {
  const auth = await requireApiRole(["admin"], request);
  if ("error" in auth) return auth.error;

  let body: { type?: unknown; id?: unknown; isPublished?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (
    body.type !== "lesson" ||
    !isValidUuid(body.id) ||
    typeof body.isPublished !== "boolean"
  ) {
    return NextResponse.json(
      { error: "Valid lesson id and boolean isPublished are required." },
      { status: 400 }
    );
  }

  await ensureSchemaReady();
  const sql = getSql();

  const rows = await sql`
    UPDATE public.lessons
    SET is_published = ${body.isPublished}
    WHERE id = ${body.id}::uuid
    RETURNING id::text, title, is_published
  `;

  const updated = rows[0] as
    | { id: string; title: string; is_published: boolean }
    | undefined;
  if (!updated) {
    return NextResponse.json({ error: "Lesson not found." }, { status: 404 });
  }

  await recordAdminAuditLog(sql, {
    actorId: auth.ctx.userId,
    actorName: getAuditActorName(auth.ctx),
    action: "moderation.lesson_visibility",
    targetType: "lesson",
    targetId: updated.id,
    summary: `${updated.is_published ? "Published" : "Hid"} lesson "${updated.title}"`,
  });

  revalidateTag("catalog", { expire: 0 });
  return NextResponse.json({ lesson: updated });
}

export async function DELETE(request: NextRequest) {
  const auth = await requireApiRole(["admin"], request);
  if ("error" in auth) return auth.error;

  const itemType = request.nextUrl.searchParams.get("type");
  const itemId = request.nextUrl.searchParams.get("id");

  if (
    (itemType !== "lesson" && itemType !== "live_session") ||
    !isValidUuid(itemId)
  ) {
    return NextResponse.json(
      { error: "Valid type ('lesson' | 'live_session') and id are required." },
      { status: 400 }
    );
  }

  await ensureSchemaReady();
  const sql = getSql();

  if (itemType === "lesson") {
    const deletedRows = await sql`
      DELETE FROM public.lessons
      WHERE id = ${itemId}::uuid
      RETURNING title, video_url, pdf_url
    `;
    const deleted = deletedRows[0] as
      | { title: string; video_url: string | null; pdf_url: string | null }
      | undefined;
    if (!deleted) {
      return NextResponse.json({ error: "Lesson not found." }, { status: 404 });
    }
    await Promise.all([
      deleteStoredMedia(deleted.video_url),
      deleteStoredMedia(deleted.pdf_url),
    ]);
    await recordAdminAuditLog(sql, {
      actorId: auth.ctx.userId,
      actorName: getAuditActorName(auth.ctx),
      action: "moderation.item_deleted",
      targetType: "lesson",
      targetId: itemId,
      summary: `Removed lesson "${deleted.title}" during moderation`,
    });
    revalidateTag("catalog", { expire: 0 });
    return NextResponse.json({ deleted: true });
  }

  const deletedRows = await sql`
    DELETE FROM public.live_sessions
    WHERE id = ${itemId}::uuid
    RETURNING id::text, title
  `;
  const deletedSession = deletedRows[0] as
    | { id: string; title: string }
    | undefined;
  if (!deletedSession) {
    return NextResponse.json(
      { error: "Live session not found." },
      { status: 404 }
    );
  }
  await recordAdminAuditLog(sql, {
    actorId: auth.ctx.userId,
    actorName: getAuditActorName(auth.ctx),
    action: "moderation.item_deleted",
    targetType: "live_session",
    targetId: itemId,
    summary: `Removed live session "${deletedSession.title}" during moderation`,
  });
  return NextResponse.json({ deleted: true });
}
