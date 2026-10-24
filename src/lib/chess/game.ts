import { Chess, type PieceSymbol, type Square } from "chess.js";

/** Two teams share one board. After each move the other team plays, and that team rotates seats. */
export type Team = "w" | "b";

export type Seat = {
  playerId: string;
  name: string;
  lastSeen: number;
};

export type TimeControlId = "off" | "5+0" | "10+0" | "15+10";

export type TimeControl = {
  id: Exclude<TimeControlId, "off">;
  initialMs: number;
  incrementMs: number;
};

export const TIME_CONTROLS: Record<TimeControlId, TimeControl | null> = {
  off: null,
  "5+0": { id: "5+0", initialMs: 5 * 60_000, incrementMs: 0 },
  "10+0": { id: "10+0", initialMs: 10 * 60_000, incrementMs: 0 },
  "15+10": { id: "15+10", initialMs: 15 * 60_000, incrementMs: 10_000 },
};

export type MoveRecord = {
  san: string;
  from: string;
  to: string;
  name: string;
  team: Team;
};

export type GameResult = { winner: Team | "draw"; reason: string };

export type GameState = {
  v: 1;
  seq: number;
  hostId: string;
  status: "lobby" | "playing" | "over";
  fen: string;
  white: (Seat | null)[];
  black: (Seat | null)[];
  whiteCursor: number;
  blackCursor: number;
  whiteMs: number;
  blackMs: number;
  turnStartedAt: number;
  timeControl: TimeControl | null;
  history: MoveRecord[];
  drawOffer: Team | null;
  result: GameResult | null;
  createdAt: number;
};

export type Action =
  | { type: "sit"; team: Team; slot: number; name: string }
  | { type: "leave-seat" }
  | { type: "rename"; name: string }
  | { type: "start"; time: TimeControlId }
  | { type: "move"; from: string; to: string; promotion?: string }
  | { type: "resign" }
  | { type: "draw"; reply: "offer" | "accept" | "decline" }
  | { type: "rematch" };

export type ReduceResult = { ok: true; state: GameState } | { ok: false; error: string; state: GameState };

export const CPU_ID = "cpu";
export const LOCAL_ALL = "*";
export const ONLINE_MS = 12_000;
export const COVER_AFTER_MS = 45_000;

export type PublicSeat = { empty: boolean; name: string; online: boolean; you: boolean };

export type PublicState = {
  seq: number;
  status: GameState["status"];
  fen: string;
  turn: Team;
  inCheck: boolean;
  white: PublicSeat[];
  black: PublicSeat[];
  whiteMs: number;
  blackMs: number;
  turnStartedAt: number;
  serverNow: number;
  timeControl: TimeControl | null;
  history: MoveRecord[];
  drawOffer: Team | null;
  result: GameResult | null;
  youAreHost: boolean;
  yourTeam: Team | null;
  yourSlot: number | null;
  yourTurn: boolean;
  yourTurnKind: "you" | "cover" | "local" | null;
  canRematch: boolean;
  actor: { name: string; team: Team; slot: number; lastSeen: number; online: boolean } | null;
  queue: { name: string; team: Team; slot: number }[];
};

const PROMOTIONS = new Set(["q", "r", "b", "n"]);

export function cleanName(raw: string): string {
  const name = raw
    .replace(/[\u0000-\u001f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 16);
  return name || "Jogador";
}

function pad(list: Seat[]): (Seat | null)[] {
  const seats: (Seat | null)[] = [null, null, null, null];
  list.slice(0, 4).forEach((seat, index) => {
    seats[index] = seat;
  });
  return seats;
}

function num(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

export function otherTeam(team: Team): Team {
  return team === "w" ? "b" : "w";
}

export function sideToMove(fen: string): Team {
  return new Chess(fen).turn();
}

function seatsOf(state: GameState, team: Team): (Seat | null)[] {
  return team === "w" ? state.white : state.black;
}

export function locate(state: GameState, playerId: string): { team: Team; slot: number } | null {
  for (const team of ["w", "b"] as const) {
    const slot = seatsOf(state, team).findIndex((seat) => seat?.playerId === playerId);
    if (slot >= 0) return { team, slot };
  }
  return null;
}

function seatIndex(seats: (Seat | null)[], cursor: number): number {
  if (seats[cursor]) return cursor;
  for (let step = 1; step <= 4; step += 1) {
    const index = (cursor + step) % 4;
    if (seats[index]) return index;
  }
  return -1;
}

export function nextIndex(seats: (Seat | null)[], from: number): number {
  for (let step = 1; step <= 4; step += 1) {
    const index = (from + step) % 4;
    if (seats[index]) return index;
  }
  return from;
}

function firstOccupied(seats: (Seat | null)[]): number {
  const index = seats.findIndex(Boolean);
  return index === -1 ? 0 : index;
}

function countOccupied(seats: (Seat | null)[]): number {
  return seats.filter(Boolean).length;
}

function withoutPlayer(seats: (Seat | null)[], playerId: string): (Seat | null)[] {
  return seats.map((seat) => (seat?.playerId === playerId ? null : seat));
}

export function currentActor(state: GameState): { team: Team; slot: number; playerId: string; name: string } | null {
  if (state.status === "lobby") return null;
  let team: Team;
  try {
    team = sideToMove(state.fen);
  } catch {
    return null;
  }
  const seats = seatsOf(state, team);
  const cursor = team === "w" ? state.whiteCursor : state.blackCursor;
  const slot = seatIndex(seats, cursor);
  const seat = slot < 0 ? null : seats[slot];
  if (!seat || slot < 0) return null;
  return { team, slot, playerId: seat.playerId, name: seat.name };
}

export function upcoming(state: GameState, count = 8): { name: string; team: Team; slot: number }[] {
  if (state.status === "lobby") return [];
  let team: Team;
  try {
    team = sideToMove(state.fen);
  } catch {
    return [];
  }
  let whiteCursor = state.whiteCursor;
  let blackCursor = state.blackCursor;
  const queue: { name: string; team: Team; slot: number }[] = [];
  for (let step = 0; step < count; step += 1) {
    const seats = seatsOf(state, team);
    const cursor = team === "w" ? whiteCursor : blackCursor;
    const slot = seatIndex(seats, cursor);
    const seat = slot < 0 ? null : seats[slot];
    if (!seat || slot < 0) break;
    queue.push({ name: seat.name, team, slot });
    const following = nextIndex(seats, slot);
    if (team === "w") whiteCursor = following;
    else blackCursor = following;
    team = otherTeam(team);
  }
  return queue;
}

export function applyClock(state: GameState, now: number): GameState {
  if (state.status !== "playing" || !state.timeControl) return state;
  let team: Team;
  try {
    team = sideToMove(state.fen);
  } catch {
    return state;
  }
  const budget = team === "w" ? state.whiteMs : state.blackMs;
  const left = budget - Math.max(0, now - state.turnStartedAt);
  if (left > 0) return state;
  return {
    ...state,
    whiteMs: team === "w" ? 0 : state.whiteMs,
    blackMs: team === "b" ? 0 : state.blackMs,
    status: "over",
    result: { winner: otherTeam(team), reason: "Tempo esgotado" },
    drawOffer: null,
    seq: state.seq + 1,
  };
}

function blank(now: number, hostId: string, status: GameState["status"]): GameState {
  return {
    v: 1,
    seq: 1,
    hostId,
    status,
    fen: new Chess().fen(),
    white: [null, null, null, null],
    black: [null, null, null, null],
    whiteCursor: 0,
    blackCursor: 0,
    whiteMs: 0,
    blackMs: 0,
    turnStartedAt: status === "playing" ? now : 0,
    timeControl: null,
    history: [],
    drawOffer: null,
    result: null,
    createdAt: now,
  };
}

export function createLobby(hostId: string, name: string, now: number): GameState {
  const state = blank(now, hostId, "lobby");
  state.white = pad([{ playerId: hostId, name: cleanName(name), lastSeen: now }]);
  return state;
}

export function createLocalGame(opts: {
  white: string[];
  black: string[] | "cpu";
  time: TimeControlId;
  now: number;
}): GameState {
  if (opts.white.length < 1 || opts.white.length > 4) {
    throw new Error("O time branco precisa de 1 a 4 jogadores");
  }
  const state = blank(opts.now, "local-w-0", "playing");
  state.white = pad(
    opts.white.map((name, index) => ({
      playerId: `local-w-${index}`,
      name: cleanName(name),
      lastSeen: opts.now,
    })),
  );
  if (opts.black === "cpu") {
    state.black = pad([{ playerId: CPU_ID, name: "Computador", lastSeen: opts.now }]);
  } else {
    if (opts.black.length < 1 || opts.black.length > 4) {
      throw new Error("O time preto precisa de 1 a 4 jogadores");
    }
    state.black = pad(
      opts.black.map((name, index) => ({
        playerId: `local-b-${index}`,
        name: cleanName(name),
        lastSeen: opts.now,
      })),
    );
  }
  const time = TIME_CONTROLS[opts.time];
  state.timeControl = time;
  state.whiteMs = time?.initialMs ?? 0;
  state.blackMs = time?.initialMs ?? 0;
  state.whiteCursor = firstOccupied(state.white);
  state.blackCursor = firstOccupied(state.black);
  return state;
}

function fail(state: GameState, error: string): ReduceResult {
  return { ok: false, error, state };
}

function done(state: GameState, result: GameResult): GameState {
  return { ...state, status: "over", result, drawOffer: null, seq: state.seq + 1 };
}

function terminal(chess: Chess, mover: Team): GameResult | null {
  if (chess.isCheckmate()) return { winner: mover, reason: "Xeque-mate" };
  if (chess.isStalemate()) return { winner: "draw", reason: "Afogamento" };
  if (chess.isThreefoldRepetition()) return { winner: "draw", reason: "Repetição tripla" };
  if (chess.isInsufficientMaterial()) return { winner: "draw", reason: "Material insuficiente" };
  if (chess.isDrawByFiftyMoves()) return { winner: "draw", reason: "Regra dos cinquenta lances" };
  if (chess.isDraw()) return { winner: "draw", reason: "Empate" };
  return null;
}

function hostAbsent(state: GameState, now: number): boolean {
  const place = locate(state, state.hostId);
  if (!place) return true;
  const seat = seatsOf(state, place.team)[place.slot];
  if (!seat) return true;
  return now - num(seat.lastSeen) > COVER_AFTER_MS;
}

function freshGame(state: GameState, now: number): GameState {
  const time = state.timeControl;
  return {
    ...state,
    status: "playing",
    fen: new Chess().fen(),
    whiteCursor: firstOccupied(state.white),
    blackCursor: firstOccupied(state.black),
    whiteMs: time?.initialMs ?? 0,
    blackMs: time?.initialMs ?? 0,
    turnStartedAt: now,
    history: [],
    drawOffer: null,
    result: null,
    seq: state.seq + 1,
  };
}

export function reduce(state: GameState, playerId: string, action: Action, now: number): ReduceResult {
  const timed = applyClock(state, now);
  if (timed.status === "over" && state.status === "playing" && action.type !== "rematch") {
    return { ok: false, error: "Tempo esgotado", state: timed };
  }
  state = timed;

  switch (action.type) {
    case "sit": {
      if (state.status !== "lobby") return fail(state, "A partida já começou");
      if (action.slot < 0 || action.slot > 3) return fail(state, "Lugar inválido");
      let white = withoutPlayer(state.white, playerId);
      let black = withoutPlayer(state.black, playerId);
      const seats = action.team === "w" ? white : black;
      const taken = seats[action.slot];
      if (taken && taken.playerId !== playerId) return fail(state, "Lugar ocupado");
      seats[action.slot] = { playerId, name: cleanName(action.name), lastSeen: now };
      if (action.team === "w") white = seats;
      else black = seats;
      return { ok: true, state: { ...state, white, black, seq: state.seq + 1 } };
    }
    case "leave-seat": {
      if (state.status !== "lobby") return fail(state, "A partida já começou");
      if (!locate(state, playerId)) return fail(state, "Você não está sentado");
      return {
        ok: true,
        state: {
          ...state,
          white: withoutPlayer(state.white, playerId),
          black: withoutPlayer(state.black, playerId),
          seq: state.seq + 1,
        },
      };
    }
    case "rename": {
      const place = locate(state, playerId);
      if (!place) return fail(state, "Sente-se primeiro");
      const key = place.team === "w" ? "white" : "black";
      const seats = seatsOf(state, place.team).map((seat, index) =>
        index === place.slot && seat ? { ...seat, name: cleanName(action.name), lastSeen: now } : seat,
      );
      return { ok: true, state: { ...state, [key]: seats, seq: state.seq + 1 } };
    }
    case "start": {
      if (state.status !== "lobby") return fail(state, "A partida já começou");
      if (playerId !== state.hostId) return fail(state, "Só quem abriu a mesa pode começar");
      if (countOccupied(state.white) < 1 || countOccupied(state.black) < 1) {
        return fail(state, "Cada time precisa de pelo menos uma pessoa");
      }
      const time = TIME_CONTROLS[action.time];
      return {
        ok: true,
        state: freshGame({ ...state, timeControl: time }, now),
      };
    }
    case "rematch": {
      if (state.status !== "over") return fail(state, "A partida ainda não acabou");
      if (!locate(state, playerId) && playerId !== LOCAL_ALL) return fail(state, "Você não está nesta mesa");
      if (playerId !== state.hostId && playerId !== LOCAL_ALL && !hostAbsent(state, now)) {
        return fail(state, "Só o anfitrião pode recomeçar");
      }
      if (countOccupied(state.white) < 1 || countOccupied(state.black) < 1) {
        return fail(state, "Cada time precisa de pelo menos uma pessoa");
      }
      return { ok: true, state: freshGame(state, now) };
    }
    case "resign": {
      if (state.status !== "playing") return fail(state, "A partida não está em andamento");
      const place = locate(state, playerId);
      if (!place) return fail(state, "Você não está nesta mesa");
      const seat = seatsOf(state, place.team)[place.slot];
      return {
        ok: true,
        state: done(state, { winner: otherTeam(place.team), reason: `${seat?.name ?? "Alguém"} desistiu` }),
      };
    }
    case "draw": {
      if (state.status !== "playing") return fail(state, "A partida não está em andamento");
      const place = locate(state, playerId);
      if (!place) return fail(state, "Você não está nesta mesa");
      if (action.reply === "decline") {
        if (state.drawOffer !== otherTeam(place.team)) return fail(state, "Ninguém propôs empate");
        return { ok: true, state: { ...state, drawOffer: null, seq: state.seq + 1 } };
      }
      if (action.reply === "accept" || (action.reply === "offer" && state.drawOffer === otherTeam(place.team))) {
        if (state.drawOffer !== otherTeam(place.team)) return fail(state, "Não há proposta do outro time");
        return { ok: true, state: done(state, { winner: "draw", reason: "Empate combinado" }) };
      }
      if (state.drawOffer === place.team) return fail(state, "O seu time já propôs empate");
      return { ok: true, state: { ...state, drawOffer: place.team, seq: state.seq + 1 } };
    }
    case "move": {
      if (state.status !== "playing") return fail(state, "A partida não está em andamento");
      const actor = currentActor(state);
      if (!actor) return fail(state, "Não há quem jogar");
      const you = locate(state, playerId);
      const sameSeat = actor.playerId === playerId;
      const cover =
        !sameSeat &&
        you?.team === actor.team &&
        now - num(seatsOf(state, actor.team)[actor.slot]?.lastSeen) > COVER_AFTER_MS;
      if (!sameSeat && !cover) return fail(state, "Não é a sua vez");
      if (actor.playerId === CPU_ID && playerId !== CPU_ID) return fail(state, "É a vez do computador");
      const chess = new Chess(state.fen);
      const promotion = action.promotion && PROMOTIONS.has(action.promotion) ? action.promotion : undefined;
      let played;
      try {
        played = chess.move({
          from: action.from as Square,
          to: action.to as Square,
          promotion: promotion as PieceSymbol | undefined,
        });
      } catch {
        return fail(state, "Lance ilegal");
      }
      let whiteMs = state.whiteMs;
      let blackMs = state.blackMs;
      if (state.timeControl) {
        const elapsed = Math.max(0, now - state.turnStartedAt);
        if (actor.team === "w") whiteMs = whiteMs - elapsed + state.timeControl.incrementMs;
        else blackMs = blackMs - elapsed + state.timeControl.incrementMs;
      }
      const helper = you ? seatsOf(state, you.team)[you.slot] : null;
      const name =
        sameSeat || !helper ? actor.name : `${helper.name} (por ${actor.name})`;
      const whiteCursor = actor.team === "w" ? nextIndex(state.white, actor.slot) : state.whiteCursor;
      const blackCursor = actor.team === "b" ? nextIndex(state.black, actor.slot) : state.blackCursor;
      const result = terminal(chess, actor.team);
      const next: GameState = {
        ...state,
        fen: chess.fen(),
        whiteMs,
        blackMs,
        whiteCursor,
        blackCursor,
        turnStartedAt: now,
        drawOffer: null,
        history: [...state.history, { san: played.san, from: played.from, to: played.to, name, team: actor.team }].slice(-500),
        seq: state.seq + 1,
        status: result ? "over" : "playing",
        result,
      };
      return { ok: true, state: next };
    }
    default:
      return fail(state, "Ação desconhecida");
  }
}

function pubSeat(seat: Seat | null, playerId: string, now: number): PublicSeat {
  if (!seat) return { empty: true, name: "", online: false, you: false };
  const you = playerId === LOCAL_ALL ? seat.playerId !== CPU_ID : seat.playerId === playerId;
  const online = seat.playerId === CPU_ID || now - num(seat.lastSeen) < ONLINE_MS;
  return { empty: false, name: seat.name, online, you };
}

export function isCpuTurn(state: GameState): boolean {
  return state.status === "playing" && currentActor(state)?.playerId === CPU_ID;
}

export function toPublic(state: GameState, playerId: string, now: number): PublicState {
  let turn: Team = "w";
  let inCheck = false;
  try {
    const chess = new Chess(state.fen);
    turn = chess.turn();
    inCheck = chess.isCheck();
  } catch {
    turn = "w";
  }
  const actor = currentActor(state);
  const actorSeat = actor ? seatsOf(state, actor.team)[actor.slot] : null;
  const place = playerId === LOCAL_ALL ? null : locate(state, playerId);
  let yourTurnKind: PublicState["yourTurnKind"] = null;
  if (state.status === "playing" && actor && actor.playerId !== CPU_ID) {
    if (playerId === LOCAL_ALL) yourTurnKind = "local";
    else if (actor.playerId === playerId) yourTurnKind = "you";
    else if (
      place?.team === actor.team &&
      actorSeat &&
      now - num(actorSeat.lastSeen) > COVER_AFTER_MS
    ) {
      yourTurnKind = "cover";
    }
  }
  return {
    seq: state.seq,
    status: state.status,
    fen: state.fen,
    turn,
    inCheck,
    white: state.white.map((seat) => pubSeat(seat, playerId, now)),
    black: state.black.map((seat) => pubSeat(seat, playerId, now)),
    whiteMs: state.whiteMs,
    blackMs: state.blackMs,
    turnStartedAt: state.turnStartedAt,
    serverNow: now,
    timeControl: state.timeControl,
    history: state.history,
    drawOffer: state.drawOffer,
    result: state.result,
    youAreHost: playerId === LOCAL_ALL || playerId === state.hostId,
    yourTeam: place?.team ?? null,
    yourSlot: place?.slot ?? null,
    yourTurn: yourTurnKind !== null,
    yourTurnKind,
    canRematch:
      state.status === "over" &&
      (playerId === LOCAL_ALL || playerId === state.hostId || (!!place && hostAbsent(state, now))),
    actor:
      actor && actorSeat
        ? {
            name: actor.name,
            team: actor.team,
            slot: actor.slot,
            lastSeen: num(actorSeat.lastSeen),
            online: actor.playerId === CPU_ID || now - num(actorSeat.lastSeen) < ONLINE_MS,
          }
        : null,
    queue: state.status === "lobby" ? [] : upcoming(state),
  };
}

const UNIT: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

export function material(fen: string): { white: number; black: number } {
  const chess = new Chess(fen);
  let white = 0;
  let black = 0;
  for (const row of chess.board()) {
    for (const piece of row) {
      if (!piece) continue;
      const value = UNIT[piece.type] ?? 0;
      if (piece.color === "w") white += value;
      else black += value;
    }
  }
  return { white, black };
}

export type LegalMove = { from: string; to: string; promotion?: string; captured?: boolean; san: string };

export function legalMoves(fen: string): LegalMove[] {
  return new Chess(fen).moves({ verbose: true }).map((move) => ({
    from: move.from,
    to: move.to,
    promotion: move.promotion,
    captured: Boolean(move.captured),
    san: move.san,
  }));
}

export function pieceAt(fen: string, square: string): { color: Team; type: string } | null {
  const chess = new Chess(fen);
  const piece = chess.get(square as Square);
  if (!piece) return null;
  return { color: piece.color, type: piece.type };
}

export function checkedKing(fen: string): string | null {
  const chess = new Chess(fen);
  if (!chess.isCheck()) return null;
  const turn = chess.turn();
  const board = chess.board();
  for (let rank = 0; rank < 8; rank += 1) {
    for (let file = 0; file < 8; file += 1) {
      const piece = board[rank]?.[file];
      if (piece?.type === "k" && piece.color === turn) return `${"abcdefgh"[file]}${8 - rank}`;
    }
  }
  return null;
}

export function normalizeState(raw: unknown): GameState {
  const value = typeof raw === "string" ? (JSON.parse(raw) as unknown) : raw;
  if (!value || typeof value !== "object") throw new Error("Estado inválido");
  const state = value as GameState;
  if (!Array.isArray(state.white) || state.white.length !== 4 || !Array.isArray(state.black) || state.black.length !== 4) {
    throw new Error("Estado inválido");
  }
  const fix = (seat: Seat | null): Seat | null => {
    if (!seat) return null;
    return { playerId: String(seat.playerId), name: cleanName(String(seat.name ?? "")), lastSeen: num(seat.lastSeen) };
  };
  return {
    ...state,
    v: 1,
    seq: num(state.seq),
    whiteMs: num(state.whiteMs),
    blackMs: num(state.blackMs),
    turnStartedAt: num(state.turnStartedAt),
    whiteCursor: num(state.whiteCursor) % 4,
    blackCursor: num(state.blackCursor) % 4,
    white: state.white.map(fix),
    black: state.black.map(fix),
    history: Array.isArray(state.history) ? state.history : [],
  };
}
