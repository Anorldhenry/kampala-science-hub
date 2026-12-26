"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Atom,
  BookOpen,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  Phone,
  ShieldAlert,
  Sparkles,
  User,
} from "lucide-react";
import {
  calculateUgxBundlePrice,
  detectUgandaNetwork,
  formatUgx,
  getHolidayDiscountConfig,
  normalizeUgandaPhone,
} from "@/lib/pricing";
import { SUBJECT_PRESENTATION } from "@/lib/subjects";
import type { HolidayPeriod, Subject } from "@/types/database";

interface AuthFormProps {
  mode: "login" | "signup";
  isConfigured: boolean;
  nextPath?: string;
  notice?: string;
  activeSessionNotice?: string;
  activePortal?: {
    href: string;
    label: string;
  };
  adminExists?: boolean;
  subjects?: Subject[];
  holidayPeriod?: HolidayPeriod;
  initialSubjectIds?: string[];
  initialPhone?: string;
}

interface AuthResponsePayload {
  error?: string;
  redirectTo?: string;
}

async function parseJsonSafe(res: Response): Promise<AuthResponsePayload | null> {
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text) as AuthResponsePayload;
  } catch {
    return null;
  }
}

export function AuthForm({
  mode,
  isConfigured,
  nextPath,
  notice,
  activeSessionNotice,
  activePortal,
  adminExists = false,
  subjects = [],
  holidayPeriod,
  initialSubjectIds = [],
  initialPhone = "",
}: AuthFormProps) {
  const isSignup = mode === "signup";
  const isAdminIntent = isSignup && nextPath === "/admin";
  const adminSignupLocked = isSignup && isAdminIntent && adminExists;
  const hasSubjectStep = isSignup && !isAdminIntent && subjects.length > 0;

  const [selectedSubjectIds, setSelectedSubjectIds] = useState<string[]>(
    () => initialSubjectIds
  );
  const [signupStep, setSignupStep] = useState<"subjects" | "account">(() =>
    hasSubjectStep && initialSubjectIds.length === 0 ? "subjects" : "account"
  );

  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState(initialPhone);
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const detectedNetwork = useMemo(() => detectUgandaNetwork(phone), [phone]);

  const discountConfig = useMemo(
    () => getHolidayDiscountConfig(holidayPeriod),
    [holidayPeriod]
  );

  const basePriceUgx = holidayPeriod?.base_price_ugx ?? 35000;
  const quote = useMemo(
    () =>
      calculateUgxBundlePrice(
        basePriceUgx,
        selectedSubjectIds.length,
        discountConfig
      ),
    [basePriceUgx, selectedSubjectIds.length, discountConfig]
  );

  const selectedSubjects = useMemo(
    () => subjects.filter((s) => selectedSubjectIds.includes(s.id)),
    [subjects, selectedSubjectIds]
  );

  function toggleSubject(subjectId: string) {
    setErrorMsg(null);
    setSelectedSubjectIds((prev) =>
      prev.includes(subjectId)
        ? prev.filter((id) => id !== subjectId)
        : [...prev, subjectId]
    );
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!isConfigured) {
      setErrorMsg(
        "Neon PostgreSQL is not configured yet. Configure your Neon connection in .env.local to enable authentication."
      );
      return;
    }

    if (adminSignupLocked) {
      setErrorMsg(
        "An admin account already exists. Ask an existing admin to add you from the Admin Console."
      );
      return;
    }

    setLoading(true);
    try {
      if (isSignup) {
        const normalizedPhone = phone.trim()
          ? normalizeUgandaPhone(phone)
          : null;

        if (phone.trim() && !normalizedPhone) {
          setErrorMsg(
            "Enter a valid Ugandan mobile number starting with 07X (or +2567X)."
          );
          setLoading(false);
          return;
        }

        const res = await fetch("/api/auth/signup", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            fullName: fullName.trim(),
            phoneNumber: normalizedPhone,
            email: identifier.trim(),
            password,
            intent: isAdminIntent ? "admin" : "student",
            nextPath,
            selectedSubjectIds: isAdminIntent ? [] : selectedSubjectIds,
          }),
        });

        const payload = await parseJsonSafe(res);

        if (!res.ok) {
          setErrorMsg(
            payload?.error ||
              `Unable to create account (HTTP ${res.status}). Please try again.`
          );
          return;
        }

        setSuccessMsg(
          selectedSubjectIds.length > 0 && !isAdminIntent
            ? "Account created! Taking you to Mobile Money checkout..."
            : "Account created! Redirecting to your portal..."
        );
        window.location.assign(
          payload?.redirectTo || (isAdminIntent ? "/admin" : "/dashboard")
        );
        return;
      }

      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier: identifier.trim(),
          password,
          nextPath,
        }),
      });

      const payload = await parseJsonSafe(res);

      if (!res.ok) {
        setErrorMsg(
          payload?.error ||
            `Sign in failed (HTTP ${res.status}). Please try again.`
        );
        return;
      }

      window.location.assign(payload?.redirectTo || "/dashboard");
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Authentication request failed."
      );
    } finally {
      setLoading(false);
    }
  }

  const cardWidthClass =
    hasSubjectStep && signupStep === "subjects" ? "max-w-xl" : "max-w-md";

  return (
    <div
      className={`w-full ${cardWidthClass} rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8`}
    >
      <div className="mb-6 flex items-center gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0F172A] text-[#0D9488]">
          {isAdminIntent ? (
            <Lock className="h-5 w-5" />
          ) : (
            <Atom className="h-5 w-5" />
          )}
        </span>
        <div className="min-w-0">
          <h1 className="text-xl font-extrabold tracking-tight text-[#0F172A]">
            {isAdminIntent
              ? "Admin Account Registration"
              : isSignup
                ? signupStep === "subjects"
                  ? "Choose Your Holiday Subjects"
                  : "Create Student Account"
                : "Sign In to Science Hub"}
          </h1>
          <p className="text-xs text-slate-500">
            {isAdminIntent
              ? adminSignupLocked
                ? "Registration unavailable"
                : "Sets up the initial administrator account in Neon"
              : isSignup
                ? signupStep === "subjects"
                  ? "Step 1 of 2: Select 1–4 subjects to enroll for before creating your account"
                  : "Step 2 of 2: Complete your details to unlock Mobile Money checkout"
                : "Enter your email or username and password to continue"}
          </p>
        </div>
      </div>

      {(!isConfigured || notice === "neon-not-configured") && (
        <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-900">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
          <div>
            <span className="font-semibold">Neon setup required:</span> Add your{" "}
            Neon PostgreSQL connection string in{" "}
            <code className="font-mono">.env.local</code> and run{" "}
            <code className="font-mono">npm run db:setup</code> to enable live
            sign-in.
          </div>
        </div>
      )}

      {activeSessionNotice && (
        <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-slate-200 bg-[#F8FAFC] p-3.5 text-xs text-slate-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#0D9488]" />
          <div className="space-y-1">
            <p>{activeSessionNotice}</p>
            {activePortal && (
              <Link
                href={activePortal.href}
                className="inline-flex items-center gap-1 font-bold text-[#0D9488] hover:underline"
              >
                {activePortal.label}
                <ArrowRight className="h-3 w-3" />
              </Link>
            )}
          </div>
        </div>
      )}

      {errorMsg && (
        <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#E40000]" />
          <span>{errorMsg}</span>
        </div>
      )}

      {successMsg && (
        <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-teal-200 bg-teal-50 p-3.5 text-xs text-teal-900">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#0D9488]" />
          <span>{successMsg}</span>
        </div>
      )}

      {adminSignupLocked ? (
        <div className="space-y-4">
          <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 text-xs text-slate-700">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#0F172A]" />
            <div>
              <p className="font-semibold text-[#0F172A]">
                Public admin registration is closed
              </p>
              <p className="mt-1 text-slate-600">
                An admin account already exists. Additional admins must be
                created by an existing administrator inside the{" "}
                <span className="font-semibold">Admin Console</span>.
              </p>
            </div>
          </div>
          <Link
            href="/login"
            className="flex w-full items-center justify-center rounded-xl bg-[#0F172A] px-4 py-3 text-sm font-bold text-white transition hover:bg-slate-800"
          >
            Go to Sign In
          </Link>
          <Link
            href="/signup"
            className="flex w-full items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-[#0F172A] transition hover:bg-slate-50"
          >
            Enroll as a Student Instead
          </Link>
        </div>
      ) : hasSubjectStep && signupStep === "subjects" ? (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-[#F8FAFC] px-3.5 py-2.5 text-xs">
            <span className="font-semibold text-[#0F172A]">
              {holidayPeriod?.name ?? "Active Holiday Term"}
            </span>
            <button
              type="button"
              onClick={() => setSelectedSubjectIds(subjects.map((s) => s.id))}
              className="inline-flex items-center gap-1 rounded-lg bg-[#0D9488]/10 px-2.5 py-1 font-semibold text-[#0F766E] transition hover:bg-[#0D9488]/20 cursor-pointer"
            >
              <Sparkles className="h-3 w-3" />
              {discountConfig.fourSubjectsPercent > 0
                ? `Select All 4 (${discountConfig.fourSubjectsPercent}% Off)`
                : "Select All 4"}
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {subjects.map((subject) => {
              const selected = selectedSubjectIds.includes(subject.id);
              const meta = SUBJECT_PRESENTATION[subject.slug];
              return (
                <button
                  key={subject.id}
                  type="button"
                  onClick={() => toggleSubject(subject.id)}
                  aria-pressed={selected}
                  className={`flex flex-col justify-between rounded-xl border p-3.5 text-left transition cursor-pointer ${
                    selected
                      ? "border-[#0D9488] bg-[#0D9488]/5 ring-2 ring-[#0D9488]/20"
                      : "border-slate-200 bg-white hover:border-slate-300"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#0D9488]">
                        {meta.code} • {meta.levelFocus}
                      </span>
                      <div className="text-sm font-bold text-[#0F172A]">
                        {subject.name}
                      </div>
                    </div>
                    <span
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border ${
                        selected
                          ? "border-[#0D9488] bg-[#0D9488] text-white"
                          : "border-slate-300 bg-white text-transparent"
                      }`}
                    >
                      <Check className="h-3.5 w-3.5" />
                    </span>
                  </div>
                  <div className="mt-2.5 flex items-center justify-between border-t border-slate-100 pt-2 font-mono text-[11px] text-slate-600">
                    <span>1–4 bundle eligible</span>
                    <span className="font-semibold text-[#0F172A]">
                      {formatUgx(basePriceUgx)}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="rounded-xl bg-[#0F172A] p-4 text-xs text-white">
            <div className="flex items-center justify-between text-slate-300">
              <span>Selected subjects ({quote.subjectCount}/4)</span>
              <span className="font-mono">
                {quote.discountPercent > 0
                  ? `${quote.discountPercent}% bundle discount`
                  : "Standard rate"}
              </span>
            </div>
            <div className="mt-1.5 flex items-center justify-between">
              <span className="font-semibold text-white">Estimated Total</span>
              <span className="font-mono text-lg font-extrabold text-[#0D9488]">
                {formatUgx(quote.totalUgx)}
              </span>
            </div>
          </div>

          <div className="space-y-2.5">
            <button
              type="button"
              disabled={selectedSubjectIds.length === 0}
              onClick={() => {
                setErrorMsg(null);
                setSignupStep("account");
              }}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0D9488] px-4 py-3 text-sm font-bold text-white transition hover:bg-[#0F766E] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
            >
              {selectedSubjectIds.length === 0
                ? "Select at least 1 subject to continue"
                : `Continue to Create Account (${formatUgx(quote.totalUgx)})`}
              {selectedSubjectIds.length > 0 && (
                <ArrowRight className="h-4 w-4" />
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectedSubjectIds([]);
                setErrorMsg(null);
                setSignupStep("account");
              }}
              className="w-full py-1.5 text-center text-xs font-semibold text-slate-500 transition hover:text-[#0F172A] cursor-pointer"
            >
              Or create a student account without picking subjects yet
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {hasSubjectStep && (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-[#F8FAFC] p-3 text-xs">
              <div className="flex min-w-0 items-start gap-2">
                <BookOpen className="mt-0.5 h-4 w-4 shrink-0 text-[#0D9488]" />
                <div className="min-w-0">
                  <div className="font-semibold text-[#0F172A]">
                    {selectedSubjects.length > 0
                      ? `${selectedSubjects.map((s) => s.name).join(", ")}`
                      : "No subjects selected yet"}
                  </div>
                  <div className="font-mono text-[11px] text-slate-500">
                    {selectedSubjects.length > 0
                      ? `${formatUgx(quote.totalUgx)}${
                          quote.discountPercent > 0
                            ? ` (${quote.discountPercent}% bundle discount)`
                            : ""
                        }`
                      : "You can choose subjects anytime before checkout"}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSignupStep("subjects")}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#0F172A] hover:bg-slate-100 cursor-pointer"
              >
                <ArrowLeft className="h-3 w-3" />
                {selectedSubjects.length > 0 ? "Edit" : "Choose"}
              </button>
            </div>
          )}

          {isSignup && (
            <>
              <div>
                <label
                  htmlFor="auth-full-name"
                  className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600"
                >
                  Full Name
                </label>
                <div className="relative">
                  <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="auth-full-name"
                    name="name"
                    type="text"
                    required
                    autoComplete="name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g. Namukasa Sarah"
                    className="w-full rounded-xl border border-slate-300 bg-[#F8FAFC] py-2.5 pl-9 pr-3 text-sm text-[#0F172A] placeholder:text-slate-400 focus:border-[#0D9488] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="auth-phone"
                  className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600"
                >
                  Mobile Money Number (Optional)
                </label>
                <div className="relative">
                  <Phone className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="auth-phone"
                    name="tel"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="0772 123 456 or 0752 123 456"
                    className="w-full rounded-xl border border-slate-300 bg-[#F8FAFC] py-2.5 pl-9 pr-24 font-mono text-sm text-[#0F172A] placeholder:text-slate-400 focus:border-[#0D9488] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20"
                  />
                  {detectedNetwork === "MTN" && (
                    <span className="absolute right-2 top-1/2 -translate-y-1/2 rounded bg-[#FFCC00] px-2 py-0.5 font-mono text-[10px] font-bold text-[#0F172A]">
                      MTN MoMo
                    </span>
                  )}
                  {detectedNetwork === "AIRTEL" && (
                    <span className="absolute right-2 top-1/2 -translate-y-1/2 rounded bg-[#E40000] px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                      Airtel
                    </span>
                  )}
                </div>
              </div>
            </>
          )}

          <div>
            <label
              htmlFor="auth-email"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600"
            >
              {isSignup ? "Email Address" : "Email or Username"}
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="auth-email"
                name={isSignup ? "email" : "username"}
                type={isSignup ? "email" : "text"}
                required
                autoComplete={isSignup ? "email" : "username"}
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder={
                  isSignup
                    ? "student@example.com"
                    : "student@example.com or username"
                }
                className="w-full rounded-xl border border-slate-300 bg-[#F8FAFC] py-2.5 pl-9 pr-3 text-sm text-[#0F172A] placeholder:text-slate-400 focus:border-[#0D9488] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20"
              />
            </div>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <label
                htmlFor="auth-password"
                className="block text-xs font-semibold uppercase tracking-wider text-slate-600"
              >
                Password
              </label>
              {!isSignup && (
                <Link
                  href="/forgot-password"
                  className="text-xs font-semibold text-[#0D9488] hover:underline"
                >
                  Forgot password?
                </Link>
              )}
            </div>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="auth-password"
                name="password"
                type={showPassword ? "text" : "password"}
                required
                minLength={8}
                autoComplete={isSignup ? "new-password" : "current-password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 8 characters"
                className="w-full rounded-xl border border-slate-300 bg-[#F8FAFC] py-2.5 pl-9 pr-10 text-sm text-[#0F172A] placeholder:text-slate-400 focus:border-[#0D9488] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 transition hover:text-[#0F172A] cursor-pointer"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0D9488] px-4 py-3 text-sm font-bold text-white transition hover:bg-[#0F766E] disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            {isSignup
              ? isAdminIntent
                ? "Create Admin Account"
                : selectedSubjectIds.length > 0
                  ? "Create Account & Proceed to Payment"
                  : "Create Student Account"
              : "Sign In"}
          </button>
        </form>
      )}

      <div className="mt-6 border-t border-slate-100 pt-4 text-center text-xs text-slate-600">
        {isSignup ? (
          <>
            Already have an account?{" "}
            <Link
              href="/login"
              className="font-bold text-[#0D9488] hover:underline"
            >
              Sign in
            </Link>
          </>
        ) : (
          <>
            New to Kampala Science Hub?{" "}
            <Link
              href="/signup"
              className="font-bold text-[#0D9488] hover:underline"
            >
              Choose subjects &amp; sign up
            </Link>
          </>
        )}
      </div>
    </div>
  );
}
