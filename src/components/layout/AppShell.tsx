"use client";

import React, { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  ArrowLeft,
  CalendarDays,
  ChevronDown,
  Contrast,
  Gamepad2,
  HeartPulse,
  Languages,
  LayoutGrid,
  MessageCircle,
  PauseCircle,
  Pill,
  RefreshCw,
  ScanLine,
  Settings,
  ShieldAlert,
  ShoppingBasket,
  Type,
  Users,
  WifiOff,
  X,
} from "lucide-react";
import { BrandLogo } from "@/components/illustrations/BrandArtwork";
import { ShongiWordmark } from "@/components/kivo/ShongiWordmark";
import { SlidingTrack } from "@/components/kivo/SlidingTrack";
import type { AuthProfile } from "@/lib/domain/types";
import { t } from "@/lib/i18n";
import { useShongi } from "@/lib/store";

const SosModal = dynamic(
  () => import("@/features/sos/SosModal").then((m) => m.SosModal),
  { ssr: false }
);

interface AppShellProps {
  children: React.ReactNode;
  mobileTitle?: string;
  showMobileBack?: boolean;
  mobileRightAction?: React.ReactNode;
  fixedViewport?: boolean;
  initialProfile?: AuthProfile | null;
}

const MORE_PATHS = ["/connect", "/nutrition", "/bazar", "/scan", "/profile"];

export function AppShell({
  children,
  showMobileBack = false,
  mobileRightAction,
  fixedViewport = false,
  initialProfile = null,
}: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const {
    authLoading,
    sessionProfile,
    syncStatus,
    pendingWrites,
    refreshSessionAndData,
    state,
    setLanguage,
    updateA11y,
    toast,
  } = useShongi();

  const [sosOpen, setSosOpen] = useState(false);
  const [moreSheetOpen, setMoreSheetOpen] = useState(false);
  const [desktopMoreOpen, setDesktopMoreOpen] = useState(false);

  const moreCloseBtnRef = useRef<HTMLButtonElement | null>(null);
  const moreTriggerRef = useRef<HTMLButtonElement | null>(null);
  const desktopFlyoutRef = useRef<HTMLDivElement | null>(null);

  const effectiveProfile = sessionProfile ?? initialProfile;
  const effectiveAuthLoading = authLoading && !initialProfile;

  const lang =
    sessionProfile?.language ??
    initialProfile?.language ??
    state.profile.language;
  const isBn = lang === "bn";
  const dict = t(lang);

  useEffect(() => {
    if (effectiveAuthLoading) return;
    if (!effectiveProfile) {
      router.replace("/welcome");
      return;
    }
    if (!effectiveProfile.onboardingCompleted) {
      router.replace("/onboarding");
      return;
    }
    if (effectiveProfile.role === "caregiver" && pathname !== "/profile") {
      router.replace("/caregiver");
    }
  }, [effectiveAuthLoading, effectiveProfile, pathname, router]);

  useEffect(() => {
    if (!moreSheetOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const triggerEl = moreTriggerRef.current;

    const raf = requestAnimationFrame(() => {
      moreCloseBtnRef.current?.focus();
    });

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMoreSheetOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = prevOverflow;
      triggerEl?.focus();
    };
  }, [moreSheetOpen]);

  useEffect(() => {
    if (!desktopMoreOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDesktopMoreOpen(false);
    };
    const onDown = (e: MouseEvent) => {
      if (
        desktopFlyoutRef.current &&
        !desktopFlyoutRef.current.contains(e.target as Node)
      ) {
        setDesktopMoreOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousedown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousedown", onDown);
    };
  }, [desktopMoreOpen]);

  if (effectiveAuthLoading || !effectiveProfile) {
    return (
      <div className="min-h-dvh bg-white flex items-center justify-center p-6 text-ink-secondary font-semibold">
        {dict.common.loading}
      </div>
    );
  }

  if (effectiveProfile.role === "caregiver" && pathname !== "/profile") {
    return (
      <div className="min-h-dvh bg-white flex flex-col items-center justify-center p-6 text-center gap-4">
        <p className="text-lg font-bold text-ink">
          {isBn
            ? "এটি বাবা-মায়ের (Guardian) অংশ। আপনাকে কেয়ারগিভার ড্যাশবোর্ডে নিয়ে যাওয়া হচ্ছে..."
            : "Redirecting to your Caregiver workspace..."}
        </p>
        <Link
          href="/caregiver"
          className="kivo-primary-cta min-h-12 px-6 rounded-[14px] font-bold inline-flex items-center"
        >
          {isBn ? "কেয়ারগিভার ড্যাশবোর্ড খুলুন" : "Open Caregiver Overview"}
        </Link>
      </div>
    );
  }

  const primaryTabs = [
    { href: "/parent", label: dict.nav.today, icon: CalendarDays, exact: true },
    {
      href: "/parent/medicines",
      label: dict.nav.medicines,
      icon: Pill,
      exact: false,
    },
    { href: "/services", label: dict.nav.talk, icon: MessageCircle, exact: false },
    { href: "/health", label: dict.nav.health, icon: Activity, exact: false },
  ];

  const moreNavTiles = [
    {
      href: "/connect",
      label: dict.nav.family,
      desc: isBn
        ? "পরিবারের সদস্য ও যোগাযোগ"
        : "Family members & connections",
      icon: Users,
    },
    {
      href: "/bazar",
      label: isBn ? "সঙ্গী বাজার" : "Shongi Bazar",
      desc: isBn ? "ভয়েস ও মাসিক বাজার তালিকা" : "Voice grocery & essentials",
      icon: ShoppingBasket,
    },
    {
      href: "/scan",
      label: isBn ? "প্রেসক্রিপশন" : "Scan Rx",
      desc: isBn ? "ওষুধের নাম স্ক্যান ও পড়া" : "Inspect prescription labels",
      icon: ScanLine,
    },
    {
      href: "/nutrition",
      label: isBn ? "পুষ্টি ও রেসিপি" : "Recipes",
      desc: isBn ? "বয়স্ক-বান্ধব খাবারের পরামর্শ" : "Calm daily nutrition notes",
      icon: HeartPulse,
    },
    {
      href: "/services?tab=courtyard",
      label: isBn ? "খেলার উঠান" : "Games Courtyard",
      desc: isBn ? "১০টি ঐতিহ্যবাহী বাংলা খেলা ও লুডু" : "10 nostalgic Bengali games & family Ludo",
      icon: Gamepad2,
    },
    {
      href: "/profile",
      label: isBn ? "প্রোফাইল ও সেটিংস" : "Profile & Comfort",
      desc: isBn ? "ভাষা, টেক্সট সাইজ ও প্রস্থান" : "Language, A+, heart-rate & logout",
      icon: Settings,
    },
  ];

  const isMoreRouteActive = MORE_PATHS.some((p) => pathname.startsWith(p));
  const normalizedPath = pathname.startsWith("/adda") ? "/services" : pathname;
  const activeHeaderId = isMoreRouteActive
    ? "more"
    : primaryTabs.find((item) =>
        item.exact
          ? normalizedPath === item.href
          : normalizedPath.startsWith(item.href)
      )?.href ?? "/parent";

  return (
    <div
      className={`${
        fixedViewport ? "h-dvh overflow-hidden" : "min-h-dvh"
      } flex flex-col bg-white text-[#191919]`}
    >
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[120] focus:px-4 focus:py-3 focus:rounded-full focus:bg-[#191919] focus:text-white focus:font-bold focus:shadow-lg"
      >
        {isBn ? "মূল অংশে যান" : "Skip to main content"}
      </a>

      {/* Desktop Kivo Centered Floating Header */}
      <header className="hidden lg:block sticky top-4 z-40 px-4 pointer-events-none shrink-0">
        <div
          ref={desktopFlyoutRef}
          className="pointer-events-auto relative mx-auto max-w-[1260px] rounded-[18px] kivo-floating-bar px-4 py-2 flex items-center justify-between gap-3"
        >
          <Link
            href="/parent"
            className="flex items-center gap-2.5 px-1.5 py-1 rounded-xl hover:bg-[#F7F7F7] transition-colors shrink-0"
          >
            <BrandLogo className="h-8 w-8 shrink-0" />
            <div className="leading-tight">
              <ShongiWordmark tone="light" lang={lang} size="sm" />
              <span className="block text-[11px] font-medium text-[#626262] truncate max-w-[120px]">
                {effectiveProfile.displayName}
              </span>
            </div>
          </Link>

          <SlidingTrack
            variant="header-rail"
            roleMode="navigation"
            ariaLabel="Guardian navigation"
            activeId={desktopMoreOpen ? "more" : activeHeaderId}
            items={[
              ...primaryTabs.map((item) => ({
                id: item.href,
                label: item.label,
                href: item.href,
              })),
              {
                id: "more",
                label: dict.nav.more,
                hasDropdown: true,
                expanded: desktopMoreOpen,
                onSelect: () => setDesktopMoreOpen((v) => !v),
              },
            ]}
          />

          <div className="flex items-center gap-1.5 shrink-0">
            {(syncStatus === "offline" ||
              syncStatus === "error" ||
              pendingWrites.length > 0) && (
              <button
                type="button"
                onClick={() => void refreshSessionAndData()}
                className="min-h-10 rounded-[11px] bg-[#FFF6E5] border border-[#E6CE9A] px-2.5 text-xs font-bold text-[#6A4512] inline-flex items-center gap-1.5 cursor-pointer"
              >
                {syncStatus === "offline" ? (
                  <WifiOff className="h-3.5 w-3.5 shrink-0" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5 shrink-0" />
                )}
                <span>
                  {syncStatus === "offline"
                    ? dict.common.offline
                    : pendingWrites.length > 0
                      ? `${pendingWrites.length} pending · ${dict.common.retry}`
                      : dict.common.syncError}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setLanguage(isBn ? "en" : "bn")}
              className="min-h-10 rounded-[11px] bg-[#F4F4F4] hover:bg-[#EAEAEA] px-3 text-[13px] font-semibold text-[#191919] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Languages className="h-3.5 w-3.5 text-[#626262]" />
              <span>{isBn ? "EN" : "বাংলা"}</span>
            </button>

            <button
              type="button"
              onClick={() => updateA11y({ largeText: !state.a11y.largeText })}
              aria-pressed={state.a11y.largeText}
              aria-label={isBn ? "বড় লেখা" : "Toggle larger text"}
              className={`min-h-10 rounded-[11px] px-2.5 text-[13px] font-bold inline-flex items-center gap-1 cursor-pointer border ${
                state.a11y.largeText
                  ? "bg-[#FFF1E6] border-[#FF5900] text-[#C84400]"
                  : "bg-[#F4F4F4] border-transparent text-[#191919] hover:bg-[#EAEAEA]"
              }`}
            >
              <Type className="h-3.5 w-3.5" />
              <span>A+</span>
            </button>

            <button
              type="button"
              data-testid="sidebar-sos-btn"
              onClick={() => setSosOpen(true)}
              className="min-h-10 rounded-[12px] bg-[#C62828] hover:bg-[#A61E1E] text-white text-[13px] font-bold px-3.5 inline-flex items-center gap-1.5 shadow-[0_6px_16px_rgba(198,40,40,0.28)] cursor-pointer transition-colors"
            >
              <ShieldAlert className="h-4 w-4 shrink-0" />
              <span>{dict.guardian.emergencySos}</span>
            </button>
          </div>

          {/* Kivo 2x2 More Flyout on Desktop */}
          {desktopMoreOpen && (
            <div className="absolute top-[calc(100%+10px)] left-1/2 -translate-x-1/2 w-[min(90vw,680px)] rounded-[22px] bg-white border border-[#EAEAEA] shadow-[0_24px_54px_rgba(25,25,25,0.14)] p-3.5 z-50">
              <div className="grid grid-cols-2 gap-2">
                {moreNavTiles.map(({ href, label, desc }) => {
                  const active = pathname.startsWith(href.split("?")[0]);
                  return (
                    <Link
                      key={href}
                      href={href}
                      onClick={() => setDesktopMoreOpen(false)}
                      className="rounded-[14px] p-3 hover:bg-[#FAFAFA] border border-transparent hover:border-[#EFEFEF] flex items-start gap-2.5 transition-all"
                    >
                      <span
                        className={`mt-1.5 h-2.5 w-2.5 rounded-full shrink-0 ${
                          active ? "bg-[#FF5900]" : "bg-[#B5B5B5]"
                        }`}
                      />
                      <span>
                        <span className="block text-[14px] font-semibold text-[#191919]">
                          {label}
                        </span>
                        <span className="block text-[12px] text-[#626262] mt-0.5">
                          {desc}
                        </span>
                      </span>
                    </Link>
                  );
                })}
              </div>
              <div className="mt-2 pt-2 border-t border-[#F0F0F0] flex items-center justify-between px-2">
                <button
                  type="button"
                  onClick={() => {
                    setDesktopMoreOpen(false);
                    setMoreSheetOpen(true);
                  }}
                  className="text-xs font-semibold text-[#C84400] hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <span>
                    {isBn ? "আরও সহজলভ্যতা সেটিংস" : "Comfort & Contrast Settings"}
                  </span>
                  <ChevronDown className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      </header>

      {/* Mobile Compact White Header — zero overlap down to 320px & A+ large text */}
      <header className="lg:hidden shrink-0 sticky top-0 z-20 bg-white/95 backdrop-blur-md border-b border-[#EAEAEA] pt-safe">
        <div className="max-w-5xl mx-auto px-3 min-[375px]:px-4 sm:px-6 min-h-[60px] py-1.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0 shrink">
            {showMobileBack && pathname !== "/parent" && (
              <button
                type="button"
                onClick={() => router.back()}
                aria-label={isBn ? "পেছনে যান" : "Go back"}
                className="shongi-tap-scale min-h-11 min-w-10 -ml-1 rounded-full text-[#191919] hover:bg-[#F4F4F4] flex items-center justify-center shrink-0 cursor-pointer"
              >
                <ArrowLeft className="h-5 w-5" strokeWidth={2.2} />
              </button>
            )}
            <Link
              href="/parent"
              aria-label={isBn ? "সঙ্গী হোম" : "Shongi home"}
              className="min-h-11 flex items-center gap-2 rounded-xl min-w-0 shrink"
            >
              <BrandLogo className="h-7 w-7 shrink-0" />
              <span
                className={
                  state.a11y.largeText
                    ? "hidden min-[410px]:inline-flex"
                    : "hidden min-[355px]:inline-flex"
                }
              >
                <ShongiWordmark tone="light" lang={lang} size="sm" />
              </span>
            </Link>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {mobileRightAction}
            <button
              type="button"
              data-testid="header-sos-btn"
              onClick={() => setSosOpen(true)}
              aria-label={dict.guardian.emergencySos}
              className="shongi-tap-scale min-h-11 px-3 rounded-full bg-[#C62828] hover:bg-[#A61E1E] text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-[0_4px_12px_rgba(198,40,40,0.24)] cursor-pointer shrink-0"
            >
              <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
              <span>SOS</span>
            </button>
            <button
              type="button"
              onClick={() => setLanguage(isBn ? "en" : "bn")}
              aria-label={isBn ? "Switch to English" : "বাংলায় দেখুন"}
              className="shongi-tap-scale min-h-11 px-2.5 rounded-[12px] bg-[#F4F4F4] hover:bg-[#EAEAEA] text-xs font-bold text-[#191919] inline-flex items-center gap-1 cursor-pointer shrink-0 whitespace-nowrap"
            >
              <Languages className="h-3.5 w-3.5 text-[#626262] shrink-0" />
              <span>{isBn ? "EN" : "বাংলা"}</span>
            </button>
            <button
              type="button"
              onClick={() => updateA11y({ largeText: !state.a11y.largeText })}
              aria-pressed={state.a11y.largeText}
              aria-label={isBn ? "বড় লেখা" : "Toggle larger text"}
              className={`shongi-tap-scale min-h-11 min-w-10 px-2 rounded-[12px] border text-xs font-extrabold inline-flex items-center justify-center cursor-pointer shrink-0 ${
                state.a11y.largeText
                  ? "bg-[#FFF1E6] border-[#FF5900] text-[#C84400]"
                  : "bg-[#F4F4F4] border-transparent text-[#191919]"
              }`}
            >
              A+
            </button>
          </div>
        </div>
        {(syncStatus === "offline" || pendingWrites.length > 0) && (
          <div className="bg-[#FFF6E5] border-t border-[#E6CE9A] px-4 py-1.5 text-xs font-bold text-[#6A4512] flex items-center justify-center gap-2">
            <WifiOff className="h-3.5 w-3.5 shrink-0" />
            <span>
              {syncStatus === "offline"
                ? dict.common.offline
                : `${pendingWrites.length} pending`}
            </span>
          </div>
        )}
      </header>

      {/* Main Content */}
      <main
        id="main-content"
        className={
          fixedViewport
            ? "flex-1 min-w-0 min-h-0 w-full max-w-[1260px] mx-auto px-3.5 sm:px-6 lg:px-8 pt-4 pb-[calc(5.25rem+env(safe-area-inset-bottom))] lg:pb-6 flex flex-col overflow-hidden"
            : "flex-1 min-w-0 w-full max-w-[1260px] mx-auto px-3.5 sm:px-6 lg:px-8 pt-5 sm:pt-7 lg:pt-10 pb-main-safe lg:pb-16"
        }
      >
        {children}
      </main>

      {/* Mobile 5-Tab Bottom Navigation with Kivo indicator */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-[#EAEAEA] shadow-[0_-6px_22px_rgba(25,25,25,0.06)] pb-safe"
      >
        <div className="max-w-2xl mx-auto px-1 sm:px-1.5 pt-1.5 grid grid-cols-5 gap-0.5 sm:gap-1">
          {primaryTabs.map((item) => {
            const Icon = item.icon;
            const active =
              !moreSheetOpen &&
              (item.exact
                ? normalizedPath === item.href
                : normalizedPath.startsWith(item.href));

            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMoreSheetOpen(false)}
                aria-current={active ? "page" : undefined}
                className="shongi-tap-scale min-h-[54px] min-w-0 rounded-2xl flex flex-col items-center justify-center gap-0.5 px-0.5 py-1"
              >
                <span
                  className={`px-3 py-1 rounded-full flex items-center justify-center transition-all duration-200 ${
                    active
                      ? "bg-[#FFF1E6] text-[#FF5900]"
                      : "text-[#626262]"
                  }`}
                >
                  <Icon className="h-5 w-5 shrink-0" strokeWidth={2.2} />
                </span>
                <span
                  className={`text-[clamp(9.5px,2.75vw,12px)] leading-tight truncate max-w-full ${
                    active
                      ? "font-bold text-[#C84400]"
                      : "font-medium text-[#626262]"
                  }`}
                >
                  {item.label}
                </span>
              </Link>
            );
          })}

          <button
            ref={moreTriggerRef}
            type="button"
            onClick={() => setMoreSheetOpen((v) => !v)}
            aria-expanded={moreSheetOpen}
            aria-haspopup="dialog"
            className="shongi-tap-scale min-h-[54px] min-w-0 rounded-2xl flex flex-col items-center justify-center gap-0.5 px-0.5 py-1 cursor-pointer"
          >
            <span
              className={`px-3 py-1 rounded-full flex items-center justify-center transition-all duration-200 ${
                moreSheetOpen || isMoreRouteActive
                  ? "bg-[#FFF1E6] text-[#FF5900]"
                  : "text-[#626262]"
              }`}
            >
              <LayoutGrid className="h-5 w-5 shrink-0" strokeWidth={2.2} />
            </span>
            <span
              className={`text-[clamp(9.5px,2.75vw,12px)] leading-tight truncate max-w-full ${
                moreSheetOpen || isMoreRouteActive
                  ? "font-bold text-[#C84400]"
                  : "font-medium text-[#626262]"
              }`}
            >
              {dict.nav.more}
            </span>
          </button>
        </div>
      </nav>

      {/* Accessible More & Comfort Modal (animated bottom sheet on mobile) */}
      {moreSheetOpen && (
        <div
          className="shongi-backdrop-enter fixed inset-0 z-[70] bg-[#191919]/45 backdrop-blur-[3px] flex items-end lg:items-center justify-center p-0 sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMoreSheetOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="more-menu-heading"
            className="shongi-sheet-enter w-full max-w-lg rounded-t-[26px] sm:rounded-[26px] bg-white border border-[#EAEAEA] shadow-2xl max-h-[85dvh] overflow-y-auto overscroll-contain p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-5"
          >
            <div
              aria-hidden="true"
              className="sm:hidden h-1.5 w-12 rounded-full bg-[#EAEAEA] mx-auto -mt-1"
            />
            <div className="flex items-center justify-between gap-3">
              <h2
                id="more-menu-heading"
                className="text-xl sm:text-2xl font-semibold tracking-tight text-[#191919]"
              >
                {isBn ? "আরও সেবা ও সেটিংস" : "More & Comfort"}
              </h2>
              <button
                ref={moreCloseBtnRef}
                type="button"
                onClick={() => setMoreSheetOpen(false)}
                aria-label={isBn ? "মেনু বন্ধ করুন" : "Close menu"}
                className="min-h-11 min-w-11 rounded-full bg-[#F4F4F4] text-[#191919] flex items-center justify-center cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="shongi-quick-grid grid grid-cols-1 min-[350px]:grid-cols-2 gap-2.5">
              {moreNavTiles.map(({ href, label, icon: Icon }) => (
                <Link
                  key={href}
                  href={href}
                  onClick={() => setMoreSheetOpen(false)}
                  className="min-h-14 p-3.5 rounded-[16px] bg-[#FAFAFA] hover:bg-[#FFF7F1] border border-[#EAEAEA] flex items-center gap-3 transition-colors"
                >
                  <span className="h-9 w-9 rounded-xl bg-[#FFF1E6] text-[#C84400] flex items-center justify-center shrink-0">
                    <Icon className="h-4.5 w-4.5" />
                  </span>
                  <span className="text-sm font-semibold text-[#191919] leading-tight">
                    {label}
                  </span>
                </Link>
              ))}
            </div>

            <div className="rounded-[18px] bg-[#F7F7F7] border border-[#EAEAEA] p-3 space-y-2">
              {[
                {
                  key: "largeText" as const,
                  label: isBn ? "বড় লেখা (A+)" : "Larger Text (A+)",
                  checked: state.a11y.largeText,
                  Icon: Type,
                },
                {
                  key: "highContrast" as const,
                  label: isBn ? "বেশি কনট্রাস্ট" : "High Contrast",
                  checked: state.a11y.highContrast,
                  Icon: Contrast,
                },
                {
                  key: "reducedMotion" as const,
                  label: isBn ? "কম অ্যানিমেশন" : "Less Motion",
                  checked: state.a11y.reducedMotion,
                  Icon: PauseCircle,
                },
              ].map(({ key, label, checked, Icon }) => (
                <button
                  key={key}
                  type="button"
                  role="switch"
                  aria-checked={checked}
                  onClick={() => updateA11y({ [key]: !checked })}
                  className="w-full min-h-12 rounded-xl border border-[#EAEAEA] bg-white px-3.5 py-2 flex items-center justify-between gap-3 text-left cursor-pointer"
                >
                  <span className="flex items-center gap-2 text-sm font-semibold text-[#191919]">
                    <Icon className="h-4 w-4 text-[#FF5900] shrink-0" />
                    <span>{label}</span>
                  </span>
                  <span
                    className={`h-6 w-11 rounded-full p-0.5 flex items-center transition-colors ${
                      checked
                        ? "bg-[#FF5900] justify-end"
                        : "bg-[#D4D4D4] justify-start"
                    }`}
                  >
                    <span className="h-5 w-5 rounded-full bg-white shadow-xs" />
                  </span>
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => {
                setMoreSheetOpen(false);
                setSosOpen(true);
              }}
              className="w-full min-h-14 rounded-[16px] bg-[#C62828] text-white text-base font-extrabold flex items-center justify-center gap-2 cursor-pointer"
            >
              <ShieldAlert className="h-5 w-5" />
              <span>{dict.guardian.emergencySos}</span>
            </button>
          </div>
        </div>
      )}

      {sosOpen && <SosModal open={sosOpen} onClose={() => setSosOpen(false)} />}

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] lg:bottom-6 left-1/2 -translate-x-1/2 z-40 pointer-events-none w-[min(calc(100vw-2rem),26rem)] px-5 py-3.5 rounded-[16px] bg-[#191919] text-white text-sm font-semibold shadow-xl text-center flex items-center justify-center gap-2"
        >
          <span className="h-2 w-2 rounded-full bg-[#FF5900] shrink-0" />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}
