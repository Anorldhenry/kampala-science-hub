import { NextResponse, type NextRequest } from "next/server";
import { requireApiRole } from "@/lib/auth";
import { ensureSchemaReady, getSql } from "@/lib/db";
import type { UserRole } from "@/types/database";

const VALID_ROLES: UserRole[] = ["student", "teacher", "admin"];
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function PATCH(request: NextRequest) {
  const auth = await requireApiRole(["admin"]);
  if ("error" in auth) return auth.error;

  let body: { profileId?: unknown; role?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (
    typeof body.profileId !== "string" ||
    !UUID_REGEX.test(body.profileId) ||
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

  const rows = await sql`
    UPDATE public.profiles
    SET role = ${body.role}
    WHERE id = ${body.profileId}
    RETURNING
      id::text,
      email,
      full_name,
      role,
      phone_number,
      updated_at::text
  `;

  const updated = rows[0];
  if (!updated) {
    return NextResponse.json(
      { error: "Profile not found." },
      { status: 404 }
    );
  }

  return NextResponse.json({ profile: updated });
}
