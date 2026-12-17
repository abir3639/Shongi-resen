import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Keyboard,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  type TextProps,
  type TextStyle,
  View,
  type ViewStyle,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  BENGALI_FONT_FAMILY,
  safeLineHeight,
  SHONGI_RADII,
  SHONGI_SPACING,
  SHONGI_TOUCH,
} from "@/theme/tokens";
import { useA11yTheme } from "@/theme/A11yThemeProvider";
import {
  KeyboardAwareScrollView,
  useKeyboardOverlap,
} from "./KeyboardAware";

export interface ShongiTextProps extends TextProps {
  size?: number;
  weight?: "400" | "500" | "600" | "700" | "800";
  color?: string;
  align?: "left" | "center" | "right";
  bengali?: boolean;
}

/**
 * Typography primitive that guarantees Bengali script (Noto Sans Bengali)
 * renders with generous line-height and Android includeFontPadding so vowel
 * marks and conjuncts never clip at any text scale.
 */
export function ShongiText({
  size = 16,
  weight = "400",
  color,
  align = "left",
  bengali,
  style,
  children,
  ...rest
}: ShongiTextProps) {
  const { palette, scaled, isBengali } = useA11yTheme();
  const useBn = bengali ?? isBengali;
  const computedSize = scaled(size);
  const computedLineHeight = safeLineHeight(computedSize, useBn);

  const computedStyle: TextStyle = {
    fontSize: computedSize,
    lineHeight: computedLineHeight,
    fontWeight: weight,
    color: color ?? palette.ink,
    textAlign: align,
    // On Android, the OS natively bundles full multi-weight Noto Sans Bengali
    // (Regular/Medium/Bold). Forcing single-weight NotoSansBengali-Regular.ttf
    // with fontWeight 700/800 triggers Fabric faux-bold under-measurement.
    fontFamily:
      useBn && Platform.OS !== "android" ? BENGALI_FONT_FAMILY : undefined,
    includeFontPadding: true,
  };

  // Android 15 (API 35) Fabric StaticLayout under-measures the trailing Bengali
  // word in MeasureMode.AT_MOST containers (badges, pills, centered buttons),
  // causing the final word to wrap off a 1-line box. Appending a non-breaking
  // space on Android + textBreakStrategy="simple" ensures full HarfBuzz width.
  const safeChildren =
    Platform.OS === "android" &&
    typeof children === "string" &&
    /[\u0980-\u09FF]/.test(children) &&
    !children.endsWith("\u00A0")
      ? `${children}\u00A0\u00A0`
      : children;

  return (
    <Text
      allowFontScaling
      maxFontSizeMultiplier={1.65}
      textBreakStrategy="simple"
      android_hyphenationFrequency="none"
      style={[computedStyle, style]}
      {...rest}
    >
      {safeChildren}
    </Text>
  );
}

export interface ShongiButtonProps {
  label: string;
  onPress: () => void;
  variant?: "primary" | "secondary" | "soft" | "ghost" | "danger";
  size?: "md" | "lg" | "hero";
  loading?: boolean;
  disabled?: boolean;
  icon?: keyof typeof Ionicons.glyphMap;
  accessibilityHint?: string;
  testID?: string;
  style?: ViewStyle;
}

export function ShongiButton({
  label,
  onPress,
  variant = "primary",
  size = "md",
  loading = false,
  disabled = false,
  icon,
  accessibilityHint,
  testID,
  style,
}: ShongiButtonProps) {
  const { palette, reducedMotion } = useA11yTheme();
  const isDisabled = disabled || loading;

  const minHeight =
    size === "hero"
      ? SHONGI_TOUCH.parentHero
      : size === "lg"
        ? SHONGI_TOUCH.parentPrimary
        : SHONGI_TOUCH.minimum;

  const bg =
    variant === "primary"
      ? palette.orange
      : variant === "danger"
        ? palette.sosRed
        : variant === "soft"
          ? palette.surfacePeachStrong
          : variant === "secondary"
            ? palette.surfaceMuted
            : "transparent";

  const borderColor =
    variant === "secondary"
      ? palette.border
      : variant === "soft"
        ? palette.orangePeach
        : variant === "ghost"
          ? palette.border
          : "transparent";

  const fg =
    variant === "primary" || variant === "danger"
      ? palette.orangeOnSolid
      : variant === "soft"
        ? palette.orange
        : palette.ink;

  const handlePress = () => {
    if (isDisabled) return;
    if (!reducedMotion) {
      Haptics.impactAsync(
        variant === "danger"
          ? Haptics.ImpactFeedbackStyle.Heavy
          : Haptics.ImpactFeedbackStyle.Light
      ).catch(() => undefined);
    }
    onPress();
  };

  return (
    <Pressable
      testID={testID}
      onPress={handlePress}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      style={({ pressed }) => [
        styles.buttonBase,
        {
          minHeight,
          backgroundColor: bg,
          borderColor,
          borderWidth: borderColor === "transparent" ? 0 : 1,
          opacity: isDisabled ? 0.55 : pressed ? 0.88 : 1,
          transform: pressed && !reducedMotion ? [{ scale: 0.985 }] : [],
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={fg} size="small" />
      ) : (
        <View style={styles.buttonInner}>
          {icon ? <Ionicons name={icon} size={size === "hero" ? 24 : 20} color={fg} /> : null}
          <ShongiText
            size={size === "hero" ? 19 : size === "lg" ? 17 : 15}
            weight="700"
            color={fg}
            align="center"
            style={{ flexShrink: 1 }}
          >
            {label}
          </ShongiText>
        </View>
      )}
    </Pressable>
  );
}

export function ShongiCard({
  children,
  tone = "white",
  style,
}: {
  children: React.ReactNode;
  tone?: "white" | "peach" | "muted" | "danger" | "confirmed";
  style?: ViewStyle;
}) {
  const { palette } = useA11yTheme();
  const bg =
    tone === "peach"
      ? palette.surfacePeach
      : tone === "muted"
        ? palette.surfaceMuted
        : tone === "danger"
          ? palette.sosRedBg
          : tone === "confirmed"
            ? palette.confirmedGreenBg
            : palette.surface;
  const borderColor =
    tone === "peach"
      ? palette.orangePeach
      : tone === "danger"
        ? palette.sosRedBorder
        : tone === "confirmed"
          ? palette.confirmedGreenBorder
          : palette.border;

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: bg,
          borderColor,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

export function ShongiBadge({
  label,
  tone = "neutral",
}: {
  label: string;
  tone?: "neutral" | "orange" | "confirmed" | "pending" | "danger";
}) {
  const { palette } = useA11yTheme();
  const bg =
    tone === "orange"
      ? palette.surfacePeachStrong
      : tone === "confirmed"
        ? palette.confirmedGreenBg
        : tone === "pending"
          ? palette.pendingAmberBg
          : tone === "danger"
            ? palette.sosRedBg
            : palette.surfaceMuted;
  const fg =
    tone === "orange"
      ? palette.orange
      : tone === "confirmed"
        ? palette.confirmedGreen
        : tone === "pending"
          ? palette.pendingAmber
          : tone === "danger"
            ? palette.sosRed
            : palette.inkSecondary;

  return (
    <View style={[styles.badge, { backgroundColor: bg }]}>
      <ShongiText size={12} weight="700" color={fg}>
        {label}
      </ShongiText>
    </View>
  );
}

/**
 * Established Kivo-inspired Shongi header:
 * [Shongi wordmark with orange dot] ... [SOS (parent)] [BN/EN] [A+]
 * Compact, non-overlapping at 320px+, with full safe-area inset support.
 */
export function ShongiHeader({
  showSos = false,
  onPressSos,
  rightExtra,
  subtitle,
}: {
  showSos?: boolean;
  onPressSos?: () => void;
  rightExtra?: React.ReactNode;
  subtitle?: string;
}) {
  const insets = useSafeAreaInsets();
  const { palette, prefs, toggleLanguage, cycleTextScale, isBengali } =
    useA11yTheme();

  return (
    <View
      style={[
        styles.header,
        {
          paddingTop: Math.max(insets.top, 8) + 6,
          backgroundColor: palette.bg,
          borderBottomColor: palette.border,
        },
      ]}
    >
      <View style={styles.headerBrandRow}>
        <View style={styles.brandWordmarkWrap}>
          <View style={[styles.brandDot, { backgroundColor: palette.orange }]} />
          <View>
            <ShongiText size={20} weight="800" color={palette.ink} bengali={false}>
              Shongi
            </ShongiText>
            {subtitle ? (
              <ShongiText size={12} color={palette.inkSecondary}>
                {subtitle}
              </ShongiText>
            ) : null}
          </View>
        </View>

        <View style={styles.headerControls}>
          {showSos && onPressSos ? (
            <Pressable
              testID="header-sos-btn"
              onPress={onPressSos}
              accessibilityRole="button"
              accessibilityLabel={
                isBengali ? "জরুরি এসওএস সাহায্য" : "Emergency SOS"
              }
              style={({ pressed }) => [
                styles.sosChip,
                {
                  backgroundColor: palette.sosRed,
                  opacity: pressed ? 0.85 : 1,
                },
              ]}
            >
              <Ionicons name="alert-circle" size={16} color="#FFFFFF" />
              <ShongiText size={13} weight="800" color="#FFFFFF" bengali={false}>
                SOS
              </ShongiText>
            </Pressable>
          ) : null}

          <Pressable
            testID="header-lang-toggle"
            onPress={toggleLanguage}
            accessibilityRole="button"
            accessibilityLabel={
              isBengali ? "Switch language to English" : "বাংলা ভাষায় পরিবর্তন করুন"
            }
            style={[
              styles.headerPill,
              { backgroundColor: palette.surfaceMuted, borderColor: palette.border },
            ]}
          >
            <ShongiText size={13} weight="700" color={palette.ink}>
              {prefs.language === "bn" ? "EN" : "বাংলা"}
            </ShongiText>
          </Pressable>

          <Pressable
            testID="header-text-scale"
            onPress={cycleTextScale}
            accessibilityRole="button"
            accessibilityLabel={
              isBengali ? "লেখার আকার পরিবর্তন করুন" : "Change text size"
            }
            style={[
              styles.headerPill,
              {
                backgroundColor:
                  prefs.textScaleTier === "normal"
                    ? palette.surfaceMuted
                    : palette.surfacePeachStrong,
                borderColor:
                  prefs.textScaleTier === "normal"
                    ? palette.border
                    : palette.orange,
              },
            ]}
          >
            <ShongiText
              size={13}
              weight="700"
              color={
                prefs.textScaleTier === "normal" ? palette.ink : palette.orange
              }
              bengali={false}
            >
              {prefs.textScaleTier === "extra_large"
                ? "A++"
                : prefs.textScaleTier === "large"
                  ? "A+"
                  : "A"}
            </ShongiText>
          </Pressable>

          {rightExtra}
        </View>
      </View>
    </View>
  );
}

/**
 * Kivo-inspired signature horizontal sliding pill track with crisp white active tab.
 * Automatically scrolls the selected tab fully into view with end clearance so
 * long Bengali labels never clip at the right edge or at enlarged text scales.
 */
export function SlidingSegmentTrack<T extends string>({
  items,
  selectedKey,
  onSelect,
}: {
  items: { key: T; label: string; badge?: number }[];
  selectedKey: T;
  onSelect: (key: T) => void;
}) {
  const { palette, prefs } = useA11yTheme();
  const scrollRef = useRef<ScrollView>(null);
  const [trackWidth, setTrackWidth] = useState(0);
  const pillLayoutsRef = useRef<Record<string, { x: number; width: number }>>({});

  useEffect(() => {
    const layout = pillLayoutsRef.current[selectedKey];
    if (!layout || trackWidth <= 0) return;
    const targetX = Math.max(0, layout.x - (trackWidth - layout.width) / 2);
    scrollRef.current?.scrollTo({ x: targetX, animated: true });
  }, [selectedKey, trackWidth, prefs.textScaleTier, prefs.language]);

  return (
    <View
      onLayout={(e) => setTrackWidth(e.nativeEvent.layout.width)}
      style={[
        styles.segmentTrackOuter,
        { backgroundColor: palette.surfaceMuted, borderColor: palette.border },
      ]}
    >
      <ScrollView
        ref={scrollRef}
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.segmentTrackContent}
      >
        {items.map((item) => {
          const active = item.key === selectedKey;
          return (
            <Pressable
              key={item.key}
              testID={`segment-${item.key}`}
              onLayout={(e) => {
                const { x, width } = e.nativeEvent.layout;
                pillLayoutsRef.current[item.key] = { x, width };
                if (item.key === selectedKey && trackWidth > 0) {
                  const targetX = Math.max(0, x - (trackWidth - width) / 2);
                  scrollRef.current?.scrollTo({ x: targetX, animated: false });
                }
              }}
              onPress={() => onSelect(item.key)}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              style={[
                styles.segmentPill,
                active && {
                  backgroundColor: palette.surface,
                  borderColor: palette.border,
                  ...Platform.select({
                    ios: {
                      shadowColor: "#191919",
                      shadowOpacity: 0.08,
                      shadowRadius: 6,
                      shadowOffset: { width: 0, height: 2 },
                    },
                    android: { elevation: 2 },
                  }),
                },
              ]}
            >
              <ShongiText
                size={14}
                weight={active ? "700" : "600"}
                color={active ? palette.orange : palette.inkSecondary}
                numberOfLines={1}
              >
                {item.label}
              </ShongiText>
              {typeof item.badge === "number" && item.badge > 0 ? (
                <View
                  style={[
                    styles.segmentBadge,
                    { backgroundColor: palette.orange },
                  ]}
                >
                  <ShongiText size={11} weight="700" color="#FFFFFF" bengali={false}>
                    {item.badge}
                  </ShongiText>
                </View>
              ) : null}
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

export function BottomSheetModal({
  visible,
  title,
  onClose,
  children,
  footer,
  testID,
}: {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  testID?: string;
}) {
  const insets = useSafeAreaInsets();
  const { palette, isBengali } = useA11yTheme();
  const { keyboardVisible, keyboardOverlap, windowHeight } = useKeyboardOverlap({
    interceptBack: false,
  });

  const handleRequestClose = () => {
    if (keyboardVisible) {
      Keyboard.dismiss();
      return;
    }
    onClose();
  };

  const maxSheetHeight = keyboardVisible
    ? Math.max(240, windowHeight - keyboardOverlap - Math.max(insets.top, 12) - 16)
    : Math.max(320, Math.round(windowHeight * 0.88));

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      statusBarTranslucent
      onRequestClose={handleRequestClose}
    >
      <View
        testID={testID}
        style={[
          styles.modalOverlay,
          keyboardOverlap > 0 ? { paddingBottom: keyboardOverlap } : null,
        ]}
      >
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={handleRequestClose}
          accessibilityLabel={isBengali ? "বন্ধ করুন" : "Close"}
        />
        <View
          style={[
            styles.modalSheet,
            {
              backgroundColor: palette.bg,
              borderColor: palette.border,
              maxHeight: maxSheetHeight,
              paddingBottom: keyboardVisible
                ? 12
                : Math.max(insets.bottom, 16) + 8,
            },
          ]}
        >
          <View style={styles.modalHandle} />
          <View style={styles.modalHeaderRow}>
            <ShongiText size={19} weight="700" style={{ flex: 1 }}>
              {title}
            </ShongiText>
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel={isBengali ? "বন্ধ করুন" : "Close"}
              style={[
                styles.modalCloseBtn,
                { backgroundColor: palette.surfaceMuted },
              ]}
            >
              <Ionicons name="close" size={20} color={palette.ink} />
            </Pressable>
          </View>
          <KeyboardAwareScrollView
            showsVerticalScrollIndicator={false}
            interceptBack={false}
            disableOverlapPadding
            extraKeyboardSpace={16}
            baseBottomPadding={footer ? 12 : 16}
            contentContainerStyle={{ gap: 10 }}
          >
            {children}
          </KeyboardAwareScrollView>
          {footer ? (
            <View
              style={[
                styles.modalFooter,
                { borderTopColor: palette.border, backgroundColor: palette.bg },
              ]}
            >
              {footer}
            </View>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  buttonBase: {
    borderRadius: SHONGI_RADII.md,
    paddingHorizontal: SHONGI_SPACING.lg,
    paddingVertical: SHONGI_SPACING.md,
    alignItems: "center",
    justifyContent: "center",
  },
  buttonInner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  card: {
    borderRadius: SHONGI_RADII.lg,
    borderWidth: 1,
    padding: SHONGI_SPACING.lg,
    gap: SHONGI_SPACING.sm,
  },
  badge: {
    alignSelf: "flex-start",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: SHONGI_RADII.pill,
  },
  header: {
    paddingHorizontal: SHONGI_SPACING.lg,
    paddingBottom: SHONGI_SPACING.md,
    borderBottomWidth: 1,
  },
  headerBrandRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  brandWordmarkWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flexShrink: 1,
  },
  brandDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
  },
  headerControls: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    flexShrink: 0,
  },
  sosChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    minHeight: 38,
    borderRadius: SHONGI_RADII.pill,
  },
  headerPill: {
    paddingHorizontal: 10,
    minHeight: 38,
    minWidth: 38,
    borderRadius: SHONGI_RADII.pill,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  segmentTrackOuter: {
    borderRadius: SHONGI_RADII.pill,
    borderWidth: 1,
    overflow: "hidden",
  },
  segmentTrackContent: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 5,
    paddingVertical: 4,
    paddingRight: 14,
    gap: 4,
  },
  segmentPill: {
    flexDirection: "row",
    alignItems: "center",
    flexShrink: 0,
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: SHONGI_RADII.pill,
    borderWidth: 1,
    borderColor: "transparent",
    minHeight: 42,
  },
  segmentBadge: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 5,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(25, 25, 25, 0.45)",
    justifyContent: "flex-end",
  },
  modalSheet: {
    borderTopLeftRadius: SHONGI_RADII.xl,
    borderTopRightRadius: SHONGI_RADII.xl,
    borderTopWidth: 1,
    paddingHorizontal: SHONGI_SPACING.xl,
    paddingTop: SHONGI_SPACING.md,
  },
  modalFooter: {
    borderTopWidth: 1,
    paddingTop: SHONGI_SPACING.sm,
    marginTop: SHONGI_SPACING.xs,
  },
  modalHandle: {
    width: 44,
    height: 5,
    borderRadius: 3,
    backgroundColor: "#D4D4D4",
    alignSelf: "center",
    marginBottom: SHONGI_SPACING.md,
  },
  modalHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: SHONGI_SPACING.md,
  },
  modalCloseBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
});
