"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"

const BG =
  "url('https://i.postimg.cc/k4QL4Dsd/1F9CD217-645E-43FC-8039-84DC1134B6DA.png')"

type LeaveBal = {
  year: number
  leaveType: string
  remaining: number
  remainingHours: number
  entitled?: number
  used?: number
}

type Row = {
  id: string
  personnelCode: string
  firstName: string
  lastName: string
  displayName: string
  fatherName?: string | null
  nationalId?: string | null
  gender?: string | null
  birthDate?: string | null
  department?: string | null
  groupName?: string | null
  jobTitle?: string | null
  mobile?: string | null
  phone?: string | null
  email?: string | null
  address?: string | null
  emergencyPhone?: string | null
  shiftName?: string | null
  employmentType?: string | null
  hireDate?: string | null
  endDate?: string | null
  managerName?: string | null
  deviceCode?: string | null
  bankAccount?: string | null
  photoUrl?: string | null
  userId?: string | null
  isActive: boolean
  notes?: string | null
  leaveBalances?: LeaveBal[]
}

type HrUser = {
  id: string
  displayName: string
  role: string
  stationName?: string | null
}

type ProfileCustomer = {
  code: string
  name: string
  phone?: string | null
}

type ProfileTab = "personal" | "job" | "contract" | "attendance" | "leave"

type FormState = {
  id?: string
  personnelCode: string
  firstName: string
  lastName: string
  fatherName: string
  nationalId: string
  gender: string
  mobile: string
  phone: string
  email: string
  address: string
  emergencyPhone: string
  department: string
  groupName: string
  jobTitle: string
  shiftName: string
  employmentType: string
  hireDate: string
  managerName: string
  deviceCode: string
  bankAccount: string
  notes: string
  entitledDays: string
  userId: string
  isActive: boolean
}

const EMPTY_FORM: FormState = {
  personnelCode: "",
  firstName: "",
  lastName: "",
  fatherName: "",
  nationalId: "",
  gender: "",
  mobile: "",
  phone: "",
  email: "",
  address: "",
  emergencyPhone: "",
  department: "",
  groupName: "",
  jobTitle: "",
  shiftName: "",
  employmentType: "",
  hireDate: "",
  managerName: "",
  deviceCode: "",
  bankAccount: "",
  notes: "",
  entitledDays: "30",
  userId: "",
  isActive: true,
}

function normName(s: string) {
  return String(s || "")
    .replace(/[يى]/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/\s+/g, "")
    .trim()
}

function formatFa(d?: string | null) {
  if (!d) return "—"
  try {
    return new Date(d).toLocaleDateString("fa-IR")
  } catch {
    return "—"
  }
}

function toInputDate(d?: string | null) {
  if (!d) return ""
  try {
    return new Date(d).toISOString().slice(0, 10)
  } catch {
    return ""
  }
}

export default function EmployeesPage() {
  const [items, setItems] = useState<Row[]>([])
  const [loading, setLoading] = useState(true)
  const [q, setQ] = useState("")
  const [canEdit, setCanEdit] = useState(false)

  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState<FormState>({ ...EMPTY_FORM })
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState("")

  const [candidates, setCandidates] = useState<ProfileCustomer[]>([])
  const [users, setUsers] = useState<HrUser[]>([])

  const [profile, setProfile] = useState<Row | null>(null)
  const [tab, setTab] = useState<ProfileTab>("personal")
  const [attRows, setAttRows] = useState<any[]>([])
  const [leaveRows, setLeaveRows] = useState<any[]>([])
  const [profileLoading, setProfileLoading] = useState(false)

  const load = async () => {
    setLoading(true)
    try {
      const res = await fetch("/api/hr/employees?includeInactive=1")
      const data = await res.json()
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
        const editable = ["admin", "finance"].includes(me?.user?.role)
        setCanEdit(editable)
        if (editable) {
          const ures = await fetch("/api/hr/users")
          if (ures.ok) {
            const udata = await ures.json()
            setUsers(udata.users || [])
          }
        }
      } catch {}
      try {
        const res = await fetch("/api/hr/personnel-candidates")
        if (res.ok) {
          const data = await res.json()
          setCandidates(data.items || [])
        }
      } catch {}
      load()
    })()
  }, [])

  const filtered = useMemo(() => {
    const s = q.trim()
    if (!s) return items
    return items.filter((e) =>
      [
        e.personnelCode,
        e.displayName,
        e.department,
        e.groupName,
        e.jobTitle,
        e.mobile,
        e.phone,
        e.nationalId,
      ]
        .filter(Boolean)
        .some((v) => String(v).includes(s))
    )
  }, [items, q])

  const available = useMemo(() => {
    const codes = new Set(items.map((e) => e.personnelCode))
    const names = new Set(items.map((e) => normName(e.displayName)))
    return candidates.filter((c) => {
      const code = String(c.code || "").trim()
      return !(code && codes.has(code)) && !names.has(normName(c.name))
    })
  }, [candidates, items])

  const startFromCustomer = (c: ProfileCustomer) => {
    const clean = c.name.replace(/\s+/g, " ").trim()
    const parts = clean.split(" ")
    setForm({
      ...EMPTY_FORM,
      personnelCode: String(c.code || "").trim(),
      firstName: parts[0] || clean,
      lastName: parts.slice(1).join(" ") || "-",
      mobile: c.phone || "",
    })
    setErr("")
    setShowForm(true)
  }

  const startEdit = (row: Row) => {
    setForm({
      id: row.id,
      personnelCode: row.personnelCode || "",
      firstName: row.firstName || "",
      lastName: row.lastName || "",
      fatherName: row.fatherName || "",
      nationalId: row.nationalId || "",
      gender: row.gender || "",
      mobile: row.mobile || "",
      phone: row.phone || "",
      email: row.email || "",
      address: row.address || "",
      emergencyPhone: row.emergencyPhone || "",
      department: row.department || "",
      groupName: row.groupName || "",
      jobTitle: row.jobTitle || "",
      shiftName: row.shiftName || "",
      employmentType: row.employmentType || "",
      hireDate: toInputDate(row.hireDate),
      managerName: row.managerName || "",
      deviceCode: row.deviceCode || "",
      bankAccount: row.bankAccount || "",
      notes: row.notes || "",
      entitledDays: String(
        row.leaveBalances?.find((b) => b.leaveType === "استحقاقی")?.entitled ??
          30
      ),
      userId: row.userId || "",
      isActive: row.isActive !== false,
    })
    setErr("")
    setShowForm(true)
  }

  const [bulkSaving, setBulkSaving] = useState(false)

  const addAllAvailable = async () => {
    if (!available.length) return
    if (
      !confirm(`همه ${available.length} نفر به لیست پرسنل اضافه شوند؟`)
    ) {
      return
    }
    setBulkSaving(true)
    let ok = 0
    let fail = 0
    for (const c of available) {
      const clean = c.name.replace(/\s+/g, " ").trim()
      const parts = clean.split(" ")
      try {
        const res = await fetch("/api/hr/employees", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            personnelCode:
              String(c.code || "").trim() || `P-${Date.now()}`,
            firstName: parts[0] || clean,
            lastName: parts.slice(1).join(" ") || "-",
            mobile: c.phone || undefined,
            entitledDays: 30,
          }),
        })
        if (res.ok) ok++
        else fail++
      } catch {
        fail++
      }
    }
    setBulkSaving(false)
    alert(`افزوده شد: ${ok}${fail ? ` | ناموفق: ${fail}` : ""}`)
    load()
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErr("")
    if (
      !form.personnelCode.trim() ||
      !form.firstName.trim() ||
      !form.lastName.trim()
    ) {
      setErr("کد پرسنلی، نام و نام خانوادگی الزامی است")
      return
    }
    setSaving(true)
    try {
      const payload = {
        personnelCode: form.personnelCode.trim(),
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        fatherName: form.fatherName || null,
        nationalId: form.nationalId || null,
        gender: form.gender || null,
        mobile: form.mobile || null,
        phone: form.phone || null,
        email: form.email || null,
        address: form.address || null,
        emergencyPhone: form.emergencyPhone || null,
        department: form.department || null,
        groupName: form.groupName || null,
        jobTitle: form.jobTitle || null,
        shiftName: form.shiftName || null,
        employmentType: form.employmentType || null,
        hireDate: form.hireDate || null,
        managerName: form.managerName || null,
        deviceCode: form.deviceCode || null,
        bankAccount: form.bankAccount || null,
        notes: form.notes || null,
        entitledDays: Number(form.entitledDays) || 30,
        userId: form.userId || null,
        isActive: form.isActive,
      }

      const res = await fetch(
        form.id ? `/api/hr/employees/${form.id}` : "/api/hr/employees",
        {
          method: form.id ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      )
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "خطا")
      setShowForm(false)
      setForm({ ...EMPTY_FORM })
      setProfile(null)
      load()
    } catch (e: any) {
      setErr(e.message)
    } finally {
      setSaving(false)
    }
  }

  const linkUser = async (id: string, userId: string) => {
    try {
      const res = await fetch(`/api/hr/employees/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: userId || null }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "خطا")
      await load()
    } catch (e: any) {
      alert(e.message)
      await load()
    }
  }

  const openProfile = async (row: Row) => {
    setProfile(row)
    setTab("personal")
    setAttRows([])
    setLeaveRows([])
    setProfileLoading(true)
    try {
      const [attRes, leaveRes] = await Promise.all([
        fetch(`/api/hr/attendance?employeeId=${row.id}`),
        fetch(`/api/hr/leave-requests?employeeId=${row.id}`),
      ])
      if (attRes.ok) {
        const d = await attRes.json()
        setAttRows((d.items || []).slice(0, 30))
      }
      if (leaveRes.ok) {
        const d = await leaveRes.json()
        setLeaveRows(d.items || [])
      }
    } catch {
    } finally {
      setProfileLoading(false)
    }
  }

  const bal = (e: Row) =>
    e.leaveBalances?.find((b) => b.leaveType === "استحقاقی")

  const tabs: { id: ProfileTab; label: string }[] = [
    { id: "personal", label: "اطلاعات شخصی" },
    { id: "job", label: "اطلاعات شغلی" },
    { id: "contract", label: "قرارداد" },
    { id: "attendance", label: "حضور و غیاب" },
    { id: "leave", label: "مرخصی‌ها" },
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
      <div className="max-w-7xl mx-auto">
        <div className="flex flex-wrap items-center gap-3 mb-4">
          <Link
            href="/hr"
            className="rounded-xl bg-white/90 border border-teal-200 px-4 py-2 font-bold text-blue-900"
          >
            داشبورد HR
          </Link>
          <Link
            href="/"
            className="rounded-xl bg-white/90 border border-teal-200 px-4 py-2 font-bold text-blue-900"
          >
            صفحه اصلی
          </Link>
          <h1 className="text-xl md:text-2xl font-black text-blue-950">
            مدیریت پرسنل
          </h1>
          <div className="mr-auto flex flex-wrap gap-2 items-center">
            {canEdit && (
              <button
                onClick={() => {
                  setForm({ ...EMPTY_FORM })
                  setErr("")
                  setShowForm(true)
                }}
                className="rounded-xl bg-teal-600 text-white font-bold px-4 py-2"
              >
                + پرسنل جدید
              </button>
            )}
          </div>
        </div>

        {canEdit && available.length > 0 && (
          <div className="rounded-2xl bg-amber-50/90 border border-amber-300 p-3 mb-4">
            <div className="flex flex-wrap items-center gap-2 mb-2">
              <p className="text-xs font-bold text-amber-900 flex-1">
                {available.length} نفر با پسوند «پرسنل» هنوز در لیست نیستند:
              </p>
              <button
                onClick={addAllAvailable}
                disabled={bulkSaving}
                className="rounded-xl bg-amber-600 text-white text-xs font-bold px-3 py-1.5 disabled:opacity-50"
              >
                {bulkSaving ? "..." : `افزودن همه (${available.length})`}
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {available.map((c, i) => (
                <button
                  key={`${c.code}-${i}`}
                  onClick={() => startFromCustomer(c)}
                  className="rounded-full bg-white border border-amber-300 px-3 py-1 text-xs font-bold text-amber-900 hover:bg-amber-100"
                >
                  {c.code} — {c.name}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="rounded-2xl bg-white/90 border border-teal-200 p-3 mb-4 shadow flex flex-wrap gap-3 items-center">
          <input
            className="flex-1 min-w-[200px] rounded-xl border border-teal-300 px-3 py-2 font-semibold"
            placeholder="جستجو: کد، نام، واحد، سمت، موبایل..."
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <span className="text-sm font-bold text-blue-900">
            {filtered.length} از {items.length} نفر
          </span>
        </div>

        <div className="rounded-2xl bg-white/90 border border-teal-200 shadow overflow-x-auto">
          {loading ? (
            <p className="p-8 text-center font-bold">در حال بارگذاری...</p>
          ) : filtered.length === 0 ? (
            <p className="p-8 text-center font-bold text-gray-600">
              پرسنلی ثبت نشده
            </p>
          ) : (
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="bg-teal-700 text-white">
                  <th className="p-2.5 border border-teal-800">کد</th>
                  <th className="p-2.5 border border-teal-800">نام پرسنل</th>
                  <th className="p-2.5 border border-teal-800">واحد</th>
                  <th className="p-2.5 border border-teal-800">سمت</th>
                  <th className="p-2.5 border border-teal-800">وضعیت</th>
                  <th className="p-2.5 border border-teal-800">مانده مرخصی</th>
                  <th className="p-2.5 border border-teal-800">کاربر سیستم</th>
                  <th className="p-2.5 border border-teal-800">عملیات</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((e) => {
                  const b = bal(e)
                  return (
                    <tr
                      key={e.id}
                      className="odd:bg-white even:bg-teal-50/40 border-b border-teal-100 hover:bg-teal-100/60 cursor-pointer"
                      onClick={() => openProfile(e)}
                    >
                      <td className="p-2.5 text-center font-black text-teal-800">
                        {e.personnelCode}
                      </td>
                      <td className="p-2.5 font-bold text-blue-950">
                        {e.displayName}
                        {e.mobile ? (
                          <div
                            className="text-[11px] font-normal text-gray-600"
                            dir="ltr"
                          >
                            {e.mobile}
                          </div>
                        ) : null}
                      </td>
                      <td className="p-2.5 text-center">
                        {e.department || "—"}
                      </td>
                      <td className="p-2.5 text-center">
                        {e.jobTitle || "—"}
                      </td>
                      <td className="p-2.5 text-center">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                            e.isActive
                              ? "bg-green-100 text-green-800"
                              : "bg-gray-200 text-gray-600"
                          }`}
                        >
                          {e.isActive ? "فعال" : "غیرفعال"}
                        </span>
                      </td>
                      <td className="p-2.5 text-center font-bold">
                        {b ? `${b.remaining} روز` : "—"}
                      </td>
                      <td
                        className="p-2.5 text-center text-xs"
                        onClick={(ev) => ev.stopPropagation()}
                      >
                        {canEdit ? (
                          <select
                            className="rounded-lg border border-teal-300 px-1 py-1 text-xs max-w-[140px]"
                            value={e.userId || ""}
                            onChange={(ev) =>
                              linkUser(e.id, ev.target.value)
                            }
                          >
                            <option value="">— وصل نشده —</option>
                            {users.map((u) => (
                              <option key={u.id} value={u.id}>
                                {u.displayName}
                              </option>
                            ))}
                          </select>
                        ) : (
                          users.find((u) => u.id === e.userId)
                            ?.displayName || "—"
                        )}
                      </td>
                      <td
                        className="p-2.5 text-center"
                        onClick={(ev) => ev.stopPropagation()}
                      >
                        <div className="flex gap-1 justify-center">
                          <button
                            type="button"
                            onClick={() => openProfile(e)}
                            className="rounded-lg bg-blue-900 text-white text-xs font-bold px-2.5 py-1"
                          >
                            پروفایل
                          </button>
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => startEdit(e)}
                              className="rounded-lg bg-teal-600 text-white text-xs font-bold px-2.5 py-1"
                            >
                              ویرایش
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </div>
        <p className="mt-2 text-xs font-semibold text-blue-900/80 bg-white/70 rounded-xl px-3 py-2 border border-teal-100 inline-block">
          روی هر ردیف کلیک کنید تا پروفایل کامل باز شود. برای تکمیل اطلاعات از
          «ویرایش» استفاده کنید.
        </p>
      </div>

      {/* پروفایل */}
      {profile && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-3">
          <div className="bg-white rounded-2xl w-full max-w-3xl max-h-[92vh] overflow-hidden shadow-2xl flex flex-col">
            <div className="flex items-start gap-3 p-4 border-b bg-teal-700 text-white">
              <div className="w-14 h-14 rounded-full bg-white/20 flex items-center justify-center text-xl font-black shrink-0">
                {(profile.firstName || "؟")[0]}
              </div>
              <div className="flex-1 min-w-0">
                <h2 className="font-black text-lg">{profile.displayName}</h2>
                <p className="text-sm text-teal-100">
                  کد {profile.personnelCode}
                  {profile.department ? ` · ${profile.department}` : ""}
                  {profile.jobTitle ? ` · ${profile.jobTitle}` : ""}
                </p>
              </div>
              {canEdit && (
                <button
                  type="button"
                  onClick={() => {
                    startEdit(profile)
                    setProfile(null)
                  }}
                  className="rounded-xl bg-white/20 px-3 py-1.5 text-sm font-bold"
                >
                  ویرایش
                </button>
              )}
              <button
                type="button"
                onClick={() => setProfile(null)}
                className="rounded-full bg-white/20 w-9 h-9 font-bold text-lg leading-none"
              >
                ×
              </button>
            </div>

            <div className="flex gap-1 overflow-x-auto border-b px-2 pt-2 bg-slate-50">
              {tabs.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`whitespace-nowrap rounded-t-xl px-3 py-2 text-sm font-bold border-b-2 ${
                    tab === t.id
                      ? "border-teal-600 text-teal-800 bg-white"
                      : "border-transparent text-gray-600"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="p-4 overflow-y-auto flex-1 text-sm">
              {profileLoading &&
              (tab === "attendance" || tab === "leave") ? (
                <p className="text-center font-bold py-8">
                  در حال بارگذاری...
                </p>
              ) : null}

              {tab === "personal" && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Info label="نام" value={profile.firstName} />
                  <Info label="نام خانوادگی" value={profile.lastName} />
                  <Info label="نام پدر" value={profile.fatherName} />
                  <Info label="کد ملی" value={profile.nationalId} />
                  <Info label="جنسیت" value={profile.gender} />
                  <Info
                    label="موبایل"
                    value={profile.mobile || profile.phone}
                    ltr
                  />
                  <Info label="تلفن" value={profile.phone} ltr />
                  <Info label="ایمیل" value={profile.email} ltr />
                  <Info
                    label="تلفن اضطراری"
                    value={profile.emergencyPhone}
                    ltr
                  />
                  <div className="sm:col-span-2">
                    <Info label="آدرس" value={profile.address} />
                  </div>
                </div>
              )}

              {tab === "job" && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Info label="واحد" value={profile.department} />
                  <Info label="گروه" value={profile.groupName} />
                  <Info label="سمت" value={profile.jobTitle} />
                  <Info label="مدیر مستقیم" value={profile.managerName} />
                  <Info label="شیفت" value={profile.shiftName} />
                  <Info label="کد دستگاه" value={profile.deviceCode} />
                  <Info
                    label="وضعیت"
                    value={profile.isActive ? "فعال" : "غیرفعال"}
                  />
                </div>
              )}

              {tab === "contract" && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Info label="نوع قرارداد" value={profile.employmentType} />
                  <Info
                    label="تاریخ استخدام"
                    value={formatFa(profile.hireDate)}
                  />
                  <Info label="شماره حساب" value={profile.bankAccount} />
                  <div className="sm:col-span-2">
                    <Info label="یادداشت" value={profile.notes} />
                  </div>
                </div>
              )}

              {tab === "attendance" && (
                <div>
                  {attRows.length === 0 ? (
                    <p className="text-center text-gray-500 font-bold py-6">
                      سابقه ترددی ثبت نشده
                    </p>
                  ) : (
                    <table className="w-full text-xs border-collapse">
                      <thead>
                        <tr className="bg-slate-100">
                          <th className="p-2 border">تاریخ</th>
                          <th className="p-2 border">ورود</th>
                          <th className="p-2 border">خروج</th>
                          <th className="p-2 border">منبع</th>
                        </tr>
                      </thead>
                      <tbody>
                        {attRows.map((r) => (
                          <tr key={r.id}>
                            <td className="p-2 border text-center">
                              {formatFa(r.date)}
                            </td>
                            <td className="p-2 border text-center" dir="ltr">
                              {r.checkIn || "—"}
                            </td>
                            <td className="p-2 border text-center" dir="ltr">
                              {r.checkOut || "—"}
                            </td>
                            <td className="p-2 border text-center">
                              {r.source || "—"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              )}

              {tab === "leave" && (
                <div className="space-y-3">
                  <div className="rounded-xl bg-teal-50 border border-teal-200 p-3 flex flex-wrap gap-4">
                    <div>
                      <p className="text-xs text-teal-800">مانده استحقاقی</p>
                      <p className="font-black text-teal-900">
                        {bal(profile)?.remaining ?? "—"} روز
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-teal-800">استفاده‌شده</p>
                      <p className="font-black text-teal-900">
                        {bal(profile)?.used ?? "—"} روز
                      </p>
                    </div>
                  </div>
                  {leaveRows.length === 0 ? (
                    <p className="text-center text-gray-500 font-bold py-4">
                      درخواستی ثبت نشده
                    </p>
                  ) : (
                    <table className="w-full text-xs border-collapse">
                      <thead>
                        <tr className="bg-slate-100">
                          <th className="p-2 border">نوع</th>
                          <th className="p-2 border">از</th>
                          <th className="p-2 border">تا</th>
                          <th className="p-2 border">وضعیت</th>
                        </tr>
                      </thead>
                      <tbody>
                        {leaveRows.map((r) => (
                          <tr key={r.id}>
                            <td className="p-2 border">{r.type}</td>
                            <td className="p-2 border text-center">
                              {formatFa(r.startDate)}
                            </td>
                            <td className="p-2 border text-center">
                              {formatFa(r.endDate)}
                            </td>
                            <td className="p-2 border text-center font-bold">
                              {r.status}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* فرم ثبت / ویرایش کامل */}
      {showForm && (
        <div className="fixed inset-0 z-[60] bg-black/50 flex items-center justify-center p-3">
          <form
            onSubmit={submit}
            className="bg-white rounded-2xl p-5 w-full max-w-2xl space-y-3 shadow-2xl max-h-[94vh] overflow-y-auto"
          >
            <h2 className="font-black text-lg text-blue-950">
              {form.id ? "ویرایش پرسنل" : "ثبت پرسنل جدید"}
            </h2>

            <p className="text-xs font-bold text-teal-800 bg-teal-50 rounded-lg px-2 py-1">
              اطلاعات هویتی
            </p>
            <div className="grid grid-cols-2 gap-2">
              <Field
                label="کد پرسنلی *"
                value={form.personnelCode}
                onChange={(v) => setForm({ ...form, personnelCode: v })}
                required
              />
              <Field
                label="کد دستگاه تردد"
                value={form.deviceCode}
                onChange={(v) => setForm({ ...form, deviceCode: v })}
              />
              <Field
                label="نام *"
                value={form.firstName}
                onChange={(v) => setForm({ ...form, firstName: v })}
                required
              />
              <Field
                label="نام خانوادگی *"
                value={form.lastName}
                onChange={(v) => setForm({ ...form, lastName: v })}
                required
              />
              <Field
                label="نام پدر"
                value={form.fatherName}
                onChange={(v) => setForm({ ...form, fatherName: v })}
              />
              <Field
                label="کد ملی"
                value={form.nationalId}
                onChange={(v) => setForm({ ...form, nationalId: v })}
                ltr
              />
              <div>
                <label className="text-xs font-bold">جنسیت</label>
                <select
                  className="w-full rounded-xl border px-3 py-2"
                  value={form.gender}
                  onChange={(e) =>
                    setForm({ ...form, gender: e.target.value })
                  }
                >
                  <option value="">—</option>
                  <option value="مرد">مرد</option>
                  <option value="زن">زن</option>
                </select>
              </div>
              <Field
                label="موبایل"
                value={form.mobile}
                onChange={(v) => setForm({ ...form, mobile: v })}
                ltr
              />
              <Field
                label="تلفن"
                value={form.phone}
                onChange={(v) => setForm({ ...form, phone: v })}
                ltr
              />
              <Field
                label="ایمیل"
                value={form.email}
                onChange={(v) => setForm({ ...form, email: v })}
                ltr
              />
              <Field
                label="تلفن اضطراری"
                value={form.emergencyPhone}
                onChange={(v) => setForm({ ...form, emergencyPhone: v })}
                ltr
              />
              <div className="col-span-2">
                <Field
                  label="آدرس"
                  value={form.address}
                  onChange={(v) => setForm({ ...form, address: v })}
                />
              </div>
            </div>

            <p className="text-xs font-bold text-teal-800 bg-teal-50 rounded-lg px-2 py-1">
              اطلاعات شغلی و قرارداد
            </p>
            <div className="grid grid-cols-2 gap-2">
              <Field
                label="واحد / دپارتمان"
                value={form.department}
                onChange={(v) => setForm({ ...form, department: v })}
              />
              <Field
                label="گروه"
                value={form.groupName}
                onChange={(v) => setForm({ ...form, groupName: v })}
              />
              <Field
                label="سمت"
                value={form.jobTitle}
                onChange={(v) => setForm({ ...form, jobTitle: v })}
              />
              <Field
                label="مدیر مستقیم"
                value={form.managerName}
                onChange={(v) => setForm({ ...form, managerName: v })}
              />
              <Field
                label="شیفت"
                value={form.shiftName}
                onChange={(v) => setForm({ ...form, shiftName: v })}
              />
              <div>
                <label className="text-xs font-bold">نوع قرارداد</label>
                <select
                  className="w-full rounded-xl border px-3 py-2"
                  value={form.employmentType}
                  onChange={(e) =>
                    setForm({ ...form, employmentType: e.target.value })
                  }
                >
                  <option value="">—</option>
                  <option value="رسمی">رسمی</option>
                  <option value="قراردادی">قراردادی</option>
                  <option value="روزمزد">روزمزد</option>
                  <option value="پیمانکاری">پیمانکاری</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-bold">تاریخ استخدام</label>
                <input
                  type="date"
                  className="w-full rounded-xl border px-3 py-2"
                  dir="ltr"
                  value={form.hireDate}
                  onChange={(e) =>
                    setForm({ ...form, hireDate: e.target.value })
                  }
                />
              </div>
              <Field
                label="شماره حساب"
                value={form.bankAccount}
                onChange={(v) => setForm({ ...form, bankAccount: v })}
                ltr
              />
              {!form.id && (
                <Field
                  label="مانده استحقاقی اولیه (روز)"
                  value={form.entitledDays}
                  onChange={(v) => setForm({ ...form, entitledDays: v })}
                />
              )}
              <div className="col-span-2">
                <label className="text-xs font-bold">کاربر سیستم</label>
                <select
                  className="w-full rounded-xl border px-3 py-2"
                  value={form.userId}
                  onChange={(e) =>
                    setForm({ ...form, userId: e.target.value })
                  }
                >
                  <option value="">— وصل نشده —</option>
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.displayName} ({u.role})
                    </option>
                  ))}
                </select>
              </div>
              <div className="col-span-2 flex items-center gap-2">
                <input
                  id="isActive"
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) =>
                    setForm({ ...form, isActive: e.target.checked })
                  }
                />
                <label htmlFor="isActive" className="text-sm font-bold">
                  فعال
                </label>
              </div>
              <div className="col-span-2">
                <label className="text-xs font-bold">توضیحات</label>
                <textarea
                  className="w-full rounded-xl border px-3 py-2"
                  rows={2}
                  value={form.notes}
                  onChange={(e) =>
                    setForm({ ...form, notes: e.target.value })
                  }
                />
              </div>
            </div>

            {err && <p className="text-sm font-bold text-red-600">{err}</p>}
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

function Field({
  label,
  value,
  onChange,
  required,
  ltr,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  required?: boolean
  ltr?: boolean
}) {
  return (
    <div>
      <label className="text-xs font-bold">{label}</label>
      <input
        className="w-full rounded-xl border px-3 py-2"
        dir={ltr ? "ltr" : undefined}
        value={value}
        required={required}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  )
}

function Info({
  label,
  value,
  ltr,
}: {
  label: string
  value?: string | null
  ltr?: boolean
}) {
  return (
    <div className="rounded-xl border border-teal-100 bg-slate-50 px-3 py-2">
      <p className="text-[11px] font-bold text-gray-500 mb-0.5">{label}</p>
      <p className="font-bold text-blue-950" dir={ltr ? "ltr" : undefined}>
        {value || "—"}
      </p>
    </div>
  )
}