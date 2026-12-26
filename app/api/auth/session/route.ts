import { NextResponse } from "next/server";
import { getRolePortalInfo, getSessionUser } from "@/lib/auth";

export async function GET() {
  const ctx = await getSessionUser();
  if (!ctx) {
    return NextResponse.json(
      { authenticated: false, user: null },
      { headers: { "Cache-Control": "no-store, private" } }
    );
  }

  const portal = getRolePortalInfo(ctx.role);
  return NextResponse.json(
    {
      authenticated: true,
      user: {
        fullName: ctx.profile.full_name,
        email: ctx.email,
        role: ctx.role,
        phoneNumber: ctx.profile.phone_number,
        portalHref: portal.href,
        portalLabel: portal.label,
      },
    },
    { headers: { "Cache-Control": "no-store, private" } }
  );
}
