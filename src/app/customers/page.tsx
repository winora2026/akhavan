"use client"

import { Suspense, useEffect, useState, useMemo, useRef } from "react"
import { useSearchParams } from "next/navigation"
import Link from "next/link"
import * as XLSX from "xlsx"
import { originateCall } from "@/lib/telephony/client"
import { normalizePhone } from "@/lib/telephony/phone"

type CustomerType = "حقیقی" | "حقوقی"
type CustomerGroup = "نقدی" | "همکار"

type Customer = {
  id: number
  dbId?: string // شناسه در دیتابیس (مشتریانی که از همین صفحه ثبت شده‌اند)
  row: number
  code: string
  customerType: CustomerType
  firstName: string
  lastName: string
  companyName: string
  group: CustomerGroup
  economicCode: string
  nationalCode: string
  companyNationalId: string
  phones: string[]
  socialLinks: string[]
  tags: string[]
  address1: string
  address2: string
  postalCode: string
  birthDate: string
  credit: number
  lastPurchaseAmount: number
  notes: string
  photoUrl?: string
  createdAt: string
  updatedAt: string
}

const PREDEFINED_TAGS = ["مشتری ویژه (VIP)", "عمده‌فروش", "بدحساب", "معرف مشتری جدید", "مشتری قدیمی"]

function isValidNationalCode(code: string): boolean {
  if (!/^\d{10}$/.test(code)) return false
  if (/^(\d)\1{9}$/.test(code)) return false
  const check = parseInt(code[9])
  let sum = 0
  for (let i = 0; i < 9; i++) {
    sum += parseInt(code[i]) * (10 - i)
  }
  const remainder = sum % 11
  return (remainder < 2 && check === remainder) || (remainder >= 2 && check === 11 - remainder)
}

function isValidEconomicCode(code: string): boolean {
  return /^\d{11}$|^\d{14}$/.test(code)
}

function isValidPostalCode(code: string): boolean {
  return /^\d{10}$/.test(code)
}

function isValidCompanyNationalId(code: string): boolean {
  return /^\d{11}$/.test(code)
}

const JALALI_MONTHS = [
  "فروردین", "اردیبهشت", "خرداد", "تیر", "مرداد", "شهریور",
  "مهر", "آبان", "آذر", "دی", "بهمن", "اسفند",
]

const PERSIAN_DIGITS = ["۰", "۱", "۲", "۳", "۴", "۵", "۶", "۷", "۸", "۹"]

function toPersianDigits(value: string | number): string {
  return String(value).replace(/[0-9]/g, (d) => PERSIAN_DIGITS[parseInt(d)])
}

// یکسان‌سازی حروف برای جستجو: «ي» عربی = «ی»، «ك» عربی = «ک»، ارقام فارسی/عربی = انگلیسی،
// و حذف کشیده و نیم‌فاصله؛ تا مثلاً «حسینی» و «حسيني» یکی حساب شوند
function normalizeFa(value: string): string {
  return value
    .replace(/[يىئ]/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/[أإٱ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/[ۀ]/g, "ه")
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u200c\u0640]/g, "")
    .replace(/\s+/g, " ")
    .toLowerCase()
}

// استخراج شماره تلفن‌ها از یک خانه‌ی اکسل (چند شماره با - / * و ... جدا شده‌اند)
function extractPhones(cell: string): string[] {
  const result: string[] = []
  const tokens = toEnglishDigits(cell).match(/\+?\d(?:[\d ]*\d)?/g) || []
  for (const token of tokens) {
    let d = token.replace(/\D/g, "")
    if (d.startsWith("0098")) d = "0" + d.slice(4)
    else if (d.startsWith("98") && d.length === 12) d = "0" + d.slice(2)
    if (d.length === 10 && d[0] === "9") d = "0" + d
    if (d.length >= 5 && !/^0+$/.test(d) && !result.includes(d)) result.push(d)
  }
  // شماره‌های ناقص (مثلاً ۹ رقمیِ بدون رقم آخر) که نسخه‌ی کامل‌شان هم هست حذف می‌شوند
  return result.filter(
    (p) => !result.some((q) => q !== p && q.length > p.length && (q.startsWith(p) || q.startsWith("0" + p)))
  )
}

// کد سریالِ بعدی مشتری: بزرگ‌ترین کد در سری ۵۰۰۰۰ تا ۵۹۹۹۹ + ۱
function getNextCustomerCode(list: { code: string }[]): string {
  let max = 50000
  for (const c of list) {
    if (/^\d{5}$/.test(c.code)) {
      const n = parseInt(c.code)
      if (n >= 50000 && n <= 59999 && n > max) max = n
    }
  }
  return String(max + 1)
}

// تبدیل ارقام فارسی و عربی به انگلیسی (مثلاً برای تاریخ تولد در فایل اکسل)
function toEnglishDigits(value: string): string {
  return value
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
}

function isJalaliLeapYear(year: number): boolean {
  const remainders = [1, 5, 9, 13, 17, 22, 26, 30]
  return remainders.includes(((year % 33) + 33) % 33)
}

function daysInJalaliMonth(year: number, month: number): number {
  if (month <= 6) return 31
  if (month <= 11) return 30
  return isJalaliLeapYear(year) ? 30 : 29
}

function parseJalaliDate(value: string): { year: number; month: number; day: number } | null {
  const match = value.trim().match(/^(\d{3,4})[/-](\d{1,2})[/-](\d{1,2})$/)
  if (!match) return null
  return { year: parseInt(match[1]), month: parseInt(match[2]), day: parseInt(match[3]) }
}

function formatJalaliDate(year: number, month: number, day: number): string {
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${year}/${pad(month)}/${pad(day)}`
}

function getDisplayName(c: {
  customerType: CustomerType
  firstName: string
  lastName: string
  companyName: string
}): string {
  if (c.customerType === "حقوقی") {
    return c.companyName.trim() || `${c.lastName} ${c.firstName}`.trim()
  }
  return `${c.lastName} ${c.firstName}`.trim() || c.companyName.trim()
}

type CustomerFields = Omit<Customer, "id" | "row" | "createdAt" | "updatedAt" | "dbId">

const COMPANY_WORDS = ["شرکت", "گروه", "مجتمع", "بازرگانی", "صنعتی", "فروشگاه", "تولیدی", "کارخانه", "موسسه", "پخش", "تعاونی", "استیل", "صنایع"]

// ارسال/دریافت از سرور (ذخیره‌ی دائمی مشتریان جدید)
async function saveToServer(method: "POST" | "PUT" | "DELETE", dbId: string | null, payload?: unknown) {
  const res = await fetch(`/api/customer-profiles${dbId ? `?id=${encodeURIComponent(dbId)}` : ""}`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: payload ? JSON.stringify(payload) : undefined,
  })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(json.error || "خطا در ذخیره روی سرور")
  return json
}

// فرم مشتری → بدنه‌ی درخواست API
function buildPayload(c: CustomerFields) {
  return {
    code: c.code.trim(),
    name: getDisplayName(c),
    group: c.group,
    phone: c.phones[0] || "",
    address: c.address1,
    notes: c.notes,
    profile: {
      customerType: c.customerType,
      firstName: c.firstName,
      lastName: c.lastName,
      companyName: c.companyName,
      economicCode: c.economicCode,
      nationalCode: c.nationalCode,
      companyNationalId: c.companyNationalId,
      phones: c.phones,
      socialLinks: c.socialLinks,
      tags: c.tags,
      address2: c.address2,
      postalCode: c.postalCode,
      birthDate: c.birthDate,
      credit: c.credit,
      lastPurchaseAmount: c.lastPurchaseAmount,
      photoUrl: c.photoUrl && !c.photoUrl.startsWith("blob:") ? c.photoUrl : "",
    },
  }
}

// ردیف دیتابیس → مشتری صفحه
function dbRowToCustomer(r: any, rowNo: number): Customer {
  const p = r.profile || {}
  const rawName = String(r.name || "").trim()
  let customerType: CustomerType = p.customerType || "حقیقی"
  let firstName: string = p.firstName ?? ""
  let lastName: string = p.lastName ?? ""
  let companyName: string = p.companyName ?? ""
  if (!r.profile) {
    // مشتری بدون پروفایل (مثلاً ساخته‌شده از صفحه‌ی ثبت سفارش): نام را تقسیم می‌کنیم
    if (COMPANY_WORDS.some((w) => rawName.includes(w))) {
      customerType = "حقوقی"
      companyName = rawName
    } else {
      const tokens = rawName.split(/\s+/)
      lastName = tokens[0] || ""
      firstName = tokens.slice(1).join(" ")
    }
  }
  const code = r.customerCode && !String(r.customerCode).startsWith("C-") ? String(r.customerCode) : ""
  const created = r.createdAt ? new Date(r.createdAt).toLocaleDateString("fa-IR-u-nu-latn") : "1405/05/22"
  return {
    id: 2000000 + rowNo,
    dbId: r.id,
    row: rowNo,
    code,
    customerType,
    firstName,
    lastName,
    companyName,
    group: (r.customerGroup as CustomerGroup) || "همکار",
    economicCode: p.economicCode ?? "",
    nationalCode: p.nationalCode ?? "",
    companyNationalId: p.companyNationalId ?? "",
    phones: Array.isArray(p.phones) && p.phones.length ? p.phones : r.phone ? [r.phone] : [],
    socialLinks: Array.isArray(p.socialLinks) ? p.socialLinks : [],
    tags: Array.isArray(p.tags) ? p.tags : [],
    address1: r.address || "",
    address2: p.address2 ?? "",
    postalCode: p.postalCode ?? "",
    birthDate: p.birthDate ?? "",
    credit: Number(p.credit) || 0,
    lastPurchaseAmount: Number(p.lastPurchaseAmount) || 0,
    notes: r.notes || "",
    photoUrl: p.photoUrl || "",
    createdAt: created,
    updatedAt: created,
  }
}

// ترکیب مشتریان فایل seed و دیتابیس:
// - مشتری seed که ویرایش و در دیتابیس ذخیره شده، نسخهٔ دیتابیس جایگزین نسخهٔ seed می‌شود
// - مشتریان فقط-دیتابیس به انتهای لیست اضافه می‌شوند
function mergeDbCustomers(seed: Customer[], rows: any[]): Customer[] {
  const merged = [...seed]
  const seedByCode = new Map<string, number>()
  const seedByName = new Map<string, number>()
  seed.forEach((c, i) => {
    if (c.code) seedByCode.set(c.code, i)
    seedByName.set(normalizeFa(getDisplayName(c)), i)
  })

  const extra: Customer[] = []
  for (const r of rows) {
    const code = r.customerCode && !String(r.customerCode).startsWith("C-") ? String(r.customerCode) : ""
    const nameKey = normalizeFa(String(r.name || "").trim())

    let seedIndex: number | undefined
    if (code && seedByCode.has(code)) seedIndex = seedByCode.get(code)
    else if (!code && r.profile && seedByName.has(nameKey)) seedIndex = seedByName.get(nameKey)

    if (seedIndex !== undefined) {
      // فقط رکوردی که پروفایل کامل دارد (یعنی از همین صفحه ذخیره شده) جایگزین seed می‌شود
      if (r.profile) {
        const base = merged[seedIndex]
        merged[seedIndex] = { ...dbRowToCustomer(r, base.row), id: base.id, row: base.row }
      }
      continue
    }
    if (!r.profile && seedByName.has(nameKey)) continue
    extra.push(dbRowToCustomer(r, merged.length + extra.length + 1))
  }
  return [...merged, ...extra]
}

const emptyForm: Omit<Customer, "id" | "row" | "createdAt" | "updatedAt"> = {
  code: "",
  customerType: "حقیقی",
  firstName: "",
  lastName: "",
  companyName: "",
  group: "همکار",
  economicCode: "",
  companyNationalId: "",
  nationalCode: "",
  phones: [""],
  socialLinks: [""],
  tags: [],
  address1: "",
  address2: "",
  postalCode: "",
  birthDate: "",
  credit: 0,
  lastPurchaseAmount: 0,
  notes: "",
  photoUrl: "",
}

type ColumnFilters = {
  code: string
  name: string
  nationalCode: string
  phone: string
  address: string
  tags: string
}

const emptyColumnFilters: ColumnFilters = {
  code: "",
  name: "",
  nationalCode: "",
  phone: "",
  address: "",
  tags: "",
}

// تعداد ردیفی که در هر صفحه از جدول نمایش داده می‌شود
const PAGE_SIZE = 50

// ==================== کامپوننت اصلی محتوا ====================
function CustomersContent() {
  const searchParams = useSearchParams()

  // دیتای مشتریان دیگر به‌صورت import مستقیم و همزمان در باندل قرار نمی‌گیرد؛
  // به‌جای آن به‌صورت lazy (import پویا) بعد از mount شدن صفحه خوانده می‌شود،
  // تا رندر اول صفحه (فیلترها/دکمه‌ها) معطل پردازش ۵٬۰۰۰+ رکورد نماند.
  const [data, setData] = useState<Customer[]>([])
  const [seedLoading, setSeedLoading] = useState(true)

  const [search, setSearch] = useState("")
  // نسخه‌ی «دیبانس‌شده» سرچ که واقعاً برای فیلتر کردن استفاده می‌شود؛
  // این‌طوری با هر ضربه کلید، فیلتر روی کل دیتا دوباره محاسبه نمی‌شود
  const [debouncedSearch, setDebouncedSearch] = useState("")
  const [groupFilter, setGroupFilter] = useState<"all" | CustomerGroup>("all")
  const [colFilters, setColFilters] = useState<ColumnFilters>(emptyColumnFilters)

  // صفحه‌بندی جدول: به‌جای رندر همه‌ی نتایج فیلترشده، فقط صفحه‌ی جاری رندر می‌شود
  const [page, setPage] = useState(1)

  const [showFormModal, setShowFormModal] = useState(false)
  const [editingId, setEditingId] = useState<number | null>(null)
  const [form, setForm] = useState(emptyForm)
  const [tagInput, setTagInput] = useState("")
  const [showBirthdayCalendar, setShowBirthdayCalendar] = useState(false)
  const [calendarYear, setCalendarYear] = useState(1370)
  const [calendarMonth, setCalendarMonth] = useState(1)
  const excelInputRef = useRef<HTMLInputElement>(null)
  const [excelImporting, setExcelImporting] = useState(false)
  const [saving, setSaving] = useState(false)
  const photoInputRef = useRef<HTMLInputElement>(null)
  const [photoPreview, setPhotoPreview] = useState("")

  const [nationalCodeError, setNationalCodeError] = useState("")
  const [postalCodeError, setPostalCodeError] = useState("")
  const [economicCodeError, setEconomicCodeError] = useState("")
  const [companyNationalIdError, setCompanyNationalIdError] = useState("")

  const [showCreditModal, setShowCreditModal] = useState(false)
  const [creditTarget, setCreditTarget] = useState<Customer | null>(null)
  const [creditAmount, setCreditAmount] = useState("")

  const [showBirthdayModal, setShowBirthdayModal] = useState(false)
  const [birthdayTarget, setBirthdayTarget] = useState<Customer | null>(null)
  const [callingId, setCallingId] = useState<number | null>(null)

  const deepLinkHandled = useRef(false)

  useEffect(() => {
    if (seedLoading || deepLinkHandled.current) return
    const phoneParam = searchParams.get("phone")
    if (!phoneParam) {
      if (searchParams.get("new") === "1") {
        deepLinkHandled.current = true
        openAddModal()
      }
      return
    }
    deepLinkHandled.current = true

    const target = normalizePhone(phoneParam)
    const wantNew = searchParams.get("new") === "1"
    const match = target
      ? data.find((c) => c.phones.some((p) => normalizePhone(p) === target))
      : undefined

    if (match && !wantNew) {
      setSearch(toEnglishDigits(phoneParam))
      openEditModal(match)
      return
    }

    setEditingId(null)
    setForm({
      ...emptyForm,
      code: getNextCustomerCode(data),
      phones: [toEnglishDigits(phoneParam)],
      socialLinks: [""],
      tags: [],
      photoUrl: "",
    })
    setTagInput("")
    setPhotoPreview("")
    setNationalCodeError("")
    setPostalCodeError("")
    setEconomicCodeError("")
    setCompanyNationalIdError("")
    setShowFormModal(true)
  }, [searchParams, seedLoading, data])

  // خواندن lazy فایل seed مشتریان؛ import() پویا باعث می‌شود Next.js این
  // فایل را به‌صورت یک chunk جدا بسازد و فقط بعد از mount شدن صفحه،
  // به‌صورت async از شبکه بگیرد - نه اینکه جزو باندل اولیه‌ی صفحه باشد.
  useEffect(() => {
    let cancelled = false
    import("./customers-seed.json").then(async (mod) => {
      if (cancelled) return
      const seed = (mod.default as Customer[]) || []
      // مشتریانی که از همین صفحه ثبت یا ویرایش شده‌اند از دیتابیس خوانده و با لیست seed ترکیب می‌شوند
      let all: Customer[] = seed
      try {
        const res = await fetch("/api/customer-profiles")
        if (res.ok) {
          const rows = await res.json()
          all = mergeDbCustomers(seed, Array.isArray(rows) ? rows : [])
        }
      } catch (e) {
        console.error(e)
      }
      if (cancelled) return
      setData(all)
      setSeedLoading(false)
    })
    return () => {
      cancelled = true
    }
  }, [])

  // دیبانس سرچ: ۲۵۰ میلی‌ثانیه بعد از آخرین تایپ، مقدار واقعی فیلتر آپدیت می‌شود
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), 250)
    return () => clearTimeout(timer)
  }, [search])

  // متن‌های قابل جستجوی هر مشتری فقط یک‌بار (با تغییر data) نرمال می‌شود، نه با هر ضربه کلید
  const searchIndex = useMemo(
    () =>
      data.map((item) => ({
        item,
        name: normalizeFa(getDisplayName(item)),
        code: normalizeFa(item.code),
        national: normalizeFa(item.nationalCode + item.companyNationalId),
        nationalCode: normalizeFa(item.nationalCode),
        companyNationalId: normalizeFa(item.companyNationalId),
        phones: item.phones.map(normalizeFa),
        phonesJoined: normalizeFa(item.phones.join(" ")),
        social: item.socialLinks.map(normalizeFa),
        tags: item.tags.map(normalizeFa),
        tagsJoined: normalizeFa(item.tags.join(" ")),
        address: normalizeFa(item.address1),
      })),
    [data]
  )

  const filtered = useMemo(() => {
    const q = normalizeFa(debouncedSearch.trim())
    // همه‌ی کلمه‌های جستجو باید پیدا شوند (به هر ترتیبی): «عباس زاده» = «زاده عباس»
    const qTokens = q.split(" ").filter(Boolean)
    const fCode = normalizeFa(colFilters.code.trim())
    const fName = normalizeFa(colFilters.name.trim())
    const fNational = normalizeFa(colFilters.nationalCode.trim())
    const fPhone = normalizeFa(colFilters.phone.trim())
    const fAddress = normalizeFa(colFilters.address.trim())
    const fTags = normalizeFa(colFilters.tags.trim())

    return searchIndex
      .filter((x) => {
        const matchSearch =
          !qTokens.length ||
          qTokens.every(
            (t) =>
              x.name.includes(t) ||
              x.code.includes(t) ||
              x.nationalCode.includes(t) ||
              x.companyNationalId.includes(t) ||
              x.phones.some((p) => p.includes(t)) ||
              x.social.some((s) => s.includes(t)) ||
              x.tags.some((tag) => tag.includes(t))
          )

        const matchGroup = groupFilter === "all" || x.item.group === groupFilter

        const matchCol =
          x.code.includes(fCode) &&
          x.name.includes(fName) &&
          x.national.includes(fNational) &&
          x.phonesJoined.includes(fPhone) &&
          x.address.includes(fAddress) &&
          x.tagsJoined.includes(fTags)

        return matchSearch && matchGroup && matchCol
      })
      .map((x) => x.item)
  }, [searchIndex, debouncedSearch, groupFilter, colFilters])

  // هر بار که فیلترها تغییر کنند، برمی‌گردیم به صفحه‌ی اول
  useEffect(() => {
    setPage(1)
  }, [debouncedSearch, groupFilter, colFilters])

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))

  // فقط ردیف‌های صفحه‌ی جاری رندر می‌شوند، نه کل نتایج فیلترشده
  const paginated = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE
    return filtered.slice(start, start + PAGE_SIZE)
  }, [filtered, page])

  const formatPrice = (n: number) => n.toLocaleString("en-US")

  const handleNationalCodeChange = (value: string) => {
    const cleaned = value.replace(/\D/g, "").slice(0, 10)
    setForm({ ...form, nationalCode: cleaned })
    if (cleaned.length === 0) setNationalCodeError("")
    else if (cleaned.length < 10) setNationalCodeError("کد ملی باید ۱۰ رقم باشد")
    else if (!isValidNationalCode(cleaned)) setNationalCodeError("کد ملی نامعتبر است")
    else setNationalCodeError("")
  }

  const handlePostalCodeChange = (value: string) => {
    const cleaned = value.replace(/\D/g, "").slice(0, 10)
    setForm({ ...form, postalCode: cleaned })
    if (cleaned.length === 0) setPostalCodeError("")
    else if (cleaned.length < 10) setPostalCodeError("کد پستی باید ۱۰ رقم باشد")
    else if (!isValidPostalCode(cleaned)) setPostalCodeError("کد پستی نامعتبر است")
    else setPostalCodeError("")
  }

  const handleEconomicCodeChange = (value: string) => {
    const cleaned = value.replace(/\D/g, "").slice(0, 14)
    setForm({ ...form, economicCode: cleaned })
    if (cleaned.length === 0) setEconomicCodeError("")
    else if (!isValidEconomicCode(cleaned)) setEconomicCodeError("کد اقتصادی باید ۱۱ یا ۱۴ رقم باشد")
    else setEconomicCodeError("")
  }

  const handleCompanyNationalIdChange = (value: string) => {
    const cleaned = value.replace(/\D/g, "").slice(0, 11)
    setForm({ ...form, companyNationalId: cleaned })
    if (cleaned.length === 0) setCompanyNationalIdError("")
    else if (!isValidCompanyNationalId(cleaned)) setCompanyNationalIdError("شناسه ملی باید ۱۱ رقم باشد")
    else setCompanyNationalIdError("")
  }

  const openBirthdayCalendar = () => {
    const parsed = parseJalaliDate(form.birthDate)
    setCalendarYear(parsed?.year || 1370)
    setCalendarMonth(parsed?.month || 1)
    setShowBirthdayCalendar(true)
  }

  const selectBirthdayDay = (day: number) => {
    setForm({ ...form, birthDate: formatJalaliDate(calendarYear, calendarMonth, day) })
    setShowBirthdayCalendar(false)
  }

  const goToPrevMonth = () => {
    if (calendarMonth === 1) {
      setCalendarMonth(12)
      setCalendarYear((y) => y - 1)
    } else {
      setCalendarMonth((m) => m - 1)
    }
  }

  const goToNextMonth = () => {
    if (calendarMonth === 12) {
      setCalendarMonth(1)
      setCalendarYear((y) => y + 1)
    } else {
      setCalendarMonth((m) => m + 1)
    }
  }

  const handleExcelImport = async (file: File) => {
    setExcelImporting(true)
    try {
      const buffer = await file.arrayBuffer()
      const bytes = new Uint8Array(buffer)
      const isLegacyUtf16Export = bytes[0] === 0xff && bytes[1] === 0xfe

      let rows: Record<string, any>[] = []

      if (isLegacyUtf16Export) {
        const text = new TextDecoder("utf-16le").decode(buffer.slice(2))
        const lines = text.split(/\r\n|\n/)

        // پیدا کردن جای ستون‌ها از روی سطر عنوان (نام، کد مشتری، کد ملی، ..., آدرس، تاریخ تولد)؛
        // اگر عنوان پیدا نشد، ترتیب پیش‌فرض خروجی نرم‌افزار حسابداری استفاده می‌شود
        const headerCols = (lines[0] || "").split("\t").map((c) => c.trim())
        const colIndex = (title: string, fallback: number) => {
          const i = headerCols.indexOf(title)
          return i >= 0 ? i : fallback
        }
        const nationalIdx = colIndex("کد ملی", 2)
        const addressIdx = colIndex("آدرس", 5)
        const birthIdx = colIndex("تاریخ تولد", 6)
        const creditIdx = colIndex("میزان اعتبار", 3)
        const phoneIdx = colIndex("تلفن", 4)

        for (const line of lines) {
          const cols = line.split("\t").map((c) => c.trim())
          const name = cols[0] || ""
          const code = cols[1] || ""
          if (code === "کد مشتری") continue // سطر عنوان
          if (/[آ-ی]/.test(name) && code) {
            // آدرس: فقط اگر حداقل یک حرف داشته باشد (ستون آدرس گاهی فقط شماره تلفن یا «0» دارد)
            const rawAddress = (cols[addressIdx] || "").replace(/\s+/g, " ").trim()
            const address = /[A-Za-z؀-ۿ]/.test(rawAddress) ? rawAddress : ""

            // تلفن‌ها؛ اگر خانه‌ی آدرس فقط عدد (شماره تلفن) داشته باشد آن هم به تلفن‌ها اضافه می‌شود
            const phones = extractPhones(cols[phoneIdx] || "")
            if (rawAddress && !address) {
              for (const p of extractPhones(rawAddress)) if (!phones.includes(p)) phones.push(p)
            }
            const creditValue = parseInt(toEnglishDigits(cols[creditIdx] || "").replace(/[^\d]/g, "")) || 0

            // تاریخ تولد: فقط اگر یک تاریخ شمسی معتبر باشد، با فرمت yyyy/mm/dd
            const rawBirth = toEnglishDigits(cols[birthIdx] || "")
            const parsedBirth = parseJalaliDate(rawBirth)
            const birthDate =
              parsedBirth &&
              parsedBirth.year >= 1300 &&
              parsedBirth.month >= 1 &&
              parsedBirth.month <= 12 &&
              parsedBirth.day >= 1 &&
              parsedBirth.day <= daysInJalaliMonth(parsedBirth.year, parsedBirth.month)
                ? formatJalaliDate(parsedBirth.year, parsedBirth.month, parsedBirth.day)
                : ""

            rows.push({
              "نام کامل": name.replace(/[\s*]+$/, ""),
              "کد مشتری": code,
              "کد ملی": cols[nationalIdx] || "",
              "آدرس": address,
              "تاریخ تولد": birthDate,
              "تلفن": phones.join(","),
              "اعتبار": creditValue ? String(creditValue) : "",
            })
          }
        }
      } else {
        const workbook = XLSX.read(buffer, { type: "array" })
        const sheet = workbook.Sheets[workbook.SheetNames[0]]
        rows = XLSX.utils.sheet_to_json(sheet, { defval: "" })
      }

      const pick = (row: Record<string, any>, keys: string[]) => {
        for (const k of keys) {
          const found = Object.keys(row).find((rk) => rk.trim() === k)
          if (found && String(row[found]).trim()) return String(row[found]).trim()
        }
        return ""
      }

      const COMPANY_HINTS = [
        "شرکت", "گروه", "مجتمع", "بازرگانی", "بازرگاني", "صنعتی", "صنعتي", "فروشگاه",
        "تولیدی", "توليدي", "کارخانه", "کارخانجات", "موسسه", "مؤسسه", "پخش",
        "تعاونی", "تعاوني", "استیل", "استيل", "صنایع", "صنايع",
      ]

      const now = "1405/05/22"
      const imported: Customer[] = rows
        .map((row, idx) => {
          let companyName = pick(row, ["نام شرکت", "شرکت"])
          let firstName = pick(row, ["نام"])
          let lastName = pick(row, ["نام خانوادگی", "نام‌خانوادگی"])
          const code = pick(row, ["کد مشتری", "کد"])
          const fullName = pick(row, ["نام کامل", "نام و نام خانوادگی"])

          if (fullName && !companyName && !firstName && !lastName) {
            const isCompany = COMPANY_HINTS.some((h) => fullName.includes(h))
            const tokens = fullName.split(/\s+/)
            if (isCompany || tokens.length === 1) {
              if (isCompany) companyName = fullName
              else lastName = fullName
            } else {
              lastName = tokens[0]
              firstName = tokens.slice(1).join(" ")
            }
          }

          if (!code && !companyName && !firstName && !lastName) return null

          const phonesRaw = pick(row, ["تلفن", "شماره تماس", "موبایل"])
          const customerType: CustomerType = companyName ? "حقوقی" : "حقیقی"

          const customer: Customer = {
            id: Date.now() + idx,
            row: data.length + idx + 1,
            code,
            customerType,
            firstName,
            lastName,
            companyName,
            group: (pick(row, ["گروه", "گروه مشتری"]) as CustomerGroup) || "همکار",
            economicCode: pick(row, ["کد اقتصادی"]),
            nationalCode: customerType === "حقیقی" ? pick(row, ["کد ملی"]) : "",
            companyNationalId: customerType === "حقوقی" ? pick(row, ["شناسه ملی", "کد ملی"]) : "",
            phones: phonesRaw ? phonesRaw.split(/[,،/]/).map((p) => p.trim()).filter(Boolean) : [],
            socialLinks: [],
            tags: [],
            address1: pick(row, ["آدرس", "آدرس اصلی"]),
            address2: pick(row, ["آدرس دوم"]),
            postalCode: pick(row, ["کد پستی"]),
            birthDate: pick(row, ["تاریخ تولد"]),
            credit: Number(pick(row, ["اعتبار"])) || 0,
            lastPurchaseAmount: 0,
            notes: pick(row, ["یادداشت"]),
            createdAt: now,
            updatedAt: now,
          }
          return customer
        })
        .filter((c): c is Customer => c !== null)

      if (imported.length === 0) {
        alert("هیچ ردیف قابل تشخیصی در فایل پیدا نشد. لطفاً ستون‌های فایل را با نمونه چک کنید.")
      } else {
        setData((prev) => [...prev, ...imported])
        alert(`${toPersianDigits(imported.length)} مشتری با موفقیت اضافه شد`)
      }
    } catch (err) {
      alert("خطا در خواندن فایل اکسل. لطفاً از فرمت .xlsx یا .xls استفاده کنید.")
    } finally {
      setExcelImporting(false)
      if (excelInputRef.current) excelInputRef.current.value = ""
    }
  }

  const openAddModal = () => {
    setEditingId(null)
    setForm({ ...emptyForm, code: getNextCustomerCode(data), phones: [""], socialLinks: [""], tags: [], photoUrl: "" })
    setTagInput("")
    setPhotoPreview("")
    setNationalCodeError("")
    setPostalCodeError("")
    setEconomicCodeError("")
    setCompanyNationalIdError("")
    setShowFormModal(true)
  }

  const openEditModal = (customer: Customer) => {
    setEditingId(customer.id)
    setForm({
      code: customer.code,
      customerType: customer.customerType,
      firstName: customer.firstName,
      lastName: customer.lastName,
      companyName: customer.companyName,
      group: customer.group,
      economicCode: customer.economicCode,
      companyNationalId: customer.companyNationalId,
      nationalCode: customer.nationalCode,
      phones: customer.phones.length ? [...customer.phones] : [""],
      socialLinks: customer.socialLinks.length ? [...customer.socialLinks] : [""],
      tags: [...customer.tags],
      address1: customer.address1,
      address2: customer.address2,
      postalCode: customer.postalCode,
      birthDate: customer.birthDate,
      credit: customer.credit,
      lastPurchaseAmount: customer.lastPurchaseAmount,
      notes: customer.notes,
      photoUrl: customer.photoUrl || "",
    })
    setTagInput("")
    setPhotoPreview(customer.photoUrl || "")
    setNationalCodeError("")
    setPostalCodeError("")
    setEconomicCodeError("")
    setCompanyNationalIdError("")
    setShowFormModal(true)
  }

  const addPhoneField = () => setForm((prev) => ({ ...prev, phones: [...prev.phones, ""] }))
  const updatePhone = (index: number, value: string) => {
    setForm((prev) => {
      const phones = [...prev.phones]
      phones[index] = value
      return { ...prev, phones }
    })
  }
  const removePhone = (index: number) => {
    setForm((prev) => {
      const phones = prev.phones.filter((_, i) => i !== index)
      return { ...prev, phones: phones.length ? phones : [""] }
    })
  }

  const addSocialField = () => setForm((prev) => ({ ...prev, socialLinks: [...prev.socialLinks, ""] }))
  const updateSocial = (index: number, value: string) => {
    setForm((prev) => {
      const socialLinks = [...prev.socialLinks]
      socialLinks[index] = value
      return { ...prev, socialLinks }
    })
  }
  const removeSocial = (index: number) => {
    setForm((prev) => {
      const socialLinks = prev.socialLinks.filter((_, i) => i !== index)
      return { ...prev, socialLinks: socialLinks.length ? socialLinks : [""] }
    })
  }

  const toggleTag = (tag: string) => {
    setForm((prev) => ({
      ...prev,
      tags: prev.tags.includes(tag) ? prev.tags.filter((t) => t !== tag) : [...prev.tags, tag],
    }))
  }
  const addCustomTag = () => {
    const value = tagInput.trim()
    if (!value) return
    setForm((prev) => (prev.tags.includes(value) ? prev : { ...prev, tags: [...prev.tags, value] }))
    setTagInput("")
  }
  const removeTag = (tag: string) => setForm((prev) => ({ ...prev, tags: prev.tags.filter((t) => t !== tag) }))

  const saveCustomer = async () => {
    // کد مشتری اختیاری است: برای مشتری جدیدِ پیش‌فاکتور می‌توان بدون کد ثبت کرد و بعداً کد داد
    if (form.customerType === "حقوقی" && !form.companyName.trim()) {
      alert("نام شرکت برای مشتری حقوقی الزامی است")
      return
    }
    if (form.customerType === "حقیقی" && (!form.firstName.trim() || !form.lastName.trim())) {
      alert("نام و نام خانوادگی الزامی است")
      return
    }
    if (form.nationalCode && !isValidNationalCode(form.nationalCode)) {
      alert("کد ملی نامعتبر است")
      return
    }
    if (form.postalCode && !isValidPostalCode(form.postalCode)) {
      alert("کد پستی نامعتبر است")
      return
    }
    if (form.economicCode && !isValidEconomicCode(form.economicCode)) {
      alert("کد اقتصادی نامعتبر است")
      return
    }
    if (form.customerType === "حقوقی" && form.companyNationalId && !isValidCompanyNationalId(form.companyNationalId)) {
      alert("شناسه ملی نامعتبر است")
      return
    }

    const codeTrim = form.code.trim()
    if (codeTrim && data.some((c) => c.code === codeTrim && c.id !== editingId)) {
      alert("این کد مشتری قبلاً استفاده شده است")
      return
    }

    const now = "1405/05/22"
    const cleaned = {
      ...form,
      code: codeTrim,
      phones: form.phones.filter((p) => p.trim()),
      socialLinks: form.socialLinks.filter((s) => s.trim()),
    }

    setSaving(true)
    try {
      if (editingId) {
        const existing = data.find((c) => c.id === editingId)
        let dbId = existing?.dbId
        if (dbId) {
          // مشتری ثبت‌شده در دیتابیس: ویرایش روی سرور ذخیره می‌شود
          await saveToServer("PUT", dbId, buildPayload(cleaned))
        } else {
          // مشتری فایل seed: اولین ویرایش یک نسخهٔ دیتابیسی می‌سازد تا تغییرات (مثلاً شماره) ماندگار شود
          const saved = await saveToServer("POST", null, buildPayload(cleaned))
          dbId = saved.id
        }
        setData((prev) => prev.map((c) => (c.id === editingId ? { ...c, ...cleaned, dbId, updatedAt: now } : c)))
      } else {
        // مشتری جدید: اول روی سرور ذخیره می‌شود تا با رفرش یا رفتن به صفحه‌ی دیگر از بین نرود
        const saved = await saveToServer("POST", null, buildPayload(cleaned))
        const newCustomer: Customer = {
          id: Date.now(),
          dbId: saved.id,
          row: data.length + 1,
          ...cleaned,
          createdAt: now,
          updatedAt: now,
        }
        setData((prev) => [...prev, newCustomer])
      }
      setShowFormModal(false)
    } catch (e: any) {
      alert(e?.message || "خطا در ذخیره مشتری")
    } finally {
      setSaving(false)
    }
  }

  const deleteCustomer = async (id: number) => {
    if (!confirm("آیا از حذف این مشتری مطمئن هستید؟")) return
    const target = data.find((c) => c.id === id)
    if (target?.dbId) {
      try {
        await saveToServer("DELETE", target.dbId)
      } catch (e: any) {
        alert(e?.message || "خطا در حذف مشتری")
        return
      }
    }
    setData((prev) => prev.filter((c) => c.id !== id))
  }

  const callCustomer = async (customer: Customer) => {
    const phone = customer.phones.find((p) => p.trim())
    if (!phone) {
      alert("برای این مشتری شماره تماسی ثبت نشده است")
      return
    }
    setCallingId(customer.id)
    try {
      const result = await originateCall(phone)
      alert(
        `تماس با ${result.phone} در حال برقراری است.\nابتدا گوشی داخلی ${result.extension} شما زنگ می‌خورد؛ پس از پاسخ، تماس با مشتری وصل می‌شود.`
      )
    } catch (e: any) {
      alert(e?.message || "خطا در برقراری تماس")
    } finally {
      setCallingId(null)
    }
  }

  const openCreditModal = (customer: Customer) => {
    setCreditTarget(customer)
    setCreditAmount("")
    setShowCreditModal(true)
  }

  const applyCredit = async () => {
    if (!creditTarget) return
    const amount = parseInt(creditAmount.replace(/,/g, "")) || 0
    if (amount <= 0) {
      alert("مبلغ معتبر وارد کنید")
      return
    }
    if (creditTarget.dbId) {
      try {
        await saveToServer("PUT", creditTarget.dbId, buildPayload({ ...creditTarget, credit: creditTarget.credit + amount }))
      } catch (e: any) {
        alert(e?.message || "خطا در ذخیره اعتبار")
        return
      }
    }
    setData((prev) =>
      prev.map((c) =>
        c.id === creditTarget.id
          ? { ...c, credit: c.credit + amount, updatedAt: "1405/05/22" }
          : c
      )
    )
    setShowCreditModal(false)
  }

  const openBirthdayModal = (customer: Customer) => {
    setBirthdayTarget(customer)
    setShowBirthdayModal(true)
  }

  const applyBirthdayDiscount = () => {
    alert(`تخفیف تولد برای ${getDisplayName(birthdayTarget!)} اعمال شد`)
    setShowBirthdayModal(false)
  }

  return (
    <div
      className="min-h-screen p-4 bg-cover bg-center bg-fixed"
      style={{
        backgroundImage: "linear-gradient(180deg, rgba(5,13,21,0.9) 0%, rgba(7,18,32,0.82) 45%, rgba(3,7,12,0.94) 100%), url('/background.png')",
        fontFamily: "Vazirmatn, Tahoma, Arial, sans-serif",
      }}
      dir="rtl"
    >
      <link href="https://cdn.jsdelivr.net/npm/vazirmatn@33.003/Vazirmatn-font-face.css" rel="stylesheet" />
      <div className="pointer-events-none fixed inset-0 bg-black/5" />

      <div className="relative z-10 max-w-[1920px] mx-auto">
        {/* هدر */}
        <div className="mb-4 flex items-center justify-between rounded-2xl bg-teal-500/10 backdrop-blur-2xl px-5 py-4 shadow-lg border border-teal-500/20">
          <div className="w-48" />
          <div className="text-center flex-1">
            <h1 className="text-3xl font-bold text-blue-950">مدیریت مشتریان</h1>
            <p className="text-lg font-bold text-blue-900 mt-1">نرم‌افزار اخوان | شیشه و آینه</p>
          </div>
          <div className="flex gap-2">
            <Link
              href="/order/new"
              className="rounded-xl bg-teal-500 hover:bg-teal-600 px-5 py-2.5 text-base font-bold text-white shadow transition"
            >
              + ثبت سفارش جدید
            </Link>
            <Link
              href="/order"
              className="rounded-xl border border-teal-500/40 bg-white/40 hover:bg-white/60 px-5 py-2.5 text-base font-bold text-blue-900 transition"
            >
              پیش‌فاکتورها
            </Link>
          </div>
        </div>

        {/* فیلتر */}
        <div className="mb-4 rounded-2xl bg-teal-500/10 backdrop-blur-2xl p-4 shadow-lg border border-teal-500/20">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            <div className="md:col-span-4">
              <label className="mb-1 block text-sm font-bold text-blue-900">جستجوی کلی</label>
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="نام، شرکت، کد مشتری، کد ملی، تگ، سایت..."
                className="w-full rounded-xl border border-teal-500/30 bg-white/50 px-3 py-2.5 text-base font-medium text-blue-950 focus:border-teal-500 focus:outline-none"
              />
            </div>
            <div className="md:col-span-2">
              <label className="mb-1 block text-sm font-bold text-blue-900">گروه مشتری</label>
              <select
                value={groupFilter}
                onChange={(e) => setGroupFilter(e.target.value as any)}
                className="w-full rounded-xl border border-teal-500/30 bg-white/50 px-3 py-2.5 text-base font-medium text-blue-950 focus:border-teal-500 focus:outline-none"
              >
                <option value="all">همه گروه‌ها</option>
                <option value="نقدی">نقدی</option>
                <option value="همکار">همکار</option>
              </select>
            </div>
            <div className="md:col-span-2">
              <div className="rounded-xl bg-teal-500/20 border border-teal-500/30 px-3 py-2.5 text-center">
                <span className="text-sm text-blue-700">تعداد: </span>
                <span className="text-xl font-bold text-teal-700">{filtered.length}</span>
              </div>
            </div>
            <div className="md:col-span-2">
              <input
                ref={excelInputRef}
                type="file"
                accept=".xlsx,.xls"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  if (file) handleExcelImport(file)
                }}
              />
              <button
                onClick={() => excelInputRef.current?.click()}
                disabled={excelImporting}
                className="w-full rounded-xl border border-teal-500/40 bg-white/50 hover:bg-white/80 px-3 py-2.5 text-base font-bold text-blue-900 shadow transition disabled:opacity-50"
              >
                {excelImporting ? "در حال ورود..." : "ورود از اکسل"}
              </button>
            </div>
            <div className="md:col-span-2">
              <button
                onClick={openAddModal}
                className="w-full rounded-xl bg-teal-500 hover:bg-teal-600 px-3 py-2.5 text-base font-bold text-white shadow transition"
              >
                + مشتری جدید
              </button>
            </div>
          </div>
        </div>

        {/* جدول مشتریان */}
        <div className="rounded-2xl bg-teal-500/10 backdrop-blur-2xl p-3 shadow-lg border border-teal-500/20 overflow-x-auto">
          {seedLoading ? (
            <div className="text-center py-16 text-blue-700 font-bold">
              در حال بارگذاری اطلاعات مشتریان...
            </div>
          ) : (
            <>
              <table className="w-full text-sm text-blue-900">
                <thead>
                  <tr className="border-b border-teal-500/30 bg-teal-500/15 text-right">
                    <th className="p-3 font-bold whitespace-nowrap">ردیف</th>
                    <th className="p-3 font-bold whitespace-nowrap">کد</th>
                    <th className="p-3 font-bold whitespace-nowrap">نام / شرکت</th>
                    <th className="p-3 font-bold whitespace-nowrap">گروه</th>
                    <th className="p-3 font-bold whitespace-nowrap">کد ملی / شناسه</th>
                    <th className="p-3 font-bold whitespace-nowrap">تلفن</th>
                    <th className="p-3 font-bold whitespace-nowrap">آدرس</th>
                    <th className="p-3 font-bold whitespace-nowrap">تگ‌ها</th>
                    <th className="p-3 font-bold whitespace-nowrap">اعتبار</th>
                    <th className="p-3 font-bold whitespace-nowrap">عملیات</th>
                  </tr>
                </thead>
                <tbody>
                  {paginated.map((customer, index) => (
                    <tr key={customer.id} className="border-b border-teal-100 hover:bg-yellow-50/50 bg-white/40">
                      <td className="p-3 text-center font-bold">{(page - 1) * PAGE_SIZE + index + 1}</td>
                      <td className="p-3 font-mono text-xs">
                        {customer.code || <span className="text-amber-700 font-sans">بدون کد</span>}
                      </td>
                      <td className="p-3 font-bold">{getDisplayName(customer)}</td>
                      <td className="p-3">
                        <span className={`px-2 py-1 rounded-lg text-xs font-bold ${customer.group === "همکار" ? "bg-teal-100 text-teal-800" : "bg-amber-100 text-amber-800"}`}>
                          {customer.group}
                        </span>
                      </td>
                      <td className="p-3 text-xs">
                        {customer.customerType === "حقیقی" ? customer.nationalCode || "—" : customer.companyNationalId || "—"}
                      </td>
                      <td className="p-3 text-xs">{customer.phones[0] || "—"}</td>
                      <td className="p-3 text-xs max-w-[180px] truncate" title={customer.address1}>{customer.address1 || "—"}</td>
                      <td className="p-3">
                        <div className="flex flex-wrap gap-1">
                          {customer.tags.slice(0, 2).map((tag) => (
                            <span key={tag} className="bg-amber-100 text-amber-800 text-[10px] px-1.5 py-0.5 rounded font-bold">{tag}</span>
                          ))}
                          {customer.tags.length > 2 && <span className="text-xs text-gray-500">+{customer.tags.length - 2}</span>}
                        </div>
                      </td>
                      <td className="p-3 font-bold text-teal-700 text-xs">{formatPrice(customer.credit)}</td>
                      <td className="p-3">
                        <div className="flex flex-wrap gap-1">
                          <button
                            onClick={() => callCustomer(customer)}
                            disabled={callingId === customer.id || !customer.phones.some((p) => p.trim())}
                            className="rounded-lg bg-emerald-500/20 hover:bg-emerald-500/40 px-2 py-1 text-xs font-bold text-emerald-800 disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            {callingId === customer.id ? "در حال تماس..." : "تماس"}
                          </button>
                          <button
                            onClick={() => openEditModal(customer)}
                            className="rounded-lg bg-teal-500/20 hover:bg-teal-500/40 px-2 py-1 text-xs font-bold text-teal-800"
                          >
                            ویرایش
                          </button>
                          <button
                            onClick={() => openCreditModal(customer)}
                            className="rounded-lg bg-amber-500/20 hover:bg-amber-500/40 px-2 py-1 text-xs font-bold text-amber-800"
                          >
                            اعتبار
                          </button>
                          <button
                            onClick={() => deleteCustomer(customer.id)}
                            className="rounded-lg bg-red-500/15 hover:bg-red-500/30 px-2 py-1 text-xs font-bold text-red-700"
                          >
                            حذف
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {filtered.length === 0 && (
                <div className="text-center py-12 text-blue-700 font-bold">
                  هیچ مشتری‌ای پیدا نشد
                </div>
              )}

              {/* صفحه‌بندی */}
              {filtered.length > 0 && totalPages > 1 && (
                <div className="flex items-center justify-center gap-2 mt-4 pt-3 border-t border-teal-500/20">
                  <button
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    disabled={page === 1}
                    className="rounded-lg border border-teal-500/30 bg-white/50 px-3 py-1.5 text-sm font-bold text-blue-900 hover:bg-white/80 disabled:opacity-40 disabled:cursor-not-allowed transition"
                  >
                    قبلی
                  </button>
                  <span className="text-sm font-bold text-blue-900 px-2">
                    صفحه {toPersianDigits(page)} از {toPersianDigits(totalPages)}
                  </span>
                  <button
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    disabled={page === totalPages}
                    className="rounded-lg border border-teal-500/30 bg-white/50 px-3 py-1.5 text-sm font-bold text-blue-900 hover:bg-white/80 disabled:opacity-40 disabled:cursor-not-allowed transition"
                  >
                    بعدی
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* مودال فرم مشتری */}
      {showFormModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="w-full max-w-3xl rounded-2xl bg-white shadow-2xl my-8">
            <div className="sticky top-0 bg-teal-600 text-white px-5 py-4 rounded-t-2xl flex justify-between items-center">
              <h3 className="text-xl font-bold">{editingId ? "ویرایش مشتری" : "مشتری جدید"}</h3>
              <button onClick={() => setShowFormModal(false)} className="text-2xl leading-none">×</button>
            </div>

            <div className="p-5 space-y-4 max-h-[70vh] overflow-y-auto">
              {/* نوع مشتری */}
              <div className="flex gap-4">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    checked={form.customerType === "حقیقی"}
                    onChange={() => setForm({ ...form, customerType: "حقیقی" })}
                    className="accent-teal-600"
                  />
                  <span className="font-bold text-blue-900">حقیقی</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    checked={form.customerType === "حقوقی"}
                    onChange={() => setForm({ ...form, customerType: "حقوقی" })}
                    className="accent-teal-600"
                  />
                  <span className="font-bold text-blue-900">حقوقی</span>
                </label>
              </div>

              {/* عکس */}
              <div className="flex items-center gap-4">
                <div className="w-20 h-20 rounded-xl border border-teal-500/40 bg-teal-50 overflow-hidden flex items-center justify-center">
                  {photoPreview || form.photoUrl ? (
                    <img src={photoPreview || form.photoUrl} alt="عکس مشتری" className="w-full h-full object-cover" />
                  ) : (
                    <span className="text-xs text-blue-400">بدون عکس</span>
                  )}
                </div>
                <div className="flex flex-col gap-2">
                  <input
                    ref={photoInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0]
                      if (!file) return
                      const url = URL.createObjectURL(file)
                      setPhotoPreview(url)
                      setForm((prev) => ({ ...prev, photoUrl: url }))
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => photoInputRef.current?.click()}
                    className="rounded-xl bg-teal-500 hover:bg-teal-600 px-4 py-2 text-sm font-bold text-white transition"
                  >
                    انتخاب عکس
                  </button>
                  {(photoPreview || form.photoUrl) && (
                    <button
                      type="button"
                      onClick={() => {
                        setPhotoPreview("")
                        setForm((prev) => ({ ...prev, photoUrl: "" }))
                        if (photoInputRef.current) photoInputRef.current.value = ""
                      }}
                      className="rounded-xl border border-red-300 px-4 py-2 text-sm font-bold text-red-600 hover:bg-red-50 transition"
                    >
                      حذف عکس
                    </button>
                  )}
                </div>
              </div>

              {/* کد و نام */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <label className="text-sm font-bold text-blue-900">کد مشتری</label>
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, code: getNextCustomerCode(data) })}
                      className="text-xs font-bold text-teal-600"
                    >
                      کد خودکار
                    </button>
                  </div>
                  <input
                    type="text"
                    value={form.code}
                    onChange={(e) => setForm({ ...form, code: e.target.value })}
                    className="w-full rounded-xl border border-teal-500/40 px-3 py-2.5 text-base font-medium focus:border-teal-500 focus:outline-none"
                    placeholder="خالی = بدون کد"
                  />
                  {!form.code.trim() && (
                    <p className="mt-1 text-xs text-amber-700">بدون کد ثبت می‌شود؛ بعداً از ویرایش می‌توانید کد بدهید.</p>
                  )}
                </div>

                {form.customerType === "حقیقی" ? (
                  <>
                    <div>
                      <label className="mb-1 block text-sm font-bold text-blue-900">نام *</label>
                      <input
                        type="text"
                        value={form.firstName}
                        onChange={(e) => setForm({ ...form, firstName: e.target.value })}
                        className="w-full rounded-xl border border-teal-500/40 px-3 py-2.5 text-base font-medium focus:border-teal-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-sm font-bold text-blue-900">نام خانوادگی *</label>
                      <input
                        type="text"
                        value={form.lastName}
                        onChange={(e) => setForm({ ...form, lastName: e.target.value })}
                        className="w-full rounded-xl border border-teal-500/40 px-3 py-2.5 text-base font-medium focus:border-teal-500 focus:outline-none"
                      />
                    </div>
                  </>
                ) : (
                  <div className="md:col-span-2">
                    <label className="mb-1 block text-sm font-bold text-blue-900">نام شرکت *</label>
                    <input
                      type="text"
                      value={form.companyName}
                      onChange={(e) => setForm({ ...form, companyName: e.target.value })}
                      className="w-full rounded-xl border border-teal-500/40 px-3 py-2.5 text-base font-medium focus:border-teal-500 focus:outline-none"
                    />
                  </div>
                )}
              </div>

              {/* گروه و کد ملی */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-sm font-bold text-blue-900">گروه مشتری</label>
                  <select
                    value={form.group}
                    onChange={(e) => setForm({ ...form, group: e.target.value as CustomerGroup })}
                    className="w-full rounded-xl border border-teal-500/40 px-3 py-2.5 text-base font-medium focus:border-teal-500 focus:outline-none"
                  >
                    <option value="همکار">همکار</option>
                    <option value="نقدی">نقدی</option>
                  </select>
                </div>
                {form.customerType === "حقیقی" ? (
                  <div>
                    <label className="mb-1 block text-sm font-bold text-blue-900">کد ملی</label>
                    <input
                      type="text"
                      value={form.nationalCode}
                      onChange={(e) => handleNationalCodeChange(e.target.value)}
                      className={`w-full rounded-xl border px-3 py-2.5 text-base font-medium focus:outline-none ${
                        nationalCodeError ? "border-red-400" : "border-teal-500/40"
                      }`}
                      maxLength={10}
                    />
                    {nationalCodeError && <p className="mt-1 text-xs text-red-600">{nationalCodeError}</p>}
                  </div>
                ) : (
                  <div>
                    <label className="mb-1 block text-sm font-bold text-blue-900">شناسه ملی</label>
                    <input
                      type="text"
                      value={form.companyNationalId}
                      onChange={(e) => handleCompanyNationalIdChange(e.target.value)}
                      className={`w-full rounded-xl border px-3 py-2.5 text-base font-medium focus:outline-none ${
                        companyNationalIdError ? "border-red-400" : "border-teal-500/40"
                      }`}
                      maxLength={11}
                    />
                    {companyNationalIdError && <p className="mt-1 text-xs text-red-600">{companyNationalIdError}</p>}
                  </div>
                )}
              </div>

              {/* کد اقتصادی */}
              <div>
                <label className="mb-1 block text-sm font-bold text-blue-900">کد اقتصادی</label>
                <input
                  type="text"
                  value={form.economicCode}
                  onChange={(e) => handleEconomicCodeChange(e.target.value)}
                  className={`w-full rounded-xl border px-3 py-2.5 text-base font-medium focus:outline-none ${
                    economicCodeError ? "border-red-400" : "border-teal-500/40"
                  }`}
                />
                {economicCodeError && <p className="mt-1 text-xs text-red-600">{economicCodeError}</p>}
              </div>

              {/* تلفن‌ها */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-sm font-bold text-blue-900">شماره تماس‌ها</label>
                  <button type="button" onClick={addPhoneField} className="text-sm font-bold text-teal-600">
                    + افزودن شماره
                  </button>
                </div>
                <div className="space-y-2">
                  {form.phones.map((phone, idx) => (
                    <div key={idx} className="flex gap-2">
                      <input
                        type="text"
                        value={phone}
                        onChange={(e) => updatePhone(idx, e.target.value)}
                        className="flex-1 rounded-xl border border-teal-500/40 px-3 py-2.5 text-base font-medium focus:border-teal-500 focus:outline-none"
                        placeholder="۰۹۱۲..."
                      />
                      {form.phones.length > 1 && (
                        <button type="button" onClick={() => removePhone(idx)} className="rounded-xl bg-red-50 text-red-600 px-3 text-sm font-bold">
                          حذف
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* شبکه‌های اجتماعی */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-sm font-bold text-blue-900">وبسایت / شبکه‌های اجتماعی</label>
                  <button type="button" onClick={addSocialField} className="text-sm font-bold text-teal-600">
                    + افزودن لینک
                  </button>
                </div>
                <div className="space-y-2">
                  {form.socialLinks.map((link, idx) => (
                    <div key={idx} className="flex gap-2">
                      <input
                        type="text"
                        value={link}
                        onChange={(e) => updateSocial(idx, e.target.value)}
                        className="flex-1 rounded-xl border border-teal-500/40 px-3 py-2.5 text-base font-medium focus:border-teal-500 focus:outline-none"
                        placeholder="instagram.com/..."
                      />
                      {form.socialLinks.length > 1 && (
                        <button type="button" onClick={() => removeSocial(idx)} className="rounded-xl bg-red-50 text-red-600 px-3 text-sm font-bold">
                          حذف
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* آدرس‌ها */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-sm font-bold text-blue-900">آدرس اصلی</label>
                  <textarea
                    value={form.address1}
                    onChange={(e) => setForm({ ...form, address1: e.target.value })}
                    rows={2}
                    className="w-full rounded-xl border border-teal-500/40 px-3 py-2.5 text-base font-medium focus:border-teal-500 focus:outline-none resize-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-sm font-bold text-blue-900">آدرس دوم</label>
                  <textarea
                    value={form.address2}
                    onChange={(e) => setForm({ ...form, address2: e.target.value })}
                    rows={2}
                    className="w-full rounded-xl border border-teal-500/40 px-3 py-2.5 text-base font-medium focus:border-teal-500 focus:outline-none resize-none"
                  />
                </div>
              </div>

              {/* کد پستی و تاریخ تولد */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-sm font-bold text-blue-900">کد پستی</label>
                  <input
                    type="text"
                    value={form.postalCode}
                    onChange={(e) => handlePostalCodeChange(e.target.value)}
                    className={`w-full rounded-xl border px-3 py-2.5 text-base font-medium focus:outline-none ${
                      postalCodeError ? "border-red-400" : "border-teal-500/40"
                    }`}
                    maxLength={10}
                  />
                  {postalCodeError && <p className="mt-1 text-xs text-red-600">{postalCodeError}</p>}
                </div>
                <div className="relative">
                  <label className="mb-1 block text-sm font-bold text-blue-900">تاریخ تولد</label>
                  <button
                    type="button"
                    onClick={openBirthdayCalendar}
                    className="w-full rounded-xl border border-teal-500/40 px-3 py-2.5 text-base font-medium text-right bg-white hover:bg-teal-50/50 transition"
                  >
                    {form.birthDate ? toPersianDigits(form.birthDate) : <span className="text-gray-400">انتخاب تاریخ تولد</span>}
                  </button>

                  {showBirthdayCalendar && (
                    <div className="absolute z-20 mt-1 w-72 rounded-xl border border-teal-500/30 bg-white shadow-2xl p-3">
                      <div className="flex items-center justify-between mb-2">
                        <button type="button" onClick={goToNextMonth} className="rounded-lg px-2 py-1 text-sm font-bold text-teal-700 hover:bg-teal-50">›</button>
                        <div className="flex items-center gap-1 text-sm font-bold text-blue-950">
                          <span>{JALALI_MONTHS[calendarMonth - 1]}</span>
                          <input
                            type="number"
                            value={calendarYear}
                            onChange={(e) => setCalendarYear(Number(e.target.value) || calendarYear)}
                            className="w-16 rounded-lg border border-teal-500/30 px-1 py-0.5 text-center text-sm"
                          />
                        </div>
                        <button type="button" onClick={goToPrevMonth} className="rounded-lg px-2 py-1 text-sm font-bold text-teal-700 hover:bg-teal-50">‹</button>
                      </div>
                      <div className="grid grid-cols-7 gap-1">
                        {Array.from({ length: daysInJalaliMonth(calendarYear, calendarMonth) }, (_, i) => i + 1).map((day) => {
                          const parsed = parseJalaliDate(form.birthDate)
                          const isSelected = parsed && parsed.year === calendarYear && parsed.month === calendarMonth && parsed.day === day
                          return (
                            <button
                              key={day}
                              type="button"
                              onClick={() => selectBirthdayDay(day)}
                              className={`rounded-lg py-1.5 text-xs font-bold transition ${
                                isSelected ? "bg-teal-500 text-white" : "text-blue-900 hover:bg-teal-100"
                              }`}
                            >
                              {toPersianDigits(day)}
                            </button>
                          )
                        })}
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowBirthdayCalendar(false)}
                        className="mt-2 w-full rounded-lg border border-gray-200 py-1.5 text-xs font-bold text-blue-900 hover:bg-gray-50"
                      >
                        بستن
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* تگ‌ها */}
              <div>
                <label className="mb-1 block text-sm font-bold text-blue-900">خصوصیات مشتری</label>
                <div className="flex flex-wrap gap-2 mb-2">
                  {PREDEFINED_TAGS.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => toggleTag(tag)}
                      className={`rounded-lg px-3 py-1.5 text-sm font-bold border transition ${
                        form.tags.includes(tag)
                          ? "bg-amber-500 text-white border-amber-500"
                          : "bg-white text-blue-900 border-teal-500/30 hover:bg-amber-50"
                      }`}
                    >
                      {tag}
                    </button>
                  ))}
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={tagInput}
                    onChange={(e) => setTagInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault()
                        addCustomTag()
                      }
                    }}
                    className="flex-1 rounded-xl border border-teal-500/40 px-3 py-2.5 text-base font-medium focus:border-teal-500 focus:outline-none"
                    placeholder="خصوصیت دلخواه + Enter"
                  />
                  <button type="button" onClick={addCustomTag} className="rounded-xl bg-teal-500 hover:bg-teal-600 px-4 text-sm font-bold text-white">
                    افزودن
                  </button>
                </div>
                {form.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {form.tags.map((tag) => (
                      <span key={tag} className="flex items-center gap-1 rounded-lg bg-amber-100 px-2 py-1 text-sm font-bold text-amber-800">
                        {tag}
                        <button type="button" onClick={() => removeTag(tag)} className="text-amber-700 hover:text-amber-900">×</button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* اعتبار و یادداشت */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-sm font-bold text-blue-900">اعتبار اولیه (ریال)</label>
                  <input
                    type="number"
                    value={form.credit}
                    onChange={(e) => setForm({ ...form, credit: Number(e.target.value) || 0 })}
                    className="w-full rounded-xl border border-teal-500/40 px-3 py-2.5 text-base font-medium focus:border-teal-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-sm font-bold text-blue-900">یادداشت</label>
                  <input
                    type="text"
                    value={form.notes}
                    onChange={(e) => setForm({ ...form, notes: e.target.value })}
                    className="w-full rounded-xl border border-teal-500/40 px-3 py-2.5 text-base font-medium focus:border-teal-500 focus:outline-none"
                  />
                </div>
              </div>
            </div>

            <div className="sticky bottom-0 bg-gray-50 px-5 py-3 rounded-b-2xl flex justify-end gap-2 border-t">
              <button
                onClick={() => setShowFormModal(false)}
                className="rounded-xl border border-gray-300 px-5 py-2.5 text-base font-bold text-blue-900 hover:bg-gray-100 transition"
              >
                انصراف
              </button>
              <button
                onClick={saveCustomer}
                disabled={saving}
                className="rounded-xl bg-teal-500 hover:bg-teal-600 px-5 py-2.5 text-base font-bold text-white shadow transition disabled:opacity-50"
              >
                {saving ? "در حال ذخیره..." : "ذخیره مشتری"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* مودال افزایش اعتبار */}
      {showCreditModal && creditTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-white shadow-2xl p-5">
            <h3 className="text-xl font-bold text-blue-950 mb-2">افزایش اعتبار</h3>
            <p className="text-base text-blue-800 mb-1">
              مشتری: <strong>{getDisplayName(creditTarget)}</strong>
            </p>
            <p className="text-sm text-gray-600 mb-4">
              اعتبار فعلی: <strong className="text-teal-700">{formatPrice(creditTarget.credit)} ریال</strong>
            </p>
            <label className="mb-1 block text-sm font-bold text-blue-900">مبلغ افزایش (ریال)</label>
            <input
              type="text"
              value={creditAmount}
              onChange={(e) =>
                setCreditAmount(
                  e.target.value.replace(/[^\d]/g, "").replace(/\B(?=(\d{3})+(?!\d))/g, ",")
                )
              }
              className="w-full rounded-xl border border-teal-500/40 px-3 py-2.5 text-lg font-bold focus:border-teal-500 focus:outline-none mb-5"
              placeholder="مثلاً ۵,۰۰۰,۰۰۰"
            />
            <div className="flex gap-2 justify-end">
              <button
                onClick={() => setShowCreditModal(false)}
                className="rounded-xl border border-gray-300 px-4 py-2.5 text-base font-bold text-blue-900 hover:bg-gray-100"
              >
                انصراف
              </button>
              <button
                onClick={applyCredit}
                className="rounded-xl bg-teal-500 hover:bg-teal-600 px-4 py-2.5 text-base font-bold text-white"
              >
                اعمال اعتبار
              </button>
            </div>
          </div>
        </div>
      )}

      {/* مودال تخفیف تولد */}
      {showBirthdayModal && birthdayTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-white shadow-2xl p-5">
            <h3 className="text-xl font-bold text-blue-950 mb-2">تخفیف تولد</h3>
            <p className="text-base text-blue-800 mb-1">
              مشتری: <strong>{getDisplayName(birthdayTarget)}</strong>
            </p>
            <p className="text-sm text-gray-600 mb-4">
              تاریخ تولد: <strong>{birthdayTarget.birthDate}</strong>
            </p>
            <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 mb-5 text-sm text-amber-900">
              این قابلیت در صفحه ثبت سفارش فعال می‌شود.
            </div>
            <div className="flex gap-2 justify-end">
              <button
                onClick={() => setShowBirthdayModal(false)}
                className="rounded-xl border border-gray-300 px-4 py-2.5 text-base font-bold text-blue-900 hover:bg-gray-100"
              >
                بستن
              </button>
              <button
                onClick={applyBirthdayDiscount}
                className="rounded-xl bg-amber-500 hover:bg-amber-600 px-4 py-2.5 text-base font-bold text-white"
              >
                متوجه شدم
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// ==================== صفحه اصلی با Suspense ====================
export default function CustomersPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-gray-50">
          <div className="text-center">
            <div className="text-xl font-bold text-blue-900 mb-2">در حال بارگذاری...</div>
            <div className="text-sm text-gray-500">لطفاً صبر کنید</div>
          </div>
        </div>
      }
    >
      <CustomersContent />
    </Suspense>
  )
}
