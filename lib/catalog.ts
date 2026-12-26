import { cacheLife, cacheTag } from "next/cache";
import { ensureSchemaReady, getSql, hasNeonConfig } from "@/lib/db";
import { resolveStoredMediaSizeBytes } from "@/lib/media-storage";
import {
  DEFAULT_HOLIDAY_PERIOD,
  DEFAULT_SUBJECTS,
} from "@/lib/subjects";
import type { HolidayPeriod, PublicFreePreview, Subject } from "@/types/database";

export interface PublicCatalog {
  holidayPeriod: HolidayPeriod;
  subjects: Subject[];
  freePreviews: PublicFreePreview[];
  source: "neon" | "fallback";
}

export async function getPublicCatalog(): Promise<PublicCatalog> {
  "use cache";
  cacheTag("catalog");
  cacheLife("minutes");

  if (!hasNeonConfig()) {
    return {
      holidayPeriod: DEFAULT_HOLIDAY_PERIOD,
      subjects: DEFAULT_SUBJECTS,
      freePreviews: [],
      source: "fallback",
    };
  }

  try {
    await ensureSchemaReady();
    const sql = getSql();

    const [periodRows, subjectRows, previewRows] = await Promise.all([
      sql`
        SELECT
          id::text,
          name,
          start_date::text,
          end_date::text,
          base_price_ugx,
          discount_2_percent,
          discount_3_percent,
          discount_4_percent,
          is_active
        FROM public.holiday_periods
        WHERE is_active = true
        LIMIT 1
      `,
      sql`
        SELECT
          id::text,
          name,
          slug,
          description
        FROM public.subjects
        ORDER BY name ASC
      `,
      sql`
        SELECT DISTINCT ON (l.subject_id)
          l.id::text,
          l.subject_id::text,
          subj.slug AS subject_slug,
          subj.name AS subject_name,
          l.title,
          l.description,
          l.class_level,
          l.unit_name,
          (l.video_url IS NOT NULL) AS has_video,
          l.video_url,
          l.video_size_bytes::double precision AS video_size_bytes,
          (l.pdf_url IS NOT NULL) AS has_pdf,
          l.pdf_url,
          l.pdf_size_bytes::double precision AS pdf_size_bytes,
          COALESCE(NULLIF(p.full_name, ''), 'Kampala Science Teacher') AS teacher_name
        FROM public.lessons l
        JOIN public.subjects subj ON subj.id = l.subject_id
        JOIN public.profiles p ON p.id = l.teacher_id
        WHERE l.is_published = true
          AND l.is_free_preview = true
        ORDER BY l.subject_id, l.topic_order ASC, l.created_at DESC
      `,
    ]);

    const period = periodRows[0] as HolidayPeriod | undefined;
    const subjects = subjectRows as Subject[];
    const rawPreviews = previewRows as Array<
      PublicFreePreview & { video_url?: string | null; pdf_url?: string | null }
    >;

    const freePreviews: PublicFreePreview[] = await Promise.all(
      rawPreviews.map(async ({ video_url, pdf_url, ...preview }) => ({
        ...preview,
        video_size_bytes:
          preview.video_size_bytes ??
          (await resolveStoredMediaSizeBytes(video_url)),
        pdf_size_bytes:
          preview.pdf_size_bytes ?? (await resolveStoredMediaSizeBytes(pdf_url)),
      }))
    );

    return {
      holidayPeriod: period ?? DEFAULT_HOLIDAY_PERIOD,
      subjects: subjects.length === 4 ? subjects : DEFAULT_SUBJECTS,
      freePreviews,
      source: period && subjects.length > 0 ? "neon" : "fallback",
    };
  } catch {
    return {
      holidayPeriod: DEFAULT_HOLIDAY_PERIOD,
      subjects: DEFAULT_SUBJECTS,
      freePreviews: [],
      source: "fallback",
    };
  }
}
