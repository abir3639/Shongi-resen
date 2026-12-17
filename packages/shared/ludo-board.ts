/**
 * Pure, platform-neutral 15x15 Ludo board geometry and legal-move helpers.
 * Mirrors `src/lib/server/ludo-engine.ts` and `src/features/adda/games/FamilyLudoGame.tsx`
 * exactly so web and native mobile share identical tile positions, safe squares,
 * stacking offsets, and win rules.
 */

export type LudoMode = "family" | "local" | "computer";

export interface LudoTokenState {
  id: number; // 0..3
  /** -1 = home yard, 0..50 = outer track step relative to seat start, 51..56 = home lane, 57 = finished */
  progress: number;
}

export interface LudoSeatState {
  seat: 0 | 1;
  userId: string | null;
  name: string;
  isComputer: boolean;
  color: "forest" | "terracotta";
  tokens: LudoTokenState[];
}

export interface LudoGameState {
  seats: [LudoSeatState, LudoSeatState];
  currentTurnSeat: 0 | 1;
  diceValue: number | null;
  awaitingMove: boolean;
  consecutiveSixes: number;
  winnerSeat: 0 | 1 | null;
  turnNumber: number;
  lastEventEn: string;
  lastEventBn: string;
}

export interface LudoRoomRecord {
  id: string;
  poolId: string | null;
  hostId: string;
  hostName: string;
  guestId: string | null;
  guestName: string | null;
  mode: LudoMode;
  status: "waiting" | "active" | "completed";
  inviteCode: string;
  state: LudoGameState;
  updatedAtUtc: string;
}

export const LUDO_BOARD_CELLS = 15;
export const LUDO_TRACK_LENGTH = 52;
export const LUDO_OUTER_MAX_PROGRESS = 50;
export const LUDO_HOME_LANE_START = 51;
export const LUDO_FINISHED_PROGRESS = 57;

/** Classic 15x15 Ludo outer 52-tile clockwise path (col, row) */
export const LUDO_OUTER_TRACK: readonly [number, number][] = [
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

/** 8 safe/star global outer track indices matching `ludo-engine.ts` */
export const LUDO_SAFE_INDICES: readonly number[] = [
  0, 8, 13, 21, 26, 34, 39, 47,
];

export const LUDO_SEAT0_HOME_LANE: readonly [number, number][] = [
  [7, 13], [7, 12], [7, 11], [7, 10], [7, 9], [7, 8],
];

export const LUDO_SEAT1_HOME_LANE: readonly [number, number][] = [
  [7, 1], [7, 2], [7, 3], [7, 4], [7, 5], [7, 6],
];

export const LUDO_SEAT0_YARD_SLOTS: readonly [number, number][] = [
  [1.8, 10.8], [4.2, 10.8], [1.8, 13.2], [4.2, 13.2],
];

export const LUDO_SEAT1_YARD_SLOTS: readonly [number, number][] = [
  [10.8, 1.8], [13.2, 1.8], [10.8, 4.2], [13.2, 4.2],
];

export const LUDO_DECORATIVE_YARD_TL: readonly [number, number][] = [
  [1.8, 1.8], [4.2, 1.8], [1.8, 4.2], [4.2, 4.2],
];

export const LUDO_DECORATIVE_YARD_BR: readonly [number, number][] = [
  [10.8, 10.8], [13.2, 10.8], [10.8, 13.2], [13.2, 13.2],
];

export function toLudoGlobalTile(
  seat: 0 | 1,
  progress: number
): number | null {
  if (progress < 0 || progress > LUDO_OUTER_MAX_PROGRESS) return null;
  const offset = seat === 0 ? 0 : 26;
  return (offset + progress) % LUDO_TRACK_LENGTH;
}

export function getLegalLudoTokenIds(
  state: LudoGameState,
  seat: 0 | 1,
  dice: number
): number[] {
  const seatState = state.seats[seat];
  if (!seatState) return [];
  const legal: number[] = [];
  for (const token of seatState.tokens) {
    if (token.progress === -1) {
      if (dice === 6) legal.push(token.id);
    } else if (
      token.progress >= 0 &&
      token.progress < LUDO_FINISHED_PROGRESS &&
      token.progress + dice <= LUDO_FINISHED_PROGRESS
    ) {
      legal.push(token.id);
    }
  }
  return legal;
}

export function getLudoTokenBoardCoords(
  seat: 0 | 1,
  tokenId: number,
  progress: number,
  stackIndex = 0,
  stackTotal = 1
): { cx: number; cy: number } {
  if (progress === -1) {
    const slot =
      seat === 0
        ? LUDO_SEAT0_YARD_SLOTS[tokenId] ?? LUDO_SEAT0_YARD_SLOTS[0]
        : LUDO_SEAT1_YARD_SLOTS[tokenId] ?? LUDO_SEAT1_YARD_SLOTS[0];
    return { cx: slot[0], cy: slot[1] };
  }

  if (progress >= LUDO_FINISHED_PROGRESS) {
    return seat === 0
      ? { cx: 6.72 + tokenId * 0.52, cy: 8.22 }
      : { cx: 6.72 + tokenId * 0.52, cy: 6.78 };
  }

  let baseX: number;
  let baseY: number;
  if (progress >= LUDO_HOME_LANE_START) {
    const laneIdx = Math.min(5, progress - LUDO_HOME_LANE_START);
    const [col, row] =
      seat === 0
        ? LUDO_SEAT0_HOME_LANE[laneIdx]
        : LUDO_SEAT1_HOME_LANE[laneIdx];
    baseX = col + 0.5;
    baseY = row + 0.5;
  } else {
    const g = toLudoGlobalTile(seat, progress) ?? 0;
    const [col, row] = LUDO_OUTER_TRACK[g];
    baseX = col + 0.5;
    baseY = row + 0.5;
  }

  if (stackTotal <= 1) {
    return { cx: baseX, cy: baseY };
  }

  const spread = 0.22;
  const offsets: [number, number][] = [
    [-spread, -spread],
    [spread, spread],
    [spread, -spread],
    [-spread, spread],
  ];
  const [dx, dy] = offsets[stackIndex % offsets.length];
  return { cx: baseX + dx, cy: baseY + dy };
}

export function getLudoPreviewTargetCoords(
  seat: 0 | 1,
  progress: number,
  dice: number
): { cx: number; cy: number } | null {
  const nextProgress =
    progress === -1 ? (dice === 6 ? 0 : -1) : progress + dice;
  if (nextProgress < 0 || nextProgress > LUDO_FINISHED_PROGRESS) return null;
  if (nextProgress === LUDO_FINISHED_PROGRESS) return { cx: 7.5, cy: 7.5 };
  return getLudoTokenBoardCoords(seat, 0, nextProgress, 0, 1);
}
