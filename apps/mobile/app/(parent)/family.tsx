import React, { useState } from "react";
import {
  RefreshControl,
  Share,
  StyleSheet,
  Switch,
  TextInput,
  View,
} from "react-native";
import * as Clipboard from "expo-clipboard";
import { useRouter } from "expo-router";
import { useAuth } from "@/lib/AuthProvider";
import { shongiApi } from "@/lib/api-client";
import { useA11yTheme } from "@/theme/A11yThemeProvider";
import {
  ShongiBadge,
  ShongiButton,
  ShongiCard,
  ShongiHeader,
  ShongiText,
} from "@/components/ShongiUI";
import { SosSheet } from "@/components/SosSheet";
import {
  KeyboardAwareScrollView,
  useTabBarScrollPadding,
} from "@/components/KeyboardAware";
import { SHONGI_RADII, SHONGI_SPACING } from "@/theme/tokens";
import type { GuardianSharingGrant, PoolInvitation } from "@shongi/shared";

export default function ParentFamilyScreen() {
  const router = useRouter();
  const { guardianData, refreshData } = useAuth();
  const { palette, isBengali } = useA11yTheme();
  const tabBottomPad = useTabBarScrollPadding();
  const [sosOpen, setSosOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [poolNameInput, setPoolNameInput] = useState("");
  const [inviteeHint, setInviteeHint] = useState("");
  const [createdCode, setCreatedCode] = useState<{
    rawCode: string;
    inviteUrl: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");

  const pool = guardianData?.pool ?? null;
  const grants = guardianData?.grants ?? [];
  const pendingInvitations = guardianData?.pendingInvitations ?? [];

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshData({ silent: true });
    } finally {
      setRefreshing(false);
    }
  };

  const handleCreatePool = async () => {
    if (!poolNameInput.trim()) return;
    setBusy(true);
    setFeedback("");
    try {
      await shongiApi("/api/pools", {
        method: "POST",
        body: { name: poolNameInput.trim() },
      });
      setPoolNameInput("");
      await refreshData({ silent: true });
      setFeedback(
        isBengali ? "ফ্যামিলি পুল তৈরি হয়েছে।" : "Family Pool created."
      );
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Could not create pool.");
    } finally {
      setBusy(false);
    }
  };

  const handleCreateInvite = async () => {
    setBusy(true);
    setFeedback("");
    try {
      const res = await shongiApi<{ rawCode: string; inviteUrl: string }>(
        "/api/invites",
        {
          method: "POST",
          body: {
            intendedRole: "caregiver",
            inviteeNameHint: inviteeHint.trim() || "Family member",
            relationshipHint: "Child",
            isBound: false,
            expiresInHours: 72,
          },
        }
      );
      setCreatedCode({ rawCode: res.rawCode, inviteUrl: res.inviteUrl });
      setInviteeHint("");
      await refreshData({ silent: true });
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Could not create invite.");
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmClaim = async (inv: PoolInvitation, approve: boolean) => {
    setBusy(true);
    try {
      await shongiApi(`/api/invites/${inv.id}/confirm`, {
        method: "POST",
        body: { approve },
      });
      await refreshData({ silent: true });
    } finally {
      setBusy(false);
    }
  };

  const handleRevokeInvite = async (inv: PoolInvitation) => {
    setBusy(true);
    try {
      await shongiApi(`/api/invites/${inv.id}/revoke`, { method: "POST" });
      await refreshData({ silent: true });
    } finally {
      setBusy(false);
    }
  };

  const handleGrantPatch = async (
    grant: GuardianSharingGrant,
    patch: Record<string, unknown>
  ) => {
    setBusy(true);
    setFeedback("");
    try {
      await shongiApi(`/api/grants/${grant.id}`, {
        method: "PATCH",
        body: patch,
      });
      await refreshData({ silent: true });
      setFeedback(
        isBengali
          ? "শেয়ারিং অনুমতি আপডেট হয়েছে।"
          : "Sharing permission updated."
      );
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Update failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={[styles.screen, { backgroundColor: palette.bg }]}>
      <ShongiHeader
        showSos
        onPressSos={() => setSosOpen(true)}
        subtitle={isBengali ? "পরিবার ও অনুমতি" : "Family & Consent"}
      />

      <KeyboardAwareScrollView
        contentContainerStyle={styles.scroll}
        baseBottomPadding={tabBottomPad}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={palette.orange}
          />
        }
      >
        <ShongiText size={26} weight="800">
          {pool
            ? pool.name
            : isBengali
              ? "আপনার ফ্যামিলি পুল"
              : "Your Family Pool"}
        </ShongiText>
        <ShongiText size={15} color={palette.inkSecondary}>
          {isBengali
            ? "কে আপনার কোন তথ্য দেখতে পাবেন তা সম্পূর্ণ আপনার নিয়ন্ত্রণে।"
            : "You decide exactly who joins and which categories are shared."}
        </ShongiText>

        {feedback ? (
          <ShongiCard tone="confirmed">
            <ShongiText size={14} weight="700" color={palette.confirmedGreen}>
              {feedback}
            </ShongiText>
          </ShongiCard>
        ) : null}

        {!pool ? (
          <ShongiCard tone="peach">
            <ShongiText size={18} weight="700">
              {isBengali ? "ফ্যামিলি পুল তৈরি করুন" : "Start a Family Pool"}
            </ShongiText>
            <TextInput
              value={poolNameInput}
              onChangeText={setPoolNameInput}
              placeholder={isBengali ? "পরিবারের নাম" : "Family name"}
              placeholderTextColor={palette.inkMuted}
              style={[
                styles.input,
                {
                  borderColor: palette.borderStrong,
                  color: palette.ink,
                  backgroundColor: palette.surface,
                },
              ]}
            />
            <View style={{ flexDirection: "row", gap: 8 }}>
              <ShongiButton
                label={isBengali ? "তৈরি করুন" : "Create Pool"}
                onPress={handleCreatePool}
                loading={busy}
                style={{ flex: 1 }}
              />
              <ShongiButton
                label={isBengali ? "কোড দিয়ে যোগ দিন" : "Enter Invite Code"}
                onPress={() => router.push("/(auth)/invite" as never)}
                variant="secondary"
                style={{ flex: 1 }}
              />
            </View>
          </ShongiCard>
        ) : (
          <ShongiCard tone="peach">
            <ShongiText size={18} weight="700">
              {isBengali
                ? "সন্তান বা যত্নকারীকে আমন্ত্রণ জানান"
                : "Invite a son, daughter, or caregiver"}
            </ShongiText>
            <TextInput
              testID="parent-invitee-name"
              value={inviteeHint}
              onChangeText={setInviteeHint}
              placeholder={isBengali ? "নাম (যেমন: ফারহানা)" : "Name (e.g. Farhana)"}
              placeholderTextColor={palette.inkMuted}
              style={[
                styles.input,
                {
                  borderColor: palette.borderStrong,
                  color: palette.ink,
                  backgroundColor: palette.surface,
                },
              ]}
            />
            <ShongiButton
              testID="parent-create-invite"
              label={isBengali ? "আমন্ত্রণ কোড তৈরি করুন" : "Generate Invite Code"}
              onPress={handleCreateInvite}
              loading={busy}
              icon="share-outline"
            />
            {createdCode ? (
              <ShongiCard tone="white">
                <ShongiText size={13} color={palette.inkSecondary}>
                  {isBengali ? "একবার ব্যবহারযোগ্য কোড:" : "Single-use invite code:"}
                </ShongiText>
                <ShongiText
                  testID="parent-created-invite-code"
                  size={22}
                  weight="800"
                  color={palette.orange}
                  bengali={false}
                >
                  {createdCode.rawCode}
                </ShongiText>
                <View style={{ flexDirection: "row", gap: 8 }}>
                  <ShongiButton
                    label={isBengali ? "কপি" : "Copy"}
                    onPress={() => {
                      Clipboard.setStringAsync(createdCode.rawCode).catch(
                        () => undefined
                      );
                      setFeedback(isBengali ? "কোড কপি হয়েছে।" : "Code copied.");
                    }}
                    variant="secondary"
                    style={{ flex: 1 }}
                  />
                  <ShongiButton
                    label={isBengali ? "শেয়ার" : "Share"}
                    onPress={() =>
                      Share.share({
                        message: `${isBengali ? "সঙ্গী পরিবারে যোগ দিন:" : "Join our Shongi Family Pool:"} ${createdCode.inviteUrl} (Code: ${createdCode.rawCode})`,
                      }).catch(() => undefined)
                    }
                    variant="primary"
                    style={{ flex: 1 }}
                  />
                </View>
              </ShongiCard>
            ) : null}
          </ShongiCard>
        )}

        {/* Pending Invitations & Unbound Claim Approvals */}
        {pendingInvitations.length > 0 ? (
          <View style={{ gap: 10 }}>
            <ShongiText size={18} weight="800">
              {isBengali ? "অপেক্ষমান আমন্ত্রণ" : "Pending Invitations"}
            </ShongiText>
            {pendingInvitations.map((inv) => (
              <ShongiCard key={inv.id} tone="white">
                <View style={styles.rowBetween}>
                  <ShongiText size={16} weight="700">
                    {inv.claimedByName || inv.inviteeNameHint || "Family invite"}
                  </ShongiText>
                  <ShongiBadge label={inv.status} tone="pending" />
                </View>
                {inv.status === "awaiting_inviter_approval" ? (
                  <View style={{ flexDirection: "row", gap: 8 }}>
                    <ShongiButton
                      label={isBengali ? "অনুমোদন দিন" : "Approve"}
                      onPress={() => handleConfirmClaim(inv, true)}
                      style={{ flex: 1 }}
                    />
                    <ShongiButton
                      label={isBengali ? "প্রত্যাখ্যান" : "Decline"}
                      onPress={() => handleConfirmClaim(inv, false)}
                      variant="ghost"
                    />
                  </View>
                ) : (
                  <ShongiButton
                    label={isBengali ? "বাতিল করুন" : "Revoke"}
                    onPress={() => handleRevokeInvite(inv)}
                    variant="ghost"
                  />
                )}
              </ShongiCard>
            ))}
          </View>
        ) : null}

        {/* Per-Caregiver Explicit Sharing Consent Matrix */}
        <View style={{ gap: 12 }}>
          <ShongiText size={19} weight="800">
            {isBengali ? "যাঁদের সাথে তথ্য শেয়ার করছেন" : "Family Sharing Controls"}
          </ShongiText>
          {grants.length === 0 ? (
            <ShongiCard tone="muted">
              <ShongiText size={14} color={palette.inkSecondary}>
                {isBengali
                  ? "এখনো কোনো যত্নকারী যুক্ত নন।"
                  : "No caregivers connected yet."}
              </ShongiText>
            </ShongiCard>
          ) : (
            grants.map((grant) => (
              <ShongiCard key={grant.id} tone="white">
                <View style={styles.rowBetween}>
                  <View style={{ flex: 1 }}>
                    <ShongiText size={18} weight="800">
                      {grant.caregiverName || "Caregiver"}
                    </ShongiText>
                    <ShongiText size={13} color={palette.inkSecondary}>
                      {grant.caregiverRelationship || "Family"}
                    </ShongiText>
                  </View>
                  <ShongiBadge
                    label={grant.status}
                    tone={
                      grant.status === "approved"
                        ? "confirmed"
                        : grant.status === "pending_approval"
                          ? "pending"
                          : "danger"
                    }
                  />
                </View>

                {grant.status === "pending_approval" ? (
                  <View style={{ flexDirection: "row", gap: 8 }}>
                    <ShongiButton
                      testID={`grant-approve-${grant.id}`}
                      label={isBengali ? "অনুমোদন করুন" : "Approve access"}
                      onPress={() =>
                        handleGrantPatch(grant, { status: "approved" })
                      }
                      style={{ flex: 1 }}
                    />
                    <ShongiButton
                      label={isBengali ? "বাতিল" : "Decline"}
                      onPress={() =>
                        handleGrantPatch(grant, { status: "revoked" })
                      }
                      variant="ghost"
                    />
                  </View>
                ) : grant.status === "approved" ? (
                  <View style={{ gap: 8 }}>
                    {(
                      [
                        [
                          "shareMedicines",
                          isBengali ? "ওষুধের তথ্য" : "Medicines",
                          grant.shareMedicines,
                        ],
                        [
                          "shareMeals",
                          isBengali ? "খাবার ও স্বাস্থ্য" : "Meals & Health",
                          grant.shareMeals,
                        ],
                        [
                          "shareCheckIns",
                          isBengali ? "প্রতিদিনের খোঁজ" : "Daily check-ins",
                          grant.shareCheckIns,
                        ],
                        [
                          "shareGames",
                          isBengali ? "উঠান ও খেলা" : "Games & Activity",
                          grant.shareGames,
                        ],
                        [
                          "shareEmergency",
                          isBengali ? "জরুরি এসওএস ও তথ্য" : "Emergency SOS",
                          grant.shareEmergency,
                        ],
                      ] as const
                    ).map(([field, label, val]) => (
                      <View key={field} style={styles.toggleRow}>
                        <ShongiText size={15} weight="600" style={{ flex: 1 }}>
                          {label}
                        </ShongiText>
                        <Switch
                          testID={`grant-${grant.id}-${field}`}
                          value={Boolean(val)}
                          onValueChange={(next) =>
                            handleGrantPatch(grant, { [field]: next })
                          }
                          trackColor={{
                            false: palette.borderStrong,
                            true: palette.orange,
                          }}
                          thumbColor="#FFFFFF"
                        />
                      </View>
                    ))}
                    <ShongiButton
                      testID={`grant-revoke-${grant.id}`}
                      label={
                        isBengali
                          ? "এই ব্যক্তির অ্যাক্সেস বন্ধ করুন"
                          : "Revoke access"
                      }
                      onPress={() =>
                        handleGrantPatch(grant, { status: "revoked" })
                      }
                      variant="danger"
                    />
                  </View>
                ) : (
                  <ShongiButton
                    label={isBengali ? "পুনরায় অনুমোদন দিন" : "Restore access"}
                    onPress={() =>
                      handleGrantPatch(grant, { status: "approved" })
                    }
                    variant="secondary"
                  />
                )}
              </ShongiCard>
            ))
          )}
        </View>
      </KeyboardAwareScrollView>

      <SosSheet visible={sosOpen} onClose={() => setSosOpen(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  scroll: {
    padding: SHONGI_SPACING.lg,
    gap: SHONGI_SPACING.md,
    paddingBottom: 40,
  },
  input: {
    minHeight: 50,
    borderWidth: 1.5,
    borderRadius: SHONGI_RADII.md,
    paddingHorizontal: 14,
    fontSize: 16,
  },
  rowBetween: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  toggleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 4,
  },
});
