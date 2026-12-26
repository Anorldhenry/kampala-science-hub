"use client";

import { useCallback, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";

export type PortalToastType = "success" | "error" | "info";

export interface PortalToastItem {
  id: string;
  type: PortalToastType;
  text: string;
}

export function usePortalToasts() {
  const [toasts, setToasts] = useState<PortalToastItem[]>([]);
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(
    new Map()
  );

  const dismissToast = useCallback((id: string) => {
    const existingTimer = timersRef.current.get(id);
    if (existingTimer) {
      clearTimeout(existingTimer);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const pushToast = useCallback(
    (type: PortalToastType, text: string) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const durationMs = type === "error" ? 10000 : 6000;

      setToasts((prev) => [...prev.slice(-3), { id, type, text }]);

      const timer = setTimeout(() => {
        timersRef.current.delete(id);
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, durationMs);
      timersRef.current.set(id, timer);
    },
    []
  );

  return { toasts, pushToast, dismissToast };
}

export function PortalToastContainer({
  toasts,
  onDismiss,
}: {
  toasts: PortalToastItem[];
  onDismiss: (id: string) => void;
}) {
  if (toasts.length === 0) return null;

  return (
    <div
      className="pointer-events-none fixed bottom-4 left-4 right-4 z-50 flex flex-col gap-2.5 sm:bottom-5 sm:left-auto sm:right-5 sm:w-96"
      aria-live="polite"
      aria-relevant="additions"
    >
      {toasts.map((toast) => {
        const isError = toast.type === "error";
        const isSuccess = toast.type === "success";
        return (
          <div
            key={toast.id}
            role={isError ? "alert" : "status"}
            className={`pointer-events-auto flex items-start gap-2.5 rounded-2xl border p-3.5 text-xs shadow-lg backdrop-blur transition-all ${
              isError
                ? "border-red-300 bg-red-50/95 text-red-950"
                : isSuccess
                  ? "border-teal-300 bg-teal-50/95 text-teal-950"
                  : "border-slate-300 bg-white/95 text-[#0F172A]"
            }`}
          >
            {isError ? (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#E40000]" />
            ) : isSuccess ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#0D9488]" />
            ) : (
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#0F172A]" />
            )}
            <span className="min-w-0 flex-1 font-medium leading-relaxed">
              {toast.text}
            </span>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="Dismiss notification"
              className="shrink-0 rounded-lg p-1 text-slate-500 transition hover:bg-black/5 hover:text-[#0F172A] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
