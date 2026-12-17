"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Activity,
  Calendar,
  CheckCircle2,
  Clock,
  Droplets,
  FileDown,
  FileText,
  FolderLock,
  HeartPulse,
  Link2,
  Lock,
  Phone,
  Pill,
  Plus,
  Printer,
  Search,
  Trash2,
  Upload,
  Utensils,
  X,
} from "lucide-react";
import { SlidingTrack } from "@/components/kivo/SlidingTrack";
import { Modal } from "@/components/ui/Modal";
import { CaregiverMedicinesSection } from "@/features/medicines/CaregiverMedicinesSection";
import type {
  DoctorAppointmentRecord,
  DoctorVisitShareRecord,
  HealthVaultDocumentRecord,
  VaultDocumentCategory,
} from "@/lib/server/caregiver-health-service";
import type { DoctorVisitReportPayload } from "@/lib/server/doctor-visit-pdf";
import type {
  AppLanguage,
  CaregiverOverviewPayload,
  DoseCorrection,
  DoseOccurrence,
  MealLog,
} from "@/lib/domain/types";
import { safeTelHref } from "@/lib/format";
import { t } from "@/lib/i18n";
import { useShongi } from "@/lib/store";
import {
  formatDateInTimezone,
  formatTimeInTimezone,
  formatTimezoneDiffLabel,
} from "@/lib/timezone";

export type HealthInspectedRecord =
  | {
      kind: "dose";
      parentName: string;
      tz: string;
      dose: DoseOccurrence;
      corrections: DoseCorrection[];
    }
  | { kind: "meal"; parentName: string; tz: string; meal: MealLog };

interface SugarReadingView {
  id: string;
  valueMmol: string;
  unit: string;
  context: string;
  localDate: string;
  recordedAtUtc: string;
  source: string;
}

const VAULT_CATEGORIES: {
  id: VaultDocumentCategory;
  en: string;
  bn: string;
}[] = [
  { id: "prescription", en: "Prescription", bn: "প্রেসক্রিপশন" },
  { id: "test_report", en: "Test report", bn: "পরীক্ষার রিপোর্ট" },
  { id: "hospital_document", en: "Hospital doc", bn: "হাসপাতালের নথি" },
  { id: "vaccination", en: "Vaccination", bn: "টিকা" },
  { id: "certificate", en: "Certificate", bn: "সার্টিফিকেট" },
  { id: "insurance", en: "Insurance", bn: "বীমা" },
  { id: "doctor_contact", en: "Doctor contact", bn: "ডাক্তারের যোগাযোগ" },
  { id: "emergency_info", en: "Emergency info", bn: "জরুরি তথ্য" },
];

export function CaregiverHealthTab({
  payload,
  selectedParentId,
  onSelectParent,
  lang,
  caregiverTz,
  nowMs,
  onInspect,
}: {
  payload: CaregiverOverviewPayload;
  selectedParentId: string;
  onSelectParent: (parentId: string) => void;
  lang: AppLanguage;
  caregiverTz: string;
  nowMs: number;
  onInspect: (rec: HealthInspectedRecord) => void;
}) {
  const { notify } = useShongi();
  const isBn = lang === "bn";
  const dict = t(lang);

  // Health tab ALWAYS focuses on one selected parent — never mixes values across parents
  const activeSummary =
    payload.parents.find((p) => p.guardian.id === selectedParentId) ??
    payload.parents[0] ??
    null;
  const activeParentId = activeSummary?.guardian.id ?? "";

  const [sugarReadings, setSugarReadings] = useState<SugarReadingView[]>([]);
  const [appointments, setAppointments] = useState<DoctorAppointmentRecord[]>(
    []
  );
  const [vaultDocs, setVaultDocs] = useState<HealthVaultDocumentRecord[]>([]);
  const [shares, setShares] = useState<DoctorVisitShareRecord[]>([]);
  const [vaultCategory, setVaultCategory] = useState<string>("all");
  const [vaultSearch, setVaultSearch] = useState("");
  const abortRef = useRef<AbortController | null>(null);

  // Appointment creation modal
  const [apptOpen, setApptOpen] = useState(false);
  const [apptTitle, setApptTitle] = useState("");
  const [apptClinician, setApptClinician] = useState("");
  const [apptClinic, setApptClinic] = useState("");
  const [apptPhone, setApptPhone] = useState("");
  const [apptDateTime, setApptDateTime] = useState("");
  const [apptNotes, setApptNotes] = useState("");
  const [apptQuestions, setApptQuestions] = useState("");
  const [savingAppt, setSavingAppt] = useState(false);

  // Vault upload modal
  const [vaultOpen, setVaultOpen] = useState(false);
  const [docTitle, setDocTitle] = useState("");
  const [docCat, setDocCat] = useState<VaultDocumentCategory>("prescription");
  const [docDate, setDocDate] = useState("");
  const [docProvider, setDocProvider] = useState("");
  const [docNotes, setDocNotes] = useState("");
  const [docFile, setDocFile] = useState<File | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const uploadXhrRef = useRef<XMLHttpRequest | null>(null);
  const [savingDoc, setSavingDoc] = useState(false);
  const [docError, setDocError] = useState<string | null>(null);
  const [previewDoc, setPreviewDoc] =
    useState<HealthVaultDocumentRecord | null>(null);
  // P1-8: vault lists are metadata-only; opening fetches a short-lived signed URL (90s TTL)
  const [previewFile, setPreviewFile] = useState<string | null>(null);
  const [previewExpiresAt, setPreviewExpiresAt] = useState<string | null>(null);
  const [previewFileError, setPreviewFileError] = useState<string | null>(null);

  // Prepare for Doctor Visit modal
  const [prepOpen, setPrepOpen] = useState(false);
  // Phase 8: use the parent's local date (never a hardcoded or UTC date)
  const todayStr =
    activeSummary?.guardian.localDate ||
    new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date());
  const shiftDate = (ymd: string, days: number) => {
    const d = new Date(`${ymd}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
  };
  const [prepFrom, setPrepFrom] = useState(() => shiftDate(todayStr, -14));
  const [prepTo, setPrepTo] = useState(todayStr);
  const [prepDatesFor, setPrepDatesFor] = useState(todayStr);
  if (prepDatesFor !== todayStr) {
    // Parent switched (or the parent's day rolled over): reset the default window
    setPrepDatesFor(todayStr);
    setPrepFrom(shiftDate(todayStr, -14));
    setPrepTo(todayStr);
  }
  const [prepSections, setPrepSections] = useState<string[]>([
    "medicines",
    "confirmations",
    "readings",
    "allergies",
    "symptoms",
    "prescriptions",
  ]);
  const [prepNotes, setPrepNotes] = useState("");
  const [prepQuestions, setPrepQuestions] = useState("");
  const [prepPreview, setPrepPreview] =
    useState<DoctorVisitReportPayload | null>(null);
  const [prepBusy, setPrepBusy] = useState(false);
  const [shareRecipient, setShareRecipient] = useState("");
  const [lastShareLink, setLastShareLink] = useState<string | null>(null);

  const loadHealthDetails = useCallback(async (guardianId: string) => {
    if (!guardianId) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const res = await fetch(
        `/api/caregiver/health-summary?parent=${encodeURIComponent(guardianId)}`,
        { cache: "no-store", signal: controller.signal }
      );
      if (!res.ok) return;
      const data = (await res.json()) as {
        sugarReadings: SugarReadingView[];
        appointments: DoctorAppointmentRecord[];
        vaultDocuments: HealthVaultDocumentRecord[];
        shares: DoctorVisitShareRecord[];
      };
      setSugarReadings(data.sugarReadings ?? []);
      setAppointments(data.appointments ?? []);
      setVaultDocs(data.vaultDocuments ?? []);
      setShares(data.shares ?? []);
    } catch {
      // cancelled on parent switch or network error
    }
  }, []);

  useEffect(() => {
    // Clear parent-scoped drafts immediately on parent switch
    const tId = setTimeout(() => {
      setPrepPreview(null);
      setLastShareLink(null);
      setPreviewDoc(null);
      if (activeParentId) {
        void loadHealthDetails(activeParentId);
      }
    }, 0);
    return () => clearTimeout(tId);
  }, [activeParentId, loadHealthDetails, payload.serverTimestampUtc]);

  if (!activeSummary) {
    return (
      <section className="bg-white rounded-[24px] border border-[#EAEAEA] p-8 text-center space-y-2">
        <HeartPulse className="h-9 w-9 text-[#FF5900] mx-auto" />
        <h2 className="text-xl font-semibold text-[#191919]">
          {isBn
            ? "এখনো কোনো অভিভাবকের স্বাস্থ্য তথ্য যুক্ত হয়নি"
            : "No parent health records connected yet"}
        </h2>
        <p className="text-sm text-[#626262] max-w-md mx-auto">
          {isBn
            ? "অভিভাবক ফ্যামিলি পুলে যুক্ত হয়ে ওষুধ বা খাবারের তথ্য শেয়ার করলে এখানে এককভাবে দেখতে পাবেন।"
            : "Once a parent connects and approves medicines or meals sharing, their single-parent health record appears here."}
        </p>
      </section>
    );
  }

  const p = activeSummary.guardian;
  const tzDiff = formatTimezoneDiffLabel(p.timezone, caregiverTz, lang);

  // Phase 8: every action reports failure instead of silently doing nothing
  async function failureNotice(res: Response | null, fallbackEn: string, fallbackBn: string) {
    let serverMsg = "";
    if (res) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      serverMsg = data.error ?? "";
    }
    notify(
      isBn
        ? `${fallbackBn}${res ? "" : " (ইন্টারনেট সংযোগ নেই)"}`
        : `${fallbackEn}${serverMsg ? ` ${serverMsg}` : res ? "" : " (no connection)"}`
    );
  }

  async function openVaultPreview(doc: HealthVaultDocumentRecord) {
    setPreviewDoc(doc);
    setPreviewFile(null);
    setPreviewExpiresAt(null);
    setPreviewFileError(null);
    if (!doc.hasFile) return;
    try {
      const res = await fetch(`/api/caregiver/vault?id=${encodeURIComponent(doc.id)}`, {
        cache: "no-store",
      });
      if (!res.ok) throw new Error(String(res.status));
      const data = (await res.json()) as {
        file?: { signedUrl?: string; expiresAtUtc?: string; fileDataUrl?: string };
      };
      setPreviewFile(data.file?.signedUrl || data.file?.fileDataUrl || null);
      setPreviewExpiresAt(data.file?.expiresAtUtc ?? null);
    } catch {
      setPreviewFileError(
        isBn ? "ফাইলটি খোলা যায়নি। আবার চেষ্টা করুন।" : "Could not open this file. Please try again."
      );
    }
  }

  async function handleCreateAppointment(e: React.FormEvent) {
    e.preventDefault();
    if (!apptTitle.trim() || !apptDateTime) return;
    setSavingAppt(true);
    try {
      const res = await fetch("/api/caregiver/appointments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          guardianId: p.id,
          title: apptTitle.trim(),
          clinicianName: apptClinician.trim(),
          clinicName: apptClinic.trim(),
          clinicPhone: apptPhone.trim(),
          scheduledAtUtc: new Date(apptDateTime).toISOString(),
          timezone: p.timezone,
          notes: apptNotes.trim(),
          questions: apptQuestions
            .split("\n")
            .map((q) => q.trim())
            .filter(Boolean),
        }),
      });
      if (res.ok) {
        setApptOpen(false);
        setApptTitle("");
        setApptClinician("");
        setApptClinic("");
        setApptPhone("");
        setApptNotes("");
        setApptQuestions("");
        await loadHealthDetails(p.id);
        notify(
          isBn
            ? "অ্যাপয়েন্টমেন্ট সংরক্ষিত ও পারিবারিক কাজের সাথে সিঙ্ক হয়েছে।"
            : "Appointment saved and synchronized with Family tasks."
        );
      } else {
        await failureNotice(res, "Could not save the appointment.", "অ্যাপয়েন্টমেন্ট সংরক্ষণ করা যায়নি।");
      }
    } catch {
      await failureNotice(null, "Could not save the appointment.", "অ্যাপয়েন্টমেন্ট সংরক্ষণ করা যায়নি।");
    } finally {
      setSavingAppt(false);
    }
  }

  async function handleAppointmentStatus(
    appointmentId: string,
    status: "completed" | "cancelled"
  ) {
    const res = await fetch("/api/caregiver/appointments", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ appointmentId, status }),
    }).catch(() => null);
    if (res?.ok) {
      await loadHealthDetails(p.id);
      notify(
        isBn
          ? "অ্যাপয়েন্টমেন্ট ও সংযুক্ত কাজ আপডেট হয়েছে।"
          : "Appointment and linked task updated."
      );
    } else {
      await failureNotice(res, "Could not update the appointment.", "অ্যাপয়েন্টমেন্ট আপডেট করা যায়নি।");
    }
  }

  function handleVaultFilePick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) {
      setDocFile(null);
      return;
    }
    const allowed = ["image/jpeg", "image/jpg", "image/png", "image/webp", "application/pdf"];
    if (!allowed.includes((file.type || "").toLowerCase())) {
      setDocFile(null);
      setDocError(
        isBn
          ? "শুধুমাত্র JPG, PNG, WEBP বা PDF ফাইল আপলোড করা যাবে।"
          : "Only JPG, PNG, WEBP, or PDF files are accepted."
      );
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setDocFile(null);
      setDocError(
        isBn ? "ফাইলের আকার ১০ মেগাবাইটের কম হতে হবে।" : "File must be under 10 MB."
      );
      return;
    }
    setDocFile(file);
    setDocError(null);
  }

  function uploadBinaryWithProgress(
    uploadUrl: string,
    file: File,
    mimeType: string
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      uploadXhrRef.current = xhr;
      xhr.open("PUT", uploadUrl, true);
      xhr.setRequestHeader("Content-Type", mimeType);
      xhr.upload.onprogress = (ev) => {
        if (ev.lengthComputable && ev.total > 0) {
          setUploadProgress(Math.min(99, Math.round((ev.loaded / ev.total) * 100)));
        }
      };
      xhr.onload = () => {
        uploadXhrRef.current = null;
        if (xhr.status >= 200 && xhr.status < 300) {
          setUploadProgress(100);
          resolve();
        } else {
          reject(new Error(`Upload failed (${xhr.status})`));
        }
      };
      xhr.onerror = () => {
        uploadXhrRef.current = null;
        reject(new Error("Network error during upload"));
      };
      xhr.onabort = () => {
        uploadXhrRef.current = null;
        reject(new Error("Upload cancelled"));
      };
      xhr.send(file);
    });
  }

  async function handleUploadVaultDoc(e?: React.FormEvent) {
    e?.preventDefault();
    if (!docTitle.trim()) return;
    setSavingDoc(true);
    setDocError(null);
    setUploadProgress(docFile ? 5 : null);
    try {
      let uploadIntentId: string | undefined;
      let resolvedMime = docFile?.type || "application/octet-stream";

      if (docFile) {
        const intentRes = await fetch("/api/caregiver/vault/upload-intent", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            guardianId: p.id,
            mimeType: docFile.type || "application/octet-stream",
            fileSizeBytes: docFile.size,
          }),
        });
        const intentData = (await intentRes.json().catch(() => ({}))) as {
          error?: string;
          intent?: { intentId: string; uploadUrl: string; mimeType: string };
        };
        if (!intentRes.ok || !intentData.intent) {
          setDocError(
            intentData.error ||
              (isBn ? "আপলোড অনুমোদন নেওয়া যায়নি।" : "Could not authorize file upload.")
          );
          return;
        }
        resolvedMime = intentData.intent.mimeType;
        await uploadBinaryWithProgress(
          intentData.intent.uploadUrl,
          docFile,
          resolvedMime
        );
        uploadIntentId = intentData.intent.intentId;
      }

      const res = await fetch("/api/caregiver/vault", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          guardianId: p.id,
          title: docTitle.trim(),
          category: docCat,
          documentDate: docDate || null,
          providerName: docProvider.trim(),
          notes: docNotes.trim(),
          mimeType: resolvedMime,
          uploadIntentId,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setDocError(
          data.error ||
            (isBn ? "নথি সংরক্ষণ করা যায়নি। আবার চেষ্টা করুন।" : "Could not save document. Retry safely.")
        );
        return;
      }
      setVaultOpen(false);
      setDocTitle("");
      setDocProvider("");
      setDocNotes("");
      setDocFile(null);
      setUploadProgress(null);
      await loadHealthDetails(p.id);
      notify(isBn ? "নথি নিরাপদ ভল্টে সংরক্ষিত হয়েছে।" : "Document saved to Private Health Vault.");
    } catch (err) {
      setDocError(
        err instanceof Error && err.message === "Upload cancelled"
          ? isBn
            ? "আপলোড বাতিল করা হয়েছে।"
            : "Upload cancelled."
          : isBn
            ? "নেটওয়ার্ক সমস্যা — আপনার তথ্য অক্ষত আছে, আবার চেষ্টা করুন।"
            : "Upload interrupted — your details are kept so you can retry."
      );
    } finally {
      setSavingDoc(false);
      setUploadProgress(null);
    }
  }

  async function handleDeleteVaultDoc(id: string) {
    const ok = window.confirm(
      isBn ? "এই নথিটি স্থায়ীভাবে মুছে ফেলতে চান?" : "Permanently delete this document?"
    );
    if (!ok) return;
    const res = await fetch(`/api/caregiver/vault?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    }).catch(() => null);
    if (res?.ok) {
      await loadHealthDetails(p.id);
      notify(isBn ? "নথি মুছে ফেলা হয়েছে।" : "Document deleted.");
    } else {
      await failureNotice(res, "Could not delete the document.", "নথি মোছা যায়নি।");
    }
  }

  async function handleGeneratePreview() {
    setPrepBusy(true);
    try {
      const res = await fetch("/api/caregiver/doctor-visit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          guardianId: p.id,
          dateFrom: prepFrom,
          dateTo: prepTo,
          sections: prepSections,
          lang,
          clinicianNotes: prepNotes.trim(),
          questions: prepQuestions
            .split("\n")
            .map((q) => q.trim())
            .filter(Boolean),
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { report: DoctorVisitReportPayload };
        setPrepPreview(data.report);
      } else {
        await failureNotice(res, "Could not prepare the summary.", "সারসংক্ষেপ তৈরি করা যায়নি।");
      }
    } catch {
      await failureNotice(null, "Could not prepare the summary.", "সারসংক্ষেপ তৈরি করা যায়নি।");
    } finally {
      setPrepBusy(false);
    }
  }

  async function handleDownloadPdf() {
    setPrepBusy(true);
    try {
      const res = await fetch("/api/caregiver/doctor-visit/pdf", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          guardianId: p.id,
          dateFrom: prepFrom,
          dateTo: prepTo,
          sections: prepSections,
          lang,
          clinicianNotes: prepNotes.trim(),
          questions: prepQuestions
            .split("\n")
            .map((q) => q.trim())
            .filter(Boolean),
        }),
      });
      if (!res.ok) {
        notify(isBn ? "PDF তৈরি করা যায়নি।" : "Could not generate PDF.");
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `shongi-doctor-visit-${p.displayName.toLowerCase()}-${prepFrom}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      notify(
        isBn
          ? "বাংলা-সমর্থিত PDF রিপোর্ট ডাউনলোড হয়েছে।"
          : "Bengali-ready Doctor Visit PDF downloaded."
      );
    } finally {
      setPrepBusy(false);
    }
  }

  async function handleCreateExpiringShare() {
    setPrepBusy(true);
    try {
      const res = await fetch("/api/caregiver/doctor-visit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          guardianId: p.id,
          dateFrom: prepFrom,
          dateTo: prepTo,
          sections: prepSections,
          lang,
          clinicianNotes: prepNotes.trim(),
          questions: prepQuestions
            .split("\n")
            .map((q) => q.trim())
            .filter(Boolean),
          createShare: true,
          recipientLabel: shareRecipient.trim() || "Clinician",
          expiresInHours: 48,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          rawToken: string;
          share: DoctorVisitShareRecord;
        };
        // Phase 8: absolute link a clinician can open (serves the PDF after parent approval)
        setLastShareLink(
          `${window.location.origin}/api/caregiver/doctor-visit/share/${encodeURIComponent(data.rawToken)}`
        );
        await loadHealthDetails(p.id);
        notify(
          isBn
            ? "মেয়াদযুক্ত শেয়ার লিংক তৈরি হয়েছে — অভিভাবকের অনুমোদনের পর দেখা যাবে।"
            : "Expiring share created — requires parent authorization before external viewing."
        );
      } else {
        await failureNotice(res, "Could not create the share link.", "শেয়ার লিংক তৈরি করা যায়নি।");
      }
    } catch {
      await failureNotice(null, "Could not create the share link.", "শেয়ার লিংক তৈরি করা যায়নি।");
    } finally {
      setPrepBusy(false);
    }
  }

  async function handleRevokeShare(shareId: string) {
    const res = await fetch("/api/caregiver/doctor-visit", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ shareId, action: "revoke" }),
    }).catch(() => null);
    if (res?.ok) {
      await loadHealthDetails(p.id);
      notify(isBn ? "শেয়ার লিংক বাতিল করা হয়েছে।" : "Share link revoked.");
    } else {
      await failureNotice(res, "Could not revoke the link.", "লিংক বাতিল করা যায়নি।");
    }
  }

  const filteredVault = vaultDocs.filter((doc) => {
    if (vaultCategory !== "all" && doc.category !== vaultCategory) return false;
    const q = vaultSearch.trim().toLowerCase();
    if (!q) return true;
    return `${doc.title} ${doc.providerName} ${doc.notes} ${doc.category}`
      .toLowerCase()
      .includes(q);
  });

  return (
    <section
      aria-label={
        isBn ? "অভিভাবকের স্বাস্থ্য বিভাগ" : "Single-parent Health workspace"
      }
      className="space-y-6"
    >
      {/* 1. Single-Parent Focus Bar + Prepare for Doctor Visit CTA */}
      <div className="kivo-peach-bloom rounded-[24px] border border-[#EAEAEA] p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-[#C84400]">
            {isBn ? "একক অভিভাবকের স্বাস্থ্য নথি" : "Single-parent health view"}
          </p>
          <h2 className="text-2xl font-semibold tracking-tight text-[#191919] mt-0.5">
            {p.displayName}{" "}
            <span className="font-normal text-[#626262]">
              ({p.relationshipLabel})
            </span>
          </h2>
          <p className="text-xs sm:text-sm text-[#626262] mt-0.5">
            {p.localDate} ·{" "}
            {nowMs > 0
              ? formatTimeInTimezone(
                  new Date(nowMs).toISOString(),
                  p.timezone,
                  lang
                )
              : p.timezone}{" "}
            ({p.timezone})
            {tzDiff ? ` · ${tzDiff}` : ""}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {payload.availableParents.length > 1 && (
            <SlidingTrack
              variant="header-rail"
              roleMode="tablist"
              ariaLabel={
                isBn
                  ? "স্বাস্থ্য দেখার জন্য অভিভাবক বাছুন"
                  : "Choose parent for Health view"
              }
              activeId={p.id}
              onChange={(id) => onSelectParent(id)}
              items={payload.availableParents.map((item) => ({
                id: item.id,
                label: item.displayName,
              }))}
            />
          )}

          <button
            type="button"
            data-testid="prepare-doctor-visit-btn"
            onClick={() => setPrepOpen(true)}
            className="kivo-primary-cta min-h-11 px-4 rounded-[14px] text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <FileDown className="h-4 w-4" />
            <span>
              {isBn ? "ডাক্তার সাক্ষাতের প্রস্তুতি" : "Prepare for doctor visit"}
            </span>
          </button>
        </div>
      </div>

      {/* 2. Today's Medicines (Read-only with correction history) */}
      <div className="bg-white rounded-[24px] border border-[#EAEAEA] p-5 space-y-3 shadow-[0_4px_16px_rgba(25,25,25,0.03)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-bold text-base text-[#191919] flex items-center gap-2">
            <Pill className="h-4 w-4 text-[#FF5900]" />
            <span>{dict.caregiver.medSchedule}</span>
          </h3>
          {activeSummary.doses && activeSummary.doses.length > 0 && (
            <span className="text-xs font-bold text-[#C84400]">
              {isBn
                ? `${activeSummary.doses.length}টির মধ্যে ${
                    activeSummary.doses.filter(
                      (d) => d.derivedState === "confirmed"
                    ).length
                  }টি ডোজ নিশ্চিত`
                : `${
                    activeSummary.doses.filter(
                      (d) => d.derivedState === "confirmed"
                    ).length
                  } of ${activeSummary.doses.length} doses confirmed`}
            </span>
          )}
        </div>

        {!activeSummary.grant.shareMedicines || activeSummary.doses === null ? (
          <p className="kivo-stipple rounded-[16px] p-3.5 text-xs sm:text-sm text-[#626262] flex items-center gap-2 border border-[#EAEAEA]">
            <Lock className="h-4 w-4 shrink-0" />
            <span>
              {isBn
                ? `${p.displayName} ওষুধের তথ্য শেয়ার করেননি।`
                : `Medicines sharing is paused by ${p.displayName}.`}
            </span>
          </p>
        ) : activeSummary.doses.length === 0 ? (
          <p className="text-sm text-[#626262]">
            {isBn
              ? "আজ কোনো নির্ধারিত ওষুধ নেই।"
              : "No scheduled medicines recorded for today."}
          </p>
        ) : (
          <div className="space-y-2">
            {activeSummary.doses.map((d) => {
              const badgeClass =
                d.derivedState === "confirmed"
                  ? "bg-[#FFF1E6] text-[#C84400] border border-[#F3D9C4]"
                  : d.derivedState === "overdue"
                    ? "bg-[#FFF6E5] text-[#7A4F01] border border-[#E6CE9A]"
                    : d.derivedState === "skipped"
                      ? "bg-[#F4F4F4] text-[#626262] border border-[#EAEAEA]"
                      : "bg-white text-[#191919] border border-[#EAEAEA]";

              return (
                <button
                  key={d.id}
                  type="button"
                  onClick={() =>
                    onInspect({
                      kind: "dose",
                      parentName: p.displayName,
                      tz: p.timezone,
                      dose: d,
                      corrections: (activeSummary.corrections ?? []).filter(
                        (c) => c.occurrenceId === d.id
                      ),
                    })
                  }
                  className="kivo-stipple w-full text-left rounded-[18px] hover:border-[#FF5900] border border-[#EAEAEA] p-3.5 flex flex-wrap items-center justify-between gap-2 cursor-pointer transition-colors"
                >
                  <div>
                    <p className="font-bold text-sm text-[#191919]">
                      {d.labelSnapshot}{" "}
                      <span className="font-normal text-[#626262]">
                        · {d.dosageSnapshot}
                      </span>
                    </p>
                    <p className="text-xs text-[#626262] flex items-center gap-1 mt-0.5">
                      <Clock className="h-3.5 w-3.5" />
                      <span>
                        {formatTimeInTimezone(
                          d.scheduledForUtc,
                          p.timezone,
                          lang
                        )}{" "}
                        ({p.timezone})
                      </span>
                    </p>
                  </div>
                  <span
                    className={`px-3 py-1 rounded-full text-xs font-extrabold ${badgeClass}`}
                  >
                    {d.derivedState === "confirmed"
                      ? isBn
                        ? "নিশ্চিত"
                        : "Confirmed"
                      : d.derivedState === "overdue"
                        ? isBn
                          ? "সময় পেরিয়েছে (নিশ্চিত নয়)"
                          : "Overdue without confirmation"
                        : d.derivedState === "skipped"
                          ? isBn
                            ? "বাদ দেওয়া হয়েছে"
                            : "Skipped"
                          : isBn
                            ? "আসন্ন"
                            : "Upcoming"}
                  </span>
                </button>
              );
            })}
            <p className="text-xs text-[#626262] pt-1">
              {dict.caregiver.cannotMarkMed}
            </p>
          </div>
        )}
      </div>

      {/* 3. Courses, Inventory Ledger, Voice Reminders & Refills */}
      {activeSummary.grant.shareMedicines && (
        <CaregiverMedicinesSection
          parentId={p.id}
          parentName={p.displayName}
          lang={lang}
        />
      )}

      {/* 4. Synchronized Doctor Appointments + Blood Sugar Readings */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* Appointments */}
        <div className="bg-white rounded-[24px] border border-[#EAEAEA] p-5 space-y-4 shadow-[0_4px_16px_rgba(25,25,25,0.03)]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-bold text-base text-[#191919] flex items-center gap-2">
              <Calendar className="h-4 w-4 text-[#FF5900]" />
              <span>
                {isBn ? "ডাক্তার অ্যাপয়েন্টমেন্ট" : "Doctor Appointments"}
              </span>
            </h3>
            {activeSummary.grant.shareMedicines && (
              <button
                type="button"
                data-testid="add-appointment-btn"
                onClick={() => setApptOpen(true)}
                className="min-h-10 px-3.5 rounded-[12px] bg-[#FFF1E6] text-[#C84400] text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{isBn ? "যোগ করুন" : "Add visit"}</span>
              </button>
            )}
          </div>

          {!activeSummary.grant.shareMedicines ? (
            <p className="text-xs text-[#626262] flex items-center gap-2">
              <Lock className="h-4 w-4 shrink-0" />
              <span>
                {isBn
                  ? "অভিভাবকের ওষুধ/স্বাস্থ্য অনুমোদন প্রয়োজন।"
                  : "Requires medicines/health sharing approval."}
              </span>
            </p>
          ) : appointments.length === 0 ? (
            <p className="text-xs text-[#626262]">
              {isBn
                ? "কোনো নির্ধারিত ডাক্তার অ্যাপয়েন্টমেন্ট নেই।"
                : "No doctor appointments scheduled yet."}
            </p>
          ) : (
            <div className="space-y-2.5">
              {appointments.map((a) => (
                <div
                  key={a.id}
                  className="rounded-[16px] kivo-stipple border border-[#EAEAEA] p-3.5 space-y-1.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-bold text-sm text-[#191919]">
                      {a.title}
                    </p>
                    <span className="px-2 py-0.5 rounded-full bg-white border border-[#EAEAEA] font-bold text-[#C84400]">
                      {a.status}
                    </span>
                  </div>
                  <p className="text-[#626262]">
                    {formatDateInTimezone(a.scheduledAtUtc, a.timezone, lang)} ·{" "}
                    {formatTimeInTimezone(a.scheduledAtUtc, a.timezone, lang)} (
                    {a.timezone})
                  </p>
                  {(a.clinicianName || a.clinicName) && (
                    <p className="text-[#4D4D4D]">
                      {[a.clinicianName, a.clinicName].filter(Boolean).join(" · ")}
                    </p>
                  )}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {a.clinicPhone && (
                      <a
                        href={safeTelHref(a.clinicPhone)}
                        className="min-h-9 px-2.5 rounded-[10px] bg-white border border-[#EAEAEA] text-[#191919] font-bold inline-flex items-center gap-1"
                      >
                        <Phone className="h-3 w-3 text-[#FF5900]" />
                        <span>{a.clinicPhone}</span>
                      </a>
                    )}
                    {a.status === "scheduled" && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            void handleAppointmentStatus(a.id, "completed")
                          }
                          className="min-h-9 px-2.5 rounded-[10px] bg-[#191919] text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <CheckCircle2 className="h-3 w-3" />
                          <span>{isBn ? "সম্পন্ন" : "Complete"}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void handleAppointmentStatus(a.id, "cancelled")
                          }
                          className="min-h-9 px-2.5 rounded-[10px] bg-white border border-[#EAEAEA] text-[#C62828] font-bold cursor-pointer"
                        >
                          {isBn ? "বাতিল" : "Cancel"}
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Blood Sugar Readings (units, source, parent-local date) */}
        <div className="bg-white rounded-[24px] border border-[#EAEAEA] p-5 space-y-3 shadow-[0_4px_16px_rgba(25,25,25,0.03)]">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-bold text-base text-[#191919] flex items-center gap-2">
              <Droplets className="h-4 w-4 text-[#FF5900]" />
              <span>
                {isBn ? "ব্লাড সুগার ও পরিমাপ" : "Blood Sugar & Readings"}
              </span>
            </h3>
            <span className="text-[11px] text-[#626262]">{p.timezone}</span>
          </div>

          {!activeSummary.grant.shareMedicines &&
          !activeSummary.grant.shareCheckIns ? (
            <p className="text-xs text-[#626262] flex items-center gap-2">
              <Lock className="h-4 w-4 shrink-0" />
              <span>
                {isBn
                  ? "অভিভাবক পরিমাপ শেয়ার করেননি।"
                  : "Measurements sharing is paused."}
              </span>
            </p>
          ) : sugarReadings.length === 0 ? (
            <p className="text-xs text-[#626262]">
              {isBn
                ? "এখনো কোনো ব্লাড সুগার রিডিং নথিভুক্ত হয়নি।"
                : "No blood sugar readings recorded yet."}
            </p>
          ) : (
            <div className="space-y-2">
              {sugarReadings.slice(0, 8).map((r) => (
                <div
                  key={r.id}
                  className="rounded-[14px] kivo-stipple border border-[#EAEAEA] px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <p className="font-bold text-sm text-[#191919]">
                      {r.valueMmol} {r.unit}{" "}
                      <span className="font-normal text-[#626262]">
                        · {r.context}
                      </span>
                    </p>
                    <p className="text-[11px] text-[#626262]">
                      {r.localDate} · {r.source}
                    </p>
                  </div>
                  <span className="text-[11px] font-semibold text-[#C84400]">
                    {formatTimeInTimezone(r.recordedAtUtc, p.timezone, lang)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* 5. Private Health Vault */}
      <div className="bg-white rounded-[24px] border border-[#EAEAEA] p-5 space-y-4 shadow-[0_4px_16px_rgba(25,25,25,0.03)]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-bold text-base text-[#191919] flex items-center gap-2">
              <FolderLock className="h-4 w-4 text-[#FF5900]" />
              <span>
                {isBn ? "নিরাপদ স্বাস্থ্য ভল্ট" : "Private Health Vault"}
              </span>
            </h3>
            <p className="text-xs text-[#626262] mt-0.5">
              {isBn
                ? "প্রেসক্রিপশন, টেস্ট রিপোর্ট, টিকা ও ডাক্তারি নথি সংরক্ষণ করুন — অনুমোদন ছাড়া কেউ খুঁজতে বা দেখতে পারবে না।"
                : "Private storage for prescriptions, reports, vaccinations & hospital records — permission-scoped and never auto-edits schedules."}
            </p>
          </div>
          {activeSummary.grant.shareMedicines && (
            <button
              type="button"
              data-testid="upload-vault-btn"
              onClick={() => setVaultOpen(true)}
              className="min-h-11 px-4 rounded-[14px] bg-[#191919] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>{isBn ? "নথি আপলোড" : "Upload document"}</span>
            </button>
          )}
        </div>

        {!activeSummary.grant.shareMedicines ? (
          <p className="kivo-stipple rounded-[16px] p-3.5 text-xs text-[#626262] flex items-center gap-2 border border-[#EAEAEA]">
            <Lock className="h-4 w-4 shrink-0" />
            <span>
              {isBn
                ? "অভিভাবকের ওষুধ/স্বাস্থ্য অনুমোদন ছাড়া ভল্ট দেখা বা খোঁজা যাবে না।"
                : "Vault documents require approved medicines/health sharing."}
            </span>
          </p>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="h-4 w-4 text-[#626262] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={vaultSearch}
                  onChange={(e) => setVaultSearch(e.target.value)}
                  placeholder={
                    isBn
                      ? "নথির নাম, ডাক্তার বা নোট খুঁজুন..."
                      : "Search documents, provider, notes..."
                  }
                  className="w-full min-h-11 pl-9 pr-3 rounded-[12px] bg-[#F6F6F6] border border-[#EAEAEA] text-xs sm:text-sm"
                />
              </div>
              <select
                value={vaultCategory}
                onChange={(e) => setVaultCategory(e.target.value)}
                className="min-h-11 rounded-[12px] bg-[#F6F6F6] border border-[#EAEAEA] px-3 text-xs font-bold text-[#191919]"
              >
                <option value="all">{isBn ? "সব বিভাগ" : "All categories"}</option>
                {VAULT_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {isBn ? c.bn : c.en}
                  </option>
                ))}
              </select>
            </div>

            {filteredVault.length === 0 ? (
              <p className="text-xs text-[#626262] py-2">
                {isBn
                  ? "এই ফিল্টারে কোনো নথি নেই।"
                  : "No health vault documents match your search yet."}
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {filteredVault.map((doc) => (
                  <div
                    key={doc.id}
                    className="rounded-[16px] kivo-stipple border border-[#EAEAEA] p-3.5 flex items-start justify-between gap-3"
                  >
                    <button
                      type="button"
                      onClick={() => void openVaultPreview(doc)}
                      className="text-left min-w-0 flex-1 space-y-0.5 cursor-pointer"
                    >
                      <p className="font-bold text-sm text-[#191919] truncate flex items-center gap-1.5">
                        <FileText className="h-4 w-4 text-[#FF5900] shrink-0" />
                        <span className="truncate">{doc.title}</span>
                      </p>
                      <p className="text-xs text-[#626262]">
                        {doc.category}
                        {doc.documentDate ? ` · ${doc.documentDate}` : ""}
                        {doc.providerName ? ` · ${doc.providerName}` : ""}
                      </p>
                      {doc.notes && (
                        <p className="text-[11px] text-[#727272] truncate">
                          {doc.notes}
                        </p>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteVaultDoc(doc.id)}
                      aria-label={isBn ? "মুছুন" : "Delete document"}
                      className="min-h-9 min-w-9 rounded-[10px] bg-white border border-[#EAEAEA] text-[#C62828] flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      {/* 6. Meals */}
      <div className="bg-white rounded-[24px] border border-[#EAEAEA] p-5 space-y-3 shadow-[0_4px_16px_rgba(25,25,25,0.03)]">
        <h3 className="font-bold text-base text-[#191919] flex items-center gap-2">
          <Utensils className="h-4 w-4 text-[#FF5900]" />
          <span>{dict.caregiver.mealsCard}</span>
        </h3>
        {!activeSummary.grant.shareMeals || activeSummary.meals === null ? (
          <p className="kivo-stipple rounded-[16px] p-3.5 text-xs sm:text-sm text-[#626262] flex items-center gap-2 border border-[#EAEAEA]">
            <Lock className="h-4 w-4 shrink-0" />
            <span>
              {isBn
                ? `${p.displayName} খাবারের তথ্য শেয়ার করেননি।`
                : `Meals sharing is paused by ${p.displayName}.`}
            </span>
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {(["breakfast", "lunch", "dinner", "snack"] as const).map(
              (slot) => {
                const latestForSlot = activeSummary.meals?.find(
                  (m) => m.mealSlot === slot
                );
                return (
                  <div
                    key={slot}
                    className="kivo-stipple rounded-[18px] border border-[#EAEAEA] p-3.5 flex items-start justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold uppercase tracking-wider text-[#626262]">
                        {dict.guardian.mealSlots[slot]}
                      </p>
                      {latestForSlot ? (
                        <>
                          <p className="font-bold text-sm text-[#191919] mt-0.5">
                            {dict.guardian.mealAdequacy[latestForSlot.adequacy]}
                          </p>
                          {latestForSlot.foodNote && (
                            <p className="text-xs text-[#626262] truncate">
                              {latestForSlot.foodNote}
                            </p>
                          )}
                        </>
                      ) : (
                        <p className="text-xs text-[#626262] mt-0.5">
                          {dict.guardian.mealAdequacy.unlogged}
                        </p>
                      )}
                    </div>
                    {latestForSlot && (
                      <button
                        type="button"
                        onClick={() =>
                          onInspect({
                            kind: "meal",
                            parentName: p.displayName,
                            tz: p.timezone,
                            meal: latestForSlot,
                          })
                        }
                        className="text-xs font-bold text-[#C84400] shrink-0 cursor-pointer"
                      >
                        {formatTimeInTimezone(
                          latestForSlot.loggedAtUtc,
                          p.timezone,
                          lang
                        )}
                      </button>
                    )}
                  </div>
                );
              }
            )}
          </div>
        )}
      </div>

      {/* 7. 7-Day Parent-Local Date History */}
      <div className="bg-white rounded-[24px] border border-[#EAEAEA] p-5 space-y-3 overflow-x-auto shadow-[0_4px_16px_rgba(25,25,25,0.03)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-bold text-base text-[#191919] flex items-center gap-2">
            <Activity className="h-4 w-4 text-[#FF5900]" />
            <span>{dict.caregiver.sevenDayTitle}</span>
          </h3>
          <span className="text-xs text-[#626262]">
            {isBn
              ? `তারিখ: ${p.timezone}`
              : `Grouped by parent-local date (${p.timezone})`}
          </span>
        </div>

        <table className="w-full text-left border-collapse text-xs sm:text-sm">
          <caption className="sr-only">
            {p.displayName} 7-day honest activity summary
          </caption>
          <thead>
            <tr className="border-b border-[#EAEAEA] text-[#626262]">
              <th className="py-2 pr-3 font-bold">
                {isBn ? "তারিখ" : "Day"}
              </th>
              <th className="py-2 pr-3 font-bold">
                {dict.consent.medicines}
              </th>
              <th className="py-2 pr-3 font-bold">{dict.consent.meals}</th>
              <th className="py-2 pr-3 font-bold">
                {dict.consent.check_ins}
              </th>
              <th className="py-2 font-bold">{dict.consent.games}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EAEAEA]">
            {activeSummary.sevenDaySummary.map((row) => (
              <tr key={row.localDate}>
                <td className="py-2 pr-3 font-semibold text-[#191919] whitespace-nowrap">
                  {row.localDate}
                </td>
                <td className="py-2 pr-3 text-[#626262]">
                  {row.medsConfirmed === null || row.medsScheduled === null
                    ? isBn
                      ? "শেয়ার নয়"
                      : "Not shared"
                    : row.medsScheduled === 0
                      ? "—"
                      : `${row.medsConfirmed}/${row.medsScheduled}`}
                </td>
                <td className="py-2 pr-3 text-[#626262]">
                  {row.mealStatusLabel === "not_shared"
                    ? isBn
                      ? "শেয়ার নয়"
                      : "Not shared"
                    : dict.guardian.mealAdequacy[row.mealStatusLabel]}
                </td>
                <td className="py-2 pr-3 text-[#626262]">
                  {row.checkInsCount === null
                    ? isBn
                      ? "শেয়ার নয়"
                      : "Not shared"
                    : row.checkInsCount}
                </td>
                <td className="py-2 text-[#626262]">
                  {row.gameMinutes === null
                    ? isBn
                      ? "শেয়ার নয়"
                      : "Not shared"
                    : `${row.gameMinutes}m`}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* MODAL: Add Appointment */}
      <Modal
        open={apptOpen}
        onClose={() => setApptOpen(false)}
        title={isBn ? "নতুন ডাক্তার অ্যাপয়েন্টমেন্ট" : "Schedule Doctor Appointment"}
      >
        <form
          onSubmit={(e) => void handleCreateAppointment(e)}
          className="space-y-3"
        >
          <input
            required
            value={apptTitle}
            onChange={(e) => setApptTitle(e.target.value)}
            placeholder={
              isBn
                ? "যেমন: হৃদরোগ ফলো-আপ সাক্ষাৎ *"
                : "e.g. Cardiology follow-up visit *"
            }
            className="w-full min-h-11 rounded-[12px] bg-[#F6F6F6] border border-[#EAEAEA] px-3 text-sm"
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              value={apptClinician}
              onChange={(e) => setApptClinician(e.target.value)}
              placeholder={isBn ? "ডাক্তারের নাম" : "Clinician name"}
              className="w-full min-h-11 rounded-[12px] bg-[#F6F6F6] border border-[#EAEAEA] px-3 text-sm"
            />
            <input
              value={apptClinic}
              onChange={(e) => setApptClinic(e.target.value)}
              placeholder={isBn ? "হাসপাতাল / চেম্বার" : "Clinic / Hospital"}
              className="w-full min-h-11 rounded-[12px] bg-[#F6F6F6] border border-[#EAEAEA] px-3 text-sm"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="datetime-local"
              required
              value={apptDateTime}
              onChange={(e) => setApptDateTime(e.target.value)}
              className="w-full min-h-11 rounded-[12px] bg-[#F6F6F6] border border-[#EAEAEA] px-3 text-sm"
            />
            <input
              value={apptPhone}
              onChange={(e) => setApptPhone(e.target.value)}
              placeholder={isBn ? "চেম্বারের ফোন" : "Clinic phone"}
              className="w-full min-h-11 rounded-[12px] bg-[#F6F6F6] border border-[#EAEAEA] px-3 text-sm"
            />
          </div>
          <textarea
            rows={2}
            value={apptNotes}
            onChange={(e) => setApptNotes(e.target.value)}
            placeholder={isBn ? "নোট (ঐচ্ছিক)" : "Visit notes (optional)"}
            className="w-full rounded-[12px] bg-[#F6F6F6] border border-[#EAEAEA] p-3 text-sm"
          />
          <textarea
            rows={2}
            value={apptQuestions}
            onChange={(e) => setApptQuestions(e.target.value)}
            placeholder={
              isBn
                ? "ডাক্তারকে জিজ্ঞেস করার প্রশ্ন (প্রতি লাইনে একটি)"
                : "Questions for the doctor (one per line)"
            }
            className="w-full rounded-[12px] bg-[#F6F6F6] border border-[#EAEAEA] p-3 text-sm"
          />
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setApptOpen(false)}
              className="min-h-11 px-4 rounded-[12px] bg-[#F4F4F4] text-xs font-bold cursor-pointer"
            >
              {isBn ? "বাতিল" : "Cancel"}
            </button>
            <button
              type="submit"
              disabled={savingAppt}
              className="kivo-primary-cta min-h-11 px-5 rounded-[12px] text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {savingAppt
                ? isBn
                  ? "সংরক্ষণ হচ্ছে..."
                  : "Saving..."
                : isBn
                  ? "সংরক্ষণ ও সিঙ্ক করুন"
                  : "Save & sync task"}
            </button>
          </div>
        </form>
      </Modal>

      {/* MODAL: Upload to Private Health Vault */}
      <Modal
        open={vaultOpen}
        onClose={() => setVaultOpen(false)}
        title={isBn ? "স্বাস্থ্য ভল্টে নথি যোগ করুন" : "Upload to Private Health Vault"}
      >
        <form
          onSubmit={(e) => void handleUploadVaultDoc(e)}
          className="space-y-3"
        >
          {docError && (
            <div role="alert" className="rounded-[12px] bg-[#FDECEC] border border-[#F5C2C2] px-3 py-2 flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-[#9B1C1C]">{docError}</p>
              <button
                type="button"
                disabled={savingDoc}
                onClick={() => void handleUploadVaultDoc()}
                className="min-h-8 px-2.5 rounded-[8px] bg-white border border-[#F5C2C2] text-[11px] font-bold text-[#9B1C1C] shrink-0 cursor-pointer"
              >
                {isBn ? "আবার চেষ্টা" : "Retry"}
              </button>
            </div>
          )}
          <input
            required
            value={docTitle}
            onChange={(e) => setDocTitle(e.target.value)}
            placeholder={
              isBn ? "নথির শিরোনাম (যেমন: HbA1c রিপোর্ট) *" : "Document title (e.g. HbA1c Lab Report) *"
            }
            className="w-full min-h-11 rounded-[12px] bg-[#F6F6F6] border border-[#EAEAEA] px-3 text-sm"
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <select
              value={docCat}
              onChange={(e) =>
                setDocCat(e.target.value as VaultDocumentCategory)
              }
              className="w-full min-h-11 rounded-[12px] bg-[#F6F6F6] border border-[#EAEAEA] px-3 text-sm"
            >
              {VAULT_CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {isBn ? c.bn : c.en}
                </option>
              ))}
            </select>
            <input
              type="date"
              value={docDate}
              onChange={(e) => setDocDate(e.target.value)}
              className="w-full min-h-11 rounded-[12px] bg-[#F6F6F6] border border-[#EAEAEA] px-3 text-sm"
            />
          </div>
          <input
            value={docProvider}
            onChange={(e) => setDocProvider(e.target.value)}
            placeholder={isBn ? "ডাক্তার বা ডায়াগনস্টিক সেন্টার" : "Clinician or lab name"}
            className="w-full min-h-11 rounded-[12px] bg-[#F6F6F6] border border-[#EAEAEA] px-3 text-sm"
          />
          <textarea
            rows={2}
            value={docNotes}
            onChange={(e) => setDocNotes(e.target.value)}
            placeholder={isBn ? "সংক্ষিপ্ত নোট" : "Notes"}
            className="w-full rounded-[12px] bg-[#F6F6F6] border border-[#EAEAEA] p-3 text-sm"
          />
          <label className="block space-y-1 text-xs">
            <span className="font-bold text-[#191919]">
              {isBn
                ? "ফাইল বা ক্যামেরা ছবি (JPG, PNG, WEBP, PDF · সর্বোচ্চ ১০ এমবি)"
                : "Attach photo or PDF (JPG, PNG, WEBP, PDF · max 10 MB)"}
            </span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,application/pdf"
              onChange={handleVaultFilePick}
              className="block w-full text-xs"
            />
            {docFile && (
              <span className="block text-[11px] text-[#626262]">
                {docFile.name} ({Math.max(1, Math.round(docFile.size / 1024))} KB)
              </span>
            )}
          </label>
          {uploadProgress !== null && (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] font-bold text-[#C84400]">
                <span>{isBn ? "ব্যক্তিগত স্টোরেজে আপলোড হচ্ছে…" : "Uploading to private vault…"}</span>
                <span>{uploadProgress}%</span>
              </div>
              <div
                role="progressbar"
                aria-valuenow={uploadProgress}
                aria-valuemin={0}
                aria-valuemax={100}
                className="h-2 rounded-full bg-[#F4F4F4] overflow-hidden"
              >
                <div
                  className="h-full bg-[#FF5900] transition-all duration-150"
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                uploadXhrRef.current?.abort();
                setVaultOpen(false);
              }}
              className="min-h-11 px-4 rounded-[12px] bg-[#F4F4F4] text-xs font-bold cursor-pointer"
            >
              {isBn ? "বাতিল" : "Cancel"}
            </button>
            <button
              type="submit"
              disabled={savingDoc}
              className="kivo-primary-cta min-h-11 px-5 rounded-[12px] text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {savingDoc
                ? isBn
                  ? "আপলোড হচ্ছে..."
                  : "Uploading..."
                : isBn
                  ? "নিরাপদে সংরক্ষণ"
                  : "Save securely"}
            </button>
          </div>
        </form>
      </Modal>

      {/* MODAL: Document Preview */}
      <Modal
        open={Boolean(previewDoc)}
        onClose={() => setPreviewDoc(null)}
        title={previewDoc?.title || ""}
      >
        {previewDoc && (
          <div className="space-y-3 text-xs sm:text-sm">
            <p className="text-[#626262]">
              {previewDoc.category}
              {previewDoc.documentDate ? ` · ${previewDoc.documentDate}` : ""}
              {previewDoc.providerName ? ` · ${previewDoc.providerName}` : ""}
            </p>
            {previewDoc.notes && <p className="text-[#191919]">{previewDoc.notes}</p>}
            {previewDoc.hasFile && !previewFile && !previewFileError && (
              <p className="text-[#626262]" role="status">
                {isBn ? "ফাইল লোড হচ্ছে…" : "Loading file…"}
              </p>
            )}
            {previewFileError && (
              <p className="text-[#9B1C1C] font-bold" role="alert">
                {previewFileError}
              </p>
            )}
            {previewFile &&
              previewDoc.mimeType.startsWith("image/") && (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={previewFile}
                  alt={previewDoc.title}
                  className="max-h-72 w-full object-contain rounded-[14px] border border-[#EAEAEA]"
                />
              )}
            {previewFile && (
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={previewFile}
                  target="_blank"
                  rel="noreferrer"
                  download={previewDoc.title}
                  className="min-h-11 px-4 rounded-[12px] bg-[#F4F4F4] text-xs font-bold text-[#191919] inline-flex items-center gap-1.5"
                >
                  <FileDown className="h-4 w-4 text-[#FF5900]" />
                  <span>
                    {previewDoc.mimeType === "application/pdf"
                      ? isBn
                        ? "PDF খুলুন / ডাউনলোড"
                        : "Open / Download PDF"
                      : isBn
                        ? "ফাইল ডাউনলোড"
                        : "Download attachment"}
                  </span>
                </a>
                <button
                  type="button"
                  onClick={() => void openVaultPreview(previewDoc)}
                  className="min-h-11 px-3 rounded-[12px] bg-white border border-[#EAEAEA] text-xs font-bold text-[#626262] cursor-pointer"
                >
                  {isBn ? "নিরাপদ লিংক রিফ্রেশ" : "Refresh secure link"}
                </button>
              </div>
            )}
            {previewExpiresAt && (
              <p className="text-[11px] text-[#626262]">
                {isBn
                  ? "ব্যক্তিগত অস্থায়ী লিংক (৯০ সেকেন্ডের মধ্যে মেয়াদ শেষ হয়) — অনুমোদন বাতিল হলে অ্যাক্সেস সাথে সাথে বন্ধ হবে।"
                  : "Short-lived private link (expires in 90s) — access stops immediately if sharing is revoked."}
              </p>
            )}
          </div>
        )}
      </Modal>

      {/* MODAL: Prepare for Doctor Visit (Preview, Printable, Bengali PDF, Expiring Share) */}
      <Modal
        open={prepOpen}
        onClose={() => setPrepOpen(false)}
        title={
          isBn
            ? `${p.displayName}-এর ডাক্তার সাক্ষাতের প্রস্তুতি`
            : `Prepare for ${p.displayName}'s Doctor Visit`
        }
      >
        <div className="space-y-4 text-xs sm:text-sm">
          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="font-bold text-xs text-[#191919]">
                {isBn ? "শুরুর তারিখ" : "From date"}
              </span>
              <input
                type="date"
                value={prepFrom}
                onChange={(e) => setPrepFrom(e.target.value)}
                className="w-full min-h-10 rounded-[10px] bg-[#F6F6F6] border border-[#EAEAEA] px-2.5 text-xs"
              />
            </label>
            <label className="block space-y-1">
              <span className="font-bold text-xs text-[#191919]">
                {isBn ? "শেষ তারিখ" : "To date"}
              </span>
              <input
                type="date"
                value={prepTo}
                onChange={(e) => setPrepTo(e.target.value)}
                className="w-full min-h-10 rounded-[10px] bg-[#F6F6F6] border border-[#EAEAEA] px-2.5 text-xs"
              />
            </label>
          </div>

          <div className="space-y-1.5">
            <span className="font-bold text-xs text-[#191919] block">
              {isBn ? "কোন বিভাগ যুক্ত করবেন:" : "Sections to include:"}
            </span>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ["medicines", isBn ? "ওষুধ" : "Medicines"],
                  ["confirmations", isBn ? "ডোজ লগ" : "Confirmations"],
                  ["readings", isBn ? "সুগার রিডিং" : "Readings"],
                  ["allergies", isBn ? "অ্যালার্জি" : "Allergies"],
                  ["symptoms", isBn ? "উপসর্গ" : "Symptoms"],
                  ["prescriptions", isBn ? "প্রেসক্রিপশন" : "Prescriptions"],
                ] as const
              ).map(([secId, label]) => {
                const checked = prepSections.includes(secId);
                return (
                  <button
                    key={secId}
                    type="button"
                    onClick={() =>
                      setPrepSections((prev) =>
                        checked
                          ? prev.filter((x) => x !== secId)
                          : [...prev, secId]
                      )
                    }
                    className={`min-h-9 px-3 rounded-full border text-xs font-bold cursor-pointer ${
                      checked
                        ? "bg-[#FF5900] text-white border-[#FF5900]"
                        : "bg-[#F6F6F6] text-[#191919] border-[#EAEAEA]"
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          <textarea
            rows={2}
            value={prepQuestions}
            onChange={(e) => setPrepQuestions(e.target.value)}
            placeholder={
              isBn
                ? "ডাক্তারকে জিজ্ঞেস করার প্রশ্নাবলি..."
                : "Questions for the clinician (one per line)..."
            }
            className="w-full rounded-[12px] bg-[#F6F6F6] border border-[#EAEAEA] p-2.5 text-xs"
          />

          <textarea
            rows={2}
            value={prepNotes}
            onChange={(e) => setPrepNotes(e.target.value)}
            placeholder={
              isBn ? "সাক্ষাতের অতিরিক্ত নোট..." : "Additional clinician notes..."
            }
            className="w-full rounded-[12px] bg-[#F6F6F6] border border-[#EAEAEA] p-2.5 text-xs"
          />

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={prepBusy}
              onClick={() => void handleGeneratePreview()}
              className="min-h-11 px-4 rounded-[12px] bg-[#F4F4F4] hover:bg-[#EAEAEA] text-xs font-bold text-[#191919] cursor-pointer"
            >
              {isBn ? "প্রিভিউ দেখুন" : "Preview report"}
            </button>
            <button
              type="button"
              disabled={prepBusy}
              onClick={() => void handleDownloadPdf()}
              data-testid="download-doctor-pdf-btn"
              className="kivo-primary-cta min-h-11 px-4 rounded-[12px] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <FileDown className="h-4 w-4" />
              <span>{isBn ? "বাংলা PDF ডাউনলোড" : "Download PDF"}</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="min-h-11 px-3.5 rounded-[12px] bg-white border border-[#EAEAEA] text-xs font-bold text-[#191919] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="h-4 w-4 text-[#FF5900]" />
              <span>{isBn ? "প্রিন্ট" : "Print"}</span>
            </button>
          </div>

          {prepPreview && (
            <div className="rounded-[16px] bg-[#FFF7F1] border border-[#F3D9C4] p-3.5 space-y-1.5 text-xs">
              <p className="font-bold text-[#C84400]">
                {isBn ? "রিপোর্ট প্রিভিউ" : "Report Preview"} ·{" "}
                {prepPreview.guardianName} ({prepPreview.dateFrom} →{" "}
                {prepPreview.dateTo})
              </p>
              <p className="text-[#4D4D4D]">
                {isBn
                  ? `অন্তর্ভুক্ত বিভাগ: ${prepPreview.includedSections.join(", ") || "কোনোটিই নয়"}`
                  : `Included sections: ${prepPreview.includedSections.join(", ") || "none"}`}
              </p>
              {prepPreview.omittedCategories.length > 0 && (
                <p className="text-[#7A4F01]">
                  {isBn
                    ? `বাদ পড়েছে: ${prepPreview.omittedCategories.join(", ")}`
                    : `Omitted: ${prepPreview.omittedCategories.join(", ")}`}
                </p>
              )}
              <p className="text-[11px] text-[#626262]">
                {isBn
                  ? "সতর্কতা: কোনো রোগ নির্ণয় বা চিকিৎসা পরামর্শ দেওয়া হয়নি।"
                  : "Note: Compiles records with source labels only — no diagnoses or treatment advice."}
              </p>
            </div>
          )}

          {/* Expiring Parent-Authorized Share */}
          <div className="rounded-[16px] bg-[#F8F8F8] border border-[#EAEAEA] p-3.5 space-y-2.5 text-xs">
            <p className="font-bold text-[#191919] flex items-center gap-1.5">
              <Link2 className="h-4 w-4 text-[#FF5900]" />
              <span>
                {isBn
                  ? "মেয়াদযুক্ত ও বাতিলযোগ্য শেয়ার লিংক (৪৮ ঘণ্টা)"
                  : "Expiring, Revocable Share Link (48h)"}
              </span>
            </p>
            <p className="text-[11px] text-[#626262]">
              {isBn
                ? "অভিভাবকের স্পষ্ট অনুমোদনের পরেই লিংকটি খোলা যাবে। মনে রাখবেন, ডাউনলোড করা কপি ফিরিয়ে নেওয়া যায় না।"
                : "Requires explicit parent authorization before viewing. Note: copies already downloaded cannot be recalled."}
            </p>
            <div className="flex flex-wrap gap-2">
              <input
                value={shareRecipient}
                onChange={(e) => setShareRecipient(e.target.value)}
                placeholder={isBn ? "প্রাপকের নাম (যেমন: ডা. রহমান)" : "Recipient (e.g. Dr. Rahman)"}
                className="flex-1 min-h-10 rounded-[10px] bg-white border border-[#EAEAEA] px-2.5 text-xs"
              />
              <button
                type="button"
                disabled={prepBusy}
                onClick={() => void handleCreateExpiringShare()}
                className="min-h-10 px-3.5 rounded-[10px] bg-[#191919] text-white font-bold cursor-pointer"
              >
                {isBn ? "লিংক তৈরি করুন" : "Create share"}
              </button>
            </div>
            {lastShareLink && (
              <p className="text-[11px] font-mono bg-white border border-[#EAEAEA] rounded p-2 break-all">
                {lastShareLink}
              </p>
            )}
            {shares.length > 0 && (
              <div className="space-y-1.5 pt-2 border-t border-[#EAEAEA]">
                {shares.slice(0, 4).map((s) => (
                  <div
                    key={s.id}
                    className="flex items-center justify-between gap-2 text-[11px]"
                  >
                    <span>
                      <strong>{s.recipientLabel}</strong> ·{" "}
                      {s.revokedAtUtc
                        ? isBn
                          ? "বাতিল"
                          : "Revoked"
                        : s.parentAuthorized
                          ? isBn
                            ? "অনুমোদিত"
                            : "Authorized"
                          : isBn
                            ? "অভিভাবকের অনুমোদনের অপেক্ষায়"
                            : "Awaiting parent authorization"}
                    </span>
                    {!s.revokedAtUtc && (
                      <button
                        type="button"
                        onClick={() => void handleRevokeShare(s.id)}
                        className="text-[#C62828] font-bold hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                      >
                        <X className="h-3 w-3" />
                        <span>{isBn ? "বাতিল" : "Revoke"}</span>
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </Modal>
    </section>
  );
}
