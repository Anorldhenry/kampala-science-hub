import { NextResponse, type NextRequest } from "next/server";
import { requireApiRole } from "@/lib/auth";
import { ensureSchemaReady, getSql } from "@/lib/db";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: NextRequest) {
  const auth = await requireApiRole(["teacher", "admin"]);
  if ("error" in auth) return auth.error;

  let body: {
    subjectId?: unknown;
    title?: unknown;
    meetingUrl?: unknown;
    scheduledAt?: unknown;
    durationMinutes?: unknown;
  };

  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (
    typeof body.subjectId !== "string" ||
    !UUID_REGEX.test(body.subjectId) ||
    typeof body.title !== "string" ||
    !body.title.trim() ||
    typeof body.meetingUrl !== "string" ||
    typeof body.scheduledAt !== "string"
  ) {
    return NextResponse.json(
      { error: "subjectId, title, meetingUrl, and scheduledAt are required." },
      { status: 400 }
    );
  }

  let parsedMeetingUrl: URL;
  try {
    parsedMeetingUrl = new URL(body.meetingUrl.trim());
    if (parsedMeetingUrl.protocol !== "https:") {
      throw new Error("Only https:// meeting links are allowed.");
    }
  } catch {
    return NextResponse.json(
      { error: "Enter a valid https:// meeting URL (Zoom, Google Meet, etc.)." },
      { status: 400 }
    );
  }

  const scheduledDate = new Date(body.scheduledAt);
  if (Number.isNaN(scheduledDate.getTime())) {
    return NextResponse.json(
      { error: "Invalid scheduled date/time." },
      { status: 400 }
    );
  }

  const durationMinutes =
    typeof body.durationMinutes === "number" &&
    Number.isInteger(body.durationMinutes) &&
    body.durationMinutes > 0 &&
    body.durationMinutes <= 360
      ? body.durationMinutes
      : 60;

  await ensureSchemaReady();
  const sql = getSql();

  const periodRows = await sql`
    SELECT id::text FROM public.holiday_periods WHERE is_active = true LIMIT 1
  `;
  const activePeriodId = (periodRows[0]?.id as string | undefined) ?? null;

  try {
    const rows = await sql`
      INSERT INTO public.live_sessions (
        subject_id,
        teacher_id,
        holiday_period_id,
        title,
        meeting_url,
        scheduled_at,
        duration_minutes
      )
      VALUES (
        ${body.subjectId}::uuid,
        ${auth.ctx.userId}::uuid,
        ${activePeriodId}::uuid,
        ${body.title.trim()},
        ${parsedMeetingUrl.toString()},
        ${scheduledDate.toISOString()}::timestamptz,
        ${durationMinutes}
      )
      RETURNING
        id::text,
        subject_id::text,
        teacher_id::text,
        holiday_period_id::text,
        title,
        meeting_url,
        scheduled_at::text,
        duration_minutes,
        created_at::text,
        updated_at::text
    `;

    const session = rows[0];
    if (!session) {
      return NextResponse.json(
        { error: "Failed to schedule live session." },
        { status: 400 }
      );
    }

    return NextResponse.json({ session }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to schedule live session.",
      },
      { status: 400 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  const auth = await requireApiRole(["teacher", "admin"]);
  if ("error" in auth) return auth.error;

  const sessionId = request.nextUrl.searchParams.get("id");
  if (!sessionId || !UUID_REGEX.test(sessionId)) {
    return NextResponse.json(
      { error: "Valid live session id is required." },
      { status: 400 }
    );
  }

  await ensureSchemaReady();
  const sql = getSql();

  const deleted =
    auth.ctx.role === "admin"
      ? await sql`
          DELETE FROM public.live_sessions
          WHERE id = ${sessionId}::uuid
          RETURNING id::text
        `
      : await sql`
          DELETE FROM public.live_sessions
          WHERE id = ${sessionId}::uuid
            AND teacher_id = ${auth.ctx.userId}::uuid
          RETURNING id::text
        `;

  if (!deleted[0]) {
    return NextResponse.json(
      { error: "Live session not found or permission denied." },
      { status: 404 }
    );
  }

  return NextResponse.json({ deleted: true });
}
