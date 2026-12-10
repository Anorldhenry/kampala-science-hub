"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Loader2,
  Lock,
  Phone,
  ShieldCheck,
  Smartphone,
} from "lucide-react";
import {
  calculateUgxBundlePrice,
  detectUgandaNetwork,
  formatUgx,
  normalizeUgandaPhone,
} from "@/lib/pricing";
import { SUBJECT_PRESENTATION } from "@/lib/subjects";
import type { HolidayPeriod, MobileNetwork, Subject } from "@/types/database";

interface MobileMoneyCheckoutProps {
  holidayPeriod: HolidayPeriod;
  subjects: Subject[];
  subscribedSubjectIds: string[];
  defaultPhone?: string | null;
}

interface InitiateResponse {
  txRef: string;
  amountUgx: number;
  discountPercent: number;
  network: MobileNetwork;
  phoneNumber: string;
  status: string;
  message: string;
  redirectUrl?: string | null;
  error?: string;
}

export function MobileMoneyCheckout({
  holidayPeriod,
  subjects,
  subscribedSubjectIds,
  defaultPhone,
}: MobileMoneyCheckoutProps) {
  const router = useRouter();
  const lockedSet = useMemo(
    () => new Set(subscribedSubjectIds),
    [subscribedSubjectIds]
  );

  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    subjects.filter((s) => !lockedSet.has(s.id)).slice(0, 1).map((s) => s.id)
  );
  const [phoneInput, setPhoneInput] = useState(defaultPhone ?? "");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeTx, setActiveTx] = useState<InitiateResponse | null>(null);
  const [liveStatus, setLiveStatus] = useState<
    "pending" | "successful" | "failed" | null
  >(null);

  const quote = useMemo(
    () =>
      calculateUgxBundlePrice(holidayPeriod.base_price_ugx, selectedIds.length),
    [holidayPeriod.base_price_ugx, selectedIds.length]
  );

  const detectedNetwork = useMemo(
    () => detectUgandaNetwork(phoneInput),
    [phoneInput]
  );

  const normalizedPhone = useMemo(
    () => normalizeUgandaPhone(phoneInput),
    [phoneInput]
  );

  useEffect(() => {
    if (!activeTx?.txRef || liveStatus !== "pending") return;

    let cancelled = false;
    let attempts = 0;

    const timer = setInterval(async () => {
      attempts += 1;
      if (attempts > 30) {
        clearInterval(timer);
        return;
      }

      try {
        const res = await fetch(
          `/api/payments/status?tx_ref=${encodeURIComponent(activeTx.txRef)}`,
          { cache: "no-store" }
        );
        if (!res.ok) return;
        const data = (await res.json()) as {
          status?: "pending" | "successful" | "failed";
        };
        if (cancelled) return;

        if (data.status === "successful") {
          setLiveStatus("successful");
          clearInterval(timer);
          router.refresh();
        } else if (data.status === "failed") {
          setLiveStatus("failed");
          clearInterval(timer);
        }
      } catch {
        // Ignore transient poll errors; next tick retries
      }
    }, 4000);

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [activeTx?.txRef, liveStatus, router]);

  function toggleSubject(subjectId: string) {
    if (lockedSet.has(subjectId)) return;
    setErrorMsg(null);
    setSelectedIds((prev) =>
      prev.includes(subjectId)
        ? prev.filter((id) => id !== subjectId)
        : [...prev, subjectId]
    );
  }

  async function handleCheckout(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorMsg(null);

    if (selectedIds.length === 0) {
      setErrorMsg("Select at least one subject to enroll.");
      return;
    }

    if (!normalizedPhone || !detectedNetwork) {
      setErrorMsg(
        "Enter a valid MTN (077/078/076) or Airtel (070/075/074) Ugandan phone number."
      );
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/payments/initiate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subjectIds: selectedIds,
          phoneNumber: normalizedPhone,
        }),
      });

      const payload = (await response.json()) as InitiateResponse;

      if (!response.ok) {
        setErrorMsg(payload.error || "Unable to initiate Mobile Money prompt.");
        return;
      }

      setActiveTx(payload);
      setLiveStatus("pending");
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Network error during checkout."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleCheckout} className="grid grid-cols-1 gap-8 lg:grid-cols-12">
      <div className="lg:col-span-7 space-y-5">
        <div className="rounded-2xl border border-slate-200 bg-white p-6">
          <h2 className="text-base font-bold text-[#0F172A]">
            1. Select Subjects for {holidayPeriod.name}
          </h2>
          <p className="mt-1 text-xs text-slate-600">
            Exact UGX bundle discounts (10% / 15% / 25%) are recalculated on the
            server before triggering your Mobile Money prompt.
          </p>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {subjects.map((subject) => {
              const isAlreadyUnlocked = lockedSet.has(subject.id);
              const isSelected = selectedIds.includes(subject.id);
              const meta = SUBJECT_PRESENTATION[subject.slug];

              return (
                <button
                  key={subject.id}
                  type="button"
                  disabled={isAlreadyUnlocked}
                  onClick={() => toggleSubject(subject.id)}
                  className={`flex flex-col justify-between rounded-xl border p-4 text-left transition ${
                    isAlreadyUnlocked
                      ? "border-teal-200 bg-teal-50/60 opacity-80 cursor-not-allowed"
                      : isSelected
                        ? "border-[#0D9488] bg-[#0D9488]/5 ring-2 ring-[#0D9488]/20 cursor-pointer"
                        : "border-slate-200 bg-white hover:border-slate-300 cursor-pointer"
                  }`}
                >
                  <div className="flex w-full items-start justify-between gap-2">
                    <div>
                      <span className="font-mono text-[11px] font-semibold uppercase text-[#0D9488]">
                        {meta.code}
                      </span>
                      <div className="text-sm font-bold text-[#0F172A]">
                        {subject.name}
                      </div>
                    </div>
                    {isAlreadyUnlocked ? (
                      <span className="rounded-md bg-[#0D9488] px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                        ACTIVE
                      </span>
                    ) : (
                      <span
                        className={`flex h-5 w-5 items-center justify-center rounded border ${
                          isSelected
                            ? "border-[#0D9488] bg-[#0D9488] text-white"
                            : "border-slate-300 bg-white text-transparent"
                        }`}
                      >
                        <Check className="h-3.5 w-3.5" />
                      </span>
                    )}
                  </div>
                  <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2 font-mono text-xs text-slate-600">
                    <span>{isAlreadyUnlocked ? "Unlocked" : "Base Rate"}</span>
                    <span className="font-semibold text-[#0F172A]">
                      {formatUgx(holidayPeriod.base_price_ugx)}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="lg:col-span-5">
        <div className="rounded-2xl border border-slate-200 bg-[#0F172A] p-6 text-white shadow-lg">
          <h2 className="text-base font-bold">2. Mobile Money Payment</h2>

          <dl className="mt-4 space-y-2 border-b border-slate-800 pb-4 text-sm">
            <div className="flex justify-between text-slate-300">
              <dt>Subjects ({quote.subjectCount})</dt>
              <dd className="font-mono">{formatUgx(quote.subtotalUgx)}</dd>
            </div>
            <div className="flex justify-between text-slate-300">
              <dt>Discount ({quote.discountPercent}%)</dt>
              <dd className="font-mono text-[#0D9488]">
                -{formatUgx(quote.discountAmountUgx)}
              </dd>
            </div>
            <div className="flex justify-between pt-2 text-base font-bold">
              <dt>Total UGX</dt>
              <dd className="font-mono text-xl">{formatUgx(quote.totalUgx)}</dd>
            </div>
          </dl>

          <div className="mt-4 space-y-2">
            <label
              htmlFor="checkout-momo-phone"
              className="block text-xs font-semibold uppercase tracking-wider text-slate-300"
            >
              Ugandan Phone Number
            </label>
            <div className="relative">
              <Phone className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="checkout-momo-phone"
                type="tel"
                inputMode="tel"
                required
                value={phoneInput}
                onChange={(e) => setPhoneInput(e.target.value)}
                placeholder="0772 123 456 or 0752 123 456"
                className="w-full rounded-xl border border-slate-700 bg-slate-900/90 py-2.5 pl-9 pr-28 font-mono text-sm text-white placeholder:text-slate-500 focus:border-[#0D9488] focus:outline-none"
              />
              {detectedNetwork === "MTN" && (
                <span className="absolute right-2 top-1/2 -translate-y-1/2 rounded bg-[#FFCC00] px-2 py-0.5 font-mono text-[11px] font-bold text-[#0F172A]">
                  MTN MoMo
                </span>
              )}
              {detectedNetwork === "AIRTEL" && (
                <span className="absolute right-2 top-1/2 -translate-y-1/2 rounded bg-[#E40000] px-2 py-0.5 font-mono text-[11px] font-bold text-white">
                  Airtel Money
                </span>
              )}
            </div>
          </div>

          {errorMsg && (
            <div className="mt-4 flex items-start gap-2 rounded-xl border border-red-400/30 bg-red-500/10 p-3 text-xs text-red-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#E40000]" />
              <span>{errorMsg}</span>
            </div>
          )}

          {activeTx && liveStatus === "pending" && (
            <div className="mt-4 space-y-2 rounded-xl border border-[#FFCC00]/40 bg-[#FFCC00]/10 p-3.5 text-xs text-slate-100">
              <div className="flex items-center gap-2 font-bold text-[#FFCC00]">
                <Loader2 className="h-4 w-4 animate-spin" />
                Waiting for USSD PIN Confirmation...
              </div>
              <p>{activeTx.message}</p>
              <p className="font-mono text-[11px] text-slate-300">
                Ref: {activeTx.txRef}
              </p>
            </div>
          )}

          {liveStatus === "successful" && (
            <div className="mt-4 space-y-2 rounded-xl border border-[#0D9488] bg-[#0D9488]/20 p-3.5 text-xs text-white">
              <div className="flex items-center gap-2 font-bold text-[#0D9488]">
                <CheckCircle2 className="h-4 w-4" />
                Payment Confirmed &amp; Subjects Unlocked!
              </div>
              <Link
                href="/dashboard"
                className="inline-block rounded-lg bg-[#0D9488] px-3 py-1.5 font-semibold text-white transition hover:bg-[#0F766E]"
              >
                Open Student Dashboard
              </Link>
            </div>
          )}

          {liveStatus === "failed" && (
            <div className="mt-4 flex items-start gap-2 rounded-xl border border-red-400/30 bg-red-500/10 p-3 text-xs text-red-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#E40000]" />
              <span>
                The Mobile Money transaction was cancelled or failed. You can
                try again.
              </span>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || selectedIds.length === 0 || liveStatus === "successful"}
            className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-[#0D9488] px-4 py-3 text-sm font-bold text-white transition hover:bg-[#0F766E] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Smartphone className="h-4 w-4" />
            )}
            {submitting
              ? "Sending USSD Prompt..."
              : `Pay ${formatUgx(quote.totalUgx)} via Mobile Money`}
          </button>

          <div className="mt-4 flex items-center gap-2 text-[11px] text-slate-400">
            <ShieldCheck className="h-4 w-4 shrink-0 text-[#0D9488]" />
            <span>
              Unlocked only after <Lock className="inline h-3 w-3" /> signed
              server webhook &amp; gateway re-verification.
            </span>
          </div>
        </div>
      </div>
    </form>
  );
}
