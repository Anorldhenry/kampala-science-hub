import { cacheLife, cacheTag } from "next/cache";
import { ensureSchemaReady, getSql, hasNeonConfig } from "@/lib/db";
import {
  DEFAULT_HOLIDAY_PERIOD,
  DEFAULT_SUBJECTS,
} from "@/lib/subjects";
import type { HolidayPeriod, Subject } from "@/types/database";

export interface PublicCatalog {
  holidayPeriod: HolidayPeriod;
  subjects: Subject[];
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
      source: "fallback",
    };
  }

  try {
    await ensureSchemaReady();
    const sql = getSql();

    const [periodRows, subjectRows] = await Promise.all([
      sql`
        SELECT
          id::text,
          name,
          start_date::text,
          end_date::text,
          base_price_ugx,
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
    ]);

    const period = periodRows[0] as HolidayPeriod | undefined;
    const subjects = subjectRows as Subject[];

    return {
      holidayPeriod: period ?? DEFAULT_HOLIDAY_PERIOD,
      subjects: subjects.length === 4 ? subjects : DEFAULT_SUBJECTS,
      source: period && subjects.length > 0 ? "neon" : "fallback",
    };
  } catch {
    return {
      holidayPeriod: DEFAULT_HOLIDAY_PERIOD,
      subjects: DEFAULT_SUBJECTS,
      source: "fallback",
    };
  }
}
