"use client"
// REV-2026-10-11-B order/new: embedded preview

import { useRouter, useSearchParams } from "next/navigation"
import { useState, useMemo, useRef, useEffect, Fragment } from "react"
import DatePicker, { DateObject } from "react-multi-date-picker"
import persian from "react-date-object/calendars/persian"
import persian_fa from "react-date-object/locales/persian_fa"
import customersSeedRaw from "../../customers/customers-seed.json"
import productsSeedRaw from "../../products/products-seed.json"
import servicesSeedRaw from "../../services/services-seed.json"
import descriptionsSeedRaw from "../../descriptions/descriptions-seed.json"
import { GLASS_PRICE_LIST_A, GLASS_PRICE_LIST_B, SERVICE_PRICE_LIST_A, SERVICE_PRICE_LIST_B } from "./priceLists"

type ServiceItem = {
  id: number
  title: string
  unit: string
  count: string
  unitQuantity: string
  unitPrice: string
  totalPrice: string
  lengthCount?: string
  widthCount?: string
  note?: string // توضیح تکمیلی خدمت (مثلاً «با آرم استاندارد» برای اجرت سکوریت) — در پیش‌فاکتور نمایش داده می‌شود
}

type OrderItem = {
  id: number
  productName: string
  productCode: string
  installCode: string
  unit: string
  length: string
  width: string
  quantity: string
  meterage: string
  perimeter: string
  unitPrice: string
  totalPrice: string
  description: string
  services: ServiceItem[]
  flagged?: boolean // «استپ»: علامت‌گذاری دستی برای اقلامی که ممکن است ابعادشان بعداً تغییر کند
}

type MapImage = {
  id: number
  name: string
  url: string
  type: "image" | "pdf"
  // چرخش نمایش تصویر (درجه، مضرب ۹۰) — همراه mapImages ذخیره می‌شود
  rotation?: number
}

const serviceUnits = ["مترمربع", "مترطول", "عددی", "درصد", "محیط", "ابعاد دایره", "چند طول چند عرض"]
const discountOptions = [3, 5, 7, 10, 12, 15]

// گزینه‌های پاپ‌آپ «اجرت سکوریت» (توضیح تکمیلی که روی پیش‌فاکتور هم می‌آید)
const LOGO_OPTIONS = ["با آرم استاندارد", "بدون آرم استاندارد"]

// ارتفاع فضای رزروشده برای فوتر تصویری پیش‌فاکتور هنگام چاپ (اطلاعات تماس پایین سربرگ).
const INVOICE_FOOTER_H = 210
// فضای رزروشده‌ی بالای هر صفحه‌ی چاپی برای محتوا (کمتر از ارتفاع تصویر هدر): در پیش‌نمایش، عنوان از حدود
// ۱۲۰ پیکسلی بالای صفحه شروع می‌شود، پس در چاپ هم نباید ۲۳۰ پیکسل کامل رزرو شود؛ وگرنه ظرفیت هر صفحه
// کم می‌شود و پیش‌فاکتورِ یک‌صفحه‌ای دو صفحه چاپ می‌شود. اگر محتوا زیر تصویر هدر رفت، این عدد را زیاد کنید.
const INVOICE_PRINT_HEADER_SPACE = 130
// حالت‌های چاپ پیش‌فاکتور (از داخل پنجره‌ی پیش‌فاکتور قابل انتخاب است و در مرورگر یادآوری می‌شود):
//  - a4     : A4 بدون حاشیه (تصویر هدر/فوتر تا لبه‌ی کاغذ) — مناسب چاپ به PDF و پرینترهای بدون حاشیه
//  - a4safe : A4 با حاشیه‌ی امن — برای پرینترهایی که ۳ تا ۶ میلی‌متر لبه‌ی کاغذ را چاپ نمی‌کنند (بیشتر لیزری‌ها و Canon)
//  - a5     : همان طرح A4 که کوچک می‌شود تا روی A5 قرار بگیرد — مناسب پیش‌فاکتورهای کم‌قلم
type PrintMode = "a4" | "a4safe" | "a5"
const PRINT_SAFE_MARGIN_MM = 6
const PRINT_MODE_KEY = "invoicePrintMode"

// حساب‌های واریزی که پایین پیش‌فاکتور چاپ می‌شوند (از /api/finance/bank-accounts)
type DepositAccount = {
  id: string
  name: string
  bankName?: string | null
  ownerName?: string | null
  cardNumber?: string | null
  accountNumber?: string | null
  iban?: string | null
}
const formatCardDigits = (value?: string | null) =>
  String(value || "").replace(/\D/g, "").replace(/(.{4})/g, "$1 ").trim()
// تصویر هدر/فوتر پیش‌فاکتور (به‌صورت <img> گذاشته می‌شود تا حتی وقتی در پنجره‌ی چاپ «Background graphics» خاموش است چاپ شود)
const INVOICE_BG_URL = "/publicletterhead-bg.png.jpeg"

// لیست اولیه‌ی توضیحات (از فایل seed — همان لیست نرم‌افزار قبلی). توضیحات جدیدی که
// کارشناس‌ها اضافه می‌کنند روی سرور ذخیره می‌شود (/api/descriptions) و با این لیست ادغام می‌شود.
const seedDescriptions: string[] = descriptionsSeedRaw as string[]

const formatWithCommas = (value: string) => {
  const raw = value.replace(/[^\d]/g, "")
  if (!raw) return ""
  return raw.replace(/\B(?=(\d{3})+(?!\d))/g, ",")
}

const parsePrice = (value: string) => parseFloat(value.replace(/,/g, "")) || 0

// عدد را تا پنج رقم اعشار «بدون گرد کردن» (برش) به رشته تبدیل می‌کند
// (اگر خواستید گرد شود، Math.floor را به Math.round تغییر دهید)
// توجه: نام تابع (fmt3) برای سازگاری با بقیه‌ی کد همان‌طور باقی مانده،
// ولی خروجی آن اکنون ۵ رقم اعشار است.
const fmt3 = (n: number) => {
  if (!isFinite(n) || n === 0) return "0.00000"
  const sign = n < 0 ? -1 : 1
  const t = Math.floor(Math.abs(n) * 100000 + 1e-6) / 100000
  return (sign * t).toFixed(5)
}

// با اسکرول ماوس روی فیلد عددیِ فوکوس‌شده، مقدار عوض نشود (جلوگیری از تغییر
// تصادفی اعداد وقتی کاربر بدون قصد روی فیلد اسکرول می‌کند)
const blockWheelChange = (e: React.WheelEvent<HTMLInputElement>) => e.currentTarget.blur()

// طول همیشه مقدار بزرگ‌تر و عرض مقدار کوچک‌تر است؛ اگر عرض بیشتر از طول وارد شد جابه‌جا می‌شوند.
// فقط وقتی هر دو پر و عددی باشند عمل می‌کند (برای واحد «عددی» که ابعاد خالی است کاری نمی‌کند).
const normalizeDims = (length: string, width: string) => {
  const l = parseFloat(length)
  const w = parseFloat(width)
  if (length.trim() !== "" && width.trim() !== "" && !isNaN(l) && !isNaN(w) && w > l) {
    return { length: width, width: length }
  }
  return { length, width }
}

// واحدهایی که «تعداد واحد»شان در مودال خدمات خودکار محاسبه می‌شود
const autoUnits = ["مترمربع", "محیط", "چند طول چند عرض", "ابعاد دایره"]

// تعداد واحد نهایی خدمت؛ برای «عددی» اگر خالی باشد ۱ حساب می‌شود
const resolveUnitQty = (unit: string, calculated: string, manual: string) => {
  if (autoUnits.includes(unit)) return parseFloat(calculated) || 0
  if (unit === "عددی" && manual.trim() === "") return 1
  return parseFloat(manual) || 0
}

// محاسبه‌ی تعداد واحد یک خدمت برای یک قلم مشخص (برای کپی خدمات به قطعات دیگر)
// نکته: «تعداد واحد» همیشه برای «یک قطعه» حساب می‌شود؛ ضرب در تعداد قطعات
// از طریق فیلد «تعداد» خدمت انجام می‌شود (تعداد × تعداد واحد × قیمت واحد)
const calcServiceUnitQty = (item: OrderItem, s: ServiceItem): string => {
  const l = parseFloat(item.length) || 0
  const w = parseFloat(item.width) || 0
  const doro = isDoroService(s.title)
  if (s.unit === "مترمربع") return fmt3((l * w) / 10000)
  if (s.unit === "محیط") return fmt3(((2 * (l + w)) / 100) * (doro ? 2 : 1))
  if (s.unit === "چند طول چند عرض") {
    // فقط داده‌های قدیمی که این فیلد را ندارند پیش‌فرض ۱ هستند؛ مقدار خالی یا صفر یعنی «بدون طول/عرض»
    const lc = s.lengthCount === undefined ? 1 : parseFloat(s.lengthCount) || 0
    const wc = s.widthCount === undefined ? 1 : parseFloat(s.widthCount) || 0
    return fmt3(lc * (l / 100) + wc * (w / 100))
  }
  if (s.unit === "عددی" && !String(s.unitQuantity || "").trim()) return "1"
  // ابعاد دایره، مترطول، درصد و عددی: مقدار خود خدمت حفظ می‌شود
  return s.unitQuantity
}

const inputClass = "w-full rounded-xl border border-teal-500/30 bg-white/40 px-3 py-2 text-sm font-semibold text-blue-950 focus:border-teal-500 focus:ring-2 focus:ring-teal-300 focus:outline-none hover:bg-yellow-100 transition-colors duration-150"
const labelClass = "mb-1 block text-sm font-bold text-blue-900"
const selectClass = inputClass
// کلاس مخصوص فیلدهای قیمت (واحد/کل)، با فونت بزرگ‌تر و یکسان تا عدد کامل دیده شود و جا نیفتد
const priceInputClass = "w-full rounded-xl border border-teal-500/30 bg-white/40 px-3 py-2.5 text-lg font-bold text-blue-950 focus:border-teal-500 focus:ring-2 focus:ring-teal-300 focus:outline-none hover:bg-yellow-100 transition-colors duration-150"
// همان اندازه‌ی priceInputClass ولی برای فیلد فقط‌خواندنیِ «قیمت کل» (هم‌اندازه با قیمت واحد)
const priceReadOnlyClass = "w-full rounded-xl border border-teal-200 bg-teal-50 px-3 py-2.5 text-lg font-bold text-teal-800"
// کلاس اختصاصی اینپوت تاریخ‌ها: چون کتابخانه تاریخ‌شمار استایل پیش‌فرض خودش را روی اینپوت اعمال می‌کند،
// همان اندازه‌ی سایر فیلدها (ارتفاع، پدینگ، فونت) را با !important روی آن اعمال می‌کنیم تا هم‌اندازه شوند
const dateInputClass = `${inputClass} !h-[42px] !min-h-[42px] !box-border !py-2 !px-3 !text-sm !leading-normal`
// نسخه‌ی فشرده (کم‌ارتفاع) برای دو کادر بالای صفحه تا موقع ثبت اقلام زیاد، لازم نباشد مدام اسکرول شود
const inputCompactClass = inputClass.replace("py-2", "py-1.5")
const labelCompactClass = "mb-0.5 block text-sm font-bold text-blue-900"
const dateInputCompactClass = `${inputCompactClass} !h-[36px] !min-h-[36px] !box-border !py-1.5 !px-3 !text-sm !leading-normal`
// کادر/ستونی که با کشیدن گوشه، عرضش به‌صورت دستی قابل تغییر است
const resizableBoxClass = "resize-x overflow-auto"
// همان کادر قابل‌تغییرِ عرض، ولی مخصوص تیتر ستون‌های جدول که باید وسط‌چین باشند
const resizableHeaderClass = "resize-x overflow-auto text-center"

// حروف عربی (ي، ك، ة) را به معادل فارسی تبدیل می‌کند، ارقام فارسی/عربی را
// به لاتین تبدیل می‌کند، حروف نامرئی RTL را حذف و به حروف کوچک تبدیل می‌کند.
// چون داده‌ی اکسل با حروف عربی نوشته شده ولی کیبورد فارسی حروف فارسی تولید
// می‌کند، بدون این تبدیل جستجوهایی مثل "شیشه" هیچ نتیجه‌ای برنمی‌گرداند.
const normalizeText = (value: string) => {
  if (!value) return ""
  return value
    .replace(/[\u200c\u200f\u200e]/g, "") // نیم‌فاصله و کاراکترهای جهت‌ساز نامرئی
    .replace(/ي/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ی")
    .replace(/[أإٱ]/g, "ا")
    .replace(/ۀ/g, "ه")
    .replace(/\u0640/g, "") // کشیده
    .replace(/[٠١٢٣٤٥٦٧٨٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))) // ارقام عربی
    .replace(/[۰۱۲۳۴۵۶۷۸۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))) // ارقام فارسی
    .toLowerCase()
    .trim()
}

// آیا این خدمت «اجرت سکوریت» است؟ (برای باز شدن پاپ‌آپ انتخاب آرم استاندارد)
// اگر نام خدمت در فایل seed شما متفاوت است، همین شرط را با نام/کد دقیق عوض کنید.
const isSecurityWage = (title: string) => normalizeText(title).includes("اجرت سکوریت")

// آیا این خدمت «بسته‌بندی» است؟ (برای باز شدن پاپ‌آپ انتخاب محل نصب)
const isPackagingService = (title: string) => {
  const n = normalizeText(title)
  return n.includes("بسته") || n.includes("پکیج") || n.includes("پکيج") || n.includes("pack")
}

// آیا این خدمت «اجرت نصب» است؟ (برای باز شدن پاپ‌آپ انتخاب محل نصب)
const isInstallWageService = (title: string) => {
  const n = normalizeText(title)
  return n.includes("اجرت") && n.includes("نصب")
}

// آیا این خدمت نیاز به انتخاب محل نصب (داخل/بیرون کارگاه) دارد؟
const needsInstallLocation = (title: string) =>
  isPackagingService(title) || isInstallWageService(title)

const INSTALL_LOCATION_OPTIONS = ["نصب داخل کارگاه", "نصب بیرون کارگاه"]

// کلمات بی‌اثر در جستجوی خدمات؛ با حذف آن‌ها جستجوی «چند طول و چند عرض» هم
// خدمات طول/عرض را پیدا می‌کند (چون در نام خدمت «چند» و «و» وجود ندارد)
const SERVICE_SEARCH_STOPWORDS = new Set(["و", "با", "چند", "از", "به", "در", "های", "ها"])

// تبدیل عددِ فارسی/واژه‌ای به رقم — برای تشخیص خودکار «دو طول و یک عرض» از نام خدمت
const PERSIAN_NUMBER_WORDS: Record<string, number> = {
  یک: 1, دو: 2, سه: 3, چهار: 4, پنج: 5, شش: 6, هفت: 7, هشت: 8, نه: 9, ده: 10,
}
const parseCountToken = (token: string) => {
  const t = normalizeText(token)
  if (!t) return null
  if (/^\d+$/.test(t)) return parseInt(t, 10)
  return PERSIAN_NUMBER_WORDS[t] ?? null
}

// خدمات «تراش دورو/دو رو» دو برابر محیط (دو سمت) حساب می‌شوند
const isDoroService = (name: string) => {
  const n = normalizeText(name || "")
  return n.includes("دورو") || n.includes("دو رو")
}

// از نام خدمت، تعداد طول/عرض را درمی‌آورد. مثال:
//   «دو طول +یک عرض cnc» → { length: 2, width: 1 }
//   «یک طول و دو عرض»     → { length: 1, width: 2 }
//   «دو طول تراش»         → { length: 2, width: 0 }
// اگر نام هیچ اشاره‌ای به طول/عرض نداشته باشد null برمی‌گرداند.
const parseServiceDimensions = (name: string) => {
  const n = normalizeText(name)
  const countPattern = "(یک|دو|سه|چهار|پنج|شش|هفت|هشت|نه|ده|\\d+)"
  const lengthMatch = new RegExp(`${countPattern}\\s*طول`).exec(n)
  const widthMatch = new RegExp(`${countPattern}\\s*عرض`).exec(n)
  if (!lengthMatch && !widthMatch) return null
  const length = lengthMatch ? parseCountToken(lengthMatch[1]) : 0
  const width = widthMatch ? parseCountToken(widthMatch[1]) : 0
  if (length == null && width == null) return null
  return { length: length ?? 0, width: width ?? 0 }
}

// عدد را به حروف فارسی تبدیل می‌کند (برای نمایش «مبلغ به حروف» در پیش‌فاکتور)
const persianOnes = ["", "یک", "دو", "سه", "چهار", "پنج", "شش", "هفت", "هشت", "نه"]
const persianTens = ["", "ده", "بیست", "سی", "چهل", "پنجاه", "شصت", "هفتاد", "هشتاد", "نود"]
const persianTeens = ["ده", "یازده", "دوازده", "سیزده", "چهارده", "پانزده", "شانزده", "هفده", "هجده", "نوزده"]
const persianHundreds = ["", "صد", "دویست", "سیصد", "چهارصد", "پانصد", "ششصد", "هفتصد", "هشتصد", "نهصد"]
const persianScale = ["", "هزار", "میلیون", "میلیارد", "بیلیون", "تریلیون"]

const threeDigitToPersianWords = (num: number): string => {
  const parts: string[] = []
  const h = Math.floor(num / 100)
  const rem = num % 100
  if (h) parts.push(persianHundreds[h])
  if (rem >= 10 && rem < 20) {
    parts.push(persianTeens[rem - 10])
  } else {
    const t = Math.floor(rem / 10)
    const o = rem % 10
    if (t) parts.push(persianTens[t])
    if (o) parts.push(persianOnes[o])
  }
  return parts.join(" و ")
}

const numberToPersianWords = (input: number): string => {
  let num = Math.round(Math.abs(input || 0))
  if (num === 0) return "صفر"
  const groups: number[] = []
  while (num > 0) {
    groups.push(num % 1000)
    num = Math.floor(num / 1000)
  }
  const words: string[] = []
  for (let i = groups.length - 1; i >= 0; i--) {
    if (groups[i] === 0) continue
    const groupWords = threeDigitToPersianWords(groups[i])
    words.push(i > 0 ? `${groupWords} ${persianScale[i]}` : groupWords)
  }
  return words.join(" و ")
}

// ===== کمک‌توابع پیش‌نویس خودکار سفارش =====
// کلید ذخیره‌سازی پیش‌نویسِ سفارشِ در حال تکمیل در localStorage؛ با این کار اگر
// کارشناسی به‌اشتباه تب/صفحه را ببندد، اطلاعاتی که تا آن لحظه وارد کرده از بین نمی‌رود
// و دفعه‌ی بعد که صفحه‌ی «سفارش جدید» را باز کند همان‌ها بازیابی می‌شوند.
const DRAFT_STORAGE_KEY = "newOrderDraft"

const serializeDraftDate = (d: any): string | null => (d && typeof d.toDate === "function" ? d.toDate().toISOString() : null)
const deserializeDraftDate = (iso: string | null | undefined) =>
  iso ? new DateObject({ date: new Date(iso), calendar: persian, locale: persian_fa }) : null

// کلید پیش‌نویس: «سفارش جدید» یک کلید ثابت دارد و هر «ویرایش سفارش» کلید مخصوص خودش را
// (تا با رفتن به صفحه‌ی دیگر و برگشتن، تغییرات ویرایش هم از بین نرود)
const orderDraftKey = (editId: string | null) => (editId ? `orderEditDraft:${editId}` : DRAFT_STORAGE_KEY)
// پیش‌نویس‌های قدیمی‌تر از ۲۴ ساعت نادیده گرفته می‌شوند
const DRAFT_MAX_AGE_MS = 24 * 60 * 60 * 1000
// وقتی سفارش در یک تب/پنجره ثبت می‌شود با این کلید به تب‌های دیگر اطلاع داده می‌شود
// (event مربوط فقط در تب‌های دیگر دریافت می‌شود) تا پیش‌نویس پاک‌شده دوباره ساخته نشود
const DRAFT_CLEARED_KEY = "newOrderDraftClearedAt"
const readDraft = (key: string) => {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return null
    const d = JSON.parse(raw)
    if (d.savedAt && Date.now() - d.savedAt > DRAFT_MAX_AGE_MS) {
      localStorage.removeItem(key)
      return null
    }
    return d
  } catch {
    return null
  }
}

// ===== کمک‌توابع تاریخ کاری (برای محاسبه‌ی خودکار تاریخ تحویل) =====
// آرایه‌ی تعطیلات رسمی به فرمت میلادی "YYYY-MM-DD". چون تعطیلات رسمی ایران هرساله
// تغییر می‌کند این لیست باید سالانه به‌روزرسانی شود (یا بعداً با یک سرویس/API
// تعطیلات رسمی جایگزین شود). تا وقتی خالی است، فقط جمعه‌ها تعطیل حساب می‌شوند.
const IRAN_HOLIDAYS: string[] = []

const isNonWorkingDay = (d: Date) => {
  if (d.getDay() === 5) return true // جمعه
  const iso = d.toISOString().slice(0, 10)
  return IRAN_HOLIDAYS.includes(iso)
}

// n روز کاریِ بعد از تاریخ start را برمی‌گرداند (جمعه‌ها و تعطیلات رسمیِ بالا حساب نمی‌شوند)
const addBusinessDays = (start: Date, n: number) => {
  const result = new Date(start)
  let added = 0
  while (added < n) {
    result.setDate(result.getDate() + 1)
    if (!isNonWorkingDay(result)) added++
  }
  return result
}

// اولین مقدارِ غیرخالی (برای پیدا کردن شماره تماس مشتری از نام فیلدهای مختلف)
const pickPhone = (...vals: any[]) => {
  for (const v of vals) {
    const t = String(v ?? "").trim()
    if (t) return t
  }
  return ""
}

const customersList = (customersSeedRaw as any[]).map((c: any) => {
  let name = ""

  if (c.customerType === "حقوقی") {
    name = (c.companyName || "").trim()
    if (!name) name = `${c.lastName || ""} ${c.firstName || ""}`.trim()
  } else {
    name = `${c.lastName || ""} ${c.firstName || ""}`.trim()
    if (!name) name = (c.companyName || "").trim()
  }

  if (!name) {
    name = c.companyName || c.lastName || c.firstName || c.code || "بدون نام"
  }

  return {
    id: c.id,
    code: c.code || "",
    name: name,
    group: c.group || "همکار",
    // مشتریان قدیمی شماره را در آرایه‌ی phones دارند (مثلاً ["0912..."])
    phone: pickPhone(
      c.mobile,
      c.phone,
      c.cellphone,
      c.mobileNumber,
      c.phoneNumber,
      c.tel,
      c.telephone,
      Array.isArray(c.phones) ? c.phones[0] : ""
    ),
    normalizedName: normalizeText(name),
    normalizedCode: normalizeText(c.code || ""),
  }
})

// برای جلوگیری از تکرار: مشتریان دیتابیس که در فایل seed هم هستند دوباره نمایش داده نمی‌شوند
const seedCustomerNames = new Set(customersList.map((c) => c.normalizedName))
const seedCustomerCodes = new Set(customersList.map((c) => c.normalizedCode).filter(Boolean))

// لیست کالاها از فایل اکسل (کد، نام، واحد). نسخه‌ی نرمال‌شده‌ی نام و کد هر
// کالا همین‌جا و فقط یک‌بار محاسبه می‌شود (نه در هر keystroke داخل جستجو)
// تا تایپ کردن در فیلد جستجو کند نشود.
const productsList = (productsSeedRaw as any[]).map((p: any) => {
  const code = p.code || ""
  const name = p.name || ""
  return {
    code,
    name,
    unit: p.unit || "",
    // قیمت پیش‌فرض کالا از فایل seed (۰ یعنی قیمتی ثبت نشده)
    price: Number(p.price) || 0,
    normalizedCode: normalizeText(code),
    normalizedName: normalizeText(name),
  }
})

// جستجوی کالا (همان منطق جستجوی فرم افزودن کالا) برای پنجره‌ی «ویرایش گروهی»
const searchProductList = (rawQuery: string) => {
  const raw = rawQuery.trim()
  if (!raw) return productsList.slice(0, 8)
  const normalizedQuery = normalizeText(raw)
  const tokens = normalizedQuery.split(/\s+/).filter(Boolean)
  const isNumericQuery = /^[0-9]+(\.[0-9]+)?$/.test(normalizedQuery)
  if (isNumericQuery) {
    const escaped = normalizedQuery.replace(/\./g, "\\.")
    const thicknessRegex = new RegExp(`(^|[^0-9.])${escaped}\\s*میل`)
    const thicknessMatches = productsList.filter((p) => thicknessRegex.test(p.normalizedName))
    if (thicknessMatches.length) return thicknessMatches.slice(0, 40)
  }
  return productsList
    .filter((p) => tokens.every((t) => p.normalizedName.includes(t) || p.normalizedCode.includes(t)))
    .slice(0, 20)
}

// لیست خدمات از فایل seed (کد، نام، واحد) — نسخه‌ی نرمال‌شده‌ی نام و کد هم
// همین‌جا محاسبه می‌شود تا جستجوی داخل مودال خدمات کند نشود.
const servicesList = (servicesSeedRaw as any[]).map((s: any) => {
  const code = s.code || ""
  const name = s.name || ""
  return {
    code,
    name,
    unit: s.unit || "",
    // قیمت پیش‌فرض خدمت بر اساس ضخامت شیشه، مثلاً { "4": 1550000, "6": 1800000 } (اختیاری)
    prices: (s.prices || null) as Record<string, number> | null,
    normalizedCode: normalizeText(code),
    normalizedName: normalizeText(name),
  }
})

function normalizeFaName(s: string) {
  return String(s || "")
    .replace(/[\u200c\u200f\u200e\u0640]/g, " ")
    .replace(/[يى]/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/آ/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ؤ|ئ/g, "و")
    .toLowerCase()
    .replace(/[^0-9a-z\u0600-\u06ff]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
}
function tokenizeFaName(s: string) {
  return normalizeFaName(s).split(" ").filter((t) => t.length > 0)
}
function matchGlassListRow(productName: string, rows: { name: string; prices: Record<string, number> }[]) {
  const norm = normalizeFaName(productName)
  // لاکوبل
  if (norm.includes("لاکوبل") || norm.includes("لاكوبل")) {
    const isMat = norm.includes("مات") || norm.includes("ساتینا") || norm.includes("ساتينا")
    const isGlitter = norm.includes("اکلیلی") || norm.includes("اكليلي") || norm.includes("اکليلي") || norm.includes("اكلیلی")
    const isBlack = norm.includes("مشکی") || norm.includes("مشکي")
    const isWhiteColor = norm.includes("سفید") || norm.includes("سفيد") || norm.includes("رنگی") || norm.includes("رنگي")
    let name = ""
    if (isMat) {
      if (isGlitter) name = "شیشه لاکوبل اکلیلی (مات) ساتینا"
      else if (isBlack && !isWhiteColor) name = "شیشه لاکوبل مشکی (مات) ساتینا"
      else name = "شیشه لاکوبل سفید و رنگی (مات) ساتینا"
    } else {
      if (isGlitter) name = "شیشه لاکوبل اکلیلی"
      else if (isBlack && !isWhiteColor) name = "شیشه لاکوبل مشکی"
      else name = "شیشه لاکوبل رنگی و سفید"
    }
    return rows.find((r) => normalizeFaName(r.name) === normalizeFaName(name)) || null
  }

  const hasMirror = norm.includes("اینه") || norm.includes("اينه") || norm.includes("ميرال") || norm.includes("mirror")
  const hasBronze = norm.includes("برنز")
  const hasDodi = norm.includes("دودی") || norm.includes("دودي")
  const hasMesi = norm.includes("مسی") || norm.includes("مسي")
  const hasSatina = norm.includes("ساتینا") || norm.includes("ساتينا")
  const hasReflex = norm.includes("رفلکس") || norm.includes("رفلكس")
  const hasMeshjarBarfi = norm.includes("مشجر") && (norm.includes("برفی") || norm.includes("برفي"))

  let target = ""
  if (hasMirror) {
    if (hasBronze) target = "آینه برنز"
    else if (hasDodi) target = "آینه دودی"
    else if (hasMesi) target = "آینه مسی"
    else target = "آینه ساده سوپرکلیر" // سفید/سوپرکلیر/لوکس/کریستال/طلایی/آبی/آنتیک/پتینه و ...
  } else {
    if (hasReflex && hasDodi) target = "شیشه رفلکس دودی"
    else if (hasMeshjarBarfi) target = "4مشجربرفی"
    else if (hasSatina) target = "شیشه ساتینا"
    else if (hasBronze) target = "شیشه برنز"
    else if (hasDodi) target = "شیشه دودی"
    else if (norm.includes("سفید") || norm.includes("سفيد") || norm.includes("سوپر") || norm.includes("کلیر") || norm.includes("كلير") || norm.includes("فلوت") || norm.includes("clear")) target = "شیشه سفید"
  }

  if (!target) {
    // fallback: token overlap
    const pTokens = tokenizeFaName(productName)
    if (pTokens.length === 0) return null
    let best: { row: (typeof rows)[number]; score: number } | null = null
    for (const row of rows) {
      const rTokens = tokenizeFaName(row.name)
      if (rTokens.length === 0) continue
      const allInProduct = rTokens.every((t) => pTokens.includes(t))
      const allInRow = pTokens.every((t) => rTokens.includes(t))
      if (!allInProduct && !allInRow) continue
      const score = rTokens.length * 10 + (allInProduct && allInRow ? 100 : allInProduct ? 50 : 10)
      if (!best || score > best.score) best = { row, score }
    }
    return best?.row || null
  }
  return rows.find((r) => normalizeFaName(r.name) === normalizeFaName(target)) || null
}
function getGlassPriceByGroup(productName: string, customerGroup: string) {
  // کالای اجرتی: قیمت شیشه/آینه صفر است (لیست A/B برای خود کالا اعمال نمی‌شود)
  if (normalizeFaName(productName).includes("اجر")) return null
  const isHamkar = String(customerGroup || "").trim() === "همکار"
  const rows = isHamkar ? GLASS_PRICE_LIST_A : GLASS_PRICE_LIST_B
  const row = matchGlassListRow(productName, rows)
  if (!row) return null
  const norm = normalizeFaName(productName)
  const thMatch = norm.match(/(\d+(?:[.\/]\d+)?)\s*(?:میل|ميل)/)
  if (!thMatch) {
    const vals = Object.values(row.prices).filter((n) => typeof n === "number" && n > 0)
    return vals.length === 1 ? (vals[0] as number) : null
  }
  const th = thMatch[1].replace("/", ".")
  const candidates = [th, th.replace(/\.0+$/, ""), Number(th).toString()]
  for (const c of candidates) {
    const v = (row.prices as Record<string, number>)[c]
    if (typeof v === "number" && v > 0) return v
  }
  return null
}
function matchServicePriceRow(serviceName: string, rows: { name: string; prices: Record<string, number> }[]) {
  const n = normalizeFaName(serviceName)
  const c = n.replace(/\s+/g, "")
  // exact normalized match
  let row = rows.find((r) => normalizeFaName(r.name).replace(/\s+/g, "") === c) || null
  if (row) return row

  // fuzzy match for known A/B service rows (names may include prefixes like "دو طول ...")
  row = rows.find((r) => {
    const rn = normalizeFaName(r.name)
    const rc = rn.replace(/\s+/g, "")
    if (rc === "ابرویی" || rc === "ابروئی" || rc === "ابرووی") return n.includes("ابرو")
    if (rc === "لول45درجه") return n.includes("لول") && n.includes("45")
    if (rc === "دیاموندمینی") return n.includes("دیاموند") && n.includes("مینی")
    if (rc === "دیاموند") return n.includes("دیاموند") && !n.includes("مینی")
    if (rc === "لولمعمولی") return n.includes("لول") && n.includes("معمولی")
    if (rc === "لولبراق") return n.includes("لول") && n.includes("براق")
    if (rc === "لولدالبری" || rc === "لולדالبرى") return n.includes("لول") && (n.includes("دالبری") || n.includes("دالبر"))
    if (rc === "تراشمینی") return n.includes("تراش") && n.includes("مینی")
    if (rc === "تراشالگویی") return n.includes("تراش") && (n.includes("الگویی") || n.includes("الگوی") || n.includes("الگو"))
    if (rc === "تراش15" || rc === "تراش1.5") return n.includes("تراش") && (n.includes("1 5") || c.includes("15")) && !n.includes("2 5") && !n.includes("3 5")
    // "تراش3-2.5" in list means تراش 2.5 (2.5-3)
    if (rc === "تراش325" || rc === "تراش32.5" || rc === "تراش3-2.5") return n.includes("تراش") && (n.includes("2 5") || c.includes("25")) && !n.includes("3 5")
    // "تراش 3/5-5" means تراش 3.5
    if (rc === "تراش355" || rc === "تراش35-5" || rc === "تراش3/5-5") return n.includes("تراش") && (n.includes("3 5") || c.includes("35")) && !n.includes("2 5")
    if (rc === "مته6تا50") return n.includes("مته") && (n.includes("6") && (n.includes("50") || n.includes("تا")))
    if (rc === "مته70تا80") return n.includes("مته") && (n.includes("70") || n.includes("80"))
    if (rc === "مته100") return n.includes("مته") && n.includes("100")
    if (rc === "مته60") return n.includes("مته") && n.includes("60") && !n.includes("6") && !n.includes("100")
    return false
  }) || null

  return row
}

function getServicePriceByGroup(serviceName: string, thickness: string, customerGroup: string, fallbackPrices?: Record<string, number>, isAjratiContext?: boolean) {
  // اجرتی: لیست A نداریم، خدمات همیشه با لیست B
  const isHamkar = !isAjratiContext && String(customerGroup || "").trim() === "همکار"
  const rows = isHamkar ? SERVICE_PRICE_LIST_A : SERVICE_PRICE_LIST_B
  const row = matchServicePriceRow(serviceName, rows)
  const prices = row?.prices || fallbackPrices
  if (!prices || !thickness) return 0
  const v = (prices as Record<string, number>)[thickness] || (prices as Record<string, number>)[thickness.replace(/\.0+$/, "")] || 0
  return typeof v === "number" ? v : 0
}

// ضخامت شیشه (میل) از روی نام کالا، مثلاً «6 میل آینه سفید» → "6"
const getThicknessFromName = (productName: string): string => {
  const m = normalizeText(productName || "").match(/(\d+(?:\.\d+)?)\s*میل/)
  return m ? m[1] : ""
}

// خدمت‌ها بر اساس نام → اطلاعات خدمت (برای پیدا کردن قیمت پیش‌فرض)
const servicesByName = new Map<string, (typeof servicesList)[number]>()
servicesList.forEach((s) => {
  if (!servicesByName.has(s.name)) servicesByName.set(s.name, s)
})

// دسته‌بندی خودکار هر خدمت بر اساس کلیدواژه‌های موجود در نامش — همان پنج
// دسته‌ای که قبلاً به‌صورت دستی نگه‌داری می‌شدند، بعلاوه‌ی دسته‌ی «سایر»
// برای خدماتی که در هیچ‌کدام جا نمی‌گیرند.
const categorizeService = (name: string): string => {
  const n = name.toLowerCase()
  if (n.includes("تراش")) return "تراش‌ها"
  if (n.includes("اینگروینگ")) return "اینگروینگ"
  if (n.includes("cnc") || n.includes("uv") || n.includes("سندبلاست") || n.includes("دیاموند") || n.includes("mdf")) return "ماشین‌کاری"
  if (n.includes("اجرت") || n.includes("هزینه") || n.includes("کرایه")) return "اجرت‌ها"
  if (
    n.includes("قاب") || n.includes("یراق") || n.includes("لول") || n.includes("فیتینگ") ||
    n.includes("بست") || n.includes("دستگیره") || n.includes("قفل") || n.includes("پروفیل") ||
    n.includes("ریل") || n.includes("پایه") || n.includes("فریم")
  ) return "قاب و یراق"
  return "سایر"
}

// دسته‌بندی نهایی خدمات — جایگزین لیست دستی قبلی، ولی با همان ساختار
// Record<دسته, لیست خدمات> تا بخش‌های JSX که از آن استفاده می‌کنند بدون تغییرِ ساختاری کار کنند
const serviceCategories: Record<string, typeof servicesList> = (() => {
  const order = ["تراش‌ها", "اینگروینگ", "ماشین‌کاری", "اجرت‌ها", "قاب و یراق", "سایر"]
  const groups: Record<string, typeof servicesList> = {}
  order.forEach((o) => (groups[o] = []))
  servicesList.forEach((s) => {
    const cat = categorizeService(s.name)
    if (!groups[cat]) groups[cat] = []
    groups[cat].push(s)
  })
  const result: Record<string, typeof servicesList> = {}
  order.forEach((o) => {
    if (groups[o].length) result[o] = groups[o]
  })
  return result
})()

export default function NewOrderClient() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const editId = searchParams.get("edit")
  // کپی از یک فاکتور/سفارش موجود: همان اقلام و خدمات در فرم «سفارش جدید» پر می‌شود
  // (سفارش اصلی دست‌نخورده می‌ماند و با ذخیره، سفارش جدیدی ساخته می‌شود)
  const copyFromId = searchParams.get("copy")
  // پیش‌نمایش کامل پیش‌فاکتور داخل صفحه‌ی «فاکتورها» (iframe): فقط مودال پیش‌فاکتور نشان داده می‌شود
  const embedPreview = searchParams.get("preview") === "1"
  const [editingOrderId, setEditingOrderId] = useState<string | null>(null)
  // نمایش نوار اطلاع‌رسانی وقتی پیش‌نویس ذخیره‌شده هنگام باز شدن صفحه بازیابی می‌شود
  const [draftNotice, setDraftNotice] = useState(false)
  // شماره‌ی فاکتور مبدأ در حالت کپی (برای نمایش در نوار اطلاع‌رسانی)
  const [copySourceNumber, setCopySourceNumber] = useState("")
  const [orderDate, setOrderDate] = useState<any>(null)
  const [deliveryDate, setDeliveryDate] = useState<any>(null)
  // نحوه‌ی محاسبه‌ی تاریخ تحویل: "4"/"7"/"10"/"15"/"30" = خودکار بر اساس روز کاری، "manual" = انتخاب دستی
  const [deliveryDateMode, setDeliveryDateMode] = useState<"4" | "7" | "10" | "15" | "30" | "manual">("4")
  const [customerName, setCustomerName] = useState("")
  // TODO: پس از افزودن سیستم لاگین کارشناسان، این مقدار باید به‌صورت خودکار از کاربر واردشده پر شود
  const [salesRep, setSalesRep] = useState("")
  const [customerSearch, setCustomerSearch] = useState("")
  // کد مشتریِ انتخاب‌شده از لیست (برای نمایش کنار «نام مشتری»)
  const [selectedCustomerCode, setSelectedCustomerCode] = useState("")
  // شماره تماس مشتری (برای نمایش روی پیش‌فاکتور)
  const [customerPhone, setCustomerPhone] = useState("")
  const [printMode, setPrintMode] = useState<PrintMode>("a4")
  // حساب واریزیِ انتخابی برای پایین پیش‌فاکتور ("" = همان پیش‌فرض قبلی). فقط برای همین
  // پیش‌نمایش/چاپ است و ذخیره نمی‌شود؛ پیش‌فرض برای همه همان حساب قبلی می‌ماند.
  const [depositAccounts, setDepositAccounts] = useState<DepositAccount[]>([])
  const [depositAccountId, setDepositAccountId] = useState("")
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const res = await fetch("/api/finance/bank-accounts")
        if (!res.ok) return
        const rows = await res.json()
        if (!cancelled && Array.isArray(rows)) setDepositAccounts(rows)
      } catch {}
    })()
    return () => {
      cancelled = true
    }
  }, [])
  const [showCustomerDropdown, setShowCustomerDropdown] = useState(false)
  // ایندکس مشتریِ هایلایت‌شده در لیست (برای انتخاب با کیبورد)
  const [customerActiveIndex, setCustomerActiveIndex] = useState(0)
  // مشتریانی که بعد از فایل seed از صفحه‌ی «مدیریت مشتریان» (یا خودکار هنگام ثبت سفارش) در دیتابیس ثبت شده‌اند
  const [dbCustomers, setDbCustomers] = useState<typeof customersList>([])
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const res = await fetch("/api/customer-profiles")
        if (!res.ok) return
        const rows = await res.json()
        if (cancelled || !Array.isArray(rows)) return
        const list: typeof customersList = []
        for (const r of rows) {
          const name = String(r.name || "").trim()
          if (!name) continue
          const code = r.customerCode && !String(r.customerCode).startsWith("C-") ? String(r.customerCode) : ""
          const nName = normalizeText(name)
          const nCode = normalizeText(code)
          // رکوردهای دیتابیس که پروفایل دارند (یعنی از صفحه‌ی مشتریان ویرایش/ثبت شده‌اند)
          // نباید حذف شوند؛ این‌ها باید جای نسخه‌ی قدیمی فایل seed را بگیرند.
          if (!r.profile && nCode && seedCustomerCodes.has(nCode)) continue
          if (!r.profile && seedCustomerNames.has(nName)) continue
          list.push({
            id: r.id,
            code,
            name,
            group: r.customerGroup || "همکار",
            phone: pickPhone(r.mobile, r.phone, r.cellphone, r.mobileNumber, r.phoneNumber, r.tel, r.profile?.mobile, r.profile?.phone, Array.isArray(r.phones) ? r.phones[0] : ""),
            normalizedName: nName,
            normalizedCode: nCode,
          })
        }
        // تازه‌ترین مشتری اول لیست
        setDbCustomers(list.reverse())
      } catch (err) {
        console.error(err)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])
  const [productionLine, setProductionLine] = useState("دکوراتیو")
  // ارسال مستقیم به فاکتورها: بعد از ذخیره، سفارش از پیش‌فاکتورها به فاکتورها منتقل می‌شود
  const [sendDirectToInvoice, setSendDirectToInvoice] = useState(false)
  const [customerGroup, setCustomerGroup] = useState("همکار")
  const [priority, setPriority] = useState("عادی")
  const [customerOrderNumber, setCustomerOrderNumber] = useState("—")
  const [orderNumber, setOrderNumber] = useState("—")
  const [hasInstallation, setHasInstallation] = useState(false)
  const [showInstallModal, setShowInstallModal] = useState(false)
  const [installDate, setInstallDate] = useState<any>(null)
  const [installAddress, setInstallAddress] = useState("")
  const [installPhone, setInstallPhone] = useState("")
  const [installNotes, setInstallNotes] = useState("")
  const [manualTotalQuantity, setManualTotalQuantity] = useState("")
  const [manualTotalMeterage, setManualTotalMeterage] = useState("")
  const [quantityLocked, setQuantityLocked] = useState(false)
  const [meterageLocked, setMeterageLocked] = useState(false)

  // فرم افزودن/ویرایش قلم — ترتیب: نام کالا، قیمت واحد، واحد، طول، عرض، تعداد، کد نصب، (قیمت کل نمایشی)
  const [newProduct, setNewProduct] = useState("")
  const [newProductCode, setNewProductCode] = useState("")
  const [showProductDropdown, setShowProductDropdown] = useState(false)
  // ایندکس کالای هایلایت‌شده در نتایج جستجو (برای انتخاب با کیبورد، بدون نیاز به موس)
  const [productActiveIndex, setProductActiveIndex] = useState(0)
  // تعداد استفاده از هر کالا در سفارش‌ها (برای نمایش پرتکرارترین‌ها اول در جستجو)
  const [productUsage, setProductUsage] = useState<Record<string, number>>({})
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const res = await fetch("/api/products/usage")
        if (!res.ok) return
        const rows = await res.json()
        if (cancelled || !Array.isArray(rows)) return
        const map: Record<string, number> = {}
        for (const r of rows) {
          const key = normalizeText(String(r?.name || "")).replace(/\s+/g, " ")
          if (key) map[key] = Number(r?.count) || 0
        }
        setProductUsage(map)
      } catch {}
    })()
    return () => {
      cancelled = true
    }
  }, [])
  const [newInstallCode, setNewInstallCode] = useState("")
  const [newUnit, setNewUnit] = useState("مترمربع")
  const [newLength, setNewLength] = useState("")
  const [newWidth, setNewWidth] = useState("")
  const [newQuantity, setNewQuantity] = useState("")
  const [newUnitPrice, setNewUnitPrice] = useState("")
  const [editingItemId, setEditingItemId] = useState<number | null>(null)
  // وقتی روی فیلد خالیِ طول اینتر زده شود true می‌شود تا کادر قرمز شود
  const [lengthError, setLengthError] = useState(false)

  const [items, setItems] = useState<OrderItem[]>([])
  // ردیف انتخاب‌شده در جدول اقلام — با کلیک روی ردیف انتخاب می‌شود و کلیدهای
  // F3 (خدمات) و F4 (توضیحات) پنجره‌ی مربوطه را برای همین ردیف باز می‌کنند
  const [selectedItemId, setSelectedItemId] = useState<number | null>(null)
  // انتخاب چندتایی اقلام (چک‌باکس ستون اول جدول) برای «ویرایش گروهی»
  const [selectedIds, setSelectedIds] = useState<number[]>([])
  const [showBulkModal, setShowBulkModal] = useState(false)
  const [bulkProduct, setBulkProduct] = useState("")
  const [bulkProductCode, setBulkProductCode] = useState("")
  const [bulkUnitPrice, setBulkUnitPrice] = useState("")
  const [bulkUnit, setBulkUnit] = useState("")
  const [bulkQuantity, setBulkQuantity] = useState("")
  const [bulkLength, setBulkLength] = useState("")
  const [bulkWidth, setBulkWidth] = useState("")
  const [bulkInstallCode, setBulkInstallCode] = useState("")
  const [showBulkProductDropdown, setShowBulkProductDropdown] = useState(false)
  const [bulkActiveIndex, setBulkActiveIndex] = useState(0)
  const [debouncedBulkQuery, setDebouncedBulkQuery] = useState("")
  const bulkPriceRef = useRef<HTMLInputElement>(null)
  const [mapImages, setMapImages] = useState<MapImage[]>([])
  const [previewFile, setPreviewFile] = useState<{ url: string; type: "image" | "pdf"; rotation?: number } | null>(null)
  const [showServices, setShowServices] = useState(false)
  // در موبایل، نمایش/عدم‌نمایش ستون نقشه داخل پنجره‌ی خدمات (در دسکتاپ همیشه نمایش داده می‌شود)
  const [showServiceMap, setShowServiceMap] = useState(false)
  const [currentItemId, setCurrentItemId] = useState<number | null>(null)
  const [tempServices, setTempServices] = useState<ServiceItem[]>([])
  const [svcTitle, setSvcTitle] = useState("")
  const [svcUnit, setSvcUnit] = useState("مترطول")
  const [svcCount, setSvcCount] = useState("1")
  const [svcUnitQuantity, setSvcUnitQuantity] = useState("")
  const [svcUnitPrice, setSvcUnitPrice] = useState("")
  const [svcLengthCount, setSvcLengthCount] = useState("1")
  const [svcWidthCount, setSvcWidthCount] = useState("1")
  const [serviceSearch, setServiceSearch] = useState("")
  // ایندکس خدمتِ هایلایت‌شده در لیست نتایج جستجو (برای انتخاب با کیبورد، بدون نیاز به موس)
  const [serviceActiveIndex, setServiceActiveIndex] = useState(0)
  const [editingServiceId, setEditingServiceId] = useState<number | null>(null)
  // پاپ‌آپ انتخاب «با/بدون آرم استاندارد» هنگام ثبت «اجرت سکوریت»
  const [showLogoModal, setShowLogoModal] = useState(false)
  // پاپ‌آپ انتخاب محل نصب هنگام ثبت «بسته‌بندی»
  const [showInstallLocationModal, setShowInstallLocationModal] = useState(false)
  const [showInvoice, setShowInvoice] = useState(false)
  // وضعیت سفارشِ بارگذاری‌شده؛ اگر «فاکتور» باشد عنوان پیش‌نمایش و سند «فاکتور» می‌شود
  const [orderStatus, setOrderStatus] = useState("")
  const [saving, setSaving] = useState(false)
  const [invoiceMode, setInvoiceMode] = useState<"detailed" | "summary" | "breakdown">("detailed")
  const [isOfficialInvoice, setIsOfficialInvoice] = useState(false)
  const [hasDiscount, setHasDiscount] = useState(false)
  // «اضافات»: مبلغ دلخواهی که دستی به پیش‌فاکتور اضافه می‌شود و در مبلغ نهایی جمع می‌خورد
  const [hasExtra, setHasExtra] = useState(false)
  const [extraAmount, setExtraAmount] = useState("")
  const [discountPercent, setDiscountPercent] = useState(5)
  const [discountMode, setDiscountMode] = useState<"percent" | "manual">("percent")
  const [manualDiscountAmount, setManualDiscountAmount] = useState("")
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; itemId: number } | null>(null)
  const [svcDiameter, setSvcDiameter] = useState("")

  // پاپ‌آپ توضیحات هر قلم
  const [showDescriptionModal, setShowDescriptionModal] = useState(false)
  const [currentDescItemId, setCurrentDescItemId] = useState<number | null>(null)
  const [modalDescription, setModalDescription] = useState("")
  const [modalDescriptionSearch, setModalDescriptionSearch] = useState("")
  const [showModalDescDropdown, setShowModalDescDropdown] = useState(false)
  // چند توضیح برای یک قلم: هر توضیحِ انتخاب‌شده یک «چیپ» است و موقع ذخیره با « + » به هم وصل می‌شوند
  const [modalDescParts, setModalDescParts] = useState<string[]>([])
  // توضیحات اضافه‌شده توسط کارشناس‌ها (از سرور) + وضعیت در حال ذخیره
  const [customDescriptions, setCustomDescriptions] = useState<string[]>([])
  const [addingDescription, setAddingDescription] = useState(false)

  // مودال «کپی انتخابی» خدمات/توضیحات/کد نصب به قطعات دیگر
  const [copyModal, setCopyModal] = useState<{ type: "services" | "description" | "installCode"; sourceId: number } | null>(null)
  const [copyTargetIds, setCopyTargetIds] = useState<number[]>([])

  // رفرنس‌های بخش «اطلاعات سفارش» برای جابجایی با اینتر
  const customerSearchRef = useRef<HTMLInputElement>(null)
  const descInputRef = useRef<HTMLInputElement>(null)
  const productionLineRef = useRef<HTMLSelectElement>(null)
  const customerGroupRef = useRef<HTMLSelectElement>(null)
  const priorityRef = useRef<HTMLSelectElement>(null)
  // کادرهای دور تاریخ‌ها (برای گرفتن اینتر از اینپوت داخلی DatePicker) و چک‌باکس نصب
  const orderDateWrapRef = useRef<HTMLDivElement>(null)
  const deliveryDateWrapRef = useRef<HTMLDivElement>(null)
  const hasInstallationRef = useRef<HTMLInputElement>(null)
  const manualTotalQuantityRef = useRef<HTMLInputElement>(null)
  const manualTotalMeterageRef = useRef<HTMLInputElement>(null)

  // عرض ستون فرم (سمت راست) به‌صورت درصد؛ با کشیدن دستگیره بین دو ستون تغییر می‌کند
  const [formPanelWidth, setFormPanelWidth] = useState(58)
  const [cardWidths, setCardWidths] = useState<Record<string, number>>({})
  const [cardHeights, setCardHeights] = useState<Record<string, number>>({})
  const mainPanelsRef = useRef<HTMLDivElement>(null)
  const isResizingPanelsRef = useRef(false)
  // فقط در دسکتاپ (lg به بالا) دو ستون کنار هم قرار می‌گیرند و عرض درصدی معنا دارد
  const [isLgScreen, setIsLgScreen] = useState(false)

  // آیا پیش‌نویسِ ذخیره‌شده (یا وضعیتِ اولیه‌ی بدون پیش‌نویس) بازیابی شده — تا زمانی که
  // این مقدار true نشده، افکتِ ذخیره‌ی خودکار چیزی نمی‌نویسد (تا پیش‌نویس قبلی را با
  // مقادیر اولیه‌ی خالی فرم بازنویسی نکند)
  const draftRestoredRef = useRef(false)

  // ظرف اسکرول‌دار جدول اقلام (برای فریز شدن عناوین جدول و رفتن خودکار به ردیف تازه‌اضافه‌شده)
  const itemsScrollRef = useRef<HTMLDivElement>(null)
  // نوار اسکرول افقیِ همگام در پایین صفحه (چون نوار خودِ جدول داخل کادر و نیمه‌ی صفحه است)
  const bottomHScrollRef = useRef<HTMLDivElement>(null)
  const [tableScrollW, setTableScrollW] = useState(0)
  const [tableClientW, setTableClientW] = useState(0)
  const [tableLeft, setTableLeft] = useState(0)
  useEffect(() => {
    const el = itemsScrollRef.current
    if (!el) return
    const update = () => {
      setTableScrollW(el.scrollWidth)
      setTableClientW(el.clientWidth)
      setTableLeft(el.getBoundingClientRect().left)
    }
    update()
    const ro = new ResizeObserver(update)
    ro.observe(el)
    const inner = el.querySelector("table")
    if (inner) ro.observe(inner)
    return () => ro.disconnect()
  }, [items.length])
  const syncBottomScrollFromTable = () => {
    const el = itemsScrollRef.current
    const bottom = bottomHScrollRef.current
    if (el && bottom) bottom.scrollLeft = el.scrollLeft
  }
  const syncTableFromBottomScroll = () => {
    const el = itemsScrollRef.current
    const bottom = bottomHScrollRef.current
    if (el && bottom) el.scrollLeft = bottom.scrollLeft
  }
  const prevItemsLenRef = useRef(0)
  useEffect(() => {
    const el = itemsScrollRef.current
    if (el && items.length > prevItemsLenRef.current) el.scrollTop = el.scrollHeight
    prevItemsLenRef.current = items.length
  }, [items.length])

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)")
    const update = () => setIsLgScreen(mq.matches)
    update()
    mq.addEventListener("change", update)
    return () => mq.removeEventListener("change", update)
  }, [])

  // ستون «تصویر نقشه»: در صفحه‌های بزرگ (lg به بالا) با position:fixed نگه داشته می‌شود تا با زیاد شدن
  // اقلام و اسکرول صفحه از جلوی چشم نرود. (sticky معمولی وقتی یکی از والدها overflow داشته باشد کار
  // نمی‌کند؛ fixed به والدها وابسته نیست.) موقعیت/عرض از روی ستون خالیِ کناریِ آن محاسبه و مستقیم روی
  // DOM نوشته می‌شود تا با هر اسکرول کل صفحه دوباره رندر نشود.
  const mapColRef = useRef<HTMLDivElement>(null)
  const mapPanelRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const col = mapColRef.current
    const panel = mapPanelRef.current
    const cont = mainPanelsRef.current
    if (!col || !panel || !cont) return
    if (!isLgScreen) {
      panel.style.top = ""
      panel.style.left = ""
      panel.style.width = ""
      panel.style.maxHeight = ""
      return
    }
    let raf = 0
    const margin = 16
    const update = () => {
      raf = 0
      const c = col.getBoundingClientRect()
      const k = cont.getBoundingClientRect()
      // از جای طبیعی ستون شروع می‌شود و وقتی اسکرول شد، ۱۶ پیکسل از بالای صفحه می‌چسبد
      const stuckTop = Math.max(c.top, margin)
      panel.style.left = `${c.left}px`
      panel.style.width = `${c.width}px`
      panel.style.maxHeight = `${Math.max(380, window.innerHeight - stuckTop - margin)}px`
      const h = panel.offsetHeight
      // از پایین کادر اصلی (انتهای لیست اقلام) پایین‌تر نمی‌رود
      const top = Math.min(stuckTop, Math.max(c.top, k.bottom - h))
      panel.style.top = `${top}px`
    }
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(update)
    }
    update()
    window.addEventListener("scroll", schedule, { passive: true, capture: true })
    window.addEventListener("resize", schedule)
    const ro = new ResizeObserver(schedule)
    ro.observe(col)
    ro.observe(cont)
    return () => {
      window.removeEventListener("scroll", schedule, { capture: true } as any)
      window.removeEventListener("resize", schedule)
      ro.disconnect()
      if (raf) cancelAnimationFrame(raf)
    }
  }, [isLgScreen])

  // با باز شدن صفحه، فوکوس خودکار روی «نام مشتری» می‌رود تا کارشناس بدون نیاز
  // به کلیک با موس، مستقیم تایپ کردن نام مشتری را شروع کند
  useEffect(() => {
    const t = setTimeout(() => customerSearchRef.current?.focus(), 100)
    return () => clearTimeout(t)
  }, [])

  // بارگذاری توضیحاتی که کارشناس‌ها قبلاً به لیست اضافه کرده‌اند
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const res = await fetch("/api/descriptions")
        if (!res.ok) return
        const data = await res.json()
        if (!cancelled && Array.isArray(data.custom)) setCustomDescriptions(data.custom)
      } catch (err) {
        console.error(err)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])
  useEffect(() => {
    ;(async () => {
      try {
        const res = await fetch("/api/auth/me")
        if (!res.ok) return
        const data = await res.json()
        if (data.user?.displayName) {
          // در حالت ویرایش، اگر کارشناسِ ثبت‌شده‌ی سفارش (یا پیش‌نویس) از قبل پر شده، با کاربر فعلی بازنویسی نشود
          setSalesRep((prev) => (editId && prev ? prev : data.user.displayName))
        }
      } catch (e) {
        console.error(e)
      }
    })()
  }, [])

  // حالت چاپ انتخاب‌شده در مرورگر یادآوری می‌شود
  useEffect(() => {
    try {
      const m = localStorage.getItem(PRINT_MODE_KEY)
      if (m === "a4" || m === "a4safe" || m === "a5") setPrintMode(m)
    } catch {}
  }, [])
  const changePrintMode = (m: PrintMode) => {
    setPrintMode(m)
    try {
      localStorage.setItem(PRINT_MODE_KEY, m)
    } catch {}
  }

  // ===== پیش‌نویس خودکار سفارش =====
  // اعمال یک پیش‌نویسِ ذخیره‌شده روی state های فرم (هم برای «سفارش جدید» و هم برای «ویرایش سفارش»)
  const applyDraft = (d: any) => {
    if (d.customerName) setCustomerName(d.customerName)
    if (d.customerSearch) setCustomerSearch(d.customerSearch)
    if (d.customerGroup) setCustomerGroup(d.customerGroup)
    if (d.productionLine) setProductionLine(d.productionLine)
    if (d.priority) setPriority(d.priority)
    setOrderDate(d.orderDate ? deserializeDraftDate(d.orderDate) : new DateObject({ calendar: persian, locale: persian_fa }))
    if (d.deliveryDate) setDeliveryDate(deserializeDraftDate(d.deliveryDate))
    if (d.deliveryDateMode) setDeliveryDateMode(d.deliveryDateMode)
    if (d.hasInstallation) setHasInstallation(true)
    if (d.installDate) setInstallDate(deserializeDraftDate(d.installDate))
    if (d.installAddress) setInstallAddress(d.installAddress)
    if (d.installPhone) setInstallPhone(d.installPhone)
    if (d.installNotes) setInstallNotes(d.installNotes)
    if (d.manualTotalQuantity) setManualTotalQuantity(d.manualTotalQuantity)
    if (d.manualTotalMeterage) setManualTotalMeterage(d.manualTotalMeterage)
    if (d.quantityLocked) setQuantityLocked(true)
    if (d.meterageLocked) setMeterageLocked(true)
    if (Array.isArray(d.items) && d.items.length) setItems(d.items)
    if (Array.isArray(d.mapImages) && d.mapImages.length) setMapImages(d.mapImages)
    if (d.hasDiscount) setHasDiscount(true)
    if (d.discountPercent) setDiscountPercent(d.discountPercent)
    if (d.discountMode) setDiscountMode(d.discountMode)
    if (d.manualDiscountAmount) setManualDiscountAmount(d.manualDiscountAmount)
    if (d.isOfficialInvoice) setIsOfficialInvoice(true)
    if (d.hasExtra) setHasExtra(true)
    if (d.extraAmount) setExtraAmount(d.extraAmount)
    // موارد مخصوص حالت ویرایش + وضعیت پیش‌فاکتور بازشده
    if (d.editingOrderId) setEditingOrderId(d.editingOrderId)
    if (d.orderNumber) setOrderNumber(d.orderNumber)
    if (d.customerOrderNumber) setCustomerOrderNumber(d.customerOrderNumber)
    if (d.salesRep) setSalesRep(d.salesRep)
    if (d.invoiceMode) setInvoiceMode(d.invoiceMode)
    if (d.showInvoice) setShowInvoice(true)
    if (d.customerPhone) setCustomerPhone(d.customerPhone)
  }

  // با باز شدن صفحه‌ی «سفارش جدید» (و فقط وقتی در حالت ویرایش سفارش موجود یا انتقال از «طراحی باکس»
  // نیستیم)، اگر پیش‌نویسِ ذخیره‌شده‌ای در localStorage باشد بازیابی می‌شود؛ در غیر این
  // صورت تاریخ سفارش به‌صورت خودکار روی «امروز» تنظیم می‌شود (بدون نیاز به باز کردن تقویم).
  // حالت ویرایش سفارش در افکت بارگذاری سفارش (پایین‌تر) مدیریت می‌شود.
  useEffect(() => {
    if (editId || copyFromId) return
    if (searchParams.get("fromBoxDesign") === "1") {
      draftRestoredRef.current = true
      return
    }
    try {
      const d = readDraft(DRAFT_STORAGE_KEY)
      if (d) {
        applyDraft(d)
        setDraftNotice(true)
      } else setOrderDate(new DateObject({ calendar: persian, locale: persian_fa }))
    } catch (err) {
      console.error(err)
      setOrderDate(new DateObject({ calendar: persian, locale: persian_fa }))
    } finally {
      draftRestoredRef.current = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // اگر سفارش در تب/پنجره‌ی دیگری ثبت شود، event همان‌جا این‌جا دریافت می‌شود و ذخیره‌ی
  // خودکار این نمونه غیرفعال می‌شود تا فرم بازمانده، پیش‌نویس پاک‌شده را دوباره نسازد
  useEffect(() => {
    if (editId || copyFromId || embedPreview) return
    const onStorage = (e: StorageEvent) => {
      if (e.key === DRAFT_CLEARED_KEY) draftRestoredRef.current = false
    }
    window.addEventListener("storage", onStorage)
    return () => window.removeEventListener("storage", onStorage)
  }, [editId, copyFromId, embedPreview])

  // دور ریختن پیش‌نویس بازیابی‌شده و شروع فرم کاملاً تازه
  const discardDraftAndStartFresh = () => {
    try {
      draftRestoredRef.current = false
      localStorage.removeItem(DRAFT_STORAGE_KEY)
      localStorage.setItem(DRAFT_CLEARED_KEY, String(Date.now()))
    } catch {}
    window.location.assign("/order/new")
  }
  // پر کردن نام مشتری از CRM (بعد از تبدیل سرنخ / دکمه ثبت پیش‌فاکتور)
  useEffect(() => {
    if (searchParams.get("fromCrm") !== "1") return
    try {
      const raw = localStorage.getItem("crmLeadTransfer")
      if (!raw) return
      const data = JSON.parse(raw)
      if (data.customerName) {
        setCustomerName(data.customerName)
        setCustomerSearch(data.customerName)
      }
      localStorage.removeItem("crmLeadTransfer")
    } catch (err) {
      console.error(err)
    }
  }, [searchParams])
  // ذخیره‌ی خودکار (و با تأخیر کوتاه) پیش‌نویس سفارش در حال تکمیل — با هر تغییری در فرم
  // (چه وسط ثبت، چه بعد از تکمیل) اجرا می‌شود تا در صورت بسته‌شدن اشتباهیِ صفحه یا رفتن به
  // صفحه‌ی دیگر چیزی از بین نرود. در حالت ویرایش، پیش‌نویس با کلید مخصوص همان سفارش ذخیره می‌شود.
  // در پیش‌نمایش داخل iframe (embedPreview) چیزی نوشته نمی‌شود.
  useEffect(() => {
    if (!draftRestoredRef.current || embedPreview) return
    const t = setTimeout(() => {
      try {
        const isEmpty =
          !customerName.trim() && items.length === 0 && !installAddress.trim() && !installPhone.trim() && !installNotes.trim() && mapImages.length === 0
        if (isEmpty) {
          localStorage.removeItem(orderDraftKey(editId))
          return
        }
        const draft = {
          customerName,
          customerSearch,
          customerGroup,
          productionLine,
          priority,
          orderDate: serializeDraftDate(orderDate),
          deliveryDate: serializeDraftDate(deliveryDate),
          deliveryDateMode,
          hasInstallation,
          installDate: serializeDraftDate(installDate),
          installAddress,
          installPhone,
          installNotes,
          manualTotalQuantity,
          manualTotalMeterage,
          quantityLocked,
          meterageLocked,
          items,
          mapImages,
          hasDiscount,
          discountPercent,
          discountMode,
          manualDiscountAmount,
          isOfficialInvoice,
          hasExtra,
          extraAmount,
          savedAt: Date.now(),
          editingOrderId,
          orderNumber,
          customerOrderNumber,
          salesRep,
          showInvoice,
          invoiceMode,
          customerPhone,
        }
        localStorage.setItem(orderDraftKey(editId), JSON.stringify(draft))
      } catch (err) {
        console.error(err)
      }
    }, 400)
    return () => clearTimeout(t)
  }, [
    editId,
    embedPreview,
    customerName,
    customerSearch,
    customerGroup,
    productionLine,
    priority,
    orderDate,
    deliveryDate,
    deliveryDateMode,
    hasInstallation,
    installDate,
    installAddress,
    installPhone,
    installNotes,
    manualTotalQuantity,
    manualTotalMeterage,
    quantityLocked,
    meterageLocked,
    items,
    mapImages,
    hasDiscount,
    discountPercent,
    discountMode,
    manualDiscountAmount,
    isOfficialInvoice,
    hasExtra,
    extraAmount,
    editingOrderId,
    orderNumber,
    customerOrderNumber,
    salesRep,
    showInvoice,
    invoiceMode,
    customerPhone,
  ])

  // محاسبه‌ی خودکار تاریخ تحویل بر اساس تاریخ سفارش و گزینه‌ی انتخاب‌شده (۴/۷/۱۰/۱۵/۳۰ روز
  // کاری). اگر حالت «انتخاب دستی» فعال باشد (چون کارشناس خودش تاریخ را از تقویم انتخاب
  // کرده)، این افکت کاری انجام نمی‌دهد.
  useEffect(() => {
    if (deliveryDateMode === "manual") return
    if (!orderDate || typeof orderDate.toDate !== "function") return
    const days = parseInt(deliveryDateMode, 10)
    if (!days) return
    const result = addBusinessDays(orderDate.toDate(), days)
    setDeliveryDate(new DateObject({ date: result, calendar: persian, locale: persian_fa }))
  }, [orderDate, deliveryDateMode])

  useEffect(() => {
    const sourceId = editId || copyFromId
    if (!sourceId) return
    const isCopy = !editId && !!copyFromId
    // اگر برای همین سفارش پیش‌نویسِ ذخیره‌شده‌ای هست (کاربر وسط ویرایش به صفحه‌ی دیگر رفته بوده)،
    // همان بازیابی می‌شود و دوباره از سرور خوانده نمی‌شود تا تغییرات ناتمامش از بین نرود.
    // در حالت کپی، فرم همیشه از روی سفارش مبدأ پر می‌شود.
    if (!isCopy && !embedPreview) {
      const d = readDraft(orderDraftKey(editId))
      if (d && String(d.editingOrderId) === String(editId)) {
        applyDraft(d)
        setDeliveryDateMode("manual")
        setQuantityLocked(true)
        setMeterageLocked(true)
        draftRestoredRef.current = true
        return
      }
    }
    ;(async () => {
      try {
        const res = await fetch(`/api/orders/${sourceId}`)
        if (!res.ok) throw new Error("خطا در دریافت سفارش")
        const order = await res.json()

        if (isCopy) {
          // شماره‌ی فاکتور اصلی دست‌نخورده می‌ماند؛ فقط برای اطلاع کاربر نمایش داده می‌شود
          setCopySourceNumber(String(order.orderNumber || ""))
        } else {
          setEditingOrderId(order.id)
          setOrderStatus(order.status || "")
          setOrderNumber(order.orderNumber)
          setCustomerOrderNumber(order.customerOrderNumber || "—")
        }
        setCustomerName(order.customer?.name || "")
        setCustomerSearch(order.customer?.name || "")
        setCustomerGroup(order.customer?.customerGroup || "همکار")
        setCustomerPhone(pickPhone(order.customer?.mobile, order.customer?.phone, order.customer?.cellphone, order.customer?.mobileNumber, Array.isArray(order.customer?.phones) ? order.customer.phones[0] : ""))
        setPriority(order.priority || "عادی")
        if (order.salesRep && !isCopy) {
          setSalesRep(order.salesRep)
        }
        // خط تولید در ستون جدا ذخیره نمی‌شود و داخل notes با قالب «خط تولید: ...» نگه داشته می‌شود؛
        // بدون بازیابی همین مقدار، فرم ویرایش روی پیش‌فرض «دکوراتیو» می‌ماند و خط سفارش اشتباه می‌شود.
        // اگر در notes سفارش نبود (مثلاً بعد از تبدیل به فاکتور)، از notes مشتری یا از سری شماره‌ی سفارش استنباط می‌شود.
        const savedLine = /خط تولید:\s*([^\n]+)/.exec(order.notes || "")
        const custLine = /خط تولید:\s*([^\n]+)/.exec(order.customer?.notes || "")
        const inferred = (() => {
          const n = parseInt(String(order.orderNumber || ""), 10)
          if (!isNaN(n) && n >= 900000) return "اجرتی"
          return "دکوراتیو"
        })()
        setProductionLine(
          (savedLine?.[1] || custLine?.[1] || inferred).trim()
        )

        setOrderDate(new DateObject({ date: new Date(order.orderDate), calendar: persian, locale: persian_fa }))
        if (order.deliveryDate) {
          setDeliveryDate(new DateObject({ date: new Date(order.deliveryDate), calendar: persian, locale: persian_fa }))
        }
        // سفارشِ موجود تاریخ تحویل مشخص خودش را دارد؛ نباید با تغییر تاریخ سفارش دوباره محاسبه شود
        setDeliveryDateMode("manual")

        setHasInstallation(order.hasInstallation)
        if (order.installationDate) {
          setInstallDate(new DateObject({ date: new Date(order.installationDate), calendar: persian, locale: persian_fa }))
        }
        setInstallAddress(order.installationAddress || "")
        setInstallPhone(order.installationPhone || "")
        setInstallNotes(order.installationNotes || "")

        if (order.discountAmount > 0) {
          setHasDiscount(true)
          if (order.discountPercent != null) {
            setDiscountMode("percent")
            setDiscountPercent(order.discountPercent)
          } else {
            setDiscountMode("manual")
            setManualDiscountAmount(order.discountAmount.toLocaleString("en-US"))
          }
        }
        setIsOfficialInvoice(order.isOfficialInvoice || false)
        if (order.extraAmount > 0) {
          setHasExtra(true)
          setExtraAmount(order.extraAmount.toLocaleString("en-US"))
        }

        setItems(
          order.items.map((it: any) => ({
            id: Date.now() + Math.random(),
            productName: it.productName,
            productCode: it.productCode || "",
            installCode: it.installationCode || "",
            unit: it.unit || "مترمربع",
            length: String(it.length ?? ""),
            width: String(it.width ?? ""),
            quantity: String(it.quantity ?? "1"),
            meterage: String(it.meterage ?? ""),
            perimeter: String(it.perimeter ?? ""),
            unitPrice: it.unitPrice ? it.unitPrice.toLocaleString("en-US") : "",
            totalPrice: it.totalPrice ? it.totalPrice.toLocaleString("en-US") : "",
            description: it.notes || "",
            services: it.servicesData || [],
            flagged: it.flagged || false,
          }))
        )

        // بازیابی عکس‌ها/فایل‌های PDF نقشه‌ی ذخیره‌شده‌ی این سفارش (که در handleSave
        // به صورت mapImages: [{url, name, type}] فرستاده شدند) تا در فرم ویرایش نمایش داده شوند
        const savedMapImages: any[] =
          Array.isArray(order.mapImages) && order.mapImages.length
            ? order.mapImages
            : order.mapImageUrl
              ? [{ url: order.mapImageUrl, name: "نقشه", type: "image" }]
              : []

        setMapImages(
          savedMapImages.map((img: any, idx: number) => ({
            id: Date.now() + idx + Math.random(),
            name: img.name || `فایل ${idx + 1}`,
            url: img.url,
            type: img.type === "pdf" || String(img.url || "").toLowerCase().endsWith(".pdf") ? "pdf" : "image",
            rotation: Number(img.rotation) || 0,
          }))
        )

        setQuantityLocked(true)
        setMeterageLocked(true)
        // از این لحظه به بعد، تغییرات فرم ویرایش به‌عنوان پیش‌نویس ذخیره می‌شود
        // (در حالت کپی پیش‌نویسِ صفحه‌ی «سفارش جدید» را بازنویسی نمی‌کنیم)
        if (!isCopy) draftRestoredRef.current = true
        if (!isCopy && searchParams.get("preview") === "1") setShowInvoice(true)
      } catch (err) {
        console.error(err)
        alert(isCopy ? "خطا در بارگذاری فاکتور برای کپی" : "خطا در بارگذاری سفارش برای ویرایش")
      }
    })()
  }, [editId, copyFromId])

  // دریافت مشتری، اقلام، خدمات (توضیحات لبه) و عکس طرح از صفحه‌ی «طراحی باکس»
  // (وقتی از آنجا روی «ارسال به پیش‌فاکتور» کلیک شده باشد). فقط زمانی اجرا می‌شود
  // که پارامتر fromBoxDesign=1 در آدرس باشد و داده‌ای در localStorage ذخیره شده باشد.
  useEffect(() => {
    const fromBox = searchParams.get("fromBoxDesign")
    if (fromBox !== "1") return

    const raw = localStorage.getItem("boxDesignTransfer")
    if (!raw) return

    try {
      const data = JSON.parse(raw)

      // نام مشتری
      if (data.customerName) {
        setCustomerName(data.customerName)
        setCustomerSearch(data.customerName)
      }

      // آیتم‌ها + خدمات (لبه)
      if (Array.isArray(data.items) && data.items.length > 0) {
        const newItems = data.items.map((it: any, idx: number) => ({
          id: Date.now() + idx,
          productName: it.productName || "",
          productCode: "",
          installCode: it.installCode || "",
          unit: it.unit || "مترمربع",
          length: it.length || "",
          width: it.width || "",
          quantity: it.quantity || "1",
          meterage: it.meterage || "0",
          perimeter: it.perimeter || "",
          unitPrice: "",
          totalPrice: "0",
          description: it.description || "",
          services: it.services
            ? [
                {
                  id: Date.now() + idx + 1000,
                  title: it.services, // دیاموند یا لول ۴۵ درجه
                  unit: "مترطول",
                  count: "1",
                  unitQuantity: "1",
                  unitPrice: "",
                  totalPrice: "0",
                },
              ]
            : [],
          flagged: false,
        }))
        setItems(newItems)
      }

      // عکس طراحی باکس
      if (data.schematicImage) {
        setMapImages([
          {
            id: Date.now(),
            name: "طرح باکس",
            url: data.schematicImage,
            type: "image",
          },
        ])
      }

      // پاک کردن تا دوباره لود نشه
      localStorage.removeItem("boxDesignTransfer")
    } catch (e) {
      console.error("خطا در خواندن boxDesignTransfer", e)
    }
  }, [searchParams])

  // رفرنس‌های فرم افزودن/ویرایش قلم — با ترتیب جدید
  const productRef = useRef<HTMLInputElement>(null)
  const unitPriceRef = useRef<HTMLInputElement>(null)
  const unitRef = useRef<HTMLSelectElement>(null)
  const lengthRef = useRef<HTMLInputElement>(null)
  const widthRef = useRef<HTMLInputElement>(null)
  const quantityRef = useRef<HTMLInputElement>(null)
  const installCodeRef = useRef<HTMLInputElement>(null)

  const fileInputRef = useRef<HTMLInputElement>(null)
  const pdfInputRef = useRef<HTMLInputElement>(null)
  const invoiceRef = useRef<HTMLDivElement>(null)
  // عنوان پیش‌نمایش/سند: برای سفارش تبدیل‌شده به فاکتور «فاکتور»، در غیر این صورت «پیش فاکتور»
  const previewTitle = orderStatus === "فاکتور" ? "فاکتور" : "پیش فاکتور"

  // رفرنس‌های مودال خدمات — برای جابجایی با اینتر
  const svcTitleRef = useRef<HTMLSelectElement>(null)
  const svcUnitRef = useRef<HTMLSelectElement>(null)
  const svcCountRef = useRef<HTMLInputElement>(null)
  const svcUnitQuantityRef = useRef<HTMLInputElement>(null)
  const svcDiameterRef = useRef<HTMLInputElement>(null)
  const svcLengthCountRef = useRef<HTMLInputElement>(null)
  const svcWidthCountRef = useRef<HTMLInputElement>(null)
  const svcUnitPriceRef = useRef<HTMLInputElement>(null)
  const serviceSearchRef = useRef<HTMLInputElement>(null)

  const calculatedTotalQuantity = useMemo(() => items.reduce((sum, item) => sum + (parseFloat(item.quantity) || 0), 0), [items])
  // متراژ و محیط کل: تا سه رقم اعشار و بدون گرد کردن
  const calculatedTotalMeterage = useMemo(() => fmt3(items.reduce((sum, item) => sum + (parseFloat(item.meterage) || 0), 0)), [items])
  const calculatedTotalPerimeter = useMemo(() => fmt3(items.reduce((sum, item) => sum + (parseFloat(item.perimeter) || 0), 0)), [items])
  const grandTotal = useMemo(() => items.reduce((sum, item) => sum + parsePrice(item.totalPrice), 0), [items])

  const discountAmount = hasDiscount
    ? discountMode === "manual"
      ? parsePrice(manualDiscountAmount)
      : Math.round((grandTotal * discountPercent) / 100)
    : 0
  const discountDisplayPercent = grandTotal > 0 ? ((discountAmount / grandTotal) * 100).toFixed(1) : "0"
  const totalAfterDiscount = grandTotal - discountAmount
  // اضافات (مبلغ دستی) بعد از تخفیف جمع می‌شود و مشمول ارزش افزوده هم هست
  const extraAmountValue = hasExtra ? parsePrice(extraAmount) : 0
  const totalAfterExtra = totalAfterDiscount + extraAmountValue
  const vatAmount = isOfficialInvoice ? Math.round(totalAfterExtra * 0.1) : 0
  // فقط بخش اعشاری مبلغ نهایی حذف می‌شود (برش)؛ محاسبات دست‌نخورده است
  const finalTotal = Math.floor(totalAfterExtra + vatAmount)

  // حساب پیش‌فرض همان قبلی است: فاکتور رسمی → حساب شرکت، غیررسمی → حساب مجتبی خاجی
  const defaultDepositAccount = useMemo(() => {
    if (!depositAccounts.length) return null
    if (isOfficialInvoice) {
      return (
        depositAccounts.find((a) => (a.ownerName || "").includes("صنایع اخوان شیشه خواجوی")) ||
        depositAccounts.find((a) => (a.name || "").includes("صنایع اخوان")) ||
        depositAccounts[0]
      )
    }
    return (
      depositAccounts.find((a) => (a.name || "").trim() === "پارسیان مجتبی خاجی") ||
      depositAccounts.find((a) => (a.ownerName || "").includes("مجتبی خاجی")) ||
      depositAccounts[0]
    )
  }, [depositAccounts, isOfficialInvoice])
  const selectedDepositAccount =
    depositAccounts.find((a) => a.id === depositAccountId) || defaultDepositAccount

  const quantityMismatch = manualTotalQuantity !== "" && Number(manualTotalQuantity) !== calculatedTotalQuantity
  const meterageMismatch = manualTotalMeterage !== "" && Number(manualTotalMeterage) !== Number(calculatedTotalMeterage)

  // لیست نهایی مشتریان فرم سفارش: نسخه‌ی ذخیره‌شده در دیتابیس (ویرایش‌شده/جدید)
  // بر نسخه‌ی قدیمی فایل seed اولویت دارد تا نام و شماره‌ی به‌روز نمایش داده شود
  const allCustomers = useMemo(() => {
    if (!dbCustomers.length) return customersList
    const dbCodes = new Set(dbCustomers.map((c) => c.normalizedCode).filter(Boolean))
    const dbNames = new Set(dbCustomers.map((c) => c.normalizedName))
    const seedRest = customersList.filter(
      (c) =>
        !(c.normalizedCode && dbCodes.has(c.normalizedCode)) &&
        !dbNames.has(c.normalizedName)
    )
    return [...dbCustomers, ...seedRest]
  }, [dbCustomers])

  const filteredCustomers = useMemo(() => {
    const q = normalizeText(customerSearch.trim())
    if (!q) return allCustomers.slice(0, 8)
    // همه‌ی کلمه‌های تایپ‌شده باید در نام یا کد باشند (ترتیب مهم نیست: «حسینی علی» = «علی حسینی»)
    // و به‌جای ۱۲ مورد، همه‌ی نتایج (تا ۳۰۰ مورد) در لیست اسکرول‌دار نمایش داده می‌شوند
    const tokens = q.split(/\s+/).filter(Boolean)
    return allCustomers
      .filter((c) => tokens.every((t) => c.normalizedName.includes(t) || c.normalizedCode.includes(t)))
      .slice(0, 300)
  }, [customerSearch, allCustomers])

  // کدی که کنار «نام مشتری» نمایش داده می‌شود: اگر از لیست انتخاب شده همان؛ وگرنه (مثلاً در حالت
  // ویرایش یا بازیابی پیش‌نویس) از روی تطابق دقیق نام پیدا می‌شود
  const customerCodeDisplay = useMemo(() => {
    if (selectedCustomerCode) return selectedCustomerCode
    const n = normalizeText(customerName)
    if (!n) return ""
    return allCustomers.find((c) => c.normalizedName === n)?.code || ""
  }, [selectedCustomerCode, customerName, allCustomers])

  // شماره تماسی که روی پیش‌فاکتور می‌آید: اگر از لیست انتخاب شده یا از سفارش ذخیره‌شده خوانده شده همان؛
  // وگرنه از روی تطابق دقیق نام پیدا می‌شود
  const customerPhoneDisplay = useMemo(() => {
    if (customerPhone) return customerPhone
    const n = normalizeText(customerName)
    if (!n) return ""
    return allCustomers.find((c) => c.normalizedName === n)?.phone || ""
  }, [customerPhone, customerName, allCustomers])

  // جستجوی کالا با تأخیر کوتاه (debounce) اجرا می‌شود تا حین تایپ سریع،
  // فیلترکردن ۷۵۰۰+ ردیف روی هر keystroke اجرا نشود و صفحه کند نشود
  const [debouncedProductQuery, setDebouncedProductQuery] = useState("")
  useEffect(() => {
    const t = setTimeout(() => setDebouncedProductQuery(newProduct), 120)
    return () => clearTimeout(t)
  }, [newProduct])

  // جستجوی کالا از فایل اکسل: نام و کوئری هر دو نرمال می‌شوند (حروف عربی/فارسی
  // و ارقام یکسان‌سازی می‌شوند)، سپس کوئری به کلمات تقسیم می‌شود و هر کالایی
  // که همه‌ی کلمات را در نام یا کدش داشته باشد match می‌شود — مستقل از ترتیب
  // کلمات، پس "6 میل" هم مثل "میل 6" کار می‌کند و همه‌ی شیشه/آینه‌های 6 میل را می‌آورد.
  // اگر کل کوئری فقط رقم باشد (مثلاً «4»)، ابتدا به‌عنوان جستجوی «ضخامت» در نظر گرفته
  // می‌شود: فقط کالاهایی که آن عدد را دقیقاً به‌صورت «X میل» در نامشان دارند برگردانده
  // می‌شوند (تا همه‌ی شیشه/آینه‌های ۴ میل بیایند، نه هر کالایی که رقم ۴ در کد یا نامش
  // باشد). اگر با این روش نتیجه‌ای پیدا نشد، به جستجوی معمولیِ زیررشته‌ای برمی‌گردیم.
  const filteredProducts = useMemo(() => {
    const raw = debouncedProductQuery.trim()
    // خط تولید «اجرتی»: فقط کالاهایی که در نامشان «اجرتی» دارند
    const isAjratiLine = normalizeText(productionLine) === normalizeText("اجرتی")
    const baseList = isAjratiLine ? productsList.filter((p) => normalizeText(p.name).includes("اجرتی")) : productsList
    if (!raw) {
      const sortedBase = [...baseList].sort((a, b) => {
        const ua = productUsage[normalizeText(a.name).replace(/\s+/g, " ")] || 0
        const ub = productUsage[normalizeText(b.name).replace(/\s+/g, " ")] || 0
        if (ub !== ua) return ub - ua
        return a.name.length - b.name.length
      })
      return sortedBase.slice(0, 8)
    }

    const normalizedQuery = normalizeText(raw)
    const tokens = normalizedQuery.split(/\s+/).filter(Boolean)
    const isNumericQuery = /^[0-9]+(\.[0-9]+)?$/.test(normalizedQuery)

    if (isNumericQuery) {
      const escaped = normalizedQuery.replace(/\./g, "\\.")
      // عدد باید یک «واحد» مستقل باشد (نه بخشی از عدد بزرگ‌تر) و بلافاصله «میل» بیاید
      const thicknessRegex = new RegExp(`(^|[^0-9.])${escaped}\\s*میل`)
      const thicknessMatches = baseList.filter((p) => thicknessRegex.test(p.normalizedName))
      if (thicknessMatches.length) {
        return thicknessMatches
          .sort((a, b) => {
            const ua = productUsage[normalizeText(a.name).replace(/\s+/g, " ")] || 0
            const ub = productUsage[normalizeText(b.name).replace(/\s+/g, " ")] || 0
            if (ub !== ua) return ub - ua
            const aStarts = a.normalizedCode.startsWith(normalizedQuery) ? 0 : 1
            const bStarts = b.normalizedCode.startsWith(normalizedQuery) ? 0 : 1
            if (aStarts !== bStarts) return aStarts - bStarts
            return a.name.length - b.name.length
          })
          .slice(0, 40)
      }
    }

    const results = baseList.filter((p) =>
      tokens.every(
        (t) => p.normalizedName.includes(t) || p.normalizedCode.includes(t)
      )
    )

    results.sort((a, b) => {
      const ua = productUsage[normalizeText(a.name).replace(/\s+/g, " ")] || 0
      const ub = productUsage[normalizeText(b.name).replace(/\s+/g, " ")] || 0
      if (ub !== ua) return ub - ua
      if (isNumericQuery) {
        const aStarts = a.normalizedCode.startsWith(normalizedQuery) ? 0 : 1
        const bStarts = b.normalizedCode.startsWith(normalizedQuery) ? 0 : 1
        if (aStarts !== bStarts) return aStarts - bStarts
      }
      return a.name.length - b.name.length
    })

    return results.slice(0, 20)
  }, [debouncedProductQuery, productionLine, productUsage])

  useEffect(() => {
    const t = setTimeout(() => setDebouncedBulkQuery(bulkProduct), 120)
    return () => clearTimeout(t)
  }, [bulkProduct])
  const filteredBulkProducts = useMemo(() => {
    if (!showBulkModal || !debouncedBulkQuery.trim()) return []
    const results = searchProductList(debouncedBulkQuery)
    return [...results].sort((a, b) => {
      const ua = productUsage[normalizeText(a.name).replace(/\s+/g, " ")] || 0
      const ub = productUsage[normalizeText(b.name).replace(/\s+/g, " ")] || 0
      if (ub !== ua) return ub - ua
      return a.name.length - b.name.length
    })
  }, [showBulkModal, debouncedBulkQuery, productUsage])

  // فهرست کامل توضیحات = توضیحات اضافه‌شده توسط کارشناس‌ها (اول) + لیست اولیه.
  // نسخه‌ی نرمال‌شده فقط وقتی لیست عوض شود دوباره محاسبه می‌شود (نه در هر keystroke).
  const descriptionsIndex = useMemo(() => {
    const seen = new Set<string>()
    const out: { text: string; norm: string; key: string }[] = []
    for (const text of [...customDescriptions, ...seedDescriptions]) {
      const norm = normalizeText(text)
      const key = norm.replace(/\s+/g, "")
      if (!key || seen.has(key)) continue
      seen.add(key)
      out.push({ text, norm, key })
    }
    return out
  }, [customDescriptions])

  // جستجو مثل کالاها: نرمال‌سازی حروف (ي/ی، ك/ک، ارقام) و تطبیق همه‌ی کلمات، مستقل از ترتیب
  const filteredModalDescriptions = useMemo(() => {
    const q = normalizeText(modalDescriptionSearch)
    if (!q) return descriptionsIndex.slice(0, 8).map((x) => x.text)
    const tokens = q.split(/\s+/).filter(Boolean)
    return descriptionsIndex
      .filter((x) => tokens.every((t) => x.norm.includes(t)))
      .slice(0, 30)
      .map((x) => x.text)
  }, [modalDescriptionSearch, descriptionsIndex])

  // اگر متن تایپ‌شده دقیقاً در لیست نیست، می‌شود آن را به لیست اضافه کرد
  const canAddDescription = useMemo(() => {
    const key = normalizeText(modalDescriptionSearch).replace(/\s+/g, "")
    return key.length >= 2 && !descriptionsIndex.some((x) => x.key === key)
  }, [modalDescriptionSearch, descriptionsIndex])

  // تعداد واحدِ خودکار خدمت (همه تا پنج رقم اعشار و بدون گرد کردن)
  // نکته‌ی مهم: مقدار «برای یک قطعه» حساب می‌شود و در تعداد قلم ضرب نمی‌شود.
  // ضرب در تعداد قطعات از طریق فیلد «تعداد» خدمت انجام می‌شود:
  // قیمت کل = تعداد × تعداد واحد × قیمت واحد
  const calculatedUnitQuantity = useMemo(() => {
    const item = items.find((i) => i.id === currentItemId)
    if (!item && svcUnit !== "ابعاد دایره") return ""

    const l = parseFloat(item?.length || "0") || 0
    const w = parseFloat(item?.width || "0") || 0

    if (svcUnit === "مترمربع") {
      // مساحت یک قطعه
      return fmt3((l * w) / 10000)
    }

    if (svcUnit === "محیط") {
      // محیط یک قطعه؛ برای «تراش دورو/دو رو» دو برابر (دو سمت)
      const base = (2 * (l + w)) / 100
      return fmt3(base * (isDoroService(svcTitle) ? 2 : 1))
    }

    if (svcUnit === "چند طول چند عرض") {
      const lCount = parseFloat(svcLengthCount) || 0
      const wCount = parseFloat(svcWidthCount) || 0
      return fmt3(lCount * (l / 100) + wCount * (w / 100))
    }

    if (svcUnit === "ابعاد دایره") {
      const diameter = parseFloat(svcDiameter) || 0
      return fmt3((3.14 * diameter) / 100)
    }

    return ""
  }, [svcUnit, svcLengthCount, svcWidthCount, svcDiameter, svcTitle, currentItemId, items])

  const serviceTotalPreview = useMemo(() => {
    const count = parseFloat(svcCount) || 0
    // برای واحد «عددی»، اگر تعداد واحد خالی باشد ۱ حساب می‌شود
    const unitQty = resolveUnitQty(svcUnit, calculatedUnitQuantity, svcUnitQuantity)
    const price = parsePrice(svcUnitPrice)
    return (count * unitQty * price).toLocaleString("en-US")
  }, [svcCount, svcUnitQuantity, svcUnitPrice, svcUnit, calculatedUnitQuantity])

  // متراژ نمایشی در جدول اقلام: برای واحد «عددی» مساحت (طول×عرض×تعداد) نشان داده می‌شود
  // ولی مقدار ذخیره‌شده و مبنای قیمت همان تعداد قطعات است (بدون تغییر در محاسبات قبلی)
  const displayItemMeterage = (item: OrderItem) => {
    if (item.unit !== "عددی") return item.meterage
    const l = parseFloat(item.length) || 0
    const w = parseFloat(item.width) || 0
    const q = parseFloat(item.quantity) || 0
    if (l > 0 && w > 0 && q > 0) return fmt3((l * w * q) / 10000)
    return ""
  }

  // پیش‌نمایش زنده‌ی قیمت کل در فرم افزودن/ویرایش قلم
  const newItemPreviewTotal = useMemo(() => {
    const d = normalizeDims(newLength, newWidth)
    const calc = calculate(d.length, d.width, newQuantity || "1", newUnit)
    const meterage = parseFloat(calc.meterage) || 0
    const price = parsePrice(newUnitPrice)
    return price && meterage ? (price * meterage).toLocaleString("en-US") : ""
  }, [newLength, newWidth, newQuantity, newUnit, newUnitPrice])

  useEffect(() => {
    if (!quantityLocked) setManualTotalQuantity(String(calculatedTotalQuantity || ""))
  }, [calculatedTotalQuantity, quantityLocked])

  useEffect(() => {
    if (!meterageLocked) setManualTotalMeterage(calculatedTotalMeterage === "0.00000" ? "" : calculatedTotalMeterage)
  }, [calculatedTotalMeterage, meterageLocked])

  useEffect(() => {
    const handleClick = () => {
      setContextMenu(null)
      setShowCustomerDropdown(false)
      setShowProductDropdown(false)
      setShowModalDescDropdown(false)
      setShowBulkProductDropdown(false)
    }
    window.addEventListener("click", handleClick)
    return () => window.removeEventListener("click", handleClick)
  }, [])

  // با باز شدن مودال خدمات، فوکوس مستقیم روی کادر جستجو می‌رود تا بدون نیاز
  // به موس بشود سریع تایپ کرد (تاخیر کوتاه چون مودال تازه mount شده)
  useEffect(() => {
    if (showServices) {
      const t = setTimeout(() => serviceSearchRef.current?.focus(), 50)
      return () => clearTimeout(t)
    }
  }, [showServices])

  // میانبرهای کیبوردی روی ردیف انتخاب‌شده‌ی جدول اقلام: F3 = خدمات، F4 = توضیحات
  // نکته: با دوبار کلیک روی ردیف، فوکوس به فیلد «نام کالا» می‌رود (برای ویرایش)، پس این میانبرها
  // باید حتی وقتی فوکوس داخل اینپوت است کار کنند (کلیدهای F چیزی تایپ نمی‌کنند).
  // وابستگی‌ها شامل items و وضعیت مودال‌ها هم هست تا هندلر همیشه آخرین state را ببیند.
  useEffect(() => {
    const handleFKeys = (e: KeyboardEvent) => {
      if (e.key !== "F3" && e.key !== "F4") return
      // جلوی رفتار پیش‌فرض مرورگر (F3 = جستجو در صفحه) همیشه گرفته شود
      e.preventDefault()
      // وقتی یکی از پنجره‌ها باز است، پنجره‌ی دیگری باز نشود
      if (showServices || showDescriptionModal || showInstallModal || showInvoice || copyModal || showBulkModal) return
      // ردیف انتخاب‌شده؛ اگر انتخابی نیست (یا حذف شده) آخرین قلم لیست
      const target = items.find((i) => i.id === selectedItemId) ?? items[items.length - 1]
      if (!target) return
      if (e.key === "F3") openServices(target.id)
      else openDescriptionModal(target.id)
    }
    window.addEventListener("keydown", handleFKeys)
    return () => window.removeEventListener("keydown", handleFKeys)
  }, [selectedItemId, items, showServices, showDescriptionModal, showInstallModal, showInvoice, copyModal, showBulkModal])

  const isOrderInfoComplete =
    customerName.trim() !== "" &&
    productionLine !== "" &&
    customerGroup !== "" &&
    priority !== "" &&
    orderDate !== null &&
    deliveryDate !== null

  const formatPrice = (value: string | number) => {
    const num = typeof value === "string" ? parsePrice(value) : value
    if (isNaN(num) || num === 0) return ""
    return num.toLocaleString("en-US")
  }

  // متراژ و محیط: تا سه رقم اعشار و بدون گرد کردن
  function calculate(length: string, width: string, quantity: string, unit: string) {
    const l = parseFloat(length) || 0
    const w = parseFloat(width) || 0
    const q = parseFloat(quantity) || 1
    let meterage = 0
    let perimeter = 0
    if (unit === "مترمربع") {
      meterage = ((l * w) / 10000) * q
      perimeter = ((2 * (l + w)) / 100) * q
    } else if (unit === "مترطول") {
      meterage = (l / 100) * q
      perimeter = (l / 100) * q
    } else {
      meterage = q
    }
    return { meterage: meterage ? fmt3(meterage) : "", perimeter: perimeter ? fmt3(perimeter) : "" }
  }

  // به‌صورت عمومی روی یک رفرنس فوکوس می‌کند؛ اگر رفرنس یک اینپوت/سلکت باشد مستقیم فوکوس می‌شود
  // و اگر یک کادر دربردارنده باشد (مثلاً دور DatePicker) اینپوت داخلی‌اش پیدا و فوکوس می‌شود
  const focusRef = (ref: React.RefObject<any>) => {
    const el = ref.current
    if (!el) return
    const tag = el.tagName
    if (typeof el.focus === "function" && (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA" || tag === "BUTTON")) {
      el.focus()
      return
    }
    if (el.querySelector) {
      const inner = el.querySelector("input, select, textarea, button")
      inner?.focus()
    }
  }

  const handleEnter = (e: React.KeyboardEvent, nextRef: React.RefObject<any>) => {
    if (e.key === "Enter") {
      e.preventDefault()
      focusRef(nextRef)
    }
  }

  // دستگیره‌ی بین دو ستون اصلی: با کشیدن به چپ/راست عرض دو ستون تغییر می‌کند
  const startPanelsResize = (e: React.MouseEvent) => {
    e.preventDefault()
    isResizingPanelsRef.current = true
    document.body.style.cursor = "col-resize"
    document.body.style.userSelect = "none"
  }

  /** تغییر عرض و ارتفاع هر کادر با کشیدن گوشه‌ی پایین-چپ */
  const startCardWidthResize = (key: string) => (e: React.PointerEvent) => {
    e.preventDefault()
    e.stopPropagation()
    const card = e.currentTarget.parentElement as HTMLElement | null
    if (!card) return
    const wrap = card.parentElement
    const startX = e.clientX
    const startY = e.clientY
    const startRect = card.getBoundingClientRect()
    const startW = startRect.width
    const startH = startRect.height
    const maxW = wrap ? wrap.getBoundingClientRect().width : startW
    const onMove = (ev: PointerEvent) => {
      // صفحه RTL است؛ کشیدن به چپ عرض را بیشتر می‌کند
      const nextW = Math.min(maxW, Math.max(260, startW + (startX - ev.clientX)))
      const nextH = Math.max(120, startH + (ev.clientY - startY))
      const roundedW = Math.round(nextW)
      const roundedH = Math.round(nextH)
      card.style.width = `${roundedW}px`
      card.style.height = `${roundedH}px`
      setCardWidths((prev) => ({ ...prev, [key]: roundedW }))
      setCardHeights((prev) => ({ ...prev, [key]: roundedH }))
    }
    const onUp = () => {
      document.body.style.cursor = ""
      document.body.style.userSelect = ""
      window.removeEventListener("pointermove", onMove)
      window.removeEventListener("pointerup", onUp)
    }
    document.body.style.cursor = "nwse-resize"
    document.body.style.userSelect = "none"
    window.addEventListener("pointermove", onMove)
    window.addEventListener("pointerup", onUp)
  }

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isResizingPanelsRef.current || !mainPanelsRef.current) return
      const rect = mainPanelsRef.current.getBoundingClientRect()
      // چون کادر راست (اطلاعات سفارش) اول در DOM است و صفحه RTL است،
      // فاصله از لبه‌ی راست کانتینر معیار درصد عرض آن است
      const percentFromRight = ((rect.right - e.clientX) / rect.width) * 100
      const clamped = Math.min(75, Math.max(30, percentFromRight))
      setFormPanelWidth(clamped)
    }
    const handleMouseUp = () => {
      if (!isResizingPanelsRef.current) return
      isResizingPanelsRef.current = false
      document.body.style.cursor = ""
      document.body.style.userSelect = ""
    }
    window.addEventListener("mousemove", handleMouseMove)
    window.addEventListener("mouseup", handleMouseUp)
    return () => {
      window.removeEventListener("mousemove", handleMouseMove)
      window.removeEventListener("mouseup", handleMouseUp)
    }
  }, [])

  // در مودال خدمات، بسته به واحد انتخابی، فیلد بعدی برای اینتر متفاوت است
  const svcCountNextRef = () => {
    if (svcUnit === "ابعاد دایره") return svcDiameterRef
    if (svcUnit === "چند طول چند عرض") return svcLengthCountRef
    if (svcUnit === "مترمربع" || svcUnit === "محیط") return svcUnitPriceRef
    return svcUnitQuantityRef
  }

  const selectCustomer = (c: { name: string; group: string; code: string; phone?: string }) => {
    setCustomerName(c.name)
    setCustomerSearch(c.name)
    setSelectedCustomerCode(c.code || "")
    setCustomerPhone(c.phone || "")
    setCustomerGroup(c.group as any)
    setShowCustomerDropdown(false)
  }

  // انتخاب یک کالا از نتایج جستجو (چه با کلیک موس، چه با اینتر از کیبورد) — در هر
  // دو حالت بلافاصله فوکوس به «قیمت واحد» می‌رود تا بدون نیاز به موس، مستقیم قیمت تایپ شود
  const selectProduct = (p: { name: string; code: string; price?: number }) => {
    setNewProduct(p.name)
    setNewProductCode(p.code)
    setDebouncedProductQuery(p.name)
    // قیمت شیشه/آینه بر اساس گروه مشتری (همکار=A، نقدی=B). کالای اجرتی قیمت کالا ندارد.
    const groupPrice = getGlassPriceByGroup(p.name, customerGroup)
    const basePrice = typeof groupPrice === "number" && groupPrice > 0 ? groupPrice : (p.price || 0)
    // کالاهای «اجرتی…» اگر قیمتی ندارند، به‌صورت پیش‌فرض قیمت واحد = ۰ می‌شوند (قابل ویرایش)
    const isRentalProduct = normalizeText(p.name).startsWith("اجرتی")
    setNewUnitPrice(basePrice > 0 ? formatWithCommas(String(Math.round(basePrice))) : isRentalProduct ? "0" : "")
    setShowProductDropdown(false)
    setProductActiveIndex(0)
    setTimeout(() => {
      unitPriceRef.current?.focus()
      unitPriceRef.current?.select()
    }, 0)
  }

  // انتخاب عنوان خدمت: اگر برای این خدمت و ضخامتِ شیشه‌ی همین قلم قیمتی ثبت شده باشد،
  // خودکار در «قیمت واحد» خدمت گذاشته می‌شود (در غیر این‌صورت خالی می‌ماند و دستی نوشته می‌شود)
  const pickService = (name: string) => {
    setSvcTitle(name)
    // اگر نام خدمت به شکل «دو طول و یک عرض…» باشد، واحد خودکار روی «چند طول چند عرض»
    // می‌رود و تعداد طول/عرض از همان نام پر می‌شود (بدون نیاز به ورود دستی)
    const dims = parseServiceDimensions(name)
    if (dims) {
      setSvcUnit("چند طول چند عرض")
      setSvcLengthCount(dims.length > 0 ? String(dims.length) : "")
      setSvcWidthCount(dims.width > 0 ? String(dims.width) : "")
    } else {
      // خدمت بدون اشاره به طول/عرض: شمارنده‌ها به مقدار پیش‌فرض پنجره برگردند
      setSvcLengthCount("1")
      setSvcWidthCount("1")
    }
    const svc = name ? servicesByName.get(name) : undefined
    const item = items.find((i) => i.id === currentItemId)
    const thickness = item ? getThicknessFromName(item.productName) : ""
    const isAjratiCtx = normalizeText(productionLine) === normalizeText("اجرتی") || normalizeText(item?.productName || "").startsWith("اجرتی")
    // اجرتی: لیست A ندارد، خدمات همیشه لیست B. غیر اجرتی: همکار=A، نقدی=B.
    const price = getServicePriceByGroup(name, thickness, customerGroup, svc?.prices || undefined, isAjratiCtx)
    setSvcUnitPrice(price > 0 ? formatWithCommas(String(Math.round(price))) : "")
  }

  // شروع ویرایش یک قلم موجود (دوبار کلیک روی ردیف جدول، مشابه رفتار ویرایش خدمات)
  const startEditItem = (item: OrderItem) => {
    setEditingItemId(item.id)
    setNewProduct(item.productName)
    setNewProductCode(item.productCode || "")
    setNewInstallCode(item.installCode)
    setNewUnit(item.unit)
    setNewLength(item.length)
    setNewWidth(item.width)
    setNewQuantity(item.quantity)
    setNewUnitPrice(item.unitPrice)
    productRef.current?.focus()
  }

  const cancelEditItem = () => {
    setEditingItemId(null)
    setNewProduct("")
    setNewProductCode("")
    setNewInstallCode("")
    setNewLength("")
    setNewWidth("")
    setNewQuantity("")
    setNewUnitPrice("")
  }

  // مقدار پیش‌فرض فیلد «تعداد» در مودال خدمات = تعداد قطعات همان قلم
  // (تا فرمول «تعداد × تعداد واحد × قیمت واحد» برای مشتری قابل فهم باشد)
  const defaultSvcCount = () => {
    const it = items.find((i) => i.id === currentItemId)
    return String(parseFloat(it?.quantity || "1") || 1)
  }

  // اسکیپ = انصراف، بدون نیاز به موس؛ به‌ترتیب اولویت: منوها/دراپ‌داون‌های باز، سپس مودال‌ها،
  // سپس ویرایش خدمت درون مودال خدمات، سپس خود مودال خدمات، و در نهایت ویرایش قلم در جدول اصلی
  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return

      if (showCustomerDropdown) {
        setShowCustomerDropdown(false)
        return
      }
      if (showProductDropdown) {
        setShowProductDropdown(false)
        return
      }
      if (showModalDescDropdown) {
        setShowModalDescDropdown(false)
        return
      }
      if (contextMenu) {
        setContextMenu(null)
        return
      }
      if (showBulkProductDropdown) {
        setShowBulkProductDropdown(false)
        return
      }
      if (showBulkModal) {
        setShowBulkModal(false)
        return
      }
      if (copyModal) {
        setCopyModal(null)
        setCopyTargetIds([])
        return
      }
      // پاپ‌آپ آرم استاندارد (روی مودال خدمات باز می‌شود، پس قبل از آن بسته شود)
      if (showLogoModal) {
        setShowLogoModal(false)
        return
      }
      if (showDescriptionModal) {
        setShowDescriptionModal(false)
        return
      }
      if (showInstallModal) {
        setShowInstallModal(false)
        if (!installDate) setHasInstallation(false)
        return
      }
      if (showInvoice) {
        setShowInvoice(false)
        return
      }
      if (showServices) {
        if (editingServiceId) {
          setEditingServiceId(null)
          setSvcTitle("")
          setSvcCount(defaultSvcCount())
          setSvcUnitQuantity("")
          setSvcUnitPrice("")
          setSvcLengthCount("1")
          setSvcWidthCount("1")
        } else {
          setShowServices(false)
        }
        return
      }
      if (editingItemId) {
        cancelEditItem()
        return
      }
      // هیچ مودال/دراپ‌داونی باز نیست و ویرایش قلمی هم در جریان نیست:
      // اگر فوکوس روی یکی از فیلدهای فرم (مثلاً بخش «اطلاعات سفارش») است، ابتدا فقط از آن خارج شود؛
      // و اگر از قبل هیچ فیلدی فوکوس ندارد (یعنی اسکیپ دوباره زده شده)، از کل صفحه خارج شویم
      const active = document.activeElement as HTMLElement | null
      if (active && active !== document.body && typeof active.blur === "function") {
        active.blur()
        return
      }
      router.push("/order")
    }
    window.addEventListener("keydown", handleEscape)
    return () => window.removeEventListener("keydown", handleEscape)
  }, [
    showCustomerDropdown,
    showProductDropdown,
    showModalDescDropdown,
    contextMenu,
    showBulkModal,
    showBulkProductDropdown,
    copyModal,
    showLogoModal,
    showDescriptionModal,
    showInstallModal,
    installDate,
    showInvoice,
    showServices,
    editingServiceId,
    editingItemId,
    items,
    currentItemId,
    router,
  ])

  const saveItem = () => {
    if (!newProduct) {
      alert("نام کالا را انتخاب کنید")
      return
    }
    const qty = parseFloat(newQuantity) || 1
    const price = parsePrice(newUnitPrice)
    // طول همیشه بزرگ‌تر و عرض کوچک‌تر ذخیره می‌شود
    const { length: dimLength, width: dimWidth } = normalizeDims(newLength, newWidth)

    if (editingItemId) {
      // ویرایش قلم موجود
      const calc = calculate(dimLength, dimWidth, String(qty), newUnit)
      const meterage = parseFloat(calc.meterage) || 0
      setItems((prev) =>
        prev.map((item) => {
          if (item.id !== editingItemId) return item
          // وقتی ابعاد/تعداد قلم تغییر می‌کند، تعداد واحد خدمت‌های وابسته به ابعاد
          // (مترمربع، محیط، چند طول چند عرض، ابعاد دایره) و مبلغ کل آن‌ها هم بازمحاسبه شوند.
          const updatedItem = { ...item, length: dimLength, width: dimWidth, quantity: String(qty) }
          const updatedServices = (item.services || []).map((s) => {
            const unitQuantity = calcServiceUnitQty(updatedItem as any, s)
            const total = (parseFloat(s.count) || 1) * (parseFloat(unitQuantity) || 0) * parsePrice(s.unitPrice)
            return { ...s, unitQuantity, totalPrice: total ? total.toLocaleString("en-US") : "0" }
          })
          const servicesTotal = updatedServices.reduce((sum, s) => sum + parsePrice(s.totalPrice), 0)
          const basePrice = price * meterage
          return {
            ...item,
            productName: newProduct,
            productCode: newProductCode,
            installCode: newInstallCode,
            unit: newUnit,
            length: dimLength,
            width: dimWidth,
            quantity: String(qty),
            meterage: calc.meterage,
            perimeter: calc.perimeter,
            unitPrice: newUnitPrice,
            services: updatedServices,
            totalPrice: (basePrice + servicesTotal).toLocaleString("en-US"),
          }
        })
      )
      setEditingItemId(null)
    } else if (qty > 4) {
      const calc = calculate(dimLength, dimWidth, String(qty), newUnit)
      const meterage = parseFloat(calc.meterage) || 0
      const newId = Date.now()
      setSelectedItemId(newId)
      setItems([...items, {
        id: newId,
        productName: newProduct,
        productCode: newProductCode,
        installCode: newInstallCode,
        unit: newUnit,
        length: dimLength,
        width: dimWidth,
        quantity: String(qty),
        meterage: calc.meterage,
        perimeter: calc.perimeter,
        unitPrice: newUnitPrice,
        totalPrice: price ? (price * meterage).toLocaleString("en-US") : "",
        description: "",
        services: [],
        flagged: false,
      }])
    } else {
      const newItems: OrderItem[] = []
      const baseId = Date.now()
      for (let i = 0; i < qty; i++) {
        const calc = calculate(dimLength, dimWidth, "1", newUnit)
        const meterage = parseFloat(calc.meterage) || 0
        newItems.push({
          id: baseId + i,
          productName: newProduct,
          productCode: newProductCode,
          installCode: newInstallCode,
          unit: newUnit,
          length: dimLength,
          width: dimWidth,
          quantity: "1",
          meterage: calc.meterage,
          perimeter: calc.perimeter,
          unitPrice: newUnitPrice,
          totalPrice: price ? (price * meterage).toLocaleString("en-US") : "",
          description: "",
          services: [],
          flagged: false,
        })
      }
      if (newItems.length) setSelectedItemId(newItems[newItems.length - 1].id)
      setItems([...items, ...newItems])
    }

    // نام کالا و قیمت واحد ثابت می‌مانند تا بتوان چند قلم از همان کالا ثبت کرد
    setNewInstallCode("")
    setNewLength("")
    setNewWidth("")
    setNewQuantity("")
    setLengthError(false)
    lengthRef.current?.focus()
  }

  const removeItem = (id: number) => setItems(items.filter((item) => item.id !== id))

  // کپی کامل یک سطر (همه‌ی جزئیات: ابعاد، کد نصب، توضیحات، خدمات و استپ)
  // بلافاصله بعد از همان ردیف اضافه می‌شود تا جای قلم مشخص باشد.
  const duplicateItem = (id: number) => {
    setItems((prev) => {
      const idx = prev.findIndex((item) => item.id === id)
      if (idx === -1) return prev
      const src = prev[idx]
      const copy: OrderItem = {
        ...src,
        id: Date.now() + Math.random(),
        services: src.services.map((s) => ({ ...s, id: Date.now() + Math.random() })),
      }
      const next = [...prev]
      next.splice(idx + 1, 0, copy)
      return next
    })
  }

  const toggleItemFlag = (id: number) => {
    setItems((prev) => prev.map((item) => (item.id === id ? { ...item, flagged: !item.flagged } : item)))
  }

  // حذف سریع همه‌ی خدمات یک قلم از داخل جدول (بدون باز کردن مودال خدمات)
  const clearItemServices = (id: number) => {
    setItems((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item
        const basePrice = parsePrice(item.unitPrice) * (parseFloat(item.meterage) || 0)
        return { ...item, services: [], totalPrice: basePrice ? basePrice.toLocaleString("en-US") : "" }
      })
    )
  }

  // حذف سریع توضیحات یک قلم از داخل جدول
  const clearItemDescription = (id: number) => {
    setItems((prev) => prev.map((item) => (item.id === id ? { ...item, description: "" } : item)))
  }

  const handleMapUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files
    if (!files?.length) return

    try {
      for (const file of Array.from(files)) {
        const form = new FormData()
        form.append("file", file)

        const res = await fetch("/api/upload", {
          method: "POST",
          body: form,
        })
        const data = await res.json()
        if (!res.ok) {
          alert(data.error || `خطا در آپلود ${file.name}`)
          continue
        }

        const isPdf =
          file.type === "application/pdf" ||
          file.name.toLowerCase().endsWith(".pdf") ||
          String(data.type || "").includes("pdf")

        setMapImages((prev) => [
          ...prev,
          {
            id: Date.now() + Math.random(),
            name: data.name || file.name,
            url: data.url, // آدرس دائمی روی سرور
            type: isPdf ? "pdf" : "image",
          },
        ])
      }
    } catch (err) {
      console.error(err)
      alert("خطا در آپلود فایل")
    } finally {
      e.target.value = ""
    }
  }

  const removeMapImage = (id: number) => {
    setMapImages((prev) => prev.filter((i) => i.id !== id))
  }

  const rotateMapImage = (id: number, delta: number) => {
    setMapImages((prev) =>
      prev.map((m) =>
        m.id === id
          ? { ...m, rotation: ((((m.rotation || 0) + delta) % 360) + 360) % 360 }
          : m
      )
    )
  }

  /** چرخش در پیش‌نمایش تمام‌صفحه؛ همان چرخش روی تصویر نقشه‌ی همان فایل ذخیره می‌شود */
  const rotatePreview = (delta: number) => {
    const f = previewFile
    if (!f) return
    const m = mapImages.find((x) => x.url === f.url)
    if (m) rotateMapImage(m.id, delta)
    setPreviewFile({ ...f, rotation: ((((f.rotation || 0) + delta) % 360) + 360) % 360 })
  }

  const openServices = (id: number) => {
    const item = items.find((i) => i.id === id)
    setCurrentItemId(id)
    setTempServices(item?.services || [])
    setSvcTitle("")
    setSvcUnit("محیط")
    // «تعداد» پیش‌فرض = تعداد قطعات این قلم (چون currentItemId هنوز set نشده، مستقیم از item می‌خوانیم)
    setSvcCount(String(parseFloat(item?.quantity || "1") || 1))
    setSvcUnitQuantity("")
    setSvcUnitPrice("")
    setSvcLengthCount("1")
    setSvcWidthCount("1")
    setServiceSearch("")
    setServiceActiveIndex(0)
    setEditingServiceId(null)
    setShowLogoModal(false)
    setShowServiceMap(false)
    setShowServices(true)
    setSvcDiameter("")
  }

  // chosenNote: توضیح تکمیلی انتخاب‌شده در پاپ‌آپ (فقط برای «اجرت سکوریت»). اگر خدمت
  // «اجرت سکوریت» باشد و هنوز انتخابی نشده، ابتدا پاپ‌آپ باز می‌شود و ثبت واقعی بعد از انتخاب انجام می‌شود.
  const addOrUpdateService = (chosenNote?: string) => {
    if (!svcTitle) {
      alert("خدمت را انتخاب کنید")
      return
    }
    if (isSecurityWage(svcTitle) && chosenNote === undefined) {
      setShowLogoModal(true)
      return
    }
    if (needsInstallLocation(svcTitle) && chosenNote === undefined) {
      setShowInstallLocationModal(true)
      return
    }
    const count = parseFloat(svcCount) || 1
    // برای واحد «عددی»، اگر تعداد واحد خالی باشد ۱ حساب می‌شود (تا مبلغ صفر نشود)
    const unitQty = resolveUnitQty(svcUnit, calculatedUnitQuantity, svcUnitQuantity)
    const price = parsePrice(svcUnitPrice)
    const total = count * unitQty * price
    const serviceData: ServiceItem = {
      id: editingServiceId || Date.now(),
      title: svcTitle,
      unit: svcUnit,
      count: svcCount,
      unitQuantity: autoUnits.includes(svcUnit)
        ? calculatedUnitQuantity // همیشه مقدار محاسبه‌شده ذخیره شود
        : svcUnit === "عددی" && !svcUnitQuantity.trim()
          ? "1"
          : svcUnitQuantity,
      unitPrice: svcUnitPrice,
      totalPrice: total ? total.toLocaleString("en-US") : "0",
      lengthCount: svcLengthCount,
      widthCount: svcWidthCount,
      note: isSecurityWage(svcTitle)
        ? chosenNote
        : needsInstallLocation(svcTitle)
          ? chosenNote
          : "",
    }
    if (editingServiceId) {
      setTempServices(tempServices.map((s) => (s.id === editingServiceId ? serviceData : s)))
    } else {
      setTempServices([...tempServices, serviceData])
    }
    setEditingServiceId(null)
    setSvcTitle("")
    setSvcCount(defaultSvcCount())
    setSvcUnitQuantity("")
    setSvcUnitPrice("")
    setSvcLengthCount("1")
    setSvcWidthCount("1")
    // بعد از ثبت هر خدمت، فوکوس به کادر جستجو برمی‌گردد تا بدون نیاز به موس
    // بشود بلافاصله «سختی کار» بعدی را جستجو کرد
    setServiceSearch("")
    setServiceActiveIndex(0)
    serviceSearchRef.current?.focus()
  }

  const removeService = (id: number) => setTempServices(tempServices.filter((s) => s.id !== id))

  const saveServices = () => {
    if (!currentItemId) return
    // اصلاح خدمات «عددی»ِ قبلی که تعداد واحدشان خالی مانده و مبلغشان صفر ذخیره شده بود
    const fixedServices = tempServices.map((s) => {
      if (s.unit === "عددی" && !String(s.unitQuantity || "").trim()) {
        const total = (parseFloat(s.count) || 1) * parsePrice(s.unitPrice)
        return { ...s, unitQuantity: "1", totalPrice: total ? total.toLocaleString("en-US") : "0" }
      }
      return s
    })
    setItems((prev) =>
      prev.map((item) => {
        if (item.id !== currentItemId) return item
        const basePrice = parsePrice(item.unitPrice) * (parseFloat(item.meterage) || 0)
        const servicesTotal = fixedServices.reduce((sum, s) => sum + parsePrice(s.totalPrice), 0)
        return { ...item, services: fixedServices, totalPrice: (basePrice + servicesTotal).toLocaleString("en-US") }
      })
    )
    setShowServices(false)
  }

  // ===== کپی انتخابی خدمات/توضیحات/کد نصب به قطعات دیگر =====
  const openCopyModal = (type: "services" | "description" | "installCode", sourceId: number) => {
    const source = items.find((i) => i.id === sourceId)
    setContextMenu(null)
    if (!source) return
    if (type === "services" && source.services.length === 0) {
      alert("این قلم خدمتی ندارد")
      return
    }
    if (type === "description" && !source.description?.trim()) {
      alert("این قلم توضیحی ندارد")
      return
    }
    if (type === "installCode" && !source.installCode?.trim()) {
      alert("این قلم کد نصب ندارد")
      return
    }
    setCopyTargetIds([])
    setCopyModal({ type, sourceId })
  }

  const toggleCopyTarget = (id: number) =>
    setCopyTargetIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))

  const applyCopy = () => {
    if (!copyModal) return
    const source = items.find((i) => i.id === copyModal.sourceId)
    if (!source) return
    if (copyTargetIds.length === 0) {
      alert("حداقل یک قلم را انتخاب کنید")
      return
    }

    if (copyModal.type === "description") {
      setItems((prev) =>
        prev.map((item) => (copyTargetIds.includes(item.id) ? { ...item, description: source.description } : item))
      )
    } else if (copyModal.type === "installCode") {
      setItems((prev) =>
        prev.map((item) => (copyTargetIds.includes(item.id) ? { ...item, installCode: source.installCode } : item))
      )
    } else {
      setItems((prev) =>
        prev.map((item) => {
          if (!copyTargetIds.includes(item.id)) return item
          const copiedServices = source.services.map((s) => {
            const unitQuantity = calcServiceUnitQty(item, s)
            // برای واحدهای خودکار، «تعداد» برابر تعداد قطعات قلم مقصد می‌شود؛
            // برای واحدهای دستی همان تعداد خود خدمت حفظ می‌شود
            const count = autoUnits.includes(s.unit) ? String(parseFloat(item.quantity) || 1) : s.count
            const total = (parseFloat(count) || 1) * (parseFloat(unitQuantity) || 0) * parsePrice(s.unitPrice)
            return {
              ...s,
              id: Date.now() + Math.random(),
              count,
              unitQuantity,
              totalPrice: total ? total.toLocaleString("en-US") : "0",
            }
          })
          const basePrice = parsePrice(item.unitPrice) * (parseFloat(item.meterage) || 0)
          const mergedServices = [...(item.services || []), ...copiedServices]
          const servicesTotal = mergedServices.reduce((sum, s) => sum + parsePrice(s.totalPrice), 0)
          return { ...item, services: mergedServices, totalPrice: (basePrice + servicesTotal).toLocaleString("en-US") }
        })
      )
    }
    setCopyModal(null)
    setCopyTargetIds([])
  }

  // ===== انتخاب چندتایی و ویرایش گروهی اقلام =====
  const validSelectedIds = selectedIds.filter((id) => items.some((i) => i.id === id))
  const allItemsSelected = items.length > 0 && validSelectedIds.length === items.length

  const toggleSelectItem = (id: number) =>
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))

  const toggleSelectAllItems = () =>
    setSelectedIds(allItemsSelected ? [] : items.map((i) => i.id))

  // انتخاب همه‌ی اقلامِ هم‌نام با ردیفی که با کلیک انتخاب شده (یا اولین قلمِ تیک‌خورده)
  const selectSameNameItems = () => {
    const base =
      items.find((i) => i.id === selectedItemId) ?? items.find((i) => validSelectedIds.includes(i.id))
    if (!base) {
      alert("ابتدا روی یک ردیف کلیک کنید")
      return
    }
    const key = normalizeText(base.productName)
    setSelectedIds(items.filter((i) => normalizeText(i.productName) === key).map((i) => i.id))
  }

  const clearServicesForSelected = () => {
    if (validSelectedIds.length === 0) return
    if (!confirm(`خدمات ${validSelectedIds.length} قلم انتخاب‌شده پاک شود؟`)) return
    setItems((prev) =>
      prev.map((item) => {
        if (!validSelectedIds.includes(item.id)) return item
        const basePrice = parsePrice(item.unitPrice) * (parseFloat(item.meterage) || 0)
        return { ...item, services: [], totalPrice: basePrice ? basePrice.toLocaleString("en-US") : item.totalPrice }
      })
    )
  }

  const clearDescriptionsForSelected = () => {
    if (validSelectedIds.length === 0) return
    if (!confirm(`توضیحات ${validSelectedIds.length} قلم انتخاب‌شده پاک شود؟`)) return
    setItems((prev) =>
      prev.map((item) => (validSelectedIds.includes(item.id) ? { ...item, description: "" } : item))
    )
  }

  const openBulkModal = () => {
    if (validSelectedIds.length === 0) {
      alert("ابتدا اقلام موردنظر را با چک‌باکس ستون اول انتخاب کنید")
      return
    }
    setBulkProduct("")
    setBulkProductCode("")
    setBulkUnitPrice("")
    setBulkUnit("")
    setBulkQuantity("")
    setBulkLength("")
    setBulkWidth("")
    setBulkInstallCode("")
    setDebouncedBulkQuery("")
    setShowBulkProductDropdown(false)
    setBulkActiveIndex(0)
    setShowBulkModal(true)
  }

  const pickBulkProduct = (p: { name: string; code: string; price?: number }) => {
    setBulkProduct(p.name)
    setBulkProductCode(p.code)
    setDebouncedBulkQuery(p.name)
    const price = p.price || 0
    if (price > 0) setBulkUnitPrice(formatWithCommas(String(Math.round(price))))
    setShowBulkProductDropdown(false)
    setBulkActiveIndex(0)
    setTimeout(() => {
      bulkPriceRef.current?.focus()
      bulkPriceRef.current?.select()
    }, 0)
  }

  // اعمال تغییرات روی همه‌ی اقلام انتخاب‌شده؛ فیلد خالی = بدون تغییر
  const applyBulkEdit = () => {
    if (validSelectedIds.length === 0) return
    const fields = [bulkProduct, bulkUnitPrice, bulkUnit, bulkQuantity, bulkLength, bulkWidth, bulkInstallCode]
    if (!fields.some((v) => v.trim() !== "")) {
      alert("حداقل یکی از فیلدها را پر کنید")
      return
    }
    const dimsChanged = [bulkUnit, bulkQuantity, bulkLength, bulkWidth].some((v) => v.trim() !== "")
    setItems((prev) =>
      prev.map((item) => {
        if (!validSelectedIds.includes(item.id)) return item
        const next: OrderItem = { ...item }
        if (bulkProduct.trim()) {
          next.productName = bulkProduct.trim()
          next.productCode = bulkProductCode
        }
        if (bulkUnit.trim()) next.unit = bulkUnit
        if (bulkInstallCode.trim()) next.installCode = bulkInstallCode.trim()
        if (bulkUnitPrice.trim()) next.unitPrice = bulkUnitPrice
        if (bulkQuantity.trim()) next.quantity = String(parseFloat(bulkQuantity) || 1)
        const d = normalizeDims(
          bulkLength.trim() ? bulkLength : next.length,
          bulkWidth.trim() ? bulkWidth : next.width
        )
        next.length = d.length
        next.width = d.width

        const calc = calculate(next.length, next.width, next.quantity, next.unit)
        next.meterage = calc.meterage
        next.perimeter = calc.perimeter

        // اگر ابعاد/تعداد/واحد عوض شد، خدماتی که به ابعاد قلم وابسته‌اند دوباره محاسبه می‌شوند
        if (dimsChanged) {
          next.services = next.services.map((s) => {
            if (!autoUnits.includes(s.unit)) return s
            const unitQuantity = calcServiceUnitQty(next, s)
            const count = String(parseFloat(next.quantity) || 1)
            const total = (parseFloat(count) || 1) * (parseFloat(unitQuantity) || 0) * parsePrice(s.unitPrice)
            return { ...s, count, unitQuantity, totalPrice: total ? total.toLocaleString("en-US") : "0" }
          })
        }

        const servicesTotal = next.services.reduce((sum, s) => sum + parsePrice(s.totalPrice), 0)
        const base = parsePrice(next.unitPrice) * (parseFloat(next.meterage) || 0)
        const total = base + servicesTotal
        next.totalPrice = total ? total.toLocaleString("en-US") : ""
        return next
      })
    )
    setShowBulkModal(false)
  }

  // پاپ‌آپ توضیحات
  const DESC_SEP = " + "

  // متن ذخیره‌شده‌ی قلم → لیست توضیحات جدا (اگر کل متن خودش یک مورد از لیست باشد، تقسیم نمی‌شود)
  const parseDescriptionParts = (text: string): string[] => {
    const t = (text || "").trim()
    if (!t) return []
    const key = normalizeText(t).replace(/\s+/g, "")
    if (descriptionsIndex.some((x) => x.key === key)) return [t]
    return t.split(DESC_SEP).map((s) => s.trim()).filter(Boolean)
  }

  // توضیحات انتخاب‌شده + متنی که هنوز داخل کادر تایپ شده، به‌صورت یک متن
  const buildDescriptionText = (parts: string[], typed: string) => {
    const all = [...parts]
    const t = typed.trim()
    if (t && !all.includes(t)) all.push(t)
    return all.join(DESC_SEP)
  }

  const openDescriptionModal = (id: number) => {
    const item = items.find((i) => i.id === id)
    setCurrentDescItemId(id)
    setModalDescParts(parseDescriptionParts(item?.description || ""))
    setModalDescription("")
    setModalDescriptionSearch("")
    setShowModalDescDropdown(false)
    setShowDescriptionModal(true)
  }

  const saveDescriptionText = (text: string) => {
    if (!currentDescItemId) return
    setItems((prev) =>
      prev.map((item) => (item.id === currentDescItemId ? { ...item, description: text } : item))
    )
    setShowDescriptionModal(false)
  }

  const saveDescription = () =>
    saveDescriptionText(buildDescriptionText(modalDescParts, modalDescriptionSearch))

  // اضافه کردن یک توضیح به چیپ‌ها (بدون بستن پنجره) تا بشود چند توضیح پشت سر هم انتخاب کرد
  const addDescriptionPart = (text: string) => {
    const t = text.trim()
    if (!t) return
    setModalDescParts((prev) => (prev.includes(t) ? prev : [...prev, t]))
    setModalDescription("")
    setModalDescriptionSearch("")
    setShowModalDescDropdown(false)
    setTimeout(() => descInputRef.current?.focus(), 0)
  }

  // افزودن متن تایپ‌شده به لیست مشترک توضیحات (روی سرور ذخیره می‌شود).
  // متن نهایی (بعد از یکسان‌سازی حروف، یا همان مورد تکراریِ موجود) برگردانده می‌شود.
  const addDescriptionToList = async (): Promise<string | null> => {
    const text = modalDescriptionSearch.trim()
    if (!text || addingDescription) return null
    setAddingDescription(true)
    try {
      const res = await fetch("/api/descriptions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      })
      const data = await res.json()
      if (!res.ok) {
        alert(data.error || "خطا در ذخیره توضیحات")
        return null
      }
      if (Array.isArray(data.custom)) setCustomDescriptions(data.custom)
      setModalDescription(data.text)
      setModalDescriptionSearch(data.text)
      setShowModalDescDropdown(false)
      return data.text as string
    } catch (err) {
      console.error(err)
      alert("خطا در ارتباط با سرور")
      return null
    } finally {
      setAddingDescription(false)
    }
  }

  const handleSave = async () => {
    if (saving) return
    if (!isOrderInfoComplete) {
      alert("لطفاً ابتدا تمام فیلدهای اطلاعات سفارش را تکمیل کنید")
      return
    }
    if (items.length === 0) {
      alert("حداقل یک قلم به سفارش اضافه کنید")
      return
    }
    setSaving(true)
    try {
      const payload = {
        customerName,
        customerCode: customerCodeDisplay,
        customerPhone: customerPhoneDisplay,
        customerGroup,
        productionLine,
        priority,
        orderDate: orderDate?.format ? orderDate.format("YYYY/MM/DD") : null,
        deliveryDate: deliveryDate?.format ? deliveryDate.format("YYYY/MM/DD") : null,
        hasInstallation,
        installDate: installDate?.format ? installDate.format("YYYY/MM/DD") : null,
        installAddress,
        installPhone,
        installNotes,
        discountAmount,
        extraAmount: extraAmountValue,
        discountPercent: hasDiscount && discountMode === "percent" ? discountPercent : null,
        isOfficialInvoice,
        totalQuantity: manualTotalQuantity || calculatedTotalQuantity,
        totalMeterage: manualTotalMeterage || calculatedTotalMeterage,
        items,
        notes: "",
        // نقشه / فایل‌ها
        mapImageUrl: mapImages[0]?.url || null,
        mapImages: mapImages.map((m) => ({
          url: m.url,
          name: m.name,
          type: m.type,
          rotation: m.rotation || 0,
        })),
      }

      const response = await fetch(
        editingOrderId ? `/api/orders/${editingOrderId}` : "/api/orders",
        {
          method: editingOrderId ? "PUT" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      )
      const result = await response.json()
      if (!response.ok) {
        alert(result.error || "خطا در ذخیره سفارش")
        return
      }
      if (result.assignedOrderNumber) setOrderNumber(String(result.assignedOrderNumber))
      if (result.assignedCustomerOrderNumber) setCustomerOrderNumber(String(result.assignedCustomerOrderNumber))
      if (editingOrderId && result.order?.orderNumber) setOrderNumber(String(result.order.orderNumber))

      // ارسال مستقیم به فاکتورها: بعد از ساخت سفارش، بلافاصله با همان مسیر معمولِ تبدیل
      // به فاکتور منتقل می‌شود (سفارش تولید و پیامک ثبت فاکتور هم خودکار انجام می‌شود)
      let directInvoiceNumber = ""
      if (!editingOrderId && sendDirectToInvoice) {
        const orderId = result.order?.id
        if (!orderId) {
          alert("سفارش ذخیره شد ولی شناسه‌ی آن برنگشت؛ از لیست پیش‌فاکتورها به فاکتور تبدیل کنید.")
          router.push("/order")
          return
        }
        const convertRes = await fetch("/api/orders", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: orderId,
            status: "فاکتور",
            orderDate: payload.orderDate,
            deliveryDate: payload.deliveryDate,
          }),
        })
        const convertResult = await convertRes.json().catch(() => ({}))
        if (!convertRes.ok) {
          alert(
            `سفارش با شماره ${result.assignedOrderNumber || ""} ذخیره شد، اما ارسال مستقیم به فاکتورها انجام نشد:\n${convertResult.error || "خطای نامشخص"}\nاز لیست پیش‌فاکتورها می‌توانید آن را به فاکتور تبدیل کنید.`
          )
          router.push("/order")
          return
        }
        directInvoiceNumber = String(convertResult.order?.orderNumber || result.assignedOrderNumber || "")
      }

      // با ثبت موفق سفارش، پیش‌نویسِ محلی (جدید یا ویرایش) دیگر لازم نیست و پاک می‌شود؛
      // ذخیره‌ی خودکار هم متوقف می‌شود تا دوباره چیزی ننویسد. برای «سفارش جدید» یک نشانه هم
      // گذاشته می‌شود تا تب‌های دیگرِ باز، پیش‌نویس پاک‌شده را بازنویسی نکنند
      try {
        draftRestoredRef.current = false
        if (!copyFromId) {
          localStorage.removeItem(orderDraftKey(editId))
          if (!editId) localStorage.setItem(DRAFT_CLEARED_KEY, String(Date.now()))
        }
      } catch (err) {
        console.error(err)
      }

      if (directInvoiceNumber) {
        alert(`فاکتور با شماره ${directInvoiceNumber} ثبت شد`)
        router.push("/invoices")
        return
      }

      // بعد از ذخیره از این صفحه خارج نمی‌شویم؛ پیش‌نمایش پیش‌فاکتور باز می‌شود تا
      // کاربر همان‌جا پرینت/بررسی کند و در صورت تغییر تخفیف/رسمی/اضافات دوباره ذخیره کند.
      if (!editingOrderId && result.order?.id) {
        setEditingOrderId(result.order.id)
        if (copyFromId) setCopySourceNumber("")
      }
      if (!embedPreview) setShowInvoice(true)
    } catch (error) {
      console.error(error)
      alert("خطا در ارتباط با سرور")
    } finally {
      setSaving(false)
    }
  }

  const allFilteredServices = useMemo(() => {
    const all = Object.values(serviceCategories).flat()
    const raw = serviceSearch.trim()
    if (!raw) return all
    const normalizedQuery = normalizeText(raw)
    const tokens = normalizedQuery
      .split(/\s+/)
      .filter(Boolean)
      .filter((t) => !SERVICE_SEARCH_STOPWORDS.has(t))
    // اگر بعد از حذف کلمات بی‌اثر چیزی نماند (مثلاً فقط «و»)، به خود کوئری برمی‌گردیم
    const effectiveTokens = tokens.length ? tokens : [normalizedQuery]

    const scored: { service: (typeof all)[number]; score: number }[] = []
    for (const s of all) {
      let score = 0
      let matchedAll = true
      for (const t of effectiveTokens) {
        const nameIdx = s.normalizedName.indexOf(t)
        const codeIdx = s.normalizedCode.indexOf(t)
        if (nameIdx === -1 && codeIdx === -1) {
          matchedAll = false
          break
        }
        // شروع نام/کد و شروع کلمه، امتیاز بیشتری می‌گیرد تا «د» اول «دیاموند» را بیاورد
        if (nameIdx === 0) score += 100
        else if (nameIdx > 0) {
          score += Math.max(5, 40 - nameIdx)
          if (/[\s+،,()\-]/.test(s.normalizedName[nameIdx - 1] || "")) score += 25
        }
        if (codeIdx === 0) score += 60
        else if (codeIdx > 0) score += 10
      }
      if (!matchedAll) continue
      if (s.normalizedName.includes(normalizedQuery)) score += 20
      if (s.normalizedName.startsWith(normalizedQuery)) score += 40
      scored.push({ service: s, score })
    }

    scored.sort((a, b) => b.score - a.score)
    return scored.slice(0, 80).map((x) => x.service)
  }, [serviceSearch])

  const currentItem = items.find((i) => i.id === currentItemId)
  const currentDescItem = items.find((i) => i.id === currentDescItemId)

  // قلم مبدأ و قطعات مقصد برای مودال کپی انتخابی
  // برای جلوگیری از کپی اشتباهی روی همه‌ی قطعات، مقصدهایی که از قبل خدمات/توضیحات دارند
  // در لیست نشان داده نمی‌شوند (فقط قطعات خالی به‌عنوان مقصد باقی می‌مانند).
  const copySource = items.find((i) => i.id === copyModal?.sourceId)
  const copyTargets = useMemo(() => {
    if (!copyModal) return []
    return items.filter((i) => {
      if (i.id === copyModal.sourceId) return false
      if (copyModal.type === "description") return !i.description?.trim()
      if (copyModal.type === "installCode") return !i.installCode?.trim()
      return true
    })
  }, [items, copyModal])

  const renderCopyTargetRow = (t: (typeof items)[number]) => {
    const checked = copyTargetIds.includes(t.id)
    const hasExisting =
      copyModal?.type === "services"
        ? t.services.length > 0
        : copyModal?.type === "description"
          ? !!t.description?.trim()
          : !!t.installCode?.trim()
    return (
      <label
        key={t.id}
        className={`flex items-center gap-3 px-3 py-2.5 border-b border-teal-50 cursor-pointer hover:bg-yellow-50 ${
          checked ? "bg-teal-50" : ""
        }`}
      >
        <input
          type="checkbox"
          checked={checked}
          onChange={() => toggleCopyTarget(t.id)}
          className="w-4 h-4 accent-teal-600"
        />
        <span className="w-8 text-center text-xs font-bold text-teal-700">
          {items.findIndex((i) => i.id === t.id) + 1}
        </span>
        <span className="flex-1 truncate text-sm font-bold text-blue-900">
          <bdi>{t.productName}</bdi>
        </span>
        <span className="text-xs text-gray-600">{t.length} × {t.width}</span>
        {hasExisting && (
          <span className="rounded-md bg-amber-100 px-1.5 py-0.5 text-xs font-bold text-amber-800">
            {copyModal?.type === "services"
              ? "دارای خدمات"
              : copyModal?.type === "description"
                ? "دارای توضیحات"
                : "دارای کد نصب"}
          </span>
        )}
      </label>
    )
  }

  // محتوای پیش‌فاکتور به‌صورت یک تابع جدا تعریف شده تا بتوان
  // هم داخل مودالِ روی صفحه و هم در بلوکِ مخصوص چاپ (خارج از هر گونه
  // کانتینر با overflow-hidden یا position:fixed) از آن استفاده کرد.
  const renderInvoiceContent = () => {
    // محاسبه قیمت خالص کالا (بدون خدمات)
    const getProductOnlyPrice = (item: OrderItem) => {
      const meterage = parseFloat(item.meterage) || 0
      const unitPrice = parsePrice(item.unitPrice)
      return meterage * unitPrice
    }

    // جمع خدمات یک قلم
    const getServicesTotal = (item: OrderItem) =>
      item.services.reduce((sum, s) => sum + parsePrice(s.totalPrice), 0)

    // ========== گروه‌بندی برای حالت کلی ==========
    // کالاها: هم‌نام + هم‌واحد + هم‌قیمت در یک سطر جمع می‌شوند.
    // خدمات: در کل پیش‌فاکتور بر اساس «عنوان + واحد + قیمت واحد + توضیح تکمیلی» جمع می‌شوند
    // و هر خدمت یک سطر جدا دارد (تعداد = جمع تعداد، متراژ = جمع تعداد × تعداد واحد).
    type SummaryRow = {
      kind: "product" | "service"
      title: string
      code: string
      quantity: number
      amount: number
      unit: string
      unitPrice: number
      total: number
      descriptions: string[]
    }

    // عدد را بدون صفرهای اضافی نشان می‌دهد (۷.۵۹۶ و ۱ به‌جای ۷.۵۹۶۰۰ و ۱.۰۰۰۰۰)
    const fmtAmount = (n: number) =>
      Number.isInteger(n) ? String(n) : fmt3(n).replace(/0+$/, "").replace(/\.$/, "")

    const productRows: SummaryRow[] = []
    const serviceRows: SummaryRow[] = []
    const productMap = new Map<string, SummaryRow>()
    const serviceMap = new Map<string, SummaryRow>()

    items.forEach((item) => {
      const qty = parseFloat(item.quantity) || 0
      const meterage = parseFloat(item.meterage) || 0
      const desc = (item.description || "").trim()
      const pKey = `${item.productName}|${item.unit}|${item.unitPrice}`

      const existingP = productMap.get(pKey)
      if (existingP) {
        existingP.quantity += qty
        existingP.amount += meterage
        existingP.total += getProductOnlyPrice(item)
        if (desc && !existingP.descriptions.includes(desc)) existingP.descriptions.push(desc)
      } else {
        const row: SummaryRow = {
          kind: "product",
          title: item.productName,
          code: item.productCode,
          quantity: qty,
          amount: meterage,
          unit: item.unit,
          unitPrice: parsePrice(item.unitPrice),
          total: getProductOnlyPrice(item),
          descriptions: desc ? [desc] : [],
        }
        productMap.set(pKey, row)
        productRows.push(row)
      }

      item.services.forEach((s) => {
        const cnt = parseFloat(s.count) || 1
        const unitQty =
          s.unit === "عددی" && !String(s.unitQuantity || "").trim() ? 1 : parseFloat(s.unitQuantity) || 0
        // توضیح تکمیلی (مثلاً «با آرم استاندارد») هم جزو کلید است تا دو نوع مختلف در یک سطر ادغام نشوند
        const sKey = `${s.title}|${s.unit}|${s.unitPrice}|${s.note || ""}`

        const existingS = serviceMap.get(sKey)
        if (existingS) {
          existingS.quantity += cnt
          existingS.amount += cnt * unitQty
          existingS.total += parsePrice(s.totalPrice)
        } else {
          const row: SummaryRow = {
            kind: "service",
            title: s.title,
            code: "",
            quantity: cnt,
            amount: cnt * unitQty,
            unit: s.unit,
            unitPrice: parsePrice(s.unitPrice),
            total: parsePrice(s.totalPrice),
            descriptions: s.note ? [s.note] : [],
          }
          serviceMap.set(sKey, row)
          serviceRows.push(row)
        }
      })
    })

    // اول همه‌ی کالاها، بعد خدمات (هر خدمت در یک سطر جدا)
    const summaryRows: SummaryRow[] = [...productRows, ...serviceRows]

    // ========== حالت جزئی: مثل چاپ نرم‌افزار قبلی ==========
    // برای هر کالا (هم‌نام + هم‌واحد + هم‌قیمت) یک بلوک ساخته می‌شود:
    //   ۱) خدمات آن کالا: سطر(های) خود خدمت (جمع تعداد و متراژ همه‌ی قطعات) + در انتها
    //      سطر «مجموع» هر خدمت (فقط اگر آن خدمت بیش از یک واریانت/سطر داشته باشد)
    //   ۲) قطعاتِ کاملاً یکسان (طول/عرض/توضیحات/خدمات یکسان) در یک سطر با «تعداد» تجمیع‌شده
    //      نمایش داده می‌شوند + در انتها سطر «مجموع» کالا (فقط اگر بیش از یک سطر باقی مانده باشد)
    // نکته: اگر کل بلوک فقط یک قطعه/یک واریانت باشد، ردیف «مجموع» اضافی نمایش داده نمی‌شود
    // چون با خود همان یک سطر یکی است.
    type DetailVariant = {
      quantity: number
      amount: number
      unit: string
      unitPrice: number
      total: number
      note: string // توضیح تکمیلی خدمت (مثلاً «با آرم استاندارد») — در ستون «شرح» می‌آید
    }
    type DetailBlock = {
      productName: string
      unit: string
      unitPrice: number
      items: OrderItem[]
      services: { title: string; variants: DetailVariant[] }[]
    }
    type DetailRow = {
      kind: "svc-total" | "prod-total" | "service" | "product"
      no?: number
      title: string
      code?: string
      length?: string
      width?: string
      quantity?: number
      amount?: number
      unit?: string
      unitPrice?: number | null
      total: number
      description?: string
    }

    const detailBlocks: DetailBlock[] = []
    const blockMap = new Map<string, DetailBlock>()

    items.forEach((item) => {
      const key = `${item.productName}|${item.unit}|${item.unitPrice}`
      let block = blockMap.get(key)
      if (!block) {
        block = {
          productName: item.productName,
          unit: item.unit,
          unitPrice: parsePrice(item.unitPrice),
          items: [],
          services: [],
        }
        blockMap.set(key, block)
        detailBlocks.push(block)
      }
      block.items.push(item)

      item.services.forEach((s) => {
        const cnt = parseFloat(s.count) || 1
        const unitQty =
          s.unit === "عددی" && !String(s.unitQuantity || "").trim() ? 1 : parseFloat(s.unitQuantity) || 0
        const price = parsePrice(s.unitPrice)

        let svc = block!.services.find((x) => x.title === s.title)
        if (!svc) {
          svc = { title: s.title, variants: [] }
          block!.services.push(svc)
        }
        let v = svc.variants.find((x) => x.unit === s.unit && x.unitPrice === price && x.note === (s.note || ""))
        if (!v) {
          v = {
            quantity: 0,
            amount: 0,
            unit: s.unit,
            unitPrice: price,
            total: 0,
            note: s.note || "",
          }
          svc.variants.push(v)
        }
        v.quantity += cnt
        v.amount += cnt * unitQty
        v.total += parsePrice(s.totalPrice)
      })
    })

    const detailRows: DetailRow[] = []
    let detailNo = 0
    detailBlocks.forEach((b) => {
      // ۱) خدمات این کالا — ابتدا خود ردیف‌های خدمت، سپس (اگر لازم بود) سطر «مجموع» در انتها
      // ستون «کد نصب» فقط برای کالاست و در ردیف خدمات خالی می‌ماند
      b.services.forEach((svc) => {
        const svcName = `${svc.title} ${b.productName}`
        const prices = new Set(svc.variants.map((v) => v.unitPrice))
        svc.variants.forEach((v) => {
          detailRows.push({
            kind: "service",
            no: ++detailNo,
            title: svcName,
            code: "",
            length: "0",
            width: "0",
            quantity: v.quantity,
            amount: v.amount,
            unit: v.unit,
            unitPrice: v.unitPrice,
            total: v.total,
            description: v.note,
          })
        })
        // سطر «مجموع» فقط وقتی لازم است که این خدمت بیش از یک ردیف (واریانت) داشته باشد؛
        // اگر فقط یک ردیف باشد، مجموع همان یک سطر است و نیازی به تکرار نیست
        if (svc.variants.length > 1) {
          detailRows.push({
            kind: "svc-total",
            title: svcName,
            unitPrice: prices.size === 1 ? svc.variants[0].unitPrice : null,
            total: svc.variants.reduce((sum, v) => sum + v.total, 0),
          })
        }
      })

      // ۲) خود کالا: قطعاتِ کاملاً یکسان (طول/عرض/کد نصب/توضیحات/خدمات یکسان) در یک سطر ادغام
      // می‌شوند و «تعداد» به‌صورت جمع نشان داده می‌شود (مثلاً ۲ عدد به‌جای دو سطر جدا).
      // کد نصب در کلید ادغام هست تا اقلام با کد نصب متفاوت جدا نمایش داده شوند.
      const mergedItems: { it: OrderItem; count: number }[] = []
      b.items.forEach((it) => {
        const key = `${it.length}|${it.width}|${it.installCode || ""}|${it.description || ""}|${JSON.stringify(it.services)}`
        const existing = mergedItems.find(
          (m) => `${m.it.length}|${m.it.width}|${m.it.installCode || ""}|${m.it.description || ""}|${JSON.stringify(m.it.services)}` === key
        )
        if (existing) {
          existing.count += parseFloat(it.quantity) || 0
        } else {
          mergedItems.push({ it, count: parseFloat(it.quantity) || 0 })
        }
      })

      mergedItems.forEach(({ it, count }) => {
        const unitMeterage = (parseFloat(it.meterage) || 0) / (parseFloat(it.quantity) || 1)
        const totalMeterage = unitMeterage * count
        const unitPrice = parsePrice(it.unitPrice)
        detailRows.push({
          kind: "product",
          no: ++detailNo,
          title: it.productName,
          code: it.installCode || "",
          length: it.length,
          width: it.width,
          quantity: count,
          amount: totalMeterage,
          unit: it.unit,
          unitPrice,
          total: unitPrice * totalMeterage,
          description: it.description,
        })
      })

      // سطر «مجموع» کالا فقط وقتی لازم است که بعد از ادغام هنوز بیش از یک سطر باقی مانده
      // باشد؛ این سطر در انتهای بلوک (بعد از تمام ردیف‌های کالا) نوشته می‌شود
      if (mergedItems.length > 1) {
        detailRows.push({
          kind: "prod-total",
          title: b.productName,
          amount: b.items.reduce((sum, it) => sum + (parseFloat(it.meterage) || 0), 0),
          unitPrice: b.unitPrice,
          total: b.items.reduce((sum, it) => sum + getProductOnlyPrice(it), 0),
        })
      }
    })

    return (
      <div
        id="invoice-print-area"
        ref={invoiceRef}
        className="invoice-light relative overflow-hidden print:overflow-visible min-h-[1120px] print:!min-h-0 bg-white"
        dir="rtl"
        style={{
          fontFamily: "Vazirmatn, Tahoma, Arial, sans-serif",
          WebkitPrintColorAdjust: "exact",
          printColorAdjust: "exact",
        } as React.CSSProperties}
      >
        {/*
          سربرگ کامل: تصویر تمام‌صفحهٔ A4 به اندازهٔ خود برگه (لوگو بالا، الگوی گوشه‌ها،
          اطلاعات تماس پایین). موقع چاپ position:fixed می‌شود و روی هر صفحه تکرار می‌شود،
          پس کل طرح سربرگ یک‌جا و بدون بریدگی می‌آید.
        */}
        <div
          className="invoice-bg absolute inset-0 z-0 overflow-hidden"
          style={{
            WebkitPrintColorAdjust: "exact",
            printColorAdjust: "exact",
          } as React.CSSProperties}
        >
          <img
            src={INVOICE_BG_URL}
            alt=""
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              width: "100%",
              height: "100%",
              objectFit: "fill",
              display: "block",
            }}
          />
        </div>

        {/*
          جدول پوششی: فقط برای چاپ چندصفحه‌ای.
          هدر و فوتر تصویری موقع چاپ position:fixed هستند و روی هر صفحه تکرار می‌شوند، ولی برای
          محتوا جایی رزرو نمی‌کنند؛ در نتیجه از صفحه‌ی دوم به بعد متن زیر هدر می‌رفت.
          مرورگر thead/tfoot را روی هر صفحه تکرار می‌کند، پس این دو ردیفِ خالی (فقط در چاپ دیده
          می‌شوند) به اندازه‌ی هدر و فوتر فضا رزرو می‌کنند و «اطلاعات واریز» که آخر محتواست
          همیشه انتهای آخرین صفحه و بین هدر و فوتر می‌آید.
        */}
        <table className="relative z-10 w-full border-collapse">
          <thead className="hidden print:table-header-group">
            <tr>
              <td style={{ height: `${INVOICE_PRINT_HEADER_SPACE}px`, padding: 0 }} />
            </tr>
          </thead>
          <tfoot className="hidden print:table-footer-group">
            <tr>
              <td style={{ height: `${INVOICE_FOOTER_H}px`, padding: 0 }} />
            </tr>
          </tfoot>
          <tbody>
            <tr>
              <td className="align-top p-0">
        <div className="p-6 print:p-4 pb-[210px] print:pb-0">
          {/* عنوان */}
          <div className="text-center mt-24 print:mt-0 mb-4 print:mb-2">
            <h2 className="text-2xl font-bold text-teal-800 tracking-wide">{previewTitle}</h2>
          </div>

          {/* اطلاعات مشتری: سمت راست (کد، نام، شماره تماس) — سمت چپ (شماره سفارش، تاریخ، کارشناس فروش) */}
          <div className="flex justify-between text-sm mb-6 print:mb-3 leading-7 bg-teal-50 rounded-xl p-4 border border-teal-100">
            <div>
              {customerCodeDisplay && (
                <p><strong>کد مشتری:</strong> <bdi>{customerCodeDisplay}</bdi></p>
              )}
              <p><strong>نام مشتری:</strong> {customerName || "—"}</p>
              {customerPhoneDisplay && (
                <p><strong>شماره تماس:</strong> <bdi dir="ltr">{customerPhoneDisplay}</bdi></p>
              )}
            </div>
            <div className="text-left">
              <p><strong>شماره سفارش:</strong> {orderNumber}</p>
              <p><strong>تاریخ سفارش:</strong> {orderDate?.format ? orderDate.format("YYYY/MM/DD") : "—"}</p>
              <p><strong>کارشناس فروش:</strong> {salesRep || "—"}</p>
            </div>
          </div>

          {/* ========== ریز فاکتور (هر قلم + خدمات خودش + جمع ردیف) ========== */}
          {invoiceMode === "breakdown" ? (
            <table className="w-full border-collapse text-sm mb-5">
              <thead>
                <tr className="bg-teal-700 text-white">
                  <th className="border border-gray-300 p-2.5 text-center font-bold">ردیف</th>
                  <th className="border border-gray-300 p-2.5 text-center font-bold">نام کالا</th>
                  <th className="border border-gray-300 p-2.5 text-center font-bold">طول</th>
                  <th className="border border-gray-300 p-2.5 text-center font-bold">عرض</th>
                  <th className="border border-gray-300 p-2.5 text-center font-bold">تعداد</th>
                  <th className="border border-gray-300 p-2.5 text-center font-bold">متراژ</th>
                  <th className="border border-gray-300 p-2.5 text-center font-bold">قیمت واحد</th>
                  <th className="border border-gray-300 p-2.5 text-center font-bold">قیمت کل</th>
                  <th className="border border-gray-300 p-2.5 text-center font-bold">توضیحات</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item, i) => {
                  const productOnly = getProductOnlyPrice(item)
                  const servicesTotal = getServicesTotal(item)
                  const itemGrand = productOnly + servicesTotal

                  return (
                    <Fragment key={item.id}>
                      {/* سطر کالا */}
                      <tr className="hover:bg-teal-50/40">
                        <td className="border border-gray-300 p-2 text-center font-bold">{i + 1}</td>
                        <td className="border border-gray-300 p-2 font-semibold">
                          {item.productCode && (
                            <bdi className="text-xs text-teal-700 font-mono ml-1.5">{item.productCode}</bdi>
                          )}
                          <bdi>{item.productName}</bdi>
                        </td>
                        <td className="border border-gray-300 p-2 text-center">{item.length}</td>
                        <td className="border border-gray-300 p-2 text-center">{item.width}</td>
                        <td className="border border-gray-300 p-2 text-center">{item.quantity}</td>
                        <td className="border border-gray-300 p-2 text-center">{item.meterage}</td>
                        <td className="border border-gray-300 p-2 text-center">{formatPrice(item.unitPrice)}</td>
                        <td className="border border-gray-300 p-2 text-left font-bold text-teal-800">
                          {formatPrice(productOnly)}
                        </td>
                        <td className="border border-gray-300 p-2 text-xs text-gray-700">{item.description || "—"}</td>
                      </tr>

                      {/* سطرهای خدمات - کاملاً هم‌تراز با ستون‌های کالا */}
                      {item.services.map((s) => (
                        <tr key={s.id} className="bg-amber-50/70">
                          <td className="border border-gray-300 p-2"></td>
                          <td className="border border-gray-300 p-2 text-sm text-amber-900 font-medium">
                            {s.title}
                          </td>
                          <td className="border border-gray-300 p-2 text-center text-sm" colSpan={2}>
                            {s.unit}
                          </td>
                          <td className="border border-gray-300 p-2 text-center text-sm">
                            {s.count}
                          </td>
                          <td className="border border-gray-300 p-2 text-center text-sm">
                            {s.unitQuantity}
                          </td>
                          <td className="border border-gray-300 p-2 text-center text-sm">
                            {formatPrice(s.unitPrice)}
                          </td>
                          <td className="border border-gray-300 p-2 text-left font-bold text-teal-700">
                            {formatPrice(s.totalPrice)}
                          </td>
                          <td className="border border-gray-300 p-2 text-xs text-gray-700">{s.note || ""}</td>
                        </tr>
                      ))}

                      {/* فقط یک سطر جمع این ردیف */}
                      <tr className="bg-teal-100/80">
                        <td colSpan={7} className="border border-gray-300 p-2 text-left font-bold text-teal-900">
                          جمع این ردیف (کالا + خدمات)
                        </td>
                        <td className="border border-gray-300 p-2 text-left font-bold text-teal-900 text-base">
                          {formatPrice(itemGrand)}
                        </td>
                        <td className="border border-gray-300 p-2"></td>
                      </tr>
                    </Fragment>
                  )
                })}

                {/* سطرهای جمع کل + تخفیف + ارزش افزوده + مبلغ نهایی */}
                <tr className="bg-gray-100">
                  <td colSpan={7} className="border border-gray-300 p-2.5 text-left font-bold">جمع کل کالا و خدمات</td>
                  <td className="border border-gray-300 p-2.5 text-left font-bold text-teal-800">
                    {grandTotal.toLocaleString("en-US")}
                  </td>
                  <td className="border border-gray-300 p-2.5"></td>
                </tr>

                {hasDiscount && (
                  <tr className="bg-rose-50">
                    <td colSpan={7} className="border border-gray-300 p-2.5 text-left font-bold text-rose-700">
                      تخفیف ({discountMode === "percent" ? `${discountPercent}٪` : `${discountDisplayPercent}٪`})
                    </td>
                    <td className="border border-gray-300 p-2.5 text-left font-bold text-rose-700">
                      -{discountAmount.toLocaleString("en-US")}
                    </td>
                    <td className="border border-gray-300 p-2.5"></td>
                  </tr>
                )}

                {hasExtra && extraAmountValue > 0 && (
                  <tr className="bg-sky-50">
                    <td colSpan={7} className="border border-gray-300 p-2.5 text-left font-bold text-sky-700">
                      اضافات
                    </td>
                    <td className="border border-gray-300 p-2.5 text-left font-bold text-sky-700">
                      +{extraAmountValue.toLocaleString("en-US")}
                    </td>
                    <td className="border border-gray-300 p-2.5"></td>
                  </tr>
                )}

                {isOfficialInvoice && (
                  <tr className="bg-amber-50">
                    <td colSpan={7} className="border border-gray-300 p-2.5 text-left font-bold text-amber-700">
                      ارزش افزوده (۱۰٪)
                    </td>
                    <td className="border border-gray-300 p-2.5 text-left font-bold text-amber-700">
                      {vatAmount.toLocaleString("en-US")}
                    </td>
                    <td className="border border-gray-300 p-2.5"></td>
                  </tr>
                )}

                <tr className="bg-teal-700 text-white">
                  <td colSpan={7} className="border border-gray-300 p-3 text-left font-bold text-base">
                    <div className="flex items-center justify-between gap-4">
                      <span className="shrink-0">مبلغ قابل پرداخت</span>
                      <span className="text-xs font-semibold">{numberToPersianWords(finalTotal)} ریال</span>
                    </div>
                  </td>
                  <td className="border border-gray-300 p-3 text-left font-bold text-lg">
                    {finalTotal.toLocaleString("en-US")} ریال
                  </td>
                  <td className="border border-gray-300 p-3"></td>
                </tr>
              </tbody>
            </table>
          ) : invoiceMode === "summary" ? (
            /* ========== حالت کلی: هر کالا و هر خدمت در یک سطر جدا ========== */
            <table className="w-full border-collapse text-sm mb-5">
              <thead>
                <tr className="bg-teal-700 text-white">
                  <th className="border border-gray-300 p-2.5 text-center font-bold">ردیف</th>
                  <th className="border border-gray-300 p-2.5 text-center font-bold">نام کالا یا خدمات</th>
                  <th className="border border-gray-300 p-2.5 text-center font-bold">تعداد</th>
                  <th className="border border-gray-300 p-2.5 text-center font-bold">متراژ</th>
                  <th className="border border-gray-300 p-2.5 text-center font-bold">واحد</th>
                  <th className="border border-gray-300 p-2.5 text-center font-bold">قیمت</th>
                  <th className="border border-gray-300 p-2.5 text-center font-bold">قیمت کل</th>
                  <th className="border border-gray-300 p-2.5 text-center font-bold">شرح</th>
                </tr>
              </thead>
              <tbody>
                {summaryRows.map((r, i) => (
                  <tr key={i} className={r.kind === "service" ? "bg-amber-50/70" : "hover:bg-teal-50/40"}>
                    <td className="border border-gray-300 p-2 text-center font-bold">{i + 1}</td>
                    <td className={`border border-gray-300 p-2 font-semibold ${r.kind === "service" ? "text-amber-900" : ""}`}>
                      {r.code && (
                        <bdi className="text-xs text-teal-700 font-mono ml-1.5">{r.code}</bdi>
                      )}
                      <bdi>{r.title}</bdi>
                    </td>
                    <td className="border border-gray-300 p-2 text-center">{fmtAmount(r.quantity)}</td>
                    <td className="border border-gray-300 p-2 text-center">{fmtAmount(r.amount)}</td>
                    <td className="border border-gray-300 p-2 text-center">{r.unit}</td>
                    <td className="border border-gray-300 p-2 text-center">{formatPrice(r.unitPrice)}</td>
                    <td className="border border-gray-300 p-2 text-left font-bold text-teal-800">
                      {formatPrice(r.total)}
                    </td>
                    <td className="border border-gray-300 p-2 text-xs text-gray-700">
                      {r.descriptions.join("، ")}
                    </td>
                  </tr>
                ))}

                {/* جمع‌ها + تخفیف + ارزش افزوده */}
                <tr className="bg-gray-100">
                  <td colSpan={6} className="border border-gray-300 p-2.5 text-left font-bold">جمع کل کالا و خدمات</td>
                  <td className="border border-gray-300 p-2.5 text-left font-bold text-teal-800">
                    {grandTotal.toLocaleString("en-US")}
                  </td>
                  <td className="border border-gray-300 p-2.5"></td>
                </tr>

                {hasDiscount && (
                  <tr className="bg-rose-50">
                    <td colSpan={6} className="border border-gray-300 p-2.5 text-left font-bold text-rose-700">
                      تخفیف ({discountMode === "percent" ? `${discountPercent}٪` : `${discountDisplayPercent}٪`})
                    </td>
                    <td className="border border-gray-300 p-2.5 text-left font-bold text-rose-700">
                      -{discountAmount.toLocaleString("en-US")}
                    </td>
                    <td className="border border-gray-300 p-2.5"></td>
                  </tr>
                )}

                {hasExtra && extraAmountValue > 0 && (
                  <tr className="bg-sky-50">
                    <td colSpan={6} className="border border-gray-300 p-2.5 text-left font-bold text-sky-700">
                      اضافات
                    </td>
                    <td className="border border-gray-300 p-2.5 text-left font-bold text-sky-700">
                      +{extraAmountValue.toLocaleString("en-US")}
                    </td>
                    <td className="border border-gray-300 p-2.5"></td>
                  </tr>
                )}

                {isOfficialInvoice && (
                  <tr className="bg-amber-50">
                    <td colSpan={6} className="border border-gray-300 p-2.5 text-left font-bold text-amber-700">
                      ارزش افزوده (۱۰٪)
                    </td>
                    <td className="border border-gray-300 p-2.5 text-left font-bold text-amber-700">
                      {vatAmount.toLocaleString("en-US")}
                    </td>
                    <td className="border border-gray-300 p-2.5"></td>
                  </tr>
                )}

                <tr className="bg-teal-700 text-white">
                  <td colSpan={6} className="border border-gray-300 p-3 text-left font-bold text-base">
                    <div className="flex items-center justify-between gap-4">
                      <span className="shrink-0">مبلغ قابل پرداخت</span>
                      <span className="text-xs font-semibold">{numberToPersianWords(finalTotal)} ریال</span>
                    </div>
                  </td>
                  <td className="border border-gray-300 p-3 text-left font-bold text-lg">
                    {finalTotal.toLocaleString("en-US")} ریال
                  </td>
                  <td className="border border-gray-300 p-3"></td>
                </tr>
              </tbody>
            </table>
          ) : (
            /* ========== حالت جزئی: بلوک هر کالا (خدمات + مجموع + قطعات) ========== */
            <table className="w-full border-collapse text-xs mb-5">
              <thead>
                <tr className="bg-teal-700 text-white">
                  <th className="border border-gray-300 p-2 text-center font-bold">ردیف</th>
                  <th className="border border-gray-300 p-2 text-center font-bold">نام کالا یا خدمات</th>
                  <th className="border border-gray-300 p-2 text-center font-bold">کد نصب</th>
                  <th className="border border-gray-300 p-2 text-center font-bold">طول</th>
                  <th className="border border-gray-300 p-2 text-center font-bold">عرض</th>
                  <th className="border border-gray-300 p-2 text-center font-bold">تعداد</th>
                  <th className="border border-gray-300 p-2 text-center font-bold">متراژ</th>
                  <th className="border border-gray-300 p-2 text-center font-bold">واحد</th>
                  <th className="border border-gray-300 p-2 text-center font-bold">قیمت</th>
                  <th className="border border-gray-300 p-2 text-center font-bold">قیمت کل</th>
                  <th className="border border-gray-300 p-2 text-center font-bold">شرح</th>
                </tr>
              </thead>
              <tbody>
                {detailRows.map((r, i) => {
                  const isTotal = r.kind === "svc-total" || r.kind === "prod-total"
                  const rowClass =
                    r.kind === "svc-total"
                      ? "bg-amber-100/70 font-bold"
                      : r.kind === "prod-total"
                        ? "bg-teal-100/80 font-bold"
                        : r.kind === "service"
                          ? "bg-amber-50/70"
                          : "hover:bg-teal-50/40"
                  const cell = "border border-gray-300 p-1.5 text-center"

                  return (
                    <tr key={i} className={rowClass}>
                      <td className={`${cell} ${isTotal ? "text-[10px]" : "font-bold"}`}>
                        {isTotal ? "مجموع:" : r.no}
                      </td>
                      <td className="border border-gray-300 p-1.5 font-semibold">
                        <bdi>{r.title}</bdi>
                      </td>

                      {isTotal ? (
                        <>
                          <td colSpan={4} className={cell}></td>
                          <td className={cell}>{r.amount != null ? fmtAmount(r.amount) : ""}</td>
                          <td className={cell}></td>
                          <td className={cell}>{r.unitPrice ? formatPrice(r.unitPrice) : ""}</td>
                          <td className="border border-gray-300 p-1.5 text-left font-bold text-teal-800">
                            {formatPrice(r.total)}
                          </td>
                          <td className={cell}></td>
                        </>
                      ) : (
                        <>
                          <td className={cell}>
                            <bdi>{r.code}</bdi>
                          </td>
                          <td className={cell}>{r.length}</td>
                          <td className={cell}>{r.width}</td>
                          <td className={cell}>{r.quantity != null ? fmtAmount(r.quantity) : ""}</td>
                          <td className={cell}>{r.amount != null ? fmtAmount(r.amount) : ""}</td>
                          <td className={cell}>{r.unit}</td>
                          <td className={cell}>{formatPrice(r.unitPrice ?? 0)}</td>
                          <td className="border border-gray-300 p-1.5 text-left font-bold text-teal-800">
                            {formatPrice(r.total)}
                          </td>
                          <td className="border border-gray-300 p-1.5 text-gray-700">{r.description || ""}</td>
                        </>
                      )}
                    </tr>
                  )
                })}

                {/* جمع کل + تخفیف + ارزش افزوده + مبلغ نهایی */}
                <tr className="bg-gray-100">
                  <td colSpan={9} className="border border-gray-300 p-2.5 text-left font-bold">جمع کل کالا و خدمات</td>
                  <td className="border border-gray-300 p-2.5 text-left font-bold text-teal-800">
                    {grandTotal.toLocaleString("en-US")}
                  </td>
                  <td className="border border-gray-300 p-2.5"></td>
                </tr>

                {hasDiscount && (
                  <tr className="bg-rose-50">
                    <td colSpan={9} className="border border-gray-300 p-2.5 text-left font-bold text-rose-700">
                      تخفیف ({discountMode === "percent" ? `${discountPercent}٪` : `${discountDisplayPercent}٪`})
                    </td>
                    <td className="border border-gray-300 p-2.5 text-left font-bold text-rose-700">
                      -{discountAmount.toLocaleString("en-US")}
                    </td>
                    <td className="border border-gray-300 p-2.5"></td>
                  </tr>
                )}

                {hasExtra && extraAmountValue > 0 && (
                  <tr className="bg-sky-50">
                    <td colSpan={9} className="border border-gray-300 p-2.5 text-left font-bold text-sky-700">
                      اضافات
                    </td>
                    <td className="border border-gray-300 p-2.5 text-left font-bold text-sky-700">
                      +{extraAmountValue.toLocaleString("en-US")}
                    </td>
                    <td className="border border-gray-300 p-2.5"></td>
                  </tr>
                )}

                {isOfficialInvoice && (
                  <tr className="bg-amber-50">
                    <td colSpan={9} className="border border-gray-300 p-2.5 text-left font-bold text-amber-700">
                      ارزش افزوده (۱۰٪)
                    </td>
                    <td className="border border-gray-300 p-2.5 text-left font-bold text-amber-700">
                      {vatAmount.toLocaleString("en-US")}
                    </td>
                    <td className="border border-gray-300 p-2.5"></td>
                  </tr>
                )}

                <tr className="bg-teal-700 text-white">
                  <td colSpan={9} className="border border-gray-300 p-3 text-left font-bold text-base">
                    <div className="flex items-center justify-between gap-4">
                      <span className="shrink-0">مبلغ قابل پرداخت</span>
                      <span className="text-xs font-semibold">{numberToPersianWords(finalTotal)} ریال</span>
                    </div>
                  </td>
                  <td className="border border-gray-300 p-3 text-left font-bold text-base">
                    {finalTotal.toLocaleString("en-US")} ریال
                  </td>
                  <td className="border border-gray-300 p-3"></td>
                </tr>
              </tbody>
            </table>
          )}

          {/* خلاصه تعداد و متراژ */}
          <div className="text-sm text-gray-600 flex flex-wrap items-center gap-x-6 gap-y-1 mt-4 print:mt-2">
            <p>تعداد کل اقلام: <strong>{items.length}</strong></p>
            <p>متراژ کل: <strong>{calculatedTotalMeterage}</strong></p>
            <p>محیط کل: <strong>{calculatedTotalPerimeter}</strong></p>
          </div>

          {/* اطلاعات واریز — انتهای محتوا؛ در چاپ چندصفحه‌ای همیشه آخر صفحه‌ی آخر می‌آید */}
          <div className="mt-8 print:mt-4 pt-4 border-t border-gray-200 text-sm text-gray-700 break-inside-avoid">
            <p className="font-bold mb-2 text-teal-800">اطلاعات واریز:</p>
            {selectedDepositAccount ? (
              <div className={`rounded-lg p-3 border leading-6 ${isOfficialInvoice ? "bg-teal-50/50 border-teal-100" : "bg-gray-50 border-gray-200"}`}>
                {selectedDepositAccount.cardNumber && (
                  <p>
                    شماره کارت: <bdi dir="ltr">{formatCardDigits(selectedDepositAccount.cardNumber)}</bdi>
                  </p>
                )}
                {selectedDepositAccount.accountNumber && (
                  <p>
                    شماره حساب: <bdi dir="ltr">{selectedDepositAccount.accountNumber}</bdi>
                  </p>
                )}
                {selectedDepositAccount.iban && (
                  <p>
                    شماره شبا: <bdi dir="ltr">{selectedDepositAccount.iban}</bdi>
                  </p>
                )}
                <p>به نام: {selectedDepositAccount.ownerName || selectedDepositAccount.name}</p>
                {selectedDepositAccount.bankName && (
                  <p className="text-xs text-gray-500 mt-1">بانک {selectedDepositAccount.bankName}</p>
                )}
              </div>
            ) : isOfficialInvoice ? (
              <div className="bg-teal-50/50 rounded-lg p-3 border border-teal-100 leading-6">
                <p>شماره کارت: 02100001936007</p>
                <p>به نام: صنایع اخوان شیشه خواجوی</p>
                <p>شماره شبا: IR020540104202100001936007</p>
                <p className="text-xs text-gray-500 mt-1">بانک پارسیان</p>
              </div>
            ) : (
              <div className="bg-gray-50 rounded-lg p-3 border border-gray-200 leading-6">
                <p>شماره کارت: 6221061231052947</p>
                <p>به نام: مجتبی خاجی</p>
                <p>شماره شبا / حساب: ۱۹۰۵۴۰۱۲۵۷۲۰۱۰۰۸۸۲۳۳۷۶۰۱</p>
                <p className="text-xs text-gray-500 mt-1">بانک پارسیان</p>
              </div>
            )}
          </div>
        </div>
              </td>
            </tr>
          </tbody>
        </table>


      </div>
    )
  }

  return (
    <>
      <div
        className="min-h-screen p-3 relative bg-cover bg-center bg-no-repeat bg-fixed print:hidden"
        style={{
          backgroundImage: "linear-gradient(180deg, rgba(5,13,21,0.9) 0%, rgba(7,18,32,0.82) 45%, rgba(3,7,12,0.94) 100%), url('/background.png')",
          fontFamily: "Vazirmatn, Tahoma, Arial, sans-serif",
        }}
        dir="rtl"
      >
        <link href="https://cdn.jsdelivr.net/npm/vazirmatn@33.003/Vazirmatn-font-face.css" rel="stylesheet" />
        <div className="pointer-events-none fixed inset-0 bg-black/5" />

        <div className="relative z-10 w-full max-w-[1920px] mx-auto pb-28">
          {/* هدر */}
          <div className="mb-3 flex items-center justify-between rounded-2xl bg-teal-500/10 backdrop-blur-2xl p-4 shadow-lg border border-teal-500/20">
            <div className="flex-1 text-center">
              <h1 className="text-3xl font-bold text-blue-950">
                {copyFromId ? "کپی فاکتور" : "ثبت سفارش جدید"}
              </h1>
              <p className="text-lg font-bold text-blue-900 mt-1">نرم‌افزار اخوان | شیشه و آینه</p>
            </div>
            <div className="flex gap-3">
              <button
                onClick={handleSave}
                disabled={saving || !isOrderInfoComplete || items.length === 0}
                className={`rounded-xl px-8 py-3.5 text-xl font-bold text-white shadow-md transition ${
                  !saving && isOrderInfoComplete && items.length > 0 ? "bg-teal-500 hover:bg-teal-600" : "bg-gray-400 cursor-not-allowed"
                }`}
              >
                {saving ? "در حال ذخیره..." : "ذخیره"}
              </button>
              <button
                onClick={() => {
                  // در حالت ویرایش، «انصراف» یعنی دور ریختن تغییراتِ ناتمام (پیش‌نویسِ آن سفارش پاک می‌شود)
                  if (editId) {
                    draftRestoredRef.current = false
                    try {
                      localStorage.removeItem(orderDraftKey(editId))
                    } catch {}
                  }
                  router.push(
                    copyFromId
                      ? searchParams.get("from") === "order"
                        ? "/order"
                        : "/invoices"
                      : "/order"
                  )
                }}
                className="rounded-xl border border-teal-500/30 bg-white/30 px-7 py-3.5 text-xl font-bold text-blue-900 hover:bg-white/50 transition"
              >
                انصراف
              </button>
            </div>
          </div>

          {copyFromId && copySourceNumber && (
            <div className="mb-3 rounded-2xl border border-teal-300 bg-teal-50/95 p-3 shadow-md">
              <p className="text-sm font-bold text-teal-900">
                کپی از فاکتور شماره <strong>{copySourceNumber}</strong> — همه‌ی اقلام، خدمات، توضیحات و نقشه‌ها کپی شد. مشتری را بررسی یا تغییر دهید و «ذخیره» بزنید تا فاکتور جدیدی ساخته شود. (فاکتور اصلی تغییری نمی‌کند.)
              </p>
            </div>
          )}

          {draftNotice && !editId && (
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-300 bg-amber-50/95 p-3 shadow-md">
              <p className="text-sm font-bold text-amber-900">
                پیش‌نویس ذخیره‌شده از سفارش قبلی بازیابی شد. برای ثبت سفارش کاملاً جدید، فرم را پاک کنید.
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setDraftNotice(false)}
                  className="rounded-xl border border-amber-400 bg-white px-4 py-2 text-sm font-bold text-amber-900 hover:bg-amber-100"
                >
                  ادامه همین پیش‌نویس
                </button>
                <button
                  type="button"
                  onClick={discardDraftAndStartFresh}
                  className="rounded-xl bg-red-500 px-4 py-2 text-sm font-bold text-white hover:bg-red-600"
                >
                  پاک کردن و شروع سفارش جدید
                </button>
              </div>
            </div>
          )}

          <div ref={mainPanelsRef} className="flex flex-col lg:flex-row items-stretch gap-3 lg:gap-0">
            <div
              className="w-full space-y-2 min-w-0"
              style={isLgScreen ? { flex: `0 0 ${formPanelWidth}%`, maxWidth: `${formPanelWidth}%` } : undefined}
            >
              {/* اطلاعات سفارش — relative z-50 تا دراپ‌داون مشتری روی کارت‌های بعدی بیفتد */}
              <div className="@container relative z-50 rounded-2xl bg-teal-500/10 backdrop-blur-2xl p-3 shadow-lg border border-teal-500/20 overflow-hidden" style={{ width: cardWidths.order ? `${cardWidths.order}px` : undefined, height: cardHeights.order ? `${cardHeights.order}px` : undefined }}>
                <div
                  onPointerDown={startCardWidthResize("order")}
                  title="برای تغییر عرض این کادر بکشید"
                  className="absolute bottom-0 left-0 z-40 flex h-8 w-8 cursor-nwse-resize items-end justify-start select-none touch-none bg-teal-500/10 rounded-br-xl"
                >
                  <span className="text-[11px] leading-none text-teal-700/60">◢</span>
                </div>
                <h2 className="mb-2 text-lg font-bold text-blue-950">اطلاعات سفارش</h2>

                {/* ردیف ۱: نام مشتری (بزرگ‌تر) + شماره سفارش + شماره سفارش مشتری + گروه مشتری (کوچک‌تر) */}
                <div className="grid grid-cols-2 @2xl:grid-cols-6 gap-2 mb-2">
                  <div className="relative min-w-0 col-span-2 @2xl:col-span-3" onClick={(e) => e.stopPropagation()}>
                    <label className={labelCompactClass}>نام مشتری</label>
                    <div className="flex gap-1.5">
                      <div className="relative flex-1">
                        <input
                          ref={customerSearchRef}
                          type="text"
                          value={customerSearch}
                          onChange={(e) => {
                            setCustomerSearch(e.target.value)
                            setCustomerName(e.target.value)
                            setSelectedCustomerCode("")
                            setCustomerPhone("")
                            setCustomerActiveIndex(0)
                            setShowCustomerDropdown(true)
                          }}
                          onFocus={() => setShowCustomerDropdown(true)}
                          onKeyDown={(e) => {
                            const listOpen = showCustomerDropdown && filteredCustomers.length > 0
                            if (e.key === "ArrowDown" && listOpen) {
                              e.preventDefault()
                              setCustomerActiveIndex((i) => Math.min(i + 1, filteredCustomers.length - 1))
                            } else if (e.key === "ArrowUp" && listOpen) {
                              e.preventDefault()
                              setCustomerActiveIndex((i) => Math.max(i - 1, 0))
                            } else if (e.key === "Enter") {
                              e.preventDefault()
                              // اگر لیست باز است و چیزی تایپ شده، مشتریِ هایلایت‌شده (پیش‌فرض: اولین نتیجه) انتخاب می‌شود
                              if (listOpen && customerSearch.trim()) {
                                selectCustomer(filteredCustomers[Math.min(customerActiveIndex, filteredCustomers.length - 1)])
                              }
                              setShowCustomerDropdown(false)
                              // با تأخیر صفر، بعد از بسته‌شدن دراپ‌داون و رندر مجدد، مستقیم فوکوس روی «نصب» می‌رود
                              // (سریع‌ترین مسیر برای ثبت سفارش، بدون نیاز به عبور دستی از فیلدهای کم‌تغییر)
                              setTimeout(() => focusRef(hasInstallationRef), 0)
                            } else if (e.key === "Tab" && !e.shiftKey) {
                              e.preventDefault()
                              if (listOpen && customerSearch.trim()) {
                                selectCustomer(filteredCustomers[Math.min(customerActiveIndex, filteredCustomers.length - 1)])
                              }
                              setShowCustomerDropdown(false)
                              setTimeout(() => focusRef(hasInstallationRef), 0)
                            }
                          }}
                          placeholder="جستجوی مشتری..."
                          className={inputCompactClass}
                        />
                        {showCustomerDropdown && filteredCustomers.length > 0 && (
                          <div className="absolute z-50 mt-1 w-full max-h-80 overflow-y-auto rounded-xl border border-cyan-300/40 !bg-[#08202f] shadow-2xl">
                            {filteredCustomers.map((c, idx) => (
                              <button
                                key={c.id}
                                type="button"
                                onClick={() => selectCustomer(c)}
                                ref={(el) => {
                                  if (el && idx === customerActiveIndex) el.scrollIntoView({ block: "nearest" })
                                }}
                                className={`w-full text-right px-3 py-2 text-sm font-bold text-white hover:bg-cyan-400/15 border-b border-white/10 ${
                                  idx === customerActiveIndex ? "bg-cyan-400/20" : ""
                                }`}
                              >
                                <bdi className="text-cyan-300 font-mono text-xs ml-2">{c.code}</bdi>
                                <bdi>{c.name}</bdi>
                                <span className="text-xs text-white/70 mr-2">({c.group})</span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => router.push("/customers?new=1")}
                        className="rounded-xl bg-teal-500 hover:bg-teal-600 px-2.5 text-sm font-bold text-white whitespace-nowrap"
                      >
                        + جدید
                      </button>
                    </div>
                  </div>

                  <div className="md:col-span-1">
                    <label className={labelCompactClass}>شماره سفارش</label>
                    <input
                      type="text"
                      value={orderNumber}
                      readOnly
                      className="w-full rounded-xl border border-teal-200 bg-teal-50 px-3 py-2 text-sm font-bold text-teal-800"
                    />
                  </div>

                  <div className="md:col-span-1">
                    <label className={labelCompactClass}>شماره سفارش مشتری</label>
                    <input
                      type="text"
                      value={customerOrderNumber}
                      readOnly
                      className="w-full rounded-xl border border-teal-200 bg-teal-50 px-3 py-2 text-sm font-bold text-teal-800"
                    />
                  </div>

                  <div className="md:col-span-1">
                    <label className={labelCompactClass}>گروه مشتری</label>
                    <select
                      ref={customerGroupRef}
                      value={customerGroup}
                      onChange={(e) => setCustomerGroup(e.target.value)}
                      onKeyDown={(e) => handleEnter(e, productionLineRef)}
                      className={inputCompactClass}
                    >
                      <option value="همکار">همکار</option>
                      <option value="نقدی">نقدی</option>
                    </select>
                  </div>
                </div>

                {/* ردیف ۲: خط تولید + اولویت + تاریخ سفارش + تاریخ تحویل */}
                <div className="grid grid-cols-2 @xl:grid-cols-4 gap-2 mb-2">
                  <div>
                    <label className={labelCompactClass}>خط تولید</label>
                    <select
                      ref={productionLineRef}
                      value={productionLine}
                      onChange={(e) => setProductionLine(e.target.value)}
                      onKeyDown={(e) => handleEnter(e, priorityRef)}
                      className={inputCompactClass}
                    >
                      <option value="دکوراتیو">دکوراتیو</option>
                      <option value="اجرتی">اجرتی</option>
                      <option value="UPVC">UPVC</option>
                      <option value="آلومینیومی">آلومینیومی</option>
                      <option value="لمینت">لمینت</option>
                      <option value="سکوریت">سکوریت</option>
                      <option value="دوجداره">دوجداره</option>
                    </select>
                  </div>

                  <div>
                    <label className={labelCompactClass}>اولویت</label>
                    <select
                      ref={priorityRef}
                      value={priority}
                      onChange={(e) => setPriority(e.target.value)}
                      onKeyDown={(e) => handleEnter(e, orderDateWrapRef)}
                      className={inputCompactClass}
                    >
                      <option value="عادی">عادی</option>
                      <option value="فوری">فوری</option>
                    </select>
                  </div>

                  <div ref={orderDateWrapRef} onKeyDown={(e) => handleEnter(e, deliveryDateWrapRef)} className="w-full">
                    <label className={labelCompactClass}>تاریخ سفارش</label>
                    <DatePicker
                      value={orderDate}
                      onChange={setOrderDate}
                      calendar={persian}
                      locale={persian_fa}
                      calendarPosition="bottom-right"
                      inputClass={dateInputCompactClass}
                      containerClassName="w-full"
                      style={{ width: "100%", height: "42px" }}
                      portal
                      zIndex={1000}
                      placeholder="انتخاب تاریخ"
                    />
                    <p className="text-xs mt-0.5 text-blue-600">به‌صورت خودکار روی تاریخ امروز تنظیم می‌شود</p>
                  </div>

                  <div ref={deliveryDateWrapRef} onKeyDown={(e) => handleEnter(e, hasInstallationRef)} className="w-full">
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <label className={labelCompactClass + " mb-0"}>تاریخ تحویل</label>
                      <select
                        value={deliveryDateMode}
                        onChange={(e) => setDeliveryDateMode(e.target.value as any)}
                        onClick={(e) => e.stopPropagation()}
                        className="rounded-lg border border-teal-500/30 bg-white/60 px-1.5 py-0.5 text-[11px] font-bold text-teal-800 focus:outline-none hover:bg-yellow-100"
                        title="نحوه‌ی محاسبه‌ی تاریخ تحویل"
                      >
                        <option value="4">۴ روز کاری</option>
                        <option value="7">۷ روز کاری</option>
                        <option value="10">۱۰ روز کاری</option>
                        <option value="15">۱۵ روز کاری</option>
                        <option value="30">۳۰ روز کاری</option>
                        <option value="manual">انتخاب دستی</option>
                      </select>
                    </div>
                    <DatePicker
                      value={deliveryDate}
                      onChange={(v) => {
                        setDeliveryDate(v)
                        setDeliveryDateMode("manual")
                      }}
                      calendar={persian}
                      locale={persian_fa}
                      calendarPosition="bottom-right"
                      inputClass={dateInputCompactClass}
                      containerClassName="w-full"
                      style={{ width: "100%", height: "42px" }}
                      portal
                      zIndex={1000}
                      placeholder="انتخاب تاریخ"
                    />
                    <p className="text-xs mt-0.5 text-blue-600">
                      {deliveryDateMode === "manual" ? "تاریخ به‌صورت دستی انتخاب شده" : `${deliveryDateMode} روز کاری بعد از تاریخ سفارش (خودکار)`}
                    </p>
                  </div>
                </div>

                {/* ردیف ۳: نصب + تعداد کل + متراژ کل + جمع کالا */}
                <div className="grid grid-cols-2 @xl:grid-cols-4 gap-2 items-end">
                  {/* نصب */}
                  <div>
                    <label className={labelCompactClass}>نصب</label>
                    <div
                      className={`${inputCompactClass} flex items-center gap-2 cursor-pointer`}
                      onClick={() => {
                        const next = !hasInstallation
                        setHasInstallation(next)
                        if (next) setShowInstallModal(true)
                      }}
                    >
                      <input
                        ref={hasInstallationRef}
                        type="checkbox"
                        checked={hasInstallation}
                        onChange={(e) => {
                          setHasInstallation(e.target.checked)
                          if (e.target.checked) setShowInstallModal(true)
                        }}
                        onKeyDown={(e) => handleEnter(e, manualTotalQuantityRef)}
                        className="w-4 h-4 accent-teal-600"
                      />
                      <span className="text-sm font-semibold text-blue-950">
                        {hasInstallation ? "دارد" : "ندارد"}
                      </span>
                      {hasInstallation && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            setShowInstallModal(true)
                          }}
                          className="text-xs font-bold text-teal-700 hover:underline mr-auto"
                        >
                          ویرایش
                        </button>
                      )}
                    </div>
                    <p className="text-xs mt-0.5 invisible">—</p>
                  </div>

                  {/* تعداد کل */}
                  <div>
                    <label className={labelCompactClass}>تعداد کل</label>
                    <input
                      ref={manualTotalQuantityRef}
                      type="text"
                      value={manualTotalQuantity}
                      onChange={(e) => {
                        setManualTotalQuantity(e.target.value)
                        setQuantityLocked(true)
                      }}
                      onKeyDown={(e) => handleEnter(e, manualTotalMeterageRef)}
                      className={`${inputCompactClass} ${quantityMismatch ? "border-red-400 bg-red-50" : ""}`}
                    />
                    <p className={`text-xs mt-0.5 ${quantityMismatch ? "text-red-600 font-bold" : "text-blue-600"}`}>
                      محاسبه: {calculatedTotalQuantity}
                      {quantityMismatch && " ⚠ مغایرت"}
                    </p>
                  </div>

                  {/* متراژ کل */}
                  <div>
                    <label className={labelCompactClass}>متراژ کل</label>
                    <input
                      ref={manualTotalMeterageRef}
                      type="text"
                      value={manualTotalMeterage}
                      onChange={(e) => {
                        setManualTotalMeterage(e.target.value)
                        setMeterageLocked(true)
                      }}
                      onKeyDown={(e) => handleEnter(e, productRef)}
                      className={`${inputCompactClass} ${meterageMismatch ? "border-red-400 bg-red-50" : ""}`}
                    />
                    <p className={`text-xs mt-0.5 ${meterageMismatch ? "text-red-600 font-bold" : "text-blue-600"}`}>
                      محاسبه: {calculatedTotalMeterage}
                      {meterageMismatch && " ⚠ مغایرت"}
                    </p>
                  </div>

                  {/* جمع کالا */}
                  <div>
                    <label className={labelCompactClass}>جمع کالا</label>
                    <div className={`${inputCompactClass} flex items-center bg-white/40`}>
                      <span className="text-sm font-semibold text-blue-950">{items.length} کالا</span>
                    </div>
                    <p className="text-xs mt-0.5 invisible">—</p>
                  </div>
                </div>

                {/* ارسال مستقیم به فاکتورها — فقط هنگام ثبت سفارش جدید */}
                {!editingOrderId && (
                  <label className="mt-2 flex cursor-pointer flex-wrap items-center gap-2 rounded-xl border border-teal-500/30 bg-white/40 px-3 py-2">
                    <input
                      type="checkbox"
                      checked={sendDirectToInvoice}
                      onChange={(e) => setSendDirectToInvoice(e.target.checked)}
                      className="w-4 h-4 accent-teal-600"
                    />
                    <span className="text-sm font-bold text-blue-950">ارسال مستقیم به فاکتورها</span>
                    <span className="text-xs text-blue-600">
                      (بدون ماندن در پیش‌فاکتورها؛ بعداً از صفحه‌ی فاکتورها هم قابل برگشت به پیش‌فاکتور و ویرایش است)
                    </span>
                  </label>
                )}
              </div>

              {/* افزودن / ویرایش قلم — z-60 تا دراپ‌داون کالا روی نوار پایین و جدول اقلام بیفتد */}
              <div className="@container relative z-[60] rounded-2xl bg-teal-500/10 p-5 shadow-lg border border-teal-500/20 overflow-hidden" style={{ width: cardWidths.add ? `${cardWidths.add}px` : undefined, height: cardHeights.add ? `${cardHeights.add}px` : undefined }}>
                <div
                  onPointerDown={startCardWidthResize("add")}
                  title="برای تغییر عرض این کادر بکشید"
                  className="absolute bottom-0 left-0 z-40 flex h-8 w-8 cursor-nwse-resize items-end justify-start select-none touch-none bg-teal-500/10 rounded-br-xl"
                >
                  <span className="text-[11px] leading-none text-teal-700/60">◢</span>
                </div>
                <h2 className="mb-3 text-xl font-bold text-blue-950">
                  {editingItemId ? "ویرایش کالا" : "افزودن کالا جدید"}
                </h2>
                <div className="grid grid-cols-2 @md:grid-cols-4 @4xl:grid-cols-[3.4fr_1.7fr_1.2fr_1fr_1fr_1fr_1fr_1.7fr] gap-3 items-end">
                  <div className="col-span-2 @md:col-span-4 @4xl:col-span-1 relative min-w-0" onClick={(e) => e.stopPropagation()}>
                    <label className={labelCompactClass}>نام کالا</label>
                    <input
                      ref={productRef}
                      type="text"
                      value={newProduct}
                      onChange={(e) => {
                        setNewProduct(e.target.value)
                        setNewProductCode("")
                        setNewUnitPrice("")
                        setProductActiveIndex(0)
                        setShowProductDropdown(true)
                      }}
                      onFocus={() => setShowProductDropdown(true)}
                      onKeyDown={(e) => {
                        const listOpen = showProductDropdown && filteredProducts.length > 0
                        if (e.key === "ArrowDown" && listOpen) {
                          e.preventDefault()
                          setProductActiveIndex((i) => Math.min(i + 1, filteredProducts.length - 1))
                        } else if (e.key === "ArrowUp" && listOpen) {
                          e.preventDefault()
                          setProductActiveIndex((i) => Math.max(i - 1, 0))
                        } else if (e.key === "Enter") {
                          e.preventDefault()
                          // کالایِ هایلایت‌شده (پیش‌فرض: اولین نتیجه) با اینتر انتخاب می‌شود، بدون نیاز به موس
                          if (listOpen && newProduct.trim()) {
                            selectProduct(filteredProducts[Math.min(productActiveIndex, filteredProducts.length - 1)])
                          } else {
                            focusRef(unitPriceRef)
                          }
                        } else if (e.key === "Tab" && !e.shiftKey && listOpen && newProduct.trim()) {
                          e.preventDefault()
                          selectProduct(filteredProducts[Math.min(productActiveIndex, filteredProducts.length - 1)])
                        }
                      }}
                      placeholder="جستجوی کالا... (مثلاً «4» برای همه‌ی ۴ میلی‌ها)"
                      className={inputCompactClass}
                      autoComplete="off"
                    />
                    {showProductDropdown && filteredProducts.length > 0 && (
                      <div className="absolute z-50 mt-1 right-0 w-max min-w-full sm:min-w-[30rem] max-w-[95vw] max-h-[min(26rem,45vh)] overflow-y-auto rounded-xl border border-teal-200 bg-white shadow-2xl">
                        {filteredProducts.map((p, idx) => (
                          <button
                            key={p.code || p.name}
                            type="button"
                            ref={(el) => {
                              if (el && idx === productActiveIndex) el.scrollIntoView({ block: "nearest" })
                            }}
                            onClick={() => selectProduct(p)}
                            className={`flex w-full items-center gap-2 text-right px-4 py-2 text-sm font-bold text-blue-900 hover:bg-cyan-400/15 border-b border-teal-50 ${
                              idx === productActiveIndex ? "bg-cyan-400/25 text-white" : ""
                            }`}
                          >
                            <bdi className="shrink-0 rounded-md bg-teal-50 px-1.5 py-0.5 text-teal-700 font-mono text-xs">
                              {p.code}
                            </bdi>
                            <bdi>{p.name}</bdi>
                          </button>
                        ))}
                        {(filteredProducts.length === 20 || filteredProducts.length === 40) && (
                          <p className="px-4 py-1.5 text-xs text-gray-400 border-t border-teal-50">
                            فقط نتایج اول نمایش داده می‌شود — برای دقیق‌تر شدن نتایج، کلمه‌ی بیشتری تایپ کنید
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                  <div className="col-span-2 @md:col-span-2 @4xl:col-span-1">
                    <label className={labelCompactClass}>قیمت واحد</label>
                    <input
                      ref={unitPriceRef}
                      type="text"
                      value={newUnitPrice}
                      onChange={(e) => setNewUnitPrice(formatWithCommas(e.target.value))}
                      onKeyDown={(e) => handleEnter(e, unitRef)}
                      className={`${inputCompactClass} font-bold`}
                      placeholder=""
                      autoComplete="off"
                    />
                  </div>
                  <div>
                    <label className={labelCompactClass}>واحد</label>
                    <select ref={unitRef} value={newUnit} onChange={(e) => setNewUnit(e.target.value)} onKeyDown={(e) => handleEnter(e, lengthRef)} className={inputCompactClass}>
                      <option value="مترمربع">مترمربع</option>
                      <option value="عددی">عددی</option>
                    </select>
                  </div>
                  <div>
                    <label className={labelCompactClass}>طول (cm)</label>
                    <input
                      ref={lengthRef}
                      type="number"
                      value={newLength}
                      onChange={(e) => {
                        setNewLength(e.target.value)
                        setLengthError(false)
                      }}
                      onWheel={blockWheelChange}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault()
                          // برای «مترمربع» و «مترطول» تا طول وارد نشده به فیلد بعدی نمی‌رود
                          if (newUnit !== "عددی" && !newLength.trim()) {
                            setLengthError(true)
                            return
                          }
                          focusRef(widthRef)
                        }
                      }}
                      className={`${inputCompactClass} ${lengthError ? "!border-red-400 !bg-red-50" : ""}`}
                    />
                  </div>
                  <div>
                    <label className={labelCompactClass}>عرض (cm)</label>
                    <input
                      ref={widthRef}
                      type="number"
                      value={newWidth}
                      onChange={(e) => setNewWidth(e.target.value)}
                      onWheel={blockWheelChange}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault()
                          // اگر عرض بیشتر از طول بود، همین‌جا جابه‌جا می‌شوند (طول = بزرگ‌تر، عرض = کوچک‌تر)
                          const d = normalizeDims(newLength, newWidth)
                          setNewLength(d.length)
                          setNewWidth(d.width)
                          focusRef(quantityRef)
                        }
                      }}
                      className={inputCompactClass}
                    />
                  </div>
                  <div>
                    <label className={labelCompactClass}>تعداد</label>
                    <input
                      ref={quantityRef}
                      type="number"
                      value={newQuantity}
                      onChange={(e) => setNewQuantity(e.target.value)}
                      onWheel={blockWheelChange}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault()
                          if (!newQuantity.trim()) setNewQuantity("1")
                          focusRef(installCodeRef)
                        }
                      }}
                      placeholder="1"
                      className={inputCompactClass}
                    />
                  </div>
                  <div>
                    <label className={labelCompactClass}>کد نصب</label>
                    <input
                      ref={installCodeRef}
                      type="text"
                      value={newInstallCode}
                      onChange={(e) => setNewInstallCode(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault()
                          saveItem()
                        }
                      }}
                      className={inputCompactClass}
                    />
                  </div>
                  <div>
                    <label className={labelCompactClass}>قیمت کل</label>
                    <input
                      type="text"
                      value={newItemPreviewTotal}
                      readOnly
                      tabIndex={-1}
                      className="w-full rounded-xl border border-teal-200 bg-teal-50 px-3 py-2 text-sm font-bold text-teal-800"
                    />
                  </div>
                </div>

                <div className="mt-3 flex justify-end gap-2">
                  {editingItemId && (
                    <button onClick={cancelEditItem} className="rounded-xl border border-gray-300 px-6 py-2.5 text-base font-bold text-blue-900 hover:bg-gray-100 transition">
                      انصراف از ویرایش
                    </button>
                  )}
                  <button
                    onClick={saveItem}
                    className={`rounded-xl px-8 py-2.5 text-base font-bold text-white shadow transition ${
                      editingItemId ? "bg-amber-500 hover:bg-amber-600" : "bg-teal-500 hover:bg-teal-600"
                    }`}
                  >
                    {editingItemId ? "✓ اعمال تغییرات" : "+ افزودن"}
                  </button>
                </div>
              </div>

              {/* جدول اقلام — relative z-0 تا زیر دراپ‌داون‌های بالایی قرار بگیرد.
                  کانتینر خودش اسکرول عمودی دارد (max-h) تا عناوین جدول (thead sticky) بالای آن فریز بمانند. */}
              {items.length > 0 && (
                <div className="relative z-0 rounded-2xl bg-teal-500/10 backdrop-blur-2xl p-3 shadow-lg border border-teal-500/20 overflow-hidden" style={{ width: cardWidths.table ? `${cardWidths.table}px` : undefined, height: cardHeights.table ? `${cardHeights.table}px` : undefined }}>
                  <div
                    onPointerDown={startCardWidthResize("table")}
                    title="برای تغییر عرض این کادر بکشید"
                    className="absolute bottom-0 left-0 z-40 flex h-8 w-8 cursor-nwse-resize items-end justify-start select-none touch-none bg-teal-500/10 rounded-br-xl"
                  >
                    <span className="text-[11px] leading-none text-teal-700/60">◢</span>
                  </div>
                  <p className="text-xs text-blue-700 mb-2">
                    برای انتخاب ردیف یک‌بار و برای ویرایش آن <strong>دوبار</strong> روی ردیف کلیک کنید. با ردیف انتخاب‌شده، کلید
                    <strong> F3 </strong> پنجره‌ی خدمات و کلید <strong> F4 </strong> پنجره‌ی توضیحات را باز می‌کند.
                    عرض هر ستون از گوشه‌ی آن قابل تغییر دستی است.
                  </p>
                  {/* نوار انتخاب چندتایی / ویرایش گروهی */}
                  <div className="mb-2 flex flex-wrap items-center gap-2 rounded-xl bg-white/50 border border-teal-500/20 px-3 py-2">
                    <span className="text-sm font-bold text-blue-900">
                      {validSelectedIds.length > 0 ? `${validSelectedIds.length} قلم انتخاب شده` : "هیچ قلمی تیک نخورده"}
                    </span>
                    <button
                      type="button"
                      onClick={selectSameNameItems}
                      className="rounded-lg bg-teal-500/15 hover:bg-teal-500/30 px-3 py-1.5 text-xs font-bold text-teal-800"
                      title="همه‌ی اقلامِ هم‌نام با ردیفی که روی آن کلیک کرده‌اید را تیک می‌زند"
                    >
                      انتخاب هم‌نام‌ها
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedIds([])}
                      disabled={validSelectedIds.length === 0}
                      className="rounded-lg bg-gray-200 hover:bg-gray-300 px-3 py-1.5 text-xs font-bold text-gray-700 disabled:opacity-50"
                    >
                      لغو انتخاب
                    </button>
                    <button
                      type="button"
                      onClick={clearServicesForSelected}
                      disabled={validSelectedIds.length === 0}
                      className="rounded-lg bg-red-500/15 hover:bg-red-500/30 px-3 py-1.5 text-xs font-bold text-red-800 disabled:opacity-50"
                      title="خدمات قلم‌های انتخاب‌شده را پاک می‌کند"
                    >
                      پاک کردن خدمات
                    </button>
                    <button
                      type="button"
                      onClick={clearDescriptionsForSelected}
                      disabled={validSelectedIds.length === 0}
                      className="rounded-lg bg-red-500/15 hover:bg-red-500/30 px-3 py-1.5 text-xs font-bold text-red-800 disabled:opacity-50"
                      title="توضیحات قلم‌های انتخاب‌شده را پاک می‌کند"
                    >
                      پاک کردن توضیحات
                    </button>
                    <button
                      type="button"
                      onClick={openBulkModal}
                      disabled={validSelectedIds.length === 0}
                      className={`mr-auto rounded-lg px-4 py-1.5 text-sm font-bold text-white ${
                        validSelectedIds.length === 0 ? "bg-gray-400 cursor-not-allowed" : "bg-amber-500 hover:bg-amber-600"
                      }`}
                    >
                      ✎ ویرایش گروهی ({validSelectedIds.length})
                    </button>
                  </div>
                  {/* نوار افقیِ جدول عمداً پنهان است تا فقط نوار افقیِ پایین صفحه دیده شود؛
                      اسکرول افقی همچنان از همان نوار پایین (و با تنظیم scrollLeft) انجام می‌شود. */}
                  <div ref={itemsScrollRef} onScroll={syncBottomScrollFromTable} className="overflow-y-auto overflow-x-hidden max-h-[56vh]">
                  <table className="w-full text-sm text-blue-900 border-collapse">
                    <thead className="sticky top-0 z-20 bg-teal-600">
                      <tr className="border-b border-teal-500/30 bg-teal-600 text-white text-center">
                        <th className="p-0 font-bold border border-teal-500 whitespace-nowrap">
                          <div className="px-2.5 py-2.5 text-center" style={{ minWidth: "2.5rem" }}>
                            <input
                              type="checkbox"
                              checked={allItemsSelected}
                              onChange={toggleSelectAllItems}
                              title="انتخاب / لغو انتخاب همه"
                              className="w-4 h-4 accent-amber-500 cursor-pointer"
                            />
                          </div>
                        </th>
                        <th className="p-0 font-bold border border-teal-500 whitespace-nowrap">
                          <div className={`${resizableHeaderClass} px-2.5 py-2.5`} style={{ minWidth: "3rem", maxWidth: "10rem" }}>ردیف</div>
                        </th>
                        <th className="p-0 font-bold border border-teal-500 whitespace-nowrap">
                          <div className={`${resizableHeaderClass} px-2.5 py-2.5`} style={{ minWidth: "8rem", maxWidth: "20rem" }}>نام کالا</div>
                        </th>
                        <th className="p-0 font-bold border border-teal-500 whitespace-nowrap">
                          <div className={`${resizableHeaderClass} px-2.5 py-2.5`} style={{ minWidth: "5rem", maxWidth: "16rem" }}>کد نصب</div>
                        </th>
                        <th className="p-0 font-bold border border-teal-500 whitespace-nowrap">
                          <div className={`${resizableHeaderClass} px-2.5 py-2.5`} style={{ minWidth: "3.5rem", maxWidth: "10rem" }}>طول</div>
                        </th>
                        <th className="p-0 font-bold border border-teal-500 whitespace-nowrap">
                          <div className={`${resizableHeaderClass} px-2.5 py-2.5`} style={{ minWidth: "3.5rem", maxWidth: "10rem" }}>عرض</div>
                        </th>
                        <th className="p-0 font-bold border border-teal-500 whitespace-nowrap">
                          <div className={`${resizableHeaderClass} px-2.5 py-2.5`} style={{ minWidth: "3.5rem", maxWidth: "10rem" }}>تعداد</div>
                        </th>
                        <th className="p-0 font-bold border border-teal-500 whitespace-nowrap">
                          <div className={`${resizableHeaderClass} px-2.5 py-2.5`} style={{ minWidth: "5rem", maxWidth: "12rem" }}>متراژ</div>
                        </th>
                        <th className="p-0 font-bold border border-teal-500 whitespace-nowrap">
                          <div className={`${resizableHeaderClass} px-2.5 py-2.5`} style={{ minWidth: "4rem", maxWidth: "12rem" }}>محیط</div>
                        </th>
                        <th className="p-0 font-bold border border-teal-500 whitespace-nowrap">
                          <div className={`${resizableHeaderClass} px-2.5 py-2.5`} style={{ minWidth: "6rem", maxWidth: "14rem" }}>قیمت واحد</div>
                        </th>
                        <th className="p-0 font-bold border border-teal-500 whitespace-nowrap">
                          <div className={`${resizableHeaderClass} px-2.5 py-2.5`} style={{ minWidth: "6rem", maxWidth: "14rem" }}>قیمت کل</div>
                        </th>
                        <th className="p-0 font-bold border border-teal-500 whitespace-nowrap">
                          <div className={`${resizableHeaderClass} px-2.5 py-2.5`} style={{ minWidth: "12rem", maxWidth: "26rem" }}>خدمات (F3)</div>
                        </th>
                        <th className="p-0 font-bold border border-teal-500 whitespace-nowrap">
                          <div className={`${resizableHeaderClass} px-2.5 py-2.5`} style={{ minWidth: "6rem", maxWidth: "20rem" }}>توضیحات (F4)</div>
                        </th>
                        <th className="p-0 font-bold border border-teal-500 whitespace-nowrap">
                          <div className={`${resizableHeaderClass} px-2.5 py-2.5`} style={{ minWidth: "7rem", maxWidth: "14rem" }}>عملیات</div>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {items.map((item, index) => (
                        <tr
                          key={item.id}
                          onClick={() => setSelectedItemId(item.id)}
                          onDoubleClick={(e) => {
                            // دابل‌کلیک روی دکمه‌های داخل ردیف (خدمات/توضیحات/استپ/حذف) ویرایش را شروع نکند
                            if ((e.target as HTMLElement).closest("button")) return
                            setSelectedItemId(item.id)
                            startEditItem(item)
                          }}
                          className={`border-b border-teal-500/10 hover:bg-yellow-50 cursor-pointer transition-colors ${
                            item.flagged ? "bg-orange-100" : selectedIds.includes(item.id) ? "bg-amber-100/70" : "bg-white/40"
                          } ${editingItemId === item.id ? "ring-2 ring-inset ring-amber-400" : ""} ${
                            selectedItemId === item.id && editingItemId !== item.id ? "ring-2 ring-inset ring-teal-500" : ""
                          }`}
                          onContextMenu={(e) => {
                            e.preventDefault()
                            setContextMenu({ x: e.clientX, y: e.clientY, itemId: item.id })
                          }}
                        >
                          <td className="p-2.5 text-center border border-teal-100" onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
                            <input
                              type="checkbox"
                              checked={selectedIds.includes(item.id)}
                              onChange={() => toggleSelectItem(item.id)}
                              className="w-4 h-4 accent-amber-500 cursor-pointer"
                            />
                          </td>
                          <td className="p-2.5 text-center border border-teal-100">{index + 1}</td>
                          <td className="p-2.5 font-bold border border-teal-100 truncate" title={item.productName}>
                            {item.productCode && (
                              <bdi className="ml-1.5 inline-block rounded-md bg-teal-50 px-1.5 py-0.5 text-teal-700 font-mono text-xs font-bold">
                                {item.productCode}
                              </bdi>
                            )}
                            <bdi>{item.productName}</bdi>
                          </td>
                          <td className="p-2.5 text-center border border-teal-100" onClick={(e) => e.stopPropagation()}>
                            <div className="flex items-center justify-center gap-1">
                              <span className="truncate" title={item.installCode}>{item.installCode || "—"}</span>
                              {item.installCode && (
                                <button
                                  onClick={(e) => { e.stopPropagation(); openCopyModal("installCode", item.id) }}
                                  title="کپی کد نصب به قطعات دیگر"
                                  className="shrink-0 rounded-md bg-teal-500/15 hover:bg-teal-500/30 px-1.5 py-1 text-xs font-bold text-teal-800"
                                >
                                  ⧉
                                </button>
                              )}
                            </div>
                          </td>
                          <td className="p-2.5 text-center border border-teal-100">{item.length}</td>
                          <td className="p-2.5 text-center border border-teal-100">{item.width}</td>
                          <td className="p-2.5 text-center font-bold border border-teal-100">{item.quantity}</td>
                          <td className="p-2.5 text-center border border-teal-100">{displayItemMeterage(item) || "—"}</td>
                          <td className="p-2.5 text-center border border-teal-100">{item.perimeter || "—"}</td>
                          <td className="p-2.5 text-left border border-teal-100">{formatPrice(item.unitPrice)}</td>
                          <td className="p-2.5 font-bold text-teal-700 text-left border border-teal-100">{item.totalPrice}</td>
                          <td className="p-2.5 border border-teal-100 text-center">
                            <div className="flex items-center gap-1">
                              <button
                                onClick={(e) => { e.stopPropagation(); openServices(item.id) }}
                                className={`flex-1 rounded-lg px-2 py-1.5 text-xs font-bold leading-5 whitespace-normal break-words ${
                                  item.services.length > 0 ? "bg-amber-500/25 text-amber-900" : "bg-amber-500/15 hover:bg-amber-500/30 text-amber-800"
                                }`}
                                title={item.services.length > 0 ? item.services.map((s) => s.title).join("، ") : "افزودن خدمات (F3)"}
                              >
                                {item.services.length > 0 ? item.services.map((s) => s.title).join("، ") : "افزودن"}
                              </button>
                              {item.services.length > 0 && (
                                <button
                                  onClick={(e) => { e.stopPropagation(); clearItemServices(item.id) }}
                                  title="حذف خدمات"
                                  className="shrink-0 rounded-lg bg-red-500/15 hover:bg-red-500/30 px-1.5 py-1.5 text-xs font-bold text-red-700"
                                >
                                  ✕
                                </button>
                              )}
                            </div>
                          </td>
                          <td className="p-2.5 border border-teal-100 text-center">
                            <div className="flex items-center gap-1">
                              <button
                                onClick={(e) => { e.stopPropagation(); openDescriptionModal(item.id) }}
                                className={`flex-1 rounded-lg px-2 py-1.5 text-xs font-bold leading-5 whitespace-normal break-words text-right ${
                                  "bg-teal-700 text-teal-50 hover:bg-teal-800"
                                }`}
                                title={item.description || "افزودن توضیحات (F4)"}
                              >
                                {item.description || "افزودن"}
                              </button>
                              {item.description && (
                                <button
                                  onClick={(e) => { e.stopPropagation(); clearItemDescription(item.id) }}
                                  title="حذف توضیحات"
                                  className="shrink-0 rounded-lg bg-red-500/15 hover:bg-red-500/30 px-1.5 py-1.5 text-xs font-bold text-red-700"
                                >
                                  ✕
                                </button>
                              )}
                            </div>
                          </td>
                          <td className="p-2.5 border border-teal-100">
                            <div className="flex gap-1 justify-center">
                              <button
                                onClick={(e) => { e.stopPropagation(); toggleItemFlag(item.id) }}
                                title="علامت‌گذاری برای بررسی/تغییر بعدی ابعاد"
                                className={`rounded-lg px-2 py-1 text-xs font-bold ${
                                  item.flagged ? "bg-orange-500 text-white" : "bg-orange-500/15 hover:bg-orange-500/30 text-orange-800"
                                }`}
                              >
                                استپ
                              </button>
                              <button
                                onClick={(e) => { e.stopPropagation(); duplicateItem(item.id) }}
                                title="کپی کامل این سطر"
                                className="rounded-lg bg-teal-700 hover:bg-teal-800 px-2 py-1 text-xs font-bold text-teal-50"
                              >
                                کپی
                              </button>
                              <button
                                onClick={(e) => { e.stopPropagation(); removeItem(item.id) }}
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
                  </div>
                </div>
              )}
            </div>

            {/* دستگیره‌ی تغییر عرض بین دو ستون */}
            <div
              onMouseDown={startPanelsResize}
              title="برای تغییر عرض بکشید"
              className="hidden lg:flex w-4 shrink-0 cursor-col-resize items-center justify-center group select-none"
            >
              <div className="w-1.5 h-20 rounded-full bg-teal-500/30 group-hover:bg-teal-500/60 transition-colors" />
            </div>

            {/* بخش آپلود نقشه — با اسکرول صفحه ثابت می‌ماند (sticky) تا هنگام وارد کردن اقلام
                زیاد، تصویر نقشه از جلوی چشم خارج نشود و بشود همزمان با آن چک کرد. lg:self-start
                کشش عمودیِ items-stretch والد را برای همین ستون خنثی می‌کند تا sticky کار کند،
                و lg:max-h با overflow-y-auto داخلیِ لیست عکس‌ها ترکیب می‌شود تا اگر عکس‌ها
                زیاد شدند، خودِ همان قسمت اسکرول شود نه کل صفحه. */}
            <div ref={mapColRef} className="w-full lg:flex-1 min-w-0 lg:self-stretch">
              <div
                ref={mapPanelRef}
                className="rounded-2xl bg-teal-500/10 backdrop-blur-2xl p-4 shadow-lg border border-teal-500/20 flex flex-col lg:fixed lg:z-20"
              >
                <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
                  <h2 className="text-xl font-bold text-blue-950">تصویر نقشه</h2>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="rounded-xl bg-teal-500 hover:bg-teal-600 px-4 py-2 text-sm font-bold text-white whitespace-nowrap"
                    >
                      + افزودن تصویر
                    </button>
                    <button
                      type="button"
                      onClick={() => pdfInputRef.current?.click()}
                      className="rounded-xl bg-red-500 hover:bg-red-600 px-4 py-2 text-sm font-bold text-white whitespace-nowrap"
                    >
                      + افزودن PDF
                    </button>
                  </div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={handleMapUpload}
                    className="hidden"
                  />
                  <input
                    ref={pdfInputRef}
                    type="file"
                    accept=".pdf,application/pdf"
                    multiple
                    onChange={handleMapUpload}
                    className="hidden"
                  />
                </div>

                <div
                  className="relative rounded-xl bg-white/50 border border-teal-500/20 p-3 min-w-[280px] max-w-full overflow-y-auto flex-1"
                  style={{ width: cardWidths.map ? `${cardWidths.map}px` : "100%", height: cardHeights.map ? `${cardHeights.map}px` : undefined, minHeight: "260px" }}
                >
                  <div
                    onPointerDown={startCardWidthResize("map")}
                    title="برای تغییر عرض این کادر بکشید"
                    className="absolute bottom-0 left-0 z-40 flex h-8 w-8 cursor-nwse-resize items-end justify-start select-none touch-none bg-teal-500/10 rounded-br-xl"
                  >
                    <span className="text-[11px] leading-none text-teal-700/60">◢</span>
                  </div>
                  {mapImages.length === 0 ? (
                    <div className="flex flex-col items-center justify-center h-full text-center py-16">
                      <p className="text-blue-950 font-bold text-lg mb-1">آپلود تصویر نقشه اتوکد</p>
                      <p className="text-sm text-gray-500">چند تصویر می‌توانید اضافه کنید</p>
                    </div>
                  ) : (
                    <div className="flex flex-col gap-4">
                      {mapImages.map((img) => (
                        <div key={img.id} className="border rounded-lg overflow-hidden bg-white">
                          {img.type === "pdf" ? (
                            <iframe
                              src={img.url}
                              title={img.name}
                              className="w-full h-[420px] cursor-pointer"
                              onClick={() => setPreviewFile({ url: img.url, type: "pdf" })}
                            />
                          ) : (
                            <img
                              src={img.url}
                              alt={img.name}
                              className="w-full h-auto object-contain cursor-pointer"
                              style={{ transform: `rotate(${img.rotation || 0}deg)` }}
                              onClick={() => setPreviewFile({ url: img.url, type: "image", rotation: img.rotation || 0 })}
                            />
                          )}
                          <div className="flex items-center justify-between px-3 py-2 bg-teal-50/60 border-t border-teal-100 gap-2">
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                onClick={() => removeMapImage(img.id)}
                                className="rounded-lg bg-red-500/15 hover:bg-red-500/30 px-3 py-1 text-xs font-bold text-red-700"
                              >
                                حذف
                              </button>
                              {img.type === "pdf" && (
                                <button
                                  onClick={() => setPreviewFile({ url: img.url, type: "pdf" })}
                                  className="rounded-lg bg-teal-500/15 hover:bg-teal-500/30 px-3 py-1 text-xs font-bold text-teal-800"
                                >
                                  تمام‌صفحه
                                </button>
                              )}
                              {img.type !== "pdf" && (
                                <>
                                  <button
                                    onClick={() => rotateMapImage(img.id, 90)}
                                    title="چرخش ۹۰ درجه"
                                    className="rounded-lg bg-teal-500/15 hover:bg-teal-500/30 px-2.5 py-1 text-sm font-bold text-teal-800"
                                  >
                                    ↻
                                  </button>
                                  <button
                                    onClick={() => rotateMapImage(img.id, -90)}
                                    title="چرخش ۹۰ درجه در جهت مخالف"
                                    className="rounded-lg bg-teal-500/15 hover:bg-teal-500/30 px-2.5 py-1 text-sm font-bold text-teal-800"
                                  >
                                    ↺
                                  </button>
                                  {!!(img.rotation && img.rotation % 360 !== 0) && (
                                    <span className="text-[11px] font-bold text-teal-700">{img.rotation}°</span>
                                  )}
                                </>
                              )}
                            </div>
                            <span className="text-xs font-bold text-teal-800 truncate max-w-[50%]">{img.name}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                <p className="text-xs text-gray-500 mt-1">می‌توانید گوشه پایین-چپ کادر را بگیرید و عرض را تغییر دهید</p>
              </div>
            </div>

            {/* راست‌کلیک */}
            {contextMenu && (
              <div className="fixed z-[300] min-w-[240px] rounded-xl bg-white shadow-2xl border border-teal-200 py-2" style={{ top: contextMenu.y, left: contextMenu.x }} onClick={(e) => e.stopPropagation()}>
                <button
                  onClick={() => openCopyModal("services", contextMenu.itemId)}
                  className="w-full text-right px-4 py-3 text-base font-bold text-blue-900 hover:bg-yellow-100"
                >
                  کپی سختی کار به قطعات دیگر
                </button>
                <button
                  onClick={() => openCopyModal("description", contextMenu.itemId)}
                  className="w-full text-right px-4 py-3 text-base font-bold text-blue-900 hover:bg-yellow-100 border-t border-teal-100"
                >
                  کپی توضیحات به قطعات دیگر
                </button>
                <button
                  onClick={() => openCopyModal("installCode", contextMenu.itemId)}
                  className="w-full text-right px-4 py-3 text-base font-bold text-blue-900 hover:bg-yellow-100 border-t border-teal-100"
                >
                  کپی کد نصب به قطعات دیگر
                </button>
                <button
                  onClick={() => setContextMenu(null)}
                  className="w-full text-right px-4 py-2 text-sm text-gray-500 hover:bg-gray-50 border-t border-gray-100"
                >
                  بستن
                </button>
              </div>
            )}

            {/* نوار پایین */}
            {items.length > 0 && (
              <div className="fixed bottom-0 left-0 right-0 z-30 bg-white/95 border-t border-teal-500/30 shadow-lg">
                {/* عرض نوار پایین باید برابرِ قسمت قابل مشاهدهٔ جدول باشد،
                    وگرنه چون نوار تمام عرض صفحه را میگیرد اسکرولش تقریباً دیده نمیشود. */}
                {items.length > 0 && tableScrollW > tableClientW + 4 && (
                  <div
                    className="pt-1.5"
                    style={{ width: tableClientW, maxWidth: "100%", marginLeft: tableLeft }}
                  >
                    <div
                      ref={bottomHScrollRef}
                      onScroll={syncTableFromBottomScroll}
                      className="w-full overflow-x-auto"
                      title="اسکرول افقی جدول اقلام"
                    >
                      <div style={{ width: tableScrollW, height: 1 }} />
                    </div>
                  </div>
                )}
                <div className="max-w-[1920px] mx-auto px-5 py-3 flex flex-wrap items-center justify-between gap-y-2">
                  <div className="text-sm md:text-base font-bold text-blue-900 flex flex-wrap items-center gap-x-4 gap-y-1">
                    <span>تعداد کل: <span className="text-teal-700">{calculatedTotalQuantity}</span></span>
                    <span className="text-gray-300">|</span>
                    <span>متراژ کل: <span className="text-teal-700">{calculatedTotalMeterage}</span></span>
                    <span className="text-gray-300">|</span>
                    <span>محیط کل: <span className="text-teal-700">{calculatedTotalPerimeter}</span></span>
                    <span className="text-gray-300">|</span>
                    <span>مبلغ کل: <span className="text-teal-700 text-lg">{grandTotal.toLocaleString("en-US")}</span> ریال</span>
                    {hasDiscount && (
                      <>
                        <span className="text-gray-300">|</span>
                        <span>
                          تخفیف:{" "}
                          <span className="text-rose-600">
                            -{discountAmount.toLocaleString("en-US")}
                          </span>
                        </span>
                      </>
                    )}
                    {hasExtra && extraAmountValue > 0 && (
                      <>
                        <span className="text-gray-300">|</span>
                        <span>
                          اضافات:{" "}
                          <span className="text-sky-700">
                            +{extraAmountValue.toLocaleString("en-US")}
                          </span>
                        </span>
                      </>
                    )}
                    {(hasDiscount || isOfficialInvoice || (hasExtra && extraAmountValue > 0)) && (
                      <>
                        <span className="text-gray-300">|</span>
                        <span>
                          مبلغ نهایی:{" "}
                          <span className="text-teal-700 text-lg">
                            {finalTotal.toLocaleString("en-US")}
                          </span>{" "}
                          ریال
                        </span>
                      </>
                    )}
                  </div>
                  <button onClick={() => setShowInvoice(true)} className="rounded-xl bg-teal-600 hover:bg-teal-700 px-6 py-2.5 text-base font-bold text-white">
                    نمایش پیش‌فاکتور
                  </button>
                </div>
              </div>
            )}

            {/* پیش‌نمایش تصویر */}
            {previewFile && (
              <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/90" onClick={() => setPreviewFile(null)}>
                {previewFile.type === "pdf" ? (
                  <iframe
                    src={previewFile.url}
                    title="پیش‌نمایش PDF"
                    className="w-[95vw] h-[95vh] bg-white rounded-lg"
                    onClick={(e) => e.stopPropagation()}
                  />
                ) : (
                  <img
                    src={previewFile.url}
                    alt="پیش‌نمایش"
                    className="max-h-[95vh] max-w-[95vw] object-contain"
                    style={{ transform: `rotate(${previewFile.rotation || 0}deg)` }}
                    onClick={(e) => e.stopPropagation()}
                  />
                )}
                {previewFile.type === "image" && (
                  <div className="absolute top-5 right-5 flex gap-2" onClick={(e) => e.stopPropagation()}>
                    <button
                      onClick={() => rotatePreview(90)}
                      title="چرخش ۹۰ درجه"
                      className="rounded-lg bg-white/20 px-4 py-2 text-xl font-bold text-white hover:bg-white/30"
                    >
                      ↻
                    </button>
                    <button
                      onClick={() => rotatePreview(-90)}
                      title="چرخش ۹۰ درجه در جهت مخالف"
                      className="rounded-lg bg-white/20 px-4 py-2 text-xl font-bold text-white hover:bg-white/30"
                    >
                      ↺
                    </button>
                  </div>
                )}
                <button onClick={() => setPreviewFile(null)} className="absolute top-5 left-5 rounded-full bg-white/20 text-white text-2xl w-12 h-12 flex items-center justify-center">✕</button>
              </div>
            )}

            {/* مودال نصب */}
            {showInstallModal && (
              <div className="fixed inset-0 z-[160] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
                <div className="w-full max-w-lg rounded-2xl bg-white shadow-2xl p-6">
                  <h3 className="text-xl font-bold text-blue-950 mb-4">اطلاعات نصب</h3>
                  <div className="space-y-4">
                    <div>
                      <label className={labelClass}>تاریخ نصب</label>
                      <DatePicker value={installDate} onChange={setInstallDate} calendar={persian} locale={persian_fa} inputClass={inputClass} portal zIndex={1100} placeholder="انتخاب تاریخ" />
                    </div>
                    <div>
                      <label className={labelClass}>آدرس محل نصب</label>
                      <textarea value={installAddress} onChange={(e) => setInstallAddress(e.target.value)} rows={2} className={inputClass + " resize-none"} />
                    </div>
                    <div>
                      <label className={labelClass}>شماره تماس مسئول در محل</label>
                      <input type="text" value={installPhone} onChange={(e) => setInstallPhone(e.target.value)} className={inputClass} placeholder="۰۹۱۲..." />
                    </div>
                    <div>
                      <label className={labelClass}>توضیحات نصب</label>
                      <textarea value={installNotes} onChange={(e) => setInstallNotes(e.target.value)} rows={2} className={inputClass + " resize-none"} placeholder="طبقه، داربست، ساعت مناسب..." />
                    </div>
                  </div>
                  <div className="flex justify-end gap-3 mt-6">
                    <button onClick={() => { setShowInstallModal(false); if (!installDate) setHasInstallation(false) }} className="rounded-xl border border-gray-300 px-5 py-2.5 text-base font-bold text-blue-900">انصراف</button>
                    <button onClick={() => setShowInstallModal(false)} className="rounded-xl bg-teal-500 hover:bg-teal-600 px-5 py-2.5 text-base font-bold text-white">تأیید</button>
                  </div>
                </div>
              </div>
            )}

            {/* پاپ‌آپ توضیحات قلم */}
            {showDescriptionModal && (
              <div className="fixed inset-0 z-[155] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
                <div className="w-full max-w-lg rounded-2xl bg-white shadow-2xl p-6">
                  <h3 className="text-xl font-bold text-blue-950 mb-4">توضیحات قلم</h3>

                  {currentDescItem && (
                    <div className="mb-4 rounded-xl bg-teal-50 border border-teal-200 px-4 py-3 text-sm">
                      <span className="font-bold text-blue-900">قلم: </span>
                      {currentDescItem.productName}
                      <span className="mx-2 text-teal-600">|</span>
                      طول: <strong>{currentDescItem.length}</strong> × عرض: <strong>{currentDescItem.width}</strong>
                    </div>
                  )}

                  {modalDescParts.length > 0 && (
                    <div className="mb-3 flex flex-wrap gap-2">
                      {modalDescParts.map((d) => (
                        <span
                          key={d}
                          className="flex items-center gap-1.5 rounded-lg bg-teal-100 px-2.5 py-1.5 text-sm font-bold text-teal-900"
                        >
                          {d}
                          <button
                            type="button"
                            title="حذف این توضیح"
                            onClick={() => setModalDescParts((prev) => prev.filter((x) => x !== d))}
                            className="text-base leading-none text-red-600 hover:text-red-800"
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="relative" onClick={(e) => e.stopPropagation()}>
                    <label className={labelClass}>{modalDescParts.length > 0 ? "افزودن توضیح دیگر" : "توضیحات"}</label>
                    <input
                      ref={descInputRef}
                      type="text"
                      value={modalDescriptionSearch}
                      onChange={(e) => {
                        setModalDescriptionSearch(e.target.value)
                        setModalDescription(e.target.value)
                        setShowModalDescDropdown(true)
                      }}
                      onFocus={() => setShowModalDescDropdown(true)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault()
                          if (e.shiftKey) {
                            // Shift+Enter: متن تایپ‌شده به‌عنوان یک توضیح اضافه می‌شود و پنجره باز می‌ماند
                            addDescriptionPart(modalDescriptionSearch)
                          } else if ((e.ctrlKey || e.metaKey) && canAddDescription) {
                            // Ctrl+Enter: افزودن به لیست مشترک و ثبت روی قلم
                            addDescriptionToList().then((t) => {
                              if (t) saveDescriptionText(buildDescriptionText(modalDescParts, t))
                            })
                          } else {
                            saveDescription()
                          }
                        }
                      }}
                      placeholder="جستجو یا وارد کردن توضیحات..."
                      className={inputClass}
                      autoFocus
                    />
                    {showModalDescDropdown &&
                      (filteredModalDescriptions.some((d) => !modalDescParts.includes(d)) || canAddDescription) && (
                      <div className="absolute z-50 mt-1 w-full max-h-56 overflow-y-auto rounded-xl border border-teal-200 bg-white shadow-2xl">
                        {canAddDescription && (
                          <button
                            type="button"
                            onClick={async () => {
                              const t = await addDescriptionToList()
                              if (t) addDescriptionPart(t)
                            }}
                            disabled={addingDescription}
                            className="sticky top-0 z-10 w-full text-right px-4 py-2.5 text-sm font-bold text-teal-800 bg-teal-50 hover:bg-teal-100 border-b border-teal-200 disabled:opacity-60"
                          >
                            {addingDescription ? "در حال ذخیره..." : `+ افزودن «${modalDescriptionSearch.trim()}» به لیست توضیحات`}
                            <span className="mr-2 text-xs font-normal text-teal-600">(Ctrl+Enter)</span>
                          </button>
                        )}
                        {filteredModalDescriptions
                          .filter((d) => !modalDescParts.includes(d))
                          .map((d) => (
                            <button
                              key={d}
                              type="button"
                              onClick={() => addDescriptionPart(d)}
                              className="w-full text-right px-4 py-2.5 text-sm font-bold text-blue-900 hover:bg-yellow-100 border-b border-teal-50"
                            >
                              {d}
                            </button>
                          ))}
                      </div>
                    )}
                    <p className="mt-2 text-xs text-gray-500">
                      برای چند توضیح، هر مورد را از لیست انتخاب کنید (یا تایپ کنید و Shift+Enter بزنید). Enter یا «تأیید» همه را ذخیره می‌کند.
                    </p>
                  </div>

                  <div className="flex justify-end gap-3 mt-6">
                    <button onClick={() => setShowDescriptionModal(false)} className="rounded-xl border border-gray-300 px-5 py-2.5 text-base font-bold text-blue-900">انصراف</button>
                    <button onClick={saveDescription} className="rounded-xl bg-teal-500 hover:bg-teal-600 px-5 py-2.5 text-base font-bold text-white">تأیید</button>
                  </div>
                </div>
              </div>
            )}

            {/* مودال ویرایش گروهی اقلام انتخاب‌شده */}
            {showBulkModal && (
              <div className="fixed inset-0 z-[175] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
                <div
                  className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-2xl bg-white shadow-2xl p-6"
                  onKeyDown={(e) => {
                    const t = e.target as HTMLElement
                    if (e.key === "Enter" && (t.tagName === "INPUT" || t.tagName === "SELECT") && !t.closest("[data-bulk-product]")) {
                      e.preventDefault()
                      applyBulkEdit()
                    }
                  }}
                >
                  <h3 className="text-xl font-bold text-blue-950 mb-1">ویرایش گروهی اقلام</h3>
                  <p className="text-sm text-blue-700 mb-4">
                    تغییرات روی <strong>{validSelectedIds.length}</strong> قلم انتخاب‌شده اعمال می‌شود. فیلدی که خالی بماند تغییر نمی‌کند.
                  </p>

                  <div className="mb-4 flex flex-wrap gap-1.5 rounded-xl bg-teal-50 border border-teal-200 p-3 max-h-28 overflow-y-auto">
                    {items
                      .map((it, idx) => ({ it, idx }))
                      .filter(({ it }) => validSelectedIds.includes(it.id))
                      .map(({ it, idx }) => (
                        <span key={it.id} className="rounded-md bg-white border border-teal-200 px-2 py-0.5 text-xs font-bold text-blue-900">
                          {idx + 1}: <bdi>{it.productName}</bdi> ({it.length}×{it.width})
                        </span>
                      ))}
                  </div>

                  <div className="space-y-4">
                    <div className="relative" data-bulk-product onClick={(e) => e.stopPropagation()}>
                      <label className={labelClass}>نام کالای جدید</label>
                      <input
                        type="text"
                        value={bulkProduct}
                        onChange={(e) => {
                          setBulkProduct(e.target.value)
                          setBulkProductCode("")
                          setBulkActiveIndex(0)
                          setShowBulkProductDropdown(true)
                        }}
                        onFocus={() => setShowBulkProductDropdown(true)}
                        onKeyDown={(e) => {
                          const listOpen = showBulkProductDropdown && filteredBulkProducts.length > 0
                          if (e.key === "ArrowDown" && listOpen) {
                            e.preventDefault()
                            setBulkActiveIndex((i) => Math.min(i + 1, filteredBulkProducts.length - 1))
                          } else if (e.key === "ArrowUp" && listOpen) {
                            e.preventDefault()
                            setBulkActiveIndex((i) => Math.max(i - 1, 0))
                          } else if (e.key === "Enter") {
                            e.preventDefault()
                            if (listOpen && bulkProduct.trim()) {
                              pickBulkProduct(filteredBulkProducts[Math.min(bulkActiveIndex, filteredBulkProducts.length - 1)])
                            } else {
                              focusRef(bulkPriceRef)
                            }
                          }
                        }}
                        placeholder="جستجوی کالا... (خالی = بدون تغییر)"
                        className={inputClass}
                        autoComplete="off"
                        autoFocus
                      />
                      {showBulkProductDropdown && bulkProduct.trim() && filteredBulkProducts.length > 0 && (
                        <div className="absolute z-50 mt-1 w-full max-h-64 overflow-y-auto rounded-xl border border-teal-200 bg-white shadow-2xl">
                          {filteredBulkProducts.map((p, idx) => (
                            <button
                              key={p.code || p.name}
                              type="button"
                              ref={(el) => {
                                if (el && idx === bulkActiveIndex) el.scrollIntoView({ block: "nearest" })
                              }}
                              onClick={() => pickBulkProduct(p)}
                              className={`flex w-full items-center gap-2 text-right px-3 py-2 text-sm font-bold text-blue-900 hover:bg-cyan-400/15 border-b border-teal-50 ${
                                idx === bulkActiveIndex ? "bg-cyan-400/25 text-white" : ""
                              }`}
                            >
                              <bdi className="shrink-0 rounded-md bg-teal-50 px-1.5 py-0.5 text-teal-700 font-mono text-xs">{p.code}</bdi>
                              <bdi>{p.name}</bdi>
                            </button>
                          ))}
                        </div>
                      )}
                      <p className="mt-1 text-xs text-gray-500">با انتخاب کالا از لیست، اگر قیمتی برایش ثبت شده باشد در «قیمت واحد» گذاشته می‌شود (قابل تغییر یا پاک‌کردن).</p>
                    </div>

                    <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                      <div>
                        <label className={labelClass}>قیمت واحد</label>
                        <input
                          ref={bulkPriceRef}
                          type="text"
                          value={bulkUnitPrice}
                          onChange={(e) => setBulkUnitPrice(formatWithCommas(e.target.value))}
                          className={`${inputClass} font-bold`}
                          autoComplete="off"
                        />
                      </div>
                      <div>
                        <label className={labelClass}>تعداد</label>
                        <input
                          type="number"
                          value={bulkQuantity}
                          onChange={(e) => setBulkQuantity(e.target.value)}
                          onWheel={blockWheelChange}
                          className={inputClass}
                        />
                      </div>
                      <div>
                        <label className={labelClass}>واحد</label>
                        <select value={bulkUnit} onChange={(e) => setBulkUnit(e.target.value)} className={inputClass}>
                          <option value="">بدون تغییر</option>
                          <option value="مترمربع">مترمربع</option>
                          <option value="عددی">عددی</option>
                        </select>
                      </div>
                      <div>
                        <label className={labelClass}>طول (cm)</label>
                        <input type="number" value={bulkLength} onChange={(e) => setBulkLength(e.target.value)} onWheel={blockWheelChange} className={inputClass} />
                      </div>
                      <div>
                        <label className={labelClass}>عرض (cm)</label>
                        <input type="number" value={bulkWidth} onChange={(e) => setBulkWidth(e.target.value)} onWheel={blockWheelChange} className={inputClass} />
                      </div>
                      <div>
                        <label className={labelClass}>کد نصب</label>
                        <input type="text" value={bulkInstallCode} onChange={(e) => setBulkInstallCode(e.target.value)} className={inputClass} />
                      </div>
                    </div>

                    <p className="text-xs text-gray-500">
                      متراژ، محیط و قیمت کل هر قلم دوباره محاسبه می‌شود؛ خدمات وابسته به ابعاد (مثل محیط یا مترمربع) هم با ابعاد/تعداد جدید به‌روز می‌شوند. قیمت خدماتی که بر اساس ضخامت شیشه ثبت شده‌اند با عوض‌شدن نام کالا تغییر نمی‌کند. کلید Enter = اعمال.
                    </p>
                  </div>

                  <div className="flex justify-end gap-3 mt-6">
                    <button onClick={() => setShowBulkModal(false)} className="rounded-xl border border-gray-300 px-5 py-2.5 text-base font-bold text-blue-900">انصراف</button>
                    <button onClick={applyBulkEdit} className="rounded-xl bg-amber-500 hover:bg-amber-600 px-5 py-2.5 text-base font-bold text-white">
                      اعمال روی {validSelectedIds.length} قلم
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* مودال انتخاب قطعات برای کپی خدمات/توضیحات */}
            {copyModal && copySource && (
              <div className="fixed inset-0 z-[170] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
                <div className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-2xl bg-white shadow-2xl p-6">
                  <h3 className="text-xl font-bold text-blue-950 mb-2">
                    {copyModal.type === "services"
                      ? "کپی سختی کار به قطعات دیگر"
                      : copyModal.type === "description"
                        ? "کپی توضیحات به قطعات دیگر"
                        : "کپی کد نصب به قطعات دیگر"}
                  </h3>
                  <p className="text-sm text-blue-700 mb-3">
                    {copyModal.type === "services"
                      ? "خدمات این قلم روی قطعات انتخاب‌شده کپی می‌شود. قطعاتی که از قبل خدمات دارند در بالا و قطعات بدون خدمات در پایین نمایش داده می‌شوند."
                      : copyModal.type === "description"
                        ? "توضیحات این قلم روی قطعات انتخاب‌شده کپی می‌شود. قطعاتی که از قبل توضیحات دارند در لیست نمایش داده نمی‌شوند."
                        : "کد نصب این قلم روی قطعات انتخاب‌شده قرار می‌گیرد."}
                  </p>

                  <div className="mb-3 rounded-xl bg-teal-50 border border-teal-200 px-4 py-2.5 text-sm">
                    <span className="font-bold text-blue-900">قلم مبدأ: </span>
                    <bdi>{copySource.productName}</bdi>
                    <span className="mx-2 text-teal-600">|</span>
                    {copySource.length} × {copySource.width}
                  </div>

                  <div className="flex flex-wrap gap-2 mb-3">
                    <button
                      type="button"
                      onClick={() =>
                        setCopyTargetIds(
                          copyTargets
                            .filter((t) => normalizeText(t.productName) === normalizeText(copySource.productName))
                            .map((t) => t.id)
                        )
                      }
                      className="rounded-lg bg-teal-500/15 hover:bg-teal-500/30 px-3 py-1.5 text-xs font-bold text-teal-800"
                    >
                      فقط هم‌نام با این قلم
                    </button>
                    <button
                      type="button"
                      onClick={() => setCopyTargetIds([])}
                      className="rounded-lg bg-gray-200 hover:bg-gray-300 px-3 py-1.5 text-xs font-bold text-gray-700"
                    >
                      هیچ‌کدام
                    </button>
                  </div>

                  <div className="flex-1 overflow-y-auto rounded-xl border border-teal-200">
                    {copyTargets.length === 0 ? (
                      <p className="p-6 text-center text-blue-500 font-semibold">قلم دیگری برای کپی وجود ندارد</p>
                    ) : copyModal?.type === "services" ? (
                      <>
                        {copyTargets
                          .filter((t) => t.services.length > 0)
                          .map((t) => renderCopyTargetRow(t))}
                        {copyTargets.some((t) => t.services.length > 0) &&
                          copyTargets.some((t) => t.services.length === 0) && (
                            <div className="border-t-2 border-dashed border-teal-400 my-1" />
                          )}
                        {copyTargets
                          .filter((t) => t.services.length === 0)
                          .map((t) => renderCopyTargetRow(t))}
                      </>
                    ) : (
                      copyTargets.map((t) => renderCopyTargetRow(t))
                    )}
                  </div>

                  <div className="flex justify-end gap-3 mt-4">
                    <button
                      onClick={() => { setCopyModal(null); setCopyTargetIds([]) }}
                      className="rounded-xl border border-gray-300 px-5 py-2.5 text-base font-bold text-blue-900"
                    >
                      انصراف
                    </button>
                    <button
                      onClick={applyCopy}
                      disabled={copyTargetIds.length === 0}
                      className={`rounded-xl px-5 py-2.5 text-base font-bold text-white ${
                        copyTargetIds.length === 0 ? "bg-gray-400 cursor-not-allowed" : "bg-teal-500 hover:bg-teal-600"
                      }`}
                    >
                      کپی به {copyTargetIds.length} قلم
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* مودال خدمات کامل */}
            {showServices && (
              <div className="fixed inset-0 z-[150] flex items-center justify-center bg-black/40 p-2 md:p-4">
                <div className="flex max-h-[94vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl lg:flex-row">
                  {/* ستون فرم خدمات */}
                  <div className="min-h-0 min-w-0 flex-1 overflow-y-auto p-4 md:p-6">
                  <div className="mb-4 flex items-center justify-between gap-2">
                    <h3 className="text-2xl font-bold text-blue-950">خدمات (سختی کار)</h3>
                    <button
                      type="button"
                      onClick={() => setShowServiceMap((v) => !v)}
                      className="rounded-lg bg-teal-500/15 hover:bg-teal-500/30 px-3 py-1.5 text-sm font-bold text-teal-800 lg:hidden"
                    >
                      {showServiceMap ? "بستن نقشه" : "نمایش نقشه"}
                    </button>
                  </div>

                  {currentItem && (
                    <div className="mb-4 rounded-xl bg-teal-50 border border-teal-200 px-4 py-3 text-base">
                      <span className="font-bold text-blue-900">قلم: </span>
                      {currentItem.productName}
                      <span className="mx-2 text-teal-600">|</span>
                      طول: <strong>{currentItem.length}</strong> × عرض: <strong>{currentItem.width}</strong>
                      <span className="mx-2 text-teal-600">|</span>
                      تعداد: <strong>{currentItem.quantity}</strong>
                      <span className="mx-2 text-teal-600">|</span>
                      متراژ: {currentItem.meterage}
                    </div>
                  )}

                  <div className="mb-4">
                    <input
                      ref={serviceSearchRef}
                      type="text"
                      value={serviceSearch}
                      onChange={(e) => {
                        setServiceSearch(e.target.value)
                        setServiceActiveIndex(0)
                      }}
                      onKeyDown={(e) => {
                        const listOpen = serviceSearch.trim() !== "" && allFilteredServices.length > 0
                        if (e.key === "ArrowDown" && listOpen) {
                          e.preventDefault()
                          setServiceActiveIndex((i) => Math.min(i + 1, allFilteredServices.length - 1))
                        } else if (e.key === "ArrowUp" && listOpen) {
                          e.preventDefault()
                          setServiceActiveIndex((i) => Math.max(i - 1, 0))
                        } else if (e.key === "Enter") {
                          e.preventDefault()
                          if (listOpen) {
                            // خدمتِ هایلایت‌شده (با کیبورد) بدون نیاز به موس انتخاب می‌شود
                            const picked = allFilteredServices[Math.min(serviceActiveIndex, allFilteredServices.length - 1)]
                            pickService(picked.name)
                            setServiceSearch("")
                            setServiceActiveIndex(0)
                            setTimeout(() => focusRef(svcUnitRef), 0)
                          } else {
                            focusRef(svcTitleRef)
                          }
                        }
                      }}
                      placeholder="جستجوی خدمت... (مثلاً یک حرف مثل «د» برای دیاموند)"
                      autoFocus
                      className="w-full rounded-xl border border-teal-500/40 px-4 py-3.5 text-lg font-semibold text-blue-950 focus:border-teal-500 focus:outline-none hover:bg-yellow-100 transition-colors"
                    />
                  </div>

                  {serviceSearch.trim() !== "" && (
                    <div className="mb-4 max-h-[28rem] overflow-y-auto rounded-xl border border-teal-200 bg-teal-50 p-3">
                      <div className="flex flex-col gap-1.5">
                        {allFilteredServices.length > 0 ? (
                          (() => {
                            let lastCategory = ""
                            return allFilteredServices.map((s, idx) => {
                              const category = categorizeService(s.name)
                              const showHeader = category !== lastCategory
                              lastCategory = category
                              return (
                                <Fragment key={s.code + s.name}>
                                  {showHeader && (
                                    <div className="mt-2 first:mt-0 px-1 text-xs font-bold text-teal-700">{category}</div>
                                  )}
                                  <button
                                    type="button"
                                    ref={(el) => {
                                      if (el && idx === serviceActiveIndex) el.scrollIntoView({ block: "nearest" })
                                    }}
                                    onClick={() => {
                                      pickService(s.name)
                                      setServiceSearch("")
                                      setServiceActiveIndex(0)
                                    }}
                                    className={`flex w-full items-center gap-2 text-right rounded-lg bg-white border px-3 py-2.5 text-base font-bold text-blue-900 hover:bg-yellow-100 transition ${
                                      idx === serviceActiveIndex ? "border-teal-500 bg-yellow-50 ring-2 ring-teal-300" : "border-teal-300"
                                    }`}
                                  >
                                    {s.code && (
                                      <bdi className="shrink-0 rounded-md bg-teal-50 px-1.5 py-0.5 text-teal-700 font-mono text-xs">{s.code}</bdi>
                                    )}
                                    <bdi>{s.name}</bdi>
                                  </button>
                                </Fragment>
                              )
                            })
                          })()
                        ) : (
                          <span className="text-blue-600 text-base">موردی پیدا نشد</span>
                        )}
                      </div>
                    </div>
                  )}

                  <div className="mb-5 rounded-xl bg-teal-50 p-5 border border-teal-200">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
                      <div>
                        <label className={labelClass}>عنوان خدمت</label>
                        <select
                          ref={svcTitleRef}
                          value={svcTitle}
                          onChange={(e) => pickService(e.target.value)}
                          onKeyDown={(e) => handleEnter(e, svcUnitRef)}
                          className={selectClass}
                        >
                          <option value="">انتخاب خدمت...</option>
                          {Object.entries(serviceCategories).map(([cat, list]) => (
                            <optgroup key={cat} label={cat}>
                              {list.map((s) => (
                                <option key={s.code + s.name} value={s.name}>
                                  {s.code ? `${s.code} — ${s.name}` : s.name}
                                </option>
                              ))}
                            </optgroup>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className={labelClass}>واحد</label>
                        <select
                          ref={svcUnitRef}
                          value={svcUnit}
                          onChange={(e) => {
                            const newUnit = e.target.value
                            setSvcUnit(newUnit)
                            if (!(newUnit === "محیط" || newUnit === "مترمربع" || newUnit === "چند طول چند عرض" || newUnit === "ابعاد دایره")) {
                              setSvcUnitQuantity("")
                            }
                          }}
                          onKeyDown={(e) => handleEnter(e, svcCountRef)}
                          className={selectClass}
                        >
                          {serviceUnits.map((u) => (
                            <option key={u} value={u}>{u}</option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4 mb-4">
                      <div>
                        <label className={labelClass}>تعداد</label>
                        <input
                          ref={svcCountRef}
                          type="number"
                          value={svcCount}
                          onChange={(e) => setSvcCount(e.target.value)}
                          onWheel={blockWheelChange}
                          onKeyDown={(e) => handleEnter(e, svcCountNextRef())}
                          className={inputClass}
                        />
                      </div>
                      <div>
                        <label className={labelClass}>تعداد واحد</label>
                        {svcUnit === "مترمربع" || svcUnit === "چند طول چند عرض" || svcUnit === "ابعاد دایره" || svcUnit === "محیط" ? (
                          <input
                            type="text"
                            value={calculatedUnitQuantity}
                            readOnly
                            tabIndex={-1}
                            className="w-full rounded-xl border border-teal-200 bg-teal-100 px-3 py-3 text-base font-bold text-blue-800"
                          />
                        ) : (
                          <input
                            ref={svcUnitQuantityRef}
                            type="number"
                            value={svcUnitQuantity}
                            placeholder={svcUnit === "عددی" ? "1" : ""}
                            onChange={(e) => setSvcUnitQuantity(e.target.value)}
                            onWheel={blockWheelChange}
                            onKeyDown={(e) => handleEnter(e, svcUnitPriceRef)}
                            className={inputClass}
                          />
                        )}
                        {svcUnit === "ابعاد دایره" && (
                          <div className="mb-4 rounded-xl bg-white border border-teal-200 p-4">
                            <label className="mb-1 block text-sm font-bold text-blue-900">قطر دایره (سانتی‌متر)</label>
                            <input
                              ref={svcDiameterRef}
                              type="number"
                              value={svcDiameter}
                              onChange={(e) => setSvcDiameter(e.target.value)}
                              onWheel={blockWheelChange}
                              onKeyDown={(e) => handleEnter(e, svcUnitPriceRef)}
                              className={inputClass}
                              placeholder="مثلاً ۱۲۰"
                            />
                            <p className="text-sm text-blue-700 mt-2">
                              محیط دایره = ۳.۱۴ × قطر = <strong>{calculatedUnitQuantity} متر</strong>
                            </p>
                          </div>
                        )}
                      </div>
                    </div>

                    {svcUnit === "چند طول چند عرض" && currentItem && (
                      <div className="mb-4 rounded-xl bg-white border border-teal-200 p-4">
                        <p className="text-base font-bold text-blue-900 mb-3">
                          ابعاد قلم: طول <span className="text-teal-700">{currentItem.length}</span> × عرض{" "}
                          <span className="text-teal-700">{currentItem.width}</span>
                        </p>
                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label className="mb-1 block text-sm font-bold text-blue-900">تعداد طول</label>
                            <input
                              ref={svcLengthCountRef}
                              type="number"
                              value={svcLengthCount}
                              onChange={(e) => setSvcLengthCount(e.target.value)}
                              onWheel={blockWheelChange}
                              onKeyDown={(e) => handleEnter(e, svcWidthCountRef)}
                              className={inputClass}
                            />
                          </div>
                          <div>
                            <label className="mb-1 block text-sm font-bold text-blue-900">تعداد عرض</label>
                            <input
                              ref={svcWidthCountRef}
                              type="number"
                              value={svcWidthCount}
                              onChange={(e) => setSvcWidthCount(e.target.value)}
                              onWheel={blockWheelChange}
                              onKeyDown={(e) => handleEnter(e, svcUnitPriceRef)}
                              className={inputClass}
                            />
                          </div>
                        </div>
                        <p className="text-sm text-blue-700 mt-2">
                          محاسبه: ({svcLengthCount} × {fmt3((parseFloat(currentItem.length) || 0) / 100)}) + (
                          {svcWidthCount} × {fmt3((parseFloat(currentItem.width) || 0) / 100)}) ={" "}
                          <strong>{calculatedUnitQuantity} متر</strong>
                        </p>
                      </div>
                    )}

                    <div className="mb-4">
                      <label className={labelClass}>قیمت واحد</label>
                      <input
                        ref={svcUnitPriceRef}
                        type="text"
                        value={svcUnitPrice}
                        onChange={(e) => setSvcUnitPrice(formatWithCommas(e.target.value))}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault()
                            addOrUpdateService()
                          }
                        }}
                        className={priceInputClass}
                        placeholder=""
                      />
                    </div>

                    <div className="flex items-center justify-between bg-white rounded-lg p-3.5 border border-teal-200 mb-3">
                      <span className="text-base font-bold text-blue-900">قیمت کل این خدمت:</span>
                      <span className="text-xl font-bold text-teal-700">{serviceTotalPreview} ریال</span>
                    </div>

                    <p className="text-sm text-blue-600 mb-3">فرمول: تعداد × تعداد واحد × قیمت واحد</p>

                    <button
                      onClick={() => addOrUpdateService()}
                      className={`w-full rounded-xl py-3.5 text-lg font-bold text-white transition ${
                        editingServiceId ? "bg-amber-500 hover:bg-amber-600" : "bg-teal-500 hover:bg-teal-600"
                      }`}
                    >
                      {editingServiceId ? "✓ اعمال تغییرات" : "+ افزودن خدمت"}
                    </button>

                    {editingServiceId && (
                      <button
                        onClick={() => {
                          setEditingServiceId(null)
                          setSvcTitle("")
                          setSvcCount(defaultSvcCount())
                          setSvcUnitQuantity("")
                          setSvcUnitPrice("")
                          setSvcLengthCount("1")
                          setSvcWidthCount("1")
                        }}
                        className="w-full mt-2 rounded-xl border border-gray-300 py-2.5 text-base font-bold text-blue-900 hover:bg-gray-100 transition"
                      >
                        انصراف از ویرایش
                      </button>
                    )}
                  </div>

                  {tempServices.length > 0 ? (
                    <div className="mb-5">
                      <h4 className="text-lg font-bold text-blue-900 mb-3">
                        خدمات اضافه شده: (برای ویرایش روی ردیف کلیک کنید)
                      </h4>
                      <table className="w-full text-base">
                        <thead>
                          <tr className="bg-teal-100 text-center">
                            <th className="p-3 font-bold text-center">عنوان</th>
                            <th className="p-3 font-bold text-center">واحد</th>
                            <th className="p-3 font-bold text-center">تعداد</th>
                            <th className="p-3 font-bold text-center">تعداد واحد</th>
                            <th className="p-3 font-bold text-center">قیمت واحد</th>
                            <th className="p-3 font-bold text-center">قیمت کل</th>
                            <th className="p-3 font-bold text-center">حذف</th>
                          </tr>
                        </thead>
                        <tbody>
                          {tempServices.map((s) => (
                            <tr
                              key={s.id}
                              onClick={() => {
                                setEditingServiceId(s.id)
                                setSvcTitle(s.title)
                                setSvcUnit(s.unit)
                                setSvcCount(s.count || "1")
                                setSvcUnitQuantity(s.unitQuantity || "")
                                setSvcUnitPrice(s.unitPrice)
                                setSvcLengthCount(s.lengthCount !== undefined ? s.lengthCount : "1")
                                setSvcWidthCount(s.widthCount !== undefined ? s.widthCount : "1")
                              }}
                              className={`border-b border-teal-100 cursor-pointer transition-colors ${
                                editingServiceId === s.id ? "bg-amber-100" : "hover:bg-yellow-50"
                              }`}
                            >
                              <td className="p-3 font-semibold">
                                {s.title}
                                {s.note && <div className="text-xs font-bold text-amber-700 mt-0.5">{s.note}</div>}
                              </td>
                              <td className="p-3">{s.unit}</td>
                              <td className="p-3">{s.count}</td>
                              <td className="p-3">
                                {["مترمربع", "محیط", "چند طول چند عرض", "ابعاد دایره", "مترطول", "عددی"].includes(s.unit)
                                  ? s.unitQuantity
                                  : "—"}
                              </td>
                              <td className="p-3">{formatPrice(s.unitPrice)}</td>
                              <td className="p-3 font-bold text-teal-700">{s.totalPrice}</td>
                              <td className="p-3">
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    removeService(s.id)
                                  }}
                                  className="text-red-600 font-bold hover:underline"
                                >
                                  حذف
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p className="text-center text-blue-500 py-6 text-lg font-semibold">هنوز خدمتی اضافه نشده</p>
                  )}

                  <div className="flex justify-end gap-3">
                    <button
                      onClick={() => setShowServices(false)}
                      className="rounded-xl border border-gray-300 px-7 py-3.5 text-lg font-bold text-blue-900 hover:bg-gray-100 transition"
                    >
                      انصراف
                    </button>
                    <button
                      onClick={saveServices}
                      className="rounded-xl bg-teal-500 px-7 py-3.5 text-lg font-bold text-white hover:bg-teal-600 transition"
                    >
                      تأیید و اعمال
                    </button>
                  </div>
                  </div>

                  {/* ستون نقشه — تا هنگام انتخاب خدمات، نقشه جلوی چشم باشد */}
                  <div
                    className={`${showServiceMap ? "block" : "hidden"} max-h-[45vh] min-h-0 w-full shrink-0 overflow-y-auto border-t border-teal-100 bg-teal-50/50 p-3 lg:block lg:max-h-none lg:w-[360px] lg:border-t-0 lg:border-r`}
                  >
                    <h4 className="mb-2 text-base font-bold text-blue-950">تصویر نقشه</h4>
                    {mapImages.length === 0 ? (
                      <p className="rounded-xl border border-dashed border-teal-300 bg-white/60 p-4 text-center text-sm text-blue-700">
                        هنوز تصویری برای این سفارش آپلود نشده است.
                      </p>
                    ) : (
                      <div className="flex flex-col gap-3">
                        {mapImages.map((img) => (
                          <div key={`svc-map-${img.id}`} className="overflow-hidden rounded-lg border border-teal-200 bg-white">
                            {img.type === "pdf" ? (
                              <iframe
                                src={img.url}
                                title={img.name}
                                className="h-[240px] w-full cursor-pointer"
                                onClick={() => setPreviewFile({ url: img.url, type: "pdf" })}
                              />
                            ) : (
                              <img
                                src={img.url}
                                alt={img.name}
                                className="h-auto w-full cursor-pointer object-contain"
                                style={{ transform: `rotate(${img.rotation || 0}deg)` }}
                                onClick={() => setPreviewFile({ url: img.url, type: "image", rotation: img.rotation || 0 })}
                              />
                            )}
                            <p className="truncate bg-teal-50/70 px-2 py-1 text-xs font-bold text-teal-800">{img.name}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* پاپ‌آپ توضیح تکمیلی «اجرت سکوریت»: با/بدون آرم استاندارد (با کلید ۱ و ۲ هم انتخاب می‌شود).
                این پاپ‌آپ بعد از مودال خدمات رندر می‌شود و z-index بالاتری دارد تا روی آن بیفتد. */}
            {showLogoModal && (
              <div className="fixed inset-0 z-[165] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
                <div
                  onKeyDown={(e) => {
                    if (e.key === "1" || e.key === "2") {
                      e.preventDefault()
                      setShowLogoModal(false)
                      addOrUpdateService(LOGO_OPTIONS[Number(e.key) - 1])
                    }
                  }}
                  className="w-full max-w-md rounded-2xl bg-white shadow-2xl p-6"
                >
                  <h3 className="text-xl font-bold text-blue-950 mb-1">توضیحات تکمیلی اجرت سکوریت</h3>
                  <p className="text-sm text-blue-700 mb-4">یکی را انتخاب کنید (کلید ۱ یا ۲ هم کار می‌کند)</p>
                  <div className="flex flex-col gap-3">
                    {LOGO_OPTIONS.map((opt, i) => (
                      <button
                        key={opt}
                        type="button"
                        autoFocus={i === 0}
                        onClick={() => {
                          setShowLogoModal(false)
                          addOrUpdateService(opt)
                        }}
                        className="rounded-xl border border-teal-300 bg-teal-50 hover:bg-yellow-100 focus:bg-yellow-100 focus:ring-2 focus:ring-teal-300 focus:outline-none px-4 py-3 text-lg font-bold text-blue-900 text-right"
                      >
                        {i + 1}- {opt}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowLogoModal(false)}
                    className="mt-4 w-full rounded-xl border border-gray-300 py-2.5 text-base font-bold text-blue-900 hover:bg-gray-100"
                  >
                    انصراف
                  </button>
                </div>
              </div>
            )}

            {/* پاپ‌آپ انتخاب محل نصب هنگام ثبت «بسته‌بندی»: داخل/بیرون کارگاه */}
            {showInstallLocationModal && (
              <div className="fixed inset-0 z-[165] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
                <div
                  onKeyDown={(e) => {
                    if (e.key === "1" || e.key === "2") {
                      e.preventDefault()
                      setShowInstallLocationModal(false)
                      addOrUpdateService(INSTALL_LOCATION_OPTIONS[Number(e.key) - 1])
                    }
                  }}
                  className="w-full max-w-md rounded-2xl bg-white shadow-2xl p-6"
                >
                  <h3 className="text-xl font-bold text-blue-950 mb-1">محل نصب</h3>
                  <p className="text-sm text-blue-700 mb-4">یکی را انتخاب کنید (کلید ۱ یا ۲ هم کار می‌کند)</p>
                  <div className="flex flex-col gap-3">
                    {INSTALL_LOCATION_OPTIONS.map((opt, i) => (
                      <button
                        key={opt}
                        type="button"
                        autoFocus={i === 0}
                        onClick={() => {
                          setShowInstallLocationModal(false)
                          addOrUpdateService(opt)
                        }}
                        className="rounded-xl border border-teal-300 bg-teal-50 hover:bg-yellow-100 focus:bg-yellow-100 focus:ring-2 focus:ring-teal-300 focus:outline-none px-4 py-3 text-lg font-bold text-blue-900 text-right"
                      >
                        {i + 1}- {opt}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowInstallLocationModal(false)}
                    className="mt-4 w-full rounded-xl border border-gray-300 py-2.5 text-base font-bold text-blue-900 hover:bg-gray-100"
                  >
                    انصراف
                  </button>
                </div>
              </div>
            )}

            {/* مودال پیش‌فاکتور (نسخه‌ی روی صفحه - در چاپ کلاً مخفی می‌شود) */}
            {embedPreview && (
              <style>{`
                @media screen {
                  html, body { background: transparent !important; overflow: hidden !important; }
                  body * { visibility: hidden !important; }
                  #invoice-preview-modal, #invoice-preview-modal * { visibility: visible !important; }
                  #invoice-preview-modal { background: transparent !important; }
                }
              `}</style>
            )}
            {showInvoice && (
              <div id="invoice-preview-modal" className="fixed inset-0 z-[160] flex items-center justify-center bg-black/60 p-4 print:hidden">
                <div className="w-full max-w-5xl max-h-[94vh] overflow-y-auto rounded-2xl bg-white shadow-2xl invoice-light">

                  {/* هدر کنترل‌ها */}
                  <div className="sticky top-0 z-10 flex flex-col gap-3 bg-teal-700 text-white px-5 py-4 rounded-t-2xl">
                    <div className="flex items-center justify-between flex-wrap gap-y-2 gap-x-4">
                      <div className="flex gap-3 items-center">
                        <h3 className="text-lg font-bold">{previewTitle}</h3>
                        <div className="flex gap-2">
                          <button
                            onClick={() => setInvoiceMode("detailed")}
                            className={`rounded-lg px-3 py-1 text-sm font-bold ${invoiceMode === "detailed" ? "bg-white text-teal-800" : "bg-white/20"}`}
                          >
                            جزئی
                          </button>
                          <button
                            onClick={() => setInvoiceMode("summary")}
                            className={`rounded-lg px-3 py-1 text-sm font-bold ${invoiceMode === "summary" ? "bg-white text-teal-800" : "bg-white/20"}`}
                          >
                            کلی
                          </button>
                          <button
                            onClick={() => setInvoiceMode("breakdown")}
                            className={`rounded-lg px-3 py-1 text-sm font-bold ${invoiceMode === "breakdown" ? "bg-white text-teal-800" : "bg-white/20"}`}
                          >
                            ریز فاکتور
                          </button>
                        </div>
                      </div>
                      <div className="flex gap-2">
                        {depositAccounts.length > 0 && (
                          <select
                            value={depositAccountId}
                            onChange={(e) => setDepositAccountId(e.target.value)}
                            title="حسابی که پایین پیش‌فاکتور چاپ می‌شود (پیش‌فرض: همان حساب قبلی)"
                            className="rounded-lg bg-white/20 px-2 py-1.5 text-sm font-bold text-white focus:outline-none max-w-[220px]"
                          >
                            <option value="" className="text-black">حساب پیش‌فرض</option>
                            {depositAccounts.map((a) => (
                              <option key={a.id} value={a.id} className="text-black">
                                {a.name}{a.bankName ? ` — ${a.bankName}` : ""}
                              </option>
                            ))}
                          </select>
                        )}
                        <select
                          value={printMode}
                          onChange={(e) => changePrintMode(e.target.value as PrintMode)}
                          title="اندازه و حاشیه‌ی کاغذ هنگام چاپ (برای هر پرینتر یک‌بار انتخاب کنید)"
                          className="rounded-lg bg-white/20 px-2 py-1.5 text-sm font-bold text-white focus:outline-none"
                        >
                          <option value="a4" className="text-black">چاپ A4</option>
                          <option value="a4safe" className="text-black">A4 با حاشیه‌ی امن</option>
                          <option value="a5" className="text-black">A5 (کم‌قلم)</option>
                        </select>
                        {!embedPreview && (
                          <button
                            onClick={handleSave}
                            disabled={saving}
                            title="ذخیره‌ی تغییرات (تخفیف، فاکتور رسمی و اضافات) بدون بستن پیش‌نمایش"
                            className={`rounded-lg px-3 py-1.5 text-sm font-bold ${
                              saving ? "bg-white/10 text-white/60 cursor-not-allowed" : "bg-white text-teal-800 hover:bg-teal-50"
                            }`}
                          >
                            {saving ? "در حال ذخیره..." : "ذخیره"}
                          </button>
                        )}
                        <button onClick={() => window.print()} className="rounded-lg bg-white/20 px-3 py-1.5 text-sm font-bold">
                          چاپ
                        </button>
                        <button
                          onClick={() =>
                            embedPreview
                              ? window.parent.postMessage({ type: "invoice-preview-close" }, "*")
                              : setShowInvoice(false)
                          }
                          className="rounded-lg bg-white/20 px-3 py-1.5 text-sm font-bold"
                        >
                          بستن
                        </button>
                      </div>
                    </div>

                    {/* نوار تخفیف / فاکتور رسمی — در ردیف جداگانه و با فاصله‌ی بیشتر تا شلوغ/باریک نشود */}
                    {!embedPreview && (
                    <div className="flex items-center gap-3 flex-wrap bg-white/10 rounded-xl px-3 py-2.5">
                      <div className="flex items-center gap-2 flex-wrap" onClick={(e) => e.stopPropagation()}>
                        <label className="flex items-center gap-1.5 text-sm cursor-pointer">
                          <input
                            type="checkbox"
                            checked={hasDiscount}
                            onChange={(e) => setHasDiscount(e.target.checked)}
                            className="accent-white cursor-pointer"
                          />
                          تخفیف
                        </label>

                        {hasDiscount && (
                          <div className="flex items-center gap-2 bg-white/15 rounded-lg px-2 py-1.5">
                            <button
                              type="button"
                              onClick={() => setDiscountMode("percent")}
                              className={`rounded-md px-2.5 py-1.5 text-xs font-bold ${
                                discountMode === "percent" ? "bg-white text-teal-800" : "bg-white/10 text-white hover:bg-white/25"
                              }`}
                            >
                              درصدی
                            </button>
                            <button
                              type="button"
                              onClick={() => setDiscountMode("manual")}
                              className={`rounded-md px-2.5 py-1.5 text-xs font-bold ${
                                discountMode === "manual" ? "bg-white text-teal-800" : "bg-white/10 text-white hover:bg-white/25"
                              }`}
                            >
                              مبلغ دستی
                            </button>

                            {discountMode === "percent" ? (
                              <div className="flex items-center gap-1">
                                <select
                                  value={discountPercent}
                                  onChange={(e) => setDiscountPercent(Number(e.target.value))}
                                  className="rounded-md px-2 py-1.5 text-xs font-bold text-teal-900 focus:outline-none min-w-[64px]"
                                >
                                  {!discountOptions.includes(discountPercent) && (
                                    <option value={discountPercent}>{discountPercent}٪</option>
                                  )}
                                  {discountOptions.map((p) => (
                                    <option key={p} value={p}>{p}٪</option>
                                  ))}
                                </select>
                                <input
                                  type="number"
                                  min={0}
                                  max={100}
                                  step={1}
                                  value={discountPercent}
                                  onChange={(e) => {
                                    const v = e.target.value
                                    const n = v === "" ? 0 : Number(v)
                                    setDiscountPercent(Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : 0)
                                  }}
                                  title="درصد دلخواه (۰ تا ۱۰۰)"
                                  className="w-16 rounded-md px-1.5 py-1.5 text-xs font-bold text-teal-900 focus:outline-none"
                                />
                                <span className="text-xs font-bold">٪</span>
                              </div>
                            ) : (
                              <input
                                type="text"
                                value={manualDiscountAmount}
                                onChange={(e) => setManualDiscountAmount(formatWithCommas(e.target.value))}
                                placeholder="مبلغ به ریال"
                                className="w-32 rounded-md px-2 py-1.5 text-xs font-bold text-teal-900 focus:outline-none"
                              />
                            )}
                          </div>
                        )}
                      </div>

                      <span className="hidden sm:block w-px h-6 bg-white/20" />

                      <label className="flex items-center gap-2 text-sm cursor-pointer">
                        <input
                          type="checkbox"
                          checked={isOfficialInvoice}
                          onChange={(e) => setIsOfficialInvoice(e.target.checked)}
                          className="accent-white"
                        />
                        فاکتور رسمی (+۱۰٪)
                      </label>

                      <span className="hidden sm:block w-px h-6 bg-white/20" />

                      <div className="flex items-center gap-2 flex-wrap" onClick={(e) => e.stopPropagation()}>
                        <label className="flex items-center gap-1.5 text-sm cursor-pointer">
                          <input
                            type="checkbox"
                            checked={hasExtra}
                            onChange={(e) => setHasExtra(e.target.checked)}
                            className="accent-white cursor-pointer"
                          />
                          اضافات
                        </label>
                        {hasExtra && (
                          <input
                            type="text"
                            value={extraAmount}
                            onChange={(e) => setExtraAmount(formatWithCommas(e.target.value))}
                            placeholder="مبلغ به ریال"
                            className="w-32 rounded-md px-2 py-1.5 text-xs font-bold text-teal-900 focus:outline-none"
                          />
                        )}
                      </div>
                    </div>
                    )}
                  </div>

                  {renderInvoiceContent()}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/*
        نسخه‌ی مخصوص چاپ پیش‌فاکتور.
        این بلوک خارج از دیو اصلی صفحه (که overflow-hidden و بک‌گراند fixed دارد) قرار گرفته
        تا هنگام چاپ هیچ کانتینر overflow-hidden یا position:fixed محتوای چندصفحه‌ای را نبرد.
        روی صفحه دیده نمی‌شود (hidden) و فقط هنگام چاپ نمایش داده می‌شود (print:block).
      */}
      {showInvoice && (
        <div id="invoice-print-wrapper" className="invoice-light hidden print:block bg-white">
          {renderInvoiceContent()}
        </div>
      )}

      {/* اندازه و حاشیه‌ی صفحه‌ی چاپ بر اساس «حالت چاپ» انتخاب‌شده. A5 = همان طرح A4 با مقیاس ۰٫۷۰۷۱ */}
      <style>{`
        @media print {
          @page {
            size: ${printMode === "a5" ? "A5" : "A4"} portrait;
            margin: ${printMode === "a4safe" ? PRINT_SAFE_MARGIN_MM : 0}mm;
          }
          ${printMode === "a5" ? "#invoice-print-wrapper { zoom: 0.70710678; }" : ""}
        }
      `}</style>

      <style jsx global>{`
        /* حذف دکمه‌های بالا/پایین (spinner) فیلدهای عددی — تا با کلیک یا
           اسکرول اشتباهی ماوس، مقدار عدد تغییر نکند */
        input[type="number"] {
          -moz-appearance: textfield;
        }
        input[type="number"]::-webkit-outer-spin-button,
        input[type="number"]::-webkit-inner-spin-button {
          -webkit-appearance: none;
          margin: 0;
        }

        @media print {
          html, body {
            background: white !important;
            height: auto !important;
          }
          * {
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          table {
            page-break-inside: auto;
          }
          tr {
            page-break-inside: avoid;
          }
          /* جلوگیری از فضای خالیِ اضافه (که باعث چاپ یک صفحه‌ی اضافیِ بی‌مورد و جابه‌جایی/پرش
             اطلاعات واریز به صفحه‌ی بعد می‌شد). این قانون با !important، استایل inline
             min-height را هم در حالت چاپ خنثی می‌کند. */
          #invoice-print-area {
            min-height: 0 !important;
            height: auto !important;
            overflow: visible !important;
          }
          /* تصویر سربرگ به اندازهٔ کل برگهٔ چاپی، روی هر صفحه */
          .invoice-bg {
            position: fixed !important;
            top: 0 !important;
            left: 0 !important;
            right: 0 !important;
            bottom: 0 !important;
            height: auto !important;
            overflow: hidden !important;
          }
        }
      `}</style>
    </>
  )
}
