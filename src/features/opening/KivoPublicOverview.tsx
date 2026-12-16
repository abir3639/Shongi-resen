"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowDown,
  ArrowRight,
  Check,
  Compass,
  HeartHandshake,
  Home,
  Languages,
  Layers,
  Menu,
  Phone,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Type,
  Users,
  X,
} from "lucide-react";
import {
  CaregiverChoiceIllustration,
  GuardianChoiceIllustration,
} from "@/components/illustrations/BrandArtwork";
import {
  FamilyNestArt,
  GamesTilesArt,
  KivoTiledSphere,
  MealsCeramicArt,
} from "@/components/kivo/KivoDimensionalArt";
import { ShongiWordmark } from "@/components/kivo/ShongiWordmark";
import { SlidingTrack } from "@/components/kivo/SlidingTrack";
import { useShongi } from "@/lib/store";
import styles from "./KivoPublic.module.css";
import { getOpeningCopy } from "./opening-copy";

type DomainTab = "medicines" | "meals" | "games" | "family";

interface KivoPublicOverviewProps {
  invite?: string;
  code?: string;
  signedInHomeHref?: string | null;
  signedInName?: string | null;
  onReplayStory?: () => void;
}

/**
 * Sample 7-day smooth SVG orange area curve modeled on Kivo `00:13.6`.
 * Uses real labeled axes & honest "Sample family" markings.
 */
function SampleAreaChart({
  labels,
  values,
  note,
}: {
  labels: string[];
  values: number[];
  note: string;
}) {
  const maxVal = Math.max(100, ...values);
  const w = 360;
  const h = 128;
  const padX = 16;
  const padTop = 12;
  const padBottom = 16;
  const plotW = w - padX * 2;
  const plotH = h - padTop - padBottom;

  const pts = values.map((v, idx) => {
    const x = padX + (idx / Math.max(1, values.length - 1)) * plotW;
    const y = padTop + plotH - (v / maxVal) * plotH;
    return [x, y] as const;
  });

  const linePath = pts
    .map(([x, y], i) => {
      if (i === 0) return `M ${x.toFixed(1)} ${y.toFixed(1)}`;
      const prev = pts[i - 1];
      const cx = ((prev[0] + x) / 2).toFixed(1);
      return `C ${cx} ${prev[1].toFixed(1)}, ${cx} ${y.toFixed(1)}, ${x.toFixed(
        1
      )} ${y.toFixed(1)}`;
    })
    .join(" ");

  const areaPath = `${linePath} L ${pts[pts.length - 1][0].toFixed(1)} ${
    h - padBottom
  } L ${pts[0][0].toFixed(1)} ${h - padBottom} Z`;

  return (
    <div className="space-y-2">
      <svg
        viewBox={`0 0 ${w} ${h}`}
        className="w-full h-auto overflow-visible"
        role="img"
        aria-label={note}
      >
        <defs>
          <linearGradient id="kivo-area-orange" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#FF5900" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#FF5900" stopOpacity="0.01" />
          </linearGradient>
        </defs>
        {[0.25, 0.5, 0.75, 1].map((frac) => {
          const y = padTop + plotH * (1 - frac);
          return (
            <line
              key={frac}
              x1={padX}
              x2={w - padX}
              y1={y}
              y2={y}
              stroke="#EFEFEF"
              strokeWidth="1"
            />
          );
        })}
        <path d={areaPath} fill="url(#kivo-area-orange)" />
        <path
          d={linePath}
          fill="none"
          stroke="#FF5900"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
        {pts.map(([x, y], i) => (
          <circle
            key={labels[i]}
            cx={x}
            cy={y}
            r={i === pts.length - 1 ? 4 : 2.5}
            fill={i === pts.length - 1 ? "#FF5900" : "#FFFFFF"}
            stroke="#FF5900"
            strokeWidth="2"
          />
        ))}
      </svg>
      <div className="flex items-center justify-between text-[11px] font-medium text-[#727272] px-1">
        {labels.map((l) => (
          <span key={l}>{l}</span>
        ))}
      </div>
    </div>
  );
}

export function KivoPublicOverview({
  invite = "",
  code = "",
  signedInHomeHref = null,
  signedInName = null,
  onReplayStory,
}: KivoPublicOverviewProps) {
  const { state, setLanguage, updateA11y } = useShongi();
  const lang = state.profile.language;
  const isBn = lang === "bn";
  const copy = getOpeningCopy(lang);

  const inviteQuery = invite
    ? `&invite=${encodeURIComponent(invite)}`
    : code
      ? `&code=${encodeURIComponent(code)}`
      : "";

  // Header, Care Flyout & Mobile Hamburger Menu state
  const [navActive, setNavActive] = useState("overview");
  const [flyoutOpen, setFlyoutOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const flyoutWrapRef = useRef<HTMLDivElement | null>(null);
  const careTriggerRef = useRef<HTMLElement | null>(null);
  const mobileMenuBtnRef = useRef<HTMLButtonElement | null>(null);
  const mobileMenuCloseRef = useRef<HTMLButtonElement | null>(null);
  const tabTimersRef = useRef<number[]>([]);

  // Kivo Product Explorer state (cross-fade art + step expansion checklist->results + Chart/Table)
  const [domainTab, setDomainTab] = useState<DomainTab>("medicines");
  const [renderedArtTab, setRenderedArtTab] = useState<DomainTab>("medicines");
  const [artFading, setArtFading] = useState(false);
  const [stepPhase, setStepPhase] = useState<"checklist" | "result">("checklist");
  const [detailViewMode, setDetailViewMode] = useState<"chart" | "table">("chart");
  const [liveStatusMsg, setLiveStatusMsg] = useState("");
  const autoPlayedRef = useRef(false);
  const explorerRef = useRef<HTMLElement | null>(null);

  // Scroll-revealed sections (never traps content hidden on fast scroll)
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});

  // Isolated interactive gallery states (strictly local, zero store/API writes)
  const [galleryMeal, setGalleryMeal] = useState<"full" | "light">("full");
  const [gallerySosTest, setGallerySosTest] = useState(false);

  // Keep <html lang> synced cleanly
  useEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.lang = isBn ? "bn" : "en";
    }
  }, [isBn]);

  // Smoothly cross-fade artwork when switching tabs (cancels stale timers cleanly on rapid taps!)
  const handleSelectDomainTab = (next: DomainTab) => {
    tabTimersRef.current.forEach((id) => window.clearTimeout(id));
    tabTimersRef.current = [];
    setDomainTab(next);
    setStepPhase("checklist");
    setArtFading(true);
    const t1 = window.setTimeout(() => {
      setRenderedArtTab(next);
      setArtFading(false);
      const t2 = window.setTimeout(() => setStepPhase("result"), 360);
      tabTimersRef.current.push(t2);
    }, 125);
    tabTimersRef.current.push(t1);
    setLiveStatusMsg(copy.overviewHero.tabsContent[next].panelSubtitle);
  };

  useEffect(() => {
    return () => {
      tabTimersRef.current.forEach((id) => window.clearTimeout(id));
    };
  }, []);

  // Scroll reveal observer for storytelling sections (mobile & desktop)
  useEffect(() => {
    if (typeof window === "undefined" || !("IntersectionObserver" in window)) {
      return;
    }
    const ids = ["family-pool", "how-it-works", "capabilities", "for-families"];
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            setRevealedIds((prev) =>
              prev[entry.target.id] ? prev : { ...prev, [entry.target.id]: true }
            );
            io.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.08, rootMargin: "0px 0px -4% 0px" }
    );
    ids.forEach((id) => {
      const el = document.getElementById(id);
      if (el) io.observe(el);
    });
    return () => io.disconnect();
  }, []);

  // Mobile Hamburger Menu: Escape close, body scroll lock, focus management
  useEffect(() => {
    if (!mobileMenuOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const trigger = mobileMenuBtnRef.current;
    const raf = window.requestAnimationFrame(() => {
      mobileMenuCloseRef.current?.focus();
    });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileMenuOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
      trigger?.focus();
    };
  }, [mobileMenuOpen]);

  // Once-per-visit expansion of step 01 -> timestamped result cards when explorer enters viewport
  useEffect(() => {
    const el = explorerRef.current;
    if (!el || autoPlayedRef.current) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting) && !autoPlayedRef.current) {
          autoPlayedRef.current = true;
          window.setTimeout(() => setStepPhase("result"), 550);
        }
      },
      { threshold: 0.2 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // Scroll-spy for public sections (without hijacking URL or focus)
  useEffect(() => {
    const sectionIds: { id: string; nav: string }[] = [
      { id: "overview", nav: "overview" },
      { id: "family-pool", nav: "family-pool" },
      { id: "how-it-works", nav: "how-it-works" },
      { id: "capabilities", nav: "capabilities" },
    ];
    const io = new IntersectionObserver(
      (entries) => {
        const visible = entries.find((e) => e.isIntersecting);
        if (visible) {
          const match = sectionIds.find((s) => s.id === visible.target.id);
          if (match) setNavActive(match.nav);
        }
      },
      { rootMargin: "-35% 0px -45% 0px", threshold: 0 }
    );
    sectionIds.forEach((s) => {
      const node = document.getElementById(s.id);
      if (node) io.observe(node);
    });
    return () => io.disconnect();
  }, []);

  // Close Care 2x2 flyout on Escape / outside click & return focus
  useEffect(() => {
    if (!flyoutOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setFlyoutOpen(false);
        careTriggerRef.current?.focus();
      }
    };
    const onDown = (e: MouseEvent) => {
      if (
        flyoutWrapRef.current &&
        !flyoutWrapRef.current.contains(e.target as Node)
      ) {
        setFlyoutOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousedown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousedown", onDown);
    };
  }, [flyoutOpen]);

  const scrollToSection = (id: string) => {
    setFlyoutOpen(false);
    setMobileMenuOpen(false);
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: "smooth" });
  };

  const activeData = copy.overviewHero.tabsContent[domainTab];

  return (
    <div lang={lang} className={styles.kivoPage}>
      <a
        href="#overview-explorer"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[90] focus:px-4 focus:py-2.5 focus:rounded-full focus:bg-[#191919] focus:text-white focus:text-sm focus:font-bold"
      >
        {isBn ? "মূল উদাহরণে যান" : "Skip to product explorer"}
      </a>

      {/* Mobile Drawer Backdrop */}
      {mobileMenuOpen && (
        <div
          className={`lg:hidden ${styles.mobileMenuBackdrop}`}
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* ================================================================
          FLOATING CENTERED KIVO HEADER (00:00, 00:08.2 Flyout, 00:13.6)
         ================================================================ */}
      <header className={styles.kivoHeaderWrap}>
        <div
          ref={flyoutWrapRef}
          className={styles.kivoHeaderBar}
          onMouseLeave={() => {
            if (window.matchMedia("(hover: hover) and (pointer: fine)").matches) {
              setFlyoutOpen(false);
            }
          }}
        >
          <Link
            href="/"
            className="inline-flex items-center shrink-0 rounded-lg focus-visible:outline-[3px] focus-visible:outline-[#FF5900] focus-visible:outline-offset-2"
          >
            <ShongiWordmark tone="light" lang={lang} size="md" />
          </Link>

          <div className="hidden lg:flex items-center justify-center min-w-0">
            <SlidingTrack
              variant="header-rail"
              roleMode="navigation"
              ariaLabel={isBn ? "মূল নেভিগেশন" : "Primary navigation"}
              activeId={flyoutOpen ? "care" : navActive}
              items={[
                {
                  id: "overview",
                  label: copy.header.overview,
                  onSelect: () => {
                    setNavActive("overview");
                    scrollToSection("overview");
                  },
                },
                {
                  id: "care",
                  label: copy.header.care,
                  hasDropdown: true,
                  expanded: flyoutOpen,
                  testId: "kivo-care-menu-btn",
                  onSelect: () => {
                    careTriggerRef.current = document.activeElement as HTMLElement;
                    setFlyoutOpen((v) => !v);
                  },
                },
                {
                  id: "family-pool",
                  label: copy.header.familyPool,
                  onSelect: () => {
                    setNavActive("family-pool");
                    scrollToSection("family-pool");
                  },
                },
                {
                  id: "how-it-works",
                  label: copy.header.howItWorks,
                  onSelect: () => {
                    setNavActive("how-it-works");
                    scrollToSection("how-it-works");
                  },
                },
                {
                  id: "capabilities",
                  label: copy.header.capabilities,
                  onSelect: () => {
                    setNavActive("capabilities");
                    scrollToSection("capabilities");
                  },
                },
              ]}
            />
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setLanguage(isBn ? "en" : "bn")}
              aria-label={isBn ? "Switch to English" : "বাংলা ভাষায় দেখুন"}
              className="shongi-tap-scale min-h-10 px-2 min-[360px]:px-2.5 sm:px-3 rounded-[11px] bg-[#F4F4F4] hover:bg-[#EAEAEA] text-[#191919] text-[12.5px] sm:text-[13px] font-semibold inline-flex items-center gap-1 sm:gap-1.5 cursor-pointer transition-colors"
            >
              <Languages className="h-3.5 w-3.5 text-[#626262] shrink-0" />
              <span>{isBn ? "EN" : "বাংলা"}</span>
            </button>

            <button
              type="button"
              onClick={() => updateA11y({ largeText: !state.a11y.largeText })}
              aria-pressed={state.a11y.largeText}
              aria-label={isBn ? "বড় লেখা" : "Toggle larger text"}
              className="hidden sm:inline-flex min-h-10 min-w-10 px-2 rounded-[11px] bg-[#F4F4F4] hover:bg-[#EAEAEA] text-[#191919] text-[13px] font-semibold items-center justify-center cursor-pointer"
            >
              <Type className="h-3.5 w-3.5" />
            </button>

            {signedInHomeHref ? (
              <Link
                href={signedInHomeHref}
                className="kivo-primary-cta min-h-10 px-3 min-[360px]:px-4 rounded-[12px] text-[13px] sm:text-[14px] font-semibold inline-flex items-center gap-1.5 sm:gap-2 whitespace-nowrap"
              >
                <span className="max-w-[96px] sm:max-w-none truncate">
                  {signedInName || copy.openApp}
                </span>
                <span className="kivo-cta-arrow" aria-hidden="true">
                  <ArrowRight className="h-4 w-4" />
                </span>
              </Link>
            ) : (
              <>
                <Link
                  href={`/auth?mode=login${inviteQuery}`}
                  className="hidden sm:inline-flex min-h-10 px-3 rounded-[11px] text-[14px] font-medium text-[#4D4D4D] hover:text-[#191919] hover:bg-[#F4F4F4] items-center whitespace-nowrap"
                >
                  {copy.signIn}
                </Link>
                <Link
                  href="#for-families"
                  data-testid="opening-get-started"
                  className="kivo-primary-cta min-h-10 px-3 min-[380px]:px-4 rounded-[12px] text-[13px] sm:text-[14px] font-semibold inline-flex items-center gap-1.5 sm:gap-2 whitespace-nowrap"
                >
                  <span>
                    <span className="min-[360px]:hidden">
                      {isBn ? "শুরু" : "Start"}
                    </span>
                    <span className="hidden min-[360px]:inline">
                      {copy.header.getStarted}
                    </span>
                  </span>
                  <span className="kivo-cta-arrow" aria-hidden="true">
                    <ArrowRight className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                  </span>
                </Link>
              </>
            )}

            {/* Mobile Animated Hamburger Menu Toggle (< 1024px) */}
            <button
              ref={mobileMenuBtnRef}
              type="button"
              data-testid="mobile-menu-toggle"
              aria-expanded={mobileMenuOpen}
              aria-controls="kivo-mobile-drawer"
              aria-label={
                mobileMenuOpen
                  ? isBn
                    ? "মেনু বন্ধ করুন"
                    : "Close navigation menu"
                  : isBn
                    ? "মেনু খুলুন"
                    : "Open navigation menu"
              }
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="lg:hidden shongi-tap-scale min-h-10 min-w-10 rounded-[11px] bg-[#F4F4F4] text-[#191919] inline-flex items-center justify-center cursor-pointer transition-colors"
            >
              {mobileMenuOpen ? (
                <X className="h-4.5 w-4.5" />
              ) : (
                <Menu className="h-4.5 w-4.5" />
              )}
            </button>
          </div>

          {/* Mobile Staggered Public Navigation Drawer (< 1024px) */}
          {mobileMenuOpen && (
            <div
              id="kivo-mobile-drawer"
              role="dialog"
              aria-modal="true"
              aria-label={isBn ? "মোবাইল নেভিগেশন মেনু" : "Mobile navigation menu"}
              data-testid="kivo-mobile-drawer"
              className={`lg:hidden ${styles.mobileMenuDrawer}`}
            >
              <div className="flex items-center justify-between pb-2.5 mb-2 border-b border-[#EFEFEF]">
                <span className="text-[12px] font-bold uppercase tracking-wider text-[#626262]">
                  {isBn ? "সঙ্গী নেভিগেশন" : "Navigate Shongi"}
                </span>
                <button
                  ref={mobileMenuCloseRef}
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label={isBn ? "বন্ধ করুন" : "Close menu"}
                  className="shongi-tap-scale min-h-10 min-w-10 rounded-full bg-[#F4F4F4] text-[#191919] inline-flex items-center justify-center cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-1">
                {[
                  { id: "overview", label: copy.header.overview },
                  { id: "overview-explorer", label: copy.header.care },
                  { id: "family-pool", label: copy.header.familyPool },
                  { id: "how-it-works", label: copy.header.howItWorks },
                  { id: "capabilities", label: copy.header.capabilities },
                ].map((item, idx) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => scrollToSection(item.id)}
                    style={{ animationDelay: `${idx * 42}ms` }}
                    className={`${styles.mobileMenuItem} shongi-tap-scale w-full min-h-12 px-3.5 rounded-[14px] flex items-center justify-between text-left text-[15px] font-semibold cursor-pointer ${
                      navActive === item.id
                        ? "bg-[#FFF1E6] text-[#C84400]"
                        : "bg-white text-[#191919] active:bg-[#F7F7F7]"
                    }`}
                  >
                    <span>{item.label}</span>
                    <ArrowRight className="h-4 w-4 opacity-50" />
                  </button>
                ))}
              </div>

              {/* Quick Care Domain Jump Grid */}
              <div
                style={{ animationDelay: "220ms" }}
                className={`${styles.mobileMenuItem} mt-3 pt-3 border-t border-[#EFEFEF] grid grid-cols-2 gap-2`}
              >
                {copy.header.flyoutItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      handleSelectDomainTab(item.id);
                      scrollToSection("overview-explorer");
                    }}
                    className="shongi-tap-scale min-h-12 p-2.5 rounded-[12px] bg-[#FAFAFA] border border-[#EAEAEA] text-left flex items-center gap-2 cursor-pointer"
                  >
                    <span
                      className={`h-2 w-2 rounded-full shrink-0 ${
                        domainTab === item.id ? "bg-[#FF5900]" : "bg-[#B5B5B5]"
                      }`}
                    />
                    <span className="text-[13px] font-semibold text-[#191919] truncate">
                      {item.title}
                    </span>
                  </button>
                ))}
              </div>

              {/* Comfort, Sign In & Replay Story Footer Row */}
              <div
                style={{ animationDelay: "270ms" }}
                className={`${styles.mobileMenuItem} mt-3 pt-3 border-t border-[#EFEFEF] flex flex-wrap items-center gap-2`}
              >
                {!signedInHomeHref && (
                  <Link
                    href={`/auth?mode=login${inviteQuery}`}
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex-1 min-h-11 px-4 rounded-[12px] bg-[#191919] text-white text-[13.5px] font-semibold inline-flex items-center justify-center"
                  >
                    {copy.signIn}
                  </Link>
                )}
                <button
                  type="button"
                  onClick={() => updateA11y({ largeText: !state.a11y.largeText })}
                  aria-pressed={state.a11y.largeText}
                  className={`min-h-11 px-3.5 rounded-[12px] border text-[13px] font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                    state.a11y.largeText
                      ? "bg-[#FFF1E6] border-[#FF5900] text-[#C84400]"
                      : "bg-[#F4F4F4] border-transparent text-[#191919]"
                  }`}
                >
                  <Type className="h-3.5 w-3.5" />
                  <span>A+</span>
                </button>
                {onReplayStory && (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      onReplayStory();
                    }}
                    className="min-h-11 px-3.5 rounded-[12px] bg-[#F4F4F4] text-[#4D4D4D] text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>{isBn ? "অ্যানিমেশন" : "Story"}</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Wide 2x2 White Flyout Popover (matching 00:08.2) */}
          {flyoutOpen && (
            <div
              role="region"
              aria-label={copy.header.care}
              data-testid="kivo-care-flyout"
              className={styles.careFlyout}
            >
              <div className={styles.careFlyoutGrid}>
                {copy.header.flyoutItems.map((item) => {
                  const selected = domainTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        handleSelectDomainTab(item.id);
                        setFlyoutOpen(false);
                        scrollToSection("overview-explorer");
                      }}
                      className={styles.careFlyoutCell}
                    >
                      <span
                        aria-hidden="true"
                        className={`mt-1.5 h-2.5 w-2.5 rounded-full shrink-0 ${
                          selected ? "bg-[#FF5900]" : "bg-[#B5B5B5]"
                        }`}
                      />
                      <span className="min-w-0">
                        <span className="block text-[15px] font-semibold text-[#191919]">
                          {item.title}
                        </span>
                        <span className="block text-[13px] text-[#626262] mt-0.5 leading-snug">
                          {item.desc}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </header>

      <main>
        {/* ================================================================
            SECTION 1: HERO COPY OVER CLEAN WHITE + 3-PANEL KIVO EXPLORER
           ================================================================ */}
        <section id="overview" className={`${styles.heroSection} scroll-mt-28`}>
          <div className={styles.kivoContainer}>
            <div className={styles.heroCopyGrid}>
              <h1 lang={lang} className={styles.heroHeadline}>
                <span className="block">{copy.overviewHero.titleLine1}</span>
                <span className={styles.heroHeadlineMuted}>
                  {copy.overviewHero.titleLine2}
                </span>
              </h1>
              <p className={styles.heroSupport}>{copy.overviewHero.support}</p>
            </div>
          </div>
        </section>

        <section
          id="overview-explorer"
          ref={explorerRef}
          aria-label={isBn ? "ইন্টারঅ্যাক্টিভ পরিবার প্রিভিউ" : "Interactive family explorer"}
          className="pb-12 scroll-mt-32"
        >
          <div className={styles.kivoContainer}>
            <div className="sr-only" role="status" aria-live="polite">
              {liveStatusMsg}
            </div>

            <div className={styles.explorerGrid}>
              {/* 1. LEFT ORANGE ART PANEL (33.3fr) with inset capsule & rotating beveled sphere */}
              <div className="kivo-orange-surface rounded-[clamp(22px,2.05vw,38px)] p-3.5 sm:p-6 flex flex-col justify-between min-h-[390px] sm:min-h-[460px] lg:min-h-[590px] text-white shadow-[0_18px_40px_rgba(255,89,0,0.16)]">
                <div className="relative z-10 px-0 2xl:px-[5%] pt-1">
                  <SlidingTrack
                    variant="orange-capsule"
                    roleMode="tablist"
                    ariaLabel={isBn ? "যত্নের ধরন বাছাই" : "Care categories"}
                    activeId={domainTab}
                    onChange={(id) => handleSelectDomainTab(id as DomainTab)}
                    items={copy.overviewHero.tabs.map((tab) => ({
                      id: tab.id,
                      label: tab.label,
                      swatch: tab.swatch,
                      testId: `kivo-tab-${tab.id}`,
                    }))}
                  />
                </div>

                {/* 83%-width dimensional art container (DOM target measured for Cyera->Kivo handoff) */}
                <div
                  className={`relative z-10 flex-1 flex items-center justify-center my-2 ${
                    styles.artStageMotion
                  } ${artFading ? styles.artStageFading : styles.artStageVisible}`}
                >
                  <div
                    id="kivo-orange-art-target"
                    className="w-[78%] sm:w-[86%] max-w-[300px] sm:max-w-[480px] flex items-center justify-center"
                  >
                    {renderedArtTab === "medicines" && (
                      <KivoTiledSphere tone="orange" size={460} />
                    )}
                    {renderedArtTab === "meals" && (
                      <MealsCeramicArt className="w-full h-auto max-w-[260px] sm:max-w-[340px]" />
                    )}
                    {renderedArtTab === "games" && (
                      <GamesTilesArt className="w-full h-auto max-w-[260px] sm:max-w-[340px]" />
                    )}
                    {renderedArtTab === "family" && (
                      <FamilyNestArt className="w-full h-auto max-w-[260px] sm:max-w-[340px]" />
                    )}
                  </div>
                </div>

                <div className="relative z-10 flex items-end justify-between gap-3 pt-2">
                  <div>
                    <p className="text-[21px] sm:text-[26px] font-medium tracking-[-0.03em] leading-tight text-white">
                      {activeData.panelTitle}
                    </p>
                    <p className="text-[13px] text-white/90 mt-1">
                      {activeData.panelSubtitle}
                    </p>
                  </div>
                </div>
              </div>

              {/* 2. MIDDLE STIPPLED COLUMN (29.2fr) */}
              <div className="flex flex-col gap-3 lg:min-h-[590px]">
                {activeData.steps.map((step, idx) => {
                  const isExpanded = idx === 0;
                  return (
                    <div
                      key={`${domainTab}-${step.num}`}
                      className={`kivo-stipple rounded-[clamp(20px,1.6vw,28px)] border border-[#EAEAEA] p-4 sm:p-5 transition-all duration-300 ${
                        isExpanded ? "flex-1 flex flex-col justify-between" : ""
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="block text-[11px] font-semibold tracking-wide text-[#626262] tabular-nums">
                            {step.num}
                          </span>
                          <h3 className="text-[16px] sm:text-[17px] font-semibold text-[#191919] tracking-[-0.02em] mt-0.5">
                            {step.title}
                          </h3>
                          <p className="text-[13px] text-[#626262] mt-0.5 leading-snug">
                            {step.subtitle}
                          </p>
                        </div>

                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold border shrink-0 ${
                            step.badge === "Done" ||
                            step.badge === "Approved" ||
                            step.badge === "সম্পন্ন" ||
                            step.badge === "অনুমোদিত"
                              ? "bg-[#EDF9F1] text-[#116638] border-[#C4E9D2]"
                              : "bg-white text-[#4D4D4D] border-[#EAEAEA]"
                          }`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              step.badge === "Done" ||
                              step.badge === "Approved" ||
                              step.badge === "সম্পন্ন" ||
                              step.badge === "অনুমোদিত"
                                ? "bg-[#157F47]"
                                : "bg-[#B5B5B5]"
                            }`}
                          />
                          {step.badge}
                        </span>
                      </div>

                      {isExpanded && (
                        <div className="mt-4 rounded-[18px] bg-white border border-[#EAEAEA] p-3.5 shadow-[0_2px_10px_rgba(25,25,25,0.03)] space-y-2.5">
                          <div className="flex items-center justify-between text-[11px] font-semibold text-[#626262]">
                            <span>{copy.overviewHero.sampleBadge}</span>
                            <button
                              type="button"
                              data-testid="kivo-replay-step-btn"
                              onClick={() => {
                                setStepPhase("checklist");
                                window.setTimeout(() => setStepPhase("result"), 380);
                              }}
                              className="inline-flex items-center gap-1 text-[#C84400] hover:underline cursor-pointer"
                            >
                              <RotateCcw className="h-3 w-3" />
                              <span>{copy.overviewHero.replay}</span>
                            </button>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3 gap-2">
                            {activeData.checklistItems.map((c) => (
                              <div
                                key={c.label}
                                className={`rounded-[12px] border p-2.5 transition-all duration-300 ${
                                  stepPhase === "result"
                                    ? "bg-[#FFF9F4] border-[#FFD3B4]"
                                    : "bg-[#F9F9F9] border-[#EAEAEA]"
                                }`}
                              >
                                <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#626262]">
                                  {c.label}
                                </span>
                                <span className="block text-[12px] font-bold text-[#191919] mt-1 leading-snug">
                                  {stepPhase === "result" ? c.result : "Checking..."}
                                </span>
                                <span className="block text-[11px] text-[#626262] mt-0.5">
                                  {c.meta}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* 3. RIGHT WHITE DETAIL SURFACE WITH PEACH BLOOM (37.5fr) */}
              <div className="kivo-peach-bloom rounded-[clamp(22px,2.05vw,38px)] border border-[#EAEAEA] p-4 sm:p-7 flex flex-col justify-between lg:min-h-[590px] shadow-[0_6px_26px_rgba(25,25,25,0.03)]">
                <div>
                  <p className="inline-flex items-center gap-2 text-[13px] font-medium text-[#191919]">
                    <span
                      aria-hidden="true"
                      className="h-2 w-2 rounded-full bg-[#FF5900]"
                    />
                    <span>{activeData.rightEyebrow}</span>
                  </p>
                  <h2 className="mt-2.5 text-[24px] sm:text-[29px] font-normal tracking-[-0.035em] leading-[1.15] text-[#191919]">
                    {activeData.rightHeading}
                  </h2>
                </div>

                <div className="mt-6 rounded-[22px] bg-white border border-[#EAEAEA] p-4 sm:p-5 shadow-[0_14px_34px_rgba(25,25,25,0.06)] space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EFEFEF] pb-3">
                    <div className="flex items-center gap-2">
                      <ShongiWordmark tone="light" lang={lang} size="sm" />
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-[#626262]">
                        · CAREGIVER
                      </span>
                    </div>
                    <SlidingTrack
                      variant="secondary-pills"
                      roleMode="tablist"
                      ariaLabel={isBn ? "চার্ট বা তালিকা" : "Chart or Table"}
                      activeId={detailViewMode}
                      onChange={(id) =>
                        setDetailViewMode(id as "chart" | "table")
                      }
                      items={[
                        { id: "chart", label: isBn ? "চার্ট" : "Chart" },
                        { id: "table", label: isBn ? "সারণি" : "Table" },
                      ]}
                    />
                  </div>

                  <p className="text-[14px] font-semibold text-[#191919]">
                    {activeData.chartTitle}
                  </p>

                  {detailViewMode === "chart" ? (
                    <SampleAreaChart
                      labels={activeData.chartLabels}
                      values={activeData.chartValues}
                      note={activeData.chartNote}
                    />
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-[13px] border-collapse">
                        <thead>
                          <tr className="border-b border-[#EAEAEA] text-[#626262]">
                            <th className="py-1.5 font-medium">
                              {isBn ? "দিন / বিভাগ" : "Day / Scope"}
                            </th>
                            <th className="py-1.5 text-right font-medium">
                              {isBn ? "নমুনা মান" : "Sample value"}
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {activeData.chartLabels.map((lbl, idx) => (
                            <tr
                              key={lbl}
                              className="border-b border-[#F4F4F4] last:border-0"
                            >
                              <td className="py-1.5 text-[#191919] font-medium">
                                {lbl}
                              </td>
                              <td className="py-1.5 text-right text-[#C84400] font-semibold tabular-nums">
                                {activeData.chartValues[idx]}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  <p className="text-[11px] text-[#626262] leading-relaxed">
                    {activeData.chartNote}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ================================================================
            SECTION 2: WARM OFF-WHITE ORBITAL FAMILY POOL SECTION (00:16.2)
           ================================================================ */}
        <section
          id="family-pool"
          className={`${styles.warmOrbitalSection} ${styles.revealSection} ${
            revealedIds["family-pool"] ? styles.revealVisible : ""
          } scroll-mt-24 lg:scroll-mt-28`}
        >
          <div className={styles.kivoContainer}>
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
              <div className="lg:col-span-5 space-y-4 sm:space-y-5">
                <p className="inline-flex items-center gap-2 text-[14px] font-medium text-[#191919]">
                  <span
                    aria-hidden="true"
                    className="h-2.5 w-2.5 rounded-full bg-[#FF5900]"
                  />
                  <span>{copy.familyPoolSection.eyebrow}</span>
                </p>

                <h2 className="text-[clamp(1.7rem,6.6vw,3.35rem)] font-normal tracking-[-0.045em] leading-[1.08] text-[#191919]">
                  <span className="block">{copy.familyPoolSection.headingLine1}</span>
                  <span className="block text-[#7A7A7A]">
                    {copy.familyPoolSection.headingLine2}
                  </span>
                </h2>

                <p className="text-[15.5px] sm:text-[16px] leading-[1.6] text-[#4D4D4D] max-w-lg">
                  {copy.familyPoolSection.body}
                </p>
              </div>

              {/* Right: Concentric dashed orbits carrying animated chips around centered Family card */}
              <div className="lg:col-span-7 relative flex flex-col sm:flex-row items-center justify-center py-4 sm:py-6 sm:min-h-[430px] gap-3.5 sm:gap-0">
                {/* Mobile Top Orbiting Chips Row (< 640px) */}
                <div className="sm:hidden relative z-20 flex flex-wrap justify-center gap-2">
                  {copy.familyPoolSection.chips.slice(0, 3).map((label, i) => (
                    <span
                      key={label}
                      style={{ animationDelay: `${i * 0.45}s` }}
                      className={`${styles.orbitChipFloat} inline-flex items-center gap-1.5 rounded-[12px] bg-white border border-[#EAEAEA] px-3 py-1.5 text-[12px] font-semibold text-[#191919] shadow-[0_6px_16px_rgba(25,25,25,0.06)]`}
                    >
                      <span className="h-1.5 w-1.5 rounded-full bg-[#FF5900]" />
                      {label}
                    </span>
                  ))}
                </div>

                {/* Concentric subtle rotating dashed rings */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 flex items-center justify-center"
                >
                  <div
                    className={`${styles.orbitRingSpin} h-[240px] w-[240px] sm:h-[310px] sm:w-[310px] rounded-full border border-dashed border-[#DFD8CE]`}
                  />
                  <div className="absolute h-[300px] w-[300px] sm:h-[430px] sm:w-[430px] rounded-full border border-[#E7E1D8]" />
                </div>

                {/* Central White Family Pool Card (matching 00:16.2 inset card) */}
                <div className="relative z-10 w-full max-w-[300px] rounded-[24px] bg-white border border-[#EAEAEA] shadow-[0_22px_50px_rgba(25,25,25,0.08)] p-5 space-y-4">
                  <div className="flex items-center justify-between text-[12px]">
                    <span className="font-semibold text-[#191919] inline-flex items-center gap-1.5">
                      <Users className="h-3.5 w-3.5 text-[#FF5900]" />
                      {copy.familyPoolSection.cardTitle}
                    </span>
                    <span className="text-[#626262]">Sample</span>
                  </div>

                  <div className="flex justify-center">
                    <div className="w-28 sm:w-32">
                      <KivoTiledSphere tone="alabaster" size={160} rotate />
                    </div>
                  </div>

                  <p className="text-[12px] font-medium text-[#626262] text-center">
                    {copy.familyPoolSection.cardSubtitle}
                  </p>

                  <div className="space-y-2 pt-1 border-t border-[#F2F2F2]">
                    {copy.familyPoolSection.meters.map((m) => (
                      <div
                        key={m.label}
                        className="flex items-center justify-between gap-2 text-[12px]"
                      >
                        <span className="font-medium text-[#191919] truncate">
                          {m.label}
                        </span>
                        <span className="flex items-center gap-1">
                          {Array.from({ length: 10 }).map((_, idx) => (
                            <span
                              key={idx}
                              className={`h-1.5 w-1.5 rounded-full ${
                                idx < m.level ? "bg-[#191919]" : "bg-[#E2DFDA]"
                              }`}
                            />
                          ))}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Mobile Bottom Orbiting Chips Row (< 640px) */}
                <div className="sm:hidden relative z-20 flex flex-wrap justify-center gap-2">
                  {copy.familyPoolSection.chips.slice(3, 6).map((label, i) => (
                    <span
                      key={label}
                      style={{ animationDelay: `${(i + 3) * 0.45}s` }}
                      className={`${styles.orbitChipFloat} inline-flex items-center gap-1.5 rounded-[12px] bg-white border border-[#EAEAEA] px-3 py-1.5 text-[12px] font-semibold text-[#191919] shadow-[0_6px_16px_rgba(25,25,25,0.06)]`}
                    >
                      <span className="h-1.5 w-1.5 rounded-full bg-[#FF5900]" />
                      {label}
                    </span>
                  ))}
                </div>

                {/* Sparse Orbiting Permission Chips (desktop / tablet clear placement) */}
                <div className="hidden sm:block pointer-events-none absolute inset-0">
                  {[
                    { label: copy.familyPoolSection.chips[0], cls: "top-4 left-[14%]" },
                    { label: copy.familyPoolSection.chips[1], cls: "top-6 right-[14%]" },
                    { label: copy.familyPoolSection.chips[2], cls: "top-1/2 -translate-y-8 left-[4%]" },
                    { label: copy.familyPoolSection.chips[3], cls: "top-1/2 translate-y-10 right-[5%]" },
                    { label: copy.familyPoolSection.chips[4], cls: "bottom-5 left-[18%]" },
                    { label: copy.familyPoolSection.chips[5], cls: "bottom-6 right-[16%]" },
                  ].map((chip, idx) => (
                    <span
                      key={chip.label}
                      style={{ animationDelay: `${idx * 0.5}s` }}
                      className={`${styles.orbitChipFloat} absolute ${chip.cls} z-20 inline-flex items-center gap-1.5 rounded-[12px] bg-white border border-[#EAEAEA] px-3 py-1.5 text-[12px] font-semibold text-[#191919] shadow-[0_6px_18px_rgba(25,25,25,0.06)]`}
                    >
                      <span className="h-1.5 w-1.5 rounded-full bg-[#FF5900]" />
                      {chip.label}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ================================================================
            SECTION 3: THREE CONNECTED UPRIGHT MINI INTERFACES (00:21.6)
           ================================================================ */}
        <section id="how-it-works" className="py-[clamp(2.75rem,6vw,7rem)] bg-white scroll-mt-24 lg:scroll-mt-28">
          <div className={styles.kivoContainer}>
            <div className={styles.threeScreensGrid}>
              <div className="space-y-4">
                <p className="inline-flex items-center gap-2 text-[14px] font-medium text-[#191919]">
                  <span
                    aria-hidden="true"
                    className="h-2.5 w-2.5 rounded-full bg-[#FF5900]"
                  />
                  <span>{copy.threeStepsSection.eyebrow}</span>
                </p>

                <h2 className="text-[clamp(1.7rem,6.4vw,3.2rem)] font-normal tracking-[-0.045em] leading-[1.08] text-[#191919]">
                  <span className="block">{copy.threeStepsSection.headingLine1}</span>
                  <span className="block text-[#7A7A7A]">
                    {copy.threeStepsSection.headingLine2}
                  </span>
                </h2>

                <p className="text-[15.5px] sm:text-[16px] leading-[1.6] text-[#4D4D4D] max-w-md">
                  {copy.threeStepsSection.body}
                </p>
              </div>

              {/* Three upright connected mini interfaces (vertical ↓ connectors on mobile, horizontal → on md+) */}
              <div className="flex flex-col md:flex-row items-stretch justify-end gap-2.5 md:gap-3">
                {/* Screen 1: Guardian confirm */}
                <div className="flex-1 min-w-0 rounded-[24px] bg-[#FAF9F7] border border-[#EAEAEA] p-4 flex flex-col justify-between min-h-[240px] md:min-h-[290px]">
                  <div className="flex justify-center pt-1">
                    <div className="w-24 md:w-28">
                      <KivoTiledSphere tone="alabaster" size={140} rotate={false} />
                    </div>
                  </div>
                  <div className="space-y-2 pt-3">
                    <div className="rounded-[12px] bg-[#191919] text-white px-3 py-2 text-[12.5px] font-medium leading-snug">
                      {copy.threeStepsSection.col1Prompt}
                    </div>
                    <div className="rounded-[12px] bg-[#FFF1E6] border border-[#FFD3B4] text-[#191919] px-3 py-2 text-[12.5px] font-semibold leading-snug">
                      {copy.threeStepsSection.col1Reply}
                    </div>
                  </div>
                </div>

                <div
                  aria-hidden="true"
                  className="flex items-center justify-center shrink-0 py-0.5 md:py-0"
                >
                  <span className="h-7 w-7 rounded-full bg-[#4F4B47] text-white flex items-center justify-center text-xs font-bold">
                    <ArrowDown className="h-3.5 w-3.5 md:hidden" />
                    <span className="hidden md:inline">→</span>
                  </span>
                </div>

                {/* Screen 2: Shongi permission + sync steps */}
                <div className="flex-1 min-w-0 rounded-[24px] bg-white border border-[#EAEAEA] p-4 flex flex-col justify-between min-h-[250px] md:min-h-[290px] shadow-[0_6px_22px_rgba(25,25,25,0.04)]">
                  <div className="flex items-center justify-between text-[12px] font-semibold text-[#191919]">
                    <span className="inline-flex items-center gap-1.5">
                      <Sparkles className="h-3.5 w-3.5 text-[#FF5900]" />
                      {copy.threeStepsSection.col2Header}
                    </span>
                    <span className="text-[#626262] tabular-nums">3/4</span>
                  </div>
                  <div className="space-y-2.5 mt-3">
                    {copy.threeStepsSection.col2Steps.map((s) => (
                      <div key={s.title} className="flex items-start gap-2.5">
                        <span
                          className={`mt-0.5 h-4 w-4 rounded-full shrink-0 flex items-center justify-center text-[10px] ${
                            s.done
                              ? "bg-[#191919] text-white"
                              : "bg-[#F4F4F4] border border-[#DFDFDF] text-[#727272]"
                          }`}
                        >
                          {s.done ? "✓" : ""}
                        </span>
                        <div className="min-w-0">
                          <p className="text-[12.5px] font-semibold text-[#191919] leading-tight">
                            {s.title}
                          </p>
                          <p className="text-[11.5px] text-[#626262] leading-snug">
                            {s.sub}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div
                  aria-hidden="true"
                  className="flex items-center justify-center shrink-0 py-0.5 md:py-0"
                >
                  <span className="h-7 w-7 rounded-full bg-white border border-[#EAEAEA] text-[#191919] flex items-center justify-center text-xs font-bold">
                    <ArrowDown className="h-3.5 w-3.5 md:hidden" />
                    <span className="hidden md:inline">→</span>
                  </span>
                </div>

                {/* Screen 3: Caregiver receives */}
                <div className="flex-1 min-w-0 rounded-[24px] bg-white border border-[#EAEAEA] p-4 flex flex-col items-center justify-between text-center min-h-[220px] md:min-h-[290px] shadow-[0_6px_22px_rgba(25,25,25,0.04)]">
                  <div className="pt-4 flex flex-col items-center">
                    <div className="relative h-14 w-14 rounded-full bg-[#E9E4DF] flex items-center justify-center text-lg font-bold text-[#191919]">
                      NR
                      <span
                        aria-hidden="true"
                        className="absolute bottom-0 right-0 h-3.5 w-3.5 rounded-full bg-[#157F47] ring-2 ring-white"
                      />
                    </div>
                    <p className="mt-2.5 text-[14px] font-semibold text-[#191919]">
                      {copy.threeStepsSection.col3Name}
                    </p>
                    <p className="text-[12px] text-[#626262]">
                      {copy.threeStepsSection.col3Role}
                    </p>
                  </div>
                  <div className="w-full rounded-[12px] border border-dashed border-[#DFDFDF] bg-[#FAFAFA] px-3 py-2 text-[12px] font-medium text-[#191919]">
                    {copy.threeStepsSection.col3Status}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ================================================================
            SECTION 4: WHITE FEATURE GALLERY WITH HAIRLINE DIVIDERS (00:24.3–00:31)
           ================================================================ */}
        <section id="capabilities" className="bg-white pb-16 scroll-mt-28">
          <div className={styles.kivoContainer}>
            <div className="mb-8 flex flex-col md:flex-row md:items-end justify-between gap-4">
              <h2 className="text-[clamp(2rem,3.6vw,3.35rem)] font-normal tracking-[-0.045em] leading-[1.06] text-[#191919]">
                <span className="block">{copy.gallerySection.headingLine1}</span>
                <span className="block text-[#7A7A7A]">
                  {copy.gallerySection.headingLine2}
                </span>
              </h2>
              <p className="text-[13px] text-[#626262] max-w-sm">
                {copy.gallerySection.demoNote}
              </p>
            </div>

            {/* Row 1: Two alternating cells (58fr / 42fr) */}
            <div className={styles.galleryGridTwo}>
              {/* Cell 1A: Consent visibility */}
              <div className={`${styles.galleryCell} ${styles.galleryCellBorder}`}>
                <div className="rounded-[20px] border border-[#EAEAEA] bg-[#FAFAFA] p-4 space-y-2.5">
                  <div className="flex items-center justify-between text-[12px] font-semibold text-[#191919] pb-1">
                    <span>Sharing Grants</span>
                    <span className="text-[#C84400]">Guardian controls</span>
                  </div>
                  {copy.gallerySection.consentRows.map((row) => (
                    <div
                      key={row.name}
                      className="rounded-[12px] bg-white border border-[#EAEAEA] px-3.5 py-2.5 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-[13px] font-semibold text-[#191919] truncate">
                          {row.name}
                        </p>
                        <p className="text-[11px] text-[#626262]">{row.scope}</p>
                      </div>
                      <span className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold bg-[#F4F4F4] text-[#191919] shrink-0">
                        {row.badge}
                      </span>
                    </div>
                  ))}
                </div>
                <p className="text-[15px] leading-relaxed text-[#626262]">
                  <strong className="font-semibold text-[#191919]">
                    {copy.gallerySection.consentTitle}
                  </strong>{" "}
                  {copy.gallerySection.consentDesc}
                </p>
              </div>

              {/* Cell 1B: Live bilingual control */}
              <div className={styles.galleryCell}>
                <div className="flex flex-col items-center justify-center gap-4 py-4">
                  <SlidingTrack
                    variant="secondary-pills"
                    roleMode="tablist"
                    ariaLabel="Demo language toggle"
                    activeId={lang}
                    onChange={(id) => setLanguage(id as "en" | "bn")}
                    items={[
                      { id: "en", label: "English" },
                      { id: "bn", label: "বাংলা" },
                    ]}
                  />
                  <div className="w-full max-w-xs rounded-[18px] bg-[#191919] text-white p-3.5 shadow-[0_14px_30px_rgba(25,25,25,0.16)] space-y-2">
                    <div className="flex items-center gap-2 text-[12px] font-semibold text-white/90">
                      <span className="h-2.5 w-2.5 rounded-full bg-[#FF5900]" />
                      <span>Shongi</span>
                    </div>
                    <div className="rounded-[12px] bg-white text-[#191919] px-3 py-2 text-[13px] font-medium leading-snug">
                      {copy.gallerySection.langGreeting}
                    </div>
                  </div>
                </div>
                <p className="text-[15px] leading-relaxed text-[#626262]">
                  <strong className="font-semibold text-[#191919]">
                    {copy.gallerySection.langTitle}
                  </strong>{" "}
                  {copy.gallerySection.langDesc}
                </p>
              </div>
            </div>

            {/* Row 2: Three equal cells (matching 00:27.0) */}
            <div className={styles.galleryGridThree}>
              {/* Cell 2A: Meal check-in */}
              <div className={`${styles.galleryCell} ${styles.galleryCellBorder}`}>
                <div className="rounded-[20px] border border-[#EAEAEA] bg-[#FAFAFA] p-4 space-y-3">
                  <div className="flex flex-wrap gap-2">
                    {copy.gallerySection.mealOptions.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setGalleryMeal(opt.id)}
                        className={`min-h-10 px-3.5 rounded-full text-[13px] font-semibold cursor-pointer transition-colors ${
                          galleryMeal === opt.id
                            ? "bg-[#FF5900] text-white"
                            : "bg-white border border-[#EAEAEA] text-[#191919]"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  <div className="rounded-[12px] bg-white border border-[#EAEAEA] px-3 py-2 text-[12px] font-medium text-[#191919] flex items-center gap-2">
                    <Check className="h-4 w-4 text-[#157F47] shrink-0" />
                    <span>
                      {
                        copy.gallerySection.mealOptions.find(
                          (o) => o.id === galleryMeal
                        )?.label
                      }{" "}
                      · {copy.gallerySection.mealConfirmedLabel}
                    </span>
                  </div>
                </div>
                <p className="text-[15px] leading-relaxed text-[#626262]">
                  <strong className="font-semibold text-[#191919]">
                    {copy.gallerySection.mealTitle}
                  </strong>{" "}
                  {copy.gallerySection.mealDesc}
                </p>
              </div>

              {/* Cell 2B: Caregiver timezone list */}
              <div className={`${styles.galleryCell} ${styles.galleryCellBorder}`}>
                <div className="rounded-[20px] border border-[#EAEAEA] bg-white p-3.5 space-y-2 shadow-[0_4px_16px_rgba(25,25,25,0.03)]">
                  {[
                    { who: "Amina (Ma)", when: "Dhaka · 08:04", tag: "CONFIRMED" },
                    { who: "Karim (Baba)", when: "Dhaka · 09:15", tag: "UPCOMING" },
                    { who: "Nadia (You)", when: "London · +6h diff", tag: "VIEWING" },
                  ].map((item) => (
                    <div
                      key={item.who}
                      className="flex items-center justify-between gap-2 py-1.5 border-b border-[#F2F2F2] last:border-0 text-[12px]"
                    >
                      <div>
                        <p className="font-semibold text-[#191919]">{item.who}</p>
                        <p className="text-[#626262] text-[11px]">{item.when}</p>
                      </div>
                      <span className="rounded px-2 py-0.5 text-[10px] font-bold bg-[#F4F4F4] text-[#4D4D4D]">
                        {item.tag}
                      </span>
                    </div>
                  ))}
                </div>
                <p className="text-[15px] leading-relaxed text-[#626262]">
                  <strong className="font-semibold text-[#191919]">
                    {isBn ? "আলাদা সময় অঞ্চল।" : "Timezone clarity."}
                  </strong>{" "}
                  {isBn
                    ? "ঢাকা ও লন্ডনের সময় স্পষ্টভাবে পাশে দেখানো হয়।"
                    : "Records store UTC and render clearly in Guardian and Caregiver timezones."}
                </p>
              </div>

              {/* Cell 2C: SOS handoff (modeling Manage Handoffs 00:27.0) */}
              <div className={styles.galleryCell}>
                <div className="flex items-center justify-between gap-2 py-2">
                  <button
                    type="button"
                    onClick={() => setGallerySosTest((v) => !v)}
                    className={`rounded-full px-3 py-1.5 text-[12px] font-semibold border cursor-pointer transition-colors ${
                      gallerySosTest
                        ? "bg-[#C62828] border-[#C62828] text-white"
                        : "bg-white border-[#191919] text-[#191919]"
                    }`}
                  >
                    <ShieldAlert className="inline h-3.5 w-3.5 mr-1" />
                    {copy.gallerySection.sosLeftLabel}
                  </button>

                  <div className="w-16 shrink-0">
                    <KivoTiledSphere tone="orange" size={96} rotate={false} />
                  </div>

                  <div className="space-y-1.5 text-[11px]">
                    <div className="rounded-[10px] border border-[#FFD3B4] bg-[#FFF7F1] px-2.5 py-1.5 font-semibold text-[#191919]">
                      {copy.gallerySection.sosRightTop}
                    </div>
                    <div className="rounded-[10px] border border-[#EAEAEA] bg-white px-2.5 py-1.5 font-medium text-[#626262] flex items-center gap-1">
                      <Phone className="h-3 w-3 text-[#C62828]" />
                      {copy.gallerySection.sosRightBottom}
                    </div>
                  </div>
                </div>
                <p className="text-[15px] leading-relaxed text-[#626262]">
                  <strong className="font-semibold text-[#191919]">
                    {copy.gallerySection.sosTitle}
                  </strong>{" "}
                  {copy.gallerySection.sosDesc}
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* ================================================================
            SECTION 5: ROLE CHOICE & ACCOUNT ENTRY (#for-families)
           ================================================================ */}
        <section
          id="for-families"
          className="bg-[#F9F6F2] border-t border-[#EAEAEA] py-[clamp(3.5rem,7vw,5.5rem)] scroll-mt-28"
        >
          <div className={styles.kivoContainer}>
            <div className="max-w-3xl space-y-3 mb-10">
              <p className="inline-flex items-center gap-2 text-[14px] font-medium text-[#191919]">
                <span
                  aria-hidden="true"
                  className="h-2.5 w-2.5 rounded-full bg-[#FF5900]"
                />
                <span>{copy.closing.eyebrow}</span>
              </p>
              <h2 className="text-[clamp(2rem,3.6vw,3.35rem)] font-normal tracking-[-0.045em] leading-[1.06] text-[#191919]">
                <span className="block">{copy.closing.headingLine1}</span>
                <span className="block text-[#7A7A7A]">
                  {copy.closing.headingLine2}
                </span>
              </h2>
              <p className="text-[15px] text-[#626262]">
                {copy.closing.permissionNote}
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Guardian choice */}
              <div className="rounded-[28px] bg-white border border-[#EAEAEA] p-6 sm:p-8 flex flex-col justify-between gap-6 shadow-[0_6px_24px_rgba(25,25,25,0.04)]">
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-2">
                    <span className="inline-flex rounded-full bg-[#FFF1E6] px-3 py-1 text-[12px] font-semibold text-[#C84400]">
                      {copy.closing.guardianTag}
                    </span>
                    <h3 className="text-[26px] sm:text-[30px] font-semibold tracking-[-0.03em] text-[#191919]">
                      {copy.closing.guardianTitle}
                    </h3>
                    <p className="text-[16px] leading-relaxed text-[#626262]">
                      {copy.closing.guardianBody}
                    </p>
                  </div>
                  <GuardianChoiceIllustration className="h-20 w-24 shrink-0" />
                </div>

                <Link
                  href={`/auth?role=guardian&mode=signup${inviteQuery}`}
                  data-testid="choose-guardian"
                  className="kivo-primary-cta min-h-14 px-6 rounded-[14px] text-[16px] font-semibold inline-flex items-center justify-between"
                >
                  <span>{copy.closing.guardianCta}</span>
                  <span className="kivo-cta-arrow" aria-hidden="true">
                    <ArrowRight className="h-5 w-5" />
                  </span>
                </Link>
              </div>

              {/* Caregiver choice */}
              <div className="rounded-[28px] bg-white border border-[#EAEAEA] p-6 sm:p-8 flex flex-col justify-between gap-6 shadow-[0_6px_24px_rgba(25,25,25,0.04)]">
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-2">
                    <span className="inline-flex rounded-full bg-[#F4F4F4] px-3 py-1 text-[12px] font-semibold text-[#191919]">
                      {copy.closing.caregiverTag}
                    </span>
                    <h3 className="text-[26px] sm:text-[30px] font-semibold tracking-[-0.03em] text-[#191919]">
                      {copy.closing.caregiverTitle}
                    </h3>
                    <p className="text-[16px] leading-relaxed text-[#626262]">
                      {copy.closing.caregiverBody}
                    </p>
                  </div>
                  <CaregiverChoiceIllustration className="h-20 w-24 shrink-0" />
                </div>

                <Link
                  href={`/auth?role=caregiver&mode=signup${inviteQuery}`}
                  data-testid="choose-caregiver"
                  className="min-h-14 px-6 rounded-[14px] bg-[#191919] hover:bg-[#2B2B2B] text-white text-[16px] font-semibold inline-flex items-center justify-between transition-colors"
                >
                  <span>{copy.closing.caregiverCta}</span>
                  <ArrowRight className="h-5 w-5" />
                </Link>
              </div>
            </div>

            <div className="mt-8 flex flex-wrap items-center justify-between gap-4 pt-4 border-t border-[#EAEAEA]">
              <div className="flex flex-wrap items-center gap-3">
                <Link
                  href={code ? `/join?code=${encodeURIComponent(code)}` : "/join"}
                  className="min-h-11 px-4 rounded-[12px] bg-white border border-[#EAEAEA] text-[14px] font-semibold text-[#191919] hover:border-[#C84400] inline-flex items-center"
                >
                  {copy.closing.hasInvite}
                </Link>
                <Link
                  href={`/auth?mode=login${inviteQuery}`}
                  className="min-h-11 px-3 text-[14px] font-semibold text-[#C84400] underline underline-offset-4 inline-flex items-center"
                >
                  {copy.signIn}
                </Link>
              </div>

              {onReplayStory && (
                <button
                  type="button"
                  onClick={onReplayStory}
                  className="min-h-11 px-4 rounded-[12px] bg-white border border-[#EAEAEA] text-[13px] font-semibold text-[#4D4D4D] hover:text-[#191919] inline-flex items-center gap-2 cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>{copy.replayStory}</span>
                </button>
              )}
            </div>
          </div>
        </section>
      </main>

      {/* Mobile thumb-friendly bottom navigation (5 concise non-truncated labels + icons) */}
      <nav
        aria-label={isBn ? "মোবাইল নেভিগেশন" : "Mobile navigation"}
        className="lg:hidden fixed bottom-0 inset-x-0 z-50 bg-white/95 backdrop-blur-md border-t border-[#EAEAEA] shadow-[0_-6px_22px_rgba(25,25,25,0.06)] pb-safe"
      >
        <div className="max-w-lg mx-auto px-1.5 py-1.5 grid grid-cols-5 gap-0.5">
          {[
            { id: "overview", label: isBn ? "হোম" : "Home", Icon: Home },
            { id: "overview-explorer", label: isBn ? "যত্ন" : "Care", Icon: Layers },
            { id: "family-pool", label: isBn ? "পুল" : "Pool", Icon: Users },
            { id: "how-it-works", label: isBn ? "ধাপ" : "Flow", Icon: Compass },
            { id: "for-families", label: isBn ? "শুরু" : "Start", Icon: HeartHandshake },
          ].map(({ id, label, Icon }) => {
            const active = navActive === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => scrollToSection(id)}
                className={`shongi-tap-scale min-h-12 min-w-0 rounded-xl px-1 text-[11px] flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors ${
                  active
                    ? "bg-[#FFF1E6] text-[#C84400] font-bold"
                    : "text-[#626262] font-medium"
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    active ? "text-[#FF5900]" : "text-[#626262]"
                  }`}
                />
                <span className="truncate max-w-full leading-tight">{label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
