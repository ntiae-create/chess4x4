import { useMemo } from "react";
import { Chess } from "chess.js";
import { cn } from "@/lib/cn";
import type { Team } from "@/lib/chess/game";
import { PieceGlyph } from "@/components/chess/pieces";

const PIECE_NAME: Record<string, string> = {
  p: "peão",
  n: "cavalo",
  b: "bispo",
  r: "torre",
  q: "dama",
  k: "rei",
};

function squareAt(row: number, col: number, orientation: Team): string {
  const rank = orientation === "w" ? 8 - row : row + 1;
  const file = orientation === "w" ? col : 7 - col;
  return `${"abcdefgh"[file]}${rank}`;
}

export function Board({
  fen,
  orientation,
  selected,
  targets,
  last,
  check,
  interactive,
  moveCount,
  onSquare,
}: {
  fen: string;
  orientation: Team;
  selected: string | null;
  targets: { to: string; captured: boolean }[];
  last: { from: string; to: string } | null;
  check: string | null;
  interactive: boolean;
  moveCount: number;
  onSquare: (square: string) => void;
}) {
  const targetSet = new Map(targets.map((target) => [target.to, target.captured]));
  const pieces = useMemo(() => {
    const map = new Map<string, { color: Team; type: string }>();
    const board = new Chess(fen).board();
    for (let rank = 0; rank < 8; rank += 1) {
      for (let file = 0; file < 8; file += 1) {
        const piece = board[rank]?.[file];
        if (!piece) continue;
        map.set(`${"abcdefgh"[file]}${8 - rank}`, { color: piece.color, type: piece.type });
      }
    }
    return map;
  }, [fen]);
  return (
    <div className="mx-auto w-full max-w-2xl rounded-2xl border border-gold/40 bg-frame p-1.5 sm:p-3">
      <div className="board grid grid-cols-8 overflow-hidden rounded-lg" role="grid" aria-label="Tabuleiro">
        {Array.from({ length: 8 }, (_, row) =>
          Array.from({ length: 8 }, (_, col) => {
            const square = squareAt(row, col, orientation);
            const file = square.charCodeAt(0) - 97;
            const rank = Number(square[1]);
            const dark = (file + rank) % 2 === 1;
            const piece = pieces.get(square);
            const capture = targetSet.get(square);
            const label = piece
              ? `${square}, ${PIECE_NAME[piece.type] ?? "peça"} ${piece.color === "w" ? "branco" : "preto"}`
              : `${square} vazia`;
            return (
              <button
                key={square}
                type="button"
                role="gridcell"
                aria-label={label}
                aria-pressed={selected === square}
                tabIndex={interactive ? 0 : -1}
                onClick={() => interactive && onSquare(square)}
                className={cn(
                  "relative aspect-square",
                  dark ? "sq-dark" : "sq-light",
                  (last?.from === square || last?.to === square) && "sq-last",
                  selected === square && "sq-selected",
                  check === square && "sq-check",
                )}
              >
                {row === 7 && (
                  <span className="absolute right-1 bottom-0.5 text-xs leading-none opacity-80">{square[0]}</span>
                )}
                {col === 0 && (
                  <span className="absolute top-0.5 left-1 text-xs leading-none opacity-80">{square[1]}</span>
                )}
                {piece && (
                  <span className="absolute inset-0 grid place-items-center">
                    <PieceGlyph
                      color={piece.color}
                      type={piece.type}
                      className={last?.to === square ? "piece-land" : undefined}
                      key={`${square}-${moveCount}`}
                    />
                  </span>
                )}
                {targetSet.has(square) && !piece && (
                  <span className="absolute inset-0 grid place-items-center" aria-hidden>
                    <span className="size-3 rounded-full bg-fg/45" />
                  </span>
                )}
                {capture && piece && <span className="pointer-events-none absolute inset-1 rounded-full ring-4 ring-fg/50" />}
              </button>
            );
          }),
        )}
      </div>
    </div>
  );
}
