import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { AccessibilityInfo } from "react-native";
import * as SecureStore from "expo-secure-store";
import * as Speech from "expo-speech";
import type { AppLanguage } from "@shongi/shared";
import {
  SHONGI_HIGH_CONTRAST_PALETTE,
  SHONGI_LIGHT_PALETTE,
  type ShongiPalette,
} from "./tokens";

export type TextScaleTier = "normal" | "large" | "extra_large";

const PREFS_KEY = "shongi_a11y_prefs_v1";

export interface A11yPreferences {
  language: AppLanguage;
  textScaleTier: TextScaleTier;
  highContrast: boolean;
  reducedMotionOverride: boolean | null;
  readAloudEnabled: boolean;
}

const DEFAULT_PREFS: A11yPreferences = {
  language: "bn",
  textScaleTier: "normal",
  highContrast: false,
  reducedMotionOverride: null,
  readAloudEnabled: true,
};

interface A11yContextValue {
  prefs: A11yPreferences;
  palette: ShongiPalette;
  textScaleFactor: number;
  reducedMotion: boolean;
  isBengali: boolean;
  setLanguage: (lang: AppLanguage) => void;
  toggleLanguage: () => void;
  setTextScaleTier: (tier: TextScaleTier) => void;
  cycleTextScale: () => void;
  setHighContrast: (enabled: boolean) => void;
  setReducedMotionOverride: (val: boolean | null) => void;
  setReadAloudEnabled: (enabled: boolean) => void;
  scaled: (basePx: number) => number;
  speak: (text: string, langOverride?: AppLanguage) => void;
  stopSpeaking: () => void;
}

const A11yContext = createContext<A11yContextValue | null>(null);

function tierToFactor(tier: TextScaleTier): number {
  if (tier === "extra_large") return 1.32;
  if (tier === "large") return 1.16;
  return 1;
}

export function A11yThemeProvider({ children }: { children: React.ReactNode }) {
  const [prefs, setPrefs] = useState<A11yPreferences>(DEFAULT_PREFS);
  const [osReduceMotion, setOsReduceMotion] = useState(false);

  useEffect(() => {
    let active = true;
    SecureStore.getItemAsync(PREFS_KEY)
      .then((raw) => {
        if (!active || !raw) return;
        try {
          const parsed = JSON.parse(raw) as Partial<A11yPreferences>;
          setPrefs((prev) => ({
            language: parsed.language === "en" ? "en" : "bn",
            textScaleTier:
              parsed.textScaleTier === "large" ||
              parsed.textScaleTier === "extra_large"
                ? parsed.textScaleTier
                : "normal",
            highContrast: Boolean(parsed.highContrast),
            reducedMotionOverride:
              typeof parsed.reducedMotionOverride === "boolean"
                ? parsed.reducedMotionOverride
                : null,
            readAloudEnabled:
              typeof parsed.readAloudEnabled === "boolean"
                ? parsed.readAloudEnabled
                : prev.readAloudEnabled,
          }));
        } catch {
          // ignore malformed persisted prefs
        }
      })
      .catch(() => undefined);

    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (active) setOsReduceMotion(Boolean(enabled));
      })
      .catch(() => undefined);

    const sub = AccessibilityInfo.addEventListener?.(
      "reduceMotionChanged",
      (enabled) => {
        setOsReduceMotion(Boolean(enabled));
      }
    );

    return () => {
      active = false;
      sub?.remove?.();
    };
  }, []);

  const persist = useCallback((next: A11yPreferences) => {
    SecureStore.setItemAsync(PREFS_KEY, JSON.stringify(next)).catch(
      () => undefined
    );
  }, []);

  const updatePrefs = useCallback(
    (updater: (prev: A11yPreferences) => A11yPreferences) => {
      setPrefs((prev) => {
        const next = updater(prev);
        persist(next);
        return next;
      });
    },
    [persist]
  );

  const setLanguage = useCallback(
    (lang: AppLanguage) => {
      updatePrefs((p) => ({ ...p, language: lang }));
    },
    [updatePrefs]
  );

  const toggleLanguage = useCallback(() => {
    updatePrefs((p) => ({ ...p, language: p.language === "bn" ? "en" : "bn" }));
  }, [updatePrefs]);

  const setTextScaleTier = useCallback(
    (tier: TextScaleTier) => {
      updatePrefs((p) => ({ ...p, textScaleTier: tier }));
    },
    [updatePrefs]
  );

  const cycleTextScale = useCallback(() => {
    updatePrefs((p) => ({
      ...p,
      textScaleTier:
        p.textScaleTier === "normal"
          ? "large"
          : p.textScaleTier === "large"
            ? "extra_large"
            : "normal",
    }));
  }, [updatePrefs]);

  const setHighContrast = useCallback(
    (enabled: boolean) => {
      updatePrefs((p) => ({ ...p, highContrast: enabled }));
    },
    [updatePrefs]
  );

  const setReducedMotionOverride = useCallback(
    (val: boolean | null) => {
      updatePrefs((p) => ({ ...p, reducedMotionOverride: val }));
    },
    [updatePrefs]
  );

  const setReadAloudEnabled = useCallback(
    (enabled: boolean) => {
      updatePrefs((p) => ({ ...p, readAloudEnabled: enabled }));
    },
    [updatePrefs]
  );

  const textScaleFactor = tierToFactor(prefs.textScaleTier);

  const scaled = useCallback(
    (basePx: number) => Math.round(basePx * textScaleFactor),
    [textScaleFactor]
  );

  const speak = useCallback(
    (text: string, langOverride?: AppLanguage) => {
      if (!prefs.readAloudEnabled || !text.trim()) return;
      const targetLang = langOverride ?? prefs.language;
      try {
        Speech.stop();
        Speech.speak(text.trim(), {
          language: targetLang === "bn" ? "bn-BD" : "en-US",
          rate: targetLang === "bn" ? 0.92 : 0.95,
          pitch: 1.0,
        });
      } catch {
        // TTS unavailable on emulator/headless device
      }
    },
    [prefs.language, prefs.readAloudEnabled]
  );

  const stopSpeaking = useCallback(() => {
    try {
      Speech.stop();
    } catch {
      // ignore
    }
  }, []);

  const value = useMemo<A11yContextValue>(
    () => ({
      prefs,
      palette: prefs.highContrast
        ? SHONGI_HIGH_CONTRAST_PALETTE
        : SHONGI_LIGHT_PALETTE,
      textScaleFactor,
      reducedMotion:
        prefs.reducedMotionOverride !== null
          ? prefs.reducedMotionOverride
          : osReduceMotion,
      isBengali: prefs.language === "bn",
      setLanguage,
      toggleLanguage,
      setTextScaleTier,
      cycleTextScale,
      setHighContrast,
      setReducedMotionOverride,
      setReadAloudEnabled,
      scaled,
      speak,
      stopSpeaking,
    }),
    [
      prefs,
      textScaleFactor,
      osReduceMotion,
      setLanguage,
      toggleLanguage,
      setTextScaleTier,
      cycleTextScale,
      setHighContrast,
      setReducedMotionOverride,
      setReadAloudEnabled,
      scaled,
      speak,
      stopSpeaking,
    ]
  );

  return <A11yContext.Provider value={value}>{children}</A11yContext.Provider>;
}

export function useA11yTheme(): A11yContextValue {
  const ctx = useContext(A11yContext);
  if (!ctx) {
    throw new Error("useA11yTheme must be used inside A11yThemeProvider");
  }
  return ctx;
}
