import { createFileRoute } from "@tanstack/react-router"

import { TracePanel } from "@/components/trace-panel"

export const Route = createFileRoute("/$projectId/traces/$traceId")({
  component: TracePage,
})

function TracePage() {
  const { traceId } = Route.useParams()

  return (
    <div className="flex h-full min-h-0 flex-col">
      <TracePanel traceId={traceId} />
    </div>
  )
}
