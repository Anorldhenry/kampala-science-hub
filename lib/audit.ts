import type { NeonQueryFunction } from "@neondatabase/serverless";
import type { AuthenticatedContext } from "@/lib/auth";

export interface AdminAuditEntryInput {
  actorId: string;
  actorName: string;
  action: string;
  targetType: string;
  targetId?: string | null;
  summary: string;
  metadata?: Record<string, unknown>;
}

export function getAuditActorName(ctx: AuthenticatedContext): string {
  return (
    ctx.profile.full_name?.trim() ||
    ctx.profile.username?.trim() ||
    ctx.email?.trim() ||
    "Admin"
  );
}

/**
 * Records an immutable security or operational audit entry performed inside
 * the Admin Console. Never include plaintext passwords or secrets in metadata.
 */
export async function recordAdminAuditLog(
  sql: NeonQueryFunction<false, false>,
  entry: AdminAuditEntryInput
): Promise<void> {
  try {
    await sql`
      INSERT INTO public.admin_audit_logs (
        actor_id,
        actor_name,
        action,
        target_type,
        target_id,
        summary,
        metadata
      )
      VALUES (
        ${entry.actorId}::uuid,
        ${entry.actorName.slice(0, 120) || "Admin"},
        ${entry.action},
        ${entry.targetType},
        ${entry.targetId ?? null},
        ${entry.summary.slice(0, 500)},
        ${JSON.stringify(entry.metadata ?? {})}::jsonb
      )
    `;
  } catch (err) {
    console.error("Failed to persist admin audit log:", err);
  }
}
