"use client";

import React, { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Key } from "lucide-react";
import type { InvitationPreview } from "@/lib/domain/types";
import { useShongi } from "@/lib/store";

function JoinContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { sessionProfile, refreshSessionAndData } = useShongi();
  const isBn = sessionProfile?.language === "bn";

  const [code, setCode] = useState(searchParams.get("code") ?? "");
  const [preview, setPreview] = useState<InvitationPreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleLookup(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setStatusMsg(null);
    setLoading(true);
    try {
      const res = await fetch(
        `/api/invites/preview?code=${encodeURIComponent(code.trim())}`,
        { cache: "no-store" }
      );
      const data = (await res.json()) as {
        preview?: InvitationPreview;
        error?: string;
      };
      if (!res.ok || !data.preview) {
        setPreview(null);
        setError(data.error || "Code not found.");
      } else {
        setPreview(data.preview);
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleRedeem() {
    if (!sessionProfile) {
      router.push(
        `/welcome?code=${encodeURIComponent(code.trim())}`
      );
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/invites/redeem", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: code.trim() }),
      });
      const data = (await res.json()) as {
        outcome?: "accepted" | "awaiting_inviter_approval";
        error?: string;
      };
      if (!res.ok || !data.outcome) {
        setError(data.error || "Could not redeem code.");
        return;
      }
      await refreshSessionAndData();
      if (data.outcome === "awaiting_inviter_approval") {
        setStatusMsg(
          isBn
            ? "অনুরোধ পাঠানো হয়েছে — আমন্ত্রণকারী নিশ্চিত করলে যোগদান সম্পন্ন হবে।"
            : "Request sent — waiting for inviter confirmation."
        );
      } else {
        router.push(
          sessionProfile.role === "caregiver" ? "/caregiver" : "/connect"
        );
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-dvh bg-canvas text-ink p-4 sm:p-8 pt-safe pb-safe flex flex-col">
      <div className="max-w-md w-full mx-auto pb-6">
        <Link
          href={sessionProfile?.role === "caregiver" ? "/caregiver" : "/parent"}
          className="min-h-12 px-4 rounded-full bg-surface border border-border-soft text-sm font-bold text-ink inline-flex items-center gap-1.5"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>{isBn ? "ফিরে যান" : "Back"}</span>
        </Link>
      </div>

      <main className="max-w-md w-full mx-auto my-auto shongi-card rounded-[24px] p-6 sm:p-8 space-y-5">
        <div className="flex items-center gap-2.5">
          <Key className="h-6 w-6 text-brand" />
          <h1 className="font-serif text-2xl font-semibold text-ink">
            {isBn ? "কোড দিয়ে পরিবারে যুক্ত হোন" : "Join with Invite Code"}
          </h1>
        </div>

        {error && (
          <p role="alert" className="rounded-2xl bg-danger-soft p-3 text-sm font-bold text-danger">
            {error}
          </p>
        )}
        {statusMsg && (
          <p role="status" className="rounded-2xl bg-sage-soft p-3 text-sm font-bold text-brand">
            {statusMsg}
          </p>
        )}

        <form onSubmit={(e) => void handleLookup(e)} className="space-y-3">
          <label className="block space-y-1.5">
            <span className="text-sm font-bold text-ink">
              {isBn ? "৮-অক্ষরের আমন্ত্রণ কোড" : "8-character invite code"}
            </span>
            <input
              required
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="ABCD-2345"
              className="w-full min-h-14 rounded-2xl bg-canvas border border-border-soft px-4 text-lg font-mono uppercase tracking-wider text-center text-ink"
            />
          </label>
          <button
            type="submit"
            disabled={loading}
            className="w-full min-h-13 rounded-2xl bg-brand text-white font-bold cursor-pointer"
          >
            {isBn ? "আমন্ত্রণ দেখুন" : "Preview Invitation"}
          </button>
        </form>

        {preview && (
          <div className="rounded-2xl bg-peach p-4 space-y-3 border border-[#EBC9AF]">
            <div>
              <p className="font-serif text-xl font-semibold text-ink">
                {preview.poolName}
              </p>
              <p className="text-sm text-ink-secondary">
                {isBn
                  ? `আমন্ত্রণকারী: ${preview.inviterName} · ভূমিকা: ${preview.intendedRole}`
                  : `From ${preview.inviterName} · Role: ${preview.intendedRole}`}
              </p>
            </div>
            <button
              type="button"
              disabled={loading || preview.expired || preview.status !== "pending"}
              onClick={() => void handleRedeem()}
              data-testid="redeem-code-btn"
              className="w-full min-h-13 rounded-2xl bg-brand text-white font-extrabold cursor-pointer disabled:opacity-50"
            >
              {isBn ? "ফ্যামিলি পুলে যোগ দিন" : "Join Family Pool"}
            </button>
          </div>
        )}
      </main>
    </div>
  );
}

export default function JoinPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-dvh bg-canvas flex items-center justify-center p-6 text-ink-secondary font-semibold">
          Loading...
        </div>
      }
    >
      <JoinContent />
    </Suspense>
  );
}
