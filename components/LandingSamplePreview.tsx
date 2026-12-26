"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Atom,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Dna,
  FileText,
  FlaskConical,
  HelpCircle,
  Loader2,
  Play,
  Sigma,
  Sparkles,
  XCircle,
} from "lucide-react";
import { useClientSession } from "@/lib/client-session";
import { SUBJECT_PRESENTATION } from "@/lib/subjects";
import { formatMediaSizeLabel } from "@/lib/upload-client";
import type { PublicFreePreview, Subject, SubjectSlug } from "@/types/database";

interface LandingSamplePreviewProps {
  subjects: Subject[];
  freePreviews: PublicFreePreview[];
}

const SUBJECT_ICON_MAP: Record<SubjectSlug, typeof Sigma> = {
  mathematics: Sigma,
  biology: Dna,
  chemistry: FlaskConical,
  physics: Atom,
};

export function LandingSamplePreview({
  subjects,
  freePreviews,
}: LandingSamplePreviewProps) {
  const session = useClientSession();
  const [selectedSlug, setSelectedSlug] = useState<SubjectSlug>(
    subjects[0]?.slug ?? "mathematics"
  );
  const [activeVideoUrl, setActiveVideoUrl] = useState<string | null>(null);
  const [activeVideoLessonId, setActiveVideoLessonId] = useState<string | null>(
    null
  );
  const [loadingVideo, setLoadingVideo] = useState(false);
  const [videoError, setVideoError] = useState<string | null>(null);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);

  const selectedSubject = useMemo(
    () => subjects.find((s) => s.slug === selectedSlug) ?? subjects[0],
    [subjects, selectedSlug]
  );

  const presentation = SUBJECT_PRESENTATION[selectedSlug];
  const blueprint = presentation.sampleBlueprint;

  const subjectPreviews = useMemo(() => {
    if (!selectedSubject) return [];
    return freePreviews.filter((p) => p.subject_id === selectedSubject.id);
  }, [freePreviews, selectedSubject]);

  const featuredPreview = subjectPreviews[0] ?? null;

  function handleSelectSubject(slug: SubjectSlug) {
    setSelectedSlug(slug);
    setSelectedOption(null);
    setActiveVideoUrl(null);
    setActiveVideoLessonId(null);
    setVideoError(null);
  }

  async function handleWatchSampleVideo(lessonId: string) {
    if (activeVideoLessonId === lessonId && activeVideoUrl) {
      setActiveVideoUrl(null);
      setActiveVideoLessonId(null);
      return;
    }

    setLoadingVideo(true);
    setVideoError(null);
    try {
      const res = await fetch(
        `/api/media/preview?lessonId=${encodeURIComponent(
          lessonId
        )}&kind=video&format=json`
      );
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        setVideoError(data.error ?? "Unable to load sample preview video.");
        return;
      }
      setActiveVideoLessonId(lessonId);
      setActiveVideoUrl(data.url);
    } catch {
      setVideoError("Network error while loading sample video preview.");
    } finally {
      setLoadingVideo(false);
    }
  }

  const SubjectIcon = SUBJECT_ICON_MAP[selectedSlug] ?? BookOpen;

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
      <div className="flex flex-col gap-4 border-b border-slate-100 pb-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-50 px-3 py-1 font-mono text-[11px] font-bold uppercase tracking-wider text-[#0F766E]">
            <Sparkles className="h-3.5 w-3.5" />
            Free A-Level (S.5–S.6) Sample Preview
          </span>
          <h2 className="mt-2.5 text-2xl font-extrabold tracking-tight text-[#0F172A] sm:text-3xl">
            Try a Real UNEB A-Level Lesson Before You Enroll
          </h2>
          <p className="mt-1.5 max-w-2xl text-sm text-slate-600">
            Inspect the depth of our S.5–S.6 teaching notes, worked UACE exam
            walkthroughs, teacher sample recordings, and quick self-check MCQs.
          </p>
        </div>

        <div
          className="flex flex-wrap gap-2"
          role="tablist"
          aria-label="Choose A-Level subject sample"
        >
          {subjects.map((subject) => {
            const Icon = SUBJECT_ICON_MAP[subject.slug] ?? BookOpen;
            const active = subject.slug === selectedSlug;
            return (
              <button
                key={subject.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => handleSelectSubject(subject.slug)}
                className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-bold transition cursor-pointer ${
                  active
                    ? "border-[#0D9488] bg-[#0F172A] text-white shadow-sm"
                    : "border-slate-200 bg-[#F8FAFC] text-slate-700 hover:border-slate-300 hover:bg-white"
                }`}
              >
                <Icon
                  className={`h-3.5 w-3.5 ${
                    active ? "text-[#0D9488]" : "text-slate-500"
                  }`}
                />
                {subject.name}
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-12">
        {/* Left: Teacher Free Sample Media (when published) + Worked Blueprint */}
        <div className="space-y-4 lg:col-span-7">
          {featuredPreview ? (
            <div className="rounded-xl border border-teal-200 bg-teal-50/40 p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-[#0D9488] px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-white">
                      Teacher Sample Video &amp; Notes
                    </span>
                    <span className="rounded bg-white px-2 py-0.5 font-mono text-[10px] font-bold text-[#0F172A] ring-1 ring-slate-200">
                      {featuredPreview.class_level || "A-Level"}
                    </span>
                    {featuredPreview.unit_name && (
                      <span className="font-mono text-[11px] font-semibold text-[#0F766E]">
                        {featuredPreview.unit_name}
                      </span>
                    )}
                  </div>
                  <h3 className="mt-2 text-base font-bold text-[#0F172A]">
                    {featuredPreview.title}
                  </h3>
                  <p className="mt-1 text-xs text-slate-600">
                    {featuredPreview.description}
                  </p>
                  {featuredPreview.teacher_name && (
                    <p className="mt-1.5 font-mono text-[11px] text-slate-500">
                      Facilitator: {featuredPreview.teacher_name}
                    </p>
                  )}
                </div>
              </div>

              <div className="mt-4 flex flex-wrap gap-2.5">
                {featuredPreview.has_video && (
                  <button
                    type="button"
                    disabled={loadingVideo}
                    onClick={() => handleWatchSampleVideo(featuredPreview.id)}
                    className="inline-flex items-center gap-2 rounded-xl bg-[#0F172A] px-4 py-2 text-xs font-bold text-white transition hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
                  >
                    {loadingVideo ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[#0D9488]" />
                    ) : (
                      <Play className="h-3.5 w-3.5 text-[#0D9488]" />
                    )}
                    {activeVideoLessonId === featuredPreview.id &&
                    activeVideoUrl
                      ? "Hide Sample Video"
                      : formatMediaSizeLabel(featuredPreview.video_size_bytes)
                        ? `Watch Sample Video (${formatMediaSizeLabel(
                            featuredPreview.video_size_bytes
                          )})`
                        : "Watch Sample Video"}
                  </button>
                )}

                {featuredPreview.has_pdf && (
                  <a
                    href={`/api/media/preview?lessonId=${encodeURIComponent(
                      featuredPreview.id
                    )}&kind=pdf`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-[#0F172A] transition hover:bg-slate-50"
                  >
                    <FileText className="h-3.5 w-3.5 text-[#0D9488]" />
                    {formatMediaSizeLabel(featuredPreview.pdf_size_bytes)
                      ? `Open Sample PDF (${formatMediaSizeLabel(
                          featuredPreview.pdf_size_bytes
                        )})`
                      : "Open Sample PDF Notes"}
                  </a>
                )}
              </div>

              {videoError && (
                <p className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {videoError}
                </p>
              )}

              {activeVideoLessonId === featuredPreview.id && activeVideoUrl && (
                <div className="mt-4 overflow-hidden rounded-xl border border-slate-200 bg-black">
                  <video
                    src={activeVideoUrl}
                    controls
                    preload="metadata"
                    controlsList="nodownload"
                    className="aspect-video w-full"
                  />
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-slate-300 bg-[#F8FAFC] p-4 text-xs text-slate-600">
              <div className="flex items-center gap-2 font-semibold text-[#0F172A]">
                <SubjectIcon className="h-4 w-4 text-[#0D9488]" />
                <span>
                  Worked UACE Sample Walkthrough — {selectedSubject?.name}
                </span>
              </div>
              <p className="mt-1">
                Review the step-by-step A-Level worked solution and try the live
                self-check quiz on the right. Full HD video lessons and downloadable
                PDF packets unlock immediately on enrollment.
              </p>
            </div>
          )}

          {/* Worked A-Level Concept Blueprint */}
          <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#0D9488]">
                {blueprint.unitName} • {blueprint.classLevel}
              </span>
              <span className="rounded-full bg-white px-2.5 py-0.5 font-mono text-[10px] font-bold text-slate-700 ring-1 ring-slate-200">
                UACE Sample Lesson
              </span>
            </div>

            <h3 className="mt-2 text-base font-extrabold text-[#0F172A]">
              {blueprint.lessonTitle}
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              {blueprint.summary}
            </p>

            <p className="mt-4 font-mono text-[11px] font-bold text-[#0F172A]">
              {blueprint.workedExampleTitle}
            </p>

            <ol className="mt-2.5 space-y-2.5">
              {blueprint.workedSteps.map((step) => (
                <li
                  key={step}
                  className="flex items-start gap-2.5 rounded-lg border border-slate-200/80 bg-white p-3 text-xs text-slate-700"
                >
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#0D9488]" />
                  <span className="leading-relaxed">{step}</span>
                </li>
              ))}
            </ol>
          </div>
        </div>

        {/* Right: Interactive Sample UNEB MCQ */}
        <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 sm:p-5 lg:col-span-5">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-wider text-[#0D9488]">
                <ClipboardCheck className="h-3.5 w-3.5" />
                Sample Self-Check MCQ
              </span>
              <span className="rounded bg-white px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-600 ring-1 ring-slate-200">
                Instant Feedback
              </span>
            </div>

            <p className="mt-3 text-sm font-bold leading-snug text-[#0F172A]">
              {blueprint.sampleMcq.question}
            </p>

            <div className="mt-4 space-y-2">
              {blueprint.sampleMcq.options.map((option, idx) => {
                const answered = selectedOption !== null;
                const isSelected = selectedOption === idx;
                const isCorrect = idx === blueprint.sampleMcq.correctIndex;

                let optionStyle =
                  "border-slate-200 bg-white text-[#0F172A] hover:border-[#0D9488]";
                if (answered) {
                  if (isCorrect) {
                    optionStyle =
                      "border-teal-400 bg-teal-50 text-[#0F172A] ring-1 ring-teal-300";
                  } else if (isSelected && !isCorrect) {
                    optionStyle =
                      "border-red-300 bg-red-50 text-red-900 ring-1 ring-red-200";
                  } else {
                    optionStyle = "border-slate-200 bg-white/70 text-slate-500";
                  }
                }

                return (
                  <button
                    key={option}
                    type="button"
                    onClick={() => setSelectedOption(idx)}
                    className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left text-xs font-semibold transition cursor-pointer ${optionStyle}`}
                  >
                    <span className="flex items-center gap-2.5">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-slate-100 font-mono text-[11px] font-bold text-[#0F172A]">
                        {String.fromCharCode(65 + idx)}
                      </span>
                      <span>{option}</span>
                    </span>
                    {answered && isCorrect && (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-[#0D9488]" />
                    )}
                    {answered && isSelected && !isCorrect && (
                      <XCircle className="h-4 w-4 shrink-0 text-[#E40000]" />
                    )}
                  </button>
                );
              })}
            </div>

            {selectedOption !== null ? (
              <div
                className={`mt-4 rounded-xl border p-3.5 text-xs ${
                  selectedOption === blueprint.sampleMcq.correctIndex
                    ? "border-teal-200 bg-teal-50 text-teal-950"
                    : "border-amber-200 bg-amber-50 text-amber-950"
                }`}
              >
                <p className="font-bold">
                  {selectedOption === blueprint.sampleMcq.correctIndex
                    ? "Correct! UNEB Marking Guide Note:"
                    : "Not quite — review the UNEB Marking Guide Note:"}
                </p>
                <p className="mt-1 leading-relaxed">
                  {blueprint.sampleMcq.explanation}
                </p>
              </div>
            ) : (
              <p className="mt-4 flex items-center gap-1.5 text-xs text-slate-500">
                <HelpCircle className="h-3.5 w-3.5 shrink-0 text-[#0D9488]" />
                Select option A–D above to check your answer immediately.
              </p>
            )}
          </div>

          <div className="mt-6 border-t border-slate-200 pt-4">
            <Link
              href={
                session.authenticated
                  ? selectedSubject
                    ? `/checkout?subjects=${encodeURIComponent(selectedSubject.id)}`
                    : "/checkout"
                  : selectedSubject
                    ? `/signup?subjects=${encodeURIComponent(selectedSubject.id)}`
                    : "/signup"
              }
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0D9488] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-[#0F766E]"
            >
              {session.authenticated
                ? `Checkout ${selectedSubject?.name ?? "A-Level"} Pack`
                : `Unlock Full ${selectedSubject?.name ?? "A-Level"} Holiday Pack`}
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
