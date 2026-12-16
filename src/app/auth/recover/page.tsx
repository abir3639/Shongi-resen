"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, KeyRound } from "lucide-react";
import { useShongi } from "@/lib/store";

export default function RecoverPage() {
  const router = useRouter();
  const { state } = useShongi();
  const isBn = state.profile.language === "bn";

  const [email, setEmail] = useState("");
  const [token, setToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [stage, setStage] = useState<"request" | "reset">("request");
  const [localResetHint, setLocalResetHint] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleRequest(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const res = await fetch("/api/auth/recover", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "request", email }),
    });
    const data = (await res.json()) as {
      localResetToken?: string;
      error?: string;
    };
    if (!res.ok) {
      setError(data.error || "Could not process request.");
      return;
    }
    if (data.localResetToken) setLocalResetHint(data.localResetToken);
    setStage("reset");
    setMessage(
      isBn
        ? "যদি এই ইমেইলে অ্যাকাউন্ট থাকে, তবে রিসেট টোকেন তৈরি হয়েছে।"
        : "If an account exists for that email, a reset token has been generated."
    );
  }

  async function handleReset(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const res = await fetch("/api/auth/recover", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "reset", token, newPassword }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(data.error || "Could not reset password.");
      return;
    }
    router.push("/auth?mode=login");
  }

  return (
    <div className="min-h-dvh bg-canvas text-ink flex flex-col p-4 sm:p-8 pt-safe pb-safe">
      <div className="max-w-md w-full mx-auto pb-6">
        <Link
          href="/auth?mode=login"
          className="min-h-12 px-4 rounded-full bg-surface border border-border-soft text-sm font-bold text-ink inline-flex items-center gap-1.5"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>{isBn ? "সাইন ইনে ফিরুন" : "Back to Sign In"}</span>
        </Link>
      </div>

      <main className="max-w-md w-full mx-auto my-auto shongi-card rounded-[24px] p-6 sm:p-8 space-y-5">
        <div className="flex items-center gap-2.5">
          <KeyRound className="h-6 w-6 text-brand" />
          <h1 className="font-serif text-2xl font-semibold text-ink">
            {isBn ? "অ্যাকাউন্ট পুনরুদ্ধার" : "Recover your account"}
          </h1>
        </div>

        {message && (
          <p className="rounded-2xl bg-sage-soft p-3 text-sm font-semibold text-ink">
            {message}
          </p>
        )}
        {localResetHint && (
          <p className="rounded-2xl bg-peach p-3 text-xs font-mono break-all text-ink">
            Local reset token: <strong>{localResetHint}</strong>
          </p>
        )}
        {error && (
          <p role="alert" className="rounded-2xl bg-danger-soft p-3 text-sm font-bold text-danger">
            {error}
          </p>
        )}

        {stage === "request" ? (
          <form onSubmit={(e) => void handleRequest(e)} className="space-y-4">
            <label className="block space-y-1.5">
              <span className="text-sm font-bold text-ink">
                {isBn ? "অ্যাকাউন্টের ইমেইল" : "Account email"}
              </span>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full min-h-13 rounded-2xl bg-canvas border border-border-soft px-4 text-base text-ink"
              />
            </label>
            <button
              type="submit"
              className="w-full min-h-13 rounded-2xl bg-brand text-white font-bold cursor-pointer"
            >
              {isBn ? "রিসেট টোকেন তৈরি করুন" : "Request reset token"}
            </button>
          </form>
        ) : (
          <form onSubmit={(e) => void handleReset(e)} className="space-y-4">
            <label className="block space-y-1.5">
              <span className="text-sm font-bold text-ink">
                {isBn ? "রিসেট টোকেন" : "Reset token"}
              </span>
              <input
                required
                value={token}
                onChange={(e) => setToken(e.target.value)}
                className="w-full min-h-13 rounded-2xl bg-canvas border border-border-soft px-4 text-base font-mono text-ink"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-sm font-bold text-ink">
                {isBn ? "নতুন পাসওয়ার্ড" : "New password"}
              </span>
              <input
                required
                type="password"
                minLength={6}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full min-h-13 rounded-2xl bg-canvas border border-border-soft px-4 text-base text-ink"
              />
            </label>
            <button
              type="submit"
              className="w-full min-h-13 rounded-2xl bg-brand text-white font-bold cursor-pointer"
            >
              {isBn ? "পাসওয়ার্ড পরিবর্তন করুন" : "Reset password"}
            </button>
          </form>
        )}
      </main>
    </div>
  );
}
