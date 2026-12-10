"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Lock, LogIn, UserPlus } from "lucide-react";

export function AdminLockMenu() {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    function handleClickOutside(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
      }
    }

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label="Admin sign in or sign up"
        title="Admin Access"
        className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-[#F8FAFC] text-[#0F172A] transition hover:border-[#0D9488] hover:bg-[#0F172A] hover:text-white cursor-pointer"
      >
        <Lock className="h-4 w-4" />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 mt-2 w-48 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg z-50"
        >
          <div className="px-2.5 py-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Admin Access
          </div>
          <Link
            href="/login?next=/admin"
            role="menuitem"
            onClick={() => setOpen(false)}
            className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-semibold text-[#0F172A] transition hover:bg-slate-100"
          >
            <LogIn className="h-3.5 w-3.5 text-[#0D9488]" />
            Admin Sign In
          </Link>
          <Link
            href="/signup?next=/admin"
            role="menuitem"
            onClick={() => setOpen(false)}
            className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-semibold text-[#0F172A] transition hover:bg-slate-100"
          >
            <UserPlus className="h-3.5 w-3.5 text-[#0D9488]" />
            Admin Sign Up
          </Link>
        </div>
      )}
    </div>
  );
}
