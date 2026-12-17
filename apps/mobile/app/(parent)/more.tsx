import React, { useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { getMobileCopy } from "@shongi/shared";
import { useA11yTheme } from "@/theme/A11yThemeProvider";
import { ShongiHeader, ShongiText } from "@/components/ShongiUI";
import { SosSheet } from "@/components/SosSheet";
import { useTabBarScrollPadding } from "@/components/KeyboardAware";
import { SHONGI_RADII, SHONGI_SPACING } from "@/theme/tokens";

export default function ParentMoreScreen() {
  const router = useRouter();
  const { palette, prefs, isBengali } = useA11yTheme();
  const tabBottomPad = useTabBarScrollPadding();
  const copy = getMobileCopy(prefs.language);
  const [sosOpen, setSosOpen] = useState(false);

  // Exact established More menu order: Family FIRST, then Shongi Bazar, Scan Rx, Recipes, Games Courtyard, Profile & Comfort
  const items: {
    key: string;
    title: string;
    desc: string;
    icon: keyof typeof Ionicons.glyphMap;
    route: string;
  }[] = [
    {
      key: "family",
      title: copy.moreMenu.family,
      desc: copy.moreMenu.familyDesc,
      icon: "people-outline",
      route: "/(parent)/family",
    },
    {
      key: "bazar",
      title: copy.moreMenu.bazar,
      desc: copy.moreMenu.bazarDesc,
      icon: "cart-outline",
      route: "/(parent)/bazar",
    },
    {
      key: "scan_rx",
      title: copy.moreMenu.scanRx,
      desc: copy.moreMenu.scanRxDesc,
      icon: "scan-outline",
      route: "/(parent)/medicines?tab=scanner",
    },
    {
      key: "recipes",
      title: copy.moreMenu.recipes,
      desc: copy.moreMenu.recipesDesc,
      icon: "restaurant-outline",
      route: "/(parent)/nutrition",
    },
    {
      key: "games",
      title: copy.moreMenu.games,
      desc: copy.moreMenu.gamesDesc,
      icon: "game-controller-outline",
      route: "/(parent)/adda?tab=courtyard",
    },
    {
      key: "profile",
      title: copy.moreMenu.profile,
      desc: copy.moreMenu.profileDesc,
      icon: "settings-outline",
      route: "/(parent)/profile",
    },
  ];

  return (
    <View style={[styles.screen, { backgroundColor: palette.bg }]}>
      <ShongiHeader
        showSos
        onPressSos={() => setSosOpen(true)}
        subtitle={copy.parentTabs.more}
      />
      <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: tabBottomPad }]}>
        <ShongiText size={26} weight="800">
          {isBengali ? "আরও সুবিধা" : "More"}
        </ShongiText>
        <View style={styles.list}>
          {items.map((item, idx) => (
            <Pressable
              key={item.key}
              testID={`more-tile-${item.key}`}
              onPress={() => router.push(item.route as never)}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.tile,
                {
                  backgroundColor:
                    idx === 0 ? palette.surfacePeach : palette.surface,
                  borderColor:
                    idx === 0 ? palette.orangePeach : palette.border,
                  opacity: pressed ? 0.9 : 1,
                },
              ]}
            >
              <View
                style={[
                  styles.iconWrap,
                  {
                    backgroundColor:
                      idx === 0 ? palette.orange : palette.surfaceMuted,
                  },
                ]}
              >
                <Ionicons
                  name={item.icon}
                  size={24}
                  color={idx === 0 ? "#FFFFFF" : palette.orange}
                />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <ShongiText size={17} weight="700">
                  {item.title}
                </ShongiText>
                <ShongiText size={14} color={palette.inkSecondary}>
                  {item.desc}
                </ShongiText>
              </View>
              <Ionicons
                name="chevron-forward"
                size={22}
                color={palette.inkSecondary}
              />
            </Pressable>
          ))}
        </View>
      </ScrollView>
      <SosSheet visible={sosOpen} onClose={() => setSosOpen(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  scroll: {
    padding: SHONGI_SPACING.lg,
    gap: SHONGI_SPACING.md,
    paddingBottom: 36,
  },
  list: { gap: 10 },
  tile: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    padding: SHONGI_SPACING.lg,
    borderRadius: SHONGI_RADII.lg,
    borderWidth: 1,
    minHeight: 78,
  },
  iconWrap: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
  },
});
