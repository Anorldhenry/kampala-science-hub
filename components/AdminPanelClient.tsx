"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CalendarRange,
  CheckCircle2,
  Coins,
  Loader2,
  PlusCircle,
  Shield,
} from "lucide-react";
import { formatUgx } from "@/lib/pricing";
import type {
  HolidayPeriod,
  Profile,
  Transaction,
  UserRole,
} from "@/types/database";

interface AdminPanelClientProps {
  currentAdminId: string;
  holidayPeriods: HolidayPeriod[];
  profiles: Profile[];
  transactions: Transaction[];
}

export function AdminPanelClient({
  currentAdminId,
  holidayPeriods,
  profiles,
  transactions,
}: AdminPanelClientProps) {
  const router = useRouter();

  const [newName, setNewName] = useState("");
  const [newStart, setNewStart] = useState("");
  const [newEnd, setNewEnd] = useState("");
  const [newPrice, setNewPrice] = useState(35000);
  const [newActive, setNewActive] = useState(true);
  const [priceDrafts, setPriceDrafts] = useState<Record<string, number>>(() => {
    const initial: Record<string, number> = {};
    holidayPeriods.forEach((p) => {
      initial[p.id] = p.base_price_ugx;
    });
    return initial;
  });
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "error" | "success";
    text: string;
  } | null>(null);

  const totalRevenueUgx = transactions
    .filter((t) => t.status === "successful")
    .reduce((sum, t) => sum + t.amount_ugx, 0);

  async function handleCreatePeriod(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFeedback(null);
    setBusyId("create-period");

    try {
      const res = await fetch("/api/admin/holiday-periods", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newName,
          startDate: newStart,
          endDate: newEnd,
          basePriceUgx: Number(newPrice),
          isActive: newActive,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || "Failed to create holiday period.");
      }
      setNewName("");
      setNewStart("");
      setNewEnd("");
      setFeedback({ type: "success", text: "Holiday period created." });
      router.refresh();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Request failed.",
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleUpdatePeriod(
    id: string,
    payload: { basePriceUgx?: number; isActive?: boolean }
  ) {
    setFeedback(null);
    setBusyId(id);
    try {
      const res = await fetch("/api/admin/holiday-periods", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, ...payload }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || "Failed to update holiday period.");
      }
      setFeedback({ type: "success", text: "Holiday period updated." });
      router.refresh();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Update failed.",
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleRoleChange(profileId: string, role: UserRole) {
    setFeedback(null);
    setBusyId(`role:${profileId}`);
    try {
      const res = await fetch("/api/admin/users/role", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profileId, role }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || "Failed to change role.");
      }
      setFeedback({ type: "success", text: `Updated role to ${role}.` });
      router.refresh();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Role update failed.",
      });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-8">
      {/* KPI Overview */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-[#0F172A] p-5 text-white">
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-300">
              Verified Mobile Money Volume
            </span>
            <Coins className="h-4 w-4 text-[#0D9488]" />
          </div>
          <div className="mt-2 font-mono text-2xl font-extrabold">
            {formatUgx(totalRevenueUgx)}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-500">Registered Profiles</span>
            <Shield className="h-4 w-4 text-[#0D9488]" />
          </div>
          <div className="mt-2 font-mono text-2xl font-extrabold text-[#0F172A]">
            {profiles.length}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-500">Holiday Terms</span>
            <CalendarRange className="h-4 w-4 text-[#0D9488]" />
          </div>
          <div className="mt-2 font-mono text-2xl font-extrabold text-[#0F172A]">
            {holidayPeriods.length}
          </div>
        </div>
      </section>

      {feedback && (
        <div
          className={`flex items-start gap-2 rounded-xl border p-3.5 text-xs ${
            feedback.type === "error"
              ? "border-red-200 bg-red-50 text-red-800"
              : "border-teal-200 bg-teal-50 text-teal-900"
          }`}
        >
          {feedback.type === "error" ? (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#E40000]" />
          ) : (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#0D9488]" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Holiday Periods & UGX Pricing */}
      <section className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        <form
          onSubmit={handleCreatePeriod}
          className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-6 space-y-4"
        >
          <div className="flex items-center gap-2">
            <PlusCircle className="h-4 w-4 text-[#0D9488]" />
            <h2 className="text-base font-bold text-[#0F172A]">
              Add Holiday Period
            </h2>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              Term Name
            </label>
            <input
              type="text"
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="e.g. Term 1 Short Holiday (2027)"
              className="w-full rounded-xl border border-slate-300 bg-[#F8FAFC] px-3 py-2 text-sm text-[#0F172A]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Start Date
              </label>
              <input
                type="date"
                required
                value={newStart}
                onChange={(e) => setNewStart(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-[#F8FAFC] px-3 py-2 font-mono text-xs text-[#0F172A]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                End Date
              </label>
              <input
                type="date"
                required
                value={newEnd}
                onChange={(e) => setNewEnd(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-[#F8FAFC] px-3 py-2 font-mono text-xs text-[#0F172A]"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              Base Price per Subject (UGX)
            </label>
            <input
              type="number"
              required
              min={1000}
              step={500}
              value={newPrice}
              onChange={(e) => setNewPrice(Number(e.target.value))}
              className="w-full rounded-xl border border-slate-300 bg-[#F8FAFC] px-3 py-2 font-mono text-sm text-[#0F172A]"
            />
          </div>

          <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={newActive}
              onChange={(e) => setNewActive(e.target.checked)}
              className="h-4 w-4 accent-[#0D9488]"
            />
            Activate immediately (deactivates current term)
          </label>

          <button
            type="submit"
            disabled={busyId === "create-period"}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0D9488] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-[#0F766E] disabled:opacity-60 cursor-pointer"
          >
            {busyId === "create-period" && (
              <Loader2 className="h-4 w-4 animate-spin" />
            )}
            Create Holiday Period
          </button>
        </form>

        <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-6">
          <h2 className="text-base font-bold text-[#0F172A]">
            Holiday Periods &amp; Base UGX Rate
          </h2>
          <div className="mt-4 divide-y divide-slate-100">
            {holidayPeriods.map((period) => (
              <div
                key={period.id}
                className="flex flex-col justify-between gap-3 py-4 sm:flex-row sm:items-center"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-[#0F172A]">
                      {period.name}
                    </span>
                    {period.is_active && (
                      <span className="rounded-full bg-[#0D9488]/10 px-2 py-0.5 font-mono text-[10px] font-bold text-[#0F766E]">
                        ACTIVE
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 font-mono text-xs text-slate-500">
                    {period.start_date} → {period.end_date}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="number"
                    min={1000}
                    step={500}
                    value={priceDrafts[period.id] ?? period.base_price_ugx}
                    onChange={(e) =>
                      setPriceDrafts((prev) => ({
                        ...prev,
                        [period.id]: Number(e.target.value),
                      }))
                    }
                    className="w-28 rounded-lg border border-slate-300 bg-[#F8FAFC] px-2.5 py-1.5 font-mono text-xs text-[#0F172A]"
                  />
                  <button
                    type="button"
                    disabled={busyId === period.id}
                    onClick={() =>
                      handleUpdatePeriod(period.id, {
                        basePriceUgx:
                          priceDrafts[period.id] ?? period.base_price_ugx,
                      })
                    }
                    className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-[#0F172A] hover:bg-slate-100 cursor-pointer"
                  >
                    Save UGX
                  </button>
                  {!period.is_active && (
                    <button
                      type="button"
                      disabled={busyId === period.id}
                      onClick={() =>
                        handleUpdatePeriod(period.id, { isActive: true })
                      }
                      className="rounded-lg bg-[#0F172A] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
                    >
                      Set Active
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* User Role Assignment */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6">
        <h2 className="text-base font-bold text-[#0F172A]">
          User Role Management (Assign Teachers &amp; Admins)
        </h2>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-[#F8FAFC] text-[11px] uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Email</th>
                <th className="px-4 py-3">Phone</th>
                <th className="px-4 py-3">Current Role</th>
                <th className="px-4 py-3">Assign Role</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {profiles.map((p) => (
                <tr key={p.id}>
                  <td className="px-4 py-3 font-semibold text-[#0F172A]">
                    {p.full_name || "Unnamed User"}
                  </td>
                  <td className="px-4 py-3 font-mono text-slate-600">
                    {p.email || "—"}
                  </td>
                  <td className="px-4 py-3 font-mono text-slate-600">
                    {p.phone_number || "—"}
                  </td>
                  <td className="px-4 py-3">
                    <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-[#0F172A]">
                      {p.role}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <select
                      disabled={
                        p.id === currentAdminId || busyId === `role:${p.id}`
                      }
                      value={p.role}
                      onChange={(e) =>
                        handleRoleChange(p.id, e.target.value as UserRole)
                      }
                      className="rounded-lg border border-slate-300 bg-[#F8FAFC] px-2.5 py-1 font-mono text-xs text-[#0F172A] disabled:opacity-60"
                    >
                      <option value="student">student</option>
                      <option value="teacher">teacher</option>
                      <option value="admin">admin</option>
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Platform Payouts / Transactions */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6">
        <h2 className="text-base font-bold text-[#0F172A]">
          Recent Mobile Money Transactions ({transactions.length})
        </h2>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-[#F8FAFC] text-[11px] uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3">Reference</th>
                <th className="px-4 py-3">Network</th>
                <th className="px-4 py-3">Phone</th>
                <th className="px-4 py-3">Amount</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {transactions.map((tx) => (
                <tr key={tx.id}>
                  <td className="px-4 py-3 font-mono font-semibold text-[#0F172A]">
                    {tx.tx_ref}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                        tx.network === "MTN"
                          ? "bg-[#FFCC00] text-[#0F172A]"
                          : "bg-[#E40000] text-white"
                      }`}
                    >
                      {tx.network}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-mono text-slate-600">
                    {tx.phone_number}
                  </td>
                  <td className="px-4 py-3 font-mono font-bold text-[#0F172A]">
                    {formatUgx(tx.amount_ugx)}
                  </td>
                  <td className="px-4 py-3 font-mono uppercase">
                    {tx.status}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
