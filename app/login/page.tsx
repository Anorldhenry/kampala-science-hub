import { Suspense } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { AuthForm } from "@/components/AuthForm";
import { isAuthReady } from "@/lib/auth";

async function LoginContent({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; notice?: string }>;
}) {
  const params = await searchParams;
  const isConfigured = isAuthReady();

  return (
    <AuthForm
      mode="login"
      isConfigured={isConfigured}
      nextPath={params.next}
      notice={params.notice}
    />
  );
}

export default function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; notice?: string }>;
}) {
  return (
    <div className="min-h-screen bg-[#F8FAFC] px-4 py-12">
      <div className="mx-auto mb-8 max-w-md">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 transition hover:text-[#0F172A]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Kampala Science Hub
        </Link>
      </div>
      <div className="flex justify-center">
        <Suspense
          fallback={
            <div className="h-96 w-full max-w-md animate-pulse rounded-2xl border border-slate-200 bg-white" />
          }
        >
          <LoginContent searchParams={searchParams} />
        </Suspense>
      </div>
    </div>
  );
}
