"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import DatePicker, { DateObject } from "react-multi-date-picker"
import persian from "react-date-object/calendars/persian"
import persian_fa from "react-date-object/locales/persian_fa"

const BG =
  "url('https://i.postimg.cc/k4QL4Dsd/1F9CD217-645E-43FC-8039-84DC1134B6DA.png')"

type Emp = {
  id: string
  personnelCode: string
  displayName: string
  groupName?: string | null
}

type Row = {
  id: string
  date: string
  checkIn?: string | null
  checkOut?: string | null
  workMinutes?: number | null
  delayMinutes?: number | null
  earlyMinutes?: number | null
  overtimeMin?: number | null
  leaveType?: string | null
  leaveMinutes?: number | null
  shiftName?: string | null
  deviceName?: string | null
  source?: string
  notes?: string | null
  employee: {
    personnelCode: string
    displayName: string
    groupName?: string | null
    department?: string | null
  }
}

function formatFa(d?: string) {
  if (!d) return "—"
  try {
    return new Date(d).toLocaleDateString("fa-IR")
  } catch {
    return "—"
  }
}

function fmtMin(m?: number | null) {
  if (m == null || Number.isNaN(m)) return "—"
  const h = Math.floor(m / 60)
  const min = m % 60
  if (h <= 0) return `${min} دقیقه`
  return `${h} ساعت و ${min} دقیقه`
}

function fmtMinShort(m?: number | null) {
  if (m == null || Number.isNaN(m)) return "—"
  const h = Math.floor(m / 60)
  const min = m % 60
  if (h <= 0) return `${min}د`
  return `${h}:${String(min).padStart(2, "0")}`
}

export default function AttendancePage() {
  const [items, setItems] = useState<Row[]>([])
  const [summary, setSummary] = useState<{
    count: number
    totalWorkMinutes: number
    totalDelayMinutes: number
    totalEarlyMinutes?: number
    totalOvertimeMinutes?: number
    totalLeaveMinutes?: number
  } | null>(null)
  const [employees, setEmployees] = useState<Emp[]>([])
  const [loading, setLoading] = useState(false)

  const [from, setFrom] = useState<any>(
    new DateObject({ calendar: persian, locale: persian_fa })
  )
  const [to, setTo] = useState<any>(
    new DateObject({ calendar: persian, locale: persian_fa })
  )
  const [q, setQ] = useState("")
  const [employeeId, setEmployeeId] = useState("")

  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState({
    employeeId: "",
    date: new DateObject({ calendar: persian, locale: persian_fa }) as any,
    checkIn: "08:00",
    checkOut: "17:00",
    delayMinutes: "",
    earlyMinutes: "",
    leaveType: "",
    leaveMinutes: "",
    notes: "",
  })
  const [saving, setSaving] = useState(false)
  const [syncing, setSyncing] = useState(false)

  /** تایم‌لاین یک روز */
  const [timeline, setTimeline] = useState<Row | null>(null)

  useEffect(() => {
    ;(async () => {
      try {
        const res = await fetch("/api/hr/employees")
        const data = await res.json()
        setEmployees(
          [...(data.items || [])].sort((a: Emp, b: Emp) =>
            a.personnelCode.localeCompare(b.personnelCode, "fa")
          )
        )
      } catch {}
    })()
  }, [])

  const load = async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams()
      if (from?.toDate) params.set("from", from.toDate().toISOString())
      if (to?.toDate) params.set("to", to.toDate().toISOString())
      if (q.trim()) params.set("q", q.trim())
      if (employeeId) params.set("employeeId", employeeId)

      const res = await fetch(`/api/hr/attendance?${params.toString()}`)
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "خطا")
      setItems(data.items || [])
      setSummary(data.summary || null)
    } catch (e: any) {
      alert(e.message)
      setItems([])
      setSummary(null)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const submitManual = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.employeeId) return alert("پرسنل را انتخاب کنید")
    if (!form.date) return alert("تاریخ را انتخاب کنید")
    setSaving(true)
    try {
      const res = await fetch("/api/hr/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          employeeId: form.employeeId,
          date: form.date.toDate().toISOString(),
          checkIn: form.checkIn || null,
          checkOut: form.checkOut || null,
          delayMinutes: form.delayMinutes ? Number(form.delayMinutes) : null,
          earlyMinutes: form.earlyMinutes ? Number(form.earlyMinutes) : null,
          leaveType: form.leaveType || null,
          leaveMinutes: form.leaveMinutes ? Number(form.leaveMinutes) : null,
          notes: form.notes || null,
          source: "MANUAL",
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || data.errors?.[0] || "خطا")
      setShowForm(false)
      load()
    } catch (err: any) {
      alert(err.message)
    } finally {
      setSaving(false)
    }
  }

  /** دریافت تردد از دیتابیس دستگاه ساعت‌زنی */
  const syncFromDevice = async () => {
    if (!from?.toDate || !to?.toDate) return alert("بازه تاریخ را انتخاب کنید")
    setSyncing(true)
    try {
      const res = await fetch("/api/hr/attendance/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          from: from.toDate().toISOString(),
          to: to.toDate().toISOString(),
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "خطا در دریافت از دستگاه")
      const parts = [
        `تردد خام دستگاه: ${data.devicePunches}`,
        ...(data.deviceLive ? [`مستقیم از دستگاه: ${data.deviceLive}`] : []),
        `ثبت جدید: ${data.created}`,
        `به‌روزرسانی: ${data.updated}`,
      ]
      if (data.unmatchedCodes?.length)
        parts.push(`کد بدون پرسنل: ${data.unmatchedCodes.join("، ")}`)
      if (data.invalidTimes) parts.push(`ساعت نامعتبر: ${data.invalidTimes}`)
      alert(parts.join("\n"))
      load()
    } catch (e: any) {
      alert(e.message)
    } finally {
      setSyncing(false)
    }
  }

  const onImportFile = async (file: File) => {
    const text = await file.text()
    const lines = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
    if (lines.length < 2) return alert("فایل خالی است")

    const header = lines[0].split(/[,;\t]/).map((h) => h.trim().toLowerCase())
    const idx = (names: string[]) =>
      header.findIndex((h) => names.some((n) => h.includes(n)))

    const iCode = idx(["code", "personnel", "کد", "شماره"])
    const iDate = idx(["date", "تاریخ"])
    const iIn = idx(["in", "ورود", "checkin"])
    const iOut = idx(["out", "خروج", "checkout"])

    if (iCode < 0 || iDate < 0) {
      return alert(
        "ستون کد پرسنلی و تاریخ الزامی است. مثال: personnelCode,date,checkIn,checkOut"
      )
    }

    const rows = []
    for (let li = 1; li < lines.length; li++) {
      const cols = lines[li].split(/[,;\t]/)
      const code = (cols[iCode] || "").trim()
      const dateRaw = (cols[iDate] || "").trim()
      if (!code || !dateRaw) continue
      rows.push({
        personnelCode: code,
        date: dateRaw,
        checkIn: iIn >= 0 ? (cols[iIn] || "").trim() : null,
        checkOut: iOut >= 0 ? (cols[iOut] || "").trim() : null,
        source: "IMPORT",
      })
    }

    if (!rows.length) return alert("ردیفی پیدا نشد")

    const res = await fetch("/api/hr/attendance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items: rows }),
    })
    const data = await res.json()
    if (!res.ok) return alert(data.error || "خطا در ورود فایل")
    alert(
      `ثبت شد: ${data.created}${
        data.errors?.length ? ` | خطا: ${data.errors.length}` : ""
      }`
    )
    load()
  }

  return (
    <div
      className="min-h-screen p-4 md:p-6 bg-cover bg-center bg-fixed"
      dir="rtl"
      style={{
        fontFamily: "Vazirmatn, Tahoma, Arial, sans-serif",
        backgroundImage: BG,
      }}
    >
      <div className="max-w-7xl mx-auto">
        <div className="flex flex-wrap items-center gap-3 mb-4">
          <Link
            href="/"
            className="rounded-xl bg-white/90 border border-teal-200 px-4 py-2 font-bold text-blue-900"
          >
            بازگشت
          </Link>
          <h1 className="text-xl md:text-2xl font-black text-blue-950">
            حضور و غیاب · گزارش تردد
          </h1>
          <div className="mr-auto flex flex-wrap gap-2">
            <Link href="/hr" className="text-sm font-bold text-teal-800 underline">
              داشبورد HR
            </Link>
            <Link
              href="/hr/leave"
              className="text-sm font-bold text-teal-800 underline"
            >
              مرخصی
            </Link>
            <Link
              href="/hr/employees"
              className="text-sm font-bold text-teal-800 underline"
            >
              پرسنل
            </Link>
            <Link
              href="/hr/shifts"
              className="text-sm font-bold text-teal-800 underline"
            >
              شیفت‌ها
            </Link>
            <Link
              href="/hr/approvals"
              className="text-sm font-bold text-teal-800 underline"
            >
              کارتابل مدیر
            </Link>
          </div>
        </div>

        {/* فیلتر */}
        <div className="rounded-2xl bg-white/90 backdrop-blur border border-teal-200 p-4 mb-4 shadow flex flex-wrap gap-3 items-end">
          <div>
            <label className="block text-xs font-bold text-blue-900 mb-1">
              از تاریخ
            </label>
            <DatePicker
              value={from}
              onChange={setFrom}
              calendar={persian}
              locale={persian_fa}
              inputClass="rounded-xl border border-teal-300 px-3 py-2 w-[130px]"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-blue-900 mb-1">
              تا تاریخ
            </label>
            <DatePicker
              value={to}
              onChange={setTo}
              calendar={persian}
              locale={persian_fa}
              inputClass="rounded-xl border border-teal-300 px-3 py-2 w-[130px]"
            />
          </div>
          <div className="min-w-[160px]">
            <label className="block text-xs font-bold text-blue-900 mb-1">
              پرسنل
            </label>
            <select
              className="w-full rounded-xl border border-teal-300 px-3 py-2 font-semibold"
              value={employeeId}
              onChange={(e) => setEmployeeId(e.target.value)}
            >
              <option value="">همه</option>
              {employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.personnelCode} — {e.displayName}
                </option>
              ))}
            </select>
          </div>
          <div className="flex-1 min-w-[160px]">
            <label className="block text-xs font-bold text-blue-900 mb-1">
              جستجو
            </label>
            <input
              className="w-full rounded-xl border border-teal-300 px-3 py-2 font-semibold"
              placeholder="کد یا نام..."
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
          <button
            onClick={load}
            className="rounded-xl bg-blue-900 text-white font-bold px-5 py-2"
          >
            نمایش
          </button>
          <button
            onClick={() => setShowForm(true)}
            className="rounded-xl bg-teal-600 text-white font-bold px-4 py-2"
          >
            + ثبت دستی
          </button>
          <button
            onClick={syncFromDevice}
            disabled={syncing}
            className="rounded-xl bg-indigo-700 text-white font-bold px-4 py-2 text-sm disabled:opacity-60"
          >
            {syncing ? "در حال دریافت..." : "دریافت از دستگاه تردد"}
          </button>
          <label className="rounded-xl border border-teal-400 bg-white px-4 py-2 font-bold text-teal-800 cursor-pointer text-sm">
            ورود CSV
            <input
              type="file"
              accept=".csv,.txt"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) onImportFile(f)
                e.target.value = ""
              }}
            />
          </label>
        </div>

        {summary && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
            <div className="rounded-xl bg-white/90 border border-teal-200 p-3 text-center">
              <p className="text-xs text-blue-700">تعداد رکورد</p>
              <p className="text-xl font-black text-teal-800">{summary.count}</p>
            </div>
            <div className="rounded-xl bg-white/90 border border-teal-200 p-3 text-center">
              <p className="text-xs text-blue-700">جمع کارکرد</p>
              <p className="text-xl font-black text-teal-800">
                {fmtMinShort(summary.totalWorkMinutes)}
              </p>
            </div>
            <div className="rounded-xl bg-white/90 border border-teal-200 p-3 text-center">
              <p className="text-xs text-blue-700">جمع تأخیر</p>
              <p className="text-xl font-black text-orange-700">
                {fmtMinShort(summary.totalDelayMinutes)}
              </p>
            </div>
            <div className="rounded-xl bg-white/90 border border-teal-200 p-3 text-center">
              <p className="text-xs text-blue-700">جمع تعجیل</p>
              <p className="text-xl font-black text-amber-700">
                {fmtMinShort(summary.totalEarlyMinutes ?? 0)}
              </p>
            </div>
          </div>
        )}

        <div className="rounded-2xl bg-white/90 border border-teal-200 shadow overflow-x-auto">
          {loading ? (
            <p className="p-8 text-center font-bold">در حال بارگذاری...</p>
          ) : items.length === 0 ? (
            <p className="p-8 text-center font-bold text-gray-600">
              رکوردی نیست. دکمه‌ی «دریافت از دستگاه تردد» را بزنید یا ثبت دستی/CSV کنید.
            </p>
          ) : (
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="bg-teal-700 text-white">
                  <th className="p-2 border border-teal-800">ردیف</th>
                  <th className="p-2 border border-teal-800">کد</th>
                  <th className="p-2 border border-teal-800">نام</th>
                  <th className="p-2 border border-teal-800">واحد/گروه</th>
                  <th className="p-2 border border-teal-800">تاریخ</th>
                  <th className="p-2 border border-teal-800">ورود</th>
                  <th className="p-2 border border-teal-800">خروج</th>
                  <th className="p-2 border border-teal-800">کارکرد</th>
                  <th className="p-2 border border-teal-800">تأخیر</th>
                  <th className="p-2 border border-teal-800">تعجیل</th>
                  <th className="p-2 border border-teal-800">اضافه‌کار</th>
                  <th className="p-2 border border-teal-800">مرخصی</th>
                  <th className="p-2 border border-teal-800">منبع</th>
                </tr>
              </thead>
              <tbody>
                {items.map((r, idx) => (
                  <tr
                    key={r.id}
                    onClick={() => setTimeline(r)}
                    className="odd:bg-white even:bg-teal-50/40 border-b border-teal-100 hover:bg-teal-100/60 cursor-pointer"
                    title="کلیک برای تایم‌لاین روزانه"
                  >
                    <td className="p-2 text-center font-bold">{idx + 1}</td>
                    <td className="p-2 text-center font-black text-teal-800">
                      {r.employee.personnelCode}
                    </td>
                    <td className="p-2 font-bold">{r.employee.displayName}</td>
                    <td className="p-2 text-center text-xs">
                      {r.employee.department || r.employee.groupName || "—"}
                    </td>
                    <td className="p-2 text-center">{formatFa(r.date)}</td>
                    <td className="p-2 text-center font-bold" dir="ltr">
                      {r.checkIn || "—"}
                    </td>
                    <td className="p-2 text-center font-bold" dir="ltr">
                      {r.checkOut || "—"}
                    </td>
                    <td className="p-2 text-center">
                      {fmtMinShort(r.workMinutes)}
                    </td>
                    <td className="p-2 text-center text-orange-700 font-semibold">
                      {fmtMinShort(r.delayMinutes)}
                    </td>
                    <td className="p-2 text-center text-amber-700 font-semibold">
                      {fmtMinShort(r.earlyMinutes)}
                    </td>
                    <td className="p-2 text-center text-blue-800 font-semibold">
                      {fmtMinShort(r.overtimeMin)}
                    </td>
                    <td className="p-2 text-center text-xs font-bold text-purple-800">
                      {r.leaveType
                        ? `${r.leaveType}${r.leaveMinutes ? ` (${fmtMinShort(r.leaveMinutes)})` : ""}`
                        : "—"}
                    </td>
                    <td className="p-2 text-center text-xs">
                      {r.source === "DEVICE"
                        ? "دستگاه"
                        : r.source === "IMPORT"
                          ? "فایل"
                          : r.source === "API"
                            ? "API"
                            : "دستی"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <p className="mt-2 text-xs font-semibold text-blue-900/80 bg-white/70 rounded-xl px-3 py-2 border border-teal-100 inline-block">
          روی هر ردیف کلیک کنید تا تایم‌لاین همان روز باز شود. CSV:{" "}
          <span className="font-mono" dir="ltr">
            personnelCode,date,checkIn,checkOut
          </span>
        </p>
      </div>

      {/* تایم‌لاین روزانه */}
      {timeline && (
        <div
          className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-3"
          onClick={() => setTimeline(null)}
        >
          <div
            className="bg-slate-900 text-white rounded-2xl w-full max-w-md shadow-2xl p-5"
            onClick={(e) => e.stopPropagation()}
            dir="rtl"
          >
            <div className="flex items-start justify-between mb-4">
              <div>
                <h2 className="font-black text-lg">تایم‌لاین روزانه</h2>
                <p className="text-sm text-slate-300 mt-1">
                  {timeline.employee.displayName}
                  {timeline.employee.department
                    ? ` | ${timeline.employee.department}`
                    : ""}
                  {" | "}
                  {formatFa(timeline.date)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTimeline(null)}
                className="rounded-full bg-white/10 w-9 h-9 font-bold text-lg"
              >
                ×
              </button>
            </div>

            <div className="space-y-4">
              {timeline.checkIn && (
                <TimelineItem time={timeline.checkIn} label="ورود" tone="green" />
              )}
              {/* استراحت نمایشی — تا وقتی لاگ جداگانه استراحت نداریم */}
              {timeline.checkIn && timeline.checkOut && (
                <>
                  <TimelineItem time="12:00" label="شروع استراحت" tone="blue" />
                  <TimelineItem time="12:30" label="پایان استراحت" tone="blue" />
                </>
              )}
              {timeline.checkOut && (
                <TimelineItem time={timeline.checkOut} label="خروج" tone="green" />
              )}
              {!timeline.checkIn && !timeline.checkOut && (
                <p className="text-center text-slate-400 font-bold py-4">
                  رویدادی ثبت نشده
                </p>
              )}
            </div>

            <div className="mt-6 pt-4 border-t border-white/10 space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-400">کارکرد خالص</span>
                <span className="font-black">{fmtMin(timeline.workMinutes)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">تأخیر</span>
                <span className="font-bold text-orange-300">
                  {fmtMin(timeline.delayMinutes)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">تعجیل خروج</span>
                <span className="font-bold text-amber-300">
                  {fmtMin(timeline.earlyMinutes)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">مرخصی</span>
                <span className="font-bold text-purple-300">
                  {timeline.leaveType
                    ? `${timeline.leaveType}${timeline.leaveMinutes ? ` (${fmtMin(timeline.leaveMinutes)})` : ""}`
                    : "—"}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">اضافه‌کاری</span>
                <span className="font-bold text-sky-300">
                  {fmtMin(timeline.overtimeMin)}
                </span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-400">وضعیت</span>
                <span className="rounded-full bg-emerald-500/20 text-emerald-300 text-xs font-bold px-2.5 py-1">
                  {timeline.checkIn && timeline.checkOut
                    ? "ثبت کامل"
                    : timeline.checkIn
                      ? "فقط ورود"
                      : "ناقص"}
                </span>
              </div>
            </div>

            <p className="mt-4 text-[11px] text-slate-500 leading-relaxed">
              بازه استراحت فعلاً نمایشی است. محاسبه دقیق شیفت و استراحت بعد از اتصال
              به نرم‌افزار پردازش تردد تکمیل می‌شود.
            </p>
          </div>
        </div>
      )}

      {/* ثبت دستی */}
      {showForm && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-3">
          <form
            onSubmit={submitManual}
            className="bg-white rounded-2xl p-5 w-full max-w-md space-y-3 shadow-2xl"
          >
            <h2 className="font-black text-lg text-blue-950">ثبت تردد دستی</h2>
            <div>
              <label className="text-xs font-bold">پرسنل</label>
              <select
                className="w-full rounded-xl border px-3 py-2"
                value={form.employeeId}
                onChange={(e) =>
                  setForm({ ...form, employeeId: e.target.value })
                }
                required
              >
                <option value="">انتخاب...</option>
                {employees.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.personnelCode} — {e.displayName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-bold">تاریخ</label>
              <DatePicker
                value={form.date}
                onChange={(d) => setForm({ ...form, date: d })}
                calendar={persian}
                locale={persian_fa}
                inputClass="w-full rounded-xl border px-3 py-2"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-xs font-bold">ورود</label>
                <input
                  type="time"
                  className="w-full rounded-xl border px-3 py-2"
                  value={form.checkIn}
                  onChange={(e) =>
                    setForm({ ...form, checkIn: e.target.value })
                  }
                />
              </div>
              <div>
                <label className="text-xs font-bold">خروج</label>
                <input
                  type="time"
                  className="w-full rounded-xl border px-3 py-2"
                  value={form.checkOut}
                  onChange={(e) =>
                    setForm({ ...form, checkOut: e.target.value })
                  }
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-xs font-bold">تأخیر (دقیقه)</label>
                <input
                  type="number"
                  className="w-full rounded-xl border px-3 py-2"
                  value={form.delayMinutes}
                  onChange={(e) =>
                    setForm({ ...form, delayMinutes: e.target.value })
                  }
                  placeholder="خودکار"
                />
              </div>
              <div>
                <label className="text-xs font-bold">تعجیل (دقیقه)</label>
                <input
                  type="number"
                  className="w-full rounded-xl border px-3 py-2"
                  value={form.earlyMinutes}
                  onChange={(e) =>
                    setForm({ ...form, earlyMinutes: e.target.value })
                  }
                  placeholder="خودکار"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-xs font-bold">مرخصی</label>
                <select
                  className="w-full rounded-xl border px-3 py-2"
                  value={form.leaveType}
                  onChange={(e) =>
                    setForm({ ...form, leaveType: e.target.value })
                  }
                >
                  <option value="">بدون مرخصی</option>
                  <option value="استعلاجی">استعلاجی</option>
                  <option value="استحقاقی">استحقاقی</option>
                  <option value="ساعتی">ساعتی</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-bold">مدت مرخصی ساعتی (دقیقه)</label>
                <input
                  type="number"
                  className="w-full rounded-xl border px-3 py-2"
                  value={form.leaveMinutes}
                  onChange={(e) =>
                    setForm({ ...form, leaveMinutes: e.target.value })
                  }
                  disabled={form.leaveType !== "ساعتی"}
                  placeholder="فقط برای ساعتی"
                />
              </div>
            </div>
            <p className="text-[11px] text-gray-500 leading-5">
              اگر ورود یا خروج ثبت نشده، ساعت دستی را بزنید و ذخیره کنید؛ رکورد همان روز
              کامل می‌شود و ردیف تکراری ساخته نمی‌شود. تأخیر، تعجیل و اضافه‌کار از روی شیفت
              همان فرد حساب می‌شوند.
            </p>
            <div>
              <label className="text-xs font-bold">توضیح</label>
              <input
                className="w-full rounded-xl border px-3 py-2"
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
              />
            </div>
            <div className="flex gap-2 justify-end pt-1">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="rounded-xl border px-4 py-2 font-bold"
              >
                انصراف
              </button>
              <button
                disabled={saving}
                className="rounded-xl bg-teal-600 text-white font-bold px-4 py-2 disabled:opacity-50"
              >
                {saving ? "..." : "ذخیره"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}

function TimelineItem({
  time,
  label,
  tone,
}: {
  time: string
  label: string
  tone: "green" | "blue"
}) {
  return (
    <div className="flex items-center gap-3">
      <span className="font-black text-lg w-14 tabular-nums" dir="ltr">
        {time}
      </span>
      <div className="flex-1">
        <div
          className={`h-2 rounded-full ${
            tone === "green" ? "bg-emerald-500" : "bg-sky-500"
          }`}
        />
      </div>
      <span
        className={`rounded-full text-xs font-bold px-2.5 py-1 ${
          tone === "green"
            ? "bg-emerald-500/20 text-emerald-300"
            : "bg-sky-500/20 text-sky-300"
        }`}
      >
        {label}
      </span>
    </div>
  )
}