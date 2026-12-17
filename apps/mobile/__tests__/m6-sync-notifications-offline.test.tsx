import * as Notifications from "expo-notifications";
import {
  cancelAllLocalMedicineReminders,
  reconcileLocalMedicineReminders,
  registerDeviceForPushNotifications,
} from "@/lib/notifications-service";
import type { DoseOccurrence } from "@shongi/shared";

const mockShongiApi = jest.fn();
jest.mock("@/lib/api-client", () => ({
  shongiApi: (...args: unknown[]) => mockShongiApi(...args),
}));

describe("Milestone M6 — Native Push Registration, Privacy-Safe Local Alarms & Logout Cleanup", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("registers mobile push token via POST /api/push/mobile-register and handles denied permission cleanly", async () => {
    mockShongiApi.mockResolvedValueOnce({ registered: true });
    const ok = await registerDeviceForPushNotifications();
    expect(ok.granted).toBe(true);
    expect(ok.registered).toBe(true);
    expect(mockShongiApi).toHaveBeenCalledWith(
      "/api/push/mobile-register",
      expect.objectContaining({
        method: "POST",
        body: expect.objectContaining({
          expoPushToken: "ExponentPushToken[jest-mock]",
        }),
      })
    );

    // Denied permission degrades cleanly without throwing
    (Notifications.getPermissionsAsync as jest.Mock).mockResolvedValueOnce({
      status: "denied",
    });
    (Notifications.requestPermissionsAsync as jest.Mock).mockResolvedValueOnce({
      status: "denied",
    });
    const denied = await registerDeviceForPushNotifications();
    expect(denied.granted).toBe(false);
    expect(denied.reason).toBe("permission_denied");
  });

  it("schedules on-device reminders ONLY for pending future doses, omits private drug names on lock screen, and cancels on logout", async () => {
    const futureIso = new Date(Date.now() + 60 * 60_000).toISOString();
    const pastIso = new Date(Date.now() - 60 * 60_000).toISOString();

    const doses: DoseOccurrence[] = [
      {
        id: "d-taken",
        scheduleId: "s1",
        guardianId: "g1",
        localDate: "2026-12-17",
        scheduledTime: "20:00",
        scheduledForUtc: futureIso,
        labelSnapshot: "Metformin XR Secret",
        genericNameSnapshot: "Metformin",
        dosageSnapshot: "500mg",
        instructionsSnapshot: "",
        stripImageSnapshot: "",
        status: "taken",
        snoozedUntilUtc: null,
        confirmedAtUtc: new Date().toISOString(),
        confirmedSource: "guardian_tap",
        updatedAt: new Date().toISOString(),
      },
      {
        id: "d-future-pending",
        scheduleId: "s2",
        guardianId: "g1",
        localDate: "2026-12-17",
        scheduledTime: "21:00",
        scheduledForUtc: futureIso,
        labelSnapshot: "Amlodipine Secret",
        genericNameSnapshot: "Amlodipine",
        dosageSnapshot: "5mg",
        instructionsSnapshot: "",
        stripImageSnapshot: "",
        status: "scheduled",
        snoozedUntilUtc: null,
        confirmedAtUtc: null,
        confirmedSource: null,
        updatedAt: new Date().toISOString(),
      },
      {
        id: "d-past",
        scheduleId: "s3",
        guardianId: "g1",
        localDate: "2026-12-17",
        scheduledTime: "07:00",
        scheduledForUtc: pastIso,
        labelSnapshot: "Past Med",
        genericNameSnapshot: "",
        dosageSnapshot: "1 tab",
        instructionsSnapshot: "",
        stripImageSnapshot: "",
        status: "scheduled",
        snoozedUntilUtc: null,
        confirmedAtUtc: null,
        confirmedSource: null,
        updatedAt: new Date().toISOString(),
      },
    ];

    const count = await reconcileLocalMedicineReminders(doses, "bn");
    expect(count).toBe(1);
    expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(1);

    const callArg = (Notifications.scheduleNotificationAsync as jest.Mock).mock
      .calls[0][0];
    // Lock-screen privacy: NEVER puts private drug name in notification body!
    expect(JSON.stringify(callArg.content)).not.toContain("Amlodipine Secret");
    expect(callArg.content.data.doseId).toBe("d-future-pending");

    // Cancel on logout clears tagged medicine reminders
    (
      Notifications.getAllScheduledNotificationsAsync as jest.Mock
    ).mockResolvedValueOnce([
      {
        identifier: "notif-id-1",
        content: { data: { kind: "shongi_med_reminder" } },
      },
    ]);
    await cancelAllLocalMedicineReminders();
    expect(
      Notifications.cancelScheduledNotificationAsync
    ).toHaveBeenCalledWith("notif-id-1");
  });
});
