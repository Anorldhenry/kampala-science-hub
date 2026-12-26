"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { useClientSession } from "@/lib/client-session";

interface SubjectEnrollLinkProps {
  subjectId: string;
}

export function SubjectEnrollLink({ subjectId }: SubjectEnrollLinkProps) {
  const session = useClientSession();
  const encodedId = encodeURIComponent(subjectId);
  const href = session.authenticated
    ? `/checkout?subjects=${encodedId}`
    : `/signup?subjects=${encodedId}`;

  return (
    <Link
      href={href}
      className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0D9488] transition hover:text-[#0F766E]"
    >
      {session.authenticated ? "Checkout" : "Enroll"}
      <ArrowRight className="h-3.5 w-3.5" />
    </Link>
  );
}
