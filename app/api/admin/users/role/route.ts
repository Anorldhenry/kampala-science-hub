import { NextResponse, type NextRequest } from "next/server";
import { getAuditActorName, recordAdminAuditLog } from "@/lib/audit";
import { requireApiRole } from "@/lib/auth";
import { ensureSchemaReady, getSql } from "@/lib/db";
import { isValidUuid } from "@/lib/validation";
import type { UserRole } from "@/types/database";

const VALID_ROLES: UserRole[] = ["student", "teacher", "admin"];

export async function PATCH(request: NextRequest) {
  const auth = await requireApiRole(["admin"], request);
  if ("error" in auth) return auth.error;

  let body: { profileId?: unknown; role?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (
    !isValidUuid(body.profileId) ||
    typeof body.role !== "string" ||
    !VALID_ROLES.includes(body.role as UserRole)
  ) {
    return NextResponse.json(
      {
        error:
          "Valid profileId and role ('student' | 'teacher' | 'admin') are required.",
      },
      { status: 400 }
    );
  }

  if (body.profileId === auth.ctx.userId && body.role !== "admin") {
    return NextResponse.json(
      { error: "You cannot remove your own admin privileges." },
      { status: 400 }
    );
  }

  await ensureSchemaReady();
  const sql = getSql();

  const existingRows = (await sql`
    SELECT email, full_name, role
    FROM public.profiles
    WHERE id = ${body.profileId}::uuid
    LIMIT 1
  `) as { email: string; full_name: string; role: string }[];

  const previous = existingRows[0];
  if (!previous) {
    return NextResponse.json({ error: "Profile not found." }, { status: 404 });
  }

  const txResults = await sql.transaction((txn) => [
    txn`
      UPDATE public.profiles
      SET role = ${body.role}
      WHERE id = ${body.profileId}::uuid
      RETURNING
        id::text,
        email,
        full_name,
        role,
        phone_number,
        updated_at::text
    `,
    txn`
      UPDATE public.users
      SET session_version = session_version + 1
      WHERE id = ${body.profileId}::uuid
    `,
  ]);

  const updated = txResults[0]?.[0];
  if (!updated) {
    return NextResponse.json(
      { error: "Profile not found." },
      { status: 404 }
    );
  }

  await recordAdminAuditLog(sql, {
    actorId: auth.ctx.userId,
    actorName: getAuditActorName(auth.ctx),
    action: "user.role_updated",
    targetType: "user",
    targetId: body.profileId,
    summary: `Changed role of ${previous.full_name || previous.email} from ${previous.role} to ${body.role}`,
    metadata: {
      email: previous.email,
      previousRole: previous.role,
      newRole: body.role,
    },
  });

  return NextResponse.json({ profile: updated });
}
