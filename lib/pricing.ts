import type { HolidayPeriod, MobileNetwork } from "@/types/database";

export const MAX_BUNDLE_DISCOUNT_PERCENT = 95;

export interface BundleDiscountConfig {
  twoSubjectsPercent: number;
  threeSubjectsPercent: number;
  fourSubjectsPercent: number;
}

export const DEFAULT_BUNDLE_DISCOUNT_CONFIG: BundleDiscountConfig = {
  twoSubjectsPercent: 10,
  threeSubjectsPercent: 15,
  fourSubjectsPercent: 25,
};

export const BUNDLE_DISCOUNT_RATES: Record<number, number> = {
  1: 0,
  2: 0.1,
  3: 0.15,
  4: 0.25,
};

export interface BundleQuote {
  subjectCount: number;
  basePriceUgx: number;
  subtotalUgx: number;
  discountPercent: number;
  discountAmountUgx: number;
  totalUgx: number;
}

function normalizeDiscountPercent(value: unknown, fallback: number): number {
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < 0 ||
    value > MAX_BUNDLE_DISCOUNT_PERCENT
  ) {
    return fallback;
  }
  return value;
}

/**
 * Extracts validated 2-, 3-, and 4-subject discount percentages from a holiday
 * period, falling back to platform defaults when omitted.
 */
export function getHolidayDiscountConfig(
  period?:
    | Partial<
        Pick<
          HolidayPeriod,
          "discount_2_percent" | "discount_3_percent" | "discount_4_percent"
        >
      >
    | null
): BundleDiscountConfig {
  return {
    twoSubjectsPercent: normalizeDiscountPercent(
      period?.discount_2_percent,
      DEFAULT_BUNDLE_DISCOUNT_CONFIG.twoSubjectsPercent
    ),
    threeSubjectsPercent: normalizeDiscountPercent(
      period?.discount_3_percent,
      DEFAULT_BUNDLE_DISCOUNT_CONFIG.threeSubjectsPercent
    ),
    fourSubjectsPercent: normalizeDiscountPercent(
      period?.discount_4_percent,
      DEFAULT_BUNDLE_DISCOUNT_CONFIG.fourSubjectsPercent
    ),
  };
}

/**
 * Computes the discounted UGX bundle total for 1–4 subjects.
 * One subject always receives 0% discount; 2–4 subjects apply admin-configured
 * rates. Always called on the server during payment initiation.
 */
export function calculateUgxBundlePrice(
  basePriceUgx: number,
  subjectCount: number,
  discountConfig: BundleDiscountConfig = DEFAULT_BUNDLE_DISCOUNT_CONFIG
): BundleQuote {
  if (subjectCount < 0 || subjectCount > 4 || !Number.isInteger(subjectCount)) {
    throw new Error("Subject count must be an integer between 0 and 4.");
  }

  if (subjectCount === 0) {
    return {
      subjectCount: 0,
      basePriceUgx,
      subtotalUgx: 0,
      discountPercent: 0,
      discountAmountUgx: 0,
      totalUgx: 0,
    };
  }

  let discountPercent = 0;
  if (subjectCount === 2) {
    discountPercent = normalizeDiscountPercent(
      discountConfig.twoSubjectsPercent,
      DEFAULT_BUNDLE_DISCOUNT_CONFIG.twoSubjectsPercent
    );
  } else if (subjectCount === 3) {
    discountPercent = normalizeDiscountPercent(
      discountConfig.threeSubjectsPercent,
      DEFAULT_BUNDLE_DISCOUNT_CONFIG.threeSubjectsPercent
    );
  } else if (subjectCount === 4) {
    discountPercent = normalizeDiscountPercent(
      discountConfig.fourSubjectsPercent,
      DEFAULT_BUNDLE_DISCOUNT_CONFIG.fourSubjectsPercent
    );
  }

  const subtotalUgx = basePriceUgx * subjectCount;
  const discountAmountUgx = Math.round((subtotalUgx * discountPercent) / 100);
  const totalUgx = subtotalUgx - discountAmountUgx;

  return {
    subjectCount,
    basePriceUgx,
    subtotalUgx,
    discountPercent,
    discountAmountUgx,
    totalUgx,
  };
}

export function formatUgx(amount: number): string {
  return `UGX ${new Intl.NumberFormat("en-UG").format(amount)}`;
}

/**
 * Normalizes Ugandan MSISDN input (07XXXXXXXX, +2567XXXXXXXX, 2567XXXXXXXX)
 * into local 10-digit format (07XXXXXXXX) when valid.
 */
export function normalizeUgandaPhone(rawPhone: string): string | null {
  const digits = rawPhone.replace(/\D/g, "");

  if (digits.length === 10 && digits.startsWith("07")) {
    return digits;
  }

  if (digits.length === 12 && digits.startsWith("2567")) {
    return `0${digits.slice(3)}`;
  }

  return null;
}

/**
 * Detects Ugandan Mobile Money network from prefix:
 * - MTN MoMo: 077, 078, 076
 * - Airtel Money: 070, 075, 074
 */
export function detectUgandaNetwork(rawPhone: string): MobileNetwork | null {
  const digits = rawPhone.replace(/\D/g, "");
  let localPrefix = "";

  if (digits.startsWith("07") && digits.length >= 3) {
    localPrefix = digits.slice(0, 3);
  } else if (digits.startsWith("2567") && digits.length >= 5) {
    localPrefix = `0${digits.slice(3, 5)}`;
  } else {
    return null;
  }

  if (localPrefix === "077" || localPrefix === "078" || localPrefix === "076") {
    return "MTN";
  }

  if (localPrefix === "070" || localPrefix === "075" || localPrefix === "074") {
    return "AIRTEL";
  }

  return null;
}
