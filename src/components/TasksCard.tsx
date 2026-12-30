"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { createPortal } from "react-dom"
import DatePicker, { DateObject } from "react-multi-date-picker"
import persian from "react-date-object/calendars/persian"
import persian_fa from "react-date-object/locales/persian_fa"

type Task = {
  id: string
  title: string
  dueDay: string
  reminderTime: string | null
  done: boolean
}

type TaskUpdate = {
  id: string
  authorName: string
  text: string
  createdAt: string
  editedAt?: string | null
}

type AssignedTask = {
  id: string
  title: string
  cartableKey: string
  cartableLabel: string
  dueDay: string
  done: boolean
  createdByName: string | null
  seenByName: string | null
  seenAt: string | null
  updates: TaskUpdate[]
}

type CartableOption = {
  key: string
  label: string
  group: string
  members?: string[]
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

// نمایش تاریخ میلادیِ ذخیره‌شده به شکل شمسی (۱۴۰۵/۱۰/۱۰)
function jalaliShort(day: string) {
  const d = new Date(`${day}T12:00:00Z`)
  if (isNaN(d.getTime())) return fa(day)
  return new Intl.DateTimeFormat("fa-IR", {
    timeZone: "Asia/Tehran",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d)
}

function assignedDueLabel(day: string) {
  if (day === tehranDay(0)) return "امروز"
  if (day === tehranDay(1)) return "فردا"
  if (day === tehranDay(-1)) return "دیروز"
  return jalaliShort(day)
}

// تاریخ و ساعت شمسی ثبت یک توضیح (۱۴۰۵/۱۰/۱۰ ۱۴:۳۵)
function formatUpdateDateTime(iso: string) {
  const d = new Date(iso)
  if (isNaN(d.getTime())) return ""
  const date = new Intl.DateTimeFormat("fa-IR", {
    timeZone: "Asia/Tehran",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d)
  const time = new Intl.DateTimeFormat("fa-IR", {
    timeZone: "Asia/Tehran",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d)
  return `${date} ${time}`
}

function dateObjectToDay(value: DateObject | null) {
  if (!value) return ""
  const d = value.toDate()
  if (!d || isNaN(d.getTime())) return ""
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tehran",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d)
}

function AssignedTaskItem({
  task,
  draft,
  busy,
  currentUserName,
  isAdmin,
  onDraftChange,
  onAddUpdate,
  onEditUpdate,
  onToggle,
  onDelete,
}: {
  task: AssignedTask
  draft: string
  busy: boolean
  currentUserName: string
  isAdmin: boolean
  onDraftChange: (value: string) => void
  onAddUpdate: () => void
  onEditUpdate: (updateId: string, text: string) => Promise<boolean>
  onToggle: () => void
  onDelete?: () => void
}) {
  const overdue = !task.done && task.dueDay < tehranDay(0)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editText, setEditText] = useState("")
  const [editBusy, setEditBusy] = useState(false)

  const saveEdit = async (updateId: string) => {
    const text = editText.trim()
    if (!text) return
    setEditBusy(true)
    try {
      const ok = await onEditUpdate(updateId, text)
      if (ok) {
        setEditingId(null)
        setEditText("")
      }
    } finally {
      setEditBusy(false)
    }
  }

  return (
    <div className="rounded-2xl border border-white/15 bg-[#0a2233]/85 p-4 text-sm font-bold shadow-sm">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={onToggle}
              aria-label="تیک زدن کار"
              className={
                task.done
                  ? "grid h-6 w-6 shrink-0 place-items-center rounded-full border border-cyan-300/70 bg-cyan-400/80 text-[#03101a]"
                  : "grid h-6 w-6 shrink-0 place-items-center rounded-full border border-white/40 text-transparent hover:border-cyan-300"
              }
            >
              <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={3} viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d="m5 12.5 4.5 4.5L19 7" />
              </svg>
            </button>
            <span className={task.done ? "min-w-0 text-base text-white/45 line-through" : "min-w-0 text-base text-white"}>
              {task.title}
            </span>
            {task.done && (
              <span className="rounded-full border border-emerald-300/40 bg-emerald-400/20 px-2.5 py-0.5 text-[11px] text-emerald-100">
                انجام شد
              </span>
            )}
            <span className="rounded-full border border-sky-300/30 bg-sky-400/15 px-2.5 py-0.5 text-[11px] text-sky-100">
              کارتابل {task.cartableLabel}
            </span>
            {task.createdByName && (
              <span className="rounded-full border border-violet-300/30 bg-violet-400/15 px-2.5 py-0.5 text-[11px] text-violet-100">
                محول‌شده توسط {task.createdByName}
              </span>
            )}
            {task.createdByName && (
              task.seenByName ? (
                <span className="rounded-full border border-emerald-300/40 bg-emerald-400/20 px-2.5 py-0.5 text-[11px] text-emerald-100">
                  ✓ دیده شده: {task.seenByName}
                </span>
              ) : (
                <span className="rounded-full border border-rose-300/40 bg-rose-400/20 px-2.5 py-0.5 text-[11px] text-rose-100 animate-pulse">
                  ○ خوانده نشده
                </span>
              )
            )}
            <span
              className={
                overdue
                  ? "rounded-full border border-rose-300/40 bg-rose-400/20 px-2.5 py-0.5 text-[11px] text-rose-100"
                  : "rounded-full border border-white/10 bg-white/10 px-2.5 py-0.5 text-[11px] text-white/75"
              }
            >
              ددلاین: {assignedDueLabel(task.dueDay)}
            </span>
          </div>

          {task.updates.length > 0 && (
            <div className="mt-3 space-y-2 border-r-2 border-cyan-300/40 pr-3">
              {task.updates.map((u) => {
                const canEdit = isAdmin || (!!currentUserName && u.authorName === currentUserName)
                const editing = editingId === u.id
                return (
                  <div
                    key={u.id}
                    className="rounded-xl border border-white/10 bg-white/[0.07] px-3.5 py-2.5"
                  >
                    <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1.5">
                      <span className="text-[13px] font-black text-cyan-200">
                        {u.authorName}
                      </span>
                      <span className="flex items-center gap-1.5 text-[11px] font-bold text-white/60">
                        <span dir="ltr">{formatUpdateDateTime(u.createdAt)}</span>
                        {u.editedAt && <span>• ویرایش‌شده</span>}
                        {canEdit && !editing && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(u.id)
                              setEditText(u.text)
                            }}
                            className="rounded-full border border-sky-300/40 bg-sky-400/15 px-2.5 py-0.5 text-[11px] font-bold text-sky-100 hover:bg-sky-400/25"
                          >
                            ویرایش
                          </button>
                        )}
                      </span>
                    </div>
                    {editing ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          autoFocus
                          value={editText}
                          onChange={(e) => setEditText(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") saveEdit(u.id)
                            if (e.key === "Escape") setEditingId(null)
                          }}
                          maxLength={500}
                          className="min-w-0 flex-1 rounded-lg border border-cyan-300/50 bg-[#0a2233] px-3 py-2 text-[13px] font-bold text-white focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => saveEdit(u.id)}
                          disabled={editBusy || !editText.trim()}
                          className="shrink-0 rounded-full bg-cyan-500 px-3.5 py-1.5 text-[11px] font-black text-[#03101a] hover:bg-cyan-400 disabled:opacity-50"
                        >
                          {editBusy ? "…" : "ذخیره"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="shrink-0 rounded-full border border-white/15 px-3 py-1.5 text-[11px] font-bold text-white/75 hover:bg-white/10"
                        >
                          لغو
                        </button>
                      </div>
                    ) : (
                      <p className="whitespace-pre-wrap break-words text-[13px] font-bold leading-6 text-white/90">
                        {u.text}
                      </p>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>
        {onDelete && (
          <button
            type="button"
            onClick={onDelete}
            aria-label="حذف کار"
            className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-white/40 hover:bg-white/10 hover:text-rose-300"
          >
            ×
          </button>
        )}
      </div>
      <div className="mt-3 flex items-center gap-2">
        <input
          value={draft}
          onChange={(e) => onDraftChange(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && onAddUpdate()}
          placeholder="توضیح مرحله کار را بنویسید…"
          maxLength={500}
          className="min-w-0 flex-1 rounded-lg border border-white/20 bg-[#0a2233] px-3 py-2 text-[13px] font-bold text-white placeholder:text-white/45 focus:border-cyan-300/60 focus:outline-none"
        />
        <button
          type="button"
          onClick={onAddUpdate}
          disabled={busy || !draft.trim()}
          className="shrink-0 rounded-full bg-cyan-500 px-4 py-2 text-[11px] font-black text-[#03101a] transition hover:bg-cyan-400 disabled:opacity-50"
        >
          {busy ? "…" : "ثبت توضیح"}
        </button>
      </div>
    </div>
  )
}

export default function TasksCard() {
  const [tasks, setTasks] = useState<Task[]>([])
  const [assigned, setAssigned] = useState<AssignedTask[]>([])
  const [manageTasks, setManageTasks] = useState<AssignedTask[]>([])
  const [cartables, setCartables] = useState<CartableOption[]>([])
  const [isAdmin, setIsAdmin] = useState(false)
  const [currentUserName, setCurrentUserName] = useState("")
  const [open, setOpen] = useState(false)
  const [title, setTitle] = useState("")
  const [day, setDay] = useState<"today" | "tomorrow">("today")
  const [reminder, setReminder] = useState("")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")
  const notified = useRef<Set<string>>(new Set())
  const datePickerRef = useRef<any>(null)
  const [alerts, setAlerts] = useState<Task[]>([])

  // فرم محول کردن کار به کارتابل (مدیریت: همه کارتابل‌ها، سایر کاربران: کارتابل مدیریت)
  const [assignTitle, setAssignTitle] = useState("")
  const [assignCartable, setAssignCartable] = useState("")
  const [assignDue, setAssignDue] = useState<DateObject>(
    () => new DateObject({ calendar: persian, locale: persian_fa })
  )
  const [assignSaving, setAssignSaving] = useState(false)
  const [assignError, setAssignError] = useState("")
  const [assignSuccess, setAssignSuccess] = useState("")

  // توضیح مرحله برای هر کار محول‌شده
  const [updateDrafts, setUpdateDrafts] = useState<Record<string, string>>({})
  const [updateBusy, setUpdateBusy] = useState("")

  const load = useCallback(async () => {
    try {
      const [res, cartRes] = await Promise.all([
        fetch("/api/tasks", { cache: "no-store" }),
        fetch("/api/cartable-tasks", { cache: "no-store" }),
      ])
      if (res.ok) {
        const data = await res.json()
        setTasks(Array.isArray(data) ? data : [])
      }
      if (cartRes.ok) {
        const data = await cartRes.json()
        const list: AssignedTask[] = Array.isArray(data.tasks) ? data.tasks : []
        const all: AssignedTask[] = Array.isArray(data.manageTasks) ? data.manageTasks : []
        const options: CartableOption[] = Array.isArray(data.cartables) ? data.cartables : []
        const admin = !!data.isAdmin
        const allowedOptions = admin
          ? options
          : options.filter((c) => c.key === "role:admin")
        setAssigned(list)
        setManageTasks(all)
        setCartables(options)
        setIsAdmin(admin)
        setCurrentUserName(String(data.currentUserName || ""))
        setAssignCartable((prev) => {
          if (prev && allowedOptions.some((c) => c.key === prev)) return prev
          return allowedOptions[0]?.key || ""
        })
      }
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

  const assignTask = async () => {
    const text = assignTitle.trim()
    if (text.length < 2) {
      setAssignError("عنوان کار را بنویسید")
      return
    }
    if (!assignCartable) {
      setAssignError("کارتابل مقصد را انتخاب کنید")
      return
    }
    const dueDay = dateObjectToDay(assignDue)
    if (!dueDay) {
      setAssignError("تاریخ ددلاین را انتخاب کنید")
      return
    }
    setAssignSaving(true)
    setAssignError("")
    setAssignSuccess("")
    try {
      const res = await fetch("/api/cartable-tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: text, cartableKey: assignCartable, dueDay }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setAssignError(data.error || "محول کردن کار انجام نشد")
        return
      }
      setAssignTitle("")
      setAssignSuccess("کار به کارتابل محول شد")
      await load()
    } catch {
      setAssignError("خطای شبکه")
    } finally {
      setAssignSaving(false)
    }
  }

  const addUpdate = async (taskId: string) => {
    const text = (updateDrafts[taskId] || "").trim()
    if (!text) return
    setUpdateBusy(taskId)
    try {
      const res = await fetch("/api/cartable-tasks", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: taskId, updateText: text }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        alert(data.error || "ثبت توضیح انجام نشد")
        return
      }
      setUpdateDrafts((prev) => ({ ...prev, [taskId]: "" }))
      await load()
    } catch {
      alert("خطای شبکه")
    } finally {
      setUpdateBusy("")
    }
  }

  const editUpdate = async (taskId: string, updateId: string, text: string) => {
    try {
      const res = await fetch("/api/cartable-tasks", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: taskId, editUpdateId: updateId, editText: text }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        alert(data.error || "ویرایش توضیح انجام نشد")
        return false
      }
      await load()
      return true
    } catch {
      alert("خطای شبکه")
      return false
    }
  }

  const toggleAssigned = async (task: AssignedTask) => {
    const nextDone = !task.done
    setAssigned((prev) =>
      prev.map((t) => (t.id === task.id ? { ...t, done: nextDone } : t))
    )
    setManageTasks((prev) =>
      prev.map((t) => (t.id === task.id ? { ...t, done: nextDone } : t))
    )
    try {
      await fetch("/api/cartable-tasks", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: task.id, done: nextDone }),
      })
    } catch {}
    load()
  }

  const removeAssigned = async (id: string) => {
    if (!confirm("این کار حذف شود؟")) return
    try {
      const res = await fetch(`/api/cartable-tasks?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        alert(data.error || "حذف انجام نشد")
        return
      }
      await load()
    } catch {
      alert("خطای شبکه")
    }
  }

  const allowedCartables = useMemo(
    () => (isAdmin ? cartables : cartables.filter((c) => c.key === "role:admin")),
    [cartables, isAdmin]
  )

  const cartableGroups = useMemo(() => {
    const map = new Map<string, CartableOption[]>()
    for (const c of allowedCartables) {
      const list = map.get(c.group) || []
      list.push(c)
      map.set(c.group, list)
    }
    return Array.from(map.entries())
  }, [allowedCartables])

  type DashItem =
    | { kind: "personal"; task: Task }
    | { kind: "assigned"; task: AssignedTask }

  const visibleItems = useMemo(() => {
    const items: DashItem[] = [
      ...tasks.map((task) => ({ kind: "personal" as const, task })),
      ...assigned.map((task) => ({ kind: "assigned" as const, task })),
    ]
    items.sort((a, b) => {
      if (a.task.done !== b.task.done) return a.task.done ? 1 : -1
      return a.task.dueDay.localeCompare(b.task.dueDay)
    })
    return items.slice(0, 5)
  }, [tasks, assigned])

  const activeCount =
    tasks.filter((t) => !t.done).length + assigned.filter((t) => !t.done).length

  return (
    <div
      onClick={() => setOpen(true)}
      className={`cursor-pointer rounded-2xl border p-4 backdrop-blur-2xl transition hover:border-cyan-300/25 ${
        activeCount > 0
          ? "border-red-400/60 bg-red-950/40 ring-2 ring-red-400/30 animate-pulse"
          : "border-white/10 bg-[#0a2233]/75"
      }`}
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-base font-black text-white">
          <svg className="h-[18px] w-[18px] text-cyan-300" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24" aria-hidden="true">
            <rect x="3.5" y="3.5" width="17" height="17" rx="4" />
            <path strokeLinecap="round" strokeLinejoin="round" d="m8 12.5 2.5 2.5L16 9.5" />
          </svg>
          وظایف پیش رو
          {activeCount > 0 && (
            <span className="animate-pulse rounded-full border border-red-300/60 bg-red-500/30 px-1.5 text-[10px] font-bold text-red-100 ring-2 ring-red-400/40">
              {fa(String(activeCount))}
            </span>
          )}
        </p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              setOpen(true)
            }}
            aria-label="افزودن کار"
            className="grid h-6 w-6 place-items-center rounded-full border border-cyan-300/45 bg-cyan-400/20 text-cyan-100 transition hover:bg-cyan-400/35"
          >
            <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={2.4} viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" d="M12 5v14M5 12h14" />
            </svg>
          </button>
          <span className="text-[11px] font-bold text-sky-200/80">
            مشاهده همه ←
          </span>
        </div>
      </div>

      <div className="space-y-2">
        {visibleItems.length === 0 && (
          <p className="text-[11px] text-white/45">کاری برای امروز و فردا ثبت نشده است.</p>
        )}
        {visibleItems.map((item) => {
          if (item.kind === "personal") {
            const t = item.task
            return (
              <div
                key={"p-" + t.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#0a2233]/55 px-2.5 py-2 text-[11px] font-bold text-white/85"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      toggle(t)
                    }}
                    aria-label="تیک زدن کار"
                    className={
                      t.done
                        ? "grid h-4 w-4 shrink-0 place-items-center rounded-full border border-cyan-300/70 bg-cyan-400/80 text-[#03101a]"
                        : "grid h-4 w-4 shrink-0 place-items-center rounded-full border border-white/35 text-transparent transition hover:border-cyan-300 hover:text-cyan-200"
                    }
                  >
                    <svg className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth={3} viewBox="0 0 24 24" aria-hidden="true">
                      <path strokeLinecap="round" strokeLinejoin="round" d="m5 12.5 4.5 4.5L19 7" />
                    </svg>
                  </button>
                  <span className="min-w-0">
                    <span className={t.done ? "block truncate text-white/40 line-through" : "block truncate"}>
                      {t.title}
                    </span>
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
                  {t.done ? "انجام شد" : dayLabel(t.dueDay)}
                </span>
              </div>
            )
          }
          const t = item.task
          const overdue = !t.done && t.dueDay < tehranDay(0)
          return (
            <div
              key={"a-" + t.id}
              className="flex items-center justify-between gap-2 rounded-xl border border-cyan-300/15 bg-[#0a2233]/55 px-2.5 py-2 text-[11px] font-bold text-white/85"
            >
              <span className="flex min-w-0 items-center gap-2">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    toggleAssigned(t)
                  }}
                  aria-label="تیک زدن کار"
                  className={
                    t.done
                      ? "grid h-4 w-4 shrink-0 place-items-center rounded-full border border-cyan-300/70 bg-cyan-400/80 text-[#03101a]"
                      : "grid h-4 w-4 shrink-0 place-items-center rounded-full border border-white/35 text-transparent transition hover:border-cyan-300 hover:text-cyan-200"
                  }
                >
                  <svg className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth={3} viewBox="0 0 24 24" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" d="m5 12.5 4.5 4.5L19 7" />
                  </svg>
                </button>
                <span className="min-w-0">
                  <span className={t.done ? "block truncate text-white/40 line-through" : "block truncate"}>
                    {t.title}
                  </span>
                  <span className="mt-0.5 block truncate text-[10px] font-bold text-sky-200/75">
                    {t.cartableLabel}
                    {t.updates.length > 0 && ` • ${fa(String(t.updates.length))} توضیح`}
                  </span>
                </span>
              </span>
              <span
                className={
                  overdue
                    ? "shrink-0 rounded-full border border-rose-300/40 bg-rose-400/20 px-2 py-0.5 text-[9px] text-rose-100"
                    : t.done
                      ? "shrink-0 rounded-full border border-emerald-300/40 bg-emerald-400/20 px-2 py-0.5 text-[9px] text-emerald-100"
                      : t.dueDay === tehranDay(0)
                        ? "shrink-0 rounded-full border border-cyan-300/45 bg-cyan-400/25 px-2 py-0.5 text-[9px] text-cyan-50"
                        : "shrink-0 rounded-full border border-white/10 bg-white/10 px-2 py-0.5 text-[9px] text-white/70"
                }
              >
                {t.done ? "انجام شد" : assignedDueLabel(t.dueDay)}
              </span>
            </div>
          )
        })}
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

      {open && typeof document !== "undefined" && createPortal(
        <>
          <div
            className="fixed inset-0 z-[120] bg-black/65 backdrop-blur-sm"
            onClick={() => setOpen(false)}
          />
          <div
            className="fixed inset-0 z-[121] flex flex-col overflow-hidden text-white"
            style={{
              backgroundImage:
                "linear-gradient(180deg, rgba(3,14,23,0.42) 0%, rgba(4,18,29,0.3) 45%, rgba(2,8,13,0.74) 100%), url('/bg-winter.jpg')",
              backgroundSize: "cover, cover",
              backgroundPosition: "center 50%, center 50%",
              backgroundRepeat: "no-repeat",
            }}
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/10 bg-gradient-to-l from-cyan-600/25 to-transparent px-5 py-3.5">
              <p className="text-lg font-black">وظایف پیش رو</p>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="بستن"
                className="grid h-9 w-9 place-items-center rounded-full border border-white/15 text-xl text-white/75 hover:bg-white/10"
              >
                ×
              </button>
            </div>

            <div className="grid flex-1 gap-5 overflow-y-auto p-5 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
              {/* ستون اصلی: کارهای محول‌شده و توضیحات */}
              <div className="min-w-0">
                {isAdmin ? (
                  <div className="mb-2">
                    <p className="mb-3 flex items-center gap-2 text-sm font-black text-cyan-100">
                      همه کارهای محول‌شده
                      {manageTasks.length > 0 && (
                        <span className="rounded-full border border-cyan-300/35 bg-cyan-400/15 px-2 py-0.5 text-[10px]">
                          {fa(String(manageTasks.length))}
                        </span>
                      )}
                    </p>
                    {manageTasks.length === 0 ? (
                      <p className="rounded-xl border border-white/10 bg-white/[0.03] p-4 text-[13px] text-white/50">
                        هنوز کاری به کارتابلی محول نشده است.
                      </p>
                    ) : (
                      <div className="space-y-3">
                        {manageTasks.map((task) => (
                          <AssignedTaskItem
                            key={task.id}
                            task={task}
                            draft={updateDrafts[task.id] || ""}
                            busy={updateBusy === task.id}
                            currentUserName={currentUserName}
                            isAdmin={isAdmin}
                            onDraftChange={(value) =>
                              setUpdateDrafts((prev) => ({ ...prev, [task.id]: value }))
                            }
                            onAddUpdate={() => addUpdate(task.id)}
                            onEditUpdate={(updateId, text) => editUpdate(task.id, updateId, text)}
                            onToggle={() => toggleAssigned(task)}
                            onDelete={() => removeAssigned(task.id)}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                ) : assigned.length > 0 ? (
                  <div className="mb-2">
                    <p className="mb-3 text-sm font-black text-cyan-100">
                      کارهای محول‌شده به کارتابل من
                    </p>
                    <div className="space-y-3">
                      {assigned.map((task) => (
                        <AssignedTaskItem
                          key={task.id}
                          task={task}
                          draft={updateDrafts[task.id] || ""}
                          busy={updateBusy === task.id}
                          currentUserName={currentUserName}
                          isAdmin={isAdmin}
                          onDraftChange={(value) =>
                            setUpdateDrafts((prev) => ({ ...prev, [task.id]: value }))
                          }
                          onAddUpdate={() => addUpdate(task.id)}
                          onEditUpdate={(updateId, text) => editUpdate(task.id, updateId, text)}
                          onToggle={() => toggleAssigned(task)}
                        />
                      ))}
                    </div>
                  </div>
                ) : (
                  <p className="rounded-xl border border-white/10 bg-white/[0.03] p-4 text-[13px] text-white/50">
                    کار محول‌شده‌ای ندارید.
                  </p>
                )}
              </div>

              {/* ستون کنار: محول کردن کار + وظایف شخصی */}
              <div className="min-w-0 space-y-4">
                <div className="rounded-xl border border-cyan-300/25 bg-cyan-400/5 p-4">
                  <p className="mb-3 text-sm font-black text-cyan-100">
                    {isAdmin ? "محول کردن کار به کارتابل" : "محول کردن کار به مدیریت"}
                  </p>
                  <div className="space-y-2">
                    <input
                      value={assignTitle}
                      onChange={(e) => setAssignTitle(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && assignTask()}
                      placeholder="عنوان کار…"
                      maxLength={120}
                      className="w-full rounded-lg border border-white/15 bg-[#0a2233] px-3 py-2 text-xs font-bold text-white placeholder:text-white/35 focus:border-cyan-300/60 focus:outline-none"
                    />
                    <select
                      value={assignCartable}
                      onChange={(e) => setAssignCartable(e.target.value)}
                      disabled={!isAdmin}
                      className="w-full rounded-lg border border-white/15 bg-[#0a2233] px-3 py-2 text-xs font-bold text-white focus:border-cyan-300/60 focus:outline-none disabled:opacity-70"
                    >
                      <option value="">انتخاب کارتابل مقصد…</option>
                      {cartableGroups.map(([group, list]) => (
                        <optgroup key={group} label={group}>
                          {list.map((c) => (
                            <option key={c.key} value={c.key}>
                              {c.label}
                            </option>
                          ))}
                        </optgroup>
                      ))}
                    </select>
                    <label className="flex items-center gap-2 text-[11px] font-bold text-white/70">
                      <span className="shrink-0">ددلاین (شمسی):</span>
                      <DatePicker
                        ref={datePickerRef}
                        value={assignDue}
                        editable={false}
                        onChange={(v) => {
                          setAssignDue(
                            (v as DateObject) ||
                              new DateObject({ calendar: persian, locale: persian_fa })
                          )
                          datePickerRef.current?.closeCalendar?.()
                        }}
                        calendar={persian}
                        locale={persian_fa}
                        calendarPosition="bottom-right"
                        inputClass="w-36 rounded-lg border border-white/15 bg-[#0a2233] px-2 py-1.5 text-[11px] font-bold text-white focus:border-cyan-300/60 focus:outline-none"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={assignTask}
                      disabled={assignSaving}
                      className="w-full rounded-full bg-cyan-500 px-4 py-2 text-[11px] font-black text-[#03101a] transition hover:bg-cyan-400 disabled:opacity-60"
                    >
                      {assignSaving ? "…" : isAdmin ? "محول کردن به کارتابل" : "محول کردن به مدیریت"}
                    </button>
                    {assignError && (
                      <p className="text-[11px] font-bold text-rose-300">{assignError}</p>
                    )}
                    {assignSuccess && (
                      <p className="text-[11px] font-bold text-emerald-300">{assignSuccess}</p>
                    )}
                  </div>
                </div>

                <div>
                  <div className="mb-3 text-sm font-black text-white/85">وظایف شخصی من</div>
                  <div className="space-y-2 rounded-xl border border-white/10 bg-white/[0.04] p-3">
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

                  <div className="mt-2 space-y-2">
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
                              t.done
                                ? "rounded-full border border-emerald-300/40 bg-emerald-400/20 px-2 py-0.5 text-[9px] text-emerald-100"
                                : t.dueDay === tehranDay(0)
                                  ? "rounded-full border border-cyan-300/45 bg-cyan-400/25 px-2 py-0.5 text-[9px] text-cyan-50"
                                  : "rounded-full border border-white/10 bg-white/10 px-2 py-0.5 text-[9px] text-white/70"
                            }
                          >
                            {t.done ? "انجام شد" : dayLabel(t.dueDay)}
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
            </div>
          </div>
        </>,
        document.body
      )}
    </div>
  )
}
