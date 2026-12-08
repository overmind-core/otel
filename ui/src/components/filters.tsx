import { useEffect, useState, type ReactNode } from "react"
import { useQuery, useIsFetching, useQueryClient } from "@tanstack/react-query"
import { useNavigate, useSearch } from "@tanstack/react-router"
import { CalendarIcon, RefreshCwIcon, SlidersHorizontalIcon, XIcon } from "lucide-react"

import { getActiveProjectId } from "@/lib/controlplane"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { modelsQuery, servicesQuery } from "@/lib/queries"
import type { CostFloor, DurationFloor, Range, StatusFilter, TokenFloor, TracesSearch } from "@/lib/search"

const ranges: { value: Range; label: string }[] = [
  { value: "15m", label: "Last 15 min" },
  { value: "1h", label: "Last 1 hour" },
  { value: "24h", label: "Last 24 hours" },
  { value: "7d", label: "Last 7 days" },
  { value: "all", label: "All time" },
]

const statuses: { value: StatusFilter; label: string }[] = [
  { value: "any", label: "Any status" },
  { value: "error", label: "Error" },
  { value: "ok", label: "OK" },
  { value: "unset", label: "Unset" },
]

const durations: { value: DurationFloor; label: string }[] = [
  { value: "250ms", label: "≥ 250 ms" },
  { value: "1s", label: "≥ 1 s" },
  { value: "5s", label: "≥ 5 s" },
  { value: "15s", label: "≥ 15 s" },
  { value: "30s", label: "≥ 30 s" },
]

const costs: { value: CostFloor; label: string }[] = [
  { value: "0.0001", label: "≥ $0.0001" },
  { value: "0.001", label: "≥ $0.001" },
  { value: "0.01", label: "≥ $0.01" },
  { value: "0.1", label: "≥ $0.10" },
  { value: "1", label: "≥ $1" },
]

const tokenFloors: { value: TokenFloor; label: string }[] = [
  { value: "1k", label: "≥ 1k tokens" },
  { value: "4k", label: "≥ 4k tokens" },
  { value: "16k", label: "≥ 16k tokens" },
  { value: "64k", label: "≥ 64k tokens" },
]

export function Filters() {
  const search = useSearch({ from: "/$projectId/traces" })
  const navigate = useNavigate({ from: "/$projectId/traces" })
  const services = useQuery(servicesQuery())
  const models = useQuery(modelsQuery())
  const queryClient = useQueryClient()
  const refreshing = useIsFetching({ queryKey: [getActiveProjectId() ?? "", "traces"] }) > 0
  const [query, setQuery] = useState(search.q ?? "")
  const [rangeOpen, setRangeOpen] = useState(false)
  const range = search.range ?? "24h"

  useEffect(() => {
    setQuery(search.q ?? "")
  }, [search.q])

  useEffect(() => {
    const handle = setTimeout(() => {
      const next = query.trim()
      if (next === (search.q ?? "")) return
      update({ q: next || undefined })
    }, 250)
    return () => clearTimeout(handle)
  }, [query, search.q])

  function update(patch: Partial<TracesSearch>) {
    void navigate({
      search: (prev) => ({ ...prev, ...patch }),
      replace: true,
      resetScroll: false,
    })
  }

  const filtering =
    search.q ||
    search.service ||
    search.model ||
    search.status ||
    search.range ||
    search.order ||
    search.asc ||
    search.dur ||
    search.cost ||
    search.tok ||
    search.llm

  const active = chips(search)

  return (
    <div className="grid gap-3 border-b border-border/70 bg-card px-4 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <Popover onOpenChange={setRangeOpen} open={rangeOpen}>
          <PopoverTrigger asChild>
            <Button aria-label="Change trace time range" type="button" variant="secondary">
              <CalendarIcon />
              {labelOf(ranges, range)}
            </Button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-80 p-3">
            <p className="text-xs font-medium text-muted-foreground">Presets</p>
            <div className="mt-1.5 grid grid-cols-2 gap-1">
              {ranges.map((option) => (
                <button
                  className={`rounded-md border px-2 py-1 text-left text-xs transition-colors ${
                    range === option.value
                      ? "border-primary/50 bg-primary/10 text-primary"
                      : "border-border bg-wash-subtle hover:bg-wash-raised"
                  }`}
                  key={option.value}
                  onClick={() => {
                    update({ range: option.value === "24h" ? undefined : option.value })
                    setRangeOpen(false)
                  }}
                  type="button"
                >
                  {option.label}
                </button>
              ))}
            </div>
          </PopoverContent>
        </Popover>
        <Field label="Search traces" className="min-w-56 flex-1">
          <Input
            aria-label="Search traces"
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search traces…"
            value={query}
          />
        </Field>
        <Field label="Status" className="w-36 shrink-0">
          <Choice
            onChange={(value) => update({ status: value === "any" ? undefined : (value as StatusFilter) })}
            options={statuses}
            placeholder="Any status"
            value={search.status ?? "any"}
          />
        </Field>
        <Popover>
          <PopoverTrigger asChild>
            <Button type="button" variant={active.length > 0 ? "default" : "secondary"}>
              <SlidersHorizontalIcon />
              Filters
              {active.length > 0 ? <span className="font-mono text-xs">{active.length}</span> : null}
            </Button>
          </PopoverTrigger>
          <PopoverContent className="grid w-80 gap-3">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Service" visible>
                <Choice
                  value={search.service ?? "all"}
                  placeholder="All services"
                  onChange={(value) => update({ service: value === "all" ? undefined : value })}
                  options={[
                    { value: "all", label: "All services" },
                    ...(services.data?.serviceNames ?? []).map((name) => ({ value: name, label: name })),
                  ]}
                />
              </Field>
              <Field label="Model" visible>
                <Choice
                  value={search.model ?? "all"}
                  placeholder="All models"
                  onChange={(value) => update({ model: value === "all" ? undefined : value })}
                  options={[
                    { value: "all", label: "All models" },
                    ...(models.data?.models ?? []).map((name) => ({ value: name, label: name })),
                  ]}
                />
              </Field>
              <Field label="Status" visible>
                <Choice
                  value={search.status ?? "any"}
                  placeholder="Any status"
                  onChange={(value) =>
                    update({ status: value === "any" ? undefined : (value as StatusFilter) })
                  }
                  options={statuses}
                />
              </Field>
              <Field label="Calls" visible>
                <Choice
                  value={search.llm ? "llm" : "all"}
                  placeholder="All calls"
                  onChange={(value) => update({ llm: value === "llm" ? true : undefined })}
                  options={[
                    { value: "all", label: "All calls" },
                    { value: "llm", label: "LLM calls" },
                  ]}
                />
              </Field>
              <Field label="Duration" visible>
                <Choice
                  value={search.dur ?? "any"}
                  placeholder="Any duration"
                  onChange={(value) => update({ dur: value === "any" ? undefined : (value as DurationFloor) })}
                  options={[{ value: "any", label: "Any" }, ...durations]}
                />
              </Field>
              <Field label="Cost" visible>
                <Choice
                  value={search.cost ?? "any"}
                  placeholder="Any cost"
                  onChange={(value) => update({ cost: value === "any" ? undefined : (value as CostFloor) })}
                  options={[{ value: "any", label: "Any" }, ...costs]}
                />
              </Field>
              <Field label="Tokens" visible className="col-span-2">
                <Choice
                  value={search.tok ?? "any"}
                  placeholder="Any size"
                  onChange={(value) => update({ tok: value === "any" ? undefined : (value as TokenFloor) })}
                  options={[{ value: "any", label: "Any size" }, ...tokenFloors]}
                />
              </Field>
            </div>
          </PopoverContent>
        </Popover>
        <Button
          aria-label="Refresh traces"
          disabled={refreshing}
          onClick={() => void queryClient.invalidateQueries({ queryKey: [getActiveProjectId() ?? "", "traces"] })}
          size="icon"
          type="button"
          variant="secondary"
        >
          <RefreshCwIcon className={refreshing ? "animate-spin" : undefined} />
        </Button>
        <Button
          disabled={!filtering}
          onClick={() =>
            void navigate({
              search: {},
              replace: true,
            })
          }
          type="button"
          variant="outline"
        >
          Clear
        </Button>
      </div>
      {active.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2">
          {active.map((chip) => (
            <span
              className="chip-label inline-flex h-7 max-w-full items-center gap-1.5 rounded-sm border border-primary/40 bg-primary/5 px-2.5 text-xs whitespace-nowrap text-primary"
              key={chip.key}
            >
              <span className="truncate">{chip.label}</span>
              <button
                aria-label={`Remove filter ${chip.label}`}
                className="-mr-1 shrink-0 rounded-sm p-0.5 hover:bg-primary/20"
                onClick={() => update(cleared(chip.key))}
                type="button"
              >
                <XIcon className="size-3" />
              </button>
            </span>
          ))}
        </div>
      ) : null}
    </div>
  )
}

function chips(search: TracesSearch): { key: keyof TracesSearch; label: string }[] {
  const items: { key: keyof TracesSearch; label: string }[] = []
  if (search.service) items.push({ key: "service", label: search.service })
  if (search.model) items.push({ key: "model", label: search.model })
  if (search.status) items.push({ key: "status", label: labelOf(statuses, search.status) })
  if (search.llm) items.push({ key: "llm", label: "LLM calls" })
  if (search.dur) items.push({ key: "dur", label: `Duration ${labelOf(durations, search.dur)}` })
  if (search.cost) items.push({ key: "cost", label: `Cost ${labelOf(costs, search.cost)}` })
  if (search.tok) items.push({ key: "tok", label: labelOf(tokenFloors, search.tok) })
  if (search.range) items.push({ key: "range", label: labelOf(ranges, search.range) })
  return items
}

function labelOf(options: { value: string; label: string }[], value: string): string {
  return options.find((option) => option.value === value)?.label ?? value
}

function cleared(key: keyof TracesSearch): Partial<TracesSearch> {
  return { [key]: undefined }
}

function Field({
  label,
  className,
  visible = false,
  children,
}: {
  label: string
  className?: string
  visible?: boolean
  children: ReactNode
}) {
  return (
    <div className={`grid gap-1 ${className ?? ""}`}>
      <Label className={visible ? "pixel-label text-xs font-normal text-muted-foreground" : "sr-only"}>{label}</Label>
      {children}
    </div>
  )
}

function Choice({
  value,
  placeholder,
  options,
  onChange,
}: {
  value: string
  placeholder: string
  options: { value: string; label: string }[]
  onChange: (value: string) => void
}) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className="w-full">
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
