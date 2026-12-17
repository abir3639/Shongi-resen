import React, { useMemo, useRef, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Svg, {
  Circle,
  Defs,
  Ellipse,
  G,
  LinearGradient,
  Path,
  RadialGradient,
  Rect,
  Stop,
} from "react-native-svg";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  getMobileCopy,
  getOpeningCopy,
  type CareTabId,
} from "@shongi/shared";
import { useA11yTheme } from "@/theme/A11yThemeProvider";
import {
  ShongiBadge,
  ShongiButton,
  ShongiCard,
  ShongiText,
  SlidingSegmentTrack,
} from "@/components/ShongiUI";
import { SHONGI_RADII, SHONGI_SPACING } from "@/theme/tokens";
import { getApiBaseUrl, getAppEnv } from "@/lib/config";

interface MobileKivoWelcomeOverviewProps {
  scrollEnabled: boolean;
  onReplayOpening: () => void;
  onSelectGuardian: () => void;
  onSelectCaregiver: () => void;
  onSignIn: () => void;
  onInviteCode: () => void;
  onOpenServerSettings: () => void;
  activeServerUrl: string;
}

/**
 * Dimensional Kivo-inspired orange SVG artwork matching each Care Explorer tab:
 * - medicines: tiled burnt-orange dimensional sphere
 * - meals: warm ceramic bowl with soft steam ribbons
 * - games: paired interlocking memory tiles
 * - family: concentric warm family nest orbits
 */
function CareDimensionalArtwork({ tab }: { tab: CareTabId }) {
  const tiles = useMemo(() => {
    const out: { cx: number; cy: number; rx: number; ry: number; opacity: number }[] = [];
    for (let row = -3; row <= 3; row++) {
      const lat = (row / 3.8) * (Math.PI / 2);
      const rRing = Math.cos(lat);
      const y = 78 + Math.sin(lat) * 56;
      const count = Math.max(4, Math.round(rRing * 10));
      for (let col = 0; col < count; col++) {
        const frac = (col / (count - 1 || 1)) * 2 - 1;
        const x = 90 + frac * rRing * 56;
        const depth = Math.sqrt(Math.max(0.05, 1 - frac * frac * 0.72));
        out.push({
          cx: x,
          cy: y,
          rx: 5.4 * depth,
          ry: 3.6 * Math.max(0.4, rRing),
          opacity: 0.25 + 0.55 * depth,
        });
      }
    }
    return out;
  }, []);

  return (
    <Svg width={180} height={156} viewBox="0 0 180 156">
      <Defs>
        <RadialGradient id="sphereLit" cx="34%" cy="28%" r="72%">
          <Stop offset="0%" stopColor="#FFF0E3" />
          <Stop offset="42%" stopColor="#FFA564" />
          <Stop offset="82%" stopColor="#FF5900" />
          <Stop offset="100%" stopColor="#C43E00" />
        </RadialGradient>
        <LinearGradient id="bowlGrad" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0%" stopColor="#FFF8F3" />
          <Stop offset="55%" stopColor="#FFE1CB" />
          <Stop offset="100%" stopColor="#FFAF78" />
        </LinearGradient>
        <LinearGradient id="tileA" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0%" stopColor="#FFFFFF" />
          <Stop offset="100%" stopColor="#FFE4D1" />
        </LinearGradient>
        <LinearGradient id="tileB" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0%" stopColor="#FFD2B0" />
          <Stop offset="100%" stopColor="#FF7B2E" />
        </LinearGradient>
      </Defs>

      {/* Soft contact shadow beneath the artwork */}
      <Ellipse cx={90} cy={142} rx={52} ry={8} fill="rgba(124,34,0,0.22)" />

      {tab === "medicines" ? (
        <G>
          <Circle cx={90} cy={78} r={60} fill="url(#sphereLit)" />
          {tiles.map((t, i) => (
            <Ellipse
              key={`tile-${i}`}
              cx={t.cx}
              cy={t.cy}
              rx={t.rx}
              ry={t.ry}
              fill="#FFF8F2"
              opacity={t.opacity}
            />
          ))}
          <Path
            d="M 48 50 A 48 48 0 0 1 114 30"
            stroke="#FFFFFF"
            strokeWidth={3}
            strokeLinecap="round"
            fill="none"
            opacity={0.72}
          />
        </G>
      ) : null}

      {tab === "meals" ? (
        <G>
          {/* Gentle steam arcs */}
          <Path
            d="M 68 46 Q 62 34, 70 22"
            stroke="#FFF4EB"
            strokeWidth={3}
            strokeLinecap="round"
            fill="none"
            opacity={0.85}
          />
          <Path
            d="M 90 42 Q 96 28, 88 16"
            stroke="#FFF4EB"
            strokeWidth={3}
            strokeLinecap="round"
            fill="none"
            opacity={0.95}
          />
          <Path
            d="M 112 46 Q 118 34, 110 22"
            stroke="#FFF4EB"
            strokeWidth={3}
            strokeLinecap="round"
            fill="none"
            opacity={0.85}
          />
          {/* Ceramic bowl body */}
          <Path
            d="M 32 72 Q 32 132, 90 132 Q 148 132, 148 72 Z"
            fill="url(#bowlGrad)"
          />
          <Ellipse cx={90} cy={72} rx={58} ry={16} fill="#FFFFFF" />
          <Ellipse cx={90} cy={72} rx={48} ry={11} fill="#FFCEAA" />
          <Ellipse cx={82} cy={70} rx={16} ry={5} fill="#FF8A42" opacity={0.6} />
          <Rect x={68} y={128} width={44} height={8} rx={4} fill="#E66418" />
        </G>
      ) : null}

      {tab === "games" ? (
        <G>
          {/* Paired layered memory tiles */}
          <Rect
            x={30}
            y={32}
            width={68}
            height={82}
            rx={18}
            fill="url(#tileA)"
            stroke="rgba(255,255,255,0.9)"
            strokeWidth={2}
          />
          <Circle cx={64} cy={72} r={18} fill="#FF8A42" opacity={0.25} />
          <Circle cx={64} cy={72} r={9} fill="#FF5900" />

          <Rect
            x={82}
            y={46}
            width={68}
            height={82}
            rx={18}
            fill="url(#tileB)"
            stroke="#FFF4EB"
            strokeWidth={2}
          />
          <Path
            d="M 116 74 L 128 86 L 116 98 L 104 86 Z"
            fill="#FFFFFF"
          />
        </G>
      ) : null}

      {tab === "family" ? (
        <G>
          <Circle
            cx={90}
            cy={78}
            r={58}
            fill="none"
            stroke="rgba(255,255,255,0.38)"
            strokeWidth={1.6}
            strokeDasharray="6 6"
          />
          <Circle
            cx={90}
            cy={78}
            r={38}
            fill="none"
            stroke="rgba(255,255,255,0.68)"
            strokeWidth={2}
          />
          <Circle cx={90} cy={78} r={22} fill="#FFFFFF" />
          <Circle cx={90} cy={78} r={9} fill="#FF5900" />
          <Circle cx={142} cy={58} r={9} fill="#FFF2E8" />
          <Circle cx={42} cy={98} r={8} fill="#FFD5B5" />
          <Circle cx={112} cy={126} r={7} fill="#FFFFFF" />
        </G>
      ) : null}
    </Svg>
  );
}

/**
 * Clean native SVG 7-day orange area chart for the Care Explorer sample view.
 */
function SampleAreaChart({
  labels,
  values,
}: {
  labels: string[];
  values: number[];
}) {
  const chartW = 280;
  const chartH = 88;
  const padX = 12;
  const padTop = 10;
  const padBot = 16;
  const usableW = chartW - padX * 2;
  const usableH = chartH - padTop - padBot;
  const maxVal = Math.max(100, ...values);

  const pts = values.map((v, i) => {
    const x =
      padX + (values.length <= 1 ? usableW / 2 : (i / (values.length - 1)) * usableW);
    const y = padTop + usableH * (1 - Math.max(0, v) / maxVal);
    return { x, y, v };
  });

  const linePath = pts
    .map((p, idx) => `${idx === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
    .join(" ");
  const areaPath =
    pts.length > 0
      ? `${linePath} L${pts[pts.length - 1].x.toFixed(1)},${(chartH - padBot).toFixed(1)} L${pts[0].x.toFixed(1)},${(chartH - padBot).toFixed(1)} Z`
      : "";

  return (
    <View style={{ gap: 6 }}>
      <Svg width="100%" height={chartH} viewBox={`0 0 ${chartW} ${chartH}`}>
        <Defs>
          <LinearGradient id="orangeAreaFill" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0%" stopColor="#FF5900" stopOpacity={0.28} />
            <Stop offset="100%" stopColor="#FF8A42" stopOpacity={0.02} />
          </LinearGradient>
        </Defs>
        <Path d={areaPath} fill="url(#orangeAreaFill)" />
        <Path
          d={linePath}
          fill="none"
          stroke="#FF5900"
          strokeWidth={2.4}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        {pts.map((p, idx) => (
          <Circle
            key={`pt-${idx}`}
            cx={p.x}
            cy={p.y}
            r={idx === pts.length - 1 ? 4.2 : 2.8}
            fill={idx === pts.length - 1 ? "#FF5900" : "#FFFFFF"}
            stroke="#FF5900"
            strokeWidth={1.8}
          />
        ))}
      </Svg>
      <View style={styles.chartLabelsRow}>
        {labels.map((lbl, idx) => (
          <Text key={`lbl-${idx}`} style={styles.chartLabelText}>
            {lbl}
          </Text>
        ))}
      </View>
    </View>
  );
}

export function MobileKivoWelcomeOverview({
  scrollEnabled,
  onReplayOpening,
  onSelectGuardian,
  onSelectCaregiver,
  onSignIn,
  onInviteCode,
  onOpenServerSettings,
  activeServerUrl,
}: MobileKivoWelcomeOverviewProps) {
  const insets = useSafeAreaInsets();
  const { palette, prefs, isBengali, toggleLanguage, cycleTextScale } =
    useA11yTheme();
  const copy = getOpeningCopy(prefs.language);
  const mobileCopy = getMobileCopy(prefs.language);
  const appEnv = getAppEnv();

  const scrollRef = useRef<ScrollView>(null);
  const roleSectionYRef = useRef(0);

  const [activeTab, setActiveTab] = useState<CareTabId>("medicines");
  const [selectedStepIdx, setSelectedStepIdx] = useState(0);
  const [demoLang, setDemoLang] = useState<"en" | "bn">(prefs.language);
  const [demoMeal, setDemoMeal] = useState<"full" | "light">("full");
  const [demoSosActive, setDemoSosActive] = useState(false);

  const tabData = copy.overviewHero.tabsContent[activeTab];
  const demoCopy = getOpeningCopy(demoLang);

  const handleGetStarted = () => {
    scrollRef.current?.scrollTo({
      y: Math.max(0, roleSectionYRef.current - 16),
      animated: true,
    });
  };

  return (
    <View style={[styles.screen, { backgroundColor: palette.bg }]}>
      {/* Compact Kivo-inspired Sticky Floating Header */}
      <View
        style={[
          styles.stickyHeader,
          {
            paddingTop: Math.max(insets.top, 12) + 6,
            backgroundColor: palette.surface,
            borderBottomColor: palette.border,
          },
        ]}
      >
        <View style={styles.headerBrandRow}>
          <ShongiText
            size={21}
            weight="800"
            color={palette.ink}
            bengali={false}
          >
            {copy.brand.replace(".", "")}
          </ShongiText>
          <View style={[styles.headerDot, { backgroundColor: palette.orange }]} />
        </View>

        <View style={styles.headerControls}>
          <Pressable
            testID="welcome-lang-toggle"
            onPress={toggleLanguage}
            accessibilityRole="button"
            style={[
              styles.compactPill,
              {
                backgroundColor: palette.surfaceMuted,
                borderColor: palette.border,
              },
            ]}
          >
            <ShongiText size={12} weight="700" color={palette.ink}>
              {isBengali ? "EN" : "বাংলা"}
            </ShongiText>
          </Pressable>

          <Pressable
            testID="welcome-text-scale-toggle"
            onPress={cycleTextScale}
            accessibilityRole="button"
            style={[
              styles.compactPill,
              {
                backgroundColor: palette.surfaceMuted,
                borderColor: palette.border,
              },
            ]}
          >
            <ShongiText size={12} weight="700" color={palette.ink} bengali={false}>
              A+
            </ShongiText>
          </Pressable>

          <Pressable
            testID="welcome-header-sign-in"
            onPress={onSignIn}
            accessibilityRole="button"
            style={[
              styles.headerSignInBtn,
              { backgroundColor: palette.orange },
            ]}
          >
            <ShongiText size={13} weight="800" color="#FFFFFF">
              {copy.signIn}
            </ShongiText>
          </Pressable>
        </View>
      </View>

      <ScrollView
        ref={scrollRef}
        scrollEnabled={scrollEnabled}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets.bottom, 24) + 24 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* 1. Kivo Editorial Two-Tone Hero */}
        <View style={styles.heroSection}>
          <ShongiBadge label={copy.overviewHero.sampleBadge} tone="orange" />

          <View style={{ gap: 2, marginTop: 8 }}>
            <ShongiText size={32} weight="800" color={palette.ink}>
              {copy.overviewHero.titleLine1}
            </ShongiText>
            <ShongiText size={32} weight="700" color={palette.inkMuted}>
              {copy.overviewHero.titleLine2}
            </ShongiText>
          </View>

          <ShongiText size={16} color={palette.inkSecondary}>
            {copy.overviewHero.support}
          </ShongiText>

          <View style={styles.heroCtaRow}>
            <ShongiButton
              testID="welcome-get-started-btn"
              label={copy.header.getStarted}
              onPress={handleGetStarted}
              variant="primary"
              size="md"
              icon="arrow-down"
              style={{ flex: 1 }}
            />
            <Pressable
              testID="welcome-replay-story"
              onPress={onReplayOpening}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.replayBtn,
                {
                  backgroundColor: palette.surfaceMuted,
                  borderColor: palette.borderStrong,
                  opacity: pressed ? 0.8 : 1,
                },
              ]}
            >
              <Ionicons name="sparkles-outline" size={16} color={palette.orange} />
              <ShongiText size={13} weight="700" color={palette.ink}>
                {copy.replayStory}
              </ShongiText>
            </Pressable>
          </View>
        </View>

        {/* 2. Interactive 4-Tab Care Explorer (Kivo signature explorer) */}
        <View style={styles.sectionBlock}>
          <SlidingSegmentTrack<CareTabId>
            items={copy.overviewHero.tabs.map((t) => ({
              key: t.id,
              label: t.label,
            }))}
            selectedKey={activeTab}
            onSelect={(next) => {
              setActiveTab(next);
              setSelectedStepIdx(0);
            }}
          />

          {/* Explicit accessible tab pills for screen readers & direct test targeting */}
          <View style={styles.tabDotBar}>
            {copy.overviewHero.tabs.map((t) => (
              <Pressable
                key={t.id}
                testID={`welcome-tab-${t.id}`}
                onPress={() => {
                  setActiveTab(t.id);
                  setSelectedStepIdx(0);
                }}
                accessibilityRole="tab"
                accessibilityState={{ selected: activeTab === t.id }}
                style={[
                  styles.tabMiniPill,
                  {
                    backgroundColor:
                      activeTab === t.id
                        ? palette.surfacePeach
                        : palette.surfaceMuted,
                    borderColor:
                      activeTab === t.id ? palette.orange : palette.border,
                  },
                ]}
              >
                <View
                  style={[
                    styles.miniDot,
                    {
                      backgroundColor:
                        activeTab === t.id ? palette.orange : palette.inkMuted,
                    },
                  ]}
                />
                <ShongiText
                  size={12}
                  weight={activeTab === t.id ? "800" : "600"}
                  color={activeTab === t.id ? palette.orange : palette.inkSecondary}
                >
                  {t.label}
                </ShongiText>
              </Pressable>
            ))}
          </View>

          {/* Left Kivo Orange Dimensional Artwork Panel */}
          <View style={styles.orangeArtPanel}>
            <View style={styles.orangeArtTopRow}>
              <View style={styles.whitePillBadge}>
                <View style={styles.orangeSmallDot} />
                <Text style={styles.whitePillText}>{tabData.panelTitle}</Text>
              </View>
            </View>

            <View style={styles.artCenterWrap}>
              <CareDimensionalArtwork tab={activeTab} />
            </View>

            <Text style={styles.orangeArtSubtitle}>{tabData.panelSubtitle}</Text>
          </View>

          {/* Middle Stack: 4 Interactive Numbered Status Rows */}
          <View style={{ gap: 10 }}>
            {tabData.steps.map((step, idx) => {
              const selected = selectedStepIdx === idx;
              return (
                <Pressable
                  key={step.num}
                  testID={`welcome-step-${activeTab}-${idx}`}
                  onPress={() => setSelectedStepIdx(idx)}
                  style={[
                    styles.stepCard,
                    {
                      backgroundColor: selected
                        ? palette.surfacePeach
                        : palette.surfaceMuted,
                      borderColor: selected ? palette.orange : palette.border,
                    },
                  ]}
                >
                  <View style={styles.stepTopRow}>
                    <ShongiText
                      size={12}
                      weight="800"
                      color={selected ? palette.orange : palette.inkMuted}
                      bengali={false}
                    >
                      {step.num}
                    </ShongiText>
                    <ShongiBadge
                      label={step.badge}
                      tone={idx === 0 ? "confirmed" : selected ? "orange" : "neutral"}
                    />
                  </View>
                  <ShongiText size={16} weight="800" color={palette.ink}>
                    {step.title}
                  </ShongiText>
                  <ShongiText size={13} color={palette.inkSecondary}>
                    {step.subtitle}
                  </ShongiText>
                  {selected ? (
                    <ShongiText size={12} weight="700" color={palette.orange}>
                      {step.detail}
                    </ShongiText>
                  ) : null}
                </Pressable>
              );
            })}
          </View>

          {/* Right White/Peach Preview Panel with Checklist Tiles + 7-Day Orange Area Chart */}
          <ShongiCard tone="white" style={{ gap: 14 }}>
            <View style={{ gap: 4 }}>
              <ShongiText size={12} weight="800" color={palette.orange}>
                {tabData.rightEyebrow}
              </ShongiText>
              <ShongiText size={20} weight="800" color={palette.ink}>
                {tabData.rightHeading}
              </ShongiText>
            </View>

            <View style={{ gap: 8 }}>
              {tabData.checklistItems.map((item, idx) => (
                <View
                  key={`chk-${idx}`}
                  style={[
                    styles.checkRow,
                    {
                      backgroundColor: palette.surfaceMuted,
                      borderColor: palette.border,
                    },
                  ]}
                >
                  <View style={{ flex: 1, gap: 2 }}>
                    <ShongiText size={11} weight="700" color={palette.inkMuted}>
                      {item.label}
                    </ShongiText>
                    <ShongiText size={14} weight="800" color={palette.ink}>
                      {item.result}
                    </ShongiText>
                  </View>
                  <ShongiBadge label={item.meta} tone="orange" />
                </View>
              ))}
            </View>

            <View
              style={[
                styles.chartBox,
                {
                  backgroundColor: palette.surfacePeach,
                  borderColor: palette.orangePeach,
                },
              ]}
            >
              <ShongiText size={13} weight="800" color={palette.ink}>
                {tabData.chartTitle}
              </ShongiText>
              <SampleAreaChart
                labels={tabData.chartLabels}
                values={tabData.chartValues}
              />
              <ShongiText size={11} color={palette.inkSecondary}>
                {tabData.chartNote}
              </ShongiText>
            </View>
          </ShongiCard>
        </View>

        {/* 3. Family Pool Bidirectional Consent Section */}
        <ShongiCard tone="muted" style={{ gap: 14 }}>
          <View style={{ gap: 4 }}>
            <ShongiBadge label={copy.familyPoolSection.eyebrow} tone="orange" />
            <ShongiText size={24} weight="800" color={palette.ink} style={{ marginTop: 4 }}>
              {copy.familyPoolSection.headingLine1}
            </ShongiText>
            <ShongiText size={22} weight="700" color={palette.inkMuted}>
              {copy.familyPoolSection.headingLine2}
            </ShongiText>
            <ShongiText size={14} color={palette.inkSecondary}>
              {copy.familyPoolSection.body}
            </ShongiText>
          </View>

          <View style={styles.orbitChipsWrap}>
            {copy.familyPoolSection.chips.map((chip, idx) => (
              <View
                key={`orbit-${idx}`}
                style={[
                  styles.orbitChip,
                  {
                    backgroundColor: palette.surface,
                    borderColor: palette.borderStrong,
                  },
                ]}
              >
                <View style={[styles.miniDot, { backgroundColor: palette.orange }]} />
                <ShongiText size={12} weight="700" color={palette.ink}>
                  {chip}
                </ShongiText>
              </View>
            ))}
          </View>

          <ShongiCard tone="white" style={{ gap: 10 }}>
            <View style={{ gap: 2 }}>
              <ShongiText size={16} weight="800" color={palette.ink}>
                {copy.familyPoolSection.cardTitle}
              </ShongiText>
              <ShongiText size={13} color={palette.inkSecondary}>
                {copy.familyPoolSection.cardSubtitle}
              </ShongiText>
            </View>

            {copy.familyPoolSection.meters.map((m, idx) => (
              <View key={`meter-${idx}`} style={{ gap: 4 }}>
                <View style={styles.meterLabelRow}>
                  <ShongiText size={13} weight="700" color={palette.ink}>
                    {m.label}
                  </ShongiText>
                  <ShongiText size={12} color={palette.inkSecondary}>
                    {m.note}
                  </ShongiText>
                </View>
                <View
                  style={[
                    styles.meterTrack,
                    { backgroundColor: palette.surfaceMuted },
                  ]}
                >
                  <View
                    style={[
                      styles.meterFill,
                      {
                        width: `${Math.min(100, m.level * 10)}%`,
                        backgroundColor: palette.orange,
                      },
                    ]}
                  />
                </View>
              </View>
            ))}
          </ShongiCard>
        </ShongiCard>

        {/* 4. Three-Step Connected Flow: Parent confirms -> Shongi syncs -> Child sees */}
        <View style={styles.sectionBlock}>
          <ShongiBadge label={copy.threeStepsSection.eyebrow} tone="orange" />
          <View style={{ gap: 2 }}>
            <ShongiText size={24} weight="800" color={palette.ink}>
              {copy.threeStepsSection.headingLine1}
            </ShongiText>
            <ShongiText size={22} weight="700" color={palette.inkMuted}>
              {copy.threeStepsSection.headingLine2}
            </ShongiText>
          </View>
          <ShongiText size={14} color={palette.inkSecondary}>
            {copy.threeStepsSection.body}
          </ShongiText>

          <View style={{ gap: 10 }}>
            <ShongiCard tone="peach" style={{ gap: 6 }}>
              <ShongiText size={12} weight="800" color={palette.orange}>
                01 · {isBengali ? "মা নিশ্চিত করেন" : "Parent confirms"}
              </ShongiText>
              <ShongiText size={15} weight="700" color={palette.ink}>
                {copy.threeStepsSection.col1Prompt}
              </ShongiText>
              <View
                style={[
                  styles.replyBubble,
                  { backgroundColor: palette.surface },
                ]}
              >
                <Ionicons
                  name="checkmark-circle"
                  size={18}
                  color={palette.confirmedGreen}
                />
                <ShongiText size={14} weight="800" color={palette.ink}>
                  {copy.threeStepsSection.col1Reply}
                </ShongiText>
              </View>
            </ShongiCard>

            <ShongiCard tone="white" style={{ gap: 8 }}>
              <ShongiText size={12} weight="800" color={palette.orange}>
                02 · {copy.threeStepsSection.col2Header}
              </ShongiText>
              {copy.threeStepsSection.col2Steps.map((st, idx) => (
                <View key={`sync-${idx}`} style={styles.syncRow}>
                  <Ionicons
                    name={
                      st.done ? "checkmark-circle" : "ellipse-outline"
                    }
                    size={17}
                    color={
                      st.done ? palette.confirmedGreen : palette.inkMuted
                    }
                  />
                  <View style={{ flex: 1 }}>
                    <ShongiText size={14} weight="700" color={palette.ink}>
                      {st.title}
                    </ShongiText>
                    <ShongiText size={12} color={palette.inkSecondary}>
                      {st.sub}
                    </ShongiText>
                  </View>
                </View>
              ))}
            </ShongiCard>

            <ShongiCard tone="confirmed" style={{ gap: 6 }}>
              <ShongiText size={12} weight="800" color={palette.confirmedGreen}>
                03 · {copy.threeStepsSection.col3Role}
              </ShongiText>
              <ShongiText size={16} weight="800" color={palette.ink}>
                {copy.threeStepsSection.col3Name}
              </ShongiText>
              <ShongiText size={14} color={palette.inkSecondary}>
                {copy.threeStepsSection.col3Status}
              </ShongiText>
            </ShongiCard>
          </View>
        </View>

        {/* 5. Interactive Isolated Feature Gallery */}
        <View style={styles.sectionBlock}>
          <View style={{ gap: 2 }}>
            <ShongiText size={24} weight="800" color={palette.ink}>
              {copy.gallerySection.headingLine1}
            </ShongiText>
            <ShongiText size={22} weight="700" color={palette.inkMuted}>
              {copy.gallerySection.headingLine2}
            </ShongiText>
          </View>
          <ShongiText size={13} color={palette.inkSecondary}>
            {copy.gallerySection.demoNote}
          </ShongiText>

          {/* Bilingual live greeting demo */}
          <ShongiCard tone="white" style={{ gap: 10 }}>
            <View style={styles.demoHeaderRow}>
              <ShongiText size={16} weight="800" color={palette.ink} style={{ flex: 1 }}>
                {copy.gallerySection.langTitle}
              </ShongiText>
              <View style={{ flexDirection: "row", gap: 6 }}>
                <Pressable
                  testID="gallery-lang-bn"
                  onPress={() => setDemoLang("bn")}
                  style={[
                    styles.miniToggle,
                    {
                      backgroundColor:
                        demoLang === "bn" ? palette.orange : palette.surfaceMuted,
                    },
                  ]}
                >
                  <ShongiText
                    size={12}
                    weight="700"
                    color={demoLang === "bn" ? "#FFFFFF" : palette.ink}
                  >
                    বাংলা
                  </ShongiText>
                </Pressable>
                <Pressable
                  testID="gallery-lang-en"
                  onPress={() => setDemoLang("en")}
                  style={[
                    styles.miniToggle,
                    {
                      backgroundColor:
                        demoLang === "en" ? palette.orange : palette.surfaceMuted,
                    },
                  ]}
                >
                  <ShongiText
                    size={12}
                    weight="700"
                    color={demoLang === "en" ? "#FFFFFF" : palette.ink}
                  >
                    EN
                  </ShongiText>
                </Pressable>
              </View>
            </View>
            <View
              style={[
                styles.demoPreviewBox,
                { backgroundColor: palette.surfacePeach },
              ]}
            >
              <ShongiText size={15} weight="700" color={palette.ink}>
                {demoCopy.gallerySection.langGreeting}
              </ShongiText>
            </View>
            <ShongiText size={13} color={palette.inkSecondary}>
              {copy.gallerySection.langDesc}
            </ShongiText>
          </ShongiCard>

          {/* Meal check-in isolated demo */}
          <ShongiCard tone="white" style={{ gap: 10 }}>
            <ShongiText size={16} weight="800" color={palette.ink}>
              {copy.gallerySection.mealTitle}
            </ShongiText>
            <View style={{ flexDirection: "row", gap: 8 }}>
              {copy.gallerySection.mealOptions.map((opt) => (
                <Pressable
                  key={opt.id}
                  testID={`gallery-meal-${opt.id}`}
                  onPress={() => setDemoMeal(opt.id)}
                  style={[
                    styles.mealDemoBtn,
                    {
                      backgroundColor:
                        demoMeal === opt.id
                          ? palette.surfacePeach
                          : palette.surfaceMuted,
                      borderColor:
                        demoMeal === opt.id ? palette.orange : palette.border,
                    },
                  ]}
                >
                  <ShongiText
                    size={14}
                    weight="700"
                    color={
                      demoMeal === opt.id ? palette.orange : palette.ink
                    }
                  >
                    {opt.label}
                  </ShongiText>
                </Pressable>
              ))}
            </View>
            <ShongiBadge
              label={`${copy.gallerySection.mealConfirmedLabel} · ${
                copy.gallerySection.mealOptions.find((o) => o.id === demoMeal)
                  ?.label ?? ""
              }`}
              tone="confirmed"
            />
            <ShongiText size={13} color={palette.inkSecondary}>
              {copy.gallerySection.mealDesc}
            </ShongiText>
          </ShongiCard>

          {/* Consent matrix + Intentional SOS demo */}
          <ShongiCard tone="white" style={{ gap: 10 }}>
            <ShongiText size={16} weight="800" color={palette.ink}>
              {copy.gallerySection.consentTitle}
            </ShongiText>
            {copy.gallerySection.consentRows.map((row, idx) => (
              <View
                key={`crow-${idx}`}
                style={[
                  styles.checkRow,
                  {
                    backgroundColor: palette.surfaceMuted,
                    borderColor: palette.border,
                  },
                ]}
              >
                <View style={{ flex: 1 }}>
                  <ShongiText size={14} weight="800" color={palette.ink}>
                    {row.name}
                  </ShongiText>
                  <ShongiText size={12} color={palette.inkSecondary}>
                    {row.scope}
                  </ShongiText>
                </View>
                <ShongiBadge
                  label={row.badge}
                  tone={idx === 0 ? "confirmed" : idx === 1 ? "orange" : "neutral"}
                />
              </View>
            ))}
          </ShongiCard>

          <ShongiCard tone={demoSosActive ? "danger" : "white"} style={{ gap: 10 }}>
            <ShongiText size={16} weight="800" color={palette.ink}>
              {copy.gallerySection.sosTitle}
            </ShongiText>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <Pressable
                testID="gallery-sos-preview"
                onPress={() => setDemoSosActive((v) => !v)}
                style={[
                  styles.sosPreviewBtn,
                  {
                    backgroundColor: demoSosActive
                      ? palette.sosRed
                      : palette.surfaceMuted,
                    borderColor: palette.sosRed,
                  },
                ]}
              >
                <Ionicons
                  name="alert-circle"
                  size={18}
                  color={demoSosActive ? "#FFFFFF" : palette.sosRed}
                />
                <ShongiText
                  size={13}
                  weight="800"
                  color={demoSosActive ? "#FFFFFF" : palette.sosRed}
                >
                  {copy.gallerySection.sosLeftLabel}
                </ShongiText>
              </Pressable>
              <View style={{ flex: 1 }}>
                <ShongiText size={13} weight="700" color={palette.ink}>
                  {copy.gallerySection.sosRightTop}
                </ShongiText>
                <ShongiText size={12} color={palette.inkSecondary}>
                  {copy.gallerySection.sosRightBottom}
                </ShongiText>
              </View>
            </View>
            <ShongiText size={13} color={palette.inkSecondary}>
              {copy.gallerySection.sosDesc}
            </ShongiText>
          </ShongiCard>
        </View>

        {/* 6. Closing Role Choice Cards & Sign-In / Invite Entry */}
        <View
          onLayout={(e) => {
            roleSectionYRef.current = e.nativeEvent.layout.y;
          }}
          style={styles.sectionBlock}
        >
          <ShongiBadge label={copy.closing.eyebrow} tone="orange" />
          <View style={{ gap: 2 }}>
            <ShongiText size={26} weight="800" color={palette.ink}>
              {copy.closing.headingLine1}
            </ShongiText>
            <ShongiText size={24} weight="700" color={palette.inkMuted}>
              {copy.closing.headingLine2}
            </ShongiText>
          </View>
          <ShongiText size={14} color={palette.inkSecondary}>
            {copy.closing.permissionNote}
          </ShongiText>

          <View style={styles.roleStack}>
            <Pressable
              testID="welcome-role-parent"
              onPress={onSelectGuardian}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.roleCard,
                {
                  backgroundColor: palette.surfacePeach,
                  borderColor: palette.orangePeach,
                  opacity: pressed ? 0.92 : 1,
                },
              ]}
            >
              <View
                style={[
                  styles.roleIconCircle,
                  { backgroundColor: palette.orange },
                ]}
              >
                <Ionicons name="sunny-outline" size={28} color="#FFFFFF" />
              </View>
              <View style={{ flex: 1, gap: 4 }}>
                <ShongiText size={12} weight="800" color={palette.orange}>
                  {copy.closing.guardianTag}
                </ShongiText>
                <ShongiText size={20} weight="800" color={palette.ink}>
                  {mobileCopy.roles.guardianTitle}
                </ShongiText>
                <ShongiText size={14} color={palette.inkSecondary}>
                  {mobileCopy.roles.guardianDesc}
                </ShongiText>
              </View>
              <Ionicons name="chevron-forward" size={24} color={palette.orange} />
            </Pressable>

            <Pressable
              testID="welcome-role-caregiver"
              onPress={onSelectCaregiver}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.roleCard,
                {
                  backgroundColor: palette.surface,
                  borderColor: palette.borderStrong,
                  opacity: pressed ? 0.92 : 1,
                },
              ]}
            >
              <View
                style={[styles.roleIconCircle, { backgroundColor: palette.ink }]}
              >
                <Ionicons name="heart-outline" size={28} color="#FFFFFF" />
              </View>
              <View style={{ flex: 1, gap: 4 }}>
                <ShongiText size={12} weight="800" color={palette.inkMuted}>
                  {copy.closing.caregiverTag}
                </ShongiText>
                <ShongiText size={20} weight="800" color={palette.ink}>
                  {mobileCopy.roles.caregiverTitle}
                </ShongiText>
                <ShongiText size={14} color={palette.inkSecondary}>
                  {mobileCopy.roles.caregiverDesc}
                </ShongiText>
              </View>
              <Ionicons name="chevron-forward" size={24} color={palette.ink} />
            </Pressable>
          </View>

          <View style={styles.actionStack}>
            <ShongiButton
              testID="welcome-sign-in-btn"
              label={
                isBengali
                  ? "আগে থেকেই অ্যাকাউন্ট আছে? সাইন ইন করুন"
                  : "Already have an account? Sign in"
              }
              onPress={onSignIn}
              variant="primary"
              size="lg"
              icon="log-in-outline"
            />
            <ShongiButton
              testID="welcome-invite-btn"
              label={copy.closing.hasInvite}
              onPress={onInviteCode}
              variant="secondary"
              size="md"
              icon="people-outline"
            />
          </View>
        </View>

        {/* Non-production Connected Server Bar */}
        {appEnv !== "production" ? (
          <ShongiCard tone="muted" style={{ marginTop: 8 }}>
            <View style={styles.serverRow}>
              <View style={{ flex: 1 }}>
                <ShongiText size={13} weight="700" color={palette.ink}>
                  {isBengali
                    ? `সংযুক্ত সার্ভার (${appEnv})`
                    : `Connected Server (${appEnv})`}
                </ShongiText>
                <ShongiText
                  size={13}
                  color={palette.inkSecondary}
                  bengali={false}
                >
                  {activeServerUrl || getApiBaseUrl()}
                </ShongiText>
              </View>
              <Pressable
                testID="welcome-server-settings"
                onPress={onOpenServerSettings}
                style={[
                  styles.serverBtn,
                  {
                    backgroundColor: palette.surface,
                    borderColor: palette.border,
                  },
                ]}
              >
                <Ionicons
                  name="server-outline"
                  size={16}
                  color={palette.orange}
                />
                <ShongiText size={13} weight="700" color={palette.orange}>
                  {isBengali ? "পরিবর্তন" : "Change"}
                </ShongiText>
              </Pressable>
            </View>
          </ShongiCard>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  stickyHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: SHONGI_SPACING.lg,
    paddingBottom: 10,
    borderBottomWidth: 1,
  },
  headerBrandRow: {
    flexDirection: "row",
    alignItems: "baseline",
  },
  headerDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    marginLeft: 2,
  },
  headerControls: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  compactPill: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: SHONGI_RADII.pill,
    borderWidth: 1,
  },
  headerSignInBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: SHONGI_RADII.pill,
  },
  scrollContent: {
    paddingHorizontal: SHONGI_SPACING.lg,
    paddingTop: SHONGI_SPACING.xl,
    gap: 28,
  },
  heroSection: {
    gap: 10,
  },
  heroCtaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginTop: 6,
  },
  replayBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    minHeight: 48,
    borderRadius: SHONGI_RADII.md,
    borderWidth: 1,
  },
  sectionBlock: {
    gap: 12,
  },
  tabDotBar: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  tabMiniPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: SHONGI_RADII.pill,
    borderWidth: 1,
  },
  miniDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  orangeArtPanel: {
    backgroundColor: "#FF6A1A",
    borderRadius: SHONGI_RADII.xl,
    padding: 18,
    gap: 8,
  },
  orangeArtTopRow: {
    flexDirection: "row",
    justifyContent: "flex-start",
  },
  whitePillBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  orangeSmallDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: "#FF5900",
  },
  whitePillText: {
    color: "#191919",
    fontSize: 13,
    fontWeight: "800",
  },
  artCenterWrap: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 4,
  },
  orangeArtSubtitle: {
    color: "#FFF4EB",
    fontSize: 14,
    fontWeight: "700",
    textAlign: "center",
  },
  stepCard: {
    borderRadius: SHONGI_RADII.lg,
    borderWidth: 1,
    padding: 14,
    gap: 5,
  },
  stepTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  checkRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 12,
    borderRadius: SHONGI_RADII.md,
    borderWidth: 1,
  },
  chartBox: {
    borderRadius: SHONGI_RADII.lg,
    borderWidth: 1,
    padding: 14,
    gap: 8,
  },
  chartLabelsRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: 6,
  },
  chartLabelText: {
    fontSize: 11,
    color: "#626262",
    fontWeight: "600",
  },
  orbitChipsWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  orbitChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: SHONGI_RADII.pill,
    borderWidth: 1,
  },
  meterLabelRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  meterTrack: {
    height: 8,
    borderRadius: 4,
    overflow: "hidden",
  },
  meterFill: {
    height: "100%",
    borderRadius: 4,
  },
  replyBubble: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: SHONGI_RADII.md,
    marginTop: 4,
  },
  syncRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
  },
  demoHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  miniToggle: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: SHONGI_RADII.pill,
  },
  demoPreviewBox: {
    padding: 12,
    borderRadius: SHONGI_RADII.md,
  },
  mealDemoBtn: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 12,
    borderRadius: SHONGI_RADII.md,
    borderWidth: 1.2,
  },
  sosPreviewBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: SHONGI_RADII.md,
    borderWidth: 1.5,
  },
  roleStack: {
    gap: SHONGI_SPACING.md,
    marginTop: 4,
  },
  roleCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    padding: SHONGI_SPACING.xl,
    borderRadius: SHONGI_RADII.xl,
    borderWidth: 1.5,
    minHeight: 108,
  },
  roleIconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: "center",
    justifyContent: "center",
  },
  actionStack: {
    gap: SHONGI_SPACING.md,
    marginTop: 4,
  },
  serverRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  serverBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: SHONGI_RADII.pill,
    borderWidth: 1,
  },
});
