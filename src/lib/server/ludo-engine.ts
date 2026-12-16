import type { LudoGameState, LudoSeatState } from "@/lib/domain/adda-types";

// Shared 52-tile circular outer path; Seat 0 starts at global 0, Seat 1 starts at global 26.
const SAFE_GLOBAL_TILES = new Set([0, 8, 13, 21, 26, 34, 39, 47]);
const FINISHED_PROGRESS = 57; // 0..50 outer (51 tiles), 51..56 home lane (6 tiles), 57 finished!

export function createInitialLudoState(input: {
  hostId: string;
  hostName: string;
  guestId: string | null;
  guestName: string;
  isComputerGuest: boolean;
}): LudoGameState {
  const seat0: LudoSeatState = {
    seat: 0,
    userId: input.hostId,
    name: input.hostName,
    isComputer: false,
    color: "forest",
    tokens: [
      { id: 0, progress: -1 },
      { id: 1, progress: -1 },
      { id: 2, progress: -1 },
      { id: 3, progress: -1 },
    ],
  };
  const seat1: LudoSeatState = {
    seat: 1,
    userId: input.guestId,
    name: input.guestName,
    isComputer: input.isComputerGuest,
    color: "terracotta",
    tokens: [
      { id: 0, progress: -1 },
      { id: 1, progress: -1 },
      { id: 2, progress: -1 },
      { id: 3, progress: -1 },
    ],
  };
  return {
    seats: [seat0, seat1],
    currentTurnSeat: 0,
    diceValue: null,
    awaitingMove: false,
    consecutiveSixes: 0,
    winnerSeat: null,
    turnNumber: 1,
    lastEventEn: `${input.hostName}'s turn — roll the dice.`,
    lastEventBn: `${input.hostName}-এর পালা — ছক্কা চালুন।`,
  };
}

export function toGlobalTile(seat: 0 | 1, progress: number): number | null {
  if (progress < 0 || progress > 50) return null;
  const offset = seat === 0 ? 0 : 26;
  return (offset + progress) % 52;
}

export function getLegalTokenIds(
  seatState: LudoSeatState,
  dice: number
): number[] {
  const legal: number[] = [];
  for (const tok of seatState.tokens) {
    if (tok.progress === FINISHED_PROGRESS) continue;
    if (tok.progress === -1) {
      if (dice === 6) legal.push(tok.id);
    } else if (tok.progress + dice <= FINISHED_PROGRESS) {
      legal.push(tok.id);
    }
  }
  return legal;
}

export function applyLudoRoll(
  state: LudoGameState,
  forcedDice?: number
): LudoGameState {
  if (state.winnerSeat !== null || state.awaitingMove) {
    return state;
  }

  const dice =
    typeof forcedDice === "number" && forcedDice >= 1 && forcedDice <= 6
      ? Math.floor(forcedDice)
      : Math.floor(Math.random() * 6) + 1;

  const activeSeat = state.seats[state.currentTurnSeat];
  const nextSixes = dice === 6 ? state.consecutiveSixes + 1 : 0;

  // Classic 3 consecutive sixes forfeit turn gently
  if (nextSixes >= 3) {
    const nextTurn: 0 | 1 = state.currentTurnSeat === 0 ? 1 : 0;
    const nextPlayer = state.seats[nextTurn];
    return {
      ...state,
      diceValue: dice,
      awaitingMove: false,
      consecutiveSixes: 0,
      currentTurnSeat: nextTurn,
      turnNumber: state.turnNumber + 1,
      lastEventEn: `${activeSeat.name} rolled three 6s — turn passes to ${nextPlayer.name}.`,
      lastEventBn: `${activeSeat.name} পরপর তিনবার ৬ পেয়েছেন — এখন ${nextPlayer.name}-এর পালা।`,
    };
  }

  const legal = getLegalTokenIds(activeSeat, dice);
  if (legal.length === 0) {
    const nextTurn: 0 | 1 = state.currentTurnSeat === 0 ? 1 : 0;
    const nextPlayer = state.seats[nextTurn];
    return {
      ...state,
      diceValue: dice,
      awaitingMove: false,
      consecutiveSixes: 0,
      currentTurnSeat: nextTurn,
      turnNumber: state.turnNumber + 1,
      lastEventEn: `${activeSeat.name} rolled ${dice} (no available move) — ${nextPlayer.name}'s turn.`,
      lastEventBn: `${activeSeat.name} ${dice} পেয়েছেন (এখন চাল নেই) — এখন ${nextPlayer.name}-এর পালা।`,
    };
  }

  return {
    ...state,
    diceValue: dice,
    awaitingMove: true,
    consecutiveSixes: nextSixes,
    lastEventEn: `${activeSeat.name} rolled ${dice} — choose a piece to move.`,
    lastEventBn: `${activeSeat.name} ${dice} পেয়েছেন — একটি গুটি বেছে নিন।`,
  };
}

export function applyLudoMove(
  state: LudoGameState,
  tokenId: number
): { nextState: LudoGameState; error?: string } {
  if (state.winnerSeat !== null) {
    return { nextState: state, error: "Game is already finished." };
  }
  if (!state.awaitingMove || state.diceValue === null) {
    return { nextState: state, error: "Roll the dice before moving a piece." };
  }

  const seatIdx = state.currentTurnSeat;
  const oppIdx: 0 | 1 = seatIdx === 0 ? 1 : 0;
  const activeSeat = state.seats[seatIdx];
  const oppSeat = state.seats[oppIdx];
  const dice = state.diceValue;

  const legal = getLegalTokenIds(activeSeat, dice);
  if (!legal.includes(tokenId)) {
    return { nextState: state, error: "That piece cannot move with this roll." };
  }

  const nextActiveTokens = activeSeat.tokens.map((t) => {
    if (t.id !== tokenId) return { ...t };
    if (t.progress === -1) return { ...t, progress: 0 };
    return { ...t, progress: t.progress + dice };
  });

  const movedToken = nextActiveTokens.find((t) => t.id === tokenId)!;
  const landedGlobal = toGlobalTile(seatIdx, movedToken.progress);

  let captured = false;
  const nextOppTokens = oppSeat.tokens.map((ot) => {
    if (
      landedGlobal !== null &&
      !SAFE_GLOBAL_TILES.has(landedGlobal) &&
      toGlobalTile(oppIdx, ot.progress) === landedGlobal
    ) {
      captured = true;
      return { ...ot, progress: -1 };
    }
    return { ...ot };
  });

  const nextSeats: [LudoSeatState, LudoSeatState] =
    seatIdx === 0
      ? [
          { ...activeSeat, tokens: nextActiveTokens },
          { ...oppSeat, tokens: nextOppTokens },
        ]
      : [
          { ...oppSeat, tokens: nextOppTokens },
          { ...activeSeat, tokens: nextActiveTokens },
        ];

  const reachedHome = movedToken.progress === FINISHED_PROGRESS;
  const allFinished = nextActiveTokens.every(
    (t) => t.progress === FINISHED_PROGRESS
  );

  if (allFinished) {
    return {
      nextState: {
        ...state,
        seats: nextSeats,
        awaitingMove: false,
        winnerSeat: seatIdx,
        turnNumber: state.turnNumber + 1,
        lastEventEn: `${activeSeat.name} brought all pieces home — wonderful game!`,
        lastEventBn: `${activeSeat.name} সব গুটি ঘরে তুলেছেন — দারুণ খেলা হয়েছে!`,
      },
    };
  }

  const bonusTurn = dice === 6 || captured || reachedHome;
  const nextTurnSeat: 0 | 1 = bonusTurn ? seatIdx : oppIdx;
  const nextPlayer = nextSeats[nextTurnSeat];

  const eventEn = captured
    ? `${activeSeat.name} moved and gets a bonus roll!`
    : reachedHome
      ? `${activeSeat.name} brought a piece home! Bonus roll.`
      : bonusTurn
        ? `${activeSeat.name} moved on a 6 — roll again!`
        : `${activeSeat.name} moved — now ${nextPlayer.name}'s turn.`;

  const eventBn = captured
    ? `${activeSeat.name} দারুণ চাল দিয়েছেন — আরেকবার চালুন!`
    : reachedHome
      ? `${activeSeat.name}-এর একটি গুটি ঘরে উঠেছে! আরেকবার চালুন।`
      : bonusTurn
        ? `${activeSeat.name} ৬-এ গুটি চাললেন — আরেকবার চালুন!`
        : `${activeSeat.name} গুটি চাললেন — এখন ${nextPlayer.name}-এর পালা।`;

  return {
    nextState: {
      ...state,
      seats: nextSeats,
      currentTurnSeat: nextTurnSeat,
      awaitingMove: false,
      consecutiveSixes: bonusTurn ? state.consecutiveSixes : 0,
      turnNumber: state.turnNumber + 1,
      lastEventEn: eventEn,
      lastEventBn: eventBn,
    },
  };
}

/** Plays out computer seat turns deterministically (preferring captures, home finish, unlock, or furthest piece). */
export function runComputerTurnsIfNeeded(state: LudoGameState): LudoGameState {
  let current = state;
  let guard = 0;
  while (
    current.winnerSeat === null &&
    current.seats[current.currentTurnSeat].isComputer &&
    guard < 8
  ) {
    guard += 1;
    const rolled = applyLudoRoll(current);
    if (!rolled.awaitingMove || rolled.diceValue === null) {
      current = rolled;
      continue;
    }
    const aiSeat = rolled.seats[rolled.currentTurnSeat];
    const legal = getLegalTokenIds(aiSeat, rolled.diceValue);
    if (legal.length === 0) {
      current = rolled;
      break;
    }

    // Gentle friendly heuristic: finish home -> unlock -> advance furthest piece
    let chosen = legal[0];
    let bestScore = -1;
    for (const id of legal) {
      const tok = aiSeat.tokens.find((t) => t.id === id)!;
      let score = tok.progress >= 0 ? tok.progress + 10 : 35;
      if (tok.progress + rolled.diceValue === FINISHED_PROGRESS) score += 100;
      if (score > bestScore) {
        bestScore = score;
        chosen = id;
      }
    }
    current = applyLudoMove(rolled, chosen).nextState;
  }
  return current;
}
