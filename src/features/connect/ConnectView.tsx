"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Phone,
  Plus,
  ShieldCheck,
  ShieldOff,
  Trash2,
  Users,
} from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { FamilyInviteCard } from "@/components/shared/FamilyInviteCard";
import { Modal } from "@/components/ui/Modal";
import type { GuardianSharingGrant } from "@/lib/domain/types";
import { safeTelHref } from "@/lib/format";
import { t } from "@/lib/i18n";
import { useShongi } from "@/lib/store";
import {
  DoctorVisitShareRequests,
  ParentVaultPrivacyCard,
} from "./DoctorVisitShareRequests";

export function ConnectView() {
  const {
    sessionProfile,
    guardianData,
    refreshSessionAndData,
    notify,
  } = useShongi();

  const lang = sessionProfile?.language ?? "en";
  const isBn = lang === "bn";
  const dict = t(lang);

  const [addContactOpen, setAddContactOpen] = useState(false);
  const [cName, setCName] = useState("");
  const [cRel, setCRel] = useState("Daughter");
  const [cPhone, setCPhone] = useState("");

  const grants = guardianData?.grants ?? [];
  const contacts = guardianData?.emergencyContacts ?? [];

  async function patchGrant(
    grant: GuardianSharingGrant,
    patch: Partial<{
      status: "approved" | "revoked";
      shareMedicines: boolean;
      shareMeals: boolean;
      shareGames: boolean;
      shareCheckIns: boolean;
      shareEmergency: boolean;
    }>
  ) {
    const res = await fetch(`/api/grants/${grant.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    if (res.ok) {
      await refreshSessionAndData();
      notify(
        patch.status === "revoked"
          ? isBn
            ? "অনুমতি সাথে সাথে বাতিল করা হয়েছে।"
            : "Access revoked immediately."
          : isBn
            ? "অনুমতি সংরক্ষিত হয়েছে।"
            : "Sharing preferences saved."
      );
    } else {
      notify(
        isBn
          ? "সংরক্ষণ করা যায়নি। আবার চেষ্টা করুন।"
          : "Could not save. Please try again."
      );
    }
  }

  async function handleAddContact(e: React.FormEvent) {
    e.preventDefault();
    if (!cName.trim() || !cPhone.trim()) return;
    const res = await fetch("/api/guardian/emergency-contacts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: cName.trim(),
        relationship: cRel.trim(),
        phone: cPhone.trim(),
        isPrimary: contacts.length === 0,
      }),
    }).catch(() => null);
    if (!res?.ok) {
      notify(
        isBn
          ? "যোগাযোগ সংরক্ষণ করা যায়নি। আবার চেষ্টা করুন।"
          : "Could not save this contact. Please try again."
      );
      return;
    }
    setCName("");
    setCPhone("");
    setAddContactOpen(false);
    await refreshSessionAndData();
  }

  async function handleDeleteContact(id: string) {
    await fetch(
      `/api/guardian/emergency-contacts?id=${encodeURIComponent(id)}`,
      { method: "DELETE" }
    );
    await refreshSessionAndData();
  }

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-serif text-[clamp(1.65rem,6vw,2.25rem)] font-semibold text-ink">
              {dict.connect.title}
            </h1>
            <p className="text-sm sm:text-base text-ink-secondary">
              {isBn
                ? "কোন পরিবারের সদস্য কী তথ্য দেখতে পাবেন তা আপনি নিজেই ঠিক করেন।"
                : "Invite family members and decide exactly which categories each caregiver can view."}
            </p>
          </div>
          <Link
            href="/join"
            className="min-h-12 px-4 rounded-full bg-surface border border-border-soft text-sm font-bold text-ink inline-flex items-center gap-1.5 hover:bg-peach"
          >
            <Users className="h-4 w-4 text-brand" />
            <span>{isBn ? "কোড দিয়ে যোগ দিন" : "Enter Invite Code"}</span>
          </Link>
        </div>

        {sessionProfile?.role === "guardian" && (
          <>
            <DoctorVisitShareRequests guardianId={sessionProfile.id} lang={lang} />
            <ParentVaultPrivacyCard guardianId={sessionProfile.id} lang={lang} />
          </>
        )}

        {/* Per-Caregiver Explicit Approval & Consent Management */}
        <section className="shongi-card rounded-[20px] p-5 space-y-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-brand" />
            <h2 className="font-serif text-xl font-semibold text-ink">
              {isBn
                ? "কেয়ারগিভার অনুমোদন ও তথ্য শেয়ার নিয়ন্ত্রণ"
                : "Caregiver Approvals & Sharing Categories"}
            </h2>
          </div>

          {grants.length === 0 ? (
            <p className="text-sm sm:text-base text-ink-secondary">
              {isBn
                ? "এখনো কোনো সন্তান বা কেয়ারগিভার ফ্যামিলি পুলে যুক্ত হননি। নিচের ফর্ম থেকে আমন্ত্রণ জানান।"
                : "No caregivers have joined your Family Pool yet. Send an invite below whenever you are ready."}
            </p>
          ) : (
            <div className="space-y-4">
              {grants.map((grant) => (
                <div
                  key={grant.id}
                  data-testid={`consent-card-${grant.caregiverId}`}
                  className="rounded-2xl bg-canvas border border-border-soft p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-bold text-lg text-ink">
                        {grant.caregiverName}
                      </p>
                      <p className="text-xs sm:text-sm text-ink-secondary">
                        {grant.caregiverRelationship || "Caregiver"} ·{" "}
                        <span
                          className={`font-bold ${
                            grant.status === "approved"
                              ? "text-brand"
                              : grant.status === "revoked"
                                ? "text-danger"
                                : "text-accent"
                          }`}
                        >
                          {grant.status === "approved"
                            ? dict.consent.approved
                            : grant.status === "revoked"
                              ? dict.consent.revoked
                              : dict.consent.pending}
                        </span>
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {grant.status !== "approved" && (
                        <button
                          type="button"
                          data-testid={`approve-grant-${grant.caregiverId}`}
                          onClick={() =>
                            void patchGrant(grant, { status: "approved" })
                          }
                          className="min-h-11 px-4 rounded-full bg-brand text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <CheckCircle2 className="h-4 w-4" />
                          <span>{dict.consent.approve}</span>
                        </button>
                      )}
                      {grant.status !== "revoked" && (
                        <button
                          type="button"
                          data-testid={`revoke-grant-${grant.caregiverId}`}
                          onClick={() =>
                            void patchGrant(grant, { status: "revoked" })
                          }
                          className="min-h-11 px-4 rounded-full bg-danger-soft text-danger text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <ShieldOff className="h-4 w-4" />
                          <span>{dict.consent.revoke}</span>
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-sm">
                    {(
                      [
                        ["shareMedicines", dict.consent.medicines],
                        ["shareMeals", dict.consent.meals],
                        ["shareGames", dict.consent.games],
                        ["shareCheckIns", dict.consent.check_ins],
                        ["shareEmergency", dict.consent.emergency],
                      ] as const
                    ).map(([field, label]) => (
                      <label
                        key={field}
                        className="flex items-center gap-2.5 bg-surface rounded-xl border border-border-soft p-3 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={grant[field]}
                          onChange={(e) =>
                            void patchGrant(grant, {
                              [field]: e.target.checked,
                            })
                          }
                          className="h-4 w-4 accent-[#FF5900]"
                        />
                        <span className="font-semibold text-ink">{label}</span>
                      </label>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Bidirectional Pool & Invitation Manager */}
        <FamilyInviteCard
          pool={guardianData?.pool ?? null}
          memberships={guardianData?.memberships ?? []}
          invitations={guardianData?.pendingInvitations ?? []}
          userRole="guardian"
        />

        {/* Emergency & Trusted Call Contacts */}
        <section className="shongi-card rounded-[20px] p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-serif text-xl font-semibold text-ink">
              {isBn ? "বিশ্বস্ত জরুরি ও ফোন পরিচিতি" : "Trusted Phone Contacts"}
            </h2>
            <button
              type="button"
              onClick={() => setAddContactOpen(true)}
              className="min-h-11 px-4 rounded-full bg-brand text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>{dict.connect.addMore}</span>
            </button>
          </div>

          {contacts.length === 0 ? (
            <p className="text-sm text-ink-secondary">
              {isBn
                ? "সরাসরি কল করার জন্য একজন বিশ্বস্ত পরিবারের সদস্যের নম্বর যোগ করুন।"
                : "Add a trusted family phone number for 1-tap calling."}
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {contacts.map((c) => (
                <div
                  key={c.id}
                  className="rounded-2xl bg-canvas border border-border-soft p-3.5 flex items-center justify-between gap-2"
                >
                  <a
                    href={safeTelHref(c.phone) || undefined}
                    className="flex items-center gap-3 min-w-0 flex-1"
                  >
                    <span className="h-11 w-11 rounded-full bg-peach text-brand font-bold flex items-center justify-center shrink-0">
                      <Phone className="h-5 w-5" />
                    </span>
                    <div className="min-w-0">
                      <p className="font-bold text-base text-ink truncate">
                        {c.name}
                      </p>
                      <p className="text-xs text-ink-secondary truncate">
                        {c.relationship || "Family"} · {c.phone}
                      </p>
                    </div>
                  </a>
                  <button
                    type="button"
                    onClick={() => void handleDeleteContact(c.id)}
                    aria-label={`Remove ${c.name}`}
                    className="min-h-11 min-w-11 rounded-full hover:bg-danger-soft text-ink-muted hover:text-danger flex items-center justify-center cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <Modal
        open={addContactOpen}
        onClose={() => setAddContactOpen(false)}
        title={isBn ? "জরুরি ফোন পরিচিতি যোগ করুন" : "Add Phone Contact"}
      >
        <form onSubmit={(e) => void handleAddContact(e)} className="space-y-4">
          <label className="block space-y-1">
            <span className="text-sm font-bold text-ink">
              {isBn ? "নাম" : "Name"}
            </span>
            <input
              required
              value={cName}
              onChange={(e) => setCName(e.target.value)}
              className="w-full min-h-12 rounded-2xl bg-canvas border border-border-soft px-4 text-base text-ink"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-sm font-bold text-ink">
              {isBn ? "সম্পর্ক" : "Relationship"}
            </span>
            <input
              value={cRel}
              onChange={(e) => setCRel(e.target.value)}
              className="w-full min-h-12 rounded-2xl bg-canvas border border-border-soft px-4 text-base text-ink"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-sm font-bold text-ink">
              {isBn ? "ফোন নম্বর" : "Phone"}
            </span>
            <input
              required
              type="tel"
              value={cPhone}
              onChange={(e) => setCPhone(e.target.value)}
              placeholder="+880 17..."
              className="w-full min-h-12 rounded-2xl bg-canvas border border-border-soft px-4 text-base text-ink"
            />
          </label>
          <button
            type="submit"
            className="w-full min-h-13 rounded-2xl bg-brand text-white font-bold cursor-pointer"
          >
            {dict.common.save}
          </button>
        </form>
      </Modal>
    </AppShell>
  );
}
