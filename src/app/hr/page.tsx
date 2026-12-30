"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import DatePicker, { DateObject } from "react-multi-date-picker"
import persian from "react-date-object/calendars/persian"
import persian_fa from "react-date-object/locales/persian_fa"

const BG =
  "linear-gradient(180deg, rgba(5,13,21,0.9) 0%, rgba(7,18,32,0.82) 45%, rgba(3,7,12,0.94) 100%), url('/background.png')"

type Emp = {
  id: string
  personnelCode: string
  displayName: string
  department?: string | null
  groupName?: string | null
  isActive?: boolean
}

type AttItem = {
  id: string
  checkIn?: string | null
  checkOut?: string | null
  delayMinutes?: number | null
  earlyMinutes?: number | null
  overtimeMin?: number | null
  leaveType?: string | null
  leaveMinutes?: number | null
  employee: { id: string; personnelCode: string; displayName: string }
}

type Row = {
  id: string
  personnelCode: string
  displayName: string
  detail?: string
}

type TabKey = "DELAY" | "EARLY" | "LEAVE" | "ABSENT"

function dayRange(d: DateObject) {
  const base = d?.toDate ? d.toDate() : new Date()
  const start = new Date(base)
  start.setHours(0, 0, 0, 0)
  const end = new Date(base)
  end.setHours(23, 59, 59, 999)
  return { from: start.toISOString(), to: end.toISOString() }
}

function formatFaSelected(d: DateObject) {
  try {
    return d.format("dddd D MMMM YYYY")
  } catch {
    return ""
  }
}

function fmtMinShort(m?: number | null) {
  if (m == null || Number.isNaN(m)) return "—"
  const h = Math.floor(m / 60)
  const min = m % 60
  if (h <= 0) return `${min}د`
  return `${h}:${String(min).padStart(2, "0")}`
}

export default function HrDashboardPage() {
  const [date, setDate] = useState<any>(
    new DateObject({ calendar: persian, locale: persian_fa })
  )
  const [employees, setEmployees] = useState<Emp[]>([])
  const [items, setItems] = useState<AttItem[]>([])
  const [pendingLeaves, setPendingLeaves] = useState(0)
  const [userName, setUserName] = useState("")
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState<TabKey>("DELAY")

  useEffect(() => {
    ;(async () => {
      try {
        const me = await fetch("/api/auth/me").then((r) => r.json())
        if (me?.user?.displayName) setUserName(me.user.displayName)
      } catch {}
    })()
  }, [])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      setLoading(true)
      try {
        const { from, to } = dayRange(date)
        const [empRes, leaveRes, attRes] = await Promise.all([
          fetch("/api/hr/employees"),
          fetch("/api/hr/leave-requests?status=PENDING"),
          fetch(
            `/api/hr/attendance?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`
          ),
        ])
        const empData = empRes.ok ? await empRes.json() : { items: [] }
        const leaveData = leaveRes.ok ? await leaveRes.json() : { items: [] }
        const attData = attRes.ok ? await attRes.json() : { items: [] }
        if (cancelled) return
        setEmployees(empData.items || [])
        setPendingLeaves((leaveData.items || []).length)
        setItems(attData.items || [])
      } catch {
        if (!cancelled) {
          setEmployees([])
          setItems([])
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [date])

  const active = useMemo(
    () => employees.filter((e) => e.isActive !== false),
    [employees]
  )

  const late = useMemo<Row[]>(
    () =>
      items
        .filter((i) => (i.delayMinutes || 0) > 0)
        .map((i) => ({
          id: i.id,
          personnelCode: i.employee.personnelCode,
          displayName: i.employee.displayName,
          detail: `${fmtMinShort(i.delayMinutes)} تأخیر`,
        }))
        .sort((a, b) => a.personnelCode.localeCompare(b.personnelCode, "fa")),
    [items]
  )

  const early = useMemo<Row[]>(
    () =>
      items
        .filter((i) => (i.earlyMinutes || 0) > 0)
        .map((i) => ({
          id: i.id,
          personnelCode: i.employee.personnelCode,
          displayName: i.employee.displayName,
          detail: `${fmtMinShort(i.earlyMinutes)} تعجیل`,
        }))
        .sort((a, b) => a.personnelCode.localeCompare(b.personnelCode, "fa")),
    [items]
  )

  const onLeave = useMemo<Row[]>(
    () =>
      items
        .filter((i) => !!i.leaveType)
        .map((i) => ({
          id: i.id,
          personnelCode: i.employee.personnelCode,
          displayName: i.employee.displayName,
          detail: `${i.leaveType}${i.leaveMinutes ? ` (${fmtMinShort(i.leaveMinutes)})` : ""}`,
        }))
        .sort((a, b) => a.personnelCode.localeCompare(b.personnelCode, "fa")),
    [items]
  )

  const attendedIds = useMemo(() => {
    const set = new Set<string>()
    for (const i of items) if (i.checkIn || i.checkOut) set.add(i.employee.id)
    return set
  }, [items])

  const leaveIds = useMemo(() => {
    const set = new Set<string>()
    for (const i of items) if (i.leaveType) set.add(i.employee.id)
    return set
  }, [items])

  const absent = useMemo<Row[]>(
    () =>
      active
        .filter((e) => !attendedIds.has(e.id) && !leaveIds.has(e.id))
        .map((e) => ({
          id: e.id,
          personnelCode: e.personnelCode,
          displayName: e.displayName,
          detail: e.department || e.groupName || "",
        }))
        .sort((a, b) => a.personnelCode.localeCompare(b.personnelCode, "fa")),
    [active, attendedIds, leaveIds]
  )

  const cards = [
    {
      title: "کل پرسنل",
      value: employees.length,
      sub: `${active.length} فعال`,
      href: "/hr/employees",
      color: "from-slate-700 to-slate-900",
    },
    {
      title: "حاضرین",
      value: attendedIds.size,
      sub: "بر اساس تردد ثبت‌شده",
      href: "/hr/attendance",
      color: "from-teal-600 to-teal-800",
    },
    {
      title: "تأخیر",
      value: late.length,
      sub: "نفر با تأخیر",
      href: "/hr/attendance",
      color: "from-orange-500 to-orange-700",
    },
    {
      title: "تعجیل",
      value: early.length,
      sub: "نفر با خروج زودتر",
      href: "/hr/attendance",
      color: "from-amber-500 to-yellow-700",
    },
    {
      title: "مرخصی",
      value: onLeave.length,
      sub: "استعلاجی / استحقاقی / ساعتی",
      href: "/hr/attendance",
      color: "from-purple-600 to-fuchsia-800",
    },
    {
      title: "غایبین",
      value: absent.length,
      sub: "فعال منهای حاضر و مرخصی",
      href: "/hr/absent",
      color: "from-rose-500 to-red-700",
    },
    {
      title: "درخواست در انتظار",
      value: pendingLeaves,
      sub: "مرخصی / مأموریت",
      href: "/hr/approvals",
      color: "from-blue-600 to-indigo-700",
    },
  ]

  const links = [
    {
      href: "/hr/employees",
      title: "مدیریت پرسنل",
      desc: "ثبت، ویرایش، پروفایل و اتصال کاربر",
    },
    {
      href: "/hr/attendance",
      title: "حضور و غیاب",
      desc: "گزارش تردد، ثبت دستی، ورود CSV",
    },
    {
      href: "/hr/leave",
      title: "درخواست مرخصی",
      desc: "ثبت روزانه / ساعتی توسط پرسنل",
    },
    {
      href: "/hr/overtime",
      title: "درخواست اضافه‌کاری",
      desc: "ثبت اضافه‌کاری توسط پرسنل",
    },
    {
      href: "/hr/approvals",
      title: "کارتابل مدیر",
      desc: "تأیید یا رد درخواست‌های پرسنلی",
    },
  ]

  const tabs: { key: TabKey; label: string; rows: Row[]; tone: string }[] = [
    { key: "DELAY", label: "تأخیری‌ها", rows: late, tone: "text-orange-300" },
    { key: "EARLY", label: "تعجیلی‌ها", rows: early, tone: "text-amber-300" },
    { key: "LEAVE", label: "مرخصی‌ها", rows: onLeave, tone: "text-fuchsia-300" },
    { key: "ABSENT", label: "غایبین", rows: absent, tone: "text-rose-300" },
  ]
  const activeTab = tabs.find((t) => t.key === tab) || tabs[0]

  return (
    <div
      className="min-h-screen p-4 md:p-6 bg-cover bg-center bg-fixed"
      dir="rtl"
      style={{
        fontFamily: "Vazirmatn, Tahoma, Arial, sans-serif",
        backgroundImage: BG,
      }}
    >
      <div className="max-w-6xl mx-auto">
        <style>{`
          .hr-date-input {
            width: 160px !important;
            border-radius: 12px !important;
            border: 1px solid #67e8f9 !important;
            background-color: #ffffff !important;
            color: #0b1220 !important;
            padding: 8px 12px !important;
            font-weight: 800 !important;
            text-align: center;
          }
        `}</style>
        <div className="flex flex-wrap items-center gap-3 mb-5">
          <Link
            href="/"
            className="rounded-xl bg-[#0d2c40] border border-cyan-300/40 px-4 py-2 font-bold text-white"
          >
            بازگشت
          </Link>
          <div>
            <h1 className="text-xl md:text-2xl font-black text-white">
              منابع انسانی
            </h1>
            <p className="text-xs font-semibold text-sky-100/80 mt-0.5">
              {formatFaSelected(date)}
              {userName ? ` · ${userName}` : ""}
            </p>
          </div>
          <div className="mr-auto">
            <label className="block text-xs font-bold text-sky-100 mb-1">
              انتخاب تاریخ
            </label>
            <DatePicker
              value={date}
              onChange={setDate}
              calendar={persian}
              locale={persian_fa}
              inputClass="hr-date-input"
            />
          </div>
        </div>

        {/* کارت‌های آماری */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
          {cards.map((c) => (
            <Link
              key={c.title}
              href={c.href}
              className={`rounded-2xl bg-gradient-to-br ${c.color} text-white p-4 shadow-lg ring-1 ring-white/15 hover:scale-[1.02] transition`}
            >
              <p className="text-xs font-bold opacity-90">{c.title}</p>
              <p className="text-3xl font-black mt-1 tabular-nums">
                {loading ? "…" : c.value}
              </p>
              <p className="text-[11px] mt-1 opacity-80">{c.sub}</p>
            </Link>
          ))}
        </div>

        {/* فهرست افراد */}
        <div className="rounded-2xl bg-[#0a2233]/80 border border-white/10 shadow mb-6 overflow-hidden">
          <div className="flex flex-wrap gap-2 p-3 border-b border-white/10">
            {tabs.map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setTab(t.key)}
                className={`rounded-xl px-3 py-1.5 text-sm font-bold border transition ${
                  tab === t.key
                    ? "bg-teal-500 text-[#03101a] border-teal-300"
                    : "bg-white/10 text-white/90 border-white/15 hover:bg-white/20"
                }`}
              >
                {t.label}
                <span className="mr-1.5 opacity-80">({t.rows.length})</span>
              </button>
            ))}
          </div>
          {loading ? (
            <p className="p-6 text-center font-bold text-white/90">
              در حال بارگذاری...
            </p>
          ) : activeTab.rows.length === 0 ? (
            <p className="p-6 text-center font-bold text-sky-100/70">
              موردی در این بخش نیست
            </p>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2 p-3">
              {activeTab.rows.map((r) => (
                <div
                  key={r.id}
                  className="rounded-xl border border-white/10 bg-[#0d2c40]/80 px-3 py-2 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-white truncate">
                      {r.displayName}
                    </p>
                    <p className="text-[11px] text-sky-100/70">
                      {r.personnelCode}
                    </p>
                  </div>
                  {r.detail && (
                    <span className={`text-xs font-bold ${activeTab.tone} text-left`}>
                      {r.detail}
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* میانبرها */}
        <h2 className="font-black text-white mb-3 text-base">دسترسی سریع</h2>
        <div className="grid sm:grid-cols-2 gap-3 mb-6">
          {links.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className="rounded-2xl bg-[#0a2233]/85 border border-cyan-300/25 p-4 shadow hover:bg-[#0d2c40] transition"
            >
              <p className="font-black text-white">{l.title}</p>
              <p className="text-xs text-sky-100/80 mt-1 font-semibold">
                {l.desc}
              </p>
            </Link>
          ))}
        </div>

        <div className="rounded-2xl bg-[#0a2233]/80 border border-white/10 p-4 text-sm text-sky-50/90 leading-7">
          <p className="font-black mb-1 text-white">نکته</p>
          <ul className="list-disc list-inside space-y-1 text-xs font-semibold">
            <li>
              آمار و فهرست‌ها برای تاریخ انتخاب‌شده است؛ با انتخاب تاریخ دیگر به‌روز
              می‌شود.
            </li>
            <li>
              مرخصی از رکورد تردد همان روز خوانده می‌شود (استعلاجی، استحقاقی، ساعتی).
            </li>
            <li>
              «غایب» پرسنل فعالی است که نه تردد دارد و نه مرخصی.
            </li>
          </ul>
        </div>
      </div>
    </div>
  )
}
