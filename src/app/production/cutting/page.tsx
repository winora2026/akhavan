"use client"

import {
  useState,
  useEffect,
  useMemo,
  useRef,
  useLayoutEffect,
  useCallback,
  type ReactNode,
} from "react"
import Link from "next/link"
import { qzAvailable, qzPrintPdf } from "@/lib/qzPrint"

type CuttingItem = {
  itemStationId: string
  itemStationStatus: string
  productionItemId: string
  productName: string
  barcode?: string | null
  length: number | null
  width: number | null
  quantity: number
  meterage: number | null
  labelStatus: string
  labelPrintCount: number
  labelReprintAllowed: boolean
  productionNumber?: string
  productionOrderId: string
  priority: string
  orderNumber?: string
  customerName?: string
  orderDate?: string | null
  deliveryDate?: string | null
  notes?: string | null
  servicesText?: string
  pieceNumber?: string | number | null
  installationCode?: string | null
  // قطعه‌ی سفارش اجرتی بدون «اجرت برش»: به‌طور پیش‌فرض فقط لیبل؛ برگه‌ی برنامه‌ریزی هم قابل چاپ است
  labelOnly?: boolean
  // قطعه‌ی سفارش اجرتی (سریال ۹۰۰xxx): در تب «اجرتی» نمایش داده می‌شود
  isRental?: boolean
  // قطعه‌ای که در ارسال مجدد فاکتور ویرایش‌شده اضافه یا عوض شده (تا چاپ لیبل)
  changeTag?: "جدید" | "ویرایش‌شده" | "اصلاح لیبل" | null
}

type OrderPiece = {
  productionItemId: string
  productName: string
  barcode?: string | null
  length: number | null
  width: number | null
  quantity: number
  recutNumber: number
  labelStatus: string
  inCuttingQueue: boolean
  currentStation: string
  exited: boolean
  exitNumber: number | null
  wasteCount: number
  wasteQty: number
  pendingWasteIds: string[]
}

type OrderPiecesGroup = {
  productionOrderId: string
  orderNumber?: string
  customerName?: string
  orderStatus?: string
  pieces: OrderPiece[]
}

type WasteRow = {
  wasteId: string
  createdAt: string
  quantity: number
  reason?: string | null
  notes?: string | null
  stationName?: string | null
  isReworked: boolean
  recutBarcode?: string | null
  canReturn?: boolean
  returnNote?: string | null
  inCuttingQueue: boolean
  itemStatus?: string | null
  productionItemId: string
  productName: string
  barcode?: string | null
  length: number | null
  width: number | null
  orderNumber?: string
  customerName?: string
  servicesText?: string
}

type AllPiece = {
  productionItemId: string
  productName: string
  barcode?: string | null
  length: number | null
  width: number | null
  quantity: number
  meterage?: number | null
  recutNumber: number
  notes?: string | null
  servicesText?: string
  pieceNumber?: string | number | null
  installationCode?: string | null
  labelStatus: string
  labelPrintCount: number
  labelReprintAllowed: boolean
  productionNumber?: string
  priority?: string
  orderNumber?: string
  customerName?: string
  orderDate?: string | null
  deliveryDate?: string | null
  itemStatus?: string
  currentStation?: string
  exited?: boolean
  exitNumber?: number | null
}

type SortKey =
  | "barcode"
  | "productName"
  | "length"
  | "width"
  | "quantity"
  | "meterage"
  | "customerName"
  | "orderNumber"
  | "priority"
  | "labelStatus"
  | "labelPrintCount"

type ViewKey =
  | "queue"
  | "rental"
  | "unprintedQueue"
  | "unprintedRental"
  | "waste"
  | "wasteReport"
  | "allPieces"
type ReportPaper = "A4" | "A5" | "A5L"

// وضعیت ثبت چاپ لیبل‌های پیش‌نمایش:
// idle = پیش‌نمایشی باز نیست | pending = پیش‌نمایش، هنوز چاپ نشده | saving = در حال ثبت
// done = بعد از بسته شدن پنجره‌ی چاپ ثبت شد | error = ثبت ناموفق بود
type LabelCommitState = "idle" | "pending" | "saving" | "done" | "error"

// ───────────── اندازه لیبل: ۹ سانتی‌متر عرض × ۶ سانتی‌متر ارتفاع (افقی) ─────────────
const LABEL_W_MM = 90
const LABEL_H_MM = 60

// ───────────── ثابت‌های قابل تنظیم لیبل (اگر روی کاغذ واقعی کم/زیاد بود، فقط اینها را عوض کنید) ─────────────
// فاصله‌ی بالای لیبل تا اولین خط تاریخ‌ها (هرچه بیشتر، تاریخ‌ها پایین‌تر می‌آیند)
const LABEL_PAD_TOP_MM = 4.5
// ارتفاع بلوک تاریخ‌ها؛ خط‌چین جداکننده دقیقاً زیر آن است (هرچه کمتر، خط‌چین بالاتر می‌رود)
const LABEL_TOP_BLOCK_MM = 14.5
// اندازه‌ی ردیف ابعاد (مثل 262 * 90=1) نسبت به فونت بقیه‌ی متن‌ها
const LABEL_DIMS_SCALE = 1.6

// ───────────── ثابت‌های بارکد لیبل ─────────────
// اندازه‌ی یک نقطه‌ی چاپگر: ۲۰۳dpi → حدود ۰.۱۲۵ میلی‌متر
const PRINTER_DOT_MM = 0.125
// فاصله‌ی شروع هر مدول بارکد: ۳ نقطه (۰.۳۷۵ میلی‌متر)
const BARCODE_MODULE_MM = 0.375
// میله‌ها به‌اندازه‌ی این مقدار باریک‌تر از مدولشان کشیده می‌شوند (۱ نقطه) تا پخش‌شدن حرارتیِ
// جوهر روی چاپگر (که میله را ضخیم می‌کند) جبران شود. اگر هنوز ضخیم بود: 0.25
// اگر بارکد خیلی کم‌رنگ/نازک شد: 0
const BARCODE_BAR_TRIM_MM = 0.125
// ارتفاع میله‌های بارکد
const BARCODE_HEIGHT_MM = 7
// حداکثر عرض بارکد (ستون چپ لیبل)؛ اگر بارکد بلندتر شد، مدول‌ها کوچک‌تر می‌شوند
const BARCODE_MAX_WIDTH_MM = 34

const MM_TO_PX = 96 / 25.4

// انتخاب اندازه‌ی کاغذ برگه‌ی برنامه‌ریزی در مرورگر ذخیره می‌شود
const REPORT_PAPER_KEY = "cuttingReportPaper"

const LABEL_REPRINT_REASONS = [
  "پارگی لیبل",
  "ناخوانا بودن لیبل",
  "اشتباه چاپی",
  "سایر",
] as const

const normalizeText = (value: string) => {
  if (!value) return ""
  return value
    .replace(/[\u200c\u200f\u200e]/g, "")
    .replace(/ي/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/ة/g, "ه")
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .toLowerCase()
    .trim()
}

// استخراج ضخامت‌ها از نام کالا: «10 میل»، «10میل»، «2.2 میل»، «لمینیت 6+6» (مجموع)
const extractThicknesses = (name: string): number[] => {
  const out: number[] = []
  for (const m of name.matchAll(/(\d+(?:\.\d+)?)\s*(?:میل|mm)/g)) {
    out.push(Number(m[1]))
  }
  for (const m of name.matchAll(/(\d+(?:\.\d+)?(?:\s*\+\s*\d+(?:\.\d+)?)+)/g)) {
    out.push(m[1].split("+").reduce((s, x) => s + Number(x), 0))
  }
  const lead = name.match(/^(\d+(?:\.\d+)?)(?![\d.])/)
  if (lead) out.push(Number(lead[1]))
  return out
}

const matchProductFilter = (productName: string, query: string) => {
  const name = normalizeText(productName || "")
  const q = normalizeText(query)
  if (!q) return true
  const thicknesses = extractThicknesses(name)

  return q.split(/\s+/).every((token) => {
    if (/^\d+(\.\d+)?$/.test(token)) {
      return thicknesses.includes(Number(token))
    }
    return name.includes(token)
  })
}

const splitServices = (text?: string | null): string[] => {
  if (!text) return []
  // هر خدمت در یک خط؛ فقط روی «خط جدید» جدا می‌شود چون خود عنوان خدمت می‌تواند + داشته باشد
  return text
    .split(/\n+/)
    .map((s) => s.trim())
    .filter(Boolean)
}

const formatFaDate = (dateStr?: string | null) => {
  if (!dateStr) return "—"
  try {
    return new Date(dateStr).toLocaleDateString("fa-IR")
  } catch {
    return "—"
  }
}

// تاریخ لیبل: ارقام لاتین و صفر پر مثل نمونه → 1405/07/04
const formatLabelDate = (dateStr?: string | null) => {
  if (!dateStr) return "—"
  try {
    return new Date(dateStr).toLocaleDateString("fa-IR-u-nu-latn", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    })
  } catch {
    return "—"
  }
}

// متن لیبل: ارقام لاتین (مثل نمونه) و ی/ک فارسی
const labelText = (v: unknown) =>
  String(v ?? "")
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/ي/g, "ی")
    .replace(/ك/g, "ک")
    .trim()

// بارکد را بدون متن می‌کشد و ارقام را به‌صورت HTML زیر آن می‌گذارد؛
// رقم اول و آخر دقیقاً زیر ابتدا و انتهای میله‌ها قرار می‌گیرند.
// عرض مدول بر حسب میلی‌متر و مضرب نقطه‌ی چاپگر تنظیم می‌شود، رندر crispEdges است،
// و هر میله کمی باریک‌تر از مدولش کشیده می‌شود تا پخش‌شدن جوهر حرارتی آن را ضخیم نکند.
const drawBarcode = (
  JsBarcode: any,
  svg: Element,
  value: string,
  opts: {
    moduleMm: number
    barTrimMm: number
    dotMm: number
    barHeightMm: number
    maxWidthMm: number
    fontPx: number
    fontWeight?: string
  }
) => {
  const s = svg as SVGSVGElement
  s.innerHTML = ""
  JsBarcode(s, value, {
    format: "CODE128",
    width: 1,
    height: 100,
    displayValue: false,
    margin: 0,
    background: "transparent",
    lineColor: "#000000",
  })
  // عرض خروجی JsBarcode با width=1 برابر تعداد کل مدول‌های بارکد است
  const units = parseFloat(s.getAttribute("width") || "0")
  if (!units) return

  // عرض مدول: مقدار دلخواه، ولی اگر بارکد بلند بود کم می‌شود؛ همیشه مضرب نقطه‌ی چاپگر (حداقل ۲ نقطه)
  const fitMm = opts.maxWidthMm / units
  const snapped =
    Math.floor(Math.min(opts.moduleMm, fitMm) / opts.dotMm + 1e-6) * opts.dotMm
  const moduleMm = Math.max(2 * opts.dotMm, snapped)
  const wMm = units * moduleMm
  const wPx = wMm * MM_TO_PX

  // باریک کردن میله‌ها (فقط از سمت راست هر میله، تا لبه‌ی چپ روی شبکه‌ی نقطه‌ها بماند).
  // فقط وقتی مدول حداقل ۳ نقطه است؛ برای مدول ۲ نقطه‌ای میله‌ها دست‌نخورده می‌مانند.
  const trimUnits =
    moduleMm >= 3 * opts.dotMm - 1e-6 ? opts.barTrimMm / moduleMm : 0
  if (trimUnits > 0) {
    s.querySelectorAll("rect").forEach((r) => {
      const wAttr = r.getAttribute("width") || ""
      if (wAttr.includes("%")) return // مستطیل پس‌زمینه
      const w = parseFloat(wAttr)
      if (!w || w <= trimUnits) return
      r.setAttribute("width", String(w - trimUnits))
    })
  }

  s.setAttribute("preserveAspectRatio", "none")
  s.setAttribute("shape-rendering", "crispEdges")
  s.style.display = "block"
  s.style.width = `${wMm}mm`
  s.style.height = `${opts.barHeightMm}mm`
  s.style.maxWidth = "none"

  const parent = s.parentElement
  if (!parent) return
  parent.querySelectorAll(".bc-digits").forEach((n) => n.remove())

  const digits = document.createElement("div")
  digits.className = "bc-digits"
  digits.dir = "ltr"
  digits.style.cssText = [
    "display:flex",
    "justify-content:space-between",
    `width:${wMm}mm`,
    "margin:0",
    "white-space:nowrap",
    "line-height:1.1",
    "overflow:hidden",
    "font-family:Arial,Helvetica,sans-serif",
    `font-weight:${opts.fontWeight || "400"}`,
    "color:#000",
  ].join(";")
  // همان ترازِ افقی SVG (چپ‌چین در لیبل، وسط‌چین در برگه)
  const cs = window.getComputedStyle(s)
  digits.style.marginLeft = cs.marginLeft
  digits.style.marginRight = cs.marginRight
  Array.from(value).forEach((ch) => {
    const sp = document.createElement("span")
    sp.textContent = ch
    digits.appendChild(sp)
  })
  parent.appendChild(digits)

  // اگر ارقام از عرض میله‌ها بیشتر شدند، فونت کم می‌شود
  let px = opts.fontPx
  digits.style.fontSize = `${px}px`
  while (digits.scrollWidth > wPx + 0.5 && px > 6) {
    px -= 0.5
    digits.style.fontSize = `${px}px`
  }
}

// چند سطر متن که هرکدام دقیقاً در یک سطر می‌مانند؛ فونت (مشترک بین سطرها) تا جایی کم می‌شود که همه جا شوند
function FitLines({
  lines,
  maxPt,
  minPt = 7,
  className,
}: {
  lines: string[]
  maxPt: number
  minPt?: number
  className?: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  const key = lines.join("|")

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    let size = maxPt
    el.style.fontSize = `${size}pt`
    const fits = () =>
      Array.from(el.children).every(
        (c) => (c as HTMLElement).scrollWidth <= (c as HTMLElement).clientWidth + 0.5
      )
    while (!fits() && size > minPt) {
      size -= 0.5
      el.style.fontSize = `${size}pt`
    }
  }, [key, maxPt, minPt])

  return (
    <div ref={ref} className={className} style={{ fontSize: `${maxPt}pt` }}>
      {lines.map((ln, i) => (
        <div
          key={i}
          style={{ whiteSpace: "nowrap", overflow: "hidden", lineHeight: 1.4 }}
        >
          {ln}
        </div>
      ))}
    </div>
  )
}

// یک سطر لیبل؛ متن همیشه در یک سطر می‌ماند (اگر جا نشد، افقی فشرده می‌شود نه ریز)
function FitLine({ text, className }: { text: string; className?: string }) {
  return (
    <div className={`fit-line ${className || ""}`}>
      <span className="fit-inner">{text}</span>
    </div>
  )
}

// بدنه‌ی لیبل: نام کالا، نام مشتری، ابعاد و خدمات همگی یک اندازه‌ی فونت مشترک دارند.
// اگر سطری از عرض ستون بلندتر باشد، همان سطر کمی فشرده می‌شود (ارتفاع حروف ثابت می‌ماند).
// فقط وقتی فشردگی از حد مجاز بیشتر شود یا ارتفاع کم بیاید، فونت همه کمی کوچک می‌شود.
function FitLabelBody({
  sig,
  maxPt,
  minPt = 9,
  minRatio = 0.62,
  children,
}: {
  sig: string
  maxPt: number
  minPt?: number
  minRatio?: number
  children: ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const lines = Array.from(el.querySelectorAll<HTMLElement>(".fit-line"))
    const boxes = Array.from(el.querySelectorAll<HTMLElement>(".fit-box"))
    let size = maxPt

    const apply = () => {
      el.style.setProperty("--fs", `${size}pt`)
      lines.forEach((l) => {
        const inner = l.firstElementChild as HTMLElement | null
        if (!inner) return
        inner.style.transform = "none"
        const natural = inner.offsetWidth || 1
        const ratio = Math.min(1, l.clientWidth / natural)
        inner.dataset.ratio = String(ratio)
        inner.style.transform = ratio < 1 ? `scaleX(${ratio})` : "none"
      })
    }
    const ok = () =>
      lines.every((l) => {
        const inner = l.firstElementChild as HTMLElement | null
        return !inner || Number(inner.dataset.ratio || 1) >= minRatio
      }) && boxes.every((b) => b.scrollHeight <= b.clientHeight + 1)

    apply()
    while (!ok() && size > minPt) {
      size -= 0.5
      apply()
    }
  }, [sig, maxPt, minPt, minRatio])

  return (
    <div
      ref={ref}
      className="label-body"
      style={{ ["--fs" as any]: `${maxPt}pt` }}
    >
      {children}
    </div>
  )
}

export default function CuttingPlanningPage() {
  const [items, setItems] = useState<CuttingItem[]>([])
  const [productNames, setProductNames] = useState<string[]>([])
  const [loading, setLoading] = useState(true)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [actionLoading, setActionLoading] = useState(false)

  const [productName, setProductName] = useState("")
  const [labelStatus, setLabelStatus] = useState("همه")
  const [priority, setPriority] = useState("همه")
  const [search, setSearch] = useState("")

  const [labels, setLabels] = useState<any[]>([])
  const [showLabelPreview, setShowLabelPreview] = useState(false)
  const [showReportPreview, setShowReportPreview] = useState(false)

  // ثبت چاپ لیبل‌ها: فقط بعد از بسته شدن پنجره‌ی چاپ ثبت می‌شود، نه با دیدن پیش‌نمایش
  const [labelCommitState, setLabelCommitState] =
    useState<LabelCommitState>("idle")
  const labelCommitIdsRef = useRef<string[]>([])

  // اندازه‌ی کاغذ برگه‌ی برنامه‌ریزی: A4 عمودی / A5 عمودی / A5 افقی
  const [reportPaper, setReportPaper] = useState<ReportPaper>("A4")

  const [showReprintModal, setShowReprintModal] = useState(false)
  const [reprintMode, setReprintMode] = useState<"simple" | "waste">("simple")
  const [wasteReason, setWasteReason] = useState("")
  const [wasteDepartment, setWasteDepartment] = useState<"تولید" | "اداری">(
    "تولید"
  )
  const [wastePerson, setWastePerson] = useState("")
  const [labelReprintReason, setLabelReprintReason] =
    useState<string>("پارگی لیبل")

  // چاپ مستقیم لیبل با QZ Tray روی پرینتر لیبل (فقط کاربر تعیین‌شده در تنظیمات سرور)
  const [qzLabelPrinter, setQzLabelPrinter] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const res = await fetch("/api/print/config")
        if (!res.ok) return
        const data = await res.json().catch(() => ({}))
        if (!data.enabled || !data.labelPrinter) return
        if (await qzAvailable()) {
          if (!cancelled) setQzLabelPrinter(data.labelPrinter)
        }
      } catch {}
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const [sortKey, setSortKey] = useState<SortKey>("orderNumber")
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc")

  // تب‌ها: «صف برش»، «اجرتی» و «ضایعات / برش مجدد»
  const [view, setView] = useState<ViewKey>("queue")
  const [wastes, setWastes] = useState<WasteRow[]>([])
  const [wasteLoading, setWasteLoading] = useState(false)
  const [wasteSelected, setWasteSelected] = useState<string[]>([])
  const [wasteStatus, setWasteStatus] = useState("منتظر برش مجدد")
  // گزارش کامل ضایعات (شامل برش‌مجددشده‌ها) برای تب جداگانه
  const [reportWastes, setReportWastes] = useState<WasteRow[]>([])
  const [reportWasteLoading, setReportWasteLoading] = useState(false)

  // تب «همه قطعات»: جستجو در همه سفارش‌ها و قطعات برای چاپ مجدد لیبل
  const [allPieceQ, setAllPieceQ] = useState("")
  const [allPieces, setAllPieces] = useState<AllPiece[]>([])
  const [allPiecesLoading, setAllPiecesLoading] = useState(false)
  const [allPieceSelected, setAllPieceSelected] = useState<string[]>([])
  const [allPiecesSearched, setAllPiecesSearched] = useState(false)
  const allPieceTimerRef = useRef<any>(null)
  const allPieceReqRef = useRef(0)

  // فرم ثبت ضایعات با بارکد (حتی بعد از خروج از صف برش)
  const [wasteBarcode, setWasteBarcode] = useState("")
  const [wasteQty, setWasteQty] = useState("1")
  const [wasteRegReason, setWasteRegReason] = useState("")
  const [wasteRegDept, setWasteRegDept] = useState<"تولید" | "اداری">("تولید")
  const [wasteRegPerson, setWasteRegPerson] = useState("")
  // فقط قطعات جدید/ویرایش‌شده‌ی ارسال مجدد
  const [changeOnly, setChangeOnly] = useState(false)
  // جستجوی سفارش در تب ضایعات (بدون بارکد)
  const [showOrderSearch, setShowOrderSearch] = useState(true)
  const [orderQ, setOrderQ] = useState("")
  const [orderSearching, setOrderSearching] = useState(false)
  const [orderResults, setOrderResults] = useState<OrderPiecesGroup[] | null>(null)
  const [piecePick, setPiecePick] = useState<Record<string, number>>({})
  const [pieceAutoRecut, setPieceAutoRecut] = useState(true)

  useEffect(() => {
    fetchData()
  }, [])

  // بازیابی آخرین اندازه‌ی کاغذ انتخاب‌شده
  useEffect(() => {
    try {
      const v = localStorage.getItem(REPORT_PAPER_KEY)
      if (v === "A4" || v === "A5" || v === "A5L") setReportPaper(v)
    } catch {
      // ignore
    }
  }, [])

  const changeReportPaper = (v: ReportPaper) => {
    setReportPaper(v)
    try {
      localStorage.setItem(REPORT_PAPER_KEY, v)
    } catch {
      // ignore
    }
  }

  // عوض کردن تب؛ انتخاب‌ها پاک می‌شوند تا چاپ اشتباهی از تب دیگر انجام نشود
  const switchView = (v: ViewKey) => {
    setView(v)
    setSelectedIds([])
    setAllPieceSelected([])
  }

  // بستن پیش‌نمایش لیبل (بدون چاپ چیزی ثبت نمی‌شود)
  const closeLabelPreview = () => {
    setShowLabelPreview(false)
    setLabelCommitState("idle")
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return
      if (showReprintModal) {
        setShowReprintModal(false)
        return
      }
      if (showLabelPreview) {
        setShowLabelPreview(false)
        setLabelCommitState("idle")
        return
      }
      if (showReportPreview) {
        setShowReportPreview(false)
        return
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [showReprintModal, showLabelPreview, showReportPreview])

  // ثبت چاپ لیبل‌ها بعد از بسته شدن پنجره‌ی چاپ مرورگر (چه با دکمه‌ی «چاپ» و چه با Ctrl+P)
  const commitLabelPrint = async () => {
    const ids = labelCommitIdsRef.current
    if (ids.length === 0) return
    setLabelCommitState("saving")
    try {
      const res = await fetch("/api/production/cutting/labels", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productionItemIds: ids, action: "mark-printed" }),
      })
      if (!res.ok) throw new Error("خطا در ثبت چاپ")
      setLabelCommitState("done")
      await fetchData()
      setAllPieces((prev) =>
        prev.map((p) =>
          ids.includes(p.productionItemId) &&
          (p.labelStatus === "چاپ‌نشده" ||
            p.labelStatus === "مجاز چاپ مجدد" ||
            p.labelReprintAllowed)
            ? {
                ...p,
                labelStatus: "چاپ‌شده",
                labelPrintCount: (p.labelPrintCount || 0) + 1,
                labelReprintAllowed: false,
              }
            : p
        )
      )
    } catch (e) {
      console.error(e)
      setLabelCommitState("error")
    }
  }

  // اگر پنجره‌ی چاپ لغو شده یا لیبل واقعاً چاپ نشده، ثبت چاپ برمی‌گردد
  const undoLabelCommit = async () => {
    if (
      !confirm(
        "ثبت چاپ این لیبل‌ها لغو شود؟ (فقط وقتی انجام بده که لیبل‌ها واقعاً چاپ نشده‌اند)"
      )
    )
      return
    const ids = labelCommitIdsRef.current
    try {
      setLabelCommitState("saving")
      const res = await fetch("/api/production/cutting/labels", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productionItemIds: ids,
          action: "unmark-printed",
        }),
      })
      if (!res.ok) throw new Error("خطا در لغو ثبت چاپ")
      setLabelCommitState("pending")
      await fetchData()
      setAllPieces((prev) =>
        prev.map((p) => {
          if (!ids.includes(p.productionItemId) || p.labelStatus !== "چاپ‌شده")
            return p
          const newCount = Math.max(0, (p.labelPrintCount || 1) - 1)
          return {
            ...p,
            labelPrintCount: newCount,
            labelStatus: newCount > 0 ? "مجاز چاپ مجدد" : "چاپ‌نشده",
            labelReprintAllowed: newCount > 0,
          }
        })
      )
    } catch (e) {
      console.error(e)
      alert("لغو ثبت چاپ انجام نشد")
      setLabelCommitState("done")
    }
  }

  useEffect(() => {
    if (!showLabelPreview || labelCommitState !== "pending") return
    const onAfterPrint = () => {
      void commitLabelPrint()
    }
    window.addEventListener("afterprint", onAfterPrint)
    return () => window.removeEventListener("afterprint", onAfterPrint)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showLabelPreview, labelCommitState])

  const loadJsBarcode = (onReady: () => void) => {
    // @ts-ignore
    if (window.JsBarcode) {
      onReady()
      return
    }
    const scriptId = "jsbarcode-script"
    const existing = document.getElementById(scriptId)
    if (existing) {
      existing.addEventListener("load", onReady)
      setTimeout(onReady, 200)
      return
    }
    const script = document.createElement("script")
    script.id = scriptId
    script.src =
      "https://cdn.jsdelivr.net/npm/jsbarcode@3.11.6/dist/JsBarcode.all.min.js"
    script.onload = onReady
    document.body.appendChild(script)
  }

  // بارکد لیبل‌ها
  useEffect(() => {
    if (!showLabelPreview || labels.length === 0) return
    let cancelled = false

    const draw = () => {
      if (cancelled) return
      // @ts-ignore
      const JsBarcode = window.JsBarcode
      if (!JsBarcode) return
      labels.forEach((label, idx) => {
        if (!label.barcode) return
        const el = document.getElementById(
          `barcode-${label.productionItemId}-${idx}`
        )
        if (!el) return
        try {
          drawBarcode(JsBarcode, el, String(label.barcode), {
            moduleMm: BARCODE_MODULE_MM,
            barTrimMm: BARCODE_BAR_TRIM_MM,
            dotMm: PRINTER_DOT_MM,
            barHeightMm: BARCODE_HEIGHT_MM,
            maxWidthMm: BARCODE_MAX_WIDTH_MM,
            fontPx: 18,
            fontWeight: "400",
          })
        } catch (e) {
          console.error("barcode error", e)
        }
      })
    }

    loadJsBarcode(() => {
      setTimeout(draw, 50)
      setTimeout(draw, 250)
    })

    return () => {
      cancelled = true
    }
  }, [showLabelPreview, labels])

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"))
    } else {
      setSortKey(key)
      setSortDir("asc")
    }
  }

  const sortIndicator = (key: SortKey) => {
    if (sortKey !== key) return " ↕"
    return sortDir === "asc" ? " ↑" : " ↓"
  }

  // اگر متن فیلتر دقیقاً یکی از نام‌های کالا باشد (مثلاً انتخاب از لیست)، فقط همان کالا نمایش داده می‌شود؛
  // وگرنه همان جستجوی کلمه‌به‌کلمه‌ی قبلی (مثل «4» یا «آینه 4 میل») انجام می‌شود.
  const exactProductNames = useMemo(
    () =>
      new Set(
        productNames.map((n) => normalizeText(n).replace(/\s+/g, " "))
      ),
    [productNames]
  )

  const matchProduct = useCallback(
    (name: string, query: string) => {
      const q = normalizeText(query).replace(/\s+/g, " ")
      if (q && exactProductNames.has(q)) {
        return normalizeText(name).replace(/\s+/g, " ") === q
      }
      return matchProductFilter(name, query)
    },
    [exactProductNames]
  )

  // تب‌های «چاپ‌نشده»: همان صف برش / اجرتی ولی فقط قطعاتی که لیبلشان هنوز چاپ نشده
  const isUnprintedView = view === "unprintedQueue" || view === "unprintedRental"
  const isRentalView = view === "rental" || view === "unprintedRental"

  // تعداد قطعات هر تب (برای نمایش روی دکمه‌ی تب)
  const queueCount = useMemo(
    () => items.filter((i) => !i.isRental).length,
    [items]
  )
  const rentalCount = useMemo(
    () => items.filter((i) => !!i.isRental).length,
    [items]
  )
  const unprintedQueueCount = useMemo(
    () => items.filter((i) => !i.isRental && i.labelStatus === "چاپ‌نشده").length,
    [items]
  )
  const unprintedRentalCount = useMemo(
    () => items.filter((i) => !!i.isRental && i.labelStatus === "چاپ‌نشده").length,
    [items]
  )

  const filtered = useMemo(() => {
    // تب «اجرتی» فقط سفارش‌های اجرتی را نشان می‌دهد و «صف برش» فقط بقیه را
    let list = items.filter((i) =>
      view === "rental" || view === "unprintedRental" ? !!i.isRental : !i.isRental
    )
    const qProduct = productName
    const qSearch = normalizeText(search)

    if (qProduct.trim()) {
      list = list.filter((i) => matchProduct(i.productName || "", qProduct))
    }
    // در تب‌های چاپ‌نشده، وضعیت برچسب همیشه «چاپ‌نشده» است
    const statusFilter = isUnprintedView ? "چاپ‌نشده" : labelStatus
    if (statusFilter !== "همه") {
      list = list.filter((i) => i.labelStatus === statusFilter)
    }
    if (changeOnly) {
      list = list.filter((i) => !!i.changeTag)
    }
    if (priority !== "همه") {
      list = list.filter((i) => (i.priority || "عادی") === priority)
    }
    if (qSearch) {
      list = list.filter(
        (i) =>
          normalizeText(i.customerName || "").includes(qSearch) ||
          normalizeText(i.orderNumber || "").includes(qSearch) ||
          normalizeText(i.barcode || "").includes(qSearch) ||
          matchProductFilter(i.productName || "", search)
      )
    }

    const dir = sortDir === "asc" ? 1 : -1
    list.sort((a, b) => {
      const num = (v: number | null | undefined) =>
        v == null || Number.isNaN(Number(v)) ? 0 : Number(v)
      switch (sortKey) {
        case "barcode":
          return (
            dir *
            String(a.barcode || "").localeCompare(String(b.barcode || ""), "fa", {
              numeric: true,
            })
          )
        case "productName":
          return (
            dir *
            (a.productName || "").localeCompare(b.productName || "", "fa")
          )
        case "length":
          return dir * (num(a.length) - num(b.length))
        case "width":
          return dir * (num(a.width) - num(b.width))
        case "quantity":
          return dir * (num(a.quantity) - num(b.quantity))
        case "meterage":
          return dir * (num(a.meterage) - num(b.meterage))
        case "customerName":
          return (
            dir *
            (a.customerName || "").localeCompare(b.customerName || "", "fa")
          )
        case "orderNumber":
          return (
            dir *
            String(a.orderNumber || "").localeCompare(
              String(b.orderNumber || ""),
              "fa",
              { numeric: true }
            )
          )
        case "priority":
          return dir * (a.priority || "").localeCompare(b.priority || "", "fa")
        case "labelStatus":
          return (
            dir *
            (a.labelStatus || "").localeCompare(b.labelStatus || "", "fa")
          )
        case "labelPrintCount":
          return dir * (num(a.labelPrintCount) - num(b.labelPrintCount))
        default:
          return 0
      }
    })

    return list
  }, [
    items,
    view,
    productName,
    labelStatus,
    changeOnly,
    priority,
    search,
    sortKey,
    sortDir,
    matchProduct,
  ])

  const changedCount = useMemo(
    () => items.filter((i) => !!i.changeTag).length,
    [items]
  )

  // در تب «اجرتی» هر قطعه‌ی انتخاب‌شده (با اجرت برش یا بدون آن) وارد برگه‌ی برنامه‌ریزی می‌شود؛
  // در بقیه‌ی تب‌ها قطعات «فقط لیبل» همچنان حذف می‌شوند.
  const reportRows = useMemo(
    () =>
      filtered.filter(
        (i) =>
          selectedIds.includes(i.productionItemId) &&
          (isRentalView || !i.labelOnly)
      ),
    [filtered, selectedIds, isRentalView]
  )

  const totalQuantity = useMemo(
    () => reportRows.reduce((s, r) => s + (Number(r.quantity) || 0), 0),
    [reportRows]
  )
  const totalMeterage = useMemo(
    () => reportRows.reduce((s, r) => s + (Number(r.meterage) || 0), 0),
    [reportRows]
  )

  const reportTitleProduct =
    productName.trim() || (reportRows[0]?.productName ?? "همه کالاها")

  const todayFa = new Date().toLocaleDateString("fa-IR")

  // بارکد برگه برنامه‌ریزی
  useEffect(() => {
    if (!showReportPreview || reportRows.length === 0) return
    let cancelled = false

    const draw = () => {
      if (cancelled) return
      // @ts-ignore
      const JsBarcode = window.JsBarcode
      if (!JsBarcode) return
      reportRows.forEach((row) => {
        if (!row.barcode) return
        const el = document.getElementById(
          `report-barcode-${row.productionItemId}`
        )
        if (!el) return
        try {
          el.innerHTML = ""
          JsBarcode(el, String(row.barcode), {
            format: "CODE128",
            width: 1,
            height: 26,
            displayValue: true,
            fontSize: 10,
            textMargin: 1,
            margin: 0,
          })
        } catch {}
      })
    }

    loadJsBarcode(() => {
      setTimeout(draw, 80)
      setTimeout(draw, 250)
    })

    return () => {
      cancelled = true
    }
  }, [showReportPreview, reportRows])

  // ───────────── ضایعات / برش مجدد ─────────────
  const wasteStatusOf = (w: WasteRow) =>
    w.inCuttingQueue ? "در صف برش" : "منتظر برش مجدد"

  const filteredWastes = useMemo(() => {
    const qSearch = normalizeText(search)
    return wastes.filter((w) => {
      if (productName.trim() && !matchProduct(w.productName || "", productName))
        return false
      if (wasteStatus !== "همه" && wasteStatusOf(w) !== wasteStatus) return false
      if (qSearch) {
        const hit =
          normalizeText(w.customerName || "").includes(qSearch) ||
          normalizeText(w.orderNumber || "").includes(qSearch) ||
          normalizeText(w.barcode || "").includes(qSearch) ||
          normalizeText(w.recutBarcode || "").includes(qSearch) ||
          matchProductFilter(w.productName || "", search)
        if (!hit) return false
      }
      return true
    })
  }, [wastes, productName, search, wasteStatus, matchProduct])

  const selectableWastes = useMemo(
    () => filteredWastes.filter((w) => !w.inCuttingQueue),
    [filteredWastes]
  )

  const filteredReportWastes = useMemo(() => {
    const qSearch = normalizeText(search)
    return reportWastes.filter((w) => {
      if (productName.trim() && !matchProduct(w.productName || "", productName))
        return false
      if (qSearch) {
        const hit =
          normalizeText(w.customerName || "").includes(qSearch) ||
          normalizeText(w.orderNumber || "").includes(qSearch) ||
          normalizeText(w.barcode || "").includes(qSearch) ||
          normalizeText(w.recutBarcode || "").includes(qSearch) ||
          normalizeText(w.reason || "").includes(qSearch) ||
          matchProductFilter(w.productName || "", search)
        if (!hit) return false
      }
      return true
    })
  }, [reportWastes, productName, search, matchProduct])

  const fetchReportWastes = async () => {
    try {
      setReportWasteLoading(true)
      const res = await fetch("/api/production/cutting/waste?all=1", {
        cache: "no-store",
      })
      if (!res.ok) throw new Error("خطا در دریافت")
      const data = await res.json()
      setReportWastes(data.items || [])
    } catch (error) {
      console.error(error)
      alert("خطا در بارگذاری گزارش ضایعات")
    } finally {
      setReportWasteLoading(false)
    }
  }

  const fetchWastes = async () => {
    try {
      setWasteLoading(true)
      const res = await fetch("/api/production/cutting/waste", {
        cache: "no-store",
      })
      if (!res.ok) throw new Error("خطا در دریافت")
      const data = await res.json()
      setWastes(data.items || [])
      setWasteSelected([])
    } catch (error) {
      console.error(error)
      alert("خطا در بارگذاری تاریخچه ضایعات")
    } finally {
      setWasteLoading(false)
    }
  }

  const fetchAllPieces = async (query?: string) => {
    const q = (query ?? allPieceQ).trim()
    const reqId = ++allPieceReqRef.current
    try {
      setAllPiecesLoading(true)
      setAllPiecesSearched(true)
      const res = await fetch(
        `/api/production/cutting/all-pieces?q=${encodeURIComponent(q)}`,
        { cache: "no-store" }
      )
      if (!res.ok) throw new Error("خطا در جستجو")
      const data = await res.json()
      // اگر در این فاصله جستجوی جدیدتری زده شده، نتیجه‌ی قدیمی را نادیده بگیر
      if (reqId !== allPieceReqRef.current) return
      setAllPieces(data.items || [])
      setAllPieceSelected([])
    } catch (error) {
      if (reqId !== allPieceReqRef.current) return
      console.error(error)
      alert("خطا در جستجوی قطعات")
    } finally {
      if (reqId === allPieceReqRef.current) setAllPiecesLoading(false)
    }
  }

  // جستجوی زنده هنگام تایپ (با کمی تاخیر تا برای هر حرف درخواست جدا نرود)
  const onAllPieceQChange = (value: string) => {
    setAllPieceQ(value)
    if (allPieceTimerRef.current) clearTimeout(allPieceTimerRef.current)
    allPieceTimerRef.current = setTimeout(() => {
      void fetchAllPieces(value)
    }, 350)
  }

  const toggleAllPieceSelect = (id: string) => {
    setAllPieceSelected((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    )
  }

  const toggleAllPiecesAll = () => {
    if (allPieces.length > 0 && allPieceSelected.length === allPieces.length) {
      setAllPieceSelected([])
    } else {
      setAllPieceSelected(allPieces.map((p) => p.productionItemId))
    }
  }

  useEffect(() => {
    if (view === "waste") fetchWastes()
    if (view === "wasteReport") fetchReportWastes()
    if (view === "allPieces") fetchAllPieces()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view])

  const toggleWasteSelect = (id: string) => {
    setWasteSelected((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    )
  }

  const toggleWasteAll = () => {
    if (
      selectableWastes.length > 0 &&
      selectableWastes.every((w) => wasteSelected.includes(w.wasteId))
    ) {
      setWasteSelected([])
    } else {
      setWasteSelected(selectableWastes.map((w) => w.wasteId))
    }
  }

  const submitRecut = async () => {
    if (wasteSelected.length === 0) {
      alert("حداقل یک مورد را انتخاب کنید")
      return
    }
    if (
      !confirm(
        `برای ${wasteSelected.length} مورد، برش مجدد با بارکد جدید ثبت شود؟`
      )
    )
      return
    try {
      setActionLoading(true)
      const res = await fetch("/api/production/cutting/recut", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ wasteIds: wasteSelected }),
      })
      const data = await res.json()
      if (!res.ok) {
        alert(data.error || "خطا در ثبت برش مجدد")
        return
      }
      alert(data.message || "برش مجدد ثبت شد")
      setWasteSelected([])
      await fetchData()
      setView("queue")
    } catch (error) {
      console.error(error)
      alert("خطا در ارتباط با سرور")
    } finally {
      setActionLoading(false)
    }
  }

  const returnWaste = async (w: WasteRow) => {
    if (
      !confirm(
        `ضایعات قطعه با بارکد «${w.barcode || "—"}» برگشت داده شود و قطعه به تولید برگردد؟`
      )
    )
      return
    try {
      setActionLoading(true)
      const res = await fetch("/api/production/cutting/waste/return", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ wasteId: w.wasteId }),
      })
      const data = await res.json()
      if (!res.ok) {
        alert(data.error || "خطا در برگشت ضایعات")
        return
      }
      alert(data.message || "ضایعات برگشت داده شد")
      await fetchReportWastes()
    } catch (e) {
      console.error(e)
      alert("خطا در ارتباط با سرور")
    } finally {
      setActionLoading(false)
    }
  }

  // همه فیلترها سمت کلاینت انجام می‌شود؛ سرور همیشه لیست کامل را برمی‌گرداند

  const searchOrderPieces = async () => {
    const q = orderQ.trim()
    if (q.length < 2) {
      alert("حداقل ۲ حرف از شماره سفارش، نام مشتری یا بارکد را بنویسید")
      return
    }
    try {
      setOrderSearching(true)
      const res = await fetch(
        `/api/production/cutting/order-pieces?q=${encodeURIComponent(q)}`,
        { cache: "no-store" }
      )
      const data = await res.json()
      if (!res.ok) {
        alert(data.error || "خطا در جستجو")
        return
      }
      setOrderResults(data.orders || [])
      setPiecePick({})
    } catch (e) {
      console.error(e)
      alert("خطا در ارتباط با سرور")
    } finally {
      setOrderSearching(false)
    }
  }

  const togglePiecePick = (pc: OrderPiece) => {
    setPiecePick((prev) => {
      const next = { ...prev }
      if (next[pc.productionItemId]) delete next[pc.productionItemId]
      else next[pc.productionItemId] = pc.quantity || 1
      return next
    })
  }

  const submitPieceWaste = async () => {
    const picked = Object.entries(piecePick).filter(([, q]) => Number(q) > 0)
    if (picked.length === 0) {
      alert("حداقل یک قطعه را انتخاب کنید")
      return
    }
    if (!wasteRegReason.trim()) {
      alert("علت ضایعات الزامی است (در فرم «ثبت ضایعات با بارکد» بالا بنویسید)")
      return
    }
    if (!wasteRegPerson.trim()) {
      alert("شخص مسبب الزامی است (در فرم بالا بنویسید)")
      return
    }
    if (
      !confirm(
        pieceAutoRecut
          ? `ضایعات ${picked.length} قطعه ثبت و همان لحظه به صف برش (با بارکد جدید) برگردانده شود؟`
          : `ضایعات ${picked.length} قطعه ثبت شود؟`
      )
    )
      return
    try {
      setActionLoading(true)
      const res = await fetch("/api/production/cutting/waste", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: picked.map(([productionItemId, quantity]) => ({
            productionItemId,
            quantity: Number(quantity),
          })),
          reason: wasteRegReason.trim(),
          department: wasteRegDept,
          responsiblePerson: wasteRegPerson.trim(),
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        alert(data.error || "خطا در ثبت ضایعات")
        return
      }
      let msg = data.message || "ضایعات ثبت شد"
      if (pieceAutoRecut && Array.isArray(data.wasteIds) && data.wasteIds.length) {
        const r2 = await fetch("/api/production/cutting/recut", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ wasteIds: data.wasteIds }),
        })
        const d2 = await r2.json()
        if (r2.ok) {
          msg += "\n" + (d2.message || "برش مجدد ثبت شد")
          if (Array.isArray(d2.skipped) && d2.skipped.length) {
            msg += "\n" + d2.skipped.map((s: any) => `• ${s.why}`).join("\n")
          }
        } else {
          msg += "\nبرش مجدد انجام نشد: " + (d2.error || "")
          if (Array.isArray(d2.skipped) && d2.skipped.length) {
            msg += "\n" + d2.skipped.map((s: any) => `• ${s.why}`).join("\n")
          }
        }
      }
      alert(msg)
      setPiecePick({})
      await Promise.all([fetchWastes(), fetchData(), searchOrderPieces()])
    } catch (e) {
      console.error(e)
      alert("خطا در ارتباط با سرور")
    } finally {
      setActionLoading(false)
    }
  }

  const submitRegisterWaste = async () => {
    if (!wasteBarcode.trim()) {
      alert("بارکد را وارد کنید")
      return
    }
    if (!wasteRegReason.trim()) {
      alert("علت ضایعات الزامی است")
      return
    }
    if (!wasteRegPerson.trim()) {
      alert("شخص مسبب الزامی است")
      return
    }
    try {
      setActionLoading(true)
      const res = await fetch("/api/production/cutting/waste", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          barcode: wasteBarcode.trim(),
          quantity: Number(wasteQty) || 1,
          reason: wasteRegReason.trim(),
          department: wasteRegDept,
          responsiblePerson: wasteRegPerson.trim(),
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        alert(data.error || "خطا در ثبت ضایعات")
        return
      }
      alert(data.message || "ثبت شد")
      setWasteBarcode("")
      setWasteQty("1")
      setWasteRegReason("")
      setWasteRegPerson("")
      await fetchWastes()
    } catch (e) {
      console.error(e)
      alert("خطا در ارتباط با سرور")
    } finally {
      setActionLoading(false)
    }
  }

  const fetchData = async () => {
    try {
      setLoading(true)
      const res = await fetch("/api/production/cutting", { cache: "no-store" })
      if (!res.ok) throw new Error("خطا در دریافت")
      const data = await res.json()
      const loadedItems = data.items || []
      setItems(loadedItems)
      const names = data.productNames || []
      const counts = new Map<string, number>()
      for (const it of loadedItems) {
        const n = String(it.productName || "")
        counts.set(n, (counts.get(n) || 0) + 1)
      }
      const sortedNames = [...names].sort((a, b) => {
        const ca = counts.get(String(a)) || 0
        const cb = counts.get(String(b)) || 0
        if (cb !== ca) return cb - ca
        return String(a).localeCompare(String(b), "fa")
      })
      setProductNames(sortedNames)
      setSelectedIds([])
    } catch (error) {
      console.error(error)
      alert("خطا در بارگذاری لیست برش")
    } finally {
      setLoading(false)
    }
  }

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    )
  }

  const toggleSelectAll = () => {
    if (selectedIds.length === filtered.length) setSelectedIds([])
    else setSelectedIds(filtered.map((i) => i.productionItemId))
  }

  // فقط پیش‌نمایش لیبل‌ها را می‌گیرد؛ وضعیت قطعات تا وقتی واقعاً چاپ نشده تغییر نمی‌کند
  const printLabels = async () => {
    if (selectedIds.length === 0) {
      alert("حداقل یک مورد را انتخاب کنید")
      return
    }
    try {
      setActionLoading(true)
      const res = await fetch("/api/production/cutting/labels", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productionItemIds: selectedIds,
          action: "print",
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        alert(data.error || "خطا در چاپ")
        return
      }
      const newLabels = (data.labels || []).map((l: any) => {
        const src = items.find(
          (i: any) => i.productionItemId === l.productionItemId
        )
        return {
          ...l,
          servicesText: l.servicesText || src?.servicesText || "",
          installationCode:
            l.installationCode || src?.installationCode || null,
        }
      })
      setLabels(newLabels)
      // قطعاتی که اگر این پیش‌نمایش چاپ شود «چاپ‌شده» ثبت می‌شوند
      labelCommitIdsRef.current = Array.from(
        new Set<string>(newLabels.map((l: any) => String(l.productionItemId)))
      )
      setLabelCommitState("pending")
      setShowLabelPreview(true)
    } catch (error) {
      console.error(error)
      alert("خطا در ارتباط با سرور")
    } finally {
      setActionLoading(false)
    }
  }

  const printAllPieceLabels = async () => {
    const rows = allPieces.filter((p) =>
      allPieceSelected.includes(p.productionItemId)
    )
    if (rows.length === 0) {
      alert("حداقل یک مورد را انتخاب کنید")
      return
    }
    const ids = rows.map((p) => p.productionItemId)
    const needPermit = rows.filter(
      (p) =>
        !(
          p.labelStatus === "چاپ‌نشده" ||
          p.labelStatus === "مجاز چاپ مجدد" ||
          p.labelReprintAllowed
        )
    )
    try {
      setActionLoading(true)
      if (needPermit.length > 0) {
        if (
          !confirm(
            `${needPermit.length} قطعه قبلاً چاپ شده است. اجازه چاپ مجدد ثبت و پیش‌نمایش لیبل باز شود؟`
          )
        )
          return
        const permitRes = await fetch("/api/production/cutting/labels", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            productionItemIds: needPermit.map((p) => p.productionItemId),
            action: "allow-reprint",
            mode: "simple",
            labelReason: "چاپ مجدد لیبل",
          }),
        })
        const permitData = await permitRes.json()
        if (!permitRes.ok) {
          alert(permitData.error || "خطا در اجازه چاپ مجدد")
          return
        }
      }
      const res = await fetch("/api/production/cutting/labels", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productionItemIds: ids, action: "print" }),
      })
      const data = await res.json()
      if (!res.ok) {
        alert(data.error || "خطا در چاپ")
        return
      }
      const newLabels = (data.labels || []).map((l: any) => {
        const src = rows.find((p) => p.productionItemId === l.productionItemId)
        return {
          ...l,
          servicesText: l.servicesText || src?.servicesText || "",
          installationCode:
            l.installationCode || src?.installationCode || null,
        }
      })
      setLabels(newLabels)
      labelCommitIdsRef.current = Array.from(
        new Set<string>(newLabels.map((l: any) => String(l.productionItemId)))
      )
      setLabelCommitState("pending")
      setShowLabelPreview(true)
    } catch (error) {
      console.error(error)
      alert("خطا در ارتباط با سرور")
    } finally {
      setActionLoading(false)
    }
  }

  const openReprintModal = () => {
    if (selectedIds.length === 0) {
      alert("حداقل یک مورد را انتخاب کنید")
      return
    }
    setReprintMode("simple")
    setWasteReason("")
    setWasteDepartment("تولید")
    setWastePerson("")
    setLabelReprintReason("پارگی لیبل")
    setShowReprintModal(true)
  }

  const submitReprint = async () => {
    if (selectedIds.length === 0) {
      alert("حداقل یک قلم انتخاب کنید")
      return
    }
    if (reprintMode === "waste") {
      if (!wasteReason.trim()) {
        alert("علت ضایعات را وارد کنید")
        return
      }
      if (!wastePerson.trim()) {
        alert("شخص مسبب را وارد کنید")
        return
      }
    }
    try {
      setActionLoading(true)
      const res = await fetch("/api/production/cutting/labels", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productionItemIds: selectedIds,
          action: "allow-reprint",
          mode: reprintMode,
          labelReason:
            reprintMode === "simple" ? labelReprintReason : undefined,
          reason: reprintMode === "waste" ? wasteReason.trim() : undefined,
          department: reprintMode === "waste" ? wasteDepartment : undefined,
          responsiblePerson:
            reprintMode === "waste" ? wastePerson.trim() : undefined,
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        alert(data.error || "خطا")
        return
      }
      alert(data.message || "اجازه چاپ مجدد ثبت شد")
      setShowReprintModal(false)
      setWasteReason("")
      setWastePerson("")
      setLabelReprintReason("پارگی لیبل")
      setSelectedIds([])
      await fetchData()
      if (reprintMode === "waste") {
        // ضایعات واقعی در تب ضایعات هم دیده می‌شود
        // setView("waste")
      }
    } catch (error) {
      console.error(error)
      alert("خطا در ارتباط با سرور")
    } finally {
      setActionLoading(false)
    }
  }

  const handlePrintBrowser = () => window.print()

  /** چاپ مستقیم لیبل‌ها با QZ Tray روی پرینتر لیبل — بدون پنجره‌ی چاپ مرورگر */
  const printLabelsViaQz = async () => {
    if (!qzLabelPrinter) return
    const styles = Array.from(document.querySelectorAll("style"))
      .map((s) => s.outerHTML)
      .join("")
    const rootEl = document.querySelector(".label-print-root")
    if (!rootEl) {
      alert("پیش‌نمایش لیبل پیدا نشد")
      return
    }
    const html = `<!DOCTYPE html><html dir="rtl"><head><meta charset="utf-8">${styles}</head><body>${rootEl.outerHTML}</body></html>`
    try {
      const res = await fetch("/api/print/render-pdf", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          html,
          pageWmm: LABEL_H_MM,
          pageHmm: LABEL_W_MM,
        }),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new Error(data.error || "خطا در ساخت PDF لیبل")
      }
      const pdf = await res.blob()
      await qzPrintPdf(pdf, qzLabelPrinter)
      await commitLabelPrint()
    } catch (e: any) {
      console.error(e)
      alert(
        `${e?.message || "چاپ مستقیم انجام نشد"}\n\nپنجره‌ی چاپ مرورگر باز می‌شود؛ از همان‌جا چاپ کن.`
      )
      window.print()
    }
  }

  const exportReportExcel = () => {
    if (reportRows.length === 0) {
      alert("ردیفی برای خروجی نیست")
      return
    }
    const headers = [
      "ردیف",
      "بارکد",
      "کد نصب",
      "سفارش",
      "تاریخ سفارش",
      "تاریخ تحویل",
      "اولویت",
      "نام مشتری",
      "متراژ",
      "تعداد",
      "نام کالا",
      "عرض",
      "طول",
      "خدمات",
      "توضیحات",
    ]
    const lines = reportRows.map((row, idx) =>
      [
        idx + 1,
        row.barcode || "",
        row.installationCode || "",
        row.orderNumber || "",
        formatFaDate(row.orderDate),
        formatFaDate(row.deliveryDate),
        row.priority || "عادی",
        row.customerName || "",
        row.meterage != null ? Number(row.meterage).toFixed(4) : "",
        row.quantity,
        row.productName || "",
        row.width ?? "",
        row.length ?? "",
        (row.servicesText || "").replace(/,/g, "،").replace(/\n+/g, " | "),
        (row.notes || "").replace(/,/g, "،"),
      ].join(",")
    )
    const totalLine = [
      "جمع کل",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      totalMeterage.toFixed(4),
      totalQuantity,
      "",
      "",
      "",
      "",
      "",
    ].join(",")
    const csv = "\uFEFF" + [headers.join(","), ...lines, totalLine].join("\n")
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `لیست-برش-CNC-${reportTitleProduct.replace(/\s+/g, "-")}-${todayFa.replace(/\//g, "-")}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const getLabelStatusColor = (status: string) => {
    switch (status) {
      case "چاپ‌نشده":
        return "bg-yellow-100 text-yellow-800"
      case "چاپ‌شده":
        return "bg-green-100 text-green-800"
      case "مجاز چاپ مجدد":
        return "bg-orange-100 text-orange-800"
      default:
        return "bg-gray-100 text-gray-800"
    }
  }

  // عنوان‌های جدول ثابت (sticky) هستند؛ پس‌زمینه‌ی کاملاً مات لازم دارند
  const thBase =
    "sticky top-0 z-20 bg-teal-100 shadow-[0_1px_0_0_rgba(20,184,166,0.4)]"
  const thClass = `${thBase} p-3 font-bold text-center cursor-pointer select-none hover:bg-teal-200 transition whitespace-nowrap`
  const thNarrowClass = `${thBase} px-1.5 py-3 text-xs font-bold text-center cursor-pointer select-none hover:bg-teal-200 transition whitespace-nowrap`
  const thPlain = `${thBase} p-3 font-bold text-center`
  // خط زیر هر ردیف (چون جدول border-separate است، خط روی td گذاشته می‌شود)
  const rowClass =
    "hover:bg-teal-400/20 bg-white/30 transition [&>td]:border-b [&>td]:border-teal-500/10"

  const reportPageSize =
    reportPaper === "A5"
      ? "A5 portrait"
      : reportPaper === "A5L"
        ? "A5 landscape"
        : "A4 portrait"

    const pageCss = `
    @page {
      size: ${showLabelPreview ? `${LABEL_H_MM}mm ${LABEL_W_MM}mm` : reportPageSize};
      margin: 0;
    }
    @media print {
      html, body {
        margin: 0 !important;
        padding: 0 !important;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
        background: #fff !important;
      }
      /* بخش اصلی صفحه (جدول، فیلترها و ...) در چاپ هیچ‌وقت نمایش داده نمی‌شود */
      .cutting-main { display: none !important; }
      ${
        showLabelPreview
          ? `
      .print-root {
        background: none !important;
        background-image: none !important;
        padding: 0 !important;
        margin: 0 !important;
        min-height: 0 !important;
      }
      .label-print-root {
        display: block !important;
        margin: 0 !important;
        padding: 0 !important;
        width: ${LABEL_H_MM}mm !important;
      }
      /* رول لیبل روی چاپگر عمودی است (۶۰×۹۰)؛ هر لیبل افقی ۹۰×۶۰ نیم‌دور ساعت‌گرد چرخانده می‌شود */
      .label-page {
        display: block !important;
        position: relative !important;
        box-sizing: border-box !important;
        width: ${LABEL_H_MM}mm !important;
        height: ${LABEL_W_MM}mm !important;
        overflow: hidden !important;
        page-break-after: always !important;
        break-after: page !important;
        break-inside: avoid !important;
      }
      .label-page:last-child {
        page-break-after: auto !important;
        break-after: auto !important;
      }
      .label-sheet {
        box-sizing: border-box !important;
        width: ${LABEL_W_MM}mm !important;
        height: ${LABEL_H_MM}mm !important;
        max-width: none !important;
        max-height: none !important;
        margin: 0 !important;
        padding: ${LABEL_PAD_TOP_MM}mm 3mm 0.5mm !important;
        background: #F0E000 !important;
        border: none !important;
        overflow: hidden !important;
        display: flex !important;
        flex-direction: column !important;
        position: absolute !important;
        top: 0 !important;
        left: ${LABEL_H_MM}mm !important;
        transform-origin: 0 0 !important;
        transform: rotate(90deg) !important;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
      }
      `
          : `
      html, body, .print-root { background: none !important; }
      ${
        reportPaper === "A5"
          ? `
      /* A5 عمودی عرض کمی دارد؛ جدول برگه فشرده‌تر چاپ می‌شود */
      .report-sheet table { font-size: 10px !important; }
      .report-sheet th,
      .report-sheet td,
      .report-sheet td * {
        font-size: 9px !important;
      }
      .report-sheet th,
      .report-sheet td {
        padding: 2px 3px !important;
        min-width: 0 !important;
      }
      `
          : ""
      }
      `
      }
    }

    .label-page { display: contents; }
    .label-sheet {
      box-sizing: border-box;
      width: ${LABEL_W_MM}mm;
      height: ${LABEL_H_MM}mm;
      padding: ${LABEL_PAD_TOP_MM}mm 4mm 1mm;
      background: #F0E000;
      border: 1px solid #c4a000;
      color: #000;
      font-family: Tahoma, "Segoe UI", Arial, sans-serif;
      font-weight: 700;
      overflow: hidden;
      display: flex;
      flex-direction: column;
    }
    .label-top {
      direction: ltr;
      display: flex;
      justify-content: flex-start;
      height: ${LABEL_TOP_BLOCK_MM}mm;
      flex: none;
    }
    .label-dates {
      display: grid;
      grid-template-columns: auto auto;
      column-gap: 2mm;
      align-content: start;
      width: max-content;
      direction: rtl;
      font-size: 8.5pt;
      line-height: 1.4;
      font-weight: 700;
    }
    .label-dates .lbl { text-align: right; }
    .label-dates .val {
      direction: ltr;
      unicode-bidi: isolate;
      text-align: left;
      font-weight: 900;
    }
    .label-line { flex: none; border-top: 1px dashed #000; margin: 0 0 1.5mm; }
    .label-body {
      flex: 1;
      min-height: 0;
      display: flex;
      flex-direction: column;
      font-size: var(--fs, 14pt);
    }
    .fit-line { white-space: nowrap; overflow: hidden; }
    .fit-inner { display: inline-block; white-space: nowrap; }
    .label-left .fit-inner,
    .label-row1-left .fit-inner,
    .label-dims .fit-inner { transform-origin: left center; }
    .label-right .fit-inner,
    .label-row1-right .fit-inner { transform-origin: right center; }
    /* ردیف اول: نام کالا (چپ) و نام مشتری (راست) */
    .label-row1 {
      direction: ltr;
      display: flex;
      justify-content: space-between;
      gap: 3mm;
      flex: none;
    }
    .label-row1-left { width: 50%; min-width: 0; overflow: hidden; text-align: left; }
    .label-row1-right { width: 50%; min-width: 0; overflow: hidden; direction: rtl; text-align: right; }
    .label-product {
      flex: none;
      font-weight: 700;
      line-height: 1.35;
      direction: rtl;
      text-align: left;
      unicode-bidi: plaintext;
      margin-bottom: 0.5mm;
    }
    .label-main {
      direction: ltr;
      display: flex;
      justify-content: space-between;
      gap: 3mm;
      flex: 1;
      min-height: 0;
    }
    .label-left {
      width: 46%;
      display: flex;
      flex-direction: column;
      min-height: 0;
      overflow: hidden;
      text-align: left;
    }
    .label-right {
      width: 50%;
      min-width: 0;
      overflow: hidden;
      direction: rtl;
      text-align: right;
    }
    /* ابعاد: یک سطر کامل (کمی کوچک‌تر از قبل) */
    .label-dims {
      flex: none;
      font-size: calc(var(--fs, 14pt) * ${LABEL_DIMS_SCALE});
      font-weight: 900;
      line-height: 1.15;
      direction: ltr;
      unicode-bidi: isolate;
      margin: 0.5mm 0;
    }
    .label-notes {
      font-size: 10pt;
      line-height: 1.3;
      margin-top: 1mm;
      font-weight: 700;
      direction: rtl;
      text-align: left;
      unicode-bidi: plaintext;
    }
    .label-barcode { margin-top: auto; direction: ltr; line-height: 0; }
    .label-barcode svg { display: block; max-width: none; shape-rendering: crispEdges; }
    .label-customer {
      font-weight: 900;
      line-height: 1.35;
    }
    .label-service {
      font-weight: 900;
      line-height: 1.4;
    }
  `


  return (
    <div
      className="print-root app-min-h p-4 bg-cover bg-center bg-fixed"
      style={{
        backgroundImage:
          "linear-gradient(180deg, rgba(5,13,21,0.9) 0%, rgba(7,18,32,0.82) 45%, rgba(3,7,12,0.94) 100%), url('/background.png')",
        fontFamily: "Vazirmatn, Tahoma, Arial, sans-serif",
      }}
      dir="rtl"
    >
      <style dangerouslySetInnerHTML={{ __html: pageCss }} />

      <div className="pointer-events-none fixed inset-0 bg-black/5 print:hidden" />

      {/* بخش اصلی: ارتفاعش به اندازه‌ی پنجره است تا فقط جدول اسکرول شود و عنوان‌ها ثابت بمانند */}
      <div className={`cutting-main relative z-10 max-w-[1600px] mx-auto flex flex-col print:hidden ${
          view === "waste" || view === "allPieces" ? "app-min-h-inset" : "app-h-inset"
        }`}>
        <div className="mb-4 shrink-0 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-teal-500/10 backdrop-blur-2xl p-5 shadow-lg border border-teal-500/20">
          <div>
            <h1 className="text-2xl font-bold text-blue-950">برنامه‌ریزی برش</h1>
            <p className="text-sm text-blue-800 mt-1">
              سرچ با ضخامت (مثلاً ۴)، چاپ برگه و لیبل
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/production/station-queue"
              className="rounded-xl border border-teal-500/40 bg-white/40 hover:bg-white/60 px-4 py-2.5 text-blue-900 font-bold"
            >
              کارتابل
            </Link>
            <Link
              href="/production/queue"
              className="rounded-xl border border-teal-500/40 bg-white/40 hover:bg-white/60 px-4 py-2.5 text-blue-900 font-bold"
            >
              مشاهده روند کاری
            </Link>
            <Link
              href="/"
              className="rounded-xl border border-teal-500/40 bg-white/40 hover:bg-white/60 px-4 py-2.5 text-blue-900 font-bold"
            >
              بازگشت
            </Link>
          </div>
        </div>

        <div className="mb-4 shrink-0 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => switchView("queue")}
            className={`rounded-xl px-5 py-2.5 font-bold border ${
              view === "queue"
                ? "bg-teal-500 text-white border-teal-600"
                : "bg-white/50 text-blue-900 border-teal-500/30 hover:bg-white/70"
            }`}
          >
            صف برش ({queueCount})
          </button>
          <button
            type="button"
            onClick={() => switchView("rental")}
            className={`rounded-xl px-5 py-2.5 font-bold border ${
              view === "rental"
                ? "bg-purple-600 text-white border-purple-700"
                : "bg-white/50 text-blue-900 border-teal-500/30 hover:bg-white/70"
            }`}
          >
            اجرتی ({rentalCount})
          </button>
          <button
            type="button"
            onClick={() => switchView("unprintedQueue")}
            className={`rounded-xl px-5 py-2.5 font-bold border ${
              view === "unprintedQueue"
                ? "bg-rose-600 text-white border-rose-700"
                : "bg-white/50 text-blue-900 border-teal-500/30 hover:bg-white/70"
            }`}
          >
            چاپ‌نشده صف برش ({unprintedQueueCount})
          </button>
          <button
            type="button"
            onClick={() => switchView("unprintedRental")}
            className={`rounded-xl px-5 py-2.5 font-bold border ${
              view === "unprintedRental"
                ? "bg-rose-600 text-white border-rose-700"
                : "bg-white/50 text-blue-900 border-teal-500/30 hover:bg-white/70"
            }`}
          >
            چاپ‌نشده اجرتی ({unprintedRentalCount})
          </button>
          <button
            type="button"
            onClick={() => switchView("waste")}
            className={`rounded-xl px-5 py-2.5 font-bold border ${
              view === "waste"
                ? "bg-orange-500 text-white border-orange-600"
                : "bg-white/50 text-blue-900 border-teal-500/30 hover:bg-white/70"
            }`}
          >
            ضایعات / برش مجدد
          </button>
          <button
            type="button"
            onClick={() => switchView("wasteReport")}
            className={`rounded-xl px-5 py-2.5 font-bold border ${
              view === "wasteReport"
                ? "bg-sky-600 text-white border-sky-700"
                : "bg-white/50 text-blue-900 border-teal-500/30 hover:bg-white/70"
            }`}
          >
            گزارش ضایعات
          </button>
          <button
            type="button"
            onClick={() => switchView("allPieces")}
            className={`rounded-xl px-5 py-2.5 font-bold border ${
              view === "allPieces"
                ? "bg-indigo-600 text-white border-indigo-700"
                : "bg-white/50 text-blue-900 border-teal-500/30 hover:bg-white/70"
            }`}
          >
            همه قطعات (چاپ لیبل)
          </button>
        </div>

        {view === "rental" && (
          <p className="mb-3 shrink-0 text-xs font-semibold text-purple-800">
            سفارش‌های اجرتی: هر قطعه‌ی انتخاب‌شده — با «اجرت برش» یا بدون آن — هم لیبل می‌گیرد و هم
            برگه‌ی برنامه‌ریزی‌اش قابل چاپ است. با رد شدن اولین ایستگاه هر قطعه، از این لیست خارج
            می‌شود.
          </p>
        )}
        {isUnprintedView && (
          <p className="mb-3 shrink-0 text-xs font-semibold text-rose-800">
            فقط قطعاتی که لیبلشان هنوز چاپ نشده است؛ بعد از ثبت چاپ خودکار از این لیست خارج می‌شوند.
          </p>
        )}

        {view !== "allPieces" && (
        <div className="mb-4 shrink-0 rounded-2xl bg-teal-500/10 backdrop-blur-2xl p-4 shadow-lg border border-teal-500/20">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            <div className="md:col-span-3">
              <label className="mb-1.5 block text-sm font-bold text-blue-900">
                نام کالا / ضخامت
              </label>
              <input
                list="product-list"
                value={productName}
                onChange={(e) => setProductName(e.target.value)}
                placeholder="مثلاً ۱۰ یا آینه ۴ میل..."
                className="w-full rounded-xl border border-teal-500/30 bg-white/50 px-4 py-2.5 text-sm font-semibold text-blue-950 focus:border-teal-500 focus:outline-none"
              />
              <datalist id="product-list">
                {productNames.map((name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
              <p className="text-[11px] text-blue-700 mt-1">
                با زدن فقط عدد ضخامت (مثل ۱۰) همه شیشه و آینه‌های همان ضخامت می‌آید
              </p>
            </div>
            <div className="md:col-span-2">
              <label className="mb-1.5 block text-sm font-bold text-blue-900">
                وضعیت برچسب
              </label>
              <select
                value={isUnprintedView ? "چاپ‌نشده" : labelStatus}
                onChange={(e) => setLabelStatus(e.target.value)}
                disabled={isUnprintedView}
                title={
                  isUnprintedView
                    ? "در تب‌های چاپ‌نشده، وضعیت برچسب روی «چاپ‌نشده» است"
                    : undefined
                }
                className="w-full rounded-xl border border-teal-500/30 bg-white/50 px-4 py-2.5 text-sm font-semibold text-blue-950 focus:border-teal-500 focus:outline-none"
              >
                <option value="همه">همه</option>
                <option value="چاپ‌نشده">چاپ‌نشده</option>
                <option value="چاپ‌شده">چاپ‌شده</option>
                <option value="مجاز چاپ مجدد">مجاز چاپ مجدد</option>
              </select>
            </div>
            <div className="md:col-span-2">
              <label className="mb-1.5 block text-sm font-bold text-blue-900">
                اولویت
              </label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
                className="w-full rounded-xl border border-teal-500/30 bg-white/50 px-4 py-2.5 text-sm font-semibold focus:border-teal-500 focus:outline-none"
              >
                <option value="همه">همه</option>
                <option value="عادی">عادی</option>
                <option value="فوری">فوری</option>
                <option value="خیلی فوری">خیلی فوری</option>
              </select>
            </div>
            <div className="md:col-span-3">
              <label className="mb-1.5 block text-sm font-bold text-blue-900">
                جستجو
              </label>
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="مشتری / ش سفارش / بارکد..."
                className="w-full rounded-xl border border-teal-500/30 bg-white/50 px-4 py-2.5 text-sm font-semibold text-blue-950 focus:border-teal-500 focus:outline-none"
              />
            </div>
            <div className="md:col-span-2">
              <button
                onClick={fetchData}
                className="w-full rounded-xl bg-teal-500 hover:bg-teal-600 px-4 py-2.5 text-white font-bold"
              >
                بروزرسانی
              </button>
            </div>
          </div>
        </div>
        )}

        {view !== "waste" && view !== "wasteReport" && view !== "allPieces" ? (
        <>
        <div className="mb-4 shrink-0 flex flex-wrap gap-2">
          <button
            onClick={printLabels}
            disabled={actionLoading || selectedIds.length === 0}
            className="rounded-xl bg-teal-500 hover:bg-teal-600 px-5 py-2.5 text-white font-bold disabled:opacity-50"
          >
            چاپ لیبل انتخاب‌شده‌ها ({selectedIds.length})
          </button>
          <button
            onClick={() => {
              if (selectedIds.length === 0) {
                alert("حداقل یک مورد را انتخاب کنید")
                return
              }
              // در تب‌های «اجرتی» برگه‌ی برنامه‌ریزی برای همه‌ی قطعات انتخاب‌شده چاپ می‌شود،
              // حتی قطعاتی که «اجرت برش» ندارند («فقط لیبل»).
              if (!isRentalView) {
                const labelOnlyCount = items.filter(
                  (i) => selectedIds.includes(i.productionItemId) && i.labelOnly
                ).length
                if (labelOnlyCount === selectedIds.length) {
                  alert("قطعات انتخاب‌شده «فقط لیبل» هستند و برگه‌ی برنامه‌ریزی ندارند")
                  return
                }
                if (
                  labelOnlyCount > 0 &&
                  !confirm(
                    `${labelOnlyCount} قطعه‌ی «فقط لیبل» از برگه‌ی برنامه‌ریزی حذف می‌شود. ادامه می‌دهید؟`
                  )
                )
                  return
              }
              setShowReportPreview(true)
            }}
            disabled={selectedIds.length === 0}
            className="rounded-xl bg-blue-600 hover:bg-blue-700 px-5 py-2.5 text-white font-bold disabled:opacity-50"
          >
            چاپ برگه برنامه‌ریزی
          </button>
          <button
            onClick={openReprintModal}
            disabled={actionLoading || selectedIds.length === 0}
            className="rounded-xl bg-orange-500 hover:bg-orange-600 px-5 py-2.5 text-white font-bold disabled:opacity-50"
          >
            اجازه چاپ مجدد
          </button>
          {changedCount > 0 && (
            <>
              <button
                type="button"
                onClick={() => setChangeOnly((v) => !v)}
                className={`rounded-xl px-5 py-2.5 font-bold border ${
                  changeOnly
                    ? "bg-rose-600 text-white border-rose-700"
                    : "bg-white/60 text-rose-700 border-rose-300 hover:bg-rose-50"
                }`}
                title="قطعات جدید، ویرایش‌شده یا دارای لیبل اصلاح‌شده بعد از ارسال مجدد فاکتور"
              >
                {changeOnly ? "نمایش همه" : `فقط تغییرات فاکتور (${changedCount})`}
              </button>
              <button
                type="button"
                onClick={() =>
                  setSelectedIds(
                    filtered.filter((i) => !!i.changeTag).map((i) => i.productionItemId)
                  )
                }
                className="rounded-xl border border-rose-300 bg-white/60 px-5 py-2.5 font-bold text-rose-700 hover:bg-rose-50"
                title="فقط قطعات تغییرکرده‌ی لیست فعلی را انتخاب می‌کند (برای چاپ لیبل؛ برگه‌ی برش فقط قطعات برش‌نخورده را می‌گیرد)"
              >
                انتخاب تغییرات فاکتور
              </button>
            </>
          )}
          <div className="rounded-xl bg-teal-500/20 border border-teal-500/30 px-4 py-2.5 text-blue-900 font-bold">
            تعداد: {filtered.length}
          </div>
        </div>

        <div className="flex-1 min-h-0 flex flex-col rounded-2xl bg-teal-500/10 backdrop-blur-2xl p-2 shadow-lg border border-teal-500/20">
          {loading ? (
            <p className="text-center text-blue-700 py-16 text-xl font-bold">
              در حال بارگذاری...
            </p>
          ) : filtered.length === 0 ? (
            <p className="text-center text-blue-700 py-16 text-xl font-bold">
              {view === "rental"
                ? "قطعه‌ی اجرتی‌ای در انتظار رد شدن اولین ایستگاه نیست"
                : isUnprintedView
                  ? "قطعه‌ای با لیبل چاپ‌نشده در این بخش نیست"
                  : "قطعه‌ای برای برش یافت نشد"}
            </p>
          ) : (
            <div className="flex-1 min-h-0 overflow-auto rounded-xl">
            <table className="w-full text-sm text-blue-900 border-separate border-spacing-0">
              <thead>
                <tr className="text-right">
                  <th className={thPlain}>
                    <input
                      type="checkbox"
                      checked={
                        selectedIds.length === filtered.length &&
                        filtered.length > 0
                      }
                      onChange={toggleSelectAll}
                    />
                  </th>
                  <th className={thPlain}>ردیف</th>
                  <th
                    className={thNarrowClass}
                    onClick={() => toggleSort("barcode")}
                  >
                    بارکد{sortIndicator("barcode")}
                  </th>
                  <th
                    className={thClass + " text-right"}
                    onClick={() => toggleSort("productName")}
                  >
                    نام کالا{sortIndicator("productName")}
                  </th>
                  <th className={thClass} onClick={() => toggleSort("width")}>
                    عرض{sortIndicator("width")}
                  </th>
                  <th className={thClass} onClick={() => toggleSort("length")}>
                    طول{sortIndicator("length")}
                  </th>
                  <th className={thClass} onClick={() => toggleSort("quantity")}>
                    تعداد{sortIndicator("quantity")}
                  </th>
                  <th
                    className={thClass + " text-right"}
                    onClick={() => toggleSort("customerName")}
                  >
                    مشتری{sortIndicator("customerName")}
                  </th>
                  <th className={thClass} onClick={() => toggleSort("meterage")}>
                    متراژ{sortIndicator("meterage")}
                  </th>
                  <th className={`${thPlain} w-[30%] min-w-[260px]`}>
                    خدمات
                  </th>
                  <th
                    className={thClass}
                    onClick={() => toggleSort("orderNumber")}
                  >
                    ش سفارش{sortIndicator("orderNumber")}
                  </th>
                  <th className={thClass} onClick={() => toggleSort("priority")}>
                    اولویت{sortIndicator("priority")}
                  </th>
                  <th
                    className={thClass}
                    onClick={() => toggleSort("labelStatus")}
                  >
                    وضعیت برچسب{sortIndicator("labelStatus")}
                  </th>
                  <th
                    className={thClass}
                    onClick={() => toggleSort("labelPrintCount")}
                  >
                    تعداد چاپ{sortIndicator("labelPrintCount")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((item, index) => (
                  <tr
                    key={item.productionItemId}
                    className={rowClass}
                  >
                    <td className="p-3 text-center">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(item.productionItemId)}
                        onChange={() => toggleSelect(item.productionItemId)}
                      />
                    </td>
                    <td className="p-3 text-center font-bold">{index + 1}</td>
                    <td className="px-1.5 py-3 text-center font-bold text-teal-800 text-xs whitespace-nowrap">
                      {item.barcode || "—"}
                    </td>
                    <td className="p-3 font-bold">
                      {item.productName}
                      {item.changeTag && (
                        <span
                          className={`mr-2 rounded-full px-2 py-0.5 text-xs font-bold ${
                            item.changeTag === "جدید"
                              ? "bg-rose-100 text-rose-800"
                              : item.changeTag === "اصلاح لیبل"
                                ? "bg-sky-100 text-sky-800"
                                : "bg-amber-100 text-amber-800"
                          }`}
                          title="این قطعه در ارسال مجدد فاکتور ویرایش‌شده اضافه، عوض یا لیبلش اصلاح شده است"
                        >
                          {item.changeTag}
                        </span>
                      )}
                      {item.labelOnly && (
                        <span className="mr-2 rounded-full bg-purple-100 px-2 py-0.5 text-xs font-bold text-purple-800">
                          {isRentalView ? "بدون اجرت برش" : "فقط لیبل"}
                        </span>
                      )}
                    </td>
                    <td className="p-3 text-center">{item.width ?? "—"}</td>
                    <td className="p-3 text-center">{item.length ?? "—"}</td>
                    <td className="p-3 text-center font-semibold">
                      {item.quantity}
                    </td>
                    <td className="p-3 font-bold">{item.customerName || "—"}</td>
                    <td className="p-3 text-center font-semibold">
                      {item.meterage != null
                        ? Number(item.meterage).toFixed(2)
                        : "—"}
                    </td>
                    <td className="p-3 font-bold text-sm leading-6 min-w-[260px]">
                      {splitServices(item.servicesText).length > 0
                        ? splitServices(item.servicesText).map((sv, i) => (
                            <div key={i}>{sv}</div>
                          ))
                        : "—"}
                    </td>
                    <td className="p-3 text-center font-bold text-teal-800">
                      {item.orderNumber || "—"}
                    </td>
                    <td className="p-3 text-center">{item.priority || "عادی"}</td>
                    <td className="p-3 text-center">
                      <span
                        className={`rounded-full px-3 py-1 text-xs font-bold ${getLabelStatusColor(
                          item.labelStatus
                        )}`}
                      >
                        {item.labelStatus}
                      </span>
                    </td>
                    <td className="p-3 text-center">{item.labelPrintCount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          )}
        </div>
        </>
        ) : view === "waste" ? (
        <>
        <div className="mb-4 shrink-0 max-h-[40vh] overflow-y-auto rounded-2xl border border-orange-200 bg-orange-50/90 p-4">
          <h3 className="text-base font-bold text-orange-900 mb-3">
            ثبت ضایعات با بارکد
            <span className="block text-xs font-semibold text-orange-800 mt-1">
              برای قطعه‌ای که برش خورده و دیگر در صف برش نیست — بعد از ثبت، از جدول زیر انتخاب و «برش مجدد» بزنید
            </span>
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-blue-900 mb-1">بارکد</label>
              <input
                value={wasteBarcode}
                onChange={(e) => setWasteBarcode(e.target.value)}
                className="w-full rounded-xl border border-teal-300 px-3 py-2 text-sm font-bold"
                placeholder="اسکن یا تایپ بارکد"
                dir="ltr"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-blue-900 mb-1">تعداد</label>
              <input
                type="number"
                min={1}
                value={wasteQty}
                onChange={(e) => setWasteQty(e.target.value)}
                className="w-full rounded-xl border border-teal-300 px-3 py-2 text-sm font-bold"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-blue-900 mb-1">بخش مسبب</label>
              <select
                value={wasteRegDept}
                onChange={(e) =>
                  setWasteRegDept(e.target.value as "تولید" | "اداری")
                }
                className="w-full rounded-xl border border-teal-300 px-3 py-2 text-sm font-bold"
              >
                <option value="تولید">تولید</option>
                <option value="اداری">اداری</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-blue-900 mb-1">شخص مسبب</label>
              <input
                value={wasteRegPerson}
                onChange={(e) => setWasteRegPerson(e.target.value)}
                className="w-full rounded-xl border border-teal-300 px-3 py-2 text-sm font-bold"
                placeholder="نام"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-bold text-blue-900 mb-1">علت ضایعات</label>
              <input
                value={wasteRegReason}
                onChange={(e) => setWasteRegReason(e.target.value)}
                className="w-full rounded-xl border border-teal-300 px-3 py-2 text-sm font-bold"
                placeholder="مثلاً شکستگی در تراش"
              />
            </div>
          </div>
          <div className="mt-3 flex justify-end">
            <button
              type="button"
              onClick={submitRegisterWaste}
              disabled={actionLoading}
              className="rounded-xl bg-orange-500 hover:bg-orange-600 px-5 py-2.5 text-white font-bold disabled:opacity-50"
            >
              {actionLoading ? "..." : "ثبت ضایعات"}
            </button>
          </div>
        </div>

        <div className="mb-4 shrink-0 rounded-2xl border border-sky-200 bg-sky-50/90 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-bold text-sky-900">
              جستجوی سفارش (بدون بارکد)
              <span className="block text-xs font-semibold text-sky-800 mt-1">
                شماره سفارش یا نام مشتری را بزنید؛ همه‌ی قطعات آن سفارش — حتی برش‌خورده یا خروج‌خورده — می‌آید.
                قطعه را انتخاب کنید، علت و شخص مسبب را در فرم بالا بنویسید و ثبت کنید.
              </span>
            </h3>
            <button
              type="button"
              onClick={() => setShowOrderSearch((v) => !v)}
              className="rounded-lg border border-sky-300 bg-white px-3 py-1 text-xs font-bold text-sky-800"
            >
              {showOrderSearch ? "بستن" : "باز کردن"}
            </button>
          </div>
          {showOrderSearch && (
            <>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <input
                  value={orderQ}
                  onChange={(e) => setOrderQ(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") searchOrderPieces()
                  }}
                  className="w-full max-w-md rounded-xl border border-sky-300 px-3 py-2 text-sm font-bold"
                  placeholder="شماره سفارش / نام مشتری / بارکد"
                />
                <button
                  type="button"
                  onClick={searchOrderPieces}
                  disabled={orderSearching}
                  className="rounded-xl bg-sky-600 hover:bg-sky-700 px-5 py-2 text-sm font-bold text-white disabled:opacity-50"
                >
                  {orderSearching ? "در حال جستجو..." : "جستجو"}
                </button>
                <label className="flex items-center gap-1.5 text-sm font-bold text-sky-900">
                  <input
                    type="checkbox"
                    checked={pieceAutoRecut}
                    onChange={(e) => setPieceAutoRecut(e.target.checked)}
                  />
                  بعد از ثبت ضایعات، همان لحظه به صف برش برگردد
                </label>
                <button
                  type="button"
                  onClick={submitPieceWaste}
                  disabled={actionLoading || Object.keys(piecePick).length === 0}
                  className="rounded-xl bg-orange-500 hover:bg-orange-600 px-5 py-2 text-sm font-bold text-white disabled:opacity-50"
                >
                  ثبت ضایعات قطعات انتخاب‌شده ({Object.keys(piecePick).length})
                </button>
              </div>

              {orderResults && orderResults.length === 0 && (
                <p className="mt-3 text-sm font-bold text-sky-900">سفارشی پیدا نشد</p>
              )}
              {orderResults && orderResults.length > 0 && (
                <div className="mt-3 max-h-[38vh] space-y-3 overflow-auto">
                  {orderResults.map((g) => (
                    <div
                      key={g.productionOrderId}
                      className="rounded-xl border border-sky-200 bg-white"
                    >
                      <div className="flex flex-wrap gap-4 border-b border-sky-100 bg-sky-100/70 px-3 py-1.5 text-sm font-bold text-sky-950">
                        <span>سفارش {g.orderNumber || "—"}</span>
                        <span>{g.customerName || "—"}</span>
                        {g.orderStatus && g.orderStatus !== "فاکتور" && (
                          <span className="rounded-full bg-amber-100 px-2 text-xs text-amber-800">
                            {g.orderStatus}
                          </span>
                        )}
                      </div>
                      <table className="w-full text-sm">
                        <thead className="bg-sky-50 text-sky-900">
                          <tr>
                            <th className="p-1.5">انتخاب</th>
                            <th className="p-1.5">تعداد ضایعات</th>
                            <th className="p-1.5">کالا</th>
                            <th className="p-1.5">ابعاد</th>
                            <th className="p-1.5">تعداد</th>
                            <th className="p-1.5">بارکد</th>
                            <th className="p-1.5">وضعیت</th>
                            <th className="p-1.5">سابقه ضایعات</th>
                          </tr>
                        </thead>
                        <tbody>
                          {g.pieces.map((pc) => {
                            const picked = piecePick[pc.productionItemId] != null
                            return (
                              <tr
                                key={pc.productionItemId}
                                className={`border-t border-sky-100 ${
                                  picked ? "bg-orange-50" : ""
                                } ${pc.inCuttingQueue ? "opacity-60" : ""}`}
                              >
                                <td className="p-1.5 text-center">
                                  <input
                                    type="checkbox"
                                    checked={picked}
                                    disabled={pc.inCuttingQueue}
                                    onChange={() => togglePiecePick(pc)}
                                  />
                                </td>
                                <td className="p-1.5 text-center">
                                  {picked ? (
                                    <input
                                      type="number"
                                      min={1}
                                      max={pc.quantity || 1}
                                      value={piecePick[pc.productionItemId]}
                                      onChange={(e) =>
                                        setPiecePick((prev) => ({
                                          ...prev,
                                          [pc.productionItemId]: Math.max(
                                            1,
                                            Math.min(
                                              pc.quantity || 1,
                                              Number(e.target.value) || 1
                                            )
                                          ),
                                        }))
                                      }
                                      className="w-16 rounded-lg border border-orange-300 px-2 py-0.5 text-center font-bold"
                                    />
                                  ) : (
                                    "—"
                                  )}
                                </td>
                                <td className="p-1.5 font-bold">
                                  {pc.productName}
                                  {pc.recutNumber > 0 && (
                                    <span className="mr-2 rounded-full bg-orange-100 px-2 py-0.5 text-xs text-orange-800">
                                      برش مجدد {pc.recutNumber}
                                    </span>
                                  )}
                                </td>
                                <td className="p-1.5 text-center">
                                  {pc.length ?? "—"} × {pc.width ?? "—"}
                                </td>
                                <td className="p-1.5 text-center font-bold">{pc.quantity}</td>
                                <td className="p-1.5 text-center font-mono text-xs" dir="ltr">
                                  {pc.barcode || "—"}
                                </td>
                                <td className="p-1.5 text-center text-xs font-bold">
                                  {pc.inCuttingQueue
                                    ? "هنوز در صف برش (برای تعویض لیبل از «اجازه چاپ مجدد» استفاده کنید)"
                                    : pc.exited
                                      ? `خروج خورده${pc.exitNumber ? ` (خروج ${pc.exitNumber})` : ""}`
                                      : `در ${pc.currentStation}`}
                                </td>
                                <td className="p-1.5 text-center text-xs">
                                  {pc.wasteCount > 0
                                    ? `${pc.wasteCount} بار (${pc.wasteQty} عدد)${
                                        pc.pendingWasteIds.length
                                          ? " — منتظر برش مجدد"
                                          : ""
                                      }`
                                    : "—"}
                                </td>
                              </tr>
                            )
                          })}
                        </tbody>
                      </table>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>

        <div className="mb-4 shrink-0 flex flex-wrap items-center gap-2">
          <button
            onClick={submitRecut}
            disabled={actionLoading || wasteSelected.length === 0}
            className="rounded-xl bg-orange-500 hover:bg-orange-600 px-5 py-2.5 text-white font-bold disabled:opacity-50"
          >
            ثبت برش مجدد با بارکد جدید ({wasteSelected.length})
          </button>
          <select
            value={wasteStatus}
            onChange={(e) => setWasteStatus(e.target.value)}
            className="rounded-xl border border-teal-500/30 bg-white/50 px-4 py-2.5 text-sm font-bold text-blue-950 focus:border-teal-500 focus:outline-none"
          >
            <option value="منتظر برش مجدد">منتظر برش مجدد</option>
            <option value="در صف برش">در صف برش (فقط چاپ مجدد لیبل)</option>
            <option value="همه">همه</option>
          </select>
          <button
            onClick={fetchWastes}
            className="rounded-xl bg-teal-500 hover:bg-teal-600 px-5 py-2.5 text-white font-bold"
          >
            بروزرسانی
          </button>
          <div className="rounded-xl bg-teal-500/20 border border-teal-500/30 px-4 py-2.5 text-blue-900 font-bold">
            تعداد: {filteredWastes.length}
          </div>
        </div>

        <div className="flex-1 min-h-[360px] flex flex-col rounded-2xl bg-teal-500/10 backdrop-blur-2xl p-2 shadow-lg border border-teal-500/20">
          {wasteLoading ? (
            <p className="text-center text-blue-700 py-16 text-xl font-bold">
              در حال بارگذاری...
            </p>
          ) : filteredWastes.length === 0 ? (
            <p className="text-center text-blue-700 py-16 text-xl font-bold">
              موردی یافت نشد
            </p>
          ) : (
            <div className="flex-1 min-h-0 overflow-auto rounded-xl">
            <table className="w-full text-sm text-blue-900 border-separate border-spacing-0">
              <thead>
                <tr className="text-right">
                  <th className={thPlain}>
                    <input
                      type="checkbox"
                      checked={
                        selectableWastes.length > 0 &&
                        selectableWastes.every((w) =>
                          wasteSelected.includes(w.wasteId)
                        )
                      }
                      onChange={toggleWasteAll}
                    />
                  </th>
                  <th className={thPlain}>ردیف</th>
                  <th className={thPlain}>تاریخ ثبت</th>
                  <th className={thPlain}>بارکد</th>
                  <th className={`${thPlain} text-right`}>نام کالا</th>
                  <th className={thPlain}>عرض</th>
                  <th className={thPlain}>طول</th>
                  <th className={thPlain}>تعداد</th>
                  <th className={`${thPlain} text-right`}>مشتری</th>
                  <th className={thPlain}>ش سفارش</th>
                  <th className={`${thPlain} text-right`}>علت</th>
                  <th className={`${thPlain} text-right`}>بخش / شخص مسبب</th>
                  <th className={thPlain}>وضعیت</th>
                  <th className={thPlain}>بارکد جدید</th>
                </tr>
              </thead>
              <tbody>
                {filteredWastes.map((w, index) => {
                  const selectable = !w.inCuttingQueue
                  const st = wasteStatusOf(w)
                  const stColor =
                    st === "در صف برش"
                      ? "bg-gray-100 text-gray-800"
                      : "bg-yellow-100 text-yellow-800"
                  return (
                    <tr
                      key={w.wasteId}
                      className={rowClass}
                    >
                      <td className="p-3 text-center">
                        <input
                          type="checkbox"
                          disabled={!selectable}
                          checked={wasteSelected.includes(w.wasteId)}
                          onChange={() => toggleWasteSelect(w.wasteId)}
                        />
                      </td>
                      <td className="p-3 text-center font-bold">{index + 1}</td>
                      <td className="p-3 text-center whitespace-nowrap">
                        {new Date(w.createdAt).toLocaleDateString("fa-IR")}
                      </td>
                      <td className="px-1.5 py-3 text-center font-bold text-teal-800 text-xs whitespace-nowrap">
                        {w.barcode || "—"}
                      </td>
                      <td className="p-3 font-bold">{w.productName}</td>
                      <td className="p-3 text-center">{w.width ?? "—"}</td>
                      <td className="p-3 text-center">{w.length ?? "—"}</td>
                      <td className="p-3 text-center font-semibold">{w.quantity}</td>
                      <td className="p-3 font-bold">{w.customerName || "—"}</td>
                      <td className="p-3 text-center font-bold text-teal-800">
                        {w.orderNumber || "—"}
                      </td>
                      <td className="p-3">{w.reason || "—"}</td>
                      <td className="p-3 text-xs">
                        {w.notes || "—"}
                        {w.stationName ? ` | ایستگاه: ${w.stationName}` : ""}
                      </td>
                      <td className="p-3 text-center">
                        <span
                          className={`rounded-full px-3 py-1 text-xs font-bold ${stColor}`}
                        >
                          {st}
                        </span>
                      </td>
                      <td className="px-1.5 py-3 text-center font-bold text-teal-800 text-xs whitespace-nowrap">
                        {w.recutBarcode || "—"}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            </div>
          )}
        </div>
        </>
        ) : view === "allPieces" ? (
        <>
        <div className="mb-4 shrink-0 rounded-2xl bg-teal-500/10 backdrop-blur-2xl p-4 shadow-lg border border-teal-500/20">
          <div className="flex flex-wrap items-end gap-2">
            <div className="flex-1 min-w-[240px]">
              <label className="mb-1.5 block text-sm font-bold text-blue-900">
                جستجو در همه سفارش‌ها و قطعات
              </label>
              <input
                value={allPieceQ}
                onChange={(e) => onAllPieceQChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    if (allPieceTimerRef.current)
                      clearTimeout(allPieceTimerRef.current)
                    fetchAllPieces(allPieceQ)
                  }
                }}
                placeholder="شماره سفارش / نام مشتری / بارکد / نام کالا"
                className="w-full rounded-xl border border-teal-500/30 bg-white/50 px-4 py-2.5 text-sm font-semibold text-blue-950 focus:border-teal-500 focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                if (allPieceTimerRef.current) clearTimeout(allPieceTimerRef.current)
                fetchAllPieces(allPieceQ)
              }}
              disabled={allPiecesLoading}
              className="rounded-xl bg-teal-500 hover:bg-teal-600 px-5 py-2.5 text-white font-bold disabled:opacity-50"
            >
              {allPiecesLoading ? "در حال جستجو..." : "جستجو"}
            </button>
            <div className="rounded-xl bg-teal-500/20 border border-teal-500/30 px-4 py-2.5 text-blue-900 font-bold">
              تعداد: {allPieces.length}
            </div>
          </div>
          <p className="mt-2 text-xs font-semibold text-blue-800">
            همه‌ی قطعات — حتی آن‌هایی که وارد صف تولید یا خروج شده‌اند — برای چاپ مجدد لیبل.
            با تایپ، لیست خودکار فیلتر می‌شود. قطعه را انتخاب کنید و «چاپ لیبل» را بزنید. اگر جستجو خالی باشد، ۳۰۰ قطعه‌ی آخر نمایش داده می‌شود.
          </p>
        </div>

        <div className="mb-4 shrink-0 flex flex-wrap gap-2">
          <button
            onClick={printAllPieceLabels}
            disabled={actionLoading || allPieceSelected.length === 0}
            className="rounded-xl bg-teal-500 hover:bg-teal-600 px-5 py-2.5 text-white font-bold disabled:opacity-50"
          >
            چاپ لیبل انتخاب‌شده‌ها ({allPieceSelected.length})
          </button>
          <div className="rounded-xl bg-teal-500/20 border border-teal-500/30 px-4 py-2.5 text-blue-900 font-bold">
            تعداد: {allPieces.length}
          </div>
        </div>

        <div className="flex-1 min-h-[360px] flex flex-col rounded-2xl bg-teal-500/10 backdrop-blur-2xl p-2 shadow-lg border border-teal-500/20">
          {allPiecesLoading ? (
            <p className="text-center text-blue-700 py-16 text-xl font-bold">
              در حال بارگذاری...
            </p>
          ) : allPieces.length === 0 ? (
            <p className="text-center text-blue-700 py-16 text-xl font-bold">
              {allPiecesSearched ? "قطعه‌ای یافت نشد" : "شماره سفارش، نام مشتری، بارکد یا نام کالا را جستجو کنید"}
            </p>
          ) : (
            <div className="flex-1 min-h-0 overflow-auto rounded-xl">
            <table className="w-full text-sm text-blue-900 border-separate border-spacing-0">
              <thead>
                <tr className="text-right">
                  <th className={thPlain}>
                    <input
                      type="checkbox"
                      checked={
                        allPieces.length > 0 &&
                        allPieceSelected.length === allPieces.length
                      }
                      onChange={toggleAllPiecesAll}
                    />
                  </th>
                  <th className={thPlain}>ردیف</th>
                  <th className={thPlain}>بارکد</th>
                  <th className={`${thPlain} text-right`}>نام کالا</th>
                  <th className={thPlain}>عرض</th>
                  <th className={thPlain}>طول</th>
                  <th className={thPlain}>تعداد</th>
                  <th className={`${thPlain} text-right`}>مشتری</th>
                  <th className={thPlain}>ش سفارش</th>
                  <th className={thPlain}>وضعیت قطعه</th>
                  <th className={thPlain}>وضعیت برچسب</th>
                  <th className={thPlain}>تعداد چاپ</th>
                </tr>
              </thead>
              <tbody>
                {allPieces.map((p, index) => (
                  <tr key={p.productionItemId} className={rowClass}>
                    <td className="p-3 text-center">
                      <input
                        type="checkbox"
                        checked={allPieceSelected.includes(p.productionItemId)}
                        onChange={() => toggleAllPieceSelect(p.productionItemId)}
                      />
                    </td>
                    <td className="p-3 text-center font-bold">{index + 1}</td>
                    <td className="px-1.5 py-3 text-center font-bold text-teal-800 text-xs whitespace-nowrap">
                      {p.barcode || "—"}
                    </td>
                    <td className="p-3 font-bold">
                      {p.productName}
                      {p.recutNumber > 0 && (
                        <span className="mr-2 rounded-full bg-orange-100 px-2 py-0.5 text-xs font-bold text-orange-800">
                          برش مجدد {p.recutNumber}
                        </span>
                      )}
                    </td>
                    <td className="p-3 text-center">{p.width ?? "—"}</td>
                    <td className="p-3 text-center">{p.length ?? "—"}</td>
                    <td className="p-3 text-center font-semibold">{p.quantity}</td>
                    <td className="p-3 font-bold">{p.customerName || "—"}</td>
                    <td className="p-3 text-center font-bold text-teal-800">
                      {p.orderNumber || "—"}
                    </td>
                    <td className="p-3 text-center text-xs font-bold">
                      {p.exited
                        ? `خروج خورده${p.exitNumber ? ` (خروج ${p.exitNumber})` : ""}`
                        : p.currentStation || p.itemStatus || "—"}
                    </td>
                    <td className="p-3 text-center">
                      <span
                        className={`rounded-full px-3 py-1 text-xs font-bold ${getLabelStatusColor(
                          p.labelStatus
                        )}`}
                      >
                        {p.labelStatus}
                      </span>
                    </td>
                    <td className="p-3 text-center">{p.labelPrintCount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          )}
        </div>
        </>
        ) : (
        <>
        <div className="mb-4 shrink-0 flex flex-wrap items-center gap-2">
          <button
            onClick={fetchReportWastes}
            className="rounded-xl bg-teal-500 hover:bg-teal-600 px-5 py-2.5 text-white font-bold"
          >
            بروزرسانی
          </button>
          <div className="rounded-xl bg-teal-500/20 border border-teal-500/30 px-4 py-2.5 text-blue-900 font-bold">
            تعداد: {filteredReportWastes.length}
          </div>
          <p className="text-xs font-semibold text-blue-800">
            همه‌ی ضایعات — شامل برش‌مجددشده‌ها — برای جستجو و پیگیری؛ برای برش مجدد از تب «ضایعات / برش مجدد» استفاده کنید. با «برگشت» می‌توانید ضایعات ثبت‌شده را لغو و قطعه را به تولید برگردانید.
          </p>
        </div>

        <div className="flex-1 min-h-[360px] flex flex-col rounded-2xl bg-teal-500/10 backdrop-blur-2xl p-2 shadow-lg border border-teal-500/20">
          {reportWasteLoading ? (
            <p className="text-center text-blue-700 py-16 text-xl font-bold">
              در حال بارگذاری...
            </p>
          ) : filteredReportWastes.length === 0 ? (
            <p className="text-center text-blue-700 py-16 text-xl font-bold">
              موردی یافت نشد
            </p>
          ) : (
            <div className="flex-1 min-h-0 overflow-auto rounded-xl">
            <table className="w-full text-sm text-blue-900 border-separate border-spacing-0">
              <thead>
                <tr className="text-right">
                  <th className={thPlain}>ردیف</th>
                  <th className={thPlain}>تاریخ ثبت</th>
                  <th className={thPlain}>بارکد</th>
                  <th className={`${thPlain} text-right`}>نام کالا</th>
                  <th className={thPlain}>عرض</th>
                  <th className={thPlain}>طول</th>
                  <th className={thPlain}>تعداد</th>
                  <th className={`${thPlain} text-right`}>مشتری</th>
                  <th className={thPlain}>ش سفارش</th>
                  <th className={`${thPlain} text-right`}>علت</th>
                  <th className={`${thPlain} text-right`}>بخش / شخص مسبب</th>
                  <th className={thPlain}>وضعیت</th>
                  <th className={thPlain}>بارکد جدید</th>
                  <th className={thPlain}>عملیات</th>
                </tr>
              </thead>
              <tbody>
                {filteredReportWastes.map((w, index) => {
                  const st = w.isReworked
                    ? "برش مجدد شده"
                    : w.itemStatus === "ضایعات"
                      ? "قطعه ضایعات شده"
                      : w.inCuttingQueue
                        ? "در صف برش"
                        : "منتظر برش مجدد"
                  const stColor =
                    st === "برش مجدد شده"
                      ? "bg-green-100 text-green-800"
                      : st === "در صف برش"
                        ? "bg-gray-100 text-gray-800"
                        : st === "قطعه ضایعات شده"
                          ? "bg-slate-100 text-slate-700"
                          : "bg-yellow-100 text-yellow-800"
                  return (
                    <tr key={w.wasteId} className={rowClass}>
                      <td className="p-3 text-center font-bold">{index + 1}</td>
                      <td className="p-3 text-center whitespace-nowrap">
                        {new Date(w.createdAt).toLocaleDateString("fa-IR")}
                      </td>
                      <td className="px-1.5 py-3 text-center font-bold text-teal-800 text-xs whitespace-nowrap">
                        {w.barcode || "—"}
                      </td>
                      <td className="p-3 font-bold">{w.productName}</td>
                      <td className="p-3 text-center">{w.width ?? "—"}</td>
                      <td className="p-3 text-center">{w.length ?? "—"}</td>
                      <td className="p-3 text-center font-semibold">{w.quantity}</td>
                      <td className="p-3 font-bold">{w.customerName || "—"}</td>
                      <td className="p-3 text-center font-bold text-teal-800">
                        {w.orderNumber || "—"}
                      </td>
                      <td className="p-3">{w.reason || "—"}</td>
                      <td className="p-3 text-xs">
                        {w.notes || "—"}
                        {w.stationName ? ` | ایستگاه: ${w.stationName}` : ""}
                      </td>
                      <td className="p-3 text-center">
                        <span
                          className={`rounded-full px-3 py-1 text-xs font-bold ${stColor}`}
                        >
                          {st}
                        </span>
                      </td>
                      <td className="px-1.5 py-3 text-center font-bold text-teal-800 text-xs whitespace-nowrap">
                        {w.recutBarcode || "—"}
                      </td>
                      <td className="p-3 text-center">
                        {w.canReturn === false ? (
                          <span
                            className="text-[11px] font-semibold text-slate-500"
                            title={w.returnNote || ""}
                          >
                            {w.returnNote || "برگشت ممکن نیست"}
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => returnWaste(w)}
                            disabled={actionLoading}
                            title="برگشت ضایعات و بازگشت قطعه به تولید"
                            className="rounded-lg bg-orange-500 hover:bg-orange-600 px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50"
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
            </div>
          )}
        </div>
        </>
        )}
      </div>

      {showReprintModal && (
        <div className="fixed inset-0 z-[60] bg-black/50 flex items-center justify-center p-4 print:hidden">
          <div className="bg-white rounded-2xl p-6 w-full max-w-lg shadow-2xl">
            <h2 className="text-xl font-bold text-blue-950 mb-4">
              اجازه چاپ مجدد
            </h2>

            <div className="flex gap-2 mb-4">
              <button
                type="button"
                onClick={() => setReprintMode("simple")}
                className={`flex-1 rounded-xl px-3 py-2.5 text-sm font-bold border ${
                  reprintMode === "simple"
                    ? "bg-teal-500 text-white border-teal-600"
                    : "bg-white text-blue-900 border-teal-200"
                }`}
              >
                چاپ مجدد ساده
                <span className="block text-[11px] font-semibold opacity-90 mt-0.5">
                  بدون ثبت ضایعات قطعه
                </span>
              </button>
              <button
                type="button"
                onClick={() => setReprintMode("waste")}
                className={`flex-1 rounded-xl px-3 py-2.5 text-sm font-bold border ${
                  reprintMode === "waste"
                    ? "bg-orange-500 text-white border-orange-600"
                    : "bg-white text-blue-900 border-teal-200"
                }`}
              >
                با ثبت ضایعات
                <span className="block text-[11px] font-semibold opacity-90 mt-0.5">
                  علت + بخش + شخص
                </span>
              </button>
            </div>

            {reprintMode === "waste" ? (
              <div className="space-y-4">
                <div>
                  <label className="mb-1 block text-sm font-bold text-blue-900">
                    علت ضایعات
                  </label>
                  <textarea
                    value={wasteReason}
                    onChange={(e) => setWasteReason(e.target.value)}
                    rows={3}
                    className="w-full rounded-xl border border-teal-500/30 px-4 py-2.5 text-sm font-semibold focus:border-teal-500 focus:outline-none"
                    placeholder="علت را بنویسید..."
                  />
                </div>
                <div>
                  <label className="mb-1 block text-sm font-bold text-blue-900">
                    بخش مسبب
                  </label>
                  <select
                    value={wasteDepartment}
                    onChange={(e) =>
                      setWasteDepartment(e.target.value as "تولید" | "اداری")
                    }
                    className="w-full rounded-xl border border-teal-500/30 px-4 py-2.5 text-sm font-semibold focus:border-teal-500 focus:outline-none"
                  >
                    <option value="تولید">تولید</option>
                    <option value="اداری">اداری</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-sm font-bold text-blue-900">
                    شخص مسبب
                  </label>
                  <input
                    type="text"
                    value={wastePerson}
                    onChange={(e) => setWastePerson(e.target.value)}
                    className="w-full rounded-xl border border-teal-500/30 px-4 py-2.5 text-sm font-semibold focus:border-teal-500 focus:outline-none"
                    placeholder="نام شخص"
                  />
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-sm text-blue-800 bg-teal-50 border border-teal-100 rounded-xl p-3 font-semibold">
                  فقط اجازه چاپ مجدد ثبت می‌شود؛ قطعه ضایعات نمی‌شود و به صف برش
                  برنمی‌گردد.
                </p>
                <p className="text-sm font-bold text-blue-900">علت چاپ مجدد</p>
                <div className="flex flex-wrap gap-2">
                  {LABEL_REPRINT_REASONS.map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setLabelReprintReason(r)}
                      className={`rounded-xl border px-3 py-2 text-sm font-bold ${
                        labelReprintReason === r
                          ? "bg-teal-500 text-white border-teal-600"
                          : "bg-white border-teal-200 text-blue-900"
                      }`}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="mt-6 flex gap-3 justify-end">
              <button
                type="button"
                onClick={() => setShowReprintModal(false)}
                className="rounded-xl border border-gray-300 px-5 py-2.5 font-bold text-gray-700 hover:bg-gray-50"
              >
                انصراف
              </button>
              <button
                type="button"
                onClick={submitReprint}
                disabled={actionLoading}
                className={`rounded-xl px-5 py-2.5 font-bold text-white disabled:opacity-50 ${
                  reprintMode === "waste"
                    ? "bg-orange-500 hover:bg-orange-600"
                    : "bg-teal-500 hover:bg-teal-600"
                }`}
              >
                {actionLoading
                  ? "در حال ثبت..."
                  : reprintMode === "waste"
                    ? "تأیید ضایعات و چاپ مجدد"
                    : "تأیید چاپ مجدد ساده"}
              </button>
            </div>
          </div>
        </div>
      )}

      {showLabelPreview && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-start justify-center p-4 overflow-auto print:static print:bg-white print:p-0">
          <div className="bg-white rounded-2xl p-6 w-full max-w-5xl my-4 print:shadow-none print:rounded-none print:my-0 print:max-w-none print:p-0">
            <div className="flex justify-between items-center mb-4 print:hidden">
              <h2 className="text-xl font-bold text-blue-950">
                پیش‌نمایش لیبل‌ها ({labels.length} قطعه)
              </h2>
              <div className="flex gap-2">
                <button
                  onClick={
                    qzLabelPrinter
                      ? () => void printLabelsViaQz()
                      : handlePrintBrowser
                  }
                  className="rounded-xl bg-teal-500 hover:bg-teal-600 px-5 py-2.5 text-white font-bold"
                >
                  {qzLabelPrinter ? `چاپ با ${qzLabelPrinter}` : "چاپ"}
                </button>
                <button
                  onClick={closeLabelPreview}
                  className="rounded-xl border border-gray-300 px-5 py-2.5 font-bold text-gray-700"
                >
                  بستن
                </button>
              </div>
            </div>

            {/* وضعیت ثبت چاپ: فقط روی صفحه دیده می‌شود، در چاپ نیست */}
            {labelCommitState !== "idle" && (
              <div
                className={`mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-2.5 text-sm font-bold print:hidden ${
                  labelCommitState === "done"
                    ? "border-green-300 bg-green-50 text-green-900"
                    : labelCommitState === "error"
                      ? "border-red-300 bg-red-50 text-red-900"
                      : labelCommitState === "saving"
                        ? "border-blue-300 bg-blue-50 text-blue-900"
                        : "border-amber-300 bg-amber-50 text-amber-900"
                }`}
              >
                <span>
                  {labelCommitState === "pending" &&
                    "این فقط پیش‌نمایش است. وضعیت لیبل‌ها بعد از چاپ (بسته شدن پنجره‌ی چاپ) «چاپ‌شده» ثبت می‌شود؛ اگر فقط ببینی و ببندی، چیزی ثبت نمی‌شود."}
                  {labelCommitState === "saving" && "در حال ثبت..."}
                  {labelCommitState === "done" &&
                    "چاپ لیبل‌ها ثبت شد. اگر پنجره‌ی چاپ را لغو کردی و لیبل چاپ نشد، ثبت را لغو کن."}
                  {labelCommitState === "error" &&
                    "ثبت چاپ ناموفق بود. دوباره تلاش کن."}
                </span>
                {labelCommitState === "done" && (
                  <button
                    type="button"
                    onClick={undoLabelCommit}
                    className="rounded-lg border border-green-400 bg-white px-3 py-1.5 text-xs font-bold text-green-900 hover:bg-green-100"
                  >
                    چاپ نشد، ثبت را لغو کن
                  </button>
                )}
                {labelCommitState === "error" && (
                  <button
                    type="button"
                    onClick={() => void commitLabelPrint()}
                    className="rounded-lg border border-red-400 bg-white px-3 py-1.5 text-xs font-bold text-red-900 hover:bg-red-100"
                  >
                    ثبت دوباره
                  </button>
                )}
              </div>
            )}

            <div className="label-print-root flex flex-wrap gap-4 print:block">
              {labels.map((label, idx) => {
                const services = splitServices(labelText(label.servicesText))
                const customerStr = labelText(label.customerName) || "—"
                const dimsText = `${label.length ?? "—"} * ${label.width ?? "—"}=${label.quantity ?? 1}`
                return (
                  <div
                    key={`${label.productionItemId}-${idx}`}
                    className="label-page"
                  >
                  <div className="label-sheet" dir="rtl">
                    {/* بالا چپ: تاریخ‌ها و شماره سفارش */}
                    <div className="label-top">
                      <div className="label-dates">
                        <span className="lbl">تاریخ سفارش:</span>
                        <span className="val">{formatLabelDate(label.orderDate)}</span>
                        <span className="lbl">تاریخ تحویل:</span>
                        <span className="val">{formatLabelDate(label.deliveryDate)}</span>
                        <span className="lbl">شماره سفارش:</span>
                        <span className="val">{labelText(label.orderNumber) || "—"}</span>
                      </div>
                    </div>

                    <div className="label-line" />

                    <FitLabelBody
                      sig={[labelText(label.productName), dimsText, customerStr, ...services].join("|")}
                      maxPt={14}
                      minPt={8}
                    >
                      {/* ردیف اول: نام کالا (چپ) و نام مشتری (راست) */}
                      <div className="label-row1">
                        <div className="label-row1-left">
                          <FitLine
                            className="label-product"
                            text={labelText(label.productName)}
                          />
                        </div>
                        <div className="label-row1-right">
                          <FitLine className="label-customer" text={customerStr} />
                        </div>
                      </div>

                      {/* ابعاد: یک سطر کامل */}
                      <FitLine className="label-dims" text={dimsText} />

                      <div className="label-main">
                        {/* چپ: توضیحات زیر ابعاد و بارکد پایین چپ */}
                        <div className="label-left fit-box">
                          {label.notes ? (
                            <FitLines
                              className="label-notes"
                              lines={[labelText(label.notes)]}
                              maxPt={10}
                              minPt={7}
                            />
                          ) : null}
                          {labelText(label.installationCode) ? (
                            <div
                              className="label-notes"
                              style={{
                                fontWeight: 800,
                                fontSize: "9pt",
                                lineHeight: 1.15,
                                marginTop: 1,
                              }}
                            >
                              {`کد نصب: ${labelText(label.installationCode)}`}
                            </div>
                          ) : null}
                          <div className="label-barcode">
                            <svg
                              id={`barcode-${label.productionItemId}-${idx}`}
                              width="96"
                              height="38"
                            />
                          </div>
                        </div>

                        {/* راست: خدمات، هر کدام در یک سطر، زیر ردیف ابعاد */}
                        <div className="label-right fit-box">
                          {services.map((sv, i) => (
                            <FitLine key={i} className="label-service" text={sv} />
                          ))}
                        </div>
                      </div>
                    </FitLabelBody>
                  </div>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      )}

      {showReportPreview && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-start justify-center p-4 overflow-auto print:static print:bg-white print:p-0">
          <div className="bg-white rounded-2xl p-4 w-full max-w-5xl my-4 print:shadow-none print:rounded-none print:my-0 print:max-w-none print:p-1">
            <div className="flex justify-between items-center mb-3 print:hidden">
              <h2 className="text-xl font-bold text-blue-950">
                برگه برنامه‌ریزی برش
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={reportPaper}
                  onChange={(e) =>
                    changeReportPaper(e.target.value as ReportPaper)
                  }
                  title="اندازه‌ی کاغذ چاپ"
                  className="rounded-xl border border-blue-300 bg-white px-3 py-2.5 text-sm font-bold text-blue-900 focus:border-blue-500 focus:outline-none"
                >
                  <option value="A4">کاغذ A4</option>
                  <option value="A5">کاغذ A5 (عمودی)</option>
                  <option value="A5L">کاغذ A5 (افقی)</option>
                </select>
                <button
                  onClick={exportReportExcel}
                  className="rounded-xl bg-emerald-600 hover:bg-emerald-700 px-5 py-2.5 text-white font-bold"
                >
                  خروجی Excel
                </button>
                <button
                  onClick={handlePrintBrowser}
                  className="rounded-xl bg-blue-600 hover:bg-blue-700 px-5 py-2.5 text-white font-bold"
                >
                  چاپ برگه
                </button>
                <button
                  onClick={() => setShowReportPreview(false)}
                  className="rounded-xl border border-gray-300 px-5 py-2.5 font-bold text-gray-700"
                >
                  بستن
                </button>
              </div>
            </div>

            <div className="report-sheet text-black" dir="rtl">
              <div className="text-center mb-2">
                <h3 className="text-xl font-black tracking-wide">
                  لیست برش CNC
                </h3>
                <div className="flex justify-between text-sm mt-2 px-1 font-bold">
                  <span>
                    نام کالا: <strong>{reportTitleProduct}</strong>
                  </span>
                  <span>{todayFa}</span>
                </div>
              </div>

              <table className="w-full border-collapse text-[12px] font-bold">
                <thead>
                  <tr>
                    {[
                      { h: "ردیف" },
                      { h: "بارکد" },
                      { h: "کد نصب" },
                      { h: "سفارش" },
                      { h: "تاریخ سفارش" },
                      { h: "تاریخ تحویل" },
                      { h: "نام مشتری" },
                      { h: "متراژ" },
                      { h: "تعداد" },
                      { h: "عرض" },
                      { h: "طول" },
                      { h: "خدمات", minW: "190px" },
                    ].map(({ h, minW }) => (
                      <th
                        key={h}
                        style={minW ? { minWidth: minW } : undefined}
                        className="border border-black p-1.5 font-black bg-gray-100 text-[12px]"
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {reportRows.map((row, idx) => (
                    <tr key={row.productionItemId}>
                      <td className="border border-black p-1.5 text-center font-black">
                        {idx + 1}
                      </td>
                      <td className="border border-black p-1 text-center">
                        <svg
                          id={`report-barcode-${row.productionItemId}`}
                          className="mx-auto"
                          style={{ display: "block", margin: "0 auto" }}
                        />
                      </td>
                      <td className="border border-black p-1.5 text-center font-bold">
                        {row.installationCode || "—"}
                      </td>
                      <td className="border border-black p-1.5 text-center font-black">
                        {row.orderNumber || "—"}
                      </td>
                      <td className="border border-black p-1.5 text-center font-bold">
                        {formatFaDate(row.orderDate)}
                      </td>
                      <td className="border border-black p-1.5 text-center font-bold">
                        <div>{row.priority || "عادی"}</div>
                        <div className="text-[11px]">
                          {formatFaDate(row.deliveryDate)}
                        </div>
                      </td>
                      <td className="border border-black p-1.5 font-black">
                        {row.customerName || "—"}
                      </td>
                      <td className="border border-black p-1.5 text-center font-bold">
                        {row.meterage != null
                          ? Number(row.meterage).toFixed(2)
                          : "—"}
                      </td>
                      <td className="border border-black p-1.5 text-center font-black">
                        {row.quantity}
                      </td>
                      <td className="border border-black p-1.5 text-center font-black">
                        {row.width ?? "—"}
                      </td>
                      <td className="border border-black p-1.5 text-center font-black">
                        {row.length ?? "—"}
                      </td>
                      <td className="border border-black p-1.5 text-[11px] font-bold leading-5 whitespace-pre-line">
                        {[row.servicesText, row.notes]
                          .filter((t) => t && String(t).trim())
                          .join("\n") || "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-gray-100">
                    <td
                      colSpan={7}
                      className="border border-black p-1.5 text-center font-black"
                    >
                      جمع کل
                    </td>
                    <td className="border border-black p-1.5 text-center font-black">
                      {totalMeterage.toFixed(2)}
                    </td>
                    <td className="border border-black p-1.5 text-center font-black">
                      {totalQuantity}
                    </td>
                    <td colSpan={2} className="border border-black p-1.5" />
                    <td className="border border-black p-1.5" />
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}