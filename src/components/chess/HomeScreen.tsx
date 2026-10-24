import { Link, useNavigate } from "@tanstack/react-router";
import { Cpu, Monitor, Users } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { Board } from "@/components/chess/Board";
import { Shell } from "@/components/chess/Shell";
import { createRoom } from "@/lib/chess/room.server";
import { cleanName } from "@/lib/chess/game";
import { LOCAL_SAVE_KEY, getPlayerId, getSavedName, saveName } from "@/lib/chess/player";

const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

export function HomeScreen() {
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    setName(getSavedName());
    setSaved(localStorage.getItem(LOCAL_SAVE_KEY) !== null);
  }, []);

  async function create(event: FormEvent) {
    event.preventDefault();
    const nick = cleanName(name);
    if (!name.trim()) {
      setError("Diga como quer ser chamado.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      saveName(nick);
      const { code: created } = await createRoom({ data: { playerId: getPlayerId(), name: nick } });
      await navigate({ to: "/sala/$code", params: { code: created } });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não deu para criar a mesa.");
    } finally {
      setBusy(false);
    }
  }

  function join(event: FormEvent) {
    event.preventDefault();
    const next = code.trim().toUpperCase();
    if (!/^[A-HJ-NP-Z2-9]{5}$/.test(next)) {
      setError("O código tem 5 letras ou números.");
      return;
    }
    if (name.trim()) saveName(cleanName(name));
    void navigate({ to: "/sala/$code", params: { code: next } });
  }

  return (
    <Shell>
      <div className="grid items-center gap-8 lg:grid-cols-2">
        <div>
          <p className="text-sm tracking-widest text-gold uppercase">Xadrez em revezamento</p>
          <h1 className="mt-2 font-display text-5xl sm:text-6xl">Quatro contra quatro, no mesmo tabuleiro.</h1>
          <p className="mt-4 max-w-xl text-lg text-muted">
            Até oito pessoas. Cada uma faz um lance, e a vez passa para o outro time. Com um jogador de cada lado, vira uma partida normal.
          </p>
        </div>
        <Board
          fen={START_FEN}
          orientation="w"
          selected={null}
          targets={[]}
          last={null}
          check={null}
          interactive={false}
          moveCount={0}
          onSquare={() => undefined}
        />
      </div>

      {saved && (
        <Link
          to="/local"
          search={{ continuar: true, cpu: false }}
          className="mt-8 flex min-h-11 items-center justify-between rounded-xl border border-gold/50 bg-surface px-4 py-3"
        >
          <span>Continuar a partida neste aparelho</span>
          <span className="text-gold">Abrir</span>
        </Link>
      )}

      <div className="mt-8 grid gap-4 lg:grid-cols-3">
        <section className="rounded-2xl border border-line bg-surface p-5 lg:col-span-1">
          <Users className="size-5 text-gold" aria-hidden />
          <h2 className="mt-3 font-display text-2xl">Mesa online</h2>
          <p className="mt-1 text-sm text-muted">Crie um código e chame o outro time. Até 4 lugares de cada lado.</p>
          <form onSubmit={create} className="mt-4 flex flex-col gap-3">
            <label className="text-sm text-muted" htmlFor="nome">
              Seu nome
              <input
                id="nome"
                value={name}
                maxLength={16}
                autoComplete="nickname"
                onChange={(event) => setName(event.target.value)}
                placeholder="Ana"
                className="mt-1 w-full min-h-11 rounded-xl border border-line bg-bg px-3 text-fg"
              />
            </label>
            <button type="submit" disabled={busy} className="min-h-11 rounded-xl bg-gold px-4 font-medium text-gold-ink disabled:opacity-50">
              {busy ? "Criando mesa…" : "Criar mesa"}
            </button>
          </form>
          <form onSubmit={join} className="mt-3 flex gap-2">
            <label className="sr-only" htmlFor="codigo">
              Código da mesa
            </label>
            <input
              id="codigo"
              value={code}
              onChange={(event) => setCode(event.target.value.toUpperCase())}
              placeholder="CÓDIGO"
              maxLength={5}
              className="min-h-11 w-full rounded-xl border border-line bg-bg px-3 tracking-widest text-fg uppercase"
            />
            <button type="submit" className="min-h-11 shrink-0 rounded-xl border border-line px-4">
              Entrar
            </button>
          </form>
          {error && <p className="mt-3 text-sm text-clay">{error}</p>}
        </section>

        <Link
          to="/local"
          search={{ continuar: false, cpu: false }}
          className="flex flex-col rounded-2xl border border-line bg-surface p-5"
        >
          <Monitor className="size-5 text-gold" aria-hidden />
          <h2 className="mt-3 font-display text-2xl">Na mesma tela</h2>
          <p className="mt-1 text-sm text-muted">Passem o aparelho. De 1 a 4 nomes em cada time, revezando os lances.</p>
          <span className="mt-auto pt-6 text-gold">Montar a mesa</span>
        </Link>

        <Link
          to="/local"
          search={{ continuar: false, cpu: true }}
          className="flex flex-col rounded-2xl border border-line bg-surface p-5"
        >
          <Cpu className="size-5 text-gold" aria-hidden />
          <h2 className="mt-3 font-display text-2xl">Contra o computador</h2>
          <p className="mt-1 text-sm text-muted">Você e, se quiser, parceiros no mesmo lado. O outro time joga sozinho.</p>
          <span className="mt-auto pt-6 text-gold">Desafiar</span>
        </Link>
      </div>

      <details className="mt-8 rounded-2xl border border-line bg-surface p-5">
        <summary className="cursor-pointer font-medium">Como funciona a vez</summary>
        <ul className="mt-3 flex list-disc flex-col gap-2 pl-5 text-muted">
          <li>As regras são as do xadrez: roque, en passant, promoção, xeque-mate e afogamento.</li>
          <li>O exército é do time. Na sua vez, você move qualquer peça da sua cor.</li>
          <li>Depois do lance, joga o outro time. Dentro do time, os lugares se revezam: 1º, 2º, 3º, 4º.</li>
          <li>Lugar vazio é pulado. Se o time tiver uma pessoa só, ela joga todos os lances dele.</li>
          <li>Se quem está na vez sumir por um tempo, um parceiro do mesmo time pode fazer aquele lance.</li>
        </ul>
      </details>
    </Shell>
  );
}
