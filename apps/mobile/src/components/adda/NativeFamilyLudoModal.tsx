import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import * as Clipboard from "expo-clipboard";
import * as Crypto from "expo-crypto";
import * as Haptics from "expo-haptics";
import Svg, {
  Circle,
  G,
  Line,
  Polygon,
  Rect,
  Text as SvgText,
} from "react-native-svg";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  getLegalLudoTokenIds,
  getLudoPreviewTargetCoords,
  getLudoTokenBoardCoords,
  LUDO_DECORATIVE_YARD_BR,
  LUDO_DECORATIVE_YARD_TL,
  LUDO_FINISHED_PROGRESS,
  LUDO_OUTER_TRACK,
  LUDO_SAFE_INDICES,
  LUDO_SEAT0_HOME_LANE,
  LUDO_SEAT0_YARD_SLOTS,
  LUDO_SEAT1_HOME_LANE,
  LUDO_SEAT1_YARD_SLOTS,
  toBanglaDigits,
  toLudoGlobalTile,
  type LudoMode,
  type LudoRoomRecord,
} from "@shongi/shared";
import { shongiApi } from "@/lib/api-client";
import { mobileRealtime } from "@/lib/realtime-mobile";
import { useA11yTheme } from "@/theme/A11yThemeProvider";
import { ShongiBadge, ShongiButton, ShongiCard, ShongiText } from "@/components/ShongiUI";
import { SHONGI_RADII, SHONGI_SPACING } from "@/theme/tokens";

const SEAT0_COLOR = "#1F7A4C"; // Emerald forest (Seat 0)
const SEAT0_SOFT = "#D8F2E4";
const SEAT1_COLOR = "#E65100"; // Warm Shongi terracotta orange (Seat 1)
const SEAT1_SOFT = "#FFE4D1";
const CORNER_TL_COLOR = "#D99B16"; // Decorative golden corner
const CORNER_BR_COLOR = "#3B6EB5"; // Decorative slate-blue corner

function starPoints(cx: number, cy: number, outerR: number, innerR: number): string {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const angle = (Math.PI / 5) * i - Math.PI / 2;
    const r = i % 2 === 0 ? outerR : innerR;
    pts.push(`${(cx + Math.cos(angle) * r).toFixed(2)},${(cy + Math.sin(angle) * r).toFixed(2)}`);
  }
  return pts.join(" ");
}

function SvgDiceFace({
  value,
  rolling,
}: {
  value: number | null;
  rolling: boolean;
}) {
  const pipMap: Record<number, [number, number][]> = {
    1: [[28, 28]],
    2: [
      [16, 16],
      [40, 40],
    ],
    3: [
      [16, 16],
      [28, 28],
      [40, 40],
    ],
    4: [
      [16, 16],
      [40, 16],
      [16, 40],
      [40, 40],
    ],
    5: [
      [16, 16],
      [40, 16],
      [28, 28],
      [16, 40],
      [40, 40],
    ],
    6: [
      [16, 14],
      [40, 14],
      [16, 28],
      [40, 28],
      [16, 42],
      [40, 42],
    ],
  };

  const pips = value && value >= 1 && value <= 6 ? pipMap[value] : [];

  return (
    <Svg width={56} height={56} viewBox="0 0 56 56">
      <Rect
        x="3"
        y="3"
        width="50"
        height="50"
        rx="13"
        fill={value ? "#FFFFFF" : "#FFF4EC"}
        stroke={value === 6 ? "#FF5900" : "#E6CFC0"}
        strokeWidth={value === 6 ? 2.5 : 1.8}
      />
      {rolling ? (
        <SvgText
          x="28"
          y="34"
          fontSize="20"
          fontWeight="800"
          fill="#FF5900"
          textAnchor="middle"
        >
          ...
        </SvgText>
      ) : value && pips.length > 0 ? (
        pips.map(([px, py], i) => (
          <Circle
            key={i}
            cx={px}
            cy={py}
            r="4.6"
            fill={value === 6 ? "#FF5900" : "#191919"}
          />
        ))
      ) : (
        <SvgText
          x="28"
          y="34"
          fontSize="22"
          fontWeight="800"
          fill="#FF5900"
          textAnchor="middle"
        >
          —
        </SvgText>
      )}
    </Svg>
  );
}

/**
 * Full-screen native 15x15 playable Ludo board modal synchronized with
 * `/api/adda/ludo` and `/api/adda/hub`.
 */
export function NativeFamilyLudoModal({
  visible,
  room,
  currentUserId,
  onRoomUpdated,
  onStartNewRoom,
  onClose,
}: {
  visible: boolean;
  room: LudoRoomRecord | null;
  currentUserId: string;
  onRoomUpdated: (nextRoom: LudoRoomRecord) => void;
  onStartNewRoom: (mode: LudoMode) => Promise<void>;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { width: winWidth } = useWindowDimensions();
  const { palette, isBengali, reducedMotion } = useA11yTheme();

  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const inFlightRef = useRef(false);

  const boardPx = Math.max(276, Math.min(Math.floor(winWidth - 24), 416));
  const safeSet = useMemo(() => new Set(LUDO_SAFE_INDICES), []);

  // Live sync while Family multiplayer room is open (SSE + gentle 3.5s poll)
  const syncLatestRoomFromHub = useCallback(async () => {
    if (!room?.id) return;
    try {
      const hub = await shongiApi<{ activeLudoRooms?: LudoRoomRecord[] }>(
        "/api/adda/hub",
        { retries: 0 }
      );
      const found = hub?.activeLudoRooms?.find((r) => r.id === room.id);
      if (found) {
        onRoomUpdated(found);
      }
    } catch {
      // non-blocking background sync
    }
  }, [onRoomUpdated, room?.id]);

  useEffect(() => {
    if (!visible || !room?.id || room.mode !== "family") return;
    const unsub = mobileRealtime.subscribe((evt) => {
      if (
        evt.type === "ludo_updated" ||
        evt.type === "adda_updated" ||
        evt.type === "game_updated"
      ) {
        void syncLatestRoomFromHub();
      }
    });
    const interval = setInterval(() => {
      if (!inFlightRef.current) {
        void syncLatestRoomFromHub();
      }
    }, 3500);
    return () => {
      unsub();
      clearInterval(interval);
    };
  }, [room?.id, room?.mode, syncLatestRoomFromHub, visible]);

  if (!room) return null;

  const { state } = room;
  const seat0 = state.seats[0];
  const seat1 = state.seats[1];
  const currentSeat = state.seats[state.currentTurnSeat];
  const winnerSeat = state.winnerSeat !== null ? state.seats[state.winnerSeat] : null;

  const canActThisTurn = (() => {
    if (state.winnerSeat !== null) return false;
    if (room.mode === "family") {
      if (room.status === "waiting") return false;
      return currentSeat.userId === currentUserId;
    }
    if (room.mode === "computer") {
      return state.currentTurnSeat === 0;
    }
    return true; // local pass-and-play allows either seat on device
  })();

  const legalTokenIds =
    state.awaitingMove && state.diceValue !== null && canActThisTurn
      ? getLegalLudoTokenIds(state, state.currentTurnSeat, state.diceValue)
      : [];

  const handleAction = async (action: "roll" | "move", tokenId?: number) => {
    if (inFlightRef.current || busy) return;
    if (!canActThisTurn) return;
    inFlightRef.current = true;
    setBusy(true);
    setErrorMsg("");
    try {
      const res = await shongiApi<{ room: LudoRoomRecord }>("/api/adda/ludo", {
        method: "PATCH",
        body: {
          roomId: room.id,
          action,
          ...(typeof tokenId === "number" ? { tokenId } : {}),
          idempotencyKey: Crypto.randomUUID(),
        },
        retries: 0,
      });
      if (res?.room) {
        onRoomUpdated(res.room);
      }
      if (!reducedMotion) {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(
          () => undefined
        );
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : isBengali
            ? "চাল সংরক্ষণ করা যায়নি — আবার চেষ্টা করুন।"
            : "Move could not be saved — refreshing latest board."
      );
      await syncLatestRoomFromHub();
    } finally {
      inFlightRef.current = false;
      setBusy(false);
    }
  };

  // Compute stacked token coordinates across BOTH seats so overlapping pieces spread neatly
  const tokenRenderList = (() => {
    const groups = new Map<
      string,
      { seat: 0 | 1; tokenId: number; progress: number }[]
    >();
    const allTokens: { seat: 0 | 1; tokenId: number; progress: number }[] = [];

    for (const s of [0, 1] as const) {
      for (const tok of state.seats[s].tokens) {
        const entry = { seat: s, tokenId: tok.id, progress: tok.progress };
        allTokens.push(entry);
        let key: string;
        if (tok.progress === -1) {
          key = `yard-${s}-${tok.id}`;
        } else if (tok.progress >= LUDO_FINISHED_PROGRESS) {
          key = `done-${s}-${tok.id}`;
        } else if (tok.progress >= 51) {
          key = `lane-${s}-${tok.progress}`;
        } else {
          key = `outer-${toLudoGlobalTile(s, tok.progress) ?? 0}`;
        }
        const arr = groups.get(key) || [];
        arr.push(entry);
        groups.set(key, arr);
      }
    }

    const out: {
      seat: 0 | 1;
      tokenId: number;
      progress: number;
      cx: number;
      cy: number;
      isLegal: boolean;
    }[] = [];

    for (const group of groups.values()) {
      group.forEach((entry, idx) => {
        const { cx, cy } = getLudoTokenBoardCoords(
          entry.seat,
          entry.tokenId,
          entry.progress,
          idx,
          group.length
        );
        const isLegal =
          entry.seat === state.currentTurnSeat &&
          legalTokenIds.includes(entry.tokenId);
        out.push({ ...entry, cx, cy, isLegal });
      });
    }
    // Render legal tokens last so they appear on top and are easy to tap
    out.sort((a, b) => Number(a.isLegal) - Number(b.isLegal));
    return out;
  })();

  const seat0Finished = seat0.tokens.filter(
    (t) => t.progress >= LUDO_FINISHED_PROGRESS
  ).length;
  const seat1Finished = seat1.tokens.filter(
    (t) => t.progress >= LUDO_FINISHED_PROGRESS
  ).length;

  const describeTokenAction = (tokenId: number) => {
    const tok = currentSeat.tokens.find((t) => t.id === tokenId);
    const num = isBengali ? toBanglaDigits(tokenId + 1) : String(tokenId + 1);
    if (!tok || tok.progress === -1) {
      return isBengali ? `গুটি ${num} বের করুন` : `Bring Piece ${num} out`;
    }
    if (
      state.diceValue !== null &&
      tok.progress + state.diceValue === LUDO_FINISHED_PROGRESS
    ) {
      return isBengali ? `গুটি ${num} ঘরে পৌঁছান!` : `Finish Piece ${num}!`;
    }
    return isBengali ? `গুটি ${num} চালুন` : `Move Piece ${num}`;
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      onRequestClose={onClose}
    >
      <View
        testID="ludo-full-modal"
        style={[
          styles.modalRoot,
          {
            backgroundColor: palette.bg,
            paddingTop: Math.max(insets.top, 10),
          },
        ]}
      >
        {/* Top Bar */}
        <View style={[styles.topBar, { borderBottomColor: palette.border }]}>
          <Pressable
            testID="ludo-close-btn"
            onPress={onClose}
            accessibilityRole="button"
            style={[
              styles.backBtn,
              { backgroundColor: palette.surfaceMuted, borderColor: palette.border },
            ]}
          >
            <Ionicons name="arrow-back" size={20} color={palette.ink} />
            <ShongiText size={14} weight="700">
              {isBengali ? "উঠান" : "Back"}
            </ShongiText>
          </Pressable>

          <View style={{ flex: 1, alignItems: "center" }}>
            <ShongiText size={18} weight="800">
              {isBengali ? "পারিবারিক লুডু" : "Family Ludo"}
            </ShongiText>
            <ShongiText size={12} color={palette.inkSecondary}>
              {room.mode === "computer"
                ? isBengali
                  ? "কম্পিউটারের সাথে"
                  : "vs Computer"
                : room.mode === "local"
                  ? isBengali
                    ? "পাশাপাশি ২ জন"
                    : "Pass & Play"
                  : isBengali
                    ? "পরিবারের সাথে লাইভ"
                    : "Live Family Room"}
            </ShongiText>
          </View>

          {room.mode === "family" && room.inviteCode ? (
            <Pressable
              testID="ludo-copy-code-btn"
              onPress={async () => {
                await Clipboard.setStringAsync(room.inviteCode);
                setCopied(true);
                setTimeout(() => setCopied(false), 1800);
              }}
              style={[
                styles.codeChip,
                {
                  backgroundColor: palette.surfacePeachStrong,
                  borderColor: palette.orangePeach,
                },
              ]}
            >
              <ShongiText size={12} weight="800" color={palette.orange} bengali={false}>
                {copied ? "✓" : room.inviteCode}
              </ShongiText>
            </Pressable>
          ) : (
            <View style={{ width: 64 }} />
          )}
        </View>

        <ScrollView
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: Math.max(insets.bottom, 16) + 24 },
          ]}
          showsVerticalScrollIndicator={false}
        >
          {/* Family Waiting Banner */}
          {room.mode === "family" && room.status === "waiting" ? (
            <ShongiCard tone="peach" style={{ width: "100%" }}>
              <ShongiText size={16} weight="800">
                {isBengali
                  ? `পরিবারের সদস্যের অপেক্ষায় · কোড: ${room.inviteCode}`
                  : `Waiting for family player · Invite code: ${room.inviteCode}`}
              </ShongiText>
              <ShongiButton
                label={isBengali ? "আমন্ত্রণ কোড শেয়ার করুন" : "Share Invite Code"}
                onPress={() => {
                  Share.share({
                    message: isBengali
                      ? `সঙ্গীতে আমার সাথে লুডু খেলুন! রুম কোড: ${room.inviteCode}`
                      : `Join my Shongi Family Ludo game! Room code: ${room.inviteCode}`,
                  }).catch(() => undefined);
                }}
                variant="soft"
                icon="share-social-outline"
              />
            </ShongiCard>
          ) : null}

          {/* Two Seat Status Cards */}
          <View style={styles.seatsRow}>
            {[seat0, seat1].map((seat) => {
              const isTurn =
                state.winnerSeat === null && state.currentTurnSeat === seat.seat;
              const finished =
                seat.seat === 0 ? seat0Finished : seat1Finished;
              const color = seat.seat === 0 ? SEAT0_COLOR : SEAT1_COLOR;
              const softBg = seat.seat === 0 ? SEAT0_SOFT : SEAT1_SOFT;
              return (
                <View
                  key={seat.seat}
                  testID={`ludo-seat-${seat.seat}`}
                  style={[
                    styles.seatCard,
                    {
                      backgroundColor: isTurn ? softBg : palette.surface,
                      borderColor: isTurn ? color : palette.border,
                    },
                  ]}
                >
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
                    <View
                      style={[
                        styles.seatSwatch,
                        {
                          backgroundColor: color,
                          borderWidth: seat.seat === 1 ? 2.5 : 0,
                          borderColor: "#FFFFFF",
                        },
                      ]}
                    />
                    <ShongiText
                      size={14}
                      weight="800"
                      numberOfLines={1}
                      style={{ flex: 1 }}
                    >
                      {seat.name}
                    </ShongiText>
                  </View>
                  <View style={styles.rowBetween}>
                    <ShongiText size={12} color={palette.inkSecondary}>
                      {isBengali
                        ? `ঘরে: ${toBanglaDigits(finished)}/৪`
                        : `Home: ${finished}/4`}
                    </ShongiText>
                    {isTurn ? (
                      <ShongiText size={11} weight="800" color={color}>
                        {isBengali ? "● চাল" : "● Turn"}
                      </ShongiText>
                    ) : null}
                  </View>
                </View>
              );
            })}
          </View>

          {/* FULL 15x15 SVG LUDO BOARD */}
          <View
            testID="ludo-board-svg-wrap"
            style={[
              styles.boardFrame,
              {
                width: boardPx,
                height: boardPx,
                borderColor: "#DFC8B6",
              },
            ]}
          >
            <Svg
              testID="ludo-board-svg"
              width={boardPx}
              height={boardPx}
              viewBox="0 0 15 15"
            >
              {/* Crisp white board surface */}
              <Rect x="0" y="0" width="15" height="15" fill="#FFFDF9" />

              {/* Four 6x6 Corner Yards */}
              {/* Top-Left decorative amber yard */}
              <Rect x="0" y="0" width="6" height="6" fill={CORNER_TL_COLOR} opacity={0.85} />
              <Rect x="0.7" y="0.7" width="4.6" height="4.6" rx="0.6" fill="#FFFFFF" />
              {LUDO_DECORATIVE_YARD_TL.map(([cx, cy], idx) => (
                <Circle
                  key={`tl-${idx}`}
                  cx={cx}
                  cy={cy}
                  r="0.62"
                  fill="#FFF8E6"
                  stroke={CORNER_TL_COLOR}
                  strokeWidth="0.1"
                />
              ))}

              {/* Top-Right Seat 1 Terracotta Yard */}
              <Rect x="9" y="0" width="6" height="6" fill={SEAT1_COLOR} />
              <Rect x="9.7" y="0.7" width="4.6" height="4.6" rx="0.6" fill="#FFFFFF" />
              {LUDO_SEAT1_YARD_SLOTS.map(([cx, cy], idx) => (
                <Circle
                  key={`s1y-${idx}`}
                  cx={cx}
                  cy={cy}
                  r="0.68"
                  fill={SEAT1_SOFT}
                  stroke={SEAT1_COLOR}
                  strokeWidth="0.12"
                />
              ))}

              {/* Bottom-Left Seat 0 Forest Yard */}
              <Rect x="0" y="9" width="6" height="6" fill={SEAT0_COLOR} />
              <Rect x="0.7" y="9.7" width="4.6" height="4.6" rx="0.6" fill="#FFFFFF" />
              {LUDO_SEAT0_YARD_SLOTS.map(([cx, cy], idx) => (
                <Circle
                  key={`s0y-${idx}`}
                  cx={cx}
                  cy={cy}
                  r="0.68"
                  fill={SEAT0_SOFT}
                  stroke={SEAT0_COLOR}
                  strokeWidth="0.12"
                />
              ))}

              {/* Bottom-Right decorative slate-blue yard */}
              <Rect x="9" y="9" width="6" height="6" fill={CORNER_BR_COLOR} opacity={0.85} />
              <Rect x="9.7" y="9.7" width="4.6" height="4.6" rx="0.6" fill="#FFFFFF" />
              {LUDO_DECORATIVE_YARD_BR.map(([cx, cy], idx) => (
                <Circle
                  key={`br-${idx}`}
                  cx={cx}
                  cy={cy}
                  r="0.62"
                  fill="#EEF4FC"
                  stroke={CORNER_BR_COLOR}
                  strokeWidth="0.1"
                />
              ))}

              {/* 52 Outer Track Cells */}
              {LUDO_OUTER_TRACK.map(([col, row], idx) => {
                const isSeat0Start = idx === 0;
                const isSeat1Start = idx === 26;
                const isSafe = safeSet.has(idx);
                const cellFill = isSeat0Start
                  ? SEAT0_COLOR
                  : isSeat1Start
                    ? SEAT1_COLOR
                    : isSafe
                      ? "#FFF2E2"
                      : "#FFFFFF";
                return (
                  <G key={`track-${idx}`}>
                    <Rect
                      x={col}
                      y={row}
                      width="1"
                      height="1"
                      fill={cellFill}
                      stroke="#D8C7B8"
                      strokeWidth="0.06"
                    />
                    {isSafe ? (
                      <Polygon
                        points={starPoints(col + 0.5, row + 0.5, 0.34, 0.14)}
                        fill={
                          isSeat0Start || isSeat1Start ? "#FFFFFF" : "#FF8A42"
                        }
                        opacity={0.95}
                      />
                    ) : null}
                  </G>
                );
              })}

              {/* Seat 0 Home Lane (Bottom vertical column 7, rows 13..8) */}
              {LUDO_SEAT0_HOME_LANE.map(([col, row], i) => (
                <Rect
                  key={`hl0-${i}`}
                  x={col}
                  y={row}
                  width="1"
                  height="1"
                  fill={SEAT0_SOFT}
                  stroke={SEAT0_COLOR}
                  strokeWidth="0.07"
                />
              ))}

              {/* Seat 1 Home Lane (Top vertical column 7, rows 1..6) */}
              {LUDO_SEAT1_HOME_LANE.map(([col, row], i) => (
                <Rect
                  key={`hl1-${i}`}
                  x={col}
                  y={row}
                  width="1"
                  height="1"
                  fill={SEAT1_SOFT}
                  stroke={SEAT1_COLOR}
                  strokeWidth="0.07"
                />
              ))}

              {/* Decorative Horizontal Home Lanes (row 7, cols 1..5 & 9..13) */}
              {[1, 2, 3, 4, 5].map((c) => (
                <Rect
                  key={`hl-l-${c}`}
                  x={c}
                  y={7}
                  width="1"
                  height="1"
                  fill="#FFF8E6"
                  stroke="#E8D39E"
                  strokeWidth="0.06"
                />
              ))}
              {[9, 10, 11, 12, 13].map((c) => (
                <Rect
                  key={`hl-r-${c}`}
                  x={c}
                  y={7}
                  width="1"
                  height="1"
                  fill="#EEF4FC"
                  stroke="#BFD4EE"
                  strokeWidth="0.06"
                />
              ))}

              {/* 3x3 Center Home Finish Triangles */}
              <Polygon points="6,6 9,6 7.5,7.5" fill={SEAT1_COLOR} opacity={0.9} />
              <Polygon points="6,9 9,9 7.5,7.5" fill={SEAT0_COLOR} opacity={0.9} />
              <Polygon points="6,6 6,9 7.5,7.5" fill={CORNER_TL_COLOR} opacity={0.8} />
              <Polygon points="9,6 9,9 7.5,7.5" fill={CORNER_BR_COLOR} opacity={0.8} />
              <Rect
                x="6"
                y="6"
                width="3"
                height="3"
                fill="none"
                stroke="#8D6E59"
                strokeWidth="0.1"
              />
              <Circle cx="7.5" cy="7.5" r="0.32" fill="#FFFFFF" opacity={0.92} />

              {/* Target Destination Hints for Legal Moves */}
              {state.awaitingMove && state.diceValue !== null
                ? legalTokenIds.map((tokId) => {
                    const tok = currentSeat.tokens.find((t) => t.id === tokId);
                    if (!tok) return null;
                    const target = getLudoPreviewTargetCoords(
                      state.currentTurnSeat,
                      tok.progress,
                      state.diceValue!
                    );
                    if (!target) return null;
                    return (
                      <Circle
                        key={`hint-${tokId}`}
                        cx={target.cx}
                        cy={target.cy}
                        r="0.26"
                        fill="none"
                        stroke="#FF5900"
                        strokeWidth="0.1"
                        strokeDasharray="0.14 0.1"
                      />
                    );
                  })
                : null}

              {/* All 8 Tokens (4 Seat 0 + 4 Seat 1) */}
              {tokenRenderList.map((tok) => {
                const fill = tok.seat === 0 ? SEAT0_COLOR : SEAT1_COLOR;
                const digit = isBengali
                  ? toBanglaDigits(tok.tokenId + 1)
                  : String(tok.tokenId + 1);
                return (
                  <G
                    key={`tok-${tok.seat}-${tok.tokenId}`}
                    onPress={
                      tok.isLegal
                        ? () => void handleAction("move", tok.tokenId)
                        : undefined
                    }
                  >
                    {tok.isLegal ? (
                      <Circle
                        cx={tok.cx}
                        cy={tok.cy}
                        r="0.56"
                        fill="#FF5900"
                        opacity={0.26}
                      />
                    ) : null}
                    {/* Soft drop shadow */}
                    <Circle
                      cx={tok.cx}
                      cy={tok.cy + 0.08}
                      r="0.38"
                      fill="rgba(25,25,25,0.22)"
                    />
                    {/* Main pawn disc */}
                    <Circle
                      cx={tok.cx}
                      cy={tok.cy}
                      r="0.39"
                      fill={fill}
                      stroke="#FFFFFF"
                      strokeWidth="0.11"
                    />
                    {/* Seat 1 double inner ring so owners differ beyond color alone */}
                    {tok.seat === 1 ? (
                      <Circle
                        cx={tok.cx}
                        cy={tok.cy}
                        r="0.28"
                        fill="none"
                        stroke="#FFF3E0"
                        strokeWidth="0.06"
                      />
                    ) : null}
                    <SvgText
                      x={tok.cx}
                      y={tok.cy + 0.14}
                      fontSize="0.4"
                      fontWeight="800"
                      fill="#FFFFFF"
                      textAnchor="middle"
                    >
                      {digit}
                    </SvgText>
                    {/* Generous invisible hit circle for legal tokens */}
                    {tok.isLegal ? (
                      <Circle
                        cx={tok.cx}
                        cy={tok.cy}
                        r="0.72"
                        fill="transparent"
                      />
                    ) : null}
                  </G>
                );
              })}

              {/* Subtle outer board border */}
              <Line x1="0" y1="0" x2="15" y2="0" stroke="#C8B2A0" strokeWidth="0.12" />
              <Line x1="0" y1="15" x2="15" y2="15" stroke="#C8B2A0" strokeWidth="0.12" />
            </Svg>
          </View>

          {/* Winner Celebration Card OR Active Dice + Move Controls */}
          {winnerSeat ? (
            <ShongiCard tone="confirmed" style={{ width: "100%" }}>
              <View style={{ alignItems: "center", gap: 8 }}>
                <ShongiBadge
                  label={isBengali ? "খেলা সম্পন্ন!" : "Match Complete!"}
                  tone="confirmed"
                />
                <ShongiText size={22} weight="800" align="center" color={palette.confirmedGreen}>
                  {isBengali
                    ? `${winnerSeat.name} জিতেছেন!`
                    : `${winnerSeat.name} wins!`}
                </ShongiText>
                <ShongiText size={14} color={palette.inkSecondary} align="center">
                  {isBengali ? state.lastEventBn : state.lastEventEn}
                </ShongiText>
                <View style={{ flexDirection: "row", gap: 8, width: "100%", marginTop: 4 }}>
                  <ShongiButton
                    testID="ludo-play-again-btn"
                    label={isBengali ? "আবার খেলুন" : "Play again"}
                    onPress={() => void onStartNewRoom(room.mode)}
                    variant="primary"
                    size="lg"
                    style={{ flex: 1 }}
                  />
                  <ShongiButton
                    label={isBengali ? "বন্ধ করুন" : "Done"}
                    onPress={onClose}
                    variant="secondary"
                  />
                </View>
              </View>
            </ShongiCard>
          ) : (
            <ShongiCard tone="peach" style={{ width: "100%" }}>
              <View style={styles.diceRow}>
                <View testID="ludo-dice-face">
                  <SvgDiceFace value={state.diceValue} rolling={busy && !state.awaitingMove} />
                </View>
                <View style={{ flex: 1, gap: 4 }}>
                  <ShongiText size={15} weight="800" color={palette.ink}>
                    {state.diceValue === null
                      ? isBengali
                        ? `${currentSeat.name}-এর চাল — ছক্কা চালুন`
                        : `${currentSeat.name}'s turn — roll to begin`
                      : isBengali
                        ? `ছক্কা উঠেছে: ${toBanglaDigits(state.diceValue)}`
                        : `Rolled: ${state.diceValue}`}
                  </ShongiText>
                  <ShongiText size={13} color={palette.inkSecondary}>
                    {isBengali ? state.lastEventBn : state.lastEventEn}
                  </ShongiText>
                </View>
              </View>

              {errorMsg ? (
                <ShongiText size={13} weight="700" color={palette.sosRed}>
                  {errorMsg}
                </ShongiText>
              ) : null}

              {!state.awaitingMove ? (
                <ShongiButton
                  testID="ludo-roll-btn"
                  label={
                    !canActThisTurn
                      ? isBengali
                        ? `${currentSeat.name}-এর চালের অপেক্ষায়...`
                        : `Waiting for ${currentSeat.name}...`
                      : isBengali
                        ? "ছক্কা চালুন"
                        : "Roll Dice"
                  }
                  onPress={() => void handleAction("roll")}
                  loading={busy}
                  disabled={!canActThisTurn || busy}
                  size="hero"
                  icon="dice-outline"
                />
              ) : legalTokenIds.length > 0 ? (
                <View style={{ gap: 8 }}>
                  <ShongiText size={14} weight="700" color={palette.orange}>
                    {isBengali
                      ? "বোর্ডে অথবা নিচের বাটনে গুটি বেছে নিন:"
                      : "Tap a highlighted piece on the board or choose below:"}
                  </ShongiText>
                  <View style={styles.moveBtnGrid}>
                    {legalTokenIds.map((tokId) => (
                      <ShongiButton
                        key={tokId}
                        testID={`ludo-move-token-${tokId}`}
                        label={describeTokenAction(tokId)}
                        onPress={() => void handleAction("move", tokId)}
                        loading={busy}
                        disabled={busy}
                        variant="primary"
                        style={{ flexGrow: 1, minWidth: "46%" }}
                      />
                    ))}
                  </View>
                </View>
              ) : (
                <ShongiText size={14} weight="700" color={palette.inkSecondary}>
                  {isBengali
                    ? "অন্য খেলোয়াড়ের চালের অপেক্ষা করা হচ্ছে..."
                    : "Waiting for next player's move..."}
                </ShongiText>
              )}
            </ShongiCard>
          )}
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalRoot: {
    flex: 1,
  },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: SHONGI_SPACING.md,
    paddingVertical: 10,
    borderBottomWidth: 1,
    gap: 8,
  },
  backBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: SHONGI_RADII.pill,
    borderWidth: 1,
  },
  codeChip: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: SHONGI_RADII.pill,
    borderWidth: 1,
  },
  scrollContent: {
    padding: SHONGI_SPACING.md,
    gap: 12,
    alignItems: "center",
  },
  seatsRow: {
    flexDirection: "row",
    gap: 8,
    width: "100%",
  },
  seatCard: {
    flex: 1,
    borderRadius: SHONGI_RADII.md,
    borderWidth: 1.5,
    padding: 10,
    gap: 4,
  },
  seatSwatch: {
    width: 14,
    height: 14,
    borderRadius: 7,
  },
  rowBetween: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 6,
  },
  boardFrame: {
    borderRadius: 16,
    borderWidth: 2,
    overflow: "hidden",
    backgroundColor: "#FFFDF9",
  },
  diceRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  moveBtnGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
});
