import type { NeonQueryFunction } from "@neondatabase/serverless";
import type { UserRole } from "@/types/database";

export interface AuthorizedLessonSummary {
  id: string;
  subject_id: string;
  teacher_id: string;
  title: string;
}

/**
 * Verifies that a user can access a specific lesson:
 * - Teachers and admins can access any lesson.
 * - Students can access published lessons only when they hold an active
 *   subscription for that subject in the active holiday period.
 */
export async function verifyLessonAccess(
  sql: NeonQueryFunction<false, false>,
  userId: string,
  role: UserRole,
  lessonId: string
): Promise<AuthorizedLessonSummary | null> {
  const isStaff = role === "teacher" || role === "admin";

  const rows = isStaff
    ? await sql`
        SELECT id::text, subject_id::text, teacher_id::text, title
        FROM public.lessons
        WHERE id = ${lessonId}::uuid
        LIMIT 1
      `
    : await sql`
        SELECT l.id::text, l.subject_id::text, l.teacher_id::text, l.title
        FROM public.lessons l
        WHERE l.id = ${lessonId}::uuid
          AND l.is_published = true
          AND EXISTS (
            SELECT 1
            FROM public.subscriptions s
            JOIN public.holiday_periods hp ON hp.id = s.holiday_period_id
            WHERE s.student_id = ${userId}::uuid
              AND s.subject_id = l.subject_id
              AND s.status = 'active'
              AND hp.is_active = true
          )
        LIMIT 1
      `;

  return (rows[0] as AuthorizedLessonSummary | undefined) ?? null;
}
