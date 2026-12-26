"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  BookOpen,
  CalendarRange,
  Check,
  Coins,
  Download,
  Eye,
  EyeOff,
  FileText,
  GraduationCap,
  History,
  KeyRound,
  LayoutDashboard,
  Loader2,
  Pencil,
  PlusCircle,
  RefreshCw,
  Search,
  Shield,
  ShieldPlus,
  Trash2,
  UserPlus,
  Users,
  Video,
  X,
} from "lucide-react";
import {
  PortalToastContainer,
  usePortalToasts,
} from "@/components/PortalToast";
import { formatUgx } from "@/lib/pricing";
import type {
  AdminAuditLog,
  HolidayPeriod,
  Profile,
  Subject,
  Transaction,
  UserRole,
} from "@/types/database";

export interface AdminSubscriptionRow {
  id: string;
  student_id: string;
  subject_id: string;
  holiday_period_id: string;
  status: string;
  created_at: string;
  subject_name: string;
  holiday_period_name: string;
  is_active_period: boolean;
}

export interface AdminLessonRow {
  id: string;
  subject_id: string;
  teacher_id: string;
  title: string;
  description: string;
  video_url: string | null;
  pdf_url: string | null;
  topic_order: number;
  is_published: boolean;
  created_at: string;
  subject_name: string;
  teacher_name: string;
}

export interface AdminLiveSessionRow {
  id: string;
  subject_id: string;
  teacher_id: string;
  title: string;
  meeting_url: string;
  scheduled_at: string;
  duration_minutes: number;
  created_at: string;
  subject_name: string;
  teacher_name: string;
}

type AdminSectionId =
  | "overview"
  | "students"
  | "teachers"
  | "holidays"
  | "access"
  | "audit";

const ADMIN_LABEL_CLASS = "mb-1.5 block text-xs font-semibold text-slate-600";
const ADMIN_INPUT_CLASS =
  "w-full rounded-xl border border-slate-300 bg-[#F8FAFC] px-3.5 py-2.5 text-sm text-[#0F172A] placeholder:text-slate-400 focus:border-[#0D9488] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20";
const ADMIN_MONO_INPUT_CLASS = `${ADMIN_INPUT_CLASS} font-mono`;

interface AdminPanelClientProps {
  currentAdminId: string;
  holidayPeriods: HolidayPeriod[];
  subjects: Subject[];
  profiles: Profile[];
  transactions: Transaction[];
  subscriptions: AdminSubscriptionRow[];
  lessons: AdminLessonRow[];
  liveSessions: AdminLiveSessionRow[];
  auditLogs: AdminAuditLog[];
}

export function AdminPanelClient({
  currentAdminId,
  holidayPeriods,
  subjects,
  profiles,
  transactions,
  subscriptions,
  lessons,
  liveSessions,
  auditLogs,
}: AdminPanelClientProps) {
  const router = useRouter();
  const [activeSection, setActiveSection] =
    useState<AdminSectionId>("overview");

  // Shared feedback & busy tracking
  const [busyId, setBusyId] = useState<string | null>(null);
  const { toasts, pushToast, dismissToast } = usePortalToasts();

  function setFeedback(
    next: { type: "error" | "success"; text: string } | null
  ) {
    if (next) pushToast(next.type, next.text);
  }

  // Student search filter
  const [studentQuery, setStudentQuery] = useState("");

  // Transaction filters (period, status, network, search)
  const [txQuery, setTxQuery] = useState("");
  const [txPeriodFilter, setTxPeriodFilter] = useState("all");
  const [txStatusFilter, setTxStatusFilter] = useState<
    "all" | "successful" | "pending" | "failed"
  >("all");
  const [txNetworkFilter, setTxNetworkFilter] = useState<
    "all" | "MTN" | "AIRTEL"
  >("all");

  // Manual subscription grant / revoke state
  const [grantStudentId, setGrantStudentId] = useState("");
  const [grantPeriodId, setGrantPeriodId] = useState(
    () =>
      holidayPeriods.find((p) => p.is_active)?.id ?? holidayPeriods[0]?.id ?? ""
  );
  const [grantSubjectIds, setGrantSubjectIds] = useState<string[]>([]);
  const [grantReason, setGrantReason] = useState("");
  const [pendingRevokeSub, setPendingRevokeSub] = useState<{
    id: string;
    studentName: string;
    subjectName: string;
    holidayPeriodName: string;
  } | null>(null);

  // User accounts search & role filter
  const [userSearchQuery, setUserSearchQuery] = useState("");
  const [userRoleFilter, setUserRoleFilter] = useState<
    "all" | "student" | "teacher" | "admin"
  >("all");

  // Security & Ops audit log search & category filter
  const [auditQuery, setAuditQuery] = useState("");
  const [auditCategoryFilter, setAuditCategoryFilter] = useState<
    "all" | "payments" | "users" | "holidays" | "moderation"
  >("all");

  // Holiday Period state
  const [newName, setNewName] = useState("");
  const [newStart, setNewStart] = useState("");
  const [newEnd, setNewEnd] = useState("");
  const [newPrice, setNewPrice] = useState(35000);
  const [newDiscount2, setNewDiscount2] = useState(10);
  const [newDiscount3, setNewDiscount3] = useState(15);
  const [newDiscount4, setNewDiscount4] = useState(25);
  const [newActive, setNewActive] = useState(true);
  const [priceDrafts, setPriceDrafts] = useState<Record<string, number>>(() => {
    const initial: Record<string, number> = {};
    holidayPeriods.forEach((p) => {
      initial[p.id] = p.base_price_ugx;
    });
    return initial;
  });
  const [editingPeriodId, setEditingPeriodId] = useState<string | null>(null);
  const [editPeriodName, setEditPeriodName] = useState("");
  const [editPeriodStart, setEditPeriodStart] = useState("");
  const [editPeriodEnd, setEditPeriodEnd] = useState("");
  const [editPeriodPrice, setEditPeriodPrice] = useState(35000);
  const [editDiscount2, setEditDiscount2] = useState(10);
  const [editDiscount3, setEditDiscount3] = useState(15);
  const [editDiscount4, setEditDiscount4] = useState(25);
  const [confirmDeletePeriodId, setConfirmDeletePeriodId] = useState<
    string | null
  >(null);

  // Add Teacher form state
  const [teacherName, setTeacherName] = useState("Science Teacher");
  const [teacherUsername, setTeacherUsername] = useState("");
  const [teacherPassword, setTeacherPassword] = useState("");
  const [showTeacherPassword, setShowTeacherPassword] = useState(false);

  // Reset/update existing teacher credentials state
  const [editingTeacherId, setEditingTeacherId] = useState<string | null>(null);
  const [editTeacherName, setEditTeacherName] = useState("");
  const [editTeacherUsername, setEditTeacherUsername] = useState("");
  const [editTeacherPassword, setEditTeacherPassword] = useState("");
  const [showEditTeacherPassword, setShowEditTeacherPassword] = useState(false);

  // Add Admin form state
  const [adminName, setAdminName] = useState("");
  const [adminEmail, setAdminEmail] = useState("");
  const [adminUsername, setAdminUsername] = useState("");
  const [adminPassword, setAdminPassword] = useState("");
  const [showAdminPassword, setShowAdminPassword] = useState(false);

  // Role change confirmation state
  const [pendingRoleChange, setPendingRoleChange] = useState<{
    profile: Profile;
    nextRole: UserRole;
  } | null>(null);

  // Derived data
  const students = useMemo(
    () => profiles.filter((p) => p.role === "student"),
    [profiles]
  );
  const teachers = useMemo(
    () => profiles.filter((p) => p.role === "teacher"),
    [profiles]
  );
  const admins = useMemo(
    () => profiles.filter((p) => p.role === "admin"),
    [profiles]
  );

  const profileById = useMemo(() => {
    const map = new Map<string, Profile>();
    profiles.forEach((p) => map.set(p.id, p));
    return map;
  }, [profiles]);

  const activePeriod = useMemo(
    () => holidayPeriods.find((p) => p.is_active) ?? holidayPeriods[0] ?? null,
    [holidayPeriods]
  );

  const totalRevenueUgx = useMemo(
    () =>
      transactions
        .filter((t) => t.status === "successful")
        .reduce((sum, t) => sum + t.amount_ugx, 0),
    [transactions]
  );

  const activeSubscriptions = useMemo(
    () =>
      subscriptions.filter((s) => s.status === "active" && s.is_active_period),
    [subscriptions]
  );

  const activeSubscriptionRowsByStudent = useMemo(() => {
    const map = new Map<string, AdminSubscriptionRow[]>();
    activeSubscriptions.forEach((s) => {
      const list = map.get(s.student_id) ?? [];
      list.push(s);
      map.set(s.student_id, list);
    });
    return map;
  }, [activeSubscriptions]);

  const paidTotalByStudent = useMemo(() => {
    const map = new Map<string, number>();
    transactions.forEach((tx) => {
      if (tx.status === "successful") {
        map.set(tx.student_id, (map.get(tx.student_id) ?? 0) + tx.amount_ugx);
      }
    });
    return map;
  }, [transactions]);

  const filteredStudents = useMemo(() => {
    const q = studentQuery.trim().toLowerCase();
    if (!q) return students;
    return students.filter(
      (s) =>
        s.full_name.toLowerCase().includes(q) ||
        (s.email ?? "").toLowerCase().includes(q) ||
        (s.phone_number ?? "").toLowerCase().includes(q)
    );
  }, [students, studentQuery]);

  const subjectById = useMemo(() => {
    const map = new Map<string, Subject>();
    subjects.forEach((s) => map.set(s.id, s));
    return map;
  }, [subjects]);

  const periodById = useMemo(() => {
    const map = new Map<string, HolidayPeriod>();
    holidayPeriods.forEach((p) => map.set(p.id, p));
    return map;
  }, [holidayPeriods]);

  const pendingTransactionsCount = useMemo(
    () => transactions.filter((t) => t.status === "pending").length,
    [transactions]
  );

  const filteredTransactions = useMemo(() => {
    const q = txQuery.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (txPeriodFilter !== "all" && tx.holiday_period_id !== txPeriodFilter) {
        return false;
      }
      if (txStatusFilter !== "all" && tx.status !== txStatusFilter) {
        return false;
      }
      if (txNetworkFilter !== "all" && tx.network !== txNetworkFilter) {
        return false;
      }
      if (!q) return true;
      const student = profileById.get(tx.student_id);
      return (
        tx.tx_ref.toLowerCase().includes(q) ||
        (tx.flw_tx_id ?? "").toLowerCase().includes(q) ||
        tx.phone_number.toLowerCase().includes(q) ||
        (student?.full_name ?? "").toLowerCase().includes(q) ||
        (student?.email ?? "").toLowerCase().includes(q)
      );
    });
  }, [
    transactions,
    txQuery,
    txPeriodFilter,
    txStatusFilter,
    txNetworkFilter,
    profileById,
  ]);

  const filteredTxSuccessfulUgx = useMemo(
    () =>
      filteredTransactions
        .filter((tx) => tx.status === "successful")
        .reduce((sum, tx) => sum + tx.amount_ugx, 0),
    [filteredTransactions]
  );

  const csvExportHref = useMemo(() => {
    const params = new URLSearchParams();
    if (txPeriodFilter !== "all") params.set("periodId", txPeriodFilter);
    if (txStatusFilter !== "all") params.set("status", txStatusFilter);
    if (txNetworkFilter !== "all") params.set("network", txNetworkFilter);
    if (txQuery.trim()) params.set("q", txQuery.trim());
    const qs = params.toString();
    return qs
      ? `/api/admin/transactions/export?${qs}`
      : "/api/admin/transactions/export";
  }, [txPeriodFilter, txStatusFilter, txNetworkFilter, txQuery]);

  const grantExistingSubjectIds = useMemo(() => {
    const set = new Set<string>();
    if (!grantStudentId || !grantPeriodId) return set;
    subscriptions.forEach((sub) => {
      if (
        sub.student_id === grantStudentId &&
        sub.holiday_period_id === grantPeriodId &&
        sub.status === "active"
      ) {
        set.add(sub.subject_id);
      }
    });
    return set;
  }, [subscriptions, grantStudentId, grantPeriodId]);

  const filteredAllUsers = useMemo(() => {
    const q = userSearchQuery.trim().toLowerCase();
    return profiles.filter((p) => {
      if (userRoleFilter !== "all" && p.role !== userRoleFilter) {
        return false;
      }
      if (!q) return true;
      return (
        p.full_name.toLowerCase().includes(q) ||
        (p.email ?? "").toLowerCase().includes(q) ||
        (p.username ?? "").toLowerCase().includes(q) ||
        (p.phone_number ?? "").toLowerCase().includes(q)
      );
    });
  }, [profiles, userSearchQuery, userRoleFilter]);

  const filteredAuditLogs = useMemo(() => {
    const q = auditQuery.trim().toLowerCase();
    return auditLogs.filter((entry) => {
      if (auditCategoryFilter !== "all") {
        if (
          auditCategoryFilter === "payments" &&
          !entry.action.startsWith("payment.") &&
          !entry.action.startsWith("subscription.")
        ) {
          return false;
        }
        if (
          auditCategoryFilter === "users" &&
          !entry.action.startsWith("user.")
        ) {
          return false;
        }
        if (
          auditCategoryFilter === "holidays" &&
          !entry.action.startsWith("holiday.")
        ) {
          return false;
        }
        if (
          auditCategoryFilter === "moderation" &&
          !entry.action.startsWith("moderation.")
        ) {
          return false;
        }
      }
      if (!q) return true;
      return (
        entry.actor_name.toLowerCase().includes(q) ||
        entry.action.toLowerCase().includes(q) ||
        entry.summary.toLowerCase().includes(q) ||
        (entry.target_id ?? "").toLowerCase().includes(q)
      );
    });
  }, [auditLogs, auditQuery, auditCategoryFilter]);

  const lessonCountsByTeacher = useMemo(() => {
    const map = new Map<string, number>();
    lessons.forEach((l) => map.set(l.teacher_id, (map.get(l.teacher_id) ?? 0) + 1));
    return map;
  }, [lessons]);

  const sessionCountsByTeacher = useMemo(() => {
    const map = new Map<string, number>();
    liveSessions.forEach((ls) =>
      map.set(ls.teacher_id, (map.get(ls.teacher_id) ?? 0) + 1)
    );
    return map;
  }, [liveSessions]);

  const navItems: {
    id: AdminSectionId;
    label: string;
    icon: typeof LayoutDashboard;
    badge?: string | number;
  }[] = [
    { id: "overview", label: "Overview", icon: LayoutDashboard },
    {
      id: "students",
      label: "Students & Payments",
      icon: Users,
      badge:
        pendingTransactionsCount > 0
          ? `${students.length} • ${pendingTransactionsCount} pend`
          : students.length,
    },
    {
      id: "teachers",
      label: "Teachers & Moderation",
      icon: BookOpen,
      badge: lessons.length + liveSessions.length,
    },
    {
      id: "holidays",
      label: "Holiday Periods",
      icon: CalendarRange,
      badge: holidayPeriods.length,
    },
    {
      id: "access",
      label: "Admins & User Roles",
      icon: ShieldPlus,
      badge: profiles.length,
    },
    {
      id: "audit",
      label: "Security & Ops Log",
      icon: History,
      badge: auditLogs.length,
    },
  ];

  // Handlers
  async function handleCreatePeriod(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFeedback(null);
    setBusyId("create-period");

    try {
      const res = await fetch("/api/admin/holiday-periods", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newName,
          startDate: newStart,
          endDate: newEnd,
          basePriceUgx: Number(newPrice),
          discount2Percent: Number(newDiscount2),
          discount3Percent: Number(newDiscount3),
          discount4Percent: Number(newDiscount4),
          isActive: newActive,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || "Failed to create holiday period.");
      }
      setNewName("");
      setNewStart("");
      setNewEnd("");
      setFeedback({ type: "success", text: "Holiday period created." });
      router.refresh();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Request failed.",
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleUpdatePeriod(
    id: string,
    payload: {
      name?: string;
      startDate?: string;
      endDate?: string;
      basePriceUgx?: number;
      discount2Percent?: number;
      discount3Percent?: number;
      discount4Percent?: number;
      isActive?: boolean;
    }
  ) {
    setFeedback(null);
    setBusyId(id);
    try {
      const res = await fetch("/api/admin/holiday-periods", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, ...payload }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || "Failed to update holiday period.");
      }
      setEditingPeriodId(null);
      setFeedback({ type: "success", text: "Holiday period updated." });
      router.refresh();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Update failed.",
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleDeletePeriod(id: string) {
    setFeedback(null);
    setBusyId(`del-period:${id}`);
    try {
      const res = await fetch(
        `/api/admin/holiday-periods?id=${encodeURIComponent(id)}`,
        { method: "DELETE" }
      );
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || "Failed to delete holiday period.");
      }
      setConfirmDeletePeriodId(null);
      if (editingPeriodId === id) setEditingPeriodId(null);
      setFeedback({ type: "success", text: "Holiday period deleted." });
      router.refresh();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Delete failed.",
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleRoleChange(profileId: string, role: UserRole) {
    setFeedback(null);
    setBusyId(`role:${profileId}`);
    try {
      const res = await fetch("/api/admin/users/role", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profileId, role }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || "Failed to change role.");
      }
      setPendingRoleChange(null);
      setFeedback({ type: "success", text: `Updated role to ${role}.` });
      router.refresh();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Role update failed.",
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleCreateTeacher(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFeedback(null);
    setBusyId("create-teacher");
    try {
      const res = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          role: "teacher",
          fullName: teacherName.trim(),
          username: teacherUsername.trim(),
          password: teacherPassword,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || "Failed to create teacher login.");
      }
      setTeacherUsername("");
      setTeacherPassword("");
      setFeedback({
        type: "success",
        text: "Teacher Studio login created. Teachers can sign in on the main Sign In page using their username and password.",
      });
      router.refresh();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to create teacher.",
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleUpdateTeacherCreds(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editingTeacherId) return;
    setFeedback(null);
    setBusyId(`edit-teacher:${editingTeacherId}`);
    try {
      const res = await fetch("/api/admin/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          profileId: editingTeacherId,
          fullName: editTeacherName.trim() || undefined,
          username: editTeacherUsername.trim() || undefined,
          password: editTeacherPassword || undefined,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || "Failed to update teacher credentials.");
      }
      setEditingTeacherId(null);
      setEditTeacherPassword("");
      setFeedback({
        type: "success",
        text: "Teacher Studio credentials updated.",
      });
      router.refresh();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Update failed.",
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleCreateAdmin(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFeedback(null);
    setBusyId("create-admin");
    try {
      const res = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          role: "admin",
          fullName: adminName.trim(),
          email: adminEmail.trim(),
          username: adminUsername.trim() || undefined,
          password: adminPassword,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || "Failed to add administrator.");
      }
      setAdminName("");
      setAdminEmail("");
      setAdminUsername("");
      setAdminPassword("");
      setFeedback({
        type: "success",
        text: "New administrator account added.",
      });
      router.refresh();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to add admin.",
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleToggleLessonPublish(lesson: AdminLessonRow) {
    setFeedback(null);
    setBusyId(`lesson-pub:${lesson.id}`);
    try {
      const res = await fetch("/api/admin/moderation", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "lesson",
          id: lesson.id,
          isPublished: !lesson.is_published,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || "Failed to update lesson visibility.");
      }
      setFeedback({
        type: "success",
        text: lesson.is_published
          ? `Hidden "${lesson.title}" from students.`
          : `Published "${lesson.title}".`,
      });
      router.refresh();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Moderation update failed.",
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleDeleteModeratedItem(
    type: "lesson" | "live_session",
    id: string,
    title: string
  ) {
    setFeedback(null);
    setBusyId(`del:${type}:${id}`);
    try {
      const res = await fetch(
        `/api/admin/moderation?type=${encodeURIComponent(type)}&id=${encodeURIComponent(id)}`,
        { method: "DELETE" }
      );
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || "Delete failed.");
      }
      setFeedback({
        type: "success",
        text: `Removed "${title}".`,
      });
      router.refresh();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Delete failed.",
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleReconcileTransaction(tx: Transaction) {
    setFeedback(null);
    setBusyId(`reconcile:${tx.id}`);
    try {
      const res = await fetch("/api/admin/transactions/reconcile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ transactionId: tx.id }),
      });
      const data = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) {
        throw new Error(data.error || "Flutterwave verification failed.");
      }
      setFeedback({
        type: "success",
        text: data.message || `Re-verified ${tx.tx_ref} with Flutterwave.`,
      });
      router.refresh();
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Could not reconcile transaction.",
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleManualGrant(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFeedback(null);
    if (!grantStudentId || !grantPeriodId || grantSubjectIds.length === 0) {
      setFeedback({
        type: "error",
        text: "Select a student, holiday term, and at least one subject to grant.",
      });
      return;
    }

    setBusyId("manual-grant");
    try {
      const res = await fetch("/api/admin/subscriptions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          studentId: grantStudentId,
          holidayPeriodId: grantPeriodId,
          subjectIds: grantSubjectIds,
          reason: grantReason.trim() || undefined,
        }),
      });
      const data = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) {
        throw new Error(data.error || "Failed to grant subject access.");
      }
      setGrantSubjectIds([]);
      setGrantReason("");
      setFeedback({
        type: "success",
        text: data.message || "Subject access granted.",
      });
      router.refresh();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Grant failed.",
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleRevokeSubscription(subscriptionId: string) {
    setFeedback(null);
    setBusyId(`revoke-sub:${subscriptionId}`);
    try {
      const res = await fetch(
        `/api/admin/subscriptions?id=${encodeURIComponent(subscriptionId)}`,
        { method: "DELETE" }
      );
      const data = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) {
        throw new Error(data.error || "Failed to revoke subject access.");
      }
      setPendingRevokeSub(null);
      setFeedback({
        type: "success",
        text: data.message || "Subject access revoked.",
      });
      router.refresh();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Revoke failed.",
      });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:gap-8">
      {/* Sidebar Navigation */}
      <aside className="w-full shrink-0 lg:sticky lg:top-6 lg:w-64">
        <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-xs">
          <div className="mb-2 hidden px-3 pt-1 font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400 lg:block">
            Admin Workspace
          </div>
          <nav className="flex gap-1.5 overflow-x-auto pb-1 lg:flex-col lg:gap-1 lg:pb-0">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveSection(item.id)}
                  className={`flex shrink-0 items-center justify-between gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-semibold transition cursor-pointer ${
                    isActive
                      ? "bg-[#0F172A] text-white"
                      : "text-slate-600 hover:bg-slate-100 hover:text-[#0F172A]"
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        isActive ? "text-[#0D9488]" : "text-slate-400"
                      }`}
                    />
                    <span>{item.label}</span>
                  </span>
                  {item.badge !== undefined && (
                    <span
                      className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                        isActive
                          ? "bg-white/15 text-white"
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {activePeriod && (
            <div className="mt-4 hidden rounded-xl border border-slate-200 bg-[#F8FAFC] p-3 text-xs lg:block">
              <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#0D9488]">
                Active Term
              </div>
              <div className="mt-1 font-bold text-[#0F172A]">
                {activePeriod.name}
              </div>
              <div className="mt-0.5 font-mono text-[11px] text-slate-500">
                {formatUgx(activePeriod.base_price_ugx)} / subject
              </div>
              <div className="mt-1 font-mono text-[10px] text-slate-500">
                Bundle discounts: {activePeriod.discount_2_percent ?? 10}% /{" "}
                {activePeriod.discount_3_percent ?? 15}% /{" "}
                {activePeriod.discount_4_percent ?? 25}%
              </div>
            </div>
          )}
        </div>
      </aside>

      {/* Main Panel Content */}
      <div className="min-w-0 flex-1 space-y-7">
        {/* OVERVIEW */}
        {activeSection === "overview" && (
          <div className="space-y-6">
            <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <div className="rounded-2xl border border-slate-200 bg-[#0F172A] p-5 text-white">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-slate-300">
                    Verified MoMo Revenue
                  </span>
                  <Coins className="h-4 w-4 text-[#0D9488]" />
                </div>
                <div className="mt-2 font-mono text-2xl font-extrabold">
                  {formatUgx(totalRevenueUgx)}
                </div>
                <div className="mt-1 font-mono text-[11px] text-slate-400">
                  {transactions.filter((t) => t.status === "successful").length}{" "}
                  paid transactions
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-slate-500">
                    Students &amp; Enrollments
                  </span>
                  <Users className="h-4 w-4 text-[#0D9488]" />
                </div>
                <div className="mt-2 font-mono text-2xl font-extrabold text-[#0F172A]">
                  {students.length}
                </div>
                <div className="mt-1 font-mono text-[11px] text-slate-500">
                  {activeSubscriptions.length} active subject unlocks
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-slate-500">
                    Teachers &amp; Content
                  </span>
                  <GraduationCap className="h-4 w-4 text-[#0D9488]" />
                </div>
                <div className="mt-2 font-mono text-2xl font-extrabold text-[#0F172A]">
                  {lessons.length} lessons
                </div>
                <div className="mt-1 font-mono text-[11px] text-slate-500">
                  {teachers.length} teacher login(s) • {liveSessions.length} live
                  sessions
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-slate-500">
                    Admins &amp; Terms
                  </span>
                  <Shield className="h-4 w-4 text-[#0D9488]" />
                </div>
                <div className="mt-2 font-mono text-2xl font-extrabold text-[#0F172A]">
                  {admins.length} admin(s)
                </div>
                <div className="mt-1 font-mono text-[11px] text-slate-500">
                  {holidayPeriods.length} holiday periods configured
                </div>
              </div>
            </section>

            <section className="grid grid-cols-1 gap-6 xl:grid-cols-2">
              {/* Recent Student Activity */}
              <div className="rounded-2xl border border-slate-200 bg-white p-6">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-bold text-[#0F172A]">
                    Recent Student Transactions
                  </h2>
                  <button
                    type="button"
                    onClick={() => setActiveSection("students")}
                    className="text-xs font-semibold text-[#0D9488] hover:underline cursor-pointer"
                  >
                    View all →
                  </button>
                </div>
                {transactions.length === 0 ? (
                  <p className="mt-4 text-xs text-slate-500">
                    No Mobile Money transactions recorded yet.
                  </p>
                ) : (
                  <div className="mt-4 divide-y divide-slate-100 text-xs">
                    {transactions.slice(0, 6).map((tx) => {
                      const student = profileById.get(tx.student_id);
                      return (
                        <div
                          key={tx.id}
                          className="flex items-center justify-between gap-3 py-3"
                        >
                          <div className="min-w-0">
                            <div className="truncate font-semibold text-[#0F172A]">
                              {student?.full_name || student?.email || tx.phone_number}
                            </div>
                            <div className="truncate font-mono text-[11px] text-slate-500">
                              {tx.tx_ref} • {tx.subject_ids.length} subject(s)
                            </div>
                          </div>
                          <div className="shrink-0 text-right">
                            <div className="font-mono font-bold text-[#0F172A]">
                              {formatUgx(tx.amount_ugx)}
                            </div>
                            <span
                              className={`font-mono text-[10px] font-bold uppercase ${
                                tx.status === "successful"
                                  ? "text-[#0D9488]"
                                  : tx.status === "failed"
                                    ? "text-[#E40000]"
                                    : "text-amber-600"
                              }`}
                            >
                              {tx.status}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Recent Teacher Content */}
              <div className="rounded-2xl border border-slate-200 bg-white p-6">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-bold text-[#0F172A]">
                    Recent Teacher Uploads &amp; Live Sessions
                  </h2>
                  <button
                    type="button"
                    onClick={() => setActiveSection("teachers")}
                    className="text-xs font-semibold text-[#0D9488] hover:underline cursor-pointer"
                  >
                    Moderate →
                  </button>
                </div>
                {lessons.length === 0 && liveSessions.length === 0 ? (
                  <p className="mt-4 text-xs text-slate-500">
                    No lessons or live sessions uploaded by teachers yet.
                  </p>
                ) : (
                  <div className="mt-4 divide-y divide-slate-100 text-xs">
                    {lessons.slice(0, 4).map((lesson) => (
                      <div
                        key={lesson.id}
                        className="flex items-center justify-between gap-3 py-3"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-semibold text-[#0F172A]">
                            {lesson.title}
                          </div>
                          <div className="truncate font-mono text-[11px] text-slate-500">
                            {lesson.subject_name} • by {lesson.teacher_name}
                          </div>
                        </div>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
                            lesson.is_published
                              ? "bg-[#0D9488]/10 text-[#0F766E]"
                              : "bg-amber-100 text-amber-800"
                          }`}
                        >
                          {lesson.is_published ? "PUBLISHED" : "HIDDEN"}
                        </span>
                      </div>
                    ))}
                    {liveSessions.slice(0, 2).map((ls) => (
                      <div
                        key={ls.id}
                        className="flex items-center justify-between gap-3 py-3"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-semibold text-[#0F172A]">
                            Live: {ls.title}
                          </div>
                          <div className="truncate font-mono text-[11px] text-slate-500">
                            {ls.subject_name} •{" "}
                            {new Date(ls.scheduled_at).toLocaleString("en-UG")}
                          </div>
                        </div>
                        <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-bold text-slate-700">
                          LIVE
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          </div>
        )}

        {/* STUDENTS, MANUAL GRANTS & PAYMENTS */}
        {activeSection === "students" && (
          <div className="space-y-6">
            {/* Manual Subject Access Grant Card */}
            <section className="rounded-2xl border border-slate-200 bg-white p-6">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <ShieldPlus className="h-4 w-4 text-[#0D9488]" />
                    <h2 className="text-base font-bold text-[#0F172A]">
                      Manual Subject Access Grant (Support / Offline Credits)
                    </h2>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Unlock subjects immediately for students who paid via
                    support or experienced delayed carrier confirmations. Every
                    grant is recorded in the Security &amp; Ops Log.
                  </p>
                </div>
              </div>

              {students.length === 0 ? (
                <p className="mt-4 text-xs text-slate-500">
                  No student accounts registered yet.
                </p>
              ) : (
                <form onSubmit={handleManualGrant} className="mt-4 space-y-4">
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                    <div>
                      <label className={ADMIN_LABEL_CLASS}>Student</label>
                      <select
                        required
                        value={grantStudentId}
                        onChange={(e) => setGrantStudentId(e.target.value)}
                        className={ADMIN_INPUT_CLASS}
                      >
                        <option value="">Choose a student...</option>
                        {students.map((st) => (
                          <option key={st.id} value={st.id}>
                            {st.full_name || "Unnamed"} ({st.email || st.phone_number || st.id.slice(0, 8)})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className={ADMIN_LABEL_CLASS}>Holiday Term</label>
                      <select
                        required
                        value={grantPeriodId}
                        onChange={(e) => setGrantPeriodId(e.target.value)}
                        className={ADMIN_INPUT_CLASS}
                      >
                        {holidayPeriods.map((hp) => (
                          <option key={hp.id} value={hp.id}>
                            {hp.name} {hp.is_active ? "(Active)" : ""}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className={ADMIN_LABEL_CLASS}>
                        Support Note / Receipt Ref (Optional)
                      </label>
                      <input
                        type="text"
                        maxLength={240}
                        value={grantReason}
                        onChange={(e) => setGrantReason(e.target.value)}
                        placeholder="e.g. Verified MTN MoMo ref 0772..."
                        className={ADMIN_INPUT_CLASS}
                      />
                    </div>
                  </div>

                  <div>
                    <div className="mb-2 flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-600">
                        Select Subjects to Unlock
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setGrantSubjectIds(subjects.map((subj) => subj.id))
                        }
                        className="text-xs font-bold text-[#0D9488] hover:underline cursor-pointer"
                      >
                        Select all 4 subjects
                      </button>
                    </div>
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                      {subjects.map((subj) => {
                        const checked = grantSubjectIds.includes(subj.id);
                        const alreadyActive = grantExistingSubjectIds.has(
                          subj.id
                        );
                        return (
                          <button
                            key={subj.id}
                            type="button"
                            onClick={() =>
                              setGrantSubjectIds((prev) =>
                                prev.includes(subj.id)
                                  ? prev.filter((id) => id !== subj.id)
                                  : [...prev, subj.id]
                              )
                            }
                            className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left text-xs font-semibold transition cursor-pointer ${
                              checked
                                ? "border-[#0D9488] bg-[#0D9488]/10 text-[#0F172A]"
                                : "border-slate-200 bg-[#F8FAFC] text-slate-700 hover:border-slate-300"
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="truncate font-bold">
                                {subj.name}
                              </div>
                              {alreadyActive && (
                                <div className="font-mono text-[10px] text-[#0F766E]">
                                  Already unlocked
                                </div>
                              )}
                            </div>
                            <span
                              className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border ${
                                checked
                                  ? "border-[#0D9488] bg-[#0D9488] text-white"
                                  : "border-slate-300 bg-white text-transparent"
                              }`}
                            >
                              <Check className="h-3.5 w-3.5" />
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={
                        busyId === "manual-grant" ||
                        !grantStudentId ||
                        !grantPeriodId ||
                        grantSubjectIds.length === 0
                      }
                      className="inline-flex items-center gap-2 rounded-xl bg-[#0D9488] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-[#0F766E] disabled:opacity-60 cursor-pointer"
                    >
                      {busyId === "manual-grant" ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <ShieldPlus className="h-3.5 w-3.5" />
                      )}
                      Grant Subject Access ({grantSubjectIds.length})
                    </button>
                  </div>
                </form>
              )}
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-6">
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <div>
                  <h2 className="text-base font-bold text-[#0F172A]">
                    Student Directory &amp; Subject Enrollments ({students.length})
                  </h2>
                  <p className="text-xs text-slate-500">
                    Active holiday term subject unlocks (click × on a pill to
                    revoke access) and verified payments per student.
                  </p>
                </div>
                <div className="relative w-full sm:w-80">
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="search"
                    value={studentQuery}
                    onChange={(e) => setStudentQuery(e.target.value)}
                    placeholder="Search student name, email, phone..."
                    className="w-full rounded-xl border border-slate-300 bg-[#F8FAFC] py-2.5 pl-10 pr-4 text-sm text-[#0F172A] placeholder:text-slate-400 focus:border-[#0D9488] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20"
                  />
                </div>
              </div>

              {pendingRevokeSub && (
                <div className="mt-4 flex flex-col justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-900 sm:flex-row sm:items-center">
                  <div>
                    <strong>Confirm Access Revocation:</strong> Remove{" "}
                    <span className="font-mono font-bold">
                      {pendingRevokeSub.subjectName}
                    </span>{" "}
                    from <strong>{pendingRevokeSub.studentName}</strong> (
                    {pendingRevokeSub.holidayPeriodName})?
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setPendingRevokeSub(null)}
                      className="rounded-lg border border-red-200 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={busyId === `revoke-sub:${pendingRevokeSub.id}`}
                      onClick={() =>
                        handleRevokeSubscription(pendingRevokeSub.id)
                      }
                      className="rounded-lg bg-[#E40000] px-3 py-1.5 font-bold text-white hover:bg-red-700 disabled:opacity-60 cursor-pointer"
                    >
                      {busyId === `revoke-sub:${pendingRevokeSub.id}`
                        ? "Revoking..."
                        : "Confirm Revoke"}
                    </button>
                  </div>
                </div>
              )}

              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[720px] text-left text-xs">
                  <thead className="border-b border-slate-200 bg-[#F8FAFC] text-[11px] uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Student</th>
                      <th className="px-4 py-3">Contact</th>
                      <th className="px-4 py-3">Active Subjects</th>
                      <th className="px-4 py-3">Total Paid</th>
                      <th className="px-4 py-3 text-right">Access</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredStudents.length === 0 ? (
                      <tr>
                        <td
                          colSpan={5}
                          className="px-4 py-6 text-center text-slate-500"
                        >
                          No matching students found.
                        </td>
                      </tr>
                    ) : (
                      filteredStudents.map((s) => {
                        const studentSubs =
                          activeSubscriptionRowsByStudent.get(s.id) ?? [];
                        const paidUgx = paidTotalByStudent.get(s.id) ?? 0;
                        const studentDisplay =
                          s.full_name || s.email || "Student";
                        return (
                          <tr key={s.id}>
                            <td className="px-4 py-3">
                              <div className="font-semibold text-[#0F172A]">
                                {s.full_name || "Unnamed Student"}
                              </div>
                              <div className="font-mono text-[11px] text-slate-500">
                                Joined{" "}
                                {new Date(s.created_at).toLocaleDateString(
                                  "en-UG"
                                )}
                              </div>
                            </td>
                            <td className="px-4 py-3 font-mono text-slate-600">
                              <div>{s.email || "—"}</div>
                              <div className="text-[11px] text-slate-400">
                                {s.phone_number || "No MoMo number"}
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              {studentSubs.length === 0 ? (
                                <span className="text-slate-400">
                                  No active unlock yet
                                </span>
                              ) : (
                                <div className="flex flex-wrap gap-1.5">
                                  {studentSubs.map((sub) => (
                                    <span
                                      key={sub.id}
                                      className="inline-flex items-center gap-1 rounded-md bg-[#0D9488]/10 px-2 py-0.5 font-mono text-[10px] font-bold text-[#0F766E]"
                                    >
                                      {sub.subject_name}
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setPendingRevokeSub({
                                            id: sub.id,
                                            studentName: studentDisplay,
                                            subjectName: sub.subject_name,
                                            holidayPeriodName:
                                              sub.holiday_period_name,
                                          })
                                        }
                                        aria-label={`Revoke ${sub.subject_name} for ${studentDisplay}`}
                                        title={`Revoke ${sub.subject_name}`}
                                        className="rounded p-0.5 text-[#0F766E] transition hover:bg-red-100 hover:text-[#E40000] cursor-pointer"
                                      >
                                        <X className="h-2.5 w-2.5" />
                                      </button>
                                    </span>
                                  ))}
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-3 font-mono font-bold text-[#0F172A]">
                              {formatUgx(paidUgx)}
                            </td>
                            <td className="px-4 py-3 text-right">
                              <button
                                type="button"
                                onClick={() => {
                                  setGrantStudentId(s.id);
                                  if (activePeriod) {
                                    setGrantPeriodId(activePeriod.id);
                                  }
                                }}
                                className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-[#0F172A] hover:bg-slate-100 cursor-pointer"
                              >
                                Grant Subjects
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Transactions Table with Search, Filters, Re-verify & CSV Export */}
            <section className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <div>
                  <h2 className="text-base font-bold text-[#0F172A]">
                    Mobile Money Transactions ({filteredTransactions.length}
                    {filteredTransactions.length !== transactions.length
                      ? ` of ${transactions.length}`
                      : ""}
                    )
                  </h2>
                  <p className="text-xs text-slate-500">
                    Filtered verified revenue:{" "}
                    <strong className="font-mono text-[#0F172A]">
                      {formatUgx(filteredTxSuccessfulUgx)}
                    </strong>
                    {pendingTransactionsCount > 0 && (
                      <span className="ml-2 font-mono text-amber-700">
                        • {pendingTransactionsCount} pending reconciliation
                      </span>
                    )}
                  </p>
                </div>

                <a
                  href={csvExportHref}
                  download
                  className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#0F172A] px-3.5 py-2 text-xs font-bold text-white transition hover:bg-slate-800"
                >
                  <Download className="h-3.5 w-3.5 text-[#0D9488]" />
                  Export CSV
                </a>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="search"
                    value={txQuery}
                    onChange={(e) => setTxQuery(e.target.value)}
                    placeholder="Ref, Flutterwave ID, phone, student..."
                    className="w-full rounded-xl border border-slate-300 bg-[#F8FAFC] py-2 pl-9 pr-3 text-xs text-[#0F172A] placeholder:text-slate-400 focus:border-[#0D9488] focus:bg-white focus:outline-none"
                  />
                </div>

                <select
                  aria-label="Filter transactions by holiday period"
                  value={txPeriodFilter}
                  onChange={(e) => setTxPeriodFilter(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-[#F8FAFC] px-3 py-2 text-xs text-[#0F172A] focus:border-[#0D9488] focus:outline-none"
                >
                  <option value="all">All Holiday Periods</option>
                  {holidayPeriods.map((hp) => (
                    <option key={hp.id} value={hp.id}>
                      {hp.name}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Filter transactions by payment status"
                  value={txStatusFilter}
                  onChange={(e) =>
                    setTxStatusFilter(
                      e.target.value as
                        | "all"
                        | "successful"
                        | "pending"
                        | "failed"
                    )
                  }
                  className="w-full rounded-xl border border-slate-300 bg-[#F8FAFC] px-3 py-2 text-xs text-[#0F172A] focus:border-[#0D9488] focus:outline-none"
                >
                  <option value="all">All Statuses</option>
                  <option value="successful">Successful</option>
                  <option value="pending">Pending</option>
                  <option value="failed">Failed</option>
                </select>

                <select
                  aria-label="Filter transactions by network"
                  value={txNetworkFilter}
                  onChange={(e) =>
                    setTxNetworkFilter(
                      e.target.value as "all" | "MTN" | "AIRTEL"
                    )
                  }
                  className="w-full rounded-xl border border-slate-300 bg-[#F8FAFC] px-3 py-2 text-xs text-[#0F172A] focus:border-[#0D9488] focus:outline-none"
                >
                  <option value="all">All Networks (MTN &amp; Airtel)</option>
                  <option value="MTN">MTN MoMo</option>
                  <option value="AIRTEL">Airtel Money</option>
                </select>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full min-w-[820px] text-left text-xs">
                  <thead className="border-b border-slate-200 bg-[#F8FAFC] text-[11px] uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Date &amp; Reference</th>
                      <th className="px-4 py-3">Student</th>
                      <th className="px-4 py-3">Term &amp; Subjects</th>
                      <th className="px-4 py-3">Network &amp; Phone</th>
                      <th className="px-4 py-3">Amount</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Reconcile</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredTransactions.length === 0 ? (
                      <tr>
                        <td
                          colSpan={7}
                          className="px-4 py-6 text-center text-slate-500"
                        >
                          {transactions.length === 0
                            ? "No transactions yet."
                            : "No transactions match the active filters."}
                        </td>
                      </tr>
                    ) : (
                      filteredTransactions.map((tx) => {
                        const student = profileById.get(tx.student_id);
                        const term = periodById.get(tx.holiday_period_id);
                        const subjNames = tx.subject_ids
                          .map((id) => subjectById.get(id)?.name ?? "Subject")
                          .join(", ");
                        const isReconciling = busyId === `reconcile:${tx.id}`;
                        return (
                          <tr key={tx.id}>
                            <td className="px-4 py-3">
                              <div className="font-mono font-semibold text-[#0F172A]">
                                {tx.tx_ref}
                              </div>
                              <div className="font-mono text-[10px] text-slate-400">
                                {new Date(tx.created_at).toLocaleString(
                                  "en-UG"
                                )}
                                {tx.flw_tx_id ? ` • FLW #${tx.flw_tx_id}` : ""}
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <div className="font-semibold text-slate-700">
                                {student?.full_name || "Student"}
                              </div>
                              <div className="font-mono text-[10px] text-slate-400">
                                {student?.email || "—"}
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <div className="font-medium text-slate-700">
                                {term?.name ?? "Holiday Term"}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                {subjNames}
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-1.5">
                                <span
                                  className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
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
                              </div>
                            </td>
                            <td className="px-4 py-3 font-mono font-bold text-[#0F172A]">
                              {formatUgx(tx.amount_ugx)}
                            </td>
                            <td className="px-4 py-3">
                              <span
                                className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                                  tx.status === "successful"
                                    ? "bg-teal-50 text-[#0F766E]"
                                    : tx.status === "failed"
                                      ? "bg-red-50 text-[#E40000]"
                                      : "bg-amber-100 text-amber-800"
                                }`}
                              >
                                {tx.status}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-right">
                              {tx.status !== "successful" ? (
                                <button
                                  type="button"
                                  disabled={isReconciling}
                                  onClick={() => handleReconcileTransaction(tx)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#0F172A] transition hover:bg-slate-100 disabled:opacity-60 cursor-pointer"
                                >
                                  {isReconciling ? (
                                    <Loader2 className="h-3 w-3 animate-spin" />
                                  ) : (
                                    <RefreshCw className="h-3 w-3 text-[#0D9488]" />
                                  )}
                                  Re-verify
                                </button>
                              ) : (
                                <span className="font-mono text-[10px] text-slate-400">
                                  Settled
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}

        {/* TEACHERS & CONTENT MODERATION */}
        {activeSection === "teachers" && (
          <div className="space-y-6">
            {/* Teacher Accounts Summary */}
            <section className="rounded-2xl border border-slate-200 bg-white p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-[#0F172A]">
                    Teacher Accounts ({teachers.length})
                  </h2>
                  <p className="text-xs text-slate-500">
                    Manage Teacher Studio login credentials under{" "}
                    <span className="font-semibold">
                      Admins &amp; Teacher Access
                    </span>
                    . Teachers cannot access the Admin Console.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveSection("access")}
                  className="rounded-xl bg-[#0F172A] px-3.5 py-2 text-xs font-bold text-white transition hover:bg-slate-800 cursor-pointer"
                >
                  Manage Teacher Login
                </button>
              </div>

              {teachers.length === 0 ? (
                <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
                  No Teacher Studio account has been created yet. Go to{" "}
                  <button
                    type="button"
                    onClick={() => setActiveSection("access")}
                    className="font-bold underline cursor-pointer"
                  >
                    Admins &amp; Teacher Access
                  </button>{" "}
                  to create the teacher username and password.
                </div>
              ) : (
                <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
                  {teachers.map((t) => (
                    <div
                      key={t.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-[#0F172A]">
                          {t.full_name || "Teacher Studio"}
                        </div>
                        <div className="mt-0.5 font-mono text-[11px] text-slate-600">
                          Username:{" "}
                          <span className="font-bold text-[#0D9488]">
                            {t.username || t.email}
                          </span>
                        </div>
                      </div>
                      <div className="text-right font-mono text-[11px] text-slate-600">
                        <div>{lessonCountsByTeacher.get(t.id) ?? 0} lessons</div>
                        <div>
                          {sessionCountsByTeacher.get(t.id) ?? 0} live sessions
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Lessons Moderation */}
            <section className="rounded-2xl border border-slate-200 bg-white p-6">
              <h2 className="text-base font-bold text-[#0F172A]">
                Lessons Moderation ({lessons.length})
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Hide or permanently remove uploaded lessons across all subjects.
              </p>

              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[640px] text-left text-xs">
                  <thead className="border-b border-slate-200 bg-[#F8FAFC] text-[11px] uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Subject &amp; Topic</th>
                      <th className="px-4 py-3">Teacher</th>
                      <th className="px-4 py-3">Media</th>
                      <th className="px-4 py-3">Visibility</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {lessons.length === 0 ? (
                      <tr>
                        <td
                          colSpan={5}
                          className="px-4 py-6 text-center text-slate-500"
                        >
                          No lessons uploaded yet.
                        </td>
                      </tr>
                    ) : (
                      lessons.map((lesson) => (
                        <tr key={lesson.id}>
                          <td className="px-4 py-3">
                            <div className="font-semibold text-[#0F172A]">
                              #{lesson.topic_order} {lesson.title}
                            </div>
                            <div className="font-mono text-[11px] text-[#0D9488]">
                              {lesson.subject_name}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-slate-600">
                            {lesson.teacher_name}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap gap-1.5 font-mono text-[10px]">
                              {lesson.video_url && (
                                <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-0.5 font-semibold text-slate-700">
                                  <Video className="h-3 w-3" />
                                  Video
                                </span>
                              )}
                              {lesson.pdf_url && (
                                <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-0.5 font-semibold text-slate-700">
                                  <FileText className="h-3 w-3" />
                                  PDF
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
                                lesson.is_published
                                  ? "bg-[#0D9488]/10 text-[#0F766E]"
                                  : "bg-amber-100 text-amber-800"
                              }`}
                            >
                              {lesson.is_published ? "PUBLISHED" : "HIDDEN"}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                disabled={busyId === `lesson-pub:${lesson.id}`}
                                onClick={() => handleToggleLessonPublish(lesson)}
                                className="rounded-lg border border-slate-300 px-2.5 py-1 text-[11px] font-semibold text-[#0F172A] hover:bg-slate-100 cursor-pointer"
                              >
                                {lesson.is_published ? "Hide" : "Publish"}
                              </button>
                              <button
                                type="button"
                                disabled={
                                  busyId === `del:lesson:${lesson.id}`
                                }
                                onClick={() =>
                                  handleDeleteModeratedItem(
                                    "lesson",
                                    lesson.id,
                                    lesson.title
                                  )
                                }
                                aria-label={`Delete lesson ${lesson.title}`}
                                className="rounded-lg border border-red-200 p-1.5 text-[#E40000] hover:bg-red-50 cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Live Sessions Moderation */}
            <section className="rounded-2xl border border-slate-200 bg-white p-6">
              <h2 className="text-base font-bold text-[#0F172A]">
                Live Revision Sessions ({liveSessions.length})
              </h2>
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[640px] text-left text-xs">
                  <thead className="border-b border-slate-200 bg-[#F8FAFC] text-[11px] uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Session</th>
                      <th className="px-4 py-3">Teacher</th>
                      <th className="px-4 py-3">Scheduled</th>
                      <th className="px-4 py-3">Meeting Link</th>
                      <th className="px-4 py-3 text-right">Remove</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {liveSessions.length === 0 ? (
                      <tr>
                        <td
                          colSpan={5}
                          className="px-4 py-6 text-center text-slate-500"
                        >
                          No live sessions scheduled.
                        </td>
                      </tr>
                    ) : (
                      liveSessions.map((ls) => (
                        <tr key={ls.id}>
                          <td className="px-4 py-3">
                            <div className="font-semibold text-[#0F172A]">
                              {ls.title}
                            </div>
                            <div className="font-mono text-[11px] text-[#0D9488]">
                              {ls.subject_name} • {ls.duration_minutes} mins
                            </div>
                          </td>
                          <td className="px-4 py-3 text-slate-600">
                            {ls.teacher_name}
                          </td>
                          <td className="px-4 py-3 font-mono text-slate-600">
                            {new Date(ls.scheduled_at).toLocaleString("en-UG")}
                          </td>
                          <td className="px-4 py-3">
                            <a
                              href={ls.meeting_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="font-mono text-[11px] text-[#0D9488] underline"
                            >
                              Open link
                            </a>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              disabled={
                                busyId === `del:live_session:${ls.id}`
                              }
                              onClick={() =>
                                handleDeleteModeratedItem(
                                  "live_session",
                                  ls.id,
                                  ls.title
                                )
                              }
                              aria-label={`Delete live session ${ls.title}`}
                              className="rounded-lg border border-red-200 p-1.5 text-[#E40000] hover:bg-red-50 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}

        {/* HOLIDAY PERIODS & UGX PRICING */}
        {activeSection === "holidays" && (
          <section className="grid grid-cols-1 gap-8 2xl:grid-cols-12">
            <datalist id="holiday-term-suggestions">
              <option value="Term 1 Holiday (2027)" />
              <option value="Term 2 Holiday (2027)" />
              <option value="End-of-Year Long Holiday (2027)" />
              <option value="Easter Science Intensive (2027)" />
            </datalist>
            <datalist id="ugx-rate-suggestions">
              <option value="25000" />
              <option value="30000" />
              <option value="35000" />
              <option value="40000" />
              <option value="50000" />
            </datalist>

            <form
              onSubmit={handleCreatePeriod}
              className="2xl:col-span-5 rounded-2xl border border-slate-200 bg-white p-6 sm:p-7 space-y-5"
            >
              <div className="flex items-center gap-2">
                <PlusCircle className="h-4 w-4 text-[#0D9488]" />
                <h2 className="text-base font-bold text-[#0F172A]">
                  Add Holiday Period
                </h2>
              </div>

              <div>
                <label className={ADMIN_LABEL_CLASS}>Term Name</label>
                <input
                  type="text"
                  name="holidayTermName"
                  list="holiday-term-suggestions"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g. Term 1 Short Holiday (2027)"
                  className={ADMIN_INPUT_CLASS}
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className={ADMIN_LABEL_CLASS}>Start Date</label>
                  <input
                    type="date"
                    name="holidayStartDate"
                    required
                    value={newStart}
                    onChange={(e) => setNewStart(e.target.value)}
                    className={ADMIN_MONO_INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className={ADMIN_LABEL_CLASS}>End Date</label>
                  <input
                    type="date"
                    name="holidayEndDate"
                    required
                    value={newEnd}
                    onChange={(e) => setNewEnd(e.target.value)}
                    className={ADMIN_MONO_INPUT_CLASS}
                  />
                </div>
              </div>

              <div>
                <label className={ADMIN_LABEL_CLASS}>
                  Base Price per Subject (UGX)
                </label>
                <input
                  type="number"
                  name="holidayBasePrice"
                  list="ugx-rate-suggestions"
                  required
                  min={1000}
                  step={500}
                  value={newPrice}
                  onChange={(e) => setNewPrice(Number(e.target.value))}
                  className={ADMIN_MONO_INPUT_CLASS}
                />
              </div>

              <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#0F172A]">
                    Multi-Subject Bundle Discounts (%)
                  </span>
                  <span className="font-mono text-[11px] font-semibold text-slate-500">
                    1 subject: 0% (no discount)
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label className={ADMIN_LABEL_CLASS}>2 Subjects (%)</label>
                    <input
                      type="number"
                      name="newDiscount2"
                      required
                      min={0}
                      max={95}
                      step={1}
                      value={newDiscount2}
                      onChange={(e) => setNewDiscount2(Number(e.target.value))}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm text-[#0F172A] focus:border-[#0D9488] focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20"
                    />
                  </div>
                  <div>
                    <label className={ADMIN_LABEL_CLASS}>3 Subjects (%)</label>
                    <input
                      type="number"
                      name="newDiscount3"
                      required
                      min={0}
                      max={95}
                      step={1}
                      value={newDiscount3}
                      onChange={(e) => setNewDiscount3(Number(e.target.value))}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm text-[#0F172A] focus:border-[#0D9488] focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20"
                    />
                  </div>
                  <div>
                    <label className={ADMIN_LABEL_CLASS}>All 4 (%)</label>
                    <input
                      type="number"
                      name="newDiscount4"
                      required
                      min={0}
                      max={95}
                      step={1}
                      value={newDiscount4}
                      onChange={(e) => setNewDiscount4(Number(e.target.value))}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm text-[#0F172A] focus:border-[#0D9488] focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20"
                    />
                  </div>
                </div>
              </div>

              <label className="flex items-center gap-2.5 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={newActive}
                  onChange={(e) => setNewActive(e.target.checked)}
                  className="h-4 w-4 accent-[#0D9488]"
                />
                Activate immediately (deactivates current term)
              </label>

              <button
                type="submit"
                disabled={busyId === "create-period"}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0D9488] px-4 py-3 text-sm font-bold text-white transition hover:bg-[#0F766E] disabled:opacity-60 cursor-pointer"
              >
                {busyId === "create-period" && (
                  <Loader2 className="h-4 w-4 animate-spin" />
                )}
                Create Holiday Period
              </button>
            </form>

            <div className="2xl:col-span-7 rounded-2xl border border-slate-200 bg-white p-6 sm:p-7">
              <h2 className="text-base font-bold text-[#0F172A]">
                Holiday Periods &amp; Base UGX Rate
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Edit term dates, names, or UGX pricing, switch the active term,
                or delete inactive unused terms.
              </p>
              <div className="mt-4 divide-y divide-slate-100">
                {holidayPeriods.map((period) => {
                  const isEditing = editingPeriodId === period.id;
                  const isConfirmingDelete = confirmDeletePeriodId === period.id;
                  return (
                    <div key={period.id} className="py-4 space-y-3">
                      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-bold text-[#0F172A]">
                              {period.name}
                            </span>
                            {period.is_active && (
                              <span className="rounded-full bg-[#0D9488]/10 px-2 py-0.5 font-mono text-[10px] font-bold text-[#0F766E]">
                                ACTIVE
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 font-mono text-xs text-slate-500">
                            {period.start_date} → {period.end_date} •{" "}
                            <span className="font-semibold text-[#0F172A]">
                              {formatUgx(period.base_price_ugx)}
                            </span>
                          </div>
                          <div className="mt-1 font-mono text-[11px] text-slate-500">
                            Discounts: 1 subj <span className="text-slate-700">0%</span> • 2 subj{" "}
                            <span className="font-semibold text-[#0D9488]">
                              {period.discount_2_percent ?? 10}%
                            </span>{" "}
                            • 3 subj{" "}
                            <span className="font-semibold text-[#0D9488]">
                              {period.discount_3_percent ?? 15}%
                            </span>{" "}
                            • All 4{" "}
                            <span className="font-semibold text-[#0D9488]">
                              {period.discount_4_percent ?? 25}%
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2.5">
                          <input
                            type="number"
                            list="ugx-rate-suggestions"
                            aria-label={`Base UGX rate for ${period.name}`}
                            min={1000}
                            step={500}
                            value={priceDrafts[period.id] ?? period.base_price_ugx}
                            onChange={(e) =>
                              setPriceDrafts((prev) => ({
                                ...prev,
                                [period.id]: Number(e.target.value),
                              }))
                            }
                            className="w-32 rounded-xl border border-slate-300 bg-[#F8FAFC] px-3 py-2 font-mono text-sm text-[#0F172A] focus:border-[#0D9488] focus:bg-white focus:outline-none"
                          />
                          <button
                            type="button"
                            disabled={busyId === period.id}
                            onClick={() =>
                              handleUpdatePeriod(period.id, {
                                basePriceUgx:
                                  priceDrafts[period.id] ?? period.base_price_ugx,
                              })
                            }
                            className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold text-[#0F172A] hover:bg-slate-100 cursor-pointer"
                          >
                            Save UGX
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeletePeriodId(null);
                              if (isEditing) {
                                setEditingPeriodId(null);
                              } else {
                                setEditingPeriodId(period.id);
                                setEditPeriodName(period.name);
                                setEditPeriodStart(period.start_date);
                                setEditPeriodEnd(period.end_date);
                                setEditPeriodPrice(period.base_price_ugx);
                                setEditDiscount2(period.discount_2_percent ?? 10);
                                setEditDiscount3(period.discount_3_percent ?? 15);
                                setEditDiscount4(period.discount_4_percent ?? 25);
                              }
                            }}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold text-[#0F172A] hover:bg-slate-100 cursor-pointer"
                          >
                            <Pencil className="h-3.5 w-3.5 text-[#0D9488]" />
                            {isEditing ? "Cancel" : "Edit"}
                          </button>
                          {!period.is_active && (
                            <>
                              <button
                                type="button"
                                disabled={busyId === period.id}
                                onClick={() =>
                                  handleUpdatePeriod(period.id, { isActive: true })
                                }
                                className="rounded-xl bg-[#0F172A] px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
                              >
                                Set Active
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingPeriodId(null);
                                  setConfirmDeletePeriodId(
                                    isConfirmingDelete ? null : period.id
                                  );
                                }}
                                aria-label={`Delete ${period.name}`}
                                className="rounded-xl border border-red-200 p-2 text-[#E40000] hover:bg-red-50 cursor-pointer"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>

                      {isEditing && (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            void handleUpdatePeriod(period.id, {
                              name: editPeriodName,
                              startDate: editPeriodStart,
                              endDate: editPeriodEnd,
                              basePriceUgx: Number(editPeriodPrice),
                              discount2Percent: Number(editDiscount2),
                              discount3Percent: Number(editDiscount3),
                              discount4Percent: Number(editDiscount4),
                            });
                          }}
                          className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-5 space-y-4"
                        >
                          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <div>
                              <label className={ADMIN_LABEL_CLASS}>
                                Term Name
                              </label>
                              <input
                                type="text"
                                list="holiday-term-suggestions"
                                required
                                value={editPeriodName}
                                onChange={(e) => setEditPeriodName(e.target.value)}
                                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-[#0F172A] focus:border-[#0D9488] focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20"
                              />
                            </div>
                            <div>
                              <label className={ADMIN_LABEL_CLASS}>
                                Base Price (UGX)
                              </label>
                              <input
                                type="number"
                                list="ugx-rate-suggestions"
                                required
                                min={1000}
                                step={500}
                                value={editPeriodPrice}
                                onChange={(e) =>
                                  setEditPeriodPrice(Number(e.target.value))
                                }
                                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm text-[#0F172A] focus:border-[#0D9488] focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20"
                              />
                            </div>
                            <div>
                              <label className={ADMIN_LABEL_CLASS}>
                                Start Date
                              </label>
                              <input
                                type="date"
                                required
                                value={editPeriodStart}
                                onChange={(e) => setEditPeriodStart(e.target.value)}
                                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm text-[#0F172A] focus:border-[#0D9488] focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20"
                              />
                            </div>
                            <div>
                              <label className={ADMIN_LABEL_CLASS}>
                                End Date
                              </label>
                              <input
                                type="date"
                                required
                                value={editPeriodEnd}
                                onChange={(e) => setEditPeriodEnd(e.target.value)}
                                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm text-[#0F172A] focus:border-[#0D9488] focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20"
                              />
                            </div>
                          </div>
                          <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-xs font-bold text-[#0F172A]">
                                Additional-Subject Discounts (%)
                              </span>
                              <span className="font-mono text-[11px] text-slate-500">
                                1 subject: 0% (fixed)
                              </span>
                            </div>
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                              <div>
                                <label className={ADMIN_LABEL_CLASS}>
                                  2 Subjects (%)
                                </label>
                                <input
                                  type="number"
                                  required
                                  min={0}
                                  max={95}
                                  step={1}
                                  value={editDiscount2}
                                  onChange={(e) =>
                                    setEditDiscount2(Number(e.target.value))
                                  }
                                  className="w-full rounded-xl border border-slate-300 bg-[#F8FAFC] px-3.5 py-2.5 font-mono text-sm text-[#0F172A] focus:border-[#0D9488] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20"
                                />
                              </div>
                              <div>
                                <label className={ADMIN_LABEL_CLASS}>
                                  3 Subjects (%)
                                </label>
                                <input
                                  type="number"
                                  required
                                  min={0}
                                  max={95}
                                  step={1}
                                  value={editDiscount3}
                                  onChange={(e) =>
                                    setEditDiscount3(Number(e.target.value))
                                  }
                                  className="w-full rounded-xl border border-slate-300 bg-[#F8FAFC] px-3.5 py-2.5 font-mono text-sm text-[#0F172A] focus:border-[#0D9488] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20"
                                />
                              </div>
                              <div>
                                <label className={ADMIN_LABEL_CLASS}>
                                  All 4 Subjects (%)
                                </label>
                                <input
                                  type="number"
                                  required
                                  min={0}
                                  max={95}
                                  step={1}
                                  value={editDiscount4}
                                  onChange={(e) =>
                                    setEditDiscount4(Number(e.target.value))
                                  }
                                  className="w-full rounded-xl border border-slate-300 bg-[#F8FAFC] px-3.5 py-2.5 font-mono text-sm text-[#0F172A] focus:border-[#0D9488] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20"
                                />
                              </div>
                            </div>
                          </div>
                          <div className="flex justify-end gap-2.5">
                            <button
                              type="button"
                              onClick={() => setEditingPeriodId(null)}
                              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-[#0F172A] hover:bg-slate-100 cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              type="submit"
                              disabled={busyId === period.id}
                              className="rounded-xl bg-[#0D9488] px-4 py-2 text-xs font-bold text-white hover:bg-[#0F766E] disabled:opacity-60 cursor-pointer"
                            >
                              Save Changes
                            </button>
                          </div>
                        </form>
                      )}

                      {isConfirmingDelete && (
                        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-900">
                          <span>
                            Delete <strong>{period.name}</strong>? This cannot be
                            undone.
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setConfirmDeletePeriodId(null)}
                              className="rounded-lg border border-red-200 bg-white px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              disabled={busyId === `del-period:${period.id}`}
                              onClick={() => handleDeletePeriod(period.id)}
                              className="rounded-lg bg-[#E40000] px-2.5 py-1 font-bold text-white hover:bg-red-700 disabled:opacity-60 cursor-pointer"
                            >
                              Confirm Delete
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        )}

        {/* ADMINS & TEACHER ACCESS */}
        {activeSection === "access" && (
          <div className="space-y-6">
            <datalist id="teacher-name-suggestions">
              <option value="Science Teacher" />
              <option value="Kampala Science Studio" />
              <option value="UNEB Science Revision Team" />
            </datalist>
            <datalist id="teacher-username-suggestions">
              <option value="ksh_teacher" />
              <option value="science_teacher" />
              <option value="teacher" />
            </datalist>

            {/* Provision Teacher & Admin */}
            <section className="grid grid-cols-1 gap-8 2xl:grid-cols-2">
              {/* Teacher Studio Credentials Card */}
              <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-7 space-y-6">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <GraduationCap className="h-4 w-4 text-[#0D9488]" />
                      <h2 className="text-base font-bold text-[#0F172A]">
                        Teacher Studio Access
                      </h2>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      Create or update the username and password teachers enter
                      on the main Sign In page.
                    </p>
                  </div>
                </div>

                {teachers.length > 0 && (
                  <div className="space-y-3">
                    {teachers.map((t) => {
                      const isEditing = editingTeacherId === t.id;
                      return (
                        <div
                          key={t.id}
                          className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 sm:p-5 text-xs"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div>
                              <div className="text-sm font-bold text-[#0F172A]">
                                {t.full_name || "Teacher Studio"}
                              </div>
                              <div className="mt-0.5 font-mono text-xs text-slate-600">
                                Username:{" "}
                                <span className="font-bold text-[#0D9488]">
                                  {t.username || t.email}
                                </span>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                if (isEditing) {
                                  setEditingTeacherId(null);
                                  setEditTeacherPassword("");
                                } else {
                                  setEditingTeacherId(t.id);
                                  setEditTeacherName(t.full_name);
                                  setEditTeacherUsername(t.username ?? "");
                                  setEditTeacherPassword("");
                                }
                              }}
                              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-[#0F172A] hover:bg-slate-100 cursor-pointer"
                            >
                              <KeyRound className="h-3.5 w-3.5 text-[#0D9488]" />
                              {isEditing ? "Cancel" : "Update / Reset Password"}
                            </button>
                          </div>

                          {isEditing && (
                            <form
                              onSubmit={handleUpdateTeacherCreds}
                              className="mt-4 space-y-4 border-t border-slate-200 pt-4"
                            >
                              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                <div>
                                  <label className={ADMIN_LABEL_CLASS}>
                                    Display Name
                                  </label>
                                  <input
                                    type="text"
                                    list="teacher-name-suggestions"
                                    autoComplete="off"
                                    value={editTeacherName}
                                    onChange={(e) =>
                                      setEditTeacherName(e.target.value)
                                    }
                                    placeholder="Display name"
                                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-[#0F172A] focus:border-[#0D9488] focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20"
                                  />
                                </div>
                                <div>
                                  <label className={ADMIN_LABEL_CLASS}>
                                    New Username (Optional)
                                  </label>
                                  <input
                                    type="text"
                                    list="teacher-username-suggestions"
                                    autoComplete="off"
                                    value={editTeacherUsername}
                                    onChange={(e) =>
                                      setEditTeacherUsername(e.target.value)
                                    }
                                    placeholder="New username (optional)"
                                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm text-[#0F172A] focus:border-[#0D9488] focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20"
                                  />
                                </div>
                              </div>
                              <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                                <div className="flex-1">
                                  <label className={ADMIN_LABEL_CLASS}>
                                    New Password (Optional)
                                  </label>
                                  <div className="relative">
                                    <input
                                      type={
                                        showEditTeacherPassword
                                          ? "text"
                                          : "password"
                                      }
                                      autoComplete="new-password"
                                      minLength={8}
                                      value={editTeacherPassword}
                                      onChange={(e) =>
                                        setEditTeacherPassword(e.target.value)
                                      }
                                      placeholder="New password (min 8 chars, optional)"
                                      className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-3.5 pr-10 text-sm text-[#0F172A] focus:border-[#0D9488] focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20"
                                    />
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setShowEditTeacherPassword((v) => !v)
                                      }
                                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                                      aria-label="Toggle password visibility"
                                    >
                                      {showEditTeacherPassword ? (
                                        <EyeOff className="h-4 w-4" />
                                      ) : (
                                        <Eye className="h-4 w-4" />
                                      )}
                                    </button>
                                  </div>
                                </div>
                                <button
                                  type="submit"
                                  disabled={
                                    busyId === `edit-teacher:${t.id}`
                                  }
                                  className="rounded-xl bg-[#0D9488] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#0F766E] disabled:opacity-60 cursor-pointer"
                                >
                                  Save
                                </button>
                              </div>
                            </form>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                <form
                  onSubmit={handleCreateTeacher}
                  className="space-y-4 border-t border-slate-100 pt-5"
                >
                  <div className="text-sm font-bold text-[#0F172A]">
                    {teachers.length > 0
                      ? "Add Another Teacher Login"
                      : "Create Teacher Studio Username & Password"}
                  </div>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label className={ADMIN_LABEL_CLASS}>Display Name</label>
                      <input
                        type="text"
                        name="teacherDisplayName"
                        list="teacher-name-suggestions"
                        autoComplete="off"
                        required
                        minLength={2}
                        value={teacherName}
                        onChange={(e) => setTeacherName(e.target.value)}
                        placeholder="e.g. Science Teacher"
                        className={ADMIN_INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={ADMIN_LABEL_CLASS}>Username</label>
                      <input
                        type="text"
                        name="teacherUsername"
                        list="teacher-username-suggestions"
                        autoComplete="off"
                        required
                        minLength={3}
                        pattern="[a-zA-Z0-9._-]{3,32}"
                        value={teacherUsername}
                        onChange={(e) => setTeacherUsername(e.target.value)}
                        placeholder="e.g. ksh_teacher"
                        className={ADMIN_MONO_INPUT_CLASS}
                      />
                    </div>
                  </div>
                  <div>
                    <label className={ADMIN_LABEL_CLASS}>
                      Password (minimum 8 characters)
                    </label>
                    <div className="relative">
                      <input
                        type={showTeacherPassword ? "text" : "password"}
                        name="teacherPassword"
                        autoComplete="new-password"
                        required
                        minLength={8}
                        value={teacherPassword}
                        onChange={(e) => setTeacherPassword(e.target.value)}
                        placeholder="Strong teacher password"
                        className={`${ADMIN_INPUT_CLASS} pr-10`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowTeacherPassword((v) => !v)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                        aria-label="Toggle password visibility"
                      >
                        {showTeacherPassword ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={busyId === "create-teacher"}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0D9488] px-4 py-3 text-sm font-bold text-white transition hover:bg-[#0F766E] disabled:opacity-60 cursor-pointer"
                  >
                    {busyId === "create-teacher" ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <UserPlus className="h-4 w-4" />
                    )}
                    Add Teacher Account
                  </button>
                </form>
              </div>

              {/* Add Another Admin Card */}
              <form
                onSubmit={handleCreateAdmin}
                className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-7 space-y-5"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <ShieldPlus className="h-4 w-4 text-[#0D9488]" />
                    <h2 className="text-base font-bold text-[#0F172A]">
                      Add Another Administrator
                    </h2>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    Public admin sign-up is closed on the homepage. Add trusted
                    co-administrators directly from here.
                  </p>
                </div>

                <div>
                  <label className={ADMIN_LABEL_CLASS}>Full Name</label>
                  <input
                    type="text"
                    name="adminFullName"
                    autoComplete="off"
                    required
                    minLength={2}
                    value={adminName}
                    onChange={(e) => setAdminName(e.target.value)}
                    placeholder="e.g. Kato Emmanuel"
                    className={ADMIN_INPUT_CLASS}
                  />
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className={ADMIN_LABEL_CLASS}>Admin Email</label>
                    <input
                      type="email"
                      name="adminEmail"
                      autoComplete="off"
                      required
                      value={adminEmail}
                      onChange={(e) => setAdminEmail(e.target.value)}
                      placeholder="admin@kampalascience.ug"
                      className={ADMIN_INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className={ADMIN_LABEL_CLASS}>
                      Optional Username
                    </label>
                    <input
                      type="text"
                      name="adminUsername"
                      autoComplete="off"
                      pattern="[a-zA-Z0-9._-]{3,32}"
                      value={adminUsername}
                      onChange={(e) => setAdminUsername(e.target.value)}
                      placeholder="e.g. kato_admin"
                      className={ADMIN_MONO_INPUT_CLASS}
                    />
                  </div>
                </div>

                <div>
                  <label className={ADMIN_LABEL_CLASS}>
                    Password (minimum 8 characters)
                  </label>
                  <div className="relative">
                    <input
                      type={showAdminPassword ? "text" : "password"}
                      name="adminPassword"
                      autoComplete="new-password"
                      required
                      minLength={8}
                      value={adminPassword}
                      onChange={(e) => setAdminPassword(e.target.value)}
                      placeholder="Minimum 8 characters"
                      className={`${ADMIN_INPUT_CLASS} pr-10`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowAdminPassword((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                      aria-label="Toggle password visibility"
                    >
                      {showAdminPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={busyId === "create-admin"}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0F172A] px-4 py-3 text-sm font-bold text-white transition hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
                >
                  {busyId === "create-admin" ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <ShieldPlus className="h-4 w-4 text-[#0D9488]" />
                  )}
                  Create Admin Account
                </button>
              </form>
            </section>

            {/* User Role Directory with Search & Role Filters */}
            <section className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-7 space-y-4">
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <div>
                  <h2 className="text-base font-bold text-[#0F172A]">
                    All User Accounts &amp; Roles ({filteredAllUsers.length}
                    {filteredAllUsers.length !== profiles.length
                      ? ` of ${profiles.length}`
                      : ""}
                    )
                  </h2>
                  <p className="text-xs text-slate-500">
                    Search by name, email, username, or Mobile Money phone.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative w-full sm:w-72">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <input
                      type="search"
                      value={userSearchQuery}
                      onChange={(e) => setUserSearchQuery(e.target.value)}
                      placeholder="Search name, email, @username..."
                      className="w-full rounded-xl border border-slate-300 bg-[#F8FAFC] py-2 pl-9 pr-3 text-xs text-[#0F172A] placeholder:text-slate-400 focus:border-[#0D9488] focus:bg-white focus:outline-none"
                    />
                  </div>
                  <div className="inline-flex rounded-xl border border-slate-200 bg-[#F8FAFC] p-0.5 text-[11px] font-semibold">
                    {(["all", "student", "teacher", "admin"] as const).map(
                      (r) => (
                        <button
                          key={r}
                          type="button"
                          onClick={() => setUserRoleFilter(r)}
                          className={`rounded-lg px-2.5 py-1 capitalize transition cursor-pointer ${
                            userRoleFilter === r
                              ? "bg-[#0F172A] text-white"
                              : "text-slate-600 hover:text-[#0F172A]"
                          }`}
                        >
                          {r}
                        </button>
                      )
                    )}
                  </div>
                </div>
              </div>

              {pendingRoleChange && (
                <div className="mt-4 flex flex-col justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950 sm:flex-row sm:items-center">
                  <div>
                    <div className="font-bold">
                      Confirm Role Change:{" "}
                      {pendingRoleChange.profile.full_name ||
                        pendingRoleChange.profile.email ||
                        "User"}
                    </div>
                    <p className="mt-0.5 text-amber-900">
                      Are you sure you want to change this account&apos;s role from{" "}
                      <span className="font-mono font-bold uppercase">
                        {pendingRoleChange.profile.role}
                      </span>{" "}
                      to{" "}
                      <span className="font-mono font-bold uppercase">
                        {pendingRoleChange.nextRole}
                      </span>
                      ?
                      {pendingRoleChange.nextRole === "admin" &&
                        " Granting admin gives full access to the Admin Console, financials, and credentials."}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setPendingRoleChange(null)}
                      className="rounded-lg border border-amber-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={
                        busyId === `role:${pendingRoleChange.profile.id}`
                      }
                      onClick={() =>
                        handleRoleChange(
                          pendingRoleChange.profile.id,
                          pendingRoleChange.nextRole
                        )
                      }
                      className="rounded-lg bg-[#0F172A] px-3 py-1.5 font-bold text-white hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
                    >
                      Confirm Role Change
                    </button>
                  </div>
                </div>
              )}

              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[640px] text-left text-xs">
                  <thead className="border-b border-slate-200 bg-[#F8FAFC] text-[11px] uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Name</th>
                      <th className="px-4 py-3">Email / Username</th>
                      <th className="px-4 py-3">Phone</th>
                      <th className="px-4 py-3">Current Role</th>
                      <th className="px-4 py-3">Change Role</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredAllUsers.length === 0 ? (
                      <tr>
                        <td
                          colSpan={5}
                          className="px-4 py-6 text-center text-slate-500"
                        >
                          No accounts match your search or role filter.
                        </td>
                      </tr>
                    ) : (
                      filteredAllUsers.map((p) => {
                      const selectVal =
                        pendingRoleChange?.profile.id === p.id
                          ? pendingRoleChange.nextRole
                          : p.role;
                      return (
                        <tr key={p.id}>
                          <td className="px-4 py-3 font-semibold text-[#0F172A]">
                            {p.full_name || "Unnamed User"}
                          </td>
                          <td className="px-4 py-3 font-mono text-slate-600">
                            {p.email &&
                            !p.email.endsWith("@teacher.kampalascience.local") ? (
                              <div>{p.email}</div>
                            ) : !p.username ? (
                              <div>—</div>
                            ) : null}
                            {p.username && (
                              <div className="text-[11px] text-[#0D9488]">
                                @{p.username}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3 font-mono text-slate-600">
                            {p.phone_number || "—"}
                          </td>
                          <td className="px-4 py-3">
                            <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-[#0F172A]">
                              {p.role}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <select
                              disabled={
                                p.id === currentAdminId ||
                                busyId === `role:${p.id}`
                              }
                              value={selectVal}
                              onChange={(e) => {
                                const nextRole = e.target.value as UserRole;
                                if (nextRole === p.role) {
                                  if (pendingRoleChange?.profile.id === p.id) {
                                    setPendingRoleChange(null);
                                  }
                                  return;
                                }
                                setPendingRoleChange({ profile: p, nextRole });
                              }}
                              className="rounded-xl border border-slate-300 bg-[#F8FAFC] px-3 py-2 font-mono text-xs text-[#0F172A] disabled:opacity-60"
                            >
                              <option value="student">student</option>
                              <option value="teacher">teacher</option>
                              <option value="admin">admin</option>
                            </select>
                          </td>
                        </tr>
                      );
                    })
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}

        {/* SECURITY & OPS AUDIT LOG */}
        {activeSection === "audit" && (
          <section className="rounded-2xl border border-slate-200 bg-white p-6 space-y-5">
            <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
              <div>
                <div className="flex items-center gap-2">
                  <History className="h-4 w-4 text-[#0D9488]" />
                  <h2 className="text-base font-bold text-[#0F172A]">
                    Security &amp; Operations Audit Log ({filteredAuditLogs.length}
                    {filteredAuditLogs.length !== auditLogs.length
                      ? ` of ${auditLogs.length}`
                      : ""}
                    )
                  </h2>
                </div>
                <p className="mt-0.5 text-xs text-slate-500">
                  Tracks role changes, staff provisioning, holiday pricing &amp;
                  discount edits, Flutterwave reconciliations, manual subject
                  grants/revocations, and moderation actions.
                </p>
              </div>

              <div className="relative w-full lg:w-72">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={auditQuery}
                  onChange={(e) => setAuditQuery(e.target.value)}
                  placeholder="Search actor, action, or summary..."
                  className="w-full rounded-xl border border-slate-300 bg-[#F8FAFC] py-2 pl-9 pr-3 text-xs text-[#0F172A] placeholder:text-slate-400 focus:border-[#0D9488] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: "all", label: "All Events" },
                  { id: "payments", label: "Payments & Grants" },
                  { id: "users", label: "Roles & Staff" },
                  { id: "holidays", label: "Pricing & Terms" },
                  { id: "moderation", label: "Content Moderation" },
                ] as const
              ).map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setAuditCategoryFilter(cat.id)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                    auditCategoryFilter === cat.id
                      ? "border-[#0F172A] bg-[#0F172A] text-white"
                      : "border-slate-200 bg-[#F8FAFC] text-slate-600 hover:border-slate-300"
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[740px] text-left text-xs">
                <thead className="border-b border-slate-200 bg-[#F8FAFC] text-[11px] uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Timestamp</th>
                    <th className="px-4 py-3">Actor</th>
                    <th className="px-4 py-3">Event</th>
                    <th className="px-4 py-3">Summary &amp; Target</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredAuditLogs.length === 0 ? (
                    <tr>
                      <td
                        colSpan={4}
                        className="px-4 py-8 text-center text-slate-500"
                      >
                        {auditLogs.length === 0
                          ? "No administrative events recorded yet."
                          : "No audit events match your filter."}
                      </td>
                    </tr>
                  ) : (
                    filteredAuditLogs.map((entry) => (
                      <tr key={entry.id}>
                        <td className="whitespace-nowrap px-4 py-3 font-mono text-[11px] text-slate-500">
                          {new Date(entry.created_at).toLocaleString("en-UG")}
                        </td>
                        <td className="px-4 py-3 font-semibold text-[#0F172A]">
                          {entry.actor_name}
                        </td>
                        <td className="px-4 py-3">
                          <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-bold text-[#0F172A]">
                            {entry.action}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="text-slate-700">{entry.summary}</div>
                          {entry.target_id && (
                            <div className="mt-0.5 font-mono text-[10px] text-slate-400">
                              {entry.target_type}: {entry.target_id}
                            </div>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>
      <PortalToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
