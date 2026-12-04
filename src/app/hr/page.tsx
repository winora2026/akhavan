"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { DateObject } from "react-multi-date-picker"
import persian from "react-date-object/calendars/persian"
import persian_fa from "react-date-object/locales/persian_fa"

const BG =
  "url('https://i.postimg.cc/k4QL4Dsd/1F9CD217-645E-43FC-8039-84DC1134B6DA.png')"

type Stats = {
  totalEmployees: number
  activeEmployees: number
  pendingLeaves: number
  todayAttendance: number
  todayAbsent: number
  loading: boolean
}

function todayIsoRange() {
  const start = new Date()
  start.setHours(0, 0, 0, 0)
  const end = new Date()
  end.setHours(23, 59, 59, 999)
  return { from: start.toISOString(), to: end.toISOString() }
}

function formatFaToday() {
  try {
    return new DateObject({
      date: new Date(),
      calendar: persian,
      locale: persian_fa,
    }).format("dddd D MMMM YYYY")
  } catch {
    return new Date().toLocaleDateString("fa-IR")
  }
}

export default function HrDashboardPage() {
  const [stats, setStats] = useState<Stats>({
    totalEmployees: 0,
    activeEmployees: 0,
    pendingLeaves: 0,
    todayAttendance: 0,
    todayAbsent: 0,
    loading: true,
  })
  const [userName, setUserName] = useState("")

  useEffect(() => {
    ;(async () => {
      try {
        const me = await fetch("/api/auth/me").then((r) => r.json())
        if (me?.user?.displayName) setUserName(me.user.displayName)
      } catch {}
    })()
  }, [])

  useEffect(() => {
    ;(async () => {
      try {
        const { from, to } = todayIsoRange()
        const [empRes, leaveRes, attRes] = await Promise.all([
          fetch("/api/hr/employees"),
          fetch("/api/hr/leave-requests?status=PENDING"),
          fetch(`/api/hr/attendance?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`),
        ])

        const empData = empRes.ok ? await empRes.json() : { items: [] }
        const leaveData = leaveRes.ok ? await leaveRes.json() : { items: [] }
        const attData = attRes.ok ? await attRes.json() : { items: [], summary: null }

        const employees = empData.items || []
        const active = employees.filter((e: any) => e.isActive !== false)
        const attendanceCount =
          attData.summary?.count ?? (attData.items || []).length
        const absent = Math.max(0, active.length - attendanceCount)

        setStats({
          totalEmployees: employees.length,
          activeEmployees: active.length,
          pendingLeaves: (leaveData.items || []).length,
          todayAttendance: attendanceCount,
          todayAbsent: absent,
          loading: false,
        })
      } catch {
        setStats((s) => ({ ...s, loading: false }))
      }
    })()
  }, [])

  const cards = [
    {
      title: "کل پرسنل",
      value: stats.totalEmployees,
      sub: `${stats.activeEmployees} فعال`,
      href: "/hr/employees",
      color: "from-slate-700 to-slate-900",
    },
    {
      title: "حاضرین امروز",
      value: stats.todayAttendance,
      sub: "بر اساس تردد ثبت‌شده",
      href: "/hr/attendance",
      color: "from-teal-600 to-teal-800",
    },
        {
      title: "غایبین",
      value: stats.todayAbsent,
      sub: "فعال منهای حاضر امروز",
      href: "/hr/attendance",
      color: "from-amber-500 to-orange-600",
    },
    {
      title: "درخواست در انتظار",
      value: stats.pendingLeaves,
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
      href: "/hr/approvals",
      title: "کارتابل مدیر",
      desc: "تأیید یا رد درخواست‌های پرسنلی",
    },
  ]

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
        <div className="flex flex-wrap items-center gap-3 mb-5">
          <Link
            href="/"
            className="rounded-xl bg-white/90 border border-teal-200 px-4 py-2 font-bold text-blue-900"
          >
            بازگشت
          </Link>
          <div>
            <h1 className="text-xl md:text-2xl font-black text-blue-950">
              منابع انسانی
            </h1>
            <p className="text-xs font-semibold text-blue-800/80 mt-0.5">
              {formatFaToday()}
              {userName ? ` · ${userName}` : ""}
            </p>
          </div>
        </div>

        {/* کارت‌های آماری */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
          {cards.map((c) => (
            <Link
              key={c.title}
              href={c.href}
              className={`rounded-2xl bg-gradient-to-br ${c.color} text-white p-4 shadow-lg hover:scale-[1.02] transition`}
            >
              <p className="text-xs font-bold opacity-90">{c.title}</p>
              <p className="text-3xl font-black mt-1 tabular-nums">
                {stats.loading ? "…" : c.value}
              </p>
              <p className="text-[11px] mt-1 opacity-80">{c.sub}</p>
            </Link>
          ))}
        </div>

        {/* میانبرها */}
        <h2 className="font-black text-blue-950 mb-3 text-base">دسترسی سریع</h2>
        <div className="grid sm:grid-cols-2 gap-3 mb-6">
          {links.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className="rounded-2xl bg-white/90 border border-teal-200 p-4 shadow hover:bg-teal-50/80 transition"
            >
              <p className="font-black text-blue-950">{l.title}</p>
              <p className="text-xs text-blue-800/80 mt-1 font-semibold">
                {l.desc}
              </p>
            </Link>
          ))}
        </div>

        <div className="rounded-2xl bg-white/85 border border-teal-200 p-4 text-sm text-blue-900 leading-7">
          <p className="font-black mb-1">نکته</p>
          <ul className="list-disc list-inside space-y-1 text-xs font-semibold">
            <li>
              «بدون تردد» تقریبی است: تعداد پرسنل فعال منهای رکورد تردد امروز.
            </li>
            <li>
              برای گزارش دقیق‌تر، بعداً به نرم‌افزار پردازش تردد / دستگاه وصل
              می‌شود.
            </li>
            <li>
              درخواست‌های مرخصی بعد از تأیید مدیریت از مانده استحقاقی کم می‌شوند.
            </li>
          </ul>
        </div>
      </div>
    </div>
  )
}