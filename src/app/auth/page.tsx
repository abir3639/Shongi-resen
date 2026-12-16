"use client";

import React, { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, CheckCircle2, Languages, Lock, Mail } from "lucide-react";
import { BrandLogo } from "@/components/illustrations/BrandArtwork";
import { SlidingTrack } from "@/components/kivo/SlidingTrack";
import type { UserRole } from "@/lib/domain/types";
import { useShongi } from "@/lib/store";

function AuthContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialMode = searchParams.get("mode") === "login" ? "login" : "signup";
  const initialRole: UserRole =
    searchParams.get("role") === "caregiver" ? "caregiver" : "guardian";
  const invite = searchParams.get("invite") ?? "";
  const codeParam = searchParams.get("code") ?? "";

  const { state, setLanguage, refreshSessionAndData } = useShongi();
  const isBn = state.profile.language === "bn";

  const [mode, setMode] = useState<"signup" | "login">(initialMode);
  const [role, setRole] = useState<UserRole>(initialRole);
  const [step, setStep] = useState<"credentials" | "verify">("credentials");

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [verifyCode, setVerifyCode] = useState("");
  const [devVerifyHint, setDevVerifyHint] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  function nextDestination(onboardingCompleted: boolean, userRole: UserRole) {
    if (!onboardingCompleted) {
      const params = new URLSearchParams();
      if (invite) params.set("invite", invite);
      if (codeParam) params.set("code", codeParam);
      const qs = params.toString();
      return `/onboarding${qs ? `?${qs}` : ""}`;
    }
    if (invite) return `/invite/${encodeURIComponent(invite)}`;
    if (codeParam) return `/join?code=${encodeURIComponent(codeParam)}`;
    return userRole === "caregiver" ? "/caregiver" : "/parent";
  }

  async function handleSubmitCredentials(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (mode === "signup") {
        const res = await fetch("/api/auth/signup", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email,
            password,
            role,
            fullName,
            displayName: fullName.trim().split(/\s+/)[0],
            language: state.profile.language,
            timezone:
              Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Dhaka",
          }),
        });
        const data = (await res.json()) as {
          error?: string;
          localVerificationCode?: string;
          verificationRequired?: boolean;
          profile?: { onboardingCompleted: boolean; role: UserRole };
        };
        if (!res.ok) {
          setError(data.error || "Sign up failed.");
          return;
        }
        if (data.verificationRequired === false && data.profile) {
          await refreshSessionAndData();
          router.push(
            nextDestination(data.profile.onboardingCompleted, data.profile.role)
          );
          return;
        }
        if (data.localVerificationCode) {
          setDevVerifyHint(data.localVerificationCode);
        }
        setStep("verify");
      } else {
        const res = await fetch("/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, password }),
        });
        const data = (await res.json()) as {
          error?: string;
          profile?: { onboardingCompleted: boolean; role: UserRole };
        };
        if (!res.ok || !data.profile) {
          setError(data.error || "Sign in failed.");
          return;
        }
        await refreshSessionAndData();
        router.push(
          nextDestination(data.profile.onboardingCompleted, data.profile.role)
        );
      }
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyEmail(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "verify", code: verifyCode }),
      });
      const data = (await res.json()) as {
        error?: string;
        profile?: { onboardingCompleted: boolean; role: UserRole };
      };
      if (!res.ok || !data.profile) {
        setError(data.error || "Verification failed.");
        return;
      }
      await refreshSessionAndData();
      router.push(
        nextDestination(data.profile.onboardingCompleted, data.profile.role)
      );
    } catch {
      setError("Could not verify right now.");
    } finally {
      setLoading(false);
    }
  }

  async function handleResendCode() {
    setError(null);
    const res = await fetch("/api/auth/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "resend" }),
    });
    const data = (await res.json()) as { localVerificationCode?: string };
    if (data.localVerificationCode) {
      setDevVerifyHint(data.localVerificationCode);
    }
  }

  return (
    <div className="min-h-dvh bg-canvas text-ink flex flex-col p-4 sm:p-8 pt-safe pb-safe">
      <header className="max-w-lg w-full mx-auto flex items-center justify-between gap-3 pb-6">
        <Link
          href={`/welcome${invite ? `?invite=${encodeURIComponent(invite)}` : ""}`}
          className="min-h-12 px-3 rounded-full bg-surface border border-border-soft text-sm font-bold text-ink inline-flex items-center gap-1.5 hover:bg-peach"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>{isBn ? "ভূমিকা বদলান" : "Role"}</span>
        </Link>

        <button
          type="button"
          onClick={() => setLanguage(isBn ? "en" : "bn")}
          className="min-h-12 px-3.5 rounded-full bg-surface border border-border-soft text-sm font-bold text-ink inline-flex items-center gap-1.5 hover:bg-peach cursor-pointer"
        >
          <Languages className="h-4 w-4 text-brand" />
          <span>{isBn ? "English" : "বাংলা"}</span>
        </button>
      </header>

      <main className="max-w-lg w-full mx-auto my-auto shongi-card rounded-[24px] p-6 sm:p-8 space-y-6">
        <div className="flex items-center gap-3">
          <BrandLogo className="h-11 w-11 shrink-0" />
          <div>
            <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-ink leading-tight">
              {step === "verify"
                ? isBn
                  ? "ইমেইল যাচাই করুন"
                  : "Verify your email"
                : mode === "signup"
                  ? isBn
                    ? "সঙ্গী অ্যাকাউন্ট তৈরি করুন"
                    : "Create your Shongi account"
                  : isBn
                    ? "সঙ্গীতে সাইন ইন করুন"
                    : "Sign in to Shongi"}
            </h1>
            <p className="text-sm text-ink-secondary mt-0.5">
              {mode === "signup"
                ? role === "guardian"
                  ? isBn
                    ? "ভূমিকা: বাবা/মা (Guardian)"
                    : "Role: I’m a parent (Guardian)"
                  : isBn
                    ? "ভূমিকা: যত্নকারী সন্তান/সদস্য (Caregiver)"
                    : "Role: I’m supporting my parents (Caregiver)"
                : isBn
                  ? "আপনার ইমেইল ও পাসওয়ার্ড দিয়ে প্রবেশ করুন"
                  : "Enter your email and password to continue"}
            </p>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-2xl bg-danger-soft border border-danger/30 text-danger px-4 py-3 text-sm font-bold"
          >
            {error}
          </div>
        )}

        {step === "credentials" ? (
          <>
            <div className="flex justify-center">
              <SlidingTrack
                variant="header-rail"
                roleMode="tablist"
                ariaLabel={isBn ? "অ্যাকাউন্ট ধরন" : "Account mode"}
                activeId={mode}
                onChange={(id) => {
                  setMode(id as "signup" | "login");
                  setError(null);
                }}
                items={[
                  { id: "signup", label: isBn ? "নতুন অ্যাকাউন্ট" : "Create account" },
                  { id: "login", label: isBn ? "সাইন ইন" : "Sign in" },
                ]}
              />
            </div>

            <form onSubmit={(e) => void handleSubmitCredentials(e)} className="space-y-4">
              {mode === "signup" && (
                <>
                  <div className="space-y-1.5">
                    <span className="text-sm font-bold text-ink">
                      {isBn ? "ভূমিকা" : "Account role"}
                    </span>
                    <div className="grid grid-cols-2 gap-2">
                      {(["guardian", "caregiver"] as const).map((r) => (
                        <button
                          key={r}
                          type="button"
                          onClick={() => setRole(r)}
                          className={`shongi-tap-scale min-h-12 rounded-2xl border px-2.5 py-2 text-[13.5px] sm:text-sm font-bold leading-tight cursor-pointer ${
                            role === r
                              ? "bg-peach border-brand text-ink"
                              : "bg-canvas border-border-soft text-ink-secondary"
                          }`}
                        >
                          {r === "guardian"
                            ? isBn
                              ? "বাবা/মা"
                              : "Parent (Guardian)"
                            : isBn
                              ? "যত্নকারী"
                              : "Caregiver"}
                        </button>
                      ))}
                    </div>
                  </div>

                  <label className="block space-y-1.5">
                    <span className="text-sm font-bold text-ink">
                      {isBn ? "পুরো নাম" : "Full name"}
                    </span>
                    <input
                      required
                      autoComplete="name"
                      enterKeyHint="next"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder={isBn ? "যেমন: রাবেয়া বেগম" : "e.g. Rabeya Begum"}
                      className="w-full min-h-13 rounded-2xl bg-canvas border border-border-soft px-4 text-base text-ink"
                    />
                  </label>
                </>
              )}

              <label className="block space-y-1.5">
                <span className="text-sm font-bold text-ink flex items-center gap-1.5">
                  <Mail className="h-4 w-4 text-brand" />
                  <span>{isBn ? "ইমেইল" : "Email address"}</span>
                </span>
                <input
                  required
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  enterKeyHint="next"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full min-h-13 rounded-2xl bg-canvas border border-border-soft px-4 text-base text-ink"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-sm font-bold text-ink flex items-center gap-1.5">
                  <Lock className="h-4 w-4 text-brand" />
                  <span>{isBn ? "পাসওয়ার্ড" : "Password"}</span>
                </span>
                <input
                  required
                  type="password"
                  minLength={6}
                  autoComplete={
                    mode === "signup" ? "new-password" : "current-password"
                  }
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={isBn ? "কমপক্ষে ৬ অক্ষর" : "At least 6 characters"}
                  className="w-full min-h-13 rounded-2xl bg-canvas border border-border-soft px-4 text-base text-ink"
                />
              </label>

              <button
                type="submit"
                disabled={loading}
                className="w-full min-h-14 rounded-2xl bg-brand hover:bg-brand-hover text-white font-extrabold text-base cursor-pointer disabled:opacity-50"
              >
                {loading
                  ? isBn
                    ? "অপেক্ষা করুন..."
                    : "Please wait..."
                  : mode === "signup"
                    ? isBn
                      ? "অ্যাকাউন্ট তৈরি করুন"
                      : "Create account & verify"
                    : isBn
                      ? "সাইন ইন করুন"
                      : "Sign in"}
              </button>
            </form>

            {mode === "login" && (
              <div className="text-center">
                <Link
                  href="/auth/recover"
                  className="text-sm font-bold text-brand underline underline-offset-4"
                >
                  {isBn
                    ? "পাসওয়ার্ড ভুলে গেছেন? পুনরুদ্ধার করুন"
                    : "Forgot password? Recover session"}
                </Link>
              </div>
            )}
          </>
        ) : (
          <form onSubmit={(e) => void handleVerifyEmail(e)} className="space-y-4">
            <div className="rounded-2xl bg-sage-soft border border-border-soft p-4 text-sm text-ink space-y-1.5">
              <p className="font-bold flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-brand" />
                <span>
                  {isBn
                    ? `${email} ঠিকানায় ৬ সংখ্যার যাচাই কোড পাঠানো হয়েছে।`
                    : `We issued a 6-digit verification code for ${email}.`}
                </span>
              </p>
              {devVerifyHint && (
                <p
                  data-testid="local-verify-code"
                  className="text-xs font-extrabold text-brand-ink bg-white rounded-xl px-3 py-2 border border-border-soft"
                >
                  {isBn ? "লোকাল যাচাই কোড: " : "Local verification code: "}
                  <span className="font-mono text-sm tracking-widest">
                    {devVerifyHint}
                  </span>
                </p>
              )}
            </div>

            <label className="block space-y-1.5">
              <span className="text-sm font-bold text-ink">
                {isBn ? "৬ সংখ্যার কোড" : "6-digit verification code"}
              </span>
              <input
                required
                inputMode="numeric"
                autoComplete="one-time-code"
                enterKeyHint="done"
                value={verifyCode}
                onChange={(e) => setVerifyCode(e.target.value)}
                placeholder="123456"
                className="w-full min-h-14 rounded-2xl bg-canvas border border-border-soft px-4 text-xl font-mono tracking-widest text-center text-ink"
              />
            </label>

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-14 rounded-2xl bg-brand hover:bg-brand-hover text-white font-extrabold text-base cursor-pointer disabled:opacity-50"
            >
              {loading
                ? isBn
                  ? "যাচাই হচ্ছে..."
                  : "Verifying..."
                : isBn
                  ? "যাচাই সম্পন্ন করুন"
                  : "Verify & continue"}
            </button>

            <button
              type="button"
              onClick={() => void handleResendCode()}
              className="w-full min-h-12 rounded-2xl bg-canvas border border-border-soft text-sm font-bold text-ink cursor-pointer"
            >
              {isBn ? "নতুন কোড পাঠান" : "Resend verification code"}
            </button>
          </form>
        )}
      </main>
    </div>
  );
}

export default function AuthPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-dvh bg-canvas flex items-center justify-center p-6 text-ink-secondary font-semibold">
          Loading authentication...
        </div>
      }
    >
      <AuthContent />
    </Suspense>
  );
}
