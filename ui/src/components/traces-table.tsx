import { useMemo } from "react"
import {
  createColumnHelper,
  flexRender,
  tableFeatures,
  useTable,
} from "@tanstack/react-table"

import { StatusBadge } from "@/components/status-badge"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import type { SpanRow } from "@/gen/v1/trace_pb"
import { formatCost, formatDuration, formatTime, formatTokens, percent } from "@/lib/format"
import { useRovingRows } from "@/lib/roving-rows"
import type { Order } from "@/lib/search"

const features = tableFeatures({})
const columnHelper = createColumnHelper<typeof features, SpanRow>()

export function TracesTable({
  rows,
  order,
  ascending,
  selectedId,
  onSort,
  onOpen,
}: {
  rows: SpanRow[]
  order: Order
  ascending: boolean
  selectedId?: string
  onSort: (order: Order) => void
  onOpen: (traceId: string) => void
}) {
  const maxDuration = rows.reduce((max, row) => {
    const duration = row.span?.durationNs ?? 0n
    return duration > max ? duration : max
  }, 1n)
  const columns = useMemo(
    () =>
      columnHelper.columns([
        columnHelper.accessor((row) => row.span?.name ?? "", {
          id: "name",
          header: () => (
            <SortLabel label="Name" active={order === "name"} ascending={ascending} onClick={() => onSort("name")} />
          ),
          cell: (info) => (
            <span className="block max-w-72 truncate font-medium text-foreground">{info.getValue() || "—"}</span>
          ),
        }),
        columnHelper.accessor((row) => row.span?.durationNs ?? 0n, {
          id: "duration",
          header: () => (
            <SortLabel
              label="Duration"
              active={order === "duration"}
              ascending={ascending}
              onClick={() => onSort("duration")}
            />
          ),
          cell: (info) => {
            const duration = info.getValue()
            return (
              <span className="grid w-24 gap-1">
                <span className="font-mono text-xs">{formatDuration(duration)}</span>
                <span className="h-1 rounded-xs bg-control">
                  <span
                    className="block h-full rounded-xs bg-cat-1"
                    style={{ width: `${Math.max(percent(duration, maxDuration), duration > 0n ? 4 : 0)}%` }}
                  />
                </span>
              </span>
            )
          },
        }),
        columnHelper.accessor((row) => row.span?.statusCode ?? 0, {
          id: "status",
          header: () => (
            <SortLabel
              label="Status"
              active={order === "status"}
              ascending={ascending}
              onClick={() => onSort("status")}
            />
          ),
          cell: (info) => <StatusBadge code={info.getValue()} />,
        }),
        columnHelper.accessor((row) => row.span?.serviceName ?? "", {
          id: "service",
          header: () => (
            <SortLabel
              label="Service"
              active={order === "service"}
              ascending={ascending}
              onClick={() => onSort("service")}
            />
          ),
          cell: (info) => <span className="text-muted-foreground">{info.getValue() || "—"}</span>,
        }),
        columnHelper.accessor((row) => row.span?.traceId ?? "", {
          id: "trace",
          header: "Trace ID",
          cell: (info) => {
            const id = info.getValue()
            const display = id.length > 16 ? `${id.slice(0, 8)}…${id.slice(-4)}` : id
            return (
              <span className="font-mono text-xs text-muted-foreground" title={id}>
                {display || "—"}
              </span>
            )
          },
        }),
        columnHelper.accessor((row) => row.span?.startTimeNs ?? 0n, {
          id: "start",
          header: () => (
            <SortLabel label="Time" active={order === "start"} ascending={ascending} onClick={() => onSort("start")} />
          ),
          cell: (info) => <span className="text-sm text-muted-foreground tabular-nums">{formatTime(info.getValue())}</span>,
        }),
        columnHelper.accessor((row) => row.usage?.model ?? "", {
          id: "model",
          header: () => (
            <SortLabel label="Model" active={order === "model"} ascending={ascending} onClick={() => onSort("model")} />
          ),
          cell: (info) => info.getValue() || "—",
        }),
        columnHelper.accessor((row) => row.usage?.totalTokens, {
          id: "tokens",
          header: () => (
            <SortLabel
              label="Tokens"
              active={order === "tokens"}
              ascending={ascending}
              onClick={() => onSort("tokens")}
            />
          ),
          cell: (info) => <span className="font-mono text-xs">{formatTokens(info.getValue())}</span>,
        }),
        columnHelper.accessor((row) => row.usage?.totalCost, {
          id: "cost",
          header: () => (
            <SortLabel label="Cost" active={order === "cost"} ascending={ascending} onClick={() => onSort("cost")} />
          ),
          cell: (info) => <span className="font-mono text-xs">{formatCost(info.getValue())}</span>,
        }),
      ]),
    [ascending, maxDuration, onSort, order],
  )

  const table = useTable({
    features,
    columns,
    data: rows,
    getRowId: (row, index) => row.span?.spanId || String(index),
  })

  const { bodyRef, bindRow } = useRovingRows(
    rows.length,
    rows.map((row) => row.span?.traceId ?? "").join("\n"),
  )

  return (
    <Table data-keyboard="traces" role="grid">
      <TableHeader>
        {table.getHeaderGroups().map((group) => (
          <TableRow key={group.id}>
            {group.headers.map((header) => (
              <TableHead key={header.id}>
                {flexRender(header.column.columnDef.header, header.getContext())}
              </TableHead>
            ))}
          </TableRow>
        ))}
      </TableHeader>
      <TableBody ref={bodyRef}>
        {table.getRowModel().rows.map((row, index) => {
          const traceId = row.original.span?.traceId
          const selected = traceId !== undefined && traceId === selectedId
          return (
            <TableRow
              key={row.id}
              aria-current={selected ? "true" : undefined}
              data-state={selected ? "selected" : undefined}
              data-trace-id={traceId}
              className="cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset"
              onClick={() => {
                if (traceId) onOpen(traceId)
              }}
              {...bindRow(index, () => {
                if (traceId) onOpen(traceId)
              })}
            >
              {row.getAllCells().map((cell) => (
                <TableCell key={cell.id}>
                  {flexRender(cell.column.columnDef.cell, cell.getContext())}
                </TableCell>
              ))}
            </TableRow>
          )
        })}
      </TableBody>
    </Table>
  )
}

function SortLabel({
  label,
  active,
  ascending,
  onClick,
}: {
  label: string
  active: boolean
  ascending: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      className={`pixel-label transition-colors duration-150 hover:text-foreground ${active ? "text-foreground" : ""}`}
      onClick={(event) => {
        event.stopPropagation()
        onClick()
      }}
    >
      {label}
      {active ? (ascending ? " ↑" : " ↓") : ""}
    </button>
  )
}
