"use client";

import React, { useCallback, useEffect, useState } from "react";
import { FileText, Lock, ShieldCheck, ShieldOff } from "lucide-react";

interface ShareRow {
  id: string;
  recipientLabel: string;
  createdByName?: string | null;
  includedSections: string[];
  dateFrom: string;
  dateTo: string;
  parentAuthorized: boolean;
  expiresAtUtc: string;
  revokedAtUtc: string | null;
}

const SECTION_LABELS: Record<string, { en: string; bn: string }> = {
  medicines: { en: "Medicines", bn: "ওষুধ" },
  readings: { en: "Health readings", bn: "স্বাস্থ্য মাপ" },
  allergies: { en: "Allergies", bn: "অ্যালার্জি" },
  symptoms: { en: "Symptoms", bn: "উপসর্গ" },
  appointments: { en: "Appointments", bn: "অ্যাপয়েন্টমেন্ট" },
  prescriptions: { en: "Prescriptions", bn: "প্রেসক্রিপশন" },
};

/**
 * Phase 8 — Parent-side approval for doctor-visit summaries prepared by family.
 * Nothing can be opened by a clinician until the parent taps "Allow".
 */
export function DoctorVisitShareRequests({
  guardianId,
  lang,
}: {
  guardianId: string;
  lang: "en" | "bn";
}) {
  const isBn = lang === "bn";
  const [shares, setShares] = useState<ShareRow[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/caregiver/doctor-visit?parent=${encodeURIComponent(guardianId)}`,
        { cache: "no-store" }
      );
      if (!res.ok) return;
      const data = (await res.json()) as { shares?: ShareRow[] };
      const nowMs = Date.now();
      setShares(
        (data.shares ?? []).filter(
          (s) => !s.revokedAtUtc && Date.parse(s.expiresAtUtc) > nowMs
        )
      );
    } catch {
      // Offline: keep the last known list
    }
  }, [guardianId]);

  useEffect(() => {
    let active = true;
    const t = setTimeout(() => {
      if (active) void load();
    }, 0);
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [load]);

  async function act(shareId: string, action: "authorize" | "revoke") {
    setBusyId(shareId);
    setError(null);
    try {
      const res = await fetch("/api/caregiver/doctor-visit", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ shareId, action }),
      });
      if (!res.ok) throw new Error(String(res.status));
      await load();
    } catch {
      setError(
        isBn
          ? "সংরক্ষণ করা যায়নি। ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন।"
          : "Could not save. Check your connection and try again."
      );
    } finally {
      setBusyId(null);
    }
  }

  if (shares.length === 0) return null;

  const fmtDate = (iso: string) =>
    new Intl.DateTimeFormat(isBn ? "bn-BD" : "en-GB", {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(iso));

  return (
    <section
      aria-labelledby="dv-share-heading"
      className="shongi-card rounded-[20px] p-5 space-y-4"
      data-testid="doctor-visit-share-requests"
    >
      <div className="flex items-center gap-2">
        <FileText className="h-5 w-5 text-brand" aria-hidden="true" />
        <h2 id="dv-share-heading" className="font-serif text-xl font-semibold text-ink">
          {isBn ? "ডাক্তারের জন্য সারসংক্ষেপ" : "Doctor-visit summaries"}
        </h2>
      </div>
      <p className="text-sm sm:text-base text-ink-secondary">
        {isBn
          ? "আপনি অনুমতি না দেওয়া পর্যন্ত কেউ এই সারসংক্ষেপ খুলতে পারবে না।"
          : "Nobody can open these summaries until you allow it."}
      </p>
      {error && (
        <p role="alert" className="rounded-xl bg-danger-soft text-danger px-3 py-2 text-sm font-bold">
          {error}
        </p>
      )}
      <ul className="space-y-3">
        {shares.map((s) => (
          <li
            key={s.id}
            className="rounded-2xl bg-canvas border border-border-soft p-4 space-y-3"
          >
            <div className="space-y-1">
              <p className="font-bold text-ink text-base sm:text-lg break-words">
                {isBn
                  ? `${s.createdByName || "পরিবারের সদস্য"} — ${s.recipientLabel || "ডাক্তার"}-এর জন্য`
                  : `${s.createdByName || "A family member"} — for ${s.recipientLabel || "a clinician"}`}
              </p>
              <p className="text-sm text-ink-secondary break-words">
                {s.includedSections
                  .map((k) => SECTION_LABELS[k]?.[lang] ?? k)
                  .join(", ")}
              </p>
              <p className="text-xs sm:text-sm text-ink-secondary">
                {isBn ? "মেয়াদ শেষ: " : "Expires: "}
                {fmtDate(s.expiresAtUtc)}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {!s.parentAuthorized ? (
                <button
                  type="button"
                  disabled={busyId === s.id}
                  onClick={() => void act(s.id, "authorize")}
                  className="min-h-12 px-4 rounded-full bg-brand text-white text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                  <span>{isBn ? "শেয়ার করার অনুমতি দিন" : "Allow sharing"}</span>
                </button>
              ) : (
                <span className="min-h-12 px-4 rounded-full bg-peach-soft text-ink text-sm font-bold inline-flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-brand" aria-hidden="true" />
                  <span>{isBn ? "অনুমতি দেওয়া হয়েছে" : "Allowed"}</span>
                </span>
              )}
              <button
                type="button"
                disabled={busyId === s.id}
                onClick={() => void act(s.id, "revoke")}
                className="min-h-12 px-4 rounded-full bg-danger-soft text-danger text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <ShieldOff className="h-4 w-4" aria-hidden="true" />
                <span>
                  {s.parentAuthorized
                    ? isBn
                      ? "শেয়ার বন্ধ করুন"
                      : "Stop sharing"
                    : isBn
                      ? "না, ধন্যবাদ"
                      : "Decline"}
                </span>
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

interface VaultSummaryRow {
  id: string;
  title: string;
  category: string;
  documentDate: string | null;
  sharedWithCaregivers: boolean;
}

/**
 * P1-8 — Parent-controlled per-document sharing toggle for Private Health Vault files.
 * Hiding a document cuts off caregiver listing and signed URL access immediately.
 */
export function ParentVaultPrivacyCard({
  guardianId,
  lang,
}: {
  guardianId: string;
  lang: "en" | "bn";
}) {
  const isBn = lang === "bn";
  const [docs, setDocs] = useState<VaultSummaryRow[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/caregiver/vault?parent=${encodeURIComponent(guardianId)}`,
        { cache: "no-store" }
      );
      if (!res.ok) return;
      const data = (await res.json()) as { documents?: VaultSummaryRow[] };
      setDocs(data.documents ?? []);
    } catch {
      // keep last known list when offline
    }
  }, [guardianId]);

  useEffect(() => {
    let active = true;
    const t = setTimeout(() => {
      if (active) void load();
    }, 0);
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [load]);

  async function toggleSharing(doc: VaultSummaryRow) {
    setBusyId(doc.id);
    setError(null);
    try {
      const res = await fetch("/api/caregiver/vault", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          documentId: doc.id,
          sharedWithCaregivers: !doc.sharedWithCaregivers,
        }),
      });
      if (!res.ok) throw new Error(String(res.status));
      await load();
    } catch {
      setError(
        isBn
          ? "গোপনীয়তা পরিবর্তন করা যায়নি। আবার চেষ্টা করুন।"
          : "Could not update document privacy. Please try again."
      );
    } finally {
      setBusyId(null);
    }
  }

  if (docs.length === 0) return null;

  return (
    <section
      aria-labelledby="vault-privacy-heading"
      data-testid="parent-vault-privacy-card"
      className="shongi-card rounded-[20px] p-5 space-y-4"
    >
      <div className="flex items-center gap-2">
        <Lock className="h-5 w-5 text-brand" aria-hidden="true" />
        <h2 id="vault-privacy-heading" className="font-serif text-xl font-semibold text-ink">
          {isBn ? "স্বাস্থ্য ভল্টের নথি ও গোপনীয়তা" : "Health Vault Document Privacy"}
        </h2>
      </div>
      <p className="text-sm sm:text-base text-ink-secondary">
        {isBn
          ? "কোনো নথি ব্যক্তিগত করলে পরিবার সাথে সাথে সেটি দেখতে বা ডাউনলোড করতে পারবে না।"
          : "Marking a document private blocks caregiver viewing and signed downloads immediately."}
      </p>
      {error && (
        <p role="alert" className="rounded-xl bg-danger-soft text-danger px-3 py-2 text-sm font-bold">
          {error}
        </p>
      )}
      <ul className="space-y-2.5">
        {docs.map((doc) => (
          <li
            key={doc.id}
            className="rounded-2xl bg-canvas border border-border-soft p-3.5 flex flex-wrap items-center justify-between gap-3"
          >
            <div className="min-w-0">
              <p className="font-bold text-ink text-sm sm:text-base break-words">
                {doc.title}
              </p>
              <p className="text-xs text-ink-secondary">
                {doc.sharedWithCaregivers
                  ? isBn
                    ? "অনুমোদিত পরিবারের সাথে শেয়ারকৃত"
                    : "Shared with approved caregivers"
                  : isBn
                    ? "শুধুমাত্র আপনার জন্য ব্যক্তিগত"
                    : "Private to you only"}
              </p>
            </div>
            <button
              type="button"
              disabled={busyId === doc.id}
              onClick={() => void toggleSharing(doc)}
              className={`min-h-11 px-4 rounded-full text-xs sm:text-sm font-bold cursor-pointer disabled:opacity-50 ${
                doc.sharedWithCaregivers
                  ? "bg-danger-soft text-danger"
                  : "bg-brand text-white"
              }`}
            >
              {doc.sharedWithCaregivers
                ? isBn
                  ? "ব্যক্তিগত করুন"
                  : "Make private"
                : isBn
                  ? "পরিবারের সাথে শেয়ার করুন"
                  : "Share with family"}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
