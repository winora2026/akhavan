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
  groupName?: string | null
}

type Row = {
  id: string
  date: string
  checkIn?: string | null
  checkOut?: string | null
  punches?: string | null
  checkInManual?: boolean
  checkOutManual?: boolean
  workMinutes?: number | null
  delayMinutes?: number | null
  earlyMinutes?: number | null
  overtimeMin?: number | null
  leaveType?: string | null
  leaveDurationType?: string | null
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

const LEAVE_TYPES = [
  "استحقاقی",
  "استعلاجی",
  "تشویقی",
  "بدون حقوق",
  "مأموریت",
  "سایر",
]

function formatFa(d?: string) {
  if (!d) return "—"
  try {
    return new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(d))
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

function leaveTypeLabel(type?: string | null) {
  if (!type) return "—"
  return type.startsWith("مرخصی") ? type : `مرخصی ${type}`
}

function leaveDurationFa(r: {
  leaveType?: string | null
  leaveDurationType?: string | null
}) {
  if (r.leaveType === "ساعتی") return ""
  if (r.leaveDurationType === "HOURLY") return "ساعتی"
  if (r.leaveDurationType === "DAILY") return "روزانه"
  if (r.leaveType) return "روزانه"
  return ""
}

function isManualIn(r: Row) {
  return !!r.checkInManual
}

function isManualOut(r: Row) {
  return !!r.checkOutManual
}

/** ورودی ساعت ۲۴ ساعته بدون AM/PM (ساعت ۰۰ تا ۲۳ و دقیقه ۰۰ تا ۵۹) */
function Time24Input({
  value,
  onChange,
}: {
  value: string
  onChange: (v: string) => void
}) {
  const parts = (value || "00:00").split(":")
  const hh = String(Math.min(23, Math.max(0, Number(parts[0]) || 0))).padStart(2, "0")
  const mm = String(Math.min(59, Math.max(0, Number(parts[1]) || 0))).padStart(2, "0")
  const selectClass =
    "rounded-xl border border-white/15 bg-white/10 px-2 py-2 text-white font-bold text-center"
  return (
    <div dir="ltr" className="flex items-center gap-1">
      <select
        className={selectClass}
        value={hh}
        onChange={(e) => onChange(`${e.target.value}:${mm}`)}
      >
        {Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0")).map((h) => (
          <option key={h} value={h} className="bg-[#0b1826] text-white">
            {h}
          </option>
        ))}
      </select>
      <span className="font-black text-white">:</span>
      <select
        className={selectClass}
        value={mm}
        onChange={(e) => onChange(`${hh}:${e.target.value}`)}
      >
        {Array.from({ length: 60 }, (_, i) => String(i).padStart(2, "0")).map((m) => (
          <option key={m} value={m} className="bg-[#0b1826] text-white">
            {m}
          </option>
        ))}
      </select>
    </div>
  )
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
    mode: "IN" as "IN" | "OUT" | "BOTH" | "LEAVE",
    checkIn: "08:00",
    checkOut: "17:00",
    delayMinutes: "",
    earlyMinutes: "",
    leaveType: "",
    leaveDurationType: "DAILY" as "DAILY" | "HOURLY",
    leaveStartTime: "08:00",
    leaveEndTime: "12:00",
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

  const load = async (range?: { from?: any; to?: any }) => {
    setLoading(true)
    try {
      const params = new URLSearchParams()
      const f = range?.from ?? from
      const t = range?.to ?? to
      if (f?.toDate) params.set("from", f.toDate().toISOString())
      if (t?.toDate) params.set("to", t.toDate().toISOString())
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

    const payload: any = {
      employeeId: form.employeeId,
      date: form.date.toDate().toISOString(),
      mode: form.mode,
      notes: form.notes || null,
      source: "MANUAL",
    }

    if (form.mode === "IN") {
      if (!form.checkIn) return alert("ساعت ورود را وارد کنید")
      payload.checkIn = form.checkIn
    } else if (form.mode === "OUT") {
      if (!form.checkOut) return alert("ساعت خروج را وارد کنید")
      payload.checkOut = form.checkOut
    } else if (form.mode === "BOTH") {
      if (!form.checkIn || !form.checkOut)
        return alert("ساعت ورود و خروج را وارد کنید")
      payload.checkIn = form.checkIn
      payload.checkOut = form.checkOut
    } else if (form.mode === "LEAVE") {
      if (!form.leaveType) return alert("نوع مرخصی را انتخاب کنید")
      payload.leaveType = form.leaveType
      payload.leaveDurationType = form.leaveDurationType
      if (form.leaveDurationType === "HOURLY") {
        if (!form.leaveStartTime || !form.leaveEndTime)
          return alert("ساعت شروع و پایان مرخصی را وارد کنید")
        payload.leaveStartTime = form.leaveStartTime
        payload.leaveEndTime = form.leaveEndTime
      }
    }

    if (form.mode !== "LEAVE") {
      if (form.delayMinutes) payload.delayMinutes = Number(form.delayMinutes)
      if (form.earlyMinutes) payload.earlyMinutes = Number(form.earlyMinutes)
    }

    setSaving(true)
    try {
      const res = await fetch("/api/hr/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || data.errors?.[0] || "خطا")
      setShowForm(false)
      // نمایش همان روز در جدول تا رکورد ذخیره‌شده دیده شود
      if (form.date) {
        setFrom(form.date)
        setTo(form.date)
        load({ from: form.date, to: form.date })
      } else {
        load()
      }
    } catch (err: any) {
      alert(err.message)
    } finally {
      setSaving(false)
    }
  }

  const removePunch = async (id: string, field: "IN" | "OUT") => {
    const label = field === "IN" ? "ورود" : "خروج"
    if (!confirm(`ساعت ${label} این ردیف حذف شود؟`)) return
    try {
      const res = await fetch("/api/hr/attendance", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, field }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || "خطا در حذف")
      setTimeline(null)
      load()
    } catch (e: any) {
      alert(e.message)
    }
  }

  const removeRow = async (row: { id: string; date: string; employee: { displayName: string } }) => {
    if (
      !confirm(
        `کل رکورد ${row.employee.displayName} در تاریخ ${formatFa(row.date)} حذف شود؟`
      )
    )
      return
    try {
      const res = await fetch("/api/hr/attendance", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: row.id, field: "ALL" }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || "خطا در حذف")
      setTimeline(null)
      load()
    } catch (e: any) {
      alert(e.message)
    }
  }

  const removeLeave = async (row: { id: string; date: string; employee: { displayName: string } }) => {
    if (
      !confirm(
        `مرخصی ${row.employee.displayName} در تاریخ ${formatFa(row.date)} حذف شود؟`
      )
    )
      return
    try {
      const res = await fetch("/api/hr/attendance", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: row.id, field: "LEAVE" }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || "خطا در حذف مرخصی")
      setTimeline(null)
      load()
    } catch (e: any) {
      alert(e.message)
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
      className="min-h-screen p-2 md:p-3 bg-cover bg-center"
      dir="rtl"
      style={{
        fontFamily: "Vazirmatn, Tahoma, Arial, sans-serif",
        backgroundImage: BG,
      }}
    >
      <div className="mx-auto max-w-7xl rounded-[28px] border border-white/10 bg-white/[0.015] p-3 shadow-[0_35px_120px_-45px_rgba(0,0,0,0.9)] md:rounded-[36px] md:p-6 lg:min-h-[calc(100dvh-4rem)]">
        <div className="flex flex-wrap items-center gap-3 mb-4">
          <Link
            href="/"
            className="rounded-xl bg-white/[0.06] border border-white/10 px-4 py-2 font-bold text-white/85"
          >
            بازگشت
          </Link>
          <h1 className="text-xl md:text-2xl font-black text-white/95">
            حضور و غیاب · گزارش تردد
          </h1>
          <div className="mr-auto flex flex-wrap gap-2">
            <Link href="/hr" className="text-sm font-bold text-sky-200/85 underline">
              داشبورد HR
            </Link>
            <Link
              href="/hr/leave"
              className="text-sm font-bold text-sky-200/85 underline"
            >
              مرخصی
            </Link>
            <Link
              href="/hr/employees"
              className="text-sm font-bold text-sky-200/85 underline"
            >
              پرسنل
            </Link>
            <Link
              href="/hr/shifts"
              className="text-sm font-bold text-sky-200/85 underline"
            >
              شیفت‌ها
            </Link>
            <Link
              href="/hr/approvals"
              className="text-sm font-bold text-sky-200/85 underline"
            >
              کارتابل مدیر
            </Link>
          </div>
        </div>

        {/* فیلتر */}
        <div className="rounded-2xl bg-white/[0.06] backdrop-blur border border-white/10 p-4 mb-4 shadow flex flex-wrap gap-3 items-end">
          <div>
            <label className="block text-xs font-bold text-white/85 mb-1">
              از تاریخ
            </label>
            <DatePicker
              value={from}
              onChange={setFrom}
              calendar={persian}
              locale={persian_fa}
              inputClass="rounded-xl border border-white/15 bg-white/10 px-3 py-2 text-white w-[130px]"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-white/85 mb-1">
              تا تاریخ
            </label>
            <DatePicker
              value={to}
              onChange={setTo}
              calendar={persian}
              locale={persian_fa}
              inputClass="rounded-xl border border-white/15 bg-white/10 px-3 py-2 text-white w-[130px]"
            />
          </div>
          <div className="min-w-[160px]">
            <label className="block text-xs font-bold text-white/85 mb-1">
              پرسنل
            </label>
            <select
              className="w-full rounded-xl border border-white/15 bg-white/10 px-3 py-2 font-semibold text-white placeholder:text-white/40"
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
            <label className="block text-xs font-bold text-white/85 mb-1">
              جستجو
            </label>
            <input
              className="w-full rounded-xl border border-white/15 bg-white/10 px-3 py-2 font-semibold text-white placeholder:text-white/40"
              placeholder="کد یا نام..."
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
          <button
            onClick={() => load()}
            className="rounded-xl bg-sky-600 text-white font-bold px-5 py-2"
          >
            نمایش
          </button>
          <button
            onClick={() => setShowForm(true)}
            className="rounded-xl bg-teal-500 text-white font-bold px-4 py-2"
          >
            + ثبت دستی
          </button>
          <button
            onClick={syncFromDevice}
            disabled={syncing}
            className="rounded-xl bg-indigo-500 text-white font-bold px-4 py-2 text-sm disabled:opacity-60"
          >
            {syncing ? "در حال دریافت..." : "دریافت از دستگاه تردد"}
          </button>
          <label className="rounded-xl border border-white/20 bg-white/10 px-4 py-2 font-bold text-sky-200/85 cursor-pointer text-sm">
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
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-4">
            <div className="rounded-xl bg-[#0d2c40] border border-sky-300/35 p-3 text-center shadow-lg">
              <p className="text-sm font-bold text-white/85">تعداد رکورد</p>
              <p className="text-2xl font-black text-white">{summary.count}</p>
            </div>
            <div className="rounded-xl bg-[#0d2c40] border border-sky-300/35 p-3 text-center shadow-lg">
              <p className="text-sm font-bold text-white/85">جمع کارکرد</p>
              <p className="text-2xl font-black text-cyan-300">
                {fmtMinShort(summary.totalWorkMinutes)}
              </p>
            </div>
            <div className="rounded-xl bg-[#0d2c40] border border-sky-300/35 p-3 text-center shadow-lg">
              <p className="text-sm font-bold text-white/85">جمع تأخیر</p>
              <p className="text-2xl font-black text-orange-300">
                {fmtMinShort(summary.totalDelayMinutes)}
              </p>
            </div>
            <div className="rounded-xl bg-[#0d2c40] border border-sky-300/35 p-3 text-center shadow-lg">
              <p className="text-sm font-bold text-white/85">جمع تعجیل</p>
              <p className="text-2xl font-black text-amber-300">
                {fmtMinShort(summary.totalEarlyMinutes ?? 0)}
              </p>
            </div>
            <div className="rounded-xl bg-[#0d2c40] border border-sky-300/35 p-3 text-center shadow-lg">
              <p className="text-sm font-bold text-white/85">جمع اضافه‌کار</p>
              <p className="text-2xl font-black text-sky-300">
                {fmtMinShort(summary.totalOvertimeMinutes ?? 0)}
              </p>
            </div>
          </div>
        )}

        <div className="rounded-2xl bg-white/[0.06] border border-white/10 shadow overflow-x-auto">
          {loading ? (
            <p className="p-8 text-center font-bold">در حال بارگذاری...</p>
          ) : items.length === 0 ? (
            <p className="p-8 text-center font-bold text-white/55">
              رکوردی نیست. دکمه‌ی «دریافت از دستگاه تردد» را بزنید یا ثبت دستی/CSV کنید.
            </p>
          ) : (
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="bg-teal-700 text-white">
                  <th className="p-2 border border-white/10">ردیف</th>
                  <th className="p-2 border border-white/10">کد</th>
                  <th className="p-2 border border-white/10">نام</th>
                  <th className="p-2 border border-white/10">واحد/گروه</th>
                  <th className="p-2 border border-white/10">تاریخ</th>
                  <th className="p-2 border border-white/10">ورود</th>
                  <th className="p-2 border border-white/10">خروج</th>
                  <th className="p-2 border border-white/10">ترددها</th>
                  <th className="p-2 border border-white/10">کارکرد</th>
                  <th className="p-2 border border-white/10">تأخیر</th>
                  <th className="p-2 border border-white/10">تعجیل</th>
                  <th className="p-2 border border-white/10">اضافه‌کار</th>
                  <th className="p-2 border border-white/10">مرخصی</th>
                  <th className="p-2 border border-white/10">منبع</th>
                </tr>
              </thead>
              <tbody>
                {items.map((r, idx) => (
                  <tr
                    key={r.id}
                    onClick={() => setTimeline(r)}
                    className="odd:bg-white/[0.03] even:bg-white/[0.06] border-b border-white/10 hover:bg-white/10 cursor-pointer"
                    title="کلیک برای تایم‌لاین روزانه"
                  >
                    <td className="p-2 text-center font-bold">{idx + 1}</td>
                    <td className="p-2 text-center font-black text-sky-200/85">
                      {r.employee.personnelCode}
                    </td>
                    <td className="p-2 font-bold">{r.employee.displayName}</td>
                    <td className="p-2 text-center text-xs">
                      {r.employee.department || r.employee.groupName || "—"}
                    </td>
                    <td className="p-2 text-center">
                      <div className="inline-flex items-center gap-1.5" dir="rtl">
                        <span>{formatFa(r.date)}</span>
                        <button
                          type="button"
                          title="حذف رکورد این روز"
                          aria-label="حذف رکورد این روز"
                          onClick={(e) => {
                            e.stopPropagation()
                            removeRow(r)
                          }}
                          className="grid h-6 w-6 place-items-center rounded-md border border-rose-300/30 bg-rose-500/20 text-rose-200 hover:bg-rose-500/40"
                        >
                          <svg
                            className="h-3.5 w-3.5"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth={1.8}
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              d="M4 7h16M9 7V5h6v2m-8 0 1 12h8l1-12M10 11v5M14 11v5"
                            />
                          </svg>
                        </button>
                      </div>
                    </td>
                    <td
                      className={`p-2 text-center font-bold ${
                        isManualIn(r) ? "text-red-600 font-black" : ""
                      }`}
                    >
                      <div className="inline-flex items-center gap-1.5" dir="ltr">
                        <span>{r.checkIn || "—"}</span>
                        {r.checkIn && (
                          <button
                            type="button"
                            title="حذف ساعت ورود"
                            onClick={(e) => {
                              e.stopPropagation()
                              removePunch(r.id, "IN")
                            }}
                            className="rounded-md border border-rose-300/30 bg-rose-500/20 px-1.5 py-0.5 text-xs font-black text-rose-200 hover:bg-rose-500/40"
                          >
                            ×
                          </button>
                        )}
                      </div>
                    </td>
                    <td
                      className={`p-2 text-center font-bold ${
                        isManualOut(r) ? "text-red-600 font-black" : ""
                      }`}
                    >
                      <div className="inline-flex items-center gap-1.5" dir="ltr">
                        <span>{r.checkOut || "—"}</span>
                        {r.checkOut && (
                          <button
                            type="button"
                            title="حذف ساعت خروج"
                            onClick={(e) => {
                              e.stopPropagation()
                              removePunch(r.id, "OUT")
                            }}
                            className="rounded-md border border-rose-300/30 bg-rose-500/20 px-1.5 py-0.5 text-xs font-black text-rose-200 hover:bg-rose-500/40"
                          >
                            ×
                          </button>
                        )}
                      </div>
                    </td>
                    <td className="p-2 text-center text-xs font-mono" dir="ltr">
                      {r.punches || (r.checkIn && r.checkOut ? `${r.checkIn}–${r.checkOut}` : r.checkIn || r.checkOut || "—")}
                    </td>
                    <td className="p-2 text-center">
                      {fmtMinShort(r.workMinutes)}
                    </td>
                    <td className="p-2 text-center text-orange-300/90 font-semibold">
                      {fmtMinShort(r.delayMinutes)}
                    </td>
                    <td className="p-2 text-center text-amber-300/90 font-semibold">
                      {fmtMinShort(r.earlyMinutes)}
                    </td>
                    <td className="p-2 text-center text-sky-200/85 font-semibold">
                      {fmtMinShort(r.overtimeMin)}
                    </td>
                    <td className="p-2 text-center text-xs font-bold">
                      {r.leaveType ? (
                        <div className="inline-flex items-center gap-1.5">
                          <span className="inline-flex flex-col items-center gap-0.5 rounded-lg border border-fuchsia-400/25 bg-fuchsia-500/15 px-2 py-1 text-fuchsia-200">
                            <span>{leaveTypeLabel(r.leaveType)}</span>
                            <span className="text-[10px] font-semibold text-fuchsia-300/80">
                              {leaveDurationFa(r)}
                              {r.leaveMinutes
                                ? `${leaveDurationFa(r) ? " · " : ""}${fmtMinShort(r.leaveMinutes)}`
                                : ""}
                            </span>
                          </span>
                          <button
                            type="button"
                            title="حذف مرخصی"
                            aria-label="حذف مرخصی"
                            onClick={(e) => {
                              e.stopPropagation()
                              removeLeave(r)
                            }}
                            className="rounded-md border border-rose-300/30 bg-rose-500/20 px-1.5 py-0.5 text-xs font-black text-rose-200 hover:bg-rose-500/40"
                          >
                            ×
                          </button>
                        </div>
                      ) : (
                        "—"
                      )}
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

        <p className="mt-2 text-xs font-semibold text-white/70 bg-white/[0.06] rounded-xl px-3 py-2 border border-white/10 inline-block">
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
                <p className="text-sm text-white/40 mt-1">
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
                <div className="flex items-center gap-2">
                  <div className="flex-1">
                    <TimelineItem
                      time={timeline.checkIn}
                      label={isManualIn(timeline) ? "ورود (دستی)" : "ورود"}
                      tone={isManualIn(timeline) ? "red" : "green"}
                    />
                  </div>
                  <button
                    type="button"
                    title="حذف ساعت ورود"
                    onClick={() => removePunch(timeline.id, "IN")}
                    className="rounded-lg border border-rose-300/30 bg-rose-500/20 px-2 py-1 text-xs font-bold text-rose-200 hover:bg-rose-500/40"
                  >
                    حذف ورود
                  </button>
                </div>
              )}
              {/* استراحت نمایشی — تا وقتی لاگ جداگانه استراحت نداریم */}
              {timeline.checkIn && timeline.checkOut && (
                <>
                  <TimelineItem time="13:00" label="شروع استراحت" tone="blue" />
                  <TimelineItem time="14:00" label="پایان استراحت" tone="blue" />
                </>
              )}
              {timeline.checkOut && (
                <div className="flex items-center gap-2">
                  <div className="flex-1">
                    <TimelineItem
                      time={timeline.checkOut}
                      label={isManualOut(timeline) ? "خروج (دستی)" : "خروج"}
                      tone={isManualOut(timeline) ? "red" : "green"}
                    />
                  </div>
                  <button
                    type="button"
                    title="حذف ساعت خروج"
                    onClick={() => removePunch(timeline.id, "OUT")}
                    className="rounded-lg border border-rose-300/30 bg-rose-500/20 px-2 py-1 text-xs font-bold text-rose-200 hover:bg-rose-500/40"
                  >
                    حذف خروج
                  </button>
                </div>
              )}
              {!timeline.checkIn && !timeline.checkOut && (
                <p className="text-center text-white/45 font-bold py-4">
                  رویدادی ثبت نشده
                </p>
              )}
            </div>

            <div className="mt-6 pt-4 border-t border-white/10 space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-white/45">کارکرد خالص</span>
                <span className="font-black">{fmtMin(timeline.workMinutes)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-white/45">تأخیر</span>
                <span className="font-bold text-orange-300">
                  {fmtMin(timeline.delayMinutes)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-white/45">تعجیل خروج</span>
                <span className="font-bold text-amber-300">
                  {fmtMin(timeline.earlyMinutes)}
                </span>
              </div>
              <div className="flex justify-between items-center gap-2">
                <span className="text-white/45">مرخصی</span>
                <span className="flex items-center gap-2">
                  <span className="font-bold text-purple-300">
                    {timeline.leaveType
                      ? `${leaveTypeLabel(timeline.leaveType)}${leaveDurationFa(timeline) ? ` (${leaveDurationFa(timeline)})` : ""}${timeline.leaveMinutes ? ` · ${fmtMin(timeline.leaveMinutes)}` : ""}`
                      : "—"}
                  </span>
                  {timeline.leaveType && (
                    <button
                      type="button"
                      title="حذف مرخصی"
                      onClick={() => removeLeave(timeline)}
                      className="rounded-lg border border-rose-300/30 bg-rose-500/20 px-2 py-1 text-xs font-bold text-rose-200 hover:bg-rose-500/40"
                    >
                      حذف مرخصی
                    </button>
                  )}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-white/45">اضافه‌کاری</span>
                <span className="font-bold text-sky-300">
                  {fmtMin(timeline.overtimeMin)}
                </span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-white/45">وضعیت</span>
                <span className="rounded-full bg-emerald-500/20 text-emerald-300 text-xs font-bold px-2.5 py-1">
                  {timeline.checkIn && timeline.checkOut
                    ? "ثبت کامل"
                    : timeline.checkIn
                      ? "فقط ورود"
                      : timeline.checkOut
                        ? "فقط خروج"
                        : timeline.leaveType
                          ? "مرخصی"
                          : "ناقص"}
                </span>
              </div>
            </div>

            <p className="mt-4 text-[11px] text-white/45 leading-relaxed">
              بازه استراحت فعلاً نمایشی است. محاسبه دقیق شیفت و استراحت بعد از اتصال
              به نرم‌افزار پردازش تردد تکمیل می‌شود.
            </p>
          </div>
        </div>
      )}

      {/* ثبت دستی */}
      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 backdrop-blur-sm">
          <form
            onSubmit={submitManual}
            className="w-full max-w-md space-y-3 rounded-2xl border border-white/10 bg-[#0b1826]/95 p-5 shadow-2xl backdrop-blur-2xl"
          >
            <h2 className="font-black text-lg text-white/95">ثبت تردد دستی</h2>
            <div>
              <label className="block text-xs font-bold text-white/70">پرسنل</label>
              <select
                className="w-full rounded-xl border border-white/15 bg-white/10 px-3 py-2 text-white placeholder:text-white/40"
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
              <label className="block text-xs font-bold text-white/70">تاریخ</label>
              <DatePicker
                value={form.date}
                onChange={(d) => setForm({ ...form, date: d })}
                calendar={persian}
                locale={persian_fa}
                inputClass="w-full rounded-xl border border-white/15 bg-white/10 px-3 py-2 text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-white/70 mb-1">
                نوع ثبت
              </label>
              <div className="grid grid-cols-4 gap-2">
                {([
                  { key: "IN", label: "فقط ورود" },
                  { key: "OUT", label: "فقط خروج" },
                  { key: "BOTH", label: "ورود و خروج" },
                  { key: "LEAVE", label: "مرخصی" },
                ] as const).map((m) => (
                  <button
                    key={m.key}
                    type="button"
                    onClick={() => setForm({ ...form, mode: m.key })}
                    className={`rounded-xl px-2 py-2 text-xs font-bold border ${
                      form.mode === m.key
                        ? "bg-teal-500 text-white border-teal-400"
                        : "bg-white/10 text-white/80 border-white/15"
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>
            {form.mode !== "LEAVE" && (
              <div className="grid grid-cols-2 gap-2">
                {(form.mode === "IN" || form.mode === "BOTH") && (
                  <div>
                    <label className="block text-xs font-bold text-white/70">
                      ورود
                    </label>
                    <Time24Input
                      value={form.checkIn}
                      onChange={(v) => setForm({ ...form, checkIn: v })}
                    />
                  </div>
                )}
                {(form.mode === "OUT" || form.mode === "BOTH") && (
                  <div>
                    <label className="block text-xs font-bold text-white/70">
                      خروج
                    </label>
                    <Time24Input
                      value={form.checkOut}
                      onChange={(v) => setForm({ ...form, checkOut: v })}
                    />
                  </div>
                )}
              </div>
            )}
            {form.mode !== "LEAVE" && (
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-bold text-white/70">
                    تأخیر (دقیقه)
                  </label>
                  <input
                    type="number"
                    className="w-full rounded-xl border border-white/15 bg-white/10 px-3 py-2 text-white placeholder:text-white/40"
                    value={form.delayMinutes}
                    onChange={(e) =>
                      setForm({ ...form, delayMinutes: e.target.value })
                    }
                    placeholder="خودکار"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-white/70">
                    تعجیل (دقیقه)
                  </label>
                  <input
                    type="number"
                    className="w-full rounded-xl border border-white/15 bg-white/10 px-3 py-2 text-white placeholder:text-white/40"
                    value={form.earlyMinutes}
                    onChange={(e) =>
                      setForm({ ...form, earlyMinutes: e.target.value })
                    }
                    placeholder="خودکار"
                  />
                </div>
              </div>
            )}
            {form.mode === "LEAVE" && (
              <div className="space-y-3 rounded-xl border border-fuchsia-400/20 bg-fuchsia-500/10 p-3">
                <div>
                  <label className="block text-xs font-bold text-white/70">
                    نوع مرخصی
                  </label>
                  <select
                    className="w-full rounded-xl border border-white/15 bg-white/10 px-3 py-2 text-white placeholder:text-white/40"
                    value={form.leaveType}
                    onChange={(e) =>
                      setForm({ ...form, leaveType: e.target.value })
                    }
                  >
                    <option value="">انتخاب کنید...</option>
                    {LEAVE_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-white/70 mb-1">
                    حالت مرخصی
                  </label>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setForm({ ...form, leaveDurationType: "DAILY" })
                      }
                      className={`flex-1 rounded-xl px-3 py-2 text-xs font-bold border ${
                        form.leaveDurationType === "DAILY"
                          ? "bg-fuchsia-500 text-white border-fuchsia-400"
                          : "bg-white/10 text-white/80 border-white/15"
                      }`}
                    >
                      روزانه
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setForm({ ...form, leaveDurationType: "HOURLY" })
                      }
                      className={`flex-1 rounded-xl px-3 py-2 text-xs font-bold border ${
                        form.leaveDurationType === "HOURLY"
                          ? "bg-fuchsia-500 text-white border-fuchsia-400"
                          : "bg-white/10 text-white/80 border-white/15"
                      }`}
                    >
                      ساعتی
                    </button>
                  </div>
                </div>
                {form.leaveDurationType === "HOURLY" ? (
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-xs font-bold text-white/70">
                        از ساعت
                      </label>
                      <Time24Input
                        value={form.leaveStartTime}
                        onChange={(v) => setForm({ ...form, leaveStartTime: v })}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-white/70">
                        تا ساعت
                      </label>
                      <Time24Input
                        value={form.leaveEndTime}
                        onChange={(v) => setForm({ ...form, leaveEndTime: v })}
                      />
                    </div>
                  </div>
                ) : (
                  <p className="text-[11px] text-fuchsia-100/70">
                    مرخصی روزانه برای تمام روز ثبت می‌شود.
                  </p>
                )}
              </div>
            )}
            <p className="text-[11px] text-white/45 leading-5">
              در حالت «فقط ورود» یا «فقط خروج»، فقط همان ساعت ذخیره می‌شود و
              ساعت سمت دیگر دست‌نخورده می‌ماند. برای مرخصی، نوع و حالت
              روزانه/ساعتی را انتخاب کنید.
            </p>
            <div>
              <label className="block text-xs font-bold text-white/70">توضیح</label>
              <input
                className="w-full rounded-xl border border-white/15 bg-white/10 px-3 py-2 text-white placeholder:text-white/40"
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
              />
            </div>
            <div className="flex gap-2 justify-end pt-1">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="rounded-xl border border-white/20 px-4 py-2 font-bold text-white/80"
              >
                انصراف
              </button>
              <button
                disabled={saving}
                className="rounded-xl bg-teal-500 text-white font-bold px-4 py-2 disabled:opacity-50"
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
  tone: "green" | "blue" | "red"
}) {
  const barClass =
    tone === "green"
      ? "bg-emerald-500"
      : tone === "red"
        ? "bg-red-500"
        : "bg-sky-500"
  const badgeClass =
    tone === "green"
      ? "bg-emerald-500/20 text-emerald-300"
      : tone === "red"
        ? "bg-red-500/20 text-red-300"
        : "bg-sky-500/20 text-sky-300"
  return (
    <div className="flex items-center gap-3">
      <span
        className={`font-black text-lg w-14 tabular-nums ${
          tone === "red" ? "text-red-400" : ""
        }`}
        dir="ltr"
      >
        {time}
      </span>
      <div className="flex-1">
        <div className={`h-2 rounded-full ${barClass}`} />
      </div>
      <span className={`rounded-full text-xs font-bold px-2.5 py-1 ${badgeClass}`}>
        {label}
      </span>
    </div>
  )
}