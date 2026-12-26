import { Suspense } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { AuthForm } from "@/components/AuthForm";
import { getRolePortalInfo, getSessionUser, isAuthReady } from "@/lib/auth";

async function LoginContent({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; notice?: string }>;
}) {
  const params = await searchParams;
  const isConfigured = isAuthReady();
  const existingUser = isConfigured ? await getSessionUser() : null;

  // Never advertise or preserve staff portals (/admin, /teacher) in login links
  const safeNext =
    params.next &&
    !params.next.startsWith("/admin") &&
    !params.next.startsWith("/teacher")
      ? params.next
      : undefined;

  let activeSessionNotice: string | undefined;
  let activePortal: { href: string; label: string } | undefined;

  if (existingUser) {
    const displayName = existingUser.profile.full_name || existingUser.email;
    const portal = getRolePortalInfo(existingUser.role);
    const isCheckoutPortal = safeNext?.startsWith("/checkout") ?? false;

    if (isCheckoutPortal && safeNext) {
      activeSessionNotice = `Signed in as ${displayName}. Sign in below to switch accounts, or continue to Mobile Money checkout.`;
      activePortal = { href: safeNext, label: "Continue to Checkout" };
    } else {
      activeSessionNotice = `Signed in as ${displayName}. Signing in below switches this browser to another account.`;
      activePortal = { href: portal.href, label: `Continue to ${portal.label}` };
    }
  }

  return (
    <AuthForm
      mode="login"
      isConfigured={isConfigured}
      nextPath={safeNext}
      notice={params.notice}
      activeSessionNotice={activeSessionNotice}
      activePortal={activePortal}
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
