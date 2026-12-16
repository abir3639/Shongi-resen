"use client";

import React, { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { CheckCircle2, Globe, Home, Users } from "lucide-react";
import { BrandLogo } from "@/components/illustrations/BrandArtwork";
import type { AppLanguage } from "@/lib/domain/types";
import { useShongi } from "@/lib/store";

const TIMEZONES = [
  "Asia/Dhaka",
  "Europe/London",
  "America/New_York",
  "America/Toronto",
  "America/Los_Angeles",
  "Asia/Dubai",
  "Asia/Singapore",
  "Australia/Sydney",
];

function OnboardingContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const invite = searchParams.get("invite") ?? "";
  const codeParam = searchParams.get("code") ?? "";

  const { authLoading, sessionProfile, refreshSessionAndData } = useShongi();

  useEffect(() => {
    if (!authLoading && !sessionProfile) {
      router.replace(
        `/welcome${invite ? `?invite=${encodeURIComponent(invite)}` : ""}`
      );
    }
  }, [authLoading, invite, router, sessionProfile]);

  if (authLoading || !sessionProfile) {
    return (
      <div className="min-h-dvh bg-canvas flex items-center justify-center p-6 text-ink-secondary font-semibold">
        Loading onboarding...
      </div>
    );
  }

  return (
    <OnboardingForm
      key={sessionProfile.id}
      sessionProfile={sessionProfile}
      refreshSessionAndData={refreshSessionAndData}
      invite={invite}
      codeParam={codeParam}
    />
  );
}

function OnboardingForm({
  sessionProfile,
  refreshSessionAndData,
  invite,
  codeParam,
}: {
  sessionProfile: NonNullable<ReturnType<typeof useShongi>["sessionProfile"]>;
  refreshSessionAndData: () => Promise<void>;
  invite: string;
  codeParam: string;
}) {
  const router = useRouter();
  const [displayName, setDisplayName] = useState(sessionProfile.displayName);
  const [relationship, setRelationship] = useState(
    sessionProfile.relationshipLabel ||
      (sessionProfile.role === "guardian" ? "Ma" : "Daughter")
  );
  const [language, setLanguage] = useState<AppLanguage>(sessionProfile.language);
  const [timezone, setTimezone] = useState(sessionProfile.timezone || "Asia/Dhaka");
  const [phone, setPhone] = useState(sessionProfile.phone || "");
  const [poolChoice, setPoolChoice] = useState<"create" | "join" | "alone">(
    invite || codeParam ? "join" : "create"
  );
  const [poolName, setPoolName] = useState(
    `${sessionProfile.displayName}'s Family Pool`
  );
  const [manualCode, setManualCode] = useState(codeParam);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isBn = language === "bn";
  const isGuardian = sessionProfile.role === "guardian";
  const relationshipOptions = isGuardian
    ? ["Ma", "Baba", "Mother", "Father", "Aunt", "Uncle"]
    : ["Daughter", "Son", "Grandchild", "Sibling", "Care Partner"];

  async function handleFinish(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/onboarding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName: displayName.trim(),
          fullName: sessionProfile?.fullName || displayName.trim(),
          relationshipLabel: relationship.trim(),
          language,
          timezone,
          phone: phone.trim(),
          poolAction: !invite && !codeParam && poolChoice === "create" ? "create" : "none",
          poolName: poolName.trim(),
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error || "Could not save onboarding.");
        return;
      }

      await refreshSessionAndData();

      if (invite) {
        router.push(`/invite/${encodeURIComponent(invite)}`);
        return;
      }
      if (poolChoice === "join" && manualCode.trim()) {
        router.push(`/join?code=${encodeURIComponent(manualCode.trim())}`);
        return;
      }
      if (poolChoice === "join") {
        router.push("/join");
        return;
      }

      router.push(isGuardian ? "/parent" : "/caregiver");
    } catch {
      setError("Network error while finishing setup.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-dvh bg-canvas text-ink p-4 sm:p-8 pt-safe pb-safe">
      <main className="max-w-2xl mx-auto shongi-card rounded-[24px] p-6 sm:p-8 space-y-6">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <BrandLogo className="h-10 w-10 shrink-0" />
            <div>
              <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-ink">
                {isBn ? "আপনার প্রোফাইল সাজিয়ে নিন" : "Guided First Visit"}
              </h1>
              <p className="text-sm text-ink-secondary">
                {isGuardian
                  ? isBn
                    ? "অভিভাবক হিসেবে আপনার দৈনন্দিন অভিজ্ঞতা সহজ করছি।"
                    : "Personalizing your calm Guardian home."
                  : isBn
                    ? "পরিবারের যত্নকারী হিসেবে আপনার ড্যাশবোর্ড প্রস্তুত করছি।"
                    : "Setting up your Caregiver coordination workspace."}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setLanguage(isBn ? "en" : "bn")}
            className="min-h-12 px-3.5 rounded-full bg-canvas border border-border-soft text-sm font-bold text-ink cursor-pointer"
          >
            {isBn ? "English" : "বাংলা"}
          </button>
        </div>

        {error && (
          <p role="alert" className="rounded-2xl bg-danger-soft p-3.5 text-sm font-bold text-danger">
            {error}
          </p>
        )}

        <form onSubmit={(e) => void handleFinish(e)} className="space-y-5">
          {/* Relationship presets */}
          <div className="space-y-2">
            <span className="text-sm font-bold text-ink">
              {isBn ? "পরিবারে আপনার সম্পর্ক" : "Your relationship in the family"}
            </span>
            <div className="flex flex-wrap gap-2">
              {relationshipOptions.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setRelationship(opt)}
                  className={`min-h-11 px-4 rounded-full border text-sm font-bold cursor-pointer ${
                    relationship === opt
                      ? "bg-brand text-white border-brand"
                      : "bg-canvas border-border-soft text-ink hover:bg-peach"
                  }`}
                >
                  {opt}
                </button>
              ))}
            </div>
            <input
              value={relationship}
              onChange={(e) => setRelationship(e.target.value)}
              placeholder={isBn ? "অথবা নিজের সম্পর্ক লিখুন" : "Or type your relationship"}
              className="w-full min-h-12 rounded-2xl bg-canvas border border-border-soft px-4 text-base text-ink"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block space-y-1.5">
              <span className="text-sm font-bold text-ink">
                {isBn ? "পরিবার যে নামে ডাকে" : "Display name"}
              </span>
              <input
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full min-h-13 rounded-2xl bg-canvas border border-border-soft px-4 text-base text-ink"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-sm font-bold text-ink">
                {isBn ? "ফোন নম্বর (ঐচ্ছিক)" : "Phone number (optional)"}
              </span>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+880 17..."
                className="w-full min-h-13 rounded-2xl bg-canvas border border-border-soft px-4 text-base text-ink"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block space-y-1.5">
              <span className="text-sm font-bold text-ink">
                {isBn ? "পছন্দের ভাষা" : "Preferred language"}
              </span>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as AppLanguage)}
                className="w-full min-h-13 rounded-2xl bg-canvas border border-border-soft px-4 text-base font-semibold text-ink"
              >
                <option value="en">English</option>
                <option value="bn">বাংলা (Bangla)</option>
              </select>
            </label>

            <label className="block space-y-1.5">
              <span className="text-sm font-bold text-ink flex items-center gap-1.5">
                <Globe className="h-4 w-4 text-brand" />
                <span>{isBn ? "সময় অঞ্চল (Timezone)" : "Timezone"}</span>
              </span>
              <select
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                className="w-full min-h-13 rounded-2xl bg-canvas border border-border-soft px-4 text-base font-semibold text-ink"
              >
                {!TIMEZONES.includes(timezone) && (
                  <option value={timezone}>{timezone}</option>
                )}
                {TIMEZONES.map((tz) => (
                  <option key={tz} value={tz}>
                    {tz}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {!invite && (
            <div className="space-y-3 pt-2 border-t border-border-soft">
              <span className="text-sm font-bold text-ink block">
                {isBn ? "ফ্যামিলি পুল সেটআপ" : "Family Pool setup"}
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <button
                  type="button"
                  onClick={() => setPoolChoice("create")}
                  className={`min-h-14 rounded-2xl border p-3 text-left text-sm font-bold cursor-pointer ${
                    poolChoice === "create"
                      ? "bg-peach border-brand text-ink"
                      : "bg-canvas border-border-soft text-ink-secondary"
                  }`}
                >
                  <Users className="h-4 w-4 text-brand mb-1" />
                  {isBn ? "নতুন পুল তৈরি" : "Create Family Pool"}
                </button>
                <button
                  type="button"
                  onClick={() => setPoolChoice("join")}
                  className={`min-h-14 rounded-2xl border p-3 text-left text-sm font-bold cursor-pointer ${
                    poolChoice === "join"
                      ? "bg-peach border-brand text-ink"
                      : "bg-canvas border-border-soft text-ink-secondary"
                  }`}
                >
                  <CheckCircle2 className="h-4 w-4 text-brand mb-1" />
                  {isBn ? "কোড দিয়ে যোগ দিন" : "Join with invite code"}
                </button>
                <button
                  type="button"
                  onClick={() => setPoolChoice("alone")}
                  className={`min-h-14 rounded-2xl border p-3 text-left text-sm font-bold cursor-pointer ${
                    poolChoice === "alone"
                      ? "bg-peach border-brand text-ink"
                      : "bg-canvas border-border-soft text-ink-secondary"
                  }`}
                >
                  <Home className="h-4 w-4 text-brand mb-1" />
                  {isBn ? "আপাতত একাই শুরু" : "Continue alone"}
                </button>
              </div>

              {poolChoice === "create" && (
                <label className="block space-y-1.5">
                  <span className="text-sm font-bold text-ink">
                    {isBn ? "ফ্যামিলি পুলের নাম" : "Family Pool name"}
                  </span>
                  <input
                    value={poolName}
                    onChange={(e) => setPoolName(e.target.value)}
                    placeholder="Rahman Family Care"
                    className="w-full min-h-12 rounded-2xl bg-canvas border border-border-soft px-4 text-base text-ink"
                  />
                </label>
              )}

              {poolChoice === "join" && (
                <label className="block space-y-1.5">
                  <span className="text-sm font-bold text-ink">
                    {isBn ? "আমন্ত্রণ কোড (থাকলে দিন)" : "Invite code (if you have one)"}
                  </span>
                  <input
                    value={manualCode}
                    onChange={(e) => setManualCode(e.target.value)}
                    placeholder="ABCD-2345"
                    className="w-full min-h-12 rounded-2xl bg-canvas border border-border-soft px-4 text-base font-mono uppercase text-ink"
                  />
                </label>
              )}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-14 rounded-2xl bg-brand hover:bg-brand-hover text-white font-extrabold text-base cursor-pointer disabled:opacity-50"
          >
            {submitting
              ? isBn
                ? "সংরক্ষণ হচ্ছে..."
                : "Saving..."
              : invite
                ? isBn
                  ? "আমন্ত্রণে এগিয়ে যান"
                  : "Continue to Family Invite"
                : isBn
                  ? "সঙ্গীতে প্রবেশ করুন"
                  : "Open my Shongi home"}
          </button>
        </form>
      </main>
    </div>
  );
}

export default function OnboardingPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-dvh bg-canvas flex items-center justify-center p-6 text-ink-secondary font-semibold">
          Loading setup...
        </div>
      }
    >
      <OnboardingContent />
    </Suspense>
  );
}
