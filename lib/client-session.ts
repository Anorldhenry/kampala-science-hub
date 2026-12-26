"use client";

import { useEffect, useState } from "react";
import type { UserRole } from "@/types/database";

export interface ClientSessionUser {
  fullName: string;
  email: string;
  role: UserRole;
  phoneNumber: string | null;
  portalHref: string;
  portalLabel: string;
}

export interface ClientSessionState {
  loading: boolean;
  authenticated: boolean;
  user: ClientSessionUser | null;
}

let inFlightSessionFetch: Promise<{
  authenticated: boolean;
  user: ClientSessionUser | null;
}> | null = null;

async function fetchClientSession(forceRefresh = false): Promise<{
  authenticated: boolean;
  user: ClientSessionUser | null;
}> {
  if (!forceRefresh && inFlightSessionFetch) {
    return inFlightSessionFetch;
  }

  const request = fetch("/api/auth/session", {
    method: "GET",
    cache: "no-store",
  })
    .then(async (res) => {
      if (!res.ok) {
        return { authenticated: false, user: null };
      }
      const data = (await res.json()) as {
        authenticated?: boolean;
        user?: ClientSessionUser | null;
      };
      return {
        authenticated: Boolean(data.authenticated && data.user),
        user: data.user ?? null,
      };
    })
    .catch(() => ({ authenticated: false, user: null }));

  inFlightSessionFetch = request;
  try {
    return await request;
  } finally {
    if (inFlightSessionFetch === request) {
      inFlightSessionFetch = null;
    }
  }
}

/**
 * Lightweight browser session hook that lets cached public landing sections
 * upgrade CTAs cleanly for already signed-in users without breaking PPR.
 */
export function useClientSession(): ClientSessionState {
  const [state, setState] = useState<ClientSessionState>({
    loading: true,
    authenticated: false,
    user: null,
  });

  useEffect(() => {
    let active = true;

    async function sync(forceRefresh = false) {
      const result = await fetchClientSession(forceRefresh);
      if (!active) return;
      setState({
        loading: false,
        authenticated: result.authenticated,
        user: result.user,
      });
    }

    void sync(false);

    function handleResume() {
      void sync(true);
    }

    window.addEventListener("pageshow", handleResume);
    window.addEventListener("focus", handleResume);
    return () => {
      active = false;
      window.removeEventListener("pageshow", handleResume);
      window.removeEventListener("focus", handleResume);
    };
  }, []);

  return state;
}
