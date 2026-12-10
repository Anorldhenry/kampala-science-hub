"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CalendarPlus,
  CheckCircle2,
  FileUp,
  Loader2,
  Trash2,
  Users,
} from "lucide-react";
import type { Lesson, LiveSession, Subject } from "@/types/database";

interface EnrollmentStat {
  subjectId: string;
  count: number;
}

interface TeacherStudioClientProps {
  subjects: Subject[];
  lessons: Lesson[];
  liveSessions: LiveSession[];
  enrollmentStats: EnrollmentStat[];
}

export function TeacherStudioClient({
  subjects,
  lessons,
  liveSessions,
  enrollmentStats,
}: TeacherStudioClientProps) {
  const router = useRouter();

  const subjectById = useMemo(() => {
    const map = new Map<string, Subject>();
    subjects.forEach((s) => map.set(s.id, s));
    return map;
  }, [subjects]);

  const countBySubject = useMemo(() => {
    const map = new Map<string, number>();
    enrollmentStats.forEach((e) => map.set(e.subjectId, e.count));
    return map;
  }, [enrollmentStats]);

  // Lesson upload state
  const [lessonSubjectId, setLessonSubjectId] = useState(subjects[0]?.id ?? "");
  const [lessonTitle, setLessonTitle] = useState("");
  const [lessonDesc, setLessonDesc] = useState("");
  const [topicOrder, setTopicOrder] = useState(1);
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [videoExternalUrl, setVideoExternalUrl] = useState("");
  const [pdfExternalUrl, setPdfExternalUrl] = useState("");
  const [uploadingLesson, setUploadingLesson] = useState(false);
  const [lessonFeedback, setLessonFeedback] = useState<{
    type: "error" | "success";
    text: string;
  } | null>(null);

  // Live session scheduler state
  const [liveSubjectId, setLiveSubjectId] = useState(subjects[0]?.id ?? "");
  const [liveTitle, setLiveTitle] = useState("");
  const [meetingUrl, setMeetingUrl] = useState("");
  const [scheduledAt, setScheduledAt] = useState("");
  const [durationMinutes, setDurationMinutes] = useState(60);
  const [schedulingLive, setSchedulingLive] = useState(false);
  const [liveFeedback, setLiveFeedback] = useState<{
    type: "error" | "success";
    text: string;
  } | null>(null);

  async function uploadMediaFile(
    file: File,
    kind: "video" | "pdf",
    subjectId: string
  ): Promise<string> {
    const formData = new FormData();
    formData.append("file", file);
    formData.append("kind", kind);
    formData.append("subjectId", subjectId);

    const res = await fetch("/api/teacher/upload", {
      method: "POST",
      body: formData,
    });
    const data = (await res.json()) as { path?: string; error?: string };
    if (!res.ok || !data.path) {
      throw new Error(data.error || `${kind.toUpperCase()} upload failed.`);
    }
    return data.path;
  }

  async function handleLessonSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLessonFeedback(null);

    const subject = subjectById.get(lessonSubjectId);
    if (!subject) {
      setLessonFeedback({ type: "error", text: "Choose a valid subject." });
      return;
    }

    const trimmedVideoUrl = videoExternalUrl.trim();
    const trimmedPdfUrl = pdfExternalUrl.trim();

    if (!videoFile && !pdfFile && !trimmedVideoUrl && !trimmedPdfUrl) {
      setLessonFeedback({
        type: "error",
        text: "Upload a video/PDF file or paste an HTTPS lesson link.",
      });
      return;
    }

    setUploadingLesson(true);
    try {
      let videoPath: string | null = trimmedVideoUrl || null;
      let pdfPath: string | null = trimmedPdfUrl || null;

      if (videoFile) {
        videoPath = await uploadMediaFile(videoFile, "video", lessonSubjectId);
      }

      if (pdfFile) {
        pdfPath = await uploadMediaFile(pdfFile, "pdf", lessonSubjectId);
      }

      const res = await fetch("/api/teacher/lessons", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subjectId: lessonSubjectId,
          title: lessonTitle,
          description: lessonDesc,
          topicOrder: Number(topicOrder) || 1,
          videoPath,
          pdfPath,
        }),
      });

      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || "Failed to publish lesson.");
      }

      setLessonTitle("");
      setLessonDesc("");
      setTopicOrder((prev) => prev + 1);
      setVideoFile(null);
      setPdfFile(null);
      setVideoExternalUrl("");
      setPdfExternalUrl("");
      setLessonFeedback({
        type: "success",
        text: "Lesson saved to private storage and published.",
      });
      router.refresh();
    } catch (err) {
      setLessonFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Upload failed.",
      });
    } finally {
      setUploadingLesson(false);
    }
  }

  async function handleDeleteLesson(id: string) {
    await fetch(`/api/teacher/lessons?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    router.refresh();
  }

  async function handleScheduleLive(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLiveFeedback(null);
    setSchedulingLive(true);

    try {
      const res = await fetch("/api/teacher/live-sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subjectId: liveSubjectId,
          title: liveTitle,
          meetingUrl,
          scheduledAt,
          durationMinutes: Number(durationMinutes) || 60,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || "Could not schedule live class.");
      }

      setLiveTitle("");
      setMeetingUrl("");
      setScheduledAt("");
      setLiveFeedback({
        type: "success",
        text: "Live class scheduled for subscribed students.",
      });
      router.refresh();
    } catch (err) {
      setLiveFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Scheduling failed.",
      });
    } finally {
      setSchedulingLive(false);
    }
  }

  async function handleDeleteLive(id: string) {
    await fetch(`/api/teacher/live-sessions?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    router.refresh();
  }

  return (
    <div className="space-y-8">
      {/* Subject Enrollment Overview */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <Users className="h-4 w-4 text-[#0D9488]" />
          <h2 className="text-base font-bold text-[#0F172A]">
            Active Holiday Enrollment per Subject
          </h2>
        </div>

        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          {subjects.map((subject) => (
            <div
              key={subject.id}
              className="rounded-2xl border border-slate-200 bg-white p-4"
            >
              <div className="text-xs font-semibold text-slate-500">
                {subject.name}
              </div>
              <div className="mt-1 font-mono text-2xl font-extrabold text-[#0F172A]">
                {countBySubject.get(subject.id) ?? 0}
              </div>
              <div className="mt-0.5 text-[11px] text-[#0D9488]">
                Active subscribers
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Upload Portal + Live Session Scheduler */}
      <section className="grid grid-cols-1 gap-8 lg:grid-cols-2">
        {/* Upload Lesson */}
        <form
          onSubmit={handleLessonSubmit}
          className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4"
        >
          <div className="flex items-center gap-2">
            <FileUp className="h-4 w-4 text-[#0D9488]" />
            <h2 className="text-base font-bold text-[#0F172A]">
              Upload Lesson Video &amp; PDF Notes
            </h2>
          </div>

          {lessonFeedback && (
            <div
              className={`flex items-start gap-2 rounded-xl border p-3 text-xs ${
                lessonFeedback.type === "error"
                  ? "border-red-200 bg-red-50 text-red-800"
                  : "border-teal-200 bg-teal-50 text-teal-900"
              }`}
            >
              {lessonFeedback.type === "error" ? (
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#E40000]" />
              ) : (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#0D9488]" />
              )}
              <span>{lessonFeedback.text}</span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Subject
              </label>
              <select
                value={lessonSubjectId}
                onChange={(e) => setLessonSubjectId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-[#F8FAFC] px-3 py-2 text-sm text-[#0F172A] focus:border-[#0D9488] focus:outline-none"
              >
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Topic Order
              </label>
              <input
                type="number"
                min={1}
                value={topicOrder}
                onChange={(e) => setTopicOrder(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-300 bg-[#F8FAFC] px-3 py-2 font-mono text-sm text-[#0F172A] focus:border-[#0D9488] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              Lesson Title
            </label>
            <input
              type="text"
              required
              value={lessonTitle}
              onChange={(e) => setLessonTitle(e.target.value)}
              placeholder="e.g. Kinematics & Projectile Motion"
              className="w-full rounded-xl border border-slate-300 bg-[#F8FAFC] px-3 py-2 text-sm text-[#0F172A] focus:border-[#0D9488] focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              Summary / Syllabus Objectives
            </label>
            <textarea
              rows={2}
              value={lessonDesc}
              onChange={(e) => setLessonDesc(e.target.value)}
              placeholder="Brief overview for students..."
              className="w-full rounded-xl border border-slate-300 bg-[#F8FAFC] px-3 py-2 text-sm text-[#0F172A] focus:border-[#0D9488] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Video File (MP4 / WebM)
              </label>
              <input
                type="file"
                accept="video/mp4,video/webm,video/quicktime"
                onChange={(e) => setVideoFile(e.target.files?.[0] ?? null)}
                className="w-full text-xs text-slate-600 file:mr-2 file:rounded-lg file:border-0 file:bg-[#0F172A] file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Study Notes (PDF)
              </label>
              <input
                type="file"
                accept="application/pdf"
                onChange={(e) => setPdfFile(e.target.files?.[0] ?? null)}
                className="w-full text-xs text-slate-600 file:mr-2 file:rounded-lg file:border-0 file:bg-[#0D9488] file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Or Video HTTPS Link
              </label>
              <input
                type="url"
                value={videoExternalUrl}
                onChange={(e) => setVideoExternalUrl(e.target.value)}
                placeholder="https://..."
                className="w-full rounded-xl border border-slate-300 bg-[#F8FAFC] px-3 py-2 font-mono text-xs text-[#0F172A] focus:border-[#0D9488] focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Or PDF HTTPS Link
              </label>
              <input
                type="url"
                value={pdfExternalUrl}
                onChange={(e) => setPdfExternalUrl(e.target.value)}
                placeholder="https://..."
                className="w-full rounded-xl border border-slate-300 bg-[#F8FAFC] px-3 py-2 font-mono text-xs text-[#0F172A] focus:border-[#0D9488] focus:outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={uploadingLesson}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0D9488] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-[#0F766E] disabled:opacity-60 cursor-pointer"
          >
            {uploadingLesson && <Loader2 className="h-4 w-4 animate-spin" />}
            Upload &amp; Publish Lesson
          </button>
        </form>

        {/* Live Session Scheduler */}
        <form
          onSubmit={handleScheduleLive}
          className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4"
        >
          <div className="flex items-center gap-2">
            <CalendarPlus className="h-4 w-4 text-[#0D9488]" />
            <h2 className="text-base font-bold text-[#0F172A]">
              Schedule Live Revision Class
            </h2>
          </div>

          {liveFeedback && (
            <div
              className={`flex items-start gap-2 rounded-xl border p-3 text-xs ${
                liveFeedback.type === "error"
                  ? "border-red-200 bg-red-50 text-red-800"
                  : "border-teal-200 bg-teal-50 text-teal-900"
              }`}
            >
              {liveFeedback.type === "error" ? (
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#E40000]" />
              ) : (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#0D9488]" />
              )}
              <span>{liveFeedback.text}</span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Subject
              </label>
              <select
                value={liveSubjectId}
                onChange={(e) => setLiveSubjectId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-[#F8FAFC] px-3 py-2 text-sm text-[#0F172A] focus:border-[#0D9488] focus:outline-none"
              >
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Duration (Minutes)
              </label>
              <input
                type="number"
                min={15}
                max={360}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-300 bg-[#F8FAFC] px-3 py-2 font-mono text-sm text-[#0F172A] focus:border-[#0D9488] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              Session Title
            </label>
            <input
              type="text"
              required
              value={liveTitle}
              onChange={(e) => setLiveTitle(e.target.value)}
              placeholder="e.g. UNEB Paper 1 Volumetric Analysis Q&A"
              className="w-full rounded-xl border border-slate-300 bg-[#F8FAFC] px-3 py-2 text-sm text-[#0F172A] focus:border-[#0D9488] focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              Meeting Link (HTTPS)
            </label>
            <input
              type="url"
              required
              value={meetingUrl}
              onChange={(e) => setMeetingUrl(e.target.value)}
              placeholder="https://meet.google.com/..."
              className="w-full rounded-xl border border-slate-300 bg-[#F8FAFC] px-3 py-2 font-mono text-sm text-[#0F172A] focus:border-[#0D9488] focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              Date &amp; Time
            </label>
            <input
              type="datetime-local"
              required
              value={scheduledAt}
              onChange={(e) => setScheduledAt(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-[#F8FAFC] px-3 py-2 font-mono text-sm text-[#0F172A] focus:border-[#0D9488] focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={schedulingLive}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0F172A] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
          >
            {schedulingLive && <Loader2 className="h-4 w-4 animate-spin" />}
            Publish Live Class Schedule
          </button>
        </form>
      </section>

      {/* Published Lessons & Live Sessions Lists */}
      <section className="grid grid-cols-1 gap-8 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-6">
          <h3 className="text-sm font-bold text-[#0F172A]">
            Published Lessons ({lessons.length})
          </h3>
          <div className="mt-3 divide-y divide-slate-100">
            {lessons.length === 0 ? (
              <p className="py-4 text-xs text-slate-500">
                No lessons uploaded yet.
              </p>
            ) : (
              lessons.map((l) => (
                <div
                  key={l.id}
                  className="flex items-center justify-between gap-3 py-3 text-xs"
                >
                  <div>
                    <span className="font-mono font-semibold text-[#0D9488]">
                      {subjectById.get(l.subject_id)?.name ?? "Subject"} #
                      {l.topic_order}
                    </span>
                    <div className="font-bold text-[#0F172A]">{l.title}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteLesson(l.id)}
                    className="rounded-lg p-1.5 text-slate-400 transition hover:bg-red-50 hover:text-[#E40000] cursor-pointer"
                    aria-label={`Delete ${l.title}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6">
          <h3 className="text-sm font-bold text-[#0F172A]">
            Scheduled Live Sessions ({liveSessions.length})
          </h3>
          <div className="mt-3 divide-y divide-slate-100">
            {liveSessions.length === 0 ? (
              <p className="py-4 text-xs text-slate-500">
                No live classes scheduled yet.
              </p>
            ) : (
              liveSessions.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between gap-3 py-3 text-xs"
                >
                  <div>
                    <span className="font-mono font-semibold text-[#0D9488]">
                      {subjectById.get(s.subject_id)?.name ?? "Subject"} •{" "}
                      {new Date(s.scheduled_at).toLocaleString("en-UG")}
                    </span>
                    <div className="font-bold text-[#0F172A]">{s.title}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteLive(s.id)}
                    className="rounded-lg p-1.5 text-slate-400 transition hover:bg-red-50 hover:text-[#E40000] cursor-pointer"
                    aria-label={`Delete ${s.title}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
