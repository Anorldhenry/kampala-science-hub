import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { ForgotPasswordForm } from "@/components/ForgotPasswordForm";
import { isAuthReady } from "@/lib/auth";

export default function ForgotPasswordPage() {
  const isConfigured = isAuthReady();

  return (
    <div className="min-h-screen bg-[#F8FAFC] px-4 py-12">
      <div className="mx-auto mb-8 max-w-md">
        <Link
          href="/login"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 transition hover:text-[#0F172A]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Sign In
        </Link>
      </div>
      <div className="flex justify-center">
        <ForgotPasswordForm isConfigured={isConfigured} />
      </div>
    </div>
  );
}
