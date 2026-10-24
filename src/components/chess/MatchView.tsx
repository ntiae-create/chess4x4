import { Link } from "@tanstack/react-router";
import { Flag, Handshake, RotateCcw, Undo2, Volume2, VolumeX } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Board } from "@/components/chess/Board";
import { PieceGlyph } from "@/components/chess/pieces";
import { formatClock, teamName } from "@/components/chess/Shell";
import { cn } from "@/lib/cn";
import {
  checkedKing,
  legalMoves,
  material,
  otherTeam,
  type PublicState,
  type Team,
} from "@/lib/chess/game";
import { playCheck, playEnd, playMove, setSoundEnabled, unlockAudio } from "@/lib/chess/sound";

const PROMO = [
  { id: "q", label: "Dama" },
  { id: "r", label: "Torre" },
  { id: "b", label: "Bispo" },
  { id: "n", label: "Cavalo" },
] as const;

function useOrientation(hotseat: boolean, turn: Team, yourTeam: Team | null) {
  const [flipped, setFlipped] = useState(false);
  const base: Team = hotseat ? turn : yourTeam === "b" ? "b" : "w";
  useEffect(() => {
    if (hotseat) setFlipped(false);
  }, [hotseat, turn]);
  const orientation: Team = flipped ? otherTeam(base) : base;
  return { orientation, flip: () => setFlipped((value) => !value) };
}

function ClockCard({
  team,
  ms,
  running,
  turnStartedAt,
  serverNow,
  receivedAt,
  advantage,
}: {
  team: Team;
  ms: number;
  running: boolean;
  turnStartedAt: number;
  serverNow: number;
  receivedAt: number;
  advantage: number;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => setNow(Date.now()), 200);
    return () => window.clearInterval(id);
  }, [running]);
  const skew = receivedAt - serverNow;
  const left = running ? ms - (now - skew - turnStartedAt) : ms;
  const low = running && left < 10_000;
  return (
    <div className={cn("rounded-xl border px-4 py-3", running ? "border-gold bg-surface-2" : "border-line bg-surface")}>
      <div className="flex items-center justify-between text-sm text-muted">
        <span>{teamName(team)}</span>
        {advantage > 0 && <span className="text-gold tabular-nums">+{advantage}</span>}
      </div>
      <p className={cn("font-display text-4xl tabular-nums", low && "clock-low text-clay")}>{formatClock(left)}</p>
    </div>
  );
}

export function MatchView({
  view,
  receivedAt,
  hotseat,
  pending,
  thinking,
  error,
  canUndo,
  onMove,
  onResign,
  onDraw,
  onRematch,
  onUndo,
}: {
  view: PublicState;
  receivedAt: number;
  hotseat: boolean;
  pending: boolean;
  thinking: boolean;
  error: string | null;
  canUndo?: boolean;
  onMove: (move: { from: string; to: string; promotion?: string }) => void;
  onResign: () => void;
  onDraw: (reply: "offer" | "accept" | "decline") => void;
  onRematch?: () => void;
  onUndo?: () => void;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const [promo, setPromo] = useState<{ from: string; to: string } | null>(null);
  const [sound, setSound] = useState(true);
  const { orientation, flip } = useOrientation(hotseat, view.turn, view.yourTeam);
  const scroller = useRef<HTMLDivElement>(null);
  const heard = useRef<{ n: number; status: string } | null>(null);

  useEffect(() => {
    const off = localStorage.getItem("mesa44-sound") === "0";
    setSound(!off);
    setSoundEnabled(!off);
  }, []);

  useEffect(() => {
    setSelected(null);
    setPromo(null);
  }, [view.fen]);

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight });
  }, [view.history.length]);

  useEffect(() => {
    const snap = { n: view.history.length, status: view.status };
    const before = heard.current;
    heard.current = snap;
    if (!before || !sound) return;
    if (snap.status === "over" && before.status !== "over") {
      playEnd();
      return;
    }
    if (snap.n > before.n) {
      const last = view.history[snap.n - 1];
      if (!last) return;
      if (view.inCheck || last.san.includes("+") || last.san.includes("#")) playCheck();
      else playMove(last.san.includes("x"));
    }
  }, [view.history, view.status, view.inCheck, sound]);

  const moves = useMemo(() => (view.status === "playing" ? legalMoves(view.fen) : []), [view.fen, view.status]);
  const interactive = view.yourTurn && !pending && !thinking && view.status === "playing";
  const targets = selected
    ? moves
        .filter((move) => move.from === selected)
        .map((move) => ({ to: move.to, captured: Boolean(move.captured) }))
    : [];
  const last = view.history.length ? view.history[view.history.length - 1]! : null;
  const scores = material(view.fen);
  const diff = scores.white - scores.black;
  const actor = view.actor;
  const headline = view.result
    ? view.result.winner === "draw"
      ? "Empate"
      : `${teamName(view.result.winner)} vencem`
    : thinking
      ? "Computador pensando"
      : view.yourTurnKind === "you"
        ? "Sua vez"
        : view.yourTurnKind === "local" && actor
          ? `${actor.name}, sua vez`
          : view.yourTurnKind === "cover" && actor
            ? `Jogue por ${actor.name}`
            : actor
              ? `Vez de ${actor.name}`
              : "Mesa";
  const offerFromThem = Boolean(view.drawOffer && (hotseat || view.drawOffer !== view.yourTeam));
  const seated = hotseat || view.yourTeam !== null;

  function choose(square: string) {
    if (!interactive) return;
    if (selected) {
      const options = moves.filter((move) => move.from === selected && move.to === square);
      if (options.length > 0) {
        if (options.some((move) => move.promotion)) setPromo({ from: selected, to: square });
        else onMove({ from: selected, to: square });
        return;
      }
    }
    const mine = moves.some((move) => move.from === square);
    setSelected(mine ? square : null);
    setPromo(null);
  }

  function toggleSound() {
    const next = !sound;
    setSound(next);
    setSoundEnabled(next);
    localStorage.setItem("mesa44-sound", next ? "1" : "0");
    if (next) void unlockAudio();
  }

  const rows: { n: number; white?: (typeof view.history)[number]; black?: (typeof view.history)[number] }[] = [];
  for (let index = 0; index < view.history.length; index += 2) {
    rows.push({ n: index / 2 + 1, white: view.history[index], black: view.history[index + 1] });
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-xl border border-line bg-surface px-4 py-3" aria-live="polite">
        <p className="text-sm text-muted">{actor ? teamName(actor.team) : "Partida"}</p>
        <h1 className="font-display text-4xl">{headline}</h1>
        {view.result && <p className="mt-1 text-muted">{view.result.reason}</p>}
        {view.yourTurnKind === "cover" && (
          <p className="mt-1 text-sm text-muted">Quem estava na vez não responde há um tempo. O lance continua sendo o lugar dela.</p>
        )}
        {view.inCheck && view.status === "playing" && <p className="mt-1 text-clay">Xeque.</p>}
      </div>

      {view.queue.length > 0 && (
        <ol className="flex flex-wrap gap-2" aria-label="Ordem dos lances">
          {view.queue.map((item, index) => (
            <li
              key={`${item.team}${item.slot}-${index}`}
              className={cn(
                "rounded-full px-3 py-1 text-sm",
                index === 0 ? "bg-gold text-gold-ink" : "bg-surface-2 text-muted",
              )}
            >
              {item.name}
            </li>
          ))}
        </ol>
      )}

      {view.timeControl && (
        <div className="grid grid-cols-2 gap-3">
          <ClockCard
            team="w"
            ms={view.whiteMs}
            running={view.status === "playing" && view.turn === "w"}
            turnStartedAt={view.turnStartedAt}
            serverNow={view.serverNow}
            receivedAt={receivedAt}
            advantage={diff}
          />
          <ClockCard
            team="b"
            ms={view.blackMs}
            running={view.status === "playing" && view.turn === "b"}
            turnStartedAt={view.turnStartedAt}
            serverNow={view.serverNow}
            receivedAt={receivedAt}
            advantage={-diff}
          />
        </div>
      )}

      <div className="grid items-start gap-4 lg:grid-cols-3">
        <div className="flex flex-col gap-3 lg:col-span-2">
          <Board
            fen={view.fen}
            orientation={orientation}
            selected={selected}
            targets={interactive ? targets : []}
            last={last ? { from: last.from, to: last.to } : null}
            check={view.status === "over" ? null : checkedKing(view.fen)}
            interactive={interactive}
            moveCount={view.history.length}
            onSquare={choose}
          />
          {promo && (
            <div role="dialog" aria-label="Promoção" className="rounded-xl border border-gold bg-surface p-3">
              <p className="mb-2 text-sm text-muted">Promover o peão a</p>
              <div className="grid grid-cols-4 gap-2">
                {PROMO.map((piece) => (
                  <button
                    key={piece.id}
                    type="button"
                    className="flex min-h-16 flex-col items-center justify-center gap-1 rounded-xl border border-line bg-square-light text-sm text-frame"
                    onClick={() => {
                      onMove({ from: promo.from, to: promo.to, promotion: piece.id });
                      setPromo(null);
                    }}
                  >
                    <PieceGlyph color={view.turn} type={piece.id} className="size-10" />
                    {piece.label}
                  </button>
                ))}
              </div>
            </div>
          )}
          {error && <p className="text-clay">{error}</p>}
        </div>

        <aside className="flex flex-col gap-4">
          <TeamList title="Time branco" seats={view.white} team="w" view={view} />
          <TeamList title="Time preto" seats={view.black} team="b" view={view} />
          <section>
            <h2 className="text-sm text-muted">Lances</h2>
            <div ref={scroller} className="mt-2 max-h-56 overflow-y-auto rounded-xl border border-line">
              {rows.length === 0 && <p className="px-3 py-4 text-sm text-muted">Nenhum lance ainda.</p>}
              <ol>
                {rows.map((row) => (
                  <li key={row.n} className="grid grid-cols-[2rem_1fr_1fr] gap-2 border-b border-line px-3 py-2 text-sm last:border-b-0">
                    <span className="text-muted tabular-nums">{row.n}.</span>
                    <MoveCell move={row.white} />
                    <MoveCell move={row.black} />
                  </li>
                ))}
              </ol>
            </div>
          </section>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={flip} className="min-h-11 rounded-xl border border-line bg-surface px-3 text-sm">
              <RotateCcw className="mr-2 inline size-4" aria-hidden />
              Girar
            </button>
            <button type="button" onClick={toggleSound} className="min-h-11 rounded-xl border border-line bg-surface px-3 text-sm">
              {sound ? <Volume2 className="mr-2 inline size-4" aria-hidden /> : <VolumeX className="mr-2 inline size-4" aria-hidden />}
              Som
            </button>
            {onUndo && (
              <button type="button" disabled={!canUndo} onClick={onUndo} className="min-h-11 rounded-xl border border-line bg-surface px-3 text-sm disabled:opacity-40">
                <Undo2 className="mr-2 inline size-4" aria-hidden />
                Voltar
              </button>
            )}
            {seated && view.status === "playing" && !offerFromThem && (
              <button type="button" onClick={() => onDraw("offer")} disabled={view.drawOffer === view.yourTeam} className="min-h-11 rounded-xl border border-line bg-surface px-3 text-sm disabled:opacity-40">
                <Handshake className="mr-2 inline size-4" aria-hidden />
                Empate
              </button>
            )}
            {seated && view.status === "playing" && offerFromThem && (
              <button type="button" onClick={() => onDraw("accept")} className="min-h-11 rounded-xl bg-gold px-3 text-sm text-gold-ink">
                Aceitar empate
              </button>
            )}
            {seated && view.status === "playing" && offerFromThem && (
              <button type="button" onClick={() => onDraw("decline")} className="min-h-11 rounded-xl border border-line bg-surface px-3 text-sm">
                Recusar
              </button>
            )}
            {seated && view.status === "playing" && (
              <button type="button" onClick={onResign} className="min-h-11 rounded-xl border border-clay/50 px-3 text-sm text-clay">
                <Flag className="mr-2 inline size-4" aria-hidden />
                Desistir
              </button>
            )}
            {view.canRematch && onRematch && (
              <button type="button" onClick={onRematch} className="min-h-11 rounded-xl bg-gold px-3 text-sm text-gold-ink">
                Revanche
              </button>
            )}
            <Link to="/" className="flex min-h-11 items-center justify-center rounded-xl border border-line px-3 text-sm">
              Sair
            </Link>
          </div>
          {view.drawOffer && view.status === "playing" && (
            <p className="text-sm text-muted">{teamName(view.drawOffer)} propuseram empate.</p>
          )}
        </aside>
      </div>
    </div>
  );
}

function MoveCell({ move }: { move?: PublicState["history"][number] }) {
  if (!move) return <span />;
  return (
    <span className="min-w-0 truncate">
      <span className="font-medium">{move.san}</span>
      <span className="text-muted"> {move.name}</span>
    </span>
  );
}

function TeamList({
  title,
  seats,
  team,
  view,
}: {
  title: string;
  seats: PublicState["white"];
  team: Team;
  view: PublicState;
}) {
  const next = view.queue[1];
  return (
    <section>
      <h2 className="text-sm text-muted">{title}</h2>
      <ol className="mt-2 flex flex-col gap-2">
        {seats.map((seat, index) => {
          const active = view.actor?.team === team && view.actor.slot === index && view.status === "playing";
          const follows = next?.team === team && next.slot === index && !active;
          return (
            <li
              key={index}
              className={cn(
                "flex min-h-11 items-center justify-between gap-3 rounded-xl border px-3",
                active ? "border-gold bg-surface-2" : "border-line bg-surface",
              )}
            >
              <span className="truncate">
                {seat.empty ? "Lugar vazio" : seat.name}
                {seat.you ? " · você" : ""}
              </span>
              <span className="shrink-0 text-sm text-muted">
                {!seat.empty && !seat.online ? "sem sinal" : active ? "agora" : follows ? "a seguir" : `${index + 1}º`}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
