"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Copy,
  Crown,
  Dices,
  Sparkles,
  Users,
  Volume2,
  VolumeX,
} from "lucide-react";
import type {
  AddaFamilyMemberSummary,
  LudoRoomRecord,
} from "@/lib/domain/adda-types";
import type { AppLanguage } from "@/lib/domain/types";
import { getLegalTokenIds, toGlobalTile } from "@/lib/server/ludo-engine";
import styles from "../AddaTheme.module.css";
import { GameLayout } from "./GameLayout";

// Classic 15x15 Ludo outer 52-tile clockwise path (col, row)
const OUTER_TRACK: [number, number][] = [
  [6, 13], [6, 12], [6, 11], [6, 10], [6, 9],
  [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8],
  [0, 7],
  [0, 6], [1, 6], [2, 6], [3, 6], [4, 6], [5, 6],
  [6, 5], [6, 4], [6, 3], [6, 2], [6, 1], [6, 0],
  [7, 0],
  [8, 0],
  [8, 1], [8, 2], [8, 3], [8, 4], [8, 5],
  [9, 6], [10, 6], [11, 6], [12, 6], [13, 6], [14, 6],
  [14, 7],
  [14, 8], [13, 8], [12, 8], [11, 8], [10, 8], [9, 8],
  [8, 9], [8, 10], [8, 11], [8, 12], [8, 13], [8, 14],
  [7, 14],
  [6, 14],
];

const SAFE_INDICES = new Set([0, 8, 13, 21, 26, 34, 39, 47]);

const SEAT0_HOME_LANE: [number, number][] = [
  [7, 13], [7, 12], [7, 11], [7, 10], [7, 9], [7, 8],
];
const SEAT1_HOME_LANE: [number, number][] = [
  [7, 1], [7, 2], [7, 3], [7, 4], [7, 5], [7, 6],
];

const SEAT0_YARD_SLOTS: [number, number][] = [
  [1.8, 10.8], [4.2, 10.8], [1.8, 13.2], [4.2, 13.2],
];
const SEAT1_YARD_SLOTS: [number, number][] = [
  [10.8, 1.8], [13.2, 1.8], [10.8, 4.2], [13.2, 4.2],
];

const CHEERS_BN = ["বাহ!", "ছক্কা!", "ভালো চাল!", "দারুণ!"];
const CHEERS_EN = ["Nice!", "Six!", "Great move!", "Bravo!"];

function getTokenBoardCoords(
  seat: 0 | 1,
  tokenId: number,
  progress: number,
  stackIndex = 0,
  stackTotal = 1
): [number, number] {
  if (progress === -1) {
    return seat === 0 ? SEAT0_YARD_SLOTS[tokenId] : SEAT1_YARD_SLOTS[tokenId];
  }
  if (progress === 57) {
    return seat === 0
      ? [6.7 + tokenId * 0.52, 8.2]
      : [6.7 + tokenId * 0.52, 6.8];
  }
  let baseX: number;
  let baseY: number;
  if (progress >= 51) {
    const laneIdx = Math.min(5, progress - 51);
    const [c, r] =
      seat === 0 ? SEAT0_HOME_LANE[laneIdx] : SEAT1_HOME_LANE[laneIdx];
    baseX = c + 0.5;
    baseY = r + 0.5;
  } else {
    const g = toGlobalTile(seat, progress) ?? 0;
    const [c, r] = OUTER_TRACK[g];
    baseX = c + 0.5;
    baseY = r + 0.5;
  }

  if (stackTotal <= 1) return [baseX, baseY];
  const spread = 0.2;
  const offsets: [number, number][] = [
    [-spread, -spread],
    [spread, spread],
    [spread, -spread],
    [-spread, spread],
  ];
  const [dx, dy] = offsets[stackIndex % offsets.length];
  return [baseX + dx, baseY + dy];
}

function getPreviewTargetCoords(
  seat: 0 | 1,
  progress: number,
  dice: number
): [number, number] | null {
  const nextProgress = progress === -1 ? (dice === 6 ? 0 : -1) : progress + dice;
  if (nextProgress < 0 || nextProgress > 57) return null;
  if (nextProgress === 57) return [7.5, 7.5];
  return getTokenBoardCoords(seat, 0, nextProgress, 0, 1);
}

/** Gentle Web Audio Ludo King-style dice rattle, hop pop & celebration chime */
function playLudoSound(
  kind: "roll" | "hop" | "six" | "win",
  enabled: boolean
) {
  if (!enabled || typeof window === "undefined") return;
  try {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const now = ctx.currentTime;

    if (kind === "roll") {
      [0, 0.07, 0.14, 0.22].forEach((offset, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(220 + i * 55, now + offset);
        gain.gain.setValueAtTime(0.08, now + offset);
        gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.055);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + offset);
        osc.stop(now + offset + 0.06);
      });
    } else if (kind === "hop") {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(420, now);
      osc.frequency.exponentialRampToValueAtTime(660, now + 0.11);
      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.14);
    } else {
      const notes = kind === "win" ? [523.2, 659.2, 783.9, 1046.5] : [523.2, 659.2, 783.9];
      notes.forEach((hz, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(hz, now + i * 0.09);
        gain.gain.setValueAtTime(0.11, now + i * 0.09);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.09 + 0.22);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + i * 0.09);
        osc.stop(now + i * 0.09 + 0.24);
      });
    }
    setTimeout(() => void ctx.close().catch(() => {}), 800);
  } catch {
    // ignore cleanly
  }
}

function GlossyDice3D({
  value,
  rolling,
  active,
  accentColor,
}: {
  value: number | null;
  rolling: boolean;
  active: boolean;
  accentColor: string;
}) {
  const pips: Record<number, [number, number][]> = {
    1: [[28, 28]],
    2: [[16, 16], [40, 40]],
    3: [[16, 16], [28, 28], [40, 40]],
    4: [[16, 16], [40, 16], [16, 40], [40, 40]],
    5: [[16, 16], [40, 16], [28, 28], [16, 40], [40, 40]],
    6: [[16, 14], [40, 14], [16, 28], [40, 28], [16, 42], [40, 42]],
  };
  const dots = value ? pips[value] ?? pips[1] : [];

  return (
    <div
      className={`relative w-14 h-14 sm:w-16 sm:h-16 rounded-[16px] flex items-center justify-center transition-transform ${
        rolling ? styles.diceRollAnim : active ? "scale-105" : "opacity-85"
      }`}
    >
      <svg viewBox="0 0 56 56" className="w-full h-full drop-shadow-md" aria-hidden="true">
        <rect
          x="3"
          y="3"
          width="50"
          height="50"
          rx="13"
          fill="#FFFFFF"
          stroke={active ? accentColor : "#D8CFC6"}
          strokeWidth={active ? "3" : "2"}
        />
        <rect
          x="7"
          y="6"
          width="42"
          height="14"
          rx="7"
          fill="#FFF6EE"
          opacity="0.7"
        />
        {dots.map(([cx, cy], idx) => (
          <circle
            key={idx}
            cx={cx}
            cy={cy}
            r="4.5"
            fill={value === 6 ? "#FF5900" : "#191919"}
          />
        ))}
        {!value && (
          <text
            x="28"
            y="35"
            textAnchor="middle"
            fontSize="20"
            fontWeight="bold"
            fill="#FF5900"
          >
            6
          </text>
        )}
      </svg>
    </div>
  );
}

/** Glossy 3D Ludo King Pawn-Pin Token */
function LudoPawnSvg({
  cx,
  cy,
  fill,
  darkFill,
  label,
  selectable,
  onClick,
  onHover,
}: {
  cx: number;
  cy: number;
  fill: string;
  darkFill: string;
  label: number;
  selectable: boolean;
  onClick: () => void;
  onHover: (hovering: boolean) => void;
}) {
  return (
    <g
      style={{
        transform: `translate(${cx}px, ${cy}px)`,
        transition: "transform 280ms cubic-bezier(0.22, 1, 0.36, 1)",
        cursor: selectable ? "pointer" : "default",
      }}
      onClick={onClick}
      onMouseEnter={() => selectable && onHover(true)}
      onMouseLeave={() => onHover(false)}
    >
      {/* Pulsing golden selection halo when legal to move */}
      {selectable && (
        <circle
          cx="0"
          cy="0"
          r="0.56"
          fill="rgba(255, 89, 0, 0.16)"
          stroke="#FF5900"
          strokeWidth="0.13"
          className={styles.ludoPulse}
        />
      )}
      {/* Ground contact shadow */}
      <ellipse cx="0" cy="0.24" rx="0.34" ry="0.16" fill="rgba(25,25,25,0.28)" />
      {/* Pawn pin base */}
      <path
        d="M -0.30 0.16 C -0.32 -0.04 -0.18 -0.22 0 -0.44 C 0.18 -0.22 0.32 -0.04 0.30 0.16 C 0.24 0.28 -0.24 0.28 -0.30 0.16 Z"
        fill={darkFill}
        stroke="#FFFFFF"
        strokeWidth="0.09"
      />
      {/* Glossy crown head */}
      <circle
        cx="0"
        cy="-0.16"
        r="0.30"
        fill={fill}
        stroke="#FFFFFF"
        strokeWidth="0.09"
      />
      {/* Specular gloss dot */}
      <circle cx="-0.10" cy="-0.26" r="0.07" fill="#FFFFFF" opacity="0.65" />
      <text
        x="0"
        y="-0.03"
        textAnchor="middle"
        fontSize="0.34"
        fontWeight="800"
        fill="#FFFFFF"
      >
        {label}
      </text>
    </g>
  );
}

export default function FamilyLudoGame({
  lang,
  viewerId,
  rooms,
  familyMembers,
  onCreateLudo,
  onJoinLudo,
  onPlayLudoAction,
  onExit,
  embedded = false,
}: {
  lang: AppLanguage;
  viewerId: string;
  rooms: LudoRoomRecord[];
  familyMembers: AddaFamilyMemberSummary[];
  onCreateLudo: (input: {
    mode: "family" | "local" | "computer";
    invitedUserId?: string | null;
    localGuestName?: string;
  }) => Promise<LudoRoomRecord>;
  onJoinLudo: (roomIdOrCode: string) => Promise<LudoRoomRecord>;
  onPlayLudoAction: (input: {
    roomId: string;
    action: "roll" | "move";
    tokenId?: number;
    idempotencyKey?: string;
  }) => Promise<LudoRoomRecord>;
  onExit?: () => void;
  embedded?: boolean;
}) {
  const isBn = lang === "bn";
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(
    rooms[0]?.id ?? null
  );
  const [showFamilyDrawer, setShowFamilyDrawer] = useState(false);
  const [invitedId, setInvitedId] = useState<string>(familyMembers[0]?.id ?? "");
  const [joinCode, setJoinCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [rollingDice, setRollingDice] = useState(false);
  const [rollingFace, setRollingFace] = useState<number>(6);
  const [hoveredTokenId, setHoveredTokenId] = useState<number | null>(null);
  const [soundOn, setSoundOn] = useState(true);
  const [cheerBubble, setCheerBubble] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const autoMoveLockRef = useRef<string | null>(null);

  const activeRoom = useMemo(() => {
    if (selectedRoomId) {
      const found = rooms.find((r) => r.id === selectedRoomId);
      if (found) return found;
    }
    return rooms[0] ?? null;
  }, [rooms, selectedRoomId]);

  const currentSeat = activeRoom
    ? activeRoom.state.seats[activeRoom.state.currentTurnSeat]
    : null;

  const canActNow = Boolean(
    activeRoom &&
      activeRoom.status === "active" &&
      activeRoom.state.winnerSeat === null &&
      currentSeat &&
      (activeRoom.mode === "local" ||
        currentSeat.userId === viewerId ||
        (activeRoom.mode === "computer" && activeRoom.state.currentTurnSeat === 0))
  );

  const legalTokenIds = useMemo(() => {
    if (
      !activeRoom ||
      !currentSeat ||
      !activeRoom.state.awaitingMove ||
      activeRoom.state.diceValue === null
    ) {
      return [];
    }
    return getLegalTokenIds(currentSeat, activeRoom.state.diceValue);
  }, [activeRoom, currentSeat]);

  async function startMode(mode: "computer" | "local" | "family") {
    setBusy(true);
    setError(null);
    try {
      const created = await onCreateLudo({
        mode,
        invitedUserId: mode === "family" ? invitedId || null : null,
        localGuestName: isBn ? "পাশের খেলোয়াড়" : "Player 2",
      });
      setSelectedRoomId(created.id);
      setShowFamilyDrawer(false);
      playLudoSound("hop", soundOn);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start Ludo.");
    } finally {
      setBusy(false);
    }
  }

  async function handleJoinCode(e: React.FormEvent) {
    e.preventDefault();
    if (!joinCode.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const joined = await onJoinLudo(joinCode.trim());
      setSelectedRoomId(joined.id);
      setJoinCode("");
      setShowFamilyDrawer(false);
      playLudoSound("six", soundOn);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not join room.");
    } finally {
      setBusy(false);
    }
  }

  async function handleRoll() {
    if (!activeRoom || busy || !canActNow || activeRoom.state.awaitingMove) {
      return;
    }
    setBusy(true);
    setRollingDice(true);
    setError(null);
    playLudoSound("roll", soundOn);

    // Ludo King visual dice tumble cycle
    const tumbleFaces = [2, 5, 3, 6, 4];
    let step = 0;
    const interval = setInterval(() => {
      setRollingFace(tumbleFaces[step % tumbleFaces.length]);
      step += 1;
    }, 75);

    try {
      const [updated] = await Promise.all([
        onPlayLudoAction({
          roomId: activeRoom.id,
          action: "roll",
          idempotencyKey: `roll-${activeRoom.id}-${activeRoom.state.turnNumber}`,
        }),
        new Promise((r) => setTimeout(r, 380)),
      ]);
      if (updated.state.diceValue === 6) {
        playLudoSound("six", soundOn);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not roll dice.");
    } finally {
      clearInterval(interval);
      setRollingDice(false);
      setBusy(false);
    }
  }

  async function handleMove(tokenId: number) {
    if (!activeRoom || busy) return;
    setBusy(true);
    setHoveredTokenId(null);
    setError(null);
    try {
      const updated = await onPlayLudoAction({
        roomId: activeRoom.id,
        action: "move",
        tokenId,
        idempotencyKey: `move-${activeRoom.id}-${activeRoom.state.turnNumber}-${tokenId}`,
      });
      if (updated.state.winnerSeat !== null) {
        playLudoSound("win", soundOn);
      } else {
        playLudoSound("hop", soundOn);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Move not allowed.");
    } finally {
      setBusy(false);
    }
  }

  // Ludo King signature Auto-Move: when only ONE unique choice exists (single legal token, or all legal tokens in yard), move smoothly automatically!
  useEffect(() => {
    if (
      !activeRoom ||
      !currentSeat ||
      !canActNow ||
      !activeRoom.state.awaitingMove ||
      busy ||
      rollingDice ||
      legalTokenIds.length === 0
    ) {
      return;
    }

    const allInYard = legalTokenIds.every(
      (id) => currentSeat.tokens.find((t) => t.id === id)?.progress === -1
    );
    const shouldAutoMove = legalTokenIds.length === 1 || allInYard;
    if (!shouldAutoMove) return;

    const lockKey = `${activeRoom.id}-${activeRoom.state.turnNumber}-${activeRoom.state.diceValue}`;
    if (autoMoveLockRef.current === lockKey) return;
    autoMoveLockRef.current = lockKey;

    const chosenId = legalTokenIds[0];
    const timer = setTimeout(() => {
      void handleMove(chosenId);
    }, 460);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeRoom, canActNow, busy, rollingDice, legalTokenIds]);

  function triggerCheer(text: string) {
    setCheerBubble(text);
    setTimeout(() => {
      setCheerBubble((curr) => (curr === text ? null : curr));
    }, 2200);
  }

  // Group tokens occupying the same board tile so overlapping pieces sit neatly side-by-side
  const positionedTokens = useMemo(() => {
    if (!activeRoom) return [];
    const tileBuckets = new Map<string, { seat: 0 | 1; tokenId: number }[]>();
    for (const seat of activeRoom.state.seats) {
      for (const tok of seat.tokens) {
        let key: string;
        if (tok.progress === -1) key = `yard-${seat.seat}-${tok.id}`;
        else if (tok.progress === 57) key = `done-${seat.seat}-${tok.id}`;
        else if (tok.progress >= 51) key = `lane-${seat.seat}-${tok.progress}`;
        else key = `outer-${toGlobalTile(seat.seat, tok.progress)}`;
        const arr = tileBuckets.get(key) ?? [];
        arr.push({ seat: seat.seat, tokenId: tok.id });
        tileBuckets.set(key, arr);
      }
    }

    const out: {
      seat: 0 | 1;
      tokenId: number;
      cx: number;
      cy: number;
      progress: number;
    }[] = [];

    for (const seat of activeRoom.state.seats) {
      for (const tok of seat.tokens) {
        let key: string;
        if (tok.progress === -1) key = `yard-${seat.seat}-${tok.id}`;
        else if (tok.progress === 57) key = `done-${seat.seat}-${tok.id}`;
        else if (tok.progress >= 51) key = `lane-${seat.seat}-${tok.progress}`;
        else key = `outer-${toGlobalTile(seat.seat, tok.progress)}`;
        const bucket = tileBuckets.get(key) ?? [];
        const stackIdx = bucket.findIndex(
          (b) => b.seat === seat.seat && b.tokenId === tok.id
        );
        const [cx, cy] = getTokenBoardCoords(
          seat.seat,
          tok.id,
          tok.progress,
          Math.max(0, stackIdx),
          bucket.length
        );
        out.push({
          seat: seat.seat,
          tokenId: tok.id,
          cx,
          cy,
          progress: tok.progress,
        });
      }
    }
    return out;
  }, [activeRoom]);

  const previewTarget = useMemo(() => {
    if (
      !activeRoom ||
      !currentSeat ||
      hoveredTokenId === null ||
      activeRoom.state.diceValue === null
    ) {
      return null;
    }
    const tok = currentSeat.tokens.find((t) => t.id === hoveredTokenId);
    if (!tok) return null;
    return getPreviewTargetCoords(
      currentSeat.seat,
      tok.progress,
      activeRoom.state.diceValue
    );
  }, [activeRoom, currentSeat, hoveredTokenId]);

  const seat0 = activeRoom?.state.seats[0] ?? null;
  const seat1 = activeRoom?.state.seats[1] ?? null;
  const displayDice = rollingDice
    ? rollingFace
    : activeRoom?.state.diceValue ?? null;

  const boardContent = (
    <div className="space-y-4">
      {/* Compact Top Quick-Mode Bar (keeps the Ludo Board front-and-center!) */}
      <div className="rounded-[22px] bg-white border border-[#EAEAEA] p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-2.5 shadow-[0_4px_16px_rgba(25,25,25,0.03)]">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => void startMode("computer")}
            className={`${styles.terracottaBtn} min-h-[44px] px-4 rounded-xl text-[15px] font-semibold cursor-pointer disabled:opacity-50`}
          >
            {isBn ? "কম্পিউটারের সাথে" : "vs Computer"}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void startMode("local")}
            className="min-h-[44px] px-4 rounded-xl bg-[#FFF6EE] border border-[#F2DEC9] hover:border-[#FF5900] text-[#191919] text-[15px] font-semibold cursor-pointer"
          >
            {isBn ? "পাশাপাশি খেলা" : "Pass & Play"}
          </button>
          <button
            type="button"
            onClick={() => setShowFamilyDrawer((v) => !v)}
            className={`min-h-[44px] px-4 rounded-xl border text-[15px] font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
              showFamilyDrawer
                ? "bg-[#191919] text-white border-[#191919]"
                : "bg-white text-[#191919] border-[#EAEAEA] hover:border-[#FF5900]"
            }`}
          >
            <Users className="w-4 h-4 text-[#FF5900]" />
            <span>{isBn ? "পরিবারের সাথে খেলুন" : "Play with Family"}</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          {rooms.length > 1 && (
            <select
              value={activeRoom?.id ?? ""}
              onChange={(e) => setSelectedRoomId(e.target.value)}
              aria-label={isBn ? "চলমান লুডু খেলা" : "Active matches"}
              className="min-h-[42px] rounded-xl bg-[#F7F5F2] border border-[#EAEAEA] px-3 text-[14px] font-semibold text-[#191919]"
            >
              {rooms.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.hostName} vs {r.guestName || "?"} ({r.inviteCode})
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => setSoundOn((s) => !s)}
            aria-label={soundOn ? (isBn ? "শব্দ বন্ধ" : "Mute") : (isBn ? "শব্দ চালু" : "Unmute")}
            className="w-11 h-11 rounded-xl bg-[#FFF6EE] border border-[#F2DEC9] text-[#FF5900] flex items-center justify-center cursor-pointer"
            title={soundOn ? (isBn ? "শব্দ চালু" : "Sound On") : (isBn ? "শব্দ বন্ধ" : "Muted")}
          >
            {soundOn ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Collapsible Family Invite & Room Join Drawer */}
      {showFamilyDrawer && (
        <div className="rounded-[22px] bg-[#FFF8F2] border border-[#FFD7B5] p-4 grid grid-cols-1 lg:grid-cols-2 gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {familyMembers.length > 0 ? (
              <>
                <select
                  value={invitedId}
                  onChange={(e) => setInvitedId(e.target.value)}
                  aria-label={isBn ? "পরিবারের সদস্য" : "Family member"}
                  className="flex-1 min-w-[140px] min-h-[46px] rounded-xl bg-white border border-[#EAEAEA] px-3 text-[15px]"
                >
                  {familyMembers.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.displayName}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void startMode("family")}
                  className={`${styles.terracottaBtn} min-h-[46px] px-5 rounded-xl text-[15px] font-semibold cursor-pointer`}
                >
                  {isBn ? "আমন্ত্রণ পাঠান" : "Send Invite"}
                </button>
              </>
            ) : (
              <p className="text-[14px] text-[#626262]">
                {isBn
                  ? "পরিবার যুক্ত হলে দূর থেকে একসাথে লুডু খেলতে পারবেন।"
                  : "Connect family members first to invite them to remote Ludo."}
              </p>
            )}
          </div>

          <form onSubmit={handleJoinCode} className="flex items-center gap-2">
            <input
              type="text"
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              placeholder={isBn ? "রুম কোড লিখুন (A1B2C3)" : "Enter room code"}
              className="flex-1 min-h-[46px] rounded-xl bg-white border border-[#EAEAEA] px-3 text-[15px] uppercase"
            />
            <button
              type="submit"
              disabled={busy || !joinCode.trim()}
              className="min-h-[46px] px-5 rounded-xl bg-[#191919] text-white text-[15px] font-semibold disabled:opacity-50 cursor-pointer"
            >
              {isBn ? "যোগ দিন" : "Join"}
            </button>
          </form>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-2xl bg-[#FFF0EC] border border-[#FFB8A5] px-4 py-3 text-[15px] font-medium text-[#B83214]"
        >
          {error}
        </div>
      )}

      {activeRoom && seat0 && seat1 ? (
        <div className="max-w-[580px] mx-auto space-y-3">
          {/* Family Room Invite Code Pill (only in remote family mode) */}
          {activeRoom.mode === "family" && (
            <div className="rounded-2xl bg-white border border-[#FFD7B5] px-4 py-2.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[14px]">
                <span className="text-[#626262] font-medium">
                  {isBn ? "রুম কোড:" : "Room Code:"}
                </span>
                <span className="font-mono text-[17px] font-extrabold tracking-widest text-[#FF5900]">
                  {activeRoom.inviteCode}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (typeof navigator !== "undefined" && navigator.clipboard) {
                    void navigator.clipboard.writeText(activeRoom.inviteCode);
                  }
                  setCopiedCode(true);
                  setTimeout(() => setCopiedCode(false), 1800);
                }}
                className="min-h-[38px] px-3 rounded-xl bg-[#FFF6EE] border border-[#F2DEC9] text-[#191919] text-[13px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {copiedCode ? (
                  <Check className="w-3.5 h-3.5 text-[#22A055]" />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-[#FF5900]" />
                )}
                <span>
                  {copiedCode ? (isBn ? "কপি হয়েছে" : "Copied") : isBn ? "কপি" : "Copy"}
                </span>
              </button>
            </div>
          )}

          {/* TOP PLAYER TRAY — Seat 1 (Crimson Red — Opponent / Family) */}
          <div className="flex justify-end">
            <div
              className={`w-full sm:w-[76%] rounded-[22px] p-3 border-2 flex items-center justify-between gap-3 transition-all ${
                activeRoom.state.currentTurnSeat === 1 &&
                activeRoom.state.winnerSeat === null
                  ? "bg-white border-[#E53935] shadow-[0_8px_22px_rgba(229,57,53,0.18)]"
                  : "bg-white/90 border-[#EAEAEA]"
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-11 h-11 rounded-2xl bg-[#E53935] text-white font-extrabold text-[17px] flex items-center justify-center shrink-0 shadow-xs">
                  {seat1.name.slice(0, 1).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <p className="font-bold text-[16px] text-[#191919] truncate">
                    {seat1.name}
                  </p>
                  <div className="flex items-center gap-1 mt-0.5">
                    {seat1.tokens.map((t) => (
                      <span
                        key={t.id}
                        className={`w-2.5 h-2.5 rounded-full ${
                          t.progress === 57
                            ? "bg-[#E53935]"
                            : t.progress >= 0
                              ? "bg-[#FFBB82]"
                              : "bg-[#EAEAEA]"
                        }`}
                      />
                    ))}
                    <span className="text-[12px] text-[#626262] ml-1">
                      {seat1.tokens.filter((t) => t.progress === 57).length}/4
                    </span>
                  </div>
                </div>
              </div>

              <button
                type="button"
                disabled={
                  !canActNow ||
                  activeRoom.state.currentTurnSeat !== 1 ||
                  activeRoom.state.awaitingMove ||
                  busy
                }
                onClick={() => void handleRoll()}
                aria-label={isBn ? "প্রতিপক্ষের ছক্কা" : "Player 2 dice"}
                className="shrink-0 disabled:opacity-90 cursor-pointer disabled:cursor-default focus-visible:outline-2 focus-visible:outline-[#FF5900] rounded-2xl"
              >
                <GlossyDice3D
                  value={activeRoom.state.currentTurnSeat === 1 ? displayDice : null}
                  rolling={rollingDice && activeRoom.state.currentTurnSeat === 1}
                  active={
                    activeRoom.state.currentTurnSeat === 1 &&
                    activeRoom.state.winnerSeat === null
                  }
                  accentColor="#E53935"
                />
              </button>
            </div>
          </div>

          {/* LUDO KING STYLE 15x15 CLASSIC 4-COLOR BOARD */}
          <div className="relative rounded-[28px] p-2.5 sm:p-3 bg-gradient-to-br from-[#FF9B54] via-[#FF7A2F] to-[#FF5900] shadow-[0_16px_40px_rgba(255,89,0,0.22)]">
            <div className="rounded-[20px] overflow-hidden bg-white p-1 shadow-inner">
              <svg
                viewBox="0 0 15 15"
                className="w-full h-auto block rounded-[16px] select-none"
                role="img"
                aria-label={isBn ? "লুডু খেলার বোর্ড" : "Ludo game board"}
              >
                <rect x="0" y="0" width="15" height="15" fill="#FFFFFF" />

                {/* 4 Classic Ludo King Corner Bases */}
                {/* Top-Left: Yellow */}
                <rect x="0" y="0" width="6" height="6" fill="#F4B400" />
                <rect x="0.75" y="0.75" width="4.5" height="4.5" rx="0.65" fill="#FFFFFF" />
                {[[1.8, 1.8], [4.2, 1.8], [1.8, 4.2], [4.2, 4.2]].map(([x, y], i) => (
                  <circle key={`yl-${i}`} cx={x} cy={y} r="0.62" fill="#FFF3CC" stroke="#F4B400" strokeWidth="0.08" />
                ))}

                {/* Top-Right: Crimson Red (Seat 1) */}
                <rect x="9" y="0" width="6" height="6" fill="#E53935" />
                <rect x="9.75" y="0.75" width="4.5" height="4.5" rx="0.65" fill="#FFFFFF" />
                {SEAT1_YARD_SLOTS.map(([x, y], i) => (
                  <circle key={`rd-${i}`} cx={x} cy={y} r="0.62" fill="#FDE7E7" stroke="#E53935" strokeWidth="0.08" />
                ))}

                {/* Bottom-Left: Emerald Green (Seat 0 — You) */}
                <rect x="0" y="9" width="6" height="6" fill="#22A055" />
                <rect x="0.75" y="9.75" width="4.5" height="4.5" rx="0.65" fill="#FFFFFF" />
                {SEAT0_YARD_SLOTS.map(([x, y], i) => (
                  <circle key={`gn-${i}`} cx={x} cy={y} r="0.62" fill="#E4F7EC" stroke="#22A055" strokeWidth="0.08" />
                ))}

                {/* Bottom-Right: Royal Blue */}
                <rect x="9" y="9" width="6" height="6" fill="#1E88E5" />
                <rect x="9.75" y="9.75" width="4.5" height="4.5" rx="0.65" fill="#FFFFFF" />
                {[[10.8, 10.8], [13.2, 10.8], [10.8, 13.2], [13.2, 13.2]].map(([x, y], i) => (
                  <circle key={`bl-${i}`} cx={x} cy={y} r="0.62" fill="#E3F2FD" stroke="#1E88E5" strokeWidth="0.08" />
                ))}

                {/* Outer 52 Track Tiles */}
                {OUTER_TRACK.map(([c, r], idx) => {
                  const isStart0 = idx === 0;
                  const isStart1 = idx === 26;
                  const isSafe = SAFE_INDICES.has(idx);
                  const fill = isStart0
                    ? "#22A055"
                    : isStart1
                      ? "#E53935"
                      : idx === 13
                        ? "#F4B400"
                        : idx === 39
                          ? "#1E88E5"
                          : isSafe
                            ? "#FFF3E8"
                            : "#FFFFFF";
                  return (
                    <g key={idx}>
                      <rect
                        x={c}
                        y={r}
                        width="1"
                        height="1"
                        fill={fill}
                        stroke="#DDD5CE"
                        strokeWidth="0.055"
                      />
                      {isSafe && (
                        <text
                          x={c + 0.5}
                          y={r + 0.72}
                          textAnchor="middle"
                          fontSize="0.58"
                          fill={
                            isStart0 || isStart1 || idx === 13 || idx === 39
                              ? "#FFFFFF"
                              : "#FF5900"
                          }
                        >
                          ★
                        </text>
                      )}
                    </g>
                  );
                })}

                {/* Colored Home Lanes (Green Bottom -> Up, Red Top -> Down, Yellow Left -> Right, Blue Right -> Left) */}
                {SEAT0_HOME_LANE.map(([c, r], i) => (
                  <rect
                    key={`h0-${i}`}
                    x={c}
                    y={r}
                    width="1"
                    height="1"
                    fill="#34B86A"
                    stroke="#FFFFFF"
                    strokeWidth="0.06"
                  />
                ))}
                {SEAT1_HOME_LANE.map(([c, r], i) => (
                  <rect
                    key={`h1-${i}`}
                    x={c}
                    y={r}
                    width="1"
                    height="1"
                    fill="#EC534F"
                    stroke="#FFFFFF"
                    strokeWidth="0.06"
                  />
                ))}
                {[1, 2, 3, 4, 5].map((c) => (
                  <rect
                    key={`hy-${c}`}
                    x={c}
                    y={7}
                    width="1"
                    height="1"
                    fill="#F8C537"
                    stroke="#FFFFFF"
                    strokeWidth="0.06"
                  />
                ))}
                {[9, 10, 11, 12, 13].map((c) => (
                  <rect
                    key={`hb-${c}`}
                    x={c}
                    y={7}
                    width="1"
                    height="1"
                    fill="#3B9AEF"
                    stroke="#FFFFFF"
                    strokeWidth="0.06"
                  />
                ))}

                {/* Center Victory Crown Square */}
                <polygon points="6,9 9,9 7.5,7.5" fill="#22A055" stroke="#FFFFFF" strokeWidth="0.07" />
                <polygon points="6,6 9,6 7.5,7.5" fill="#E53935" stroke="#FFFFFF" strokeWidth="0.07" />
                <polygon points="6,6 6,9 7.5,7.5" fill="#F4B400" stroke="#FFFFFF" strokeWidth="0.07" />
                <polygon points="9,6 9,9 7.5,7.5" fill="#1E88E5" stroke="#FFFFFF" strokeWidth="0.07" />
                <circle cx="7.5" cy="7.5" r="0.62" fill="#FFFFFF" stroke="#FF5900" strokeWidth="0.08" />
                <text x="7.5" y="7.74" textAnchor="middle" fontSize="0.72" fill="#FF5900">
                  ★
                </text>

                {/* Hover/Focus Landing Destination Preview Highlight */}
                {previewTarget && (
                  <circle
                    cx={previewTarget[0]}
                    cy={previewTarget[1]}
                    r="0.45"
                    fill="rgba(255, 89, 0, 0.25)"
                    stroke="#FF5900"
                    strokeWidth="0.12"
                    strokeDasharray="0.18 0.12"
                  />
                )}

                {/* 3D Glossy Ludo Pawn Pins */}
                {positionedTokens.map((pt) => {
                  const isSelectable =
                    canActNow &&
                    activeRoom.state.currentTurnSeat === pt.seat &&
                    legalTokenIds.includes(pt.tokenId);
                  return (
                    <LudoPawnSvg
                      key={`pawn-${pt.seat}-${pt.tokenId}`}
                      cx={pt.cx}
                      cy={pt.cy}
                      fill={pt.seat === 0 ? "#22A055" : "#E53935"}
                      darkFill={pt.seat === 0 ? "#167A3E" : "#B7221F"}
                      label={pt.tokenId + 1}
                      selectable={isSelectable}
                      onClick={() => isSelectable && void handleMove(pt.tokenId)}
                      onHover={(h) => setHoveredTokenId(h ? pt.tokenId : null)}
                    />
                  );
                })}
              </svg>
            </div>

            {/* Winner Celebration Overlay */}
            {activeRoom.state.winnerSeat !== null && (
              <div className="absolute inset-3 rounded-[20px] bg-white/94 backdrop-blur-xs flex flex-col items-center justify-center p-6 text-center space-y-3">
                <div className="w-16 h-16 rounded-full bg-[#FFF1E6] flex items-center justify-center text-[#FF5900]">
                  <Crown className="w-9 h-9" />
                </div>
                <h3 className={`${styles.headingSerif} text-[28px] font-bold text-[#191919]`}>
                  {activeRoom.state.seats[activeRoom.state.winnerSeat].name}{" "}
                  {isBn ? "জিতেছেন!" : "Wins!"}
                </h3>
                <p className="text-[16px] text-[#626262]">
                  {isBn
                    ? activeRoom.state.lastEventBn
                    : activeRoom.state.lastEventEn}
                </p>
                <button
                  type="button"
                  onClick={() => void startMode(activeRoom.mode)}
                  className={`${styles.terracottaBtn} min-h-[52px] px-7 rounded-2xl text-[17px] font-bold cursor-pointer`}
                >
                  {isBn ? "আরেকবার খেলুন" : "Play Again"}
                </button>
              </div>
            )}
          </div>

          {/* BOTTOM PLAYER TRAY — Seat 0 (Emerald Green — You / Host) + Interactive Roll CTA */}
          <div className="relative">
            {cheerBubble && (
              <div className="absolute -top-11 left-4 z-10 px-4 py-1.5 rounded-full bg-[#FF5900] text-white font-bold text-[15px] shadow-md flex items-center gap-1.5">
                <Sparkles className="w-4 h-4" />
                <span>{cheerBubble}</span>
              </div>
            )}

            <div
              className={`rounded-[22px] p-3.5 sm:p-4 border-2 flex flex-wrap items-center justify-between gap-3 transition-all ${
                activeRoom.state.currentTurnSeat === 0 &&
                activeRoom.state.winnerSeat === null
                  ? "bg-white border-[#FF5900] shadow-[0_10px_28px_rgba(255,89,0,0.18)]"
                  : "bg-white border-[#EAEAEA]"
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-12 h-12 rounded-2xl bg-[#22A055] text-white font-extrabold text-[18px] flex items-center justify-center shrink-0 shadow-xs">
                  {seat0.name.slice(0, 1).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <p className="font-bold text-[17px] text-[#191919] truncate">
                    {seat0.name}
                  </p>
                  <p
                    aria-live="polite"
                    className="text-[14px] font-medium text-[#626262] line-clamp-2"
                  >
                    {isBn
                      ? activeRoom.state.lastEventBn
                      : activeRoom.state.lastEventEn}
                  </p>
                </div>
              </div>

              {/* Primary Ludo King Roll Dice Action */}
              {activeRoom.status === "waiting" && activeRoom.hostId !== viewerId ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void onJoinLudo(activeRoom.id)}
                  className={`${styles.terracottaBtn} min-h-[54px] px-6 rounded-2xl text-[17px] font-bold cursor-pointer`}
                >
                  {isBn ? "খেলায় যোগ দিন" : "Join Match"}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!canActNow || activeRoom.state.awaitingMove || busy}
                  onClick={() => void handleRoll()}
                  className={`flex items-center gap-3 rounded-2xl px-4 py-2 transition-all cursor-pointer disabled:cursor-default ${
                    canActNow && !activeRoom.state.awaitingMove
                      ? "bg-gradient-to-r from-[#FF8A42] to-[#FF5900] text-white shadow-[0_10px_24px_rgba(255,89,0,0.3)] hover:scale-[1.02]"
                      : "bg-[#F7F5F2] text-[#626262]"
                  }`}
                >
                  <GlossyDice3D
                    value={displayDice}
                    rolling={rollingDice}
                    active={canActNow && !activeRoom.state.awaitingMove}
                    accentColor="#FF5900"
                  />
                  <div className="text-left pr-1">
                    <span className="block text-[18px] font-extrabold leading-tight">
                      {rollingDice
                        ? isBn
                          ? "ঘুরছে..."
                          : "Rolling..."
                        : canActNow
                          ? activeRoom.state.awaitingMove
                            ? isBn
                              ? "গুটি ট্যাপ করুন"
                              : "Tap Pawn"
                            : isBn
                              ? "ছক্কা চালুন"
                              : "Roll Dice"
                          : isBn
                            ? "অপেক্ষা করুন"
                            : "Wait Turn"}
                    </span>
                    <span className="block text-[12px] opacity-90">
                      {canActNow && !activeRoom.state.awaitingMove
                        ? isBn
                          ? "ট্যাপ করে চাল দিন"
                          : "Tap to roll"
                        : currentSeat?.name}
                    </span>
                  </div>
                </button>
              )}
            </div>
          </div>

          {/* Direct Large Piece Selector Buttons when 2+ Legal Moves Exist */}
          {canActNow &&
            activeRoom.state.awaitingMove &&
            legalTokenIds.length > 1 && (
              <div className="rounded-[20px] bg-[#FFF7F0] border-2 border-[#FFBB82] p-3.5 space-y-2.5">
                <p className="text-[15px] font-bold text-[#191919]">
                  {isBn
                    ? "বোর্ডে জ্বলজ্বল করা গুটিতে ট্যাপ করুন অথবা নিচে থেকে বাছুন:"
                    : "Tap any glowing pawn on the board, or pick below:"}
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {legalTokenIds.map((tid) => {
                    const tok = currentSeat?.tokens.find((t) => t.id === tid);
                    return (
                      <button
                        key={tid}
                        type="button"
                        disabled={busy}
                        onMouseEnter={() => setHoveredTokenId(tid)}
                        onMouseLeave={() => setHoveredTokenId(null)}
                        onClick={() => void handleMove(tid)}
                        className={`${styles.terracottaBtn} min-h-[48px] px-3 rounded-xl text-[15px] font-bold cursor-pointer`}
                      >
                        {isBn ? `গুটি ${tid + 1}` : `Pawn ${tid + 1}`} ·{" "}
                        <span className="text-[12px] opacity-90">
                          {tok?.progress === -1
                            ? isBn
                              ? "বের করুন"
                              : "Start"
                            : `#${tok?.progress}`}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

          {/* Warm Family Cheer Chips (Ludo King playful reactions) */}
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            {(isBn ? CHEERS_BN : CHEERS_EN).map((phrase) => (
              <button
                key={phrase}
                type="button"
                onClick={() => triggerCheer(phrase)}
                className="min-h-[38px] px-3.5 rounded-full bg-white border border-[#EAEAEA] hover:border-[#FF8A42] text-[14px] font-semibold text-[#191919] cursor-pointer transition-colors"
              >
                {phrase}
              </button>
            ))}
          </div>
        </div>
      ) : (
        /* Inviting Ludo King Quick-Play Start Card */
        <div className="max-w-[520px] mx-auto rounded-[28px] bg-white border border-[#F0DFD0] p-7 text-center space-y-5 shadow-[0_12px_32px_rgba(255,89,0,0.08)]">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-gradient-to-br from-[#FF8A42] to-[#FF5900] text-white flex items-center justify-center shadow-md">
            <Dices className="w-9 h-9" />
          </div>
          <div>
            <h3 className={`${styles.headingSerif} text-[26px] font-bold text-[#191919]`}>
              {isBn ? "নতুন লুডু খেলা শুরু করুন" : "Start a Ludo Match"}
            </h3>
            <p className="text-[16px] text-[#626262] mt-1">
              {isBn
                ? "এক ট্যাপেই ছক্কা চালুন — কম্পিউটার, পাশাপাশি, অথবা দূরের পরিবারের সাথে খেলুন।"
                : "Tap once to start rolling — play vs Computer, Pass & Play, or live with family."}
            </p>
          </div>
          <div className="flex flex-col sm:flex-row justify-center gap-2.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => void startMode("computer")}
              className={`${styles.terracottaBtn} min-h-[54px] px-6 rounded-2xl text-[17px] font-bold cursor-pointer`}
            >
              {isBn ? "কম্পিউটারের সাথে খেলুন" : "Play vs Computer"}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void startMode("local")}
              className="min-h-[54px] px-6 rounded-2xl bg-[#FFF6EE] border border-[#F2DEC9] text-[#191919] text-[17px] font-bold cursor-pointer"
            >
              {isBn ? "পাশাপাশি ২ জন" : "Pass & Play"}
            </button>
          </div>
        </div>
      )}
    </div>
  );

  if (embedded) {
    return boardContent;
  }

  return (
    <GameLayout
      titleBn="পরিবারের লুডু"
      titleEn="Family Ludo"
      subtitleBn="দূর থেকেই সন্তান ও নাতি-নাতনির সাথে চিরচেনা লুডু খেলা"
      subtitleEn="Classic 4-color Ludo with animated dice, board taps & family multiplayer"
      tutorialBn="নিজের ঘরের ছক্কায় ট্যাপ করে চাল দিন। ৬ উঠলে ঘর থেকে গুটি বের হবে ও আরেকবার চাল পাবেন। একটাই চাল থাকলে গুটি নিজে থেকেই এগিয়ে যাবে, আর একাধিক গুটি হলে বোর্ডে জ্বলজ্বল করা গুটিতে ট্যাপ করুন।"
      tutorialEn="Tap your dice tray to roll. Rolling a 6 unlocks a pawn and grants a bonus roll. Single legal moves play automatically; when multiple pawns can move, tap any glowing pawn right on the board!"
      lang={lang}
      onRestart={() => void startMode("computer")}
      onExit={onExit ?? (() => {})}
    >
      {boardContent}
    </GameLayout>
  );
}
