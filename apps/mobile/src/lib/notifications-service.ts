import { Platform } from "react-native";
import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import {
  sanitizeShongiDeepLink,
  type AppLanguage,
  type DoseOccurrence,
} from "@shongi/shared";
import { shongiApi } from "./api-client";
import { getAppEnv } from "./config";
import { getOrCreateInstallationId } from "./secure-session";

export const SOS_CHANNEL_ID = "shongi-sos-urgent";
export const ROUTINE_CHANNEL_ID = "shongi-routine";

Notifications.setNotificationHandler({
  handleNotification: async (notification) => {
    const data = (notification.request.content.data ?? {}) as {
      priority?: string;
    };
    const isUrgent = data.priority === "urgent";
    return {
      shouldShowAlert: true,
      shouldPlaySound: true,
      shouldSetBadge: isUrgent,
      shouldShowBanner: true,
      shouldShowList: true,
    };
  },
});

export async function ensureAndroidNotificationChannels(): Promise<void> {
  if (Platform.OS !== "android") return;
  await Notifications.setNotificationChannelAsync(SOS_CHANNEL_ID, {
    name: "Emergency SOS Alerts",
    description: "Urgent family SOS alerts — always high priority",
    importance: Notifications.AndroidImportance.MAX,
    vibrationPattern: [0, 350, 200, 350],
    lightColor: "#D92D20",
    sound: "default",
    bypassDnd: true,
  }).catch(() => undefined);

  await Notifications.setNotificationChannelAsync(ROUTINE_CHANNEL_ID, {
    name: "Daily Care & Medicine Reminders",
    description: "Routine Shongi medicine reminders and family updates",
    importance: Notifications.AndroidImportance.DEFAULT,
    lightColor: "#FF5900",
    sound: "default",
  }).catch(() => undefined);
}

export async function registerDeviceForPushNotifications(): Promise<{
  granted: boolean;
  registered: boolean;
  reason?: string;
}> {
  await ensureAndroidNotificationChannels();

  const existing = await Notifications.getPermissionsAsync().catch(() => ({
    status: "denied" as const,
  }));
  let finalStatus = existing.status;
  if (finalStatus !== "granted") {
    const asked = await Notifications.requestPermissionsAsync().catch(() => ({
      status: "denied" as const,
    }));
    finalStatus = asked.status;
  }

  if (finalStatus !== "granted") {
    return { granted: false, registered: false, reason: "permission_denied" };
  }

  let expoPushToken = "";
  try {
    const projectId =
      (
        Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined
      )?.eas?.projectId || undefined;
    const tokenRes = await Notifications.getExpoPushTokenAsync(
      projectId ? { projectId } : undefined
    );
    expoPushToken = tokenRes.data;
  } catch {
    // Expected in local dev/emulator without Firebase/EAS projectId
    return {
      granted: true,
      registered: false,
      reason: "push_token_unavailable_in_dev",
    };
  }

  if (!expoPushToken) {
    return { granted: true, registered: false, reason: "empty_token" };
  }

  const installationId = await getOrCreateInstallationId();
  await shongiApi("/api/push/mobile-register", {
    method: "POST",
    body: {
      installationId,
      platform: Platform.OS === "ios" ? "ios" : "android",
      expoPushToken,
      deviceName: Device.modelName || Platform.OS,
      appEnv: getAppEnv(),
    },
  });

  return { granted: true, registered: true };
}

export async function cancelAllLocalMedicineReminders(): Promise<void> {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync().catch(
    () => []
  );
  for (const item of scheduled) {
    const kind = (item.content.data as { kind?: string } | undefined)?.kind;
    if (kind === "shongi_med_reminder") {
      await Notifications.cancelScheduledNotificationAsync(
        item.identifier
      ).catch(() => undefined);
    }
  }
}

/**
 * Reconciles on-device medicine reminder notifications against the latest
 * server truth. Never schedules reminders for already taken or skipped doses,
 * and respects snoozedUntilUtc so elderly parents are never nagged wrongly.
 */
export async function reconcileLocalMedicineReminders(
  doses: DoseOccurrence[],
  lang: AppLanguage
): Promise<number> {
  await ensureAndroidNotificationChannels();
  await cancelAllLocalMedicineReminders();

  const nowMs = Date.now();
  let scheduledCount = 0;

  for (const dose of doses) {
    if (dose.status !== "scheduled") continue;

    const targetIso = dose.snoozedUntilUtc || dose.scheduledForUtc;
    const targetMs = Date.parse(targetIso);
    if (Number.isNaN(targetMs) || targetMs <= nowMs + 15_000) {
      continue;
    }

    await Notifications.scheduleNotificationAsync({
      content: {
        title:
          lang === "bn"
            ? "ওষুধের সময় হয়েছে · সঙ্গী"
            : "Medicine reminder · Shongi",
        // Privacy-safe lock-screen body (exact name is inside the authenticated app)
        body:
          lang === "bn"
            ? `আপনার নির্ধারিত ওষুধের সময় হয়েছে (${dose.scheduledTime})। নিশ্চিত করতে সঙ্গী খুলুন।`
            : `It is time for your scheduled medicine (${dose.scheduledTime}). Open Shongi to confirm.`,
        data: {
          kind: "shongi_med_reminder",
          doseId: dose.id,
          deepLink: "/parent",
          priority: "routine",
        },
        ...(Platform.OS === "android"
          ? { channelId: ROUTINE_CHANNEL_ID }
          : {}),
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: new Date(targetMs),
      },
    }).catch(() => undefined);
    scheduledCount += 1;
  }

  return scheduledCount;
}

export function subscribeNotificationDeepLinks(
  onDeepLink: (safePath: string) => void
): () => void {
  const sub = Notifications.addNotificationResponseReceivedListener(
    (response) => {
      const data = response.notification.request.content.data as
        | { deepLink?: string }
        | undefined;
      const safe = sanitizeShongiDeepLink(data?.deepLink);
      if (safe) {
        onDeepLink(safe);
      }
    }
  );
  return () => sub.remove();
}
