"use client";

import React, { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { PublicOpeningPage } from "@/features/opening/PublicOpeningPage";
import { useShongi } from "@/lib/store";

function WelcomeContent() {
  const searchParams = useSearchParams();
  const invite = searchParams.get("invite") ?? "";
  const code = searchParams.get("code") ?? "";
  const { sessionProfile } = useShongi();

  const homeHref = sessionProfile
    ? !sessionProfile.onboardingCompleted
      ? "/onboarding"
      : sessionProfile.role === "caregiver"
        ? "/caregiver"
        : "/parent"
    : null;

  return (
    <PublicOpeningPage
      invite={invite}
      code={code}
      signedInHomeHref={homeHref}
      signedInName={sessionProfile?.displayName ?? null}
    />
  );
}

export default function WelcomePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-dvh bg-[#19132e] text-[#fffaf3] flex items-center justify-center p-6 font-semibold">
          Loading Shongi...
        </div>
      }
    >
      <WelcomeContent />
    </Suspense>
  );
}
