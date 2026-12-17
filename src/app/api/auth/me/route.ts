import type { NextRequest } from "next/server";
import { getServerSession } from "@/lib/server/auth";
import {
  getCaregiverOverviewPayload,
  getGuardianTodayPayload,
} from "@/lib/server/care-service";
import { jsonError, jsonOk } from "@/lib/server/http";

export async function GET(request?: NextRequest) {
  try {
    const profile = await getServerSession();
    const includeInitial =
      request?.nextUrl?.searchParams.get("include") === "initial";
    if (!includeInitial || !profile) {
      return jsonOk({ profile });
    }
    if (profile.role === "guardian") {
      const guardianData = await getGuardianTodayPayload(profile);
      return jsonOk({ profile, guardianData, caregiverData: null });
    }
    const caregiverData = await getCaregiverOverviewPayload(profile);
    return jsonOk({ profile, guardianData: null, caregiverData });
  } catch (err) {
    return jsonError(err);
  }
}
