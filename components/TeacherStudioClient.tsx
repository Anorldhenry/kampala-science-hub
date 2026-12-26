"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CalendarPlus,
  ClipboardCheck,
  Eye,
  EyeOff,
  FileUp,
  HelpCircle,
  Loader2,
  Pencil,
  Send,
  Trash2,
  Users,
  X,
} from "lucide-react";
import {
  PortalToastContainer,
  usePortalToasts,
} from "@/components/PortalToast";
import { findOverlappingLiveSession, type ScheduledWindow } from "@/lib/schedule";
import { A_LEVEL_CLASS_LEVELS, UNIT_NAME_SUGGESTIONS } from "@/lib/subjects";
import {
  formatBytesCompact,
  formatEtaSeconds,
  formatMediaSizeLabel,
  formatUploadSpeed,
  UploadCancelledError,
  uploadMediaWithProgress,
  type UploadedMediaResult,
  type UploadProgressSnapshot,
} from "@/lib/upload-client";
import type {
  ClassLevel,
  Lesson,
  LessonQuestion,
  LiveSession,
  Subject,
  TeacherQuizQuestion,
} from "@/types/database";

interface EnrollmentStat {
  subjectId: string;
  count: number;
}

interface OccupiedSlot extends ScheduledWindow {
  subject_id: string;
}

interface TeacherInboxQuestion extends LessonQuestion {
  lesson_title: string;
  subject_id: string;
}

interface TeacherStudioClientProps {
  subjects: Subject[];
  lessons: Lesson[];
  liveSessions: LiveSession[];
  occupiedLiveSlots?: OccupiedSlot[];
  enrollmentStats: EnrollmentStat[];
  initialQuizQuestions?: TeacherQuizQuestion[];
  initialStudentQuestions?: TeacherInboxQuestion[];
}

function toDateTimeLocalValue(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(
    dt.getDate()
  )}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
}

function UploadProgressBanner({
  progress,
  onCancel,
}: {
  progress: UploadProgressSnapshot;
  onCancel: () => void;
}) {
  const eta = formatEtaSeconds(progress.etaSeconds);
  return (
    <div className="rounded-xl border border-teal-200 bg-teal-50/70 p-3 text-xs space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0 truncate font-semibold text-[#0F172A]">
          <span className="mr-1.5 rounded bg-[#0F172A] px-1.5 py-0.5 font-mono text-[10px] uppercase text-white">
            {progress.kind}
          </span>
          {progress.fileName}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span className="font-mono font-bold text-[#0F766E]">
            {progress.percent}%
          </span>
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex items-center gap-0.5 rounded-md border border-red-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-[#E40000] hover:bg-red-50 cursor-pointer"
          >
            <X className="h-3 w-3" />
            Cancel
          </button>
        </div>
      </div>

      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
        <div
          className="h-full rounded-full bg-[#0D9488] transition-[width] duration-150"
          style={{ width: `${progress.percent}%` }}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-slate-600">
        <span>
          {formatBytesCompact(progress.loadedBytes)} /{" "}
          {formatBytesCompact(progress.totalBytes)}
        </span>
        <span>
          {formatUploadSpeed(progress.bytesPerSecond)}
          {eta ? ` • ${eta}` : ""}
        </span>
      </div>
    </div>
  );
}

export function TeacherStudioClient({
  subjects,
  lessons,
  liveSessions,
  occupiedLiveSlots,
  enrollmentStats,
  initialQuizQuestions = [],
  initialStudentQuestions = [],
}: TeacherStudioClientProps) {
  const router = useRouter();
  const { toasts, pushToast, dismissToast } = usePortalToasts();

  function setLessonFeedback(
    next: { type: "error" | "success"; text: string } | null
  ) {
    if (next) pushToast(next.type, next.text);
  }
  function setQuizFeedback(
    next: { type: "error" | "success"; text: string } | null
  ) {
    if (next) pushToast(next.type, next.text);
  }
  function setQaFeedback(
    next: { type: "error" | "success"; text: string } | null
  ) {
    if (next) pushToast(next.type, next.text);
  }
  function setLiveFeedback(
    next: { type: "error" | "success"; text: string } | null
  ) {
    if (next) pushToast(next.type, next.text);
  }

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

  const allSlots = useMemo(
    () => occupiedLiveSlots ?? liveSessions,
    [occupiedLiveSlots, liveSessions]
  );

  // Lesson upload state
  const [lessonSubjectId, setLessonSubjectId] = useState(subjects[0]?.id ?? "");
  const [lessonTitle, setLessonTitle] = useState("");
  const [lessonDesc, setLessonDesc] = useState("");
  const [lessonClassLevel, setLessonClassLevel] =
    useState<ClassLevel>("A-Level");
  const [lessonUnitName, setLessonUnitName] = useState("");
  const [lessonFreePreview, setLessonFreePreview] = useState(false);
  const [lessonIsPublished, setLessonIsPublished] = useState(true);
  const [topicOrder, setTopicOrder] = useState(1);
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [videoExternalUrl, setVideoExternalUrl] = useState("");
  const [pdfExternalUrl, setPdfExternalUrl] = useState("");
  const [uploadingLesson, setUploadingLesson] = useState(false);
  const [uploadProgress, setUploadProgress] =
    useState<UploadProgressSnapshot | null>(null);
  const activeUploadAbortRef = useRef<(() => void) | null>(null);

  // Lesson list filters & quick publish toggle
  const [lessonSubjectFilter, setLessonSubjectFilter] = useState<string>("all");
  const [lessonStatusFilter, setLessonStatusFilter] = useState<
    "all" | "published" | "draft"
  >("all");
  const [togglingPublishId, setTogglingPublishId] = useState<string | null>(
    null
  );

  // Lesson edit & delete state
  const [editingLessonId, setEditingLessonId] = useState<string | null>(null);
  const [editLessonSubjectId, setEditLessonSubjectId] = useState("");
  const [editLessonTitle, setEditLessonTitle] = useState("");
  const [editLessonDesc, setEditLessonDesc] = useState("");
  const [editLessonClassLevel, setEditLessonClassLevel] =
    useState<ClassLevel>("A-Level");
  const [editLessonUnitName, setEditLessonUnitName] = useState("");
  const [editLessonFreePreview, setEditLessonFreePreview] = useState(false);
  const [editTopicOrder, setEditTopicOrder] = useState(1);
  const [editIsPublished, setEditIsPublished] = useState(true);
  const [editExistingVideoUrl, setEditExistingVideoUrl] = useState<string | null>(null);
  const [editExistingPdfUrl, setEditExistingPdfUrl] = useState<string | null>(null);
  const [editClearVideo, setEditClearVideo] = useState(false);
  const [editClearPdf, setEditClearPdf] = useState(false);
  const [editVideoFile, setEditVideoFile] = useState<File | null>(null);
  const [editPdfFile, setEditPdfFile] = useState<File | null>(null);
  const [editVideoExternalUrl, setEditVideoExternalUrl] = useState("");
  const [editPdfExternalUrl, setEditPdfExternalUrl] = useState("");
  const [savingLessonEdit, setSavingLessonEdit] = useState(false);
  const [confirmDeleteLessonId, setConfirmDeleteLessonId] = useState<string | null>(null);
  const [deletingLessonId, setDeletingLessonId] = useState<string | null>(null);

  // Quiz builder state per lesson
  const [quizList, setQuizList] = useState<TeacherQuizQuestion[]>(
    initialQuizQuestions
  );
  const [managingQuizLessonId, setManagingQuizLessonId] = useState<string | null>(
    null
  );
  const [quizQuestionText, setQuizQuestionText] = useState("");
  const [quizOptA, setQuizOptA] = useState("");
  const [quizOptB, setQuizOptB] = useState("");
  const [quizOptC, setQuizOptC] = useState("");
  const [quizOptD, setQuizOptD] = useState("");
  const [quizCorrectIdx, setQuizCorrectIdx] = useState(0);
  const [quizExplanation, setQuizExplanation] = useState("");
  const [savingQuiz, setSavingQuiz] = useState(false);

  // Student Lesson Q&A inbox state
  const [inboxQuestions, setInboxQuestions] = useState<TeacherInboxQuestion[]>(
    initialStudentQuestions
  );
  const [answerDrafts, setAnswerDrafts] = useState<Record<string, string>>({});
  const [answeringId, setAnsweringId] = useState<string | null>(null);

  // Live session scheduler state
  const [liveSubjectId, setLiveSubjectId] = useState(subjects[0]?.id ?? "");
  const [liveTitle, setLiveTitle] = useState("");
  const [liveClassLevel, setLiveClassLevel] = useState<ClassLevel>("A-Level");
  const [meetingUrl, setMeetingUrl] = useState("");
  const [scheduledAt, setScheduledAt] = useState("");
  const [durationMinutes, setDurationMinutes] = useState(60);
  const [schedulingLive, setSchedulingLive] = useState(false);

  // Live session edit & delete state
  const [editingLiveId, setEditingLiveId] = useState<string | null>(null);
  const [editLiveSubjectId, setEditLiveSubjectId] = useState("");
  const [editLiveTitle, setEditLiveTitle] = useState("");
  const [editLiveClassLevel, setEditLiveClassLevel] =
    useState<ClassLevel>("A-Level");
  const [editMeetingUrl, setEditMeetingUrl] = useState("");
  const [editScheduledAt, setEditScheduledAt] = useState("");
  const [editDurationMinutes, setEditDurationMinutes] = useState(60);
  const [savingLiveEdit, setSavingLiveEdit] = useState(false);
  const [confirmDeleteLiveId, setConfirmDeleteLiveId] = useState<string | null>(null);
  const [deletingLiveId, setDeletingLiveId] = useState<string | null>(null);

  const quizCountByLesson = useMemo(() => {
    const map = new Map<string, number>();
    quizList.forEach((q) => map.set(q.lesson_id, (map.get(q.lesson_id) ?? 0) + 1));
    return map;
  }, [quizList]);

  const unansweredCount = useMemo(
    () => inboxQuestions.filter((q) => !q.answer_text).length,
    [inboxQuestions]
  );

  const lessonCountBySubject = useMemo(() => {
    const map = new Map<string, number>();
    lessons.forEach((l) => map.set(l.subject_id, (map.get(l.subject_id) ?? 0) + 1));
    return map;
  }, [lessons]);

  const draftLessonCount = useMemo(
    () => lessons.filter((l) => !l.is_published).length,
    [lessons]
  );

  const publishedLessonCount = lessons.length - draftLessonCount;

  const filteredLessons = useMemo(
    () =>
      lessons.filter((l) => {
        if (lessonSubjectFilter !== "all" && l.subject_id !== lessonSubjectFilter) {
          return false;
        }
        if (lessonStatusFilter === "published" && !l.is_published) {
          return false;
        }
        if (lessonStatusFilter === "draft" && l.is_published) {
          return false;
        }
        return true;
      }),
    [lessons, lessonSubjectFilter, lessonStatusFilter]
  );

  const overlappingSession = useMemo(() => {
    if (!scheduledAt) return null;
    const startMs = new Date(scheduledAt).getTime();
    if (!Number.isFinite(startMs)) return null;
    return findOverlappingLiveSession(
      allSlots,
      startMs,
      Number(durationMinutes) || 60
    );
  }, [allSlots, scheduledAt, durationMinutes]);

  const editOverlappingSession = useMemo(() => {
    if (!editingLiveId || !editScheduledAt) return null;
    const startMs = new Date(editScheduledAt).getTime();
    if (!Number.isFinite(startMs)) return null;
    return findOverlappingLiveSession(
      allSlots,
      startMs,
      Number(editDurationMinutes) || 60,
      editingLiveId
    );
  }, [allSlots, editingLiveId, editScheduledAt, editDurationMinutes]);

  async function uploadMediaFile(
    file: File,
    kind: "video" | "pdf",
    subjectId: string
  ): Promise<UploadedMediaResult> {
    try {
      return await uploadMediaWithProgress({
        file,
        kind,
        subjectId,
        onProgress: (snapshot) => setUploadProgress(snapshot),
        onRegisterAbort: (abortFn) => {
          activeUploadAbortRef.current = abortFn;
        },
      });
    } finally {
      activeUploadAbortRef.current = null;
    }
  }

  function startEditLesson(lesson: Lesson) {
    setConfirmDeleteLessonId(null);
    setManagingQuizLessonId(null);
    setLessonFeedback(null);
    setEditingLessonId(lesson.id);
    setEditLessonSubjectId(lesson.subject_id);
    setEditLessonTitle(lesson.title);
    setEditLessonDesc(lesson.description);
    setEditLessonClassLevel(lesson.class_level ?? "A-Level");
    setEditLessonUnitName(lesson.unit_name ?? "");
    setEditLessonFreePreview(Boolean(lesson.is_free_preview));
    setEditTopicOrder(lesson.topic_order);
    setEditIsPublished(lesson.is_published);
    setEditExistingVideoUrl(lesson.video_url);
    setEditExistingPdfUrl(lesson.pdf_url);
    setEditClearVideo(false);
    setEditClearPdf(false);
    setEditVideoFile(null);
    setEditPdfFile(null);
    setEditVideoExternalUrl(
      lesson.video_url?.startsWith("https://") ? lesson.video_url : ""
    );
    setEditPdfExternalUrl(
      lesson.pdf_url?.startsWith("https://") ? lesson.pdf_url : ""
    );
  }

  async function handleAddQuizQuestion(
    e: React.FormEvent<HTMLFormElement>,
    lessonId: string
  ) {
    e.preventDefault();
    setQuizFeedback(null);
    setSavingQuiz(true);
    try {
      const existingCount = quizCountByLesson.get(lessonId) ?? 0;
      const res = await fetch("/api/teacher/quizzes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lessonId,
          question: quizQuestionText,
          options: [quizOptA, quizOptB, quizOptC, quizOptD],
          correctOptionIndex: quizCorrectIdx,
          explanation: quizExplanation,
          questionOrder: existingCount + 1,
        }),
      });
      const data = (await res.json()) as {
        quizQuestion?: TeacherQuizQuestion;
        error?: string;
      };
      if (!res.ok || !data.quizQuestion) {
        throw new Error(data.error || "Failed to add quiz question.");
      }

      const added: TeacherQuizQuestion = {
        ...data.quizQuestion,
        options: Array.isArray(data.quizQuestion.options)
          ? data.quizQuestion.options
          : [quizOptA, quizOptB, quizOptC, quizOptD],
      };
      setQuizList((prev) => [...prev, added]);
      setQuizQuestionText("");
      setQuizOptA("");
      setQuizOptB("");
      setQuizOptC("");
      setQuizOptD("");
      setQuizCorrectIdx(0);
      setQuizExplanation("");
      setQuizFeedback({ type: "success", text: "Added MCQ to lesson." });
    } catch (err) {
      setQuizFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to save MCQ.",
      });
    } finally {
      setSavingQuiz(false);
    }
  }

  async function handleDeleteQuizQuestion(quizId: string) {
    setQuizFeedback(null);
    try {
      const res = await fetch(
        `/api/teacher/quizzes?id=${encodeURIComponent(quizId)}`,
        { method: "DELETE" }
      );
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || "Failed to delete MCQ.");
      }
      setQuizList((prev) => prev.filter((q) => q.id !== quizId));
    } catch (err) {
      setQuizFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Delete failed.",
      });
    }
  }

  async function handleAnswerStudentQuestion(questionId: string) {
    const draft = (answerDrafts[questionId] ?? "").trim();
    if (draft.length < 2) {
      setQaFeedback({
        type: "error",
        text: "Enter at least 2 characters for your reply.",
      });
      return;
    }
    setQaFeedback(null);
    setAnsweringId(questionId);
    try {
      const res = await fetch("/api/teacher/questions", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ questionId, answerText: draft }),
      });
      const data = (await res.json()) as {
        question?: { answer_text: string; answered_at: string };
        error?: string;
      };
      if (!res.ok || !data.question) {
        throw new Error(data.error || "Failed to save reply.");
      }
      setInboxQuestions((prev) =>
        prev.map((q) =>
          q.id === questionId
            ? {
                ...q,
                answer_text: data.question!.answer_text,
                answered_at: data.question!.answered_at,
              }
            : q
        )
      );
      setAnswerDrafts((prev) => {
        const next = { ...prev };
        delete next[questionId];
        return next;
      });
      setQaFeedback({ type: "success", text: "Reply sent to student." });
    } catch (err) {
      setQaFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to send reply.",
      });
    } finally {
      setAnsweringId(null);
    }
  }

  async function handleDeleteStudentQuestion(questionId: string) {
    setQaFeedback(null);
    try {
      const res = await fetch(
        `/api/teacher/questions?id=${encodeURIComponent(questionId)}`,
        { method: "DELETE" }
      );
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || "Failed to remove question.");
      }
      setInboxQuestions((prev) => prev.filter((q) => q.id !== questionId));
    } catch (err) {
      setQaFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Delete failed.",
      });
    }
  }

  async function handleSaveLessonEdit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editingLessonId) return;
    setLessonFeedback(null);

    const trimmedVideoExternal = editVideoExternalUrl.trim();
    const trimmedPdfExternal = editPdfExternalUrl.trim();

    let nextVideoPath: string | null = editClearVideo
      ? null
      : editExistingVideoUrl;
    if (editVideoFile) {
      nextVideoPath = "__pending_upload__";
    } else if (trimmedVideoExternal) {
      nextVideoPath = trimmedVideoExternal;
    } else if (
      editExistingVideoUrl?.startsWith("https://") &&
      !trimmedVideoExternal
    ) {
      nextVideoPath = null;
    }

    let nextPdfPath: string | null = editClearPdf ? null : editExistingPdfUrl;
    if (editPdfFile) {
      nextPdfPath = "__pending_upload__";
    } else if (trimmedPdfExternal) {
      nextPdfPath = trimmedPdfExternal;
    } else if (
      editExistingPdfUrl?.startsWith("https://") &&
      !trimmedPdfExternal
    ) {
      nextPdfPath = null;
    }

    if (editIsPublished && !nextVideoPath && !nextPdfPath) {
      setLessonFeedback({
        type: "error",
        text: "A published lesson must keep at least a video or a PDF note (or uncheck Published to save as Draft).",
      });
      return;
    }

    let nextVideoSizeBytes: number | undefined;
    let nextPdfSizeBytes: number | undefined;

    setSavingLessonEdit(true);
    try {
      if (editVideoFile) {
        const uploadedVideo = await uploadMediaFile(
          editVideoFile,
          "video",
          editLessonSubjectId
        );
        nextVideoPath = uploadedVideo.path;
        nextVideoSizeBytes = uploadedVideo.sizeBytes;
      }
      if (editPdfFile) {
        const uploadedPdf = await uploadMediaFile(
          editPdfFile,
          "pdf",
          editLessonSubjectId
        );
        nextPdfPath = uploadedPdf.path;
        nextPdfSizeBytes = uploadedPdf.sizeBytes;
      }

      const res = await fetch("/api/teacher/lessons", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editingLessonId,
          subjectId: editLessonSubjectId,
          title: editLessonTitle,
          description: editLessonDesc,
          classLevel: editLessonClassLevel,
          unitName: editLessonUnitName,
          isFreePreview: editLessonFreePreview,
          topicOrder: Number(editTopicOrder) || 1,
          videoPath: nextVideoPath,
          pdfPath: nextPdfPath,
          videoSizeBytes: nextVideoSizeBytes,
          pdfSizeBytes: nextPdfSizeBytes,
          isPublished: editIsPublished,
        }),
      });

      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || "Failed to update lesson.");
      }

      setEditingLessonId(null);
      setLessonFeedback({
        type: "success",
        text: "Lesson updated successfully.",
      });
      router.refresh();
    } catch (err) {
      setLessonFeedback({
        type: "error",
        text:
          err instanceof UploadCancelledError
            ? "Replacement file upload was cancelled."
            : err instanceof Error
              ? err.message
              : "Lesson update failed.",
      });
    } finally {
      setUploadProgress(null);
      setSavingLessonEdit(false);
    }
  }

  async function handleTogglePublishLesson(lesson: Lesson) {
    setLessonFeedback(null);
    const targetPublished = !lesson.is_published;
    if (targetPublished && !lesson.video_url && !lesson.pdf_url) {
      setLessonFeedback({
        type: "error",
        text: `Cannot publish "${lesson.title}" yet — edit it to upload a video or PDF first.`,
      });
      return;
    }

    setTogglingPublishId(lesson.id);
    try {
      const res = await fetch("/api/teacher/lessons", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: lesson.id, isPublished: targetPublished }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || "Could not update lesson status.");
      }
      setLessonFeedback({
        type: "success",
        text: targetPublished
          ? `"${lesson.title}" is now published for enrolled students.`
          : `"${lesson.title}" moved to Drafts.`,
      });
      router.refresh();
    } catch (err) {
      setLessonFeedback({
        type: "error",
        text:
          err instanceof Error ? err.message : "Failed to update lesson status.",
      });
    } finally {
      setTogglingPublishId(null);
    }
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

    if (
      lessonIsPublished &&
      !videoFile &&
      !pdfFile &&
      !trimmedVideoUrl &&
      !trimmedPdfUrl
    ) {
      setLessonFeedback({
        type: "error",
        text: "Upload a video/PDF file or paste an HTTPS lesson link (or choose Save as Draft first).",
      });
      return;
    }

    setUploadingLesson(true);
    try {
      let videoPath: string | null = trimmedVideoUrl || null;
      let pdfPath: string | null = trimmedPdfUrl || null;
      let videoSizeBytes: number | undefined;
      let pdfSizeBytes: number | undefined;

      if (videoFile) {
        const uploadedVideo = await uploadMediaFile(
          videoFile,
          "video",
          lessonSubjectId
        );
        videoPath = uploadedVideo.path;
        videoSizeBytes = uploadedVideo.sizeBytes;
      }

      if (pdfFile) {
        const uploadedPdf = await uploadMediaFile(
          pdfFile,
          "pdf",
          lessonSubjectId
        );
        pdfPath = uploadedPdf.path;
        pdfSizeBytes = uploadedPdf.sizeBytes;
      }

      const res = await fetch("/api/teacher/lessons", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subjectId: lessonSubjectId,
          title: lessonTitle,
          description: lessonDesc,
          classLevel: lessonClassLevel,
          unitName: lessonUnitName,
          isFreePreview: lessonFreePreview,
          isPublished: lessonIsPublished,
          topicOrder: Number(topicOrder) || 1,
          videoPath,
          pdfPath,
          videoSizeBytes,
          pdfSizeBytes,
        }),
      });

      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || "Failed to save lesson.");
      }

      setLessonTitle("");
      setLessonDesc("");
      setLessonFreePreview(false);
      setTopicOrder((prev) => prev + 1);
      setVideoFile(null);
      setPdfFile(null);
      setVideoExternalUrl("");
      setPdfExternalUrl("");
      setLessonFeedback({
        type: "success",
        text: lessonIsPublished
          ? "Lesson saved to private storage and published."
          : "Lesson saved as Draft (hidden from students until you publish it).",
      });
      router.refresh();
    } catch (err) {
      setLessonFeedback({
        type: "error",
        text:
          err instanceof UploadCancelledError
            ? "Upload cancelled before finishing."
            : err instanceof Error
              ? err.message
              : "Upload failed.",
      });
    } finally {
      setUploadProgress(null);
      setUploadingLesson(false);
    }
  }

  async function handleDeleteLesson(id: string) {
    setLessonFeedback(null);
    setDeletingLessonId(id);
    try {
      const res = await fetch(
        `/api/teacher/lessons?id=${encodeURIComponent(id)}`,
        { method: "DELETE" }
      );
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || "Failed to delete lesson.");
      }
      setConfirmDeleteLessonId(null);
      if (editingLessonId === id) setEditingLessonId(null);
      setLessonFeedback({
        type: "success",
        text: "Lesson removed from storage.",
      });
      router.refresh();
    } catch (err) {
      setLessonFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to delete lesson.",
      });
    } finally {
      setDeletingLessonId(null);
    }
  }

  function startEditLive(session: LiveSession) {
    setConfirmDeleteLiveId(null);
    setLiveFeedback(null);
    setEditingLiveId(session.id);
    setEditLiveSubjectId(session.subject_id);
    setEditLiveTitle(session.title);
    setEditLiveClassLevel(session.class_level ?? "A-Level");
    setEditMeetingUrl(session.meeting_url);
    setEditScheduledAt(toDateTimeLocalValue(session.scheduled_at));
    setEditDurationMinutes(session.duration_minutes);
  }

  async function handleSaveLiveEdit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editingLiveId) return;
    setLiveFeedback(null);

    if (editOverlappingSession) {
      setLiveFeedback({
        type: "error",
        text: `Time slot conflict with "${editOverlappingSession.title}" (${
          subjectById.get(editOverlappingSession.subject_id)?.name ?? "Subject"
        }). Choose a different time slot.`,
      });
      return;
    }

    setSavingLiveEdit(true);
    try {
      const res = await fetch("/api/teacher/live-sessions", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editingLiveId,
          subjectId: editLiveSubjectId,
          title: editLiveTitle,
          classLevel: editLiveClassLevel,
          meetingUrl: editMeetingUrl,
          scheduledAt: editScheduledAt,
          durationMinutes: Number(editDurationMinutes) || 60,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || "Could not update live session.");
      }

      setEditingLiveId(null);
      setLiveFeedback({
        type: "success",
        text: "Live class schedule updated.",
      });
      router.refresh();
    } catch (err) {
      setLiveFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Update failed.",
      });
    } finally {
      setSavingLiveEdit(false);
    }
  }

  async function handleScheduleLive(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLiveFeedback(null);

    if (overlappingSession) {
      setLiveFeedback({
        type: "error",
        text: `Time slot conflict with "${overlappingSession.title}" (${
          subjectById.get(overlappingSession.subject_id)?.name ?? "Subject"
        }). More than one live session cannot be scheduled in the same period of time.`,
      });
      return;
    }

    setSchedulingLive(true);

    try {
      const res = await fetch("/api/teacher/live-sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subjectId: liveSubjectId,
          title: liveTitle,
          classLevel: liveClassLevel,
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
    setLiveFeedback(null);
    setDeletingLiveId(id);
    try {
      const res = await fetch(
        `/api/teacher/live-sessions?id=${encodeURIComponent(id)}`,
        { method: "DELETE" }
      );
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || "Failed to delete live session.");
      }
      setConfirmDeleteLiveId(null);
      if (editingLiveId === id) setEditingLiveId(null);
      setLiveFeedback({
        type: "success",
        text: "Live session removed.",
      });
      router.refresh();
    } catch (err) {
      setLiveFeedback({
        type: "error",
        text:
          err instanceof Error ? err.message : "Failed to delete live session.",
      });
    } finally {
      setDeletingLiveId(null);
    }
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

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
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
          className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4"
        >
          <div className="flex items-center gap-2">
            <FileUp className="h-4 w-4 text-[#0D9488]" />
            <h2 className="text-base font-bold text-[#0F172A]">
              Upload Lesson Video &amp; PDF Notes
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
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
                A-Level Class
              </label>
              <select
                value={lessonClassLevel}
                onChange={(e) =>
                  setLessonClassLevel(e.target.value as ClassLevel)
                }
                className="w-full rounded-xl border border-slate-300 bg-[#F8FAFC] px-3 py-2 text-sm text-[#0F172A] focus:border-[#0D9488] focus:outline-none"
              >
                {A_LEVEL_CLASS_LEVELS.map((lvl) => (
                  <option key={lvl.value} value={lvl.value}>
                    {lvl.label}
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
                max={500}
                value={topicOrder}
                onChange={(e) => setTopicOrder(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-300 bg-[#F8FAFC] px-3 py-2 font-mono text-sm text-[#0F172A] focus:border-[#0D9488] focus:outline-none"
              />
            </div>
          </div>

          <datalist id="unit-name-suggestions">
            {UNIT_NAME_SUGGESTIONS.map((u) => (
              <option key={u} value={u} />
            ))}
          </datalist>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <datalist id="lesson-title-suggestions">
                <option value="Kinematics & Projectile Motion" />
                <option value="Cellular Respiration & Enzymes" />
                <option value="Volumetric Titration & Mole Concept" />
                <option value="Calculus: Differentiation & Integration" />
              </datalist>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Lesson Title
              </label>
              <input
                type="text"
                name="lessonTitle"
                list="lesson-title-suggestions"
                required
                value={lessonTitle}
                onChange={(e) => setLessonTitle(e.target.value)}
                placeholder="e.g. Kinematics & Projectile Motion"
                className="w-full rounded-xl border border-slate-300 bg-[#F8FAFC] px-3 py-2 text-sm text-[#0F172A] focus:border-[#0D9488] focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Unit / Topic Group
              </label>
              <input
                type="text"
                name="unitName"
                list="unit-name-suggestions"
                value={lessonUnitName}
                onChange={(e) => setLessonUnitName(e.target.value)}
                placeholder="e.g. Pure Math: Calculus"
                className="w-full rounded-xl border border-slate-300 bg-[#F8FAFC] px-3 py-2 text-sm text-[#0F172A] focus:border-[#0D9488] focus:outline-none"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-[#F8FAFC] px-3.5 py-2.5 text-xs font-semibold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={lessonFreePreview}
              onChange={(e) => setLessonFreePreview(e.target.checked)}
              className="h-4 w-4 accent-[#0D9488]"
            />
            Mark as Free Sample Preview (visible to prospective students on the
            landing page)
          </label>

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
              <label className="mb-1 flex items-center justify-between text-xs font-semibold text-slate-600">
                <span>Video File (MP4 / WebM)</span>
                {videoFile && (
                  <span className="font-mono text-[11px] text-[#0D9488]">
                    {formatBytesCompact(videoFile.size)}
                  </span>
                )}
              </label>
              <input
                type="file"
                accept="video/mp4,video/webm,video/quicktime"
                onChange={(e) => setVideoFile(e.target.files?.[0] ?? null)}
                className="w-full text-xs text-slate-600 file:mr-2 file:rounded-lg file:border-0 file:bg-[#0F172A] file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white"
              />
            </div>
            <div>
              <label className="mb-1 flex items-center justify-between text-xs font-semibold text-slate-600">
                <span>Study Notes (PDF)</span>
                {pdfFile && (
                  <span className="font-mono text-[11px] text-[#0D9488]">
                    {formatBytesCompact(pdfFile.size)}
                  </span>
                )}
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
                name="videoUrl"
                autoComplete="url"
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
                name="pdfUrl"
                autoComplete="url"
                value={pdfExternalUrl}
                onChange={(e) => setPdfExternalUrl(e.target.value)}
                placeholder="https://..."
                className="w-full rounded-xl border border-slate-300 bg-[#F8FAFC] px-3 py-2 font-mono text-xs text-[#0F172A] focus:border-[#0D9488] focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-2 rounded-xl border border-slate-200 bg-[#F8FAFC] p-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-[#0F172A]">
                Visibility Mode
              </span>
              <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
                <button
                  type="button"
                  onClick={() => setLessonIsPublished(true)}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-bold transition cursor-pointer ${
                    lessonIsPublished
                      ? "bg-[#0D9488] text-white"
                      : "text-slate-600 hover:text-[#0F172A]"
                  }`}
                >
                  Publish Live
                </button>
                <button
                  type="button"
                  onClick={() => setLessonIsPublished(false)}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-bold transition cursor-pointer ${
                    !lessonIsPublished
                      ? "bg-amber-500 text-white"
                      : "text-slate-600 hover:text-[#0F172A]"
                  }`}
                >
                  Save as Draft
                </button>
              </div>
            </div>
            <p className="text-[11px] text-slate-500">
              {lessonIsPublished
                ? "Immediately visible to students with an active subscription."
                : "Hidden from students and landing previews until both video and PDF are ready."}
            </p>
          </div>

          {uploadingLesson && uploadProgress && (
            <UploadProgressBanner
              progress={uploadProgress}
              onCancel={() => activeUploadAbortRef.current?.()}
            />
          )}

          <button
            type="submit"
            disabled={uploadingLesson}
            className={`flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold text-white transition disabled:opacity-60 cursor-pointer ${
              lessonIsPublished
                ? "bg-[#0D9488] hover:bg-[#0F766E]"
                : "bg-[#0F172A] hover:bg-slate-800"
            }`}
          >
            {uploadingLesson && <Loader2 className="h-4 w-4 animate-spin" />}
            {uploadingLesson
              ? uploadProgress
                ? `Uploading ${uploadProgress.kind.toUpperCase()} (${uploadProgress.percent}%)...`
                : "Saving Lesson..."
              : lessonIsPublished
                ? "Upload & Publish Lesson"
                : "Save Lesson as Draft"}
          </button>
        </form>

        {/* Live Session Scheduler */}
        <form
          onSubmit={handleScheduleLive}
          className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4"
        >
          <div className="flex items-center gap-2">
            <CalendarPlus className="h-4 w-4 text-[#0D9488]" />
            <h2 className="text-base font-bold text-[#0F172A]">
              Schedule Live Revision Class
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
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
                A-Level Class
              </label>
              <select
                value={liveClassLevel}
                onChange={(e) =>
                  setLiveClassLevel(e.target.value as ClassLevel)
                }
                className="w-full rounded-xl border border-slate-300 bg-[#F8FAFC] px-3 py-2 text-sm text-[#0F172A] focus:border-[#0D9488] focus:outline-none"
              >
                {A_LEVEL_CLASS_LEVELS.map((lvl) => (
                  <option key={lvl.value} value={lvl.value}>
                    {lvl.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <datalist id="live-duration-suggestions">
                <option value="30" />
                <option value="45" />
                <option value="60" />
                <option value="90" />
                <option value="120" />
              </datalist>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Duration (Mins)
              </label>
              <input
                type="number"
                name="durationMinutes"
                list="live-duration-suggestions"
                min={15}
                max={360}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-300 bg-[#F8FAFC] px-3 py-2 font-mono text-sm text-[#0F172A] focus:border-[#0D9488] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <datalist id="live-session-title-suggestions">
              <option value="UNEB Paper 1 Revision Q&A" />
              <option value="Practical Lab Calculations Clinic" />
              <option value="Past Paper Walkthrough" />
            </datalist>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              Session Title
            </label>
            <input
              type="text"
              name="liveTitle"
              list="live-session-title-suggestions"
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
              name="meetingUrl"
              autoComplete="url"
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
              name="scheduledAt"
              required
              value={scheduledAt}
              onChange={(e) => setScheduledAt(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-[#F8FAFC] px-3 py-2 font-mono text-sm text-[#0F172A] focus:border-[#0D9488] focus:outline-none"
            />
          </div>

          {overlappingSession && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <span>
                Time slot overlaps with{" "}
                <strong>{overlappingSession.title}</strong> (
                {subjectById.get(overlappingSession.subject_id)?.name ??
                  "Subject"}
                ,{" "}
                {new Date(overlappingSession.scheduled_at).toLocaleString(
                  "en-UG"
                )}
                ). Choose a different time slot.
              </span>
            </div>
          )}

          <button
            type="submit"
            disabled={schedulingLive || Boolean(overlappingSession)}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0F172A] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
          >
            {schedulingLive && <Loader2 className="h-4 w-4 animate-spin" />}
            Publish Live Class Schedule
          </button>
        </form>
      </section>

      {/* Published Lessons & Live Sessions Lists */}
      <section className="grid grid-cols-1 gap-8 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#0F172A]">
              Your Lessons ({filteredLessons.length}
              {filteredLessons.length !== lessons.length
                ? ` of ${lessons.length}`
                : ""}
              )
            </h3>

            <div className="inline-flex rounded-lg border border-slate-200 bg-[#F8FAFC] p-0.5 text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => setLessonStatusFilter("all")}
                className={`rounded-md px-2 py-1 transition cursor-pointer ${
                  lessonStatusFilter === "all"
                    ? "bg-[#0F172A] text-white"
                    : "text-slate-600 hover:text-[#0F172A]"
                }`}
              >
                All ({lessons.length})
              </button>
              <button
                type="button"
                onClick={() => setLessonStatusFilter("published")}
                className={`rounded-md px-2 py-1 transition cursor-pointer ${
                  lessonStatusFilter === "published"
                    ? "bg-[#0D9488] text-white"
                    : "text-slate-600 hover:text-[#0F172A]"
                }`}
              >
                Published ({publishedLessonCount})
              </button>
              <button
                type="button"
                onClick={() => setLessonStatusFilter("draft")}
                className={`rounded-md px-2 py-1 transition cursor-pointer ${
                  lessonStatusFilter === "draft"
                    ? "bg-amber-500 text-white"
                    : "text-slate-600 hover:text-[#0F172A]"
                }`}
              >
                Drafts ({draftLessonCount})
              </button>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setLessonSubjectFilter("all")}
              className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                lessonSubjectFilter === "all"
                  ? "border-[#0F172A] bg-[#0F172A] text-white"
                  : "border-slate-200 bg-[#F8FAFC] text-slate-600 hover:border-slate-300"
              }`}
            >
              All Subjects ({lessons.length})
            </button>
            {subjects.map((subject) => {
              const cnt = lessonCountBySubject.get(subject.id) ?? 0;
              const active = lessonSubjectFilter === subject.id;
              return (
                <button
                  key={subject.id}
                  type="button"
                  onClick={() => setLessonSubjectFilter(subject.id)}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                    active
                      ? "border-[#0D9488] bg-[#0D9488] text-white"
                      : "border-slate-200 bg-[#F8FAFC] text-slate-600 hover:border-slate-300"
                  }`}
                >
                  {subject.name} ({cnt})
                </button>
              );
            })}
          </div>

          <div className="mt-3 divide-y divide-slate-100">
            {filteredLessons.length === 0 ? (
              <div className="py-4 text-xs text-slate-500">
                <p>
                  {lessons.length === 0
                    ? "No lessons uploaded yet."
                    : "No lessons match the selected subject or status filter."}
                </p>
                {lessons.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setLessonSubjectFilter("all");
                      setLessonStatusFilter("all");
                    }}
                    className="mt-2 font-semibold text-[#0D9488] hover:underline cursor-pointer"
                  >
                    Reset lesson filters
                  </button>
                )}
              </div>
            ) : (
              filteredLessons.map((l) => {
                const isEditing = editingLessonId === l.id;
                const isManagingQuiz = managingQuizLessonId === l.id;
                const isConfirmingDelete = confirmDeleteLessonId === l.id;
                const lessonMcqs = quizList.filter((q) => q.lesson_id === l.id);
                return (
                  <div key={l.id} className="py-3 text-xs space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono font-semibold text-[#0D9488]">
                            {subjectById.get(l.subject_id)?.name ?? "Subject"} #
                            {l.topic_order}
                          </span>
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-700">
                            {l.class_level || "A-Level"}
                          </span>
                          {l.is_free_preview && (
                            <span className="rounded-full bg-teal-50 px-2 py-0.5 font-mono text-[10px] font-bold text-[#0F766E]">
                              FREE SAMPLE
                            </span>
                          )}
                          <span
                            className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
                              l.is_published
                                ? "bg-emerald-50 text-emerald-700"
                                : "bg-amber-100 text-amber-800"
                            }`}
                          >
                            {l.is_published ? "LIVE" : "DRAFT"}
                          </span>
                        </div>
                        <div className="truncate font-bold text-[#0F172A]">
                          {l.title}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-slate-500">
                          {l.unit_name && <span className="truncate">{l.unit_name}</span>}
                          <span>•</span>
                          <span>
                            {l.video_url
                              ? formatMediaSizeLabel(l.video_size_bytes)
                                ? `Video ready (${formatMediaSizeLabel(
                                    l.video_size_bytes
                                  )})`
                                : "Video ready"
                              : "No video"}
                          </span>
                          <span>•</span>
                          <span>
                            {l.pdf_url
                              ? formatMediaSizeLabel(l.pdf_size_bytes)
                                ? `PDF ready (${formatMediaSizeLabel(
                                    l.pdf_size_bytes
                                  )})`
                                : "PDF ready"
                              : "No PDF"}
                          </span>
                        </div>
                      </div>
                      <div className="flex flex-wrap shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          disabled={togglingPublishId === l.id}
                          onClick={() => handleTogglePublishLesson(l)}
                          className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition disabled:opacity-60 cursor-pointer ${
                            l.is_published
                              ? "border-slate-200 text-slate-700 hover:bg-slate-100"
                              : "border-teal-300 bg-teal-50 text-[#0F766E] hover:bg-teal-100"
                          }`}
                          title={
                            l.is_published
                              ? "Move back to Drafts"
                              : "Publish to enrolled students"
                          }
                        >
                          {togglingPublishId === l.id ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : l.is_published ? (
                            <EyeOff className="h-3 w-3 text-slate-500" />
                          ) : (
                            <Eye className="h-3 w-3 text-[#0D9488]" />
                          )}
                          {l.is_published ? "Draft" : "Publish"}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingLessonId(null);
                            setConfirmDeleteLessonId(null);
                            setQuizFeedback(null);
                            setManagingQuizLessonId(
                              isManagingQuiz ? null : l.id
                            );
                          }}
                          className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                            isManagingQuiz
                              ? "border-[#0D9488] bg-[#0D9488]/10 text-[#0F766E]"
                              : "border-slate-200 text-[#0F172A] hover:bg-slate-100"
                          }`}
                        >
                          <ClipboardCheck className="h-3 w-3 text-[#0D9488]" />
                          MCQs ({lessonMcqs.length})
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            isEditing
                              ? setEditingLessonId(null)
                              : startEditLesson(l)
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-[#0F172A] transition hover:bg-slate-100 cursor-pointer"
                          aria-label={`Edit ${l.title}`}
                        >
                          <Pencil className="h-3 w-3 text-[#0D9488]" />
                          {isEditing ? "Cancel" : "Edit"}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingLessonId(null);
                            setManagingQuizLessonId(null);
                            setConfirmDeleteLessonId(
                              isConfirmingDelete ? null : l.id
                            );
                          }}
                          className="rounded-lg p-1.5 text-slate-400 transition hover:bg-red-50 hover:text-[#E40000] cursor-pointer"
                          aria-label={`Delete ${l.title}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    {isConfirmingDelete && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-red-900">
                        <span>
                          Delete <strong>{l.title}</strong>?
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteLessonId(null)}
                            className="rounded-lg border border-red-200 bg-white px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={deletingLessonId === l.id}
                            onClick={() => handleDeleteLesson(l.id)}
                            className="rounded-lg bg-[#E40000] px-2.5 py-1 font-bold text-white hover:bg-red-700 disabled:opacity-60 cursor-pointer"
                          >
                            {deletingLessonId === l.id
                              ? "Deleting..."
                              : "Confirm Delete"}
                          </button>
                        </div>
                      </div>
                    )}

                    {isManagingQuiz && (
                      <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 space-y-3">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-[#0F172A]">
                            Self-Check MCQs for &ldquo;{l.title}&rdquo;
                          </span>
                          <span className="font-mono text-[11px] text-slate-500">
                            {lessonMcqs.length}/10 questions
                          </span>
                        </div>

                        {lessonMcqs.length > 0 && (
                          <div className="space-y-2">
                            {lessonMcqs.map((q, idx) => (
                              <div
                                key={q.id}
                                className="flex items-start justify-between gap-2 rounded-lg border border-slate-200 bg-white p-2.5"
                              >
                                <div className="min-w-0 space-y-1">
                                  <div className="font-semibold text-[#0F172A]">
                                    {idx + 1}. {q.question}
                                  </div>
                                  <div className="font-mono text-[11px] text-[#0F766E]">
                                    Answer:{" "}
                                    {String.fromCharCode(
                                      65 + q.correct_option_index
                                    )}
                                    ) {q.options[q.correct_option_index]}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteQuizQuestion(q.id)}
                                  className="shrink-0 rounded p-1 text-slate-400 hover:bg-red-50 hover:text-[#E40000] cursor-pointer"
                                  aria-label="Delete MCQ"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            ))}
                          </div>
                        )}

                        <form
                          onSubmit={(e) => handleAddQuizQuestion(e, l.id)}
                          className="space-y-2.5 border-t border-slate-200 pt-3"
                        >
                          <div className="font-semibold text-[#0F172A]">
                            Add UNEB-Style MCQ
                          </div>
                          <input
                            type="text"
                            required
                            minLength={5}
                            maxLength={500}
                            value={quizQuestionText}
                            onChange={(e) =>
                              setQuizQuestionText(e.target.value)
                            }
                            placeholder="Question prompt..."
                            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-[#0F172A] focus:border-[#0D9488] focus:outline-none"
                          />
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                            <input
                              type="text"
                              required
                              maxLength={200}
                              value={quizOptA}
                              onChange={(e) => setQuizOptA(e.target.value)}
                              placeholder="Option A"
                              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-[#0F172A]"
                            />
                            <input
                              type="text"
                              required
                              maxLength={200}
                              value={quizOptB}
                              onChange={(e) => setQuizOptB(e.target.value)}
                              placeholder="Option B"
                              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-[#0F172A]"
                            />
                            <input
                              type="text"
                              required
                              maxLength={200}
                              value={quizOptC}
                              onChange={(e) => setQuizOptC(e.target.value)}
                              placeholder="Option C"
                              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-[#0F172A]"
                            />
                            <input
                              type="text"
                              required
                              maxLength={200}
                              value={quizOptD}
                              onChange={(e) => setQuizOptD(e.target.value)}
                              placeholder="Option D"
                              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-[#0F172A]"
                            />
                          </div>
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                            <select
                              value={quizCorrectIdx}
                              onChange={(e) =>
                                setQuizCorrectIdx(Number(e.target.value))
                              }
                              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-[#0F172A]"
                            >
                              <option value={0}>Correct: Option A</option>
                              <option value={1}>Correct: Option B</option>
                              <option value={2}>Correct: Option C</option>
                              <option value={3}>Correct: Option D</option>
                            </select>
                            <input
                              type="text"
                              maxLength={600}
                              value={quizExplanation}
                              onChange={(e) =>
                                setQuizExplanation(e.target.value)
                              }
                              placeholder="Worked explanation (optional)"
                              className="sm:col-span-2 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-[#0F172A]"
                            />
                          </div>
                          <div className="flex justify-end">
                            <button
                              type="submit"
                              disabled={savingQuiz || lessonMcqs.length >= 10}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0D9488] px-3 py-1.5 font-bold text-white hover:bg-[#0F766E] disabled:opacity-60 cursor-pointer"
                            >
                              {savingQuiz && (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              )}
                              Add Question
                            </button>
                          </div>
                        </form>
                      </div>
                    )}

                    {isEditing && (
                      <form
                        onSubmit={handleSaveLessonEdit}
                        className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 space-y-3"
                      >
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                          <div>
                            <label className="mb-1 block font-semibold text-slate-600">
                              Subject
                            </label>
                            <select
                              value={editLessonSubjectId}
                              onChange={(e) =>
                                setEditLessonSubjectId(e.target.value)
                              }
                              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-[#0F172A] focus:border-[#0D9488] focus:outline-none"
                            >
                              {subjects.map((s) => (
                                <option key={s.id} value={s.id}>
                                  {s.name}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="mb-1 block font-semibold text-slate-600">
                              A-Level Class
                            </label>
                            <select
                              value={editLessonClassLevel}
                              onChange={(e) =>
                                setEditLessonClassLevel(
                                  e.target.value as ClassLevel
                                )
                              }
                              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-[#0F172A] focus:border-[#0D9488] focus:outline-none"
                            >
                              {A_LEVEL_CLASS_LEVELS.map((lvl) => (
                                <option key={lvl.value} value={lvl.value}>
                                  {lvl.label}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="mb-1 block font-semibold text-slate-600">
                              Topic Order
                            </label>
                            <input
                              type="number"
                              min={1}
                              max={500}
                              required
                              value={editTopicOrder}
                              onChange={(e) =>
                                setEditTopicOrder(Number(e.target.value))
                              }
                              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-[#0F172A] focus:border-[#0D9488] focus:outline-none"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          <div>
                            <label className="mb-1 block font-semibold text-slate-600">
                              Lesson Title
                            </label>
                            <input
                              type="text"
                              required
                              minLength={2}
                              maxLength={160}
                              value={editLessonTitle}
                              onChange={(e) =>
                                setEditLessonTitle(e.target.value)
                              }
                              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-[#0F172A] focus:border-[#0D9488] focus:outline-none"
                            />
                          </div>
                          <div>
                            <label className="mb-1 block font-semibold text-slate-600">
                              Unit / Topic Group
                            </label>
                            <input
                              type="text"
                              list="unit-name-suggestions"
                              value={editLessonUnitName}
                              onChange={(e) =>
                                setEditLessonUnitName(e.target.value)
                              }
                              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-[#0F172A] focus:border-[#0D9488] focus:outline-none"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="mb-1 block font-semibold text-slate-600">
                            Summary / Syllabus Objectives
                          </label>
                          <textarea
                            rows={2}
                            maxLength={2000}
                            value={editLessonDesc}
                            onChange={(e) => setEditLessonDesc(e.target.value)}
                            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-[#0F172A] focus:border-[#0D9488] focus:outline-none"
                          />
                        </div>

                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          <div className="rounded-lg border border-slate-200 bg-white p-2.5 space-y-2">
                            <div className="flex items-center justify-between">
                              <span className="font-semibold text-slate-700">
                                Video Replacement
                              </span>
                              {editExistingVideoUrl && !editClearVideo && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditClearVideo(true);
                                    setEditVideoFile(null);
                                    setEditVideoExternalUrl("");
                                  }}
                                  className="text-[11px] font-semibold text-[#E40000] hover:underline cursor-pointer"
                                >
                                  Remove
                                </button>
                              )}
                            </div>
                            <input
                              type="file"
                              accept="video/mp4,video/webm,video/quicktime"
                              onChange={(e) => {
                                setEditClearVideo(false);
                                setEditVideoFile(e.target.files?.[0] ?? null);
                              }}
                              className="w-full text-[11px] text-slate-600 file:mr-2 file:rounded-lg file:border-0 file:bg-[#0F172A] file:px-2.5 file:py-1 file:text-[11px] file:font-semibold file:text-white"
                            />
                            <input
                              type="url"
                              value={editVideoExternalUrl}
                              onChange={(e) => {
                                setEditClearVideo(false);
                                setEditVideoExternalUrl(e.target.value);
                              }}
                              placeholder={
                                editExistingVideoUrl && !editClearVideo
                                  ? "Keep uploaded video or paste https://..."
                                  : "https://..."
                              }
                              className="w-full rounded-lg border border-slate-300 bg-[#F8FAFC] px-2.5 py-1.5 font-mono text-[11px] text-[#0F172A] focus:border-[#0D9488] focus:outline-none"
                            />
                          </div>

                          <div className="rounded-lg border border-slate-200 bg-white p-2.5 space-y-2">
                            <div className="flex items-center justify-between">
                              <span className="font-semibold text-slate-700">
                                PDF Notes Replacement
                              </span>
                              {editExistingPdfUrl && !editClearPdf && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditClearPdf(true);
                                    setEditPdfFile(null);
                                    setEditPdfExternalUrl("");
                                  }}
                                  className="text-[11px] font-semibold text-[#E40000] hover:underline cursor-pointer"
                                >
                                  Remove
                                </button>
                              )}
                            </div>
                            <input
                              type="file"
                              accept="application/pdf"
                              onChange={(e) => {
                                setEditClearPdf(false);
                                setEditPdfFile(e.target.files?.[0] ?? null);
                              }}
                              className="w-full text-[11px] text-slate-600 file:mr-2 file:rounded-lg file:border-0 file:bg-[#0D9488] file:px-2.5 file:py-1 file:text-[11px] file:font-semibold file:text-white"
                            />
                            <input
                              type="url"
                              value={editPdfExternalUrl}
                              onChange={(e) => {
                                setEditClearPdf(false);
                                setEditPdfExternalUrl(e.target.value);
                              }}
                              placeholder={
                                editExistingPdfUrl && !editClearPdf
                                  ? "Keep uploaded PDF or paste https://..."
                                  : "https://..."
                              }
                              className="w-full rounded-lg border border-slate-300 bg-[#F8FAFC] px-2.5 py-1.5 font-mono text-[11px] text-[#0F172A] focus:border-[#0D9488] focus:outline-none"
                            />
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-4">
                          <label className="flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={editIsPublished}
                              onChange={(e) =>
                                setEditIsPublished(e.target.checked)
                              }
                              className="h-4 w-4 accent-[#0D9488]"
                            />
                            Published to subscribed students
                          </label>
                          <label className="flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={editLessonFreePreview}
                              onChange={(e) =>
                                setEditLessonFreePreview(e.target.checked)
                              }
                              className="h-4 w-4 accent-[#0D9488]"
                            />
                            Free Sample Preview on landing page
                          </label>
                        </div>

                        {savingLessonEdit && uploadProgress && (
                          <UploadProgressBanner
                            progress={uploadProgress}
                            onCancel={() => activeUploadAbortRef.current?.()}
                          />
                        )}

                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingLessonId(null)}
                            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-[#0F172A] hover:bg-slate-100 cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            disabled={savingLessonEdit}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0D9488] px-3.5 py-1.5 font-bold text-white hover:bg-[#0F766E] disabled:opacity-60 cursor-pointer"
                          >
                            {savingLessonEdit && (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            )}
                            {savingLessonEdit && uploadProgress
                              ? `Uploading ${uploadProgress.percent}%...`
                              : "Save Changes"}
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
          <h3 className="text-sm font-bold text-[#0F172A]">
            Your Scheduled Live Sessions ({liveSessions.length})
          </h3>
          <div className="mt-3 divide-y divide-slate-100">
            {liveSessions.length === 0 ? (
              <p className="py-4 text-xs text-slate-500">
                No live classes scheduled yet.
              </p>
            ) : (
              liveSessions.map((s) => {
                const isEditing = editingLiveId === s.id;
                const isConfirmingDelete = confirmDeleteLiveId === s.id;
                return (
                  <div key={s.id} className="py-3 text-xs space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono font-semibold text-[#0D9488]">
                            {subjectById.get(s.subject_id)?.name ?? "Subject"} •{" "}
                            {new Date(s.scheduled_at).toLocaleString("en-UG")} (
                            {s.duration_minutes}m)
                          </span>
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-700">
                            {s.class_level || "A-Level"}
                          </span>
                        </div>
                        <div className="truncate font-bold text-[#0F172A]">
                          {s.title}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            isEditing
                              ? setEditingLiveId(null)
                              : startEditLive(s)
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-[#0F172A] transition hover:bg-slate-100 cursor-pointer"
                          aria-label={`Edit ${s.title}`}
                        >
                          <Pencil className="h-3 w-3 text-[#0D9488]" />
                          {isEditing ? "Cancel" : "Edit"}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingLiveId(null);
                            setConfirmDeleteLiveId(
                              isConfirmingDelete ? null : s.id
                            );
                          }}
                          className="rounded-lg p-1.5 text-slate-400 transition hover:bg-red-50 hover:text-[#E40000] cursor-pointer"
                          aria-label={`Delete ${s.title}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    {isConfirmingDelete && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-red-900">
                        <span>
                          Delete <strong>{s.title}</strong>?
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteLiveId(null)}
                            className="rounded-lg border border-red-200 bg-white px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={deletingLiveId === s.id}
                            onClick={() => handleDeleteLive(s.id)}
                            className="rounded-lg bg-[#E40000] px-2.5 py-1 font-bold text-white hover:bg-red-700 disabled:opacity-60 cursor-pointer"
                          >
                            {deletingLiveId === s.id
                              ? "Deleting..."
                              : "Confirm Delete"}
                          </button>
                        </div>
                      </div>
                    )}

                    {isEditing && (
                      <form
                        onSubmit={handleSaveLiveEdit}
                        className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 space-y-3"
                      >
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                          <div>
                            <label className="mb-1 block font-semibold text-slate-600">
                              Subject
                            </label>
                            <select
                              value={editLiveSubjectId}
                              onChange={(e) =>
                                setEditLiveSubjectId(e.target.value)
                              }
                              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-[#0F172A] focus:border-[#0D9488] focus:outline-none"
                            >
                              {subjects.map((subj) => (
                                <option key={subj.id} value={subj.id}>
                                  {subj.name}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="mb-1 block font-semibold text-slate-600">
                              A-Level Class
                            </label>
                            <select
                              value={editLiveClassLevel}
                              onChange={(e) =>
                                setEditLiveClassLevel(
                                  e.target.value as ClassLevel
                                )
                              }
                              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-[#0F172A] focus:border-[#0D9488] focus:outline-none"
                            >
                              {A_LEVEL_CLASS_LEVELS.map((lvl) => (
                                <option key={lvl.value} value={lvl.value}>
                                  {lvl.label}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="mb-1 block font-semibold text-slate-600">
                              Duration (Mins)
                            </label>
                            <input
                              type="number"
                              min={15}
                              max={360}
                              required
                              value={editDurationMinutes}
                              onChange={(e) =>
                                setEditDurationMinutes(Number(e.target.value))
                              }
                              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-[#0F172A] focus:border-[#0D9488] focus:outline-none"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="mb-1 block font-semibold text-slate-600">
                            Session Title
                          </label>
                          <input
                            type="text"
                            required
                            minLength={2}
                            maxLength={160}
                            value={editLiveTitle}
                            onChange={(e) => setEditLiveTitle(e.target.value)}
                            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-[#0F172A] focus:border-[#0D9488] focus:outline-none"
                          />
                        </div>

                        <div>
                          <label className="mb-1 block font-semibold text-slate-600">
                            Meeting Link (HTTPS)
                          </label>
                          <input
                            type="url"
                            required
                            value={editMeetingUrl}
                            onChange={(e) => setEditMeetingUrl(e.target.value)}
                            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-[#0F172A] focus:border-[#0D9488] focus:outline-none"
                          />
                        </div>

                        <div>
                          <label className="mb-1 block font-semibold text-slate-600">
                            Date &amp; Time
                          </label>
                          <input
                            type="datetime-local"
                            required
                            value={editScheduledAt}
                            onChange={(e) => setEditScheduledAt(e.target.value)}
                            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-[#0F172A] focus:border-[#0D9488] focus:outline-none"
                          />
                        </div>

                        {editOverlappingSession && (
                          <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-2.5 text-amber-900">
                            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                            <span>
                              Overlaps with{" "}
                              <strong>{editOverlappingSession.title}</strong> (
                              {new Date(
                                editOverlappingSession.scheduled_at
                              ).toLocaleString("en-UG")}
                              ). Choose another slot.
                            </span>
                          </div>
                        )}

                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingLiveId(null)}
                            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-[#0F172A] hover:bg-slate-100 cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            disabled={
                              savingLiveEdit || Boolean(editOverlappingSession)
                            }
                            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F172A] px-3.5 py-1.5 font-bold text-white hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
                          >
                            {savingLiveEdit && (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            )}
                            Save Schedule
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </section>

      {/* Student Lesson Q&A Inbox */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <HelpCircle className="h-4 w-4 text-[#0D9488]" />
            <h2 className="text-base font-bold text-[#0F172A]">
              Student Lesson Q&amp;A ({inboxQuestions.length})
            </h2>
          </div>
          {unansweredCount > 0 && (
            <span className="rounded-full bg-amber-100 px-2.5 py-0.5 font-mono text-[11px] font-bold text-amber-900">
              {unansweredCount} awaiting reply
            </span>
          )}
        </div>

        {inboxQuestions.length === 0 ? (
          <p className="py-2 text-xs text-slate-500">
            No student questions posted under your lessons yet.
          </p>
        ) : (
          <div className="space-y-3">
            {inboxQuestions.map((q) => {
              const draft = answerDrafts[q.id] ?? q.answer_text ?? "";
              return (
                <div
                  key={q.id}
                  className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 text-xs space-y-2.5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded bg-[#0F172A] px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                          {subjectById.get(q.subject_id)?.name ?? "Subject"}
                        </span>
                        <span className="font-semibold text-[#0F172A]">
                          {q.lesson_title}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
                            q.answer_text
                              ? "bg-teal-50 text-[#0F766E]"
                              : "bg-amber-100 text-amber-800"
                          }`}
                        >
                          {q.answer_text ? "ANSWERED" : "UNANSWERED"}
                        </span>
                      </div>
                      <p className="mt-1.5 text-slate-800">
                        <strong className="text-[#0F172A]">
                          {q.student_name}:
                        </strong>{" "}
                        {q.question_text}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteStudentQuestion(q.id)}
                      className="shrink-0 rounded p-1 text-slate-400 hover:bg-red-50 hover:text-[#E40000] cursor-pointer"
                      aria-label="Delete student question"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                    <textarea
                      rows={2}
                      maxLength={2000}
                      value={draft}
                      onChange={(e) =>
                        setAnswerDrafts((prev) => ({
                          ...prev,
                          [q.id]: e.target.value,
                        }))
                      }
                      placeholder="Write a clear UNEB explanation for the student..."
                      className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-[#0F172A] focus:border-[#0D9488] focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={answeringId === q.id}
                      onClick={() => handleAnswerStudentQuestion(q.id)}
                      className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#0D9488] px-3.5 py-2 font-bold text-white transition hover:bg-[#0F766E] disabled:opacity-60 cursor-pointer"
                    >
                      {answeringId === q.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Send className="h-3.5 w-3.5" />
                      )}
                      {q.answer_text ? "Update Reply" : "Send Reply"}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
      <PortalToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
