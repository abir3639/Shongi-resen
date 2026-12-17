import { connection } from "next/server";
import { redirect } from "next/navigation";
import { GuardianTodayView } from "@/features/parent/GuardianTodayView";
import { getServerSession } from "@/lib/server/auth";
import { getGuardianTodayPayload } from "@/lib/server/care-service";

export const instant = false;

export default async function ParentPage() {
  await connection();
  const profile = await getServerSession();
  if (!profile) {
    redirect("/welcome");
  }
  if (!profile.onboardingCompleted) {
    redirect("/onboarding");
  }
  if (profile.role === "caregiver") {
    redirect("/caregiver");
  }
  const initialGuardianData = await getGuardianTodayPayload(profile);
  return (
    <GuardianTodayView
      initialProfile={profile}
      initialGuardianData={initialGuardianData}
    />
  );
}
