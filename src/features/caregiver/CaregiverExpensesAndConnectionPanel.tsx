"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  CalendarHeart,
  Check,
  Download,
  Heart,
  Lock,
  Mic,
  Plus,
  Receipt,
  RefreshCw,
  RotateCcw,
  Send,
  Square,
  Wallet,
  X,
} from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { enqueueCaregiverOfflineAction } from "@/lib/caregiver-offline-queue";
import type {
  CelebrationKind,
  CurrencyTotalSummary,
  ExpenseCategory,
  FamilyCelebrationRecord,
  FamilyExpenseRecord,
} from "@/lib/server/caregiver-expenses-service";
import type { AppLanguage } from "@/lib/domain/types";
import { useShongi } from "@/lib/store";

function formatMinorAmount(minor: number, currency: string): string {
  const sym =
    currency === "BDT"
      ? "৳"
      : currency === "GBP"
        ? "£"
        : currency === "USD"
          ? "$"
          : `${currency} `;
  return `${sym}${(minor / 100).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function CaregiverExpensesAndConnectionPanel({
  parentId,
  parentName,
  parentTz,
  lang,
}: {
  parentId: string;
  parentName: string;
  parentTz: string;
  lang: AppLanguage;
}) {
  const { notify, sessionProfile } = useShongi();
  const isBn = lang === "bn";

  function labelToyStatus(s: "idle" | "queued" | "sent" | "failed"): string {
    if (s === "queued") return isBn ? "অপেক্ষমাণ" : "Queued";
    if (s === "sent") return isBn ? "পাঠানো হয়েছে" : "Sent";
    if (s === "failed") return isBn ? "ব্যর্থ" : "Failed";
    return "";
  }

  function labelCelebrationKind(kind: CelebrationKind): string {
    const map: Record<CelebrationKind, { en: string; bn: string }> = {
      eid: { en: "Eid", bn: "ঈদ" },
      birthday: { en: "Birthday", bn: "জন্মদিন" },
      visit: { en: "Family visit", bn: "বাড়িতে আসা" },
      anniversary: { en: "Anniversary", bn: "বার্ষিকী" },
      scheduled_greeting: { en: "Scheduled greeting", bn: "নির্ধারিত শুভেচ্ছা" },
      milestone: { en: "Milestone", bn: "মাইলফলক" },
    };
    return isBn ? map[kind]?.bn ?? kind : map[kind]?.en ?? kind;
  }

  function labelCelebrationStatus(status: FamilyCelebrationRecord["status"]): string {
    if (status === "scheduled") return isBn ? "নির্ধারিত" : "Scheduled";
    if (status === "sent") return isBn ? "পাঠানো হয়েছে" : "Sent";
    if (status === "cancelled") return isBn ? "বাতিল" : "Cancelled";
    return status;
  }

  function labelExpenseCategory(cat: ExpenseCategory): string {
    const map: Record<ExpenseCategory, { en: string; bn: string }> = {
      medicine: { en: "Medicine", bn: "ওষুধ" },
      appointments: { en: "Appointments", bn: "ডাক্তার" },
      diagnostics: { en: "Diagnostics", bn: "পরীক্ষা" },
      hospital: { en: "Hospital", bn: "হাসপাতাল" },
      groceries: { en: "Groceries", bn: "বাজার" },
      care: { en: "Care", bn: "পরিচর্যা" },
      travel: { en: "Travel", bn: "যাতায়াত" },
      custom: { en: "Other", bn: "অন্যান্য" },
    };
    return isBn ? map[cat]?.bn ?? cat : map[cat]?.en ?? cat;
  }

  function labelReimbursementStatus(
    status: "pending" | "reimbursed" | "waived"
  ): string {
    if (status === "reimbursed") return isBn ? "পরিশোধিত" : "Reimbursed";
    if (status === "waived") return isBn ? "মওকুফ" : "Waived";
    return isBn ? "বাকি" : "Pending";
  }

  // 1. Thinking of you state (with idempotency key for safe retries)
  const [toyNote, setToyNote] = useState("");
  const [toyStatus, setToyStatus] = useState<
    "idle" | "queued" | "sent" | "failed"
  >("idle");
  const [toyError, setToyError] = useState<string | null>(null);
  const toyIdempRef = useRef<string>("");

  // 2. Voice reminder record/preview/retake (NEVER autoplays during setup!)
  const [recording, setRecording] = useState(false);
  const [voiceDataUrl, setVoiceDataUrl] = useState<string>("");
  const [voiceTitle, setVoiceTitle] = useState("");
  const [voiceSaving, setVoiceSaving] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState<string | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  // 3. Celebrations & Scheduled Greetings
  const [celebrations, setCelebrations] = useState<FamilyCelebrationRecord[]>(
    []
  );
  const [celOpen, setCelOpen] = useState(false);
  const [celKind, setCelKind] = useState<CelebrationKind>("eid");
  const [celTitle, setCelTitle] = useState("");
  const [celDate, setCelDate] = useState("");
  const [celMessage, setCelMessage] = useState("");
  const [savingCel, setSavingCel] = useState(false);
  const [busyCelId, setBusyCelId] = useState<string | null>(null);
  const [busyReimbId, setBusyReimbId] = useState<string | null>(null);

  // 4. Private Family Expense Ledger
  const [expenses, setExpenses] = useState<FamilyExpenseRecord[]>([]);
  const [currencyTotals, setCurrencyTotals] = useState<CurrencyTotalSummary[]>(
    []
  );
  const [financialBlocked, setFinancialBlocked] = useState(false);
  const [expOpen, setExpOpen] = useState(false);
  const [expTitle, setExpTitle] = useState("");
  const [expCat, setExpCat] = useState<ExpenseCategory>("medicine");
  const [expCustomCat, setExpCustomCat] = useState("");
  const [expDate, setExpDate] = useState(() =>
    new Intl.DateTimeFormat("en-CA", {
      timeZone: parentTz || "Asia/Dhaka",
    }).format(new Date())
  );
  const [expCurrency, setExpCurrency] = useState("BDT");
  const [expAmountStr, setExpAmountStr] = useState("");
  const [expRateStr, setExpRateStr] = useState("");
  const [expPayer, setExpPayer] = useState("");
  const [expContribNames, setExpContribNames] = useState("");
  const [expNotes, setExpNotes] = useState("");
  const [savingExp, setSavingExp] = useState(false);
  const [expFilterCat, setExpFilterCat] = useState("all");

  const loadData = useCallback(async () => {
    if (!parentId) return;
    const [celRes, expRes] = await Promise.all([
      fetch(
        `/api/caregiver/celebrations?parent=${encodeURIComponent(parentId)}`,
        { cache: "no-store" }
      ),
      fetch(
        `/api/caregiver/expenses?parent=${encodeURIComponent(parentId)}${
          expFilterCat !== "all" ? `&category=${expFilterCat}` : ""
        }`,
        { cache: "no-store" }
      ),
    ]);
    if (celRes.ok) {
      const d = (await celRes.json()) as {
        celebrations: FamilyCelebrationRecord[];
      };
      setCelebrations(d.celebrations ?? []);
    }
    if (expRes.status === 403) {
      setFinancialBlocked(true);
      setExpenses([]);
      setCurrencyTotals([]);
    } else if (expRes.ok) {
      setFinancialBlocked(false);
      const d = (await expRes.json()) as {
        expenses: FamilyExpenseRecord[];
        currencyTotals: CurrencyTotalSummary[];
      };
      setExpenses(d.expenses ?? []);
      setCurrencyTotals(d.currencyTotals ?? []);
    }
  }, [parentId, expFilterCat]);

  useEffect(() => {
    const tId = setTimeout(() => {
      void loadData();
    }, 0);
    return () => clearTimeout(tId);
  }, [loadData]);

  async function handleSendThinkingOfYou(isRetry = false) {
    if (!isRetry || !toyIdempRef.current) {
      toyIdempRef.current = `${parentId}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    }
    setToyStatus("queued");
    setToyError(null);
    try {
      const res = await fetch("/api/caregiver/thinking-of-you", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          guardianId: parentId,
          noteEn: toyNote.trim() || undefined,
          noteBn: toyNote.trim() || undefined,
          idempotencyKey: toyIdempRef.current,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setToyStatus("failed");
        setToyError(
          data.error ||
            (isBn ? "পাঠানো যায়নি — আবার চেষ্টা করুন।" : "Could not send — retry safely.")
        );
        return;
      }
      setToyStatus("sent");
      setToyNote("");
      toyIdempRef.current = "";
      notify(
        isBn
          ? `${parentName}-কে ভালোবাসার বার্তা পাঠানো হয়েছে।`
          : `“Thinking of you” sent to ${parentName}.`
      );
    } catch {
      if (sessionProfile?.id) {
        enqueueCaregiverOfflineAction(sessionProfile.id, {
          idempotencyKey: toyIdempRef.current,
          kind: "thinking_of_you",
          endpoint: "/api/caregiver/thinking-of-you",
          method: "POST",
          body: {
            guardianId: parentId,
            noteEn: toyNote.trim() || undefined,
            noteBn: toyNote.trim() || undefined,
          },
          label: isBn
            ? `${parentName}-এর জন্য ভালোবাসার বার্তা`
            : `“Thinking of you” for ${parentName}`,
        });
        if (typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent("shongi:caregiver-queue-updated"));
        }
        setToyStatus("queued");
        setToyError(
          isBn
            ? "ইন্টারনেট সংযোগ নেই — বার্তাটি অফলাইন কিউতে রাখা হয়েছে, সংযোগ ফিরলে সিঙ্ক করা যাবে।"
            : "Offline — saved to your account offline queue to sync safely once reconnected."
        );
      } else {
        setToyStatus("failed");
        setToyError(
          isBn
            ? "নেটওয়ার্ক সমস্যা — পুনরায় পাঠালে ডুপ্লিকেট হবে না।"
            : "Network error — retrying uses the same idempotency key so it won't duplicate."
        );
      }
    }
  }

  async function startRecording() {
    setVoiceStatus(null);
    if (
      typeof window === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setVoiceStatus(
        isBn
          ? "এই ব্রাউজারে মাইক্রোফোন রেকর্ডিং সমর্থিত নয় — নিয়মিত রিমাইন্ডার সক্রিয় আছে।"
          : "Microphone recording unsupported in this browser — regular reminders stay active."
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      audioChunksRef.current = [];
      const mr = new MediaRecorder(stream);
      mr.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      mr.onstop = () => {
        stream.getTracks().forEach((tr) => tr.stop());
        const blob = new Blob(audioChunksRef.current, { type: "audio/webm" });
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === "string") {
            setVoiceDataUrl(reader.result);
          }
        };
        reader.readAsDataURL(blob);
      };
      mediaRecorderRef.current = mr;
      mr.start();
      setRecording(true);
    } catch {
      setVoiceStatus(
        isBn
          ? "মাইক্রোফোন অনুমতি পাওয়া যায়নি।"
          : "Microphone permission was denied."
      );
    }
  }

  function stopRecording() {
    mediaRecorderRef.current?.stop();
    setRecording(false);
  }

  async function handleShareVoiceReminder() {
    if (!voiceDataUrl) return;
    setVoiceSaving(true);
    setVoiceStatus(null);
    try {
      const res = await fetch("/api/medicines/voice-reminders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          patientId: parentId,
          label:
            voiceTitle.trim() ||
            (isBn ? "পরিবারের ভয়েস রিমাইন্ডার" : "Family voice reminder"),
          audioDataUrl: voiceDataUrl,
        }),
      });
      if (res.ok) {
        setVoiceDataUrl("");
        setVoiceTitle("");
        setVoiceStatus(
          isBn
            ? "ভয়েস রিমাইন্ডার শেয়ার হয়েছে — অভিভাবক ইচ্ছামতো বাজাতে পারবেন।"
            : "Voice reminder shared — your parent chooses when to play it (regular fallback kept)."
        );
      } else {
        setVoiceStatus(
          isBn ? "শেয়ার করা যায়নি।" : "Could not save voice reminder."
        );
      }
    } catch {
      setVoiceStatus(
        isBn ? "ইন্টারনেট সংযোগ নেই — শেয়ার করা যায়নি।" : "No connection — could not share voice reminder."
      );
    } finally {
      setVoiceSaving(false);
    }
  }

  async function handleCreateCelebration(e: React.FormEvent) {
    e.preventDefault();
    if (!celTitle.trim() || !celDate) return;
    setSavingCel(true);
    try {
      const res = await fetch("/api/caregiver/celebrations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          guardianId: parentId,
          kind: celKind,
          title: celTitle.trim(),
          localDate: celDate,
          timezone: parentTz,
          messageText: celMessage.trim(),
        }),
      });
      if (res.ok) {
        setCelOpen(false);
        setCelTitle("");
        setCelMessage("");
        await loadData();
        notify(
          isBn ? "শুভেচ্ছা সময়সূচীতে সংরক্ষিত হয়েছে।" : "Celebration/greeting scheduled."
        );
      } else {
        const d = (await res.json().catch(() => ({}))) as { error?: string };
        notify(d.error || (isBn ? "শুভেচ্ছা সংরক্ষণ করা যায়নি।" : "Could not schedule greeting."));
      }
    } catch {
      notify(isBn ? "ইন্টারনেট সংযোগ নেই।" : "No connection.");
    } finally {
      setSavingCel(false);
    }
  }

  async function handleCancelCelebration(id: string) {
    setBusyCelId(id);
    try {
      const res = await fetch("/api/caregiver/celebrations", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ celebrationId: id, action: "cancel" }),
      });
      if (res.ok) {
        await loadData();
        notify(
          isBn
            ? "নির্ধারিত শুভেচ্ছা বাতিল করা হয়েছে — এটি পাঠানো হবে না।"
            : "Scheduled greeting cancelled — it will not be sent."
        );
      } else {
        const d = (await res.json().catch(() => ({}))) as { error?: string };
        notify(d.error || (isBn ? "বাতিল করা যায়নি।" : "Could not cancel greeting."));
      }
    } catch {
      notify(isBn ? "ইন্টারনেট সংযোগ নেই।" : "No connection.");
    } finally {
      setBusyCelId(null);
    }
  }

  async function handleDispatchCelebrationNow(id: string) {
    setBusyCelId(id);
    try {
      const res = await fetch("/api/caregiver/celebrations", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ celebrationId: id, action: "dispatch_now" }),
      });
      if (res.ok) {
        await loadData();
        notify(
          isBn
            ? "শুভেচ্ছা এখনই অভিভাবকের কাছে পাঠানো হয়েছে।"
            : "Greeting delivered to your parent now."
        );
      } else {
        const d = (await res.json().catch(() => ({}))) as { error?: string };
        notify(d.error || (isBn ? "পাঠানো যায়নি।" : "Could not send greeting."));
      }
    } catch {
      notify(isBn ? "ইন্টারনেট সংযোগ নেই।" : "No connection.");
    } finally {
      setBusyCelId(null);
    }
  }

  async function handleCreateExpense(e: React.FormEvent) {
    e.preventDefault();
    const numeric = Number(expAmountStr);
    if (!expTitle.trim() || Number.isNaN(numeric) || numeric < 0) return;
    setSavingExp(true);
    try {
      const amountMinor = Math.round(numeric * 100);
      const contribList = expContribNames
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const perShare =
        contribList.length > 0 ? Math.round(amountMinor / contribList.length) : 0;

      const rateNum = expRateStr.trim() ? Number(expRateStr) : null;
      const res = await fetch("/api/caregiver/expenses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          guardianId: parentId,
          title: expTitle.trim(),
          category: expCat,
          customCategory: expCat === "custom" ? expCustomCat.trim() : "",
          expenseDate: expDate,
          currency: expCurrency,
          amountMinor,
          exchangeRateToBdt:
            rateNum && rateNum > 0 && expCurrency !== "BDT" ? rateNum : null,
          exchangeRateDate:
            rateNum && rateNum > 0 && expCurrency !== "BDT" ? expDate : null,
          payerName: expPayer.trim() || undefined,
          notes: expNotes.trim(),
          contributions: contribList.map((name) => ({
            contributorName: name,
            shareMinor: perShare,
            reimbursementStatus: "pending" as const,
          })),
        }),
      });
      if (res.ok) {
        setExpOpen(false);
        setExpTitle("");
        setExpAmountStr("");
        setExpRateStr("");
        setExpContribNames("");
        setExpNotes("");
        await loadData();
        notify(isBn ? "পারিবারিক খরচ নথিভুক্ত হয়েছে।" : "Expense recorded in family ledger.");
      } else {
        const d = (await res.json().catch(() => ({}))) as { error?: string };
        notify(d.error || (isBn ? "খরচ সংরক্ষণ করা যায়নি।" : "Could not record expense."));
      }
    } catch {
      notify(isBn ? "ইন্টারনেট সংযোগ নেই।" : "No connection.");
    } finally {
      setSavingExp(false);
    }
  }

  async function handleToggleReimbursement(
    contributionId: string,
    current: "pending" | "reimbursed" | "waived"
  ) {
    if (busyReimbId) return;
    setBusyReimbId(contributionId);
    const next = current === "reimbursed" ? "pending" : "reimbursed";
    try {
      const res = await fetch("/api/caregiver/expenses", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contributionId, status: next }),
      });
      if (res.ok) {
        await loadData();
      } else {
        notify(isBn ? "আপডেট করা যায়নি।" : "Could not update reimbursement status.");
      }
    } catch {
      notify(isBn ? "ইন্টারনেট সংযোগ নেই।" : "No connection.");
    } finally {
      setBusyReimbId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* 1. "Thinking of You" + Voice Reminder Studio */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* Thinking of You */}
        <section className="rounded-[24px] bg-[#FFF7F1] border border-[#F3D9C4] p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-bold text-base text-[#191919] flex items-center gap-2">
              <Heart className="h-4 w-4 text-[#FF5900]" />
              <span>
                {isBn
                  ? `${parentName}-কে “আপনার কথা মনে পড়ছে” পাঠান`
                  : `“Thinking of you” for ${parentName}`}
              </span>
            </h3>
            {toyStatus !== "idle" && (
              <span className="px-2.5 py-0.5 rounded-full bg-white border border-[#F3D9C4] text-[11px] font-bold text-[#C84400]">
                {labelToyStatus(toyStatus)}
              </span>
            )}
          </div>
          <p className="text-xs text-[#626262]">
            {isBn
              ? "অভিভাবক এক ট্যাপে উত্তর দিতে পারবেন: “ভালো আছি”, “কথা বলতে চাই”, বা “দোয়া রইলো”।"
              : "Your parent can reply with one tap: “ভালো আছি”, “কথা বলতে চাই”, or “দোয়া রইলো”."}
          </p>
          <input
            value={toyNote}
            onChange={(e) => setToyNote(e.target.value)}
            placeholder={
              isBn
                ? "ঐচ্ছিক আন্তরিক লাইন (যেমন: আজ বিকেলে কল করব আম্মু)"
                : "Optional warm note (e.g. Calling you after work today Ma)"
            }
            className="w-full min-h-11 rounded-[12px] bg-white border border-[#EAEAEA] px-3 text-xs sm:text-sm"
          />
          {toyError && (
            <p role="alert" className="text-xs font-bold text-[#C62828]">
              {toyError}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={toyStatus === "queued"}
              onClick={() => void handleSendThinkingOfYou(false)}
              className="kivo-primary-cta min-h-11 px-4 rounded-[12px] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              <span>
                {isBn ? "ভালোবাসার বার্তা পাঠান" : "Send “Thinking of you”"}
              </span>
            </button>
            {toyStatus === "failed" && (
              <button
                type="button"
                onClick={() => void handleSendThinkingOfYou(true)}
                className="min-h-11 px-3.5 rounded-[12px] bg-white border border-[#EAEAEA] text-xs font-bold text-[#191919] inline-flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>{isBn ? "পুনরায় চেষ্টা" : "Retry safely"}</span>
              </button>
            )}
          </div>
        </section>

        {/* Voice Reminder Studio (record / preview / retake / share — NO autoplay!) */}
        <section className="bg-white rounded-[24px] border border-[#EAEAEA] p-5 space-y-3.5 shadow-[0_4px_16px_rgba(25,25,25,0.03)]">
          <h3 className="font-bold text-base text-[#191919] flex items-center gap-2">
            <Mic className="h-4 w-4 text-[#FF5900]" />
            <span>
              {isBn ? "আপনকণ্ঠ ভয়েস রিমাইন্ডার" : "Record & Preview Voice Reminder"}
            </span>
          </h3>
          <p className="text-xs text-[#626262]">
            {isBn
              ? "রেকর্ড করে আগে নিজে শুনে নিন, চাইলে পুনরায় রেকর্ড করুন। অভিভাবক নিজে চালু না করলে স্বয়ংক্রিয়ভাবে বাজবে না।"
              : "Record, preview, or retake before sharing. Never autoplays during setup; regular reminders remain as fallback."}
          </p>

          <input
            value={voiceTitle}
            onChange={(e) => setVoiceTitle(e.target.value)}
            placeholder={
              isBn
                ? "শিরোনাম (যেমন: রাতের ওষুধের কথা)"
                : "Label (e.g. Evening medicine reminder)"
            }
            className="w-full min-h-11 rounded-[12px] bg-[#F6F6F6] border border-[#EAEAEA] px-3 text-xs sm:text-sm"
          />

          <div className="flex flex-wrap items-center gap-2">
            {!recording ? (
              <button
                type="button"
                onClick={() => void startRecording()}
                className="min-h-11 px-4 rounded-[12px] bg-[#191919] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Mic className="h-3.5 w-3.5 text-[#FF5900]" />
                <span>
                  {voiceDataUrl
                    ? isBn
                      ? "পুনরায় রেকর্ড"
                      : "Retake recording"
                    : isBn
                      ? "রেকর্ড শুরু"
                      : "Start recording"}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={stopRecording}
                className="min-h-11 px-4 rounded-[12px] bg-[#C62828] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Square className="h-3.5 w-3.5" />
                <span>{isBn ? "রেকর্ড থামান" : "Stop recording"}</span>
              </button>
            )}

            {voiceDataUrl && (
              <>
                <button
                  type="button"
                  disabled={voiceSaving}
                  onClick={() => void handleShareVoiceReminder()}
                  className="kivo-primary-cta min-h-11 px-4 rounded-[12px] text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {voiceSaving
                    ? isBn
                      ? "শেয়ার হচ্ছে..."
                      : "Sharing..."
                    : isBn
                      ? "শেয়ার করুন"
                      : "Share with parent"}
                </button>
                <button
                  type="button"
                  onClick={() => setVoiceDataUrl("")}
                  className="min-h-11 px-3 rounded-[12px] bg-[#F4F4F4] text-xs font-bold text-[#626262] inline-flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>{isBn ? "মুছুন" : "Clear"}</span>
                </button>
              </>
            )}
          </div>

          {voiceDataUrl && (
            <audio
              controls
              autoPlay={false}
              src={voiceDataUrl}
              className="w-full h-10"
            />
          )}
          {voiceStatus && (
            <p className="text-xs font-bold text-[#C84400]">{voiceStatus}</p>
          )}
        </section>
      </div>

      {/* 2. Celebrations, Birthdays, Eid & Scheduled Greetings (Cancel Before Send) */}
      <section className="bg-white rounded-[24px] border border-[#EAEAEA] p-5 space-y-4 shadow-[0_4px_16px_rgba(25,25,25,0.03)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-bold text-base text-[#191919] flex items-center gap-2">
              <CalendarHeart className="h-4 w-4 text-[#FF5900]" />
              <span>
                {isBn
                  ? "উৎসব, জন্মদিন, ঈদ ও নির্ধারিত শুভেচ্ছা"
                  : "Celebrations, Visits, Eid & Scheduled Greetings"}
              </span>
            </h3>
            <p className="text-xs text-[#626262] mt-0.5">
              {isBn
                ? "স্থানীয় তারিখ সম্পাদনা বা পাঠানোর আগে যেকোনো সময় বাতিল করা যাবে।"
                : "Schedule warm greetings in your parent's local calendar date and cancel anytime before delivery."}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setCelOpen(true)}
            className="min-h-10 px-3.5 rounded-[12px] bg-[#FFF1E6] text-[#C84400] text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{isBn ? "নতুন শুভেচ্ছা" : "Schedule greeting"}</span>
          </button>
        </div>

        {celebrations.length === 0 ? (
          <p className="text-xs text-[#626262]">
            {isBn
              ? "এখনো কোনো জন্মদিন, ঈদ বা নির্ধারিত শুভেচ্ছা যোগ করা হয়নি।"
              : "No upcoming celebrations or scheduled greetings yet."}
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {celebrations.map((c) => (
              <div
                key={c.id}
                className="rounded-[16px] kivo-stipple border border-[#EAEAEA] p-3.5 flex items-start justify-between gap-2 text-xs"
              >
                <div className="space-y-0.5 min-w-0">
                  <p className="font-bold text-sm text-[#191919]">{c.title}</p>
                  <p className="text-[#626262]">
                    {labelCelebrationKind(c.kind)} · {c.localDate} ({c.timezone}) ·{" "}
                    <strong className="text-[#C84400]">
                      {labelCelebrationStatus(c.status)}
                    </strong>
                  </p>
                  {c.messageText && (
                    <p className="text-[#4D4D4D]">{c.messageText}</p>
                  )}
                </div>
                {c.status === "scheduled" && (
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={busyCelId === c.id}
                      onClick={() => void handleDispatchCelebrationNow(c.id)}
                      className="min-h-9 px-2.5 rounded-[10px] bg-[#FFF1E6] border border-[#F3D9C4] text-[#C84400] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <Send className="h-3 w-3" />
                      <span>{isBn ? "এখনই পাঠান" : "Send now"}</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyCelId === c.id}
                      onClick={() => void handleCancelCelebration(c.id)}
                      className="min-h-9 px-2.5 rounded-[10px] bg-white border border-[#EAEAEA] text-[#C62828] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <X className="h-3 w-3" />
                      <span>{isBn ? "বাতিল" : "Cancel"}</span>
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 3. Private Family Expense Ledger (BDT default, exact minor units, independent financial grant) */}
      <section
        data-testid="family-expense-ledger"
        className="bg-white rounded-[24px] border border-[#EAEAEA] p-5 sm:p-6 space-y-4 shadow-[0_4px_16px_rgba(25,25,25,0.03)]"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-bold text-base sm:text-lg text-[#191919] flex items-center gap-2">
              <Wallet className="h-5 w-5 text-[#FF5900]" />
              <span>
                {isBn
                  ? `${parentName}-এর পারিবারিক খরচের হিসাব`
                  : `${parentName}'s Private Family Expense Ledger`}
              </span>
            </h3>
            <p className="text-xs text-[#626262] mt-0.5">
              {isBn
                ? "আলাদা আর্থিক অনুমোদনে পরিচালিত · মুদ্রা আলাদা রাখা হয় · রিইম্বার্সমেন্ট কখনো দ্বিগুণ গণনা হয় না · কোনো অর্থ লেনদেন হয় না।"
                : "Independent financial permission · Currencies kept separate unless explicit rate+date provided · Reimbursements never double-counted."}
            </p>
          </div>

          {!financialBlocked && (
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={expFilterCat}
                onChange={(e) => setExpFilterCat(e.target.value)}
                className="min-h-10 rounded-[12px] bg-[#F6F6F6] border border-[#EAEAEA] px-3 text-xs font-bold text-[#191919]"
              >
                <option value="all">{isBn ? "সব খাত" : "All categories"}</option>
                <option value="medicine">{isBn ? "ওষুধ" : "Medicine"}</option>
                <option value="appointments">{isBn ? "ডাক্তার" : "Appointments"}</option>
                <option value="diagnostics">{isBn ? "পরীক্ষা" : "Diagnostics"}</option>
                <option value="hospital">{isBn ? "হাসপাতাল" : "Hospital"}</option>
                <option value="groceries">{isBn ? "বাজার" : "Groceries"}</option>
                <option value="care">{isBn ? "পরিচর্যা" : "Care"}</option>
                <option value="travel">{isBn ? "যাতায়াত" : "Travel"}</option>
                <option value="custom">{isBn ? "অন্যান্য" : "Custom"}</option>
              </select>

              <a
                href={`/api/caregiver/expenses/csv?parent=${encodeURIComponent(parentId)}`}
                className="min-h-10 px-3.5 rounded-[12px] bg-[#F4F4F4] hover:bg-[#EAEAEA] text-xs font-bold text-[#191919] inline-flex items-center gap-1.5"
              >
                <Download className="h-3.5 w-3.5 text-[#FF5900]" />
                <span>CSV</span>
              </a>

              <button
                type="button"
                data-testid="add-expense-btn"
                onClick={() => setExpOpen(true)}
                className="kivo-primary-cta min-h-10 px-4 rounded-[12px] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{isBn ? "খরচ যোগ করুন" : "Add expense"}</span>
              </button>
            </div>
          )}
        </div>

        {financialBlocked ? (
          <div className="rounded-[16px] kivo-stipple border border-[#EAEAEA] p-4 flex items-start gap-2.5 text-xs sm:text-sm text-[#626262]">
            <Lock className="h-4 w-4 text-[#FF5900] shrink-0 mt-0.5" />
            <div>
              <p className="font-bold text-[#191919]">
                {isBn
                  ? "আর্থিক হিসাবের আলাদা অনুমতি প্রয়োজন"
                  : "Separate Financial sharing permission required"}
              </p>
              <p className="mt-0.5">
                {isBn
                  ? "আর্থিক তথ্য চিকিৎসা অনুমতির সাথে যুক্ত নয় — অভিভাবক নিজে আর্থিক বিভাগ অনুমোদন করলে তবেই হিসাব দেখা যাবে।"
                  : "Financial access is independent of medical access — your parent must explicitly approve Financial sharing."}
              </p>
            </div>
          </div>
        ) : (
          <>
            {/* Exact Currency-Separated Totals */}
            {currencyTotals.length > 0 && (
              <div className="flex flex-wrap gap-3">
                {currencyTotals.map((ct) => (
                  <div
                    key={ct.currency}
                    className="rounded-[16px] bg-[#FFF7F1] border border-[#F3D9C4] px-4 py-3 text-xs space-y-0.5"
                  >
                    <p className="font-bold uppercase tracking-wider text-[#C84400]">
                      {ct.currency} ({ct.expenseCount})
                    </p>
                    <p className="text-lg font-bold text-[#191919]">
                      {formatMinorAmount(ct.totalMinor, ct.currency)}
                    </p>
                    {ct.pendingReimbursementsMinor > 0 && (
                      <p className="text-[11px] text-[#626262]">
                        {isBn ? "বাকি রিইম্বার্সমেন্ট:" : "Pending reimbursements:"}{" "}
                        {formatMinorAmount(
                          ct.pendingReimbursementsMinor,
                          ct.currency
                        )}
                      </p>
                    )}
                    {ct.currency !== "BDT" && ct.convertedBdtMinor !== null && (
                      <p className="text-[11px] text-[#626262]">
                        ≈ {formatMinorAmount(ct.convertedBdtMinor, "BDT")}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}

            {expenses.length === 0 ? (
              <p className="text-xs text-[#626262]">
                {isBn
                  ? "এখনো কোনো পারিবারিক খরচ নথিভুক্ত হয়নি।"
                  : "No expenses recorded yet."}
              </p>
            ) : (
              <div className="space-y-2.5">
                {expenses.map((exp) => (
                  <div
                    key={exp.id}
                    className="rounded-[16px] kivo-stipple border border-[#EAEAEA] p-3.5 space-y-2 text-xs"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="font-bold text-sm text-[#191919] flex items-center gap-1.5">
                          <Receipt className="h-3.5 w-3.5 text-[#FF5900]" />
                          <span>{exp.title}</span>
                        </p>
                        <p className="text-[#626262]">
                          {exp.expenseDate} ·{" "}
                          {exp.category === "custom" && exp.customCategory
                            ? exp.customCategory
                            : labelExpenseCategory(exp.category)}{" "}
                          · {isBn ? "পরিশোধকারী:" : "Paid by:"} {exp.payerName}
                        </p>
                      </div>
                      <span className="text-sm font-extrabold text-[#191919]">
                        {formatMinorAmount(exp.amountMinor, exp.currency)}
                      </span>
                    </div>

                    {exp.contributions.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1 border-t border-[#EAEAEA]">
                        {exp.contributions.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() =>
                              void handleToggleReimbursement(
                                c.id,
                                c.reimbursementStatus
                              )
                            }
                            className={`min-h-8 px-2.5 rounded-full border text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer ${
                              c.reimbursementStatus === "reimbursed"
                                ? "bg-[#FFF1E6] text-[#C84400] border-[#F3D9C4]"
                                : "bg-white text-[#626262] border-[#EAEAEA]"
                            }`}
                          >
                            {c.reimbursementStatus === "reimbursed" && (
                              <Check className="h-3 w-3" />
                            )}
                            <span>
                              {c.contributorName}:{" "}
                              {formatMinorAmount(c.shareMinor, exp.currency)} (
                              {labelReimbursementStatus(c.reimbursementStatus)})
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </section>

      {/* Modal: Schedule Celebration / Greeting */}
      <Modal
        open={celOpen}
        onClose={() => setCelOpen(false)}
        title={isBn ? "শুভেচ্ছা বা উপলক্ষ নির্ধারণ" : "Schedule Celebration / Greeting"}
      >
        <form
          onSubmit={(e) => void handleCreateCelebration(e)}
          className="space-y-3"
        >
          <div className="grid grid-cols-2 gap-3">
            <select
              value={celKind}
              onChange={(e) => setCelKind(e.target.value as CelebrationKind)}
              className="min-h-11 rounded-[12px] bg-[#F6F6F6] border border-[#EAEAEA] px-3 text-sm"
            >
              <option value="eid">{isBn ? "ঈদ" : "Eid"}</option>
              <option value="birthday">{isBn ? "জন্মদিন" : "Birthday"}</option>
              <option value="visit">{isBn ? "বাড়িতে আসা" : "Family visit"}</option>
              <option value="anniversary">{isBn ? "বিবাহবার্ষিকী" : "Anniversary"}</option>
              <option value="scheduled_greeting">
                {isBn ? "নির্ধারিত শুভেচ্ছা" : "Scheduled greeting"}
              </option>
              <option value="milestone">{isBn ? "বিশেষ দিন" : "Milestone"}</option>
            </select>
            <input
              type="date"
              required
              value={celDate}
              onChange={(e) => setCelDate(e.target.value)}
              className="min-h-11 rounded-[12px] bg-[#F6F6F6] border border-[#EAEAEA] px-3 text-sm"
            />
          </div>
          <input
            required
            value={celTitle}
            onChange={(e) => setCelTitle(e.target.value)}
            placeholder={isBn ? "যেমন: ঈদ মোবারক মা *" : "e.g. Eid Mubarak Ma *"}
            className="w-full min-h-11 rounded-[12px] bg-[#F6F6F6] border border-[#EAEAEA] px-3 text-sm"
          />
          <textarea
            rows={2}
            value={celMessage}
            onChange={(e) => setCelMessage(e.target.value)}
            placeholder={isBn ? "শুভেচ্ছা বার্তা..." : "Greeting message..."}
            className="w-full rounded-[12px] bg-[#F6F6F6] border border-[#EAEAEA] p-3 text-sm"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCelOpen(false)}
              className="min-h-11 px-4 rounded-[12px] bg-[#F4F4F4] text-xs font-bold cursor-pointer"
            >
              {isBn ? "বাতিল" : "Cancel"}
            </button>
            <button
              type="submit"
              disabled={savingCel}
              className="kivo-primary-cta min-h-11 px-5 rounded-[12px] text-xs font-bold cursor-pointer"
            >
              {savingCel
                ? isBn
                  ? "সংরক্ষণ হচ্ছে..."
                  : "Saving..."
                : isBn
                  ? "নির্ধারণ করুন"
                  : "Schedule"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: Add Family Expense */}
      <Modal
        open={expOpen}
        onClose={() => setExpOpen(false)}
        title={isBn ? "নতুন পারিবারিক খরচ যোগ করুন" : "Add Family Care Expense"}
      >
        <form
          onSubmit={(e) => void handleCreateExpense(e)}
          className="space-y-3"
        >
          <input
            required
            value={expTitle}
            onChange={(e) => setExpTitle(e.target.value)}
            placeholder={
              isBn
                ? "বিবরণ (যেমন: ডিসেম্বর মাসের ওষুধ) *"
                : "Title (e.g. December pharmacy refill) *"
            }
            className="w-full min-h-11 rounded-[12px] bg-[#F6F6F6] border border-[#EAEAEA] px-3 text-sm"
          />
          <div className="grid grid-cols-2 gap-3">
            <select
              value={expCat}
              onChange={(e) => setExpCat(e.target.value as ExpenseCategory)}
              className="min-h-11 rounded-[12px] bg-[#F6F6F6] border border-[#EAEAEA] px-3 text-sm"
            >
              <option value="medicine">{isBn ? "ওষুধ" : "Medicine"}</option>
              <option value="appointments">{isBn ? "ডাক্তার" : "Appointments"}</option>
              <option value="diagnostics">{isBn ? "পরীক্ষা" : "Diagnostics"}</option>
              <option value="hospital">{isBn ? "হাসপাতাল" : "Hospital"}</option>
              <option value="groceries">{isBn ? "বাজার" : "Groceries"}</option>
              <option value="care">{isBn ? "পরিচর্যা" : "Care"}</option>
              <option value="travel">{isBn ? "যাতায়াত" : "Travel"}</option>
              <option value="custom">{isBn ? "কাস্টম" : "Custom"}</option>
            </select>
            <input
              type="date"
              required
              value={expDate}
              onChange={(e) => setExpDate(e.target.value)}
              className="min-h-11 rounded-[12px] bg-[#F6F6F6] border border-[#EAEAEA] px-3 text-sm"
            />
          </div>
          {expCat === "custom" && (
            <input
              value={expCustomCat}
              onChange={(e) => setExpCustomCat(e.target.value)}
              placeholder={isBn ? "খাতের নাম" : "Custom category name"}
              className="w-full min-h-11 rounded-[12px] bg-[#F6F6F6] border border-[#EAEAEA] px-3 text-sm"
            />
          )}
          <div className="grid grid-cols-3 gap-2">
            <select
              value={expCurrency}
              onChange={(e) => setExpCurrency(e.target.value)}
              className="min-h-11 rounded-[12px] bg-[#F6F6F6] border border-[#EAEAEA] px-2.5 text-sm font-bold"
            >
              <option value="BDT">BDT (৳)</option>
              <option value="GBP">GBP (£)</option>
              <option value="USD">USD ($)</option>
              <option value="CAD">CAD</option>
            </select>
            <input
              type="number"
              step="0.01"
              min="0"
              required
              value={expAmountStr}
              onChange={(e) => setExpAmountStr(e.target.value)}
              placeholder={isBn ? "পরিমাণ *" : "Amount *"}
              className="col-span-2 min-h-11 rounded-[12px] bg-[#F6F6F6] border border-[#EAEAEA] px-3 text-sm"
            />
          </div>
          {expCurrency !== "BDT" && (
            <input
              type="number"
              step="0.01"
              min="0"
              value={expRateStr}
              onChange={(e) => setExpRateStr(e.target.value)}
              placeholder={
                isBn
                  ? `ঐচ্ছিক বিনিময় হার (১ ${expCurrency} = ? টাকা)`
                  : `Optional explicit rate (1 ${expCurrency} = ? BDT)`
              }
              className="w-full min-h-11 rounded-[12px] bg-[#F6F6F6] border border-[#EAEAEA] px-3 text-xs"
            />
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              value={expPayer}
              onChange={(e) => setExpPayer(e.target.value)}
              placeholder={isBn ? "পরিশোধকারী (যেমন: রাফি)" : "Payer (e.g. Rafi)"}
              className="min-h-11 rounded-[12px] bg-[#F6F6F6] border border-[#EAEAEA] px-3 text-sm"
            />
            <input
              value={expContribNames}
              onChange={(e) => setExpContribNames(e.target.value)}
              placeholder={
                isBn
                  ? "অংশীদার (কমা দিয়ে: মীম, রাফি)"
                  : "Contributors (comma-separated: Mim, Rafi)"
              }
              className="min-h-11 rounded-[12px] bg-[#F6F6F6] border border-[#EAEAEA] px-3 text-sm"
            />
          </div>
          <input
            value={expNotes}
            onChange={(e) => setExpNotes(e.target.value)}
            placeholder={isBn ? "নোট (ঐচ্ছিক)" : "Notes (optional)"}
            className="w-full min-h-11 rounded-[12px] bg-[#F6F6F6] border border-[#EAEAEA] px-3 text-sm"
          />
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setExpOpen(false)}
              className="min-h-11 px-4 rounded-[12px] bg-[#F4F4F4] text-xs font-bold cursor-pointer"
            >
              {isBn ? "বাতিল" : "Cancel"}
            </button>
            <button
              type="submit"
              disabled={savingExp}
              className="kivo-primary-cta min-h-11 px-5 rounded-[12px] text-xs font-bold cursor-pointer"
            >
              {savingExp
                ? isBn
                  ? "সংরক্ষণ হচ্ছে..."
                  : "Saving..."
                : isBn
                  ? "হিসাবে যোগ করুন"
                  : "Save expense"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
