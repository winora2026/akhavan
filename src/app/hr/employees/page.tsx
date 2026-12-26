"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import DatePicker, { DateObject } from "react-multi-date-picker"
import persian from "react-date-object/calendars/persian"
import persian_fa from "react-date-object/locales/persian_fa"
import gregorian from "react-date-object/calendars/gregorian"
import {
  RULE_DEFAULTS,
  normalizeRules,
  type EmployeeRuleValues,
} from "@/lib/hr/employee-rules"

const BG =
  "linear-gradient(180deg, rgba(5,13,21,0.9) 0%, rgba(7,18,32,0.82) 45%, rgba(3,7,12,0.94) 100%), url('/background.png')"

type LeaveBal = {
  year: number
  leaveType: string
  remaining: number
  remainingHours: number
  entitled?: number
  used?: number
  usedOpening?: number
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
  insuranceNumber?: string | null
  idCardNumber?: string | null
  idCardIssuePlace?: string | null
  idCardIssueDate?: string | null
  bankCardNumber?: string | null
  maritalStatus?: string | null
  nationality?: string | null
  citizenship?: string | null
  educationLevel?: string | null
  educationField?: string | null
  militaryStatus?: string | null
  roomName?: string | null
  blockName?: string | null
  organizationalPost?: string | null
  workplace?: string | null
  subGroup?: string | null
  detailGroup?: string | null
  workDate?: string | null
  licenseNumber?: string | null
  isSettled?: boolean | null
  hideInPayroll?: boolean | null
  rules?: Record<string, unknown> | null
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
  usedOpening: string
  userId: string
  isActive: boolean
  // تب فردی
  birthDate: string
  idCardNumber: string
  idCardIssuePlace: string
  idCardIssueDate: string
  insuranceNumber: string
  bankCardNumber: string
  maritalStatus: string
  nationality: string
  citizenship: string
  educationLevel: string
  educationField: string
  militaryStatus: string
  roomName: string
  blockName: string
  // تب استخدامی
  organizationalPost: string
  workplace: string
  subGroup: string
  detailGroup: string
  workDate: string
  licenseNumber: string
  isSettled: boolean
  hideInPayroll: boolean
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
  usedOpening: "0",
  userId: "",
  isActive: true,
  birthDate: "",
  idCardNumber: "",
  idCardIssuePlace: "",
  idCardIssueDate: "",
  insuranceNumber: "",
  bankCardNumber: "",
  maritalStatus: "",
  nationality: "",
  citizenship: "",
  educationLevel: "",
  educationField: "",
  militaryStatus: "",
  roomName: "",
  blockName: "",
  organizationalPost: "",
  workplace: "",
  subGroup: "",
  detailGroup: "",
  workDate: "",
  licenseNumber: "",
  isSettled: false,
  hideInPayroll: false,
}

/** تب‌های فرم پرسنل — مطابق پنجرهٔ «مشخصات افراد» نرم‌افزار حضور و غیاب */
type FormTab =
  | "personal"
  | "employment"
  | "mission"
  | "advanced"
  | "extra"
  | "payroll"

const FORM_TABS: { id: FormTab; label: string }[] = [
  { id: "personal", label: "فردی" },
  { id: "employment", label: "استخدامی" },
  { id: "mission", label: "ماموریت و مرخصی" },
  { id: "advanced", label: "پیشرفته" },
  { id: "extra", label: "تنظیمات اضافی" },
  { id: "payroll", label: "احکام و محاسبات" },
]

/** دقیقه → HH:mm برای نمایش در input زمان */
function minutesToHhmm(minutes: number) {
  const m = Math.max(0, Math.round(Number(minutes) || 0))
  return `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(
    m % 60
  ).padStart(2, "0")}`
}

function hhmmToMinutes(value: string) {
  const match = String(value || "").match(/^(\d{1,2}):(\d{1,2})/)
  if (!match) return 0
  return Number(match[1]) * 60 + Number(match[2])
}

/** وضعیت اولیهٔ تنظیمات فردی برای پرسنل جدید (همان پیش‌فرض‌های TPS) */
function emptyRule(): EmployeeRuleValues {
  return normalizeRules(RULE_DEFAULTS)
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
    return new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(d))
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
  // شیفت‌های تعریف‌شده برای انتخاب در فرم پرسنل
  const [shifts, setShifts] = useState<{ code: string; name: string }[]>([])

  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState<FormState>({ ...EMPTY_FORM })
  // تب فعال فرم و تنظیمات فردی (ماموریت/مرخصی، پیشرفته، اضافه‌کار و محاسبات)
  const [formTab, setFormTab] = useState<FormTab>("personal")
  const [ruleForm, setRuleForm] = useState<EmployeeRuleValues>(emptyRule())
  const setRule = (patch: Partial<EmployeeRuleValues>) =>
    setRuleForm((prev) => ({ ...prev, ...patch }))
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState("")

  const [candidates, setCandidates] = useState<ProfileCustomer[]>([])
  const [users, setUsers] = useState<HrUser[]>([])

  const [profile, setProfile] = useState<Row | null>(null)
  const [tab, setTab] = useState<ProfileTab>("personal")
  const [attRows, setAttRows] = useState<any[]>([])
  const [leaveRows, setLeaveRows] = useState<any[]>([])
  const [profileLoading, setProfileLoading] = useState(false)
  const [attachments, setAttachments] = useState<
    { id: string; name: string; url: string; mimeType?: string | null }[]
  >([])
  const [uploadingFiles, setUploadingFiles] = useState(false)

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

  useEffect(() => {
    ;(async () => {
      try {
        const res = await fetch("/api/hr/shifts")
        if (!res.ok) return
        const data = await res.json()
        setShifts(data.items || [])
      } catch {}
    })()
  }, [])

  const loadAttachments = async (employeeId: string) => {
    try {
      const res = await fetch(`/api/hr/employees/${employeeId}/attachments`)
      const data = await res.json()
      setAttachments(res.ok ? data.items || [] : [])
    } catch {
      setAttachments([])
    }
  }

  const uploadEmployeeFile = async (file: File) => {
    const fd = new FormData()
    fd.append("file", file)
    const res = await fetch("/api/upload", { method: "POST", body: fd })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(data.error || "آپلود ناموفق")
    return data as { url: string; name: string; type?: string }
  }

  const onPickEmployeeFiles = async (files: FileList | null) => {
    if (!files || !files.length) return
    if (!form.id) {
      alert("برای افزودن فایل، اول پرسنل را ذخیره کنید")
      return
    }
    setUploadingFiles(true)
    try {
      for (const f of Array.from(files)) {
        const up = await uploadEmployeeFile(f)
        const res = await fetch(`/api/hr/employees/${form.id}/attachments`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            url: up.url,
            name: up.name || f.name,
            mimeType: up.type || f.type,
            size: f.size,
          }),
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error(data.error || "ثبت فایل انجام نشد")
        setAttachments((prev) => [data.item, ...prev])
      }
    } catch (e: any) {
      alert(e.message || "خطا در آپلود فایل")
    } finally {
      setUploadingFiles(false)
    }
  }

  const removeAttachment = async (attachmentId: string) => {
    if (!form.id) return
    if (!confirm("این فایل حذف شود؟")) return
    try {
      const res = await fetch(
        `/api/hr/employees/${form.id}/attachments?attachmentId=${encodeURIComponent(attachmentId)}`,
        { method: "DELETE" }
      )
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || "خطا در حذف فایل")
      setAttachments((prev) => prev.filter((a) => a.id !== attachmentId))
    } catch (e: any) {
      alert(e.message)
    }
  }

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
    setRuleForm(emptyRule())
    setFormTab("personal")
    setErr("")
    setAttachments([])
    setShowForm(true)
  }

  const startEdit = (row: Row) => {
    setAttachments([])
    loadAttachments(row.id)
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
      usedOpening: String(
        row.leaveBalances?.find((b) => b.leaveType === "استحقاقی")
          ?.usedOpening ?? 0
      ),
      userId: row.userId || "",
      isActive: row.isActive !== false,
      birthDate: toInputDate(row.birthDate),
      idCardNumber: row.idCardNumber || "",
      idCardIssuePlace: row.idCardIssuePlace || "",
      idCardIssueDate: toInputDate(row.idCardIssueDate),
      insuranceNumber: row.insuranceNumber || "",
      bankCardNumber: row.bankCardNumber || "",
      maritalStatus: row.maritalStatus || "",
      nationality: row.nationality || "",
      citizenship: row.citizenship || "",
      educationLevel: row.educationLevel || "",
      educationField: row.educationField || "",
      militaryStatus: row.militaryStatus || "",
      roomName: row.roomName || "",
      blockName: row.blockName || "",
      organizationalPost: row.organizationalPost || "",
      workplace: row.workplace || "",
      subGroup: row.subGroup || "",
      detailGroup: row.detailGroup || "",
      workDate: toInputDate(row.workDate),
      licenseNumber: row.licenseNumber || "",
      isSettled: row.isSettled === true,
      hideInPayroll: row.hideInPayroll === true,
    })
    setRuleForm(normalizeRules(row.rules))
    setFormTab("personal")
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
        usedOpening: Number(form.usedOpening) || 0,
        userId: form.userId || null,
        isActive: form.isActive,
        birthDate: form.birthDate || null,
        idCardNumber: form.idCardNumber || null,
        idCardIssuePlace: form.idCardIssuePlace || null,
        idCardIssueDate: form.idCardIssueDate || null,
        insuranceNumber: form.insuranceNumber || null,
        bankCardNumber: form.bankCardNumber || null,
        maritalStatus: form.maritalStatus || null,
        nationality: form.nationality || null,
        citizenship: form.citizenship || null,
        educationLevel: form.educationLevel || null,
        educationField: form.educationField || null,
        militaryStatus: form.militaryStatus || null,
        roomName: form.roomName || null,
        blockName: form.blockName || null,
        organizationalPost: form.organizationalPost || null,
        workplace: form.workplace || null,
        subGroup: form.subGroup || null,
        detailGroup: form.detailGroup || null,
        workDate: form.workDate || null,
        licenseNumber: form.licenseNumber || null,
        isSettled: form.isSettled,
        hideInPayroll: form.hideInPayroll,
        rules: ruleForm,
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
    setAttachments([])
    setProfileLoading(true)
    loadAttachments(row.id)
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
                  setRuleForm(emptyRule())
                  setFormTab("personal")
                  setErr("")
                  setAttachments([])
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
                  <div className="sm:col-span-2 rounded-xl border border-teal-100 bg-slate-50 px-3 py-2">
                    <p className="mb-1 text-[11px] font-bold text-gray-500">
                      فایل‌ها و مدارک (قرارداد و ...)
                    </p>
                    {attachments.length === 0 ? (
                      <p className="text-xs font-semibold text-gray-500">
                        فایلی ثبت نشده
                      </p>
                    ) : (
                      <ul className="space-y-1">
                        {attachments.map((a) => (
                          <li key={a.id} className="text-xs font-bold">
                            <a
                              href={a.url}
                              target="_blank"
                              rel="noreferrer"
                              className="text-teal-800 underline"
                            >
                              {a.name}
                            </a>
                          </li>
                        ))}
                      </ul>
                    )}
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
                      <p className="text-xs text-teal-800">استفاده‌شده (کل)</p>
                      <p className="font-black text-teal-900">
                        {bal(profile)?.used ?? "—"} روز
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-teal-800">
                        استفاده‌شده تا امروز
                      </p>
                      <p className="font-black text-teal-900">
                        {bal(profile)?.usedOpening ?? 0} روز
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-teal-800">
                        از مرخصی‌های تأییدشده
                      </p>
                      <p className="font-black text-teal-900">
                        {Math.max(
                          0,
                          (bal(profile)?.used ?? 0) -
                            (bal(profile)?.usedOpening ?? 0)
                        )}{" "}روز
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

            {/* تب‌ها — مطابق پنجرهٔ «مشخصات افراد» نرم‌افزار حضور و غیاب */}
            <div className="flex flex-wrap gap-1 border-b border-teal-200 pb-1">
              {FORM_TABS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setFormTab(t.id)}
                  className={`rounded-t-lg px-3 py-1.5 text-xs font-bold ${
                    formTab === t.id
                      ? "bg-teal-600 text-white"
                      : "bg-teal-50 text-teal-900"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {formTab === "personal" && (
              <>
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
              <Field
                label="شماره شناسنامه"
                value={form.idCardNumber}
                onChange={(v) => setForm({ ...form, idCardNumber: v })}
                ltr
              />
              <Field
                label="محل صدور شناسنامه"
                value={form.idCardIssuePlace}
                onChange={(v) => setForm({ ...form, idCardIssuePlace: v })}
              />
              <DateField
                label="تاریخ صدور شناسنامه"
                value={form.idCardIssueDate}
                onChange={(v) => setForm({ ...form, idCardIssueDate: v })}
              />
              <DateField
                label="تاریخ تولد"
                value={form.birthDate}
                onChange={(v) => setForm({ ...form, birthDate: v })}
              />
              <Field
                label="شماره بیمه"
                value={form.insuranceNumber}
                onChange={(v) => setForm({ ...form, insuranceNumber: v })}
                ltr
              />
              <div>
                <label className="text-xs font-bold">وضعیت تأهل</label>
                <select
                  className="w-full rounded-xl border px-3 py-2"
                  value={form.maritalStatus}
                  onChange={(e) =>
                    setForm({ ...form, maritalStatus: e.target.value })
                  }
                >
                  <option value="">—</option>
                  <option value="مجرد">مجرد</option>
                  <option value="متأهل">متأهل</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-bold">ملیت</label>
                <select
                  className="w-full rounded-xl border px-3 py-2"
                  value={form.nationality}
                  onChange={(e) =>
                    setForm({ ...form, nationality: e.target.value })
                  }
                >
                  <option value="">—</option>
                  <option value="ایرانی">ایرانی</option>
                  <option value="غیرایرانی">غیرایرانی</option>
                </select>
              </div>
              <Field
                label="تابعیت"
                value={form.citizenship}
                onChange={(v) => setForm({ ...form, citizenship: v })}
              />
              <div>
                <label className="text-xs font-bold">مدرک تحصیلی</label>
                <select
                  className="w-full rounded-xl border px-3 py-2"
                  value={form.educationLevel}
                  onChange={(e) =>
                    setForm({ ...form, educationLevel: e.target.value })
                  }
                >
                  <option value="">—</option>
                  <option value="بی‌سواد">بی‌سواد</option>
                  <option value="ابتدایی">ابتدایی</option>
                  <option value="سیکل">سیکل</option>
                  <option value="دیپلم">دیپلم</option>
                  <option value="فوق دیپلم">فوق دیپلم</option>
                  <option value="کارشناسی">کارشناسی</option>
                  <option value="کارشناسی ارشد">کارشناسی ارشد</option>
                  <option value="دکتری">دکتری</option>
                </select>
              </div>
              <Field
                label="رشته / مقطع"
                value={form.educationField}
                onChange={(v) => setForm({ ...form, educationField: v })}
              />
              <div>
                <label className="text-xs font-bold">وضعیت نظام وظیفه</label>
                <select
                  className="w-full rounded-xl border px-3 py-2"
                  value={form.militaryStatus}
                  onChange={(e) =>
                    setForm({ ...form, militaryStatus: e.target.value })
                  }
                >
                  <option value="">—</option>
                  <option value="معاف">معاف</option>
                  <option value="پایان خدمت">پایان خدمت</option>
                  <option value="مشمول">مشمول</option>
                  <option value="در حال خدمت">در حال خدمت</option>
                </select>
              </div>
              <Field
                label="شماره کارت بانکی"
                value={form.bankCardNumber}
                onChange={(v) => setForm({ ...form, bankCardNumber: v })}
                ltr
              />
              <Field
                label="اتاق / کلاس"
                value={form.roomName}
                onChange={(v) => setForm({ ...form, roomName: v })}
              />
              <Field
                label="بلوک"
                value={form.blockName}
                onChange={(v) => setForm({ ...form, blockName: v })}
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
              </>
            )}

            {formTab === "employment" && (
              <>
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
              <div>
                <label className="text-xs font-bold">شیفت</label>
                <select
                  className="w-full rounded-xl border px-3 py-2"
                  value={form.shiftName}
                  onChange={(e) =>
                    setForm({ ...form, shiftName: e.target.value })
                  }
                >
                  <option value="">—</option>
                  {shifts.map((s) => (
                    <option key={s.code} value={s.name}>
                      {s.code} — {s.name}
                    </option>
                  ))}
                  {form.shiftName &&
                    !shifts.some((s) => s.name === form.shiftName) && (
                      <option value={form.shiftName}>{form.shiftName}</option>
                    )}
                </select>
              </div>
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
              <DateField
                label="تاریخ استخدام"
                value={form.hireDate}
                onChange={(v) => setForm({ ...form, hireDate: v })}
              />
              <DateField
                label="تاریخ کار"
                value={form.workDate}
                onChange={(v) => setForm({ ...form, workDate: v })}
              />
              <Field
                label="بست سازمانی"
                value={form.organizationalPost}
                onChange={(v) => setForm({ ...form, organizationalPost: v })}
              />
              <Field
                label="محل خدمت"
                value={form.workplace}
                onChange={(v) => setForm({ ...form, workplace: v })}
              />
              <Field
                label="زیرگروه / بخش"
                value={form.subGroup}
                onChange={(v) => setForm({ ...form, subGroup: v })}
              />
              <Field
                label="گروه تفصیلی"
                value={form.detailGroup}
                onChange={(v) => setForm({ ...form, detailGroup: v })}
              />
              <Field
                label="شماره پروانه"
                value={form.licenseNumber}
                onChange={(v) => setForm({ ...form, licenseNumber: v })}
                ltr
              />
              <div className="col-span-2 grid grid-cols-2 gap-2">
                <Check
                  label="ترک کار (تسویه حساب)"
                  checked={form.isSettled}
                  onChange={(v) => setForm({ ...form, isSettled: v })}
                />
                <Check
                  label="عدم نمایش در نرم‌افزار حقوق"
                  checked={form.hideInPayroll}
                  onChange={(v) => setForm({ ...form, hideInPayroll: v })}
                />
              </div>
              <Field
                label="شماره حساب"
                value={form.bankAccount}
                onChange={(v) => setForm({ ...form, bankAccount: v })}
                ltr
              />
              <Field
                label="استحقاقی سالانه (روز)"
                value={form.entitledDays}
                onChange={(v) => setForm({ ...form, entitledDays: v })}
              />
              <Field
                label="استفاده‌شده تا امروز (روز)"
                value={form.usedOpening}
                onChange={(v) => setForm({ ...form, usedOpening: v })}
              />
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
              </>
            )}

            {/* ماموریت و مرخصی — سقف‌ها و قاعده‌های محاسبه */}
            {formTab === "mission" && (
              <div className="space-y-2">
                <p className="text-xs font-bold text-teal-800 bg-teal-50 rounded-lg px-2 py-1">
                  ماموریت و مرخصی
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <TimeField
                    label="حداکثر سقف مرخصی ساعتی در روز"
                    minutes={ruleForm.maxHourlyLeaveMinutes}
                    onChange={(v) => setRule({ maxHourlyLeaveMinutes: v })}
                  />
                  <TimeField
                    label="حداکثر سقف ماموریت ساعتی در روز"
                    minutes={ruleForm.maxHourlyMissionMinutes}
                    onChange={(v) => setRule({ maxHourlyMissionMinutes: v })}
                  />
                  <TimeField
                    label="حداکثر سقف مرخصی روزانه"
                    minutes={ruleForm.maxDailyLeaveMinutes}
                    onChange={(v) => setRule({ maxDailyLeaveMinutes: v })}
                  />
                  <TimeField
                    label="سقف مرخصی استعلاجی (۰۰:۰۰ = بی‌سقف)"
                    minutes={ruleForm.maxSickLeaveMinutes}
                    onChange={(v) => setRule({ maxSickLeaveMinutes: v })}
                  />
                  <SelectField
                    label="روش محاسبهٔ مرخصی"
                    value={ruleForm.leaveCalcMode}
                    onChange={(v) => setRule({ leaveCalcMode: v })}
                    options={[
                      ["SHIFT", "محاسبه طبق شیفت"],
                      ["DAY_EQUIVALENT", "معادل یک روز مرخصی"],
                    ]}
                  />
                  <TimeField
                    label="معادل یک روز مرخصی"
                    minutes={ruleForm.dayEquivalentMinutes}
                    onChange={(v) => setRule({ dayEquivalentMinutes: v })}
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <Check
                    label="مرخصی ساعتی بیش از سقف به معادل روزانه تبدیل شود"
                    checked={ruleForm.convertHourlyLeaveToDay}
                    onChange={(v) => setRule({ convertHourlyLeaveToDay: v })}
                  />
                  <Check
                    label="ماموریت ساعتی بیش از سقف به معادل روزانه تبدیل شود"
                    checked={ruleForm.convertHourlyMissionToDay}
                    onChange={(v) => setRule({ convertHourlyMissionToDay: v })}
                  />
                  <Check
                    label="محاسبهٔ مرخصی استعلاجی به عنوان کارکرد"
                    checked={ruleForm.sickAsWork}
                    onChange={(v) => setRule({ sickAsWork: v })}
                  />
                  <Check
                    label="ماموریت ساعتی فقط داخل شیفت حساب شود"
                    checked={ruleForm.hourlyMissionInsideShift}
                    onChange={(v) => setRule({ hourlyMissionInsideShift: v })}
                  />
                  <Check
                    label="مرخصی روزانه به صورت ساعتی محاسبه شود"
                    checked={ruleForm.dailyLeaveAsHourly}
                    onChange={(v) => setRule({ dailyLeaveAsHourly: v })}
                  />
                  <Check
                    label="محاسبهٔ ماموریت در تعطیلات"
                    checked={ruleForm.missionOnHoliday}
                    onChange={(v) => setRule({ missionOnHoliday: v })}
                  />
                  <Check
                    label="محاسبهٔ مرخصی استعلاجی در تعطیلات"
                    checked={ruleForm.sickLeaveOnHoliday}
                    onChange={(v) => setRule({ sickLeaveOnHoliday: v })}
                  />
                  <Check
                    label="محاسبهٔ مرخصی در روزهای آتی در شیفت ۲۴–۸"
                    checked={ruleForm.leaveOnNextShift}
                    onChange={(v) => setRule({ leaveOnNextShift: v })}
                  />
                </div>
              </div>
            )}

            {/* پیشرفته — تعدیل غیبت و مبنای ثبت تردد */}
            {formTab === "advanced" && (
              <div className="space-y-2">
                <p className="text-xs font-bold text-teal-800 bg-teal-50 rounded-lg px-2 py-1">
                  پیشرفته
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <TimeField
                    label="جمع غیبت‌ها به میزان"
                    minutes={ruleForm.absenceAdjustMinutes}
                    onChange={(v) => setRule({ absenceAdjustMinutes: v })}
                  />
                  <TimeField
                    label="جمع اضافه‌کار به میزان"
                    minutes={ruleForm.overtimeAdjustMinutes}
                    onChange={(v) => setRule({ overtimeAdjustMinutes: v })}
                  />
                  <TimeField
                    label="جمع غیبت ساعتی به میزان"
                    minutes={ruleForm.hourlyAbsenceMinutes}
                    onChange={(v) => setRule({ hourlyAbsenceMinutes: v })}
                  />
                  <NumField
                    label="استحقاق مرخصی فرد در ماه (دقیقه)"
                    value={ruleForm.monthlyLeaveEntitlementMinutes}
                    onChange={(v) =>
                      setRule({ monthlyLeaveEntitlementMinutes: v })
                    }
                  />
                  <SelectField
                    label="مبنای ثبت تردد این شخص"
                    value={ruleForm.punchBaseMode}
                    onChange={(v) => setRule({ punchBaseMode: v })}
                    options={[
                      ["NONE", "بدون تعیین مبنا"],
                      ["DEVICE_ONLY", "فقط ورود و خروج ثبت‌شده در دستگاه"],
                      ["MISSION_LEAVE", "ماموریت و مرخصی ثبت‌شده در دستگاه"],
                      ["DEVICE_MISSION", "بوق زدن یا خروج از روز دستگاه"],
                    ]}
                  />
                  <Check
                    label="ترددهای این شخص یکی از مبنای ثبت باشد"
                    checked={ruleForm.treatPunchAsBase}
                    onChange={(v) => setRule({ treatPunchAsBase: v })}
                  />
                </div>
              </div>
            )}

            {/* تنظیمات اضافی — قواعد اضافه‌کار و تأخیر */}
            {formTab === "extra" && (
              <div className="space-y-2">
                <p className="text-xs font-bold text-teal-800 bg-teal-50 rounded-lg px-2 py-1">
                  تنظیمات اضافی (اضافه‌کار و تأخیر)
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <TimeField
                    label="سقف اضافه‌کار اول شیفت"
                    minutes={ruleForm.overtimeFirstCapMinutes}
                    onChange={(v) => setRule({ overtimeFirstCapMinutes: v })}
                  />
                  <TimeField
                    label="سقف اضافه‌کار آخر (۰۰:۰۰ = بدون سقف دوم)"
                    minutes={ruleForm.overtimeLastCapMinutes}
                    onChange={(v) => setRule({ overtimeLastCapMinutes: v })}
                  />
                  <TimeField
                    label="سقف اضافه‌کار روز تعطیل"
                    minutes={ruleForm.overtimeHolidayCapMinutes}
                    onChange={(v) => setRule({ overtimeHolidayCapMinutes: v })}
                  />
                  <TimeField
                    label="سقف اضافه‌کار تعطیل ۲"
                    minutes={ruleForm.overtimeHoliday2CapMinutes}
                    onChange={(v) => setRule({ overtimeHoliday2CapMinutes: v })}
                  />
                  <TimeField
                    label="تغییر ساعت اضافه‌کار بعد از خروج زودتر"
                    minutes={ruleForm.earlyExitChangeMinutes}
                    onChange={(v) => setRule({ earlyExitChangeMinutes: v })}
                  />
                  <Field
                    label="اضافه‌کار بعد از خروج زودتر از ساعت"
                    value={ruleForm.overtimeAfterEarlyExitFrom || ""}
                    onChange={(v) => setRule({ overtimeAfterEarlyExitFrom: v })}
                    ltr
                  />
                  <NumField
                    label="ضریب اضافه‌کار روز تعطیل"
                    value={ruleForm.holidayMultiplier}
                    step={0.1}
                    onChange={(v) => setRule({ holidayMultiplier: v })}
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <Check
                    label="کسر تأخیر از اضافه‌کار همان روز"
                    checked={ruleForm.deductDelayFromOvertime}
                    onChange={(v) => setRule({ deductDelayFromOvertime: v })}
                  />
                  <Check
                    label="جمعه در اضافه‌کار لحاظ شود"
                    checked={ruleForm.includeFridayInOvertime}
                    onChange={(v) => setRule({ includeFridayInOvertime: v })}
                  />
                  <Check
                    label="تعطیلات رسمی Off محاسبه شود"
                    checked={ruleForm.officialHolidayOff}
                    onChange={(v) => setRule({ officialHolidayOff: v })}
                  />
                  <Check
                    label="اضافه‌کار خارج از شیفت در ماموریت و مرخصی محاسبه شود"
                    checked={ruleForm.overtimeOutOfShiftInMission}
                    onChange={(v) =>
                      setRule({ overtimeOutOfShiftInMission: v })
                    }
                  />
                </div>
              </div>
            )}

            {/* احکام و محاسبات — روش محاسبه و سقف‌ها */}
            {formTab === "payroll" && (
              <div className="space-y-2">
                <p className="text-xs font-bold text-teal-800 bg-teal-50 rounded-lg px-2 py-1">
                  روش محاسبهٔ اضافه‌کار
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <Check
                    label="اضافه‌کار اول شیفت"
                    checked={ruleForm.otMethodFirstShift}
                    onChange={(v) => setRule({ otMethodFirstShift: v })}
                  />
                  <Check
                    label="اضافه‌کار آخر شیفت"
                    checked={ruleForm.otMethodLastShift}
                    onChange={(v) => setRule({ otMethodLastShift: v })}
                  />
                  <Check
                    label="خارج از شیفت"
                    checked={ruleForm.otMethodOutsideShift}
                    onChange={(v) => setRule({ otMethodOutsideShift: v })}
                  />
                  <Check
                    label="ماموریت ساعتی"
                    checked={ruleForm.otMethodHourlyMission}
                    onChange={(v) => setRule({ otMethodHourlyMission: v })}
                  />
                  <Check
                    label="بین دو شیفت"
                    checked={ruleForm.otMethodBetweenShifts}
                    onChange={(v) => setRule({ otMethodBetweenShifts: v })}
                  />
                  <Check
                    label="روز تعطیل"
                    checked={ruleForm.otMethodHoliday}
                    onChange={(v) => setRule({ otMethodHoliday: v })}
                  />
                  <Check
                    label="ماموریت روزانه"
                    checked={ruleForm.otMethodDailyMission}
                    onChange={(v) => setRule({ otMethodDailyMission: v })}
                  />
                  <Check
                    label="مرخصی روزانه"
                    checked={ruleForm.otMethodDailyLeave}
                    onChange={(v) => setRule({ otMethodDailyLeave: v })}
                  />
                </div>

                <p className="text-xs font-bold text-teal-800 bg-teal-50 rounded-lg px-2 py-1">
                  سقف‌ها و محاسبهٔ کارکرد
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <TimeField
                    label="سقف کار در روز"
                    minutes={ruleForm.maxDailyWorkMinutes}
                    onChange={(v) => setRule({ maxDailyWorkMinutes: v })}
                  />
                  <NumField
                    label="سقف ورود در ماه (دقیقه)"
                    value={ruleForm.maxMonthlyArrivalMinutes}
                    onChange={(v) => setRule({ maxMonthlyArrivalMinutes: v })}
                  />
                  <NumField
                    label="سقف اضافه‌کار در ماه (دقیقه)"
                    value={ruleForm.maxMonthlyOvertimeMinutes}
                    onChange={(v) => setRule({ maxMonthlyOvertimeMinutes: v })}
                  />
                  <NumField
                    label="تأخیر کمتر از (ثانیه) نادیده گرفته شود"
                    value={ruleForm.minDelaySecondsToDeduct}
                    onChange={(v) => setRule({ minDelaySecondsToDeduct: v })}
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <Check
                    label="محاسبهٔ غیبت بصورت روزانه"
                    checked={ruleForm.dailyAbsenceCalc}
                    onChange={(v) => setRule({ dailyAbsenceCalc: v })}
                  />
                  <Check
                    label="جمع اضافه‌کار در ماه جمع شود"
                    checked={ruleForm.sumMonthlyOvertime}
                    onChange={(v) => setRule({ sumMonthlyOvertime: v })}
                  />
                  <Check
                    label="کسر خروج در هر ساعت"
                    checked={ruleForm.deductExitPerHour}
                    onChange={(v) => setRule({ deductExitPerHour: v })}
                  />
                  <Check
                    label="اگر خروج ثبت نشد، پایان شیفت مبنا شود"
                    checked={ruleForm.fillMissingCheckOut}
                    onChange={(v) => setRule({ fillMissingCheckOut: v })}
                  />
                </div>
                <p className="text-[11px] text-gray-600 leading-5">
                  این تنظیمات روی محاسبهٔ خودکار تأخیر و اضافه‌کار سینک تردد اثر
                  می‌گذارند: حد آستانهٔ تأخیر، کسر تأخیر از اضافه‌کار، سقف
                  اضافه‌کار اول/آخر، سقف اضافه‌کار روز تعطیل، سقف کار در روز و
                  ثبت پایان شیفت در روز بدون خروج. بقیهٔ موارد ذخیره می‌شوند و
                  مبنای گزارش‌های ماهانه و مرخصی هستند.
                </p>
              </div>
            )}

            <div className="space-y-2 rounded-xl border border-teal-200 bg-teal-50/60 p-3">
              <p className="text-xs font-bold text-teal-800">
                عکس و فایل‌ها (قرارداد، مدارک و ...)
              </p>
              {form.id ? (
                <>
                  <input
                    type="file"
                    multiple
                    disabled={uploadingFiles}
                    onChange={(e) => {
                      onPickEmployeeFiles(e.target.files)
                      e.target.value = ""
                    }}
                    className="w-full text-xs font-bold"
                  />
                  <p className="text-[11px] font-semibold text-gray-500">
                    عکس، PDF، Word و Excel تا ۲۰ مگابایت. برای هر پرسنل چند فایل
                    می‌توانید اضافه کنید.
                  </p>
                </>
              ) : (
                <p className="text-[11px] font-semibold text-gray-500">
                  برای افزودن فایل، اول پرسنل را ذخیره کنید.
                </p>
              )}
              {uploadingFiles && (
                <p className="text-xs font-bold text-teal-800">
                  در حال آپلود...
                </p>
              )}
              {attachments.length > 0 && (
                <ul className="space-y-1">
                  {attachments.map((a) => (
                    <li
                      key={a.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-teal-100 bg-white/60 px-2 py-1 text-xs font-bold"
                    >
                      <a
                        href={a.url}
                        target="_blank"
                        rel="noreferrer"
                        className="truncate text-teal-800 underline"
                      >
                        {a.name}
                      </a>
                      <button
                        type="button"
                        onClick={() => removeAttachment(a.id)}
                        className="shrink-0 rounded-md bg-rose-600 px-2 py-0.5 text-[11px] font-bold text-white"
                      >
                        حذف
                      </button>
                    </li>
                  ))}
                </ul>
              )}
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

/** انتخاب تاریخ شمسی؛ مقدار فرم به شکل YYYY-MM-DD میلادی نگه داشته می‌شود */
function DateField({
  label,
  value,
  onChange,
}: {
  label: string
  value: string
  onChange: (v: string) => void
}) {
  const dateObj = useMemo(() => {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value || "")
    if (!m) return null
    return new DateObject({
      year: Number(m[1]),
      month: Number(m[2]),
      day: Number(m[3]),
      calendar: gregorian,
    }).convert(persian, persian_fa)
  }, [value])
  return (
    <div>
      <label className="text-xs font-bold">{label}</label>
      <DatePicker
        value={dateObj}
        onChange={(d: any) => {
          const one = Array.isArray(d) ? d[0] : d
          if (!one) {
            onChange("")
            return
          }
          const js = one.toDate()
          onChange(
            `${js.getFullYear()}-${String(js.getMonth() + 1).padStart(2, "0")}-${String(js.getDate()).padStart(2, "0")}`
          )
        }}
        calendar={persian}
        locale={persian_fa}
        calendarPosition="bottom-right"
        inputClass="w-full rounded-xl border px-3 py-2"
        placeholder="انتخاب تاریخ"
      />
    </div>
  )
}

/** ورودی ساعت (HH:mm) که به «دقیقه» تبدیل و ذخیره می‌شود */
function TimeField({
  label,
  minutes,
  onChange,
}: {
  label: string
  minutes: number
  onChange: (v: number) => void
}) {
  return (
    <div>
      <label className="text-xs font-bold">{label}</label>
      <input
        type="time"
        dir="ltr"
        className="w-full rounded-xl border px-3 py-2"
        value={minutesToHhmm(minutes)}
        onChange={(e) => onChange(hhmmToMinutes(e.target.value))}
      />
    </div>
  )
}

/** ورودی عددی (دقیقه/ثانیه/ضریب) */
function NumField({
  label,
  value,
  onChange,
  step,
}: {
  label: string
  value: number
  onChange: (v: number) => void
  step?: number
}) {
  return (
    <div>
      <label className="text-xs font-bold">{label}</label>
      <input
        type="number"
        dir="ltr"
        min={0}
        step={step ?? 1}
        className="w-full rounded-xl border px-3 py-2"
        value={Number.isFinite(value) ? value : 0}
        onChange={(e) => onChange(Number(e.target.value) || 0)}
      />
    </div>
  )
}

/** تیک تنظیمات فردی پرسنل */
function Check({
  label,
  checked,
  onChange,
}: {
  label: string
  checked: boolean
  onChange: (v: boolean) => void
}) {
  return (
    <label className="flex items-center gap-2 rounded-xl border border-teal-100 bg-slate-50 px-2 py-2 text-xs font-bold">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span>{label}</span>
    </label>
  )
}

/** انتخاب از لیست کوتاه */
function SelectField({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: string
  options: [string, string][]
  onChange: (v: string) => void
}) {
  return (
    <div>
      <label className="text-xs font-bold">{label}</label>
      <select
        className="w-full rounded-xl border px-3 py-2"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        {options.map(([v, t]) => (
          <option key={v} value={v}>
            {t}
          </option>
        ))}
      </select>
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