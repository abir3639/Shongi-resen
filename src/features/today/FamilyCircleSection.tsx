"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Camera,
  Heart,
  MessageCircle,
  Mic,
  Phone,
  UserPlus,
} from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import type {
  AppLanguage,
  FamilyCircleMember,
  FamilyMomentType,
} from "@/lib/domain/types";
import { safeTelHref } from "@/lib/format";
import { getInitials } from "./media-utils";
import styles from "./TodayExperience.module.css";

interface FamilyCircleSectionProps {
  lang: AppLanguage;
  members: FamilyCircleMember[];
  emergencyContacts: {
    id: string;
    name: string;
    relationship: string;
    phone: string;
  }[];
  connectHref?: string;
  onStartMoment: (recipientId: string, type: FamilyMomentType) => void;
  onCallMember: (memberName: string) => void;
}

export function FamilyCircleSection({
  lang,
  members,
  emergencyContacts,
  connectHref = "/connect",
  onStartMoment,
  onCallMember,
}: FamilyCircleSectionProps) {
  const isBn = lang === "bn";
  const [selected, setSelected] = useState<FamilyCircleMember | null>(null);

  return (
    <section
      aria-labelledby="family-circle-heading"
      data-testid="family-circle-section"
      className={`${styles.enterUp} ${styles.stagger3} bg-white rounded-[24px] border border-[#EAEAEA] p-4 sm:p-5 space-y-3.5 shadow-[0_4px_16px_rgba(25,25,25,0.03)]`}
    >
      <div className="flex items-center justify-between gap-2">
        <h2
          id="family-circle-heading"
          className="text-xl font-semibold tracking-tight text-[#191919]"
        >
          {isBn ? "আমার পরিবার" : "My Family"}
        </h2>
        <Link
          href={connectHref}
          className="text-xs sm:text-sm font-bold text-[#C84400] hover:underline underline-offset-4"
        >
          {isBn ? "পরিবার যুক্ত করুন" : "Invite family"}
        </Link>
      </div>

      {members.length === 0 && emergencyContacts.length === 0 ? (
        <div className="rounded-[18px] bg-[#FAFAFA] border border-[#EAEAEA] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-sm text-[#666666]">
            {isBn
              ? "পরিবারের সদস্যদের যুক্ত করলে এক ট্যাপেই কল, ভালোবাসা ও ছবি পাঠাতে পারবেন।"
              : "Invite family members to call, share photos, or send warm hugs in one tap."}
          </p>
          <Link
            href={connectHref}
            className="min-h-11 px-4 rounded-[14px] bg-[#FFF3E8] border border-[#FFBB82] text-[#C84400] text-sm font-bold inline-flex items-center justify-center gap-1.5 shrink-0"
          >
            <UserPlus className="h-4 w-4" />
            <span>{isBn ? "পরিবার যুক্ত করুন" : "Connect"}</span>
          </Link>
        </div>
      ) : (
        <div className="flex items-start gap-3.5 overflow-x-auto no-scrollbar pb-1 -mx-1 px-1">
          {members.map((member) => {
            const hasUnread = member.unreadMomentsCount > 0;
            return (
              <button
                key={member.userId}
                type="button"
                data-testid={`family-circle-member-${member.userId}`}
                onClick={() => setSelected(member)}
                className="shongi-tap-scale flex flex-col items-center gap-1.5 min-w-[74px] max-w-[84px] text-center cursor-pointer shrink-0"
              >
                <span
                  className={
                    hasUnread ? styles.circleRing : styles.circleRingIdle
                  }
                >
                  <span
                    className="relative h-14 w-14 rounded-full flex items-center justify-center text-base font-extrabold text-[#191919] border-2 border-white"
                    style={{ background: member.avatarColor }}
                  >
                    {getInitials(member.displayName)}
                    {hasUnread && (
                      <span
                        aria-label={
                          isBn ? "নতুন ভালোবাসার বার্তা" : "Unread family moment"
                        }
                        className="absolute -top-0.5 -right-0.5 h-5 min-w-5 px-1 rounded-full bg-[#FF5900] text-white text-[10px] font-extrabold flex items-center justify-center border-2 border-white"
                      >
                        {member.unreadMomentsCount}
                      </span>
                    )}
                  </span>
                </span>
                <span className="text-xs font-bold text-[#191919] truncate w-full">
                  {member.displayName}
                </span>
                {member.relationshipLabel && (
                  <span className="text-[11px] font-medium text-[#666666] truncate w-full -mt-1">
                    {member.relationshipLabel}
                  </span>
                )}
              </button>
            );
          })}

          {emergencyContacts
            .filter((ec) => !members.some((m) => m.phone && m.phone === ec.phone))
            .map((ec) => (
              <a
                key={ec.id}
                href={safeTelHref(ec.phone) || undefined}
                onClick={() => onCallMember(ec.name)}
                className="shongi-tap-scale flex flex-col items-center gap-1.5 min-w-[74px] max-w-[84px] text-center shrink-0"
              >
                <span className={styles.circleRingIdle}>
                  <span className="h-14 w-14 rounded-full bg-[#FFF3E8] flex items-center justify-center text-base font-extrabold text-[#191919] border-2 border-white">
                    {getInitials(ec.name)}
                  </span>
                </span>
                <span className="text-xs font-bold text-[#191919] truncate w-full">
                  {ec.name}
                </span>
                <span className="text-[11px] font-medium text-[#666666] truncate w-full -mt-1">
                  {ec.relationship || (isBn ? "ফোন" : "Phone")}
                </span>
              </a>
            ))}

          <Link
            href={connectHref}
            className="shongi-tap-scale flex flex-col items-center gap-1.5 min-w-[74px] text-center shrink-0"
          >
            <span className="h-[60px] w-[60px] rounded-full border-2 border-dashed border-[#D8D8D8] hover:border-[#FF5900] bg-[#FAFAFA] flex items-center justify-center text-[#666666] hover:text-[#FF5900] transition-colors">
              <UserPlus className="h-5 w-5" />
            </span>
            <span className="text-xs font-bold text-[#666666]">
              {isBn ? "যোগ করুন" : "Add"}
            </span>
          </Link>
        </div>
      )}

      {/* Family Member Action Bottom Sheet */}
      <Modal
        open={selected !== null}
        onClose={() => setSelected(null)}
        title={
          selected
            ? `${selected.fullName}${
                selected.relationshipLabel
                  ? ` · ${selected.relationshipLabel}`
                  : ""
              }`
            : ""
        }
      >
        {selected && (
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {selected.phone ? (
                <a
                  href={safeTelHref(selected.phone) || undefined}
                  onClick={() => {
                    onCallMember(selected.displayName);
                    setSelected(null);
                  }}
                  className="min-h-14 px-4 rounded-[16px] bg-[#FFF3E8] border border-[#FFBB82] text-[#191919] font-bold text-base inline-flex items-center gap-3 hover:bg-[#FFE8D4]"
                >
                  <Phone className="h-5 w-5 text-[#FF5900]" />
                  <span>{isBn ? "ফোন করুন" : "Call"}</span>
                </a>
              ) : (
                <div className="min-h-14 px-4 rounded-[16px] bg-[#F8F8F8] border border-[#EAEAEA] text-[#666666] font-semibold text-sm inline-flex items-center gap-3">
                  <Phone className="h-5 w-5 text-[#999999]" />
                  <span>{isBn ? "ফোন নম্বর যুক্ত নেই" : "No phone added"}</span>
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  const id = selected.userId;
                  setSelected(null);
                  onStartMoment(id, "love");
                }}
                className="kivo-primary-cta min-h-14 px-4 rounded-[16px] font-bold text-base inline-flex items-center gap-3 cursor-pointer"
              >
                <Heart className="h-5 w-5 fill-current" />
                <span>{isBn ? "ভালোবাসা পাঠান" : "Send love"}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const id = selected.userId;
                  setSelected(null);
                  onStartMoment(id, "note");
                }}
                className="min-h-14 px-4 rounded-[16px] bg-white border border-[#EAEAEA] hover:bg-[#FAFAFA] text-[#191919] font-bold text-base inline-flex items-center gap-3 cursor-pointer"
              >
                <MessageCircle className="h-5 w-5 text-[#FF5900]" />
                <span>{isBn ? "বার্তা পাঠান" : "Message"}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const id = selected.userId;
                  setSelected(null);
                  onStartMoment(id, "voice");
                }}
                className="min-h-14 px-4 rounded-[16px] bg-white border border-[#EAEAEA] hover:bg-[#FAFAFA] text-[#191919] font-bold text-base inline-flex items-center gap-3 cursor-pointer"
              >
                <Mic className="h-5 w-5 text-[#FF5900]" />
                <span>{isBn ? "ভয়েস পাঠান" : "Send voice"}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const id = selected.userId;
                  setSelected(null);
                  onStartMoment(id, "photo");
                }}
                className="sm:col-span-2 min-h-14 px-4 rounded-[16px] bg-[#FAFAFA] border border-[#EAEAEA] hover:bg-[#FFF3E8] text-[#191919] font-bold text-base inline-flex items-center gap-3 cursor-pointer"
              >
                <Camera className="h-5 w-5 text-[#FF5900]" />
                <span>{isBn ? "ছবি শেয়ার করুন" : "Share photo"}</span>
              </button>
            </div>
          </div>
        )}
      </Modal>
    </section>
  );
}
