"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Camera,
  Check,
  FileText,
  Flashlight,
  Loader2,
  Mic,
  PackageSearch,
  Plus,
  RotateCw,
  ScanEye,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
  Volume2,
  X,
} from "lucide-react";
import { speakWarmFemaleVoice, stopBanglaSpeech } from "@/lib/bangla-voice";
import type {
  MedicinesHubPayload,
  MedicineQuantityUnit,
  MedicineScheduleType,
  PackageScanComparisonResult,
  PageQualityReport,
  PrescriptionRecord,
} from "@/lib/domain/medicine-types";
import type { AppLanguage } from "@/lib/domain/types";
import {
  analyzeImageQuality,
  prepareUploadedFile,
  rotateImage90,
  type PreparedDocumentPage,
} from "./image-quality";
import { DimensionalOsudhChokhEye } from "./MedicinesArtwork";
import styles from "./MedicinesModule.module.css";
import { PrescriptionReviewPanel } from "./PrescriptionReviewPanel";

interface OsudhChokhWorkspaceProps {
  hub: MedicinesHubPayload;
  lang: AppLanguage;
  onScanPrescription: (input: {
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
  }) => Promise<{
    prescription: PrescriptionRecord;
    aiMessageEn?: string;
    aiMessageBn?: string;
  }>;
  onUpdatePrescription: (
    prescriptionId: string,
    patch: Record<string, unknown>
  ) => Promise<PrescriptionRecord>;
  onConfirmPrescription: (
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
  ) => Promise<unknown>;
  onScanPackage: (input: {
    imageDataUrl: string;
    compareScheduleId?: string | null;
  }) => Promise<
    PackageScanComparisonResult & {
      errorMessageEn?: string;
      errorMessageBn?: string;
    }
  >;
  onAskShongi: () => void;
  initialReviewPrescription?: PrescriptionRecord | null;
}

export function OsudhChokhWorkspace({
  hub,
  lang,
  onScanPrescription,
  onUpdatePrescription,
  onConfirmPrescription,
  onScanPackage,
  onAskShongi,
  initialReviewPrescription = null,
}: OsudhChokhWorkspaceProps) {
  const isBn = lang === "bn";
  const [mode, setMode] = useState<"prescription" | "package" | "text-entry">(
    "prescription"
  );
  const [cameraOpen, setCameraOpen] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  const [stagedPages, setStagedPages] = useState<PreparedDocumentPage[]>([]);
  const [consentAi, setConsentAi] = useState(true);
  const [shareWithFamily, setShareWithFamily] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Active review draft
  const [reviewRx, setReviewRx] = useState<PrescriptionRecord | null>(
    initialReviewPrescription
  );
  const [reviewNotice, setReviewNotice] = useState<string | null>(null);

  // Manual/structured Bangladeshi text entry
  const [manualText, setManualText] = useState("");
  const [manualDoctor, setManualDoctor] = useState("");
  const [manualHospital, setManualHospital] = useState("");

  // Package Match Mode state
  const [compareScheduleId, setCompareScheduleId] = useState<string>(
    hub.schedules[0]?.id ?? ""
  );
  const [pkgPreview, setPkgPreview] = useState<string | null>(null);
  const [pkgResult, setPkgResult] = useState<
    | (PackageScanComparisonResult & {
        errorMessageEn?: string;
        errorMessageBn?: string;
      })
    | null
  >(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pkgInputRef = useRef<HTMLInputElement | null>(null);

  function stopCamera() {
    streamRef.current?.getTracks().forEach((tr) => tr.stop());
    streamRef.current = null;
    setTorchOn(false);
    setTorchSupported(false);
    setCameraOpen(false);
  }

  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((tr) => tr.stop());
      stopBanglaSpeech();
    };
  }, []);

  async function openRearCamera() {
    setCameraError(null);
    setErrorMsg(null);
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      setCameraError(
        isBn
          ? "এই ব্রাউজারে ক্যামেরা পাওয়া যায়নি। নিচে থেকে ছবি বা পিডিএফ আপলোড করুন।"
          : "Camera is unavailable on this browser. Please upload a photo or PDF below."
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
      });
      streamRef.current = stream;
      const track = stream.getVideoTracks()[0];
      const caps = (track?.getCapabilities?.() as Record<string, unknown> | undefined) ?? {};
      setTorchSupported(Boolean(caps.torch));
      setCameraOpen(true);

      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
        }
      });
    } catch {
      setCameraError(
        isBn
          ? "ক্যামেরার অনুমতি দেওয়া হয়নি। আপনি গ্যালারি থেকে ছবি বা পিডিএফ আপলোড করতে পারেন।"
          : "Camera permission was denied. You can still upload a prescription photo or PDF from your device."
      );
    }
  }

  async function toggleTorch() {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    try {
      const next = !torchOn;
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      // torch unavailable on device
    }
  }

  async function handleCapturePhoto() {
    const video = videoRef.current;
    if (!video) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 960;
    canvas.getContext("2d")?.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.9);
    const qualityReport = await analyzeImageQuality(dataUrl);

    if (mode === "package") {
      stopCamera();
      setPkgPreview(dataUrl);
      await runPackageMatch(dataUrl);
      return;
    }

    setStagedPages((prev) => [
      ...prev.slice(0, 5),
      {
        originalDataUrl: dataUrl,
        processedDataUrl: null,
        mimeType: "image/jpeg",
        fileName: `camera-page-${prev.length + 1}.jpg`,
        width: canvas.width,
        height: canvas.height,
        qualityReport,
      },
    ]);
    stopCamera();
  }

  async function handleFilesSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;
    setErrorMsg(null);
    try {
      const prepared: PreparedDocumentPage[] = [];
      for (const f of files.slice(0, 6 - stagedPages.length)) {
        prepared.push(await prepareUploadedFile(f));
      }
      setStagedPages((prev) => [...prev, ...prepared].slice(0, 6));
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : isBn
            ? "ফাইলটি সমর্থিত নয়। JPG, PNG, WebP বা PDF বাছুন।"
            : "Unsupported file. Choose JPG, PNG, WebP, or PDF."
      );
    } finally {
      e.target.value = "";
    }
  }

  async function handleRotatePage(idx: number) {
    const target = stagedPages[idx];
    if (!target || target.mimeType === "application/pdf") return;
    const rotated = await rotateImage90(
      target.processedDataUrl || target.originalDataUrl
    );
    const qualityReport = await analyzeImageQuality(rotated.dataUrl);
    setStagedPages((prev) =>
      prev.map((p, i) =>
        i === idx
          ? {
              ...p,
              // Always keep originalDataUrl untouched; save rotated preview as processedDataUrl
              processedDataUrl: rotated.dataUrl,
              width: rotated.width,
              height: rotated.height,
              qualityReport,
            }
          : p
      )
    );
  }

  async function handleProcessStagedPrescription() {
    if (stagedPages.length === 0 || processing) return;
    setProcessing(true);
    setErrorMsg(null);
    setReviewNotice(null);
    try {
      const res = await onScanPrescription({
        pages: stagedPages.map((p) => ({
          dataUrl: p.originalDataUrl,
          processedDataUrl: p.processedDataUrl,
          mimeType: p.mimeType,
          fileName: p.fileName,
          width: p.width,
          height: p.height,
          qualityReport: p.qualityReport,
        })),
        sharedWithFamily: shareWithFamily,
        consentToAiProcessing: consentAi,
      });
      setReviewRx(res.prescription);
      setReviewNotice(
        isBn ? res.aiMessageBn ?? null : res.aiMessageEn ?? null
      );
      setStagedPages([]);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : isBn
            ? "প্রেসক্রিপশন প্রক্রিয়াকরণ ব্যর্থ হয়েছে।"
            : "Could not process prescription."
      );
    } finally {
      setProcessing(false);
    }
  }

  async function handleParseManualText(e: React.FormEvent) {
    e.preventDefault();
    if (!manualText.trim() || processing) return;
    setProcessing(true);
    setErrorMsg(null);
    try {
      const res = await onScanPrescription({
        manualRawText: manualText,
        doctorName: manualDoctor.trim() || null,
        hospitalName: manualHospital.trim() || null,
        sharedWithFamily: shareWithFamily,
        consentToAiProcessing: false,
      });
      setReviewRx(res.prescription);
      setReviewNotice(null);
      setManualText("");
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Could not parse prescription text."
      );
    } finally {
      setProcessing(false);
    }
  }

  async function runPackageMatch(dataUrl: string) {
    setProcessing(true);
    setErrorMsg(null);
    setPkgResult(null);
    try {
      const res = await onScanPackage({
        imageDataUrl: dataUrl,
        compareScheduleId: compareScheduleId || null,
      });
      setPkgResult(res);
      if (res.aiStatus === "extracted") {
        speakWarmFemaleVoice(isBn ? res.spokenSummaryBn : res.spokenSummaryEn, {
          lang,
        });
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Could not scan medicine package."
      );
    } finally {
      setProcessing(false);
    }
  }

  async function handlePackageFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const prepared = await prepareUploadedFile(file);
      if (prepared.mimeType === "application/pdf") {
        setErrorMsg(
          isBn
            ? "ওষুধের প্যাকেট মিলিয়ে দেখতে একটি ছবি (JPG/PNG/WebP) আপলোড করুন।"
            : "Please upload an image photo (JPG/PNG/WebP) of the medicine strip or box."
        );
        return;
      }
      setPkgPreview(prepared.originalDataUrl);
      await runPackageMatch(prepared.originalDataUrl);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not read photo.");
    } finally {
      e.target.value = "";
    }
  }

  return (
    <div className="space-y-5" data-testid="osudh-chokh-workspace">
      {/* Signature Osudh Chokh Scanner Hero */}
      <section className={`${styles.scannerHero} ${styles.enterUp} p-5 sm:p-7`}>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
          <div className="lg:col-span-7 space-y-3">
            <p className="inline-flex items-center gap-2 text-xs font-extrabold uppercase tracking-[0.16em] text-[#C84400]">
              <span className="h-2 w-2 rounded-full bg-[#FF5900]" />
              <span>{isBn ? "ওষুধ চোখ · এআই স্ক্যানার" : "OSUDH CHOKH · AI SCANNER"}</span>
            </p>
            <h2 className="text-[clamp(1.65rem,5vw,2.4rem)] font-normal tracking-[-0.035em] text-[#191919] leading-[1.12]">
              {isBn
                ? "আপনার প্রেসক্রিপশন সহজে বুঝুন।"
                : "Understand your prescription."}
            </h2>
            <p className="text-sm sm:text-base text-[#5A3A24] max-w-xl">
              {isBn
                ? "প্রেসক্রিপশন স্ক্যান করে ওষুধ, পরীক্ষা ও ফলো-আপ আলাদা করুন — আপনার নিশ্চিতকরণের পরই রিমাইন্ডার তৈরি হবে।"
                : "Scan your prescription to prepare a medicine schedule. Everything is reviewed and confirmed by you before any reminder activates."}
            </p>

            {/* 4 Main Scanner Actions */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                data-testid="osudh-scan-rx-btn"
                onClick={() => {
                  setMode("prescription");
                  void openRearCamera();
                }}
                className="kivo-primary-cta sm:col-span-2 min-h-14 px-5 rounded-[16px] text-base font-extrabold inline-flex items-center justify-center gap-2.5 cursor-pointer"
              >
                <Camera className="h-5 w-5" />
                <span>{isBn ? "প্রেসক্রিপশন স্ক্যান করুন" : "Scan Prescription"}</span>
              </button>

              <button
                type="button"
                data-testid="osudh-upload-btn"
                onClick={() => {
                  setMode("prescription");
                  fileInputRef.current?.click();
                }}
                className="min-h-12 px-4 rounded-[14px] bg-white/95 hover:bg-white border border-[#F0D3BA] text-sm font-bold text-[#191919] inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Upload className="h-4 w-4 text-[#FF5900]" />
                <span>
                  {isBn ? "ছবি বা পিডিএফ আপলোড" : "Upload Image or PDF"}
                </span>
              </button>

              <button
                type="button"
                data-testid="osudh-scan-pkg-btn"
                onClick={() => {
                  stopCamera();
                  setMode("package");
                }}
                className={`min-h-12 px-4 rounded-[14px] border text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer ${
                  mode === "package"
                    ? "bg-[#191919] border-[#191919] text-white"
                    : "bg-white/95 border-[#F0D3BA] text-[#191919]"
                }`}
              >
                <PackageSearch className="h-4 w-4 text-[#FF8A42]" />
                <span>{isBn ? "ওষুধের প্যাকেট মিলান" : "Scan Medicine Package"}</span>
              </button>

              <button
                type="button"
                data-testid="osudh-text-entry-btn"
                onClick={() => {
                  stopCamera();
                  setMode("text-entry");
                }}
                className={`min-h-12 px-4 rounded-[14px] border text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer ${
                  mode === "text-entry"
                    ? "bg-[#191919] border-[#191919] text-white"
                    : "bg-white/85 border-[#F0D3BA] text-[#191919]"
                }`}
              >
                <FileText className="h-4 w-4 text-[#FF5900]" />
                <span>
                  {isBn ? "প্রেসক্রিপশন লিখে যাচাই করুন" : "Enter Rx Text / Manual"}
                </span>
              </button>

              <button
                type="button"
                onClick={onAskShongi}
                className="min-h-12 px-4 rounded-[14px] bg-white/85 border border-[#F0D3BA] text-sm font-bold text-[#C84400] inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Mic className="h-4 w-4" />
                <span>{isBn ? "সঙ্গীকে জিজ্ঞাসা করুন" : "Ask Shongi"}</span>
              </button>
            </div>
          </div>

          <div className="lg:col-span-5 flex items-center justify-center">
            <DimensionalOsudhChokhEye className="w-52 h-40 sm:w-60 sm:h-44" />
          </div>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="image/jpeg,image/png,image/webp,application/pdf"
          data-testid="rx-file-upload-input"
          onChange={(e) => void handleFilesSelected(e)}
          className="hidden"
        />
        <input
          ref={pkgInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          data-testid="pkg-file-upload-input"
          onChange={(e) => void handlePackageFile(e)}
          className="hidden"
        />
      </section>

      {/* Honest AI Configuration Indicator */}
      {!hub.aiConfigured && (
        <div
          role="status"
          className="rounded-[20px] bg-[#FFF8F2] border border-[#F3D8C0] px-4 py-3 text-xs sm:text-sm text-[#6B3A14] flex items-start gap-2.5"
        >
          <AlertCircle className="h-4 w-4 text-[#FF5900] shrink-0 mt-0.5" />
          <span>
            {isBn
              ? "সার্ভারে GEMINI_API_KEY যুক্ত থাকলে ছবি/পিডিএফ থেকে স্বয়ংক্রিয় এআই রিডিং চালু হয়। এখনই আপনি ছবি আপলোড করে সংরক্ষণ করতে এবং ‘প্রেসক্রিপশন লিখে যাচাই করুন’ দিয়ে সম্পূর্ণ বাংলা/ইংরেজি পার্সার ও সময়সূচী ব্যবহার করতে পারবেন।"
              : "Multimodal AI photo/PDF recognition activates automatically when GEMINI_API_KEY is configured on the server. Meanwhile, private vault upload, Bangladeshi text parsing, manual review, and deterministic scheduling all work immediately."}
          </span>
        </div>
      )}

      {cameraError && (
        <div
          role="alert"
          className="rounded-[18px] bg-[#FFF6E5] border border-[#F0D399] px-4 py-3 text-xs sm:text-sm font-semibold text-[#6E4500]"
        >
          {cameraError}
        </div>
      )}

      {/* Live Camera Viewfinder with Animated Orange Corners, Scanning Line & Flashlight */}
      {cameraOpen && (
        <section className="relative rounded-[26px] overflow-hidden bg-[#141414] border-2 border-[#FF8A42]/50 shadow-xl">
          <div className="relative aspect-[3/4] sm:aspect-[4/3] max-h-[70dvh] w-full flex items-center justify-center">
            <video
              ref={videoRef}
              playsInline
              muted
              className="w-full h-full object-cover"
            />
            {/* Orange Document Detection Corners */}
            <div className="pointer-events-none absolute inset-5 sm:inset-8">
              <span className="absolute top-0 left-0 h-8 w-8 border-t-4 border-l-4 border-[#FF8A42] rounded-tl-xl" />
              <span className="absolute top-0 right-0 h-8 w-8 border-t-4 border-r-4 border-[#FF8A42] rounded-tr-xl" />
              <span className="absolute bottom-0 left-0 h-8 w-8 border-b-4 border-l-4 border-[#FF8A42] rounded-bl-xl" />
              <span className="absolute bottom-0 right-0 h-8 w-8 border-b-4 border-r-4 border-[#FF8A42] rounded-br-xl" />
            </div>
            <div className={styles.cameraScanLine} aria-hidden="true" />

            {/* Top controls */}
            <div className="absolute top-3 inset-x-3 flex items-center justify-between gap-2">
              <span className="px-3 py-1.5 rounded-full bg-black/60 text-white text-xs font-semibold backdrop-blur-xs">
                {mode === "package"
                  ? isBn
                    ? "ওষুধের পাতা বা বক্স ফ্রেমে আনুন"
                    : "Align medicine strip or box"
                  : isBn
                    ? "সম্পূর্ণ প্রেসক্রিপশন ফ্রেমে রাখুন"
                    : "Keep complete prescription inside corners"}
              </span>

              <div className="flex items-center gap-2">
                {torchSupported && (
                  <button
                    type="button"
                    onClick={() => void toggleTorch()}
                    aria-label="Toggle flashlight"
                    className={`h-11 w-11 rounded-full flex items-center justify-center cursor-pointer ${
                      torchOn ? "bg-[#FF5900] text-white" : "bg-white/90 text-[#191919]"
                    }`}
                  >
                    <Flashlight className="h-5 w-5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={stopCamera}
                  aria-label="Close camera"
                  className="h-11 w-11 rounded-full bg-white text-[#191919] flex items-center justify-center shadow cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            {/* One-hand bottom shutter bar */}
            <div className="absolute bottom-4 inset-x-4 flex justify-center">
              <button
                type="button"
                onClick={() => void handleCapturePhoto()}
                className="min-h-14 px-7 rounded-full bg-[#FF5900] hover:bg-[#E04D00] text-white font-extrabold text-sm sm:text-base shadow-xl ring-4 ring-white/85 inline-flex items-center gap-2 cursor-pointer"
              >
                <Camera className="h-5 w-5" />
                <span>{isBn ? "ছবি তুলুন" : "Capture Photo"}</span>
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Staged Multi-Page Prescription Queue + Quality Warnings */}
      {mode === "prescription" && stagedPages.length > 0 && (
        <section className="bg-white rounded-[24px] border border-[#EAEAEA] p-4 sm:p-6 space-y-4 shadow-[0_6px_22px_rgba(25,25,25,0.04)]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-lg font-bold text-[#191919]">
              {isBn
                ? `প্রস্তুত পৃষ্ঠা (${stagedPages.length}/৬)`
                : `Staged prescription pages (${stagedPages.length}/6)`}
            </h3>
            {stagedPages.length < 6 && (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="min-h-10 px-3.5 rounded-full bg-[#FFF3E8] text-xs font-bold text-[#C84400] inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{isBn ? "আরেকটি পৃষ্ঠা যোগ করুন" : "Add another page"}</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {stagedPages.map((p, idx) => (
              <div
                key={`${p.fileName}-${idx}`}
                className="rounded-[18px] border border-[#EAEAEA] bg-[#FAFAFA] p-3 space-y-2"
              >
                <div className="aspect-[4/3] rounded-[12px] overflow-hidden bg-[#1D1B1A] flex items-center justify-center">
                  {p.mimeType === "application/pdf" ? (
                    <div className="text-center text-white p-3">
                      <FileText className="h-8 w-8 mx-auto text-[#FFBB82]" />
                      <p className="text-xs mt-1 truncate max-w-[160px]">{p.fileName}</p>
                    </div>
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={p.processedDataUrl || p.originalDataUrl}
                      alt={`Page ${idx + 1}`}
                      className="w-full h-full object-cover"
                    />
                  )}
                </div>

                {p.qualityReport && p.qualityReport.warnings.length > 0 ? (
                  <div className="space-y-1">
                    {p.qualityReport.warnings.map((w) => (
                      <p
                        key={w.code}
                        className="text-[11px] font-semibold text-[#8A4A00] flex items-start gap-1"
                      >
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-[#FF8A42]" />
                        <span>{isBn ? w.bn : w.en}</span>
                      </p>
                    ))}
                  </div>
                ) : (
                  <p className="text-[11px] font-semibold text-[#116638] inline-flex items-center gap-1">
                    <Check className="h-3.5 w-3.5" />
                    <span>{isBn ? "ছবির মান ভালো আছে" : "Image quality looks clear"}</span>
                  </p>
                )}

                <div className="flex items-center justify-between gap-2 pt-1">
                  {p.mimeType !== "application/pdf" && (
                    <button
                      type="button"
                      onClick={() => void handleRotatePage(idx)}
                      className="min-h-9 px-2.5 rounded-[10px] bg-white border border-[#EAEAEA] text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCw className="h-3.5 w-3.5" />
                      <span>{isBn ? "ঘোরান" : "Rotate"}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      setStagedPages((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="min-h-9 px-2.5 rounded-[10px] bg-white border border-[#EAEAEA] text-xs font-bold text-[#C62828] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>{isBn ? "বাদ দিন" : "Retake"}</span>
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="space-y-2 text-xs text-[#555555]">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={consentAi}
                onChange={(e) => setConsentAi(e.target.checked)}
                className="h-4 w-4 accent-[#FF5900]"
              />
              <span>
                {isBn
                  ? "প্রেসক্রিপশন থেকে ওষুধ আলাদা করতে এআই বিশ্লেষণে সম্মতি দিচ্ছি (চূড়ান্ত যাচাই আপনিই করবেন)।"
                  : "I consent to server-side AI extraction to draft medicines for my review."}
              </span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={shareWithFamily}
                onChange={(e) => setShareWithFamily(e.target.checked)}
                className="h-4 w-4 accent-[#FF5900]"
              />
              <span>
                {isBn
                  ? "অনুমোদিত পরিবারের সদস্যদের সাথে এই প্রেসক্রিপশন শেয়ার করুন।"
                  : "Share this prescription with approved family caregivers."}
              </span>
            </label>
          </div>

          <button
            type="button"
            data-testid="process-prescription-btn"
            disabled={processing}
            onClick={() => void handleProcessStagedPrescription()}
            className="kivo-primary-cta w-full min-h-13 rounded-[16px] text-base font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          >
            {processing ? (
              <>
                <Loader2 className="h-5 w-5 animate-spin" />
                <span>
                  {isBn
                    ? "প্রেসক্রিপশন পড়া ও যাচাইয়ের জন্য প্রস্তুত করা হচ্ছে..."
                    : "Reading prescription & preparing review..."}
                </span>
              </>
            ) : (
              <>
                <ScanEye className="h-5 w-5" />
                <span>
                  {isBn
                    ? "প্রেসক্রিপশন বিশ্লেষণ ও যাচাই করুন"
                    : "Analyze & Review Prescription"}
                </span>
              </>
            )}
          </button>
        </section>
      )}

      {/* Structured Bangladeshi Rx Text / Manual Entry Mode */}
      {mode === "text-entry" && (
        <section className="bg-white rounded-[24px] border border-[#EAEAEA] p-4 sm:p-6 space-y-4 shadow-[0_6px_22px_rgba(25,25,25,0.04)]">
          <div>
            <h3 className="text-lg font-bold text-[#191919]">
              {isBn
                ? "বাংলা বা ইংরেজিতে প্রেসক্রিপশনের লেখা দিন"
                : "Enter or paste Bangladeshi prescription text"}
            </h3>
            <p className="text-xs sm:text-sm text-[#666666]">
              {isBn
                ? "বাংলা সংখ্যা (১+০+১), সময়কাল (৭ দিন, ১ মাস, চলবে, প্রয়োজনে), খাবারের নিয়ম এবং পরীক্ষা-নিরীক্ষা স্বয়ংক্রিয়ভাবে আলাদা করে যাচাইয়ের জন্য দেখাবে।"
                : "Supports 1+0+1 / ১+০+১, Bengali numerals, days/weeks/calendar months, ongoing/as-needed, food instructions, tests, and follow-ups."}
            </p>
          </div>

          <form onSubmit={(e) => void handleParseManualText(e)} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                value={manualDoctor}
                onChange={(e) => setManualDoctor(e.target.value)}
                placeholder={isBn ? "ডাক্তারের নাম (ঐচ্ছিক)" : "Doctor name (optional)"}
                className="min-h-11 rounded-[14px] bg-[#F7F7F7] border border-[#EAEAEA] px-3.5 text-sm"
              />
              <input
                value={manualHospital}
                onChange={(e) => setManualHospital(e.target.value)}
                placeholder={isBn ? "হাসপাতাল / ক্লিনিক (ঐচ্ছিক)" : "Hospital / Clinic (optional)"}
                className="min-h-11 rounded-[14px] bg-[#F7F7F7] border border-[#EAEAEA] px-3.5 text-sm"
              />
            </div>

            <textarea
              rows={6}
              required
              data-testid="manual-rx-textarea"
              value={manualText}
              onChange={(e) => setManualText(e.target.value)}
              placeholder={
                isBn
                  ? "উদাহরণ:\nTab. Napa Extra 500mg — ১+০+১ — খাবার পরে — ৫ দিন\nCap. Sergel 20mg — ১+০+০ — খালি পেটে — ১ মাস\nCBC\nFollow-up after 7 days"
                  : "Example:\nTab. Napa Extra 500mg — 1+0+1 — After food — 5 days\nCap. Sergel 20mg — ১+০+০ — খালি পেটে — ১ মাস\nCBC\nFollow-up after 7 days"
              }
              className="w-full rounded-[16px] bg-[#F7F7F7] border border-[#EAEAEA] p-3.5 text-sm text-[#191919] leading-relaxed"
            />

            <button
              type="submit"
              data-testid="parse-manual-rx-btn"
              disabled={processing}
              className="kivo-primary-cta min-h-12 px-6 rounded-[14px] text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
            >
              <ScanEye className="h-4 w-4" />
              <span>
                {isBn ? "ওষুধ আলাদা করে যাচাই করুন" : "Parse & Review Prescription"}
              </span>
            </button>
          </form>
        </section>
      )}

      {/* Mode 2: Scan Medicine Package — Medicine Match */}
      {mode === "package" && (
        <section
          data-testid="package-match-section"
          className="bg-white rounded-[24px] border border-[#EAEAEA] p-4 sm:p-6 space-y-4 shadow-[0_6px_22px_rgba(25,25,25,0.04)]"
        >
          <div className="space-y-1">
            <h3 className="text-lg sm:text-xl font-bold text-[#191919]">
              {isBn
                ? "ওষুধের প্যাকেট মিলিয়ে দেখুন (Medicine Match)"
                : "Scan Medicine Package — Medicine Match"}
            </h3>
            <p className="text-xs sm:text-sm text-[#666666]">
              {isBn
                ? "ব্লিস্টার স্ট্রিপ, বক্স বা বোতলের ছবি তুলে আপনার নিশ্চিত ওষুধের নাম, মাত্রা ও মেয়াদের সাথে মিলিয়ে দেখুন।"
                : "Photograph a blister strip, box, or bottle to compare printed name, strength, form, and expiry date against your confirmed medicine."}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
            <label className="sm:col-span-6 space-y-1 text-xs font-bold text-[#191919]">
              <span>
                {isBn
                  ? "কোন নিশ্চিত ওষুধের সাথে মেলাবেন?"
                  : "Compare against confirmed medicine"}
              </span>
              <select
                value={compareScheduleId}
                onChange={(e) => setCompareScheduleId(e.target.value)}
                className="w-full min-h-12 rounded-[14px] bg-[#F7F7F7] border border-[#EAEAEA] px-3 text-sm font-semibold"
              >
                <option value="">
                  {isBn ? "শুধুমাত্র প্যাকেট পড়ুন" : "Read package without comparing"}
                </option>
                {hub.schedules.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label} {s.strengthValue ? `(${s.strengthValue}${s.strengthUnit ?? ""})` : ""}
                  </option>
                ))}
              </select>
            </label>

            <button
              type="button"
              onClick={() => void openRearCamera()}
              className="sm:col-span-3 kivo-primary-cta min-h-12 px-4 rounded-[14px] text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Camera className="h-4 w-4" />
              <span>{isBn ? "ক্যামেরা" : "Camera"}</span>
            </button>

            <button
              type="button"
              onClick={() => pkgInputRef.current?.click()}
              className="sm:col-span-3 min-h-12 px-4 rounded-[14px] bg-[#F4F4F4] hover:bg-[#EAEAEA] text-sm font-bold text-[#191919] inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Upload className="h-4 w-4 text-[#FF5900]" />
              <span>{isBn ? "ছবি আপলোড" : "Upload photo"}</span>
            </button>
          </div>

          {processing && (
            <div className="rounded-[18px] bg-[#FFF8F2] border border-[#F3D8C0] p-4 flex items-center gap-3 text-sm font-semibold text-[#191919]">
              <Loader2 className="h-5 w-5 animate-spin text-[#FF5900]" />
              <span>
                {isBn
                  ? "ওষুধের প্যাকেটের লেখা পরীক্ষা করা হচ্ছে..."
                  : "Reading printed packaging information..."}
              </span>
            </div>
          )}

          {pkgResult && !processing && (
            <div className="space-y-3 pt-2 border-t border-[#EFEFEF]">
              <div
                className={`rounded-[18px] border p-4 flex flex-wrap items-start justify-between gap-3 ${
                  pkgResult.overallStatus === "difference_detected"
                    ? "bg-[#FFF1F0] border-[#F3B5B0] text-[#8E1C1C]"
                    : pkgResult.overallStatus === "matches_visible"
                      ? "bg-[#EDF9F1] border-[#BFE6CE] text-[#116638]"
                      : "bg-[#FFF8F0] border-[#F3D3B8] text-[#7D4B00]"
                }`}
              >
                <div className="flex items-start gap-2.5">
                  {pkgResult.overallStatus === "difference_detected" ? (
                    <ShieldAlert className="h-5 w-5 shrink-0 mt-0.5" />
                  ) : pkgResult.overallStatus === "matches_visible" ? (
                    <ShieldCheck className="h-5 w-5 shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" />
                  )}
                  <div className="space-y-1">
                    <p className="font-bold text-sm sm:text-base">
                      {pkgResult.overallStatus === "matches_visible"
                        ? isBn
                          ? "দৃশ্যমান প্রেসক্রিপশন তথ্যের সাথে মিলেছে"
                          : "Matches visible prescription information"
                        : pkgResult.overallStatus === "difference_detected"
                          ? isBn
                            ? "পার্থক্য শনাক্ত হয়েছে — ফার্মাসিস্টের সাথে যাচাই করুন"
                            : "Difference detected — verify with pharmacist"
                          : pkgResult.overallStatus === "expiry_review_required"
                            ? isBn
                              ? "মেয়াদের তথ্য যাচাই করা প্রয়োজন"
                              : "Expiry information requires review"
                            : isBn
                              ? "সম্পূর্ণ যাচাই করা সম্ভব হয়নি"
                              : "Unable to verify"}
                    </p>
                    <p className="text-xs">
                      {isBn
                        ? pkgResult.errorMessageBn || pkgResult.spokenSummaryBn
                        : pkgResult.errorMessageEn || pkgResult.spokenSummaryEn}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    speakWarmFemaleVoice(
                      isBn ? pkgResult.spokenSummaryBn : pkgResult.spokenSummaryEn,
                      { lang }
                    )
                  }
                  className="min-h-10 px-3.5 rounded-full bg-white text-[#191919] border border-[#EAEAEA] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Volume2 className="h-3.5 w-3.5 text-[#FF5900]" />
                  <span>{isBn ? "শুনুন" : "Listen"}</span>
                </button>
              </div>

              {pkgPreview && (
                <div className="w-24 h-24 rounded-[14px] overflow-hidden border border-[#EAEAEA]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={pkgPreview}
                    alt="Scanned package"
                    className="w-full h-full object-cover"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {pkgResult.fields.map((f) => (
                  <div
                    key={f.field}
                    className="rounded-[14px] bg-[#FAFAFA] border border-[#EAEAEA] p-3 flex items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <p className="font-bold text-[#191919]">
                        {isBn ? f.labelBn : f.labelEn}
                      </p>
                      <p className="text-[#555555] mt-0.5">
                        {f.scannedValue || (isBn ? "পড়া যায়নি" : "Unreadable")}
                      </p>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-0.5 font-bold ${
                        f.status === "matches"
                          ? "bg-[#EDF9F1] text-[#116638]"
                          : f.status === "difference"
                            ? "bg-[#FFF1F0] text-[#B71C1C]"
                            : f.status === "requires_review"
                              ? "bg-[#FFF6E5] text-[#7D4B00]"
                              : "bg-[#F0F0F0] text-[#666666]"
                      }`}
                    >
                      {f.status === "matches"
                        ? isBn
                          ? "মিলেছে"
                          : "Matches"
                        : f.status === "difference"
                          ? isBn
                            ? "অমিল"
                            : "Differs"
                          : f.status === "requires_review"
                            ? isBn
                              ? "যাচাই"
                              : "Review"
                            : f.status === "info"
                              ? isBn
                                ? "তথ্য"
                                : "Read"
                              : isBn
                                ? "অস্পষ্ট"
                                : "Unreadable"}
                    </span>
                  </div>
                ))}
              </div>

              <p className="text-xs text-[#666666] bg-[#FAFAFA] rounded-[12px] p-3 border border-[#EAEAEA]">
                {isBn ? pkgResult.safetyNoticeBn : pkgResult.safetyNoticeEn}
              </p>
            </div>
          )}
        </section>
      )}

      {errorMsg && (
        <p role="alert" className="text-sm font-bold text-[#C62828]">
          {errorMsg}
        </p>
      )}

      {/* Intelligent Prescription Review Panel */}
      {reviewRx && (
        <PrescriptionReviewPanel
          key={reviewRx.id}
          prescription={reviewRx}
          lang={lang}
          timezone={hub.timezone}
          localDate={hub.localDate}
          aiNotice={reviewNotice}
          onUpdateDraft={onUpdatePrescription}
          onConfirmSelection={onConfirmPrescription}
          onClose={() => setReviewRx(null)}
        />
      )}
    </div>
  );
}
