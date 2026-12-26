import Link from "next/link";
import { Atom, LogOut, Settings } from "lucide-react";
import type { UserRole } from "@/types/database";

interface PortalHeaderProps {
  title: string;
  role: UserRole;
  fullName: string;
  email: string;
}

export function PortalHeader({
  title,
  role,
  fullName,
  email,
}: PortalHeaderProps) {
  return (
    <header className="border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6 lg:px-8">
        <div className="flex min-w-0 items-center gap-3">
          <Link
            href="/"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#0F172A] text-[#0D9488]"
          >
            <Atom className="h-5 w-5" />
          </Link>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="truncate text-sm font-extrabold text-[#0F172A]">
                {title}
              </span>
              <span className="rounded-md bg-[#0D9488]/10 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-[#0F766E]">
                {role}
              </span>
            </div>
            <p className="truncate text-xs text-slate-500">
              {fullName || email}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2 sm:gap-3">
          {role === "student" && (
            <Link
              href="/dashboard"
              className="hidden rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-100 hover:text-[#0F172A] sm:inline-block"
            >
              Dashboard
            </Link>
          )}
          {role === "teacher" && (
            <Link
              href="/teacher"
              className="hidden rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-100 hover:text-[#0F172A] sm:inline-block"
            >
              Teacher Studio
            </Link>
          )}
          {role === "admin" && (
            <Link
              href="/admin"
              className="hidden rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-100 hover:text-[#0F172A] sm:inline-block"
            >
              Admin Console
            </Link>
          )}
          <Link
            href="/settings"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#0F172A] transition hover:border-slate-300 hover:bg-slate-50"
          >
            <Settings className="h-3.5 w-3.5 text-[#0D9488]" />
            <span className="hidden sm:inline">Account Settings</span>
            <span className="sm:hidden">Settings</span>
          </Link>
          <form action="/auth/signout" method="post">
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-1.5 text-xs font-semibold text-[#0F172A] transition hover:border-slate-300 hover:bg-slate-100 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
          </form>
        </div>
      </div>
    </header>
  );
}
