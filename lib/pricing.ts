import type { MobileNetwork } from "@/types/database";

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

/**
 * Computes the discounted UGX bundle total for 1–4 subjects.
 * Always called on the server during payment initiation regardless of client preview.
 */
export function calculateUgxBundlePrice(
  basePriceUgx: number,
  subjectCount: number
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

  const discountRate = BUNDLE_DISCOUNT_RATES[subjectCount] ?? 0;
  const subtotalUgx = basePriceUgx * subjectCount;
  const discountAmountUgx = Math.round(subtotalUgx * discountRate);
  const totalUgx = subtotalUgx - discountAmountUgx;

  return {
    subjectCount,
    basePriceUgx,
    subtotalUgx,
    discountPercent: Math.round(discountRate * 100),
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
