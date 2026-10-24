import { Chess, type PieceSymbol, type Square } from "chess.js";

export type Level = 1 | 2 | 3;

const DEPTH: Record<Level, number> = { 1: 1, 2: 2, 3: 2 };
const NOISE: Record<Level, number> = { 1: 80, 2: 18, 3: 0 };

const VALUE: Record<string, number> = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };

/** Board row 0 is rank 8. Values are from White's point of view before mirroring. */
const PAWN = [
  [0, 0, 0, 0, 0, 0, 0, 0],
  [50, 50, 50, 50, 50, 50, 50, 50],
  [10, 10, 20, 30, 30, 20, 10, 10],
  [5, 5, 10, 25, 25, 10, 5, 5],
  [0, 0, 0, 20, 20, 0, 0, 0],
  [5, -5, -10, 0, 0, -10, -5, 5],
  [5, 10, 10, -20, -20, 10, 10, 5],
  [0, 0, 0, 0, 0, 0, 0, 0],
];

const KNIGHT = [
  [-50, -40, -30, -30, -30, -30, -40, -50],
  [-40, -20, 0, 0, 0, 0, -20, -40],
  [-30, 0, 10, 15, 15, 10, 0, -30],
  [-30, 5, 15, 20, 20, 15, 5, -30],
  [-30, 0, 15, 20, 20, 15, 0, -30],
  [-30, 5, 10, 15, 15, 10, 5, -30],
  [-40, -20, 0, 5, 5, 0, -20, -40],
  [-50, -40, -30, -30, -30, -30, -40, -50],
];

const BISHOP = [
  [-20, -10, -10, -10, -10, -10, -10, -20],
  [-10, 0, 0, 0, 0, 0, 0, -10],
  [-10, 0, 8, 10, 10, 8, 0, -10],
  [-10, 5, 8, 12, 12, 8, 5, -10],
  [-10, 0, 10, 12, 12, 10, 0, -10],
  [-10, 10, 10, 10, 10, 10, 10, -10],
  [-10, 12, 0, 0, 0, 0, 12, -10],
  [-20, -10, -10, -10, -10, -10, -10, -20],
];

const PST: Record<string, number[][] | undefined> = { p: PAWN, n: KNIGHT, b: BISHOP };

function evaluate(chess: Chess): number {
  if (chess.isCheckmate()) return chess.turn() === "w" ? -100_000 : 100_000;
  if (chess.isDraw()) return 0;
  let score = 0;
  const board = chess.board();
  for (let rank = 0; rank < 8; rank += 1) {
    for (let file = 0; file < 8; file += 1) {
      const piece = board[rank]?.[file];
      if (!piece) continue;
      const table = PST[piece.type];
      const row = piece.color === "w" ? rank : 7 - rank;
      const place = table ? (table[row]?.[file] ?? 0) : 0;
      const value = (VALUE[piece.type] ?? 0) + place;
      score += piece.color === "w" ? value : -value;
    }
  }
  if (chess.isCheck()) score += chess.turn() === "w" ? -25 : 25;
  return score;
}

function search(chess: Chess, depth: number, alpha: number, beta: number): number {
  if (chess.isGameOver()) {
    if (chess.isCheckmate()) return chess.turn() === "w" ? -100_000 - depth : 100_000 + depth;
    return 0;
  }
  if (depth === 0) return evaluate(chess);
  const moves = chess.moves({ verbose: true });
  moves.sort((a, b) => Number(Boolean(b.captured)) - Number(Boolean(a.captured)));
  const maximizing = chess.turn() === "w";
  let best = maximizing ? -Infinity : Infinity;
  for (const move of moves) {
    chess.move({ from: move.from, to: move.to, promotion: move.promotion });
    const value = search(chess, depth - 1, alpha, beta);
    chess.undo();
    if (maximizing) {
      best = Math.max(best, value);
      alpha = Math.max(alpha, value);
    } else {
      best = Math.min(best, value);
      beta = Math.min(beta, value);
    }
    if (alpha >= beta) break;
  }
  return best;
}

export function chooseMove(fen: string, level: Level): { from: string; to: string; promotion?: string } | null {
  const chess = new Chess(fen);
  const moves = chess.moves({ verbose: true });
  if (moves.length === 0) return null;
  const maximizing = chess.turn() === "w";
  let best = maximizing ? -Infinity : Infinity;
  let choice = moves[0]!;
  const depth = DEPTH[level];
  for (const move of moves) {
    chess.move({ from: move.from, to: move.to, promotion: move.promotion });
    let value = depth <= 1 ? evaluate(chess) : search(chess, depth - 1, -Infinity, Infinity);
    chess.undo();
    if (NOISE[level] > 0) value += (Math.random() - 0.5) * NOISE[level];
    if (maximizing ? value > best : value < best) {
      best = value;
      choice = move;
    }
  }
  return {
    from: choice.from as Square,
    to: choice.to as Square,
    promotion: choice.promotion as PieceSymbol | undefined,
  };
}
