"use client"

import { useEffect, useState } from "react"
import Link from "next/link"

export default function AttendanceSettingsPage() {
  const [enabled, setEnabled] = useState(true)
  const [gap, setGap] = useState("10")
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  useEffect(() => {
    ;(async () => {
      try {
        const res = await fetch("/api/attendance/settings", { cache: "no-store" })
        const data = await res.json().catch(() => ({}))
        if (!res.ok) {
          setMessage({ ok: false, text: data.error || "خطا در دریافت تنظیمات" })
          return
        }
        const s = data.settings || {}
        setEnabled(s.dedupeEnabled !== false)
        setGap(String(s.dedupeGapMinutes ?? 10))
      } catch {
        setMessage({ ok: false, text: "خطا در ارتباط با سرور" })
      } finally {
        setLoading(false)
      }
    })()
  }, [])

  const save = async () => {
    setBusy(true)
    setMessage(null)
    try {
      const res = await fetch("/api/attendance/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dedupeEnabled: enabled,
          dedupeGapMinutes: Number(gap),
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setMessage({ ok: false, text: data.error || "ذخیره نشد" })
        return
      }
      const s = data.settings || {}
      setEnabled(s.dedupeEnabled !== false)
      setGap(String(s.dedupeGapMinutes ?? 10))
      setMessage({ ok: true, text: "ذخیره شد" })
    } catch {
      setMessage({ ok: false, text: "خطا در ارتباط با سرور" })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="app-min-h px-3 py-4 sm:px-6 sm:py-6" dir="rtl">
      <div className="mx-auto w-full max-w-2xl">
        <div className="mb-3 flex items-center justify-between gap-2">
          <Link
            href="/"
            className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.06] px-3 py-2 text-sm font-bold text-white/80 backdrop-blur transition hover:bg-white/10 hover:text-white"
          >
            <span className="text-lg leading-none">›</span>
            بازگشت به داشبورد
          </Link>
          <h1 className="text-lg font-black text-white/95 sm:text-xl">
            تنظیمات تردد
          </h1>
        </div>

        <div className="rounded-3xl border border-white/10 bg-white/[0.06] p-4 backdrop-blur-2xl sm:p-6">
          {loading ? (
            <p className="text-sm font-bold text-white/60">در حال دریافت...</p>
          ) : (
            <div className="space-y-4">
              <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-4">
                <input
                  type="checkbox"
                  checked={enabled}
                  onChange={(e) => {
                    setEnabled(e.target.checked)
                    setMessage(null)
                  }}
                  className="mt-1 h-4 w-4 accent-sky-500"
                />
                <span className="flex-1">
                  <span className="block text-sm font-black text-white/95">
                    جلوگیری از ثبت تکراری تردد
                  </span>
                  <span className="mt-1 block text-xs font-semibold leading-5 text-white/60">
                    اگر یک نفر دوبار پشت سر هم انگشت بزند، فقط تردد اول ثبت
                    می‌شود و تردد دوم نادیده گرفته می‌شود (چه برای ورود و چه
                    برای خروج).
                  </span>
                </span>
              </label>

              <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4">
                <label className="mb-1.5 block text-sm font-bold text-white/80">
                  فاصله مجاز بین دو تردد (دقیقه)
                </label>
                <input
                  type="number"
                  min={0}
                  max={240}
                  disabled={!enabled}
                  value={gap}
                  onChange={(e) => {
                    setGap(e.target.value)
                    setMessage(null)
                  }}
                  className="w-full rounded-xl border border-white/15 bg-white/10 px-3 py-2.5 text-base font-bold text-white outline-none focus:border-sky-300/50 disabled:opacity-50"
                />
                <p className="mt-1.5 text-xs font-semibold leading-5 text-white/55">
                  ترددی که کمتر از این فاصله بعد از تردد قبلی ثبت شود، تکراری
                  حساب می‌شود. مثلاً با عدد ۱۰، اگر ورود ۰۸:۰۰ ثبت شده باشد،
                  انگشت زدن ساعت ۰۸:۰۵ به‌عنوان خروج ثبت نمی‌شود.
                </p>
              </div>

              <div className="flex items-center justify-between gap-3">
                {message && (
                  <p
                    className={`text-sm font-bold ${
                      message.ok ? "text-emerald-300" : "text-rose-300"
                    }`}
                  >
                    {message.text}
                  </p>
                )}
                <button
                  type="button"
                  disabled={busy}
                  onClick={save}
                  className="mr-auto rounded-xl bg-gradient-to-br from-sky-400 to-blue-600 px-5 py-2.5 text-sm font-bold text-white shadow-lg shadow-sky-900/30 transition hover:brightness-110 disabled:opacity-50"
                >
                  {busy ? "در حال ذخیره..." : "ذخیره تغییرات"}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
