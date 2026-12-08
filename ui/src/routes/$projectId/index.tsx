import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { createFileRoute, stripSearchParams } from "@tanstack/react-router"
import { CheckCheckIcon, PlayIcon, PlusIcon } from "lucide-react"

import { CustomSignalDialog } from "@/components/custom-signal-dialog"
import { SignalBreakdown } from "@/components/signal-breakdown"
import { SignalChecksSheet } from "@/components/signal-checks-sheet"
import { SignalEventsPanel } from "@/components/signal-events-panel"
import { SignalsTimePicker } from "@/components/signals-time-picker"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import type { SignalCatalogItem, SignalInsight } from "@/gen/v1/signals_pb"
import { signalClient } from "@/lib/connect"
import { errorMessage } from "@/lib/error"
import { parseSignalsSearch, type SignalsSearch } from "@/lib/page-search"
import { servicesQuery, signalCatalogQuery, signalInsightsQuery, signalsQueryKey } from "@/lib/queries"

export const Route = createFileRoute("/$projectId/")({
  validateSearch: parseSignalsSearch,
  search: {
    middlewares: [stripSearchParams({ days: 30, unseen: false })],
  },
  component: SignalsPage,
})

function windowStartMs(days: number, start?: string) {
  if (start) return Date.parse(`${start}T00:00:00Z`)
  const todayStart = Math.floor(Date.now() / 86_400_000) * 86_400_000
  return todayStart - (days - 1) * 86_400_000
}

function SignalsPage() {
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  const queryClient = useQueryClient()
  const service = search.service ?? ""
  const signalType = search.signal ?? ""
  const unseenOnly = search.unseen === true
  const days = search.days ?? 30
  const [runFeedback, setRunFeedback] = useState<string | null>(null)
  const [builderOpen, setBuilderOpen] = useState(false)
  const [editingItem, setEditingItem] = useState<SignalCatalogItem | null>(null)

  function update(patch: Partial<SignalsSearch>) {
    void navigate({
      search: (prev) => ({ ...prev, ...patch }),
      replace: true,
      resetScroll: false,
    })
  }

  const services = useQuery(servicesQuery())
  const catalog = useQuery(signalCatalogQuery(service || undefined))
  const queryDays = search.signalStart
    ? Math.min(
        365,
        Math.max(1, Math.floor((Date.now() - Date.parse(`${search.signalStart}T00:00:00Z`)) / 86400000) + 1),
      )
    : days
  const insights = useQuery(signalInsightsQuery(queryDays, service || undefined))
  const sinceMs = BigInt(windowStartMs(days, search.signalStart))
  const groups = filterInsights(insights.data?.insights ?? [], search.signalStart, search.signalEnd)
  const catalogItems = catalog.data?.items ?? []

  async function invalidateSignals() {
    await queryClient.invalidateQueries({ queryKey: [...signalsQueryKey()] })
  }

  const runMutation = useMutation({
    mutationFn: () => signalClient.runSignals({}),
    onSuccess: async (res) => {
      const created = Number(res.createdCount)
      setRunFeedback(created > 0 ? `+${created} new` : "Up to date")
      await invalidateSignals()
      window.setTimeout(() => setRunFeedback(null), 3000)
    },
  })

  const markSeenMutation = useMutation({
    mutationFn: (params: { ids?: string[]; markAll?: boolean }) =>
      signalClient.markSignalsSeen({
        ids: params.ids ?? [],
        markAll: params.markAll ?? false,
        serviceName: params.markAll ? service : "",
        signalType: params.markAll ? signalType : "",
      }),
    onSuccess: invalidateSignals,
  })

  function openCreateDialog() {
    setEditingItem(null)
    setBuilderOpen(true)
  }

  function openEditDialog(item: SignalCatalogItem) {
    setEditingItem(item)
    setBuilderOpen(true)
  }

  const serviceNames = services.data?.serviceNames ?? []

  return (
    <main className="flex h-[calc(100svh-3.5rem)] flex-col gap-3 overflow-y-auto bg-background p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-sm font-semibold tracking-tight text-foreground">Signals</h1>
          {serviceNames.length > 1 ? (
            <Select
              onValueChange={(value) =>
                update({
                  call: undefined,
                  event: undefined,
                  service: value === "__all__" ? undefined : value,
                  signal: undefined,
                })
              }
              value={service || "__all__"}
            >
              <SelectTrigger aria-label="Service" className="w-44" size="sm">
                <SelectValue placeholder="All services" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__all__">All services</SelectItem>
                {serviceNames.map((name) => (
                  <SelectItem key={name} value={name}>
                    {name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {runFeedback ? <span className="text-xs text-muted-foreground">{runFeedback}</span> : null}
          <Button
            onClick={() => update({ call: undefined, event: undefined, unseen: unseenOnly ? undefined : true })}
            type="button"
            variant={unseenOnly ? "default" : "secondary"}
          >
            Unseen only
          </Button>
          <Button
            disabled={markSeenMutation.isPending}
            onClick={() => markSeenMutation.mutate({ markAll: true })}
            type="button"
            variant="secondary"
          >
            <CheckCheckIcon />
            Mark all seen
          </Button>
          <Button
            disabled={runMutation.isPending}
            onClick={() => runMutation.mutate()}
            type="button"
            variant="secondary"
          >
            <PlayIcon />
            {runMutation.isPending ? "Checking…" : "Run check"}
          </Button>
          <SignalChecksSheet
            catalogItems={catalogItems}
            onCreateCustom={openCreateDialog}
            onEditCustom={openEditDialog}
            service={service}
          />
          <Button onClick={openCreateDialog} type="button">
            <PlusIcon />
            New signal
          </Button>
        </div>
      </div>

      <Card aria-label="Signals" className="min-w-0 gap-0 overflow-hidden py-0" id="signals-chart" role="region">
        <SignalBreakdown
          days={days}
          error={insights.isError ? errorMessage(insights.error) : undefined}
          insights={groups}
          loading={insights.isPending}
          onDaysChange={(next) =>
            update({
              call: undefined,
              days: next === 30 ? undefined : next,
              event: undefined,
              signalEnd: undefined,
              signalStart: undefined,
            })
          }
          onRetry={() => void insights.refetch()}
          onSelect={(type) =>
            update({
              call: undefined,
              event: undefined,
              signal: signalType === type ? undefined : type,
            })
          }
          selectedType={signalType || null}
          timePicker={
            <SignalsTimePicker
              days={days}
              end={search.signalEnd}
              onDaysChange={(next) =>
                update({
                  call: undefined,
                  days: next === 30 ? undefined : next,
                  event: undefined,
                  signalEnd: undefined,
                  signalStart: undefined,
                })
              }
              onRangeChange={(start, end) =>
                update({
                  call: undefined,
                  event: undefined,
                  signalEnd: end,
                  signalStart: start,
                })
              }
              start={search.signalStart}
            />
          }
        />
      </Card>

      <SignalEventsPanel
        key={`${service}:${signalType}:${unseenOnly}:${sinceMs}`}
        markingSeen={markSeenMutation.isPending}
        onMarkSeen={(id) => markSeenMutation.mutate({ ids: [id] })}
        onSelectionChange={update}
        selectedType={signalType || null}
        selection={search}
        service={service}
        sinceMs={sinceMs}
        unseenOnly={unseenOnly}
      />

      <CustomSignalDialog
        editingItem={editingItem}
        onOpenChange={setBuilderOpen}
        open={builderOpen}
        services={serviceNames}
      />
    </main>
  )
}

function filterInsights(insights: SignalInsight[], start?: string, end?: string) {
  if (!start || !end) return insights
  return insights.map((item) => {
    const dailyCounts = item.dailyCounts.filter((day) => day.date >= start && day.date <= end)
    return {
      ...item,
      dailyCounts,
      totalCount: dailyCounts.reduce((sum, day) => sum + day.count, 0n),
    }
  })
}
