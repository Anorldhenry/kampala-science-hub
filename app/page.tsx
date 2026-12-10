import Link from "next/link";
import {
  Atom,
  CalendarDays,
  CheckCircle2,
  Dna,
  FlaskConical,
  Lock,
  Sigma,
  Smartphone,
  Video,
} from "lucide-react";
import { AdminLockMenu } from "@/components/AdminLockMenu";
import { BundleCalculator } from "@/components/BundleCalculator";
import { getPublicCatalog } from "@/lib/catalog";
import { SUBJECT_PRESENTATION } from "@/lib/subjects";
import { formatUgx } from "@/lib/pricing";
import type { SubjectSlug } from "@/types/database";

const SUBJECT_ICONS: Record<SubjectSlug, typeof Sigma> = {
  mathematics: Sigma,
  biology: Dna,
  chemistry: FlaskConical,
  physics: Atom,
};

function formatHolidayDates(startDate: string, endDate: string): string {
  const formatter = new Intl.DateTimeFormat("en-UG", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  return `${formatter.format(new Date(startDate))} – ${formatter.format(
    new Date(endDate)
  )}`;
}

function getHolidayWeeks(startDate: string, endDate: string): number {
  const diffMs = new Date(endDate).getTime() - new Date(startDate).getTime();
  return Math.max(1, Math.round(diffMs / (1000 * 60 * 60 * 24 * 7)));
}

export default async function HomePage() {
  const { holidayPeriod, subjects } = await getPublicCatalog();
  const dateRangeLabel = formatHolidayDates(
    holidayPeriod.start_date,
    holidayPeriod.end_date
  );
  const durationWeeks = getHolidayWeeks(
    holidayPeriod.start_date,
    holidayPeriod.end_date
  );

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A]">
      {/* Clutter-free Navigation */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
          <a href="#" className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0F172A] text-[#0D9488]">
              <Atom className="h-5 w-5" />
            </span>
            <div>
              <span className="block text-sm font-extrabold tracking-tight text-[#0F172A]">
                Kampala Science Hub
              </span>
              <span className="block font-mono text-[10px] uppercase tracking-wider text-slate-500">
                UNEB Holiday Revision
              </span>
            </div>
          </a>

          <nav className="hidden items-center gap-6 text-sm font-semibold text-slate-600 md:flex">
            <a href="#subjects" className="transition hover:text-[#0F172A]">
              Subjects
            </a>
            <a href="#calculator" className="transition hover:text-[#0F172A]">
              UGX Pricing
            </a>
            <a href="#how-it-works" className="transition hover:text-[#0F172A]">
              Mobile Money Flow
            </a>
          </nav>

          <div className="flex items-center gap-2.5">
            <Link
              href="/login"
              className="rounded-xl px-3.5 py-2 text-sm font-semibold text-[#0F172A] transition hover:bg-slate-100"
            >
              Sign In
            </Link>
            <Link
              href="/signup"
              className="rounded-xl bg-[#0D9488] px-4 py-2 text-sm font-bold text-white transition hover:bg-[#0F766E]"
            >
              Get Started
            </Link>
            <AdminLockMenu />
          </div>
        </div>
      </header>

      <main>
        {/* Hero Section + Active Holiday Banner */}
        <section className="border-b border-slate-200 bg-[#0F172A] text-white">
          <div className="mx-auto grid max-w-6xl grid-cols-1 gap-10 px-4 py-14 sm:px-6 lg:grid-cols-12 lg:items-center lg:py-20">
            <div className="lg:col-span-7 space-y-6">
              <div className="inline-flex flex-wrap items-center gap-2 rounded-full border border-slate-700 bg-slate-900/80 px-3.5 py-1.5 text-xs">
                <CalendarDays className="h-3.5 w-3.5 text-[#0D9488]" />
                <span className="font-semibold text-slate-200">
                  {holidayPeriod.name}
                </span>
                <span className="text-slate-500">•</span>
                <span className="font-mono text-[#0D9488]">
                  {dateRangeLabel} ({durationWeeks} wks)
                </span>
              </div>

              <h1 className="text-3xl font-extrabold tracking-tight text-white sm:text-5xl sm:leading-[1.1]">
                Master Ugandan Science During the School Holidays.
              </h1>

              <p className="max-w-2xl text-base leading-relaxed text-slate-300 sm:text-lg">
                Structured video lessons, downloadable UNEB PDF notes, and live
                teacher revision sessions across{" "}
                <strong className="text-white">
                  Mathematics, Biology, Chemistry, and Physics
                </strong>
                . Pay only for the subjects you need via MTN MoMo or Airtel
                Money.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <a
                  href="#calculator"
                  className="inline-flex items-center justify-center rounded-xl bg-[#0D9488] px-6 py-3 text-sm font-bold text-white transition hover:bg-[#0F766E]"
                >
                  Build Your UGX Bundle
                </a>
                <a
                  href="#subjects"
                  className="inline-flex items-center justify-center rounded-xl border border-slate-700 bg-slate-900/60 px-6 py-3 text-sm font-semibold text-slate-200 transition hover:border-slate-500 hover:text-white"
                >
                  Explore 4 Core Subjects
                </a>
              </div>

              <div className="flex flex-wrap items-center gap-4 pt-2 text-xs text-slate-300">
                <span className="inline-flex items-center gap-1.5">
                  <span className="rounded bg-[#FFCC00] px-2 py-0.5 font-mono text-[10px] font-bold text-[#0F172A]">
                    MTN MoMo
                  </span>
                  <span>077 / 078 / 076</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="rounded bg-[#E40000] px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                    Airtel Money
                  </span>
                  <span>070 / 075 / 074</span>
                </span>
                <span className="inline-flex items-center gap-1.5 font-mono text-slate-400">
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#0D9488]" />
                  2 clicks to lessons
                </span>
              </div>
            </div>

            {/* Right Hero Card: Holiday Term Summary */}
            <div className="lg:col-span-5">
              <div className="rounded-2xl border border-slate-800 bg-slate-900/90 p-6 shadow-xl">
                <div className="flex items-center justify-between border-b border-slate-800 pb-4">
                  <span className="font-mono text-xs uppercase tracking-wider text-[#0D9488]">
                    Active Holiday Schedule
                  </span>
                  <span className="rounded-full bg-[#0D9488]/20 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#0D9488]">
                    OPEN
                  </span>
                </div>

                <div className="mt-4 space-y-4">
                  <div>
                    <div className="text-xs text-slate-400">Holiday Window</div>
                    <div className="mt-0.5 font-mono text-sm font-semibold text-white">
                      {dateRangeLabel}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-xl border border-slate-800 bg-[#0F172A] p-3.5">
                      <div className="text-xs text-slate-400">
                        1 Subject Rate
                      </div>
                      <div className="mt-1 font-mono text-lg font-bold text-white">
                        {formatUgx(holidayPeriod.base_price_ugx)}
                      </div>
                    </div>
                    <div className="rounded-xl border border-[#0D9488]/40 bg-[#0D9488]/10 p-3.5">
                      <div className="text-xs text-slate-300">
                        Full 4-Subject Bundle
                      </div>
                      <div className="mt-1 font-mono text-lg font-bold text-[#0D9488]">
                        {formatUgx(
                          Math.round(holidayPeriod.base_price_ugx * 4 * 0.75)
                        )}
                      </div>
                      <div className="font-mono text-[10px] text-slate-300">
                        25% bundle savings
                      </div>
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-800 bg-[#0F172A] p-3.5 text-xs text-slate-300">
                    <div className="flex items-center gap-2 font-semibold text-white">
                      <Lock className="h-3.5 w-3.5 text-[#0D9488]" />
                      Subject-Level RLS Access Control
                    </div>
                    <p className="mt-1 text-slate-400">
                      Private video streams &amp; PDF notes unlock strictly for
                      subjects confirmed on your Mobile Money receipt.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 4 Core Science Subjects */}
        <section id="subjects" className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <span className="font-mono text-xs font-semibold uppercase tracking-wider text-[#0D9488]">
                Focused UNEB Curriculum
              </span>
              <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-[#0F172A] sm:text-3xl">
                Four Core Science Subjects
              </h2>
            </div>
            <p className="max-w-md text-sm text-slate-600">
              Every subject includes topic-ordered HD video lessons, offline
              PDF revision notes, and live holiday Q&amp;A clinics.
            </p>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2">
            {subjects.map((subject) => {
              const Icon = SUBJECT_ICONS[subject.slug];
              const meta = SUBJECT_PRESENTATION[subject.slug];
              return (
                <article
                  key={subject.id}
                  className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-xs transition hover:border-[#0D9488]/60 hover:shadow-md"
                >
                  <div>
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex items-center gap-3">
                        <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#0F172A] text-[#0D9488]">
                          <Icon className="h-5 w-5" />
                        </span>
                        <div>
                          <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#0D9488]">
                            {meta.code} • {meta.levelFocus}
                          </span>
                          <h3 className="text-xl font-bold text-[#0F172A]">
                            {subject.name}
                          </h3>
                        </div>
                      </div>
                      <span className="rounded-lg bg-[#F8FAFC] px-2.5 py-1 font-mono text-xs font-semibold text-[#0F172A] border border-slate-200">
                        {formatUgx(holidayPeriod.base_price_ugx)}
                      </span>
                    </div>

                    <p className="mt-4 text-sm leading-relaxed text-slate-600">
                      {subject.description}
                    </p>

                    <div className="mt-4 rounded-xl border border-slate-200/80 bg-[#F8FAFC] px-3.5 py-2.5 font-mono text-xs text-[#0F172A]">
                      {meta.formula}
                    </div>
                  </div>

                  <div className="mt-5 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
                    {meta.topics.map((topic) => (
                      <span
                        key={topic}
                        className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700"
                      >
                        {topic}
                      </span>
                    ))}
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        {/* Interactive UGX Bundle Pricing Calculator */}
        <section
          id="calculator"
          className="border-y border-slate-200 bg-white py-16"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="mb-8 max-w-2xl">
              <span className="font-mono text-xs font-semibold uppercase tracking-wider text-[#0D9488]">
                Interactive UGX Pricing Calculator
              </span>
              <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-[#0F172A] sm:text-3xl">
                Calculate Your Holiday Bundle &amp; Savings
              </h2>
              <p className="mt-2 text-sm text-slate-600">
                Save 10% on 2 subjects, 15% on 3 subjects, or 25% when you take
                the complete 4-subject Science Bundle.
              </p>
            </div>

            <BundleCalculator
              holidayPeriod={holidayPeriod}
              subjects={subjects}
            />
          </div>
        </section>

        {/* 3-Step Mobile Money Flow */}
        <section
          id="how-it-works"
          className="mx-auto max-w-6xl px-4 py-16 sm:px-6"
        >
          <div className="text-center">
            <span className="font-mono text-xs font-semibold uppercase tracking-wider text-[#0D9488]">
              Fast Student Onboarding
            </span>
            <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-[#0F172A] sm:text-3xl">
              From Mobile Money PIN to Classroom in Under 60 Seconds
            </h2>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-3">
            <div className="rounded-2xl border border-slate-200 bg-white p-6">
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#0D9488]/10 text-[#0D9488]">
                <CheckCircle2 className="h-5 w-5" />
              </span>
              <h3 className="mt-4 text-base font-bold text-[#0F172A]">
                1. Choose 1–4 Subjects
              </h3>
              <p className="mt-2 text-sm text-slate-600">
                Bundle discounts are computed dynamically in UGX based on the
                active holiday term rate.
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-6">
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#FFCC00]/25 text-[#0F172A]">
                <Smartphone className="h-5 w-5" />
              </span>
              <h3 className="mt-4 text-base font-bold text-[#0F172A]">
                2. Approve USSD Prompt
              </h3>
              <p className="mt-2 text-sm text-slate-600">
                Confirm the Mobile Money prompt on your MTN MoMo or Airtel Money
                line. Verified via signed server webhook.
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-6">
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#0F172A] text-[#0D9488]">
                <Video className="h-5 w-5" />
              </span>
              <h3 className="mt-4 text-base font-bold text-[#0F172A]">
                3. Learn in 2 Clicks
              </h3>
              <p className="mt-2 text-sm text-slate-600">
                Stream recorded lessons, download PDF notes, and join live
                teacher revision links directly from your dashboard.
              </p>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-white py-8">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-4 px-4 text-xs text-slate-500 sm:flex-row sm:items-center sm:px-6">
          <div>
            <span className="font-semibold text-[#0F172A]">
              Kampala Science Hub
            </span>{" "}
            — Ugandan Holiday Science EdTech Platform.
          </div>
          <div className="font-mono">
            Next.js App Router • Neon PostgreSQL • MTN MoMo &amp; Airtel Money
          </div>
        </div>
      </footer>
    </div>
  );
}
