"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"

const BG =
  "linear-gradient(180deg, rgba(5,13,21,0.9) 0%, rgba(7,18,32,0.82) 45%, rgba(3,7,12,0.94) 100%), url('/background.png')"

type Shift = {
  id: string
  code: string
  name: string
  shortName?: string | null
  description?: string | null
  startTime: string
  endTime: string
  secondStartTime?: string | null
  secondEndTime?: string | null
  breakStartTime?: string | null
  breakEndTime?: string | null
  workStartTime?: string | null
  lengthMinutes?: number | null
  overtimeFrom?: string | null
  overtimeTo?: string | null
  overtimeUnlimited: boolean
  lateToleranceMinutes: number
  isHoliday: boolean
  isActive: boolean
}

type FormState = {
  id?: string
  code: string
  name: string
  shortName: string
  description: string
  startTime: string
  endTime: string
  secondStartTime: string
  secondEndTime: string
  breakStartTime: string
  breakEndTime: string
  workStartTime: string
  lengthMinutes: string
  overtimeFrom: string
  overtimeTo: string
  overtimeUnlimited: boolean
  lateToleranceMinutes: string
  isHoliday: boolean
  isActive: boolean
}

const EMPTY: FormState = {
  code: "",
  name: "",
  shortName: "",
  description: "",
  startTime: "08:15",
  endTime: "17:15",
  secondStartTime: "",
  secondEndTime: "",
  breakStartTime: "",
  breakEndTime: "",
  workStartTime: "",
  lengthMinutes: "",
  overtimeFrom: "",
  overtimeTo: "",
  overtimeUnlimited: true,
  lateToleranceMinutes: "0",
  isHoliday: false,
  isActive: true,
}

/** دقیقه را به «ساعت:دقیقه» نمایش می‌دهد */
function fmtMinutes(m?: number | null) {
  if (m == null || Number.isNaN(m)) return "—"
  const h = Math.floor(m / 60)
  const min = Math.abs(m % 60)
  return `${h}:${String(min).padStart(2, "0")}`
}

function Field({
  label,
  value,
  onChange,
  type = "text",
  dir,
  placeholder,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  type?: string
  dir?: "ltr" | "rtl"
  placeholder?: string
}) {
  return (
    <div>
      <label className="text-xs font-bold">{label}</label>
      <input
        type={type}
        dir={dir}
        placeholder={placeholder}
        className="w-full rounded-xl border px-3 py-2"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  )
}

export default function ShiftsPage() {
  const [items, setItems] = useState<Shift[]>([])
  const [loading, setLoading] = useState(true)
  const [canEdit, setCanEdit] = useState(false)
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState<FormState>({ ...EMPTY })
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState("")

  const load = async () => {
    setLoading(true)
    try {
      const res = await fetch("/api/hr/shifts")
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "خطا")
      setItems(data.items || [])
    } catch {
      setItems([])
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    ;(async () => {
      try {
        const me = await fetch("/api/auth/me").then((r) => r.json())
        setCanEdit(["admin", "finance"].includes(me?.user?.role))
      } catch {}
      load()
    })()
  }, [])

  const activeCount = useMemo(() => items.filter((s) => s.isActive).length, [items])

  const startEdit = (row: Shift) => {
    setForm({
      id: row.id,
      code: row.code,
      name: row.name,
      shortName: row.shortName || "",
      description: row.description || "",
      startTime: row.startTime || "",
      endTime: row.endTime || "",
      secondStartTime: row.secondStartTime || "",
      secondEndTime: row.secondEndTime || "",
      breakStartTime: row.breakStartTime || "",
      breakEndTime: row.breakEndTime || "",
      workStartTime: row.workStartTime || "",
      lengthMinutes: row.lengthMinutes != null ? String(row.lengthMinutes) : "",
      overtimeFrom: row.overtimeFrom || "",
      overtimeTo: row.overtimeTo || "",
      overtimeUnlimited: row.overtimeUnlimited !== false,
      lateToleranceMinutes: String(row.lateToleranceMinutes ?? 0),
      isHoliday: !!row.isHoliday,
      isActive: row.isActive !== false,
    })
    setErr("")
    setShowForm(true)
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErr("")
    if (!form.code.trim() || !form.name.trim()) {
      setErr("کد و نام شیفت الزامی است")
      return
    }
    setSaving(true)
    try {
      const payload = {
        code: form.code.trim(),
        name: form.name.trim(),
        shortName: form.shortName || null,
        description: form.description || null,
        startTime: form.startTime,
        endTime: form.endTime,
        secondStartTime: form.secondStartTime || null,
        secondEndTime: form.secondEndTime || null,
        breakStartTime: form.breakStartTime || null,
        breakEndTime: form.breakEndTime || null,
        workStartTime: form.workStartTime || null,
        lengthMinutes: form.lengthMinutes ? Number(form.lengthMinutes) : null,
        overtimeFrom: form.overtimeFrom || null,
        overtimeTo: form.overtimeTo || null,
        overtimeUnlimited: form.overtimeUnlimited,
        lateToleranceMinutes: Number(form.lateToleranceMinutes) || 0,
        isHoliday: form.isHoliday,
        isActive: form.isActive,
      }
      const res = await fetch(
        form.id ? `/api/hr/shifts/${form.id}` : "/api/hr/shifts",
        {
          method: form.id ? "PUT" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      )
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "خطا")
      setShowForm(false)
      setForm({ ...EMPTY })
      load()
    } catch (e: any) {
      setErr(e.message)
    } finally {
      setSaving(false)
    }
  }

  const remove = async (row: Shift) => {
    if (!confirm(`شیفت «${row.name}» حذف شود؟`)) return
    try {
      const res = await fetch(`/api/hr/shifts/${row.id}`, { method: "DELETE" })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "خطا")
      load()
    } catch (e: any) {
      alert(e.message)
    }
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
      <div className="max-w-6xl mx-auto">
        <div className="flex flex-wrap items-center gap-3 mb-4">
          <Link
            href="/"
            className="rounded-xl bg-white/90 border border-teal-200 px-4 py-2 font-bold text-blue-900"
          >
            بازگشت
          </Link>
          <h1 className="text-xl md:text-2xl font-black text-blue-950">
            شیفت‌های کاری
          </h1>
          <span className="rounded-full bg-teal-700 text-white text-xs font-bold px-3 py-1">
            {activeCount} شیفت فعال
          </span>
          <div className="mr-auto flex flex-wrap gap-2">
            <Link href="/hr" className="text-sm font-bold text-teal-800 underline">
              داشبورد HR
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
              حضور و غیاب
            </Link>
          </div>
        </div>

        {canEdit && (
          <div className="mb-3">
            <button
              onClick={() => {
                setForm({ ...EMPTY })
                setErr("")
                setShowForm(true)
              }}
              className="rounded-xl bg-teal-600 text-white font-bold px-4 py-2"
            >
              + شیفت جدید
            </button>
          </div>
        )}

        <div className="rounded-2xl bg-white/90 border border-teal-200 shadow overflow-x-auto">
          {loading ? (
            <p className="p-8 text-center font-bold">در حال بارگذاری...</p>
          ) : items.length === 0 ? (
            <p className="p-8 text-center font-bold text-gray-600">
              شیفتی تعریف نشده است.
            </p>
          ) : (
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="bg-teal-700 text-white">
                  <th className="p-2 border border-teal-800">کد</th>
                  <th className="p-2 border border-teal-800">نام شیفت</th>
                  <th className="p-2 border border-teal-800">ورود</th>
                  <th className="p-2 border border-teal-800">خروج</th>
                  <th className="p-2 border border-teal-800">شیفت دوم</th>
                  <th className="p-2 border border-teal-800">ناهار</th>
                  <th className="p-2 border border-teal-800">شروع کار</th>
                  <th className="p-2 border border-teal-800">طول شیفت</th>
                  <th className="p-2 border border-teal-800">اضافه‌کار</th>
                  <th className="p-2 border border-teal-800">تأخیر مجاز</th>
                  <th className="p-2 border border-teal-800">وضعیت</th>
                  {canEdit && (
                    <th className="p-2 border border-teal-800">عملیات</th>
                  )}
                </tr>
              </thead>
              <tbody>
                {items.map((s) => (
                  <tr
                    key={s.id}
                    className={`odd:bg-white even:bg-teal-50/40 border-b border-teal-100 ${
                      s.isActive ? "" : "opacity-50"
                    }`}
                  >
                    <td className="p-2 text-center font-black text-teal-800">
                      {s.code}
                    </td>
                    <td className="p-2 font-bold">
                      {s.name}
                      {s.description && (
                        <p className="text-[11px] font-normal text-gray-500 mt-0.5">
                          {s.description}
                        </p>
                      )}
                    </td>
                    <td className="p-2 text-center font-bold" dir="ltr">
                      {s.isHoliday ? "—" : s.startTime}
                    </td>
                    <td className="p-2 text-center font-bold" dir="ltr">
                      {s.isHoliday ? "—" : s.endTime}
                    </td>
                    <td className="p-2 text-center text-xs" dir="ltr">
                      {s.secondStartTime && s.secondEndTime
                        ? `${s.secondStartTime}–${s.secondEndTime}`
                        : "—"}
                    </td>
                    <td className="p-2 text-center text-xs" dir="ltr">
                      {s.breakStartTime && s.breakEndTime
                        ? `${s.breakStartTime}–${s.breakEndTime}`
                        : "—"}
                    </td>
                    <td className="p-2 text-center" dir="ltr">
                      {s.workStartTime || "—"}
                    </td>
                    <td className="p-2 text-center">{fmtMinutes(s.lengthMinutes)}</td>
                    <td className="p-2 text-center text-xs" dir="ltr">
                      {s.isHoliday
                        ? "کل کارکرد"
                        : `${s.overtimeFrom || s.endTime}${
                            s.overtimeUnlimited ? "+" : `–${s.overtimeTo || "?"}`
                          }`}
                    </td>
                    <td className="p-2 text-center">
                      {s.lateToleranceMinutes ? `${s.lateToleranceMinutes} دقیقه` : "—"}
                    </td>
                    <td className="p-2 text-center text-xs">
                      {s.isHoliday ? (
                        <span className="rounded-full bg-amber-100 text-amber-800 font-bold px-2 py-0.5">
                          تعطیل
                        </span>
                      ) : s.isActive ? (
                        <span className="rounded-full bg-emerald-100 text-emerald-800 font-bold px-2 py-0.5">
                          فعال
                        </span>
                      ) : (
                        <span className="rounded-full bg-gray-200 text-gray-700 font-bold px-2 py-0.5">
                          غیرفعال
                        </span>
                      )}
                    </td>
                    {canEdit && (
                      <td className="p-2 text-center whitespace-nowrap">
                        <button
                          onClick={() => startEdit(s)}
                          className="text-teal-700 font-bold text-xs underline"
                        >
                          ویرایش
                        </button>
                        <button
                          onClick={() => remove(s)}
                          className="text-red-600 font-bold text-xs underline mr-2"
                        >
                          حذف
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="mt-3 rounded-2xl bg-white/85 border border-teal-200 p-3 text-xs font-semibold text-blue-950 leading-relaxed">
          <p>
            این شیفت‌ها از فرم «شیفت» نرم‌افزار حضور و غیاب (TPS) وارد شده‌اند. شیفت
            هر پرسنل از فرم پرسنل (فیلد «شیفت») انتخاب می‌شود و هنگام دریافت تردد از
            دستگاه، تأخیر و اضافه‌کار بر همان مبنا محاسبه و در گزارش ثبت می‌شود.
          </p>
          <p className="mt-1">
            قاعده محاسبه: تا «شروع کار + تأخیر مجاز» ورود بی‌تأخیر است؛ بعد از آن تأخیر
            از ساعت شروع کار حساب می‌شود (مثال شیفت عادی: ورود تا ۰۸:۳۰ بدون تأخیر،
            ورود ۰۸:۳۱ می‌شود ۱۶ دقیقه). بازهٔ ناهار از کارکرد کم می‌شود
            (۰۸:۱۵–۱۷:۱۵ منهای ۱۳:۰۰–۱۴:۰۰ می‌شود ۸ ساعت). اضافه‌کار از «شروع
            اضافه‌کار» تا خروج حساب می‌شود. برای شیفت تعطیل، کل کارکرد اضافه‌کار است.
          </p>
          <p className="mt-1 text-orange-800">
            توجه: جدول زمان‌بندی روزانهٔ دستگاه (انتساب شیفت به تک‌تک روزها) هنوز وارد
            نشده است؛ فعلاً شیفت ثابت هر پرسنل اعمال می‌شود.
          </p>
        </div>
      </div>

      {showForm && (
        <div className="fixed inset-0 z-[60] bg-black/50 flex items-center justify-center p-3">
          <form
            onSubmit={submit}
            className="bg-white rounded-2xl p-5 w-full max-w-2xl space-y-3 shadow-2xl max-h-[94vh] overflow-y-auto"
          >
            <h2 className="font-black text-lg text-blue-950">
              {form.id ? "ویرایش شیفت" : "تعریف شیفت جدید"}
            </h2>

            <div className="grid grid-cols-2 gap-2">
              <Field
                label="کد شیفت *"
                value={form.code}
                onChange={(v) => setForm({ ...form, code: v })}
              />
              <Field
                label="نام شیفت *"
                value={form.name}
                onChange={(v) => setForm({ ...form, name: v })}
              />
              <Field
                label="نام مختصر"
                value={form.shortName}
                onChange={(v) => setForm({ ...form, shortName: v })}
              />
              <Field
                label="توضیحات"
                value={form.description}
                onChange={(v) => setForm({ ...form, description: v })}
              />
            </div>

            <p className="text-xs font-bold text-teal-800 bg-teal-50 rounded-lg px-2 py-1">
              ساعت‌های شیفت
            </p>
            <div className="grid grid-cols-2 gap-2">
              <Field
                label="ساعت ورود *"
                value={form.startTime}
                onChange={(v) => setForm({ ...form, startTime: v })}
                placeholder="08:15"
                dir="ltr"
              />
              <Field
                label="ساعت خروج *"
                value={form.endTime}
                onChange={(v) => setForm({ ...form, endTime: v })}
                placeholder="17:15"
                dir="ltr"
              />
              <Field
                label="ورود شیفت دوم"
                value={form.secondStartTime}
                onChange={(v) => setForm({ ...form, secondStartTime: v })}
                placeholder="14:00"
                dir="ltr"
              />
              <Field
                label="خروج شیفت دوم"
                value={form.secondEndTime}
                onChange={(v) => setForm({ ...form, secondEndTime: v })}
                placeholder="17:15"
                dir="ltr"
              />
              <Field
                label="شروع ناهار/استراحت"
                value={form.breakStartTime}
                onChange={(v) => setForm({ ...form, breakStartTime: v })}
                placeholder="13:00"
                dir="ltr"
              />
              <Field
                label="پایان ناهار/استراحت"
                value={form.breakEndTime}
                onChange={(v) => setForm({ ...form, breakEndTime: v })}
                placeholder="14:00"
                dir="ltr"
              />
              <Field
                label="شروع کار (مبنای تأخیر)"
                value={form.workStartTime}
                onChange={(v) => setForm({ ...form, workStartTime: v })}
                placeholder="08:15"
                dir="ltr"
              />
              <Field
                label="طول شیفت (دقیقه)"
                value={form.lengthMinutes}
                onChange={(v) => setForm({ ...form, lengthMinutes: v })}
                type="number"
                placeholder="540"
                dir="ltr"
              />
            </div>

            <p className="text-xs font-bold text-teal-800 bg-teal-50 rounded-lg px-2 py-1">
              اضافه‌کار و تأخیر
            </p>
            <div className="grid grid-cols-2 gap-2">
              <Field
                label="شروع اضافه‌کار"
                value={form.overtimeFrom}
                onChange={(v) => setForm({ ...form, overtimeFrom: v })}
                placeholder="17:15"
                dir="ltr"
              />
              <Field
                label="پایان اضافه‌کار"
                value={form.overtimeTo}
                onChange={(v) => setForm({ ...form, overtimeTo: v })}
                placeholder="17:45"
                dir="ltr"
              />
              <Field
                label="تأخیر مجاز (دقیقه)"
                value={form.lateToleranceMinutes}
                onChange={(v) => setForm({ ...form, lateToleranceMinutes: v })}
                type="number"
                dir="ltr"
              />
              <div className="flex flex-col gap-1 justify-end pb-2">
                <label className="flex items-center gap-2 text-sm font-bold">
                  <input
                    type="checkbox"
                    checked={form.overtimeUnlimited}
                    onChange={(e) =>
                      setForm({ ...form, overtimeUnlimited: e.target.checked })
                    }
                  />
                  اضافه‌کار نامحدود
                </label>
                <label className="flex items-center gap-2 text-sm font-bold">
                  <input
                    type="checkbox"
                    checked={form.isHoliday}
                    onChange={(e) =>
                      setForm({ ...form, isHoliday: e.target.checked })
                    }
                  />
                  شیفت تعطیل
                </label>
                <label className="flex items-center gap-2 text-sm font-bold">
                  <input
                    type="checkbox"
                    checked={form.isActive}
                    onChange={(e) =>
                      setForm({ ...form, isActive: e.target.checked })
                    }
                  />
                  فعال
                </label>
              </div>
            </div>

            {err && (
              <p className="text-sm font-bold text-red-700 bg-red-50 rounded-lg px-3 py-2">
                {err}
              </p>
            )}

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
