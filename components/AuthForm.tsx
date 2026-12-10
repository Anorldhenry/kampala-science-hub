"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Atom,
  CheckCircle2,
  Loader2,
  Lock,
  Mail,
  Phone,
  ShieldAlert,
  User,
} from "lucide-react";
import { detectUgandaNetwork, normalizeUgandaPhone } from "@/lib/pricing";

interface AuthFormProps {
  mode: "login" | "signup";
  isConfigured: boolean;
  nextPath?: string;
  notice?: string;
  adminExists?: boolean;
}

export function AuthForm({
  mode,
  isConfigured,
  nextPath,
  notice,
  adminExists = false,
}: AuthFormProps) {
  const router = useRouter();
  const isSignup = mode === "signup";
  const isAdminIntent = nextPath === "/admin";
  const adminSignupLocked = isSignup && isAdminIntent && adminExists;

  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const detectedNetwork = useMemo(() => detectUgandaNetwork(phone), [phone]);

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
        "An admin account already exists. Ask the existing admin to grant you admin access from the Admin Console."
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
            email: email.trim(),
            password,
            intent: isAdminIntent ? "admin" : "student",
            nextPath,
          }),
        });

        const payload = (await res.json()) as {
          error?: string;
          redirectTo?: string;
        };

        if (!res.ok) {
          setErrorMsg(payload.error || "Unable to create account.");
          return;
        }

        setSuccessMsg("Account created! Redirecting to your portal...");
        router.push(payload.redirectTo || (isAdminIntent ? "/admin" : "/dashboard"));
        router.refresh();
        return;
      }

      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim(),
          password,
          nextPath,
        }),
      });

      const payload = (await res.json()) as {
        error?: string;
        redirectTo?: string;
      };

      if (!res.ok) {
        setErrorMsg(payload.error || "Sign in failed.");
        return;
      }

      router.push(payload.redirectTo || "/dashboard");
      router.refresh();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Authentication request failed."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
      <div className="mb-6 flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0F172A] text-[#0D9488]">
          {isAdminIntent ? (
            <Lock className="h-5 w-5" />
          ) : (
            <Atom className="h-5 w-5" />
          )}
        </span>
        <div>
          <h1 className="text-xl font-extrabold tracking-tight text-[#0F172A]">
            {isAdminIntent
              ? isSignup
                ? "Admin Account Registration"
                : "Admin Console Sign In"
              : isSignup
                ? "Create Student Account"
                : "Sign In to Science Hub"}
          </h1>
          <p className="text-xs text-slate-500">
            {isAdminIntent
              ? isSignup
                ? adminSignupLocked
                  ? "Initial administrator already configured"
                  : "Sets up the primary administrator account in Neon"
                : "Sign in with an account assigned the admin role"
              : isSignup
                ? "Auto-enrolls as a student profile for Ugandan holiday revision"
                : "Access your lessons, teacher studio, or admin console"}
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
                An admin account already exists. To create another admin, create a
                standard account and have the existing admin update its role in the{" "}
                <span className="font-semibold">Admin Console</span>.
              </p>
            </div>
          </div>
          <Link
            href="/login?next=/admin"
            className="flex w-full items-center justify-center rounded-xl bg-[#0F172A] px-4 py-3 text-sm font-bold text-white transition hover:bg-slate-800"
          >
            Go to Admin Sign In
          </Link>
          <Link
            href="/signup"
            className="flex w-full items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-[#0F172A] transition hover:bg-slate-50"
          >
            Create Student Account Instead
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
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
                    type="text"
                    required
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
                    type="tel"
                    inputMode="tel"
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
              Email Address
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="auth-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={
                  isAdminIntent ? "admin@example.com" : "student@example.com"
                }
                className="w-full rounded-xl border border-slate-300 bg-[#F8FAFC] py-2.5 pl-9 pr-3 text-sm text-[#0F172A] placeholder:text-slate-400 focus:border-[#0D9488] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="auth-password"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600"
            >
              Password
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="auth-password"
                type="password"
                required
                minLength={8}
                autoComplete={isSignup ? "new-password" : "current-password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 8 characters"
                className="w-full rounded-xl border border-slate-300 bg-[#F8FAFC] py-2.5 pl-9 pr-3 text-sm text-[#0F172A] placeholder:text-slate-400 focus:border-[#0D9488] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20"
              />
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
              href={isAdminIntent ? "/login?next=/admin" : "/login"}
              className="font-bold text-[#0D9488] hover:underline"
            >
              Sign in
            </Link>
          </>
        ) : (
          <>
            New to Kampala Science Hub?{" "}
            <Link
              href={isAdminIntent ? "/signup?next=/admin" : "/signup"}
              className="font-bold text-[#0D9488] hover:underline"
            >
              Create account
            </Link>
          </>
        )}
      </div>
    </div>
  );
}
