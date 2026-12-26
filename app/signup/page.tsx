import { Suspense } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { AuthForm } from "@/components/AuthForm";
import {
  getRolePortalInfo,
  getSessionUser,
  hasAnyAdmin,
  isAuthReady,
} from "@/lib/auth";
import { getPublicCatalog } from "@/lib/catalog";

async function SignupContent({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; subjects?: string; phone?: string }>;
}) {
  const params = await searchParams;
  const safeNext = params.next?.startsWith("/teacher") ? undefined : params.next;
  const isAdminBootstrap = safeNext === "/admin";

  const isConfigured = isAuthReady();
  const [existingUser, catalog, adminExists] = await Promise.all([
    isConfigured ? getSessionUser() : Promise.resolve(null),
    getPublicCatalog(),
    isConfigured && isAdminBootstrap ? hasAnyAdmin() : Promise.resolve(false),
  ]);

  let activeSessionNotice: string | undefined;
  let activePortal: { href: string; label: string } | undefined;

  if (existingUser) {
    const displayName = existingUser.profile.full_name || existingUser.email;
    const portal = getRolePortalInfo(existingUser.role);
    activeSessionNotice = `Signed in as ${displayName}. Completing sign-up below creates and switches to the new account.`;
    activePortal = { href: portal.href, label: `Continue to ${portal.label}` };
  }

  const validSubjectIds = new Set(catalog.subjects.map((s) => s.id));
  const initialSubjectIds = (params.subjects ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter((id) => validSubjectIds.has(id));

  return (
    <AuthForm
      mode="signup"
      isConfigured={isConfigured}
      nextPath={safeNext}
      activeSessionNotice={activeSessionNotice}
      activePortal={activePortal}
      adminExists={adminExists}
      subjects={catalog.subjects}
      holidayPeriod={catalog.holidayPeriod}
      initialSubjectIds={Array.from(new Set(initialSubjectIds))}
      initialPhone={params.phone ?? ""}
    />
  );
}

export default function SignupPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; subjects?: string; phone?: string }>;
}) {
  return (
    <div className="min-h-screen bg-[#F8FAFC] px-4 py-12">
      <div className="mx-auto mb-8 max-w-xl">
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
            <div className="h-96 w-full max-w-xl animate-pulse rounded-2xl border border-slate-200 bg-white" />
          }
        >
          <SignupContent searchParams={searchParams} />
        </Suspense>
      </div>
    </div>
  );
}
