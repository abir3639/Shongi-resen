import React, { useCallback, useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import * as SecureStore from "expo-secure-store";
import { useRouter } from "expo-router";
import { useA11yTheme } from "@/theme/A11yThemeProvider";
import { useAuth } from "@/lib/AuthProvider";
import { getApiBaseUrl } from "@/lib/config";
import { ServerConfigModal } from "@/components/ServerConfigModal";
import { MobileCyeraOpeningStage } from "@/components/opening/MobileCyeraOpeningStage";
import { MobileKivoWelcomeOverview } from "@/components/opening/MobileKivoWelcomeOverview";

export const OPENING_SEEN_KEY = "shongi_mobile_intro_seen_v1";

export default function WelcomeScreen() {
  const router = useRouter();
  const { prefs, reducedMotion, toggleLanguage } = useA11yTheme();
  const { pendingInviteCode } = useAuth();

  // Start with the cinematic opening visible on first launch so there is zero flash of the overview
  const [showIntro, setShowIntro] = useState(
    () => !reducedMotion && !pendingInviteCode
  );
  const [introReplayKey, setIntroReplayKey] = useState(0);
  const [serverModalOpen, setServerModalOpen] = useState(false);
  const [activeServerUrl, setActiveServerUrl] = useState(getApiBaseUrl());

  useEffect(() => {
    let active = true;
    if (reducedMotion || pendingInviteCode) {
      setShowIntro(false);
      return;
    }
    SecureStore.getItemAsync(OPENING_SEEN_KEY)
      .then((seen) => {
        if (active && seen === "1") {
          setShowIntro(false);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [pendingInviteCode, reducedMotion]);

  const markIntroSeenAndClose = useCallback(() => {
    setShowIntro(false);
    SecureStore.setItemAsync(OPENING_SEEN_KEY, "1").catch(() => undefined);
  }, []);

  const handleReplayOpening = useCallback(() => {
    setIntroReplayKey((k) => k + 1);
    setShowIntro(true);
  }, []);

  return (
    <View style={styles.root}>
      <StatusBar style={showIntro ? "light" : "dark"} />
      <View
        style={styles.root}
        pointerEvents={showIntro ? "none" : "auto"}
      >
        <MobileKivoWelcomeOverview
          scrollEnabled={!showIntro}
          onReplayOpening={handleReplayOpening}
          onSelectGuardian={() =>
            router.push("/(auth)/sign-up?role=guardian" as never)
          }
          onSelectCaregiver={() =>
            router.push("/(auth)/sign-up?role=caregiver" as never)
          }
          onSignIn={() => router.push("/(auth)/sign-in" as never)}
          onInviteCode={() => router.push("/(auth)/invite" as never)}
          onOpenServerSettings={() => setServerModalOpen(true)}
          activeServerUrl={activeServerUrl}
        />
      </View>

      {showIntro ? (
        <MobileCyeraOpeningStage
          key={`intro-${introReplayKey}`}
          lang={prefs.language}
          reducedMotion={reducedMotion}
          onToggleLanguage={toggleLanguage}
          onSignIn={() => {
            markIntroSeenAndClose();
            router.push("/(auth)/sign-in" as never);
          }}
          onComplete={markIntroSeenAndClose}
          onSkip={markIntroSeenAndClose}
        />
      ) : null}

      <ServerConfigModal
        visible={serverModalOpen}
        onClose={() => setServerModalOpen(false)}
        onSaved={(savedUrl) => setActiveServerUrl(savedUrl)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
});
