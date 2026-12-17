"use client";

import React, { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Bell,
  HeartPulse,
  Languages,
  LayoutDashboard,
  LogOut,
  RefreshCw,
  User,
  Users,
  Wifi,
  WifiOff,
} from "lucide-react";
import { BrandLogo } from "@/components/illustrations/BrandArtwork";
import { ShongiWordmark } from "@/components/kivo/ShongiWordmark";
import { SlidingTrack } from "@/components/kivo/SlidingTrack";
import { t } from "@/lib/i18n";
import { useShongi } from "@/lib/store";

export type CaregiverTab =
  | "overview"
  | "health"
  | "family"
  | "alerts"
  | "profile";

const NAV_ITEMS: {
  id: CaregiverTab;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: "overview", icon: LayoutDashboard },
  { id: "health", icon: HeartPulse },
  { id: "family", icon: Users },
  { id: "alerts", icon: Bell },
  { id: "profile", icon: User },
];

export function CaregiverShell({
  activeTab,
  onSelectTab,
  children,
}: {
  activeTab: CaregiverTab;
  onSelectTab: (tab: CaregiverTab) => void;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const {
    authLoading,
    sessionProfile,
    caregiverData,
    syncStatus,
    realtimeConnected,
    lastSyncedAt,
    refreshSessionAndData,
    signOutReal,
    setLanguage,
    toast,
  } = useShongi();

  useEffect(() => {
    if (authLoading) return;
    if (!sessionProfile) {
      router.replace("/welcome");
      return;
    }
    if (!sessionProfile.onboardingCompleted) {
      router.replace("/onboarding");
      return;
    }
    if (sessionProfile.role === "guardian") {
      router.replace("/parent");
    }
  }, [authLoading, router, sessionProfile]);

  const lang = sessionProfile?.language ?? "en";
  const isBn = lang === "bn";
  const dict = t(lang);

  const unreadCount = (caregiverData?.notifications ?? []).filter(
    (n) => !n.readAtUtc
  ).length;
  const activeSosCount = (caregiverData?.activeSosIncidents ?? []).length;

  async function handleSignOut() {
    await signOutReal();
    router.replace("/welcome");
  }

  if (authLoading || !sessionProfile || sessionProfile.role !== "caregiver") {
    return (
      <div className="min-h-dvh bg-white flex items-center justify-center p-6 text-[#626262] font-semibold">
        {isBn ? "লোড হচ্ছে..." : "Loading Caregiver workspace..."}
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-white text-[#191919] flex flex-col">
      {/* Desktop Centered Floating Kivo Header */}
      <header className="hidden md:block sticky top-4 z-40 px-4 pointer-events-none shrink-0">
        <div className="pointer-events-auto mx-auto max-w-[1320px] rounded-[18px] kivo-floating-bar px-4 py-2 flex items-center justify-between gap-3">
          <Link href="/caregiver" className="flex items-center gap-2.5 shrink-0">
            <BrandLogo className="h-8 w-8 shrink-0" />
            <div className="leading-tight">
              <ShongiWordmark tone="light" lang={lang} size="sm" />
              <span className="block text-[11px] font-medium text-[#626262] truncate max-w-[140px]">
                {caregiverData?.pool?.name ||
                  (isBn ? "যত্নকারী প্যানেল" : "Caregiver Workspace")}
              </span>
            </div>
          </Link>

          <SlidingTrack
            variant="header-rail"
            roleMode="tablist"
            ariaLabel={isBn ? "যত্নকারী নেভিগেশন" : "Caregiver navigation"}
            activeId={activeTab}
            onChange={(id) => onSelectTab(id as CaregiverTab)}
            items={NAV_ITEMS.map(({ id }) => ({
              id,
              label: dict.caregiverNav[id],
              badgeCount:
                id === "alerts"
                  ? activeSosCount > 0
                    ? activeSosCount
                    : unreadCount
                  : 0,
            }))}
          />

          <div className="flex items-center gap-1.5 shrink-0">
            <div
              className="hidden lg:inline-flex items-center gap-1.5 rounded-[11px] bg-[#F7F7F7] border border-[#EAEAEA] px-2.5 py-1.5 text-[12px] font-medium text-[#4D4D4D]"
              title={
                lastSyncedAt
                  ? `${isBn ? "সর্বশেষ আপডেট:" : "Synced:"} ${new Intl.DateTimeFormat(
                      isBn ? "bn-BD" : "en-US",
                      {
                        hour: "numeric",
                        minute: "2-digit",
                        timeZone: sessionProfile.timezone,
                      }
                    ).format(new Date(lastSyncedAt))}`
                  : undefined
              }
            >
              {realtimeConnected ? (
                <Wifi className="h-3.5 w-3.5 text-[#157F47]" />
              ) : (
                <WifiOff className="h-3.5 w-3.5 text-[#C84400]" />
              )}
              <span className="hidden xl:inline">
                {syncStatus === "offline"
                  ? isBn
                    ? "অফলাইন"
                    : "Offline"
                  : realtimeConnected
                    ? isBn
                      ? "লাইভ সংযুক্ত"
                      : "Live updates on"
                    : isBn
                      ? "পুনরায় সংযোগ হচ্ছে"
                      : "Reconnecting"}
              </span>
              <button
                type="button"
                onClick={() => void refreshSessionAndData()}
                aria-label={isBn ? "তথ্য রিফ্রেশ করুন" : "Refresh data"}
                className="p-0.5 rounded hover:bg-[#EAEAEA] cursor-pointer"
              >
                <RefreshCw className="h-3 w-3" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => setLanguage(isBn ? "en" : "bn")}
              aria-label={isBn ? "Switch to English" : "বাংলা ভাষায় পরিবর্তন করুন"}
              className="min-h-10 rounded-[11px] bg-[#F4F4F4] hover:bg-[#EAEAEA] px-2.5 lg:px-3 text-[13px] font-semibold text-[#191919] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Languages className="h-3.5 w-3.5 text-[#626262]" />
              <span>{isBn ? "EN" : "বাংলা"}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleSignOut()}
              aria-label={isBn ? "সাইন আউট" : "Sign out"}
              className="min-h-10 rounded-[11px] bg-[#F4F4F4] hover:bg-[#EAEAEA] px-2.5 lg:px-3 text-[13px] font-semibold text-[#191919] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5 text-[#626262]" />
              <span className="hidden lg:inline">{isBn ? "প্রস্থান" : "Exit"}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Compact White Header */}
      <header className="md:hidden sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-[#EAEAEA] px-4 py-3 flex items-center justify-between gap-2 pt-safe">
        <div className="flex items-center gap-2 min-w-0">
          <BrandLogo className="h-7 w-7 shrink-0" />
          <div className="min-w-0">
            <ShongiWordmark tone="light" lang={lang} size="sm" />
            <p className="text-[11px] text-[#626262] truncate mt-0.5">
              {caregiverData?.pool?.name ||
                (isBn ? "যত্নকারী প্যানেল" : "Caregiver")}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => void refreshSessionAndData()}
            aria-label={isBn ? "রিফ্রেশ" : "Refresh"}
            className="min-h-10 min-w-10 rounded-[11px] bg-[#F4F4F4] text-[#191919] flex items-center justify-center cursor-pointer"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setLanguage(isBn ? "en" : "bn")}
            aria-label={isBn ? "Switch to English" : "বাংলা ভাষায় পরিবর্তন করুন"}
            className="min-h-10 px-3 rounded-[11px] bg-[#F4F4F4] text-[#191919] text-xs font-bold cursor-pointer"
          >
            {isBn ? "EN" : "বাংলা"}
          </button>
        </div>
      </header>

      {/* Global offline/error strip */}
      {(syncStatus === "offline" || syncStatus === "error") && (
        <div
          role="status"
          className="bg-[#FFF6E5] border-b border-[#E6C280] px-4 py-2.5 text-xs sm:text-sm font-bold text-[#5C3D00] flex flex-wrap items-center justify-between gap-2"
        >
          <span>
            {syncStatus === "offline"
              ? isBn
                ? "আপনি অফলাইনে আছেন। ইন্টারনেট ফিরে এলে তথ্য আপডেট হবে।"
                : "You appear offline — showing last synced family state."
              : isBn
                ? "সার্ভারের সাথে সংযোগ বিঘ্নিত হয়েছে।"
                : "Could not refresh family updates right now."}
          </span>
          <button
            type="button"
            onClick={() => void refreshSessionAndData()}
            className="min-h-9 px-3 rounded-full bg-white border border-[#D4A64A] text-xs font-extrabold cursor-pointer"
          >
            {isBn ? "আবার চেষ্টা করুন" : "Retry"}
          </button>
        </div>
      )}

      <main className="flex-1 w-full max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8 pb-28 md:pb-14">
        {children}
      </main>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label={isBn ? "মোবাইল নেভিগেশন" : "Mobile Caregiver navigation"}
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#EAEAEA] px-1.5 pt-1.5 pb-safe grid grid-cols-5 gap-0.5 shadow-[0_-6px_22px_rgba(25,25,25,0.06)]"
      >
        {NAV_ITEMS.map(({ id, icon: Icon }) => {
          const active = activeTab === id;
          const badge =
            id === "alerts"
              ? activeSosCount > 0
                ? activeSosCount
                : unreadCount
              : 0;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectTab(id)}
              aria-current={active ? "page" : undefined}
              className="shongi-tap-scale relative min-h-[54px] min-w-0 px-1 py-1 rounded-2xl flex flex-col items-center justify-center gap-0.5 text-[clamp(10.5px,2.9vw,11.5px)] cursor-pointer"
            >
              <span
                className={`px-2.5 sm:px-3 py-1 rounded-full transition-colors ${
                  active ? "bg-[#FFF1E6] text-[#FF5900]" : "text-[#626262]"
                }`}
              >
                <Icon className="h-5 w-5 shrink-0" />
              </span>
              <span
                className={`truncate max-w-full ${
                  active ? "font-bold text-[#C84400]" : "font-medium text-[#626262]"
                }`}
              >
                {dict.caregiverNav[id]}
              </span>
              {badge > 0 && (
                <span
                  className={`absolute top-1 right-1.5 px-1.5 min-w-4 h-4 rounded-full text-[10px] font-extrabold flex items-center justify-center text-white ${
                    activeSosCount > 0 && id === "alerts"
                      ? "bg-[#C62828]"
                      : "bg-[#FF5900]"
                  }`}
                >
                  {isBn
                    ? String(badge).replace(/[0-9]/g, (d) => "০১২৩৪৫৬৭৮৯"[Number(d)]!)
                    : badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 md:bottom-6 right-4 left-4 md:left-auto md:max-w-sm z-40 pointer-events-none rounded-[16px] bg-[#191919] text-white px-4 py-3 text-sm font-semibold shadow-xl flex items-center gap-2"
        >
          <span className="h-2 w-2 rounded-full bg-[#FF5900] shrink-0" />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}
