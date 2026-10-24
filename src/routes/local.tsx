import { createFileRoute } from "@tanstack/react-router";
import { LocalScreen } from "@/components/chess/LocalScreen";

function flag(value: unknown): boolean {
  return value === true || value === "true" || value === "1" || value === 1;
}

export const Route = createFileRoute("/local")({
  validateSearch: (search: Record<string, unknown>) => ({
    continuar: flag(search.continuar),
    cpu: flag(search.cpu),
  }),
  component: LocalPage,
});

function LocalPage() {
  const { continuar, cpu } = Route.useSearch();
  return <LocalScreen resume={continuar} cpu={cpu} />;
}
