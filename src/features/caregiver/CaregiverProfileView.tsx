"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Bell,
  BookOpen,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  CreditCard,
  Download,
  Edit3,
  Globe,
  HeartHandshake,
  HelpCircle,
  Lock,
  LogOut,
  MapPin,
  MessageSquarePlus,
  Phone,
  Shield,
  ShieldCheck,
  Trash2,
  Unlink,
  Upload,
  User,
  Users,
  Volume2,
} from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import {
  isBillingPreviewEnabled,
  PROPOSED_SHONGI_PLANS,
} from "@/lib/caregiver-plans";
import {
  CAREGIVER_ROLE_TEMPLATES,
  type AccountDeletionPreview,
  type CaregiverAvailability,
  type CaregiverProfileBundle,
  type ParentLinkDetail,
} from "@/lib/domain/caregiver-types";
import type { AppLanguage, CaregiverOverviewPayload } from "@/lib/domain/types";
import { useShongi } from "@/lib/store";
import { formatDateInTimezone, formatTimeInTimezone } from "@/lib/timezone";
import type { CaregiverTab } from "./CaregiverShell";

const TIMEZONES = [
  "Asia/Dhaka",
  "Europe/London",
  "America/New_York",
  "America/Toronto",
  "America/Chicago",
  "America/Los_Angeles",
  "Asia/Dubai",
  "Asia/Singapore",
  "Asia/Kuala_Lumpur",
  "Europe/Berlin",
  "Australia/Sydney",
];

const WEEKDAYS_EN = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const WEEKDAYS_BN = ["রবি", "সোম", "মঙ্গল", "বুধ", "বৃহঃ", "শুক্র", "শনি"];

const BILLING_PREVIEW_ENABLED = isBillingPreviewEnabled();

type ActiveSheet =
  | null
  | "edit-profile"
  | "availability"
  | "privacy"
  | "display"
  | "help"
  | "billing";

export function CaregiverProfileView({
  payload,
  lang,
  nowMs,
  onSelectTab,
}: {
  payload: CaregiverOverviewPayload;
  lang: AppLanguage;
  nowMs: number;
  onSelectTab: (tab: CaregiverTab) => void;
}) {
  const router = useRouter();
  const {
    state,
    updateA11y,
    setLanguage,
    refreshSessionAndData,
    signOutReal,
    notify,
  } = useShongi();
  const isBn = lang === "bn";

  const [bundle, setBundle] = useState<CaregiverProfileBundle | null>(null);
  const [loadingBundle, setLoadingBundle] = useState(true);
  const [bundleError, setBundleError] = useState<string | null>(null);

  const [activeSheet, setActiveSheet] = useState<ActiveSheet>(null);
  const [selectedParentLink, setSelectedParentLink] =
    useState<ParentLinkDetail | null>(null);

  // Edit Profile form state (kept intact across failed save retries!)
  const [editDisplayName, setEditDisplayName] = useState("");
  const [editFullName, setEditFullName] = useState("");
  const [editCity, setEditCity] = useState("");
  const [editCountry, setEditCountry] = useState("");
  const [editTimezone, setEditTimezone] = useState("Asia/Dhaka");
  const [editLanguage, setEditLanguage] = useState<AppLanguage>("en");
  const [editPhone, setEditPhone] = useState("");
  const [editAvatarUrl, setEditAvatarUrl] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileSaveError, setProfileSaveError] = useState<string | null>(null);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  // Parent Link detail sheet form state
  const [linkRel, setLinkRel] = useState("");
  const [linkNick, setLinkNick] = useState("");
  const [savingLink, setSavingLink] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [confirmUnlink, setConfirmUnlink] = useState(false);
  const [unlinking, setUnlinking] = useState(false);

  // Availability form state
  const [availDraft, setAvailDraft] = useState<CaregiverAvailability | null>(
    null
  );
  const [savingAvail, setSavingAvail] = useState(false);
  const [availError, setAvailError] = useState<string | null>(null);

  // Help / Feedback / Export / Account Deletion state
  const [feedbackCat, setFeedbackCat] = useState<
    "general" | "bug" | "suggestion" | "accessibility"
  >("general");
  const [feedbackMsg, setFeedbackMsg] = useState("");
  const [sendingFeedback, setSendingFeedback] = useState(false);
  const [feedbackDone, setFeedbackDone] = useState<string | null>(null);

  const [exporting, setExporting] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePreview, setDeletePreview] =
    useState<AccountDeletionPreview | null>(null);
  const [deletePassword, setDeletePassword] = useState("");
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const loadBundle = useCallback(async () => {
    setLoadingBundle(true);
    setBundleError(null);
    try {
      const res = await fetch("/api/caregiver/profile", { cache: "no-store" });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(err.error || "Could not load profile details.");
      }
      const data = (await res.json()) as CaregiverProfileBundle;
      setBundle(data);
    } catch (e) {
      setBundleError(
        e instanceof Error ? e.message : "Could not load profile details."
      );
    } finally {
      setLoadingBundle(false);
    }
  }, []);

  useEffect(() => {
    const tId = setTimeout(() => {
      void loadBundle();
    }, 0);
    return () => clearTimeout(tId);
  }, [loadBundle, payload.serverTimestampUtc]);

  function openEditProfile() {
    const p = bundle?.profile;
    setEditDisplayName(p?.displayName ?? payload.profile.displayName);
    setEditFullName(p?.fullName ?? payload.profile.fullName);
    setEditCity(p?.city ?? "");
    setEditCountry(p?.country ?? "");
    setEditTimezone(p?.timezone ?? payload.profile.timezone ?? "Asia/Dhaka");
    setEditLanguage(p?.language ?? payload.profile.language ?? "en");
    setEditPhone(p?.phone ?? payload.profile.phone ?? "");
    setEditAvatarUrl(p?.avatarUrl ?? "");
    setProfileSaveError(null);
    setActiveSheet("edit-profile");
  }

  function openParentLinkSheet(link: ParentLinkDetail) {
    setSelectedParentLink(link);
    setLinkRel(link.relationshipToParent);
    setLinkNick(link.parentFacingNickname);
    setLinkError(null);
    setConfirmUnlink(false);
  }

  function openAvailabilitySheet() {
    if (bundle?.availability) {
      setAvailDraft({ ...bundle.availability });
    }
    setAvailError(null);
    setActiveSheet("availability");
  }

  function handleAvatarFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setProfileSaveError(
        isBn
          ? "শুধুমাত্র PNG, JPG বা WEBP ছবি আপলোড করা যাবে।"
          : "Please choose a PNG, JPG, or WEBP image."
      );
      return;
    }
    if (file.size > 1_000_000) {
      setProfileSaveError(
        isBn
          ? "ছবির আকার ১ মেগাবাইটের কম হতে হবে।"
          : "Please choose an image smaller than 1 MB."
      );
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setEditAvatarUrl(reader.result);
        setProfileSaveError(null);
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    const trimmedName = editDisplayName.trim();
    if (!trimmedName) {
      setProfileSaveError(
        isBn ? "আপনার নাম লেখা আবশ্যক।" : "Display name is required."
      );
      return;
    }

    setSavingProfile(true);
    setProfileSaveError(null);

    // Optimistic snapshot so we can cleanly revert header if server fails
    const prevBundle = bundle;
    if (bundle) {
      setBundle({
        ...bundle,
        profile: {
          ...bundle.profile,
          displayName: trimmedName,
          fullName: editFullName.trim() || trimmedName,
          city: editCity.trim(),
          country: editCountry.trim(),
          timezone: editTimezone,
          language: editLanguage,
          phone: editPhone.trim(),
          avatarUrl: editAvatarUrl,
        },
      });
    }

    try {
      const res = await fetch("/api/caregiver/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          profile: {
            displayName: trimmedName,
            fullName: editFullName.trim() || trimmedName,
            city: editCity.trim(),
            country: editCountry.trim(),
            timezone: editTimezone,
            language: editLanguage,
            phone: editPhone.trim(),
            avatarUrl: editAvatarUrl,
          },
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
      } & Partial<CaregiverProfileBundle>;
      if (!res.ok) {
        // Revert optimistic UI state while RETAINING all edited form inputs!
        setBundle(prevBundle);
        setProfileSaveError(
          data.error ||
            (isBn
              ? "প্রোফাইল সংরক্ষণ করা যায়নি। আপনার লেখা তথ্য অক্ষত আছে — আবার চেষ্টা করুন।"
              : "Could not save profile changes. Your edits are kept below — please retry.")
        );
        return;
      }
      if (data.profile) {
        setBundle(data as CaregiverProfileBundle);
      } else {
        await loadBundle();
      }
      if (editLanguage !== lang) {
        setLanguage(editLanguage);
      }
      await refreshSessionAndData();
      setActiveSheet(null);
      notify(isBn ? "প্রোফাইল আপডেট হয়েছে।" : "Profile updated.");
    } catch {
      setBundle(prevBundle);
      setProfileSaveError(
        isBn
          ? "নেটওয়ার্ক সমস্যা — আপনার পরিবর্তনগুলো নিচে রাখা আছে, আবার চেষ্টা করুন।"
          : "Network error — your edits are preserved below, please try again."
      );
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleSaveParentLink(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedParentLink) return;
    setSavingLink(true);
    setLinkError(null);
    try {
      const res = await fetch(
        `/api/caregiver/parent-links/${encodeURIComponent(selectedParentLink.guardianId)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            relationshipToParent: linkRel.trim(),
            parentFacingNickname: linkNick.trim(),
          }),
        }
      );
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        link?: ParentLinkDetail;
      };
      if (!res.ok) {
        setLinkError(
          data.error ||
            (isBn ? "সংরক্ষণ করা যায়নি।" : "Could not save parent link details.")
        );
        return;
      }
      await loadBundle();
      await refreshSessionAndData();
      setSelectedParentLink(null);
      notify(
        isBn
          ? "সম্পর্ক ও ডাকনাম সংরক্ষিত হয়েছে।"
          : "Relationship and parent-facing name saved."
      );
    } catch {
      setLinkError(isBn ? "নেটওয়ার্ক সমস্যা।" : "Network error. Please retry.");
    } finally {
      setSavingLink(false);
    }
  }

  async function handleConfirmUnlink() {
    if (!selectedParentLink) return;
    setUnlinking(true);
    setLinkError(null);
    try {
      const res = await fetch(
        `/api/caregiver/parent-links/${encodeURIComponent(selectedParentLink.guardianId)}`,
        { method: "DELETE" }
      );
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setLinkError(
          data.error ||
            (isBn ? "সংযোগ বিচ্ছিন্ন করা যায়নি।" : "Could not unlink parent.")
        );
        return;
      }
      setSelectedParentLink(null);
      setConfirmUnlink(false);
      await loadBundle();
      await refreshSessionAndData();
      notify(
        isBn
          ? "সংযোগ বিচ্ছিন্ন করা হয়েছে। অভিভাবকের তথ্য সুরক্ষিত আছে।"
          : "Unlinked from parent. Their records remain safely in their account."
      );
    } catch {
      setLinkError(isBn ? "নেটওয়ার্ক সমস্যা।" : "Network error.");
    } finally {
      setUnlinking(false);
    }
  }

  async function handleSaveAvailability(e: React.FormEvent) {
    e.preventDefault();
    if (!availDraft) return;
    setSavingAvail(true);
    setAvailError(null);
    try {
      const res = await fetch("/api/caregiver/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          availability: {
            workStartHhmm: availDraft.workStartHhmm,
            workEndHhmm: availDraft.workEndHhmm,
            sleepStartHhmm: availDraft.sleepStartHhmm,
            sleepEndHhmm: availDraft.sleepEndHhmm,
            weekendDays: availDraft.weekendDays,
            callWindowStartHhmm: availDraft.callWindowStartHhmm,
            callWindowEndHhmm: availDraft.callWindowEndHhmm,
            shareCallHours: availDraft.shareCallHours,
            temporaryAbsenceEnabled: availDraft.temporaryAbsenceEnabled,
            absenceStartUtc: availDraft.absenceStartUtc,
            absenceEndUtc: availDraft.absenceEndUtc,
            absenceNote: availDraft.absenceNote,
            backupContactUserId: availDraft.backupContactUserId,
            backupContactName: availDraft.backupContactName,
            backupContactPhone: availDraft.backupContactPhone,
          },
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
      } & Partial<CaregiverProfileBundle>;
      if (!res.ok) {
        setAvailError(
          data.error ||
            (isBn ? "সময়সূচী সংরক্ষণ করা যায়নি।" : "Could not save availability.")
        );
        return;
      }
      if (data.profile) setBundle(data as CaregiverProfileBundle);
      else await loadBundle();
      setActiveSheet(null);
      notify(
        isBn ? "আপনার সময়সূচী সংরক্ষিত হয়েছে।" : "Availability settings saved."
      );
    } catch {
      setAvailError(isBn ? "নেটওয়ার্ক সমস্যা।" : "Network error. Please retry.");
    } finally {
      setSavingAvail(false);
    }
  }

  async function handleQuickPrefPatch(patch: Record<string, unknown>) {
    try {
      const res = await fetch("/api/caregiver/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profile: patch }),
      });
      if (res.ok) {
        const data = (await res.json()) as CaregiverProfileBundle;
        setBundle(data);
        await refreshSessionAndData();
        notify(isBn ? "পছন্দ সংরক্ষিত হয়েছে।" : "Preference saved.");
      } else {
        notify(isBn ? "সংরক্ষণ করা যায়নি।" : "Could not save preference.");
      }
    } catch {
      notify(isBn ? "সংরক্ষণ করা যায়নি।" : "Could not save preference.");
    }
  }

  async function handleExportData() {
    setExporting(true);
    try {
      const res = await fetch("/api/caregiver/export");
      if (!res.ok) throw new Error("Export failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `shongi-my-data-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      notify(isBn ? "আপনার তথ্য ডাউনলোড হয়েছে।" : "Your scoped data export downloaded.");
    } catch {
      notify(isBn ? "এক্সপোর্ট করা যায়নি।" : "Could not export data right now.");
    } finally {
      setExporting(false);
    }
  }

  async function handleOpenDeleteAccount() {
    setDeleteOpen(true);
    setDeleteError(null);
    setDeletePassword("");
    setDeleteConfirmText("");
    try {
      const res = await fetch("/api/caregiver/account");
      if (res.ok) {
        const data = (await res.json()) as {
          preview?: AccountDeletionPreview;
        } & Partial<AccountDeletionPreview>;
        setDeletePreview(
          data.preview ?? (data as AccountDeletionPreview)
        );
      }
    } catch {
      setDeleteError(
        isBn ? "প্রভাবের বিবরণ লোড করা যায়নি।" : "Could not load impact preview."
      );
    }
  }

  async function handleDeleteAccountSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (deleteConfirmText.trim().toUpperCase() !== "DELETE") {
      setDeleteError(
        isBn
          ? 'নিশ্চিত করতে নিচে "DELETE" লিখুন।'
          : 'Type "DELETE" to confirm account deletion.'
      );
      return;
    }
    setDeletingAccount(true);
    setDeleteError(null);
    try {
      const res = await fetch("/api/caregiver/account", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          password: deletePassword,
          confirmPhrase: deleteConfirmText.trim().toUpperCase(),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setDeleteError(
          data.error ||
            (isBn ? "অ্যাকাউন্ট মুছে ফেলা যায়নি।" : "Could not delete account.")
        );
        return;
      }
      await signOutReal();
      router.replace("/welcome");
    } catch {
      setDeleteError(isBn ? "নেটওয়ার্ক সমস্যা।" : "Network error.");
    } finally {
      setDeletingAccount(false);
    }
  }

  async function handleSubmitFeedback(e: React.FormEvent) {
    e.preventDefault();
    if (feedbackMsg.trim().length < 4) return;
    setSendingFeedback(true);
    setFeedbackDone(null);
    try {
      const res = await fetch("/api/caregiver/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category: feedbackCat,
          message: feedbackMsg.trim(),
        }),
      });
      if (res.ok) {
        setFeedbackMsg("");
        setFeedbackDone(
          isBn
            ? "আপনার মতামত সংরক্ষিত হয়েছে — ধন্যবাদ!"
            : "Thank you — your feedback has been saved."
        );
      } else {
        notify(isBn ? "মতামত পাঠানো যায়নি।" : "Could not send feedback.");
      }
    } catch {
      notify(isBn ? "ইন্টারনেট সংযোগ নেই।" : "No connection.");
    } finally {
      setSendingFeedback(false);
    }
  }

  const profile = bundle?.profile;
  const displayName = profile?.displayName || payload.profile.displayName;
  const timezone = profile?.timezone || payload.profile.timezone || "Asia/Dhaka";
  const locationLabel = [profile?.city, profile?.country]
    .filter(Boolean)
    .join(", ");
  const localTimeLabel =
    nowMs > 0
      ? formatTimeInTimezone(new Date(nowMs).toISOString(), timezone, lang)
      : "";
  const parentLinks = bundle?.parentLinks ?? [];
  const availability = bundle?.availability;

  const availSummary = availability
    ? availability.temporaryAbsenceEnabled
      ? isBn
        ? "সাময়িক অনুপস্থিতি চালু আছে"
        : "Temporary absence active"
      : isBn
        ? `কাজ ${availability.workStartHhmm}–${availability.workEndHhmm} · ঘুম ${availability.sleepStartHhmm}–${availability.sleepEndHhmm}`
        : `Work ${availability.workStartHhmm}–${availability.workEndHhmm} · Sleep ${availability.sleepStartHhmm}–${availability.sleepEndHhmm}`
    : isBn
      ? "কাজের ও ঘুমের সময় সেট করুন"
      : "Set work, sleep & backup hours";

  const unreadAlertsCount = payload.notifications.filter(
    (n) => !n.readAtUtc
  ).length;

  const settingsDestinations: {
    id: string;
    icon: React.ComponentType<{ className?: string }>;
    title: string;
    summary: string;
    onClick: () => void;
    hidden?: boolean;
  }[] = [
    {
      id: "personal",
      icon: User,
      title: isBn
        ? "ব্যক্তিগত তথ্য ও আমার অভিভাবক"
        : "Personal details & My Parents",
      summary: isBn
        ? `${displayName} · ${parentLinks.length}জন সংযুক্ত অভিভাবক`
        : `${displayName} · ${parentLinks.length} linked parent${parentLinks.length === 1 ? "" : "s"}`,
      onClick: openEditProfile,
    },
    {
      id: "availability",
      icon: CalendarClock,
      title: isBn
        ? "সময়সূচী, কাজের সময় ও বিকল্প যোগাযোগ"
        : "Availability, work/sleep hours & backup",
      summary: availSummary,
      onClick: openAvailabilitySheet,
    },
    {
      id: "responsibilities",
      icon: Users,
      title: isBn
        ? "আমার দায়িত্ব ও হ্যান্ডওভার"
        : "My responsibilities & handovers",
      summary: isBn
        ? `${bundle?.openTasksCount ?? 0}টি কাজ · ${bundle?.pendingCoverageCount ?? 0}টি কভারেজ অনুরোধ`
        : `${bundle?.openTasksCount ?? 0} open tasks · ${bundle?.pendingCoverageCount ?? 0} coverage requests`,
      onClick: () => onSelectTab("family"),
    },
    {
      id: "notifications",
      icon: Bell,
      title: isBn
        ? "বিজ্ঞপ্তি পছন্দ ও জরুরি যোগাযোগ"
        : "Notification preferences & emergency contacts",
      summary: isBn
        ? `${payload.availableParents.length}জন অভিভাবকের সেটিংস · ${unreadAlertsCount}টি অপঠিত`
        : `${payload.availableParents.length} parent alert profile${payload.availableParents.length === 1 ? "" : "s"} · ${unreadAlertsCount} unread`,
      onClick: () => onSelectTab("alerts"),
    },
    {
      id: "privacy",
      icon: Shield,
      title: isBn
        ? "গোপনীয়তা, শেয়ারিং, নিরাপত্তা ও সেশন"
        : "Privacy, sharing, security & sessions",
      summary: isBn
        ? `${bundle?.activeSessionsCount ?? 1}টি সক্রিয় সেশন`
        : `${bundle?.activeSessionsCount ?? 1} active session${(bundle?.activeSessionsCount ?? 1) === 1 ? "" : "s"}`,
      onClick: () => setActiveSheet("privacy"),
    },
    {
      id: "display",
      icon: Volume2,
      title: isBn
        ? "ভাষা, সময় অঞ্চল, পাঠ ও প্রদর্শন"
        : "Language, timezone, reading & display",
      summary: `${isBn ? "বাংলা" : "English"} · ${timezone}${state.a11y.largeText ? (isBn ? " · বড় লেখা" : " · Large text") : ""}`,
      onClick: () => setActiveSheet("display"),
    },
    {
      id: "help",
      icon: HelpCircle,
      title: isBn
        ? "সহায়তা, গাইড, তথ্য এক্সপোর্ট ও অ্যাকাউন্ট মুছুন"
        : "Help, setup guide, export data & delete account",
      summary: isBn
        ? "দ্বিভাষিক গাইড, মতামত ও অ্যাকাউন্ট নিয়ন্ত্রণ"
        : "Bilingual guide, feedback, JSON export & account deletion",
      onClick: () => setActiveSheet("help"),
    },
    {
      id: "billing",
      icon: CreditCard,
      title: isBn ? "সাবস্ক্রিপশন ও বিলিং প্রিভিউ" : "Subscription & billing preview",
      summary: isBn ? "অভ্যন্তরীণ প্রিভিউ (কোনো পেমেন্ট নেই)" : "Internal preview (no billing active)",
      onClick: () => setActiveSheet("billing"),
      hidden: !BILLING_PREVIEW_ENABLED,
    },
  ];

  const previewNick = linkNick.trim() || displayName;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Main Column */}
      <div className="lg:col-span-8 space-y-6">
        {bundleError && (
          <div
            role="alert"
            className="rounded-[18px] bg-[#FDECEC] border border-[#F5C2C2] px-4 py-3 text-xs sm:text-sm font-semibold text-[#9B1C1C] flex items-center justify-between gap-2"
          >
            <span>{bundleError}</span>
            <button
              type="button"
              onClick={() => void loadBundle()}
              className="min-h-9 px-3 rounded-full bg-white border border-[#F5C2C2] text-xs font-bold cursor-pointer"
            >
              {isBn ? "আবার চেষ্টা করুন" : "Retry"}
            </button>
          </div>
        )}

        {/* 1. Compact Identity Header */}
        <section
          aria-label={isBn ? "আপনার পরিচয়" : "Your Caregiver identity"}
          className="kivo-peach-bloom rounded-[24px] border border-[#EAEAEA] p-5 sm:p-6 space-y-4 shadow-[0_4px_18px_rgba(25,25,25,0.03)]"
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-center gap-4 min-w-0">
              {profile?.avatarUrl ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={profile.avatarUrl}
                  alt={displayName}
                  className="h-16 w-16 rounded-[20px] object-cover border border-[#EAEAEA] shrink-0 bg-white"
                />
              ) : (
                <div className="h-16 w-16 rounded-[20px] bg-[#FFF1E6] border border-[#F3D9C4] flex items-center justify-center font-bold text-xl text-[#C84400] shrink-0">
                  {displayName.slice(0, 2).toUpperCase()}
                </div>
              )}

              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  {/* Warm Shongi orange-peach role badge — NEVER mint green */}
                  <span
                    data-testid="caregiver-role-badge"
                    className="px-2.5 py-0.5 rounded-full bg-[#FFF1E6] text-[#C84400] border border-[#F3D9C4] text-[11px] font-extrabold uppercase tracking-wide"
                  >
                    {isBn ? "যত্নকারী" : "Caregiver"}
                  </span>
                  {profile?.emailVerified && (
                    <span className="px-2 py-0.5 rounded-full bg-white border border-[#EAEAEA] text-[11px] font-semibold text-[#157F47] inline-flex items-center gap-1">
                      <CheckCircle2 className="h-3 w-3" />
                      <span>{isBn ? "ইমেইল যাচাইকৃত" : "Email verified"}</span>
                    </span>
                  )}
                  {profile?.phoneVerified && (
                    <span className="px-2 py-0.5 rounded-full bg-white border border-[#EAEAEA] text-[11px] font-semibold text-[#157F47] inline-flex items-center gap-1">
                      <CheckCircle2 className="h-3 w-3" />
                      <span>{isBn ? "ফোন যাচাইকৃত" : "Phone verified"}</span>
                    </span>
                  )}
                </div>

                <h2 className="text-2xl font-semibold tracking-tight text-[#191919] truncate">
                  {displayName}
                </h2>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:text-sm text-[#626262]">
                  {locationLabel && (
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5 text-[#FF5900]" />
                      <span>{locationLabel}</span>
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5 text-[#FF5900]" />
                    <span>
                      {localTimeLabel ? `${localTimeLabel} · ` : ""}
                      {timezone}
                    </span>
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={openEditProfile}
                data-testid="edit-profile-btn"
                className="min-h-12 px-4 rounded-[14px] bg-white border border-[#EAEAEA] hover:border-[#FF5900] text-sm font-bold text-[#191919] inline-flex items-center gap-2 cursor-pointer"
              >
                <Edit3 className="h-4 w-4 text-[#FF5900]" />
                <span>{isBn ? "প্রোফাইল সম্পাদনা" : "Edit profile"}</span>
              </button>
              <button
                type="button"
                onClick={async () => {
                  await signOutReal();
                  router.replace("/welcome");
                }}
                className="min-h-12 px-4 rounded-[14px] bg-[#F4F4F4] hover:bg-[#EAEAEA] text-sm font-bold text-[#C62828] inline-flex items-center gap-2 cursor-pointer"
              >
                <LogOut className="h-4 w-4" />
                <span>{isBn ? "সাইন আউট" : "Sign out"}</span>
              </button>
            </div>
          </div>

          {/* Contact details quick bar */}
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 pt-3 border-t border-[#EAEAEA]/80 text-xs text-[#626262]">
            <span>{payload.profile.email}</span>
            {profile?.phone ? (
              <span className="inline-flex items-center gap-1">
                <Phone className="h-3.5 w-3.5 text-[#FF5900]" />
                <span>{profile.phone}</span>
                {!profile.phoneVerified && (
                  <span className="text-[11px] text-[#7A4F01]">
                    ({isBn ? "অযাচাইকৃত" : "Unverified"})
                  </span>
                )}
              </span>
            ) : (
              <button
                type="button"
                onClick={openEditProfile}
                className="text-xs font-bold text-[#C84400] hover:underline cursor-pointer"
              >
                {isBn ? "+ ফোন নম্বর যোগ করুন" : "+ Add phone number"}
              </button>
            )}
          </div>
        </section>

        {/* 2. My Parents (Per-link relationships, nicknames, visibility & unlink) */}
        <section
          aria-label={isBn ? "আমার অভিভাবক" : "My Parents"}
          className="bg-white rounded-[24px] border border-[#EAEAEA] p-5 sm:p-6 space-y-4 shadow-[0_4px_16px_rgba(25,25,25,0.03)]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-lg font-semibold text-[#191919] flex items-center gap-2">
                <HeartHandshake className="h-5 w-5 text-[#FF5900]" />
                <span>{isBn ? "আমার অভিভাবক" : "My Parents"}</span>
              </h3>
              <p className="text-xs text-[#626262] mt-0.5">
                {isBn
                  ? "প্রতিটি অভিভাবকের জন্য আলাদা সম্পর্ক, ডাকনাম ও শেয়ারিং অবস্থা দেখুন।"
                  : "Manage how each parent sees your name, your relationship to them, and what they share."}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onSelectTab("family")}
              className="min-h-10 px-3.5 rounded-[12px] bg-[#FFF1E6] text-[#C84400] text-xs font-bold cursor-pointer"
            >
              {isBn ? "পরিবার পরিচালনা" : "Manage invites"}
            </button>
          </div>

          {loadingBundle && parentLinks.length === 0 ? (
            <div className="h-24 rounded-[18px] bg-[#F4F4F4] animate-pulse" />
          ) : parentLinks.length === 0 ? (
            <div className="rounded-[18px] bg-[#F8F8F8] border border-[#EAEAEA] p-5 text-center space-y-2">
              <p className="text-sm font-semibold text-[#191919]">
                {isBn
                  ? "এখনো কোনো অভিভাবক সংযুক্ত নন"
                  : "No parents linked yet"}
              </p>
              <p className="text-xs text-[#626262]">
                {isBn
                  ? "পরিবার ট্যাব থেকে আমন্ত্রণ পাঠান অথবা বাবা-মায়ের কোড দিয়ে যুক্ত হোন।"
                  : "Invite a parent from the Family tab or join with their invite code."}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {parentLinks.map((link) => {
                const roleMeta = CAREGIVER_ROLE_TEMPLATES.find(
                  (r) => r.id === link.roleTemplate
                );
                const sharedCount = [
                  link.shareMedicines,
                  link.shareMeals,
                  link.shareGames,
                  link.shareCheckIns,
                  link.shareEmergency,
                  link.shareFinancial,
                ].filter(Boolean).length;

                return (
                  <button
                    key={link.grantId}
                    type="button"
                    data-testid={`parent-link-${link.guardianId}`}
                    onClick={() => openParentLinkSheet(link)}
                    className="w-full text-left rounded-[18px] kivo-stipple border border-[#EAEAEA] hover:border-[#FF5900] p-4 flex flex-wrap items-center justify-between gap-3 cursor-pointer transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        style={{
                          backgroundColor: link.guardianAvatarColor || "#FFF1E6",
                        }}
                        className="h-11 w-11 rounded-2xl border border-[#EAEAEA] flex items-center justify-center font-bold text-sm text-[#191919] shrink-0"
                      >
                        {link.guardianName.slice(0, 2).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-bold text-sm sm:text-base text-[#191919] truncate">
                            {link.guardianName}
                          </p>
                          <span className="px-2 py-0.5 rounded-full bg-white border border-[#EAEAEA] text-[11px] font-semibold text-[#626262]">
                            {link.poolName}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                              link.status === "approved"
                                ? "bg-[#FFF1E6] text-[#C84400]"
                                : link.status === "pending_approval"
                                  ? "bg-[#FFF6E5] text-[#7A4F01]"
                                  : "bg-[#FDECEC] text-[#C62828]"
                            }`}
                          >
                            {link.status === "approved"
                              ? isBn
                                ? "অনুমোদিত"
                                : "Approved"
                              : link.status === "pending_approval"
                                ? isBn
                                  ? "অনুমোদনের অপেক্ষায়"
                                  : "Pending approval"
                                : isBn
                                  ? "বাতিল"
                                  : "Revoked"}
                          </span>
                        </div>

                        <p className="text-xs text-[#626262] mt-0.5">
                          {isBn
                            ? `সম্পর্ক: ${link.relationshipToParent} · ডাকনাম: “${link.parentFacingNickname}”`
                            : `Relationship: ${link.relationshipToParent} · Seen as “${link.parentFacingNickname}”`}
                          {roleMeta
                            ? ` · ${isBn ? roleMeta.labelBn : roleMeta.labelEn}`
                            : ""}
                        </p>

                        <p className="text-[11px] text-[#727272] mt-0.5">
                          {link.connectedSinceUtc
                            ? isBn
                              ? `সংযুক্ত: ${formatDateInTimezone(link.connectedSinceUtc, timezone, "bn")} · ${sharedCount}টি বিভাগ শেয়ারকৃত`
                              : `Connected since ${formatDateInTimezone(link.connectedSinceUtc, timezone, "en")} · ${sharedCount} shared categories`
                            : isBn
                              ? "অভিভাবক অনুমোদন করলে সংযোগের তারিখ দেখানো হবে"
                              : "Waiting for parent approval to activate sharing"}
                        </p>
                      </div>
                    </div>

                    <span className="inline-flex items-center gap-1 text-xs font-bold text-[#C84400] shrink-0">
                      <span>{isBn ? "বিস্তারিত" : "Details"}</span>
                      <ChevronRight className="h-4 w-4" />
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* 3. Grouped Settings Destinations (1–7 + gated 8) */}
        <section
          aria-label={isBn ? "সেটিংস ও পছন্দ" : "Settings & preferences"}
          className="bg-white rounded-[24px] border border-[#EAEAEA] divide-y divide-[#EAEAEA] shadow-[0_4px_16px_rgba(25,25,25,0.03)] overflow-hidden"
        >
          {settingsDestinations
            .filter((item) => !item.hidden)
            .map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`profile-dest-${item.id}`}
                  onClick={item.onClick}
                  className="w-full min-h-[68px] px-5 py-4 text-left hover:bg-[#FAFAFA] flex items-center justify-between gap-3 cursor-pointer transition-colors"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <span className="h-10 w-10 rounded-[12px] bg-[#FFF1E6] text-[#FF5900] flex items-center justify-center shrink-0">
                      <Icon className="h-5 w-5" />
                    </span>
                    <div className="min-w-0">
                      <p className="font-bold text-sm sm:text-base text-[#191919]">
                        {item.title}
                      </p>
                      <p className="text-xs text-[#626262] line-clamp-2 mt-0.5">
                        {item.summary}
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="h-5 w-5 text-[#626262] shrink-0" />
                </button>
              );
            })}
        </section>
      </div>

      {/* Right Desktop Summary Column */}
      <aside className="lg:col-span-4 space-y-5">
        <div className="bg-white rounded-[24px] border border-[#EAEAEA] p-5 space-y-3 shadow-[0_4px_16px_rgba(25,25,25,0.03)]">
          <p className="text-xs font-bold uppercase tracking-wider text-[#C84400]">
            {isBn ? "এক নজরে" : "At a glance"}
          </p>
          <div className="space-y-2.5 text-sm">
            <div className="rounded-[16px] kivo-stipple border border-[#EAEAEA] p-3.5">
              <p className="text-xs text-[#626262]">
                {isBn ? "পরিবার আমাকে যেভাবে দেখেন" : "How family sees me"}
              </p>
              <p className="font-bold text-[#191919] mt-0.5">{displayName}</p>
              {parentLinks.length > 0 && (
                <p className="text-xs text-[#626262] mt-1">
                  {parentLinks
                    .map((l) => `${l.guardianName}: “${l.parentFacingNickname}”`)
                    .join(" · ")}
                </p>
              )}
            </div>

            <div className="rounded-[16px] kivo-stipple border border-[#EAEAEA] p-3.5">
              <p className="text-xs text-[#626262]">
                {isBn ? "কখন সাহায্য করতে পারি" : "When I can help"}
              </p>
              <p className="font-bold text-[#191919] mt-0.5">{availSummary}</p>
              {availability?.backupContactName && (
                <p className="text-xs text-[#626262] mt-1">
                  {isBn ? "বিকল্প যোগাযোগ:" : "Backup:"}{" "}
                  {availability.backupContactName}
                </p>
              )}
            </div>

            <div className="rounded-[16px] kivo-stipple border border-[#EAEAEA] p-3.5">
              <p className="text-xs text-[#626262]">
                {isBn ? "সহকারী পরিবারের সদস্য" : "Who can cover for me"}
              </p>
              {bundle && bundle.coCaregivers.length > 0 ? (
                <p className="font-bold text-[#191919] mt-0.5">
                  {bundle.coCaregivers.map((c) => c.displayName).join(", ")}
                </p>
              ) : (
                <p className="text-xs text-[#626262] mt-0.5">
                  {isBn
                    ? "এখনো কোনো ভাইবোন বা সহকারী যুক্ত নন।"
                    : "No siblings or co-caregivers connected yet."}
                </p>
              )}
            </div>
          </div>
        </div>
      </aside>

      {/* MODAL 1: Edit Profile */}
      <Modal
        open={activeSheet === "edit-profile"}
        onClose={() => setActiveSheet(null)}
        title={isBn ? "প্রোফাইল সম্পাদনা করুন" : "Edit Profile"}
      >
        <form onSubmit={(e) => void handleSaveProfile(e)} className="space-y-4">
          {/* Live Preview */}
          <div className="rounded-[18px] bg-[#FFF7F1] border border-[#F3D9C4] p-4 flex items-center gap-3">
            {editAvatarUrl ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={editAvatarUrl}
                alt={editDisplayName || displayName}
                className="h-14 w-14 rounded-2xl object-cover border border-[#EAEAEA] bg-white shrink-0"
              />
            ) : (
              <div className="h-14 w-14 rounded-2xl bg-[#FFF1E6] border border-[#F3D9C4] flex items-center justify-center font-bold text-lg text-[#C84400] shrink-0">
                {(editDisplayName || displayName).slice(0, 2).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#C84400]">
                {isBn ? "প্রিভিউ" : "Live preview"}
              </p>
              <p className="font-bold text-base text-[#191919] truncate">
                {editDisplayName || displayName}
              </p>
              <p className="text-xs text-[#626262] truncate">
                {[editCity, editCountry].filter(Boolean).join(", ") || editTimezone}
              </p>
            </div>
          </div>

          {profileSaveError && (
            <p
              role="alert"
              className="rounded-xl bg-[#FDECEC] border border-[#F5C2C2] p-3 text-xs font-bold text-[#9B1C1C]"
            >
              {profileSaveError}
            </p>
          )}

          {/* Avatar controls */}
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={avatarInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleAvatarFileChange}
              className="sr-only"
            />
            <button
              type="button"
              onClick={() => avatarInputRef.current?.click()}
              className="min-h-11 px-3.5 rounded-[12px] bg-[#F4F4F4] hover:bg-[#EAEAEA] text-xs font-bold text-[#191919] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5 text-[#FF5900]" />
              <span>
                {editAvatarUrl
                  ? isBn
                    ? "ছবি পরিবর্তন"
                    : "Replace photo"
                  : isBn
                    ? "ছবি আপলোড"
                    : "Upload photo"}
              </span>
            </button>
            {editAvatarUrl && (
              <button
                type="button"
                onClick={() => setEditAvatarUrl("")}
                className="min-h-11 px-3.5 rounded-[12px] bg-white border border-[#EAEAEA] text-xs font-bold text-[#C62828] cursor-pointer"
              >
                {isBn ? "ছবি সরান" : "Remove photo"}
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-xs font-bold text-[#191919]">
                {isBn ? "প্রদর্শিত নাম *" : "Display name *"}
              </span>
              <input
                value={editDisplayName}
                onChange={(e) => setEditDisplayName(e.target.value)}
                required
                className="w-full min-h-12 rounded-[12px] bg-[#F6F6F6] border border-[#EAEAEA] px-3.5 text-sm text-[#191919]"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-bold text-[#191919]">
                {isBn ? "পূর্ণ নাম" : "Full name"}
              </span>
              <input
                value={editFullName}
                onChange={(e) => setEditFullName(e.target.value)}
                className="w-full min-h-12 rounded-[12px] bg-[#F6F6F6] border border-[#EAEAEA] px-3.5 text-sm text-[#191919]"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-xs font-bold text-[#191919]">
                {isBn ? "শহর (ঐচ্ছিক)" : "City (optional)"}
              </span>
              <input
                value={editCity}
                onChange={(e) => setEditCity(e.target.value)}
                placeholder={isBn ? "যেমন: লন্ডন" : "e.g. London"}
                className="w-full min-h-12 rounded-[12px] bg-[#F6F6F6] border border-[#EAEAEA] px-3.5 text-sm text-[#191919]"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-bold text-[#191919]">
                {isBn ? "দেশ (ঐচ্ছিক)" : "Country (optional)"}
              </span>
              <input
                value={editCountry}
                onChange={(e) => setEditCountry(e.target.value)}
                placeholder={isBn ? "যেমন: যুক্তরাজ্য" : "e.g. United Kingdom"}
                className="w-full min-h-12 rounded-[12px] bg-[#F6F6F6] border border-[#EAEAEA] px-3.5 text-sm text-[#191919]"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-xs font-bold text-[#191919]">
                {isBn ? "সময় অঞ্চল (IANA)" : "IANA Timezone"}
              </span>
              <select
                value={editTimezone}
                onChange={(e) => setEditTimezone(e.target.value)}
                className="w-full min-h-12 rounded-[12px] bg-[#F6F6F6] border border-[#EAEAEA] px-3 text-sm text-[#191919]"
              >
                {!TIMEZONES.includes(editTimezone) && (
                  <option value={editTimezone}>{editTimezone}</option>
                )}
                {TIMEZONES.map((z) => (
                  <option key={z} value={z}>
                    {z}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-bold text-[#191919]">
                {isBn ? "পছন্দের ভাষা" : "Preferred language"}
              </span>
              <select
                value={editLanguage}
                onChange={(e) => setEditLanguage(e.target.value as AppLanguage)}
                className="w-full min-h-12 rounded-[12px] bg-[#F6F6F6] border border-[#EAEAEA] px-3 text-sm text-[#191919]"
              >
                <option value="en">English</option>
                <option value="bn">বাংলা</option>
              </select>
            </label>
          </div>

          <label className="block space-y-1">
            <span className="text-xs font-bold text-[#191919]">
              {isBn ? "ফোন নম্বর (ঐচ্ছিক)" : "Phone number (optional)"}
            </span>
            <input
              value={editPhone}
              onChange={(e) => setEditPhone(e.target.value)}
              placeholder="+44 7700 900077 / +8801..."
              className="w-full min-h-12 rounded-[12px] bg-[#F6F6F6] border border-[#EAEAEA] px-3.5 text-sm text-[#191919]"
            />
            <span className="text-[11px] text-[#626262] block">
              {isBn
                ? "ফোন নম্বর পরিবর্তন করলে যাচাইকরণ পুনরায় প্রয়োজন হবে। ইমেইল পরিবর্তনের জন্য সাইন-ইন নিরাপত্তা ব্যবহার করুন।"
                : "Changing your phone clears its verified badge until verified through your auth provider."}
            </span>
          </label>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setActiveSheet(null)}
              className="min-h-12 px-4 rounded-[14px] bg-[#F4F4F4] text-sm font-bold text-[#191919] cursor-pointer"
            >
              {isBn ? "বাতিল" : "Cancel"}
            </button>
            <button
              type="submit"
              disabled={savingProfile}
              className="kivo-primary-cta min-h-12 px-5 rounded-[14px] text-sm font-bold cursor-pointer disabled:opacity-50"
            >
              {savingProfile
                ? isBn
                  ? "সংরক্ষণ হচ্ছে..."
                  : "Saving..."
                : isBn
                  ? "সংরক্ষণ করুন"
                  : "Save changes"}
            </button>
          </div>
        </form>
      </Modal>

      {/* MODAL 2: My Parents — Per-Link Detail Sheet */}
      <Modal
        open={Boolean(selectedParentLink)}
        onClose={() => {
          setSelectedParentLink(null);
          setConfirmUnlink(false);
        }}
        title={
          selectedParentLink
            ? `${selectedParentLink.guardianName} · ${selectedParentLink.poolName}`
            : ""
        }
      >
        {selectedParentLink && (
          <div className="space-y-5">
            {linkError && (
              <p
                role="alert"
                className="rounded-xl bg-[#FDECEC] p-3 text-xs font-bold text-[#9B1C1C]"
              >
                {linkError}
              </p>
            )}

            <form
              onSubmit={(e) => void handleSaveParentLink(e)}
              className="space-y-4"
            >
              <label className="block space-y-1">
                <span className="text-xs font-bold text-[#191919]">
                  {isBn
                    ? `${selectedParentLink.guardianName}-এর সাথে আপনার সম্পর্ক`
                    : `Your relationship to ${selectedParentLink.guardianName}`}
                </span>
                <input
                  value={linkRel}
                  onChange={(e) => setLinkRel(e.target.value)}
                  placeholder={isBn ? "যেমন: মেয়ে, ছেলে, ভাতিজি" : "e.g. Daughter, Son, Niece"}
                  className="w-full min-h-12 rounded-[12px] bg-[#F6F6F6] border border-[#EAEAEA] px-3.5 text-sm text-[#191919]"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-bold text-[#191919]">
                  {isBn
                    ? `${selectedParentLink.guardianName} যে নামে আপনাকে দেখবেন (ডাকনাম)`
                    : `Parent-facing nickname for ${selectedParentLink.guardianName}`}
                </span>
                <input
                  value={linkNick}
                  onChange={(e) => setLinkNick(e.target.value)}
                  placeholder={isBn ? "যেমন: মীম" : "e.g. মীম"}
                  className="w-full min-h-12 rounded-[12px] bg-[#F6F6F6] border border-[#EAEAEA] px-3.5 text-sm text-[#191919]"
                />
              </label>

              {/* Live preview + safety rule */}
              <div className="rounded-[16px] bg-[#FFF7F1] border border-[#F3D9C4] p-3.5 space-y-1.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#C84400]">
                  {isBn ? "অভিভাবকের ফোনে যেমন দেখাবে" : "How your parent sees messages"}
                </p>
                <p
                  data-testid="nickname-preview"
                  className="font-bold text-sm text-[#191919]"
                >
                  {isBn
                    ? `${previewNick} আপনাকে একটি বার্তা পাঠিয়েছেন`
                    : `${previewNick} sent you a message · “${previewNick} আপনাকে একটি বার্তা পাঠিয়েছেন”`}
                </p>
                <p className="text-[11px] text-[#626262]">
                  {isBn
                    ? `নিরাপত্তার জন্য অনুমতি ও জরুরি SOS স্ক্রিনে সর্বদা আপনার আসল নাম (${displayName}) দেখানো হবে।`
                    : `For safety, your real identity (${displayName}) is always shown on permission approvals and Emergency SOS screens.`}
                </p>
              </div>

              <button
                type="submit"
                disabled={savingLink}
                className="kivo-primary-cta w-full min-h-12 rounded-[14px] text-sm font-bold cursor-pointer disabled:opacity-50"
              >
                {savingLink
                  ? isBn
                    ? "সংরক্ষণ হচ্ছে..."
                    : "Saving..."
                  : isBn
                    ? "সম্পর্ক ও ডাকনাম সংরক্ষণ করুন"
                    : "Save relationship & nickname"}
              </button>
            </form>

            {/* Current sharing visibility */}
            <div className="rounded-[16px] bg-[#F8F8F8] border border-[#EAEAEA] p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-[#191919]">
                  {isBn ? "বর্তমান শেয়ারিং অবস্থা" : "Current visibility"}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedParentLink(null);
                    onSelectTab("family");
                  }}
                  className="text-xs font-bold text-[#C84400] hover:underline cursor-pointer"
                >
                  {isBn ? "পরিবারে পরিচালনা করুন →" : "Manage in Family →"}
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5 text-xs">
                {(
                  [
                    [selectedParentLink.shareMedicines, isBn ? "ওষুধ" : "Medicines"],
                    [selectedParentLink.shareMeals, isBn ? "খাবার" : "Meals"],
                    [selectedParentLink.shareGames, isBn ? "খেলা" : "Games"],
                    [selectedParentLink.shareCheckIns, isBn ? "চেক-ইন" : "Check-ins"],
                    [selectedParentLink.shareEmergency, isBn ? "জরুরি SOS" : "Emergency SOS"],
                    [selectedParentLink.shareFinancial, isBn ? "খরচের হিসাব" : "Expenses"],
                  ] as const
                ).map(([enabled, label]) => (
                  <span
                    key={label}
                    className={`px-2.5 py-1 rounded-full border font-semibold inline-flex items-center gap-1 ${
                      enabled
                        ? "bg-white border-[#F3D9C4] text-[#191919]"
                        : "bg-[#F4F4F4] border-[#EAEAEA] text-[#727272]"
                    }`}
                  >
                    {enabled ? (
                      <Check className="h-3 w-3 text-[#FF5900]" />
                    ) : (
                      <Lock className="h-3 w-3" />
                    )}
                    <span>{label}</span>
                  </span>
                ))}
              </div>
            </div>

            {/* Unlink with explicit consequence confirmation */}
            <div className="pt-3 border-t border-[#EAEAEA] space-y-2.5">
              {!confirmUnlink ? (
                <button
                  type="button"
                  onClick={() => setConfirmUnlink(true)}
                  className="min-h-11 px-4 rounded-[12px] bg-[#FDECEC] text-[#C62828] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Unlink className="h-4 w-4" />
                  <span>
                    {isBn
                      ? `${selectedParentLink.guardianName}-এর সাথে সংযোগ বিচ্ছিন্ন করুন`
                      : `Unlink from ${selectedParentLink.guardianName}`}
                  </span>
                </button>
              ) : (
                <div className="rounded-[16px] bg-[#FFF5F5] border border-[#F5C2C2] p-4 space-y-3">
                  <p className="text-xs font-bold text-[#9B1C1C]">
                    {isBn
                      ? "সংযোগ বিচ্ছিন্ন করলে কী হবে?"
                      : "Confirm unlinking this parent"}
                  </p>
                  <p className="text-xs text-[#7F1D1D] leading-relaxed">
                    {isBn
                      ? `আপনি তাৎক্ষণিকভাবে ${selectedParentLink.guardianName}-এর আপডেট ও সতর্কতা দেখা বন্ধ করবেন এবং আপনার অসম্পূর্ণ দায়িত্ব অন্যদের জন্য খুলে দেওয়া হবে। ${selectedParentLink.guardianName}-এর নিজস্ব ওষুধ, খাবার ও স্বাস্থ্য তথ্য তাঁদের অ্যাকাউন্টে সম্পূর্ণ সুরক্ষিত থাকবে।`
                      : `You will immediately stop seeing ${selectedParentLink.guardianName}'s updates and alerts, and any open tasks assigned to you will become unassigned. ${selectedParentLink.guardianName}'s own medicines, meals, and health records will remain safely in their account.`}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={unlinking}
                      onClick={() => void handleConfirmUnlink()}
                      className="min-h-11 px-4 rounded-[12px] bg-[#C62828] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      {unlinking
                        ? isBn
                          ? "বিচ্ছিন্ন হচ্ছে..."
                          : "Unlinking..."
                        : isBn
                          ? "হ্যাঁ, সংযোগ বিচ্ছিন্ন করুন"
                          : "Yes, unlink now"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmUnlink(false)}
                      className="min-h-11 px-4 rounded-[12px] bg-white border border-[#EAEAEA] text-xs font-bold text-[#191919] cursor-pointer"
                    >
                      {isBn ? "বাতিল" : "Keep connected"}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* MODAL 3: Availability, Work/Sleep Hours, Weekends, Temporary Absence & Backup */}
      <Modal
        open={activeSheet === "availability"}
        onClose={() => setActiveSheet(null)}
        title={
          isBn
            ? "সময়সূচী, কাজের সময় ও বিকল্প যোগাযোগ"
            : "Availability & Backup Contact"
        }
      >
        {availDraft && (
          <form
            onSubmit={(e) => void handleSaveAvailability(e)}
            className="space-y-4"
          >
            {availError && (
              <p
                role="alert"
                className="rounded-xl bg-[#FDECEC] p-3 text-xs font-bold text-[#9B1C1C]"
              >
                {availError}
              </p>
            )}

            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="text-xs font-bold text-[#191919]">
                  {isBn ? "কাজ শুরু" : "Work start"}
                </span>
                <input
                  type="time"
                  value={availDraft.workStartHhmm}
                  onChange={(e) =>
                    setAvailDraft({ ...availDraft, workStartHhmm: e.target.value })
                  }
                  className="w-full min-h-11 rounded-[12px] bg-[#F6F6F6] border border-[#EAEAEA] px-3 text-sm"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-bold text-[#191919]">
                  {isBn ? "কাজ শেষ" : "Work end"}
                </span>
                <input
                  type="time"
                  value={availDraft.workEndHhmm}
                  onChange={(e) =>
                    setAvailDraft({ ...availDraft, workEndHhmm: e.target.value })
                  }
                  className="w-full min-h-11 rounded-[12px] bg-[#F6F6F6] border border-[#EAEAEA] px-3 text-sm"
                />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="text-xs font-bold text-[#191919]">
                  {isBn ? "ঘুম শুরু" : "Sleep start"}
                </span>
                <input
                  type="time"
                  value={availDraft.sleepStartHhmm}
                  onChange={(e) =>
                    setAvailDraft({ ...availDraft, sleepStartHhmm: e.target.value })
                  }
                  className="w-full min-h-11 rounded-[12px] bg-[#F6F6F6] border border-[#EAEAEA] px-3 text-sm"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-bold text-[#191919]">
                  {isBn ? "ঘুম শেষ" : "Sleep end"}
                </span>
                <input
                  type="time"
                  value={availDraft.sleepEndHhmm}
                  onChange={(e) =>
                    setAvailDraft({ ...availDraft, sleepEndHhmm: e.target.value })
                  }
                  className="w-full min-h-11 rounded-[12px] bg-[#F6F6F6] border border-[#EAEAEA] px-3 text-sm"
                />
              </label>
            </div>

            <div className="space-y-1.5">
              <span className="text-xs font-bold text-[#191919] block">
                {isBn ? "সাপ্তাহিক ছুটির দিন" : "Weekend days"}
              </span>
              <div className="flex flex-wrap gap-1.5">
                {[0, 1, 2, 3, 4, 5, 6].map((dayIdx) => {
                  const selected = availDraft.weekendDays.includes(dayIdx);
                  return (
                    <button
                      key={dayIdx}
                      type="button"
                      onClick={() => {
                        const nextDays = selected
                          ? availDraft.weekendDays.filter((d) => d !== dayIdx)
                          : [...availDraft.weekendDays, dayIdx].sort();
                        setAvailDraft({ ...availDraft, weekendDays: nextDays });
                      }}
                      className={`min-h-10 px-3 rounded-[10px] border text-xs font-bold cursor-pointer ${
                        selected
                          ? "bg-[#FF5900] text-white border-[#FF5900]"
                          : "bg-[#F6F6F6] text-[#191919] border-[#EAEAEA]"
                      }`}
                    >
                      {isBn ? WEEKDAYS_BN[dayIdx] : WEEKDAYS_EN[dayIdx]}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Voluntarily shared call hours */}
            <div className="rounded-[16px] bg-[#FFF7F1] border border-[#F3D9C4] p-4 space-y-3">
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={availDraft.shareCallHours}
                  onChange={(e) =>
                    setAvailDraft({
                      ...availDraft,
                      shareCallHours: e.target.checked,
                    })
                  }
                  className="mt-1 h-4 w-4 accent-[#FF5900]"
                />
                <span className="text-xs text-[#191919]">
                  <strong className="block">
                    {isBn
                      ? "কথা বলার সুবিধাজনক সময় পরিবারের সাথে শেয়ার করুন"
                      : "Share preferred call hours for “Good time to call”"}
                  </strong>
                  <span className="text-[#626262]">
                    {isBn
                      ? "শুধুমাত্র আপনার স্বেচ্ছায় দেওয়া সময় ব্যবহার করা হয়, অ্যাপ ব্যবহার দেখে অনুমান করা হয় না।"
                      : "Only voluntarily shared hours are used — Shongi never infers presence from app use."}
                  </span>
                </span>
              </label>

              {availDraft.shareCallHours && (
                <div className="grid grid-cols-2 gap-3">
                  <label className="block space-y-1">
                    <span className="text-xs font-bold text-[#191919]">
                      {isBn ? "কল করার শুরু" : "Call window start"}
                    </span>
                    <input
                      type="time"
                      value={availDraft.callWindowStartHhmm}
                      onChange={(e) =>
                        setAvailDraft({
                          ...availDraft,
                          callWindowStartHhmm: e.target.value,
                        })
                      }
                      className="w-full min-h-11 rounded-[12px] bg-white border border-[#EAEAEA] px-3 text-sm"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-xs font-bold text-[#191919]">
                      {isBn ? "কল করার শেষ" : "Call window end"}
                    </span>
                    <input
                      type="time"
                      value={availDraft.callWindowEndHhmm}
                      onChange={(e) =>
                        setAvailDraft({
                          ...availDraft,
                          callWindowEndHhmm: e.target.value,
                        })
                      }
                      className="w-full min-h-11 rounded-[12px] bg-white border border-[#EAEAEA] px-3 text-sm"
                    />
                  </label>
                </div>
              )}
            </div>

            {/* Temporary Absence & Backup Contact */}
            <div className="rounded-[16px] bg-[#F8F8F8] border border-[#EAEAEA] p-4 space-y-3">
              <label className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={availDraft.temporaryAbsenceEnabled}
                  onChange={(e) =>
                    setAvailDraft({
                      ...availDraft,
                      temporaryAbsenceEnabled: e.target.checked,
                    })
                  }
                  className="h-4 w-4 accent-[#FF5900]"
                />
                <span className="text-xs font-bold text-[#191919]">
                  {isBn
                    ? "আমি সাময়িকভাবে অনুপস্থিত / ভ্রমণে আছি"
                    : "Mark temporary absence / travelling"}
                </span>
              </label>

              {availDraft.temporaryAbsenceEnabled && (
                <input
                  value={availDraft.absenceNote}
                  onChange={(e) =>
                    setAvailDraft({ ...availDraft, absenceNote: e.target.value })
                  }
                  placeholder={
                    isBn
                      ? "যেমন: বৃহস্পতিবার পর্যন্ত ফ্লাইটে থাকব"
                      : "e.g. Travelling until Thursday evening"
                  }
                  className="w-full min-h-11 rounded-[12px] bg-white border border-[#EAEAEA] px-3 text-sm"
                />
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-xs font-bold text-[#191919]">
                    {isBn ? "বিকল্প যোগাযোগের নাম" : "Backup contact name"}
                  </span>
                  <input
                    value={availDraft.backupContactName}
                    onChange={(e) =>
                      setAvailDraft({
                        ...availDraft,
                        backupContactName: e.target.value,
                      })
                    }
                    placeholder={isBn ? "যেমন: রাফি" : "e.g. Rafi"}
                    className="w-full min-h-11 rounded-[12px] bg-white border border-[#EAEAEA] px-3 text-sm"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-bold text-[#191919]">
                    {isBn ? "বিকল্প ফোন" : "Backup phone"}
                  </span>
                  <input
                    value={availDraft.backupContactPhone}
                    onChange={(e) =>
                      setAvailDraft({
                        ...availDraft,
                        backupContactPhone: e.target.value,
                      })
                    }
                    placeholder="+8801..."
                    className="w-full min-h-11 rounded-[12px] bg-white border border-[#EAEAEA] px-3 text-sm"
                  />
                </label>
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setActiveSheet(null)}
                className="min-h-12 px-4 rounded-[14px] bg-[#F4F4F4] text-sm font-bold text-[#191919] cursor-pointer"
              >
                {isBn ? "বাতিল" : "Cancel"}
              </button>
              <button
                type="submit"
                disabled={savingAvail}
                className="kivo-primary-cta min-h-12 px-5 rounded-[14px] text-sm font-bold cursor-pointer disabled:opacity-50"
              >
                {savingAvail
                  ? isBn
                    ? "সংরক্ষণ হচ্ছে..."
                    : "Saving..."
                  : isBn
                    ? "সংরক্ষণ করুন"
                    : "Save availability"}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* MODAL 4: Privacy, Security & Sessions */}
      <Modal
        open={activeSheet === "privacy"}
        onClose={() => setActiveSheet(null)}
        title={isBn ? "গোপনীয়তা, নিরাপত্তা ও সেশন" : "Privacy, Security & Sessions"}
      >
        <div className="space-y-4 text-sm">
          <div className="rounded-[16px] bg-[#F8F8F8] border border-[#EAEAEA] p-4 space-y-2">
            <p className="font-bold text-[#191919] flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[#FF5900]" />
              <span>{isBn ? "সক্রিয় সেশন" : "Active sessions"}</span>
            </p>
            <p className="text-xs text-[#626262]">
              {isBn
                ? `আপনার অ্যাকাউন্টে বর্তমানে ${bundle?.activeSessionsCount ?? 1}টি সক্রিয় সেশন রয়েছে।`
                : `You currently have ${bundle?.activeSessionsCount ?? 1} active authenticated session(s).`}
            </p>
            <button
              type="button"
              onClick={async () => {
                await signOutReal();
                router.replace("/welcome");
              }}
              className="min-h-11 px-4 rounded-[12px] bg-white border border-[#EAEAEA] text-xs font-bold text-[#C62828] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>{isBn ? "এই ডিভাইস থেকে সাইন আউট করুন" : "Sign out on this device"}</span>
            </button>
          </div>

          <div className="rounded-[16px] bg-[#F8F8F8] border border-[#EAEAEA] p-4 space-y-3">
            <label className="flex items-start justify-between gap-3 cursor-pointer">
              <div>
                <p className="font-bold text-xs text-[#191919]">
                  {isBn
                    ? "সঙ্গী ইনসাইটস AI প্রক্রিয়াকরণ অনুমতি"
                    : "Shongi Insights AI processing consent"}
                </p>
                <p className="text-[11px] text-[#626262]">
                  {isBn
                    ? "শুধুমাত্র অনুমোদিত সারাংশ তৈরিতে ব্যবহৃত হবে; ব্যক্তিগত গল্প বা নথি কখনো পাঠানো হয় না।"
                    : "Allows read-only summaries over permitted fields only. Private stories and raw documents are never sent."}
                </p>
              </div>
              <input
                type="checkbox"
                checked={profile?.aiProcessingConsent ?? true}
                onChange={(e) =>
                  void handleQuickPrefPatch({
                    aiProcessingConsent: e.target.checked,
                  })
                }
                className="h-5 w-5 accent-[#FF5900] shrink-0 mt-0.5"
              />
            </label>

            <label className="flex items-start justify-between gap-3 pt-2 border-t border-[#EAEAEA] cursor-pointer">
              <div>
                <p className="font-bold text-xs text-[#191919]">
                  {isBn
                    ? "গোপনীয়তা-সুরক্ষিত ব্যবহার পরিসংখ্যান (ঐচ্ছিক)"
                    : "Privacy-safe usage analytics (optional)"}
                </p>
                <p className="text-[11px] text-[#626262]">
                  {isBn
                    ? "কোনো স্বাস্থ্য তথ্য, ফোন নম্বর বা বার্তার বিষয়বস্তু কখনো সংরক্ষণ করা হয় না।"
                    : "Never logs health values, phone numbers, document names, or message content."}
                </p>
              </div>
              <input
                type="checkbox"
                checked={profile?.analyticsConsent ?? false}
                onChange={(e) =>
                  void handleQuickPrefPatch({
                    analyticsConsent: e.target.checked,
                  })
                }
                className="h-5 w-5 accent-[#FF5900] shrink-0 mt-0.5"
              />
            </label>
          </div>
        </div>
      </Modal>

      {/* MODAL 5: Language, Timezone, Reading & Display */}
      <Modal
        open={activeSheet === "display"}
        onClose={() => setActiveSheet(null)}
        title={isBn ? "ভাষা, সময় অঞ্চল ও প্রদর্শন" : "Language, Timezone & Display"}
      >
        <div className="space-y-4">
          <div className="space-y-1.5">
            <span className="text-xs font-bold text-[#191919] block">
              {isBn ? "ভাষা" : "Language"}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setLanguage("en")}
                className={`flex-1 min-h-12 rounded-[14px] border text-sm font-bold cursor-pointer ${
                  lang === "en"
                    ? "bg-[#FF5900] text-white border-[#FF5900]"
                    : "bg-[#F6F6F6] border-[#EAEAEA] text-[#191919]"
                }`}
              >
                English
              </button>
              <button
                type="button"
                onClick={() => setLanguage("bn")}
                className={`flex-1 min-h-12 rounded-[14px] border text-sm font-bold cursor-pointer ${
                  lang === "bn"
                    ? "bg-[#FF5900] text-white border-[#FF5900]"
                    : "bg-[#F6F6F6] border-[#EAEAEA] text-[#191919]"
                }`}
              >
                বাংলা
              </button>
            </div>
          </div>

          <label className="block space-y-1.5">
            <span className="text-xs font-bold text-[#191919] flex items-center gap-1.5">
              <Globe className="h-4 w-4 text-[#FF5900]" />
              <span>{isBn ? "আপনার সময় অঞ্চল" : "Your timezone"}</span>
            </span>
            <select
              value={timezone}
              onChange={(e) =>
                void handleQuickPrefPatch({ timezone: e.target.value })
              }
              className="w-full min-h-12 rounded-[14px] bg-[#F6F6F6] border border-[#EAEAEA] px-3.5 text-sm font-semibold text-[#191919]"
            >
              {!TIMEZONES.includes(timezone) && (
                <option value={timezone}>{timezone}</option>
              )}
              {TIMEZONES.map((z) => (
                <option key={z} value={z}>
                  {z}
                </option>
              ))}
            </select>
          </label>

          <div className="space-y-2 pt-2 border-t border-[#EAEAEA]">
            <p className="text-xs font-bold text-[#191919]">
              {isBn ? "সহজ পাঠ ও অ্যাক্সেসিবিলিটি" : "Reading & accessibility"}
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => updateA11y({ largeText: !state.a11y.largeText })}
                className={`min-h-11 px-4 rounded-[12px] border text-xs font-bold cursor-pointer ${
                  state.a11y.largeText
                    ? "bg-[#FF5900] text-white border-[#FF5900]"
                    : "bg-[#F6F6F6] border-[#EAEAEA] text-[#191919]"
                }`}
              >
                {isBn ? "বড় লেখা" : "Large text"}:{" "}
                {state.a11y.largeText ? "ON" : "OFF"}
              </button>
              <button
                type="button"
                onClick={() =>
                  updateA11y({ highContrast: !state.a11y.highContrast })
                }
                className={`min-h-11 px-4 rounded-[12px] border text-xs font-bold cursor-pointer ${
                  state.a11y.highContrast
                    ? "bg-[#191919] text-white border-[#191919]"
                    : "bg-[#F6F6F6] border-[#EAEAEA] text-[#191919]"
                }`}
              >
                {isBn ? "উচ্চ কনট্রাস্ট" : "High contrast"}:{" "}
                {state.a11y.highContrast ? "ON" : "OFF"}
              </button>
              <button
                type="button"
                onClick={() =>
                  updateA11y({ reducedMotion: !state.a11y.reducedMotion })
                }
                className={`min-h-11 px-4 rounded-[12px] border text-xs font-bold cursor-pointer ${
                  state.a11y.reducedMotion
                    ? "bg-[#191919] text-white border-[#191919]"
                    : "bg-[#F6F6F6] border-[#EAEAEA] text-[#191919]"
                }`}
              >
                {isBn ? "কম অ্যানিমেশন" : "Reduced motion"}:{" "}
                {state.a11y.reducedMotion ? "ON" : "OFF"}
              </button>
            </div>
          </div>

          <div className="space-y-2.5 pt-2 border-t border-[#EAEAEA]">
            <label className="flex items-center justify-between gap-2 text-xs cursor-pointer">
              <span className="font-semibold text-[#191919]">
                {isBn ? "লো-ডেটা মোড (ছবি/অডিও ম্যানুয়াল ডাউনলোড)" : "Low-data mode (manual media downloads)"}
              </span>
              <input
                type="checkbox"
                checked={profile?.lowDataMode ?? false}
                onChange={(e) =>
                  void handleQuickPrefPatch({
                    lowDataMode: e.target.checked,
                    autoDownloadMedia: !e.target.checked,
                  })
                }
                className="h-5 w-5 accent-[#FF5900]"
              />
            </label>
            <label className="flex items-center justify-between gap-2 text-xs cursor-pointer">
              <span className="font-semibold text-[#191919]">
                {isBn ? "বাংলা পঞ্জিকা লেবেল দেখান (ঐচ্ছিক)" : "Show Bengali calendar labels (opt-in)"}
              </span>
              <input
                type="checkbox"
                checked={profile?.bengaliCalendarOptIn ?? false}
                onChange={(e) =>
                  void handleQuickPrefPatch({
                    bengaliCalendarOptIn: e.target.checked,
                  })
                }
                className="h-5 w-5 accent-[#FF5900]"
              />
            </label>
            <label className="flex items-center justify-between gap-2 text-xs cursor-pointer">
              <span className="font-semibold text-[#191919]">
                {isBn
                  ? "রমজানের অ-চিকিৎসা রুটিন প্রদর্শন (ওষুধের সূচী বদলায় না)"
                  : "Ramadan non-medical routine display (never alters meds)"}
              </span>
              <input
                type="checkbox"
                checked={profile?.ramadanRoutineOptIn ?? false}
                onChange={(e) =>
                  void handleQuickPrefPatch({
                    ramadanRoutineOptIn: e.target.checked,
                  })
                }
                className="h-5 w-5 accent-[#FF5900]"
              />
            </label>
          </div>
        </div>
      </Modal>

      {/* MODAL 6: Help, Guide, Feedback, Scoped Export & Reauthenticated Account Deletion */}
      <Modal
        open={activeSheet === "help"}
        onClose={() => {
          setActiveSheet(null);
          setDeleteOpen(false);
        }}
        title={
          isBn
            ? "সহায়তা, গাইড ও অ্যাকাউন্ট নিয়ন্ত্রণ"
            : "Help, Setup Guide & Account Controls"
        }
      >
        <div className="space-y-5 text-sm">
          {/* Bilingual setup guide */}
          <div className="rounded-[16px] bg-[#FFF7F1] border border-[#F3D9C4] p-4 space-y-2">
            <p className="font-bold text-[#191919] flex items-center gap-1.5">
              <BookOpen className="h-4 w-4 text-[#FF5900]" />
              <span>{isBn ? "দ্রুত ব্যবহার নির্দেশিকা" : "Quick bilingual guide"}</span>
            </p>
            <ul className="list-disc pl-5 text-xs text-[#4D4D4D] space-y-1">
              <li>
                {isBn
                  ? "সারসংক্ষেপ ট্যাবে এক নজরে অভিভাবকের অবস্থা, সময় ও জরুরি SOS দেখুন।"
                  : "Overview shows real check-in times, last sync, prioritized actions, and full activity."}
              </li>
              <li>
                {isBn
                  ? "স্বাস্থ্য ট্যাবে একজন অভিভাবকের অনুমোদিত ওষুধ, খাবার, সুগার ও ডাক্তারের নথি দেখুন।"
                  : "Health focuses on one parent at a time — medicines, meals, readings, appointments & vault."}
              </li>
              <li>
                {isBn
                  ? "পরিবার ট্যাবে ভাইবোনদের সাথে কাজ ভাগ করুন, কভারেজ নিন এবং ভালোবাসার বার্তা পাঠান।"
                  : "Family handles invitations, shared care tasks, travel coverage, messages & expenses."}
              </li>
            </ul>
          </div>

          {/* Feedback */}
          <form
            onSubmit={(e) => void handleSubmitFeedback(e)}
            className="rounded-[16px] bg-[#F8F8F8] border border-[#EAEAEA] p-4 space-y-2.5"
          >
            <p className="font-bold text-xs text-[#191919] flex items-center gap-1.5">
              <MessageSquarePlus className="h-4 w-4 text-[#FF5900]" />
              <span>{isBn ? "মতামত পাঠান" : "Send product feedback"}</span>
            </p>
            <select
              value={feedbackCat}
              onChange={(e) =>
                setFeedbackCat(
                  e.target.value as
                    | "general"
                    | "bug"
                    | "suggestion"
                    | "accessibility"
                )
              }
              className="w-full min-h-10 rounded-[10px] bg-white border border-[#EAEAEA] px-3 text-xs font-semibold"
            >
              <option value="general">{isBn ? "সাধারণ" : "General"}</option>
              <option value="suggestion">{isBn ? "পরামর্শ" : "Suggestion"}</option>
              <option value="accessibility">{isBn ? "সহজ ব্যবহার" : "Accessibility"}</option>
              <option value="bug">{isBn ? "ত্রুটি রিপোর্ট" : "Report an issue"}</option>
            </select>
            <textarea
              rows={2}
              value={feedbackMsg}
              onChange={(e) => setFeedbackMsg(e.target.value)}
              placeholder={
                isBn
                  ? "কী আরও ভালো করা যায় লিখুন (ব্যক্তিগত স্বাস্থ্য তথ্য দেবেন না)..."
                  : "Tell us what would help your family (please omit private health details)..."
              }
              className="w-full rounded-[10px] bg-white border border-[#EAEAEA] p-2.5 text-xs"
            />
            {feedbackDone && (
              <p className="text-xs font-bold text-[#116638]">{feedbackDone}</p>
            )}
            <button
              type="submit"
              disabled={sendingFeedback || feedbackMsg.trim().length < 4}
              className="min-h-10 px-4 rounded-[12px] bg-[#191919] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {sendingFeedback
                ? isBn
                  ? "পাঠানো হচ্ছে..."
                  : "Sending..."
                : isBn
                  ? "মতামত সংরক্ষণ করুন"
                  : "Submit feedback"}
            </button>
          </form>

          {/* Scoped JSON Export */}
          <div className="rounded-[16px] bg-[#F8F8F8] border border-[#EAEAEA] p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="max-w-xs">
              <p className="font-bold text-xs text-[#191919]">
                {isBn ? "আমার তথ্য ডাউনলোড করুন (JSON)" : "Export my data (JSON)"}
              </p>
              <p className="text-[11px] text-[#626262]">
                {isBn
                  ? "শুধুমাত্র আপনার নিজের প্রোফাইল, সময়সূচী ও পাঠানো বার্তা এক্সপোর্ট হবে — অন্যের ব্যক্তিগত তথ্য নয়।"
                  : "Exports only your own profile, availability, notifications, and authored items — never unshared records."}
              </p>
            </div>
            <button
              type="button"
              disabled={exporting}
              onClick={() => void handleExportData()}
              className="min-h-11 px-4 rounded-[12px] bg-white border border-[#EAEAEA] hover:border-[#FF5900] text-xs font-bold text-[#191919] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="h-4 w-4 text-[#FF5900]" />
              <span>
                {exporting
                  ? isBn
                    ? "প্রস্তুত হচ্ছে..."
                    : "Preparing..."
                  : isBn
                    ? "ডাউনলোড"
                    : "Export JSON"}
              </span>
            </button>
          </div>

          {/* Account Deletion with impact preview & reauthentication */}
          <div className="rounded-[16px] bg-[#FFF5F5] border border-[#F5C2C2] p-4 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-bold text-xs text-[#9B1C1C] flex items-center gap-1.5">
                  <AlertTriangle className="h-4 w-4" />
                  <span>{isBn ? "অ্যাকাউন্ট মুছে ফেলুন" : "Delete my account"}</span>
                </p>
                <p className="text-[11px] text-[#7F1D1D] mt-0.5">
                  {isBn
                    ? "আপনি চলে গেলেও আপনার বাবা-মায়ের স্বাস্থ্য তথ্য ও অন্যান্য পরিবারের সদস্যদের রেকর্ড অক্ষত থাকবে।"
                    : "Leaving never erases your parents' records or other family members' data."}
                </p>
              </div>
              {!deleteOpen && (
                <button
                  type="button"
                  onClick={() => void handleOpenDeleteAccount()}
                  className="min-h-10 px-3.5 rounded-[12px] bg-white border border-[#C62828] text-xs font-bold text-[#C62828] inline-flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>{isBn ? "প্রভাব দেখুন" : "Review impact"}</span>
                </button>
              )}
            </div>

            {deleteOpen && (
              <form
                onSubmit={(e) => void handleDeleteAccountSubmit(e)}
                className="space-y-3 pt-2 border-t border-[#F5C2C2]"
              >
                {deletePreview && (
                  <div className="rounded-xl bg-white border border-[#F5C2C2] p-3 text-xs space-y-1 text-[#191919]">
                    <p className="font-bold text-[#9B1C1C]">
                      {isBn ? "মুছে ফেলার আগে জেনে নিন:" : "Impact preview:"}
                    </p>
                    {(isBn
                      ? deletePreview.impactSummaryBn
                      : deletePreview.impactSummaryEn
                    ).map((line) => (
                      <p key={line}>• {line}</p>
                    ))}
                    <p className="text-[11px] text-[#626262] pt-1">
                      {isBn
                        ? `সংযুক্ত অভিভাবক: ${deletePreview.linkedParentsCount}জন · অসম্পূর্ণ কাজ: ${deletePreview.openOwnedTasksCount}টি`
                        : `Linked parents: ${deletePreview.linkedParentsCount} · Open owned tasks: ${deletePreview.openOwnedTasksCount}`}
                    </p>
                  </div>
                )}

                {deleteError && (
                  <p role="alert" className="text-xs font-bold text-[#9B1C1C]">
                    {deleteError}
                  </p>
                )}

                <label className="block space-y-1">
                  <span className="text-xs font-bold text-[#9B1C1C]">
                    {isBn ? "বর্তমান পাসওয়ার্ড" : "Current password (reauthenticate)"}
                  </span>
                  <input
                    type="password"
                    required
                    value={deletePassword}
                    onChange={(e) => setDeletePassword(e.target.value)}
                    className="w-full min-h-11 rounded-[10px] bg-white border border-[#F5C2C2] px-3 text-sm"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-bold text-[#9B1C1C]">
                    {isBn ? 'নিশ্চিত করতে "DELETE" লিখুন' : 'Type "DELETE" to confirm'}
                  </span>
                  <input
                    required
                    value={deleteConfirmText}
                    onChange={(e) => setDeleteConfirmText(e.target.value)}
                    placeholder="DELETE"
                    className="w-full min-h-11 rounded-[10px] bg-white border border-[#F5C2C2] px-3 text-sm font-mono uppercase"
                  />
                </label>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="submit"
                    disabled={deletingAccount}
                    className="min-h-11 px-4 rounded-[12px] bg-[#C62828] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    {deletingAccount
                      ? isBn
                        ? "মুছে ফেলা হচ্ছে..."
                        : "Deleting..."
                      : isBn
                        ? "স্থায়ীভাবে অ্যাকাউন্ট মুছুন"
                        : "Permanently delete account"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteOpen(false)}
                    className="min-h-11 px-4 rounded-[12px] bg-white border border-[#EAEAEA] text-xs font-bold text-[#191919] cursor-pointer"
                  >
                    {isBn ? "বাতিল" : "Cancel"}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </Modal>

      {/* MODAL 7 (Phase 7 Gated): Internal Plan Comparison Preview — hidden by default; zero checkout */}
      {BILLING_PREVIEW_ENABLED && (
        <Modal
          open={activeSheet === "billing"}
          onClose={() => setActiveSheet(null)}
          title={
            isBn
              ? "প্রস্তাবিত প্ল্যান প্রিভিউ (অভ্যন্তরীণ)"
              : "Proposed Plans Preview (Internal)"
          }
        >
          <div className="space-y-4 text-xs sm:text-sm">
            <p className="rounded-xl bg-[#FFF7F1] border border-[#F3D9C4] p-3 text-xs font-semibold text-[#7A4F01]">
              {isBn
                ? "অভ্যন্তরীণ প্রিভিউ মাত্র — কোনো পেমেন্ট, ট্রায়াল বা সীমাবদ্ধতা চালু নেই। মূল যত্ন, SOS, ওষুধ রিমাইন্ডার ও তথ্য এক্সপোর্ট সবসময় ফ্রি।"
                : "Internal proposed experiment only — no billing, trials, or limits are active. Core care, SOS, medicine reminders, privacy controls, and data export stay free."}
            </p>
            <div className="space-y-3">
              {PROPOSED_SHONGI_PLANS.map((plan) => (
                <div
                  key={plan.code}
                  className="rounded-[16px] kivo-stipple border border-[#EAEAEA] p-4 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-bold text-sm text-[#191919]">
                      {isBn ? plan.nameBn : plan.nameEn}
                    </p>
                    <span className="font-extrabold text-[#C84400]">
                      ৳{plan.proposedMonthlyBdt}/{isBn ? "মাস" : "mo"}
                    </span>
                  </div>
                  <p className="text-xs text-[#626262]">
                    {isBn ? plan.taglineBn : plan.taglineEn}
                  </p>
                  <ul className="list-disc pl-4 text-xs text-[#4D4D4D] space-y-0.5 pt-1">
                    {(isBn ? plan.highlightsBn : plan.highlightsEn).map((h) => (
                      <li key={h}>{h}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
