import { Link } from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";
import { unlockAudio } from "@/lib/chess/sound";

export function Shell({ children }: { children: ReactNode }) {
  useEffect(() => {
    const unlock = () => void unlockAudio();
    window.addEventListener("pointerdown", unlock, { once: true });
    return () => window.removeEventListener("pointerdown", unlock);
  }, []);

  return (
    <div className="min-h-screen">
      <div className="h-1 bg-gold" />
      <header className="border-b border-line">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-3 py-4 sm:px-4">
          <Link to="/" className="flex items-center gap-3">
            <span className="grid size-11 place-items-center rounded-lg bg-gold font-display text-lg text-gold-ink">4×4</span>
            <span>
              <span className="block font-display text-xl leading-none">Mesa</span>
              <span className="mt-1 block text-xs tracking-widest text-muted uppercase">revezamento</span>
            </span>
          </Link>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl px-3 py-6 sm:px-4 sm:py-8">{children}</main>
      <footer className="mx-auto w-full max-w-6xl px-3 pb-10 text-sm text-muted sm:px-4">
        Peças de Cburnett, licença CC BY-SA, via Lichess.
      </footer>
    </div>
  );
}

export function teamName(team: "w" | "b") {
  return team === "w" ? "Brancas" : "Pretas";
}

export function formatClock(ms: number): string {
  if (ms <= 0) return "0:00";
  const total = Math.ceil(ms / 1000);
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  if (minutes >= 60) {
    const hours = Math.floor(minutes / 60);
    return `${hours}:${String(minutes % 60).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}
