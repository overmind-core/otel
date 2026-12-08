import { useInfiniteQuery } from "@tanstack/react-query"
import { Outlet, createFileRoute, stripSearchParams, useParams } from "@tanstack/react-router"
import { ActivityIcon } from "lucide-react"

import { Filters } from "@/components/filters"
import { TracesTable } from "@/components/traces-table"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { errorMessage } from "@/lib/error"
import { tracesQuery } from "@/lib/queries"
import { parseTracesSearch, type Order, type TracesSearch } from "@/lib/search"

export const Route = createFileRoute("/$projectId/traces")({
  validateSearch: parseTracesSearch,
  search: {
    middlewares: [
      stripSearchParams({
        range: "24h",
        order: "start",
        status: "any",
        asc: false,
        llm: false,
      }),
    ],
  },
  component: TracesLayout,
})

function TracesLayout() {
  const { projectId } = Route.useParams()
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  const params = useParams({ strict: false })
  const openId = typeof params.traceId === "string" ? params.traceId : undefined
  const traces = useInfiniteQuery(tracesQuery(search))
  const rows = traces.data?.pages.flatMap((page) => page.rows) ?? []
  const total = traces.data?.pages[0]?.totalCount
  const filtering = hasFilters(search)

  function update(patch: Partial<TracesSearch>) {
    void navigate({
      search: (prev) => ({ ...prev, ...patch }),
      replace: true,
      resetScroll: false,
    })
  }

  function onSort(next: Order) {
    if ((search.order ?? "start") === next) {
      update({ asc: search.asc ? undefined : true })
      return
    }
    update({ asc: undefined, order: next === "start" ? undefined : next })
  }

  function openTrace(traceId: string) {
    void navigate({
      to: "/$projectId/traces/$traceId",
      params: { projectId, traceId },
      search: (prev) => prev,
    })
  }

  function closeTrace() {
    void navigate({
      to: "/$projectId/traces",
      params: { projectId },
      search: (prev) => prev,
    })
  }

  return (
    <main className="flex h-[calc(100svh-3.5rem)] flex-col bg-background">
      <div className="flex items-center gap-2 border-b border-border/70 bg-card px-4 py-3">
        <span className="inline-flex size-6 items-center justify-center rounded-md bg-wash-raised">
          <ActivityIcon className="size-3.5 text-muted-foreground" />
        </span>
        <div className="min-w-0">
          <h1 className="text-sm font-semibold tracking-tight text-foreground">Tracing</h1>
          <p className="text-xs text-muted-foreground">Explore and inspect traces.</p>
        </div>
      </div>
      <Filters />
      {traces.isPending ? (
        <div className="grid gap-2 p-4">
          {Array.from({ length: 8 }, (_, index) => (
            <Skeleton className="h-10 w-full" key={index} />
          ))}
        </div>
      ) : traces.isError ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center" role="alert">
          <p className="text-sm text-destructive">{errorMessage(traces.error)}</p>
          <Button onClick={() => void traces.refetch()} size="sm" type="button" variant="secondary">
            Retry
          </Button>
        </div>
      ) : rows.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 px-4 py-12 text-center">
          <p className="text-sm font-medium text-foreground">{filtering ? "No matching traces" : "No traces yet"}</p>
          <p className="max-w-md text-sm text-muted-foreground">
            {filtering
              ? "No traces match these filters."
              : "Ingest traces to see names, status, duration, tokens, and cost here."}
          </p>
          {filtering ? (
            <Button
              className="mt-2"
              onClick={() => void navigate({ search: {}, replace: true })}
              size="sm"
              type="button"
              variant="secondary"
            >
              Clear filters
            </Button>
          ) : null}
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 overflow-auto">
            <TracesTable
              ascending={search.asc === true}
              onOpen={openTrace}
              onSort={onSort}
              order={search.order ?? "start"}
              rows={rows}
              selectedId={openId}
            />
          </div>
          <div className="flex items-center justify-between gap-2 border-t border-border/70 bg-card px-4 py-2 text-xs text-muted-foreground">
            <span className="tabular-nums">
              {rows.length.toLocaleString()}
              {total !== undefined ? ` of ${Number(total).toLocaleString()}` : ""}
            </span>
            {traces.hasNextPage ? (
              <Button
                disabled={traces.isFetchingNextPage}
                onClick={() => void traces.fetchNextPage()}
                size="xs"
                type="button"
                variant="secondary"
              >
                {traces.isFetchingNextPage ? "Loading…" : "Load more"}
              </Button>
            ) : null}
          </div>
        </div>
      )}
      {openId ? (
        <Sheet
          modal={false}
          onOpenChange={(next) => {
            if (!next) closeTrace()
          }}
          open
        >
          <SheetContent
            className="w-[min(72rem,94vw)] gap-0 overflow-hidden p-0 data-[state=closed]:pointer-events-none sm:max-w-none"
            onEscapeKeyDown={() => {
              const traceId = openId
              closeTrace()
              window.setTimeout(() => {
                if (!traceId) return
                document
                  .querySelector<HTMLElement>(`tr[data-trace-id="${CSS.escape(traceId)}"]`)
                  ?.focus()
              }, 0)
            }}
            onInteractOutside={(event) => event.preventDefault()}
            onPointerDownOutside={(event) => event.preventDefault()}
            overlay={false}
            side="right"
          >
            <SheetTitle className="sr-only">Trace detail</SheetTitle>
            <SheetDescription className="sr-only">Spans, timings, and payloads for the selected trace.</SheetDescription>
            <div className="min-h-0 flex-1 overflow-hidden">
              <Outlet />
            </div>
          </SheetContent>
        </Sheet>
      ) : (
        <Outlet />
      )}
    </main>
  )
}

function hasFilters(search: TracesSearch) {
  return Boolean(
    search.q ||
      search.service ||
      search.model ||
      search.status ||
      (search.range && search.range !== "24h") ||
      search.dur ||
      search.cost ||
      search.tok ||
      search.llm ||
      search.order ||
      search.asc,
  )
}
