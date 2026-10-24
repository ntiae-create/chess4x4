import { createFileRoute } from "@tanstack/react-router";
import { HomeScreen } from "@/components/chess/HomeScreen";

export const Route = createFileRoute("/")({ component: HomeScreen });
