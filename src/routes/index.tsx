import { createFileRoute } from "@tanstack/react-router";
import { QuickDrop } from "@/components/quickdrop/quick-drop";

export const Route = createFileRoute("/")({ component: Home });

function Home() {
  return <QuickDrop />;
}
