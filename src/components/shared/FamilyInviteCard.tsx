"use client";

import React, { useState } from "react";
import {
  Check,
  Copy,
  Link2,
  LogOut,
  QrCode,
  RefreshCw,
  Trash2,
  UserPlus,
} from "lucide-react";
import type {
  FamilyPool,
  PoolInvitation,
  PoolMembership,
  UserRole,
} from "@/lib/domain/types";
import { useShongi } from "@/lib/store";

export function FamilyInviteCard({
  pool,
  memberships,
  invitations,
  userRole,
}: {
  pool: FamilyPool | null;
  memberships: PoolMembership[];
  invitations: PoolInvitation[];
  userRole: UserRole;
}) {
  const { refreshSessionAndData, notify, sessionProfile } = useShongi();
  const isBn = sessionProfile?.language === "bn";

  const [poolNameInput, setPoolNameInput] = useState("");
  const [intendedRole, setIntendedRole] = useState<UserRole>(
    userRole === "guardian" ? "caregiver" : "guardian"
  );
  const [relationshipHint, setRelationshipHint] = useState(
    userRole === "guardian" ? "Daughter" : "Ma"
  );
  const [inviteeName, setInviteeName] = useState("");
  const [isBound, setIsBound] = useState(true);
  const [creatingPool, setCreatingPool] = useState(false);
  const [creatingInvite, setCreatingInvite] = useState(false);
  const [generatedInvite, setGeneratedInvite] = useState<{
    inviteUrl: string;
    rawCode: string;
    qrSvg: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  async function handleCreatePool(e: React.FormEvent) {
    e.preventDefault();
    setCreatingPool(true);
    try {
      const res = await fetch("/api/pools", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name:
            poolNameInput.trim() ||
            `${sessionProfile?.displayName || "Family"}'s Family Pool`,
        }),
      });
      if (res.ok) {
        setPoolNameInput("");
        await refreshSessionAndData();
        notify(isBn ? "ফ্যামিলি পুল তৈরি হয়েছে।" : "Family Pool created.");
      }
    } finally {
      setCreatingPool(false);
    }
  }

  async function handleCreateInvite(e: React.FormEvent) {
    e.preventDefault();
    setCreatingInvite(true);
    try {
      const res = await fetch("/api/invites", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          intendedRole,
          relationshipHint,
          inviteeNameHint: inviteeName.trim(),
          isBound,
          poolNameIfCreating:
            poolNameInput.trim() ||
            `${sessionProfile?.displayName || "Family"}'s Family Pool`,
        }),
      });
      const data = (await res.json()) as {
        inviteUrl?: string;
        rawCode?: string;
        qrSvg?: string;
        error?: string;
      };
      if (!res.ok) {
        notify(data.error || "Could not create invitation.");
        return;
      }
      if (data.inviteUrl && data.rawCode && data.qrSvg) {
        setGeneratedInvite({
          inviteUrl: data.inviteUrl,
          rawCode: data.rawCode,
          qrSvg: data.qrSvg,
        });
      }
      setInviteeName("");
      await refreshSessionAndData();
    } finally {
      setCreatingInvite(false);
    }
  }

  async function handleResend(id: string) {
    const res = await fetch(`/api/invites/${id}/resend`, { method: "POST" });
    const data = (await res.json()) as {
      inviteUrl?: string;
      rawCode?: string;
      qrSvg?: string;
    };
    if (res.ok && data.inviteUrl && data.rawCode && data.qrSvg) {
      setGeneratedInvite({
        inviteUrl: data.inviteUrl,
        rawCode: data.rawCode,
        qrSvg: data.qrSvg,
      });
      notify(isBn ? "নতুন কোড ও লিংক তৈরি হয়েছে।" : "Rotated invite link and code.");
      await refreshSessionAndData();
    }
  }

  async function handleRevoke(id: string) {
    await fetch(`/api/invites/${id}/revoke`, { method: "POST" });
    await refreshSessionAndData();
    notify(isBn ? "আমন্ত্রণ বাতিল করা হয়েছে।" : "Invitation revoked.");
  }

  async function handleConfirmClaim(id: string, approve: boolean) {
    await fetch(`/api/invites/${id}/confirm`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ approve }),
    });
    await refreshSessionAndData();
  }

  async function handleLeavePool() {
    await fetch("/api/pools/leave", { method: "POST" });
    setGeneratedInvite(null);
    await refreshSessionAndData();
    notify(isBn ? "ফ্যামিলি পুল ছেড়ে দেওয়া হয়েছে।" : "Left Family Pool.");
  }

  async function copyText(val: string) {
    try {
      await navigator.clipboard.writeText(val);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      notify(val);
    }
  }

  return (
    <div className="space-y-5">
      {!pool ? (
        <section className="shongi-peach-card rounded-[20px] p-5 space-y-4">
          <h2 className="font-serif text-xl font-semibold text-ink">
            {isBn ? "ফ্যামিলি পুল শুরু করুন" : "Start a Family Pool"}
          </h2>
          <p className="text-sm sm:text-base text-ink-secondary">
            {isBn
              ? "একটি ফ্যামিলি পুল তৈরি করে বাবা-মা ও সন্তানদের আমন্ত্রণ জানান।"
              : "Create a shared Family Pool so parents and adult children can connect safely."}
          </p>
          <form onSubmit={(e) => void handleCreatePool(e)} className="flex flex-col sm:flex-row gap-2.5">
            <input
              value={poolNameInput}
              onChange={(e) => setPoolNameInput(e.target.value)}
              placeholder={isBn ? "যেমন: রহমান পরিবার" : "e.g. Rahman Family Care"}
              className="flex-1 min-h-12 rounded-2xl bg-surface border border-border-soft px-4 text-base text-ink"
            />
            <button
              type="submit"
              disabled={creatingPool}
              data-testid="create-pool-btn"
              className="min-h-12 px-5 rounded-2xl bg-brand text-white font-bold cursor-pointer shrink-0"
            >
              {creatingPool
                ? "..."
                : isBn
                  ? "পুল তৈরি করুন"
                  : "Create Family Pool"}
            </button>
          </form>
        </section>
      ) : (
        <section className="shongi-card rounded-[20px] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-extrabold uppercase tracking-wider text-brand">
                {isBn ? "সক্রিয় ফ্যামিলি পুল" : "Active Family Pool"}
              </p>
              <h2 className="font-serif text-xl sm:text-2xl font-semibold text-ink">
                {pool.name}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => void handleLeavePool()}
              className="min-h-11 px-4 rounded-full bg-canvas border border-border-soft text-xs font-bold text-ink-secondary hover:text-danger inline-flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
              <span>{isBn ? "পুল ছাড়ুন" : "Leave Pool"}</span>
            </button>
          </div>

          <div className="flex flex-wrap gap-2">
            {memberships.map((m) => (
              <span
                key={m.id}
                className="px-3.5 py-2 rounded-2xl bg-canvas border border-border-soft text-sm font-bold text-ink inline-flex items-center gap-2"
              >
                <span>{m.fullName || m.displayName}</span>
                <span className="text-xs px-2 py-0.5 rounded-full bg-peach text-brand-ink">
                  {m.relationshipLabel || m.memberRole}
                </span>
              </span>
            ))}
          </div>
        </section>
      )}

      {/* Bidirectional Invite Generator */}
      <section className="shongi-card rounded-[20px] p-5 space-y-4">
        <div className="flex items-center gap-2">
          <UserPlus className="h-5 w-5 text-brand" />
          <h3 className="font-serif text-xl font-semibold text-ink">
            {isBn ? "পরিবারের সদস্যকে আমন্ত্রণ জানান" : "Invite a Family Member"}
          </h3>
        </div>

        <form onSubmit={(e) => void handleCreateInvite(e)} className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-sm font-bold text-ink">
                {isBn ? "কাকে আমন্ত্রণ করছেন?" : "Who are you inviting?"}
              </span>
              <select
                value={intendedRole}
                onChange={(e) => {
                  const r = e.target.value as UserRole;
                  setIntendedRole(r);
                  setRelationshipHint(r === "guardian" ? "Ma" : "Daughter");
                }}
                data-testid="invite-role-select"
                className="w-full min-h-12 rounded-2xl bg-canvas border border-border-soft px-3.5 text-sm font-bold text-ink"
              >
                <option value="caregiver">
                  {isBn ? "যত্নকারী (মেয়ে / ছেলে)" : "Caregiver (Daughter / Son)"}
                </option>
                <option value="guardian">
                  {isBn ? "অভিভাবক (মা / বাবা)" : "Guardian (Mother / Father)"}
                </option>
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-sm font-bold text-ink">
                {isBn ? "সম্পর্ক" : "Relationship"}
              </span>
              <input
                value={relationshipHint}
                onChange={(e) => setRelationshipHint(e.target.value)}
                placeholder={intendedRole === "guardian" ? "Ma / Baba" : "Daughter / Son"}
                className="w-full min-h-12 rounded-2xl bg-canvas border border-border-soft px-3.5 text-sm text-ink"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
            <label className="block space-y-1">
              <span className="text-sm font-bold text-ink">
                {isBn ? "নাম (ঐচ্ছিক)" : "Person's name (optional)"}
              </span>
              <input
                value={inviteeName}
                onChange={(e) => setInviteeName(e.target.value)}
                placeholder={isBn ? "যেমন: ফারিয়া" : "e.g. Faria"}
                className="w-full min-h-12 rounded-2xl bg-canvas border border-border-soft px-3.5 text-sm text-ink"
              />
            </label>

            <label className="flex items-center gap-2 min-h-12 px-3 rounded-2xl bg-canvas border border-border-soft cursor-pointer">
              <input
                type="checkbox"
                checked={isBound}
                onChange={(e) => setIsBound(e.target.checked)}
                className="h-4 w-4 accent-[#FF5900]"
              />
              <span className="text-xs sm:text-sm font-semibold text-ink">
                {isBn
                  ? "সরাসরি এক-ট্যাপে যুক্ত হবে"
                  : "Direct bound invite (otherwise requires my confirmation)"}
              </span>
            </label>
          </div>

          <button
            type="submit"
            disabled={creatingInvite}
            data-testid="generate-invite-btn"
            className="w-full min-h-13 rounded-2xl bg-brand hover:bg-brand-hover text-white font-bold text-base cursor-pointer"
          >
            {creatingInvite
              ? "..."
              : isBn
                ? "আমন্ত্রণ লিংক, QR ও কোড তৈরি করুন"
                : "Generate Invite Link, QR & Code"}
          </button>
        </form>

        {generatedInvite && (
          <div
            data-testid="generated-invite-box"
            className="rounded-2xl bg-peach border border-[#EBC9AF] p-4 space-y-3"
          >
            <div className="flex flex-col sm:flex-row items-center gap-4">
              <div
                aria-label="Invitation QR code"
                className="bg-white p-2.5 rounded-2xl border border-border-soft shrink-0"
                dangerouslySetInnerHTML={{ __html: generatedInvite.qrSvg }}
              />
              <div className="space-y-2 min-w-0 flex-1 w-full">
                <div>
                  <p className="text-xs font-extrabold uppercase text-brand-ink flex items-center gap-1">
                    <QrCode className="h-3.5 w-3.5" />
                    <span>{isBn ? "আমন্ত্রণ কোড" : "Manual Invite Code"}</span>
                  </p>
                  <p
                    data-testid="generated-invite-code"
                    className="text-xl font-mono font-extrabold tracking-widest text-ink"
                  >
                    {generatedInvite.rawCode}
                  </p>
                </div>

                <div>
                  <p className="text-xs font-bold text-ink-secondary flex items-center gap-1">
                    <Link2 className="h-3.5 w-3.5" />
                    <span>{isBn ? "শেয়ার লিংক" : "Deep Link"}</span>
                  </p>
                  <p
                    data-testid="generated-invite-url"
                    className="text-xs font-mono break-all text-ink bg-white rounded-xl p-2 border border-border-soft"
                  >
                    {generatedInvite.inviteUrl}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void copyText(generatedInvite.inviteUrl)}
                    className="min-h-11 px-4 rounded-full bg-brand text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                    <span>{isBn ? "লিংক কপি করুন" : "Copy Link"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void copyText(generatedInvite.rawCode)}
                    className="min-h-11 px-4 rounded-full bg-surface border border-border-soft text-ink text-xs font-bold cursor-pointer"
                  >
                    {isBn ? "কোড কপি" : "Copy Code"}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Pending & Awaiting Approval Invitations */}
        {invitations.length > 0 && (
          <div className="space-y-2.5 pt-2 border-t border-border-soft">
            <h4 className="text-sm font-extrabold text-ink-secondary">
              {isBn ? "আমন্ত্রণের অবস্থা" : "Invitations"}
            </h4>
            {invitations.map((inv) => (
              <div
                key={inv.id}
                className="rounded-2xl bg-canvas border border-border-soft p-3.5 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="font-bold text-sm text-ink">
                    {inv.inviteeNameHint || inv.relationshipHint || inv.intendedRole} ·{" "}
                    <span className="text-brand">{inv.status}</span>
                  </p>
                  <p className="text-xs text-ink-muted">
                    Role: {inv.intendedRole} · Expires{" "}
                    {new Date(inv.expiresAt).toLocaleDateString()}
                  </p>
                  {inv.status === "awaiting_inviter_approval" &&
                    inv.claimedByName && (
                      <p className="text-xs font-bold text-brand mt-1">
                        {isBn
                          ? `${inv.claimedByName} যোগ দিতে অনুরোধ করেছেন`
                          : `${inv.claimedByName} claimed this link`}
                      </p>
                    )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {inv.status === "awaiting_inviter_approval" &&
                    inv.inviterId === sessionProfile?.id && (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleConfirmClaim(inv.id, true)}
                          className="min-h-11 px-3.5 rounded-full bg-brand text-white text-xs font-bold cursor-pointer"
                        >
                          {isBn ? "নিশ্চিত করুন" : "Confirm Join"}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleConfirmClaim(inv.id, false)}
                          className="min-h-11 px-3.5 rounded-full bg-danger-soft text-danger text-xs font-bold cursor-pointer"
                        >
                          {isBn ? "বাতিল" : "Reject"}
                        </button>
                      </>
                    )}
                  {(inv.status === "pending" || inv.status === "expired") &&
                    inv.inviterId === sessionProfile?.id && (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleResend(inv.id)}
                          aria-label="Resend and rotate invite"
                          className="min-h-11 px-3 rounded-full bg-surface border border-border-soft text-xs font-bold text-ink inline-flex items-center gap-1 cursor-pointer"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                          <span>{isBn ? "নতুন কোড" : "Rotate & Resend"}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleRevoke(inv.id)}
                          aria-label="Revoke invite"
                          className="min-h-11 px-3 rounded-full bg-danger-soft text-danger text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>{isBn ? "বাতিল" : "Revoke"}</span>
                        </button>
                      </>
                    )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
