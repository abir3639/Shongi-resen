import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createAccountLocal } from "@/lib/server/auth";
import {
  createPoolInvitation,
  listGrantsForUser,
  redeemInvitation,
  updateGuardianGrant,
} from "@/lib/server/care-service";
import { getDb, resetDbConnectionForTests } from "@/lib/server/sqlite-db";
import {
  acknowledgeSosIncident,
  appendSosLocationSample,
  cancelSosIncident,
  getActiveSosForGuardian,
  listActiveSosForCaregiver,
  recordHeartRateSample,
  resolveSosIncident,
  runOverdueDoseCheck,
  triggerSosIncident,
} from "@/lib/server/sos-service";

const DB_PATH = path.join(
  process.cwd(),
  ".shongi-local",
  `vitest-sos-${process.pid}.sqlite`
);

beforeAll(() => {
  process.env.SHONGI_LOCAL_DB_PATH = DB_PATH;
  resetDbConnectionForTests();
});

afterAll(() => {
  resetDbConnectionForTests();
  for (const suffix of ["", "-wal", "-shm"]) {
    try {
      fs.unlinkSync(`${DB_PATH}${suffix}`);
    } catch {
      // ignore
    }
  }
});

describe("trustworthy SOS flow", () => {
  it("creates incident immediately without GPS/HR/recipients, isolates Test Mode, tracks explicit GPS/HR, and prevents stale notifications on cancel", async () => {
    const { profile: ma } = await createAccountLocal({
      email: "sos-ma@example.com",
      password: "Password123!",
      role: "guardian",
      fullName: "Salma Begum",
      displayName: "Ma",
    });

    const { profile: daughter } = await createAccountLocal({
      email: "sos-daughter@example.com",
      password: "Password123!",
      role: "caregiver",
      fullName: "Farah",
      displayName: "Farah",
    });

    const { profile: sibling } = await createAccountLocal({
      email: "sos-son@example.com",
      password: "Password123!",
      role: "caregiver",
      fullName: "Zayed",
      displayName: "Zayed",
    });

    // 1. Unconnected SOS still succeeds on server with 0 notified recipients and no invented coords/HR
    const unconnected = await triggerSosIncident(ma, {});
    expect(unconnected.created).toBe(true);
    expect(unconnected.incident.notifiedRecipientCount).toBe(0);
    expect(unconnected.incident.latestLocation).toBeNull();
    expect(unconnected.incident.latestHeartRate).toBeNull();

    // Idempotent duplicate trigger returns existing active incident rather than creating duplicate
    const dup = await triggerSosIncident(ma, {});
    expect(dup.created).toBe(false);
    expect(dup.incident.id).toBe(unconnected.incident.id);

    // Accidental cancellation clears active SOS
    const cancelled = await cancelSosIncident(ma, unconnected.incident.id);
    expect(cancelled.status).toBe("cancelled");
    expect(await getActiveSosForGuardian(ma.id)).toBeNull();

    // Connect Daughter + Sibling (Sibling approved WITHOUT emergency grant!)
    const inv1 = await createPoolInvitation(ma, {
      intendedRole: "caregiver",
      isBound: true,
      poolNameIfCreating: "Salma Family",
    });
    await redeemInvitation(daughter, { token: inv1.rawToken });

    const inv2 = await createPoolInvitation(ma, {
      intendedRole: "caregiver",
      isBound: true,
    });
    await redeemInvitation(sibling, { token: inv2.rawToken });

    const grants = await listGrantsForUser(ma);
    const daughterGrant = grants.find((g) => g.caregiverId === daughter.id)!;
    const siblingGrant = grants.find((g) => g.caregiverId === sibling.id)!;

    await updateGuardianGrant(ma, daughterGrant.id, {
      status: "approved",
      shareEmergency: true,
    });
    await updateGuardianGrant(ma, siblingGrant.id, {
      status: "approved",
      shareEmergency: false,
    });

    // 2. Test mode SOS NEVER notifies real Caregivers
    const testSos = await triggerSosIncident(ma, { isTest: true });
    expect(testSos.incident.isTest).toBe(true);
    expect(testSos.incident.notifiedRecipientCount).toBe(0);
    expect(await listActiveSosForCaregiver(daughter.id)).toHaveLength(0);
    await cancelSosIncident(ma, testSos.incident.id);

    // 3. Real SOS notifies only approved emergency recipient (Daughter, not Sibling)
    const realSos = await triggerSosIncident(ma, { isTest: false });
    expect(realSos.incident.notifiedRecipientCount).toBe(1);
    expect(await listActiveSosForCaregiver(daughter.id)).toHaveLength(1);
    expect(await listActiveSosForCaregiver(sibling.id)).toHaveLength(0);

    // Explicit GPS & Heart Rate samples attach cleanly
    const loc = await appendSosLocationSample(ma, realSos.incident.id, {
      source: "live_gps",
      lat: 23.7937,
      lng: 90.4066,
      accuracyMeters: 12,
    });
    expect(loc.lat).toBe(23.7937);

    const hr = await recordHeartRateSample(ma, {
      incidentId: realSos.incident.id,
      bpm: 112,
      source: "bluetooth_hr",
      deviceName: "Polar H10",
    });
    expect(hr.bpm).toBe(112);

    // Unapproved Sibling cannot acknowledge SOS (403)
    await expect(
      acknowledgeSosIncident(sibling, realSos.incident.id, {
        status: "responding",
      })
    ).rejects.toThrow();

    // Daughter acknowledges WITHOUT closing the incident
    const afterAck = await acknowledgeSosIncident(daughter, realSos.incident.id, {
      status: "responding",
    });
    expect(afterAck.status).toBe("active");
    expect(afterAck.acknowledgements).toHaveLength(1);
    expect(afterAck.acknowledgements[0].caregiverName).toBe("Farah");

    // Caregiver resolves incident -> stops updates cleanly
    const resolved = await resolveSosIncident(daughter, realSos.incident.id);
    expect(resolved.status).toBe("resolved");
    expect(await listActiveSosForCaregiver(daughter.id)).toHaveLength(0);

    // Expired GPS sample purge test on an active incident + immediate cleanup on resolve
    const sosForPurge = await triggerSosIncident(ma, { isTest: false });
    const expLoc = await appendSosLocationSample(ma, sosForPurge.incident.id, {
      source: "live_gps",
      lat: 23.81,
      lng: 90.41,
      accuracyMeters: 15,
    });
    getDb()
      .prepare("UPDATE sos_location_samples SET expires_at_utc = ? WHERE id = ?")
      .run("2020-01-01T00:00:00.000Z", expLoc.id);
    const maintenance = await runOverdueDoseCheck(new Date());
    expect(maintenance.expiredLocationsPurged).toBe(1);
    await cancelSosIncident(ma, sosForPurge.incident.id);
  });
});
