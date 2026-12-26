"use client";

import { useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  KeyRound,
  Loader2,
  Mail,
} from "lucide-react";

interface ForgotPasswordFormProps {
  isConfigured: boolean;
}

export function ForgotPasswordForm({ isConfigured }: ForgotPasswordFormProps) {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [devResetPath, setDevResetPath] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setDevResetPath(null);

    if (!isConfigured) {
      setErrorMsg(
        "Neon PostgreSQL is not configured yet. Configure authentication in .env.local first."
      );
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });
      const data = (await res.json()) as {
        message?: string;
        error?: string;
        devResetPath?: string;
      };

      if (!res.ok) {
        setErrorMsg(
          data.error ?? "Unable to process password reset right now."
        );
        return;
      }

      setSuccessMsg(
        data.message ??
          "If an account with that email exists, password reset instructions have been prepared."
      );
      if (data.devResetPath) {
        setDevResetPath(data.devResetPath);
      }
    } catch {
      setErrorMsg("Network error while requesting a password reset link.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
      <div className="mb-6 flex items-center gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0F172A] text-[#0D9488]">
          <KeyRound className="h-5 w-5" />
        </span>
        <div>
          <h1 className="text-xl font-extrabold tracking-tight text-[#0F172A]">
            Reset Your Password
          </h1>
          <p className="text-xs text-slate-500">
            Enter the email linked to your Kampala Science Hub account
          </p>
        </div>
      </div>

      {!isConfigured && (
        <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-900">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
          <span>
            Database authentication is not configured in{" "}
            <code className="font-mono">.env.local</code> yet.
          </span>
        </div>
      )}

      {errorMsg && (
        <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#E40000]" />
          <span>{errorMsg}</span>
        </div>
      )}

      {successMsg && (
        <div className="mb-4 space-y-2 rounded-xl border border-teal-200 bg-teal-50 p-3.5 text-xs text-teal-900">
          <div className="flex items-start gap-2">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#0D9488]" />
            <span>{successMsg}</span>
          </div>
          {devResetPath && (
            <div className="rounded-lg border border-teal-300 bg-white p-2.5 text-[11px] text-slate-700">
              <p className="font-semibold text-[#0F172A]">
                Local Dev Preview (no email provider configured):
              </p>
              <Link
                href={devResetPath}
                className="mt-1 inline-flex items-center gap-1 font-bold text-[#0D9488] hover:underline"
              >
                Open one-time reset link
                <ArrowRight className="h-3 w-3" />
              </Link>
            </div>
          )}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label
            htmlFor="forgot-email"
            className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600"
          >
            Account Email Address
          </label>
          <div className="relative">
            <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              id="forgot-email"
              name="email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="student@example.com"
              className="w-full rounded-xl border border-slate-300 bg-[#F8FAFC] py-2.5 pl-9 pr-3 text-sm text-[#0F172A] placeholder:text-slate-400 focus:border-[#0D9488] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0D9488] px-4 py-3 text-sm font-bold text-white transition hover:bg-[#0F766E] disabled:opacity-60 cursor-pointer"
        >
          {loading && <Loader2 className="h-4 w-4 animate-spin" />}
          Send Reset Link
        </button>
      </form>

      <div className="mt-6 border-t border-slate-100 pt-4 text-center text-xs text-slate-600">
        Remembered your password?{" "}
        <Link href="/login" className="font-bold text-[#0D9488] hover:underline">
          Back to Sign In
        </Link>
      </div>
    </div>
  );
}
