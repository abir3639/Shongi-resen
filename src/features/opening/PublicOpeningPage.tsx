"use client";

import React, { useState, useSyncExternalStore } from "react";
import { useSearchParams } from "next/navigation";
import { useShongi } from "@/lib/store";
import { CyeraOpeningStage } from "./CyeraOpeningStage";
import { KivoPublicOverview } from "./KivoPublicOverview";

const INTRO_SEEN_KEY = "shongi_intro_seen_v2";
const INTRO_EVENT = "shongi-intro-storage";

function subscribeReducedMotion(cb: () => void) {
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}

function subscribeIntroSeen(cb: () => void) {
  window.addEventListener("storage", cb);
  window.addEventListener(INTRO_EVENT, cb);
  return () => {
    window.removeEventListener("storage", cb);
    window.removeEventListener(INTRO_EVENT, cb);
  };
}

interface PublicOpeningPageProps {
  invite?: string;
  code?: string;
  signedInHomeHref?: string | null;
  signedInName?: string | null;
}

/**
 * Coordinates first-time public entry through the Cyera opening story
 * into the Kivo public overview. Signed-in sessions, invite/code flows,
 * and returning browsers after intro completion open directly on Kivo.
 */
export function PublicOpeningPage({
  invite = "",
  code = "",
  signedInHomeHref = null,
  signedInName = null,
}: PublicOpeningPageProps) {
  const searchParams = useSearchParams();
  const { state, setLanguage } = useShongi();
  const lang = state.profile.language;

  const beatParam = searchParams.get("beat");
  const forceIntro =
    searchParams.get("intro") === "1" || Boolean(beatParam);
  const skipParam = searchParams.get("skip") === "1";

  const [dismissedInSession, setDismissedInSession] = useState(false);

  const osReducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    () => false
  );

  const seenInStorage = useSyncExternalStore(
    subscribeIntroSeen,
    () => {
      try {
        return window.localStorage.getItem(INTRO_SEEN_KEY) === "1";
      } catch {
        return false;
      }
    },
    () => false
  );

  const reducedMotion = osReducedMotion || state.a11y.reducedMotion;

  const showIntro =
    !dismissedInSession &&
    !signedInHomeHref &&
    !invite &&
    !code &&
    !skipParam &&
    (forceIntro || !seenInStorage);

  const inviteQuery = invite
    ? `&invite=${encodeURIComponent(invite)}`
    : code
      ? `&code=${encodeURIComponent(code)}`
      : "";

  const finishIntro = () => {
    try {
      window.localStorage.setItem(INTRO_SEEN_KEY, "1");
      window.dispatchEvent(new Event(INTRO_EVENT));
    } catch {
      // ignore
    }
    setDismissedInSession(true);
  };

  const replayStory = () => {
    try {
      window.localStorage.removeItem(INTRO_SEEN_KEY);
      window.dispatchEvent(new Event(INTRO_EVENT));
    } catch {
      // ignore
    }
    setDismissedInSession(false);
    window.scrollTo({ top: 0, behavior: "auto" });
  };

  return (
    <>
      <div aria-hidden={showIntro || undefined} inert={showIntro || undefined}>
        <KivoPublicOverview
          invite={invite}
          code={code}
          signedInHomeHref={signedInHomeHref}
          signedInName={signedInName}
          onReplayStory={replayStory}
        />
      </div>

      {showIntro && (
        <CyeraOpeningStage
          lang={lang}
          onToggleLanguage={() => setLanguage(lang === "bn" ? "en" : "bn")}
          inviteQuery={inviteQuery}
          initialBeat={beatParam}
          reducedMotion={reducedMotion}
          onComplete={finishIntro}
          onSkip={finishIntro}
        />
      )}
    </>
  );
}
