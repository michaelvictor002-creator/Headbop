import { createFileRoute } from "@tanstack/react-router";
import { EditorApp } from "@/components/editor/EditorApp";

export const Route = createFileRoute("/")({
  component: EditorApp,
});
