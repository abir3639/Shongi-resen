import { connection } from "next/server";
import { requireServerSession } from "@/lib/server/auth";
import {
  listAuthorizedSugarReadings,
  listDoctorAppointments,
  listDoctorVisitShares,
  listHealthVaultDocuments,
} from "@/lib/server/caregiver-health-service";
import { jsonError, jsonOk } from "@/lib/server/http";

export async function GET(request: Request) {
  await connection();
  try {
    const user = await requireServerSession();
    const { searchParams } = new URL(request.url);
    const parentId = searchParams.get("parent");
    if (!parentId) {
      return jsonOk({
        sugarReadings: [],
        appointments: [],
        vaultDocuments: [],
        shares: [],
      });
    }
    const [sugarReadings, appointments, vaultDocuments, shares] =
      await Promise.all([
        listAuthorizedSugarReadings(user, parentId),
        listDoctorAppointments(user, parentId),
        listHealthVaultDocuments(user, parentId),
        listDoctorVisitShares(user, parentId),
      ]);
    return jsonOk({
      sugarReadings,
      appointments,
      vaultDocuments,
      shares,
    });
  } catch (err) {
    return jsonError(err);
  }
}
