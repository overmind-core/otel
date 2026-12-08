import { createFileRoute } from "@tanstack/react-router"

export const Route = createFileRoute("/$projectId/traces/")({
  component: () => null,
})
