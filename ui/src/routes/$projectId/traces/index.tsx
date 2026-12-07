import { useEffect, useRef } from "react"
import { useInfiniteQuery } from "@tanstack/react-query"
import { createFileRoute, useNavigate, useParams, useSearch } from "@tanstack/react-router"

import { Filters } from "@/components/filters"
import { TracePanel } from "@/components/trace-panel"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import type { SpanRow } from "@/gen/v1/trace_pb"
import { errorMessage } from "@/lib/error"
import { formatDuration, formatTime } from "@/lib/format"
import { tracesQuery } from "@/lib/queries"

export const Route = createFileRoute("/$projectId/traces/")({
  component: TracesPage,
})

function TracesPage() {
  const { projectId } = useParams({ from: "/$projectId/traces" })
  const search = useSearch({ from: "/$projectId/traces" })
  const navigate = useNavigate({ from: "/$projectId/traces" })
  const traces = useInfiniteQuery(tracesQuery(search))
  const rows = traces.data?.pages.flatMap((page) => page.rows) ?? []
  const total = traces.data?.pages[0]?.totalCount
  const traceIds = rows.flatMap((row) => (row.span?.traceId ? [row.span.traceId] : []))
  const selectedId = search.trace ?? traceIds[0]
  const slowAt = percentile(rows.map((row) => row.span?.durationNs ?? 0n), 0.75)
  const selectedRow = useRef<HTMLButtonElement>(null)
  const pendingStep = useRef(false)
  const listKey = traceIds.join("\0")

  function openTrace(traceId: string) {
    if (traceId === search.trace) return
    void navigate({
      search: (prev) => ({ ...prev, trace: traceId }),
      replace: true,
      resetScroll: false,
    })
  }

  function openSelected() {
    if (!selectedId) return
    void navigate({
      to: "/$projectId/traces/$traceId",
      params: { projectId, traceId: selectedId },
      search: (prev) => prev,
    })
  }

  function moveSelection(delta: 1 | -1) {
    if (traceIds.length === 0) return
    const index = selectedId ? traceIds.indexOf(selectedId) : -1
    if (index < 0) {
      const fallback = delta > 0 ? traceIds[0] : traceIds[traceIds.length - 1]
      if (fallback) openTrace(fallback)
      return
    }
    let nextIndex = index + delta
    while (nextIndex >= 0 && nextIndex < traceIds.length && traceIds[nextIndex] === selectedId) {
      nextIndex += delta
    }
    const next = traceIds[nextIndex]
    if (next) {
      pendingStep.current = false
      openTrace(next)
      return
    }
    if (delta > 0 && traces.hasNextPage && !traces.isFetchingNextPage) {
      pendingStep.current = true
      void traces.fetchNextPage()
    }
  }

  useEffect(() => {
    selectedRow.current?.scrollIntoView({ block: "nearest" })
  }, [selectedId])

  useEffect(() => {
    if (!pendingStep.current || traces.isFetchingNextPage) return
    const index = selectedId ? traceIds.indexOf(selectedId) : -1
    const next = traceIds[index + 1]
    if (next && next !== selectedId) {
      pendingStep.current = false
      openTrace(next)
      return
    }
    if (!traces.hasNextPage) pendingStep.current = false
  }, [listKey, selectedId, traces.hasNextPage, traces.isFetchingNextPage])

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey || event.isComposing || event.defaultPrevented) return
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp" && event.key !== "Enter") return
      if (ignoresTraceKeys(event.target)) return
      if (event.key === "Enter") {
        if (event.repeat || ignoresOpenKey(event.target)) return
        event.preventDefault()
        openSelected()
        return
      }
      event.preventDefault()
      moveSelection(event.key === "ArrowDown" ? 1 : -1)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  })

  return (
    <main className="flex h-[calc(100svh-3.5rem)] flex-col bg-background">
      <Filters />
      {traces.isPending ? (
        <div className="grid gap-2 p-4">
          {Array.from({ length: 8 }, (_, index) => (
            <Skeleton key={index} className="h-12 w-full" />
          ))}
        </div>
      ) : traces.isError ? (
        <p className="p-6 text-sm text-destructive">{errorMessage(traces.error)}</p>
      ) : rows.length === 0 ? (
        <p className="prose-body p-6 text-sm text-muted-foreground">No traces match these filters.</p>
      ) : (
        <div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-[17.5rem_minmax(0,1fr)]">
          <aside className="flex max-h-[38vh] min-h-0 flex-col border-b border-border/70 bg-card md:max-h-none md:border-r md:border-b-0">
            <ul className="min-h-0 flex-1 overflow-y-auto">
              {rows.map((row) => {
                const traceId = row.span?.traceId
                if (!traceId || !row.span) return null
                const selected = traceId === selectedId
                const word = traceWord(row, slowAt)
                return (
                  <li key={row.span.spanId || traceId}>
                    <button
                      type="button"
                      ref={selected ? selectedRow : undefined}
                      data-trace-row=""
                      onClick={() => openTrace(traceId)}
                      aria-current={selected ? "true" : undefined}
                      className={`grid w-full grid-cols-[minmax(0,1fr)_auto] gap-x-3 border-b border-border/70 border-l-2 px-3 py-2.5 text-left transition-colors duration-150 ${
                        selected ? "border-l-foreground bg-wash-raised" : "border-l-transparent hover:bg-wash-subtle"
                      }`}
                    >
                      <span className="truncate text-sm font-medium text-foreground">{row.span.name}</span>
                      <span className="font-mono text-xs text-foreground">{formatDuration(row.span.durationNs)}</span>
                      <span className="truncate text-xs text-muted-foreground">
                        {row.usage?.model || row.span.serviceName || "unknown"} · {formatTime(row.span.startTimeNs)}
                      </span>
                      <span
                        className={`text-right text-xs ${
                          word === "Error"
                            ? "text-destructive"
                            : word === "Slow"
                              ? "text-warning"
                              : "text-success"
                        }`}
                      >
                        {word === "Error" ? "×" : word === "Slow" ? "△" : "✓"} {word}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
            <div className="flex items-center justify-between gap-2 border-t border-border/70 bg-card px-4 py-2 text-xs text-muted-foreground">
              <span>
                {rows.length.toLocaleString()}
                {total !== undefined ? ` of ${total.toLocaleString()}` : ""}
              </span>
              {traces.hasNextPage ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="xs"
                  disabled={traces.isFetchingNextPage}
                  onClick={() => void traces.fetchNextPage()}
                >
                  {traces.isFetchingNextPage ? "Loading…" : "Load more"}
                </Button>
              ) : null}
            </div>
          </aside>
          {selectedId ? (
            <div className="min-h-0 min-w-0">
              <TracePanel key={selectedId} traceId={selectedId} />
            </div>
          ) : null}
        </div>
      )}
    </main>
  )
}

function traceWord(row: SpanRow, slowAt: bigint): string {
  if (row.span?.statusCode === 2) return "Error"
  if ((row.span?.durationNs ?? 0n) >= slowAt && slowAt > 0n) return "Slow"
  return "OK"
}

function ignoresTraceKeys(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  const tag = target.tagName
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true
  return Boolean(
    target.closest(
      "[data-slot='select-trigger'], [data-slot='select-content'], [role='combobox'], [role='listbox'], [role='option'], [role='menu'], [role='menuitem'], [role='tab'], [role='tablist'], [role='separator']",
    ),
  )
}

function ignoresOpenKey(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target.closest("[data-trace-row]")) return false
  return Boolean(target.closest("a, button, [role='button'], [role='link']"))
}

function percentile(values: bigint[], ratio: number): bigint {
  if (values.length === 0) return 0n
  const sorted = [...values].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
  return sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * ratio))] ?? 0n
}
