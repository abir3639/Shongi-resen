"use client";

import React, { useMemo, useState } from "react";
import { Copy, Dices, Users, Check } from "lucide-react";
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
  [1.7, 10.7], [4.3, 10.7], [1.7, 13.3], [4.3, 13.3],
];
const SEAT1_YARD_SLOTS: [number, number][] = [
  [10.7, 1.7], [13.3, 1.7], [10.7, 4.3], [13.3, 4.3],
];

function getTokenBoardCoords(
  seat: 0 | 1,
  tokenId: number,
  progress: number
): [number, number] {
  if (progress === -1) {
    return seat === 0 ? SEAT0_YARD_SLOTS[tokenId] : SEAT1_YARD_SLOTS[tokenId];
  }
  if (progress === 57) {
    return seat === 0
      ? [6.5 + tokenId * 0.32, 7.6]
      : [6.5 + tokenId * 0.32, 6.4];
  }
  if (progress >= 51) {
    const laneIdx = Math.min(5, progress - 51);
    const [c, r] = seat === 0 ? SEAT0_HOME_LANE[laneIdx] : SEAT1_HOME_LANE[laneIdx];
    return [c + 0.5, r + 0.5];
  }
  const g = toGlobalTile(seat, progress) ?? 0;
  const [c, r] = OUTER_TRACK[g];
  // Slight offset by seat so two tokens on a safe tile remain both visible
  const offset = seat === 0 ? -0.14 : 0.14;
  return [c + 0.5 + offset, r + 0.5 + offset];
}

function DiceFaceSvg({ value }: { value: number | null }) {
  const pips: Record<number, [number, number][]> = {
    1: [[24, 24]],
    2: [[14, 14], [34, 34]],
    3: [[14, 14], [24, 24], [34, 34]],
    4: [[14, 14], [34, 14], [14, 34], [34, 34]],
    5: [[14, 14], [34, 14], [24, 24], [14, 34], [34, 34]],
    6: [[14, 12], [34, 12], [14, 24], [34, 24], [14, 36], [34, 36]],
  };
  const dots = value ? pips[value] ?? pips[1] : [];
  return (
    <svg viewBox="0 0 48 48" className="w-12 h-12 shrink-0" aria-hidden="true">
      <rect
        x="3"
        y="3"
        width="42"
        height="42"
        rx="10"
        fill="#FFFDF7"
        stroke="#285943"
        strokeWidth="2.5"
      />
      {dots.map(([cx, cy], idx) => (
        <circle key={idx} cx={cx} cy={cy} r="3.8" fill="#C65D36" />
      ))}
      {!value && (
        <text x="24" y="30" textAnchor="middle" fontSize="18" fill="#73533E">
          ?
        </text>
      )}
    </svg>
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
  const [invitedId, setInvitedId] = useState<string>(familyMembers[0]?.id ?? "");
  const [joinCode, setJoinCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  const activeRoom = useMemo(() => {
    if (selectedRoomId) {
      const found = rooms.find((r) => r.id === selectedRoomId);
      if (found) return found;
    }
    return rooms[0] ?? null;
  }, [rooms, selectedRoomId]);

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
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not join room.");
    } finally {
      setBusy(false);
    }
  }

  async function handleRoll() {
    if (!activeRoom || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onPlayLudoAction({
        roomId: activeRoom.id,
        action: "roll",
        idempotencyKey: `roll-${activeRoom.id}-${activeRoom.state.turnNumber}`,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not roll dice.");
    } finally {
      setBusy(false);
    }
  }

  async function handleMove(tokenId: number) {
    if (!activeRoom || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onPlayLudoAction({
        roomId: activeRoom.id,
        action: "move",
        tokenId,
        idempotencyKey: `move-${activeRoom.id}-${activeRoom.state.turnNumber}-${tokenId}`,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Move not allowed.");
    } finally {
      setBusy(false);
    }
  }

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
  const legalTokenIds =
    activeRoom &&
    currentSeat &&
    activeRoom.state.awaitingMove &&
    activeRoom.state.diceValue !== null
      ? getLegalTokenIds(currentSeat, activeRoom.state.diceValue)
      : [];

  const boardContent = (
    <div className="space-y-5">
      {/* Lobby / New Game Bar */}
      <div className="rounded-[22px] bg-[#FFFDF7] border border-[#E7DCC8] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[16px] font-bold text-[#243B30]">
              {isBn ? "নতুন লুডু খেলা শুরু করুন" : "Start a Ludo Match"}
            </p>
            <p className="text-[14px] text-[#536451]">
              {isBn
                ? "কম্পিউটার, পাশাপাশি অথবা দূর থেকে পরিবারের সাথে খেলুন"
                : "Play against Computer, pass-and-play, or remotely with family"}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void startMode("computer")}
              className={`${styles.forestBtn} min-h-[48px] px-4 rounded-2xl text-[15px] font-semibold`}
            >
              {isBn ? "কম্পিউটারের সাথে" : "vs Computer"}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void startMode("local")}
              className="min-h-[48px] px-4 rounded-2xl bg-[#FFF8ED] border border-[#E7DCC8] text-[#243B30] text-[15px] font-semibold"
            >
              {isBn ? "পাশাপাশি খেলা" : "Pass & Play"}
            </button>
          </div>
        </div>

        {/* Remote Family Multiplayer Invite & Join */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 pt-2 border-t border-[#EFE5D3]">
          <div className="flex flex-wrap items-center gap-2">
            <Users className="w-5 h-5 text-[#C65D36] shrink-0" />
            {familyMembers.length > 0 ? (
              <>
                <select
                  value={invitedId}
                  onChange={(e) => setInvitedId(e.target.value)}
                  aria-label={isBn ? "পরিবারের সদস্য বাছাই" : "Choose family member"}
                  className="flex-1 min-w-[140px] min-h-[48px] rounded-xl bg-[#FFF8ED] border border-[#E7DCC8] px-3 text-[15px]"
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
                  className={`${styles.terracottaBtn} min-h-[48px] px-4 rounded-xl text-[15px] font-semibold`}
                >
                  {isBn ? "পরিবারের সাথে খেলুন" : "Invite to Ludo"}
                </button>
              </>
            ) : (
              <p className="text-[14px] text-[#536451]">
                {isBn
                  ? "পরিবার যুক্ত হলে দূর থেকে একসাথে লুডু খেলতে পারবেন।"
                  : "Connect a family member to play remote Ludo together."}
              </p>
            )}
          </div>

          <form onSubmit={handleJoinCode} className="flex items-center gap-2">
            <input
              type="text"
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              placeholder={isBn ? "রুম কোড লিখুন (যেমন A1B2C3)" : "Enter room code"}
              className="flex-1 min-h-[48px] rounded-xl bg-[#FFF8ED] border border-[#E7DCC8] px-3 text-[15px] uppercase"
            />
            <button
              type="submit"
              disabled={busy || !joinCode.trim()}
              className="min-h-[48px] px-4 rounded-xl bg-[#285943] text-[#FFF8ED] text-[15px] font-semibold disabled:opacity-50"
            >
              {isBn ? "যোগ দিন" : "Join"}
            </button>
          </form>
        </div>

        {/* Active Rooms Switcher */}
        {rooms.length > 0 && (
          <div className="flex flex-wrap gap-2 pt-2 border-t border-[#EFE5D3]">
            {rooms.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => setSelectedRoomId(r.id)}
                className={`min-h-[42px] px-3.5 rounded-full text-[14px] font-semibold border ${
                  activeRoom?.id === r.id
                    ? "bg-[#285943] text-[#FFF8ED] border-[#285943]"
                    : "bg-[#FFF8ED] text-[#243B30] border-[#E7DCC8]"
                }`}
              >
                {r.hostName} vs {r.guestName || (isBn ? "অপেক্ষায়" : "Waiting")} ·{" "}
                {r.inviteCode}
              </button>
            ))}
          </div>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-2xl bg-[#FCECE0] border border-[#E0A588] px-4 py-3 text-[15px] text-[#8E351B]"
        >
          {error}
        </div>
      )}

      {activeRoom ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Classic 15x15 Illustrated Bengali Ludo Board */}
          <div className="lg:col-span-7 flex justify-center">
            <div className="w-full max-w-[460px] rounded-[24px] p-2.5 bg-[#FFFDF7] border-2 border-[#73533E] shadow-md">
              <svg
                viewBox="0 0 15 15"
                className="w-full h-auto block rounded-[16px]"
                role="img"
                aria-label={isBn ? "লুডু খেলার বোর্ড" : "Ludo game board"}
              >
                {/* Board ivory base */}
                <rect x="0" y="0" width="15" height="15" fill="#FFF8ED" />

                {/* 4 Corner Yards */}
                <rect x="0" y="9" width="6" height="6" fill="#285943" />
                <rect x="0.7" y="9.7" width="4.6" height="4.6" rx="0.5" fill="#FFFDF7" />
                <rect x="9" y="0" width="6" height="6" fill="#C65D36" />
                <rect x="9.7" y="0.7" width="4.6" height="4.6" rx="0.5" fill="#FFFDF7" />
                <rect x="0" y="0" width="6" height="6" fill="#E9B65B" opacity="0.65" />
                <rect x="0.7" y="0.7" width="4.6" height="4.6" rx="0.5" fill="#FFFDF7" />
                <rect x="9" y="9" width="6" height="6" fill="#8FBDC2" opacity="0.65" />
                <rect x="9.7" y="9.7" width="4.6" height="4.6" rx="0.5" fill="#FFFDF7" />

                {/* Outer 52 track cells */}
                {OUTER_TRACK.map(([c, r], idx) => (
                  <g key={idx}>
                    <rect
                      x={c}
                      y={r}
                      width="1"
                      height="1"
                      fill={
                        idx === 0
                          ? "#DCE9D8"
                          : idx === 26
                            ? "#F8DED2"
                            : SAFE_INDICES.has(idx)
                              ? "#FAF0D7"
                              : "#FFFDF7"
                      }
                      stroke="#D9CCB4"
                      strokeWidth="0.06"
                    />
                    {SAFE_INDICES.has(idx) && (
                      <text
                        x={c + 0.5}
                        y={r + 0.72}
                        textAnchor="middle"
                        fontSize="0.58"
                        fill="#C65D36"
                      >
                        ★
                      </text>
                    )}
                  </g>
                ))}

                {/* Home Colored Lanes */}
                {SEAT0_HOME_LANE.map(([c, r], i) => (
                  <rect
                    key={`h0-${i}`}
                    x={c}
                    y={r}
                    width="1"
                    height="1"
                    fill="#DCE9D8"
                    stroke="#285943"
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
                    fill="#F8DED2"
                    stroke="#C65D36"
                    strokeWidth="0.06"
                  />
                ))}

                {/* Center Victory Home Star */}
                <rect x="6" y="6" width="3" height="3" fill="#FFF6E5" stroke="#73533E" strokeWidth="0.08" />
                <polygon points="6,9 9,9 7.5,7.5" fill="#285943" opacity="0.85" />
                <polygon points="6,6 9,6 7.5,7.5" fill="#C65D36" opacity="0.85" />
                <polygon points="6,6 6,9 7.5,7.5" fill="#E9B65B" opacity="0.7" />
                <polygon points="9,6 9,9 7.5,7.5" fill="#8FBDC2" opacity="0.7" />

                {/* Yard Slot Circles */}
                {SEAT0_YARD_SLOTS.map(([x, y], i) => (
                  <circle key={`y0-${i}`} cx={x} cy={y} r="0.58" fill="#DCE9D8" />
                ))}
                {SEAT1_YARD_SLOTS.map(([x, y], i) => (
                  <circle key={`y1-${i}`} cx={x} cy={y} r="0.58" fill="#F8DED2" />
                ))}

                {/* Live Tokens for Both Seats */}
                {activeRoom.state.seats.map((seat) =>
                  seat.tokens.map((tok) => {
                    const [cx, cy] = getTokenBoardCoords(
                      seat.seat,
                      tok.id,
                      tok.progress
                    );
                    const isSelectable =
                      canActNow &&
                      activeRoom.state.currentTurnSeat === seat.seat &&
                      legalTokenIds.includes(tok.id);
                    const fill =
                      seat.seat === 0 ? "#285943" : "#C65D36";
                    return (
                      <g
                        key={`tok-${seat.seat}-${tok.id}`}
                        onClick={() => isSelectable && void handleMove(tok.id)}
                        style={{ cursor: isSelectable ? "pointer" : "default" }}
                      >
                        {isSelectable && (
                          <circle
                            cx={cx}
                            cy={cy}
                            r="0.56"
                            fill="none"
                            stroke="#E9B65B"
                            strokeWidth="0.14"
                          />
                        )}
                        <circle
                          cx={cx}
                          cy={cy}
                          r="0.38"
                          fill={fill}
                          stroke="#FFFDF7"
                          strokeWidth="0.09"
                        />
                        <text
                          x={cx}
                          y={cy + 0.14}
                          textAnchor="middle"
                          fontSize="0.4"
                          fontWeight="bold"
                          fill="#FFFDF7"
                        >
                          {tok.id + 1}
                        </text>
                      </g>
                    );
                  })
                )}
              </svg>
            </div>
          </div>

          {/* Right Controls & Turn Card */}
          <div className="lg:col-span-5 space-y-4">
            {/* Room Code & Invite Info */}
            {activeRoom.mode === "family" && (
              <div className="rounded-[20px] bg-[#FFFDF7] border border-[#E7DCC8] p-4 flex items-center justify-between gap-2">
                <div>
                  <p className="text-[13px] font-semibold text-[#536451]">
                    {isBn ? "পরিবারের রুম কোড" : "Family Room Code"}
                  </p>
                  <p className="text-[22px] font-bold tracking-widest text-[#285943]">
                    {activeRoom.inviteCode}
                  </p>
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
                  className="min-h-[44px] px-4 rounded-xl bg-[#FFF8ED] border border-[#E7DCC8] text-[#243B30] text-[14px] font-semibold inline-flex items-center gap-1.5"
                >
                  {copiedCode ? <Check className="w-4 h-4 text-[#285943]" /> : <Copy className="w-4 h-4" />}
                  <span>{copiedCode ? (isBn ? "কপি হয়েছে" : "Copied") : (isBn ? "কপি করুন" : "Copy")}</span>
                </button>
              </div>
            )}

            {/* Live Status & Dice */}
            <div className="rounded-[22px] bg-[#FFFDF7] border-2 border-[#E6D5B8] p-5 space-y-4">
              <div className="flex items-center gap-4">
                <DiceFaceSvg value={activeRoom.state.diceValue} />
                <div className="min-w-0">
                  <p className="text-[14px] font-bold text-[#C65D36]">
                    {activeRoom.state.winnerSeat !== null
                      ? isBn
                        ? "খেলা সম্পন্ন!"
                        : "Match Complete!"
                      : activeRoom.status === "waiting"
                        ? isBn
                          ? "পরিবারের সদস্যের অপেক্ষায়..."
                          : "Waiting for family member to join..."
                        : isBn
                          ? `${currentSeat?.name}-এর পালা`
                          : `${currentSeat?.name}'s Turn`}
                  </p>
                  <p
                    aria-live="polite"
                    className="text-[17px] font-semibold text-[#243B30] mt-0.5"
                  >
                    {isBn
                      ? activeRoom.state.lastEventBn
                      : activeRoom.state.lastEventEn}
                  </p>
                </div>
              </div>

              {/* Roll Button */}
              {activeRoom.status === "active" &&
                activeRoom.state.winnerSeat === null && (
                  <button
                    type="button"
                    disabled={!canActNow || activeRoom.state.awaitingMove || busy}
                    onClick={() => void handleRoll()}
                    className={`${styles.terracottaBtn} w-full min-h-[58px] rounded-2xl text-[19px] font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-50`}
                  >
                    <Dices className="w-6 h-6" />
                    <span>
                      {canActNow
                        ? activeRoom.state.awaitingMove
                          ? isBn
                            ? "নিচে থেকে গুটি চালুন"
                            : "Choose a piece below"
                          : isBn
                            ? "ছক্কা চালুন"
                            : "Roll Dice"
                        : isBn
                          ? `${currentSeat?.name}-এর চালের অপেক্ষায়...`
                          : `Waiting for ${currentSeat?.name}...`}
                    </span>
                  </button>
                )}

              {/* Accessible Numbered Piece Buttons */}
              {canActNow &&
                activeRoom.state.awaitingMove &&
                legalTokenIds.length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-[#EFE5D3]">
                    <p className="text-[15px] font-semibold text-[#285943]">
                      {isBn
                        ? "কোন গুটিটি চালবেন বেছে নিন:"
                        : "Select a piece to move:"}
                    </p>
                    <div className="grid grid-cols-2 gap-2.5">
                      {legalTokenIds.map((tid) => {
                        const tok = currentSeat?.tokens.find((t) => t.id === tid);
                        const statusLabel =
                          tok?.progress === -1
                            ? isBn
                              ? "ঘর থেকে বের করুন"
                              : "Bring out"
                            : isBn
                              ? `ঘর ${tok?.progress}`
                              : `Step ${tok?.progress}`;
                        return (
                          <button
                            key={tid}
                            type="button"
                            disabled={busy}
                            onClick={() => void handleMove(tid)}
                            className={`${styles.forestBtn} min-h-[52px] px-4 rounded-xl text-[16px] font-semibold`}
                          >
                            {isBn ? `গুটি ${tid + 1}` : `Piece ${tid + 1}`} ·{" "}
                            <span className="text-[13px] opacity-90">
                              {statusLabel}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

              {/* Join button if room is waiting and viewer is not host */}
              {activeRoom.status === "waiting" &&
                activeRoom.hostId !== viewerId && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void onJoinLudo(activeRoom.id)}
                    className={`${styles.forestBtn} w-full min-h-[54px] rounded-2xl text-[18px] font-semibold`}
                  >
                    {isBn ? "এই লুডু খেলায় যোগ দিন" : "Join This Ludo Match"}
                  </button>
                )}
            </div>

            {/* Player Legend */}
            <div className="grid grid-cols-2 gap-3">
              {activeRoom.state.seats.map((s) => {
                const homeCount = s.tokens.filter((t) => t.progress === 57).length;
                return (
                  <div
                    key={s.seat}
                    className={`rounded-2xl p-3.5 border ${
                      activeRoom.state.currentTurnSeat === s.seat
                        ? "bg-[#FFFDF7] border-[#C65D36] ring-2 ring-[#E9B65B]/50"
                        : "bg-[#FFF8ED] border-[#E7DCC8]"
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className="w-4 h-4 rounded-full shrink-0"
                        style={{
                          backgroundColor:
                            s.seat === 0 ? "#285943" : "#C65D36",
                        }}
                      />
                      <span className="font-bold text-[15px] text-[#243B30] truncate">
                        {s.name}
                      </span>
                    </div>
                    <p className="text-[13px] text-[#536451] mt-1">
                      {isBn
                        ? `ঘরে উঠেছে: ${homeCount} / ৪`
                        : `Home: ${homeCount} / 4`}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        <div className="rounded-[24px] bg-[#FFFDF7] border border-[#E7DCC8] p-8 text-center space-y-2">
          <p className={`${styles.headingSerif} text-[22px] font-bold text-[#243B30]`}>
            {isBn
              ? "উপরের যেকোনো অপশনে চাপ দিয়ে লুডু শুরু করুন!"
              : "Choose any mode above to start playing Ludo!"}
          </p>
          <p className="text-[16px] text-[#536451]">
            {isBn
              ? "কম্পিউটারের সাথে, পাশাপাশি, অথবা বিদেশে থাকা সন্তানের সাথে একসাথে লুডু খেলুন।"
              : "Play against Computer, pass-and-play locally, or play live across phones with family."}
          </p>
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
      subtitleEn="Classic Bengali Ludo with Computer, local, or remote family play"
      tutorialBn="ছক্কা চালুন বোতামে চাপ দিন। ৬ উঠলে ঘর থেকে গুটি বের হবে এবং আরেকবার চাল পাবেন। সব ৪টি গুটি মাঝের ঘরে তুললে খেলা সম্পন্ন হবে। পরিবারের সদস্যকে আমন্ত্রণ জানিয়ে আলাদা ফোন থেকেও খেলতে পারবেন।"
      tutorialEn="Tap Roll Dice. Rolling a 6 brings a piece onto the board and grants a bonus roll. Bring all 4 pieces to the center home star. Invite family to play live across phones!"
      lang={lang}
      onRestart={() => void startMode("computer")}
      onExit={onExit ?? (() => {})}
    >
      {boardContent}
    </GameLayout>
  );
}
