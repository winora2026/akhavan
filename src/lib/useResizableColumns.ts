"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import type { CSSProperties, MouseEvent as ReactMouseEvent } from "react"

export type ColumnWidths = Record<string, number>

const MIN_WIDTH = 36

/**
 * تغییر عرض ستون‌های جدول با کشیدن لبه ستون (چپ/راست).
 * عرض‌ها با کلید ستون ذخیره می‌شوند تا با اضافه/کم شدن ستون‌ها هم درست بمانند.
 */
export function useResizableColumns(storageKey: string, columnKeys: string[]) {
  const tableRef = useRef<HTMLTableElement | null>(null)
  const [widths, setWidths] = useState<ColumnWidths>({})
  const widthsRef = useRef<ColumnWidths>({})
  const keysRef = useRef(columnKeys)
  keysRef.current = columnKeys

  // بازیابی عرض‌های ذخیره‌شده
  useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey)
      if (!raw) return
      const saved = JSON.parse(raw)
      if (!saved || typeof saved !== "object") return
      const cleaned: ColumnWidths = {}
      for (const [k, v] of Object.entries(saved as Record<string, unknown>)) {
        const n = Number(v)
        if (Number.isFinite(n) && n >= MIN_WIDTH) cleaned[k] = Math.round(n)
      }
      if (Object.keys(cleaned).length) {
        widthsRef.current = cleaned
        setWidths(cleaned)
      }
    } catch {}
  }, [storageKey])

  // اگر ستونی عرض ذخیره‌شده ندارد (مثلاً ستون تازه اضافه شده)، عرض فعلی‌اش اندازه‌گیری می‌شود
  const keysSig = columnKeys.join("|")
  useEffect(() => {
    if (!Object.keys(widthsRef.current).length) return
    const keys = keysRef.current
    if (keys.every((k) => widthsRef.current[k] > 0)) return
    const raf = requestAnimationFrame(() => {
      const ths = Array.from(
        tableRef.current?.querySelectorAll("thead tr:first-child th") ?? []
      ) as HTMLElement[]
      const next = { ...widthsRef.current }
      keys.forEach((k, i) => {
        if (!(next[k] > 0)) {
          const w = ths[i]?.getBoundingClientRect().width
          if (w && w > 0) next[k] = Math.round(w)
        }
      })
      if (keys.some((k) => next[k] > 0)) {
        widthsRef.current = next
        setWidths(next)
      }
    })
    return () => cancelAnimationFrame(raf)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keysSig])

  // ذخیره خودکار عرض‌ها
  useEffect(() => {
    if (!Object.keys(widths).length) return
    try {
      localStorage.setItem(storageKey, JSON.stringify(widths))
    } catch {}
  }, [widths, storageKey])

  const onHeaderMouseDown = useCallback((e: ReactMouseEvent) => {
    if (e.button !== 0) return
    const target = e.target as HTMLElement
    const th = target.closest("th") as HTMLElement | null
    if (!th) return
    const row = th.parentElement
    if (!row) return
    const keys = keysRef.current
    const ths = Array.from(row.children).filter(
      (el) => el.tagName === "TH"
    ) as HTMLElement[]
    const index = ths.indexOf(th)
    if (index < 0) return

    const rtl = getComputedStyle(th).direction === "rtl"
    const rect = th.getBoundingClientRect()
    // دستگیره در لبه انتهایی ستون است (در راست‌به‌چپ: لبه چپ)
    const edgeX = rtl ? rect.left : rect.right
    if (Math.abs(e.clientX - edgeX) > 7) return

    const key = keys[index]
    if (!key) return

    // اگر عرض‌ها هنوز ثبت نشده‌اند، از ابعاد فعلی جدول خوانده می‌شوند
    let base: ColumnWidths = { ...widthsRef.current }
    if (!keys.every((k) => base[k] > 0)) {
      base = {}
      keys.forEach((k, i) => {
        const w = ths[i]?.getBoundingClientRect().width
        if (w && w > 0) base[k] = Math.round(w)
      })
    }
    const startWidth = base[key] || rect.width
    widthsRef.current = base
    setWidths(base)

    e.preventDefault()
    const startX = e.clientX
    const table = tableRef.current
    const blockClick = (ev: MouseEvent) => {
      ev.stopPropagation()
      ev.preventDefault()
    }
    table?.addEventListener("click", blockClick, true)
    document.body.style.cursor = "col-resize"
    document.body.style.userSelect = "none"

    const onMove = (ev: MouseEvent) => {
      const delta = rtl ? startX - ev.clientX : ev.clientX - startX
      const next: ColumnWidths = {
        ...widthsRef.current,
        [key]: Math.max(MIN_WIDTH, Math.round(startWidth + delta)),
      }
      widthsRef.current = next
      setWidths(next)
    }
    const onUp = () => {
      window.removeEventListener("mousemove", onMove)
      window.removeEventListener("mouseup", onUp)
      document.body.style.cursor = ""
      document.body.style.userSelect = ""
      setTimeout(() => table?.removeEventListener("click", blockClick, true), 0)
    }
    window.addEventListener("mousemove", onMove)
    window.addEventListener("mouseup", onUp)
  }, [])

  const allSized =
    columnKeys.length > 0 && columnKeys.every((k) => widths[k] > 0)
  const totalWidth = allSized
    ? columnKeys.reduce((sum, k) => sum + widths[k], 0)
    : undefined

  return {
    tableRef,
    onHeaderMouseDown,
    widths,
    allSized,
    totalWidth,
    tableStyle: allSized
      ? ({ tableLayout: "fixed", width: totalWidth } as CSSProperties)
      : undefined,
  }
}
