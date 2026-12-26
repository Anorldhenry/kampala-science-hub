import { NextResponse, type NextRequest } from "next/server";
import { getAuditActorName, recordAdminAuditLog } from "@/lib/audit";
import { requireApiRole } from "@/lib/auth";
import { ensureSchemaReady, getSql } from "@/lib/db";
import { isValidUuid, normalizeSafeText } from "@/lib/validation";

/**
 * Grants manual holiday-term subject access for a student (e.g. support-assisted
 * Mobile Money payments or scholarship credits).
 */
export async function POST(request: NextRequest) {
  const auth = await requireApiRole(["admin"], request);
  if ("error" in auth) return auth.error;

  let body: {
    studentId?: unknown;
    holidayPeriodId?: unknown;
    subjectIds?: unknown;
    reason?: unknown;
  };

  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (!isValidUuid(body.studentId) || !isValidUuid(body.holidayPeriodId)) {
    return NextResponse.json(
      { error: "Valid studentId and holidayPeriodId are required." },
      { status: 400 }
    );
  }

  const subjectIds = Array.isArray(body.subjectIds)
    ? Array.from(
        new Set(body.subjectIds.filter((id): id is string => isValidUuid(id)))
      ).slice(0, 4)
    : [];

  if (subjectIds.length === 0) {
    return NextResponse.json(
      { error: "Select at least 1 valid subject to grant." },
      { status: 400 }
    );
  }

  let cleanReason = "";
  if (body.reason !== undefined) {
    if (typeof body.reason !== "string") {
      return NextResponse.json(
        { error: "Grant note/reason must be text." },
        { status: 400 }
      );
    }
    const normalized = normalizeSafeText(body.reason, { maxLen: 240 });
    if (normalized === null) {
      return NextResponse.json(
        { error: "Grant note/reason must be at most 240 characters." },
        { status: 400 }
      );
    }
    cleanReason = normalized;
  }

  await ensureSchemaReady();
  const sql = getSql();

  const [studentRows, periodRows, subjectRows] = await Promise.all([
    sql`
      SELECT id::text, full_name, email
      FROM public.profiles
      WHERE id = ${body.studentId}::uuid
      LIMIT 1
    `,
    sql`
      SELECT id::text, name
      FROM public.holiday_periods
      WHERE id = ${body.holidayPeriodId}::uuid
      LIMIT 1
    `,
    sql`
      SELECT id::text, name
      FROM public.subjects
      WHERE id = ANY(${subjectIds}::uuid[])
      ORDER BY name ASC
    `,
  ]);

  const student = studentRows[0] as
    | { id: string; full_name: string; email: string }
    | undefined;
  const period = periodRows[0] as { id: string; name: string } | undefined;
  const validSubjects = subjectRows as { id: string; name: string }[];

  if (!student || !period) {
    return NextResponse.json(
      { error: "Selected student or holiday period does not exist." },
      { status: 404 }
    );
  }

  if (validSubjects.length !== subjectIds.length) {
    return NextResponse.json(
      { error: "One or more selected subjects were not found." },
      { status: 400 }
    );
  }

  const grantedRows = await sql`
    INSERT INTO public.subscriptions (
      student_id,
      subject_id,
      holiday_period_id,
      transaction_id,
      status
    )
    SELECT
      ${student.id}::uuid,
      subj_id,
      ${period.id}::uuid,
      NULL,
      'active'
    FROM unnest(${subjectIds}::uuid[]) AS subj_id
    ON CONFLICT (student_id, subject_id, holiday_period_id)
    DO UPDATE SET
      status = 'active'
    RETURNING id::text, subject_id::text, status
  `;

  const studentLabel = student.full_name || student.email;
  const subjectNames = validSubjects.map((s) => s.name).join(", ");
  const reasonSuffix = cleanReason ? ` (${cleanReason})` : "";

  await recordAdminAuditLog(sql, {
    actorId: auth.ctx.userId,
    actorName: getAuditActorName(auth.ctx),
    action: "subscription.granted",
    targetType: "subscription",
    targetId: student.id,
    summary: `Granted ${subjectNames} to ${studentLabel} for "${period.name}"${reasonSuffix}`,
    metadata: {
      studentId: student.id,
      studentEmail: student.email,
      holidayPeriodId: period.id,
      holidayPeriodName: period.name,
      subjectIds,
      subjectNames: validSubjects.map((s) => s.name),
      reason: cleanReason || null,
    },
  });

  return NextResponse.json(
    {
      grantedCount: grantedRows.length,
      message: `Granted ${subjectNames} to ${studentLabel} for "${period.name}".`,
    },
    { status: 201 }
  );
}

/**
 * Revokes an active subscription row (`status = 'expired'`) while preserving
 * billing and audit history.
 */
export async function DELETE(request: NextRequest) {
  const auth = await requireApiRole(["admin"], request);
  if ("error" in auth) return auth.error;

  const subscriptionId = request.nextUrl.searchParams.get("id");
  const rawReason = request.nextUrl.searchParams.get("reason") ?? "";

  if (!isValidUuid(subscriptionId)) {
    return NextResponse.json(
      { error: "Valid subscription id is required." },
      { status: 400 }
    );
  }

  const cleanReason =
    normalizeSafeText(rawReason, { maxLen: 240 }) ?? "";

  await ensureSchemaReady();
  const sql = getSql();

  const updatedRows = await sql`
    UPDATE public.subscriptions sub
    SET status = 'expired'
    FROM public.profiles p, public.subjects subj, public.holiday_periods hp
    WHERE sub.id = ${subscriptionId}::uuid
      AND sub.status = 'active'
      AND p.id = sub.student_id
      AND subj.id = sub.subject_id
      AND hp.id = sub.holiday_period_id
    RETURNING
      sub.id::text,
      sub.student_id::text,
      COALESCE(NULLIF(p.full_name, ''), p.email) AS student_label,
      subj.name AS subject_name,
      hp.name AS holiday_period_name
  `;

  const revoked = updatedRows[0] as
    | {
        id: string;
        student_id: string;
        student_label: string;
        subject_name: string;
        holiday_period_name: string;
      }
    | undefined;

  if (!revoked) {
    return NextResponse.json(
      { error: "Active subscription not found or already revoked." },
      { status: 404 }
    );
  }

  const reasonSuffix = cleanReason ? ` (${cleanReason})` : "";

  await recordAdminAuditLog(sql, {
    actorId: auth.ctx.userId,
    actorName: getAuditActorName(auth.ctx),
    action: "subscription.revoked",
    targetType: "subscription",
    targetId: revoked.id,
    summary: `Revoked ${revoked.subject_name} from ${revoked.student_label} for "${revoked.holiday_period_name}"${reasonSuffix}`,
    metadata: {
      subscriptionId: revoked.id,
      studentId: revoked.student_id,
      subjectName: revoked.subject_name,
      holidayPeriodName: revoked.holiday_period_name,
      reason: cleanReason || null,
    },
  });

  return NextResponse.json({
    revoked: true,
    message: `Revoked ${revoked.subject_name} access for ${revoked.student_label}.`,
  });
}
