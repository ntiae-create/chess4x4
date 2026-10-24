import bB from "@/assets/pieces/bB.svg?url";
import bK from "@/assets/pieces/bK.svg?url";
import bN from "@/assets/pieces/bN.svg?url";
import bP from "@/assets/pieces/bP.svg?url";
import bQ from "@/assets/pieces/bQ.svg?url";
import bR from "@/assets/pieces/bR.svg?url";
import wB from "@/assets/pieces/wB.svg?url";
import wK from "@/assets/pieces/wK.svg?url";
import wN from "@/assets/pieces/wN.svg?url";
import wP from "@/assets/pieces/wP.svg?url";
import wQ from "@/assets/pieces/wQ.svg?url";
import wR from "@/assets/pieces/wR.svg?url";
import { cn } from "@/lib/cn";
import type { Team } from "@/lib/chess/game";

const SRC: Record<string, string> = { wK, wQ, wR, wB, wN, wP, bK, bQ, bR, bB, bN, bP };

export function PieceGlyph({
  color,
  type,
  className,
}: {
  color: Team;
  type: string;
  className?: string;
}) {
  const src = SRC[`${color}${type.toUpperCase()}`];
  if (!src) return null;
  return <img src={src} alt="" draggable={false} className={cn("piece", className)} />;
}
