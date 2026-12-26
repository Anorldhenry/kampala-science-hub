"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Lock,
  Phone,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Smartphone,
} from "lucide-react";
import {
  calculateUgxBundlePrice,
  detectUgandaNetwork,
  formatUgx,
  getHolidayDiscountConfig,
  normalizeUgandaPhone,
} from "@/lib/pricing";
import { SUBJECT_PRESENTATION } from "@/lib/subjects";
import type { HolidayPeriod, MobileNetwork, Subject } from "@/types/database";

interface PendingTxSeed {
  txRef: string;
  amountUgx: number;
  network: MobileNetwork;
  phoneNumber: string;
  subjectIds: string[];
}

interface MobileMoneyCheckoutProps {
  holidayPeriod: HolidayPeriod;
  subjects: Subject[];
  subscribedSubjectIds: string[];
  initialSelectedIds?: string[];
  defaultPhone?: string | null;
  initialPendingTx?: PendingTxSeed | null;
}

interface InitiateResponse {
  txRef: string;
  amountUgx: number;
  discountPercent?: number;
  network: MobileNetwork;
  phoneNumber: string;
  status: string;
  message: string;
  redirectUrl?: string | null;
  error?: string;
}

interface StatusResponse {
  status?: "pending" | "successful" | "failed";
  gatewayMessage?: string | null;
  error?: string;
}

export function MobileMoneyCheckout({
  holidayPeriod,
  subjects,
  subscribedSubjectIds,
  initialSelectedIds = [],
  defaultPhone,
  initialPendingTx = null,
}: MobileMoneyCheckoutProps) {
  const router = useRouter();
  const lockedSet = useMemo(
    () => new Set(subscribedSubjectIds),
    [subscribedSubjectIds]
  );

  const [selectedIds, setSelectedIds] = useState<string[]>(() => {
    const validPreselected = initialSelectedIds.filter(
      (id) => !lockedSet.has(id) && subjects.some((s) => s.id === id)
    );
    if (validPreselected.length > 0) {
      return validPreselected;
    }
    if (initialPendingTx) {
      const pendingUnlocked = initialPendingTx.subjectIds.filter(
        (id) => !lockedSet.has(id) && subjects.some((s) => s.id === id)
      );
      if (pendingUnlocked.length > 0) {
        return pendingUnlocked;
      }
    }
    return subjects
      .filter((s) => !lockedSet.has(s.id))
      .slice(0, 1)
      .map((s) => s.id);
  });

  const startingPhone = defaultPhone ?? initialPendingTx?.phoneNumber ?? "";
  const [phoneInput, setPhoneInput] = useState(startingPhone);
  const [selectedNetwork, setSelectedNetwork] = useState<MobileNetwork | null>(
    () =>
      detectUgandaNetwork(startingPhone) ?? initialPendingTx?.network ?? null
  );
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeTx, setActiveTx] = useState<InitiateResponse | null>(() =>
    initialPendingTx
      ? {
          txRef: initialPendingTx.txRef,
          amountUgx: initialPendingTx.amountUgx,
          network: initialPendingTx.network,
          phoneNumber: initialPendingTx.phoneNumber,
          status: "pending",
          message: `Pending ${initialPendingTx.network} prompt on ${initialPendingTx.phoneNumber} for ${formatUgx(initialPendingTx.amountUgx)}.`,
        }
      : null
  );
  const [liveStatus, setLiveStatus] = useState<
    "pending" | "successful" | "failed" | null
  >(() => (initialPendingTx ? "pending" : null));
  const [pollingTimedOut, setPollingTimedOut] = useState(false);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [statusFeedback, setStatusFeedback] = useState<string | null>(null);

  const discountConfig = useMemo(
    () => getHolidayDiscountConfig(holidayPeriod),
    [holidayPeriod]
  );

  const quote = useMemo(
    () =>
      calculateUgxBundlePrice(
        holidayPeriod.base_price_ugx,
        selectedIds.length,
        discountConfig
      ),
    [holidayPeriod.base_price_ugx, selectedIds.length, discountConfig]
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
        if (!cancelled) {
          setPollingTimedOut(true);
        }
        return;
      }

      const refreshQuery = attempts % 3 === 0 ? "&refresh=1" : "";

      try {
        const res = await fetch(
          `/api/payments/status?tx_ref=${encodeURIComponent(
            activeTx.txRef
          )}${refreshQuery}`,
          { cache: "no-store" }
        );
        if (!res.ok) return;
        const data = (await res.json()) as StatusResponse;
        if (cancelled) return;

        if (data.status === "successful") {
          setLiveStatus("successful");
          setPollingTimedOut(false);
          setStatusFeedback(null);
          clearInterval(timer);
          router.refresh();
        } else if (data.status === "failed") {
          setLiveStatus("failed");
          setPollingTimedOut(false);
          setStatusFeedback(data.gatewayMessage ?? null);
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

  function handlePhoneChange(value: string) {
    setPhoneInput(value);
    const auto = detectUgandaNetwork(value);
    if (auto) {
      setSelectedNetwork(auto);
    }
  }

  async function handleManualVerify() {
    if (!activeTx?.txRef) return;
    setCheckingStatus(true);
    setStatusFeedback(null);
    try {
      const res = await fetch(
        `/api/payments/status?tx_ref=${encodeURIComponent(
          activeTx.txRef
        )}&refresh=1`,
        { cache: "no-store" }
      );
      const data = (await res.json()) as StatusResponse;
      if (!res.ok) {
        setStatusFeedback(data.error || "Unable to verify payment status.");
        return;
      }

      if (data.status === "successful") {
        setLiveStatus("successful");
        setPollingTimedOut(false);
        setStatusFeedback(null);
        router.refresh();
      } else if (data.status === "failed") {
        setLiveStatus("failed");
        setPollingTimedOut(false);
        setStatusFeedback(
          data.gatewayMessage ||
            "The Mobile Money transaction failed or was cancelled."
        );
      } else {
        setStatusFeedback(
          data.gatewayMessage ||
            "Still pending on the Mobile Money network. Approve the USSD prompt on your phone, then check again."
        );
      }
    } catch {
      setStatusFeedback("Network error checking payment status. Try again.");
    } finally {
      setCheckingStatus(false);
    }
  }

  function handleResetAttempt() {
    setActiveTx(null);
    setLiveStatus(null);
    setPollingTimedOut(false);
    setStatusFeedback(null);
    setErrorMsg(null);
  }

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
    setStatusFeedback(null);
    setPollingTimedOut(false);

    if (selectedIds.length === 0) {
      setErrorMsg("Select at least one subject to enroll.");
      return;
    }

    if (!normalizedPhone) {
      setErrorMsg(
        "Enter a valid 10-digit Ugandan mobile number (e.g. 0772 123 456 or +256752 123 456)."
      );
      return;
    }

    if (!selectedNetwork) {
      setErrorMsg("Select MTN MoMo or Airtel Money below your phone number.");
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
          network: selectedNetwork,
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
        <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
          <h2 className="text-base font-bold text-[#0F172A]">
            1. Select Subjects for {holidayPeriod.name}
          </h2>
          <p className="mt-1 text-xs text-slate-600">
            Exact UGX bundle discounts (
            {discountConfig.twoSubjectsPercent}% /{" "}
            {discountConfig.threeSubjectsPercent}% /{" "}
            {discountConfig.fourSubjectsPercent}% for 2–4 subjects; 1 subject
            pays standard rate) are recalculated on the server before triggering
            your Mobile Money prompt.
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
        <div className="rounded-2xl border border-slate-200 bg-[#0F172A] p-5 sm:p-6 text-white shadow-lg lg:sticky lg:top-6">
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

          <div className="mt-4 space-y-3">
            <div>
              <label
                htmlFor="checkout-momo-phone"
                className="block text-xs font-semibold uppercase tracking-wider text-slate-300"
              >
                Ugandan Phone Number
              </label>
              <div className="relative mt-2">
                <Phone className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="checkout-momo-phone"
                  name="tel"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  required
                  value={phoneInput}
                  onChange={(e) => handlePhoneChange(e.target.value)}
                  placeholder="0772 123 456 or 0752 123 456"
                  className="w-full rounded-xl border border-slate-700 bg-slate-900/90 py-2.5 pl-9 pr-28 font-mono text-sm text-white placeholder:text-slate-500 focus:border-[#0D9488] focus:outline-none"
                />
                {selectedNetwork === "MTN" && (
                  <span className="absolute right-2 top-1/2 -translate-y-1/2 rounded bg-[#FFCC00] px-2 py-0.5 font-mono text-[11px] font-bold text-[#0F172A]">
                    MTN MoMo
                  </span>
                )}
                {selectedNetwork === "AIRTEL" && (
                  <span className="absolute right-2 top-1/2 -translate-y-1/2 rounded bg-[#E40000] px-2 py-0.5 font-mono text-[11px] font-bold text-white">
                    Airtel Money
                  </span>
                )}
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between text-[11px] text-slate-400">
                <span>Mobile Money Network</span>
                <span className="font-mono">Switch if number is ported</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedNetwork("MTN")}
                  aria-pressed={selectedNetwork === "MTN"}
                  className={`rounded-xl border px-3 py-2 text-xs font-bold transition cursor-pointer ${
                    selectedNetwork === "MTN"
                      ? "border-[#FFCC00] bg-[#FFCC00] text-[#0F172A]"
                      : "border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500"
                  }`}
                >
                  MTN MoMo
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedNetwork("AIRTEL")}
                  aria-pressed={selectedNetwork === "AIRTEL"}
                  className={`rounded-xl border px-3 py-2 text-xs font-bold transition cursor-pointer ${
                    selectedNetwork === "AIRTEL"
                      ? "border-[#E40000] bg-[#E40000] text-white"
                      : "border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500"
                  }`}
                >
                  Airtel Money
                </button>
              </div>
            </div>
          </div>

          {errorMsg && (
            <div className="mt-4 flex items-start gap-2 rounded-xl border border-red-400/30 bg-red-500/10 p-3 text-xs text-red-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#E40000]" />
              <span>{errorMsg}</span>
            </div>
          )}

          {activeTx && liveStatus === "pending" && (
            <div className="mt-4 space-y-3 rounded-xl border border-[#FFCC00]/40 bg-[#FFCC00]/10 p-3.5 text-xs text-slate-100">
              <div className="flex items-center gap-2 font-bold text-[#FFCC00]">
                {pollingTimedOut ? (
                  <AlertCircle className="h-4 w-4 shrink-0" />
                ) : (
                  <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
                )}
                {pollingTimedOut
                  ? "Still Awaiting Mobile Money Confirmation"
                  : "Waiting for USSD PIN Confirmation..."}
              </div>
              <p>
                {pollingTimedOut
                  ? "Automatic polling paused after 2 minutes. If you already approved the prompt on your phone, verify status below or start a new attempt."
                  : activeTx.message}
              </p>
              <p className="font-mono text-[11px] text-slate-300">
                Ref: {activeTx.txRef}
              </p>

              {activeTx.redirectUrl && (
                <a
                  href={activeTx.redirectUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#FFCC00] px-3 py-2 font-bold text-[#0F172A] transition hover:bg-amber-300"
                >
                  Complete Gateway Authorization
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}

              {statusFeedback && (
                <p className="rounded-lg bg-slate-900/80 px-2.5 py-2 text-[11px] text-slate-200">
                  {statusFeedback}
                </p>
              )}

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={checkingStatus}
                  onClick={handleManualVerify}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-white/15 px-3 py-2 font-semibold text-white transition hover:bg-white/25 disabled:opacity-60 cursor-pointer"
                >
                  {checkingStatus ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" />
                  )}
                  Verify Status
                </button>
                <button
                  type="button"
                  onClick={handleResetAttempt}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-600 px-3 py-2 font-semibold text-slate-200 transition hover:border-slate-400 hover:text-white cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  New Attempt
                </button>
              </div>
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
            <div className="mt-4 space-y-2 rounded-xl border border-red-400/30 bg-red-500/10 p-3 text-xs text-red-200">
              <div className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#E40000]" />
                <span>
                  {statusFeedback ||
                    "The Mobile Money transaction was cancelled or failed. You can try again."}
                </span>
              </div>
              <button
                type="button"
                onClick={handleResetAttempt}
                className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-1.5 font-semibold text-white transition hover:bg-white/20 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Try Again
              </button>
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
