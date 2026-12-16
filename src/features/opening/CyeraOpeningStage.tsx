"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, Languages, Pause, Play } from "lucide-react";
import { ShongiWordmark } from "@/components/kivo/ShongiWordmark";
import {
  CyeraCosmosCanvas,
  CyeraLoaderCanvas,
  type CosmosBeat,
} from "./CyeraCosmosCanvas";
import styles from "./CyeraOpening.module.css";
import { getOpeningCopy } from "./opening-copy";

export type CyeraBeat = CosmosBeat;

const VALID_BEATS: CyeraBeat[] = [
  "loader",
  "wipe",
  "hero",
  "activating",
  "rings",
  "guardian",
  "caregiver",
  "handoff",
];

const STORY_SEGMENTS: { beat: CyeraBeat; labelEn: string; labelBn: string }[] = [
  { beat: "rings", labelEn: "One family", labelBn: "এক পরিবার" },
  { beat: "guardian", labelEn: "For parents", labelBn: "বাবা-মায়ের জন্য" },
  { beat: "caregiver", labelEn: "For children", labelBn: "সন্তানদের জন্য" },
  { beat: "handoff", labelEn: "Overview", labelBn: "সংক্ষিপ্ত" },
];

interface CyeraOpeningStageProps {
  lang: "en" | "bn";
  onToggleLanguage: () => void;
  inviteQuery: string;
  initialBeat?: string | null;
  reducedMotion: boolean;
  onComplete: () => void;
  onSkip: () => void;
}

function AnimatedWords({
  text,
  visible,
  exiting = false,
  baseDelayMs = 0,
  stepMs = 68,
  reducedMotion = false,
}: {
  text: string;
  visible: boolean;
  exiting?: boolean;
  baseDelayMs?: number;
  stepMs?: number;
  reducedMotion?: boolean;
}) {
  const words = text.split(/\s+/).filter(Boolean);
  return (
    <>
      {words.map((word, idx) => {
        const stateClass = exiting
          ? styles.wordExit
          : visible
            ? styles.wordVisible
            : styles.wordHidden;
        const delay = reducedMotion
          ? 0
          : exiting
            ? Math.max(0, (words.length - 1 - idx) * 32)
            : baseDelayMs + idx * stepMs;
        return (
          <React.Fragment key={`${word}-${idx}`}>
            <span
              className={`${styles.wordToken} ${stateClass}`}
              style={{ transitionDelay: `${delay}ms` }}
            >
              {word}
            </span>
            {idx < words.length - 1 ? " " : null}
          </React.Fragment>
        );
      })}
    </>
  );
}

/**
 * Full-viewport Cyera-inspired opening sequence (`00:35–00:53.3`) powered by
 * a unified real-time 3D Moebius cel-shaded canvas, true in-place diagonal
 * clip-path wipe, morphing CTA, concentric rings, and warm dawn handoff into Kivo.
 */
export function CyeraOpeningStage({
  lang,
  onToggleLanguage,
  inviteQuery,
  initialBeat = null,
  reducedMotion,
  onComplete,
  onSkip,
}: CyeraOpeningStageProps) {
  const copy = getOpeningCopy(lang);
  const forcedBeat =
    initialBeat && VALID_BEATS.includes(initialBeat as CyeraBeat)
      ? (initialBeat as CyeraBeat)
      : null;

  const [beat, setBeat] = useState<CyeraBeat>(() =>
    forcedBeat ?? (reducedMotion ? "hero" : "loader")
  );
  const [paused, setPaused] = useState(Boolean(forcedBeat));
  const [loaderPct, setLoaderPct] = useState(() =>
    forcedBeat === "loader" ? 56 : forcedBeat === "wipe" ? 100 : 18
  );

  // Hero progressive choreography: 0=hidden, 1=words sweeping, 2=pill+dot, 3=arrow tile expanded
  const [heroStage, setHeroStage] = useState<0 | 1 | 2 | 3>(() =>
    forcedBeat || reducedMotion ? 3 : 0
  );
  const [exploreHovered, setExploreHovered] = useState(false);
  const [guardianExiting, setGuardianExiting] = useState(false);
  const [segmentFill, setSegmentFill] = useState(() => (forcedBeat ? 0.58 : 0));

  const pointerRef = useRef({ x: 0, y: 0 });
  const timersRef = useRef<number[]>([]);

  const clearTimers = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  }, []);

  // Responsive pointer & subtle touch parallax tracking (zero React re-renders per move)
  useEffect(() => {
    if (reducedMotion || typeof window === "undefined") return;
    const finePointer = window.matchMedia(
      "(hover: hover) and (pointer: fine)"
    ).matches;

    const onMove = (e: PointerEvent) => {
      if (!finePointer && e.pointerType !== "touch") return;
      const scale = finePointer ? 1 : 0.45;
      const nx = ((e.clientX / Math.max(1, window.innerWidth)) * 2 - 1) * scale;
      const ny =
        ((e.clientY / Math.max(1, window.innerHeight)) * 2 - 1) * scale;
      pointerRef.current.x = Math.max(-1, Math.min(1, nx));
      pointerRef.current.y = Math.max(-1, Math.min(1, ny));
    };
    const onReset = () => {
      pointerRef.current.x = 0;
      pointerRef.current.y = 0;
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerleave", onReset);
    window.addEventListener("pointerup", onReset, { passive: true });
    window.addEventListener("pointercancel", onReset, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerleave", onReset);
      window.removeEventListener("pointerup", onReset);
      window.removeEventListener("pointercancel", onReset);
    };
  }, [reducedMotion]);

  // Master state-machine choreography matching 00:35 -> 00:53.3 + warm Kivo handoff
  useEffect(() => {
    clearTimers();
    if (forcedBeat || reducedMotion || paused) return;

    if (beat === "loader") {
      const t1 = window.setTimeout(() => setLoaderPct(64), 140);
      const t2 = window.setTimeout(() => setLoaderPct(100), 480);
      const t3 = window.setTimeout(() => setBeat("wipe"), 760);
      timersRef.current.push(t1, t2, t3);
    } else if (beat === "wipe") {
      const tWords = window.setTimeout(() => setHeroStage(1), 400);
      const tDone = window.setTimeout(() => {
        setBeat("hero");
        setHeroStage(2);
      }, 860);
      timersRef.current.push(tWords, tDone);
    } else if (beat === "hero") {
      const tArrow = window.setTimeout(() => setHeroStage(3), 380);
      timersRef.current.push(tArrow);
    } else if (beat === "activating") {
      const t1 = window.setTimeout(() => {
        setSegmentFill(0);
        setBeat("rings");
      }, 420);
      timersRef.current.push(t1);
    } else if (beat === "rings") {
      const t1 = window.setTimeout(() => {
        setGuardianExiting(false);
        setSegmentFill(0);
        setBeat("guardian");
      }, 2600);
      timersRef.current.push(t1);
    } else if (beat === "guardian") {
      const tExit = window.setTimeout(() => setGuardianExiting(true), 2750);
      const tNext = window.setTimeout(() => {
        setGuardianExiting(false);
        setSegmentFill(0);
        setBeat("caregiver");
      }, 3150);
      timersRef.current.push(tExit, tNext);
    } else if (beat === "handoff") {
      const t1 = window.setTimeout(() => onComplete(), 780);
      timersRef.current.push(t1);
    }

    return clearTimers;
  }, [beat, forcedBeat, reducedMotion, paused, clearTimers, onComplete]);

  // Smooth bottom segment progress indicator during active story beats
  useEffect(() => {
    if (forcedBeat || reducedMotion || paused) return;
    if (beat !== "rings" && beat !== "guardian" && beat !== "caregiver") return;

    const durationMs = beat === "rings" ? 2600 : beat === "guardian" ? 3150 : 2800;
    const start = performance.now();
    const id = window.setInterval(() => {
      const ratio = Math.min(1, (performance.now() - start) / durationMs);
      setSegmentFill(ratio);
      if (ratio >= 1) window.clearInterval(id);
    }, 60);
    return () => window.clearInterval(id);
  }, [beat, forcedBeat, reducedMotion, paused]);

  // Pause automatically if the tab goes hidden
  useEffect(() => {
    const onVis = () => {
      if (document.hidden) setPaused(true);
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  // Keyboard shortcuts: Escape skips; Left/Right steps story beats
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onSkip();
      } else if (e.key === "ArrowRight") {
        if (beat === "rings") {
          setGuardianExiting(false);
          setBeat("guardian");
        } else if (beat === "guardian") {
          setGuardianExiting(false);
          setBeat("caregiver");
        } else if (beat === "caregiver") {
          setBeat("handoff");
        }
      } else if (e.key === "ArrowLeft") {
        if (beat === "caregiver") {
          setGuardianExiting(false);
          setBeat("guardian");
        } else if (beat === "guardian") {
          setBeat("rings");
        } else if (beat === "rings") {
          setHeroStage(3);
          setBeat("hero");
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [beat, onSkip]);

  const handleActivateExplore = () => {
    if (reducedMotion) {
      setBeat("handoff");
      window.setTimeout(onComplete, 180);
      return;
    }
    setPaused(false);
    setBeat("activating");
  };

  const handleFinishIntoKivo = () => {
    setPaused(false);
    setBeat("handoff");
  };

  const handleJumpSegment = (target: CyeraBeat) => {
    if (target === "handoff") {
      handleFinishIntoKivo();
      return;
    }
    setGuardianExiting(false);
    setSegmentFill(0);
    setPaused(false);
    setBeat(target);
  };

  const effectiveBeat: CyeraBeat =
    !forcedBeat && reducedMotion && (beat === "loader" || beat === "wipe")
      ? "hero"
      : beat;

  const effectiveHeroStage: 0 | 1 | 2 | 3 =
    forcedBeat === "hero" || reducedMotion ? 3 : heroStage;

  const showStoryHud =
    effectiveBeat === "rings" ||
    effectiveBeat === "guardian" ||
    effectiveBeat === "caregiver";

  const activeSegmentIndex =
    effectiveBeat === "rings"
      ? 0
      : effectiveBeat === "guardian"
        ? 1
        : effectiveBeat === "caregiver"
          ? 2
          : effectiveBeat === "handoff"
            ? 3
            : -1;

  // True diagonal clip-path state: loader stays centered while curtain slices diagonally left!
  const curtainClass =
    effectiveBeat === "loader"
      ? styles.loaderCurtainFull
      : effectiveBeat === "wipe" && forcedBeat === "wipe"
        ? styles.loaderCurtainMid
        : styles.loaderCurtainGone;

  const isLoaderMounted = effectiveBeat === "loader" || effectiveBeat === "wipe";

  return (
    <div
      data-testid="cyera-opening-stage"
      data-beat={effectiveBeat}
      className={`${styles.cyeraRoot} ${
        effectiveBeat === "handoff" ? styles.cyeraRootFadeOut : ""
      }`}
    >
      {/* Unified 60fps 3D Cel-Shaded Moebius Cosmos, Pod, Asteroids, Crystals & Rings */}
      <CyeraCosmosCanvas
        beat={effectiveBeat}
        reducedMotion={reducedMotion}
        paused={paused}
        exploreHovered={exploreHovered}
        forcedBeat={Boolean(forcedBeat)}
        pointerRef={pointerRef}
      />

      {/* Minimal Top Bar (cleanly unveiled as the diagonal loader curtain sweeps past!) */}
      <div
        className={styles.cyeraTopBar}
        style={{ opacity: effectiveBeat === "handoff" ? 0 : 1 }}
      >
        <ShongiWordmark tone="dark" lang={lang} size="md" />

        <div className={styles.cyeraTopRight}>
          <button
            type="button"
            onClick={onToggleLanguage}
            className={styles.cyeraLangBtn}
            aria-label={lang === "bn" ? "Switch to English" : "বাংলা ভাষায় দেখুন"}
          >
            <Languages className="h-4 w-4" />
            <span>{lang === "bn" ? "EN" : "বাংলা"}</span>
          </button>

          <Link
            href={`/auth?mode=login${inviteQuery}`}
            className={styles.cyeraSignInBtn}
          >
            {copy.signIn}
          </Link>
        </div>
      </div>

      {/* Beat: Wipe trailing reveal, Hero & Activating centered word-by-word title + morphing CTA */}
      {((effectiveBeat === "wipe" && !forcedBeat && effectiveHeroStage >= 1) ||
        effectiveBeat === "hero" ||
        effectiveBeat === "activating") && (
        <div className={styles.heroOverlay}>
          <h1 lang={lang} className={styles.heroTitle}>
            <span className={styles.wordLine}>
              <AnimatedWords
                text={copy.cyera.heroLine1}
                visible={effectiveHeroStage >= 1}
                exiting={effectiveBeat === "activating"}
                baseDelayMs={0}
                stepMs={68}
                reducedMotion={reducedMotion}
              />
            </span>
            <span className={styles.wordLine}>
              <AnimatedWords
                text={copy.cyera.heroLine2}
                visible={effectiveHeroStage >= 1}
                exiting={effectiveBeat === "activating"}
                baseDelayMs={260}
                stepMs={72}
                reducedMotion={reducedMotion}
              />
            </span>
          </h1>

          <div className={styles.exploreBtnWrap}>
            <button
              type="button"
              data-testid="cyera-explore-btn"
              onClick={handleActivateExplore}
              onMouseEnter={() => setExploreHovered(true)}
              onMouseLeave={() => setExploreHovered(false)}
              onFocus={() => setExploreHovered(true)}
              onBlur={() => setExploreHovered(false)}
              className={`${styles.exploreBtn} ${
                effectiveHeroStage < 2 ? styles.exploreBtnHidden : ""
              } ${
                effectiveBeat === "activating" ? styles.exploreBtnContracting : ""
              }`}
            >
              <span className={styles.exploreLabel}>{copy.cyera.exploreCta}</span>
              <span
                className={`${styles.exploreArrowTile} ${
                  effectiveHeroStage >= 3 ? styles.exploreArrowTileExpanded : ""
                }`}
                aria-hidden="true"
              >
                <ArrowRight className={`h-4 w-4 ${styles.exploreArrowIcon}`} />
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Narrative Side Beats (`rings`, `guardian`, `caregiver`) */}
      <div className={styles.storyLayer}>
        {/* Rings opposing labels (`00:46.2`) */}
        <div
          className={styles.ringsCopyWrap}
          style={{ opacity: effectiveBeat === "rings" ? 1 : 0 }}
          aria-hidden={effectiveBeat !== "rings"}
        >
          <p lang={lang} className={styles.ringsSideLabel}>
            <AnimatedWords
              text={copy.cyera.ringsLeft}
              visible={effectiveBeat === "rings"}
              baseDelayMs={180}
              stepMs={75}
              reducedMotion={reducedMotion}
            />
          </p>
          <p lang={lang} className={`${styles.ringsSideLabel} md:text-right`}>
            <AnimatedWords
              text={copy.cyera.ringsRight}
              visible={effectiveBeat === "rings"}
              baseDelayMs={520}
              stepMs={75}
              reducedMotion={reducedMotion}
            />
          </p>
        </div>

        {/* Guardian beat: Pod Right x≈68.5%, Centered Copy Left (`00:49.9`) */}
        <div
          className={`${styles.sideNarrativeBlock} ${styles.sideNarrativeLeft} ${
            effectiveBeat === "guardian" && !guardianExiting
              ? styles.sideNarrativeVisible
              : styles.sideNarrativeHidden
          }`}
          aria-hidden={effectiveBeat !== "guardian"}
        >
          <h2 lang={lang} className={styles.sideHeading}>
            <AnimatedWords
              text={copy.cyera.guardianTitle}
              visible={effectiveBeat === "guardian" && !guardianExiting}
              exiting={guardianExiting}
              baseDelayMs={120}
              stepMs={65}
              reducedMotion={reducedMotion}
            />
          </h2>
          <p lang={lang} className={styles.sideBody}>
            <AnimatedWords
              text={copy.cyera.guardianBody}
              visible={effectiveBeat === "guardian" && !guardianExiting}
              exiting={guardianExiting}
              baseDelayMs={280}
              stepMs={48}
              reducedMotion={reducedMotion}
            />
          </p>
        </div>

        {/* Caregiver beat: Pod Left x≈31.5%, Centered Copy Right + CTA (`00:52.4`) */}
        <div
          className={`${styles.sideNarrativeBlock} ${styles.sideNarrativeRight} ${
            effectiveBeat === "caregiver"
              ? styles.sideNarrativeVisible
              : styles.sideNarrativeHidden
          }`}
          aria-hidden={effectiveBeat !== "caregiver"}
        >
          <h2 lang={lang} className={styles.sideHeading}>
            <AnimatedWords
              text={copy.cyera.caregiverTitle}
              visible={effectiveBeat === "caregiver"}
              baseDelayMs={120}
              stepMs={65}
              reducedMotion={reducedMotion}
            />
          </h2>
          <p lang={lang} className={styles.sideBody}>
            <AnimatedWords
              text={copy.cyera.caregiverBody}
              visible={effectiveBeat === "caregiver"}
              baseDelayMs={280}
              stepMs={48}
              reducedMotion={reducedMotion}
            />
          </p>
          <button
            type="button"
            data-testid="cyera-finish-btn"
            onClick={handleFinishIntoKivo}
            className={styles.caregiverCtaBtn}
            style={{
              opacity: effectiveBeat === "caregiver" ? 1 : 0,
              pointerEvents: effectiveBeat === "caregiver" ? "auto" : "none",
            }}
          >
            <span>{copy.cyera.seeHowItWorks}</span>
            <span className={styles.caregiverCtaArrow} aria-hidden="true">
              <ArrowRight className="h-4 w-4" />
            </span>
          </button>
        </div>
      </div>

      {/* Saturated #67218A Loader Curtain with In-Place Diagonal Clip-Path Wipe (`00:35 -> 00:39.5`) */}
      {isLoaderMounted && (
        <div
          className={`${styles.loaderCurtain} ${curtainClass}`}
          aria-hidden={effectiveBeat !== "loader" && effectiveBeat !== "wipe"}
        >
          <CyeraLoaderCanvas
            progress={loaderPct}
            reducedMotion={reducedMotion}
          />

          <div className={styles.loaderCenterContent}>
            <ShongiWordmark tone="dark" lang={lang} size="lg" />
            <p className={styles.loaderSubtitle}>{copy.cyera.loading}</p>
          </div>

          <div className={styles.loaderRuleTrack} aria-hidden="true">
            <div
              className={styles.loaderRuleFill}
              style={{ transform: `scaleX(${Math.max(0.06, loaderPct / 100)})` }}
            />
          </div>
        </div>
      )}

      {/* Minimal Bottom HUD: Clean Skip + Pause/Play + 4-Segment Story Edge Timeline (`00:45-00:52`) */}
      <div
        className={styles.bottomHud}
        style={{ opacity: effectiveBeat === "handoff" ? 0 : 1 }}
      >
        <div className={styles.bottomActionsRow}>
          {showStoryHud && (
            <button
              type="button"
              onClick={() => setPaused((p) => !p)}
              className={styles.skipGhostBtn}
              aria-label={paused ? copy.resumeStory : copy.pauseStory}
            >
              {paused ? (
                <Play className="h-3.5 w-3.5" />
              ) : (
                <Pause className="h-3.5 w-3.5" />
              )}
              <span>{paused ? copy.resumeStory : copy.pauseStory}</span>
            </button>
          )}

          <button
            type="button"
            data-testid="cyera-skip-btn"
            onClick={onSkip}
            className={styles.skipGhostBtn}
          >
            <span>{copy.skip}</span>
          </button>
        </div>

        <div
          className={`${styles.timelineSegments} ${
            showStoryHud ? styles.timelineSegmentsVisible : ""
          }`}
          role="group"
          aria-label={lang === "bn" ? "গল্পের ধাপসমূহ" : "Story progress"}
        >
          {STORY_SEGMENTS.map((seg, i) => {
            const fill =
              activeSegmentIndex > i
                ? 1
                : activeSegmentIndex === i
                  ? Math.max(0.12, segmentFill)
                  : 0;
            return (
              <button
                key={seg.beat}
                type="button"
                onClick={() => handleJumpSegment(seg.beat)}
                className={styles.timelineTrackBtn}
                aria-label={lang === "bn" ? seg.labelBn : seg.labelEn}
                tabIndex={showStoryHud ? 0 : -1}
              >
                <span className={styles.timelineBarBg}>
                  <span
                    className={styles.timelineBarFill}
                    style={{ transform: `scaleX(${fill})` }}
                  />
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
