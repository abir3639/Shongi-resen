"use client";

import { useCallback, useEffect, useState } from "react";
import type {
  MedicineHistoryReport,
  MedicineNotificationSettings,
  MedicineQuantityUnit,
  MedicinesHubPayload,
  MedicineScheduleType,
  PackageScanComparisonResult,
  PageQualityReport,
  PrescriptionComparisonResult,
  PrescriptionRecord,
} from "@/lib/domain/medicine-types";
import { useShongi } from "@/lib/store";

export function useMedicinesHub(patientId?: string | null) {
  const { sessionProfile, lastSyncedAt, refreshSessionAndData } = useShongi();
  const [hub, setHub] = useState<MedicinesHubPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const isBn = sessionProfile?.language === "bn";

  const refreshHub = useCallback(async () => {
    if (!sessionProfile) return;
    try {
      const qs = patientId ? `?patientId=${encodeURIComponent(patientId)}` : "";
      const res = await fetch(`/api/medicines/hub${qs}`, { cache: "no-store" });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error || `Status ${res.status}`);
      }
      const data = (await res.json()) as MedicinesHubPayload;
      setHub(data);
      setError(null);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : isBn
            ? "ওষুধের তথ্য লোড করা যায়নি।"
            : "Could not load medicines right now."
      );
    } finally {
      setLoading(false);
    }
  }, [isBn, patientId, sessionProfile]);

  useEffect(() => {
    if (!sessionProfile) return;
    let active = true;
    const t = setTimeout(() => {
      if (active) void refreshHub();
    }, 0);
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [refreshHub, sessionProfile, lastSyncedAt]);

  // Listen for live SSE updates across devices
  useEffect(() => {
    if (!sessionProfile || typeof EventSource === "undefined") return;
    let es: EventSource | null = null;
    try {
      es = new EventSource("/api/realtime/stream");
      es.addEventListener("shongi", (ev: MessageEvent) => {
        try {
          const parsed = JSON.parse(String(ev.data)) as { type?: string };
          if (
            parsed.type === "medication_updated" ||
            parsed.type === "dose_updated"
          ) {
            void refreshHub();
          }
        } catch {
          // ignore
        }
      });
    } catch {
      // ignore
    }
    return () => es?.close();
  }, [refreshHub, sessionProfile]);

  const scanPrescription = useCallback(
    async (input: {
      pages?: {
        dataUrl: string;
        processedDataUrl?: string | null;
        mimeType?: string;
        fileName?: string;
        width?: number | null;
        height?: number | null;
        qualityReport?: PageQualityReport | null;
      }[];
      manualRawText?: string;
      doctorName?: string | null;
      hospitalName?: string | null;
      prescriptionDate?: string | null;
      sharedWithFamily?: boolean;
      consentToAiProcessing?: boolean;
    }) => {
      const res = await fetch("/api/medicines/scan-prescription", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...input, patientId: patientId ?? undefined }),
      });
      const data = (await res.json()) as {
        prescription?: PrescriptionRecord;
        aiMessageEn?: string;
        aiMessageBn?: string;
        error?: string;
      };
      if (!res.ok || !data.prescription) {
        throw new Error(data.error || "Could not process prescription.");
      }
      await refreshHub();
      return data as {
        prescription: PrescriptionRecord;
        aiMessageEn?: string;
        aiMessageBn?: string;
      };
    },
    [patientId, refreshHub]
  );

  const updatePrescription = useCallback(
    async (prescriptionId: string, patch: Record<string, unknown>) => {
      const res = await fetch(`/api/medicines/prescriptions/${prescriptionId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const data = (await res.json()) as {
        prescription?: PrescriptionRecord;
        error?: string;
      };
      if (!res.ok || !data.prescription) {
        throw new Error(data.error || "Could not update prescription.");
      }
      await refreshHub();
      return data.prescription;
    },
    [refreshHub]
  );

  const confirmPrescription = useCallback(
    async (
      prescriptionId: string,
      input: {
        confirmItems: {
          medicineId: string;
          startDate: string;
          reminderTimes: string[];
          scheduleType?: MedicineScheduleType;
          weekdays?: number[] | null;
          intervalHours?: number | null;
          skipElapsedOnStart?: boolean;
          overridePatientMismatchConfirmed?: boolean;
          initialInventoryQuantity?: number | null;
          inventoryUnit?: MedicineQuantityUnit;
        }[];
        confirmInvestigationIds?: string[];
        confirmFollowUps?: { id: string; scheduledDate?: string | null }[];
      }
    ) => {
      const res = await fetch(
        `/api/medicines/prescriptions/${prescriptionId}/confirm`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(input),
        }
      );
      const data = (await res.json()) as {
        prescription?: PrescriptionRecord;
        createdScheduleIds?: string[];
        error?: string;
      };
      if (!res.ok || !data.prescription) {
        throw new Error(data.error || "Could not confirm prescription schedule.");
      }
      await Promise.all([refreshHub(), refreshSessionAndData()]);
      return data;
    },
    [refreshHub, refreshSessionAndData]
  );

  const deletePrescription = useCallback(
    async (prescriptionId: string) => {
      const res = await fetch(`/api/medicines/prescriptions/${prescriptionId}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const d = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(d.error || "Could not delete prescription.");
      }
      await refreshHub();
    },
    [refreshHub]
  );

  const comparePrescription = useCallback(
    async (prescriptionId: string, previousId?: string) => {
      const qs = previousId ? `?previousId=${encodeURIComponent(previousId)}` : "";
      const res = await fetch(
        `/api/medicines/prescriptions/${prescriptionId}/compare${qs}`,
        { cache: "no-store" }
      );
      const data = (await res.json()) as {
        comparison?: PrescriptionComparisonResult;
        error?: string;
      };
      if (!res.ok || !data.comparison) {
        throw new Error(data.error || "Could not compare prescriptions.");
      }
      return data.comparison;
    },
    []
  );

  const scanPackage = useCallback(
    async (input: {
      imageDataUrl: string;
      compareScheduleId?: string | null;
    }) => {
      const res = await fetch("/api/medicines/scan-package", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...input, patientId: patientId ?? undefined }),
      });
      const data = (await res.json()) as PackageScanComparisonResult & {
        error?: string;
        errorMessageEn?: string;
        errorMessageBn?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || "Could not scan medicine package.");
      }
      return data;
    },
    [patientId]
  );

  const saveInventory = useCallback(
    async (input: {
      primaryScheduleId?: string | null;
      scheduleGroupKey?: string;
      medicineName: string;
      strengthLabel?: string;
      dosageForm?: string;
      availableQuantity: number | null;
      quantityUnit: MedicineQuantityUnit;
      packageSize?: number | null;
      purchaseDate?: string | null;
      expiryDate?: string | null;
      batchNumber?: string | null;
      lowStockThreshold?: number;
      pharmacyName?: string;
      pharmacyPhone?: string;
      reason?:
        | "initial"
        | "purchase"
        | "manual_correction"
        | "lost_damaged"
        | "removed";
      note?: string;
    }) => {
      const res = await fetch("/api/medicines/inventory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...input, patientId: patientId ?? undefined }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Could not save stock.");
      await refreshHub();
    },
    [patientId, refreshHub]
  );

  const requestRefill = useCallback(
    async (input: {
      inventoryId?: string | null;
      medicineName: string;
      strengthLabel?: string;
      dosageForm?: string;
      requestedQuantity: number;
      quantityUnit: MedicineQuantityUnit;
      prescriptionId?: string | null;
      assignedToId?: string | null;
      notifyFamily?: boolean;
    }) => {
      const res = await fetch("/api/medicines/refills", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...input, patientId: patientId ?? undefined }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Could not create Bazar refill.");
      await Promise.all([refreshHub(), refreshSessionAndData()]);
    },
    [patientId, refreshHub, refreshSessionAndData]
  );

  const updateRefill = useCallback(
    async (
      refillId: string,
      action: "mark_purchased" | "confirm_stocked" | "cancel",
      actualPurchasedQuantity?: number
    ) => {
      const res = await fetch("/api/medicines/refills", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refillId, action, actualPurchasedQuantity }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Could not update refill.");
      await Promise.all([refreshHub(), refreshSessionAndData()]);
    },
    [refreshHub, refreshSessionAndData]
  );

  const createVoiceReminder = useCallback(
    async (input: {
      scheduleId?: string | null;
      medicineLabel?: string;
      scriptBn?: string;
      audioDataUrl: string;
    }) => {
      const res = await fetch("/api/medicines/voice-reminders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...input, patientId: patientId ?? undefined }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Could not save voice reminder.");
      await Promise.all([refreshHub(), refreshSessionAndData()]);
    },
    [patientId, refreshHub, refreshSessionAndData]
  );

  const patchVoiceReminder = useCallback(
    async (reminderId: string, patch: { enabled?: boolean; remove?: boolean }) => {
      const res = await fetch("/api/medicines/voice-reminders", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reminderId, ...patch }),
      });
      if (!res.ok) throw new Error("Could not update voice reminder.");
      await Promise.all([refreshHub(), refreshSessionAndData()]);
    },
    [refreshHub, refreshSessionAndData]
  );

  const saveFollowUpOrInvestigation = useCallback(
    async (payload: Record<string, unknown>) => {
      const res = await fetch("/api/medicines/follow-ups", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, patientId: patientId ?? undefined }),
      });
      if (!res.ok) throw new Error("Could not save item.");
      await refreshHub();
    },
    [patientId, refreshHub]
  );

  const loadHistory = useCallback(
    async (opts: {
      range: "today" | "7d" | "30d" | "custom";
      from?: string;
      to?: string;
      scheduleId?: string;
    }): Promise<MedicineHistoryReport> => {
      const params = new URLSearchParams({ range: opts.range });
      if (patientId) params.set("patientId", patientId);
      if (opts.from) params.set("from", opts.from);
      if (opts.to) params.set("to", opts.to);
      if (opts.scheduleId) params.set("scheduleId", opts.scheduleId);
      const res = await fetch(`/api/medicines/history?${params.toString()}`, {
        cache: "no-store",
      });
      const data = (await res.json()) as {
        report?: MedicineHistoryReport;
        error?: string;
      };
      if (!res.ok || !data.report) {
        throw new Error(data.error || "Could not load history.");
      }
      return data.report;
    },
    [patientId]
  );

  const saveNotificationSettings = useCallback(
    async (patch: Partial<MedicineNotificationSettings>) => {
      const res = await fetch("/api/medicines/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (res.ok) await refreshHub();
    },
    [refreshHub]
  );

  const sendTestNotification = useCallback(async () => {
    const res = await fetch("/api/medicines/notifications", { method: "POST" });
    if (!res.ok) throw new Error("Could not send test notification.");
    return res.json();
  }, []);

  return {
    hub: sessionProfile ? hub : null,
    loading: sessionProfile ? loading : false,
    error,
    refreshHub,
    scanPrescription,
    updatePrescription,
    confirmPrescription,
    deletePrescription,
    comparePrescription,
    scanPackage,
    saveInventory,
    requestRefill,
    updateRefill,
    createVoiceReminder,
    patchVoiceReminder,
    saveFollowUpOrInvestigation,
    loadHistory,
    saveNotificationSettings,
    sendTestNotification,
  };
}
