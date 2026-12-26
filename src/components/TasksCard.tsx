"use client"

import { useCallback, useEffect, useRef, useState } from "react"

type Task = {
  id: string
  title: string
  dueDay: string
  reminderTime: string | null
  done: boolean
}

const FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹"
function fa(s: string) {
  return s.replace(/[0-9]/g, (d) => FA_DIGITS[Number(d)])
}

// تاریخ تهران به شکل YYYY-MM-DD
function tehranDay(offset = 0) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tehran",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(Date.now() + offset * 86400000))
}

function tehranClock() {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Tehran",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date())
}

function dayLabel(day: string) {
  if (day === tehranDay(0)) return "امروز"
  if (day === tehranDay(1)) return "فردا"
  if (day === tehranDay(-1)) return "دیروز"
  const [y, m, d] = day.split("-")
  return fa(`${d}/${m}`)
}

export default function TasksCard() {
  const [tasks, setTasks] = useState<Task[]>([])
  const [open, setOpen] = useState(false)
  const [title, setTitle] = useState("")
  const [day, setDay] = useState<"today" | "tomorrow">("today")
  const [reminder, setReminder] = useState("")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")
  const notified = useRef<Set<string>>(new Set())
  const [alerts, setAlerts] = useState<Task[]>([])

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/tasks", { cache: "no-store" })
      if (!res.ok) return
      const data = await res.json()
      setTasks(Array.isArray(data) ? data : [])
    } catch {}
  }, [])

  useEffect(() => {
    load()
  }, [load])

  // ریمایندر: وقتی زمان کار رسید، اعلان و صدای یادآوری در خود صفحه نشان می‌دهد
  useEffect(() => {
    const readDismissed = (today: string) => {
      try {
        const raw = localStorage.getItem("dashTaskDismissed:" + today)
        const arr = raw ? JSON.parse(raw) : []
        return new Set<string>(Array.isArray(arr) ? arr : [])
      } catch {
        return new Set<string>()
      }
    }
    const beep = () => {
      try {
        const w = window as unknown as {
          AudioContext?: typeof AudioContext
          webkitAudioContext?: typeof AudioContext
        }
        const Ctx = w.AudioContext || w.webkitAudioContext
        if (!Ctx) return
        const ctx = new Ctx()
        const osc = ctx.createOscillator()
        const gain = ctx.createGain()
        osc.type = "sine"
        osc.frequency.value = 880
        gain.gain.value = 0.08
        osc.connect(gain)
        gain.connect(ctx.destination)
        osc.start()
        osc.stop(ctx.currentTime + 0.4)
        setTimeout(() => {
          ctx.close().catch(() => {})
        }, 700)
      } catch {}
    }
    const tick = () => {
      const today = tehranDay(0)
      const now = tehranClock()
      const dismissed = readDismissed(today)
      const due = tasks.filter(
        (t) =>
          !t.done &&
          t.dueDay === today &&
          !!t.reminderTime &&
          t.reminderTime <= now &&
          !dismissed.has(t.id)
      )
      setAlerts(due)
      for (const t of due) {
        const key = t.id + "|" + today
        if (notified.current.has(key)) continue
        notified.current.add(key)
        beep()
        try {
          if (
            window.isSecureContext &&
            "Notification" in window &&
            Notification.permission === "granted"
          ) {
            new Notification("یادآوری کار", { body: t.title })
          }
        } catch {}
      }
    }
    tick()
    const id = setInterval(tick, 10000)
    return () => clearInterval(id)
  }, [tasks])

  const dismissAlert = (id: string) => {
    try {
      const key = "dashTaskDismissed:" + tehranDay(0)
      const raw = localStorage.getItem(key)
      const arr = raw ? JSON.parse(raw) : []
      const list: string[] = Array.isArray(arr) ? arr : []
      if (!list.includes(id)) list.push(id)
      localStorage.setItem(key, JSON.stringify(list))
    } catch {}
    setAlerts((prev) => prev.filter((t) => t.id !== id))
  }

  const addTask = async () => {
    const text = title.trim()
    if (text.length < 2) {
      setError("عنوان کار را بنویسید")
      return
    }
    setSaving(true)
    setError("")
    if (
      reminder &&
      typeof window !== "undefined" &&
      window.isSecureContext &&
      "Notification" in window &&
      Notification.permission === "default"
    ) {
      Notification.requestPermission().catch(() => {})
    }
    try {
      const res = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: text,
          dueDay: day === "today" ? tehranDay(0) : tehranDay(1),
          reminderTime: reminder || null,
        }),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        setError(data.error || "ثبت کار انجام نشد")
        return
      }
      setTitle("")
      setReminder("")
      await load()
    } catch {
      setError("خطای شبکه")
    } finally {
      setSaving(false)
    }
  }

  const toggle = async (task: Task) => {
    setTasks((prev) =>
      prev.map((t) => (t.id === task.id ? { ...t, done: !t.done } : t))
    )
    try {
      await fetch("/api/tasks", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: task.id, done: !task.done }),
      })
    } catch {}
    load()
  }

  const remove = async (id: string) => {
    setTasks((prev) => prev.filter((t) => t.id !== id))
    try {
      await fetch(`/api/tasks?id=${encodeURIComponent(id)}`, { method: "DELETE" })
    } catch {}
    load()
  }

  const visible = tasks.filter((t) => !t.done).slice(0, 4)
  const activeCount = tasks.filter((t) => !t.done).length

  return (
    <div className="rounded-2xl border border-white/10 bg-[#0a2233]/75 p-4 backdrop-blur-2xl">
      <div className="mb-3 flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-base font-black text-white">
          <svg className="h-[18px] w-[18px] text-cyan-300" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24" aria-hidden="true">
            <rect x="3.5" y="3.5" width="17" height="17" rx="4" />
            <path strokeLinecap="round" strokeLinejoin="round" d="m8 12.5 2.5 2.5L16 9.5" />
          </svg>
          وظایف پیش رو
          {activeCount > 0 && (
            <span className="rounded-full border border-cyan-300/40 bg-cyan-400/20 px-1.5 text-[10px] font-bold text-cyan-100">
              {fa(String(activeCount))}
            </span>
          )}
        </p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-label="افزودن کار"
            className="grid h-6 w-6 place-items-center rounded-full border border-cyan-300/45 bg-cyan-400/20 text-cyan-100 transition hover:bg-cyan-400/35"
          >
            <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={2.4} viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" d="M12 5v14M5 12h14" />
            </svg>
          </button>
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="text-[11px] font-bold text-sky-200/80 transition hover:text-sky-100"
          >
            مشاهده همه ←
          </button>
        </div>
      </div>

      <div className="space-y-2">
        {visible.length === 0 && (
          <p className="text-[11px] text-white/45">کاری برای امروز و فردا ثبت نشده است.</p>
        )}
        {visible.map((t) => (
          <div
            key={t.id}
            className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#0a2233]/55 px-2.5 py-2 text-[11px] font-bold text-white/85"
          >
            <span className="flex min-w-0 items-center gap-2">
              <button
                type="button"
                onClick={() => toggle(t)}
                aria-label="تیک زدن کار"
                className="grid h-4 w-4 shrink-0 place-items-center rounded-full border border-white/35 text-transparent transition hover:border-cyan-300 hover:text-cyan-200"
              >
                <svg className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth={3} viewBox="0 0 24 24" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" d="m5 12.5 4.5 4.5L19 7" />
                </svg>
              </button>
              <span className="min-w-0">
                <span className="block truncate">{t.title}</span>
                {t.reminderTime && (
                  <span className="mt-0.5 block text-[10px] font-bold text-amber-200/80" dir="ltr">
                    ⏰ {fa(t.reminderTime)}
                  </span>
                )}
              </span>
            </span>
            <span
              className={
                t.dueDay === tehranDay(0)
                  ? "shrink-0 rounded-full border border-cyan-300/45 bg-cyan-400/25 px-2 py-0.5 text-[9px] text-cyan-50"
                  : "shrink-0 rounded-full border border-white/10 bg-white/10 px-2 py-0.5 text-[9px] text-white/70"
              }
            >
              {dayLabel(t.dueDay)}
            </span>
          </div>
        ))}
      </div>

      {alerts.length > 0 && (
        <div className="fixed bottom-4 left-1/2 z-[130] w-[min(92vw,360px)] -translate-x-1/2 space-y-2">
          {alerts.map((t) => (
            <div
              key={t.id}
              role="alert"
              className="flex items-center justify-between gap-3 rounded-xl border border-amber-300/60 bg-[#2a1e05]/95 px-3 py-2.5 text-white shadow-2xl backdrop-blur"
            >
              <span className="min-w-0">
                <span className="block text-[10px] font-bold text-amber-200">
                  ⏰ یادآوری {t.reminderTime && fa(t.reminderTime)}
                </span>
                <span className="block truncate text-xs font-black">{t.title}</span>
              </span>
              <button
                type="button"
                onClick={() => dismissAlert(t.id)}
                className="shrink-0 rounded-full bg-amber-400 px-3 py-1 text-[11px] font-black text-[#1a1200] transition hover:bg-amber-300"
              >
                باشه
              </button>
            </div>
          ))}
        </div>
      )}

      {open && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={() => setOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-white/15 bg-[#081c2a] p-4 text-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between">
              <p className="text-base font-black">وظایف پیش رو</p>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="بستن"
                className="grid h-7 w-7 place-items-center rounded-full border border-white/15 text-white/70 hover:bg-white/10"
              >
                ×
              </button>
            </div>

            <div className="space-y-2 rounded-xl border border-white/10 bg-white/[0.04] p-2.5">
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && addTask()}
                placeholder="عنوان کار را وارد کنید…"
                maxLength={80}
                className="w-full rounded-lg border border-white/15 bg-[#0a2233] px-3 py-2 text-xs font-bold text-white placeholder:text-white/35 focus:border-cyan-300/60 focus:outline-none"
              />
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1">
                  {(
                    [
                      { key: "today", label: "امروز" },
                      { key: "tomorrow", label: "فردا" },
                    ] as const
                  ).map((d) => (
                    <button
                      key={d.key}
                      type="button"
                      onClick={() => setDay(d.key)}
                      className={
                        day === d.key
                          ? "rounded-full border border-cyan-300/50 bg-cyan-400/25 px-3 py-1 text-[11px] font-bold text-cyan-50"
                          : "rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[11px] font-bold text-white/55 hover:text-white/80"
                      }
                    >
                      {d.label}
                    </button>
                  ))}
                </div>
                <label className="flex items-center gap-1.5 text-[11px] font-bold text-white/65">
                  یادآوری
                  <input
                    type="time"
                    value={reminder}
                    onChange={(e) => setReminder(e.target.value)}
                    className="rounded-lg border border-white/15 bg-[#0a2233] px-2 py-1 text-[11px] font-bold text-white focus:border-cyan-300/60 focus:outline-none"
                  />
                </label>
                <button
                  type="button"
                  onClick={addTask}
                  disabled={saving}
                  className="ms-auto rounded-full bg-cyan-500 px-4 py-1.5 text-[11px] font-black text-[#03101a] transition hover:bg-cyan-400 disabled:opacity-60"
                >
                  {saving ? "…" : "افزودن"}
                </button>
              </div>
              {error && <p className="text-[11px] font-bold text-rose-300">{error}</p>}
            </div>

            <div className="mt-3 max-h-72 space-y-2 overflow-y-auto">
              {tasks.length === 0 && (
                <p className="text-[11px] text-white/45">هنوز کاری ثبت نشده است.</p>
              )}
              {tasks.map((t) => (
                <div
                  key={t.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#0a2233]/70 px-2.5 py-2 text-[11px] font-bold"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => toggle(t)}
                      aria-label="تیک زدن کار"
                      className={
                        t.done
                          ? "grid h-4 w-4 shrink-0 place-items-center rounded-full border border-cyan-300/70 bg-cyan-400/80 text-[#03101a]"
                          : "grid h-4 w-4 shrink-0 place-items-center rounded-full border border-white/35 text-transparent hover:border-cyan-300"
                      }
                    >
                      <svg className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth={3} viewBox="0 0 24 24" aria-hidden="true">
                        <path strokeLinecap="round" strokeLinejoin="round" d="m5 12.5 4.5 4.5L19 7" />
                      </svg>
                    </button>
                    <span className={t.done ? "min-w-0 truncate text-white/40 line-through" : "min-w-0 truncate text-white/85"}>
                      {t.title}
                      {t.reminderTime && (
                        <span className="ms-1.5 text-[10px] text-amber-200/80" dir="ltr">
                          {fa(t.reminderTime)}
                        </span>
                      )}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1.5">
                    <span
                      className={
                        t.dueDay === tehranDay(0)
                          ? "rounded-full border border-cyan-300/45 bg-cyan-400/25 px-2 py-0.5 text-[9px] text-cyan-50"
                          : "rounded-full border border-white/10 bg-white/10 px-2 py-0.5 text-[9px] text-white/70"
                      }
                    >
                      {dayLabel(t.dueDay)}
                    </span>
                    <button
                      type="button"
                      onClick={() => remove(t.id)}
                      aria-label="حذف کار"
                      className="grid h-5 w-5 place-items-center rounded-full text-white/40 hover:bg-white/10 hover:text-rose-300"
                    >
                      ×
                    </button>
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
