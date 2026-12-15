"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"

const BG =
  "linear-gradient(180deg, rgba(5,13,21,0.9) 0%, rgba(7,18,32,0.82) 45%, rgba(3,7,12,0.94) 100%), url('/background.png')"

type Row = {
  id: string
  type: string
  durationType?: string
  startDate: string
  endDate: string
  startTime?: string | null
  endTime?: string | null
  amount: number
  amountUnit?: string
  description?: string | null
  status: string
  requestedBy?: string | null
  reviewedBy?: string | null
  reviewNote?: string | null
  /** مرحله فعلی: SUPERVISOR | MANAGER | DONE */
  approvalStep?: string | null
  leaveBalanceRemaining?: number | null
  employee?: {
    displayName: string
    personnelCode: string
    department?: string | null
    groupName?: string | null
    mobile?: string | null
  }
}

type TabKey = "PENDING" | "APPROVED" | "REJECTED" | "ALL"

const STATUS_FA: Record<string, string> = {
  PENDING: "در انتظار",
  APPROVED: "تأیید شده",
  REJECTED: "رد شده",
  CANCELLED: "لغو شده",
}

const STEP_FA: Record<string, string> = {
  SUPERVISOR: "نزد سرپرست",
  MANAGER: "نزد مدیریت",
  DONE: "تمام‌شده",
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

export default function LeaveApprovalsPage() {
  const [items, setItems] = useState<Row[]>([])
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState<TabKey>("PENDING")
  const [actionLoading, setActionLoading] = useState<string | null>(null)
  const [role, setRole] = useState<string>("")

  const load = async () => {
    setLoading(true)
    try {
      const statusParam = tab === "ALL" ? "ALL" : tab
      const res = await fetch(
        `/api/hr/leave-requests?status=${encodeURIComponent(statusParam)}`
      )
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "خطا")
      setItems(data.items || [])
    } catch (e: any) {
      alert(e.message || "خطا در دریافت کارتابل")
      setItems([])
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    ;(async () => {
      try {
        const me = await fetch("/api/auth/me").then((r) => r.json())
        setRole(me?.user?.role || "")
      } catch {}
    })()
  }, [])

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab])

  const counts = useMemo(() => {
    // اگر API فقط فیلتر فعلی را برگرداند، شمارش دقیق نیست؛ برای PENDING همان لیست کافی است
    return {
      PENDING: items.filter((i) => i.status === "PENDING").length,
      APPROVED: items.filter((i) => i.status === "APPROVED").length,
      REJECTED: items.filter(
        (i) => i.status === "REJECTED" || i.status === "CANCELLED"
      ).length,
      ALL: items.length,
    }
  }, [items])

  const act = async (id: string, action: "APPROVE" | "REJECT") => {
    let reviewNote = ""
    if (action === "REJECT") {
      reviewNote = prompt("علت رد (اختیاری):") || ""
    }
    setActionLoading(id)
    try {
      const res = await fetch(`/api/hr/leave-requests/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, reviewNote }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "خطا")
      // اگر سرپرست تأیید کرد و هنوز به مدیر نرسیده
      if (data.nextStep === "MANAGER") {
        alert("تأیید سرپرست ثبت شد. درخواست به کارتابل مدیریت ارسال شد.")
      }
      await load()
    } catch (e: any) {
      alert(e.message)
    } finally {
      setActionLoading(null)
    }
  }

  const tabs: { key: TabKey; label: string }[] = [
    { key: "PENDING", label: "درخواست‌های جدید" },
    { key: "APPROVED", label: "تأییدشده" },
    { key: "REJECTED", label: "ردشده" },
    { key: "ALL", label: "همه" },
  ]

  const canAct = ["admin", "finance"].includes(role)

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
            کارتابل درخواست‌های پرسنلی
          </h1>
          {tab === "PENDING" && !loading && (
            <span className="rounded-full bg-amber-500 text-white text-xs font-bold px-3 py-1">
              {counts.PENDING} در انتظار
            </span>
          )}
          <div className="mr-auto flex flex-wrap gap-2 items-center">
            <Link
              href="/hr/leave"
              className="text-sm font-bold text-teal-800 underline"
            >
              ثبت درخواست
            </Link>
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
          </div>
        </div>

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
            </button>
          ))}
        </div>

        <div className="rounded-2xl bg-white/90 backdrop-blur border border-teal-200 shadow overflow-x-auto">
          {loading ? (
            <p className="p-8 text-center font-bold text-blue-900">
              در حال بارگذاری...
            </p>
          ) : items.length === 0 ? (
            <p className="p-8 text-center font-bold text-gray-600">
              موردی برای نمایش نیست
            </p>
          ) : (
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="bg-teal-700 text-white">
                  <th className="p-2 border border-teal-800">پرسنل</th>
                  <th className="p-2 border border-teal-800">کد</th>
                  <th className="p-2 border border-teal-800">واحد</th>
                  <th className="p-2 border border-teal-800">نوع</th>
                  <th className="p-2 border border-teal-800">حالت</th>
                  <th className="p-2 border border-teal-800">از / تا</th>
                  <th className="p-2 border border-teal-800">ساعت</th>
                  <th className="p-2 border border-teal-800">مقدار</th>
                  <th className="p-2 border border-teal-800">مانده</th>
                  <th className="p-2 border border-teal-800">علت</th>
                  <th className="p-2 border border-teal-800">مرحله</th>
                  <th className="p-2 border border-teal-800">وضعیت</th>
                  <th className="p-2 border border-teal-800">عملیات</th>
                </tr>
              </thead>
              <tbody>
                {items.map((r) => {
                  const isHourly = r.durationType === "HOURLY"
                  const step = r.approvalStep || (r.status === "PENDING" ? "MANAGER" : "DONE")
                  const rowBg =
                    r.status === "PENDING"
                      ? "bg-amber-50/80"
                      : r.status === "APPROVED"
                        ? "bg-green-50/70"
                        : r.status === "REJECTED"
                          ? "bg-red-50/60"
                          : "odd:bg-white even:bg-teal-50/40"

                  return (
                    <tr key={r.id} className={`${rowBg} hover:bg-teal-100/50`}>
                      <td className="p-2 border border-teal-100 font-bold text-blue-950">
                        {r.employee?.displayName || r.requestedBy || "—"}
                        {r.employee?.mobile ? (
                          <div className="text-[11px] font-normal">
                            <a
                              href={`tel:${r.employee.mobile}`}
                              className="text-teal-700 underline"
                              dir="ltr"
                            >
                              {r.employee.mobile}
                            </a>
                          </div>
                        ) : null}
                      </td>
                      <td className="p-2 border border-teal-100 text-center font-black text-teal-800">
                        {r.employee?.personnelCode || "—"}
                      </td>
                      <td className="p-2 border border-teal-100 text-center text-xs">
                        {r.employee?.department || r.employee?.groupName || "—"}
                      </td>
                      <td className="p-2 border border-teal-100 font-semibold">
                        {r.type}
                      </td>
                      <td className="p-2 border border-teal-100 text-center">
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
                      <td className="p-2 border border-teal-100 text-center text-xs whitespace-nowrap">
                        {formatFa(r.startDate)}
                        <div>تا {formatFa(r.endDate)}</div>
                      </td>
                      <td className="p-2 border border-teal-100 text-center text-xs" dir="ltr">
                        {isHourly
                          ? `${r.startTime || "—"} – ${r.endTime || "—"}`
                          : "—"}
                      </td>
                      <td className="p-2 border border-teal-100 text-center font-black">
                        {r.amount}{" "}
                        {r.amountUnit === "HOUR" || isHourly ? "س" : "روز"}
                      </td>
                      <td className="p-2 border border-teal-100 text-center text-xs font-bold">
                        {r.leaveBalanceRemaining != null
                          ? `${r.leaveBalanceRemaining} روز`
                          : "—"}
                      </td>
                      <td className="p-2 border border-teal-100 text-xs max-w-[140px] break-words">
                        {r.description || "—"}
                        {r.reviewNote ? (
                          <div className="mt-1 text-red-700 font-semibold">
                            نظر: {r.reviewNote}
                          </div>
                        ) : null}
                      </td>
                      <td className="p-2 border border-teal-100 text-center text-xs font-bold">
                        {STEP_FA[step] || step}
                      </td>
                      <td className="p-2 border border-teal-100 text-center">
                        <span
                          className={`rounded-full px-2 py-0.5 text-xs font-bold ${
                            r.status === "PENDING"
                              ? "bg-amber-200 text-amber-900"
                              : r.status === "APPROVED"
                                ? "bg-green-200 text-green-900"
                                : r.status === "REJECTED"
                                  ? "bg-red-200 text-red-900"
                                  : "bg-gray-200 text-gray-700"
                          }`}
                        >
                          {STATUS_FA[r.status] || r.status}
                        </span>
                        {r.reviewedBy ? (
                          <div className="text-[10px] text-gray-600 mt-0.5">
                            {r.reviewedBy}
                          </div>
                        ) : null}
                      </td>
                      <td className="p-2 border border-teal-100 text-center">
                        {r.status === "PENDING" && canAct ? (
                          <div className="flex flex-col sm:flex-row gap-1 justify-center">
                            <button
                              disabled={actionLoading === r.id}
                              onClick={() => act(r.id, "APPROVE")}
                              className="rounded-lg bg-green-600 hover:bg-green-700 text-white text-xs font-bold px-2.5 py-1.5 disabled:opacity-50"
                            >
                              {actionLoading === r.id ? "..." : "تأیید"}
                            </button>
                            <button
                              disabled={actionLoading === r.id}
                              onClick={() => act(r.id, "REJECT")}
                              className="rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold px-2.5 py-1.5 disabled:opacity-50"
                            >
                              رد
                            </button>
                          </div>
                        ) : (
                          <span className="text-xs text-gray-500">—</span>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </div>

        <p className="mt-3 text-xs font-semibold text-blue-900/80 bg-white/70 rounded-xl px-3 py-2 border border-teal-100 inline-block">
          گردش پیشنهادی: کارگر → سرپرست واحد → مدیریت. تا وقتی نقش «سرپرست» در
          سیستم تعریف نشود، مدیریت/مالی هر دو مرحله را یکجا تأیید می‌کند.
        </p>
      </div>
    </div>
  )
}