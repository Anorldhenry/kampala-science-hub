"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  Phone,
  ShieldCheck,
  User,
} from "lucide-react";
import { detectUgandaNetwork, normalizeUgandaPhone } from "@/lib/pricing";
import type { UserRole } from "@/types/database";

interface AccountSettingsClientProps {
  initialProfile: {
    email: string;
    username: string | null;
    fullName: string;
    role: UserRole;
    phoneNumber: string | null;
  };
}

export function AccountSettingsClient({
  initialProfile,
}: AccountSettingsClientProps) {
  const router = useRouter();

  const [fullName, setFullName] = useState(initialProfile.fullName);
  const [phoneInput, setPhoneInput] = useState(
    initialProfile.phoneNumber ?? ""
  );
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState<{
    type: "error" | "success";
    text: string;
  } | null>(null);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [showPasswords, setShowPasswords] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordMsg, setPasswordMsg] = useState<{
    type: "error" | "success";
    text: string;
  } | null>(null);

  const detectedNetwork = useMemo(
    () => detectUgandaNetwork(phoneInput),
    [phoneInput]
  );

  async function handleSaveProfile(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setProfileMsg(null);

    const trimmedName = fullName.trim();
    if (trimmedName.length < 2 || trimmedName.length > 100) {
      setProfileMsg({
        type: "error",
        text: "Display name must be between 2 and 100 characters.",
      });
      return;
    }

    let normalizedPhone = "";
    if (phoneInput.trim()) {
      const normalized = normalizeUgandaPhone(phoneInput);
      if (!normalized) {
        setProfileMsg({
          type: "error",
          text: "Enter a valid Ugandan number (07X... or +2567X...), or clear it.",
        });
        return;
      }
      normalizedPhone = normalized;
    }

    setSavingProfile(true);
    try {
      const res = await fetch("/api/account/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "profile",
          fullName: trimmedName,
          phoneNumber: normalizedPhone,
        }),
      });
      const data = (await res.json()) as {
        message?: string;
        error?: string;
        profile?: { fullName: string; phoneNumber: string | null };
      };

      if (!res.ok) {
        setProfileMsg({
          type: "error",
          text: data.error ?? "Unable to update profile settings.",
        });
        return;
      }

      if (data.profile) {
        setFullName(data.profile.fullName);
        setPhoneInput(data.profile.phoneNumber ?? "");
      }
      setProfileMsg({
        type: "success",
        text:
          data.message ?? "Profile and Mobile Money default updated.",
      });
      router.refresh();
    } catch {
      setProfileMsg({
        type: "error",
        text: "Network error while saving profile settings.",
      });
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleChangePassword(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPasswordMsg(null);

    if (!currentPassword) {
      setPasswordMsg({
        type: "error",
        text: "Enter your current password to verify your identity.",
      });
      return;
    }

    if (newPassword.length < 8 || newPassword.length > 128) {
      setPasswordMsg({
        type: "error",
        text: "New password must be between 8 and 128 characters long.",
      });
      return;
    }

    if (newPassword !== confirmNewPassword) {
      setPasswordMsg({
        type: "error",
        text: "New passwords do not match.",
      });
      return;
    }

    if (newPassword === currentPassword) {
      setPasswordMsg({
        type: "error",
        text: "New password must differ from your current password.",
      });
      return;
    }

    setSavingPassword(true);
    try {
      const res = await fetch("/api/account/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "password",
          currentPassword,
          newPassword,
        }),
      });
      const data = (await res.json()) as { message?: string; error?: string };

      if (!res.ok) {
        setPasswordMsg({
          type: "error",
          text: data.error ?? "Unable to update password.",
        });
        return;
      }

      setCurrentPassword("");
      setNewPassword("");
      setConfirmNewPassword("");
      setPasswordMsg({
        type: "success",
        text:
          data.message ??
          "Password updated. Other devices have been signed out.",
      });
    } catch {
      setPasswordMsg({
        type: "error",
        text: "Network error while updating password.",
      });
    } finally {
      setSavingPassword(false);
    }
  }

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Left: Account Summary & Profile Form */}
      <div className="space-y-6 lg:col-span-7">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
            <div>
              <h1 className="text-lg font-extrabold text-[#0F172A]">
                Profile &amp; Mobile Money Defaults
              </h1>
              <p className="text-xs text-slate-500">
                Keep your display name and default MTN MoMo / Airtel Money number
                up to date for faster checkout.
              </p>
            </div>
            <span className="rounded-full bg-[#0D9488]/10 px-3 py-1 font-mono text-[11px] font-bold uppercase text-[#0F766E]">
              {initialProfile.role}
            </span>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-[#F8FAFC] p-3.5 text-xs sm:grid-cols-2">
            <div>
              <span className="flex items-center gap-1 font-mono text-[10px] uppercase tracking-wider text-slate-500">
                <Mail className="h-3 w-3" /> Account Email
              </span>
              <p className="mt-0.5 truncate font-semibold text-[#0F172A]">
                {initialProfile.email}
              </p>
            </div>
            <div>
              <span className="font-mono text-[10px] uppercase tracking-wider text-slate-500">
                Sign-In Username
              </span>
              <p className="mt-0.5 truncate font-mono font-semibold text-[#0F172A]">
                {initialProfile.username || "Use email address"}
              </p>
            </div>
          </div>

          {profileMsg && (
            <div
              className={`mt-4 flex items-start gap-2 rounded-xl border p-3 text-xs ${
                profileMsg.type === "error"
                  ? "border-red-200 bg-red-50 text-red-800"
                  : "border-teal-200 bg-teal-50 text-teal-900"
              }`}
            >
              {profileMsg.type === "error" ? (
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#E40000]" />
              ) : (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#0D9488]" />
              )}
              <span>{profileMsg.text}</span>
            </div>
          )}

          <form onSubmit={handleSaveProfile} className="mt-5 space-y-4">
            <div>
              <label
                htmlFor="settings-full-name"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600"
              >
                Display Name
              </label>
              <div className="relative">
                <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="settings-full-name"
                  type="text"
                  required
                  minLength={2}
                  maxLength={100}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Your full name"
                  className="w-full rounded-xl border border-slate-300 bg-[#F8FAFC] py-2.5 pl-9 pr-3 text-sm text-[#0F172A] focus:border-[#0D9488] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="settings-phone"
                className="mb-1.5 flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-600"
              >
                <span>Default Mobile Money Number</span>
                <span className="font-normal normal-case text-slate-400">
                  Pre-filled at checkout
                </span>
              </label>
              <div className="relative">
                <Phone className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="settings-phone"
                  type="tel"
                  inputMode="tel"
                  value={phoneInput}
                  onChange={(e) => setPhoneInput(e.target.value)}
                  placeholder="e.g. 0772 123 456 or 0752 123 456"
                  className="w-full rounded-xl border border-slate-300 bg-[#F8FAFC] py-2.5 pl-9 pr-24 font-mono text-sm text-[#0F172A] placeholder:text-slate-400 focus:border-[#0D9488] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20"
                />
                {detectedNetwork === "MTN" && (
                  <span className="absolute right-2 top-1/2 -translate-y-1/2 rounded bg-[#FFCC00] px-2 py-0.5 font-mono text-[10px] font-bold text-[#0F172A]">
                    MTN MoMo
                  </span>
                )}
                {detectedNetwork === "AIRTEL" && (
                  <span className="absolute right-2 top-1/2 -translate-y-1/2 rounded bg-[#E40000] px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                    Airtel
                  </span>
                )}
              </div>
              <p className="mt-1 text-[11px] text-slate-500">
                Supports MTN (`077/078/076`), Airtel (`070/075/074`), or `+2567X...`
                numbers. Leave empty to clear.
              </p>
            </div>

            <button
              type="submit"
              disabled={savingProfile}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#0D9488] px-5 py-2.5 text-xs font-bold text-white transition hover:bg-[#0F766E] disabled:opacity-60 cursor-pointer"
            >
              {savingProfile && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Save Profile Settings
            </button>
          </form>
        </div>
      </div>

      {/* Right: Password Security Card */}
      <div className="lg:col-span-5">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex items-start gap-2.5 border-b border-slate-100 pb-4">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#0F172A] text-[#0D9488]">
              <KeyRound className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-base font-extrabold text-[#0F172A]">
                Change Password
              </h2>
              <p className="text-xs text-slate-500">
                Updates your password and signs out any other active browsers.
              </p>
            </div>
          </div>

          {passwordMsg && (
            <div
              className={`mt-4 flex items-start gap-2 rounded-xl border p-3 text-xs ${
                passwordMsg.type === "error"
                  ? "border-red-200 bg-red-50 text-red-800"
                  : "border-teal-200 bg-teal-50 text-teal-900"
              }`}
            >
              {passwordMsg.type === "error" ? (
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#E40000]" />
              ) : (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#0D9488]" />
              )}
              <span>{passwordMsg.text}</span>
            </div>
          )}

          <form onSubmit={handleChangePassword} className="mt-5 space-y-4">
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label
                  htmlFor="settings-current-password"
                  className="text-xs font-semibold uppercase tracking-wider text-slate-600"
                >
                  Current Password
                </label>
                <button
                  type="button"
                  onClick={() => setShowPasswords((prev) => !prev)}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-[#0F172A] cursor-pointer"
                >
                  {showPasswords ? (
                    <>
                      <EyeOff className="h-3.5 w-3.5" /> Hide
                    </>
                  ) : (
                    <>
                      <Eye className="h-3.5 w-3.5" /> Show
                    </>
                  )}
                </button>
              </div>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="settings-current-password"
                  type={showPasswords ? "text" : "password"}
                  required
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Enter current password"
                  className="w-full rounded-xl border border-slate-300 bg-[#F8FAFC] py-2.5 pl-9 pr-3 text-sm text-[#0F172A] focus:border-[#0D9488] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="settings-new-password"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600"
              >
                New Password
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="settings-new-password"
                  type={showPasswords ? "text" : "password"}
                  required
                  minLength={8}
                  maxLength={128}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
                  className="w-full rounded-xl border border-slate-300 bg-[#F8FAFC] py-2.5 pl-9 pr-3 text-sm text-[#0F172A] focus:border-[#0D9488] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="settings-confirm-password"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600"
              >
                Confirm New Password
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="settings-confirm-password"
                  type={showPasswords ? "text" : "password"}
                  required
                  minLength={8}
                  maxLength={128}
                  autoComplete="new-password"
                  value={confirmNewPassword}
                  onChange={(e) => setConfirmNewPassword(e.target.value)}
                  placeholder="Repeat new password"
                  className="w-full rounded-xl border border-slate-300 bg-[#F8FAFC] py-2.5 pl-9 pr-3 text-sm text-[#0F172A] focus:border-[#0D9488] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={savingPassword}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0F172A] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
            >
              {savingPassword && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Update Password
            </button>
          </form>

          <div className="mt-4 flex items-center gap-2 rounded-xl bg-[#F8FAFC] p-3 text-[11px] text-slate-500">
            <ShieldCheck className="h-4 w-4 shrink-0 text-[#0D9488]" />
            <span>
              Your active session stays signed in here while older tokens are
              revoked.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
