"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ExternalLink,
  FileText,
  Loader2,
  Lock,
  PlayCircle,
  Receipt,
  Smartphone,
  X,
} from "lucide-react";
import { formatUgx } from "@/lib/pricing";
import { SUBJECT_PRESENTATION } from "@/lib/subjects";
import type {
  HolidayPeriod,
  Lesson,
  LiveSession,
  Subject,
  Transaction,
} from "@/types/database";

interface StudentDashboardClientProps {
  studentName: string;
  holidayPeriod: HolidayPeriod;
  daysRemaining: number;
  subjects: Subject[];
  subscribedSubjectIds: string[];
  lessons: Lesson[];
  liveSessions: LiveSession[];
  transactions: Transaction[];
}

export function StudentDashboardClient({
  studentName,
  holidayPeriod,
  daysRemaining,
  subjects,
  subscribedSubjectIds,
  lessons,
  liveSessions,
  transactions,
}: StudentDashboardClientProps) {
  const subscribedSet = useMemo(
    () => new Set(subscribedSubjectIds),
    [subscribedSubjectIds]
  );

  const subjectById = useMemo(() => {
    const map = new Map<string, Subject>();
    subjects.forEach((s) => map.set(s.id, s));
    return map;
  }, [subjects]);

  const [activeFilter, setActiveFilter] = useState<string>("all");
  const [loadingMediaId, setLoadingMediaId] = useState<string | null>(null);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [activeVideo, setActiveVideo] = useState<{
    title: string;
    url: string;
  } | null>(null);

  const filteredLessons = useMemo(() => {
    const base = lessons.filter((l) => subscribedSet.has(l.subject_id));
    if (activeFilter === "all") return base;
    return base.filter((l) => l.subject_id === activeFilter);
  }, [lessons, subscribedSet, activeFilter]);

  async function openSignedMedia(lesson: Lesson, kind: "video" | "pdf") {
    setMediaError(null);
    setLoadingMediaId(`${lesson.id}:${kind}`);
    try {
      const res = await fetch(
        `/api/media/signed-url?lessonId=${encodeURIComponent(
          lesson.id
        )}&kind=${kind}`,
        { cache: "no-store" }
      );
      const data = (await res.json()) as { signedUrl?: string; error?: string };
      if (!res.ok || !data.signedUrl) {
        setMediaError(data.error || "Unable to load protected lesson media.");
        return;
      }

      if (kind === "video") {
        setActiveVideo({ title: lesson.title, url: data.signedUrl });
      } else {
        window.open(data.signedUrl, "_blank", "noopener,noreferrer");
      }
    } catch {
      setMediaError("Network error requesting signed media URL.");
    } finally {
      setLoadingMediaId(null);
    }
  }

  return (
    <div className="space-y-8">
      {/* Active Holiday Countdown Banner */}
      <section className="flex flex-col justify-between gap-6 rounded-2xl border border-slate-200 bg-[#0F172A] p-6 text-white lg:flex-row lg:items-center">
        <div>
          <span className="font-mono text-xs uppercase tracking-wider text-[#0D9488]">
            {holidayPeriod.name}
          </span>
          <h1 className="mt-1 text-2xl font-extrabold">
            Welcome back, {studentName}
          </h1>
          <p className="mt-1.5 text-sm text-slate-300">
            Active subjects:{" "}
            <span className="font-mono font-bold text-white">
              {subscribedSubjectIds.length}/4
            </span>{" "}
            unlocked for {holidayPeriod.start_date} – {holidayPeriod.end_date}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <div className="rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-center">
            <div className="font-mono text-2xl font-extrabold text-[#0D9488]">
              {daysRemaining}
            </div>
            <div className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
              Days Remaining
            </div>
          </div>

          {subscribedSubjectIds.length < 4 && (
            <Link
              href="/checkout"
              className="inline-flex items-center gap-2 rounded-xl bg-[#0D9488] px-5 py-3 text-sm font-bold text-white transition hover:bg-[#0F766E]"
            >
              <Smartphone className="h-4 w-4" />
              {subscribedSubjectIds.length === 0
                ? "Enroll via Mobile Money"
                : "Add More Subjects"}
            </Link>
          )}
        </div>
      </section>

      {/* Upcoming Live Class Banners */}
      {liveSessions.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <CalendarClock className="h-4 w-4 text-[#0D9488]" />
            <h2 className="text-base font-bold text-[#0F172A]">
              Upcoming Live Revision Classes
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {liveSessions.map((session) => {
              const subject = subjectById.get(session.subject_id);
              const when = new Intl.DateTimeFormat("en-UG", {
                dateStyle: "medium",
                timeStyle: "short",
              }).format(new Date(session.scheduled_at));

              return (
                <div
                  key={session.id}
                  className="flex flex-col justify-between gap-4 rounded-2xl border border-[#0D9488]/40 bg-white p-5 shadow-xs sm:flex-row sm:items-center"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="rounded-md bg-[#0D9488]/10 px-2 py-0.5 font-mono text-[11px] font-bold text-[#0F766E]">
                        {subject?.name ?? "Science"}
                      </span>
                      <span className="font-mono text-xs text-slate-500">
                        {when} ({session.duration_minutes}m)
                      </span>
                    </div>
                    <h3 className="mt-1.5 text-sm font-bold text-[#0F172A]">
                      {session.title}
                    </h3>
                  </div>

                  <a
                    href={session.meeting_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#0D9488] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-[#0F766E]"
                  >
                    Join Live Class
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Enrolled vs Locked Subject Cards */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-[#0F172A]">
            Your Science Subjects
          </h2>
          {subscribedSubjectIds.length > 0 && (
            <button
              type="button"
              onClick={() => setActiveFilter("all")}
              className={`rounded-lg px-3 py-1 text-xs font-semibold transition cursor-pointer ${
                activeFilter === "all"
                  ? "bg-[#0F172A] text-white"
                  : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
              }`}
            >
              Show All Active ({subscribedSubjectIds.length})
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {subjects.map((subject) => {
            const isUnlocked = subscribedSet.has(subject.id);
            const meta = SUBJECT_PRESENTATION[subject.slug];
            const isFocused = activeFilter === subject.id;

            return (
              <div
                key={subject.id}
                className={`flex flex-col justify-between rounded-2xl border p-4 transition ${
                  isUnlocked
                    ? isFocused
                      ? "border-[#0D9488] bg-white ring-2 ring-[#0D9488]/20"
                      : "border-slate-200 bg-white"
                    : "border-slate-200 bg-slate-50/70"
                }`}
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[11px] font-semibold text-[#0D9488]">
                      {meta.code}
                    </span>
                    {isUnlocked ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2 py-0.5 font-mono text-[10px] font-bold text-[#0F766E]">
                        <CheckCircle2 className="h-3 w-3" />
                        UNLOCKED
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-slate-200 px-2 py-0.5 font-mono text-[10px] font-bold text-slate-600">
                        <Lock className="h-3 w-3" />
                        LOCKED
                      </span>
                    )}
                  </div>
                  <h3 className="mt-2 text-base font-bold text-[#0F172A]">
                    {subject.name}
                  </h3>
                  <p className="mt-1 font-mono text-[11px] text-slate-500">
                    {meta.formula}
                  </p>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-100">
                  {isUnlocked ? (
                    <button
                      type="button"
                      onClick={() => setActiveFilter(subject.id)}
                      className="w-full rounded-xl bg-[#0F172A] px-3 py-2 text-xs font-bold text-white transition hover:bg-slate-800 cursor-pointer"
                    >
                      Open Lessons
                    </button>
                  ) : (
                    <Link
                      href="/checkout"
                      className="block w-full rounded-xl border border-[#0D9488] px-3 py-2 text-center text-xs font-bold text-[#0D9488] transition hover:bg-[#0D9488]/10"
                    >
                      Unlock ({formatUgx(holidayPeriod.base_price_ugx)})
                    </Link>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Recorded Video Player Modal / Inline Viewer */}
      {activeVideo && (
        <section className="rounded-2xl border border-[#0D9488] bg-[#0F172A] p-4 text-white shadow-lg">
          <div className="mb-3 flex items-center justify-between gap-4">
            <div>
              <span className="font-mono text-[11px] uppercase text-[#0D9488]">
                Now Playing
              </span>
              <h3 className="text-sm font-bold">{activeVideo.title}</h3>
            </div>
            <button
              type="button"
              onClick={() => setActiveVideo(null)}
              className="rounded-lg bg-white/10 p-1.5 text-slate-300 transition hover:bg-white/20 hover:text-white cursor-pointer"
              aria-label="Close video player"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <video
            src={activeVideo.url}
            controls
            controlsList="nodownload"
            className="aspect-video w-full rounded-xl bg-black"
          />
        </section>
      )}

      {/* Recorded Lessons & PDF Study Notes */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <BookOpen className="h-4 w-4 text-[#0D9488]" />
          <h2 className="text-base font-bold text-[#0F172A]">
            Recorded Lessons &amp; PDF Study Notes
          </h2>
        </div>

        {mediaError && (
          <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
            <AlertCircle className="h-4 w-4 shrink-0 text-[#E40000]" />
            <span>{mediaError}</span>
          </div>
        )}

        {subscribedSubjectIds.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
            <Lock className="mx-auto h-7 w-7 text-slate-400" />
            <h3 className="mt-3 text-sm font-bold text-[#0F172A]">
              No active subject subscriptions yet
            </h3>
            <p className="mt-1 text-xs text-slate-600">
              Select 1–4 science subjects and complete Mobile Money checkout to
              unlock recorded lessons and downloadable PDF notes.
            </p>
            <Link
              href="/checkout"
              className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[#0D9488] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-[#0F766E]"
            >
              Go to Mobile Money Checkout
            </Link>
          </div>
        ) : filteredLessons.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-600">
            No lessons published yet for the selected subject. Check back soon!
          </div>
        ) : (
          <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
            {filteredLessons.map((lesson) => {
              const subject = subjectById.get(lesson.subject_id);
              const videoLoading = loadingMediaId === `${lesson.id}:video`;
              const pdfLoading = loadingMediaId === `${lesson.id}:pdf`;

              return (
                <div
                  key={lesson.id}
                  className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="rounded bg-[#0F172A] px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                        {subject?.name ?? "Subject"}
                      </span>
                      <span className="font-mono text-[11px] text-slate-500">
                        Topic #{lesson.topic_order}
                      </span>
                    </div>
                    <h3 className="mt-1.5 text-sm font-bold text-[#0F172A]">
                      {lesson.title}
                    </h3>
                    {lesson.description && (
                      <p className="mt-1 text-xs text-slate-600">
                        {lesson.description}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {lesson.video_url && (
                      <button
                        type="button"
                        disabled={videoLoading}
                        onClick={() => openSignedMedia(lesson, "video")}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#0D9488] px-3.5 py-2 text-xs font-bold text-white transition hover:bg-[#0F766E] disabled:opacity-60 cursor-pointer"
                      >
                        {videoLoading ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <PlayCircle className="h-3.5 w-3.5" />
                        )}
                        Watch Video
                      </button>
                    )}

                    {lesson.pdf_url && (
                      <button
                        type="button"
                        disabled={pdfLoading}
                        onClick={() => openSignedMedia(lesson, "pdf")}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-[#F8FAFC] px-3.5 py-2 text-xs font-bold text-[#0F172A] transition hover:bg-slate-100 disabled:opacity-60 cursor-pointer"
                      >
                        {pdfLoading ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <FileText className="h-3.5 w-3.5" />
                        )}
                        PDF Notes
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Digital Mobile Money Receipts */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <Receipt className="h-4 w-4 text-[#0D9488]" />
          <h2 className="text-base font-bold text-[#0F172A]">
            Digital Mobile Money Receipts
          </h2>
        </div>

        {transactions.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-6 text-xs text-slate-600">
            No Mobile Money transactions recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-[#F8FAFC] text-[11px] uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3">Reference</th>
                  <th className="px-4 py-3">Network &amp; Phone</th>
                  <th className="px-4 py-3">Subjects</th>
                  <th className="px-4 py-3">Amount</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {transactions.map((tx) => {
                  const names = tx.subject_ids
                    .map((id) => subjectById.get(id)?.name)
                    .filter(Boolean)
                    .join(", ");

                  return (
                    <tr key={tx.id}>
                      <td className="px-4 py-3 font-mono font-semibold text-[#0F172A]">
                        {tx.tx_ref}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`mr-2 rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                            tx.network === "MTN"
                              ? "bg-[#FFCC00] text-[#0F172A]"
                              : "bg-[#E40000] text-white"
                          }`}
                        >
                          {tx.network}
                        </span>
                        <span className="font-mono text-slate-600">
                          {tx.phone_number}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {names || `${tx.subject_ids.length} subject(s)`}
                      </td>
                      <td className="px-4 py-3 font-mono font-bold text-[#0F172A]">
                        {formatUgx(tx.amount_ugx)}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase ${
                            tx.status === "successful"
                              ? "bg-teal-50 text-[#0F766E]"
                              : tx.status === "pending"
                                ? "bg-amber-50 text-amber-800"
                                : "bg-red-50 text-[#E40000]"
                          }`}
                        >
                          {tx.status}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
