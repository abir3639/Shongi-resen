import React, { useEffect, useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { shongiApi } from "@/lib/api-client";
import { useAuth } from "@/lib/AuthProvider";
import { useA11yTheme } from "@/theme/A11yThemeProvider";
import {
  ShongiBadge,
  ShongiButton,
  ShongiCard,
  ShongiHeader,
  ShongiText,
} from "@/components/ShongiUI";
import { KeyboardAwareScrollView } from "@/components/KeyboardAware";
import { SHONGI_RADII, SHONGI_SPACING } from "@/theme/tokens";
import type { InvitationPreview } from "@shongi/shared";

export default function InviteScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ code?: string }>();
  const { profile, pendingInviteCode, setPendingInviteCode, refreshData } =
    useAuth();
  const { palette, isBengali } = useA11yTheme();

  const [code, setCode] = useState(params.code || pendingInviteCode || "");
  const [preview, setPreview] = useState<InvitationPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [error, setError] = useState("");

  const loadPreview = async (rawCode: string) => {
    const clean = rawCode.trim();
    if (!clean) return;
    setBusy(true);
    setError("");
    try {
      const res = await shongiApi<{ preview: InvitationPreview }>(
        `/api/invites/preview?code=${encodeURIComponent(clean)}`,
        { skipAuth: true }
      );
      setPreview(res.preview);
      setPendingInviteCode(clean);
    } catch (err) {
      setPreview(null);
      setError(
        err instanceof Error
          ? err.message
          : isBengali
            ? "আমন্ত্রণ কোডটি সঠিক নয় বা মেয়াদ শেষ হয়ে গেছে।"
            : "Invite code is invalid or expired."
      );
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    const initial = params.code || pendingInviteCode;
    if (initial) {
      setCode(initial);
      loadPreview(initial);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.code]);

  const handleAccept = async () => {
    if (!profile) {
      setPendingInviteCode(code.trim());
      router.push("/(auth)/sign-in" as never);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const res = await shongiApi<{ status?: string; message?: string }>(
        "/api/invites/redeem",
        {
          method: "POST",
          body: { code: code.trim() },
        }
      );
      setPendingInviteCode(null);
      await refreshData({ silent: true });
      setStatusMsg(
        res.message ||
          (isBengali
            ? "আপনি ফ্যামিলি পুলে যুক্ত হয়েছেন!"
            : "Invitation redeemed successfully!")
      );
      setTimeout(() => {
        router.replace(
          profile.role === "guardian"
            ? ("/(parent)/today" as never)
            : ("/(caregiver)/overview" as never)
        );
      }, 600);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not accept invitation."
      );
    } finally {
      setBusy(false);
    }
  };

  const handleDecline = async () => {
    setBusy(true);
    try {
      await shongiApi("/api/invites/decline", {
        method: "POST",
        body: { code: code.trim() },
      });
      setPendingInviteCode(null);
      router.back();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not decline invite.");
    } finally {
      setBusy(false);
    }
  };

  const wrongRole = Boolean(
    profile && preview && profile.role !== preview.intendedRole
  );

  return (
    <View style={[styles.screen, { backgroundColor: palette.bg }]}>
      <ShongiHeader />
      <KeyboardAwareScrollView contentContainerStyle={styles.content} baseBottomPadding={36}>
        <ShongiText size={26} weight="800">
          {isBengali ? "ফ্যামিলি পুল আমন্ত্রণ" : "Family Pool Invitation"}
        </ShongiText>
        <ShongiText size={15} color={palette.inkSecondary}>
          {isBengali
            ? "আমন্ত্রণ কোডটি লিখে দেখুন কে আপনাকে আমন্ত্রণ জানিয়েছে।"
            : "Enter your invite code to preview who invited you before joining."}
        </ShongiText>

        <View style={{ flexDirection: "row", gap: 8 }}>
          <TextInput
            testID="invite-code-input"
            value={code}
            onChangeText={setCode}
            autoCapitalize="none"
            autoCorrect={false}
            placeholder={isBengali ? "আমন্ত্রণ কোড লিখুন" : "Enter invite code"}
            placeholderTextColor={palette.inkMuted}
            style={[
              styles.input,
              { flex: 1, borderColor: palette.borderStrong, color: palette.ink },
            ]}
          />
          <ShongiButton
            testID="invite-preview-btn"
            label={isBengali ? "দেখুন" : "Check"}
            onPress={() => loadPreview(code)}
            loading={busy}
            variant="secondary"
          />
        </View>

        {preview ? (
          <ShongiCard tone="peach">
            <ShongiBadge
              label={
                preview.intendedRole === "guardian"
                  ? isBengali
                    ? "মা-বাবার জন্য আমন্ত্রণ"
                    : "Parent Invitation"
                  : isBengali
                    ? "সন্তান/যত্নকারীর জন্য আমন্ত্রণ"
                    : "Caregiver Invitation"
              }
              tone="orange"
            />
            <ShongiText size={22} weight="800">
              {preview.poolName}
            </ShongiText>
            <ShongiText size={15} color={palette.inkSecondary}>
              {isBengali
                ? `আমন্ত্রণকারী: ${preview.inviterName} (${preview.inviterRelationship || "পরিবার"})`
                : `Invited by ${preview.inviterName} (${preview.inviterRelationship || "Family"})`}
            </ShongiText>

            {wrongRole ? (
              <ShongiCard tone="danger">
                <ShongiText size={14} weight="700" color={palette.sosRed}>
                  {isBengali
                    ? `এই আমন্ত্রণটি ${preview.intendedRole === "guardian" ? "মা-বাবা" : "সন্তান/যত্নকারী"} অ্যাকাউন্টের জন্য। সঠিক অ্যাকাউন্ট দিয়ে সাইন ইন করুন।`
                    : `This invite is intended for a ${preview.intendedRole} account, but you are signed in as ${profile?.role}. Please switch accounts.`}
                </ShongiText>
              </ShongiCard>
            ) : !profile ? (
              <View style={{ gap: 10, marginTop: 6 }}>
                <ShongiButton
                  testID="invite-signin-to-accept"
                  label={
                    isBengali
                      ? "সাইন ইন করে যোগ দিন"
                      : "Sign in to accept invite"
                  }
                  onPress={() => {
                    setPendingInviteCode(code.trim());
                    router.push("/(auth)/sign-in" as never);
                  }}
                  size="lg"
                />
                <ShongiButton
                  label={
                    isBengali
                      ? "নতুন অ্যাকাউন্ট খুলে যোগ দিন"
                      : "Create account to join"
                  }
                  onPress={() => {
                    setPendingInviteCode(code.trim());
                    router.push(
                      `/(auth)/sign-up?role=${preview.intendedRole}` as never
                    );
                  }}
                  variant="secondary"
                />
              </View>
            ) : (
              <View style={{ flexDirection: "row", gap: 10, marginTop: 6 }}>
                <ShongiButton
                  testID="invite-accept-btn"
                  label={isBengali ? "যোগ দিন" : "Accept & Join"}
                  onPress={handleAccept}
                  loading={busy}
                  style={{ flex: 1 }}
                />
                <ShongiButton
                  label={isBengali ? "প্রত্যাখ্যান" : "Decline"}
                  onPress={handleDecline}
                  variant="ghost"
                />
              </View>
            )}
          </ShongiCard>
        ) : null}

        {statusMsg ? (
          <ShongiCard tone="confirmed">
            <ShongiText size={15} weight="700" color={palette.confirmedGreen}>
              {statusMsg}
            </ShongiText>
          </ShongiCard>
        ) : null}

        {error ? (
          <ShongiCard tone="danger">
            <ShongiText size={14} weight="700" color={palette.sosRed}>
              {error}
            </ShongiText>
          </ShongiCard>
        ) : null}
      </KeyboardAwareScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: SHONGI_SPACING.xl, gap: SHONGI_SPACING.md },
  input: {
    minHeight: 52,
    borderWidth: 1.5,
    borderRadius: SHONGI_RADII.md,
    paddingHorizontal: 14,
    fontSize: 16,
  },
});
