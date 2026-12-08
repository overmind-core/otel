import { type FocusEvent, type KeyboardEvent, useCallback, useEffect, useRef, useState } from "react"

/** Rows moved by PageUp and PageDown. Matches the platform data table. */
export const ROW_PAGE_JUMP = 10

export function rowIndexForKey(key: string, from: number, last: number): number | null {
  switch (key) {
    case "ArrowDown":
      return Math.min(from + 1, last)
    case "ArrowUp":
      return Math.max(from - 1, 0)
    case "Home":
      return 0
    case "End":
      return last
    case "PageDown":
      return Math.min(from + ROW_PAGE_JUMP, last)
    case "PageUp":
      return Math.max(from - ROW_PAGE_JUMP, 0)
    default:
      return null
  }
}

/**
 * WAI-ARIA grid roving tabindex: one row is in the tab order, and arrow keys move
 * focus between rows. Enter and Space activate the focused row. Keys are ignored
 * unless the row itself is focused, so inputs inside a cell keep their own keys.
 */
export function useRovingRows(count: number, resetKey: string) {
  const bodyRef = useRef<HTMLTableSectionElement>(null)
  const [focusedIndex, setFocusedIndex] = useState(0)
  const hadFocusRef = useRef(false)
  const rovingIndex = count > 0 ? Math.min(focusedIndex, count - 1) : 0

  const focusRowAt = useCallback((index: number) => {
    setFocusedIndex(index)
    bodyRef.current?.querySelector<HTMLTableRowElement>(`tr[data-row-index="${index}"]`)?.focus()
  }, [])

  useEffect(() => {
    if (count === 0) return
    setFocusedIndex(rovingIndex)
    const body = bodyRef.current
    const active = document.activeElement
    if (!hadFocusRef.current || !body || (active && active !== document.body)) return
    body.querySelector<HTMLTableRowElement>(`tr[data-row-index="${rovingIndex}"]`)?.focus()
  }, [count, resetKey, rovingIndex])

  const bindRow = useCallback(
    (index: number, onActivate: () => void) => ({
      "data-row-index": index,
      tabIndex: index === rovingIndex ? 0 : -1,
      onBlur: (event: FocusEvent<HTMLTableRowElement>) => {
        const next = event.relatedTarget
        if (next instanceof Node && !bodyRef.current?.contains(next)) hadFocusRef.current = false
      },
      onFocus: (event: FocusEvent<HTMLTableRowElement>) => {
        hadFocusRef.current = true
        if (event.target === event.currentTarget) setFocusedIndex(index)
      },
      onKeyDown: (event: KeyboardEvent<HTMLTableRowElement>) => {
        if (event.target !== event.currentTarget) return
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault()
          onActivate()
          return
        }
        if (count === 0) return
        const next = rowIndexForKey(event.key, index, count - 1)
        if (next === null) return
        event.preventDefault()
        focusRowAt(next)
      },
    }),
    [count, focusRowAt, rovingIndex],
  )

  return { bodyRef, bindRow }
}
