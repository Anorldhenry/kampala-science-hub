"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CalendarClock,
  Check,
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
  FileText,
  HelpCircle,
  Layers,
  Loader2,
  Lock,
  MessageSquarePlus,
  PlayCircle,
  Receipt,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Smartphone,
  Trash2,
  X,
} from "lucide-react";
import { formatUgx } from "@/lib/pricing";
import type { GradedQuizResult } from "@/lib/quiz";
import { SUBJECT_PRESENTATION } from "@/lib/subjects";
import { formatMediaSizeLabel } from "@/lib/upload-client";
import type {
  ClassLevel,
  HolidayPeriod,
  Lesson,
  LessonQuestion,
  LiveSession,
  QuizAttemptSummary,
  StudentQuizQuestion,
  Subject,
  Transaction,
} from "@/types/database";

type ClassFilter = "ALL" | "S.5" | "S.6";
type WorkspaceTab = "overview" | "quiz" | "qa";

interface StudentDashboardClientProps {
  currentUserId: string;
  studentName: string;
  holidayPeriod: HolidayPeriod;
  daysRemaining: number;
  subjects: Subject[];
  subscribedSubjectIds: string[];
  lessons: Lesson[];
  liveSessions: LiveSession[];
  transactions: Transaction[];
  initialCompletedLessonIds: string[];
  quizQuestions: StudentQuizQuestion[];
  initialQuizAttempts: QuizAttemptSummary[];
  initialLessonQuestions: LessonQuestion[];
  highlightedTxRef?: string | null;
}

function matchesClassFilter(
  itemLevel: ClassLevel | string | undefined,
  filter: ClassFilter
): boolean {
  if (filter === "ALL") return true;
  if (!itemLevel || itemLevel === "A-Level") return true;
  return itemLevel === filter;
}

function formatClassBadge(level: ClassLevel | string | undefined): string {
  if (level === "S.5" || level === "S.6") return level;
  return "S.5 & S.6";
}

export function StudentDashboardClient({
  currentUserId,
  studentName,
  holidayPeriod,
  daysRemaining,
  subjects,
  subscribedSubjectIds,
  lessons,
  liveSessions,
  transactions,
  initialCompletedLessonIds,
  quizQuestions,
  initialQuizAttempts,
  initialLessonQuestions,
  highlightedTxRef = null,
}: StudentDashboardClientProps) {
  const router = useRouter();
  const workspaceRef = useRef<HTMLElement | null>(null);

  const subscribedSet = useMemo(
    () => new Set(subscribedSubjectIds),
    [subscribedSubjectIds]
  );

  const subjectById = useMemo(() => {
    const map = new Map<string, Subject>();
    subjects.forEach((s) => map.set(s.id, s));
    return map;
  }, [subjects]);

  // Filters & Search
  const [activeFilter, setActiveFilter] = useState<string>("all");
  const [classFilter, setClassFilter] = useState<ClassFilter>("ALL");
  const [searchQuery, setSearchQuery] = useState<string>("");

  // Progress Tracking
  const [completedIds, setCompletedIds] = useState<string[]>(
    initialCompletedLessonIds
  );
  const completedSet = useMemo(() => new Set(completedIds), [completedIds]);
  const [togglingProgressId, setTogglingProgressId] = useState<string | null>(
    null
  );

  // Rich Lesson Workspace
  const [activeLessonId, setActiveLessonId] = useState<string | null>(null);
  const [workspaceTab, setWorkspaceTab] = useState<WorkspaceTab>("overview");
  const [activeVideoUrl, setActiveVideoUrl] = useState<string | null>(null);
  const [loadingMediaId, setLoadingMediaId] = useState<string | null>(null);
  const [mediaError, setMediaError] = useState<string | null>(null);

  // Quizzes
  const [quizAnswers, setQuizAnswers] = useState<Record<string, number>>({});
  const [submittingQuiz, setSubmittingQuiz] = useState(false);
  const [quizError, setQuizError] = useState<string | null>(null);
  const [quizResultsByLesson, setQuizResultsByLesson] = useState<
    Record<string, GradedQuizResult>
  >({});
  const [attemptsByLesson, setAttemptsByLesson] = useState<
    Record<string, QuizAttemptSummary>
  >(() => {
    const map: Record<string, QuizAttemptSummary> = {};
    initialQuizAttempts.forEach((a) => {
      map[a.lesson_id] = a;
    });
    return map;
  });

  // Lesson Q&A
  const [qaList, setQaList] = useState<LessonQuestion[]>(
    initialLessonQuestions
  );
  const [questionDraft, setQuestionDraft] = useState("");
  const [postingQuestion, setPostingQuestion] = useState(false);
  const [qaError, setQaError] = useState<string | null>(null);
  const [deletingQuestionId, setDeletingQuestionId] = useState<string | null>(
    null
  );

  // Mobile Money verification
  const [verifyingTxRef, setVerifyingTxRef] = useState<string | null>(null);
  const [receiptFeedback, setReceiptFeedback] = useState<{
    type: "success" | "info" | "error";
    text: string;
  } | null>(null);

  const highlightedTx = useMemo(
    () =>
      highlightedTxRef
        ? transactions.find((tx) => tx.tx_ref === highlightedTxRef) ?? null
        : null,
    [highlightedTxRef, transactions]
  );

  const unlockedLessons = useMemo(
    () => lessons.filter((l) => subscribedSet.has(l.subject_id)),
    [lessons, subscribedSet]
  );

  const progressBySubject = useMemo(() => {
    const map = new Map<string, { total: number; completed: number }>();
    unlockedLessons.forEach((l) => {
      const entry = map.get(l.subject_id) ?? { total: 0, completed: 0 };
      entry.total += 1;
      if (completedSet.has(l.id)) entry.completed += 1;
      map.set(l.subject_id, entry);
    });
    return map;
  }, [unlockedLessons, completedSet]);

  const totalCompletedCount = useMemo(
    () => unlockedLessons.filter((l) => completedSet.has(l.id)).length,
    [unlockedLessons, completedSet]
  );

  const overallPercent =
    unlockedLessons.length > 0
      ? Math.round((totalCompletedCount / unlockedLessons.length) * 100)
      : 0;

  const filteredLiveSessions = useMemo(
    () =>
      liveSessions.filter((s) => {
        if (activeFilter !== "all" && s.subject_id !== activeFilter) {
          return false;
        }
        return matchesClassFilter(s.class_level, classFilter);
      }),
    [liveSessions, activeFilter, classFilter]
  );

  const filteredLessons = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return unlockedLessons.filter((l) => {
      if (activeFilter !== "all" && l.subject_id !== activeFilter) {
        return false;
      }
      if (!matchesClassFilter(l.class_level, classFilter)) {
        return false;
      }
      if (!q) return true;
      const subjectName = subjectById.get(l.subject_id)?.name.toLowerCase() ?? "";
      return (
        l.title.toLowerCase().includes(q) ||
        l.description.toLowerCase().includes(q) ||
        (l.unit_name ?? "").toLowerCase().includes(q) ||
        subjectName.includes(q)
      );
    });
  }, [unlockedLessons, activeFilter, classFilter, searchQuery, subjectById]);

  const groupedLessons = useMemo(() => {
    const groups = new Map<
      string,
      { unitName: string; lessons: Lesson[]; completedCount: number }
    >();
    filteredLessons.forEach((lesson) => {
      const unitName = lesson.unit_name?.trim() || "Core A-Level Syllabus";
      const existing = groups.get(unitName) ?? {
        unitName,
        lessons: [],
        completedCount: 0,
      };
      existing.lessons.push(lesson);
      if (completedSet.has(lesson.id)) existing.completedCount += 1;
      groups.set(unitName, existing);
    });
    return Array.from(groups.values());
  }, [filteredLessons, completedSet]);

  const nextLessonToContinue = useMemo(() => {
    const candidatePool =
      filteredLessons.length > 0 ? filteredLessons : unlockedLessons;
    return (
      candidatePool.find((l) => !completedSet.has(l.id)) ??
      candidatePool[0] ??
      null
    );
  }, [filteredLessons, unlockedLessons, completedSet]);

  const activeLesson = useMemo(
    () => unlockedLessons.find((l) => l.id === activeLessonId) ?? null,
    [unlockedLessons, activeLessonId]
  );

  const activeLessonIndex = useMemo(() => {
    if (!activeLesson) return -1;
    return filteredLessons.findIndex((l) => l.id === activeLesson.id);
  }, [filteredLessons, activeLesson]);

  const prevLesson =
    activeLessonIndex > 0 ? filteredLessons[activeLessonIndex - 1] : null;
  const nextLesson =
    activeLessonIndex >= 0 && activeLessonIndex < filteredLessons.length - 1
      ? filteredLessons[activeLessonIndex + 1]
      : null;

  const quizByLessonId = useMemo(() => {
    const map = new Map<string, StudentQuizQuestion[]>();
    quizQuestions.forEach((q) => {
      const list = map.get(q.lesson_id) ?? [];
      list.push(q);
      map.set(q.lesson_id, list);
    });
    return map;
  }, [quizQuestions]);

  const qaCountByLessonId = useMemo(() => {
    const map = new Map<string, number>();
    qaList.forEach((q) => map.set(q.lesson_id, (map.get(q.lesson_id) ?? 0) + 1));
    return map;
  }, [qaList]);

  const activeLessonQuizzes = useMemo(
    () => (activeLesson ? quizByLessonId.get(activeLesson.id) ?? [] : []),
    [activeLesson, quizByLessonId]
  );

  const activeLessonQuestions = useMemo(
    () =>
      activeLesson
        ? qaList.filter((q) => q.lesson_id === activeLesson.id)
        : [],
    [activeLesson, qaList]
  );

  async function fetchSignedUrl(
    lessonId: string,
    kind: "video" | "pdf"
  ): Promise<string | null> {
    setMediaError(null);
    setLoadingMediaId(`${lessonId}:${kind}`);
    try {
      const res = await fetch(
        `/api/media/signed-url?lessonId=${encodeURIComponent(
          lessonId
        )}&kind=${kind}`,
        { cache: "no-store" }
      );
      const data = (await res.json()) as { signedUrl?: string; error?: string };
      if (!res.ok || !data.signedUrl) {
        setMediaError(data.error || "Unable to load protected lesson media.");
        return null;
      }
      return data.signedUrl;
    } catch {
      setMediaError("Network error requesting signed media URL.");
      return null;
    } finally {
      setLoadingMediaId(null);
    }
  }

  async function openLessonWorkspace(
    lesson: Lesson,
    preferredTab: WorkspaceTab = "overview"
  ) {
    setActiveLessonId(lesson.id);
    setWorkspaceTab(preferredTab);
    setActiveVideoUrl(null);
    setMediaError(null);
    setQuizError(null);
    setQaError(null);

    setTimeout(() => {
      workspaceRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
      });
    }, 50);

    if (lesson.video_url) {
      const signed = await fetchSignedUrl(lesson.id, "video");
      if (signed) {
        setActiveVideoUrl(signed);
      }
    }
  }

  async function openPdfNotes(lesson: Lesson) {
    const signed = await fetchSignedUrl(lesson.id, "pdf");
    if (signed) {
      window.open(signed, "_blank", "noopener,noreferrer");
    }
  }

  async function handleToggleProgress(lessonId: string) {
    const nextCompleted = !completedSet.has(lessonId);
    setTogglingProgressId(lessonId);
    setCompletedIds((prev) =>
      nextCompleted
        ? Array.from(new Set([...prev, lessonId]))
        : prev.filter((id) => id !== lessonId)
    );

    try {
      const res = await fetch("/api/student/progress", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lessonId, completed: nextCompleted }),
      });
      if (!res.ok) {
        throw new Error("Failed to save progress");
      }
    } catch {
      setCompletedIds((prev) =>
        nextCompleted
          ? prev.filter((id) => id !== lessonId)
          : Array.from(new Set([...prev, lessonId]))
      );
      setMediaError("Unable to update lesson completion status right now.");
    } finally {
      setTogglingProgressId(null);
    }
  }

  async function handleSubmitQuiz(lesson: Lesson) {
    setQuizError(null);
    const questions = quizByLessonId.get(lesson.id) ?? [];
    if (questions.length === 0) return;

    const unanswered = questions.filter((q) => quizAnswers[q.id] === undefined);
    if (unanswered.length > 0) {
      setQuizError(
        `Answer all ${questions.length} questions before checking (${unanswered.length} remaining).`
      );
      return;
    }

    setSubmittingQuiz(true);
    try {
      const res = await fetch("/api/student/quiz", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lessonId: lesson.id,
          answers: quizAnswers,
        }),
      });
      const data = (await res.json()) as GradedQuizResult & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || "Unable to grade quiz.");
      }

      setQuizResultsByLesson((prev) => ({ ...prev, [lesson.id]: data }));
      setAttemptsByLesson((prev) => ({
        ...prev,
        [lesson.id]: {
          lesson_id: lesson.id,
          score: data.score,
          total_questions: data.totalQuestions,
          created_at: new Date().toISOString(),
        },
      }));
    } catch (err) {
      setQuizError(
        err instanceof Error ? err.message : "Failed to submit quiz."
      );
    } finally {
      setSubmittingQuiz(false);
    }
  }

  async function handleAskQuestion(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!activeLesson) return;
    setQaError(null);

    const trimmed = questionDraft.trim();
    if (trimmed.length < 8) {
      setQaError("Please enter at least 8 characters for your question.");
      return;
    }

    setPostingQuestion(true);
    try {
      const res = await fetch("/api/student/questions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lessonId: activeLesson.id,
          questionText: trimmed,
        }),
      });
      const data = (await res.json()) as {
        question?: LessonQuestion;
        error?: string;
      };
      if (!res.ok || !data.question) {
        throw new Error(data.error || "Failed to post question.");
      }

      setQaList((prev) => [data.question!, ...prev]);
      setQuestionDraft("");
    } catch (err) {
      setQaError(
        err instanceof Error ? err.message : "Unable to submit question."
      );
    } finally {
      setPostingQuestion(false);
    }
  }

  async function handleDeleteOwnQuestion(questionId: string) {
    setQaError(null);
    setDeletingQuestionId(questionId);
    try {
      const res = await fetch(
        `/api/student/questions?id=${encodeURIComponent(questionId)}`,
        { method: "DELETE" }
      );
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || "Unable to remove question.");
      }
      setQaList((prev) => prev.filter((q) => q.id !== questionId));
    } catch (err) {
      setQaError(err instanceof Error ? err.message : "Delete failed.");
    } finally {
      setDeletingQuestionId(null);
    }
  }

  async function handleVerifyPayment(txRef: string) {
    setReceiptFeedback(null);
    setVerifyingTxRef(txRef);
    try {
      const res = await fetch(
        `/api/payments/status?tx_ref=${encodeURIComponent(txRef)}&refresh=1`,
        { cache: "no-store" }
      );
      const data = (await res.json()) as {
        status?: "pending" | "successful" | "failed";
        gatewayMessage?: string | null;
        error?: string;
      };

      if (!res.ok) {
        setReceiptFeedback({
          type: "error",
          text: data.error || "Unable to verify payment status.",
        });
        return;
      }

      if (data.status === "successful") {
        setReceiptFeedback({
          type: "success",
          text:
            data.gatewayMessage ||
            `Payment ${txRef} confirmed! Your subjects are now unlocked.`,
        });
        router.refresh();
      } else if (data.status === "failed") {
        setReceiptFeedback({
          type: "error",
          text:
            data.gatewayMessage ||
            `Payment ${txRef} failed or was cancelled. You can retry checkout below.`,
        });
        router.refresh();
      } else {
        setReceiptFeedback({
          type: "info",
          text:
            data.gatewayMessage ||
            `Payment ${txRef} is still pending confirmation from Mobile Money.`,
        });
      }
    } catch {
      setReceiptFeedback({
        type: "error",
        text: "Network error verifying payment status. Please try again.",
      });
    } finally {
      setVerifyingTxRef(null);
    }
  }

  return (
    <div className="space-y-8">
      {/* Active Holiday Countdown & Continue Learning Banner */}
      <section className="flex flex-col justify-between gap-5 rounded-2xl border border-slate-200 bg-[#0F172A] p-5 sm:p-6 text-white lg:flex-row lg:items-center">
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs uppercase tracking-wider text-[#0D9488]">
              {holidayPeriod.name}
            </span>
            <span className="rounded-md bg-white/10 px-2 py-0.5 font-mono text-[10px] font-bold text-slate-200">
              A-LEVEL (S.5–S.6)
            </span>
          </div>
          <h1 className="text-xl font-extrabold sm:text-2xl">
            Welcome back, {studentName}
          </h1>
          <p className="text-sm text-slate-300">
            Active subjects:{" "}
            <span className="font-mono font-bold text-white">
              {subscribedSubjectIds.length}/4
            </span>{" "}
            unlocked for {holidayPeriod.start_date} – {holidayPeriod.end_date}.
          </p>

          {unlockedLessons.length > 0 && (
            <div className="max-w-md pt-1 space-y-1.5">
              <div className="flex items-center justify-between font-mono text-xs text-slate-300">
                <span>
                  {totalCompletedCount} of {unlockedLessons.length} topics
                  completed
                </span>
                <span className="font-bold text-[#0D9488]">
                  {overallPercent}%
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full rounded-full bg-[#0D9488] transition-all"
                  style={{ width: `${overallPercent}%` }}
                />
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-center">
            <div className="font-mono text-2xl font-extrabold text-[#0D9488]">
              {daysRemaining}
            </div>
            <div className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
              Days Remaining
            </div>
          </div>

          {nextLessonToContinue && (
            <button
              type="button"
              onClick={() => openLessonWorkspace(nextLessonToContinue)}
              className="inline-flex items-center gap-2 rounded-xl bg-[#0D9488] px-4 py-3 text-sm font-bold text-white transition hover:bg-[#0F766E] cursor-pointer"
            >
              <PlayCircle className="h-4 w-4 shrink-0" />
              <span>
                {totalCompletedCount > 0 &&
                totalCompletedCount < unlockedLessons.length
                  ? "Continue Learning"
                  : "Start First Lesson"}
              </span>
            </button>
          )}

          {subscribedSubjectIds.length < 4 && (
            <Link
              href="/checkout"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-sm font-bold text-white transition hover:border-[#0D9488] hover:bg-slate-800"
            >
              <Smartphone className="h-4 w-4 text-[#0D9488]" />
              {subscribedSubjectIds.length === 0
                ? "Enroll via Mobile Money"
                : "Add More Subjects"}
            </Link>
          )}
        </div>
      </section>

      {highlightedTx && (
        <section
          className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 text-xs ${
            highlightedTx.status === "successful"
              ? "border-teal-200 bg-teal-50 text-teal-900"
              : highlightedTx.status === "pending"
                ? "border-amber-200 bg-amber-50 text-amber-950"
                : "border-red-200 bg-red-50 text-red-900"
          }`}
        >
          <div className="min-w-0">
            <span className="font-mono font-bold">{highlightedTx.tx_ref}: </span>
            {highlightedTx.status === "successful"
              ? "Payment verified and subjects unlocked."
              : highlightedTx.status === "pending"
                ? "Payment is pending Mobile Money confirmation."
                : "Payment failed or was cancelled. You can retry checkout."}
          </div>
          {highlightedTx.status === "pending" && (
            <button
              type="button"
              disabled={verifyingTxRef === highlightedTx.tx_ref}
              onClick={() => handleVerifyPayment(highlightedTx.tx_ref)}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#0F172A] px-3 py-1.5 font-semibold text-white hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
            >
              {verifyingTxRef === highlightedTx.tx_ref ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              Verify Payment
            </button>
          )}
        </section>
      )}

      {/* A-Level Class Filter (S.5 / S.6) & Keyword Search */}
      <section className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            A-Level Class:
          </span>
          {(
            [
              { value: "ALL", label: "All A-Level" },
              { value: "S.5", label: "Senior 5 (S.5)" },
              { value: "S.6", label: "Senior 6 (S.6)" },
            ] as const
          ).map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => setClassFilter(opt.value)}
              className={`rounded-xl px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                classFilter === opt.value
                  ? "bg-[#0F172A] text-white"
                  : "border border-slate-200 bg-[#F8FAFC] text-slate-700 hover:bg-slate-100"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-80">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder='Search lessons (e.g. "titration", "vectors")...'
            className="w-full rounded-xl border border-slate-300 bg-[#F8FAFC] py-2 pl-9 pr-3 text-xs text-[#0F172A] placeholder:text-slate-400 focus:border-[#0D9488] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20"
          />
        </div>
      </section>

      {/* Upcoming Live Class Banners */}
      {filteredLiveSessions.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <CalendarClock className="h-4 w-4 text-[#0D9488]" />
            <h2 className="text-base font-bold text-[#0F172A]">
              Upcoming A-Level Live Revision Classes
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {filteredLiveSessions.map((session) => {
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
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md bg-[#0D9488]/10 px-2 py-0.5 font-mono text-[11px] font-bold text-[#0F766E]">
                        {subject?.name ?? "Science"}
                      </span>
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-bold text-slate-700">
                        {formatClassBadge(session.class_level)}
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
            Your A-Level Science Subjects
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
            const prog = progressBySubject.get(subject.id);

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

                  {isUnlocked && prog && prog.total > 0 && (
                    <div className="mt-3 space-y-1">
                      <div className="flex items-center justify-between font-mono text-[10px] text-slate-600">
                        <span>
                          {prog.completed} of {prog.total} topics completed
                        </span>
                        <span className="font-bold text-[#0D9488]">
                          {Math.round((prog.completed / prog.total) * 100)}%
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-[#0D9488]"
                          style={{
                            width: `${Math.round(
                              (prog.completed / prog.total) * 100
                            )}%`,
                          }}
                        />
                      </div>
                    </div>
                  )}
                </div>

                <div className="mt-4 pt-3 border-t border-slate-100">
                  {isUnlocked ? (
                    <button
                      type="button"
                      onClick={() =>
                        setActiveFilter((prev) =>
                          prev === subject.id ? "all" : subject.id
                        )
                      }
                      className="w-full rounded-xl bg-[#0F172A] px-3 py-2 text-xs font-bold text-white transition hover:bg-slate-800 cursor-pointer"
                    >
                      {isFocused ? "Showing Subject Lessons" : "Open Lessons"}
                    </button>
                  ) : (
                    <Link
                      href={`/checkout?subjects=${encodeURIComponent(
                        subject.id
                      )}`}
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

      {/* Rich Inline Lesson Workspace (Video + PDF + Summary + Progress + Next/Prev + Quiz + Q&A) */}
      {activeLesson && (
        <section
          ref={workspaceRef}
          className="rounded-2xl border border-[#0D9488] bg-white shadow-lg overflow-hidden"
        >
          {/* Dark Top Header & Controls */}
          <div className="bg-[#0F172A] p-4 sm:p-5 text-white">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                  <span className="rounded bg-[#0D9488] px-2 py-0.5 font-bold text-white">
                    {subjectById.get(activeLesson.subject_id)?.name ?? "Subject"}
                  </span>
                  <span className="rounded bg-white/10 px-2 py-0.5 font-semibold text-slate-200">
                    {formatClassBadge(activeLesson.class_level)}
                  </span>
                  <span className="text-slate-300">
                    {activeLesson.unit_name || "Core A-Level Syllabus"} • Topic #
                    {activeLesson.topic_order}
                  </span>
                  {activeLesson.video_url && (
                    <span className="rounded bg-white/10 px-2 py-0.5 font-semibold text-teal-300">
                      Video
                      {formatMediaSizeLabel(activeLesson.video_size_bytes)
                        ? ` • ${formatMediaSizeLabel(
                            activeLesson.video_size_bytes
                          )}`
                        : ""}
                    </span>
                  )}
                  {activeLesson.pdf_url && (
                    <span className="rounded bg-white/10 px-2 py-0.5 font-semibold text-slate-200">
                      PDF
                      {formatMediaSizeLabel(activeLesson.pdf_size_bytes)
                        ? ` • ${formatMediaSizeLabel(
                            activeLesson.pdf_size_bytes
                          )}`
                        : ""}
                    </span>
                  )}
                </div>
                <h3 className="text-base font-extrabold sm:text-lg">
                  {activeLesson.title}
                </h3>
              </div>

              <button
                type="button"
                onClick={() => {
                  setActiveLessonId(null);
                  setActiveVideoUrl(null);
                }}
                className="rounded-lg bg-white/10 p-1.5 text-slate-300 transition hover:bg-white/20 hover:text-white cursor-pointer"
                aria-label="Close lesson workspace"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Video Player */}
            {activeLesson.video_url ? (
              <div className="mt-4">
                {loadingMediaId === `${activeLesson.id}:video` ? (
                  <div className="flex aspect-video w-full items-center justify-center rounded-xl bg-black text-xs text-slate-300">
                    <Loader2 className="mr-2 h-5 w-5 animate-spin text-[#0D9488]" />
                    Loading private lesson stream...
                  </div>
                ) : activeVideoUrl ? (
                  <video
                    key={activeVideoUrl}
                    src={activeVideoUrl}
                    controls
                    preload="metadata"
                    controlsList="nodownload"
                    className="aspect-video w-full rounded-xl bg-black"
                  />
                ) : (
                  <div className="flex aspect-video w-full flex-col items-center justify-center gap-2 rounded-xl bg-slate-900 p-4 text-center text-xs text-slate-300">
                    <span>Unable to load video stream right now.</span>
                    <button
                      type="button"
                      onClick={() => openLessonWorkspace(activeLesson)}
                      className="rounded-lg bg-[#0D9488] px-3 py-1.5 font-semibold text-white cursor-pointer"
                    >
                      Retry Video Stream
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="mt-4 rounded-xl border border-slate-700 bg-slate-900/70 p-4 text-xs text-slate-300">
                This topic is a PDF study guide &amp; self-check revision lesson
                (no video recording attached).
              </div>
            )}

            {/* Quick Workspace Action Bar */}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={togglingProgressId === activeLesson.id}
                  onClick={() => handleToggleProgress(activeLesson.id)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition cursor-pointer ${
                    completedSet.has(activeLesson.id)
                      ? "bg-[#0D9488] text-white hover:bg-[#0F766E]"
                      : "border border-slate-600 bg-slate-900 text-slate-100 hover:border-[#0D9488]"
                  }`}
                >
                  <Check className="h-3.5 w-3.5" />
                  {completedSet.has(activeLesson.id)
                    ? "Completed"
                    : "Mark Complete"}
                </button>

                {activeLesson.pdf_url && (
                  <button
                    type="button"
                    disabled={loadingMediaId === `${activeLesson.id}:pdf`}
                    onClick={() => openPdfNotes(activeLesson)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-600 bg-slate-900 px-3.5 py-2 text-xs font-bold text-white transition hover:border-[#0D9488] cursor-pointer"
                  >
                    {loadingMediaId === `${activeLesson.id}:pdf` ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <FileText className="h-3.5 w-3.5 text-[#0D9488]" />
                    )}
                    {formatMediaSizeLabel(activeLesson.pdf_size_bytes)
                      ? `Open PDF Notes (${formatMediaSizeLabel(
                          activeLesson.pdf_size_bytes
                        )})`
                      : "Open PDF Notes"}
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={!prevLesson}
                  onClick={() => prevLesson && openLessonWorkspace(prevLesson)}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-200 transition hover:border-slate-500 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Prev
                </button>
                <button
                  type="button"
                  disabled={!nextLesson}
                  onClick={() => nextLesson && openLessonWorkspace(nextLesson)}
                  className="inline-flex items-center gap-1 rounded-xl bg-white/15 px-3 py-2 text-xs font-bold text-white transition hover:bg-white/25 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
                >
                  Next Topic
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* Workspace Sub-Tabs: Syllabus Overview | Self-Check Quiz | Lesson Q&A */}
          <div className="border-b border-slate-200 bg-[#F8FAFC] px-4 sm:px-5">
            <div className="flex flex-wrap gap-2 py-2.5">
              <button
                type="button"
                onClick={() => setWorkspaceTab("overview")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                  workspaceTab === "overview"
                    ? "bg-[#0F172A] text-white"
                    : "text-slate-600 hover:bg-slate-200/70"
                }`}
              >
                <BookOpen className="h-3.5 w-3.5" />
                Syllabus Summary &amp; Notes
              </button>
              <button
                type="button"
                onClick={() => setWorkspaceTab("quiz")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                  workspaceTab === "quiz"
                    ? "bg-[#0F172A] text-white"
                    : "text-slate-600 hover:bg-slate-200/70"
                }`}
              >
                <ClipboardCheck className="h-3.5 w-3.5" />
                Self-Check Quiz ({activeLessonQuizzes.length})
              </button>
              <button
                type="button"
                onClick={() => setWorkspaceTab("qa")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                  workspaceTab === "qa"
                    ? "bg-[#0F172A] text-white"
                    : "text-slate-600 hover:bg-slate-200/70"
                }`}
              >
                <HelpCircle className="h-3.5 w-3.5" />
                Lesson Q&amp;A ({activeLessonQuestions.length})
              </button>
            </div>
          </div>

          {/* Tab Body */}
          <div className="p-4 sm:p-5 text-xs">
            {workspaceTab === "overview" && (
              <div className="space-y-3">
                <div className="font-bold text-sm text-[#0F172A]">
                  Syllabus Objectives &amp; Lesson Overview
                </div>
                <p className="leading-relaxed text-slate-600">
                  {activeLesson.description ||
                    "Follow along with the topic video and PDF revision sheet, then test your recall in the Self-Check Quiz tab."}
                </p>
                {attemptsByLesson[activeLesson.id] && (
                  <div className="inline-flex items-center gap-2 rounded-xl border border-teal-200 bg-teal-50 px-3 py-2 font-mono text-[11px] text-teal-900">
                    <ClipboardCheck className="h-3.5 w-3.5 text-[#0D9488]" />
                    Latest Quiz Score:{" "}
                    <strong>
                      {attemptsByLesson[activeLesson.id].score}/
                      {attemptsByLesson[activeLesson.id].total_questions}
                    </strong>
                  </div>
                )}
              </div>
            )}

            {workspaceTab === "quiz" && (
              <div className="space-y-4">
                {activeLessonQuizzes.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-300 bg-[#F8FAFC] p-5 text-center text-slate-600">
                    No self-check MCQs have been added to this lesson yet. Ask
                    your teacher in the Lesson Q&amp;A tab or continue to the
                    next topic.
                  </div>
                ) : (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h4 className="text-sm font-bold text-[#0F172A]">
                          UNEB A-Level Quick Self-Check ({activeLessonQuizzes.length}{" "}
                          Questions)
                        </h4>
                        <p className="text-slate-500">
                          Select one option per question and check your answers
                          with worked explanations.
                        </p>
                      </div>
                      {attemptsByLesson[activeLesson.id] && (
                        <span className="rounded-full bg-[#0D9488]/10 px-3 py-1 font-mono text-[11px] font-bold text-[#0F766E]">
                          Last Score: {attemptsByLesson[activeLesson.id].score}/
                          {attemptsByLesson[activeLesson.id].total_questions}
                        </span>
                      )}
                    </div>

                    {quizError && (
                      <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-red-800">
                        <AlertCircle className="h-4 w-4 shrink-0 text-[#E40000]" />
                        <span>{quizError}</span>
                      </div>
                    )}

                    {quizResultsByLesson[activeLesson.id] && (
                      <div
                        className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3.5 ${
                          quizResultsByLesson[activeLesson.id].percentage >= 60
                            ? "border-teal-200 bg-teal-50 text-teal-900"
                            : "border-amber-200 bg-amber-50 text-amber-950"
                        }`}
                      >
                        <div className="font-bold">
                          You scored{" "}
                          {quizResultsByLesson[activeLesson.id].score} out of{" "}
                          {quizResultsByLesson[activeLesson.id].totalQuestions}{" "}
                          ({quizResultsByLesson[activeLesson.id].percentage}%)
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setQuizResultsByLesson((prev) => {
                              const copy = { ...prev };
                              delete copy[activeLesson.id];
                              return copy;
                            });
                          }}
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#0F172A] hover:bg-slate-100 cursor-pointer"
                        >
                          Retake Quiz
                        </button>
                      </div>
                    )}

                    <div className="space-y-4">
                      {activeLessonQuizzes.map((q, idx) => {
                        const graded = quizResultsByLesson[
                          activeLesson.id
                        ]?.results.find((r) => r.questionId === q.id);

                        return (
                          <div
                            key={q.id}
                            className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 space-y-2.5"
                          >
                            <div className="font-bold text-sm text-[#0F172A]">
                              {idx + 1}. {q.question}
                            </div>
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                              {q.options.map((opt, optIdx) => {
                                const isSelected = quizAnswers[q.id] === optIdx;
                                const isRight =
                                  graded && graded.correctIndex === optIdx;
                                const isWrongPick =
                                  graded && isSelected && !graded.isCorrect;

                                return (
                                  <button
                                    key={optIdx}
                                    type="button"
                                    disabled={Boolean(graded)}
                                    onClick={() =>
                                      setQuizAnswers((prev) => ({
                                        ...prev,
                                        [q.id]: optIdx,
                                      }))
                                    }
                                    className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left transition ${
                                      isRight
                                        ? "border-[#0D9488] bg-teal-50 font-semibold text-teal-950"
                                        : isWrongPick
                                          ? "border-[#E40000] bg-red-50 text-red-900"
                                          : isSelected
                                            ? "border-[#0D9488] bg-[#0D9488]/10 font-semibold text-[#0F172A]"
                                            : "border-slate-200 bg-white text-slate-700 hover:border-slate-300"
                                    } ${graded ? "cursor-default" : "cursor-pointer"}`}
                                  >
                                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-current font-mono text-[10px] font-bold">
                                      {String.fromCharCode(65 + optIdx)}
                                    </span>
                                    <span>{opt}</span>
                                  </button>
                                );
                              })}
                            </div>
                            {graded && graded.explanation && (
                              <div className="rounded-lg bg-white p-2.5 text-[11px] text-slate-700 border border-slate-200">
                                <span className="font-bold text-[#0F766E]">
                                  Explanation:{" "}
                                </span>
                                {graded.explanation}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {!quizResultsByLesson[activeLesson.id] && (
                      <button
                        type="button"
                        disabled={submittingQuiz}
                        onClick={() => handleSubmitQuiz(activeLesson)}
                        className="inline-flex items-center gap-2 rounded-xl bg-[#0D9488] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-[#0F766E] disabled:opacity-60 cursor-pointer"
                      >
                        {submittingQuiz && (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        )}
                        Check Answers
                      </button>
                    )}
                  </>
                )}
              </div>
            )}

            {workspaceTab === "qa" && (
              <div className="space-y-4">
                <form
                  onSubmit={handleAskQuestion}
                  className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 space-y-3"
                >
                  <label className="flex items-center gap-1.5 font-bold text-[#0F172A]">
                    <MessageSquarePlus className="h-4 w-4 text-[#0D9488]" />
                    Ask a Teacher About This Lesson
                  </label>
                  <textarea
                    rows={2}
                    required
                    minLength={8}
                    maxLength={1000}
                    value={questionDraft}
                    onChange={(e) => setQuestionDraft(e.target.value)}
                    placeholder="e.g. Why did we divide by cosθ in step 2 of the derivation?"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-[#0F172A] placeholder:text-slate-400 focus:border-[#0D9488] focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20"
                  />
                  {qaError && (
                    <div className="flex items-center gap-2 text-red-700">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0 text-[#E40000]" />
                      <span>{qaError}</span>
                    </div>
                  )}
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={postingQuestion}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F172A] px-3.5 py-2 text-xs font-bold text-white transition hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
                    >
                      {postingQuestion ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Send className="h-3.5 w-3.5 text-[#0D9488]" />
                      )}
                      Post Question
                    </button>
                  </div>
                </form>

                {activeLessonQuestions.length === 0 ? (
                  <p className="py-3 text-center text-slate-500">
                    No questions asked on this lesson yet. Be the first to ask!
                  </p>
                ) : (
                  <div className="space-y-3">
                    {activeLessonQuestions.map((q) => (
                      <div
                        key={q.id}
                        className="rounded-xl border border-slate-200 bg-white p-4 space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="font-semibold text-[#0F172A]">
                              {q.student_name}{" "}
                              <span className="font-mono text-[10px] font-normal text-slate-400">
                                •{" "}
                                {new Date(q.created_at).toLocaleDateString(
                                  "en-UG"
                                )}
                              </span>
                            </div>
                            <p className="mt-1 text-slate-700">
                              {q.question_text}
                            </p>
                          </div>
                          {q.student_id === currentUserId && !q.answer_text && (
                            <button
                              type="button"
                              disabled={deletingQuestionId === q.id}
                              onClick={() => handleDeleteOwnQuestion(q.id)}
                              className="rounded-lg p-1 text-slate-400 hover:bg-red-50 hover:text-[#E40000] cursor-pointer"
                              aria-label="Delete unanswered question"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>

                        {q.answer_text ? (
                          <div className="rounded-xl border border-teal-200 bg-teal-50/70 p-3 text-teal-950">
                            <div className="font-mono text-[10px] font-bold uppercase text-[#0F766E]">
                              Teacher Reply
                              {q.answered_by_name
                                ? ` • ${q.answered_by_name}`
                                : ""}
                            </div>
                            <p className="mt-1 leading-relaxed">
                              {q.answer_text}
                            </p>
                          </div>
                        ) : (
                          <span className="inline-block rounded-full bg-amber-50 px-2.5 py-0.5 font-mono text-[10px] font-bold text-amber-800">
                            Awaiting Teacher Reply
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
      )}

      {/* Recorded Lessons & PDF Study Notes Grouped by Unit */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-[#0D9488]" />
            <h2 className="text-base font-bold text-[#0F172A]">
              Recorded Lessons &amp; PDF Study Notes
            </h2>
          </div>
          {unlockedLessons.length > 0 && (
            <span className="font-mono text-xs text-slate-500">
              Showing {filteredLessons.length} of {unlockedLessons.length}{" "}
              lessons
            </span>
          )}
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
              Select 1–4 A-Level science subjects and complete Mobile Money
              checkout to unlock recorded lessons and downloadable PDF notes.
            </p>
            <Link
              href="/checkout"
              className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[#0D9488] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-[#0F766E]"
            >
              Go to Mobile Money Checkout
            </Link>
          </div>
        ) : groupedLessons.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-600">
            No lessons match your current subject, class level ({classFilter}),
            or search filter.
          </div>
        ) : (
          <div className="space-y-5">
            {groupedLessons.map((group) => (
              <div
                key={group.unitName}
                className="overflow-hidden rounded-2xl border border-slate-200 bg-white"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-[#F8FAFC] px-4 py-3 sm:px-5">
                  <div className="flex items-center gap-2">
                    <Layers className="h-4 w-4 text-[#0D9488]" />
                    <span className="text-xs font-extrabold text-[#0F172A]">
                      {group.unitName}
                    </span>
                  </div>
                  <span className="font-mono text-[11px] font-semibold text-slate-600">
                    {group.completedCount} / {group.lessons.length} completed
                  </span>
                </div>

                <div className="divide-y divide-slate-100">
                  {group.lessons.map((lesson) => {
                    const subject = subjectById.get(lesson.subject_id);
                    const isCompleted = completedSet.has(lesson.id);
                    const isOpen = activeLessonId === lesson.id;
                    const quizCount = quizByLessonId.get(lesson.id)?.length ?? 0;
                    const qaCount = qaCountByLessonId.get(lesson.id) ?? 0;
                    const pdfLoading =
                      loadingMediaId === `${lesson.id}:pdf`;
                    const videoSizeLabel = formatMediaSizeLabel(
                      lesson.video_size_bytes
                    );
                    const pdfSizeLabel = formatMediaSizeLabel(
                      lesson.pdf_size_bytes
                    );

                    return (
                      <div
                        key={lesson.id}
                        className={`flex flex-col justify-between gap-4 p-4 sm:p-5 sm:flex-row sm:items-center ${
                          isOpen ? "bg-[#0D9488]/5" : ""
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded bg-[#0F172A] px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                              {subject?.name ?? "Subject"}
                            </span>
                            <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-bold text-slate-700">
                              {formatClassBadge(lesson.class_level)}
                            </span>
                            <span className="font-mono text-[11px] text-slate-500">
                              Topic #{lesson.topic_order}
                            </span>
                            {lesson.video_url && (
                              <span className="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-700">
                                {videoSizeLabel
                                  ? `Video • ${videoSizeLabel}`
                                  : "Video"}
                              </span>
                            )}
                            {lesson.pdf_url && (
                              <span className="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-700">
                                {pdfSizeLabel
                                  ? `PDF • ${pdfSizeLabel}`
                                  : "PDF"}
                              </span>
                            )}
                            {isCompleted && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2 py-0.5 font-mono text-[10px] font-bold text-[#0F766E]">
                                <CheckCircle2 className="h-3 w-3" />
                                DONE
                              </span>
                            )}
                            {quizCount > 0 && (
                              <span className="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-600">
                                {quizCount} MCQs
                              </span>
                            )}
                            {qaCount > 0 && (
                              <span className="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-600">
                                {qaCount} Q&amp;A
                              </span>
                            )}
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

                        <div className="flex shrink-0 flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={togglingProgressId === lesson.id}
                            onClick={() => handleToggleProgress(lesson.id)}
                            aria-label={`Mark ${lesson.title} as ${
                              isCompleted ? "incomplete" : "complete"
                            }`}
                            className={`inline-flex items-center gap-1 rounded-xl border px-3 py-2 text-xs font-semibold transition cursor-pointer ${
                              isCompleted
                                ? "border-teal-200 bg-teal-50 text-[#0F766E]"
                                : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                            }`}
                          >
                            <Check className="h-3.5 w-3.5" />
                            {isCompleted ? "Completed" : "Done"}
                          </button>

                          <button
                            type="button"
                            onClick={() => openLessonWorkspace(lesson, "overview")}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0D9488] px-3.5 py-2 text-xs font-bold text-white transition hover:bg-[#0F766E] cursor-pointer"
                          >
                            <PlayCircle className="h-3.5 w-3.5" />
                            {lesson.video_url
                              ? videoSizeLabel
                                ? `Watch (${videoSizeLabel})`
                                : "Watch Lesson"
                              : "Open Lesson"}
                          </button>

                          {lesson.pdf_url && (
                            <button
                              type="button"
                              disabled={pdfLoading}
                              onClick={() => openPdfNotes(lesson)}
                              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-[#F8FAFC] px-3.5 py-2 text-xs font-bold text-[#0F172A] transition hover:bg-slate-100 disabled:opacity-60 cursor-pointer"
                            >
                              {pdfLoading ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <FileText className="h-3.5 w-3.5" />
                              )}
                              {pdfSizeLabel
                                ? `PDF Notes (${pdfSizeLabel})`
                                : "PDF Notes"}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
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

        {receiptFeedback && (
          <div
            className={`flex items-start gap-2 rounded-xl border p-3 text-xs ${
              receiptFeedback.type === "error"
                ? "border-red-200 bg-red-50 text-red-800"
                : receiptFeedback.type === "success"
                  ? "border-teal-200 bg-teal-50 text-teal-900"
                  : "border-amber-200 bg-amber-50 text-amber-900"
            }`}
          >
            {receiptFeedback.type === "success" ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#0D9488]" />
            ) : (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            )}
            <span>{receiptFeedback.text}</span>
          </div>
        )}

        {transactions.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-6 text-xs text-slate-600">
            No Mobile Money transactions recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
            <table className="w-full min-w-[680px] text-left text-xs">
              <thead className="border-b border-slate-200 bg-[#F8FAFC] text-[11px] uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3">Reference</th>
                  <th className="px-4 py-3">Network &amp; Phone</th>
                  <th className="px-4 py-3">Subjects</th>
                  <th className="px-4 py-3">Amount</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {transactions.map((tx) => {
                  const names = tx.subject_ids
                    .map((id) => subjectById.get(id)?.name)
                    .filter(Boolean)
                    .join(", ");
                  const retryIds = tx.subject_ids.filter(
                    (id) => !subscribedSet.has(id)
                  );
                  const retryHref = `/checkout?subjects=${encodeURIComponent(
                    retryIds.join(",")
                  )}&phone=${encodeURIComponent(tx.phone_number)}`;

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
                      <td className="px-4 py-3 text-right">
                        {tx.status === "pending" ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={verifyingTxRef === tx.tx_ref}
                              onClick={() => handleVerifyPayment(tx.tx_ref)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#0F172A] transition hover:bg-slate-100 disabled:opacity-60 cursor-pointer"
                            >
                              {verifyingTxRef === tx.tx_ref ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <RefreshCw className="h-3 w-3 text-[#0D9488]" />
                              )}
                              Verify
                            </button>
                            {retryIds.length > 0 && (
                              <Link
                                href={retryHref}
                                className="inline-flex items-center gap-1 rounded-lg bg-[#0D9488] px-2.5 py-1 text-[11px] font-bold text-white transition hover:bg-[#0F766E]"
                              >
                                <RotateCcw className="h-3 w-3" />
                                Retry
                              </Link>
                            )}
                          </div>
                        ) : tx.status === "failed" && retryIds.length > 0 ? (
                          <Link
                            href={retryHref}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#0D9488] px-2.5 py-1 text-[11px] font-bold text-white transition hover:bg-[#0F766E]"
                          >
                            <RotateCcw className="h-3 w-3" />
                            Retry Payment
                          </Link>
                        ) : (
                          <span className="font-mono text-[11px] text-slate-400">
                            —
                          </span>
                        )}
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
