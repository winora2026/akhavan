"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"

const BG =
  "linear-gradient(180deg, rgba(5,13,21,0.9) 0%, rgba(7,18,32,0.82) 45%, rgba(3,7,12,0.94) 100%), url('/background.png')"

type Emp = {
  id: string
  personnelCode: string
  displayName: string
  department?: string | null
  groupName?: string | null
  shiftName?: string | null
  mobile?: string | null
  isActive?: boolean
}

type AttRow = {
  id: string
  employee: { id: string; personnelCode: string; displayName: string }
}

function todayRange() {
  const start = new Date()
  start.setHours(0, 0, 0, 0)
  const end = new Date()
  end.setHours(23, 59, 59, 999)
  return { from: start.toISOString(), to: end.toISOString() }
}

function formatFaToday() {
  try {
    return new Date().toLocaleDateString("fa-IR", {
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
    })
  } catch {
    return ""
  }
}

export default function AbsentPage() {
  const [employees, setEmployees] = useState<Emp[]>([])
  const [present, setPresent] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState(true)
  const [q, setQ] = useState("")

  const load = async () => {
    setLoading(true)
    try {
      const { from, to } = todayRange()
      const [empRes, attRes] = await Promise.all([
        fetch("/api/hr/employees"),
        fetch(
          `/api/hr/attendance?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`
        ),
      ])
      const empData = empRes.ok ? await empRes.json() : { items: [] }
      const attData = attRes.ok ? await attRes.json() : { items: [] }
      setEmployees(empData.items || [])
      const ids = new Set<string>()
      for (const r of (attData.items || []) as AttRow[]) {
        const id = r.employee?.id
        if (id) ids.add(id)
      }
      setPresent(ids)
    } catch {
      setEmployees([])
      setPresent(new Set())
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const absent = useMemo(() => {
    const list = employees
      .filter((e) => e.isActive !== false)
      .filter((e) => !present.has(e.id))
      .sort((a, b) => a.personnelCode.localeCompare(b.personnelCode))
    const needle = q.trim()
    if (!needle) return list
    return list.filter(
      (e) =>
        e.personnelCode.includes(needle) ||
        e.displayName.includes(needle) ||
        (e.department || "").includes(needle) ||
        (e.groupName || "").includes(needle)
    )
  }, [employees, present, q])

  const activeCount = employees.filter((e) => e.isActive !== false).length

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
        <div className="flex flex-wrap items-center gap-3 mb-4">
          <Link
            href="/hr"
            className="rounded-xl bg-white/90 border border-teal-200 px-4 py-2 font-bold text-blue-900"
          >
            داشبورد HR
          </Link>
          <h1 className="text-xl md:text-2xl font-black text-blue-950">
            غایبین امروز
          </h1>
          <p className="text-xs font-semibold text-blue-800/80">
            {formatFaToday()}
          </p>
          <div className="mr-auto flex gap-2">
            <Link
              href="/hr/attendance"
              className="text-sm font-bold text-teal-800 underline"
            >
              گزارش تردد
            </Link>
            <button
              onClick={load}
              className="rounded-xl bg-indigo-700 text-white font-bold px-3 py-1.5 text-sm"
            >
              به‌روزرسانی
            </button>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3 mb-4">
          <div className="rounded-xl bg-white/90 border border-teal-200 p-3 text-center">
            <p className="text-xs text-blue-700">پرسنل فعال</p>
            <p className="text-xl font-black text-teal-800">{activeCount}</p>
          </div>
          <div className="rounded-xl bg-white/90 border border-teal-200 p-3 text-center">
            <p className="text-xs text-blue-700">تردد ثبت‌شده</p>
            <p className="text-xl font-black text-teal-800">{present.size}</p>
          </div>
          <div className="rounded-xl bg-white/90 border border-amber-300 p-3 text-center">
            <p className="text-xs text-amber-800">غایب</p>
            <p className="text-xl font-black text-amber-700">{absent.length}</p>
          </div>
        </div>

        <div className="rounded-2xl bg-white/90 border border-teal-200 p-3 mb-4 shadow">
          <input
            className="w-full rounded-xl border border-teal-300 px-3 py-2 font-semibold"
            placeholder="جستجو: کد، نام یا واحد..."
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>

        <div className="rounded-2xl bg-white/90 border border-teal-200 shadow overflow-x-auto">
          {loading ? (
            <p className="p-8 text-center font-bold">در حال بارگذاری...</p>
          ) : absent.length === 0 ? (
            <p className="p-8 text-center font-bold text-teal-800">
              همهٔ پرسنل فعال امروز تردد دارند.
            </p>
          ) : (
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="bg-amber-600 text-white">
                  <th className="p-2 border border-amber-700">ردیف</th>
                  <th className="p-2 border border-amber-700">کد</th>
                  <th className="p-2 border border-amber-700">نام</th>
                  <th className="p-2 border border-amber-700">واحد / گروه</th>
                  <th className="p-2 border border-amber-700">شیفت</th>
                  <th className="p-2 border border-amber-700">موبایل</th>
                </tr>
              </thead>
              <tbody>
                {absent.map((e, idx) => (
                  <tr
                    key={e.id}
                    className="odd:bg-white even:bg-amber-50/50 border-b border-amber-100"
                  >
                    <td className="p-2 text-center font-bold">{idx + 1}</td>
                    <td className="p-2 text-center font-black text-amber-800">
                      {e.personnelCode}
                    </td>
                    <td className="p-2 font-bold text-blue-950">
                      {e.displayName}
                    </td>
                    <td className="p-2 text-center text-xs">
                      {e.department || e.groupName || "—"}
                    </td>
                    <td className="p-2 text-center text-xs">
                      {e.shiftName || "—"}
                    </td>
                    <td className="p-2 text-center text-xs" dir="ltr">
                      {e.mobile || "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <p className="mt-2 text-xs font-semibold text-blue-900/80 bg-white/70 rounded-xl px-3 py-2 border border-teal-100 inline-block">
          غایب یعنی پرسنل فعالی که برای امروز هیچ رکورد ترددی ندارد. مرخصی
          تأییدشده در این لیست جدا نشده است.
        </p>
      </div>
    </div>
  )
}
