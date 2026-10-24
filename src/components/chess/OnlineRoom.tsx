import { Link } from "@tanstack/react-router";
import { Check, Copy } from "lucide-react";
import { useEffect, useState } from "react";
import { MatchView } from "@/components/chess/MatchView";
import { Shell, teamName } from "@/components/chess/Shell";
import { actRoom, fetchRoom } from "@/lib/chess/room.server";
import { cleanName, type Action, type PublicState, type Team, type TimeControlId } from "@/lib/chess/game";
import { getSavedName, saveName } from "@/lib/chess/player";
import { cn } from "@/lib/cn";

const TIMES: { id: TimeControlId; label: string }[] = [
  { id: "10+0", label: "10 min" },
  { id: "5+0", label: "5 min" },
  { id: "15+10", label: "15+10" },
  { id: "off", label: "Sem relógio" },
];

type Live = PublicState & { receivedAt: number };

export function OnlineRoom({ code, playerId }: { code: string; playerId: string }) {
  const [live, setLive] = useState<Live | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fatal, setFatal] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [name, setName] = useState("");
  const [time, setTime] = useState<TimeControlId>("10+0");
  const [copied, setCopied] = useState(false);
  const [connected, setConnected] = useState(true);

  useEffect(() => {
    setName(getSavedName());
  }, []);

  useEffect(() => {
    let stop = false;
    async function pull() {
      try {
        const view = await fetchRoom({ data: { code, playerId } });
        if (stop) return;
        setConnected(true);
        setFatal(null);
        setLive((current) => {
          if (current && view.seq < current.seq) return current;
          return { ...view, receivedAt: Date.now() };
        });
      } catch (err) {
        if (stop) return;
        setConnected(false);
        setFatal(err instanceof Error ? err.message : "Sem conexão com a mesa");
      }
    }
    void pull();
    const id = window.setInterval(pull, 1000);
    const onFocus = () => void pull();
    window.addEventListener("focus", onFocus);
    return () => {
      stop = true;
      window.clearInterval(id);
      window.removeEventListener("focus", onFocus);
    };
  }, [code, playerId]);

  async function act(action: Action) {
    setPending(true);
    try {
      const result = await actRoom({ data: { code, playerId, action } });
      setLive((current) => {
        if (current && result.view.seq < current.seq) return current;
        return { ...result.view, receivedAt: Date.now() };
      });
      setError(result.ok ? null : result.error);
      setConnected(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não deu para enviar o lance");
    } finally {
      setPending(false);
    }
  }

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setError(`Não consegui copiar. O código é ${code}.`);
    }
  }

  const both =
    (live?.white.some((seat) => !seat.empty) ?? false) && (live?.black.some((seat) => !seat.empty) ?? false);

  return (
    <Shell>
      {!live && !fatal && <p className="text-muted">Abrindo a mesa…</p>}
      {fatal && !live && (
        <div className="mx-auto max-w-md rounded-2xl border border-line bg-surface p-6">
          <h1 className="font-display text-3xl">Mesa indisponível</h1>
          <p className="mt-2 text-muted">{fatal}</p>
          <Link to="/" className="mt-6 inline-flex min-h-11 items-center text-gold">
            Voltar
          </Link>
        </div>
      )}
      {live && live.status === "lobby" && (
        <div className="mx-auto flex max-w-3xl flex-col gap-6">
          <div>
            <p className="text-sm tracking-widest text-gold uppercase">Mesa online</p>
            <h1 className="mt-1 font-display text-5xl tracking-widest">{code}</h1>
            <p className="mt-2 text-muted">{connected ? "Ao vivo" : "Reconectando…"} · compartilhe o código com os dois times.</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <button type="button" onClick={() => void copy(code)} className="min-h-11 rounded-xl bg-gold px-4 text-gold-ink">
                {copied ? <Check className="mr-2 inline size-4" aria-hidden /> : <Copy className="mr-2 inline size-4" aria-hidden />}
                {copied ? "Copiado" : "Copiar código"}
              </button>
              <button
                type="button"
                onClick={() => void copy(window.location.href)}
                className="min-h-11 rounded-xl border border-line px-4"
              >
                Copiar link
              </button>
            </div>
          </div>
          <label className="text-sm text-muted" htmlFor="apelido">
            Seu nome nesta mesa
            <input
              id="apelido"
              value={name}
              maxLength={16}
              onChange={(event) => setName(event.target.value)}
              onBlur={() => {
                if (!name.trim() || !live.yourTeam) return;
                saveName(cleanName(name));
                void act({ type: "rename", name });
              }}
              className="mt-1 w-full min-h-11 rounded-xl border border-line bg-bg px-3 text-fg"
            />
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <SeatColumn team="w" seats={live.white} yours={live.yourTeam === "w" ? live.yourSlot : null} pending={pending} onSit={(slot) => void act({ type: "sit", team: "w", slot, name: name.trim() || "Jogador" })} />
            <SeatColumn team="b" seats={live.black} yours={live.yourTeam === "b" ? live.yourSlot : null} pending={pending} onSit={(slot) => void act({ type: "sit", team: "b", slot, name: name.trim() || "Jogador" })} />
          </div>
          {live.yourTeam !== null && (
            <button type="button" onClick={() => void act({ type: "leave-seat" })} className="self-start text-sm text-muted underline">
              Levantar
            </button>
          )}
          {live.youAreHost ? (
            <div className="flex flex-col gap-3">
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
              <button
                type="button"
                disabled={!both || pending}
                onClick={() => void act({ type: "start", time })}
                className="min-h-12 rounded-xl bg-gold px-4 font-medium text-gold-ink disabled:opacity-40"
              >
                Começar partida
              </button>
              {!both && <p className="text-sm text-muted">Cada time precisa de pelo menos uma pessoa.</p>}
            </div>
          ) : (
            <p className="text-muted">Quem abriu a mesa escolhe o relógio e começa, quando os dois lados estiverem sentados.</p>
          )}
          {error && <p className="text-clay">{error}</p>}
        </div>
      )}
      {live && live.status !== "lobby" && (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-muted">{connected ? `Mesa ${code}` : `Mesa ${code} · reconectando`}</p>
          <MatchView
            view={live}
            receivedAt={live.receivedAt}
            hotseat={false}
            pending={pending}
            thinking={false}
            error={error}
            onMove={(move) => void act({ type: "move", ...move })}
            onResign={() => void act({ type: "resign" })}
            onDraw={(reply) => void act({ type: "draw", reply })}
            onRematch={live.canRematch ? () => void act({ type: "rematch" }) : undefined}
          />
        </div>
      )}
    </Shell>
  );
}

function SeatColumn({
  team,
  seats,
  yours,
  pending,
  onSit,
}: {
  team: Team;
  seats: PublicState["white"];
  yours: number | null;
  pending: boolean;
  onSit: (slot: number) => void;
}) {
  return (
    <section className="rounded-2xl border border-line bg-surface p-4">
      <h2 className="font-display text-2xl">{teamName(team)}</h2>
      <ol className="mt-3 flex flex-col gap-2">
        {seats.map((seat, index) => {
          const mine = yours === index;
          const taken = !seat.empty && !mine;
          return (
            <li key={index}>
              <button
                type="button"
                disabled={taken || pending}
                onClick={() => onSit(index)}
                className={cn(
                  "flex min-h-12 w-full items-center justify-between rounded-xl border px-3 text-left",
                  mine ? "border-gold bg-surface-2" : "border-line",
                  taken && "opacity-70",
                )}
              >
                <span className="truncate">{seat.empty ? "Sentar aqui" : seat.name}{mine ? " · você" : ""}</span>
                <span className="text-sm text-muted">{index + 1}º</span>
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
