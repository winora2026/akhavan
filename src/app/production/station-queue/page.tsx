"use client"

import { useState, useEffect, useMemo, useRef } from "react"
import { createPortal } from "react-dom"
import Link from "next/link"
import DatePicker from "react-multi-date-picker"
import persian from "react-date-object/calendars/persian"
import persian_fa from "react-date-object/locales/persian_fa"

type Station = {
  id: string
  name: string
  sortOrder: number
}

type RouteStep = {
  id: string
  name: string
  sequence: number
  status: string
  quantityIn: number | null
  quantityOut: number | null
  completedAt: string | null
  operatorId: string | null
}

/** اطلاعات قلم سفارش تولید (برای نمایش وضعیت همه‌ی قطعات در کارتابل آماده تحویل) */
type OrderItemInfo = {
  id: string
  productName: string
  barcode: string | null
  length: number | null
  width: number | null
  quantity: number
  stations: RouteStep[]
}

type QueueItem = {
  id: string
  sequence: number
  status: string
  quantityIn: number | null
  quantityOut?: number | null
  completedAt?: string | null
  canUndo?: boolean
  station: { id: string; name: string }
  productionItem: {
    id: string
    productName: string
    length: number | null
    width: number | null
    quantity: number
    meterage: number | null
    status: string
    barcode?: string | null
    notes?: string | null
    servicesText?: string
    /** مقدار کار این ایستگاه به تفکیک واحد خدمت (متر مربع / متر طول / عدد) */
    measures?: { label: string; qty: number }[]
    /** مقدار هر خدمت جدا (تراش ۱ / تراش ۱/۵ / ...) */
    serviceMeasures?: { title: string; label: string; qty: number }[]
    /** فقط خدمات مربوط به همین ایستگاه (هر خدمت یک خط)؛ خالی = همه‌ی خدمات */
    stationServicesText?: string
    /** روند کاری قطعه: همه‌ی ایستگاه‌های مسیر به‌ترتیب */
    route?: {
      id: string
      name: string
      sequence: number
      status: string
      quantityIn: number | null
      quantityOut: number | null
      completedAt: string | null
      operatorId: string | null
    }[]
    installationCode?: string | null
    mapImageUrl?: string | null
    orderDate?: string | null
    deliveryDate?: string | null
    productionOrder: {
      id: string
      productionNumber?: string
      priority: string
      /** تعداد قلم‌های رد شده‌ی این سفارش در همین ایستگاه */
      stationDoneItems?: number
      /** تعداد قلم‌های رد شده‌ی همین کالا از این سفارش در همین ایستگاه */
      productDoneItems?: number
      order: {
        orderNumber?: string
        customer: { name: string }
      }
    }
  }
}

/** یک ردیف از تاریخچه‌ی رد شده‌های ایستگاه */
type HistoryRow = {
  id: string
  status: string
  quantityIn: number | null
  quantityOut: number | null
  completedAt: string | null
  canUndo: boolean
  blockedBy?: string | null
  productionItem: {
    id: string
    productName: string
    length: number | null
    width: number | null
    quantity: number
    barcode?: string | null
    productionOrder: {
      id: string
      order: {
        orderNumber?: string
        customer: { name: string }
      }
    }
  }
}

/** یک سفارش (چند قلم) در کارتابل یک ایستگاه */
type OrderGroup = {
  key: string
  productionOrderId: string
  orderNumber: string
  customerName: string
  priority: string
  orderDate: string | null
  deliveryDate: string | null
  productSummary: string
  servicesSummary: string[]
  itemCount: number
  totalQty: number
  totalMeterage: number
  /** مقدار کار این کالا در این ایستگاه به تفکیک واحد */
  measures: { label: string; qty: number }[]
  /** مقدار هر خدمت جدا (مثلاً تراش ۱ و تراش ۱/۵) */
  serviceMeasures: { title: string; label: string; qty: number }[]
  /** قلم‌های رد شده‌ی همین سفارش در این ایستگاه */
  doneItems: number
  /** قلم باقی‌مانده + قلم رد شده */
  totalItems: number
  rows: QueueItem[]
}

type SortState = { key: string; dir: "asc" | "desc" } | null

/** وضعیت پیامک «آماده تحویل» هر سفارش تولید */
type ReadySmsInfo = {
  sms: "none" | "sent" | "failed" | "sending"
  smsAt: string | null
  smsNote: string | null
  hasMobile: boolean
  mobileMasked: string | null
  eligible: boolean
  eligibleReason: string | null
}

/** مقایسه‌ی عدد/متن برای سورت ستون‌ها (متن فارسی با ترتیب عددی) */
function compareValues(a: string | number, b: string | number, dir: "asc" | "desc") {
  let c = 0
  if (typeof a === "number" && typeof b === "number") c = a - b
  else c = String(a).localeCompare(String(b), "fa", { numeric: true })
  return dir === "asc" ? c : -c
}

type Summary = {
  stationName: string
  count: number
  totalQuantity: number
  totalMeterage: number
}

type SessionUser = {
  displayName?: string
  role?: string
  stationName?: string | null
}

type ReadyItem = {
  productionItemId: string
  barcode?: string | null
  productName: string
  length: number | null
  width: number | null
  quantity: number
  meterage: number | null
  orderId?: string | null
  orderNumber?: string | null
  customerId?: string | null
  customerName: string
  customerPhone?: string | null
  installationCode?: string | null
  servicesText?: string | null
  notes?: string | null
  /** ready = عبورکرده از آماده تحویل؛ loading = منتقل‌شده/در بارگیری؛ pending = هنوز در ایستگاه‌های قبلی */
  stage?: "ready" | "loading" | "pending"
  statusText?: string | null
  currentStation?: string | null
  canExit?: boolean
  canTransfer?: boolean
}

type ExitSlip = {
  id: string
  exitNumber: string
  customerId?: string | null
  /** کد مشتری (برای چاپ بالای برگه) */
  customerCode?: string | null
  customerName: string
  customerPhone?: string | null
  exitDate: string
  driverName?: string | null
  driverNationalId?: string | null
  driverPhone?: string | null
  vehicleName?: string | null
  plateNumber?: string | null
  printCount: number
  notes?: string | null
  status: string
  items: {
    id: string
    productionItemId: string
    orderNumber?: string | null
    productName: string
    length: number | null
    width: number | null
    quantity: number
    meterage: number | null
    installationCode?: string | null
    servicesText?: string | null
    notes?: string | null
    barcode?: string | null
    loadedAt?: string | null
  }[]
}

/** مشتری دارای سابقه‌ی خروج (برای لیست فریزِ تاریخچه‌ی خروج) */
type ExitCustomer = {
  name: string
  count: number
  lastDate?: string | null
}

/** «۱۲٫۵ متر مربع + ۴۰ متر طول» */
function fmtMeasures(ms?: { label: string; qty: number }[] | null, fallback?: number | null) {
  if (ms && ms.length > 0)
    return ms.map((m) => `${Number(Number(m.qty).toFixed(3))} ${m.label}`).join(" + ")
  if (fallback != null && Number(fallback) > 0)
    return `${Number(Number(fallback).toFixed(3))} متر مربع`
  return "—"
}

type ServiceMeasure = { title: string; label: string; qty: number }

/** جمع مقدار هر خدمت (به تفکیک عنوان و واحد) روی چند قلم */
function sumServiceMeasures(list: (ServiceMeasure[] | null | undefined)[]) {
  const map = new Map<string, ServiceMeasure>()
  for (const ms of list)
    for (const m of ms || []) {
      const k = `${m.title}||${m.label}`
      const cur = map.get(k)
      if (cur) cur.qty += Number(m.qty || 0)
      else map.set(k, { title: m.title, label: m.label, qty: Number(m.qty || 0) })
    }
  return Array.from(map.values())
}

/** خدمات قابل نمایش در ستون «خدمات»: همه‌ی خدمات کالا (مثل کارتابل برش) */
function stationServiceLines(pi: { servicesText?: string; stationServicesText?: string }) {
  const all = servicesLines(pi.servicesText)
  return all.length > 0 ? all : servicesLines(pi.stationServicesText)
}

/** خدمات دیگری که روی این قطعه باید انجام شود (غیر از خدمت همین ایستگاه) */
function otherServicesOf(pi: { servicesText?: string; stationServicesText?: string }) {
  const own = servicesLines(pi.stationServicesText)
  if (own.length === 0) return []
  const ownSet = new Set(own.map((s) => norm(s)))
  return servicesLines(pi.servicesText).filter((s) => !ownSet.has(norm(s)))
}

/** مقدار کار به تفکیک خدمت، هر خدمت در یک خط */
function MeasureLines({
  services,
  measures,
  fallback,
}: {
  services?: ServiceMeasure[] | null
  measures?: { label: string; qty: number }[] | null
  fallback?: number | null
}) {
  if (services && services.length > 0)
    return (
      <>
        {services.map((m, i) => (
          <div key={i} className="whitespace-nowrap">
            <span className="font-bold">{m.title}:</span>{" "}
            {Number(Number(m.qty).toFixed(3))} {m.label}
          </div>
        ))}
      </>
    )
  return <>{fmtMeasures(measures, fallback)}</>
}

/** جمع چند آرایه‌ی measures بر اساس واحد */
function sumMeasures(list: ({ label: string; qty: number }[] | null | undefined)[]) {
  const map = new Map<string, number>()
  for (const ms of list)
    for (const m of ms || []) map.set(m.label, (map.get(m.label) || 0) + Number(m.qty || 0))
  return Array.from(map.entries()).map(([label, qty]) => ({ label, qty }))
}

function norm(s: string) {
  return (s || "")
    .replace(/[\u200c\u200f\u200e]/g, "")
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase()
}

/** نرمال‌سازی جستجو: ي/ى → ی ، ك → ک ، حذف نیم‌فاصله و فاصله‌ها */
function searchNorm(s: string) {
  return norm(s)
    .replace(/[يى]/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/[ةۀ]/g, "ه")
    .replace(/\s+/g, " ")
}

/** تراش ۱ / تراش ۲ (دو دستگاه موازی) */
function isBevelName(name: string) {
  return /^تراش\s*[12]$/.test(norm(name))
}

/** ارقام لاتین را به فارسی تبدیل می‌کند */
function toFaDigits(v: string | number) {
  return String(v).replace(/[0-9]/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)])
}

/**
 * بارکد دریافتی از اسکنر را تمیز می‌کند: ارقام فارسی/عربی (وقتی زبان کیبورد ویندوز FA است)
 * به لاتین تبدیل می‌شوند و کاراکترهای نامرئی/خط جدید حذف می‌شوند.
 */
function cleanBarcode(s: string) {
  return (s || "")
    .replace(/[\u200b\u200c\u200d\u200e\u200f\ufeff]/g, "")
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\r\n\t]/g, "")
    .trim()
}

// حداکثر زمان انتظار برای پاسخ سرور هنگام اسکن؛ بعد از آن فرم آزاد می‌شود تا قفل نماند
const SCAN_TIMEOUT_MS = 20000

/** هر خدمت در یک خط */
function servicesLines(text?: string | null): string[] {
  return (text || "")
    .split(/\n+/)
    .map((s) => s.trim())
    .filter(Boolean)
}

/** تطبیق نام ایستگاه یوزر با لیست (برای قفل کشویی) */
function stationMatches(userStation: string, stationName: string) {
  const a = norm(userStation)
  const b = norm(stationName)
  if (!a || !b) return false

  // ۱) تطبیق دقیق
  if (a === b) return true

  const squash = (s: string) =>
    s.replace(/[\s\u200c]+/g, "").replace(/کالای|کالا|محصول/g, "")
  const sa = squash(a)
  const sb = squash(b)
  if (sa && sa === sb) return true

  // انبار / بارگیری
  const kind = (s: string) =>
    s.includes("بارگیری")
      ? "load"
      : s.includes("نیمه") || s.includes("محصول یک") || s.includes("محصول 1")
        ? "semi"
        : s.includes("آماده") || s.includes("محصول دو") || s.includes("محصول 2")
          ? "ready"
          : ""
  const ka = kind(a)
  if (ka && ka === kind(b)) return true

  // نام‌های ترکیبی فقط با تطبیق دقیق (نه includes)
  // تراش الگویی ≠ تراش / تراش ۱
  if (a.includes("الگویی") || b.includes("الگویی")) return false
  // دیاموند زاویه ≠ دیاموند
  if (a.includes("زاویه") || b.includes("زاویه")) return false

  // «تراش» → فقط «تراش ۱» / «تراش ۲» (نه الگویی)
  if (a.length >= 2 && a.length < b.length && b.startsWith(a)) {
    const rest = b.slice(a.length).trim()
    // باقی‌مانده فقط شماره دستگاه باشد
    if (/^[1-2۱۲]$/.test(rest)) return true
  }

  return false
}

/**
 * هویت هر تب جدا از کوکی ورود: ایستگاه از پارامتر ?station= لینک می‌آید و
 * اسم اپراتور آخرِ هر ایستگاه در همین مرورگر ذخیره می‌شود؛
 * این‌طوری ورود کاربران مختلف در تب‌های دیگر اسم/ایستگاه این تب را عوض نمی‌کند.
 */
function operatorStorageKey(stationName: string) {
  return `sq-op-${norm(stationName)}`
}
function readSavedOperator(stationName: string) {
  try {
    return (localStorage.getItem(operatorStorageKey(stationName)) || "").trim()
  } catch {
    return ""
  }
}
function saveOperatorName(stationName: string, name: string) {
  try {
    if (stationName && name) {
      localStorage.setItem(operatorStorageKey(stationName), name)
    }
  } catch {}
}
function findStationByParam(
  param: string,
  list: Station[]
): Station | null {
  const p = (param || "").trim()
  if (!p) return null
  const byId = list.find((s) => s.id === p)
  if (byId) return byId
  const pn = norm(p)
  const exact = list.find((s) => norm(s.name) === pn)
  if (exact) return exact
  const candidates = list.filter((s) => stationMatches(p, s.name))
  if (candidates.length === 0) return null
  // کوتاه‌ترین نام (تراش → تراش ۱، نه تراش الگویی)
  candidates.sort((x, y) => norm(x.name).length - norm(y.name).length)
  return candidates[0]
}

/** فقط متن مربوط به آرم استاندارد از خدمات/توضیحات */
function extractArmNote(servicesText?: string | null, notes?: string | null) {
  const blob = `${servicesText || ""} ${notes || ""}`
  const out: string[] = []
  if (/بدون\s*آرم\s*استاندارد/.test(blob)) out.push("بدون آرم استاندارد")
  else if (/با\s*آرم\s*استاندارد/.test(blob) || /آرم\s*استاندارد/.test(blob))
    out.push("با آرم استاندارد")
  return out.join(" — ")
}

export default function StationQueuePage() {
  const [stations, setStations] = useState<Station[]>([])
  const [selectedStationId, setSelectedStationId] = useState("")
  const [stationLocked, setStationLocked] = useState(false)
  // منبع قفل: login (از یوزر) یا link (از پارامتر ?station= همین تب)
  const [stationLockSource, setStationLockSource] = useState<
    "login" | "link" | null
  >(null)
  const [queue, setQueue] = useState<QueueItem[]>([])
  const [summary, setSummary] = useState<Summary | null>(null)
  const [loading, setLoading] = useState(false)
  const [operatorName, setOperatorName] = useState("")
  const [productFilter, setProductFilter] = useState("")
  const [search, setSearch] = useState("")
  const [filtersFrozen, setFiltersFrozen] = useState(false)

  // سورت ستون‌ها (کلیک روی عنوان ستون: صعودی ← نزولی ← بدون سورت)
  const [orderSort, setOrderSort] = useState<SortState>(null)
  const [itemSort, setItemSort] = useState<SortState>(null)
  // انتخاب چند قلم برای رد گروهی داخل یک سفارش
  const [checkedIds, setCheckedIds] = useState<string[]>([])
  // انتخاب چند ردیف سفارش (صفحه‌ی اول) برای رد گروهی همه‌ی اقلامشان
  const [checkedGroupKeys, setCheckedGroupKeys] = useState<string[]>([])
  const [batchBusy, setBatchBusy] = useState(false)
  // پنجره‌ی روند کاری یک قطعه
  const [routeItem, setRouteItem] = useState<QueueItem | null>(null)
  // مسیر ایستگاه‌های قطعه‌ها به تفکیک سفارش تولید (اگر API کارتابل مسیر را نفرستد، از API جزئیات سفارش خوانده می‌شود)
  const [routeCache, setRouteCache] = useState<
    Record<string, Record<string, RouteStep[]>>
  >({})
  // مشخصات همه‌ی قطعات هر سفارش تولید (برای نمایش قطعات ناآماده در کارتابل آماده تحویل)
  const [orderItemsCache, setOrderItemsCache] = useState<
    Record<string, Record<string, OrderItemInfo>>
  >({})
  const routeFetchedRef = useRef<Set<string>>(new Set())

  // تاریخچه‌ی کامل رد شده‌های این ایستگاه (با جستجو و بازه‌ی تاریخ) برای برگشت
  const [showHistory, setShowHistory] = useState(false)
  const [histQ, setHistQ] = useState("")
  const [histFrom, setHistFrom] = useState<any>(null)
  const [histTo, setHistTo] = useState<any>(null)
  const [histRows, setHistRows] = useState<HistoryRow[]>([])
  const [histSelected, setHistSelected] = useState<string[]>([])
  const [histLoading, setHistLoading] = useState(false)
  const [histTruncated, setHistTruncated] = useState(false)

  // سفارشی که واردش شده‌ایم (null = لیست سفارش‌ها) و ردیف انتخاب‌شده داخل سفارش
  const [openOrderKey, setOpenOrderKey] = useState<string | null>(null)
  const [selectedRowId, setSelectedRowId] = useState<string | null>(null)

  const [barcode, setBarcode] = useState("")
  // آخرین بارکدی که صفحه از اسکنر گرفته (برای عیب‌یابی: می‌بینید اسکنر دقیقاً چه چیزی فرستاده)
  const [lastScanned, setLastScanned] = useState("")
  const [scanLoading, setScanLoading] = useState(false)
  const [lastResult, setLastResult] = useState<{
    type: "ok" | "err"
    text: string
  } | null>(null)

  const [confirmData, setConfirmData] = useState<any | null>(null)
  const [partialQty, setPartialQty] = useState("")
  const [detail, setDetail] = useState<any | null>(null)
  /** preview = فقط نمایش (بدون رد) | done = بعد از رد واقعی */
  const [detailMode, setDetailMode] = useState<"preview" | "done">("done")
  const [mapPreviewUrl, setMapPreviewUrl] = useState<string | null>(null)

  const inputRef = useRef<HTMLInputElement>(null)

  // وضعیت اسکن در حال انجام + اسکنی که وسط پردازش قبلی رسیده (گم نمی‌شود، بعداً اجرا می‌شود)
  const scanBusyRef = useRef(false)
  const pendingScanRef = useRef<string | null>(null)
  // آخرین نسخه‌ی doScan (برای شنونده‌ی سراسری کیبورد)
  const doScanRef = useRef<
    | ((
        confirmed?: boolean,
        quantityDone?: number | null,
        codeOverride?: string
      ) => Promise<void>)
    | null
  >(null)
  // بافر شنونده‌ی سراسری اسکنر (وقتی فوکوس روی هیچ فیلتی نیست)
  const scanBufRef = useRef("")
  const scanBufTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  // تشخیص سرعتِ تایپ داخل فیلد فیلتر/جستجو (اسکنر خیلی سریع‌تر از دست تایپ می‌کند)
  const fastKeysRef = useRef({ last: 0, count: 0 })

  const [mainTab, setMainTab] = useState<"queue" | "exit">("queue")

  // وضعیت پیامک «آماده تحویل» به تفکیک شناسه سفارش تولید
  const [readySmsMap, setReadySmsMap] = useState<Record<string, ReadySmsInfo>>({})
  const [sendingSmsPoId, setSendingSmsPoId] = useState<string | null>(null)

  // خروج
  const [exitFilter, setExitFilter] = useState<"pending" | "done">("pending")
  const [customerQuery, setCustomerQuery] = useState("")
  const [lockedCustomer, setLockedCustomer] = useState<string | null>(null)
  const [readyItems, setReadyItems] = useState<ReadyItem[]>([])

  // انتقال به بارگیری از داخل سفارش در کارتابل انبار آماده تحویل
  const [exitLoading, setExitLoading] = useState(false)
  const [selectedExitIds, setSelectedExitIds] = useState<string[]>([])
  // قطعات انتخاب‌شده برای انتقال از داخل سفارش (id خودِ قلم تولید، نه ردیف ایستگاه)
  const [selectedReadyIds, setSelectedReadyIds] = useState<string[]>([])
  const [transferBusy, setTransferBusy] = useState(false)
  const [returnBusy, setReturnBusy] = useState(false)
  const [showDriverModal, setShowDriverModal] = useState(false)
  const [savingExit, setSavingExit] = useState(false)
  const [currentSlip, setCurrentSlip] = useState<ExitSlip | null>(null)
  const [showPrint, setShowPrint] = useState(false)
  const [exitHistory, setExitHistory] = useState<ExitSlip[]>([])
  const [driverName, setDriverName] = useState("")
  const [driverNationalId, setDriverNationalId] = useState("")
  const [driverPhone, setDriverPhone] = useState("")
  const [vehicleName, setVehicleName] = useState("")
  const [plateNumber, setPlateNumber] = useState("")
  const [saveDriverToList, setSaveDriverToList] = useState(false)
  const [slipNotes, setSlipNotes] = useState("")
  const [drivers, setDrivers] = useState<
    {
      id: string
      name: string
      nationalId?: string | null
      phone?: string | null
      vehicleName?: string | null
      plateNumber?: string | null
    }[]
  >([])
  const [savingDriver, setSavingDriver] = useState(false)

  const saveDriver = async () => {
    if (!driverName.trim()) {
      alert("نام راننده الزامی است")
      return
    }
    try {
      setSavingDriver(true)
      const res = await fetch("/api/drivers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: driverName,
          nationalId: driverNationalId,
          phone: driverPhone,
          vehicleName,
          plateNumber,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "خطا در ثبت")
      await fetchDrivers()
      if (data?.driver?.id) setSelectedDriverId(data.driver.id)
      alert("راننده ذخیره شد")
    } catch (e: any) {
      alert(e.message || "خطا")
    } finally {
      setSavingDriver(false)
    }
  }

  const [selectedDriverId, setSelectedDriverId] = useState("")

  // تاریخچه‌ی خروج مشتریان: لیست مشتری‌ها (فریز) + برگه‌های مشتری انتخاب‌شده
  const [exitCustSearch, setExitCustSearch] = useState("")
  const [exitCustomers, setExitCustomers] = useState<ExitCustomer[]>([])
  const [exitCustLoading, setExitCustLoading] = useState(false)
  const [doneCustomer, setDoneCustomer] = useState<string | null>(null)
  const [customerSlips, setCustomerSlips] = useState<ExitSlip[]>([])
  const [slipsLoading, setSlipsLoading] = useState(false)
  const [exitGroupBy, setExitGroupBy] = useState<"slip" | "order">("slip")
  const [openSlipIds, setOpenSlipIds] = useState<string[]>([])

  // اندازه‌ی کاغذ برگه خروج (به‌خاطر سپرده می‌شود)
  const [paper, setPaper] = useState<"A4" | "A5" | "A5L">("A4")
  useEffect(() => {
    try {
      const p = localStorage.getItem("exit-slip-paper")
      if (p === "A4" || p === "A5" || p === "A5L") setPaper(p)
    } catch {}
  }, [])
  useEffect(() => {
    fetchDrivers()
  }, [])
  const changePaper = (p: "A4" | "A5" | "A5L") => {
    setPaper(p)
    try {
      localStorage.setItem("exit-slip-paper", p)
    } catch {}
  }

  const selectedStationName =
    stations.find((s) => s.id === selectedStationId)?.name || "—"
  const isLoadingStation = norm(selectedStationName).includes("بارگیری")
  const isReadyWhStation =
    norm(selectedStationName).includes("آماده تحویل") ||
    norm(selectedStationName) === norm("انبار محصول دو")
  const todayFa = new Date().toLocaleDateString("fa-IR")
  // حالت کارتابل: صفحه ثابت و فقط جدول اسکرول می‌شود (تب خروج مثل قبل)
  const queueMode = !(mainTab === "exit" && isLoadingStation)
  /** «در انتظار» را کامل می‌نویسد: نام ایستگاهی که قطعه هنوز از آن رد نشده (یا همین ایستگاه) */
  const statusLabel = (row: QueueItem) =>
    row.status === "در انتظار"
      ? `در انتظار ${waitingStationOf(row) || selectedStationName}`
      : row.status === "در حال انجام"
        ? `در حال انجام در ${selectedStationName}`
        : row.status

  useEffect(() => {
    // ایستگاهِ همین تب (لینک میانبر) — مستقل از کوکی ورود مروگر
    let stationParam = ""
    try {
      // لینک کارتابل از صفحه گزارش با ?stationId= می‌آید و از منوی اصلی با ?station=
      const sp = new URLSearchParams(window.location.search)
      stationParam = (sp.get("station") || sp.get("stationId") || "").trim()
    } catch {}
    ;(async () => {
      try {
        const res = await fetch("/api/auth/me")
        if (!res.ok) {
          await fetchStations(null, stationParam)
          return
        }
        const data = await res.json()
        const user: SessionUser | null = data.user || null
        if (user?.displayName) setOperatorName(user.displayName)
        await fetchStations(user, stationParam)
      } catch (e) {
        console.error(e)
        await fetchStations(null, stationParam)
      }
    })()
  }, [])

  useEffect(() => {
    setOpenOrderKey(null)
    setSelectedRowId(null)
    setShowHistory(false)
    setHistRows([])
    if (selectedStationId) fetchQueue()
    else {
      setQueue([])
      setSummary(null)
    }
  }, [selectedStationId])

  useEffect(() => {
    setCheckedIds([])
    setSelectedReadyIds([])
  }, [openOrderKey, selectedStationId])

  // وضعیت پیامک «آماده تحویل» فقط در کارتابل انبار آماده تحویل خوانده می‌شود
  useEffect(() => {
    if (!isReadyWhStation) return
    void fetchReadySms()
    const t = setInterval(() => void fetchReadySms(true), 60_000)
    return () => clearInterval(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isReadyWhStation, selectedStationId])

  useEffect(() => {
    if (isReadyWhStation && openOrderKey) void fetchReadySms(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openOrderKey])

  // اسم اپراتور هر ایستگاه در همین مرورگر ذخیره می‌شود (جدا برای هر تب/ایستگاه)
  useEffect(() => {
    if (!stationLocked) return
    const st = stations.find((s) => s.id === selectedStationId)
    const nm = operatorName.trim()
    if (st && nm) saveOperatorName(st.name, nm)
  }, [operatorName, selectedStationId, stations, stationLocked])

  useEffect(() => {
    if (isLoadingStation) {
      // کارتابل اسکن/رد بارگیری حذف شده؛ فقط تب برگه خروج می‌ماند
      if (mainTab !== "exit") {
        setMainTab("exit")
        return
      }
      fetchExitReady()
      fetchExitHistory()
      return
    }
    if (isReadyWhStation) {
      if (mainTab === "exit") {
        setMainTab("queue")
        return
      }
      return
    }
    setMainTab("queue")
  }, [isLoadingStation, isReadyWhStation, mainTab])

  // تاریخچه‌ی خروج: لیست مشتری‌های دارای سابقه (با جستجوی نام، روی همه‌ی سوابق)
  useEffect(() => {
    if (!(isLoadingStation && mainTab === "exit" && exitFilter === "done")) return
    const t = setTimeout(() => {
      void fetchExitCustomers(exitCustSearch)
    }, 250)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoadingStation, mainTab, exitFilter, exitCustSearch])

  // برگشت به «خروج‌خورده»: برگه‌های مشتریِ انتخاب‌شده دوباره خوانده می‌شود
  useEffect(() => {
    if (!(isLoadingStation && mainTab === "exit" && exitFilter === "done")) return
    if (doneCustomer) void loadCustomerSlips(doneCustomer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoadingStation, mainTab, exitFilter])

  useEffect(() => {
    if (confirmData || detail || mapPreviewUrl || showHistory || mainTab === "exit") return
    const t = setTimeout(() => inputRef.current?.focus(), 80)
    return () => clearTimeout(t)
  }, [selectedStationId, scanLoading, confirmData, detail, mapPreviewUrl, showHistory, mainTab])

  // ---- بازگشت مرحله‌به‌مرحله (Esc، دکمه‌ی بازگشت و دکمه‌ی back مرورگر) ----
  // لایه‌ها از بالا به پایین: چاپ ← راننده ← نقشه ← روند ← تأیید تعداد ← جزئیات ← تاریخچه ← سفارش باز
  // هر بار فقط یک لایه بسته می‌شود؛ از صفحه بیرون نمی‌رود تا همه‌ی لایه‌ها بسته شوند.
  const layerCount = [
    showPrint,
    showDriverModal,
    mapPreviewUrl,
    routeItem,
    confirmData,
    detail,
    showHistory,
    openOrderKey,
  ].filter(Boolean).length
  const layerOpen = layerCount > 0

  const closeTopLayer = (): boolean => {
    if (showPrint) {
      setShowPrint(false)
      return true
    }
    if (showDriverModal) {
      setShowDriverModal(false)
      return true
    }
    if (mapPreviewUrl) {
      setMapPreviewUrl(null)
      return true
    }
    if (routeItem) {
      setRouteItem(null)
      return true
    }
    if (confirmData) {
      setConfirmData(null)
      setPartialQty("")
      setBarcode("")
      if (inputRef.current) inputRef.current.value = ""
      return true
    }
    if (detail) {
      setDetail(null)
      setDetailMode("done")
      return true
    }
    if (showHistory) {
      setShowHistory(false)
      return true
    }
    if (openOrderKey) {
      setOpenOrderKey(null)
      return true
    }
    return false
  }
  const closeTopRef = useRef(closeTopLayer)
  closeTopRef.current = closeTopLayer
  const layerCountRef = useRef(0)
  layerCountRef.current = layerCount
  const sentinelRef = useRef(false)
  const ignorePopRef = useRef(false)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return
      closeTopRef.current()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])

  // وقتی لایه‌ای باز است یک ورودی به history اضافه می‌شود تا دکمه‌ی back مرورگر
  // به‌جای خروج از کارتابل، فقط همان لایه را ببندد
  useEffect(() => {
    if (layerOpen && !sentinelRef.current) {
      window.history.pushState({ kq: 1 }, "")
      sentinelRef.current = true
    } else if (!layerOpen && sentinelRef.current) {
      sentinelRef.current = false
      ignorePopRef.current = true
      window.history.back()
    }
  }, [layerOpen])

  useEffect(() => {
    const onPop = () => {
      if (ignorePopRef.current) {
        ignorePopRef.current = false
        return
      }
      if (layerCountRef.current === 0) {
        sentinelRef.current = false
        return
      }
      sentinelRef.current = false
      const remaining = layerCountRef.current - 1
      closeTopRef.current()
      if (remaining > 0) {
        window.history.pushState({ kq: 1 }, "")
        sentinelRef.current = true
      }
    }
    window.addEventListener("popstate", onPop)
    return () => window.removeEventListener("popstate", onPop)
  }, [])

  // شنونده‌ی سراسری اسکنر: وقتی فوکوس روی بدنه‌ی صفحه یا یک دکمه/ردیف جدول است
  // (مثلاً بعد از کلیک روی سفارش)، کاراکترهای پشت‌سرهمِ سریع جمع می‌شوند و با Enter اسکن می‌شوند.
  // داخل فیلدهای متنی خود همان فیلد مدیریت می‌کند (فیلد بارکد، فیلتر و جستجو).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (mainTab === "exit") return
      if (confirmData || showDriverModal || showPrint || mapPreviewUrl || showHistory) return
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const el = e.target as HTMLElement | null
      const tag = el?.tagName
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return

      if (e.key === "Enter") {
        const code = cleanBarcode(scanBufRef.current)
        scanBufRef.current = ""
        if (code.length >= 4) {
          e.preventDefault()
          e.stopPropagation()
          if (detail) {
            setDetail(null)
            setDetailMode("done")
          }
          doScanRef.current?.(false, null, code)
        }
        return
      }
      if (e.key.length === 1) {
        scanBufRef.current += e.key
        if (scanBufTimerRef.current) clearTimeout(scanBufTimerRef.current)
        // فاصله‌ی بین کاراکترهای اسکنر چند میلی‌ثانیه است؛ تایپ دستی کندتر است و بافر را خالی می‌کند
        scanBufTimerRef.current = setTimeout(() => {
          scanBufRef.current = ""
        }, 120)
      }
    }
    window.addEventListener("keydown", onKey, true)
    return () => window.removeEventListener("keydown", onKey, true)
  }, [mainTab, confirmData, showDriverModal, showPrint, mapPreviewUrl, showHistory, detail])

  const fetchStations = async (user: SessionUser | null, linkStation = "") => {
    try {
      const res = await fetch("/api/production/stations")
      if (!res.ok) return
      const data = await res.json()
      const list: Station[] = (Array.isArray(data) ? data : []).sort(
        (a: Station, b: Station) => a.sortOrder - b.sortOrder
      )
      setStations(list)

      // ۱) ایستگاه از لینک همین تب (?station=نام-یا-شناسه)
      if (linkStation) {
        const byLink = findStationByParam(linkStation, list)
        if (byLink) {
          setSelectedStationId(byLink.id)
          setStationLocked(true)
          setStationLockSource("link")
          const saved = readSavedOperator(byLink.name)
          // تبِ لینکی نباید اسم یوزرِ کوکی (تب‌های دیگر) را به ارث ببرد
          setOperatorName(saved)
          return
        }
      }

      // ۲) ایستگاهِ کاربرِ واردشده
      const userStation = (user?.stationName || "").trim()
      if (userStation && list.length > 0) {
        const userStationNorm = norm(userStation)

        // اول دقیق
        let match = list.find((s) => norm(s.name) === userStationNorm) || null

        if (!match) {
          const candidates = list.filter((s) =>
            stationMatches(userStation, s.name)
          )
          if (candidates.length > 0) {
            // کوتاه‌ترین نام (تراش → تراش ۱، نه تراش الگویی)
            candidates.sort(
              (x, y) => norm(x.name).length - norm(y.name).length
            )
            match = candidates[0]
          }
        }

        if (match) {
          setSelectedStationId(match.id)
          setStationLocked(true)
          setStationLockSource("login")
          // اسم اپراتورِ قبلیِ همین ایستگاه (تا ورود کاربران دیگر در تب‌های دیگر آن را عوض نکند)
          const saved = readSavedOperator(match.name)
          if (saved) setOperatorName(saved)
          return
        }
      }
      // ادمین / فروش بدون ایستگاه → کشویی آزاد
      setStationLocked(false)
      setStationLockSource(null)
      if (list.length > 0) {
        const cut = list.find((s) => norm(s.name) === "برش")
        setSelectedStationId(cut?.id || list[0].id)
      }
    } catch (e) {
      console.error(e)
    }
  }

  const fetchReadySms = async (silent = false) => {
    try {
      const res = await fetch("/api/production/ready-sms?scope=ready-warehouse", { cache: "no-store" })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) return
      const map: Record<string, ReadySmsInfo> = {}
      for (const r of Array.isArray(data.rows) ? data.rows : []) {
        if (!r?.productionOrderId) continue
        map[r.productionOrderId] = {
          sms: r.sms || "none",
          smsAt: r.smsAt ?? null,
          smsNote: r.smsNote ?? null,
          hasMobile: !!r.hasMobile,
          mobileMasked: r.mobileMasked ?? null,
          eligible: r.eligible !== false,
          eligibleReason: r.eligibleReason ?? null,
        }
      }
      setReadySmsMap(map)
    } catch (e) {
      if (!silent) console.error(e)
    }
  }

  const sendReadySmsForOrder = async (
    poId: string,
    orderNumber: string,
    customerName: string
  ) => {
    if (!poId) {
      alert("شناسه سفارش تولید پیدا نشد")
      return
    }
    const info = readySmsMap[poId]
    const again = info?.sms === "sent"
    const question = again
      ? `پیامک آماده تحویل سفارش ${orderNumber} قبلاً ارسال شده.\nدوباره برای ${customerName} ارسال شود؟`
      : `پیامک «آماده تحویل» سفارش ${orderNumber} برای ${customerName} ارسال شود؟`
    if (!confirm(question)) return
    setSendingSmsPoId(poId)
    try {
      const res = await fetch("/api/production/ready-sms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productionOrderId: poId, force: again }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        alert(data.error || "خطا در ارسال پیامک")
      } else if (data.mock) {
        alert("حالت آزمایشی: پیامک واقعی ارسال نشد.")
      } else {
        alert("پیامک ارسال شد")
      }
      await fetchReadySms(true)
    } catch {
      alert("خطا در ارتباط با سرور")
    } finally {
      setSendingSmsPoId(null)
    }
  }

  const fetchQueue = async (silent = false) => {
    if (!selectedStationId) return
    try {
      if (!silent) setLoading(true)
      const res = await fetch(
        `/api/production/station-queue?stationId=${selectedStationId}`
      )
      if (!res.ok) throw new Error("خطا")
      const data = await res.json()
      setQueue(
        Array.isArray(data.items)
          ? data.items
          : Array.isArray(data)
            ? data
            : []
      )
      setSummary(data.summary || null)
    } catch (e) {
      console.error(e)
      if (!silent) alert("خطا در بارگذاری کارتابل")
    } finally {
      if (!silent) setLoading(false)
    }
  }

  // ----- تاریخچه‌ی کامل رد شده‌های ایستگاه -----
  const fetchHistory = async (override?: { q: string; from: any; to: any }) => {
    if (!selectedStationId) return
    const q = override ? override.q : histQ
    const from = override ? override.from : histFrom
    const to = override ? override.to : histTo
    try {
      setHistLoading(true)
      setHistSelected([])
      const params = new URLSearchParams({ stationId: selectedStationId })
      if (q.trim()) params.set("q", q.trim())
      if (from?.toDate) {
        const d = new Date(from.toDate().getTime())
        d.setHours(0, 0, 0, 0)
        params.set("from", d.toISOString())
      }
      if (to?.toDate) {
        const d = new Date(to.toDate().getTime())
        d.setHours(23, 59, 59, 999)
        params.set("to", d.toISOString())
      }
      const res = await fetch(
        `/api/production/station-history?${params.toString()}`,
        { cache: "no-store" }
      )
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "خطا")
      setHistRows(Array.isArray(data.items) ? data.items : [])
      setHistTruncated(!!data.truncated)
    } catch (e: any) {
      console.error(e)
      alert(e?.message || "خطا در دریافت تاریخچه")
    } finally {
      setHistLoading(false)
    }
  }

  const openHistory = () => {
    setShowHistory(true)
    void fetchHistory()
  }

  const clearHistoryFilters = () => {
    setHistQ("")
    setHistFrom(null)
    setHistTo(null)
    void fetchHistory({ q: "", from: null, to: null })
  }

  // ----- مسیر ایستگاه‌های قطعه‌ها (برای دکمه‌ی «روند» و «ایستگاه بعدی») -----
  const loadOrderRoutes = async (productionOrderId: string, force = false) => {
    if (!productionOrderId) return
    if (!force && routeFetchedRef.current.has(productionOrderId)) return
    routeFetchedRef.current.add(productionOrderId)
    try {
      const res = await fetch(`/api/production/orders/${productionOrderId}`, {
        cache: "no-store",
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "خطا")
      const map: Record<string, RouteStep[]> = {}
      const infoMap: Record<string, OrderItemInfo> = {}
      for (const it of Array.isArray(data.items) ? data.items : []) {
        const steps = (Array.isArray(it.stations) ? it.stations : [])
          .slice()
          .sort((a: any, b: any) => (a.sequence ?? 0) - (b.sequence ?? 0))
          .map((s: any) => ({
            id: s.id,
            name: s.station?.name || "—",
            sequence: s.sequence ?? 0,
            status: s.status === "تکمیل‌شده" ? "تکمیل شده" : s.status,
            quantityIn: s.quantityIn ?? null,
            quantityOut: s.quantityOut ?? null,
            completedAt: s.completedAt ?? null,
            operatorId: s.operatorId ?? null,
          }))
        map[it.id] = steps
        infoMap[it.id] = {
          id: it.id,
          productName: it.productName || "—",
          barcode: it.barcode ?? null,
          length: it.length ?? null,
          width: it.width ?? null,
          quantity: it.quantity ?? 1,
          stations: steps,
        }
      }
      setRouteCache((p) => ({ ...p, [productionOrderId]: map }))
      setOrderItemsCache((p) => ({ ...p, [productionOrderId]: infoMap }))
    } catch (e) {
      console.error(e)
      routeFetchedRef.current.delete(productionOrderId)
    }
  }

  /** مسیر ایستگاه‌های یک قطعه: اول از خود API کارتابل، وگرنه از کش API جزئیات سفارش */
  const routeStepsOf = (row: QueueItem): RouteStep[] => {
    const own = row.productionItem.route
    if (own && own.length > 0) return own
    return (
      routeCache[row.productionItem.productionOrder.id]?.[row.productionItem.id] ||
      []
    )
  }

  const isSemiWhName = (name: string) => {
    const n = norm(name)
    return n.includes("نیمه") || n === norm("انبار محصول یک")
  }

  /** ایستگاه بعد از ایستگاه فعلی (برای تراش ۱/۲ که موازی‌اند، از بین خودشان انتخاب نمی‌شود) */
  const nextStationOf = (row: QueueItem): RouteStep | null => {
    const steps = routeStepsOf(row)
    if (steps.length === 0) return null
    const cur =
      steps.find((s) => s.id === row.id) ||
      steps.find((s) => s.sequence === row.sequence)
    const curSeq = cur ? cur.sequence : row.sequence
    const curName = cur?.name || selectedStationName

    // در انبار نیمه‌ساخته و آماده تحویل: ایستگاهی که هنوز خدمتش انجام نشده
    if (isSemiWhName(selectedStationName) || isReadyWhStation) {
      const pendingService = steps
        .filter(
          (s) =>
            s.id !== row.id &&
            !isSemiWhName(s.name) &&
            !isReadyWhName(s.name) &&
            !isLoadingName(s.name) &&
            !stepClosedIn(steps, s)
        )
        .sort((a, b) => a.sequence - b.sequence)[0]
      if (pendingService) return pendingService
      if (isReadyWhStation) {
        return steps.find((s) => isLoadingName(s.name)) || null
      }
    }

    const skipPair = isBevelName(curName)
    const later = steps
      .filter(
        (s) =>
          s.sequence > curSeq &&
          s.sequence < 9000 && // ایستگاه‌های آرشیوشده (خارج از مسیر فعال)
          !(skipPair && isBevelName(s.name))
      )
      .sort((a, b) => a.sequence - b.sequence)
    return later[0] || null
  }

  const isReadyWhName = (name: string) => {
    const n = norm(name)
    return n.includes("آماده تحویل") || n === norm("انبار محصول دو")
  }
  const isSemiFinishedName = (name: string) => {
    const n = norm(name)
    return n.includes("نیمه") || n === norm("انبار محصول یک")
  }
  const isLoadingName = (name: string) => norm(name).includes("بارگیری")
  const stepClosed = (status: string) =>
    status === "تکمیل شده" || status === "انجام در ایستگاه دیگر"
  // تراش ۱ و تراش ۲ موازی‌اند؛ تکمیل یکی یعنی هر دو (برای داده‌های قدیمی که دومی استمپ نشده)
  const isBevelLike = (name: string) => {
    const c = norm(name).replace(/\s+/g, "")
    return c.startsWith("تراش") && !c.includes("الگویی")
  }
  const stepClosedIn = (steps: RouteStep[], s: RouteStep) =>
    stepClosed(s.status) ||
    (isBevelLike(s.name) &&
      steps.some((o) => o.id !== s.id && isBevelLike(o.name) && stepClosed(o.status)))

  /** اولین ایستگاهِ رد‌نشده‌ی قبل از این ایستگاه؛ قطعه در واقع منتظر همان ایستگاه است */
  const waitingStationOf = (row: QueueItem): string | null => {
    const steps = routeStepsOf(row)
    const curSeq = row.sequence ?? 0
    const pending = steps
      .filter(
        (s) => s.sequence < curSeq && s.sequence < 9000 && !stepClosedIn(steps, s)
      )
      .sort((a, b) => a.sequence - b.sequence)
    return pending[0]?.name || null
  }

  /** وضعیت خودکار یک قطعه در کارتابل آماده تحویل (بدون هیچ رد کردنی) */
  const readinessOf = (steps: RouteStep[]) => {
    if (steps.length === 0)
      return { text: "در حال بررسی", tone: "pending" as const }
    const load = steps.find((s) => isLoadingName(s.name))
    // اگر انبار آماده تحویل دوباره باز شده (خدمت جدید به قطعه اضافه شده)، قطعه
    // دوباره در انبار است حتی اگر ردیف بارگیری قبلاً تکمیل شده باشد.
    const readyWh = steps.find((s) => isReadyWhName(s.name))
    const readyWhOpen = !!readyWh && !stepClosedIn(steps, readyWh)
    const semiWh = steps.find((s) => isSemiFinishedName(s.name))
    const semiOut = semiWh?.quantityOut || 0
    const readyPassed = readyWh?.quantityOut || 0
    const hasReadyQty = readyWhOpen && semiOut > readyPassed
    if (
      load &&
      !readyWhOpen &&
      (load.status === "در حال انجام" || stepClosed(load.status))
    )
      return { text: "در بارگیری", tone: "loading" as const }
    const blockers = hasReadyQty
      ? []
      : steps.filter(
          (s) =>
            !isReadyWhName(s.name) &&
            !isLoadingName(s.name) &&
            !stepClosedIn(steps, s)
        )
    if (blockers.length > 0)
      return { text: `در انتظار ${blockers[0].name}`, tone: "pending" as const }
    return { text: "آماده انتقال به بارگیری", tone: "ready" as const }
  }

  // ----- خروج -----
  const exitedItemIds = useMemo(() => {
    const set = new Set<string>()
    for (const slip of exitHistory) {
      for (const it of slip.items || []) {
        if (it.productionItemId) set.add(it.productionItemId)
      }
    }
    return set
  }, [exitHistory])

  const fetchExitReady = async (customer?: string) => {
    try {
      setExitLoading(true)
      const q = customer ? `?customer=${encodeURIComponent(customer)}` : ""
      const res = await fetch(`/api/production/exit-slips/ready${q}`, { cache: "no-store" })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "خطا")
      setReadyItems(data.items || [])
    } catch (e: any) {
      console.error(e)
      alert(e.message || "خطا در بارگذاری اقلام خروج")
    } finally {
      setExitLoading(false)
    }
  }

  const fetchExitHistory = async () => {
    try {
      const res = await fetch("/api/production/exit-slips")
      const data = await res.json()
      if (res.ok) setExitHistory(Array.isArray(data) ? data : [])
    } catch (e) {
      console.error(e)
    }
  }

  const fetchDrivers = async () => {
    try {
      const res = await fetch("/api/drivers", { cache: "no-store" })
      const data = await res.json()
      if (res.ok && Array.isArray(data)) setDrivers(data)
    } catch (e) {
      console.error(e)
    }
  }

  const applyDriver = (d: any) => {
    if (!d) return
    setDriverName(d.name || "")
    setDriverNationalId(d.nationalId || "")
    setDriverPhone(d.phone || "")
    setVehicleName(d.vehicleName || "")
    setPlateNumber(d.plateNumber || "")
  }

  // لیست مشتری‌های دارای سابقه‌ی خروج (از همه‌ی سوابق، نه فقط برگه‌های اخیر)
  const fetchExitCustomers = async (q: string) => {
    try {
      setExitCustLoading(true)
      const res = await fetch(
        `/api/production/exit-slips?customers=1&q=${encodeURIComponent(q.trim())}`,
        { cache: "no-store" }
      )
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "خطا")
      setExitCustomers(Array.isArray(data.customers) ? data.customers : [])
    } catch (e) {
      console.error(e)
    } finally {
      setExitCustLoading(false)
    }
  }

  // همه‌ی برگه‌های خروجِ یک مشتری
  const loadCustomerSlips = async (name: string) => {
    try {
      setSlipsLoading(true)
      const res = await fetch(
        `/api/production/exit-slips?customer=${encodeURIComponent(name)}`,
        { cache: "no-store" }
      )
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "خطا")
      setCustomerSlips(Array.isArray(data) ? data : [])
    } catch (e: any) {
      console.error(e)
      alert(e?.message || "خطا در دریافت سوابق خروج")
    } finally {
      setSlipsLoading(false)
    }
  }

  const selectDoneCustomer = (name: string) => {
    setDoneCustomer(name)
    setOpenSlipIds([])
    void loadCustomerSlips(name)
  }

  const toggleOpenId = (id: string) =>
    setOpenSlipIds((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))

  const pendingReadyItems = useMemo(
    () => readyItems.filter((i) => !exitedItemIds.has(i.productionItemId)),
    [readyItems, exitedItemIds]
  )

  /** در کارتابل بارگیری فقط مشتری‌هایی که قلمی به بارگیری منتقل شده نشان داده می‌شوند */
  const loadingCustomers = useMemo(() => {
    const map = new Map<
      string,
      { name: string; phone?: string | null; id?: string | null }
    >()
    for (const it of readyItems) {
      if (it.stage !== "loading") continue
      if (!map.has(it.customerName))
        map.set(it.customerName, {
          name: it.customerName,
          phone: it.customerPhone,
          id: it.customerId,
        })
    }
    return Array.from(map.values()).sort((a, b) =>
      a.name.localeCompare(b.name, "fa")
    )
  }, [readyItems])

  const filteredCustomers = useMemo(() => {
    const q = searchNorm(customerQuery)
    const source =
      exitFilter === "pending"
        ? loadingCustomers
        : Array.from(
            new Map(
              exitHistory.map((h) => [
                h.customerName,
                { name: h.customerName, phone: h.customerPhone },
              ])
            ).values()
          )
    if (!q) return source.slice(0, 25)
    return source
      .filter((c) => searchNorm(c.name).includes(q))
      .slice(0, 25)
  }, [customerQuery, exitFilter, exitHistory, loadingCustomers])

  const displayPendingItems = useMemo(() => {
    if (!lockedCustomer) return []
    return pendingReadyItems.filter((i) => i.customerName === lockedCustomer)
  }, [pendingReadyItems, lockedCustomer])

  /** در کارتابل بارگیری فقط قطعاتی که واقعاً وارد بارگیری شده‌اند قابل صدورند */
  const displayExitItems = useMemo(
    () => displayPendingItems.filter((i) => i.stage === "loading"),
    [displayPendingItems]
  )

  /** از میان انتخاب‌شده‌ها، فقط قطعاتی که واقعاً در بارگیری‌اند (برای برگشت از ایستگاه) */
  const selectedLoadingIds = useMemo(
    () =>
      displayExitItems
        .filter((i) => selectedExitIds.includes(i.productionItemId))
        .map((i) => i.productionItemId),
    [displayExitItems, selectedExitIds]
  )

  const sendToLoading = async (ids: string[]): Promise<boolean> => {
    if (ids.length === 0) return false
    if (
      !confirm(`${ids.length} قلم به کارتابل ایستگاه بارگیری منتقل شود؟`)
    )
      return false
    try {
      setTransferBusy(true)
      const res = await fetch("/api/production/exit-slips/send-loading", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productionItemIds: ids,
          operatorName: operatorName || undefined,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "خطا در انتقال")
      alert(data.message || "به بارگیری منتقل شد")
      return true
    } catch (e: any) {
      alert(e.message || "خطا در انتقال")
      return false
    } finally {
      setTransferBusy(false)
    }
  }

  /** برگشت قطعات از ایستگاه بارگیری به انبار آماده تحویل */
  const returnFromLoading = async (ids: string[]): Promise<boolean> => {
    const loadedIds = displayExitItems
      .filter((i) => ids.includes(i.productionItemId))
      .map((i) => i.productionItemId)
    if (loadedIds.length === 0) {
      alert("قطعه‌ای در وضعیت بارگیری برای برگشت انتخاب نشده است")
      return false
    }
    if (
      !confirm(
        `${loadedIds.length} قلم از ایستگاه بارگیری به انبار آماده تحویل برگردانده شود؟`
      )
    )
      return false
    try {
      setReturnBusy(true)
      const res = await fetch("/api/production/exit-slips/return-ready", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productionItemIds: loadedIds,
          operatorName: operatorName || undefined,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "خطا در برگشت")
      alert(data.message || "برگشت انجام شد")
      setSelectedExitIds((prev) => prev.filter((id) => !loadedIds.includes(id)))
      await fetchExitReady(lockedCustomer || undefined)
      await fetchExitHistory()
      return true
    } catch (e: any) {
      alert(e.message || "خطا در برگشت")
      return false
    } finally {
      setReturnBusy(false)
    }
  }

  /** جمع‌های مشتری انتخاب‌شده در تاریخچه‌ی خروج */
  const doneTotals = useMemo(() => {
    let items = 0
    let qty = 0
    let meterage = 0
    for (const s of customerSlips)
      for (const it of s.items || []) {
        items += 1
        qty += it.quantity || 0
        meterage += Number(it.meterage) || 0
      }
    return { slips: customerSlips.length, items, qty, meterage }
  }, [customerSlips])

  /** تفکیک اقلام خروج‌خورده‌ی مشتری بر اساس شماره سفارش */
  const doneOrderGroups = useMemo(() => {
    const map = new Map<
      string,
      {
        orderNumber: string
        rows: { slip: ExitSlip; item: ExitSlip["items"][number] }[]
      }
    >()
    for (const slip of customerSlips)
      for (const item of slip.items || []) {
        const k = item.orderNumber || "—"
        const g = map.get(k)
        if (g) g.rows.push({ slip, item })
        else map.set(k, { orderNumber: k, rows: [{ slip, item }] })
      }
    return Array.from(map.values()).sort((a, b) =>
      b.orderNumber.localeCompare(a.orderNumber, "fa", { numeric: true })
    )
  }, [customerSlips])

  const lockCustomer = async (name: string) => {
    setLockedCustomer(name)
    setCustomerQuery(name)
    setSelectedExitIds([])
    setCurrentSlip(null)
    setShowPrint(false)
    if (exitFilter === "pending") await fetchExitReady(name)
    await fetchExitHistory()
  }

  const unlockCustomer = async () => {
    setLockedCustomer(null)
    setCustomerQuery("")
    setSelectedExitIds([])
    setCurrentSlip(null)
    setShowPrint(false)
    await fetchExitReady()
  }

  const createSlip = async () => {
    const ids = selectedExitIds.filter((id) =>
      displayPendingItems.some(
        (i) => i.productionItemId === id && i.stage === "loading"
      )
    )
    if (!lockedCustomer || ids.length === 0) return
    try {
      setSavingExit(true)
      // ذخیرهٔ اطلاعات راننده در لیست فقط اگر کاربر خواست
      if (saveDriverToList && driverName.trim()) {
        try {
          await fetch("/api/drivers", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              name: driverName,
              nationalId: driverNationalId,
              phone: driverPhone,
              vehicleName,
              plateNumber,
            }),
          })
          await fetchDrivers()
        } catch {}
      }
      const sample = displayPendingItems.find((i) =>
        ids.includes(i.productionItemId)
      )
      const res = await fetch("/api/production/exit-slips", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerName: lockedCustomer,
          customerId: sample?.customerId,
          customerPhone: sample?.customerPhone,
          productionItemIds: ids,
          driverName,
          driverNationalId,
          driverPhone,
          vehicleName,
          plateNumber,
          notes: slipNotes,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "خطا")
      setCurrentSlip(data.slip)
      setShowDriverModal(false)
      setShowPrint(true)
      setSaveDriverToList(false)
      setSelectedExitIds([])
      await fetchExitReady(lockedCustomer)
      await fetchExitHistory()
    } catch (e: any) {
      alert(e.message || "خطا")
    } finally {
      setSavingExit(false)
    }
  }

  const markPrinted = async () => {
    if (!currentSlip) return
    try {
      const res = await fetch(`/api/production/exit-slips/${currentSlip.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "print" }),
      })
      const data = await res.json()
      if (res.ok && data.slip) {
        // کد مشتری و اقلام از برگه‌ی فعلی حفظ می‌شود (API چاپ ممکن است آن‌ها را برنگرداند)
        const merged: ExitSlip = {
          ...currentSlip,
          ...data.slip,
          customerCode: data.slip.customerCode ?? currentSlip.customerCode ?? null,
        }
        setCurrentSlip(merged)
        setCustomerSlips((prev) =>
          prev.map((s) =>
            s.id === merged.id ? { ...s, printCount: merged.printCount } : s
          )
        )
      }
      window.print()
    } catch {
      window.print()
    }
  }

  const exportExcelSlip = () => {
    if (!currentSlip) return
    const header = [
      "ردیف",
      "ش سفارش",
      "نام کالا",
      "طول",
      "عرض",
      "تعداد",
      "متراژ",
      "خدمات",
      "توضیحات",
    ]
    const rows = currentSlip.items.map((it, idx) => [
      idx + 1,
      it.orderNumber || "",
      it.productName,
      it.length ?? "",
      it.width ?? "",
      it.quantity,
      it.meterage ?? "",
      it.servicesText || "",
      extractArmNote(it.servicesText, it.notes) || it.notes || "",
    ])
    const totalQty = currentSlip.items.reduce((s, i) => s + (i.quantity || 0), 0)
    const totalM = currentSlip.items.reduce(
      (s, i) => s + (Number(i.meterage) || 0),
      0
    )
    rows.push(["", "", "جمع", "", "", totalQty, totalM.toFixed(4), "", ""])
    const csv =
      "\uFEFF" +
      [header, ...rows]
        .map((r) =>
          r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")
        )
        .join("\n")
    const a = document.createElement("a")
    a.href = URL.createObjectURL(
      new Blob([csv], { type: "text/csv;charset=utf-8;" })
    )
    a.download = `exit-${currentSlip.exitNumber}.csv`
    a.click()
  }

  const productNames = useMemo(
    () =>
      Array.from(new Set(queue.map((q) => q.productionItem.productName))).sort(),
    [queue]
  )

  const filtered = useMemo(() => {
    let result = queue
    if (productFilter.trim()) {
      const p = norm(productFilter)
      result = result.filter((q) =>
        norm(q.productionItem.productName).includes(p)
      )
    }
    if (search.trim()) {
      const tokens = searchNorm(search).split(" ").filter(Boolean)
      result = result.filter((q) => {
        const haystack = searchNorm(
          [
            q.productionItem.productionOrder.order?.orderNumber,
            q.productionItem.productionOrder.order?.customer?.name,
            q.productionItem.productName,
            q.productionItem.barcode,
          ]
            .filter(Boolean)
            .join(" ")
        )
        return tokens.every((t) => haystack.includes(t))
      })
    }
    return result
  }, [queue, productFilter, search])

  /** گروه‌بندی بر اساس «سفارش + نام کالا»: هر کالای هر مشتری یک ردیف؛ با کلیک وارد اقلامش می‌شویم */
  const orderGroups = useMemo<OrderGroup[]>(() => {
    const map = new Map<
      string,
      {
        key: string
        productionOrderId: string
        orderNumber: string
        customerName: string
        priority: string
        orderDate: string | null
        deliveryDate: string | null
        products: Set<string>
        services: Set<string>
        itemCount: number
        totalQty: number
        totalMeterage: number
        measureLists: ({ label: string; qty: number }[] | undefined)[]
        serviceMeasureLists: (ServiceMeasure[] | undefined)[]
        doneItems: number
        rows: QueueItem[]
      }
    >()
    for (const row of filtered) {
      const pi = row.productionItem
      const orderNumber = pi.productionOrder.order?.orderNumber || "—"
      const gKey = `${orderNumber}||${norm(pi.productName || "")}`
      let g = map.get(gKey)
      if (!g) {
        g = {
          key: gKey,
          productionOrderId: pi.productionOrder.id,
          orderNumber,
          customerName: pi.productionOrder.order?.customer?.name || "—",
          priority: pi.productionOrder.priority || "عادی",
          orderDate: pi.orderDate ?? null,
          deliveryDate: pi.deliveryDate ?? null,
          products: new Set<string>(),
          services: new Set<string>(),
          itemCount: 0,
          totalQty: 0,
          totalMeterage: 0,
          measureLists: [],
          serviceMeasureLists: [],
          doneItems:
            pi.productionOrder.productDoneItems ??
            pi.productionOrder.stationDoneItems ??
            0,
          rows: [],
        }
        map.set(gKey, g)
      }
      g.rows.push(row)
      g.itemCount += 1
      g.totalQty += row.quantityIn ?? pi.quantity ?? 0
      g.totalMeterage += Number(pi.meterage) || 0
      g.measureLists.push(
        pi.measures && pi.measures.length
          ? pi.measures
          : Number(pi.meterage) > 0
            ? [{ label: "متر مربع", qty: Number(pi.meterage) }]
            : []
      )
      g.serviceMeasureLists.push(pi.serviceMeasures)
      g.products.add(pi.productName)
      for (const s of stationServiceLines(pi)) g.services.add(s)
    }
    return Array.from(map.values()).map((g) => {
      const names = Array.from(g.products)
      return {
        key: g.key,
        productionOrderId: g.productionOrderId,
        orderNumber: g.orderNumber,
        customerName: g.customerName,
        priority: g.priority,
        orderDate: g.orderDate,
        deliveryDate: g.deliveryDate,
        productSummary:
          names.length > 1
            ? `${names[0]} (+${names.length - 1})`
            : names[0] || "—",
        servicesSummary: Array.from(g.services),
        itemCount: g.itemCount,
        totalQty: g.totalQty,
        totalMeterage: sumMeasures(g.measureLists).reduce((s, m) => s + m.qty, 0),
        measures: sumMeasures(g.measureLists),
        serviceMeasures: sumServiceMeasures(g.serviceMeasureLists),
        doneItems: g.doneItems,
        totalItems: g.rows.length + g.doneItems,
        rows: g.rows,
      }
    })
  }, [filtered])

  const openGroup: OrderGroup | null = openOrderKey
    ? orderGroups.find((g) => g.key === openOrderKey) || null
    : null

  // وقتی وارد یک سفارش می‌شویم، مسیر ایستگاه‌های اقلامش خوانده می‌شود
  // (در آماده تحویل همیشه لازم است تا وضعیت همه‌ی قطعات، حتی ناآماده‌ها، نمایش داده شود)
  useEffect(() => {
    if (!openGroup) return
    const ids = new Set<string>()
    for (const r of openGroup.rows) {
      if (
        isReadyWhStation ||
        !(r.productionItem.route && r.productionItem.route.length > 0)
      ) {
        ids.add(r.productionItem.productionOrder.id)
      }
    }
    ids.forEach((id) => {
      void loadOrderRoutes(id)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openOrderKey, queue])

  const sortedGroups = useMemo(() => {
    if (!orderSort) return orderGroups
    const ts = (d: string | null) => (d ? new Date(d).getTime() || 0 : 0)
    const val = (g: OrderGroup): string | number => {
      switch (orderSort.key) {
        case "orderNumber":
          return g.orderNumber
        case "customerName":
          return g.customerName
        case "productSummary":
          return g.productSummary
        case "priority":
          return g.priority
        case "itemCount":
          return g.itemCount
        case "totalQty":
          return g.totalQty
        case "totalMeterage":
          return g.totalMeterage
        case "orderDate":
          return ts(g.orderDate)
        case "deliveryDate":
          return ts(g.deliveryDate)
        case "services":
          return g.servicesSummary.join(" ")
        default:
          return ""
      }
    }
    return [...orderGroups].sort((a, b) =>
      compareValues(val(a), val(b), orderSort.dir)
    )
  }, [orderGroups, orderSort])

  // ردیف‌های سفارش انتخاب‌شده در صفحه‌ی اول + همه‌ی اقلامشان (فقط دارای بارکد)
  const checkedGroups = sortedGroups.filter((g) =>
    checkedGroupKeys.includes(g.key)
  )
  const checkedGroupRows = checkedGroups
    .flatMap((g) => g.rows)
    .filter((r) => cleanBarcode(r.productionItem.barcode || ""))
  const allGroupsChecked =
    sortedGroups.length > 0 &&
    sortedGroups.every((g) => checkedGroupKeys.includes(g.key))

  const sortedRows = useMemo(() => {
    const rows = openGroup?.rows || []
    if (!itemSort) return rows
    const val = (r: QueueItem): string | number => {
      const p = r.productionItem
      switch (itemSort.key) {
        case "productName":
          return p.productName || ""
        case "barcode":
          return p.barcode || ""
        case "length":
          return Number(p.length) || 0
        case "width":
          return Number(p.width) || 0
        case "quantity":
          return r.quantityIn ?? p.quantity ?? 0
        case "quantityOut":
          return r.quantityOut ?? 0
        case "meterage":
          return (
            (p.measures || []).reduce((s, m) => s + Number(m.qty || 0), 0) ||
            Number(p.meterage) ||
            0
          )
        case "services":
          return stationServiceLines(p).join(" ")
        case "notes":
          return p.notes || ""
        case "status":
          return r.status || ""
        default:
          return ""
      }
    }
    return [...rows].sort((a, b) => compareValues(val(a), val(b), itemSort.dir))
  }, [openGroup, itemSort])

  // قطعات همین سفارش که هنوز به آماده تحویل نرسیده‌اند (از روی جزئیات سفارش تولید)
  const openProdOrderId =
    sortedRows[0]?.productionItem.productionOrder.id ||
    openGroup?.rows[0]?.productionItem.productionOrder.id ||
    ""
  const pendingOrderItems = useMemo<OrderItemInfo[]>(() => {
    if (!isReadyWhStation || !openProdOrderId) return []
    const all = orderItemsCache[openProdOrderId] || {}
    const shown = new Set(
      queue
        .filter(
          (r) => r.productionItem.productionOrder.id === openProdOrderId
        )
        .map((r) => r.productionItem.id)
    )
    return Object.values(all).filter((it) => !shown.has(it.id))
  }, [isReadyWhStation, openProdOrderId, orderItemsCache, queue])

  // فقط قطعات آماده‌ی همین سفارش در این ایستگاه (برای انتقال یکجای کل سفارش)
  const openOrderReadyRows = useMemo(() => {
    const on = openGroup?.orderNumber
    if (!on) return []
    return queue.filter(
      (r) =>
        (r.productionItem.productionOrder.order?.orderNumber || "—") === on &&
        readinessOf(routeStepsOf(r)).tone === "ready"
    )
  }, [queue, openGroup, routeCache])

  const transferOpenOrder = async () => {
    if (openOrderReadyRows.length === 0) return
    const ok = await sendToLoading(
      openOrderReadyRows.map((r) => r.productionItem.id)
    )
    if (!ok) return
    setOpenOrderKey(null)
    setSelectedRowId(null)
    await fetchQueue(true)
  }

  // انتقال فقط قطعاتی که داخل سفارش تیک خوردهاند
  const selectedReadyRows = openOrderReadyRows.filter((r) =>
    selectedReadyIds.includes(r.productionItem.id)
  )
  const allReadySelected =
    openOrderReadyRows.length > 0 &&
    selectedReadyRows.length === openOrderReadyRows.length
  const toggleReadyRow = (id: string) =>
    setSelectedReadyIds((p) =>
      p.includes(id) ? p.filter((x) => x !== id) : [...p, id]
    )
  const toggleAllReady = () =>
    setSelectedReadyIds(
      allReadySelected ? [] : openOrderReadyRows.map((r) => r.productionItem.id)
    )

  const transferSelectedReady = async () => {
    const ids = selectedReadyRows.map((r) => r.productionItem.id)
    if (ids.length === 0) return
    const ok = await sendToLoading(ids)
    if (!ok) return
    setSelectedReadyIds([])
    await fetchQueue(true)
  }

  const transferReadyRow = async (row: QueueItem) => {
    const ok = await sendToLoading([row.productionItem.id])
    if (!ok) return
    setSelectedReadyIds((p) => p.filter((x) => x !== row.productionItem.id))
    await fetchQueue(true)
  }

  // انتقال تکیِ قطعه‌ی آماده‌ای که ردیفش در صف این ایستگاه نیست (داده‌های قبلی)
  const transferPendingItem = async (productionItemId: string) => {
    const ok = await sendToLoading([productionItemId])
    if (!ok) return
    await fetchQueue(true)
    if (openProdOrderId) await loadOrderRoutes(openProdOrderId, true)
  }

  const toggleSortState = (
    setter: (s: SortState) => void,
    cur: SortState,
    key: string
  ) => {
    if (!cur || cur.key !== key) setter({ key, dir: "asc" })
    else if (cur.dir === "asc") setter({ key, dir: "desc" })
    else setter(null)
  }

  const sortMark = (cur: SortState, key: string) =>
    !cur || cur.key !== key ? " ↕" : cur.dir === "asc" ? " ↑" : " ↓"

  // th های sticky پس‌زمینه‌ی مات می‌خواهند تا ردیف‌ها زیرشان دیده نشوند
  const thS =
    "sticky top-0 z-10 bg-teal-100 border border-gray-400 px-2 py-1.5 shadow-[0_1px_0_0_rgba(20,184,166,0.5)]"
  const sortTh = (
    label: string,
    key: string,
    cur: SortState,
    setter: (s: SortState) => void
  ) => (
    <th
      className={`${thS} cursor-pointer select-none hover:bg-teal-200`}
      onClick={() => toggleSortState(setter, cur, key)}
      title="کلیک = مرتب‌سازی"
    >
      {label}
      {sortMark(cur, key)}
    </th>
  )

  /** سلول وضعیت پیامک «آماده تحویل» یک سفارش (فقط در کارتابل انبار آماده تحویل) */
  const renderReadySmsCell = (
    poId: string,
    orderNumber: string,
    customerName: string
  ) => {
    const info = readySmsMap[poId]
    if (!info) {
      const busy = sendingSmsPoId === poId
      return (
        <button
          type="button"
          disabled={busy}
          onClick={(e) => {
            e.stopPropagation()
            void sendReadySmsForOrder(poId, orderNumber, customerName)
          }}
          title="ارسال پیامک آماده تحویل به مشتری"
          className="rounded-lg bg-sky-600 hover:bg-sky-700 disabled:bg-gray-400 disabled:cursor-not-allowed px-2 py-1.5 text-[11px] font-bold text-white"
        >
          {busy ? "..." : "ارسال پیامک"}
        </button>
      )
    }
    const busy = sendingSmsPoId === poId
    if (info.sms === "sent") {
      return (
        <div className="flex flex-col items-center gap-1">
          <span
            className="inline-block rounded-lg bg-green-100 px-2 py-1 text-[11px] font-bold text-green-800"
            title={info.smsNote || ""}
          >
            ✓ ارسال شد
          </span>
          {info.smsAt && (
            <span className="text-[10px] text-gray-500">
              {formatFaDate(info.smsAt)}
            </span>
          )}
          <button
            type="button"
            disabled={busy || !info.hasMobile}
            onClick={(e) => {
              e.stopPropagation()
              void sendReadySmsForOrder(poId, orderNumber, customerName)
            }}
            className="text-[10px] font-bold text-sky-700 underline disabled:opacity-50"
          >
            {busy ? "..." : "ارسال مجدد"}
          </button>
        </div>
      )
    }
    if (info.sms === "failed") {
      return (
        <div className="flex flex-col items-center gap-1">
          <span
            className="inline-block rounded-lg bg-red-100 px-2 py-1 text-[11px] font-bold text-red-800"
            title={info.smsNote || "ارسال ناموفق"}
          >
            ناموفق
          </span>
          <button
            type="button"
            disabled={busy || !info.hasMobile}
            onClick={(e) => {
              e.stopPropagation()
              void sendReadySmsForOrder(poId, orderNumber, customerName)
            }}
            className="rounded-lg bg-amber-500 hover:bg-amber-600 disabled:bg-gray-400 px-2 py-1 text-[10px] font-bold text-white"
          >
            {busy ? "..." : "تلاش مجدد"}
          </button>
        </div>
      )
    }
    if (info.sms === "sending") {
      return <span className="text-[11px] font-bold text-amber-700">در حال ارسال...</span>
    }
    return (
      <div className="flex flex-col items-center gap-1">
        <button
          type="button"
          disabled={busy || !info.hasMobile || !info.eligible}
          onClick={(e) => {
            e.stopPropagation()
            void sendReadySmsForOrder(poId, orderNumber, customerName)
          }}
          title={
            !info.eligible
              ? info.eligibleReason || "هنوز همه‌ی قطعه‌ها از انبار نیمه‌ساخته رد نشده‌اند"
              : info.hasMobile
                ? "ارسال پیامک آماده تحویل به مشتری"
                : "شماره موبایل مشتری ثبت نشده؛ در «مدیریت مشتریان» وارد کنید"
          }
          className="rounded-lg bg-sky-600 hover:bg-sky-700 disabled:bg-gray-400 disabled:cursor-not-allowed px-2 py-1.5 text-[11px] font-bold text-white"
        >
          {busy ? "..." : "ارسال پیامک"}
        </button>
        {!info.hasMobile && (
          <span className="text-[10px] font-bold text-red-700">موبایل ثبت نشده</span>
        )}
        {info.hasMobile && !info.eligible && (
          <span className="text-[10px] font-bold text-amber-700" title={info.eligibleReason || ""}>
            هنوز آماده تحویل نیست
          </span>
        )}
      </div>
    )
  }

  const checkedRows = sortedRows.filter((r) => checkedIds.includes(r.id))
  const allChecked =
    sortedRows.length > 0 && sortedRows.every((r) => checkedIds.includes(r.id))
  const toggleChecked = (id: string) =>
    setCheckedIds((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))
  const toggleAllChecked = () =>
    setCheckedIds(allChecked ? [] : sortedRows.map((r) => r.id))

  /** گزارش هدر کارتابل: جمع‌ها بر اساس همان چیزی که با فیلترها نمایش داده می‌شود */
  const totals = useMemo(() => {
    let qty = 0
    let meterage = 0
    for (const r of filtered) {
      qty += r.quantityIn ?? r.productionItem.quantity ?? 0
      meterage += Number(r.productionItem.meterage) || 0
    }
    const measures = sumMeasures(
      filtered.map((r) =>
        r.productionItem.measures && r.productionItem.measures.length
          ? r.productionItem.measures
          : Number(r.productionItem.meterage) > 0
            ? [{ label: "متر مربع", qty: Number(r.productionItem.meterage) }]
            : []
      )
    )
    const totalItems = orderGroups.reduce((s, g) => s + g.totalItems, 0)
    return {
      orders: orderGroups.length,
      items: filtered.length,
      totalItems,
      qty,
      meterage,
      measures,
    }
  }, [filtered, orderGroups])

  const filterActive = productFilter.trim() !== "" || search.trim() !== ""

  const exportStationExcel = () => {
    if (!filtered.length) {
      alert("ردیفی برای خروجی نیست")
      return
    }
    // فرمت برون‌سپاری خط‌کشی‌شده: ردیف | کالا | ابعاد | مشتری | توضیحات (فقط آرم)
    const title = `لیست ${selectedStationName}`
    const header = ["ردیف", "کالا", "ابعاد", "مشتری", "توضیحات"]
    const data = filtered.map((row, idx) => {
      const it = row.productionItem
      const qty = row.quantityIn ?? it.quantity ?? 0
      const len = it.length ?? ""
      const wid = it.width ?? ""
      const dim =
        len !== "" && wid !== "" ? `${len}*${wid}=${qty}` : String(qty)
      const arm = extractArmNote(it.servicesText, it.notes)
      return [
        idx + 1,
        it.productName,
        dim,
        it.productionOrder.order?.customer?.name || "",
        arm,
      ]
    })
    const sumQty = filtered.reduce(
      (s, r) => s + (r.quantityIn ?? r.productionItem.quantity ?? 0),
      0
    )
    data.push(["", `جمع کل ${sumQty} عدد`, "", "", ""])
    const csv =
      "\uFEFF" +
      [[title, "", "", "", ""], header, ...data]
        .map((r) =>
          r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")
        )
        .join("\n")
    const a = document.createElement("a")
    a.href = URL.createObjectURL(
      new Blob([csv], { type: "text/csv;charset=utf-8;" })
    )
    a.download = `kartabl-${selectedStationName}-${Date.now()}.csv`
    a.click()
  }

  const formatFaDate = (dateStr?: string | null) => {
    if (!dateStr) return "—"
    try {
      return new Date(dateStr).toLocaleDateString("fa-IR")
    } catch {
      return "—"
    }
  }

  /** ساعت (مثلاً ۱۴:۳۵) از یک تاریخ ISO */
  const formatFaTime = (dateStr?: string | null) => {
    if (!dateStr) return ""
    try {
      const d = new Date(dateStr)
      if (isNaN(d.getTime())) return ""
      return d.toLocaleTimeString("fa-IR", {
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      })
    } catch {
      return ""
    }
  }

  const doScan = async (
    confirmed = false,
    quantityDone?: number | null,
    codeOverride?: string
  ) => {
    const code = cleanBarcode(codeOverride ?? inputRef.current?.value ?? barcode)
    if (!code) {
      setLastResult({ type: "err", text: "بارکد را وارد یا اسکن کنید" })
      return
    }
    if (!selectedStationId) {
      setLastResult({ type: "err", text: "ایستگاه را انتخاب کنید" })
      return
    }
    if (isReadyWhStation) {
      setLastResult({
        type: "err",
        text: "در کارتابل آماده تحویل اسکن/رد لازم نیست؛ از دکمهٔ «انتقال به بارگیری» استفاده کنید",
      })
      return
    }

    // اسکن جدید وسط پردازش قبلی: گم نمی‌شود، بعد از پایان قبلی اجرا می‌شود
    if (scanBusyRef.current) {
      if (!confirmed) pendingScanRef.current = code
      return
    }
    scanBusyRef.current = true

    setLastScanned(code)
    setBarcode(code)

    // اگر مودال تأیید تعداد باز شد و اسکن جدیدی در صف بود، بعد از پایان اجرا نشود
    let holdPending = false
    let timer: ReturnType<typeof setTimeout> | null = null

    try {
      setScanLoading(true)
      setLastResult(null)
      const body: Record<string, unknown> = {
        barcode: code,
        stationId: selectedStationId,
        operatorName: operatorName || undefined,
        confirmed,
      }
      if (quantityDone != null && quantityDone > 0) body.quantityDone = quantityDone

      // بدون محدودیت زمانی، اگر سرور جواب ندهد فرم برای همیشه «در حال ثبت» می‌ماند
      const controller = new AbortController()
      timer = setTimeout(() => controller.abort(), SCAN_TIMEOUT_MS)

      const res = await fetch("/api/production/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: controller.signal,
      })
      const data = await res.json()

      if (data.needsConfirmation) {
        holdPending = true
        setConfirmData(data)
        setPartialQty(String(data.quantity || ""))
        return
      }
      if (!res.ok) {
        setLastResult({ type: "err", text: data.error || "خطا در اسکن" })
        setBarcode("")
        if (inputRef.current) inputRef.current.value = ""
        return
      }
      // رد ناقص: برای باقی‌مانده‌ی همان قطعه دوباره تعداد پرسیده می‌شود
      if (Number(data.remaining) > 0) {
        holdPending = true
        setLastResult({ type: "ok", text: data.message || "رد شد" })
        setConfirmData({ ...data, quantity: Number(data.remaining) })
        setPartialQty(String(data.remaining))
        // بارکد از اینپوت پاک می‌شود تا اسکن دوباره، باقی‌مانده را بدون پاپ‌اپ رد نکند؛
        // خود مودال بارکد را در confirmData نگه می‌دارد
        setBarcode("")
        if (inputRef.current) inputRef.current.value = ""
        await fetchQueue(true)
        return
      }
      // رد انجام شد — پنجره‌ی اطلاع‌رسانی
      setDetailMode("done")
      setDetail(data)
      setLastResult({ type: "ok", text: data.message || "رد شد" })
      setBarcode("")
      if (inputRef.current) inputRef.current.value = ""
      setConfirmData(null)
      setPartialQty("")
      await fetchQueue(true)
    } catch (e: any) {
      console.error(e)
      setLastResult({
        type: "err",
        text:
          e?.name === "AbortError"
            ? "پاسخی از سرور نرسید؛ دوباره اسکن کنید"
            : "خطا در ارتباط با سرور",
      })
    } finally {
      if (timer) clearTimeout(timer)
      scanBusyRef.current = false
      setScanLoading(false)
      setTimeout(() => inputRef.current?.focus(), 50)

      const next = pendingScanRef.current
      pendingScanRef.current = null
      if (next && !holdPending && next !== code) {
        setTimeout(() => doScanRef.current?.(false, null, next), 80)
      }
    }
  }
  doScanRef.current = doScan

  const confirmAll = () => {
    if (!confirmData) return
    doScan(
      true,
      Number(confirmData.quantity) || undefined,
      String(confirmData.barcode || barcode || "")
    )
  }

  const confirmPartial = () => {
    if (!confirmData) return
    const max = Number(confirmData.quantity) || 0
    const n = parseInt(partialQty, 10)
    if (!n || n < 1 || n > max) {
      alert(`تعداد بین ۱ و ${max}`)
      return
    }
    doScan(true, n, String(confirmData.barcode || barcode || ""))
  }

  /**
   * «نمایش»: فقط جزئیات قلم را نشان می‌دهد و هیچ درخواستی به سرور نمی‌فرستد، پس هرگز چیزی رد نمی‌شود.
   * (نسخه‌ی قبلی action:"preview" می‌فرستاد که route اسکن آن را نمی‌شناسد و قطعه را واقعاً رد می‌کرد!)
   */
  const openPreviewFromRow = (row: QueueItem) => {
    const pi = row.productionItem
    setSelectedRowId(row.id)
    setDetailMode("preview")
    setDetail({
      barcode: pi.barcode || "",
      productName: pi.productName,
      orderNumber: pi.productionOrder.order?.orderNumber,
      customerName: pi.productionOrder.order?.customer?.name,
      stationName: selectedStationName,
      quantity: row.quantityIn ?? pi.quantity,
      length: pi.length,
      width: pi.width,
      meterage: pi.meterage,
      notes: pi.notes,
      servicesText: pi.servicesText,
      nextStation: nextStationOf(row)?.name || null,
      installationCode: pi.installationCode,
      mapImageUrl: pi.mapImageUrl,
      orderDate: pi.orderDate,
      deliveryDate: pi.deliveryDate,
      priority: pi.productionOrder.priority,
    })
  }

  /** رد واقعی از روی پنجره‌ی نمایش */
  const passFromPreview = async () => {
    if (!detail?.barcode) return
    const code = cleanBarcode(String(detail.barcode))
    setDetail(null)
    setDetailMode("done")
    await doScan(false, null, code)
  }

  /** دکمه‌ی «رد» روی قلم داخل سفارش = رد ایستگاه (مثل اسکن). دبل‌کلیک دیگر چیزی را رد نمی‌کند. */
  const completeByRow = (row: QueueItem) => {
    const code = cleanBarcode(row.productionItem.barcode || "")
    if (!code) {
      alert("این ردیف بارکد ندارد")
      return
    }
    setSelectedRowId(row.id)
    doScan(false, null, code)
  }

  /** رد گروهی: همه‌ی قلم‌های انتخاب‌شده (با کل تعداد باقی‌مانده‌شان) پشت‌سرهم رد می‌شوند */
  const passChecked = async () => {
    if (isReadyWhStation) return
    if (batchBusy || scanBusyRef.current) return
    const list = checkedRows.filter((r) => cleanBarcode(r.productionItem.barcode || ""))
    if (list.length === 0) {
      alert("قلم انتخاب‌شده‌ی دارای بارکد وجود ندارد")
      return
    }
    if (
      !confirm(
        `${list.length} قلم در ایستگاه «${selectedStationName}» رد شود؟`
      )
    )
      return

    scanBusyRef.current = true
    setBatchBusy(true)
    setScanLoading(true)
    setLastResult(null)
    let ok = 0
    const failed: string[] = []
    for (const row of list) {
      const code = cleanBarcode(row.productionItem.barcode || "")
      const qty = row.quantityIn ?? row.productionItem.quantity ?? 1
      try {
        const controller = new AbortController()
        const timer = setTimeout(() => controller.abort(), SCAN_TIMEOUT_MS)
        const res = await fetch("/api/production/scan", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            barcode: code,
            stationId: selectedStationId,
            operatorName: operatorName || undefined,
            confirmed: true,
            quantityDone: qty > 0 ? qty : undefined,
          }),
          signal: controller.signal,
        })
        clearTimeout(timer)
        const data = await res.json().catch(() => ({}))
        if (res.ok && !data.needsConfirmation) ok++
        else
          failed.push(
            `${row.productionItem.productName}: ${data.error || "خطا"}`
          )
      } catch {
        failed.push(`${row.productionItem.productName}: خطا در ارتباط`)
      }
    }
    scanBusyRef.current = false
    setBatchBusy(false)
    setScanLoading(false)
    setCheckedIds([])
    await fetchQueue(true)
    setLastResult(
      failed.length > 0
        ? {
            type: "err",
            text: `${ok} قلم رد شد؛ ${failed.length} قلم رد نشد — ${failed
              .slice(0, 3)
              .join(" | ")}`,
          }
        : { type: "ok", text: `${ok} قلم با هم رد شد` }
    )
    const next = pendingScanRef.current
    pendingScanRef.current = null
    if (next) setTimeout(() => doScanRef.current?.(false, null, next), 80)
    setTimeout(() => inputRef.current?.focus(), 50)
  }

  /** رد گروهی از صفحه‌ی اول: همه‌ی اقلام ردیف‌های سفارش انتخاب‌شده (با کل تعداد باقی‌مانده) رد می‌شوند */
  const passCheckedGroups = async () => {
    if (batchBusy || scanBusyRef.current) return
    if (checkedGroupRows.length === 0) {
      alert("ردیف انتخاب‌شده‌ی دارای بارکد وجود ندارد")
      return
    }
    const orderNumbers = Array.from(
      new Set(checkedGroups.map((g) => g.orderNumber))
    )
    if (
      !confirm(
        `${checkedGroupRows.length} قلم از ${orderNumbers.length} سفارش در ایستگاه «${selectedStationName}» رد شود؟`
      )
    )
      return

    scanBusyRef.current = true
    setBatchBusy(true)
    setScanLoading(true)
    setLastResult(null)
    let ok = 0
    const failed: string[] = []
    for (const row of checkedGroupRows) {
      const code = cleanBarcode(row.productionItem.barcode || "")
      const qty = row.quantityIn ?? row.productionItem.quantity ?? 1
      const label = `${row.productionItem.productionOrder.order?.orderNumber || ""} / ${row.productionItem.productName}`
      try {
        const controller = new AbortController()
        const timer = setTimeout(() => controller.abort(), SCAN_TIMEOUT_MS)
        const res = await fetch("/api/production/scan", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            barcode: code,
            stationId: selectedStationId,
            operatorName: operatorName || undefined,
            confirmed: true,
            quantityDone: qty > 0 ? qty : undefined,
          }),
          signal: controller.signal,
        })
        clearTimeout(timer)
        const data = await res.json().catch(() => ({}))
        if (res.ok && !data.needsConfirmation) ok++
        else failed.push(`${label}: ${data.error || "خطا"}`)
      } catch {
        failed.push(`${label}: خطا در ارتباط`)
      }
    }
    scanBusyRef.current = false
    setBatchBusy(false)
    setScanLoading(false)
    setCheckedGroupKeys([])
    await fetchQueue(true)
    setLastResult(
      failed.length > 0
        ? {
            type: "err",
            text: `${ok} قلم رد شد؛ ${failed.length} قلم رد نشد — ${failed
              .slice(0, 3)
              .join(" | ")}`,
          }
        : { type: "ok", text: `${ok} قلم از ${orderNumbers.length} سفارش با هم رد شد` }
    )
    setTimeout(() => inputRef.current?.focus(), 50)
  }

  // برگشت رد ایستگاه (هم از داخل سفارش و هم از تاریخچه)
  const undoStation = async (row: {
    productionItem: { barcode?: string | null; productName: string }
  }) => {
    if (!row.productionItem.barcode) {
      alert("این ردیف بارکد ندارد")
      return
    }
    if (
      !confirm(
        `آیا رد ایستگاه «${selectedStationName}» برای «${row.productionItem.productName}» برگردانده شود؟`
      )
    )
      return
    try {
      setScanLoading(true)
      const res = await fetch("/api/production/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "undo",
          barcode: row.productionItem.barcode,
          stationId: selectedStationId,
          operatorName: operatorName || undefined,
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        alert(data.error || "خطا در برگشت")
        return
      }
      setLastResult({ type: "ok", text: data.message || "برگشت انجام شد" })
      await fetchQueue(true)
      if (showHistory) await fetchHistory()
    } catch (e) {
      console.error(e)
      alert("خطا در ارتباط با سرور")
    } finally {
      setScanLoading(false)
    }
  }

  // برگشت گروهی انتخاب‌شده‌ها از تاریخچه‌ی ایستگاه
  const undoStationBulk = async (rows: HistoryRow[]) => {
    if (rows.length === 0) return
    if (
      !confirm(
        `${rows.length} قلم انتخاب‌شده از ایستگاه «${selectedStationName}» برگردانده شود؟`
      )
    )
      return
    try {
      setScanLoading(true)
      const res = await fetch("/api/production/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "undo-batch",
          stationId: selectedStationId,
          productionItemIds: rows.map((r) => r.productionItem.id),
          operatorName: operatorName || undefined,
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        alert(data.error || "خطا در برگشت")
        return
      }
      alert(data.message || "برگشت انجام شد")
      setLastResult({ type: "ok", text: data.message || "برگشت انجام شد" })
      setHistSelected([])
      await fetchQueue(true)
      await fetchHistory()
    } catch (e) {
      console.error(e)
      alert("خطا در ارتباط با سرور")
    } finally {
      setScanLoading(false)
    }
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault()
      doScan(false, null, (e.currentTarget.value || "").trim())
    }
  }

  /**
   * اسکنر وقتی فوکوس داخل فیلد فیلتر/جستجو باشد، بارکد را داخل همان فیلد تایپ می‌کند.
   * اگر آخرین کاراکترها با سرعتِ اسکنر (نه دست) وارد شده بودند، Enter به‌عنوان اسکن حساب می‌شود
   * و فیلد خالی می‌شود. تایپ دستیِ بارکد برای جستجو هیچ‌وقت چیزی را رد نمی‌کند.
   */
  const filterKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement>,
    clear: () => void
  ) => {
    if (e.key === "Enter") {
      const code = cleanBarcode(e.currentTarget.value)
      if (fastKeysRef.current.count >= 3 && code.length >= 4) {
        e.preventDefault()
        clear()
        doScan(false, null, code)
      }
      return
    }
    if (e.key.length !== 1) return
    const now = Date.now()
    const f = fastKeysRef.current
    f.count = now - f.last < 50 ? f.count + 1 : 0
    f.last = now
  }

  const printTotals = useMemo(() => {
    const list = currentSlip?.items || []
    return {
      qty: list.reduce((s, i) => s + (i.quantity || 0), 0),
      meterage: list.reduce((s, i) => s + (Number(i.meterage) || 0), 0),
    }
  }, [currentSlip])

  /** ردیف‌های یکسان برگه‌ی خروج (کالا + ابعاد + خدمات + توضیحات) در یک سطر با تعداد جمع‌شده */
  const printItems = useMemo(() => {
    const list = currentSlip?.items || []
    const map = new Map<string, ExitSlip["items"][number]>()
    for (const it of list) {
      const key = [
        it.orderNumber ?? "",
        it.productName ?? "",
        it.length ?? "",
        it.width ?? "",
        it.installationCode ?? "",
        it.servicesText ?? "",
        it.notes ?? "",
      ]
        .map((v) => String(v).trim())
        .join("||")
      const cur = map.get(key)
      if (cur) {
        cur.quantity = (cur.quantity || 0) + (it.quantity || 0)
        cur.meterage = (Number(cur.meterage) || 0) + (Number(it.meterage) || 0)
      } else {
        map.set(key, { ...it, meterage: it.meterage != null ? Number(it.meterage) : null })
      }
    }
    return Array.from(map.values())
  }, [currentSlip])

  const detailMapUrl: string | null = detail
    ? detail.mapImageUrl ||
      (Array.isArray(detail.mapImages) ? detail.mapImages[0] : null) ||
      null
    : null

  const closeDetail = () => {
    // در حالت نمایش فقط پنجره بسته می‌شود و چیزی رد نمی‌شود
    setDetail(null)
    setDetailMode("done")
    setBarcode("")
    if (inputRef.current) inputRef.current.value = ""
    setTimeout(() => inputRef.current?.focus(), 50)
  }

  // اندازه‌ی طول و عرض در برگه‌ی چاپی (اپراتور بر اساس همین‌ها بار را تحویل می‌دهد)
  const dimCls = paper === "A4" ? "text-base font-black" : "text-sm font-black"

  return (
    <div
      className={`${
        queueMode ? "app-h overflow-hidden" : "min-h-screen"
      } bg-cover bg-center bg-fixed p-4 print:bg-white print:p-0`}
      style={{
        backgroundImage:
          "linear-gradient(180deg, rgba(5,13,21,0.9) 0%, rgba(7,18,32,0.82) 45%, rgba(3,7,12,0.94) 100%), url('/background.png')",
        fontFamily: "Vazirmatn, Tahoma, Arial, sans-serif",
      }}
      dir="rtl"
    >
      <div
        className={`relative z-10 max-w-[1600px] mx-auto print:hidden ${
          queueMode ? "h-full flex flex-col" : ""
        }`}
      >
        {/* هدر کارتابل ایستگاه: عنوان + گزارش (جمع تعداد و متراژ) + خروجی اکسل */}
        <div className="mb-1.5 shrink-0 rounded-2xl bg-white/95 shadow-md px-3 py-2 border border-teal-300">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
            <div className="leading-tight">
              <h1 className="text-lg font-bold text-blue-950">
                {selectedStationId
                  ? `کارتابل ${selectedStationName}`
                  : "انتخاب ایستگاه"}
              </h1>
              <p className="text-[11px] text-blue-700">
                {todayFa}
                {stationLocked
                  ? stationLockSource === "link"
                    ? " — ایستگاه قفل (طبق لینک همین تب)"
                    : " — ایستگاه قفل (بر اساس ورود شما)"
                  : ""}
              </p>
            </div>

            {mainTab === "queue" && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="rounded-lg bg-teal-50 border border-teal-200 px-2.5 py-1 text-sm text-blue-800">
                  سفارش <b className="text-teal-700">{totals.orders}</b>
                </span>
                <span className="rounded-lg bg-teal-50 border border-teal-200 px-2.5 py-1 text-sm text-blue-800">
                  قلم (باقی‌مانده){" "}
                  <b className="text-teal-700">{totals.items}</b>
                  {totals.totalItems > totals.items && (
                    <span className="mr-1 text-xs font-semibold text-blue-700">
                      از {totals.totalItems}
                    </span>
                  )}
                </span>
                <span className="rounded-lg bg-teal-50 border border-teal-200 px-2.5 py-1 text-sm text-blue-800">
                  جمع تعداد <b className="text-teal-700">{totals.qty}</b>
                </span>
                <span className="rounded-lg bg-teal-50 border border-teal-200 px-2.5 py-1 text-sm text-blue-800">
                  جمع مقدار کار{" "}
                  <b className="text-teal-700">
                    {fmtMeasures(totals.measures, totals.meterage)}
                  </b>
                </span>
              </div>
            )}

            <div className="mr-auto flex flex-wrap items-center gap-1.5">
              {mainTab === "queue" && (
                <>
                  <button
                    type="button"
                    onClick={openHistory}
                    className="rounded-lg border border-amber-500 bg-amber-50 px-3 py-1.5 text-sm font-bold text-amber-900 hover:bg-amber-100"
                    title="همه‌ی قطعات رد شده‌ی این ایستگاه + برگشت"
                  >
                    تاریخچه رد شده‌ها
                  </button>
                  <button
                    type="button"
                    onClick={exportStationExcel}
                    className="rounded-lg border border-teal-600 bg-white px-3 py-1.5 text-sm font-bold text-teal-800 hover:bg-teal-50"
                  >
                    خروجی اکسل
                  </button>
                  <button
                    type="button"
                    onClick={() => fetchQueue()}
                    className="rounded-lg bg-teal-500 hover:bg-teal-600 px-3 py-1.5 text-sm font-bold text-white"
                  >
                    بروزرسانی
                  </button>
                </>
              )}
              {isLoadingStation && (
                <button
                  type="button"
                  onClick={openHistory}
                  className="rounded-lg border border-amber-500 bg-amber-50 px-3 py-1.5 text-sm font-bold text-amber-900 hover:bg-amber-100"
                  title="بارگیری‌های رد شده + برگشت به انبار آماده تحویل"
                >
                  تاریخچه بارگیری‌ها
                </button>
              )}
              <Link
                href="/production/cutting"
                className="rounded-lg border border-teal-500/40 bg-white px-3 py-1.5 text-sm shadow-sm font-bold text-blue-900"
              >
                برنامه‌ریزی برش
              </Link>
              <Link
                href="/production/queue"
                className="rounded-lg border border-teal-500/40 bg-white px-3 py-1.5 text-sm shadow-sm font-bold text-blue-900"
              >
                روند کاری
              </Link>
              <Link
                href="/production/station-queue"
                title="یک مرحله بازگشت؛ در صورت نبودن مرحله، انتخاب ایستگاه"
                onClick={(e) => {
                  // این دکمه هیچ‌وقت از کارتابل خارج نمی‌شود
                  e.preventDefault()
                  // اگر سفارش/پنجره‌ای باز است، فقط یک مرحله برمی‌گردد
                  if (layerCountRef.current > 0) {
                    closeTopRef.current()
                    return
                  }
                  // در کارتابل بارگیری داخل خود کارتابل بماند (مشتری/سابقه انتخاب‌شده بسته شود)
                  if (isLoadingStation) {
                    if (exitFilter === "pending" && lockedCustomer) {
                      void unlockCustomer()
                      return
                    }
                    if (exitFilter === "done" && doneCustomer) {
                      setDoneCustomer(null)
                      return
                    }
                  }
                  // مرحله‌ای نمانده: به انتخاب ایستگاه برگرد (بدون خروج از صفحه)
                  setStationLocked(false)
                  setStationLockSource(null)
                  setLockedCustomer(null)
                  setDoneCustomer(null)
                  setSelectedStationId("")
                  setMainTab("queue")
                  try {
                    const url = new URL(window.location.href)
                    url.searchParams.delete("station")
                    const qs = url.searchParams.toString()
                    window.history.replaceState(
                      null,
                      "",
                      `${url.pathname}${qs ? `?${qs}` : ""}${url.hash}`
                    )
                  } catch {}
                }}
                className="rounded-lg border border-teal-500/40 bg-white px-3 py-1.5 text-sm shadow-sm font-bold text-blue-900"
              >
                {layerOpen ? "بازگشت (یک مرحله)" : "بازگشت"}
              </Link>
            </div>
          </div>
          {mainTab === "queue" && filterActive && summary && (
            <p className="mt-1 text-xs text-blue-700">
              فیلتر فعال است — کل صف این ایستگاه (بدون فیلتر): {summary.count} قطعه |{" "}
              {summary.totalQuantity} عدد | {Number(summary.totalMeterage).toFixed(3)} متر
            </p>
          )}
        </div>

        {mainTab === "queue" && (
          <>
            <div className="mb-1.5 shrink-0 rounded-2xl bg-white/95 shadow-md px-3 py-2 border border-teal-300">
              <div className="grid grid-cols-1 md:grid-cols-12 gap-2 items-end">
                <div className="md:col-span-3">
                  <label className="mb-0.5 block text-xs font-bold text-blue-900">
                    ایستگاه
                  </label>
                  {stationLocked ? (
                    <div className="w-full rounded-xl border border-teal-500/40 bg-teal-50 px-3 py-1.5 text-sm font-bold text-teal-900">
                      {selectedStationName}
                    </div>
                  ) : (
                    <select
                      value={selectedStationId}
                      onChange={(e) => {
                        setSelectedStationId(e.target.value)
                        setDetail(null)
                        setMainTab("queue")
                      }}
                      className="w-full rounded-xl border border-teal-500/30 bg-white px-3 py-1.5 text-sm font-semibold"
                    >
                      <option value="">— انتخاب ایستگاه —</option>
                      {stations.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
                {isReadyWhStation ? (
                  <div className="md:col-span-9">
                    <div className="rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm font-bold leading-relaxed text-emerald-900">
                      وضعیت هر قطعه خودکار از روی ایستگاه‌ها خوانده می‌شود.
                      داخل سفارش میتوانید قطعات موردنظر را تیک زده و با «انتقال
                      انتخابشده» بفرستید، یا با «انتقال همه» یکجا انتقال دهید؛ مرحلهٔ «رد» در این کارتابل حذف شده است.
                    </div>
                  </div>
                ) : (
                  <>
                <div className="md:col-span-5">
                  <label className="mb-0.5 block text-xs font-bold text-blue-900">
                    اسکن بارکد
                  </label>
                  {/* readOnly به‌جای disabled: با disabled شدن فیلد، فوکوس از دست می‌رفت و کاراکترهای اسکنر گم می‌شد */}
                  <input
                    ref={inputRef}
                    type="text"
                    value={barcode}
                    onChange={(e) => setBarcode(e.target.value)}
                    onKeyDown={onKeyDown}
                    className="w-full rounded-xl border-2 border-teal-500 bg-white px-3 py-1.5 text-base font-bold"
                    autoComplete="off"
                    readOnly={scanLoading}
                  />
                  {lastScanned && (
                    <p className="mt-0.5 text-[11px] leading-tight text-blue-700">
                      آخرین بارکد دریافتی:{" "}
                      <span className="font-mono font-bold" dir="ltr">
                        {lastScanned}
                      </span>
                    </p>
                  )}
                </div>
                <div className="md:col-span-2">
                  <label className="mb-0.5 block text-xs font-bold text-blue-900">
                    اپراتور
                  </label>
                  <input
                    value={operatorName}
                    onChange={(e) => setOperatorName(e.target.value)}
                    className="w-full rounded-xl border border-teal-500/30 bg-white px-3 py-1.5 text-sm font-semibold"
                  />
                </div>
                <div className="md:col-span-2">
                  <button
                    onClick={() =>
                      doScan(false, null, inputRef.current?.value || barcode)
                    }
                    disabled={scanLoading}
                    className="w-full rounded-xl bg-green-600 text-white px-4 py-1.5 font-bold text-base disabled:opacity-50"
                  >
                    {scanLoading ? "..." : "ثبت"}
                  </button>
                </div>
                  </>
                )}
              </div>
              {!isReadyWhStation && lastResult?.type === "err" && (
                <div className="mt-1.5 rounded-xl bg-red-100 border border-red-300 px-3 py-1.5 font-bold text-red-800 text-sm">
                  {lastResult.text}
                </div>
              )}
              {!isReadyWhStation && lastResult?.type === "ok" && (
                <div className="mt-1.5 rounded-xl bg-green-100 border border-green-300 px-3 py-1.5 font-bold text-green-800 text-sm">
                  {lastResult.text}
                </div>
              )}
            </div>

            <div className="mb-1.5 shrink-0 rounded-2xl bg-white/95 shadow-md px-3 py-1.5 border border-teal-300">
              <div className="grid grid-cols-1 md:grid-cols-12 gap-2 items-end">
                <div className="md:col-span-4">
                  <input
                    list="pl"
                    value={productFilter}
                    onChange={(e) => {
                      if (!filtersFrozen) setProductFilter(e.target.value)
                    }}
                    onKeyDown={(e) => filterKeyDown(e, () => setProductFilter(""))}
                    disabled={filtersFrozen}
                    placeholder="فیلتر کالا"
                    className="w-full rounded-xl border px-3 py-1.5 text-sm font-semibold disabled:bg-amber-50"
                  />
                  <datalist id="pl">
                    {productNames.map((n) => (
                      <option key={n} value={n} />
                    ))}
                  </datalist>
                </div>
                <div className="md:col-span-4">
                  <input
                    value={search}
                    onChange={(e) => {
                      if (!filtersFrozen) setSearch(e.target.value)
                    }}
                    onKeyDown={(e) => filterKeyDown(e, () => setSearch(""))}
                    disabled={filtersFrozen}
                    placeholder="مشتری / سفارش / بارکد"
                    className="w-full rounded-xl border px-3 py-1.5 text-sm font-semibold disabled:bg-amber-50"
                  />
                </div>
                <div className="md:col-span-2">
                  <button
                    type="button"
                    onClick={() => setFiltersFrozen((v) => !v)}
                    className={`w-full rounded-xl px-3 py-1.5 text-sm font-bold border ${
                      filtersFrozen
                        ? "bg-amber-500 text-white border-amber-600"
                        : "bg-white text-blue-900 border-teal-300"
                    }`}
                  >
                    {filtersFrozen ? "فیلتر قفل" : "قفل فیلتر"}
                  </button>
                </div>
                <div className="md:col-span-2 text-center font-bold py-1 text-sm">
                  {orderGroups.length} ردیف کالا / {filtered.length} قلم
                </div>
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-hidden rounded-2xl bg-white shadow-md p-2 border border-teal-300">
              {loading ? (
                <p className="text-center py-16 font-bold">بارگذاری...</p>
              ) : openOrderKey ? (
                /* ---------- داخل سفارش: لیست اقلام ---------- */
                openGroup ? (
                  <div className="h-full flex flex-col">
                    <div className="mb-1 shrink-0 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-teal-200 bg-teal-50 px-3 py-1.5">
                      <div className="flex flex-wrap items-center gap-3">
                        <button
                          type="button"
                          onClick={() => setOpenOrderKey(null)}
                          className="rounded-lg border border-teal-500 bg-white px-3 py-1 text-sm font-bold text-teal-800 hover:bg-teal-100"
                        >
                          → بازگشت به لیست
                        </button>
                        {isReadyWhStation && (
                          <>
                            <button
                              type="button"
                              disabled={selectedReadyRows.length === 0 || transferBusy}
                              onClick={() => void transferSelectedReady()}
                              className="rounded-lg bg-emerald-600 px-3 py-1 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                              title="فقط قطعات آمادهای که تیک خوردهاند به بارگیری منتقل شوند"
                            >
                              انتقال انتخاب‌شده ({selectedReadyRows.length})
                            </button>
                            <button
                              type="button"
                              disabled={
                                openOrderReadyRows.length === 0 || transferBusy
                              }
                              onClick={() => void transferOpenOrder()}
                              className="rounded-lg border border-blue-600 bg-white px-3 py-1 text-sm font-bold text-blue-700 hover:bg-blue-50 disabled:opacity-50"
                              title="همه‌ی قطعات آماده‌ی این سفارش یکجا به بارگیری منتقل شوند"
                            >
                              انتقال همه ({openOrderReadyRows.length})
                            </button>
                          </>
                        )}
                        <span className="text-base font-black text-blue-950">
                          سفارش {openGroup.orderNumber} — {openGroup.productSummary}
                        </span>
                        <span className="font-bold text-blue-900">
                          {openGroup.customerName}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-4 text-sm font-bold text-blue-900">
                        <span>اولویت: {openGroup.priority}</span>
                        <span>تاریخ سفارش: {formatFaDate(openGroup.orderDate)}</span>
                        <span>تاریخ تحویل: {formatFaDate(openGroup.deliveryDate)}</span>
                        <span>
                          {openGroup.itemCount} قلم باقی‌مانده
                          {openGroup.totalItems > openGroup.itemCount
                            ? ` از ${openGroup.totalItems}`
                            : ""}{" "}
                          | {openGroup.totalQty} عدد |{" "}
                          {fmtMeasures(openGroup.measures)}
                        </span>
                      </div>
                    </div>
                    <div className="mb-1 shrink-0 flex flex-wrap items-center gap-2">
                      {isReadyWhStation ? (
                        <p className="text-xs font-bold leading-relaxed text-emerald-800">
                          وضعیت هر قطعه زیر به‌صورت خودکار از ایستگاه‌ها محاسبه
                          می‌شود؛ قطعات آماده را تیک زده و «انتقال انتخاب‌شده» بزنید، یا
                          با «انتقال همه» یکجا بفرستید. دکمهٔ «انتقال» روی هر ردیف
                          هم فقط همان قطعه را می‌فرستد. قطعات ناآماده انتخاب نمی‌شوند.
                        </p>
                      ) : (
                        <>
                      <p className="text-[11px] leading-tight text-blue-700">
                        دکمه‌ی «رد» یا اسکن بارکد = رد ایستگاه | تیک چند قلم + «رد گروهی» = رد
                        همه‌ی انتخاب‌شده‌ها با هم | «نمایش» = جزئیات و نقشه بدون رد | «روند» = مسیر
                        ایستگاه‌های قطعه | Esc = یک مرحله بازگشت
                      </p>
                      <button
                        type="button"
                        disabled={scanLoading || batchBusy || sortedRows.length === 0}
                        onClick={toggleAllChecked}
                        className="rounded-lg border border-teal-500 bg-white px-3 py-1.5 text-xs font-bold text-teal-800 hover:bg-teal-50 disabled:opacity-50"
                      >
                        {allChecked ? "لغو انتخاب همه" : "انتخاب همه"}
                      </button>
                      <button
                        type="button"
                        disabled={scanLoading || batchBusy || checkedRows.length === 0}
                        onClick={passChecked}
                        className="rounded-lg bg-green-600 px-4 py-1.5 text-sm font-bold text-white hover:bg-green-700 disabled:opacity-50"
                      >
                        {batchBusy
                          ? "در حال رد..."
                          : `رد گروهی (${checkedRows.length} قلم)`}
                      </button>
                        </>
                      )}
                    </div>
                    <div className="flex-1 min-h-0 overflow-auto">
                    <table className="w-full border-collapse border border-gray-400 text-sm">
                      <thead>
                        <tr className="border border-gray-400 bg-teal-100">
                          <th className={thS}>
                            <input
                              type="checkbox"
                              checked={isReadyWhStation ? allReadySelected : allChecked}
                              onChange={
                                isReadyWhStation ? toggleAllReady : toggleAllChecked
                              }
                              disabled={
                                isReadyWhStation
                                  ? transferBusy || openOrderReadyRows.length === 0
                                  : scanLoading || batchBusy
                              }
                              className="h-4 w-4 cursor-pointer"
                              title={
                                isReadyWhStation
                                  ? "انتخاب / لغو انتخاب قطعات آماده"
                                  : "انتخاب همه"
                              }
                            />
                          </th>
                          <th className={thS}>ردیف</th>
                          {sortTh("کالا", "productName", itemSort, setItemSort)}
                          {sortTh("بارکد", "barcode", itemSort, setItemSort)}
                          {sortTh("طول", "length", itemSort, setItemSort)}
                          {sortTh("عرض", "width", itemSort, setItemSort)}
                          {sortTh("تعداد (باقی)", "quantity", itemSort, setItemSort)}
                          {sortTh("رد شده", "quantityOut", itemSort, setItemSort)}
                          {sortTh("مقدار کار", "meterage", itemSort, setItemSort)}
                          {sortTh("خدمات", "services", itemSort, setItemSort)}
                          {sortTh("توضیحات", "notes", itemSort, setItemSort)}
                          {sortTh("وضعیت", "status", itemSort, setItemSort)}
                          {isReadyWhStation && (
                            <th className={thS}>پیامک آماده تحویل</th>
                          )}
                          <th className={thS}>عملیات</th>
                        </tr>
                      </thead>
                      <tbody>
                        {sortedRows.map((row, index) => (
                          <tr
                            key={row.id}
                            className={`cursor-pointer border border-gray-400 ${
                              selectedRowId === row.id
                                ? "bg-yellow-100"
                                : (isReadyWhStation
                                    ? selectedReadyIds.includes(row.productionItem.id)
                                    : checkedIds.includes(row.id))
                                  ? "bg-teal-50"
                                  : "bg-white hover:bg-orange-50"
                            }`}
                            onClick={() => setSelectedRowId(row.id)}
                          >
                            <td
                              className="border border-gray-400 px-2 py-1 text-center"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <input
                                type="checkbox"
                                checked={
                                  isReadyWhStation
                                    ? selectedReadyIds.includes(row.productionItem.id)
                                    : checkedIds.includes(row.id)
                                }
                                onChange={() =>
                                  isReadyWhStation
                                    ? toggleReadyRow(row.productionItem.id)
                                    : toggleChecked(row.id)
                                }
                                disabled={
                                  isReadyWhStation
                                    ? transferBusy ||
                                      readinessOf(routeStepsOf(row)).tone !== "ready"
                                    : scanLoading || batchBusy
                                }
                                className="h-4 w-4 cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
                                title={
                                  isReadyWhStation
                                    ? readinessOf(routeStepsOf(row)).tone === "ready"
                                      ? "انتقال این قطعه به بارگیری"
                                      : "این قطعه آمادهی انتقال نیست"
                                    : "انتخاب ردیف"
                                }
                              />
                            </td>
                            <td className="border border-gray-400 px-2 py-1 text-center font-bold">
                              {index + 1}
                            </td>
                            <td className="border border-gray-400 px-2 py-1 font-bold">
                              {row.productionItem.productName}
                            </td>
                            <td className="border border-gray-400 px-2 py-1 text-center font-mono font-bold">
                              {row.productionItem.barcode || "—"}
                            </td>
                            <td className="border border-gray-400 px-2 py-1 text-center font-black">
                              {row.productionItem.length ?? "—"}
                            </td>
                            <td className="border border-gray-400 px-2 py-1 text-center font-black">
                              {row.productionItem.width ?? "—"}
                            </td>
                            <td className="border border-gray-400 px-2 py-1 text-center font-black">
                              {row.quantityIn ?? row.productionItem.quantity}
                            </td>
                            <td className="border border-gray-400 px-2 py-1 text-center">
                              {row.quantityOut ?? 0}
                            </td>
                            <td className="border border-gray-400 px-2 py-1 text-center">
                              <MeasureLines
                                services={row.productionItem.serviceMeasures}
                                measures={row.productionItem.measures}
                                fallback={row.productionItem.meterage}
                              />
                            </td>
                            <td className="border border-gray-400 px-2 py-1 font-bold">
                              {stationServiceLines(row.productionItem).length > 0
                                ? stationServiceLines(row.productionItem).map(
                                    (sv, i) => <div key={i}>{sv}</div>
                                  )
                                : "—"}
                              {(() => {
                                const nxt = nextStationOf(row)
                                const others = otherServicesOf(row.productionItem)
                                if (!nxt && others.length === 0) return null
                                return (
                                  <div className="mt-1 border-t border-dashed border-gray-300 pt-1 text-xs">
                                    {nxt && (
                                      <div className="font-black text-purple-700">
                                        ← ایستگاه بعدی: {nxt.name}
                                      </div>
                                    )}
                                    {others.length > 0 && (
                                      <div className="font-semibold text-amber-800">
                                        سایر خدمات: {others.join("، ")}
                                      </div>
                                    )}
                                  </div>
                                )
                              })()}
                            </td>
                            <td className="border border-gray-400 px-2 py-1 text-xs">
                              {row.productionItem.notes || "—"}
                            </td>
                            <td className="border border-gray-400 px-2 py-1 text-center">
                              {isReadyWhStation ? (
                                (() => {
                                  const ready = readinessOf(routeStepsOf(row))
                                  const cls =
                                    ready.tone === "ready"
                                      ? "bg-emerald-100 text-emerald-800"
                                      : ready.tone === "loading"
                                        ? "bg-teal-100 text-teal-800"
                                        : "bg-amber-100 text-amber-800"
                                  return (
                                    <span
                                      className={`whitespace-nowrap rounded-full px-3 py-1 text-xs font-bold ${cls}`}
                                    >
                                      {ready.text}
                                    </span>
                                  )
                                })()
                              ) : (
                                <span className="whitespace-nowrap rounded-full bg-yellow-100 px-3 py-1 text-xs font-bold">
                                  {statusLabel(row)}
                                </span>
                              )}
                            </td>
                            {isReadyWhStation && (
                              <td
                                className="border border-gray-400 px-2 py-1 text-center"
                                onClick={(e) => e.stopPropagation()}
                              >
                                {renderReadySmsCell(
                                  row.productionItem.productionOrder.id,
                                  row.productionItem.productionOrder.order?.orderNumber ||
                                    "",
                                  row.productionItem.productionOrder.order?.customer
                                    ?.name || ""
                                )}
                              </td>
                            )}
                            <td className="border border-gray-400 px-2 py-1 text-center">
                              <div className="flex flex-wrap justify-center gap-1">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    setRouteItem(row)
                                    void loadOrderRoutes(
                                      row.productionItem.productionOrder.id,
                                      true
                                    )
                                  }}
                                  className="rounded-lg bg-purple-600 px-2 py-1 text-xs font-bold text-white hover:bg-purple-700"
                                  title="دیدن مسیر این قطعه در ایستگاه‌ها"
                                >
                                  روند
                                </button>
                                <button
                                  type="button"
                                  disabled={scanLoading}
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    openPreviewFromRow(row)
                                  }}
                                  className="rounded-lg bg-blue-600 px-2 py-1 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-50"
                                >
                                  نمایش
                                </button>
                                {isReadyWhStation &&
                                  readinessOf(routeStepsOf(row)).tone === "ready" && (
                                    <button
                                      type="button"
                                      disabled={transferBusy}
                                      onClick={(e) => {
                                        e.stopPropagation()
                                        void transferReadyRow(row)
                                      }}
                                      className="rounded-lg bg-emerald-600 px-2 py-1 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                                      title="فقط همین قطعه به بارگیری منتقل شود"
                                    >
                                      انتقال
                                    </button>
                                  )}
                                {!isReadyWhStation && (
                                  <button
                                    type="button"
                                    disabled={scanLoading}
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      completeByRow(row)
                                    }}
                                    className="rounded-lg bg-green-600 px-2 py-1 text-xs font-bold text-white hover:bg-green-700 disabled:opacity-50"
                                  >
                                    رد
                                  </button>
                                )}
                                {!isReadyWhStation &&
                                  row.canUndo &&
                                  (row.quantityOut || 0) > 0 && (
                                  <button
                                    type="button"
                                    disabled={scanLoading}
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      undoStation(row)
                                    }}
                                    className="rounded-lg bg-amber-500 px-2 py-1 text-xs font-bold text-white hover:bg-amber-600 disabled:opacity-50"
                                  >
                                    برگشت
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    </div>
                    {isReadyWhStation && (
                      <div className="mt-1 shrink-0 rounded-xl border border-gray-300 bg-gray-50 px-2 py-1">
                        <p className="mb-1 text-xs font-black text-gray-700">
                          قطعات دیگر این سفارش (هنوز وارد صف آماده تحویل نشده‌اند
                          یا قبلاً عبور کرده‌اند)
                        </p>
                        {!orderItemsCache[openProdOrderId] ? (
                          <p className="text-xs font-bold text-gray-500">
                            در حال بارگذاری...
                          </p>
                        ) : pendingOrderItems.length === 0 ? (
                          <p className="text-xs font-bold text-gray-500">
                            همهٔ قطعات این سفارش در لیست بالا هستند.
                          </p>
                        ) : (
                          <div className="max-h-40 overflow-auto">
                            <table className="w-full border-collapse border border-gray-300 text-xs">
                              <thead>
                                <tr className="bg-gray-200 text-gray-700">
                                  <th className="border border-gray-300 px-2 py-0.5">کالا</th>
                                  <th className="border border-gray-300 px-2 py-0.5">بارکد</th>
                                  <th className="border border-gray-300 px-2 py-0.5">طول</th>
                                  <th className="border border-gray-300 px-2 py-0.5">عرض</th>
                                  <th className="border border-gray-300 px-2 py-0.5">تعداد</th>
                                  <th className="border border-gray-300 px-2 py-0.5">وضعیت</th>
                                  <th className="border border-gray-300 px-2 py-0.5">عملیات</th>
                                </tr>
                              </thead>
                              <tbody>
                                {pendingOrderItems.map((it) => {
                                  const ready = readinessOf(it.stations)
                                  const cls =
                                    ready.tone === "ready"
                                      ? "bg-emerald-100 text-emerald-800"
                                      : ready.tone === "loading"
                                        ? "bg-teal-100 text-teal-800"
                                        : "bg-amber-100 text-amber-800"
                                  return (
                                    <tr key={it.id} className="bg-white">
                                      <td className="border border-gray-300 px-2 py-0.5 font-bold">
                                        {it.productName}
                                      </td>
                                      <td className="border border-gray-300 px-2 py-0.5 text-center font-mono">
                                        {it.barcode || "—"}
                                      </td>
                                      <td className="border border-gray-300 px-2 py-0.5 text-center">
                                        {it.length ?? "—"}
                                      </td>
                                      <td className="border border-gray-300 px-2 py-0.5 text-center">
                                        {it.width ?? "—"}
                                      </td>
                                      <td className="border border-gray-300 px-2 py-0.5 text-center">
                                        {it.quantity}
                                      </td>
                                      <td className="border border-gray-300 px-2 py-0.5 text-center">
                                        <span
                                          className={`whitespace-nowrap rounded-full px-2 py-0.5 font-bold ${cls}`}
                                        >
                                          {ready.text}
                                        </span>
                                      </td>
                                      <td className="border border-gray-300 px-2 py-0.5 text-center">
                                        {ready.tone === "ready" ? (
                                          <button
                                            type="button"
                                            disabled={transferBusy}
                                            onClick={() =>
                                              void transferPendingItem(it.id)
                                            }
                                            className="rounded-lg bg-blue-600 px-2 py-0.5 font-bold text-white hover:bg-blue-700 disabled:opacity-50"
                                          >
                                            انتقال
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
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="py-12 text-center">
                    <p className="mb-4 text-lg font-bold text-teal-800">
                      {isReadyWhStation
                        ? `همه‌ی قطعات قابل نمایش سفارش ${openOrderKey.split("||")[0]} از انبار آماده تحویل عبور کرده‌اند (به بارگیری منتقل شده‌اند یا خارج شده‌اند)`
                        : `همه‌ی اقلام این کالا از سفارش ${openOrderKey.split("||")[0]} در این ایستگاه رد شد (یا با فیلتر فعلی نمایش داده نمی‌شود)`}
                    </p>
                    <button
                      type="button"
                      onClick={() => setOpenOrderKey(null)}
                      className="rounded-xl bg-teal-600 px-6 py-2.5 font-bold text-white hover:bg-teal-700"
                    >
                      → بازگشت به لیست سفارش‌ها
                    </button>
                  </div>
                )
              ) : orderGroups.length === 0 ? (
                <p className="text-center py-16 font-bold">صف خالی است</p>
              ) : (
                /* ---------- لیست سفارش‌ها (هر سفارش یک ردیف) ---------- */
                <div className="h-full flex flex-col">
                  <div className="mb-1 shrink-0 flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[11px] leading-tight text-blue-700">
                      {isReadyWhStation
                        ? "روی هر سفارش کلیک کنید تا وضعیت خودکار هر قطعه را ببینید؛ قطعات آماده داخل صفحه‌ی سفارش یکجا به بارگیری منتقل می‌شوند."
                        : "کلیک روی هر سفارش = ورود به اقلام همان سفارش، سپس دکمه‌ی «رد» روی قلم یا اسکن بارکد برای رد | تیک یک یا چند ردیف + «رد گروهی» = رد همه‌ی اقلام آن‌ها با هم"}
                    </p>
                    {!isReadyWhStation && (
                      <button
                        type="button"
                        disabled={scanLoading || batchBusy || checkedGroupRows.length === 0}
                        onClick={passCheckedGroups}
                        className="rounded-lg bg-green-600 px-4 py-1.5 text-sm font-bold text-white hover:bg-green-700 disabled:opacity-50"
                      >
                        {batchBusy
                          ? "در حال رد..."
                          : `رد گروهی (${checkedGroupRows.length} قلم)`}
                      </button>
                    )}
                  </div>
                  <div className="flex-1 min-h-0 overflow-auto">
                  <table className="w-full border-collapse border border-gray-400 text-sm">
                    <thead>
                      <tr className="border border-gray-400 bg-teal-100">
                        {!isReadyWhStation && (
                          <th className={thS}>
                            <input
                              type="checkbox"
                              title="انتخاب همه"
                              checked={allGroupsChecked}
                              onChange={(e) =>
                                setCheckedGroupKeys(
                                  e.target.checked
                                    ? sortedGroups.map((g) => g.key)
                                    : []
                                )
                              }
                            />
                          </th>
                        )}
                        <th className={thS}>ردیف</th>
                        {sortTh("شماره سفارش", "orderNumber", orderSort, setOrderSort)}
                        {sortTh("نام مشتری", "customerName", orderSort, setOrderSort)}
                        {sortTh("نام کالا", "productSummary", orderSort, setOrderSort)}
                        {sortTh("اولویت", "priority", orderSort, setOrderSort)}
                        {sortTh("تعداد قلم", "itemCount", orderSort, setOrderSort)}
                        {sortTh("جمع تعداد", "totalQty", orderSort, setOrderSort)}
                        {sortTh("جمع مقدار کار", "totalMeterage", orderSort, setOrderSort)}
                        {sortTh("تاریخ سفارش", "orderDate", orderSort, setOrderSort)}
                        {sortTh("تاریخ تحویل", "deliveryDate", orderSort, setOrderSort)}
                        {sortTh("خدمات", "services", orderSort, setOrderSort)}
                        {isReadyWhStation && (
                          <th className={thS}>پیامک آماده تحویل</th>
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {sortedGroups.map((g, i) => (
                        <tr
                          key={g.key}
                          className="cursor-pointer border border-gray-400 bg-white hover:bg-yellow-100"
                          title="کلیک = ورود به سفارش"
                          onClick={() => {
                            setOpenOrderKey(g.key)
                            setSelectedRowId(null)
                          }}
                        >
                          {!isReadyWhStation && (
                            <td className="border border-gray-400 px-2 py-1 text-center">
                              <input
                                type="checkbox"
                                checked={checkedGroupKeys.includes(g.key)}
                                onClick={(e) => e.stopPropagation()}
                                onChange={(e) =>
                                  setCheckedGroupKeys((prev) =>
                                    e.target.checked
                                      ? [...prev, g.key]
                                      : prev.filter((k) => k !== g.key)
                                  )
                                }
                              />
                            </td>
                          )}
                          <td className="border border-gray-400 px-2 py-1 text-center font-bold">
                            {i + 1}
                          </td>
                          <td className="border border-gray-400 px-2 py-1 text-center font-black text-teal-800">
                            {g.orderNumber}
                          </td>
                          <td className="border border-gray-400 px-2 py-1 font-bold">
                            {g.customerName}
                          </td>
                          <td className="border border-gray-400 px-2 py-1 font-bold">
                            {g.productSummary}
                          </td>
                          <td
                            className={`border border-gray-400 px-2 py-1 text-center ${
                              g.priority !== "عادی" ? "font-black text-red-700" : ""
                            }`}
                          >
                            {g.priority}
                          </td>
                          <td className="border border-gray-400 px-2 py-1 text-center font-bold">
                            {g.itemCount}
                            {g.totalItems > g.itemCount && (
                              <span className="mr-1 text-xs font-semibold text-blue-700">
                                از {g.totalItems}
                              </span>
                            )}
                          </td>
                          <td className="border border-gray-400 px-2 py-1 text-center font-black">
                            {g.totalQty}
                          </td>
                          <td className="border border-gray-400 px-2 py-1 text-center">
                            <MeasureLines
                              services={g.serviceMeasures}
                              measures={g.measures}
                            />
                          </td>
                          <td className="border border-gray-400 px-2 py-1 text-center">
                            {formatFaDate(g.orderDate)}
                          </td>
                          <td className="border border-gray-400 px-2 py-1 text-center">
                            {formatFaDate(g.deliveryDate)}
                          </td>
                          <td className="border border-gray-400 px-2 py-1 text-xs font-bold">
                            {g.servicesSummary.length > 0
                              ? g.servicesSummary.slice(0, 3).map((sv, k) => (
                                  <div key={k}>{sv}</div>
                                ))
                              : "—"}
                            {g.servicesSummary.length > 3 && (
                              <div>… (+{g.servicesSummary.length - 3})</div>
                            )}
                          </td>
                          {isReadyWhStation && (
                            <td
                              className="border border-gray-400 px-2 py-1 text-center"
                              onClick={(e) => e.stopPropagation()}
                            >
                              {renderReadySmsCell(
                                g.productionOrderId,
                                g.orderNumber,
                                g.customerName
                              )}
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  </div>
                </div>
              )}
            </div>
          </>
        )}

        {/* تب خروج */}
        {isLoadingStation && mainTab === "exit" && (
          <div className="space-y-4">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setExitFilter("pending")}
                className={`rounded-xl px-4 py-2 font-bold border ${
                  exitFilter === "pending"
                    ? "bg-orange-500 text-white"
                    : "bg-white border-orange-300"
                }`}
              >
                اقلام سفارش (باقی‌مانده)
              </button>
              <button
                type="button"
                onClick={() => {
                  setExitFilter("done")
                  fetchExitHistory()
                }}
                className={`rounded-xl px-4 py-2 font-bold border ${
                  exitFilter === "done"
                    ? "bg-teal-600 text-white"
                    : "bg-white border-teal-300"
                }`}
              >
                خروج‌خورده (همه سوابق)
              </button>
            </div>

            {exitFilter === "pending" && (
              <div className="rounded-2xl border bg-white p-4 shadow">
                <label className="block text-sm font-bold mb-1">نام مشتری</label>
                <div className="flex flex-wrap gap-2">
                  <input
                    value={customerQuery}
                    onChange={(e) => {
                      if (!lockedCustomer) setCustomerQuery(e.target.value)
                    }}
                    disabled={!!lockedCustomer}
                    className="flex-1 min-w-[200px] rounded-xl border px-4 py-2.5 font-bold disabled:bg-teal-50"
                    placeholder="جستجو..."
                  />
                  {lockedCustomer && (
                    <button
                      type="button"
                      onClick={unlockCustomer}
                      className="rounded-xl border border-orange-400 bg-orange-50 px-4 py-2 font-bold"
                    >
                      خروج از مشتری
                    </button>
                  )}
                </div>
                {!lockedCustomer && filteredCustomers.length > 0 && (
                  <div className="mt-2 max-h-48 overflow-y-auto rounded-xl border border-teal-200 bg-white text-blue-950">
                    {filteredCustomers.map((c) => (
                      <button
                        key={c.name}
                        type="button"
                        onClick={() => lockCustomer(c.name)}
                        className="block w-full text-right px-3 py-2 border-b border-teal-100 bg-white text-blue-950 font-bold hover:bg-teal-50"
                      >
                        {c.name}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {exitFilter === "pending" && lockedCustomer && (
              <div className="rounded-2xl border bg-white p-4 shadow">
                <div className="flex flex-wrap justify-between gap-2 mb-3">
                  <h2 className="font-black">
                    اقلام سفارش {lockedCustomer} ({displayPendingItems.length})
                    {" — "}قابل خروج: {displayExitItems.length}
                  </h2>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={selectedExitIds.length === 0}
                      onClick={() => setShowDriverModal(true)}
                      className="rounded-xl bg-green-600 text-white px-4 py-2 font-bold disabled:opacity-50"
                    >
                      صدور برگه ({selectedExitIds.length})
                    </button>
                    <button
                      type="button"
                      disabled={selectedLoadingIds.length === 0 || returnBusy}
                      onClick={() => void returnFromLoading(selectedLoadingIds)}
                      className="rounded-xl border border-amber-500 bg-amber-50 text-amber-900 px-4 py-2 font-bold disabled:opacity-50"
                      title="برگشت قطعات انتخاب‌شده از ایستگاه بارگیری به انبار آماده تحویل"
                    >
                      برگشت به آماده تحویل ({selectedLoadingIds.length})
                    </button>
                  </div>
                </div>
                <p className="mb-2 text-xs text-blue-700">
                  قطعات «در بارگیری» را تیک بزنید تا بتوانید برگهٔ خروج صادر
                  کنید یا با «برگشت به آماده تحویل» به انبار آماده تحویل
                  برگردانید. دکمهٔ «برگشت» روی هر ردیف هم فقط همان قطعه را
                  برمی‌گرداند.
                </p>
                {exitLoading ? (
                  <p className="text-center py-8 font-bold">...</p>
                ) : (
                  <table className="w-full text-sm">
                    <thead className="bg-teal-600 text-white">
                      <tr>
                        <th className="p-2">
                          <input
                            type="checkbox"
                            title="انتخاب همه"
                            checked={
                              displayExitItems.length > 0 &&
                              displayExitItems.every((i) =>
                                selectedExitIds.includes(i.productionItemId)
                              )
                            }
                            onChange={(e) =>
                              setSelectedExitIds(
                                e.target.checked
                                  ? displayExitItems.map(
                                      (i) => i.productionItemId
                                    )
                                  : []
                              )
                            }
                          />
                        </th>
                        <th className="p-2">سفارش</th>
                        <th className="p-2">کالا</th>
                        <th className="p-2">ابعاد</th>
                        <th className="p-2">تعداد</th>
                        <th className="p-2">متراژ</th>
                        <th className="p-2">کد نصب</th>
                        <th className="p-2">وضعیت</th>
                        <th className="p-2">عملیات</th>
                      </tr>
                    </thead>
                    <tbody>
                      {displayPendingItems.map((it) => {
                        const notReady = it.stage !== "loading"
                        const needsTransfer = it.stage === "ready"
                        return (
                          <tr
                            key={it.productionItemId}
                            className={`border-b ${
                              notReady ? "bg-amber-50" : ""
                            }`}
                          >
                            <td className="p-2 text-center">
                              <input
                                type="checkbox"
                                disabled={notReady}
                                title="انتخاب برای صدور برگه یا برگشت به آماده تحویل"
                                checked={selectedExitIds.includes(
                                  it.productionItemId
                                )}
                                onChange={() =>
                                  setSelectedExitIds((prev) =>
                                    prev.includes(it.productionItemId)
                                      ? prev.filter(
                                          (x) => x !== it.productionItemId
                                        )
                                      : [...prev, it.productionItemId]
                                  )
                                }
                              />
                            </td>
                            <td className="p-2 text-center font-bold">
                              {it.orderNumber}
                            </td>
                            <td
                              className={`p-2 font-bold ${
                                notReady ? "text-amber-900" : ""
                              }`}
                            >
                              {it.productName}
                            </td>
                            <td className="p-2 text-center">
                              {it.length}×{it.width}
                            </td>
                            <td className="p-2 text-center">{it.quantity}</td>
                            <td className="p-2 text-center">
                              {it.meterage != null
                                ? Number(it.meterage).toFixed(3)
                                : "—"}
                            </td>
                            <td className="p-2 text-center font-bold">
                              {it.installationCode || "—"}
                            </td>
                            <td
                              className={`p-2 text-center text-xs font-bold ${
                                notReady
                                  ? "text-amber-800"
                                  : it.stage === "loading"
                                    ? "text-emerald-700"
                                    : "text-teal-700"
                              }`}
                            >
                              {needsTransfer
                                ? "در آماده تحویل — هنوز به بارگیری منتقل نشده"
                                : it.statusText ||
                                  (notReady ? "در حال تولید" : "آماده خروج")}
                            </td>
                            <td className="p-2 text-center">
                              {it.stage === "loading" && (
                                <button
                                  type="button"
                                  disabled={returnBusy}
                                  onClick={() =>
                                    void returnFromLoading([it.productionItemId])
                                  }
                                  className="rounded-lg border border-amber-500 bg-amber-50 px-2 py-1 text-xs font-bold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
                                  title="برگشت این قطعه از بارگیری به انبار آماده تحویل"
                                >
                                  برگشت
                                </button>
                              )}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                )}
                {selectedExitIds.length > 0 && (
                  <p className="mt-2 rounded-xl bg-teal-50 border border-teal-200 p-2 text-sm font-bold text-teal-900">
                    انتخاب‌شده: {selectedExitIds.length} قلم |{" "}
                    {displayPendingItems
                      .filter((i) => selectedExitIds.includes(i.productionItemId))
                      .reduce((s, i) => s + (i.quantity || 0), 0)}{" "}
                    عدد |{" "}
                    {displayPendingItems
                      .filter((i) => selectedExitIds.includes(i.productionItemId))
                      .reduce((s, i) => s + (Number(i.meterage) || 0), 0)
                      .toFixed(3)}{" "}
                    متر
                  </p>
                )}
              </div>
            )}

            {/* ---------- تاریخچه‌ی خروج: لیست مشتری‌ها (فریز) + برگه‌های مشتری انتخاب‌شده ---------- */}
            {exitFilter === "done" && (
              <div className="grid items-start gap-4 lg:grid-cols-[320px_1fr]">
                <aside className="flex app-max-h-inset flex-col rounded-2xl border border-teal-300 bg-white p-3 shadow lg:sticky lg:top-2">
                  <label className="mb-1 block text-sm font-bold text-blue-900">
                    جستجوی مشتری (همه‌ی سوابق خروج)
                  </label>
                  <input
                    value={exitCustSearch}
                    onChange={(e) => setExitCustSearch(e.target.value)}
                    placeholder="نام مشتری..."
                    className="w-full rounded-xl border border-teal-300 px-3 py-2 font-bold"
                  />
                  <p className="mt-1 text-[11px] text-blue-700">
                    {exitCustLoading
                      ? "در حال جستجو..."
                      : `${exitCustomers.length} مشتری دارای سابقه‌ی خروج`}
                  </p>
                  <div className="mt-2 flex-1 overflow-auto rounded-xl border border-teal-100">
                    {exitCustomers.length === 0 ? (
                      <p className="p-4 text-center text-sm font-bold text-blue-700">
                        {exitCustLoading ? "..." : "مشتری‌ای پیدا نشد"}
                      </p>
                    ) : (
                      exitCustomers.map((c) => (
                        <button
                          key={c.name}
                          type="button"
                          onClick={() => selectDoneCustomer(c.name)}
                          className={`block w-full border-b px-3 py-2 text-right hover:bg-teal-50 ${
                            doneCustomer === c.name ? "bg-yellow-100" : ""
                          }`}
                        >
                          <span className="block font-bold text-blue-950">
                            {c.name}
                          </span>
                          <span className="block text-[11px] text-blue-700">
                            {c.count} برگه خروج
                            {c.lastDate ? ` | آخرین: ${formatFaDate(c.lastDate)}` : ""}
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                </aside>

                <section className="min-w-0 space-y-3">
                  {!doneCustomer ? (
                    <div className="rounded-2xl border border-teal-300 bg-white p-10 text-center shadow">
                      <p className="text-lg font-bold text-blue-800">
                        یک مشتری را از لیست سمت راست انتخاب کنید تا همه‌ی برگه‌های خروجش نمایش داده شود
                      </p>
                    </div>
                  ) : (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-teal-300 bg-white p-4 shadow">
                        <div>
                          <h2 className="text-lg font-black text-blue-950">
                            {doneCustomer}
                          </h2>
                          <p className="mt-1 text-sm font-bold text-blue-800">
                            {doneTotals.slips} برگه خروج | {doneTotals.items} قلم |{" "}
                            {doneTotals.qty} عدد | {doneTotals.meterage.toFixed(3)} متر
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-blue-900">
                            تفکیک بر اساس:
                          </span>
                          <button
                            type="button"
                            onClick={() => setExitGroupBy("slip")}
                            className={`rounded-xl px-4 py-2 text-sm font-bold border ${
                              exitGroupBy === "slip"
                                ? "bg-teal-600 text-white border-teal-700"
                                : "bg-white text-blue-900 border-teal-300"
                            }`}
                          >
                            شماره خروج
                          </button>
                          <button
                            type="button"
                            onClick={() => setExitGroupBy("order")}
                            className={`rounded-xl px-4 py-2 text-sm font-bold border ${
                              exitGroupBy === "order"
                                ? "bg-teal-600 text-white border-teal-700"
                                : "bg-white text-blue-900 border-teal-300"
                            }`}
                          >
                            شماره سفارش
                          </button>
                          <button
                            type="button"
                            onClick={() => void loadCustomerSlips(doneCustomer)}
                            className="rounded-xl border border-teal-500 bg-white px-4 py-2 text-sm font-bold text-teal-800 hover:bg-teal-50"
                          >
                            بروزرسانی
                          </button>
                        </div>
                      </div>

                      {slipsLoading ? (
                        <p className="py-10 text-center font-bold">در حال بارگذاری...</p>
                      ) : customerSlips.length === 0 ? (
                        <p className="py-10 text-center font-bold">
                          برگه‌ی خروجی برای این مشتری ثبت نشده است
                        </p>
                      ) : exitGroupBy === "slip" ? (
                        customerSlips.map((h) => {
                          const open = openSlipIds.includes(h.id)
                          const qty = (h.items || []).reduce(
                            (s, i) => s + (i.quantity || 0),
                            0
                          )
                          const m = (h.items || []).reduce(
                            (s, i) => s + (Number(i.meterage) || 0),
                            0
                          )
                          return (
                            <div
                              key={h.id}
                              className="rounded-2xl border border-teal-300 bg-white shadow"
                            >
                              <div className="flex flex-wrap items-center gap-3 px-4 py-3">
                                <button
                                  type="button"
                                  onClick={() => toggleOpenId(h.id)}
                                  className="flex flex-1 flex-wrap items-center gap-x-4 gap-y-1 text-right"
                                >
                                  <span className="text-lg font-black text-teal-800">
                                    خروج {toFaDigits(h.exitNumber)}
                                  </span>
                                  <span className="text-sm font-bold">
                                    {formatFaDate(h.exitDate)} — {formatFaTime(h.exitDate)}
                                  </span>
                                  <span className="text-sm font-semibold">
                                    {(h.items || []).length} قلم | {qty} عدد | {m.toFixed(3)} متر
                                  </span>
                                  <span className="text-xs text-blue-700">
                                    راننده: {h.driverName || "—"}
                                  </span>
                                  <span className="text-xs text-blue-700">
                                    چاپ: {h.printCount}
                                  </span>
                                  <span className="mr-auto text-sm font-bold text-teal-700">
                                    {open ? "بستن ▲" : "جزئیات ▼"}
                                  </span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setCurrentSlip(h)
                                    setShowPrint(true)
                                  }}
                                  className="rounded-xl bg-teal-600 px-4 py-2 text-sm font-bold text-white hover:bg-teal-700"
                                >
                                  چاپ مجدد
                                </button>
                              </div>
                              {open && (
                                <div className="overflow-x-auto border-t border-teal-200 p-3">
                                  <table className="w-full text-sm">
                                    <thead className="bg-teal-100">
                                      <tr>
                                        <th className="p-2">ردیف</th>
                                        <th className="p-2">سفارش</th>
                                        <th className="p-2">کالا</th>
                                        <th className="p-2">ابعاد</th>
                                        <th className="p-2">تعداد</th>
                                        <th className="p-2">متراژ</th>
                                        <th className="p-2">کد نصب</th>
                                        <th className="p-2">بارکد</th>
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {(h.items || []).map((it, i) => (
                                        <tr key={it.id} className="border-b">
                                          <td className="p-2 text-center font-bold">
                                            {i + 1}
                                          </td>
                                          <td className="p-2 text-center font-bold text-teal-800">
                                            {it.orderNumber || "—"}
                                          </td>
                                          <td className="p-2 font-bold">
                                            {it.productName}
                                          </td>
                                          <td className="p-2 text-center font-black">
                                            {it.length ?? "—"}×{it.width ?? "—"}
                                          </td>
                                          <td className="p-2 text-center">
                                            {it.quantity}
                                          </td>
                                          <td className="p-2 text-center">
                                            {it.meterage != null
                                              ? Number(it.meterage).toFixed(3)
                                              : "—"}
                                          </td>
                                          <td className="p-2 text-center font-bold">
                                            {it.installationCode || "—"}
                                          </td>
                                          <td className="p-2 text-center font-mono text-xs">
                                            {it.barcode || "—"}
                                          </td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                  {h.driverName || h.plateNumber || h.vehicleName ? (
                                    <p className="mt-2 text-xs font-bold text-blue-800">
                                      راننده: {h.driverName || "—"} | ماشین:{" "}
                                      {h.vehicleName || "—"} | پلاک: {h.plateNumber || "—"}
                                    </p>
                                  ) : null}
                                </div>
                              )}
                            </div>
                          )
                        })
                      ) : (
                        doneOrderGroups.map((g) => {
                          const key = `order:${g.orderNumber}`
                          const open = openSlipIds.includes(key)
                          const qty = g.rows.reduce(
                            (s, r) => s + (r.item.quantity || 0),
                            0
                          )
                          const m = g.rows.reduce(
                            (s, r) => s + (Number(r.item.meterage) || 0),
                            0
                          )
                          const exits = Array.from(
                            new Set(g.rows.map((r) => toFaDigits(r.slip.exitNumber)))
                          )
                          return (
                            <div
                              key={key}
                              className="rounded-2xl border border-teal-300 bg-white shadow"
                            >
                              <button
                                type="button"
                                onClick={() => toggleOpenId(key)}
                                className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-right"
                              >
                                <span className="text-lg font-black text-teal-800">
                                  سفارش {g.orderNumber}
                                </span>
                                <span className="text-sm font-semibold">
                                  {g.rows.length} قلم | {qty} عدد | {m.toFixed(3)} متر
                                </span>
                                <span className="text-xs text-blue-700">
                                  خروج‌ها: {exits.join("، ")}
                                </span>
                                <span className="mr-auto text-sm font-bold text-teal-700">
                                  {open ? "بستن ▲" : "جزئیات ▼"}
                                </span>
                              </button>
                              {open && (
                                <div className="overflow-x-auto border-t border-teal-200 p-3">
                                  <table className="w-full text-sm">
                                    <thead className="bg-teal-100">
                                      <tr>
                                        <th className="p-2">ردیف</th>
                                        <th className="p-2">ش خروج</th>
                                        <th className="p-2">تاریخ</th>
                                        <th className="p-2">کالا</th>
                                        <th className="p-2">ابعاد</th>
                                        <th className="p-2">تعداد</th>
                                        <th className="p-2">متراژ</th>
                                        <th className="p-2">چاپ</th>
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {g.rows.map((r, i) => (
                                        <tr key={r.item.id} className="border-b">
                                          <td className="p-2 text-center font-bold">
                                            {i + 1}
                                          </td>
                                          <td className="p-2 text-center font-bold text-teal-800">
                                            {toFaDigits(r.slip.exitNumber)}
                                          </td>
                                          <td className="p-2 text-center">
                                            {formatFaDate(r.slip.exitDate)}{" "}
                                            {formatFaTime(r.slip.exitDate)}
                                          </td>
                                          <td className="p-2 font-bold">
                                            {r.item.productName}
                                          </td>
                                          <td className="p-2 text-center font-black">
                                            {r.item.length ?? "—"}×{r.item.width ?? "—"}
                                          </td>
                                          <td className="p-2 text-center">
                                            {r.item.quantity}
                                          </td>
                                          <td className="p-2 text-center">
                                            {r.item.meterage != null
                                              ? Number(r.item.meterage).toFixed(3)
                                              : "—"}
                                          </td>
                                          <td className="p-2 text-center">
                                            <button
                                              type="button"
                                              onClick={() => {
                                                setCurrentSlip(r.slip)
                                                setShowPrint(true)
                                              }}
                                              className="text-xs font-bold text-teal-700 underline"
                                            >
                                              چاپ برگه
                                            </button>
                                          </td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              )}
                            </div>
                          )
                        })
                      )}
                    </>
                  )}
                </section>
              </div>
            )}
          </div>
        )}
      </div>

      {/* پنجره‌ی تاریخچه‌ی کامل رد شده‌های ایستگاه */}
      {showHistory && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-3 print:hidden"
          onClick={() => setShowHistory(false)}
        >
          <div
            className="flex max-h-[94vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
            dir="rtl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 bg-amber-500 px-5 py-3 text-white">
              <h2 className="text-lg font-black">
                تاریخچه‌ی رد شده‌های ایستگاه «{selectedStationName}»
              </h2>
              <button
                type="button"
                onClick={() => setShowHistory(false)}
                title="بستن (Esc)"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-white/25 text-xl font-black leading-none hover:bg-white/40"
              >
                ✕
              </button>
            </div>

            <div className="grid shrink-0 grid-cols-1 items-end gap-2 border-b border-amber-200 bg-amber-50 p-3 md:grid-cols-12">
              <div className="md:col-span-4">
                <label className="mb-0.5 block text-xs font-bold text-blue-900">
                  جستجو (شماره سفارش / مشتری / کالا / بارکد)
                </label>
                <input
                  value={histQ}
                  onChange={(e) => setHistQ(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault()
                      void fetchHistory()
                    }
                  }}
                  placeholder="مثلاً 900570 یا نام مشتری"
                  className="w-full rounded-xl border border-amber-300 bg-white px-3 py-1.5 text-sm font-semibold"
                />
              </div>
              <div className="md:col-span-2">
                <label className="mb-0.5 block text-xs font-bold text-blue-900">
                  از تاریخ
                </label>
                <DatePicker
                  value={histFrom}
                  onChange={(v: any) => setHistFrom(v)}
                  calendar={persian}
                  locale={persian_fa}
                  calendarPosition="bottom-right"
                  inputClass="w-full rounded-xl border border-amber-300 bg-white px-3 py-1.5 text-sm font-semibold"
                  containerClassName="w-full"
                  style={{ width: "100%" }}
                  portal
                  zIndex={1000}
                  placeholder="انتخاب تاریخ"
                />
              </div>
              <div className="md:col-span-2">
                <label className="mb-0.5 block text-xs font-bold text-blue-900">
                  تا تاریخ
                </label>
                <DatePicker
                  value={histTo}
                  onChange={(v: any) => setHistTo(v)}
                  calendar={persian}
                  locale={persian_fa}
                  calendarPosition="bottom-right"
                  inputClass="w-full rounded-xl border border-amber-300 bg-white px-3 py-1.5 text-sm font-semibold"
                  containerClassName="w-full"
                  style={{ width: "100%" }}
                  portal
                  zIndex={1000}
                  placeholder="انتخاب تاریخ"
                />
              </div>
              <div className="flex gap-2 md:col-span-4">
                <button
                  type="button"
                  onClick={() => void fetchHistory()}
                  disabled={histLoading}
                  className="flex-1 rounded-xl bg-amber-500 px-4 py-1.5 text-sm font-bold text-white hover:bg-amber-600 disabled:opacity-50"
                >
                  {histLoading ? "..." : "جستجو"}
                </button>
                <button
                  type="button"
                  onClick={clearHistoryFilters}
                  disabled={histLoading}
                  className="rounded-xl border border-amber-400 bg-white px-4 py-1.5 text-sm font-bold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
                >
                  پاک کردن فیلتر
                </button>
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 px-4 pt-2">
              <p className="text-xs text-blue-700">
                {histLoading ? "در حال بارگذاری..." : `${histRows.length} مورد`}
                {histTruncated
                  ? " — فقط جدیدترین ۴۰۰ مورد نمایش داده شده؛ برای دیدن قدیمی‌تر‌ها فیلتر بازه‌ی تاریخ یا جستجو را به‌کار ببرید"
                  : ""}
                {" | "}
                «برگشت» فقط وقتی فعال است که ایستگاه‌های بعدیِ آن قطعه هنوز رد نشده باشند
              </p>
              <button
                type="button"
                disabled={histSelected.length === 0 || scanLoading}
                onClick={() =>
                  void undoStationBulk(
                    histRows.filter((r) => histSelected.includes(r.id))
                  )
                }
                className="rounded-xl bg-amber-500 px-4 py-1.5 text-sm font-bold text-white hover:bg-amber-600 disabled:cursor-not-allowed disabled:bg-gray-300 disabled:text-gray-500"
                title="برگشت همه‌ی اقلام تیک‌خورده"
              >
                برگشت انتخاب‌شده‌ها ({histSelected.length})
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-auto p-3">
              {histRows.length === 0 && !histLoading ? (
                <p className="py-10 text-center font-bold">موردی پیدا نشد</p>
              ) : (
                <table className="w-full border-collapse border border-gray-400 text-sm">
                  <thead>
                    <tr className="bg-teal-100">
                      <th className={thS}>
                        <input
                          type="checkbox"
                          title="انتخاب همه"
                          disabled={histRows.every((r) => !r.canUndo)}
                          checked={
                            histRows.filter((r) => r.canUndo).length > 0 &&
                            histRows
                              .filter((r) => r.canUndo)
                              .every((r) => histSelected.includes(r.id))
                          }
                          onChange={(e) =>
                            setHistSelected(
                              e.target.checked
                                ? histRows
                                    .filter((r) => r.canUndo)
                                    .map((r) => r.id)
                                : []
                            )
                          }
                        />
                      </th>
                      <th className={thS}>ردیف</th>
                      <th className={thS}>ش سفارش</th>
                      <th className={thS}>مشتری</th>
                      <th className={thS}>کالا</th>
                      <th className={thS}>بارکد</th>
                      <th className={thS}>ابعاد</th>
                      <th className={thS}>رد شده</th>
                      <th className={thS}>زمان رد</th>
                      <th className={thS}>وضعیت</th>
                      <th className={thS}>عملیات</th>
                    </tr>
                  </thead>
                  <tbody>
                    {histRows.map((r, i) => (
                      <tr key={r.id} className="border border-gray-400 bg-white hover:bg-yellow-50">
                        <td className="border border-gray-400 px-2 py-1 text-center">
                          <input
                            type="checkbox"
                            disabled={!r.canUndo}
                            title={
                              r.canUndo
                                ? "انتخاب برای برگشت"
                                : "این ردیف قابل برگشت نیست"
                            }
                            checked={histSelected.includes(r.id)}
                            onChange={() =>
                              setHistSelected((prev) =>
                                prev.includes(r.id)
                                  ? prev.filter((x) => x !== r.id)
                                  : [...prev, r.id]
                              )
                            }
                          />
                        </td>
                        <td className="border border-gray-400 px-2 py-1 text-center font-bold">
                          {i + 1}
                        </td>
                        <td className="border border-gray-400 px-2 py-1 text-center font-black text-teal-800">
                          {r.productionItem.productionOrder.order?.orderNumber || "—"}
                        </td>
                        <td className="border border-gray-400 px-2 py-1 font-bold">
                          {r.productionItem.productionOrder.order?.customer?.name || "—"}
                        </td>
                        <td className="border border-gray-400 px-2 py-1 font-bold">
                          {r.productionItem.productName}
                        </td>
                        <td className="border border-gray-400 px-2 py-1 text-center font-mono text-xs font-bold">
                          {r.productionItem.barcode || "—"}
                        </td>
                        <td className="border border-gray-400 px-2 py-1 text-center font-black">
                          {r.productionItem.length && r.productionItem.width
                            ? `${r.productionItem.length}×${r.productionItem.width}`
                            : "—"}
                        </td>
                        <td className="border border-gray-400 px-2 py-1 text-center font-black">
                          {r.quantityOut ?? r.productionItem.quantity}
                          {r.status !== "تکمیل شده" && (
                            <span className="mr-1 text-xs font-semibold text-blue-700">
                              از {r.productionItem.quantity}
                            </span>
                          )}
                        </td>
                        <td className="border border-gray-400 px-2 py-1 text-center text-xs">
                          {r.completedAt
                            ? new Date(r.completedAt).toLocaleString("fa-IR")
                            : "—"}
                        </td>
                        <td className="border border-gray-400 px-2 py-1 text-center">
                          <span
                            className={`whitespace-nowrap rounded-full px-3 py-1 text-xs font-bold ${
                              r.status === "تکمیل شده"
                                ? "bg-green-100 text-green-800"
                                : "bg-blue-100 text-blue-800"
                            }`}
                          >
                            {r.status === "تکمیل شده" ? "رد شده" : "رد جزئی"}
                          </span>
                        </td>
                        <td className="border border-gray-400 px-2 py-1 text-center">
                          <button
                            type="button"
                            disabled={scanLoading || !r.canUndo}
                            title={
                              r.canUndo
                                ? "برگشت رد این ایستگاه"
                                : `ایستگاه بعدی (${r.blockedBy || "—"}) قبلاً رد شده؛ ابتدا باید آن را برگردانید`
                            }
                            onClick={() => undoStation(r)}
                            className="rounded-lg bg-amber-500 px-3 py-1 text-xs font-bold text-white hover:bg-amber-600 disabled:cursor-not-allowed disabled:bg-gray-300 disabled:text-gray-500"
                          >
                            برگشت
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      {detail && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-3 print:hidden">
          <div
            className="w-full max-w-6xl max-h-[96vh] flex flex-col overflow-hidden rounded-2xl bg-white shadow-2xl border border-teal-200"
            dir="rtl"
          >
            <div className="bg-teal-600 text-white px-5 py-3 flex items-center justify-between gap-3">
              <h2 className="text-lg font-black">
                {detailMode === "preview"
                  ? "نمایش قلم (رد نشده)"
                  : "جزئیات — رد ایستگاه"}
              </h2>
              <div className="flex items-center gap-3">
                <span className="text-sm font-bold opacity-95">
                  {detail.stationName || selectedStationName || "—"}
                </span>
                <button
                  type="button"
                  onClick={closeDetail}
                  title="بستن (Esc)"
                  aria-label="بستن"
                  className="rounded-full bg-white/20 hover:bg-white/30 text-white w-9 h-9 flex items-center justify-center text-xl font-black leading-none"
                >
                  ✕
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4">
              <div
                className={`grid gap-4 ${
                  detailMapUrl ? "lg:grid-cols-2" : "grid-cols-1"
                }`}
              >
                <div className="space-y-3">
                  <div className="text-center rounded-xl bg-orange-50 border border-orange-200 p-4">
                    <p className="text-3xl sm:text-4xl font-black text-blue-950 tracking-wide">
                      {detail.length ?? "—"} × {detail.width ?? "—"}
                    </p>
                    <p className="text-2xl sm:text-3xl font-black text-orange-600 mt-2">
                      تعداد: {detail.quantity}
                      {detail.remaining != null && Number(detail.remaining) > 0
                        ? ` (باقی: ${detail.remaining})`
                        : ""}
                    </p>
                  </div>

                  <div className="rounded-xl bg-teal-50 border border-teal-100 p-3">
                    <p className="text-xs text-blue-700 mb-1">نام کالا</p>
                    <p className="font-black text-blue-950 text-base">
                      {detail.productName || "—"}
                    </p>
                  </div>

                  <div className="grid grid-cols-2 md:grid-cols-3 gap-2 text-sm">
                    <div className="rounded-xl bg-teal-50 border border-teal-100 p-3 col-span-2">
                      <p className="text-xs text-blue-700 mb-1">مشتری</p>
                      <p className="font-bold text-blue-950">
                        {detail.customerName || "—"}
                      </p>
                    </div>
                    <div className="rounded-xl bg-white border border-teal-100 p-3">
                      <p className="text-xs text-blue-700 mb-1">شماره سفارش</p>
                      <p className="font-bold">{detail.orderNumber || "—"}</p>
                    </div>
                    <div className="rounded-xl bg-white border border-teal-100 p-3">
                      <p className="text-xs text-blue-700 mb-1">بارکد</p>
                      <p className="font-bold font-mono" dir="ltr">
                        {detail.barcode || "—"}
                      </p>
                    </div>
                    <div className="rounded-xl bg-white border border-teal-100 p-3">
                      <p className="text-xs text-blue-700 mb-1">کد نصب</p>
                      <p className="font-bold">
                        {detail.installationCode || "—"}
                      </p>
                    </div>
                    <div className="rounded-xl bg-white border border-teal-100 p-3">
                      <p className="text-xs text-blue-700 mb-1">متراژ</p>
                      <p className="font-bold">
                        {detail.meterage != null
                          ? Number(detail.meterage).toFixed(4)
                          : "—"}
                      </p>
                    </div>
                    <div className="rounded-xl bg-white border border-teal-100 p-3">
                      <p className="text-xs text-blue-700 mb-1">اولویت</p>
                      <p className="font-bold">{detail.priority || "—"}</p>
                    </div>
                    <div className="rounded-xl bg-white border border-teal-100 p-3">
                      <p className="text-xs text-blue-700 mb-1">تاریخ سفارش</p>
                      <p className="font-bold">
                        {formatFaDate(detail.orderDate)}
                      </p>
                    </div>
                    <div className="rounded-xl bg-white border border-teal-100 p-3">
                      <p className="text-xs text-blue-700 mb-1">تاریخ تحویل</p>
                      <p className="font-bold">
                        {formatFaDate(detail.deliveryDate)}
                      </p>
                    </div>
                  </div>

                  {detail.servicesText ? (
                    <div className="rounded-xl border border-teal-200 bg-white p-3">
                      <p className="text-xs text-blue-700 mb-1 font-bold">
                        خدمات
                      </p>
                      <p className="font-black text-blue-950 whitespace-pre-line text-base">
                        {detail.servicesText}
                      </p>
                    </div>
                  ) : null}

                  {detail.nextStation ? (
                    <div className="rounded-xl border border-purple-200 bg-purple-50 p-3">
                      <p className="text-xs text-purple-800 mb-1 font-bold">
                        ایستگاه بعدی
                      </p>
                      <p className="font-black text-blue-950 text-base">
                        {detail.nextStation}
                      </p>
                    </div>
                  ) : null}

                  {detail.notes ? (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
                      <p className="text-xs text-amber-800 mb-1 font-bold">
                        توضیحات
                      </p>
                      <p className="font-semibold text-blue-950">
                        {detail.notes}
                      </p>
                    </div>
                  ) : null}

                  {detail.message ? (
                    <p className="text-center text-sm font-bold text-teal-700">
                      {detail.message}
                    </p>
                  ) : null}
                </div>

                {detailMapUrl && (
                  <div className="rounded-xl border border-teal-200 overflow-hidden flex flex-col">
                    <p className="text-xs text-blue-700 font-bold px-3 pt-2">
                      نقشه
                    </p>
                    <button
                      type="button"
                      className="w-full flex-1"
                      onClick={() => setMapPreviewUrl(detailMapUrl)}
                    >
                      <img
                        src={detailMapUrl}
                        alt="نقشه"
                        className="max-h-[62vh] w-full object-contain bg-gray-50"
                      />
                    </button>
                    <p className="text-[11px] text-center text-blue-600 py-1">
                      برای بزرگ‌نمایی کلیک کنید
                    </p>
                  </div>
                )}
              </div>
            </div>

            <div className="bg-white border-t px-5 py-3 flex items-center justify-between gap-3">
              <span className="text-xs text-blue-600">
                {detailMode === "preview"
                  ? "× یا Esc = بستن بدون رد ایستگاه"
                  : "رد انجام شد — × یا Esc برای بستن | اسکن بعدی هم پنجره را می‌بندد"}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  className="rounded-xl border px-5 py-2.5 font-bold"
                  onClick={closeDetail}
                >
                  {detailMode === "preview" ? "بستن" : "ادامه"}
                </button>
                {detailMode === "preview" && (
                  <button
                    type="button"
                    className="rounded-xl bg-green-600 hover:bg-green-700 text-white px-8 py-2.5 font-bold disabled:opacity-50"
                    onClick={passFromPreview}
                    disabled={scanLoading}
                  >
                    رد کردن
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {mapPreviewUrl && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/90 p-4 print:hidden"
          onClick={() => setMapPreviewUrl(null)}
        >
          <img
            src={mapPreviewUrl}
            alt="نقشه"
            className="max-h-[95vh] max-w-[95vw] object-contain"
            onClick={(e) => e.stopPropagation()}
          />
          <button
            type="button"
            onClick={() => setMapPreviewUrl(null)}
            className="absolute top-5 left-5 rounded-full bg-white/20 text-white text-2xl w-12 h-12 flex items-center justify-center"
          >
            ✕
          </button>
        </div>
      )}

      {confirmData && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/50 p-4 print:hidden">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl" dir="rtl">
            <h2 className="text-xl font-black text-blue-950 mb-3">تأیید تعداد</h2>
            <div className="rounded-xl bg-orange-50 border border-orange-200 p-4 text-center mb-3">
              <p className="text-3xl font-black">
                {confirmData.length ?? "—"} × {confirmData.width ?? "—"}
              </p>
              <p className="text-2xl font-black text-orange-700 mt-2">
                تعداد: {confirmData.quantity}
              </p>
            </div>
            <p className="font-bold text-base">{confirmData.productName}</p>
            <p className="text-sm text-blue-800 mb-2">
              سفارش {confirmData.orderNumber} — {confirmData.customerName}
            </p>
            {confirmData.message ? (
              <p className="text-sm font-bold text-teal-800 bg-teal-50 border border-teal-200 rounded-lg px-3 py-2 mb-2">
                {confirmData.message}
              </p>
            ) : null}
            {confirmData.mapImageUrl ? (
              <img
                src={confirmData.mapImageUrl}
                alt="نقشه"
                className="mt-2 max-h-40 mx-auto object-contain rounded-lg border"
              />
            ) : null}
            <label className="block text-sm font-bold mt-4 mb-1">
              چند عدد رد شود؟ (۱ تا {confirmData.quantity})
            </label>
            <input
              type="number"
              min={1}
              max={Number(confirmData.quantity) || 1}
              value={partialQty}
              onChange={(e) => setPartialQty(e.target.value)}
              className="w-full rounded-xl border border-teal-300 px-4 py-2.5 font-bold mb-3"
            />
            <div className="flex flex-wrap gap-2 justify-end">
              <button
                type="button"
                className="border rounded-xl px-4 py-2.5 font-bold"
                onClick={() => {
                  setConfirmData(null)
                  setPartialQty("")
                  setBarcode("")
                  if (inputRef.current) inputRef.current.value = ""
                  setTimeout(() => inputRef.current?.focus(), 50)
                }}
              >
                انصراف
              </button>
              <button
                type="button"
                className="bg-blue-600 text-white rounded-xl px-4 py-2.5 font-bold"
                onClick={confirmPartial}
              >
                رد با همین تعداد
              </button>
              <button
                type="button"
                className="bg-green-600 text-white rounded-xl px-4 py-2.5 font-bold"
                onClick={confirmAll}
              >
                همه رد شوند
              </button>
            </div>
          </div>
        </div>
      )}

      {showDriverModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 print:hidden">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 space-y-2" dir="rtl">
            <h2 className="font-black text-lg">راننده</h2>
            <select
              className="w-full border rounded-xl px-3 py-2 font-bold"
              value={selectedDriverId}
              onChange={(e) => {
                const id = e.target.value
                if (id === "__save__") {
                  setSelectedDriverId("")
                  void saveDriver()
                  return
                }
                setSelectedDriverId(id)
                const d = drivers.find((x) => x.id === id)
                if (d) applyDriver(d)
                else if (id === "") {
                  // new driver: keep manual entry
                }
              }}
            >
              <option value="">-- انتخاب راننده ذخیره‌شده (یا جدید) --</option>
              <option value="__save__">+ ثبت راننده جدید (پس از تایپ نام)</option>
              {drivers.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                  {d.plateNumber ? ` (${d.plateNumber})` : ""}
                </option>
              ))}
            </select>
            <input
              placeholder="نام"
              className="w-full border rounded-xl px-3 py-2 font-bold"
              value={driverName}
              onChange={(e) => {
                setDriverName(e.target.value)
                setSelectedDriverId("")
              }}
            />
            <input
              placeholder="کد ملی"
              className="w-full border rounded-xl px-3 py-2 font-bold"
              value={driverNationalId}
              onChange={(e) => setDriverNationalId(e.target.value)}
            />
            <input
              placeholder="تلفن"
              className="w-full border rounded-xl px-3 py-2 font-bold"
              value={driverPhone}
              onChange={(e) => setDriverPhone(e.target.value)}
            />
            <input
              placeholder="ماشین"
              className="w-full border rounded-xl px-3 py-2 font-bold"
              value={vehicleName}
              onChange={(e) => setVehicleName(e.target.value)}
            />
            <input
              placeholder="پلاک"
              className="w-full border rounded-xl px-3 py-2 font-bold"
              value={plateNumber}
              onChange={(e) => setPlateNumber(e.target.value)}
            />
            <label className="flex items-center gap-2 text-sm font-bold pt-1">
              <input
                type="checkbox"
                checked={saveDriverToList}
                onChange={(e) => setSaveDriverToList(e.target.checked)}
              />
              ذخیره در لیست راننده‌ها
            </label>
            <div className="flex gap-2 justify-end pt-2">
              <button
                className="border rounded-xl px-4 py-2 font-bold"
                onClick={() => setShowDriverModal(false)}
              >
                انصراف
              </button>
              <button
                className="border border-blue-500 text-blue-700 rounded-xl px-4 py-2 font-bold disabled:opacity-50"
                disabled={savingDriver}
                onClick={saveDriver}
              >
                {savingDriver ? "..." : "ثبت/ذخیره راننده"}
              </button>
              <button
                className="bg-green-600 text-white rounded-xl px-4 py-2 font-bold"
                disabled={savingExit}
                onClick={createSlip}
              >
                ثبت برگه
              </button>
            </div>
          </div>
        </div>
      )}

      {routeItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 print:hidden"
          dir="rtl"
          onClick={() => setRouteItem(null)}
        >
          <div
            className="max-h-[90vh] w-full max-w-5xl overflow-auto rounded-2xl bg-white p-5 shadow-xl"
            style={{ fontFamily: "Vazirmatn, Tahoma, Arial, sans-serif" }}
            onClick={(e) => e.stopPropagation()}
          >
            {(() => {
              const pi = routeItem.productionItem
              const steps = routeStepsOf(routeItem)
              const doneCount = steps.filter((s) => s.status === "تکمیل شده").length
              return (
                <>
                  <div className="mb-3 flex items-start justify-between gap-3">
                    <div>
                      <h3 className="text-lg font-black text-blue-950">
                        روند کاری قطعه — {pi.productName}
                      </h3>
                      <p className="mt-1 text-sm font-bold text-blue-800">
                        سفارش {pi.productionOrder.order?.orderNumber || "—"} |{" "}
                        {pi.productionOrder.order?.customer?.name || "—"}
                        {pi.length && pi.width
                          ? ` | ${pi.length}×${pi.width}`
                          : ""}{" "}
                        | تعداد {pi.quantity}
                        {pi.barcode ? ` | بارکد ${pi.barcode}` : ""}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setRouteItem(null)}
                      className="rounded-lg border border-gray-300 px-3 py-1 text-lg font-bold hover:bg-gray-100"
                      title="بستن (Esc)"
                    >
                      ✕
                    </button>
                  </div>
                  <p className="mb-3 rounded-xl border border-teal-200 bg-teal-50 p-2 text-sm font-bold text-teal-900">
                    {steps.length === 0
                      ? "در حال دریافت مسیر... (اگر چیزی نیامد، مسیری برای این قطعه ثبت نشده است)"
                      : `${doneCount} ایستگاه از ${steps.length} ایستگاه رد شده${
                          steps.length - doneCount > 0
                            ? ` — ${steps.length - doneCount} ایستگاه باقی مانده`
                            : " — همه‌ی ایستگاه‌ها رد شده‌اند"
                        }`}
                  </p>
                  <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
                    {steps.map((s, i) => {
                      const done = s.status === "تکمیل شده"
                      const active = s.status === "در حال انجام"
                      const mine = s.name === selectedStationName
                      return (
                        <div
                          key={s.id}
                          className={`rounded-xl border-2 p-3 text-center ${
                            done
                              ? "border-green-400 bg-green-50"
                              : active
                                ? "border-blue-400 bg-blue-50"
                                : "border-gray-300 bg-gray-50"
                          } ${mine ? "ring-2 ring-purple-500" : ""}`}
                        >
                          <p className="text-xs font-bold text-gray-500">
                            مرحله {i + 1}
                            {mine ? " — ایستگاه شما" : ""}
                          </p>
                          <p className="my-1 font-black text-blue-950">{s.name}</p>
                          <p
                            className={`text-sm font-bold ${
                              done
                                ? "text-green-700"
                                : active
                                  ? "text-blue-700"
                                  : "text-gray-600"
                            }`}
                          >
                            {done
                              ? "✓ رد شده"
                              : active
                                ? `در حال انجام (${s.quantityOut ?? 0} از ${
                                    (s.quantityOut ?? 0) + (s.quantityIn ?? 0)
                                  })`
                                : `در انتظار ${s.name}`}
                          </p>
                          {done && s.completedAt && (
                            <p className="mt-1 text-xs text-gray-600">
                              {new Date(s.completedAt).toLocaleString("fa-IR")}
                            </p>
                          )}
                        </div>
                      )
                    })}
                  </div>
                  <p className="mt-3 text-xs text-blue-700">
                    فقط برای مشاهده است و چیزی رد نمی‌کند | Esc = بستن
                  </p>
                </>
              )
            })()}
          </div>
        </div>
      )}

      {showPrint &&
        currentSlip &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            id="exit-print-portal"
            className="fixed inset-0 z-40 overflow-auto bg-black/40 p-4 print:static print:bg-white print:p-0"
          >
          <div
            className={`mx-auto bg-white shadow print:shadow-none print:max-w-none print:w-full ${
              paper === "A4"
                ? "max-w-[210mm]"
                : paper === "A5"
                  ? "max-w-[148mm]"
                  : "max-w-[210mm]"
            }`}
          >
            <div className="flex flex-wrap items-center gap-2 p-3 print:hidden border-b">
              <button
                type="button"
                onClick={markPrinted}
                className="rounded-xl bg-teal-600 text-white px-4 py-2 font-bold"
              >
                چاپ
              </button>
              <button
                type="button"
                onClick={exportExcelSlip}
                className="rounded-xl border px-4 py-2 font-bold"
              >
                اکسل
              </button>
              <select
                value={paper}
                onChange={(e) => changePaper(e.target.value as "A4" | "A5" | "A5L")}
                className="rounded-xl border px-3 py-2 text-sm font-bold"
                title="اندازه‌ی کاغذ"
              >
                <option value="A4">کاغذ A4</option>
                <option value="A5">کاغذ A5 عمودی</option>
                <option value="A5L">کاغذ A5 افقی</option>
              </select>
              <span className="px-2 py-2 text-sm font-bold">
                چاپ: {currentSlip.printCount}
              </span>
              <button
                type="button"
                onClick={() => setShowPrint(false)}
                className="mr-auto border rounded-xl px-4 py-2 font-bold"
              >
                بستن
              </button>
            </div>
            <div
              className={`${paper === "A4" ? "p-6" : "p-3"} print:p-0 ${
                paper === "A4" ? "" : "text-[11px]"
              }`}
              dir="rtl"
              id="exit-print-area"
            >
              <div className={`text-center ${paper === "A4" ? "mb-3" : "mb-2"}`}>
                <h1 className={paper === "A4" ? "text-2xl font-black" : "text-lg font-black"}>
                  خروج کالا
                </h1>
              </div>
              <div className="mb-2 flex justify-between gap-4 rounded-xl border border-gray-300 p-3 text-sm leading-7">
                <div>
                  {currentSlip.customerCode ? (
                    <p>
                      <strong>کد مشتری:</strong> <bdi>{currentSlip.customerCode}</bdi>
                    </p>
                  ) : null}
                  <p>
                    <strong>نام مشتری:</strong> {currentSlip.customerName}
                  </p>
                  {currentSlip.customerPhone ? (
                    <p>
                      <strong>شماره تماس:</strong>{" "}
                      <bdi dir="ltr">{currentSlip.customerPhone}</bdi>
                    </p>
                  ) : null}
                </div>
                <div className="text-left">
                  <p>
                    <strong>شماره خروج:</strong> {toFaDigits(currentSlip.exitNumber)}
                  </p>
                  <p>
                    <strong>تاریخ خروج:</strong> {formatFaDate(currentSlip.exitDate)}
                  </p>
                  <p>
                    <strong>ساعت خروج:</strong>{" "}
                    {formatFaTime(currentSlip.exitDate) || "—"}
                  </p>
                </div>
              </div>
              <table className="w-full border-collapse border border-black text-xs">
                <thead>
                  <tr>
                    <th className="border border-black p-1">ردیف</th>
                    <th className="border border-black p-1">ش سفارش</th>
                    <th className="border border-black p-1">کالا</th>
                    <th className="border border-black p-1">طول</th>
                    <th className="border border-black p-1">عرض</th>
                    <th className="border border-black p-1">تعداد</th>
                    <th className="border border-black p-1">متراژ</th>
                    <th className="border border-black p-1">کد نصب</th>
                    <th className="border border-black p-1">خدمات</th>
                    <th className="border border-black p-1">توضیحات</th>
                  </tr>
                </thead>
                <tbody>
                  {printItems.map((it, idx) => (
                    <tr key={it.id}>
                      <td className="border border-black p-1 text-center font-bold">
                        {idx + 1}
                      </td>
                      <td className="border border-black p-1 text-center font-bold">
                        {it.orderNumber}
                      </td>
                      <td className="border border-black p-1 font-bold">
                        {it.productName}
                      </td>
                      <td className={`border border-black p-1 text-center ${dimCls}`}>
                        {it.length}
                      </td>
                      <td className={`border border-black p-1 text-center ${dimCls}`}>
                        {it.width}
                      </td>
                      <td className="border border-black p-1 text-center font-bold">
                        {it.quantity}
                      </td>
                      <td className="border border-black p-1 text-center font-bold">
                        {it.meterage != null
                          ? Number(it.meterage).toFixed(4)
                          : ""}
                      </td>
                      <td className="border border-black p-1 text-center font-bold">
                        {it.installationCode || ""}
                      </td>
                      <td className="border border-black p-1 font-bold">
                        {it.servicesText || ""}
                      </td>
                      <td className="border border-black p-1 font-bold">
                        {it.notes || ""}
                      </td>
                    </tr>
                  ))}
                  <tr className="font-bold">
                    <td className="border border-black p-1" colSpan={5}>
                      جمع
                    </td>
                    <td className="border border-black p-1 text-center">
                      {printTotals.qty}
                    </td>
                    <td className="border border-black p-1 text-center">
                      {printTotals.meterage.toFixed(4)}
                    </td>
                    <td className="border border-black p-1" colSpan={3}></td>
                  </tr>
                </tbody>
              </table>
              <p className="mt-3 text-sm font-bold leading-6">
                اجناس فوق سالم و شمارش‌شده تحویل اینجانب گردید و تا تسویه نهایی
                به‌صورت امانی نزد اینجانب می‌باشد.
              </p>
              <div className="mt-2 grid grid-cols-2 gap-1 text-sm font-bold">
                <p>
                  راننده: <strong>{currentSlip.driverName || "—"}</strong>
                </p>
                <p>
                  کد ملی:{" "}
                  <strong>{currentSlip.driverNationalId || "—"}</strong>
                </p>
                <p>
                  تلفن: <strong>{currentSlip.driverPhone || "—"}</strong>
                </p>
                <p>
                  پلاک: <strong>{currentSlip.plateNumber || "—"}</strong>
                </p>
              </div>
              <div className={`${paper === "A4" ? "mt-10" : "mt-5"} grid grid-cols-2 gap-4 text-center text-sm`}>
                <div>
                  <p className={`font-bold ${paper === "A4" ? "mb-8" : "mb-4"}`}>مسئول بارگیری</p>
                  <p>امضا</p>
                </div>
                <div>
                  <p className={`font-bold ${paper === "A4" ? "mb-8" : "mb-4"}`}>تحویل‌گیرنده</p>
                  <p>امضا</p>
                </div>
              </div>
            </div>
          </div>
        </div>,
          document.body
        )}

      <style jsx global>{`
        @media print {
          @page {
            size: ${paper === "A4"
              ? "A4 portrait"
              : paper === "A5"
                ? "A5 portrait"
                : "A5 landscape"};
            /* حاشیه با padding خود برگه اعمال می‌شود تا چاپگر لبه‌ها را نبرد */
            margin: 0;
          }
          html,
          body {
            background: #fff !important;
          }
          /* همه‌ی صفحه مخفی؛ فقط برگه‌ی خروج که با پورتال مستقیم زیر body است چاپ می‌شود.
             display:none باعث می‌شود برگه از بالای کاغذ شروع شود و لبه‌ها بریده نشوند. */
          body > * {
            display: none !important;
          }
          body > #exit-print-portal {
            display: block !important;
            position: static !important;
            inset: auto !important;
            width: 100% !important;
            padding: 0 !important;
            background: #fff !important;
            overflow: visible !important;
          }
          #exit-print-portal > div {
            max-width: none !important;
            width: 100% !important;
            margin: 0 !important;
            box-shadow: none !important;
          }
          #exit-print-area {
            position: static !important;
            width: 100% !important;
            max-width: 100% !important;
            /* حاشیه‌ی امن داخل کاغذ؛ حتی وقتی کاغذ با حاشیه‌ی صفر چاپ شود لبه‌ها بریده نمی‌شوند */
            padding: 8mm !important;
            box-sizing: border-box !important;
            overflow: visible !important;
          }
          #exit-print-area table {
            width: 100% !important;
            table-layout: fixed;
          }
          #exit-print-area * {
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
          tr,
          td,
          th {
            page-break-inside: avoid;
          }
        }
      `}</style>
    </div>
  )
}