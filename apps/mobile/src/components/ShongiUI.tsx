import React from "react";
import {
  ActivityIndicator,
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
    fontFamily: useBn ? BENGALI_FONT_FAMILY : undefined,
    includeFontPadding: true,
  };

  return (
    <Text
      allowFontScaling
      maxFontSizeMultiplier={1.65}
      style={[computedStyle, style]}
      {...rest}
    >
      {children}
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
  const { palette } = useA11yTheme();
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={[
        styles.segmentTrack,
        { backgroundColor: palette.surfaceMuted, borderColor: palette.border },
      ]}
    >
      {items.map((item) => {
        const active = item.key === selectedKey;
        return (
          <Pressable
            key={item.key}
            testID={`segment-${item.key}`}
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
  );
}

export function BottomSheetModal({
  visible,
  title,
  onClose,
  children,
}: {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const { palette, isBengali } = useA11yTheme();

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={styles.modalOverlay}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityLabel={isBengali ? "বন্ধ করুন" : "Close"}
        />
        <View
          style={[
            styles.modalSheet,
            {
              backgroundColor: palette.bg,
              paddingBottom: Math.max(insets.bottom, 16) + 8,
              borderColor: palette.border,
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
          <ScrollView
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {children}
          </ScrollView>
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
  segmentTrack: {
    flexDirection: "row",
    alignItems: "center",
    padding: 4,
    borderRadius: SHONGI_RADII.pill,
    borderWidth: 1,
    gap: 4,
  },
  segmentPill: {
    flexDirection: "row",
    alignItems: "center",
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
    maxHeight: "88%",
    borderTopLeftRadius: SHONGI_RADII.xl,
    borderTopRightRadius: SHONGI_RADII.xl,
    borderTopWidth: 1,
    paddingHorizontal: SHONGI_SPACING.xl,
    paddingTop: SHONGI_SPACING.md,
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
