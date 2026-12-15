"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import DatePicker from "react-multi-date-picker"
import persian from "react-date-object/calendars/persian"
import persian_fa from "react-date-object/locales/persian_fa"

const BG =
  "linear-gradient(180deg, rgba(5,13,21,0.9) 0%, rgba(7,18,32,0.82) 45%, rgba(3,7,12,0.94) 100%), url('/background.png')"

const LEAVE_TYPES = [
  "مرخصی استحقاقی",
  "مرخصی استعلاجی",
  "مرخصی تشویقی",
  "مرخصی بدون حقوق",
  "مأموریت",
  "سایر",
]

type TabKey = "PENDING" | "APPROVED" | "REJECTED"

const STATUS_FA: Record<string, string> = {
  PENDING: "در انتظار تأیید",
  APPROVED: "تأیید شده",
  REJECTED: "رد شده",
  CANCELLED: "لغو شده",
}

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

export default function LeavePage() {
  const [items, setItems] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState<TabKey>("PENDING")

  const [durationType, setDurationType] = useState<"DAILY" | "HOURLY">("DAILY")
  const [type, setType] = useState(LEAVE_TYPES[0])
  const [start, setStart] = useState<any>(null)
  const [end, setEnd] = useState<any>(null)
  const [startTime, setStartTime] = useState("08:00")
  const [endTime, setEndTime] = useState("12:00")
  const [description, setDescription] = useState("")
  const [saving, setSaving] = useState(false)
  const [cancelling, setCancelling] = useState<string | null>(null)

  const load = async () => {
    setLoading(true)
    try {
      const res = await fetch("/api/hr/leave-requests?mine=1")
      const data = await res.json()
      setItems(data.items || [])
    } catch {
      setItems([])
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [])

  const counts = useMemo(() => {
    return {
      PENDING: items.filter((i) => i.status === "PENDING").length,
      APPROVED: items.filter((i) => i.status === "APPROVED").length,
      REJECTED: items.filter(
        (i) => i.status === "REJECTED" || i.status === "CANCELLED"
      ).length,
    }
  }, [items])

  const filtered = useMemo(() => {
    if (tab === "PENDING") return items.filter((i) => i.status === "PENDING")
    if (tab === "APPROVED") return items.filter((i) => i.status === "APPROVED")
    return items.filter(
      (i) => i.status === "REJECTED" || i.status === "CANCELLED"
    )
  }, [items, tab])

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!start) return alert("تاریخ را انتخاب کنید")
    if (durationType === "DAILY" && !end)
      return alert("تاریخ پایان را انتخاب کنید")
    setSaving(true)
    try {
      const res = await fetch("/api/hr/leave-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type,
          durationType,
          startDate: start.toDate().toISOString(),
          endDate:
            durationType === "DAILY"
              ? end.toDate().toISOString()
              : start.toDate().toISOString(),
          startTime: durationType === "HOURLY" ? startTime : undefined,
          endTime: durationType === "HOURLY" ? endTime : undefined,
          description,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "خطا در ثبت")
      setDescription("")
      setStart(null)
      setEnd(null)
      setTab("PENDING")
      await load()
      alert("درخواست ثبت شد و برای تأیید ارسال گردید")
    } catch (err: any) {
      alert(err.message)
    } finally {
      setSaving(false)
    }
  }

  const cancel = async (id: string) => {
    if (!confirm("این درخواست لغو شود؟")) return
    setCancelling(id)
    try {
      const res = await fetch(`/api/hr/leave-requests/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "CANCEL" }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "خطا")
      await load()
    } catch (e: any) {
      alert(e.message)
    } finally {
      setCancelling(null)
    }
  }

  const tabs: { key: TabKey; label: string }[] = [
    { key: "PENDING", label: "درخواست‌های جدید" },
    { key: "APPROVED", label: "تأییدشده" },
    { key: "REJECTED", label: "رد / لغو شده" },
  ]

  return (
    <div
      className="min-h-screen p-4 md:p-6 bg-cover bg-center bg-fixed"
      dir="rtl"
      style={{
        fontFamily: "Vazirmatn, Tahoma, sans-serif",
        backgroundImage: BG,
      }}
    >
      <div className="max-w-5xl mx-auto">
        <div className="flex flex-wrap gap-3 items-center mb-4">
          <Link
            href="/"
            className="rounded-xl bg-white/90 border border-teal-200 px-4 py-2 font-bold"
          >
            بازگشت
          </Link>
          <h1 className="text-xl font-black text-blue-950">
            درخواست‌های پرسنلی (مرخصی / مأموریت)
          </h1>
          <div className="mr-auto flex flex-wrap gap-2">
            <Link
              href="/hr/employees"
              className="text-sm font-bold text-teal-800 underline"
            >
              پرسنل
            </Link>
            <Link
              href="/hr/attendance"
              className="text-sm font-bold text-teal-800 underline"
            >
              تردد
            </Link>
            <Link
              href="/hr/approvals"
              className="text-sm font-bold text-teal-800 underline"
            >
              کارتابل مدیر
            </Link>
          </div>
        </div>

        {/* فرم ثبت */}
        <form
          onSubmit={submit}
          className="rounded-2xl bg-white/90 backdrop-blur border border-teal-200 p-5 mb-5 shadow space-y-3"
        >
          <h2 className="font-black text-blue-950 text-base">ثبت درخواست جدید</h2>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setDurationType("DAILY")}
              className={`flex-1 rounded-xl py-2.5 font-bold border ${
                durationType === "DAILY"
                  ? "bg-teal-600 text-white border-teal-700"
                  : "bg-white text-blue-900 border-teal-200"
              }`}
            >
              روزانه
            </button>
            <button
              type="button"
              onClick={() => setDurationType("HOURLY")}
              className={`flex-1 rounded-xl py-2.5 font-bold border ${
                durationType === "HOURLY"
                  ? "bg-teal-600 text-white border-teal-700"
                  : "bg-white text-blue-900 border-teal-200"
              }`}
            >
              ساعتی
            </button>
          </div>

          <div>
            <label className="text-xs font-bold">نوع</label>
            <select
              className="w-full rounded-xl border border-teal-300 px-3 py-2 font-semibold"
              value={type}
              onChange={(e) => setType(e.target.value)}
            >
              {LEAVE_TYPES.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </div>

          {durationType === "DAILY" ? (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-bold">از تاریخ</label>
                <DatePicker
                  value={start}
                  onChange={setStart}
                  calendar={persian}
                  locale={persian_fa}
                  inputClass="w-full rounded-xl border border-teal-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="text-xs font-bold">تا تاریخ</label>
                <DatePicker
                  value={end}
                  onChange={setEnd}
                  calendar={persian}
                  locale={persian_fa}
                  inputClass="w-full rounded-xl border border-teal-300 px-3 py-2"
                />
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="text-xs font-bold">تاریخ</label>
                <DatePicker
                  value={start}
                  onChange={setStart}
                  calendar={persian}
                  locale={persian_fa}
                  inputClass="w-full rounded-xl border border-teal-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="text-xs font-bold">از ساعت</label>
                <input
                  type="time"
                  className="w-full rounded-xl border border-teal-300 px-3 py-2"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                />
              </div>
              <div>
                <label className="text-xs font-bold">تا ساعت</label>
                <input
                  type="time"
                  className="w-full rounded-xl border border-teal-300 px-3 py-2"
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                />
              </div>
            </div>
          )}

          <div>
            <label className="text-xs font-bold">علت / توضیحات</label>
            <textarea
              className="w-full rounded-xl border border-teal-300 px-3 py-2"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="دلیل درخواست را بنویسید..."
            />
          </div>

          <button
            disabled={saving}
            className="rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-bold px-6 py-2.5 disabled:opacity-50"
          >
            {saving ? "..." : "ثبت درخواست"}
          </button>
        </form>

        {/* تب‌ها */}
        <div className="flex flex-wrap gap-2 mb-3">
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={`rounded-xl px-4 py-2 text-sm font-bold border ${
                tab === t.key
                  ? "bg-blue-900 text-white border-blue-950"
                  : "bg-white/90 text-blue-900 border-teal-200"
              }`}
            >
              {t.label}
              <span className="mr-1.5 opacity-80">({counts[t.key]})</span>
            </button>
          ))}
        </div>

        {/* جدول درخواست‌ها */}
        <div className="rounded-2xl bg-white/90 border border-teal-200 shadow overflow-x-auto">
          {loading ? (
            <p className="p-6 text-center font-bold">در حال بارگذاری...</p>
          ) : filtered.length === 0 ? (
            <p className="p-6 text-center font-bold text-gray-500">
              موردی در این بخش نیست
            </p>
          ) : (
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="bg-teal-700 text-white">
                  <th className="p-2 border border-teal-800">نوع</th>
                  <th className="p-2 border border-teal-800">حالت</th>
                  <th className="p-2 border border-teal-800">بازه</th>
                  <th className="p-2 border border-teal-800">مقدار</th>
                  <th className="p-2 border border-teal-800">علت</th>
                  <th className="p-2 border border-teal-800">تأییدکننده</th>
                  <th className="p-2 border border-teal-800">وضعیت</th>
                  <th className="p-2 border border-teal-800">عملیات</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((r) => {
                  const isHourly = r.durationType === "HOURLY"
                  return (
                    <tr
                      key={r.id}
                      className="border-b odd:bg-white even:bg-teal-50/40"
                    >
                      <td className="p-2 font-bold">{r.type}</td>
                      <td className="p-2 text-center">
                        <span
                          className={`rounded-full px-2 py-0.5 text-xs font-bold ${
                            isHourly
                              ? "bg-blue-100 text-blue-800"
                              : "bg-slate-100 text-slate-800"
                          }`}
                        >
                          {isHourly ? "ساعتی" : "روزانه"}
                        </span>
                      </td>
                      <td className="p-2 text-center text-xs whitespace-nowrap">
                        {formatFa(r.startDate)}
                        {isHourly ? (
                          <div className="font-bold" dir="ltr">
                            {r.startTime || "—"} – {r.endTime || "—"}
                          </div>
                        ) : (
                          <div>تا {formatFa(r.endDate)}</div>
                        )}
                      </td>
                      <td className="p-2 text-center font-bold">
                        {r.amount ?? "—"}{" "}
                        {r.amountUnit === "HOUR" || isHourly ? "ساعت" : "روز"}
                      </td>
                      <td className="p-2 text-xs max-w-[140px] break-words">
                        {r.description || "—"}
                        {r.reviewNote ? (
                          <div className="mt-1 text-red-700 font-semibold">
                            نظر: {r.reviewNote}
                          </div>
                        ) : null}
                      </td>
                      <td className="p-2 text-center text-xs">
                        {r.reviewedBy || "—"}
                      </td>
                      <td className="p-2 text-center">
                        <span
                          className={`rounded-full px-2 py-0.5 text-xs font-bold ${
                            r.status === "PENDING"
                              ? "bg-amber-200 text-amber-900"
                              : r.status === "APPROVED"
                                ? "bg-green-200 text-green-900"
                                : "bg-red-100 text-red-800"
                          }`}
                        >
                          {STATUS_FA[r.status] || r.status}
                        </span>
                      </td>
                      <td className="p-2 text-center">
                        {r.status === "PENDING" ? (
                          <button
                            type="button"
                            disabled={cancelling === r.id}
                            onClick={() => cancel(r.id)}
                            className="rounded-lg border border-red-300 text-red-700 text-xs font-bold px-2 py-1 hover:bg-red-50 disabled:opacity-50"
                          >
                            {cancelling === r.id ? "..." : "لغو"}
                          </button>
                        ) : (
                          "—"
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  )
}