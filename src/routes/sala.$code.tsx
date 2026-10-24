import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { OnlineRoom } from "@/components/chess/OnlineRoom";
import { Shell } from "@/components/chess/Shell";
import { getPlayerId } from "@/lib/chess/player";

export const Route = createFileRoute("/sala/$code")({
  component: SalaPage,
});

function SalaPage() {
  const { code } = Route.useParams();
  const normalized = code.toUpperCase();
  const [playerId, setPlayerId] = useState<string | null>(null);
  useEffect(() => {
    setPlayerId(getPlayerId());
  }, []);
  if (!/^[A-HJ-NP-Z2-9]{5}$/.test(normalized)) {
    return (
      <Shell>
        <p>Esse código não serve. Use as 5 letras da mesa.</p>
      </Shell>
    );
  }
  if (!playerId) {
    return (
      <Shell>
        <p className="text-muted">Abrindo a mesa…</p>
      </Shell>
    );
  }
  return <OnlineRoom code={normalized} playerId={playerId} />;
}
