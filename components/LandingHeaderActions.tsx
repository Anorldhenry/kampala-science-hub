"use client";

import Link from "next/link";
import { LayoutDashboard, Settings } from "lucide-react";
import { useClientSession } from "@/lib/client-session";

export function LandingHeaderActions() {
  const session = useClientSession();

  if (session.authenticated && session.user) {
    return (
      <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
        <Link
          href="/settings"
          className="inline-flex items-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-semibold text-[#0F172A] transition hover:bg-slate-100 sm:px-3 sm:text-sm"
        >
          <Settings className="h-3.5 w-3.5 text-[#0D9488]" />
          <span className="hidden sm:inline">Account Settings</span>
          <span className="sm:hidden">Settings</span>
        </Link>
        <Link
          href={session.user.portalHref}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#0D9488] px-3 py-2 text-xs font-bold text-white transition hover:bg-[#0F766E] sm:px-4 sm:text-sm"
        >
          <LayoutDashboard className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">{session.user.portalLabel}</span>
          <span className="sm:hidden">Portal</span>
        </Link>
      </div>
    );
  }

  return (
    <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
      <Link
        href="/login"
        className="rounded-xl px-2.5 py-2 text-xs font-semibold text-[#0F172A] transition hover:bg-slate-100 sm:px-3.5 sm:text-sm"
      >
        Sign In
      </Link>
      <Link
        href="/signup"
        className="rounded-xl bg-[#0D9488] px-3 py-2 text-xs font-bold text-white transition hover:bg-[#0F766E] sm:px-4 sm:text-sm"
      >
        Get Started
      </Link>
    </div>
  );
}
