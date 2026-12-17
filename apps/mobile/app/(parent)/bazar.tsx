import React, { useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";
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

function getBazarGuardWarning(name: string): { en: string; bn: string } | null {
  const lower = name.toLowerCase();
  if (lower.includes("sugar") || lower.includes("chini") || lower.includes("চিনি") || lower.includes("mishti")) {
    return {
      en: "High sugar — consider smaller portions or stevia/fruit swap.",
      bn: "অতিরিক্ত চিনি — ডায়াবেটিসের জন্য পরিমিত ব্যবহার করুন।",
    };
  }
  if (lower.includes("salt") || lower.includes("lobon") || lower.includes("লবণ") || lower.includes("chips")) {
    return {
      en: "Watch sodium intake if managing blood pressure.",
      bn: "উচ্চ রক্তচাপ থাকলে লবণের পরিমাণ কম রাখুন।",
    };
  }
  return null;
}

export default function ParentBazarScreen() {
  const { guardianData, refreshData } = useAuth();
  const { palette, isBengali } = useA11yTheme();
  const tabBottomPad = useTabBarScrollPadding();
  const [sosOpen, setSosOpen] = useState(false);
  const [name, setName] = useState("");
  const [qty, setQty] = useState("1 kg");
  const [busy, setBusy] = useState(false);

  const items = guardianData?.bazarItems ?? [];

  const persistItems = async (
    next: {
      id?: string;
      name: string;
      quantityLabel: string;
      category: string;
      guardWarning?: Record<string, unknown> | null;
    }[]
  ) => {
    setBusy(true);
    try {
      await shongiApi("/api/guardian/bazar", {
        method: "PUT",
        body: { items: next },
      });
      await refreshData({ silent: true });
    } finally {
      setBusy(false);
    }
  };

  const handleAdd = async () => {
    if (!name.trim()) return;
    const warning = getBazarGuardWarning(name.trim());
    const next = [
      ...items,
      {
        name: name.trim(),
        quantityLabel: qty.trim() || "1 pc",
        category: "grocery",
        guardWarning: warning,
      },
    ];
    setName("");
    await persistItems(next);
  };

  const handleRemove = async (idx: number) => {
    const next = items.filter((_, i) => i !== idx);
    await persistItems(next);
  };

  return (
    <View style={[styles.screen, { backgroundColor: palette.bg }]}>
      <ShongiHeader
        showSos
        onPressSos={() => setSosOpen(true)}
        subtitle={isBengali ? "সঙ্গী বাজার" : "Shongi Bazar"}
      />
      <KeyboardAwareScrollView
        contentContainerStyle={styles.scroll}
        baseBottomPadding={tabBottomPad}
      >
        <ShongiText size={26} weight="800">
          {isBengali ? "সঙ্গী বাজার তালিকা" : "Shongi Bazar List"}
        </ShongiText>

        <ShongiCard tone="peach">
          <TextInput
            testID="bazar-item-name"
            value={name}
            onChangeText={setName}
            placeholder={isBengali ? "পণ্যের নাম (যেমন: লাউ, ডাল)" : "Item name (e.g. Bottle gourd, Dal)"}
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
          <TextInput
            value={qty}
            onChangeText={setQty}
            placeholder={isBengali ? "পরিমাণ (যেমন: ১ কেজি)" : "Quantity (e.g. 1 kg)"}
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
            testID="bazar-add-btn"
            label={isBengali ? "তালিকায় যোগ করুন" : "Add to Bazar List"}
            onPress={handleAdd}
            loading={busy}
          />
        </ShongiCard>

        {items.length === 0 ? (
          <ShongiCard tone="muted">
            <ShongiText size={15} color={palette.inkSecondary}>
              {isBengali ? "বাজারের তালিকা এখনো খালি।" : "Your grocery list is empty."}
            </ShongiText>
          </ShongiCard>
        ) : (
          items.map((item, idx) => {
            const warn = item.guardWarning as { en?: string; bn?: string } | null;
            return (
              <ShongiCard key={item.id || `${item.name}-${idx}`} tone="white">
                <View style={styles.rowBetween}>
                  <View style={{ flex: 1 }}>
                    <ShongiText size={17} weight="700">
                      {item.name}
                    </ShongiText>
                    <ShongiText size={14} color={palette.inkSecondary}>
                      {item.quantityLabel}
                    </ShongiText>
                  </View>
                  <ShongiButton
                    label={isBengali ? "মুছুন" : "Remove"}
                    onPress={() => handleRemove(idx)}
                    variant="ghost"
                  />
                </View>
                {warn?.en || warn?.bn ? (
                  <ShongiBadge
                    label={isBengali ? warn.bn || warn.en || "" : warn.en || ""}
                    tone="pending"
                  />
                ) : null}
              </ShongiCard>
            );
          })
        )}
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
});
