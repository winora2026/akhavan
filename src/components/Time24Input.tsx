"use client"

/** ورودی ساعت ۲۴ ساعته بدون AM/PM (ساعت ۰۰ تا ۲۳ و دقیقه ۰۰ تا ۵۹) */
export function Time24Input({
  value,
  onChange,
  selectClassName,
}: {
  value: string
  onChange: (v: string) => void
  selectClassName?: string
}) {
  const parts = (value || "00:00").split(":")
  const hh = String(Math.min(23, Math.max(0, Number(parts[0]) || 0))).padStart(2, "0")
  const mm = String(Math.min(59, Math.max(0, Number(parts[1]) || 0))).padStart(2, "0")
  const cls =
    selectClassName ||
    "rounded-xl border border-teal-300 px-2 py-2 font-bold text-center bg-white text-blue-900"
  return (
    <div dir="ltr" className="flex items-center gap-1">
      <select
        className={cls}
        value={hh}
        onChange={(e) => onChange(`${e.target.value}:${mm}`)}
      >
        {Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0")).map((h) => (
          <option key={h} value={h}>
            {h}
          </option>
        ))}
      </select>
      <span className="font-black text-blue-900">:</span>
      <select
        className={cls}
        value={mm}
        onChange={(e) => onChange(`${hh}:${e.target.value}`)}
      >
        {Array.from({ length: 60 }, (_, i) => String(i).padStart(2, "0")).map((m) => (
          <option key={m} value={m}>
            {m}
          </option>
        ))}
      </select>
    </div>
  )
}
