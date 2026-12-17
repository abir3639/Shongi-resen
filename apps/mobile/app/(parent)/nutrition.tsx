import React, { useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { useA11yTheme } from "@/theme/A11yThemeProvider";
import {
  ShongiBadge,
  ShongiButton,
  ShongiCard,
  ShongiHeader,
  ShongiText,
} from "@/components/ShongiUI";
import { SosSheet } from "@/components/SosSheet";
import { useTabBarScrollPadding } from "@/components/KeyboardAware";
import { SHONGI_SPACING } from "@/theme/tokens";

const SENIOR_RECIPES = [
  {
    id: "lau-chingri",
    titleEn: "Light Lau-Chingri Stew",
    titleBn: "হালকা লাউ-চিংড়ি ঝোল",
    tagEn: "Low GI · Easy to digest",
    tagBn: "কম শর্করা · সহজপাচ্য",
    descEn:
      "Bottle gourd cooked with minimal mustard oil, turmeric, cumin and ginger. Gentle on blood sugar and digestion.",
    descBn:
      "অল্প সরিষার তেল, হলুদ, জিরা ও আদা দিয়ে রান্না করা লাউয়ের ঝোল। ডায়াবেটিস ও হজমের জন্য খুব উপকারী।",
  },
  {
    id: "moong-dal-khichuri",
    titleEn: "Soft Moong Dal & Vegetable Khichuri",
    titleBn: "সবজি ও মুগ ডালের নরম খিচুড়ি",
    tagEn: "Protein-rich · Heart friendly",
    tagBn: "প্রোটিনসমৃদ্ধ · হৃদযন্ত্রবান্ধব",
    descEn:
      "Equal parts red rice and roasted moong dal simmered with papaya, spinach, and low salt.",
    descBn:
      "লাল চাল ও ভাজা মুগ ডালের সাথে পেঁপে ও পালং শাক দিয়ে অল্প লবণে রান্না নরম খিচুড়ি।",
  },
  {
    id: "rui-patla-jhol",
    titleEn: "Rui Fish & Green Papaya Broth",
    titleBn: "রুই মাছ ও কাঁচা পেঁপের পাতলা ঝোল",
    tagEn: "Omega-3 · Light dinner",
    tagBn: "ওমেগা-৩ · হালকা রাতের খাবার",
    descEn:
      "Warm thin broth with green papaya, cumin powder, and fresh coriander — ideal for evening comfort.",
    descBn:
      "কাঁচা পেঁপে, জিরা গুঁড়া ও ধনেপাতা দিয়ে রুই মাছের পাতলা ঝোল—রাতের খাবারের জন্য দারুণ।",
  },
];

export default function ParentNutritionScreen() {
  const { palette, isBengali, speak } = useA11yTheme();
  const tabBottomPad = useTabBarScrollPadding();
  const [sosOpen, setSosOpen] = useState(false);

  return (
    <View style={[styles.screen, { backgroundColor: palette.bg }]}>
      <ShongiHeader
        showSos
        onPressSos={() => setSosOpen(true)}
        subtitle={isBengali ? "পুষ্টি ও রেসিপি" : "Recipes"}
      />
      <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: tabBottomPad }]}>
        <ShongiText size={26} weight="800">
          {isBengali ? "বয়স্ক-বান্ধব দেশি খাবার" : "Senior-Friendly Bengali Recipes"}
        </ShongiText>
        <ShongiText size={15} color={palette.inkSecondary}>
          {isBengali
            ? "কম তেল, কম লবণ ও সহজপাচ্য ঘরোয়া খাবারের পরামর্শ।"
            : "Gentle, low-oil, blood-sugar-conscious home meals tailored for Bangladeshi families."}
        </ShongiText>

        {SENIOR_RECIPES.map((r) => (
          <ShongiCard key={r.id} tone="white">
            <ShongiBadge
              label={isBengali ? r.tagBn : r.tagEn}
              tone="orange"
            />
            <ShongiText size={20} weight="800">
              {isBengali ? r.titleBn : r.titleEn}
            </ShongiText>
            <ShongiText size={15} color={palette.inkSecondary}>
              {isBengali ? r.descBn : r.descEn}
            </ShongiText>
            <ShongiButton
              label={isBengali ? "পড়ে শোনাও" : "Read aloud"}
              onPress={() =>
                speak(
                  isBengali ? `${r.titleBn}। ${r.descBn}` : `${r.titleEn}. ${r.descEn}`
                )
              }
              variant="soft"
              icon="volume-high-outline"
            />
          </ShongiCard>
        ))}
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
    paddingBottom: 40,
  },
});
