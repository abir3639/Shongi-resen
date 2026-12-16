"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ShieldCheck,
  UserPlus,
  XCircle,
} from "lucide-react";
import { BrandLogo } from "@/components/illustrations/BrandArtwork";
import type {
  GuardianSharingGrant,
  InvitationPreview,
} from "@/lib/domain/types";
import { t } from "@/lib/i18n";
import { useShongi } from "@/lib/store";

function InviteAcceptanceContent() {
  const params = useParams<{ token: string }>();
  const token = params?.token || "";
  const router = useRouter();
  const {
    authLoading,
    sessionProfile,
    guardianData,
    refreshSessionAndData,
    signOutReal,
  } = useShongi();

  const lang = sessionProfile?.language ?? "en";
  const isBn = lang === "bn";
  const dict = t(lang);

  const [preview, setPreview] = useState<InvitationPreview | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<
    "accepted" | "awaiting_inviter_approval" | "declined" | null
  >(null);

  useEffect(() => {
    if (!token) return;
    let active = true;
    fetch(`/api/invites/preview?token=${encodeURIComponent(token)}`, {
      cache: "no-store",
    })
      .then(async (res) => {
        const data = (await res.json()) as {
          preview?: InvitationPreview;
          error?: string;
        };
        if (!active) return;
        if (!res.ok || !data.preview) {
          setPreviewError(data.error || "Invitation not found.");
        } else {
          setPreview(data.preview);
        }
      })
      .catch(() => {
        if (active) setPreviewError("Could not load invitation.");
      })
      .finally(() => {
        if (active) setLoadingPreview(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  async function handleAccept() {
    setSubmitting(true);
    setActionError(null);
    try {
      const res = await fetch("/api/invites/redeem", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const data = (await res.json()) as {
        outcome?: "accepted" | "awaiting_inviter_approval";
        error?: string;
      };
      if (!res.ok || !data.outcome) {
        setActionError(data.error || "Could not accept invitation.");
        return;
      }
      setOutcome(data.outcome);
      await refreshSessionAndData();
    } catch {
      setActionError("Network error while accepting invitation.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDecline() {
    setSubmitting(true);
    await fetch("/api/invites/decline", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    });
    setOutcome("declined");
    setSubmitting(false);
  }

  async function handleUpdateGrant(
    grant: GuardianSharingGrant,
    patch: Partial<{
      status: "approved" | "revoked";
      shareMedicines: boolean;
      shareMeals: boolean;
      shareGames: boolean;
      shareCheckIns: boolean;
      shareEmergency: boolean;
    }>
  ) {
    await fetch(`/api/grants/${grant.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    await refreshSessionAndData();
  }

  const wrongRole =
    Boolean(sessionProfile && preview) &&
    sessionProfile!.role !== preview!.intendedRole;

  const isUnavailable =
    preview &&
    (preview.expired ||
      preview.status === "revoked" ||
      preview.status === "accepted" ||
      preview.status === "declined");

  const pendingGuardianGrants =
    guardianData?.grants.filter((g) => g.status === "pending_approval") ?? [];

  return (
    <div className="min-h-dvh bg-canvas text-ink p-4 sm:p-8 pt-safe pb-safe flex flex-col">
      <header className="max-w-xl w-full mx-auto flex items-center justify-between pb-6">
        <Link href="/" className="flex items-center gap-2.5 min-h-12">
          <BrandLogo className="h-10 w-10" />
          <span className="font-serif text-2xl font-bold text-ink">
            {dict.brand}
          </span>
        </Link>
      </header>

      <main className="max-w-xl w-full mx-auto my-auto shongi-card rounded-[24px] p-6 sm:p-8 space-y-6">
        {loadingPreview || authLoading ? (
          <p className="text-center text-ink-secondary font-semibold py-8">
            {dict.common.loading}
          </p>
        ) : previewError || !preview ? (
          <div className="text-center space-y-4 py-4">
            <XCircle className="h-12 w-12 text-danger mx-auto" />
            <h1 className="font-serif text-2xl font-semibold text-ink">
              {isBn ? "আমন্ত্রণটি পাওয়া যায়নি" : "Invitation unavailable"}
            </h1>
            <p className="text-base text-ink-secondary">
              {previewError || "This link may be invalid."}
            </p>
            <Link
              href="/"
              className="min-h-12 px-6 rounded-full bg-brand text-white font-bold inline-flex items-center justify-center"
            >
              {isBn ? "হোমে ফিরুন" : "Go Home"}
            </Link>
          </div>
        ) : outcome === "accepted" ? (
          <div className="space-y-5">
            <div className="rounded-2xl bg-sage-soft border border-border-soft p-5 space-y-2">
              <div className="flex items-center gap-2 text-brand font-extrabold text-lg">
                <CheckCircle2 className="h-6 w-6" />
                <span>
                  {isBn
                    ? `${preview.poolName}-এ যুক্ত হয়েছেন`
                    : `Joined ${preview.poolName}`}
                </span>
              </div>
              <p className="text-sm text-ink-secondary">
                {sessionProfile?.role === "guardian"
                  ? isBn
                    ? "নিচে প্রতিটি যত্নকারীর জন্য কোন কোন তথ্য শেয়ার করবেন তা অনুমোদন করুন।"
                    : "Review and approve which categories to share with each caregiver below."
                  : isBn
                    ? "বাবা/মা তাঁদের পছন্দের তথ্য শেয়ার অনুমোদন করলে আপনি ড্যাশবোর্ডে দেখতে পাবেন।"
                    : "Each parent chooses which categories to share with you before health records become visible."}
              </p>
            </div>

            {sessionProfile?.role === "guardian" &&
              pendingGuardianGrants.length > 0 && (
                <div className="space-y-4">
                  <h2 className="font-serif text-xl font-semibold text-ink">
                    {isBn
                      ? "তথ্য শেয়ার করার অনুমতি পর্যালোচনা"
                      : "Review Caregiver Permissions"}
                  </h2>
                  {pendingGuardianGrants.map((grant) => (
                    <div
                      key={grant.id}
                      className="rounded-2xl bg-canvas border border-border-soft p-4 space-y-3"
                    >
                      <p className="font-bold text-base text-ink">
                        {grant.caregiverName} ({grant.caregiverRelationship || "Family"})
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm">
                        {(
                          [
                            ["shareMedicines", dict.consent.medicines],
                            ["shareMeals", dict.consent.meals],
                            ["shareGames", dict.consent.games],
                            ["shareCheckIns", dict.consent.check_ins],
                            ["shareEmergency", dict.consent.emergency],
                          ] as const
                        ).map(([field, label]) => (
                          <label
                            key={field}
                            className="flex items-center gap-2 bg-surface rounded-xl border border-border-soft p-2.5 cursor-pointer"
                          >
                            <input
                              type="checkbox"
                              checked={grant[field]}
                              onChange={(e) =>
                                void handleUpdateGrant(grant, {
                                  [field]: e.target.checked,
                                })
                              }
                              className="h-4 w-4 accent-[#FF5900]"
                            />
                            <span className="font-semibold text-ink">{label}</span>
                          </label>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          void handleUpdateGrant(grant, { status: "approved" })
                        }
                        className="w-full min-h-12 rounded-xl bg-brand text-white font-bold cursor-pointer"
                      >
                        {dict.consent.approve}
                      </button>
                    </div>
                  ))}
                </div>
              )}

            <button
              type="button"
              onClick={() =>
                router.push(
                  sessionProfile?.role === "caregiver" ? "/caregiver" : "/parent"
                )
              }
              className="w-full min-h-14 rounded-2xl bg-brand text-white font-extrabold text-base cursor-pointer"
            >
              {isBn ? "আমার ড্যাশবোর্ডে যান" : "Continue to Dashboard"}
            </button>
          </div>
        ) : outcome === "awaiting_inviter_approval" ? (
          <div className="space-y-4 text-center py-3">
            <Clock className="h-12 w-12 text-brand mx-auto" />
            <h1 className="font-serif text-2xl font-semibold text-ink">
              {isBn
                ? "আমন্ত্রণকারীর নিশ্চিতকরণের অপেক্ষায়"
                : "Awaiting inviter confirmation"}
            </h1>
            <p className="text-base text-ink-secondary">
              {isBn
                ? `${preview.inviterName} আপনার যোগদান নিশ্চিত করলে আপনি ${preview.poolName}-এ যুক্ত হবেন।`
                : `Because this was a shareable link, ${preview.inviterName} will confirm your identity before ${preview.poolName} membership activates.`}
            </p>
            <Link
              href={sessionProfile?.role === "caregiver" ? "/caregiver" : "/parent"}
              className="min-h-13 px-6 rounded-full bg-brand text-white font-bold inline-flex items-center justify-center"
            >
              {isBn ? "ড্যাশবোর্ডে যান" : "Return to my home"}
            </Link>
          </div>
        ) : outcome === "declined" ? (
          <div className="space-y-4 text-center py-3">
            <h1 className="font-serif text-2xl font-semibold text-ink">
              {isBn ? "আমন্ত্রণ প্রত্যাখ্যান করা হয়েছে" : "Invitation declined"}
            </h1>
            <Link
              href="/"
              className="min-h-12 px-6 rounded-full bg-brand text-white font-bold inline-flex items-center justify-center"
            >
              {isBn ? "হোমে যান" : "Go Home"}
            </Link>
          </div>
        ) : (
          <div className="space-y-5">
            <div className="flex items-start gap-3">
              <span className="h-12 w-12 rounded-2xl bg-peach text-brand flex items-center justify-center shrink-0">
                <UserPlus className="h-6 w-6" />
              </span>
              <div>
                <p className="text-xs font-extrabold uppercase tracking-wider text-brand">
                  {isBn ? "পারিবারিক আমন্ত্রণ" : "Family Pool Invitation"}
                </p>
                <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-ink leading-snug">
                  {preview.poolName}
                </h1>
                <p className="text-base text-ink-secondary mt-1">
                  {isBn
                    ? `আমন্ত্রণকারী: ${preview.inviterName}`
                    : `Invited by ${preview.inviterName}`}
                  {preview.inviterRelationship
                    ? ` (${preview.inviterRelationship})`
                    : ""}
                </p>
              </div>
            </div>

            <div className="rounded-2xl bg-canvas border border-border-soft p-4 space-y-2 text-sm">
              <p className="font-bold text-ink">
                {isBn ? "নির্ধারিত ভূমিকা: " : "Intended role: "}
                <span className="text-brand">
                  {preview.intendedRole === "guardian"
                    ? isBn
                      ? "বাবা/মা (Guardian)"
                      : "Parent (Guardian)"
                    : isBn
                      ? "যত্নকারী (Caregiver)"
                      : "Caregiver"}
                </span>
              </p>
              {preview.relationshipHint && (
                <p className="text-ink-secondary">
                  {isBn ? "সম্পর্ক: " : "Relationship: "}
                  {preview.relationshipHint}
                </p>
              )}
              <p className="text-xs text-ink-muted flex items-center gap-1.5 pt-1">
                <ShieldCheck className="h-4 w-4 text-brand shrink-0" />
                <span>
                  {isBn
                    ? "যোগদানের আগে কোনো স্বাস্থ্যতথ্য দেখানো হয় না; প্রতিটি অভিভাবক নিজেই অনুমতি দেন।"
                    : "No health records are visible before joining and Guardian category approval."}
                </span>
              </p>
            </div>

            {actionError && (
              <p
                role="alert"
                className="rounded-2xl bg-danger-soft p-3.5 text-sm font-bold text-danger"
              >
                {actionError}
              </p>
            )}

            {isUnavailable ? (
              <div className="rounded-2xl bg-danger-soft border border-danger/30 p-4 text-sm font-bold text-danger">
                {preview.expired
                  ? isBn
                    ? "এই আমন্ত্রণের মেয়াদ শেষ হয়ে গেছে।"
                    : "This invitation has expired."
                  : isBn
                    ? `এই আমন্ত্রণটি আর সক্রিয় নয় (${preview.status})।`
                    : `This invitation is no longer active (${preview.status}).`}
              </div>
            ) : !sessionProfile ? (
              <div className="space-y-3">
                <Link
                  href={`/auth?mode=signup&role=${preview.intendedRole}&invite=${encodeURIComponent(token)}`}
                  data-testid="invite-signup-btn"
                  className="w-full min-h-14 rounded-2xl bg-brand hover:bg-brand-hover text-white font-extrabold text-base flex items-center justify-center"
                >
                  {isBn
                    ? "নতুন অ্যাকাউন্ট তৈরি করে যোগ দিন"
                    : "Create account & accept invite"}
                </Link>
                <Link
                  href={`/auth?mode=login&role=${preview.intendedRole}&invite=${encodeURIComponent(token)}`}
                  data-testid="invite-login-btn"
                  className="w-full min-h-13 rounded-2xl bg-surface border border-border-soft text-ink font-bold text-base flex items-center justify-center hover:bg-peach"
                >
                  {isBn
                    ? "আগে থেকেই অ্যাকাউন্ট আছে? সাইন ইন করুন"
                    : "Already have an account? Sign in"}
                </Link>
              </div>
            ) : wrongRole ? (
              <div className="rounded-2xl bg-amber-soft border border-accent/40 p-4 space-y-3">
                <div className="flex items-start gap-2.5 text-ink">
                  <AlertTriangle className="h-5 w-5 text-accent shrink-0 mt-0.5" />
                  <p className="text-sm font-semibold">
                    {isBn
                      ? `এই আমন্ত্রণটি ${preview.intendedRole === "guardian" ? "বাবা/মা (Guardian)" : "যত্নকারী (Caregiver)"}-এর জন্য। আপনি বর্তমানে ${sessionProfile.role} হিসেবে সাইন ইন আছেন।`
                      : `This invite is for a ${preview.intendedRole === "guardian" ? "Parent (Guardian)" : "Caregiver"}, but you are signed in as ${sessionProfile.fullName} (${sessionProfile.role}).`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    void signOutReal().then(() =>
                      router.push(
                        `/auth?mode=login&role=${preview.intendedRole}&invite=${encodeURIComponent(token)}`
                      )
                    )
                  }
                  className="w-full min-h-12 rounded-xl bg-brand text-white font-bold text-sm cursor-pointer"
                >
                  {isBn
                    ? "সাইন আউট করে সঠিক অ্যাকাউন্টে যান"
                    : "Sign out & switch account"}
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleAccept()}
                  data-testid="accept-invite-btn"
                  className="min-h-14 rounded-2xl bg-brand hover:bg-brand-hover text-white font-extrabold text-base cursor-pointer disabled:opacity-50"
                >
                  {submitting
                    ? dict.common.loading
                    : isBn
                      ? "গ্রহণ করুন"
                      : "Accept invitation"}
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleDecline()}
                  className="min-h-14 rounded-2xl bg-surface border border-border-soft text-ink font-bold text-base hover:bg-canvas cursor-pointer"
                >
                  {isBn ? "প্রত্যাখ্যান" : "Decline"}
                </button>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}

export default function InviteAcceptancePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-dvh bg-canvas flex items-center justify-center p-6 text-ink-secondary font-semibold">
          Loading invitation...
        </div>
      }
    >
      <InviteAcceptanceContent />
    </Suspense>
  );
}
