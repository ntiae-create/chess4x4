import { useEffect, useRef, useState } from "react";
import { MatchView } from "@/components/chess/MatchView";
import { Shell } from "@/components/chess/Shell";
import { chooseMove, type Level } from "@/lib/chess/ai";
import {
  CPU_ID,
  createLocalGame,
  currentActor,
  isCpuTurn,
  otherTeam,
  reduce,
  sideToMove,
  toPublic,
  type GameState,
  type Team,
  type TimeControlId,
} from "@/lib/chess/game";
import { LOCAL_SAVE_KEY } from "@/lib/chess/player";
import { cn } from "@/lib/cn";

type Setup = {
  white: string[];
  black: string[] | "cpu";
  time: TimeControlId;
  level: Level;
};

const TIMES: { id: TimeControlId; label: string }[] = [
  { id: "off", label: "Sem relógio" },
  { id: "5+0", label: "5 min" },
  { id: "10+0", label: "10 min" },
  { id: "15+10", label: "15+10" },
];

function loadSave(): { state: GameState; level: Level; past: GameState[] } | null {
  const raw = localStorage.getItem(LOCAL_SAVE_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { state: GameState; level: Level; past: GameState[] };
    if (!parsed.state?.fen || !Array.isArray(parsed.state.white)) return null;
    return { state: parsed.state, level: parsed.level ?? 2, past: parsed.past ?? [] };
  } catch {
    return null;
  }
}

export function LocalScreen({ resume, cpu }: { resume: boolean; cpu: boolean }) {
  const [phase, setPhase] = useState<"boot" | "setup" | "play">("boot");
  const [state, setState] = useState<GameState | null>(null);
  const [level, setLevel] = useState<Level>(2);
  const [error, setError] = useState<string | null>(null);
  const [thinking, setThinking] = useState(false);
  const [setup, setSetup] = useState<Setup | null>(null);
  const past = useRef<GameState[]>([]);
  const [canUndo, setCanUndo] = useState(false);

  useEffect(() => {
    if (resume) {
      const saved = loadSave();
      if (saved) {
        setState(saved.state);
        setLevel(saved.level);
        past.current = saved.past;
        setCanUndo(saved.past.length > 0);
        setPhase("play");
        return;
      }
    }
    setPhase("setup");
  }, [resume]);

  useEffect(() => {
    if (!state || phase !== "play") return;
    localStorage.setItem(LOCAL_SAVE_KEY, JSON.stringify({ state, level, past: past.current.slice(-30) }));
  }, [state, level, phase]);

  useEffect(() => {
    if (!state || !isCpuTurn(state)) {
      setThinking(false);
      return;
    }
    setThinking(true);
    let cancel = false;
    const handle = window.setTimeout(() => {
      if (cancel) return;
      const choice = chooseMove(state.fen, level);
      if (!choice || cancel) {
        setThinking(false);
        return;
      }
      const result = reduce(state, CPU_ID, { type: "move", ...choice }, Date.now());
      if (!cancel && result.ok) setState(result.state);
      if (!cancel) setThinking(false);
    }, 320);
    return () => {
      cancel = true;
      window.clearTimeout(handle);
    };
  }, [state, level]);

  function begin(next: Setup) {
    const game = createLocalGame({
      white: next.white,
      black: next.black,
      time: next.time,
      now: Date.now(),
    });
    past.current = [];
    setCanUndo(false);
    setSetup(next);
    setLevel(next.level);
    setError(null);
    setState(game);
    setPhase("play");
  }

  function remember(current: GameState) {
    past.current = [...past.current, current].slice(-30);
    setCanUndo(true);
  }

  function onMove(move: { from: string; to: string; promotion?: string }) {
    if (!state) return;
    const actor = currentActor(state);
    if (!actor || actor.playerId === CPU_ID) return;
    const result = reduce(state, actor.playerId, { type: "move", ...move }, Date.now());
    if (!result.ok) {
      setError(result.error);
      if (result.state !== state) setState(result.state);
      return;
    }
    setError(null);
    remember(state);
    setState(result.state);
  }

  function idOn(team: Team): string | null {
    if (!state) return null;
    const seats = team === "w" ? state.white : state.black;
    return seats.find((seat) => seat && seat.playerId !== CPU_ID)?.playerId ?? seats.find(Boolean)?.playerId ?? null;
  }

  function onResign() {
    if (!state || state.status !== "playing") return;
    const team: Team = isCpuTurn(state) ? "w" : sideToMove(state.fen);
    const id = idOn(team);
    if (!id || id === CPU_ID) return;
    const result = reduce(state, id, { type: "resign" }, Date.now());
    if (!result.ok) setError(result.error);
    else {
      setError(null);
      setState(result.state);
    }
  }

  function onDraw(reply: "offer" | "accept" | "decline") {
    if (!state) return;
    const team = reply === "offer" ? (isCpuTurn(state) ? "w" : sideToMove(state.fen)) : state.drawOffer ? otherTeam(state.drawOffer) : null;
    if (!team) return;
    const id = idOn(team);
    if (!id || id === CPU_ID) return;
    const result = reduce(state, id, { type: "draw", reply }, Date.now());
    if (!result.ok) setError(result.error);
    else {
      setError(null);
      setState(result.state);
    }
  }

  function undo() {
    const prev = past.current[past.current.length - 1];
    if (!prev) return;
    past.current = past.current.slice(0, -1);
    setCanUndo(past.current.length > 0);
    setThinking(false);
    setError(null);
    setState(prev);
  }

  const hasCpu = state?.black.some((seat) => seat?.playerId === CPU_ID) ?? false;

  return (
    <Shell>
      {phase === "boot" && <p className="text-muted">Abrindo a partida…</p>}
      {phase === "setup" && <SetupForm cpuDefault={cpu} onStart={begin} />}
      {phase === "play" && state && (
        <div className="flex flex-col gap-4">
          {hasCpu && (
            <div className="flex flex-wrap gap-2" role="group" aria-label="Dificuldade">
              {([1, 2, 3] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setLevel(value)}
                  className={cn(
                    "min-h-11 rounded-full px-4 text-sm",
                    level === value ? "bg-gold text-gold-ink" : "border border-line bg-surface text-muted",
                  )}
                >
                  {value === 1 ? "Fácil" : value === 2 ? "Médio" : "Difícil"}
                </button>
              ))}
            </div>
          )}
          <MatchView
            view={toPublic(state, "*", Date.now())}
            receivedAt={Date.now()}
            hotseat
            pending={false}
            thinking={thinking}
            error={error}
            canUndo={canUndo && !thinking}
            onMove={onMove}
            onResign={onResign}
            onDraw={onDraw}
            onUndo={undo}
            onRematch={
              state.status === "over" && setup
                ? () => begin(setup)
                : state.status === "over"
                  ? () => {
                      localStorage.removeItem(LOCAL_SAVE_KEY);
                      setPhase("setup");
                    }
                  : undefined
            }
          />
        </div>
      )}
    </Shell>
  );
}

function SetupForm({ cpuDefault, onStart }: { cpuDefault: boolean; onStart: (setup: Setup) => void }) {
  const [whiteCount, setWhiteCount] = useState(cpuDefault ? 1 : 2);
  const [blackCount, setBlackCount] = useState(2);
  const [cpu, setCpu] = useState(cpuDefault);
  const [whiteNames, setWhiteNames] = useState(["Ana", "Bruno", "Caio", "Duda"]);
  const [blackNames, setBlackNames] = useState(["Eva", "Fábio", "Gabi", "Hugo"]);
  const [time, setTime] = useState<TimeControlId>("off");
  const [level, setLevel] = useState<Level>(2);

  return (
    <form
      className="mx-auto flex max-w-3xl flex-col gap-6"
      onSubmit={(event) => {
        event.preventDefault();
        onStart({
          white: whiteNames.slice(0, whiteCount),
          black: cpu ? "cpu" : blackNames.slice(0, blackCount),
          time,
          level,
        });
      }}
    >
      <div>
        <h1 className="font-display text-4xl">Montar a mesa</h1>
        <p className="mt-2 text-muted">Os nomes jogam nesta ordem. O tabuleiro gira para quem está na vez.</p>
      </div>
      <NameColumn title="Brancas" count={whiteCount} setCount={setWhiteCount} names={whiteNames} setNames={setWhiteNames} />
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => setCpu(false)} className={cn("min-h-11 rounded-full px-4", !cpu ? "bg-gold text-gold-ink" : "border border-line")}>
          Pretas: pessoas
        </button>
        <button type="button" onClick={() => setCpu(true)} className={cn("min-h-11 rounded-full px-4", cpu ? "bg-gold text-gold-ink" : "border border-line")}>
          Pretas: computador
        </button>
      </div>
      {!cpu && <NameColumn title="Pretas" count={blackCount} setCount={setBlackCount} names={blackNames} setNames={setBlackNames} />}
      {cpu && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Dificuldade">
          {([1, 2, 3] as const).map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setLevel(value)}
              className={cn("min-h-11 rounded-full px-4 text-sm", level === value ? "bg-gold text-gold-ink" : "border border-line")}
            >
              {value === 1 ? "Fácil" : value === 2 ? "Médio" : "Difícil"}
            </button>
          ))}
        </div>
      )}
      <div className="flex flex-wrap gap-2" role="group" aria-label="Relógio">
        {TIMES.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTime(item.id)}
            className={cn("min-h-11 rounded-full px-4 text-sm", time === item.id ? "bg-gold text-gold-ink" : "border border-line")}
          >
            {item.label}
          </button>
        ))}
      </div>
      <button type="submit" className="min-h-12 rounded-xl bg-gold px-4 font-medium text-gold-ink">
        Começar
      </button>
    </form>
  );
}

function NameColumn({
  title,
  count,
  setCount,
  names,
  setNames,
}: {
  title: string;
  count: number;
  setCount: (count: number) => void;
  names: string[];
  setNames: (names: string[]) => void;
}) {
  return (
    <fieldset className="rounded-2xl border border-line bg-surface p-4">
      <legend className="px-1 font-display text-2xl">{title}</legend>
      <div className="mt-3 flex gap-2">
        {[1, 2, 3, 4].map((value) => (
          <button
            key={value}
            type="button"
            onClick={() => setCount(value)}
            className={cn("size-11 rounded-full", count === value ? "bg-gold text-gold-ink" : "border border-line")}
            aria-pressed={count === value}
          >
            {value}
          </button>
        ))}
      </div>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {names.slice(0, count).map((name, index) => (
          <label key={index} className="text-sm text-muted">
            {index + 1}º lugar
            <input
              value={name}
              maxLength={16}
              onChange={(event) => {
                const next = names.slice();
                next[index] = event.target.value;
                setNames(next);
              }}
              className="mt-1 w-full min-h-11 rounded-xl border border-line bg-bg px-3 text-fg"
            />
          </label>
        ))}
      </div>
    </fieldset>
  );
}
