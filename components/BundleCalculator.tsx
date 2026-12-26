"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Check,
  Lock,
  Phone,
  ShieldCheck,
  Sparkles,
  Smartphone,
} from "lucide-react";
import { useClientSession } from "@/lib/client-session";
import type { HolidayPeriod, Subject } from "@/types/database";
import {
  calculateUgxBundlePrice,
  detectUgandaNetwork,
  formatUgx,
  getHolidayDiscountConfig,
  normalizeUgandaPhone,
} from "@/lib/pricing";
import { SUBJECT_PRESENTATION } from "@/lib/subjects";

interface BundleCalculatorProps {
  holidayPeriod: HolidayPeriod;
  subjects: Subject[];
}

export function BundleCalculator({
  holidayPeriod,
  subjects,
}: BundleCalculatorProps) {
  const session = useClientSession();
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    subjects.slice(0, 2).map((s) => s.id)
  );
  const [rawPhoneInput, setRawPhoneInput] = useState("");
  const [phoneEdited, setPhoneEdited] = useState(false);
  const [previewConfirmed, setPreviewConfirmed] = useState(false);

  const phoneInput = phoneEdited
    ? rawPhoneInput
    : rawPhoneInput || session.user?.phoneNumber || "";

  const discountConfig = useMemo(
    () => getHolidayDiscountConfig(holidayPeriod),
    [holidayPeriod]
  );

  const discountTiers = useMemo(
    () => [
      { count: 1, label: "1 Subject", discount: "No discount" },
      {
        count: 2,
        label: "2 Subjects",
        discount: `${discountConfig.twoSubjectsPercent}% off`,
      },
      {
        count: 3,
        label: "3 Subjects",
        discount: `${discountConfig.threeSubjectsPercent}% off`,
      },
      {
        count: 4,
        label: "All 4 Subjects",
        discount: `${discountConfig.fourSubjectsPercent}% off`,
      },
    ],
    [discountConfig]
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

  const detectedNetwork = useMemo(
    () => detectUgandaNetwork(phoneInput),
    [phoneInput]
  );

  const normalizedPhone = useMemo(
    () => normalizeUgandaPhone(phoneInput),
    [phoneInput]
  );

  function toggleSubject(subjectId: string) {
    setPreviewConfirmed(false);
    setSelectedIds((prev) =>
      prev.includes(subjectId)
        ? prev.filter((id) => id !== subjectId)
        : [...prev, subjectId]
    );
  }

  function selectFullBundle() {
    setPreviewConfirmed(false);
    setSelectedIds(subjects.map((s) => s.id));
  }

  const selectedSubjects = subjects.filter((s) => selectedIds.includes(s.id));

  const queryParams = new URLSearchParams();
  if (selectedIds.length > 0) {
    queryParams.set("subjects", selectedIds.join(","));
  }
  const phoneForRedirect = normalizedPhone ?? phoneInput.trim();
  if (phoneForRedirect) {
    queryParams.set("phone", phoneForRedirect);
  }
  const querySuffix = queryParams.toString();
  const checkoutHref = querySuffix ? `/checkout?${querySuffix}` : "/checkout";
  const signupHref = querySuffix ? `/signup?${querySuffix}` : "/signup";

  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:gap-10">
      {/* Left: Subject selection & discount tiers */}
      <div className="lg:col-span-7 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-lg font-bold text-[#0F172A]">
              1. Pick Your Holiday Subjects
            </h3>
            <p className="text-sm text-slate-600">
              Select 1 to 4 subjects. Multi-subject discounts apply automatically.
            </p>
          </div>
          <button
            type="button"
            onClick={selectFullBundle}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0D9488]/10 px-3 py-1.5 text-xs font-semibold text-[#0F766E] transition hover:bg-[#0D9488]/20 cursor-pointer"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {discountConfig.fourSubjectsPercent > 0
              ? `Full Science Bundle (${discountConfig.fourSubjectsPercent}% Off)`
              : "Full Science Bundle"}
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
          {subjects.map((subject) => {
            const isSelected = selectedIds.includes(subject.id);
            const meta = SUBJECT_PRESENTATION[subject.slug];
            return (
              <button
                key={subject.id}
                type="button"
                onClick={() => toggleSubject(subject.id)}
                aria-pressed={isSelected}
                className={`group flex flex-col justify-between rounded-xl border p-4.5 text-left transition cursor-pointer ${
                  isSelected
                    ? "border-[#0D9488] bg-[#0D9488]/5 ring-2 ring-[#0D9488]/20"
                    : "border-slate-200 bg-white hover:border-slate-300"
                }`}
              >
                <div className="flex w-full items-start justify-between gap-2">
                  <div>
                    <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#0D9488]">
                      {meta.code}
                    </span>
                    <h4 className="mt-0.5 text-base font-bold text-[#0F172A]">
                      {subject.name}
                    </h4>
                  </div>
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md border transition ${
                      isSelected
                        ? "border-[#0D9488] bg-[#0D9488] text-white"
                        : "border-slate-300 bg-white text-transparent group-hover:border-slate-400"
                    }`}
                  >
                    <Check className="h-4 w-4" />
                  </span>
                </div>
                <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5">
                  <span className="font-mono text-xs text-slate-500">
                    {meta.levelFocus}
                  </span>
                  <span className="font-mono text-xs font-semibold text-[#0F172A]">
                    {formatUgx(holidayPeriod.base_price_ugx)}
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Tier indicator pills */}
        <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 sm:p-5">
          <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">
            Automatic Bundle Discount Tiers
          </p>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {discountTiers.map((tier) => {
              const active = quote.subjectCount === tier.count;
              return (
                <div
                  key={tier.count}
                  className={`rounded-lg border px-3 py-2.5 text-center transition ${
                    active
                      ? "border-[#0D9488] bg-[#0F172A] text-white"
                      : "border-slate-200 bg-white text-slate-600"
                  }`}
                >
                  <div className="text-xs font-semibold">{tier.label}</div>
                  <div
                    className={`mt-0.5 font-mono text-xs font-bold ${
                      active ? "text-[#0D9488]" : "text-slate-500"
                    }`}
                  >
                    {tier.discount}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Right: Live UGX Summary & Mobile Money Detection */}
      <div className="lg:col-span-5">
        <div className="rounded-2xl border border-slate-200 bg-[#0F172A] p-6 sm:p-7 text-white shadow-lg">
          <div className="flex items-center justify-between border-b border-slate-800 pb-4">
            <div>
              <span className="text-xs font-semibold uppercase tracking-wider text-[#0D9488]">
                Active Term Quote
              </span>
              <h3 className="text-base font-bold text-white">
                {holidayPeriod.name}
              </h3>
            </div>
            <span className="rounded-full bg-white/10 px-2.5 py-1 font-mono text-xs text-slate-200">
              {quote.subjectCount}/4 subjects
            </span>
          </div>

          <dl className="mt-4 space-y-2.5 text-sm">
            <div className="flex items-center justify-between text-slate-300">
              <dt>
                Base Rate ({quote.subjectCount} ×{" "}
                {formatUgx(quote.basePriceUgx)})
              </dt>
              <dd className="font-mono font-medium text-white">
                {formatUgx(quote.subtotalUgx)}
              </dd>
            </div>
            <div className="flex items-center justify-between text-slate-300">
              <dt>Bundle Discount ({quote.discountPercent}%)</dt>
              <dd className="font-mono font-semibold text-[#0D9488]">
                -{formatUgx(quote.discountAmountUgx)}
              </dd>
            </div>
            <div className="flex items-center justify-between border-t border-slate-800 pt-3">
              <dt className="text-base font-bold text-white">Total Payable</dt>
              <dd className="font-mono text-2xl font-bold text-white">
                {formatUgx(quote.totalUgx)}
              </dd>
            </div>
          </dl>

          {/* Ugandan Mobile Money Network Preview */}
          <div className="mt-6 space-y-2">
            <label
              htmlFor="ug-momo-phone"
              className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-300"
            >
              <span>2. Mobile Money Number</span>
              <span className="flex items-center gap-1.5">
                <span className="rounded bg-[#FFCC00] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#0F172A]">
                  MTN
                </span>
                <span className="rounded bg-[#E40000] px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                  AIRTEL
                </span>
              </span>
            </label>

            <div className="relative">
              <Phone className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="ug-momo-phone"
                name="tel"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                value={phoneInput}
                onChange={(e) => {
                  setPreviewConfirmed(false);
                  setPhoneEdited(true);
                  setRawPhoneInput(e.target.value);
                }}
                placeholder="e.g. 0772 123 456 or 0752 123 456"
                className="w-full rounded-xl border border-slate-700 bg-slate-900/80 py-2.5 pl-9 pr-28 font-mono text-sm text-white placeholder:text-slate-500 focus:border-[#0D9488] focus:outline-none focus:ring-2 focus:ring-[#0D9488]/30"
              />
              {detectedNetwork === "MTN" && (
                <span className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md bg-[#FFCC00] px-2 py-0.5 font-mono text-[11px] font-bold text-[#0F172A]">
                  MTN MoMo
                </span>
              )}
              {detectedNetwork === "AIRTEL" && (
                <span className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md bg-[#E40000] px-2 py-0.5 font-mono text-[11px] font-bold text-white">
                  Airtel Money
                </span>
              )}
            </div>

            <p className="text-[11px] text-slate-400">
              Auto-detects <span className="font-mono text-slate-300">077/078/076</span>{" "}
              (MTN) and <span className="font-mono text-slate-300">070/075/074</span>{" "}
              (Airtel).
            </p>
          </div>

          <button
            type="button"
            disabled={quote.subjectCount === 0}
            onClick={() => setPreviewConfirmed(true)}
            className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-[#0D9488] px-4 py-3 text-sm font-bold text-white transition hover:bg-[#0F766E] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
          >
            <Smartphone className="h-4 w-4" />
            {quote.subjectCount === 0
              ? "Select at least 1 subject"
              : `Preview Checkout (${formatUgx(quote.totalUgx)})`}
          </button>

          {previewConfirmed && quote.subjectCount > 0 && (
            <div className="mt-4 rounded-xl border border-[#0D9488]/40 bg-[#0D9488]/10 p-3.5 text-xs text-slate-200">
              <div className="font-semibold text-white">
                Checkout Preview Summary
              </div>
              <p className="mt-1 text-slate-300">
                Subjects:{" "}
                <span className="font-semibold text-white">
                  {selectedSubjects.map((s) => s.name).join(", ")}
                </span>
                .{" "}
                {normalizedPhone && detectedNetwork
                  ? `USSD PIN prompt will target ${detectedNetwork} (${normalizedPhone}) for ${formatUgx(quote.totalUgx)}.`
                  : "Enter a valid 10-digit Ugandan number (07X...) to preview USSD routing."}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {session.authenticated && session.user ? (
                  <>
                    <Link
                      href={checkoutHref}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#0D9488] px-3 py-1.5 font-semibold text-white transition hover:bg-[#0F766E]"
                    >
                      Continue to Checkout
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                    <Link
                      href={session.user.portalHref}
                      className="rounded-lg border border-slate-600 px-3 py-1.5 font-semibold text-slate-200 transition hover:border-slate-400 hover:text-white"
                    >
                      {session.user.portalLabel}
                    </Link>
                  </>
                ) : (
                  <>
                    <Link
                      href={signupHref}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#0D9488] px-3 py-1.5 font-semibold text-white transition hover:bg-[#0F766E]"
                    >
                      Create Account to Pay
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                    <Link
                      href={`/login?next=${encodeURIComponent(checkoutHref)}`}
                      className="rounded-lg border border-slate-600 px-3 py-1.5 font-semibold text-slate-200 transition hover:border-slate-400 hover:text-white"
                    >
                      Sign In
                    </Link>
                  </>
                )}
              </div>
            </div>
          )}

          <div className="mt-4 flex items-center gap-2 text-[11px] text-slate-400">
            <ShieldCheck className="h-4 w-4 shrink-0 text-[#0D9488]" />
            <span>
              Server-verified UGX pricing &amp; webhook activation before unlocking{" "}
              <Lock className="inline h-3 w-3" /> lessons.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
