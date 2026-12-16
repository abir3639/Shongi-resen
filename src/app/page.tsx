import React, { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { PublicOpeningPage } from "@/features/opening/PublicOpeningPage";
import { getServerSession } from "@/lib/server/auth";

async function RootEntryGate({
  searchParams,
}: {
  searchParams: Promise<{ invite?: string; code?: string }>;
}): Promise<React.ReactNode> {
  await connection();
  const sp = await searchParams;
  const invite = sp.invite?.trim() ?? "";
  const code = sp.code?.trim() ?? "";
  const inviteSuffix = invite
    ? `?invite=${encodeURIComponent(invite)}`
    : code
      ? `?code=${encodeURIComponent(code)}`
      : "";

  const profile = await getServerSession();
  if (profile) {
    if (!profile.onboardingCompleted) {
      redirect(`/onboarding${inviteSuffix}`);
    }
    if (invite) {
      redirect(`/invite/${encodeURIComponent(invite)}`);
    }
    if (code) {
      redirect(`/join?code=${encodeURIComponent(code)}`);
    }
    if (profile.role === "caregiver") {
      redirect("/caregiver");
    }
    redirect("/parent");
  }

  return <PublicOpeningPage invite={invite} code={code} />;
}

export default function RootEntryPage(props: {
  searchParams: Promise<{ invite?: string; code?: string }>;
}) {
  return (
    <Suspense
      fallback={
        <main className="min-h-dvh bg-[#19132e] text-[#fffaf3] flex items-center justify-center p-6 font-semibold">
          Loading Shongi...
        </main>
      }
    >
      <RootEntryGate searchParams={props.searchParams} />
    </Suspense>
  );
}
