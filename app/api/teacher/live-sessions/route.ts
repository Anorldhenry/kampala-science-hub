import { NextResponse, type NextRequest } from "next/server";
import { requireApiRole } from "@/lib/auth";
import { ensureSchemaReady, getSql } from "@/lib/db";
import {
  isValidUuid,
  normalizeSafeText,
  parseClassLevel,
  parseSafeHttpsUrl,
} from "@/lib/validation";

export async function POST(request: NextRequest) {
  const auth = await requireApiRole(["teacher", "admin"], request);
  if ("error" in auth) return auth.error;

  let body: {
    subjectId?: unknown;
    title?: unknown;
    classLevel?: unknown;
    meetingUrl?: unknown;
    scheduledAt?: unknown;
    durationMinutes?: unknown;
  };

  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const trimmedTitle = normalizeSafeText(body.title, { minLen: 2, maxLen: 160 });
  const safeMeetingUrl = parseSafeHttpsUrl(body.meetingUrl, 512);

  if (
    !isValidUuid(body.subjectId) ||
    !trimmedTitle ||
    typeof body.scheduledAt !== "string"
  ) {
    return NextResponse.json(
      { error: "Valid subjectId, title (2–160 chars), meetingUrl, and scheduledAt are required." },
      { status: 400 }
    );
  }

  if (!safeMeetingUrl) {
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

  let durationMinutes = 60;
  if (body.durationMinutes !== undefined) {
    if (
      typeof body.durationMinutes !== "number" ||
      !Number.isInteger(body.durationMinutes) ||
      body.durationMinutes < 15 ||
      body.durationMinutes > 360
    ) {
      return NextResponse.json(
        { error: "Duration must be a whole number between 15 and 360 minutes." },
        { status: 400 }
      );
    }
    durationMinutes = body.durationMinutes;
  }

  let classLevel = "A-Level";
  if (body.classLevel !== undefined) {
    const parsed = parseClassLevel(body.classLevel);
    if (!parsed) {
      return NextResponse.json(
        { error: "Class level must be 'A-Level', 'S.5', or 'S.6'." },
        { status: 400 }
      );
    }
    classLevel = parsed;
  }

  const subjectId = body.subjectId;
  const scheduledIso = scheduledDate.toISOString();

  await ensureSchemaReady();
  const sql = getSql();

  const periodRows = await sql`
    SELECT id::text FROM public.holiday_periods WHERE is_active = true LIMIT 1
  `;
  const activePeriodId = (periodRows[0]?.id as string | undefined) ?? null;

  try {
    const txResults = await sql.transaction((txn) => [
      txn`SELECT pg_advisory_xact_lock(90212)`,
      txn`
        WITH conflict AS (
          SELECT
            ls.id::text,
            ls.title,
            ls.scheduled_at::text,
            ls.duration_minutes,
            subj.name AS subject_name
          FROM public.live_sessions ls
          JOIN public.subjects subj ON subj.id = ls.subject_id
          WHERE ls.scheduled_at < (${scheduledIso}::timestamptz + (${durationMinutes} * interval '1 minute'))
            AND (ls.scheduled_at + (ls.duration_minutes * interval '1 minute')) > ${scheduledIso}::timestamptz
          ORDER BY ls.scheduled_at ASC
          LIMIT 1
        ),
        inserted AS (
          INSERT INTO public.live_sessions (
            subject_id,
            teacher_id,
            holiday_period_id,
            title,
            class_level,
            meeting_url,
            scheduled_at,
            duration_minutes
          )
          SELECT
            ${subjectId}::uuid,
            ${auth.ctx.userId}::uuid,
            ${activePeriodId}::uuid,
            ${trimmedTitle},
            ${classLevel},
            ${safeMeetingUrl},
            ${scheduledIso}::timestamptz,
            ${durationMinutes}
          WHERE NOT EXISTS (SELECT 1 FROM conflict)
          RETURNING
            id::text,
            subject_id::text,
            teacher_id::text,
            holiday_period_id::text,
            title,
            class_level,
            meeting_url,
            scheduled_at::text,
            duration_minutes,
            created_at::text,
            updated_at::text
        )
        SELECT
          (SELECT row_to_json(conflict) FROM conflict) AS conflict,
          (SELECT row_to_json(inserted) FROM inserted) AS session
      `,
    ]);

    const outcome = txResults[1]?.[0] as
      | {
          conflict: {
            id: string;
            title: string;
            scheduled_at: string;
            duration_minutes: number;
            subject_name: string;
          } | null;
          session: Record<string, unknown> | null;
        }
      | undefined;

    if (outcome?.conflict) {
      const c = outcome.conflict;
      const startLabel = new Date(c.scheduled_at).toLocaleString("en-UG");
      const endLabel = new Date(
        new Date(c.scheduled_at).getTime() + c.duration_minutes * 60_000
      ).toLocaleTimeString("en-UG", { hour: "2-digit", minute: "2-digit" });
      return NextResponse.json(
        {
          error: `Time slot conflict: "${c.title}" (${c.subject_name}) is already scheduled from ${startLabel} to ${endLabel}. Multiple live sessions cannot overlap.`,
        },
        { status: 409 }
      );
    }

    if (!outcome?.session) {
      return NextResponse.json(
        { error: "Failed to schedule live session." },
        { status: 400 }
      );
    }

    return NextResponse.json({ session: outcome.session }, { status: 201 });
  } catch (err) {
    console.error("Live session scheduling error:", err);
    return NextResponse.json(
      { error: "Failed to schedule live session." },
      { status: 400 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  const auth = await requireApiRole(["teacher", "admin"], request);
  if ("error" in auth) return auth.error;

  let body: {
    id?: unknown;
    subjectId?: unknown;
    title?: unknown;
    classLevel?: unknown;
    meetingUrl?: unknown;
    scheduledAt?: unknown;
    durationMinutes?: unknown;
  };

  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (!isValidUuid(body.id)) {
    return NextResponse.json(
      { error: "Valid live session id is required." },
      { status: 400 }
    );
  }

  let nextSubjectId: string | null = null;
  if (body.subjectId !== undefined) {
    if (!isValidUuid(body.subjectId)) {
      return NextResponse.json(
        { error: "Valid subjectId is required." },
        { status: 400 }
      );
    }
    nextSubjectId = body.subjectId;
  }

  let nextTitle: string | null = null;
  if (body.title !== undefined) {
    nextTitle = normalizeSafeText(body.title, { minLen: 2, maxLen: 160 });
    if (!nextTitle) {
      return NextResponse.json(
        { error: "Session title must be between 2 and 160 characters." },
        { status: 400 }
      );
    }
  }

  let nextClassLevel: string | null = null;
  if (body.classLevel !== undefined) {
    const parsed = parseClassLevel(body.classLevel);
    if (!parsed) {
      return NextResponse.json(
        { error: "Class level must be 'A-Level', 'S.5', or 'S.6'." },
        { status: 400 }
      );
    }
    nextClassLevel = parsed;
  }

  let nextMeetingUrl: string | null = null;
  if (body.meetingUrl !== undefined) {
    nextMeetingUrl = parseSafeHttpsUrl(body.meetingUrl, 512);
    if (!nextMeetingUrl) {
      return NextResponse.json(
        { error: "Enter a valid https:// meeting URL (Zoom, Google Meet, etc.)." },
        { status: 400 }
      );
    }
  }

  let nextScheduledIso: string | null = null;
  if (body.scheduledAt !== undefined) {
    if (typeof body.scheduledAt !== "string") {
      return NextResponse.json(
        { error: "Invalid scheduled date/time." },
        { status: 400 }
      );
    }
    const parsed = new Date(body.scheduledAt);
    if (Number.isNaN(parsed.getTime())) {
      return NextResponse.json(
        { error: "Invalid scheduled date/time." },
        { status: 400 }
      );
    }
    nextScheduledIso = parsed.toISOString();
  }

  let nextDurationMinutes: number | null = null;
  if (body.durationMinutes !== undefined) {
    if (
      typeof body.durationMinutes !== "number" ||
      !Number.isInteger(body.durationMinutes) ||
      body.durationMinutes < 15 ||
      body.durationMinutes > 360
    ) {
      return NextResponse.json(
        { error: "Duration must be a whole number between 15 and 360 minutes." },
        { status: 400 }
      );
    }
    nextDurationMinutes = body.durationMinutes;
  }

  if (
    nextSubjectId === null &&
    nextTitle === null &&
    nextClassLevel === null &&
    nextMeetingUrl === null &&
    nextScheduledIso === null &&
    nextDurationMinutes === null
  ) {
    return NextResponse.json(
      { error: "Provide at least one field to update." },
      { status: 400 }
    );
  }

  await ensureSchemaReady();
  const sql = getSql();
  const isAdmin = auth.ctx.role === "admin";

  const existingRows = isAdmin
    ? await sql`
        SELECT
          id::text,
          subject_id::text,
          title,
          class_level,
          meeting_url,
          scheduled_at::text,
          duration_minutes
        FROM public.live_sessions
        WHERE id = ${body.id}::uuid
        LIMIT 1
      `
    : await sql`
        SELECT
          id::text,
          subject_id::text,
          title,
          class_level,
          meeting_url,
          scheduled_at::text,
          duration_minutes
        FROM public.live_sessions
        WHERE id = ${body.id}::uuid
          AND teacher_id = ${auth.ctx.userId}::uuid
        LIMIT 1
      `;

  const existing = existingRows[0] as
    | {
        id: string;
        subject_id: string;
        title: string;
        class_level: string;
        meeting_url: string;
        scheduled_at: string;
        duration_minutes: number;
      }
    | undefined;

  if (!existing) {
    return NextResponse.json(
      { error: "Live session not found or permission denied." },
      { status: 404 }
    );
  }

  const finalSubjectId = nextSubjectId ?? existing.subject_id;
  const finalTitle = nextTitle ?? existing.title;
  const finalClassLevel = nextClassLevel ?? existing.class_level;
  const finalMeetingUrl = nextMeetingUrl ?? existing.meeting_url;
  const finalScheduledIso = nextScheduledIso ?? existing.scheduled_at;
  const finalDurationMinutes = nextDurationMinutes ?? existing.duration_minutes;

  try {
    const txResults = await sql.transaction((txn) => [
      txn`SELECT pg_advisory_xact_lock(90212)`,
      txn`
        WITH conflict AS (
          SELECT
            ls.id::text,
            ls.title,
            ls.scheduled_at::text,
            ls.duration_minutes,
            subj.name AS subject_name
          FROM public.live_sessions ls
          JOIN public.subjects subj ON subj.id = ls.subject_id
          WHERE ls.id <> ${existing.id}::uuid
            AND ls.scheduled_at < (${finalScheduledIso}::timestamptz + (${finalDurationMinutes} * interval '1 minute'))
            AND (ls.scheduled_at + (ls.duration_minutes * interval '1 minute')) > ${finalScheduledIso}::timestamptz
          ORDER BY ls.scheduled_at ASC
          LIMIT 1
        ),
        updated AS (
          UPDATE public.live_sessions
          SET
            subject_id = ${finalSubjectId}::uuid,
            title = ${finalTitle},
            class_level = ${finalClassLevel},
            meeting_url = ${finalMeetingUrl},
            scheduled_at = ${finalScheduledIso}::timestamptz,
            duration_minutes = ${finalDurationMinutes}
          WHERE id = ${existing.id}::uuid
            AND (${isAdmin}::boolean OR teacher_id = ${auth.ctx.userId}::uuid)
            AND NOT EXISTS (SELECT 1 FROM conflict)
          RETURNING
            id::text,
            subject_id::text,
            teacher_id::text,
            holiday_period_id::text,
            title,
            class_level,
            meeting_url,
            scheduled_at::text,
            duration_minutes,
            created_at::text,
            updated_at::text
        )
        SELECT
          (SELECT row_to_json(conflict) FROM conflict) AS conflict,
          (SELECT row_to_json(updated) FROM updated) AS session
      `,
    ]);

    const outcome = txResults[1]?.[0] as
      | {
          conflict: {
            id: string;
            title: string;
            scheduled_at: string;
            duration_minutes: number;
            subject_name: string;
          } | null;
          session: Record<string, unknown> | null;
        }
      | undefined;

    if (outcome?.conflict) {
      const c = outcome.conflict;
      const startLabel = new Date(c.scheduled_at).toLocaleString("en-UG");
      const endLabel = new Date(
        new Date(c.scheduled_at).getTime() + c.duration_minutes * 60_000
      ).toLocaleTimeString("en-UG", { hour: "2-digit", minute: "2-digit" });
      return NextResponse.json(
        {
          error: `Time slot conflict: "${c.title}" (${c.subject_name}) is already scheduled from ${startLabel} to ${endLabel}. Multiple live sessions cannot overlap.`,
        },
        { status: 409 }
      );
    }

    if (!outcome?.session) {
      return NextResponse.json(
        { error: "Live session not found or permission denied." },
        { status: 404 }
      );
    }

    return NextResponse.json({ session: outcome.session });
  } catch (err) {
    console.error("Live session update error:", err);
    return NextResponse.json(
      { error: "Failed to update live session. Verify the selected subject exists." },
      { status: 400 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  const auth = await requireApiRole(["teacher", "admin"], request);
  if ("error" in auth) return auth.error;

  const sessionId = request.nextUrl.searchParams.get("id");
  if (!isValidUuid(sessionId)) {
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
