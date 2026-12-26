import crypto from "node:crypto";
import type { MobileNetwork } from "@/types/database";

const FLW_BASE_URL = "https://api.flutterwave.com/v3";

function assertServerOnly() {
  if (typeof window !== "undefined") {
    throw new Error("Flutterwave server helpers must never run in the browser.");
  }
}

export function getFlutterwaveSecretKey(): string | null {
  assertServerOnly();
  const key = process.env.FLW_SECRET_KEY;
  if (!key || key === "FLWSECK_TEST-your-flutterwave-secret-key") {
    return null;
  }
  return key;
}

export function getFlutterwaveWebhookHash(): string | null {
  assertServerOnly();
  const hash = process.env.FLW_WEBHOOK_HASH;
  if (!hash || hash === "your-flutterwave-secret-hash") {
    return null;
  }
  return hash;
}

/**
 * Constant-time comparison of Flutterwave's `verif-hash` header against FLW_WEBHOOK_HASH.
 */
export function verifyFlutterwaveWebhookSignature(
  receivedHash: string | null
): boolean {
  const expectedHash = getFlutterwaveWebhookHash();
  if (!expectedHash || !receivedHash) {
    return false;
  }

  const receivedDigest = crypto
    .createHash("sha256")
    .update(receivedHash)
    .digest();
  const expectedDigest = crypto
    .createHash("sha256")
    .update(expectedHash)
    .digest();

  return crypto.timingSafeEqual(receivedDigest, expectedDigest);
}

export interface InitiateUgandaMoMoParams {
  txRef: string;
  amountUgx: number;
  network: MobileNetwork;
  phoneNumberLocal: string; // e.g. 0772123456
  email: string;
  fullName: string;
  redirectUrl?: string;
  meta?: Record<string, string | string[]>;
}

export interface FlutterwaveChargeResponse {
  status: string;
  message: string;
  data?: {
    id?: number;
    tx_ref?: string;
    flw_ref?: string;
    status?: string;
    processor_response?: string;
  };
  meta?: {
    authorization?: {
      mode?: string;
      redirect?: string;
      note?: string;
    };
  };
}

/**
 * Initiates a Flutterwave Uganda Mobile Money charge (MTN or Airtel USSD push).
 */
export async function initiateUgandaMobileMoneyCharge(
  params: InitiateUgandaMoMoParams
): Promise<FlutterwaveChargeResponse> {
  const secretKey = getFlutterwaveSecretKey();
  if (!secretKey) {
    throw new Error("FLW_SECRET_KEY is not configured on the server.");
  }

  const internationalPhone = `256${params.phoneNumberLocal.slice(1)}`;

  const response = await fetch(
    `${FLW_BASE_URL}/charges?type=mobile_money_uganda`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secretKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        tx_ref: params.txRef,
        amount: params.amountUgx,
        currency: "UGX",
        network: params.network,
        email: params.email,
        phone_number: internationalPhone,
        fullname: params.fullName,
        redirect_url: params.redirectUrl,
        meta: params.meta,
      }),
      cache: "no-store",
    }
  );

  const payload = (await response.json()) as FlutterwaveChargeResponse;

  if (!response.ok || payload.status !== "success") {
    throw new Error(
      payload.message || "Payment gateway rejected Mobile Money charge."
    );
  }

  return payload;
}

export interface FlutterwaveVerifyResponse {
  status: string;
  message: string;
  data?: {
    id: number;
    tx_ref: string;
    flw_ref?: string;
    amount: number;
    currency: string;
    status: string;
  };
}

/**
 * Re-verifies a transaction directly against Flutterwave's /transactions/:id/verify endpoint.
 */
export async function verifyFlutterwaveTransaction(
  flwTransactionId: string | number
): Promise<FlutterwaveVerifyResponse> {
  const secretKey = getFlutterwaveSecretKey();
  if (!secretKey) {
    throw new Error("FLW_SECRET_KEY is not configured on the server.");
  }

  const response = await fetch(
    `${FLW_BASE_URL}/transactions/${encodeURIComponent(
      String(flwTransactionId)
    )}/verify`,
    {
      method: "GET",
      headers: {
        Authorization: `Bearer ${secretKey}`,
        "Content-Type": "application/json",
      },
      cache: "no-store",
    }
  );

  const payload = (await response.json()) as FlutterwaveVerifyResponse;

  if (!response.ok) {
    throw new Error(
      payload.message || "Unable to verify transaction with Flutterwave."
    );
  }

  return payload;
}

/**
 * Re-verifies a transaction against Flutterwave using its merchant `tx_ref`
 * when a `flw_tx_id` was not stored during charge initiation.
 */
export async function verifyFlutterwaveTransactionByRef(
  txRef: string
): Promise<FlutterwaveVerifyResponse> {
  const secretKey = getFlutterwaveSecretKey();
  if (!secretKey) {
    throw new Error("FLW_SECRET_KEY is not configured on the server.");
  }

  const response = await fetch(
    `${FLW_BASE_URL}/transactions/verify_by_reference?tx_ref=${encodeURIComponent(
      txRef
    )}`,
    {
      method: "GET",
      headers: {
        Authorization: `Bearer ${secretKey}`,
        "Content-Type": "application/json",
      },
      cache: "no-store",
    }
  );

  const payload = (await response.json()) as FlutterwaveVerifyResponse;

  if (!response.ok) {
    throw new Error(
      payload.message || "Unable to verify transaction reference with Flutterwave."
    );
  }

  return payload;
}
