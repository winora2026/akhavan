"use client"

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react"

type Ctx = {
  widths: Record<string, number>
  startResize: (key: string, e: React.MouseEvent) => void
}

const ColumnResizeContext = createContext<Ctx | null>(null)

export function ColumnResizeProvider({
  storageKey,
  children,
}: {
  storageKey: string
  children: React.ReactNode
}) {
  const [widths, setWidths] = useState<Record<string, number>>({})
  const dragRef = useRef<{ key: string; startX: number; startWidth: number } | null>(null)

  useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey)
      if (raw) setWidths(JSON.parse(raw))
    } catch {}
  }, [storageKey])

  const startResize = useCallback((key: string, e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    const th = (e.currentTarget as HTMLElement).parentElement as HTMLElement | null
    const startWidth = th ? th.getBoundingClientRect().width : 80
    dragRef.current = { key, startX: e.clientX, startWidth }
    document.body.style.cursor = "col-resize"
    document.body.style.userSelect = "none"
  }, [])

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      const d = dragRef.current
      if (!d) return
      // RTL: dragging left (decreasing clientX) widens the column
      const delta = d.startX - e.clientX
      const newWidth = Math.max(40, d.startWidth + delta)
      setWidths((prev) => ({ ...prev, [d.key]: newWidth }))
    }
    const onUp = () => {
      const d = dragRef.current
      if (d) {
        setWidths((prev) => {
          try { localStorage.setItem(storageKey, JSON.stringify(prev)) } catch {}
          return prev
        })
      }
      dragRef.current = null
      document.body.style.cursor = ""
      document.body.style.userSelect = ""
    }
    document.addEventListener("mousemove", onMove)
    document.addEventListener("mouseup", onUp)
    return () => {
      document.removeEventListener("mousemove", onMove)
      document.removeEventListener("mouseup", onUp)
    }
  }, [storageKey])

  return (
    <ColumnResizeContext.Provider value={{ widths, startResize }}>
      {children}
    </ColumnResizeContext.Provider>
  )
}

export function ResizableTh({
  colKey,
  children,
  style,
  className,
  ...rest
}: {
  colKey: string
  children: React.ReactNode
  style?: React.CSSProperties
  className?: string
} & Omit<React.ThHTMLAttributes<HTMLTableCellElement>, "style" | "className">) {
  const ctx = useContext(ColumnResizeContext)
  const width = ctx?.widths?.[colKey]
  return (
    <th
      {...rest}
      className={`${className || ""} relative`}
      style={{ ...style, width: width ? `${width}px` : style?.width, position: "relative" }}
    >
      {children}
      <span
        className="absolute top-0 bottom-0 left-0 w-2 cursor-col-resize z-20 hover:bg-teal-500/30"
        onMouseDown={(e) => ctx?.startResize(colKey, e)}
        onClick={(e) => e.stopPropagation()}
        title="تغییر عرض ستون"
      />
    </th>
  )
}
