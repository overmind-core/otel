import { type CSSProperties, type PointerEvent as ReactPointerEvent, useEffect, useId, useMemo, useRef, useState } from "react"
import { useInfiniteQuery, useQuery } from "@tanstack/react-query"
import { Link, useParams } from "@tanstack/react-router"
import { ArrowUpRightIcon, ChevronDownIcon, ChevronUpIcon, WrenchIcon } from "lucide-react"
import { cn } from "cn"

import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import type { SignalEvent, SignalEvidence } from "@/gen/v1/signals_pb"
import { errorMessage } from "@/lib/error"
import { formatCost, formatDuration, formatTokens, structJson } from "@/lib/format"
import { useRovingRows } from "@/lib/roving-rows"
import type { SignalsSearch } from "@/lib/page-search"
import { signalEventsQuery, signalInsightsQuery, traceQuery } from "@/lib/queries"

function listTime(ms: bigint) {
  const value = Number(ms)
  if (!Number.isFinite(value) || value <= 0) return "—"
  return new Intl.DateTimeFormat(undefined, {
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    month: "short",
  }).format(value)
}

function valueText(value: unknown): string {
  if (value === null || value === undefined) return "—"
  if (typeof value === "number") return Number.isInteger(value) ? value.toLocaleString() : String(value)
  if (typeof value === "string" || typeof value === "boolean") return String(value)
  if (typeof value === "object" && !Array.isArray(value)) {
    return Object.entries(value)
      .map(([key, item]) => `${key}: ${valueText(item)}`)
      .join(" · ")
  }
  return JSON.stringify(value)
}

function fieldLabel(value: string) {
  return value.replaceAll("_", " ").replace(/^./, (first) => first.toUpperCase())
}

const COLUMNS = [
  { id: "event", label: "Event" },
  { id: "signal", label: "Signal" },
  { id: "severity", label: "Severity" },
  { id: "occurred", label: "Occurred" },
] as const

export function SignalEventsPanel({
  selection,
  onSelectionChange,
  service,
  selectedType,
  sinceMs,
  unseenOnly = false,
  markingSeen = false,
  onMarkSeen,
}: {
  selection: SignalsSearch
  onSelectionChange: (patch: Partial<SignalsSearch>) => void
  service: string
  selectedType: string | null
  sinceMs: bigint
  unseenOnly?: boolean
  markingSeen?: boolean
  onMarkSeen?: (id: string) => void
}) {
  const panelId = useId()
  const container = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLElement>(null)
  const [panelWidth, setPanelWidth] = useState(432)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [maximumWidth, setMaximumWidth] = useState(800)
  useEffect(() => {
    const element = container.current
    if (!element) return
    const measure = () => {
      if (element.clientWidth) setMaximumWidth(Math.max(320, element.clientWidth - 304))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  const width = Math.min(panelWidth, maximumWidth)
  const selectedId = selection.event
  const setSelectedId = (event: string) => onSelectionChange({ call: undefined, event })
  const tableContainer = useRef<HTMLDivElement>(null)
  const insights = useQuery(signalInsightsQuery(selection.days ?? 30, service || undefined))
  const query = useInfiniteQuery(
    signalEventsQuery({
      serviceName: service || undefined,
      signalType: selectedType || undefined,
      sinceMs,
      unseenOnly,
      untilMs: selection.signalEnd ? BigInt(Date.parse(`${selection.signalEnd}T00:00:00Z`) + 86400000) : undefined,
    }),
  )
  const titleByType = useMemo(
    () => new Map((insights.data?.insights ?? []).map((insight) => [insight.signalType, insight.title])),
    [insights.data],
  )
  const loadedEvents = useMemo(() => query.data?.pages.flatMap((page) => page.events) ?? [], [query.data])
  const sortKey = selection.eventSort ?? "occurred"
  const direction = selection.eventDirection ?? "desc"
  const events = useMemo(
    () =>
      [...loadedEvents].sort((a, b) => {
        const severity: Record<string, number> = { high: 2, low: 0, medium: 1 }
        const comparison =
          sortKey === "occurred"
            ? Number(a.occurredAtMs - b.occurredAtMs)
            : sortKey === "severity"
              ? (severity[a.severity] ?? -1) - (severity[b.severity] ?? -1)
              : sortKey === "signal"
                ? (titleByType.get(a.signalType) ?? a.signalType).localeCompare(
                    titleByType.get(b.signalType) ?? b.signalType,
                  )
                : a.message.localeCompare(b.message)
        return direction === "asc" ? comparison : -comparison
      }),
    [loadedEvents, sortKey, direction, titleByType],
  )
  const pageEvents = events.slice((page - 1) * pageSize, page * pageSize)
  const { bodyRef, bindRow } = useRovingRows(pageEvents.length, pageEvents.map((event) => event.id).join("\n"))
  const requestedEvent = events.find((event) => event.id === selectedId)
  const selectedEvent = pageEvents.find((event) => event.id === selectedId) ?? pageEvents[0]
  useEffect(() => {
    if (selectedId && requestedEvent) setPage(Math.floor(events.indexOf(requestedEvent) / pageSize) + 1)
  }, [selectedId, requestedEvent, events, pageSize])
  useEffect(() => {
    if (selectedId && !requestedEvent && query.hasNextPage && !query.isFetchingNextPage && !query.isError)
      void query.fetchNextPage()
  }, [selectedId, requestedEvent, query.hasNextPage, query.isFetchingNextPage, query.isError, query.fetchNextPage])
  const selectedIndex = pageEvents.findIndex((event) => event.id === selectedEvent?.id)
  useEffect(() => {
    if (selectedId && selectedEvent)
      tableContainer.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: "nearest" })
  }, [selectedId, selectedEvent])
  function step(offset: number) {
    const next = pageEvents[selectedIndex + offset]
    if (next) setSelectedId(next.id)
  }
  const showService = !service && new Set(events.map((event) => event.serviceName)).size > 1
  const totalCount = selection.signalEnd
    ? events.length + (query.hasNextPage ? pageSize : 0)
    : Number(query.data?.pages[0]?.totalCount ?? events.length)
  async function changePage(nextPage: number) {
    if (nextPage < 1) return
    let loaded = events.length
    let more = query.hasNextPage
    while (loaded < (nextPage - 1) * pageSize + 1 && more) {
      const result = await query.fetchNextPage()
      loaded = result.data?.pages.flatMap((part) => part.events).length ?? loaded
      more = Boolean(result.hasNextPage)
    }
    if (loaded < (nextPage - 1) * pageSize + 1) return
    setPage(nextPage)
    onSelectionChange({ call: undefined, event: undefined })
  }
  function toggleSort(id: (typeof COLUMNS)[number]["id"]) {
    const nextDirection = sortKey === id && direction === "desc" ? "asc" : "desc"
    onSelectionChange({
      event: selection.event ?? selectedEvent?.id,
      eventDirection: id === "occurred" && nextDirection === "desc" ? undefined : nextDirection,
      eventSort: id === "occurred" ? undefined : id,
    })
  }

  return (
    <div
      aria-label="Signal events"
      className="@container/run-log flex min-w-0 flex-col gap-2 overflow-hidden rounded-md border border-border bg-card p-3"
      ref={container}
      role="region"
    >
      {query.isPending ? (
        <div className="grid gap-2 p-4">
          {Array.from({ length: 5 }, (_, index) => (
            <Skeleton className="h-14" key={index} />
          ))}
        </div>
      ) : query.isError ? (
        <div className="flex items-center gap-3 p-4 text-sm" role="alert">
          <span className="text-destructive">{errorMessage(query.error)}</span>
          <Button onClick={() => void query.refetch()} size="xs" type="button" variant="secondary">
            Retry
          </Button>
        </div>
      ) : events.length === 0 ? (
        <p className="px-1 py-10 text-center text-sm text-muted-foreground">No signal events match these filters.</p>
      ) : (
        <div className={cn("flex min-w-0", selectedEvent && "h-[34rem]")}>
          <div
            className={cn(
              "@container/event-list -ml-3 min-w-0 flex-1 flex-col gap-2",
              selectedEvent ? "hidden @2xl/run-log:flex" : "flex",
            )}
          >
            <div className={cn("flex min-h-0 flex-col", selectedEvent ? "flex-1" : "h-[26rem]")} ref={tableContainer}>
              <div className="min-h-0 flex-1 overflow-auto">
                <Table role="grid">
                  <TableHeader>
                    <TableRow>
                      {COLUMNS.map((column) => (
                        <TableHead key={column.id}>
                          <button
                            className="inline-flex items-center gap-1"
                            onClick={() => toggleSort(column.id)}
                            type="button"
                          >
                            {column.label}
                            {sortKey === column.id ? (
                              <span className="font-mono text-[10px]">{direction === "asc" ? "↑" : "↓"}</span>
                            ) : null}
                          </button>
                        </TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                  <TableBody ref={bodyRef}>
                    {pageEvents.map((event, index) => {
                      const active = event.id === selectedEvent?.id
                      const unseen = event.seenAtMs === undefined
                      return (
                        <TableRow
                          aria-current={active ? "true" : undefined}
                          className={cn(
                            "cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset",
                            active && "bg-wash-raised",
                          )}
                          key={event.id}
                          onClick={() => setSelectedId(event.id)}
                          {...bindRow(index, () => setSelectedId(event.id))}
                        >
                          <TableCell className="max-w-80 whitespace-normal">
                            <div className="flex items-start gap-2">
                              <span
                                className={cn(
                                  "mt-1.5 size-2 shrink-0 rounded-xs",
                                  unseen ? "bg-info" : "border border-border bg-transparent",
                                )}
                                title={unseen ? "Unseen" : "Seen"}
                              />
                              <div className="min-w-0">
                                <span>{event.message}</span>
                                {showService ? (
                                  <div className="text-xs text-muted-foreground">
                                    {event.serviceName || "Unknown service"}
                                  </div>
                                ) : null}
                              </div>
                            </div>
                          </TableCell>
                          <TableCell className="max-w-44 truncate">
                            {titleByType.get(event.signalType) ?? event.signalType}
                          </TableCell>
                          <TableCell
                            className={cn(
                              event.severity === "high"
                                ? "text-destructive"
                                : event.severity === "medium"
                                  ? "text-warning"
                                  : "text-muted-foreground",
                            )}
                          >
                            {fieldLabel(event.severity)}
                          </TableCell>
                          <TableCell className="text-muted-foreground tabular-nums">
                            {listTime(event.occurredAtMs)}
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 px-3 py-2 text-xs text-muted-foreground">
                <span className="tabular-nums">
                  {events.length === 0
                    ? "0"
                    : `${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, events.length)}`}{" "}
                  of {totalCount.toLocaleString()}
                  {query.isFetchingNextPage ? " · Loading…" : ""}
                </span>
                <div className="flex items-center gap-1">
                  {[10, 25, 50].map((size) => (
                    <Button
                      aria-pressed={pageSize === size}
                      key={size}
                      onClick={() => {
                        setPageSize(size)
                        setPage(1)
                        onSelectionChange({ call: undefined, event: undefined })
                      }}
                      size="xs"
                      type="button"
                      variant={pageSize === size ? "secondary" : "ghost"}
                    >
                      {size}
                    </Button>
                  ))}
                  <Button
                    disabled={page <= 1}
                    onClick={() => void changePage(page - 1)}
                    size="xs"
                    type="button"
                    variant="secondary"
                  >
                    Previous
                  </Button>
                  <Button
                    disabled={page * pageSize >= events.length && !query.hasNextPage}
                    onClick={() => void changePage(page + 1)}
                    size="xs"
                    type="button"
                    variant="secondary"
                  >
                    Next
                  </Button>
                </div>
              </div>
            </div>
          </div>
          {selectedEvent ? (
            <>
              <div className="mr-2 -my-3 ml-0 hidden @2xl/run-log:flex">
                <ResizeHandle
                  controls={panelId}
                  label="Event details width"
                  max={maximumWidth}
                  min={320}
                  onReset={() => setPanelWidth(432)}
                  onResize={setPanelWidth}
                  value={width}
                />
              </div>
              <aside
                className="flex w-full min-w-0 animate-in flex-col gap-2 fade-in-0 duration-200 motion-reduce:animate-none @2xl/run-log:w-(--event-panel-width) @2xl/run-log:flex-none"
                id={panelId}
                ref={panel}
                style={{ "--event-panel-width": `${width}px` } as CSSProperties}
              >
                <div className="flex min-h-6 shrink-0 items-center gap-0.5">
                  <span className="min-w-0 flex-1 pl-0.5 text-xs text-muted-foreground tabular-nums">
                    {(page - 1) * pageSize + selectedIndex + 1} of {totalCount}
                  </span>
                  <Button
                    aria-label="Previous event"
                    disabled={selectedIndex <= 0}
                    onClick={() => step(-1)}
                    size="icon-xs"
                    type="button"
                    variant="ghost"
                  >
                    <ChevronUpIcon />
                  </Button>
                  <Button
                    aria-label="Next event"
                    disabled={selectedIndex >= pageEvents.length - 1}
                    onClick={() => step(1)}
                    size="icon-xs"
                    type="button"
                    variant="ghost"
                  >
                    <ChevronDownIcon />
                  </Button>
                </div>
                <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto pr-1.5" key={selectedEvent.id}>
                  <EventDetails
                    event={selectedEvent}
                    markingSeen={markingSeen}
                    onMarkSeen={onMarkSeen}
                    onSelectionChange={onSelectionChange}
                    selection={{ ...selection, event: selectedEvent.id }}
                    title={titleByType.get(selectedEvent.signalType) ?? selectedEvent.signalType}
                  />
                </div>
              </aside>
            </>
          ) : null}
        </div>
      )}
    </div>
  )
}

function ResizeHandle({
  value,
  min,
  max,
  onResize,
  onReset,
  label,
  controls,
}: {
  value: number
  min: number
  max: number
  onResize: (next: number) => void
  onReset: () => void
  label: string
  controls: string
}) {
  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    event.preventDefault()
    const startX = event.clientX
    const start = value
    function move(ev: PointerEvent) {
      onResize(Math.min(max, Math.max(min, start - (ev.clientX - startX))))
    }
    function up() {
      window.removeEventListener("pointermove", move)
      window.removeEventListener("pointerup", up)
    }
    window.addEventListener("pointermove", move)
    window.addEventListener("pointerup", up)
  }
  return (
    <div
      aria-controls={controls}
      aria-label={label}
      aria-orientation="vertical"
      aria-valuemax={max}
      aria-valuemin={min}
      aria-valuenow={Math.round(value)}
      className="w-1.5 cursor-col-resize rounded-full bg-border/70 hover:bg-foreground/30"
      onDoubleClick={onReset}
      onPointerDown={onPointerDown}
      role="separator"
    />
  )
}

function signalHeadline(event: SignalEvent) {
  const fields: Record<string, [string, string, (value: number) => string]> = {
    errors: ["error_span_count", "failed spans", valueText],
    excessive_llm_calls: ["llm_call_count", "model calls", valueText],
    high_cost: ["total_cost_usd", "measured cost", formatCost],
    high_tokens: ["total_tokens", "tokens used", (value) => formatTokens(BigInt(Math.round(value)))],
    low_score: ["lowest_score", "lowest score", (value) => value.toFixed(2)],
    slow_trace: ["duration_ms", "wall-clock duration", evidenceDuration],
    tool_errors: ["tool_error_count", "failed tool calls", valueText],
    tool_loop: ["max_tool_calls", "calls to the same tool", valueText],
  }
  const field = fields[event.signalType]
  if (!field) return null
  const value = structJson(event.details?.measurements)[field[0]]
  return typeof value === "number" && Number.isFinite(value) ? { label: field[1], value: field[2](value) } : null
}

function EventDetails({
  event,
  title,
  selection,
  onSelectionChange,
  markingSeen,
  onMarkSeen,
}: {
  event: SignalEvent
  title: string
  selection: SignalsSearch
  onSelectionChange: (patch: Partial<SignalsSearch>) => void
  markingSeen: boolean
  onMarkSeen?: (id: string) => void
}) {
  const { projectId } = useParams({ from: "/$projectId" })
  const details = event.details
  const evidence = details?.evidence ?? []
  const selectedCall =
    evidence.find((item) => `${item.traceId}:${item.spanId}` === selection.call) ??
    evidence.find((item) => item.status === "error") ??
    evidence.reduce<SignalEvidence | undefined>(
      (best, item) => (!best || item.durationMs > best.durationMs ? item : best),
      undefined,
    )
  const traceId = selectedCall?.traceId || event.traceId || details?.traceIds[0]
  const headline = signalHeadline(event)
  const errorEvent = event.signalType === "errors" || event.signalType === "tool_errors"
  const failedCall = details?.evidence.find((item) => item.status === "error")
  const unseen = event.seenAtMs === undefined
  return (
    <div aria-label="Event details" className="min-w-0" role="region">
      <div className="flex min-w-0 flex-col gap-3">
        <div className="flex min-w-0 flex-col gap-2">
          <div className="flex h-6 min-w-0 items-center gap-2">
            <h3 className="min-w-0 flex-1 truncate text-[13px] leading-tight font-medium tracking-[-0.01em]">
              {title}
            </h3>
            {unseen && onMarkSeen ? (
              <Button
                disabled={markingSeen}
                onClick={() => onMarkSeen(event.id)}
                size="xs"
                type="button"
                variant="secondary"
              >
                Mark seen
              </Button>
            ) : null}
            {traceId ? (
              <Button asChild className="shrink-0" size="xs" variant="secondary">
                <Link params={{ projectId, traceId }} to="/$projectId/traces/$traceId">
                  View trace
                  <ArrowUpRightIcon className="size-3" />
                </Link>
              </Button>
            ) : null}
          </div>
          {headline ? (
            <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-1 pt-1">
              <span className="text-2xl leading-none font-medium tabular-nums">{headline.value}</span>
              <span className="text-[13px] leading-none text-muted-foreground">{headline.label}</span>
            </div>
          ) : null}
          <p className="text-[13px] leading-[18px] text-muted-foreground">
            {errorEvent && failedCall ? (
              <>
                <span className="font-medium text-foreground">{failedCall.tool || failedCall.name}</span> failed after{" "}
                {evidenceDuration(failedCall.durationMs)}.
              </>
            ) : (
              event.message
            )}
          </p>
          {details?.why ? <p className="text-xs leading-5 text-foreground">{details.why}</p> : null}
        </div>
        {details && details.evidence.length > 0 ? (
          <EvidenceInspector
            errorEvent={errorEvent}
            evidence={details.evidence}
            onSelectCall={(call) => onSelectionChange({ call: `${call.traceId}:${call.spanId}`, event: event.id })}
            primaryTraceId={traceId}
            selectedCall={selectedCall}
            truncated={details.evidenceTruncated}
          />
        ) : null}
      </div>
    </div>
  )
}

function evidenceDuration(ms: number) {
  return Number.isFinite(ms) && ms >= 0 ? formatDuration(BigInt(Math.round(ms * 1e6))) : "—"
}

function EvidenceInspector({
  selectedCall,
  onSelectCall,
  evidence,
  truncated,
  errorEvent,
  primaryTraceId,
}: {
  selectedCall: SignalEvidence | undefined
  onSelectCall: (call: SignalEvidence) => void
  evidence: SignalEvidence[]
  truncated: boolean
  errorEvent: boolean
  primaryTraceId?: string
}) {
  const setPicked = (index: number) => onSelectCall(evidence[index]!)
  const [expanded, setExpanded] = useState(false)
  const [body, setBody] = useState("error")
  const refs = useRef<Map<number, HTMLButtonElement>>(new Map())
  const selectedIndex = Math.max(0, evidence.indexOf(selectedCall!))
  const selected = evidence[selectedIndex]!
  const largest = Math.max(0, ...evidence.map((item) => item.durationMs))
  const visible = expanded
    ? evidence.map((_, index) => index)
    : [0, 1, selectedIndex > 2 ? selectedIndex : 2].filter((index) => index < evidence.length).sort((a, b) => a - b)
  return (
    <section className="grid gap-3" aria-label="Related calls">
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-xs font-medium text-muted-foreground">Related calls</h4>
        <span className="text-muted-foreground tabular-nums">
          {evidence.length}
          {truncated ? "+" : ""}
        </span>
      </div>
      {evidence.length > 1 ? (
        <>
          <div className="flex justify-between text-xs text-muted-foreground">
            <span>Call</span>
            <span>Duration</span>
          </div>
          <ul className="m-0 flex list-none flex-col gap-px p-0">
            {visible.map((index) => {
              const item = evidence[index]!
              return (
                <li key={`${item.traceId}:${item.spanId}`}>
                  <button
                    aria-label={`Inspect ${item.reason || item.name}`}
                    aria-pressed={index === selectedIndex}
                    className={cn(
                      "flex h-7 w-full min-w-0 items-center gap-2 rounded-md border-0 px-1.5 text-left text-[13px] leading-4 transition-colors duration-150 ease-out focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none motion-reduce:transition-none",
                      index === selectedIndex ? "bg-wash-raised" : "hover:bg-wash-subtle",
                    )}
                    onClick={() => setPicked(index)}
                    onKeyDown={(event) => {
                      const position = visible.indexOf(index)
                      const next =
                        event.key === "Home"
                          ? visible[0]
                          : event.key === "End"
                            ? visible.at(-1)
                            : event.key === "ArrowDown"
                              ? visible[position + 1]
                              : event.key === "ArrowUp"
                                ? visible[position - 1]
                                : undefined
                      if (next === undefined) return
                      event.preventDefault()
                      setPicked(next)
                      refs.current.get(next)?.focus()
                    }}
                    ref={(element) => {
                      if (element) refs.current.set(index, element)
                      else refs.current.delete(index)
                    }}
                    type="button"
                  >
                    {(!item.model || item.tool) && (
                      <WrenchIcon
                        className={cn(
                          "size-3.5 shrink-0",
                          item.status === "error" ? "text-destructive" : "text-muted-foreground",
                        )}
                      />
                    )}
                    <span className="w-28 min-w-0 shrink-0 truncate">{item.tool || item.model || item.name}</span>
                    <span aria-hidden="true" className="h-2 min-w-0 flex-1 overflow-hidden rounded-xs bg-wash-subtle">
                      <span
                        className={cn(
                          "block h-full rounded-xs",
                          item.status === "error" ? "bg-destructive" : item.model && !item.tool ? "bg-info" : "bg-success",
                        )}
                        style={{ width: `${largest > 0 ? Math.max(2, (item.durationMs / largest) * 100) : 0}%` }}
                      />
                    </span>
                    <span
                      className={cn("w-11 shrink-0 text-right tabular-nums", item.status === "error" && "text-destructive")}
                    >
                      {evidenceDuration(item.durationMs)}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        </>
      ) : null}
      {evidence.length > 3 ? (
        <Button
          className="w-fit"
          onClick={() => {
            setExpanded(!expanded)
            if (expanded && selectedIndex > 2) setPicked(0)
          }}
          size="xs"
          type="button"
          variant="ghost"
        >
          {expanded ? "Show fewer" : `Show ${evidence.length - 3} more evidence`}
        </Button>
      ) : null}
      <EvidenceDetail
        body={body}
        errorEvent={errorEvent}
        evidence={selected}
        key={`${selected.traceId}:${selected.spanId}`}
        onBodyChange={setBody}
        primaryTraceId={primaryTraceId}
      />
    </section>
  )
}

function EvidenceDetail({
  body,
  onBodyChange,
  evidence,
  errorEvent,
  primaryTraceId,
}: {
  body: string
  onBodyChange: (body: string) => void
  evidence: SignalEvidence
  errorEvent: boolean
  primaryTraceId?: string
}) {
  const { projectId } = useParams({ from: "/$projectId" })
  const failed = evidence.status === "error" || errorEvent
  const trace = useQuery({
    ...traceQuery(evidence.traceId),
    enabled: Boolean(evidence.traceId),
  })
  const span = trace.data?.spans.find((item) => item.spanId === evidence.spanId)
  const input = evidence.input
  const output = evidence.output
  const errorBody = evidence.statusMessage || span?.statusMessage || (trace.isFetching ? "Loading captured error details…" : "")
  const sections = [
    ...(input !== undefined ? [{ id: "input", label: "Input", value: input }] : []),
    ...(output !== undefined ? [{ id: "output", label: "Output", value: output }] : []),
    ...(failed && errorBody ? [{ id: "error", label: "Error", value: errorBody }] : []),
  ]
  const open = sections.find((section) => section.id === body) ?? sections.at(-1)
  const facts = [
    { label: "Duration", value: evidenceDuration(evidence.durationMs) },
    ...(evidence.tokens !== undefined ? [{ label: "Tokens", value: formatTokens(evidence.tokens) }] : []),
    ...(evidence.cost !== undefined ? [{ label: "Cost", value: formatCost(evidence.cost) }] : []),
    ...(evidence.model ? [{ label: "Model", value: evidence.model }] : []),
  ]
  return (
    <div
      aria-label="Call details"
      className="flex min-w-0 animate-in flex-col gap-2.5 rounded-md bg-wash-subtle px-3 pt-2 pb-2.5 fade-in-0 duration-150 motion-reduce:animate-none"
      role="region"
    >
      <div className="flex min-h-5.5 min-w-0 items-center gap-1.5">
        {evidence.model && !evidence.tool ? (
          <span className="truncate font-mono text-xs">{evidence.model}</span>
        ) : (
          <>
            <WrenchIcon className="size-3.5 shrink-0 text-muted-foreground" />
            <span className="min-w-0 truncate text-[13px] leading-tight font-medium tracking-[-0.01em]">
              {evidence.tool || evidence.name}
            </span>
          </>
        )}
        {failed ? <span className="ml-auto text-xs text-destructive">Failed</span> : null}
      </div>
      <dl className="m-0 flex flex-wrap gap-x-5 gap-y-2">
        {facts.map((fact) => (
          <div className="flex min-w-0 flex-col gap-1" key={fact.label}>
            <dt className="text-[11px] leading-none text-muted-foreground">{fact.label}</dt>
            <dd className="text-[13px] leading-none break-words tabular-nums">{fact.value}</dd>
          </div>
        ))}
      </dl>
      {trace.isError ? (
        <div className="flex items-center gap-2 text-xs" role="alert">
          <span className="text-muted-foreground">Could not load full call details.</span>
          <Button onClick={() => void trace.refetch()} size="xs" type="button" variant="secondary">
            Retry
          </Button>
        </div>
      ) : null}
      {evidence.reason && !failed ? <p className="text-xs leading-5 text-muted-foreground">{evidence.reason}</p> : null}
      {open ? (
        <div className="flex min-w-0 flex-col gap-1.5 border-t border-border/70 pt-2">
          <div
            aria-label="Call payload"
            className="inline-flex w-fit items-center gap-0.5 rounded-full bg-wash-raised p-0.5"
            role="group"
          >
            {sections.map((section) => (
              <button
                aria-pressed={open.id === section.id}
                className={cn(
                  "h-5 cursor-pointer rounded-full border-0 px-2 text-xs leading-none font-medium transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none motion-reduce:transition-none",
                  open.id === section.id ? "bg-card text-foreground" : "text-muted-foreground hover:text-foreground",
                )}
                key={section.id}
                onClick={() => onBodyChange(section.id)}
                type="button"
              >
                {section.label}
              </button>
            ))}
          </div>
          <pre className="max-h-40 overflow-auto rounded-sm border border-border/70 bg-code-surface p-2.5 font-mono text-xs break-words whitespace-pre-wrap text-code-fg">
            {open.value}
          </pre>
        </div>
      ) : null}
      {evidence.traceId && evidence.traceId !== primaryTraceId ? (
        <Link
          className="inline-flex w-fit items-center gap-1 text-xs text-muted-foreground hover:text-foreground hover:underline"
          params={{ projectId, traceId: evidence.traceId }}
          to="/$projectId/traces/$traceId"
        >
          View trace
          <ArrowUpRightIcon className="size-3" />
        </Link>
      ) : null}
    </div>
  )
}
