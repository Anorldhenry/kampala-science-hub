import { Suspense } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { AccountSettingsClient } from "@/components/AccountSettingsClient";
import { PortalHeader } from "@/components/PortalHeader";
import { getRolePortalInfo, requireRole } from "@/lib/auth";

async function SettingsContent() {
  const ctx = await requireRole(["student", "teacher", "admin"], "/settings");
  const portal = getRolePortalInfo(ctx.role);

  return (
    <div className="min-h-screen bg-[#F8FAFC]">
      <PortalHeader
        title="Account Settings"
        role={ctx.role}
        fullName={ctx.profile.full_name}
        email={ctx.email}
      />

      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <div className="mb-6">
          <Link
            href={portal.href}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 transition hover:text-[#0F172A]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to {portal.label}
          </Link>
        </div>

        <AccountSettingsClient
          initialProfile={{
            email: ctx.email,
            username: ctx.profile.username ?? null,
            fullName: ctx.profile.full_name,
            role: ctx.role,
            phoneNumber: ctx.profile.phone_number,
          }}
        />
      </main>
    </div>
  );
}

export default function SettingsPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#F8FAFC] p-8">
          <div className="mx-auto h-64 max-w-5xl animate-pulse rounded-2xl bg-slate-200" />
        </div>
      }
    >
      <SettingsContent />
    </Suspense>
  );
}
