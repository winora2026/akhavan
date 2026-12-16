"use client"

import { useState, useRef, useEffect, useLayoutEffect, useMemo } from "react"
import { createPortal } from "react-dom"
import { computeOrderTotals } from "@/lib/orderTotals"
import Link from "next/link"
import TasksCard from "@/components/TasksCard"

const FISCAL_KEY = "akhavan_fiscal_year"

function toFaDigits(s: string) {
  return s.replace(/[0-9]/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)])
}

// ساعت زنده + تاریخ شمسی + تهران و دما (کارت پایین داشبورد)
const WEATHER_URL =
  "https://api.open-meteo.com/v1/forecast?latitude=35.6892&longitude=51.3890&current=temperature_2m&timezone=Asia%2FTehran"

function LiveClock({ large = false }: { large?: boolean }) {
  const [now, setNow] = useState<Date | null>(null)
  const [temp, setTemp] = useState<number | null>(null)

  useEffect(() => {
    setNow(new Date())
    const t = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(t)
  }, [])

  useEffect(() => {
    let alive = true
    const load = async () => {
      try {
        const res = await fetch(WEATHER_URL, { cache: "no-store" })
        const data = await res.json()
        const value = data?.current?.temperature_2m
        if (alive && typeof value === "number") setTemp(Math.round(value))
      } catch {
        // بدون اینترنت، خط تیره می‌ماند
      }
    }
    void load()
    const id = setInterval(load, 15 * 60 * 1000)
    return () => {
      alive = false
      clearInterval(id)
    }
  }, [])

  const rawTime = now
    ? now.toLocaleTimeString("en-GB", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false,
        timeZone: "Asia/Tehran",
      })
    : ""
  const [rawHhmm, rawSs] = rawTime.split(/:(?=\d{2}$)/)
  const hhmm = rawHhmm ? toFaDigits(rawHhmm) : "--:--"
  const ss = rawSs ? toFaDigits(rawSs) : "--"
  // ترتیب تاریخ مثل نمونه: «شنبه، ۲۱ آذر ۱۴۰۵»
  const dateParts = now
    ? Object.fromEntries(
        new Intl.DateTimeFormat("fa-IR", {
          weekday: "long",
          day: "numeric",
          month: "long",
          year: "numeric",
          timeZone: "Asia/Tehran",
        })
          .formatToParts(now)
          .filter((p) => p.type !== "literal")
          .map((p) => [p.type, p.value])
      )
    : null
  const date = dateParts
    ? `${dateParts.weekday}، ${dateParts.day} ${dateParts.month} ${dateParts.year}`
    : ""
  const tempText = temp === null ? "—" : `${toFaDigits(String(temp))}°C`

  return (
    <div
      className={`inline-flex flex-col items-stretch rounded-[18px] border border-white/25 bg-[#03141f]/15 text-right shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_10px_30px_-22px_rgba(0,0,0,0.9)] ${
        large ? "px-3 py-2.5" : "px-2.5 py-2"
      }`}
    >
      <div className="flex items-end justify-end gap-1.5 self-end" dir="ltr">
        <span
          className={`font-black leading-none tracking-tight tabular-nums text-white ${
            large ? "text-[40px] sm:text-[44px]" : "text-[24px] sm:text-[28px]"
          }`}
          style={{ textShadow: "0 2px 10px rgba(0,0,0,0.55)" }}
        >
          {hhmm}
        </span>
        <span
          className={`mb-1 font-bold tabular-nums text-cyan-100 ${
            large ? "text-[15px]" : "text-[13px]"
          }`}
          style={{ textShadow: "0 2px 8px rgba(0,0,0,0.55)" }}
        >
          {ss}
        </span>
      </div>

      <div className="my-1.5 h-px w-full bg-white/25" />

      <div className="flex items-center justify-end gap-1.5 whitespace-nowrap text-[14.5px] font-bold text-white">
        <span className="truncate" style={{ textShadow: "0 2px 8px rgba(0,0,0,0.55)" }}>
          {date}
        </span>
        <svg
          className="h-[15px] w-[15px] shrink-0 text-cyan-200"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.9}
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <rect x="3.5" y="5" width="17" height="15" rx="2.5" />
          <path strokeLinecap="round" d="M3.5 9.5h17M8 3.5v3M16 3.5v3" />
        </svg>
      </div>

      <div className="mt-1.5 flex items-center justify-end gap-2 whitespace-nowrap text-[14.5px] font-bold text-white">
        <span className="flex items-center gap-1">
          <span style={{ textShadow: "0 2px 8px rgba(0,0,0,0.55)" }}>تهران</span>
          <svg
            className="h-[15px] w-[15px] shrink-0 text-cyan-200"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.9}
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <path d="M12 21s7-6.1 7-11a7 7 0 1 0-14 0c0 4.9 7 11 7 11Z" />
            <circle cx="12" cy="10" r="2.5" />
          </svg>
        </span>
        <span className="h-3.5 w-px bg-white/30" />
        <span className="flex items-center gap-1">
          <svg
            className="h-[15px] w-[15px] shrink-0 text-amber-300"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.9}
            strokeLinecap="round"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M19.1 4.9l-1.4 1.4M6.3 17.7l-1.4 1.4" />
          </svg>
          <span className="tabular-nums" dir="ltr" style={{ textShadow: "0 2px 8px rgba(0,0,0,0.55)" }}>
            {tempText}
          </span>
        </span>
      </div>
    </div>
  )
}


const KPI_ICONS: Record<string, string> = {
  cart: "M3 4h2l2.2 10.2a2 2 0 0 0 2 1.6h7.9a2 2 0 0 0 2-1.6L21 7H6",
  layers: "M12 3 3 8l9 5 9-5-9-5Zm-9 8 9 5 9-5",
  cash: "M3 7h18v10H3zM7 12h.01M17 12h.01M12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z",
  users:
    "M16 20v-1.5a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4V20M9.5 10.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM21 20v-1.5a4 4 0 0 0-3-3.87M16.5 3.6a3.5 3.5 0 0 1 0 6.8",
  doc: "M7 3h7l4 4v14H7zM14 3v4h4",
  user: "M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 9a7 7 0 0 1 14 0",
  chart: "M4 20V9M10 20V4M16 20v-7M22 20H2",
}

function BrandMark({ className = "h-7 w-7" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 40 40" aria-hidden="true">
      <path d="M18.2 1.2V31.4L1.4 25.4 18.2 1.2Z" fill="#8ed3cd" />
      <path d="M21.8 4.6V39L38.6 32.9 21.8 4.6Z" fill="#eef7f8" />
    </svg>
  )
}

function BrandWordmark() {
  return (
    <div className="flex w-full flex-col items-center gap-1" dir="ltr">
      <BrandMark className="h-11 w-11 shrink-0 drop-shadow-[0_4px_14px_rgba(42,182,200,0.45)]" />
      <span className="w-full text-center text-[19px] font-light leading-none tracking-[0.3em] text-white">
        AKHAVAN
      </span>
      <span className="text-[7px] font-bold tracking-[0.3em] text-white/45">
        GLASS &amp; MIRROR
      </span>
    </div>
  )
}

function KpiIcon({ name }: { name: string }) {
  return (
    <svg
      className="h-7 w-7"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {name === "cart" && (
        <>
          <path d="M2.6 3.6h2.1l2.2 9.8a1.9 1.9 0 0 0 1.9 1.5h7.6a1.9 1.9 0 0 0 1.9-1.5l1.4-6.2H6.1" />
          <circle cx="9.6" cy="19.4" r="1.1" />
          <circle cx="16.8" cy="19.4" r="1.1" />
        </>
      )}
      {name === "layers" && (
        <>
          <circle cx="12" cy="12" r="3.4" />
          <path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1 1.56V21a2 2 0 1 1-4 0v-.09A1.7 1.7 0 0 0 8.9 19.4a1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.56-1H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.6 8.9a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34H9a1.7 1.7 0 0 0 1-1.56V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1 1.56 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87V9a1.7 1.7 0 0 0 1.56 1H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.51 1Z" />
        </>
      )}
      {name === "cash" && (
        <>
          <path d="M9.6 2.6h4.8l-1.1 3.1H10.7L9.6 2.6Z" />
          <path d="M8.7 5.7h6.6A4.7 4.7 0 0 1 20 10.4v5.2a4.7 4.7 0 0 1-4.7 4.7H8.7A4.7 4.7 0 0 1 4 15.6v-5.2a4.7 4.7 0 0 1 4.7-4.7Z" />
          <path d="M12 9.4v6M13.7 10.8c-.4-.5-1-.8-1.7-.8-1 0-1.8.6-1.8 1.4 0 .9.8 1.2 1.8 1.4 1 .2 1.8.6 1.8 1.5s-.8 1.5-1.8 1.5c-.8 0-1.5-.3-1.9-.9" />
        </>
      )}
      {name === "users" && (
        <>
          <path d="M15.4 20.2v-1.6a3.6 3.6 0 0 0-3.6-3.6H6.6A3.6 3.6 0 0 0 3 18.6v1.6" />
          <circle cx="9.2" cy="7.9" r="3.5" />
          <path d="M21 20.2v-1.6a3.6 3.6 0 0 0-2.7-3.5M16.2 4.6a3.5 3.5 0 0 1 0 6.7" />
        </>
      )}
    </svg>
  )
}

function tehranDayKey(d: Date) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tehran",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d)
}

// نام ایستگاه‌ها را برای مقایسه یکسان می‌کند (فاصله، نیم‌فاصله و رقم فارسی/عربی)
function stationKey(name: string) {
  return String(name || "")
    .replace(/[\u064A\u0649]/g, "ی")
    .replace(/\u0643/g, "ک")
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[\s\u200c\u200e\u200f]+/g, "")
    .trim()
}

function faNum(n: number) {
  return toFaDigits(Math.round(n || 0).toLocaleString("en-US"))
}

function timeAgo(d: any) {
  const t = new Date(d || 0).getTime()
  if (!t) return ""
  const mins = Math.round((Date.now() - t) / 60000)
  if (mins < 60) return `${faNum(Math.max(mins, 1))} دقیقه پیش`
  const hours = Math.round(mins / 60)
  if (hours < 24) return `${faNum(hours)} ساعت پیش`
  return `${faNum(Math.round(hours / 24))} روز پیش`
}

function fmtShort(n: number) {
  if (n >= 1e9) return `${toFaDigits((n / 1e9).toFixed(n >= 1e10 ? 0 : 1))}B`
  if (n >= 1e6) return `${toFaDigits((n / 1e6).toFixed(0))}M`
  if (n >= 1e3) return `${toFaDigits((n / 1e3).toFixed(0))}K`
  return faNum(n)
}

function fmtMoney(n: number) {
  if (n >= 1e9) return `${toFaDigits((n / 1e9).toFixed(1))} میلیارد`
  if (n >= 1e6) return faNum(n / 1e6)
  if (n >= 1e3) return faNum(n / 1e3)
  return faNum(n)
}

function sparkPoints(values: number[], w = 60, h = 24) {
  if (!values.length) return ""
  const max = Math.max(...values, 1)
  const step = values.length > 1 ? w / (values.length - 1) : w
  return values
    .map((v, i) => `${(i * step).toFixed(1)},${(h - 3 - (v / max) * (h - 6)).toFixed(1)}`)
    .join(" ")
}

function areaPoints(values: number[], w = 100, h = 40) {
  const line = sparkPoints(values, w, h)
  if (!line) return ""
  return `0,${h} ${line} ${w},${h}`
}

// نمودار سینوسی برای کارت‌های KPI
function sparkPath(values: number[], w = 60, h = 24) {
  const n = Math.max(values.length || 6, 6)
  const amp = (h - 6) / 2
  const mid = h / 2
  const pts: [number, number][] = []
  for (let i = 0; i < n; i++) {
    const t = n > 1 ? i / (n - 1) : 0.5
    const x = t * w
    const y = mid - amp * Math.sin(t * Math.PI * 2)
    pts.push([x, y])
  }
  let d = `M ${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i]
    const p1 = pts[i]
    const p2 = pts[i + 1]
    const p3 = pts[i + 2] || pts[i + 1]
    const c1x = p1[0] + (p2[0] - p0[0]) / 6
    const c1y = p1[1] + (p2[1] - p0[1]) / 6
    const c2x = p2[0] - (p3[0] - p1[0]) / 6
    const c2y = p2[1] - (p3[1] - p1[1]) / 6
    d += ` C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`
  }
  return d
}

// خط نرم (منحنی) برای نمودار بزرگ
function chartGeometry(values: number[], w = 300, h = 96, pad = 7) {
  const n = values.length
  if (!n) return { path: "", area: "", pts: [] as [number, number][] }
  const max = Math.max(...values, 1)
  const step = n > 1 ? (w - pad * 2) / (n - 1) : 0
  const pts = values.map(
    (v, i) =>
      [pad + i * step, h - pad - (Math.max(v, 0) / max) * (h - pad * 2)] as [
        number,
        number,
      ]
  )
  let path = `M ${pts[0][0].toFixed(2)} ${pts[0][1].toFixed(2)}`
  for (let i = 0; i < n - 1; i++) {
    const p0 = pts[i - 1] || pts[i]
    const p1 = pts[i]
    const p2 = pts[i + 1]
    const p3 = pts[i + 2] || pts[i + 1]
    const c1x = p1[0] + (p2[0] - p0[0]) / 6
    const c1y = p1[1] + (p2[1] - p0[1]) / 6
    const c2x = p2[0] - (p3[0] - p1[0]) / 6
    const c2y = p2[1] - (p3[1] - p1[1]) / 6
    path += ` C ${c1x.toFixed(2)} ${c1y.toFixed(2)}, ${c2x.toFixed(2)} ${c2y.toFixed(2)}, ${p2[0].toFixed(2)} ${p2[1].toFixed(2)}`
  }
  const area = `${path} L ${pts[n - 1][0].toFixed(2)} ${h} L ${pts[0][0].toFixed(2)} ${h} Z`
  return { path, area, pts }
}

const BG_CANDIDATES = ["/bg-winter.jpg", "/bg-winter-pine.jpg"]

/** جملات انگیزشی روزانه — هر روز یکی به ترتیب نمایش داده می‌شود */
const MOTIVATION_QUOTES = [
  "امیدواریم روز کاری خوبی در کارخانهٔ اخوان داشته باشید",
  "امروز روز خوبی برای ساختن یک روز عالی است؛ با انرژی شروع کن",
  "کار کوچک امروز، نتیجهٔ بزرگ فردا را می‌سازد",
  "به آنچه می‌خواهی فکر کن، به آنچه داری شکر کن و برای بهترین تلاش کن",
  "موفقیت از تکرار کارهای ساده به دست می‌آید",
  "امروز با لبخند شروع کن؛ حال خوب مسری است",
  "هر روز فرصت تازه‌ای برای بهتر شدن است",
  "به کارت افتخار کن؛ کیفیت کارت امضای توست",
  "قدم‌های کوچک هر روز، مسیر بزرگ را می‌سازد",
  "تمرکز روی امروز، بهترین سرمایه‌گذاری است",
  "انرژی مثبتت را با همکارانت تقسیم کن",
  "سخت‌کوشی امروز، آرامش فردا را می‌آورد",
  "با انگیزه کار کن و از نتیجه‌اش لذت ببر",
  "بهترین روزت را امروز بساز",
  "هر تلاشی ارزش داشتنی است، حتی اگر کوچک باشد",
  "کار تیمی خوب، کارها را ساده‌تر می‌کند",
  "امروز یک قدم به هدف‌هایت نزدیک‌تر شو",
  "خوش‌اخلاقی و صبر، کلید موفقیت در کار است",
  "روزت را با برنامه شروع کن تا آرامش داشته باشی",
  "به خودت باور داشته باش؛ توانایی‌ات بیشتر از آن است که فکر می‌کنی",
  "شکر نعمت‌ها، برکت کار را بیشتر می‌کند",
  "هر روز یک آغاز تازه است؛ امروز را هدر نده",
  "با دقت و حوصله کار کن؛ نتیجه‌اش را خواهی دید",
  "انگیزه‌ات را از هدف‌هایت بگیر، نه از سختی‌ها",
  "لبخند بزن و مطمئن باش روز خوبی در پیش داری",
  "به دیگران کمک کن؛ موفقیت واقعی در همین است",
  "امروز بهترین نسخهٔ خودت باش",
  "سپاسگزار باش و با انرژی کارت را ادامه بده",
  "زحمت امروز، افتخار فردا است",
  "مثبت فکر کن، مثبت کار کن و مثبت زندگی کن",
]

type SubItem = {
  title: string
  href: string
  icon: string
  indent?: boolean
}

type SalesRootItem = {
  key: string
  title: string
  icon: string
  href?: string
  children?: SubItem[]
}

/** زیرمنوی کنار منو: با Portal روی کل صفحه باز می‌شود تا از قاب منو بیرون نزند
 *  و موقعیتش طوری تنظیم می‌شود که کامل داخل صفحه بماند. */
function SubMenu({
  items,
  onClose,
}: {
  items: SubItem[]
  onClose: () => void
}) {
  const panelRef = useRef<HTMLDivElement>(null)
  const anchorRef = useRef<HTMLElement | null>(null)
  const [pos, setPos] = useState<{
    right: number
    top: number
    maxHeight: number
  } | null>(null)

  useLayoutEffect(() => {
    const el = panelRef.current
    if (el && !anchorRef.current) {
      anchorRef.current = el.parentElement
    }

    const update = () => {
      const anchor = anchorRef.current
      if (!anchor) return
      if (window.innerWidth < 1024) {
        setPos(null)
        return
      }
      const r = anchor.getBoundingClientRect()
      const maxHeight = Math.max(
        160,
        Math.min(window.innerHeight - 16, window.innerHeight * 0.84)
      )
      const h = Math.min(panelRef.current?.scrollHeight || 320, maxHeight)
      let top = r.top
      if (top + h > window.innerHeight - 8) top = window.innerHeight - 8 - h
      if (top < 8) top = 8
      // ۶ پیکسل فاصله از لبهٔ منو
      const right = Math.min(
        Math.max(8, window.innerWidth - r.left + 6),
        window.innerWidth - 200
      )
      setPos({ right, top, maxHeight })
    }
    update()
    const raf = requestAnimationFrame(update)
    window.addEventListener("resize", update)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener("resize", update)
    }
  }, [items])

  const panel = (
    <div
      ref={panelRef}
      className="rounded-2xl bg-[#061925] border border-sky-300/40 shadow-[0_20px_55px_rgba(0,0,0,0.75)] p-2 overflow-y-auto"
      style={pos ? { maxHeight: pos.maxHeight } : undefined}
    >
      <div className="flex flex-col gap-1">
        {items.map((sub) => (
          <Link
            key={sub.href + sub.title}
            href={sub.href}
            role="menuitem"
            onClick={onClose}
            className={`flex items-center gap-3 px-3 py-2.5 rounded-xl bg-white/[0.04] hover:bg-sky-400/25 focus:bg-sky-400/25 focus:outline-none focus:ring-2 focus:ring-teal-500 transition group ${
              sub.indent ? "mr-4 border-r-2 border-sky-300/40" : ""
            }`}
          >
            <div className="w-10 h-10 rounded-lg bg-white/10 flex items-center justify-center border border-white/30 shrink-0">
              <svg
                className="w-5 h-5 text-white"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2.4}
                  d={sub.icon}
                />
              </svg>
            </div>
            <span className="text-base font-black text-white whitespace-nowrap">
              {sub.title}
            </span>
          </Link>
        ))}
      </div>
    </div>
  )

  if (pos) {
    return createPortal(
      <div
        data-submenu="true"
        className="fixed z-[80] min-w-[240px]"
        style={{ right: pos.right, top: pos.top, maxHeight: pos.maxHeight }}
        role="menu"
        onMouseLeave={onClose}
      >
        {panel}
      </div>,
      document.body
    )
  }

  return (
    <div className="z-50 w-full min-w-[240px] mt-1" role="menu" onMouseLeave={onClose}>
      {panel}
    </div>
  )
}

export default function HomePage() {
  const [showSalesMenu, setShowSalesMenu] = useState(false)
  const [salesFlyout, setSalesFlyout] = useState<string | null>(null)
  const [showExecutionMenu, setShowExecutionMenu] = useState(false)
  const [showProductionMenu, setShowProductionMenu] = useState(false)
  const [showFinanceMenu, setShowFinanceMenu] = useState(false)
  const [showHrMenu, setShowHrMenu] = useState(false)
  const [showReportsMenu, setShowReportsMenu] = useState(false)
  const [showSettingsMenu, setShowSettingsMenu] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [fiscalYear, setFiscalYear] = useState("1405")
  const [editingFiscal, setEditingFiscal] = useState(false)
  const [currentUser, setCurrentUser] = useState<{
    displayName: string
    role: string
    stationName?: string | null
    avatarUrl?: string | null
  } | null>(null)
  const [bgUrl, setBgUrl] = useState<string>(BG_CANDIDATES[0])
  const [now, setNow] = useState<Date | null>(null)

  // فقط یک‌بار در mount محاسبه می‌شود تا رندر کل صفحه هر ثانیه تکرار نشود
  useEffect(() => {
    setNow(new Date())
  }, [])

  const [chartRange, setChartRange] = useState(6)
  const [search, setSearch] = useState("")
  const [dash, setDash] = useState<{ orders: any[]; prod: any[] }>({
    orders: [],
    prod: [],
  })

  const [stationOverview, setStationOverview] = useState<any[]>([])
  const [refreshing, setRefreshing] = useState(false)

  // داده فقط یک‌بار با ورود به داشبورد خوانده می‌شود؛ بعد از آن فقط با دکمه رفرش
  const loadDash = async () => {
    setRefreshing(true)
    try {
      const [dashRes, ordersRes, prodRes] = await Promise.all([
        fetch("/api/production/dashboard", { cache: "no-store" })
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null),
        fetch("/api/orders", { cache: "no-store" })
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null),
        fetch("/api/production/orders", { cache: "no-store" })
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null),
      ])
      const orderList = Array.isArray(ordersRes)
        ? ordersRes
        : Array.isArray((ordersRes as any)?.orders)
          ? (ordersRes as any).orders
          : []
      const prodList = Array.isArray(prodRes)
        ? prodRes
        : Array.isArray((prodRes as any)?.orders)
          ? (prodRes as any).orders
          : []
      setStationOverview(
        Array.isArray((dashRes as any)?.stationStats)
          ? (dashRes as any).stationStats
          : []
      )
      setDash({ orders: orderList, prod: prodList })
    } catch {}
    finally {
      setRefreshing(false)
    }
  }

  useEffect(() => {
    loadDash()
  }, [])

  const stats = useMemo(() => {
    const orders: any[] = dash.orders
    const prod: any[] = dash.prod

    const revenue = orders.reduce(
      (sum, o) => sum + (computeOrderTotals(o).finalTotal || 0),
      0
    )
    const meterage = orders.reduce(
      (sum, o) => sum + (Number(o.totalMeterage) || 0),
      0
    )
    const customers = new Set(
      orders.map((o) => o.customerId).filter(Boolean)
    ).size

    // امروز به وقت تهران (برای سفارش‌ها و فاکتورهای همان روز)
    const todayKey = tehranDayKey(new Date())
    const dayOf = (o: any) =>
      tehranDayKey(new Date(o.orderDate || o.createdAt || 0))
    const todayOrders = orders.filter((o) => dayOf(o) === todayKey)
    const todayInvoices = orders.filter(
      (o) =>
        o.status === "فاکتور" &&
        tehranDayKey(
          new Date(o.invoicedAt || o.orderDate || o.createdAt || 0)
        ) === todayKey
    )
    const todayOrdersCount = todayOrders.length
    const todayInvoicesCount = todayInvoices.length
    const todayRevenue = todayInvoices.reduce(
      (sum, o) => sum + (computeOrderTotals(o).finalTotal || 0),
      0
    )

    const today = new Date()
    const months = Array.from({ length: 6 }, (_, idx) => {
      const d = new Date(today.getFullYear(), today.getMonth() - (5 - idx), 1)
      const key = `${d.getFullYear()}-${d.getMonth()}`
      const inMonth = orders.filter((o) => {
        const od = new Date(o.orderDate || o.createdAt || 0)
        return `${od.getFullYear()}-${od.getMonth()}` === key
      })
      return {
        label: d.toLocaleDateString("fa-IR", { month: "long" }),
        value: inMonth.reduce(
          (sum, o) => sum + (computeOrderTotals(o).finalTotal || 0),
          0
        ),
        count: inMonth.length,
        customers: new Set(
          inMonth.map((o) => o.customerId).filter(Boolean)
        ).size,
        meterage: inMonth.reduce(
          (sum, o) => sum + (Number(o.totalMeterage) || 0),
          0
        ),
      }
    })

    const weeks = Array.from({ length: 4 }, (_, w) => {
      const start = new Date(today.getFullYear(), today.getMonth(), 1 + w * 7)
      const end =
        w === 3
          ? new Date(today.getFullYear(), today.getMonth() + 1, 1)
          : new Date(today.getFullYear(), today.getMonth(), 1 + (w + 1) * 7)
      const inWeek = orders.filter((o) => {
        const od = new Date(o.orderDate || o.createdAt || 0)
        return od >= start && od < end
      })
      return {
        label: `هفته ${toFaDigits(String(w + 1))}`,
        count: inWeek.length,
      }
    })

    const growth = (pick: (m: (typeof months)[number]) => number) => {
      const last = pick(months[months.length - 1])
      const prev = pick(months[months.length - 2])
      if (!prev) return null
      return Math.round(((last - prev) / prev) * 100)
    }

    const done = prod.filter((p) => String(p.status || "").includes("تکمیل")).length
    const waiting = prod.filter((p) => String(p.status || "").includes("انتظار")).length
    const doing = Math.max(prod.length - done - waiting, 0)

    const productMap = new Map<string, number>()
    for (const o of orders) {
      for (const it of o.items || []) {
        const name = String(it.productName || "سایر")
        productMap.set(
          name,
          (productMap.get(name) || 0) + (Number(it.meterage) || 0)
        )
      }
    }
    const topProducts = [...productMap.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([name, value]) => ({ name, meterage: value }))

    const recent = [...orders]
      .sort(
        (a, b) =>
          new Date(b.createdAt || b.orderDate || 0).getTime() -
          new Date(a.createdAt || a.orderDate || 0).getTime()
      )
      .slice(0, 4)

    const pending = prod
      .filter((p) => String(p.status || "").includes("انتظار"))
      .slice(0, 3)

    return {
      revenue,
      todayOrdersCount,
      todayInvoicesCount,
      todayRevenue,
      meterage,
      customers,
      growth: {
        revenue: growth((m) => m.value),
        count: growth((m) => m.count),
        meterage: growth((m) => m.meterage),
        customers: growth((m) => m.customers),
      },
      ordersCount: orders.length,
      months,
      weeks,
      done,
      waiting,
      doing,
      prodTotal: prod.length || 1,
      topProducts,
      recent,
      pending,
    }
  }, [dash])

  const totalDoneMeterage = stationOverview.reduce(
    (sum, st) => sum + (Number(st.doneMeterage) || 0),
    0
  )

  // فقط ایستگاه خود کاربر تولید (مثلاً برش) برای کارت «متراژ باقی مانده»
  const myStation = useMemo(() => {
    const mine = stationKey(currentUser?.stationName || "")
    if (!mine) return null
    return (
      stationOverview.find((st: any) => stationKey(String(st.name || "")) === mine) ||
      null
    )
  }, [stationOverview, currentUser?.stationName])
  const stationQueueHref = `/production/station-queue?station=${encodeURIComponent(
    myStation?.name || currentUser?.stationName || ""
  )}`

  const chartMonths: { label: string; count: number }[] =
    chartRange === 1 ? stats.weeks : stats.months.slice(-chartRange)
  const chartSeries = [...chartMonths].reverse()
  const chartGeo = chartGeometry(chartSeries.map((m) => m.count))
  const chartMax = Math.max(...chartMonths.map((m) => m.count), 0)
  const chartLast = chartGeo.pts[0]

  const tehranHour = now
    ? Number(
        now.toLocaleTimeString("en-GB", {
          hour: "2-digit",
          hour12: false,
          timeZone: "Asia/Tehran",
        })
      )
    : 9
  const greeting =
    tehranHour >= 8 && tehranHour < 11
      ? "صبح بخیر"
      : tehranHour >= 11 && tehranHour < 16
        ? "وقت بخیر"
        : tehranHour >= 16 && tehranHour < 19
          ? "عصر بخیر"
          : "شب بخیر"
  // جملهٔ انگیزشی روز: هر روز به وقت تهران یک جملهٔ ثابت و متفاوت با روز قبل
  const dayIndex = now
    ? Math.floor(
        new Date(`${tehranDayKey(now)}T00:00:00Z`).getTime() / 86400000
      )
    : 0
  const dailyQuote =
    MOTIVATION_QUOTES[((dayIndex % MOTIVATION_QUOTES.length) + MOTIVATION_QUOTES.length) % MOTIVATION_QUOTES.length]
  const dateText = now
    ? now.toLocaleDateString("fa-IR", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
        timeZone: "Asia/Tehran",
      })
    : ""

  const salesRef = useRef<HTMLDivElement>(null)
  const executionRef = useRef<HTMLDivElement>(null)
  const productionRef = useRef<HTMLDivElement>(null)
  const financeRef = useRef<HTMLDivElement>(null)
  const hrRef = useRef<HTMLDivElement>(null)
  const reportsRef = useRef<HTMLDivElement>(null)
  const settingsRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const saved = localStorage.getItem(FISCAL_KEY)
    if (saved) setFiscalYear(saved)
  }, [])

  useEffect(() => {
    let cancelled = false
    let i = 0
    const tryNext = () => {
      if (cancelled || i >= BG_CANDIDATES.length) return
      const url = BG_CANDIDATES[i++]
      const img = new Image()
      img.onload = () => {
        if (!cancelled) setBgUrl(url)
      }
      img.onerror = () => tryNext()
      img.src = url
    }
    tryNext()
    return () => {
      cancelled = true
    }
  }, [])

  const saveFiscalYear = (value: string) => {
    const v = value.trim() || "1405"
    setFiscalYear(v)
    localStorage.setItem(FISCAL_KEY, v)
    setEditingFiscal(false)
  }

  const handleLogout = async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST" })
    } catch (e) {
      console.error(e)
    } finally {
      window.location.href = "/login"
    }
  }

  useEffect(() => {
    ;(async () => {
      try {
        const res = await fetch("/api/auth/me")
        if (!res.ok) return
        const data = await res.json()
        if (data.user) {
          setCurrentUser({
            displayName: data.user.displayName,
            role: data.user.role,
            stationName: data.user.stationName || null,
            avatarUrl: data.user.avatarUrl || null,
          })
        }
      } catch (e) {
        console.error(e)
      }
    })()
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return
      e.preventDefault()
      handleLogout()
    }
    window.addEventListener("keydown", onKey, true)
    return () => window.removeEventListener("keydown", onKey, true)
  }, [])

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Element | null
      // کلیک داخل زیرمنوی Portal شده نباید منو را ببندد
      if (target && typeof target.closest === "function" && target.closest("[data-submenu]")) {
        return
      }
      if (salesRef.current && !salesRef.current.contains(e.target as Node)) {
        setShowSalesMenu(false)
        setSalesFlyout(null)
      }
      if (
        executionRef.current &&
        !executionRef.current.contains(e.target as Node)
      ) {
        setShowExecutionMenu(false)
      }
      if (
        productionRef.current &&
        !productionRef.current.contains(e.target as Node)
      ) {
        setShowProductionMenu(false)
      }
      if (financeRef.current && !financeRef.current.contains(e.target as Node)) {
        setShowFinanceMenu(false)
      }
      if (hrRef.current && !hrRef.current.contains(e.target as Node)) {
        setShowHrMenu(false)
      }
      if (reportsRef.current && !reportsRef.current.contains(e.target as Node)) {
        setShowReportsMenu(false)
      }
      if (settingsRef.current && !settingsRef.current.contains(e.target as Node)) {
        setShowSettingsMenu(false)
      }
    }
    document.addEventListener("mousedown", handleClickOutside)
    return () => document.removeEventListener("mousedown", handleClickOutside)
  }, [])

  const isProductionOnly = currentUser?.role === "production"
  const isInstaller = currentUser?.role === "installer"
  const canOpenSales = !isProductionOnly
  const canOpenExecution = !isProductionOnly
  const canOpenFinance = !isProductionOnly
  const canOpenReports = !isProductionOnly

  const menuItems = [
    {
      title: "داشبورد",
      href: "/",
      icon: "M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z",
    },
    {
      title: "فروش",
      href: "#",
      icon: "M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z",
      isSales: true,
    },
    {
      title: "اجرا",
      href: "#",
      icon: "M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4",
      isExecution: true,
    },
    {
      title: "تولید",
      href: "#",
      icon: "M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z M15 12a3 3 0 11-6 0 3 3 0 016 0z",
      isProduction: true,
    },
    {
      title: "انبار",
      href: "#",
      icon: "M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4",
      lockedForProduction: true,
    },
    {
      title: "مالی",
      href: "#",
      icon: "M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z",
      isFinance: true,
      lockedForProduction: true,
    },
    {
      title: "منابع انسانی",
      href: "#",
      icon: "M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z",
      isHr: true,
    },
    {
      title: "گزارش‌ها",
      href: "#",
      icon: "M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z",
      isReports: true,
      lockedForProduction: true,
    },
    {
      title: "تنظیمات",
      href: "#",
      icon: "M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z",
      isSettings: true,
      lockedForProduction: true,
    },
  ]

  const salesRoot: SalesRootItem[] = [
    {
      key: "orders",
      title: "سفارشات",
      icon: "M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2",
      children: [
        {
          title: "ثبت سفارش",
          href: "/order/new",
          icon: "M9 13h6m-3-3v6m5 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z",
        },
        {
          title: "طراحی باکس",
          href: "/box-design",
          icon: "M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4",
        },
        {
          title: "لیست پیش‌فاکتورها",
          href: "/order",
          icon: "M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z",
        },
        {
          title: "پیش‌فاکتورهای لغوشده",
          href: "/order/cancelled",
          indent: true,
          icon: "M6 18L18 6M6 6l12 12",
        },
        {
          title: "لیست فاکتورها",
          href: "/invoices",
          icon: "M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4",
        },
      ],
    },
    {
      key: "crm",
      title: "CRM",
      icon: "M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z",
      children: [
        {
          title: "سرنخ‌ها",
          href: "/crm/leads",
          icon: "M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z",
        },
        {
          title: "مدیریت مکالمه",
          href: "/crm/calls/dashboard",
          icon: "M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z",
        },
      ],
    },
    {
      key: "customers",
      title: "مشتریان",
      href: "/customers",
      icon: "M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z",
    },
    {
      key: "sms",
      title: "گزارش پیامک‌ها",
      href: "/sms-report",
      icon: "M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z",
    },
  ]

  const executionItems: SubItem[] = [
    {
      title: "اندازه‌گیری",
      href: "/execution/measurement",
      icon: "M4 8V4m0 0h4M4 4l5 5m11-1V4m0 0h-4m4 0l-5 5M4 16v4m0 0h4m-4 0l5-5m11 5l-5-5m5 5v-4m0 4h-4",
    },
    {
      title: "نصب",
      href: "/execution/install",
      icon: "M11.42 15.17L17.25 21A2.652 2.652 0 0021 17.25l-5.877-5.877M11.42 15.17l2.496-3.03c.317-.384.74-.626 1.208-.766M11.42 15.17l-4.655 5.653a2.548 2.548 0 11-3.586-3.586l6.837-5.63m5.108-.233c.55-.164 1.163-.188 1.743-.14a4.5 4.5 0 004.486-6.336l-3.276 3.277a3.004 3.004 0 01-2.25-2.25l3.276-3.276a4.5 4.5 0 00-6.336 4.486c.091 1.076-.071 2.264-.904 2.95l-.102.085m-1.745 1.437L5.909 7.5H4.5L2.25 3.75l1.5-1.5L7.5 4.5v1.409l4.26 4.26m-1.745 1.437l1.745-1.437m6.615 8.206L15.75 15.75M4.867 19.125h.008v.008h-.008v-.008z",
    },
  ]

  const productionItems: SubItem[] = [
    {
      title: "مدیریت ایستگاه‌ها",
      href: "/production/stations",
      icon: "M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10",
    },
    {
      title: "مشاهده روند کاری",
      href: "/production/queue",
      icon: "M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01",
    },
    {
      title: "کارتابل ایستگاه",
      href: "/production/station-queue",
      icon: "M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4",
    },
    {
      title: "داشبورد تولید",
      href: "/production/dashboard",
      icon: "M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z",
    },
    {
      title: "برنامه‌ریزی برش",
      href: "/production/cutting",
      icon: "M14.121 14.121L19 19m-7-7l7-7m-7 7l-2.879 2.879M12 12L9.121 9.121m0 5.758a3 3 0 10-4.243 4.243 3 3 0 004.243-4.243zm0-5.758a3 3 0 10-4.243-4.243 3 3 0 004.243 4.243z",
    },
  ]

  const financeItems: SubItem[] = [
    {
      title: "واریزی‌های مشتریان",
      href: "/finance/deposits",
      icon: "M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6a2 2 0 002 2zm7-5a2 2 0 11-4 0 2 2 0 014 0z",
    },
    {
      title: "کانورت فاکتورها",
      href: "/finance/convert",
      icon: "M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4",
    },
    {
      title: "مغایرت‌گیری سپیدار",
      href: "/finance/reconcile",
      icon: "M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z",
    },
  ]

    const hrItems: SubItem[] = [
    {
      title: "داشبورد منابع انسانی",
      href: "/hr",
      icon: "M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6",
    },
    {
      title: "درخواست مرخصی / مأموریت",
      href: "/hr/leave",
      icon: "M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z",
    },
    {
      title: "کارتابل مرخصی (مدیر)",
      href: "/hr/approvals",
      icon: "M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z",
    },
    {
      title: "گزارش تردد",
      href: "/hr/attendance",
      icon: "M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z",
    },
    {
      title: "پرسنل",
      href: "/hr/employees",
      icon: "M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z",
    },
    {
      title: "شیفت‌های کاری",
      href: "/hr/shifts",
      icon: "M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z",
    },
  ]

  const settingsItems: SubItem[] = [
    {
      title: "دسترسی کاربران",
      href: "/settings/access",
      icon: "M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z",
    },
    {
      title: "تنظیمات تردد",
      href: "/settings/attendance",
      icon: "M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z",
    },
    {
      title: "تغییر رمز عبور",
      href: "/profile",
      icon: "M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z",
    },
  ]

  const reportsItems: SubItem[] = [
    {
      title: "گزارش تولید",
      href: "/reports?tab=production",
      icon: "M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z",
    },
    {
      title: "گزارش فروش",
      href: "/reports?tab=sales",
      icon: "M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z",
    },
  ]

  const roleLabel = (role: string) => {
    switch (role) {
      case "sales":
        return "فروش"
      case "finance":
        return "مالی"
      case "production":
        return "تولید"
      case "admin":
        return "مدیریت"
      case "designer":
        return "طراح"
      case "installer":
        return "نصاب"
      default:
        return role
    }
  }

  const closeAllMenus = () => {
    setShowSalesMenu(false)
    setSalesFlyout(null)
    setShowExecutionMenu(false)
    setShowProductionMenu(false)
    setShowFinanceMenu(false)
    setShowHrMenu(false)
    setShowReportsMenu(false)
    setShowSettingsMenu(false)
  }

  const renderSubMenu = (
    open: boolean,
    items: SubItem[],
    onClose: () => void
  ) => (open ? <SubMenu items={items} onClose={onClose} /> : null)

  const renderSalesCascadingMenu = (open: boolean, onClose: () => void) =>
    open ? (
      <div
        className="z-50 w-full mt-1 static lg:absolute lg:top-0 lg:right-full lg:mt-0 lg:w-auto"
        role="menu"
        onMouseLeave={() => {
          setSalesFlyout(null)
          onClose()
        }}
      >
        <div className="flex flex-col lg:flex-row items-stretch lg:items-start gap-1">
          <div className="rounded-2xl bg-[#061925] border border-sky-300/40 shadow-[0_20px_55px_rgba(0,0,0,0.75)] p-2 min-w-[200px] max-h-[min(70vh,520px)] overflow-y-auto">
            {salesRoot.map((item) => {
              const hasChildren = !!item.children?.length
              const active = salesFlyout === item.key

              if (!hasChildren && item.href) {
                return (
                  <Link
                    key={item.key}
                    href={item.href}
                    onClick={() => {
                      setSalesFlyout(null)
                      onClose()
                    }}
                    className="flex items-center gap-3 px-3 py-2.5 rounded-xl bg-white/[0.04] hover:bg-sky-400/25 transition"
                  >
                    <div className="w-9 h-9 rounded-lg bg-white/10 flex items-center justify-center border border-white/30 shrink-0">
                      <svg
                        className="w-5 h-5 text-white"
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2.4}
                          d={item.icon}
                        />
                      </svg>
                    </div>
                    <span className="text-base font-black text-white">
                      {item.title}
                    </span>
                  </Link>
                )
              }

              return (
                <button
                  key={item.key}
                  type="button"
                  onMouseEnter={() => setSalesFlyout(item.key)}
                  onClick={() =>
                    setSalesFlyout((k) => (k === item.key ? null : item.key))
                  }
                  className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl transition font-bold text-base ${
                    active
                      ? "bg-teal-600 text-white"
                      : "bg-white/[0.04] text-white hover:bg-sky-400/25"
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <span>{item.title}</span>
                  </span>
                  <span className="text-lg leading-none opacity-80">›</span>
                </button>
              )
            })}
          </div>

          {salesFlyout &&
            salesRoot.find((x) => x.key === salesFlyout)?.children && (
              <div className="rounded-2xl bg-[#061925] border border-sky-300/40 shadow-[0_20px_55px_rgba(0,0,0,0.75)] p-2 min-w-[250px]">
                <div className="px-2 py-1 mb-1 text-xs font-black text-white/90">
                  {salesRoot.find((x) => x.key === salesFlyout)?.title}
                </div>
                {salesRoot
                  .find((x) => x.key === salesFlyout)!
                  .children!.map((sub) => (
                    <Link
                      key={sub.href + sub.title}
                      href={sub.href}
                      onClick={() => {
                        setSalesFlyout(null)
                        onClose()
                      }}
                      className={`flex items-center gap-3 px-3 py-2.5 rounded-xl bg-white/[0.04] hover:bg-sky-400/25 transition group ${
                        sub.indent ? "mr-3 border-r-2 border-sky-300/40" : ""
                      }`}
                    >
                      <div className="w-9 h-9 rounded-lg bg-white/10 flex items-center justify-center border border-white/30 shrink-0">
                        <svg
                          className="w-5 h-5 text-white"
                          fill="none"
                          stroke="currentColor"
                          viewBox="0 0 24 24"
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth={2.4}
                            d={sub.icon}
                          />
                        </svg>
                      </div>
                      <span className="text-sm font-black text-white">
                        {sub.title}
                      </span>
                    </Link>
                  ))}
              </div>
            )}
        </div>
      </div>
    ) : null

  const menuBtnClass =
    "w-full flex items-center gap-2 px-2.5 py-1.5 rounded-xl hover:bg-white/10 focus:bg-white/10 focus:outline-none focus:ring-2 focus:ring-teal-500 transition"

  return (
    <div
      className="relative min-h-[calc(100dvh-2.5rem)]"
      style={{
        backgroundColor: "#04121b",
        backgroundImage: `linear-gradient(180deg, rgba(3,14,23,0.42) 0%, rgba(4,18,29,0.3) 45%, rgba(2,8,13,0.74) 100%), url('${bgUrl}')`,
        backgroundSize: "cover, cover",
        backgroundPosition: "center 50%, center 50%",
        backgroundRepeat: "no-repeat",
        fontFamily: "Vazirmatn, Tahoma, Arial, sans-serif",
      }}
      dir="rtl"
    >
      <a
        href="#main-menu"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:right-2 focus:z-50 focus:bg-white focus:px-4 focus:py-2 focus:rounded-lg focus:font-bold focus:text-sky-100/85"
      >
        رفتن به منوی اصلی
      </a>

      <div className="pointer-events-none fixed inset-0 bg-gradient-to-b from-[#050d15]/40 via-transparent to-[#03070c]/50" />

      <div className="relative z-10 p-2 md:p-3">
      <div className="relative flex min-h-[calc(100dvh-2.5rem-1rem)] flex-col rounded-[28px] border border-white/10 bg-white/[0.015] shadow-[0_35px_120px_-45px_rgba(0,0,0,0.9)] md:rounded-[36px] lg:app-h-inset-sm lg:min-h-0 lg:flex-row">
        <aside className="relative z-40 flex w-full flex-col gap-2 p-4 sm:px-6 lg:w-[340px] lg:shrink-0 lg:pb-4 lg:pt-4 xl:w-[384px]">
          <div className="w-full px-1 pb-1 pt-0.5">
            <BrandWordmark />
          </div>

          <Link
            href="/profile"
            className="group flex items-center gap-3 rounded-2xl border border-white/10 bg-[#0a2233]/75 px-4 py-3 shadow-lg shadow-teal-900/5 backdrop-blur-2xl transition hover:bg-white/[0.09] focus:outline-none focus:ring-2 focus:ring-teal-500"
          >
            <div className="relative shrink-0">
              {currentUser?.avatarUrl ? (
                <img
                  src={currentUser.avatarUrl}
                  alt=""
                  className="h-16 w-16 rounded-full border-2 border-sky-200/30 object-cover"
                />
              ) : (
                <div className="flex h-16 w-16 items-center justify-center rounded-full border-2 border-sky-200/30 bg-gradient-to-br from-sky-300/30 to-cyan-400/10 text-2xl font-black text-white/90">
                  {(currentUser?.displayName || "م").trim().charAt(0)}
                </div>
              )}
              <span className="absolute -left-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-emerald-400 ring-2 ring-[#0b1a26]" />
            </div>
            <div className="min-w-0 flex-1">
              {currentUser ? (
                <>
                  <p className="break-words text-base font-black leading-tight text-white sm:text-lg lg:text-xl">
                    {currentUser.displayName}
                  </p>
                  <p className="text-xs font-bold text-sky-200/85">
                    {roleLabel(currentUser.role)}
                  </p>
                </>
              ) : (
                <div className="text-sm font-bold text-white/55">
                  در حال دریافت کاربر...
                </div>
              )}
            </div>
            <span className="shrink-0 rounded-xl border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] font-bold text-white/70 transition group-hover:text-sky-200/85">
              پروفایل
            </span>
          </Link>

          {!isInstaller && (
          <div className="rounded-2xl bg-[#0a2233]/75 backdrop-blur-2xl border border-white/10 px-4 py-2.5 shadow-lg shadow-teal-900/5 flex items-center justify-between gap-2">
            <span className="text-sm font-bold text-white/75">سال مالی</span>
            {editingFiscal ? (
              <div className="flex items-center gap-2">
                <input
                  autoFocus
                  defaultValue={fiscalYear}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      saveFiscalYear((e.target as HTMLInputElement).value)
                    }
                    if (e.key === "Escape") {
                      e.stopPropagation()
                      setEditingFiscal(false)
                    }
                  }}
                  className="w-24 rounded-lg border border-teal-500 px-2 py-1 text-lg font-black text-white/95 focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
                <button
                  type="button"
                  onClick={() => {
                    const el = document.activeElement as HTMLInputElement
                    saveFiscalYear(el?.value || fiscalYear)
                  }}
                  className="text-sm font-bold text-sky-200/85"
                >
                  ذخیره
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setEditingFiscal(true)}
                className="text-xl font-black text-white/95 hover:text-sky-200/85 focus:outline-none focus:ring-2 focus:ring-teal-500 rounded"
                title="برای تغییر کلیک کنید"
              >
                {fiscalYear}
              </button>
            )}
          </div>
          )}

          <button
            type="button"
            className="lg:hidden rounded-xl bg-[#0a2233]/75 backdrop-blur-2xl border border-white/10 px-4 py-2.5 text-base font-bold text-white/90 focus:ring-2 focus:ring-teal-500"
            aria-expanded={mobileOpen}
            aria-controls="main-menu"
            onClick={() => setMobileOpen((v) => !v)}
          >
            منو
          </button>

          <div
            id="main-menu"
            className={`bg-[#0a2233]/60 backdrop-blur-2xl border border-white/10 rounded-2xl shadow-2xl p-2 ${
              mobileOpen ? "block" : "hidden lg:flex lg:flex-1 lg:flex-col"
            }`}
          >
            <nav className="flex flex-col gap-0.5 lg:h-full lg:justify-between">

        {menuItems.map((item) => {
                  const blockedForProduction =
                    isProductionOnly &&
                    (item.isSales ||
                      (item as any).isExecution ||
                      (item as any).isFinance ||
                      (item as any).isReports ||
                      (item as any).lockedForProduction)

                  // نصاب فقط منوی «اجرا» (نصب و اندازه‌گیری) را می‌بیند
                  if (isInstaller && !(item as any).isExecution) return null

                  const iconSvg = (
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-sky-200/25 bg-sky-300/15">
                      <svg
                        className="h-5 w-5 text-white"
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2.6}
                          d={item.icon}
                        />
                      </svg>
                    </div>
                  )

                  const titleSpan = (
                    <span className="flex-1 text-[15px] sm:text-base font-bold text-white/90 text-right whitespace-nowrap">
                      {item.title}
                    </span>
                  )

                  if (item.isSales) {
                    return (
                      <div
                        key={item.title}
                        ref={salesRef}
                        className="relative"
                        onMouseEnter={() => {
                          if (!canOpenSales) return
                          closeAllMenus()
                          setShowSalesMenu(true)
                        }}
                      >
                        <button
                          type="button"
                          aria-haspopup={canOpenSales ? "menu" : undefined}
                          aria-expanded={canOpenSales ? showSalesMenu : false}
                          onClick={() => {
                            if (!canOpenSales) return
                            const next = !showSalesMenu
                            closeAllMenus()
                            setShowSalesMenu(next)
                          }}
                          className={menuBtnClass}
                        >
                          {iconSvg}
                          {titleSpan}
                        </button>
                        {canOpenSales &&
                          renderSalesCascadingMenu(showSalesMenu, () => {
                            setShowSalesMenu(false)
                            setSalesFlyout(null)
                          })}
                      </div>
                    )
                  }

                  if ((item as any).isExecution) {
                    if (blockedForProduction) {
                      return (
                        <button
                          key={item.title}
                          type="button"
                          className={menuBtnClass}
                        >
                          {iconSvg}
                          {titleSpan}
                        </button>
                      )
                    }
                    return (
                      <div
                        key={item.title}
                        ref={executionRef}
                        className="relative"
                        onMouseEnter={() => {
                          if (!canOpenExecution) return
                          closeAllMenus()
                          setShowExecutionMenu(true)
                        }}
                      >
                        <button
                          type="button"
                          aria-haspopup="menu"
                          aria-expanded={showExecutionMenu}
                          onClick={() => {
                            if (!canOpenExecution) return
                            const next = !showExecutionMenu
                            closeAllMenus()
                            setShowExecutionMenu(next)
                          }}
                          className={menuBtnClass}
                        >
                          {iconSvg}
                          {titleSpan}
                        </button>
                        {canOpenExecution &&
                          renderSubMenu(
                            showExecutionMenu,
                            executionItems,
                            () => setShowExecutionMenu(false)
                          )}
                      </div>
                    )
                  }

                  if (item.isProduction) {
                    return (
                      <div
                        key={item.title}
                        ref={productionRef}
                        className="relative"
                        onMouseEnter={() => {
                          closeAllMenus()
                          setShowProductionMenu(true)
                        }}
                      >
                        <button
                          type="button"
                          aria-haspopup="menu"
                          aria-expanded={showProductionMenu}
                          onClick={() => {
                            const next = !showProductionMenu
                            closeAllMenus()
                            setShowProductionMenu(next)
                          }}
                          className={menuBtnClass}
                        >
                          {iconSvg}
                          {titleSpan}
                        </button>
                        {renderSubMenu(
                          showProductionMenu,
                          productionItems,
                          () => setShowProductionMenu(false)
                        )}
                      </div>
                    )
                  }

                  if ((item as any).isFinance) {
                    if (blockedForProduction) {
                      return (
                        <button
                          key={item.title}
                          type="button"
                          className={menuBtnClass}
                        >
                          {iconSvg}
                          {titleSpan}
                        </button>
                      )
                    }
                    return (
                      <div
                        key={item.title}
                        ref={financeRef}
                        className="relative"
                        onMouseEnter={() => {
                          if (!canOpenFinance) return
                          closeAllMenus()
                          setShowFinanceMenu(true)
                        }}
                      >
                        <button
                          type="button"
                          aria-haspopup="menu"
                          aria-expanded={showFinanceMenu}
                          onClick={() => {
                            if (!canOpenFinance) return
                            const next = !showFinanceMenu
                            closeAllMenus()
                            setShowFinanceMenu(next)
                          }}
                          className={menuBtnClass}
                        >
                          {iconSvg}
                          {titleSpan}
                        </button>
                        {canOpenFinance &&
                          renderSubMenu(showFinanceMenu, financeItems, () =>
                            setShowFinanceMenu(false)
                          )}
                      </div>
                    )
                  }

                  if ((item as any).isHr) {
                    return (
                      <div
                        key={item.title}
                        ref={hrRef}
                        className="relative"
                        onMouseEnter={() => {
                          closeAllMenus()
                          setShowHrMenu(true)
                        }}
                      >
                        <button
                          type="button"
                          aria-haspopup="menu"
                          aria-expanded={showHrMenu}
                          onClick={() => {
                            const next = !showHrMenu
                            closeAllMenus()
                            setShowHrMenu(next)
                          }}
                          className={menuBtnClass}
                        >
                          {iconSvg}
                          {titleSpan}
                        </button>
                        {renderSubMenu(showHrMenu, hrItems, () =>
                          setShowHrMenu(false)
                        )}
                      </div>
                    )
                  }

                  if ((item as any).isReports) {
                    if (blockedForProduction) {
                      return (
                        <button
                          key={item.title}
                          type="button"
                          className={menuBtnClass}
                        >
                          {iconSvg}
                          {titleSpan}
                        </button>
                      )
                    }
                    return (
                      <div
                        key={item.title}
                        ref={reportsRef}
                        className="relative"
                        onMouseEnter={() => {
                          if (!canOpenReports) return
                          closeAllMenus()
                          setShowReportsMenu(true)
                        }}
                      >
                        <button
                          type="button"
                          aria-haspopup="menu"
                          aria-expanded={showReportsMenu}
                          onClick={() => {
                            if (!canOpenReports) return
                            const next = !showReportsMenu
                            closeAllMenus()
                            setShowReportsMenu(next)
                          }}
                          className={menuBtnClass}
                        >
                          {iconSvg}
                          {titleSpan}
                        </button>
                        {canOpenReports &&
                          renderSubMenu(showReportsMenu, reportsItems, () =>
                            setShowReportsMenu(false)
                          )}
                      </div>
                    )
                  }

                  if ((item as any).isSettings) {
                    // منوی تنظیمات فقط برای حساب مدیریت نمایش داده می‌شود
                    if (currentUser?.role !== "admin") return null
                    return (
                      <div
                        key={item.title}
                        ref={settingsRef}
                        className="relative"
                        onMouseEnter={() => {
                          closeAllMenus()
                          setShowSettingsMenu(true)
                        }}
                      >
                        <button
                          type="button"
                          aria-haspopup="menu"
                          aria-expanded={showSettingsMenu}
                          onClick={() => {
                            const next = !showSettingsMenu
                            closeAllMenus()
                            setShowSettingsMenu(next)
                          }}
                          className={menuBtnClass}
                        >
                          {iconSvg}
                          {titleSpan}
                        </button>
                        {renderSubMenu(showSettingsMenu, settingsItems, () =>
                          setShowSettingsMenu(false)
                        )}
                      </div>
                    )
                  }

                  if (blockedForProduction) {
                    return (
                      <button
                        key={item.title}
                        type="button"
                        className={menuBtnClass}
                      >
                        {iconSvg}
                        {titleSpan}
                      </button>
                    )
                  }

                  return (
                    <Link
                      key={item.title}
                      href={item.href}
                      className={
                        item.href === "/"
                          ? `${menuBtnClass} border border-sky-300/25 bg-sky-400/20 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]`
                          : menuBtnClass
                      }
                    >
                      {iconSvg}
                      {titleSpan}
                    </Link>
                  )
                })}
            </nav>
          </div>

          <div className={mobileOpen ? "block" : "hidden lg:block"}>
            <button
              type="button"
              onClick={handleLogout}
              className="flex w-full items-center justify-center gap-2 rounded-2xl border border-rose-300/25 bg-rose-500/10 px-4 py-3 text-sm font-bold text-rose-100/90 backdrop-blur-2xl transition hover:bg-rose-500/20 focus:outline-none focus:ring-2 focus:ring-rose-400"
            >
              <svg
                className="h-4 w-4"
                fill="none"
                stroke="currentColor"
                strokeWidth={1.9}
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 8l-4 4 4 4M6 12h9"
                />
              </svg>
              خروج از حساب
            </button>
          </div>
        </aside>

        <div className="flex-1 flex flex-col min-w-0 min-h-0">
                    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain p-2 sm:p-3 [scrollbar-width:thin] xl:gap-3 xl:p-5">

            {/* نوار بالا: خوش‌آمد + جستجو + تاریخ */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-start gap-2">
                <span className="mt-1 h-7 w-0.5 rounded-full bg-sky-300/70" />
                <div className="text-right">
                  <p className="text-xl font-black leading-tight text-white/95 sm:text-2xl">
                    {greeting}، {currentUser?.displayName?.split(" ")[0] || "همکار"}!{" "}
                    <span aria-hidden="true">👋</span>
                  </p>
                  <p className="mt-1 text-xs font-semibold text-white/90 sm:text-[13px]">
                    {dailyQuote}
                  </p>
                </div>
              </div>
              <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
                <div className="relative min-w-[180px] flex-1 sm:max-w-sm">
                  <svg
                    className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/40"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2}
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                  >
                    <circle cx="11" cy="11" r="7" />
                    <path strokeLinecap="round" d="m20 20-3.5-3.5" />
                  </svg>
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && search.trim()) {
                        window.location.href = `/order?q=${encodeURIComponent(search.trim())}`
                      }
                    }}
                    placeholder="جستجو در بخش‌های مختلف..."
                    className="w-full rounded-full border border-white/10 bg-[#0a2233]/75 py-2.5 pl-16 pr-10 text-xs font-bold text-white placeholder:text-white/45 backdrop-blur focus:outline-none focus:ring-2 focus:ring-sky-400/40"
                  />
                  <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 rounded-md border border-white/10 bg-white/10 px-1.5 py-0.5 text-[9px] font-bold text-white/40">
                    Ctrl + K
                  </span>
                </div>
                <span className="flex items-center gap-2 rounded-full border border-white/10 bg-[#0a2233]/75 px-4 py-3 text-sm font-bold text-white backdrop-blur">
                  <svg className="h-5 w-5 text-cyan-300" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24" aria-hidden="true">
                    <rect x="3.5" y="5" width="17" height="15" rx="2.5" />
                    <path strokeLinecap="round" d="M3.5 9.5h17M8 3.5v3M16 3.5v3" />
                  </svg>
                  {dateText}
                </span>
                <button
                  type="button"
                  onClick={() => loadDash()}
                  disabled={refreshing}
                  className="flex items-center gap-1.5 rounded-full border border-white/10 bg-[#0a2233]/75 px-3 py-3 text-xs font-bold text-white/80 backdrop-blur transition hover:bg-white/10 disabled:opacity-50"
                  title="بروزرسانی اطلاعات"
                >
                  <svg className={`h-4 w-4 text-cyan-300 ${refreshing ? "animate-spin" : ""}`} fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                  </svg>
                </button>
                <span className="hidden items-center justify-center rounded-full border border-amber-300/25 bg-amber-300/15 p-2 text-amber-200 sm:flex" aria-hidden="true">
                  <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24">
                    <circle cx="12" cy="12" r="4" />
                    <path strokeLinecap="round" d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M19.1 4.9l-1.4 1.4M6.3 17.7l-1.4 1.4" />
                  </svg>
                </span>
                <button
                  type="button"
                  aria-label="اعلان‌ها"
                  className="relative rounded-full border border-white/10 bg-[#0a2233]/75 p-2 text-white/70 backdrop-blur transition hover:bg-white/10"
                >
                  <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M18 15.5V11a6 6 0 1 0-12 0v4.5L4.5 18h15L18 15.5ZM9.5 20.5a2.5 2.5 0 0 0 5 0" />
                  </svg>
                  <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-rose-400 ring-2 ring-[#0a1723]" />
                </button>
              </div>
            </div>

            {/* کارت‌های عددی + نمودار (ستون راست) و عملیات سریع/فعالیت‌ها (ستون چپ) */}
            <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_232px]">
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                {[
                  {
                    label: "کل سفارشات",
                    href: "/invoices",
                    value: faNum(stats.todayOrdersCount),
                    unit: `${faNum(stats.todayInvoicesCount)} فاکتور`,
                    icon: "cart",
                    delta: stats.growth.count,
                    series: stats.months.map((m) => m.count),
                    tint: "border-cyan-300/40 bg-gradient-to-br from-cyan-400/90 to-sky-600/80",
                  },
                  {
                    label: "خروجی تولید",
                    href: "/reports?tab=production",
                    value: faNum(Math.round(totalDoneMeterage)),
                    unit: "متر مربع",
                    icon: "layers",
                    delta: stats.growth.meterage,
                    series: stats.months.map((m) => m.meterage),
                    tint: "border-teal-300/40 bg-gradient-to-br from-teal-400/90 to-cyan-600/80",
                  },
                  ...(isProductionOnly
                    ? [
                        {
                          label: "متراژ باقی مانده",
                          href: stationQueueHref,
                          value: faNum(Number(myStation?.remainingMeterage) || 0),
                          unit: "متر مربع",
                          icon: "layers",
                          delta: null as number | null,
                          series: stats.months.map(() => 0),
                          tint: "border-sky-300/40 bg-gradient-to-br from-sky-400/90 to-blue-600/80",
                        },
                      ]
                    : [
                        {
                          label: "درآمد",
                          href: "/reports?tab=sales",
                          value: fmtMoney(stats.todayRevenue),
                          unit: "تومان",
                          icon: "cash",
                          delta: stats.growth.revenue,
                          series: stats.months.map((m) => m.value),
                          tint: "border-sky-300/40 bg-gradient-to-br from-sky-400/90 to-blue-600/80",
                        },
                      ]),
                  {
                    label: "مشتریان فعال",
                    href: "/customers",
                    value: faNum(stats.customers),
                    unit: "مشتری",
                    icon: "users",
                    delta: stats.growth.customers,
                    series: stats.months.map((m) => m.customers),
                    tint: "border-indigo-300/40 bg-gradient-to-br from-indigo-400/90 to-sky-600/80",
                  },
                ].map((k, i) => (
                  <div
                    key={k.label}
                    className="relative overflow-hidden rounded-2xl border border-white/10 bg-[#0a2233]/75 p-4 backdrop-blur-2xl sm:p-5"
                  >
                    <span className="pointer-events-none absolute -left-10 -top-12 h-28 w-28 rounded-full bg-cyan-400/20 blur-2xl" />
                    <Link href={k.href} className="absolute inset-0 z-10" aria-label={k.label} />
                    <div className="relative flex items-start justify-between gap-2">
                      <p className="whitespace-nowrap pt-1.5 text-[13px] font-bold text-white sm:text-[15px]">{k.label}</p>
                      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-cyan-300/40 bg-cyan-400/20 text-cyan-200 shadow-[0_0_26px_-4px_rgba(34,211,238,0.9)]">
                        <KpiIcon name={k.icon} />
                      </span>
                    </div>
                    <p className="relative mt-2 text-[28px] font-black tabular-nums text-white">
                      {k.value}{" "}
                      <span className="text-[11px] font-bold text-white/65">{k.unit}</span>
                    </p>
                    <div className="relative mt-2 flex items-end justify-between gap-2">
                      <svg
                        className="h-9 w-28 shrink-0"
                        viewBox="0 0 60 24"
                        fill="none"
                        preserveAspectRatio="none"
                        aria-hidden="true"
                      >
                        <defs>
                          <linearGradient id={`sparkFill-${i}`} x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="rgba(34,211,238,0.5)" />
                            <stop offset="100%" stopColor="rgba(34,211,238,0)" />
                          </linearGradient>
                        </defs>
                        <path
                          d={`${sparkPath(k.series)} L 60 24 L 0 24 Z`}
                          fill={`url(#sparkFill-${i})`}
                        />
                        <path
                          d={sparkPath(k.series)}
                          fill="none"
                          stroke="#67e8f9"
                          strokeWidth="1.6"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          vectorEffect="non-scaling-stroke"
                        />
                      </svg>
                      <span
                        className={`text-xs font-bold ${
                          k.delta == null
                            ? "text-white/50"
                            : k.delta >= 0
                              ? "text-emerald-300"
                              : "text-rose-300"
                        }`}
                      >
                        {k.delta == null
                          ? "این ماه"
                          : `${k.delta >= 0 ? "↑" : "↓"} ${faNum(Math.abs(k.delta))}٪`}
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              {/* ستون چپ: عملیات سریع + فعالیت‌ها */}
              <div className="flex flex-col gap-3 lg:row-span-2">
                <div className="rounded-2xl border border-white/10 bg-[#0a2233]/75 p-4 backdrop-blur-2xl">
                  <div className="mb-3 flex items-center justify-between">
                    <p className="flex items-center gap-1.5 text-base font-black text-white">
                      <svg className="h-[18px] w-[18px] text-cyan-300" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                        <path d="M13.5 2 4 13.5h5.5L8.5 22 19 10h-6l.5-8Z" />
                      </svg>
                      عملیات سریع
                    </p>
                    <span className="text-base leading-none text-white/35" aria-hidden="true">
                      ⋯
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { href: "/order/new", title: "ثبت سفارش", icon: "cart" },
                      { href: "/order", title: "پیگیری پیش‌فاکتورها", icon: "doc" },
                      { href: "/customers", title: "افزودن مشتری", icon: "user" },
                      { href: "/reports", title: "مشاهده گزارش‌ها", icon: "chart" },
                    ].map((a) => (
                      <Link
                        key={a.href}
                        href={a.href}
                        className="flex flex-col items-center gap-2 rounded-xl border border-white/10 bg-[#0a2233]/70 px-2 py-3.5 text-xs font-bold text-white/90 transition hover:bg-white/10 hover:text-white"
                      >
                        <svg className="h-5 w-5 text-cyan-300" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24" aria-hidden="true">
                          <path strokeLinecap="round" strokeLinejoin="round" d={KPI_ICONS[a.icon]} />
                        </svg>
                        {a.title}
                      </Link>
                    ))}
                  </div>
                </div>

                <div className="flex min-h-0 flex-1 flex-col rounded-2xl border border-white/10 bg-[#0a2233]/75 p-4 backdrop-blur-2xl">
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <p className="text-base font-black text-white">آخرین فعالیت‌ها</p>
                    <Link href="/order" className="text-xs font-bold text-cyan-300 hover:text-cyan-200">
                      مشاهده همه ←
                    </Link>
                  </div>
                  <div className="relative space-y-3 pr-4">
                    <span className="pointer-events-none absolute bottom-2 right-[5px] top-2 w-px bg-white/12" />
                    {stats.recent.length === 0 && (
                      <p className="text-[11px] text-white/45">فعالیتی ثبت نشده است.</p>
                    )}
                    {stats.recent.map((o: any) => (
                      <Link
                        key={o.id}
                        href={`/order/${o.id}`}
                        className="relative block min-w-0 rounded pr-1 transition hover:opacity-90"
                      >
                        <span
                          className={`absolute -right-4 top-1.5 h-2 w-2 rounded-full ${
                            String(o.status || "").includes("تکمیل") ? "bg-cyan-300" : "bg-sky-400"
                          } ring-2 ring-[#0b1a26]`}
                        />
                        <p className="truncate text-xs font-bold text-white">
                          سفارش {toFaDigits(String(o.orderNumber || ""))} · {o.customer?.name || "بدون مشتری"}
                        </p>
                        <p className="mt-0.5 text-[11px] text-white/55">
                          {timeAgo(o.createdAt || o.orderDate)} · {o.status || "ثبت شده"}
                        </p>
                      </Link>
                    ))}
                  </div>
                </div>
              </div>

              {/* وضعیت سفارشات + نمودار فروش */}
              <div className="grid gap-3 md:grid-cols-[268px_minmax(0,1fr)]">
                <div className="rounded-2xl border border-white/10 bg-[#0a2233]/75 p-4 backdrop-blur-2xl md:order-2">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <p className="text-base font-black text-white">گزارش فروش</p>
                      <span className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] font-bold text-white/50">
                        مجموع {faNum(chartMonths.reduce((s, m) => s + m.count, 0))} سفارش
                      </span>
                    </div>
                    <div className="flex items-center gap-1 text-[11px] font-bold">
                      {[
                        { key: 6, label: "۶ ماه" },
                        { key: 3, label: "۳ ماه" },
                        { key: 1, label: "۱ ماه" },
                      ].map((t) => (
                        <button
                          key={t.key}
                          type="button"
                          onClick={() => setChartRange(t.key)}
                          className={
                            chartRange === t.key
                              ? "rounded-full border border-cyan-300/50 bg-cyan-400/25 px-2.5 py-1 text-cyan-50"
                              : "rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-white/45 transition hover:text-white/75"
                          }
                        >
                          {t.label}
                        </button>
                      ))}
                    </div>
                    <div className="flex items-center gap-2">
                      <Link href="/reports" className="text-[11px] font-bold text-sky-200/80 hover:text-sky-100">
                        مشاهده همه ←
                      </Link>
                      <svg className="h-3.5 w-3.5 text-sky-300/80" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24" aria-hidden="true">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M4 16 10 10l4 4 6-6" />
                      </svg>
                    </div>
                  </div>
                  <div className="mt-1 flex items-stretch gap-2">
                    <div className="relative h-36 min-w-0 flex-1 sm:h-44">
                      <div className="pointer-events-none absolute inset-0 flex flex-col justify-between">
                        {[0, 1, 2, 3, 4].map((i) => (
                          <span key={i} className="h-px w-full bg-white/[0.07]" />
                        ))}
                      </div>
                      <svg
                        viewBox="0 0 300 96"
                        preserveAspectRatio="none"
                        className="absolute inset-0 h-full w-full"
                        aria-hidden="true"
                      >
                        <defs>
                          <linearGradient id="dashChartFill" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.5" />
                            <stop offset="60%" stopColor="#0ea5e9" stopOpacity="0.16" />
                            <stop offset="100%" stopColor="#38bdf8" stopOpacity="0" />
                          </linearGradient>
                          <linearGradient id="dashChartStroke" x1="0" y1="0" x2="1" y2="0">
                            <stop offset="0%" stopColor="#a5f3fc" />
                            <stop offset="100%" stopColor="#38bdf8" />
                          </linearGradient>
                        </defs>
                        <path d={chartGeo.area} fill="url(#dashChartFill)" />
                        <path
                          d={chartGeo.path}
                          fill="none"
                          stroke="rgba(34,211,238,0.28)"
                          strokeWidth="7"
                          strokeLinecap="round"
                          vectorEffect="non-scaling-stroke"
                        />
                        <path
                          d={chartGeo.path}
                          fill="none"
                          stroke="url(#dashChartStroke)"
                          strokeWidth="2.4"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          vectorEffect="non-scaling-stroke"
                        />
                      </svg>
                      {chartLast && (
                        <span
                          className="absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white ring-4 ring-cyan-400/25 shadow-[0_0_14px_rgba(34,211,238,0.95)]"
                          style={{
                            left: `${(chartLast[0] / 300) * 100}%`,
                            top: `${(chartLast[1] / 96) * 100}%`,
                          }}
                        />
                      )}
                    </div>
                    <div className="flex w-9 flex-col justify-between text-[10px] font-bold text-white/45">
                      {[1, 0.66, 0.33, 0].map((f) => (
                        <span key={f} className="whitespace-nowrap tabular-nums" dir="ltr">
                          {faNum(chartMax * f)}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className="mt-2 flex items-center justify-between px-0.5 text-[11px] font-bold text-white/50">
                    {chartMonths.map((m) => (
                      <span key={m.label}>{m.label}</span>
                    ))}
                  </div>
                </div>

                <div className="rounded-2xl border border-white/10 bg-[#0a2233]/75 p-4 backdrop-blur-2xl md:order-1">
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <Link href="/production/dashboard" className="text-base font-black text-white hover:text-cyan-200">
                      وضعیت سفارشات ←
                    </Link>
                    <span className="grid h-5 w-5 place-items-center rounded-full border border-white/15 text-[9px] font-bold text-white/50">
                      !
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="relative shrink-0">
                      <svg viewBox="0 0 36 36" className="h-28 w-28 -rotate-90" aria-hidden="true">
                        <circle cx="18" cy="18" r="15.5" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="3.2" />
                        <circle
                          cx="18"
                          cy="18"
                          r="15.5"
                          fill="none"
                          stroke="#22d3ee"
                          strokeWidth="3.2"
                          strokeLinecap="round"
                          strokeDasharray={`${(stats.done / stats.prodTotal) * 97.4} 97.4`}
                        />
                      </svg>
                      <div className="absolute inset-0 flex flex-col items-center justify-center">
                        <span className="text-xl font-black text-white">
                          {faNum(Math.round((stats.done / stats.prodTotal) * 100))}%
                        </span>
                        <span className="text-[10px] text-white/50">تکمیل شده</span>
                      </div>
                    </div>
                    <div className="min-w-0 flex-1 space-y-2 text-xs font-bold">
                      {[
                        { label: "تکمیل شده", value: stats.done, color: "bg-cyan-300" },
                        { label: "در حال انجام", value: stats.doing, color: "bg-sky-500" },
                        { label: "در انتظار", value: stats.waiting, color: "bg-white/30" },
                      ].map((s) => (
                        <p key={s.label} className="flex items-center justify-between gap-1.5 text-white/70">
                          <span className="flex items-center gap-1.5 whitespace-nowrap">
                            <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${s.color}`} />
                            {s.label}
                          </span>
                          <span className="tabular-nums text-white">
                            {faNum(Math.round((s.value / stats.prodTotal) * 100))}%
                          </span>
                        </p>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* ردیف پایین: وظایف پیش رو + پرفروش‌ترین محصولات + بنر برند */}
            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
              <TasksCard />

              <div className="rounded-2xl border border-white/10 bg-[#0a2233]/75 p-4 backdrop-blur-2xl">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <p className="flex items-center gap-1.5 text-base font-black text-white">
                    <svg className="h-[18px] w-[18px] text-cyan-300" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                      <path d="m12 2.5 2.9 5.9 6.5.9-4.7 4.6 1.1 6.5-5.8-3-5.8 3 1.1-6.5L2.6 9.3l6.5-.9L12 2.5Z" />
                    </svg>
                    محصولات پرفروش
                  </p>
                  <Link href="/reports" className="text-[11px] font-bold text-sky-200/80 hover:text-sky-100">
                    مشاهده همه ←
                  </Link>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {stats.topProducts.length === 0 && (
                    <p className="col-span-3 text-[11px] text-white/45">محصولی ثبت نشده است.</p>
                  )}
                  {stats.topProducts.map((p, i) => {
                    const total = stats.topProducts.reduce((sum, x) => sum + x.meterage, 0) || 1
                    const name = String(p.name || "")
                    const photo = name.includes("آینه")
                      ? "/product-mirror.jpg"
                      : /درب|پنجره|پروفیل|یوپی|یو پی|upvc|آلومینیوم/i.test(name)
                        ? "/product-window.jpg"
                        : name.includes("شیشه")
                          ? "/product-glass.jpg"
                          : ["/product-glass.jpg", "/product-mirror.jpg", "/product-window.jpg"][i] ||
                            "/product-glass.jpg"
                    return (
                      <div key={p.name} className="overflow-hidden rounded-xl border border-white/10 bg-[#0a2233]/55">
                        <img
                          src={photo}
                          alt=""
                          className="aspect-square w-full bg-[#07141f] object-cover"
                        />
                        <div className="p-1.5">
                          <p className="truncate text-[10px] font-bold text-white/80">{p.name}</p>
                          <p className="mt-0.5 text-[10px] font-bold text-emerald-300">
                            ↑ {faNum(Math.round((p.meterage / total) * 100))}٪
                          </p>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>

              <div className="relative min-h-[210px] overflow-hidden rounded-2xl border border-white/10">
                <img
                  src="/bg-dashboard-night.jpg"
                  alt=""
                  className="pointer-events-none absolute inset-0 h-full w-full object-cover"
                />
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-l from-[#03101a]/30 via-[#03101a]/5 to-[#03101a]/25" />
                <div className="relative flex h-full items-start justify-start p-3">
                  <LiveClock large />
                </div>
              </div>
            </div>
          </div>
<div className="relative mt-3 flex flex-wrap items-center justify-center gap-5 px-3 pb-2 text-sm font-bold text-white/70 sm:gap-8 sm:text-base" dir="ltr">
            <a
              href="https://www.akhavanglass.com"
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1.5 rounded px-1 transition hover:text-sky-200/85 focus:outline-none focus:ring-2 focus:ring-teal-500"
            >
              <svg className="h-5 w-5 shrink-0 text-cyan-300" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="12" cy="12" r="9" />
                <path strokeLinecap="round" d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9S14.5 18.4 12 21c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3Z" />
              </svg>
              <span>www.akhavanglass.com</span>
            </a>
            <a
              href="tel:02191005103"
              className="flex items-center gap-1.5 rounded px-1 transition hover:text-sky-200/85 focus:outline-none focus:ring-2 focus:ring-teal-500"
            >
              <svg className="h-5 w-5 shrink-0 text-cyan-300" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d="M3 5.5C3 4.7 3.7 4 4.5 4h2.2c.7 0 1.3.5 1.4 1.2l.6 3c.1.6-.2 1.2-.7 1.5l-1.5.9a12 12 0 0 0 5.4 5.4l.9-1.5c.3-.5.9-.8 1.5-.7l3 .6c.7.1 1.2.7 1.2 1.4v2.2c0 .8-.7 1.5-1.5 1.5C10.7 20 4 13.3 3 5.5Z" />
              </svg>
              <span dir="ltr">021-91005103</span>
            </a>
            <a
              href="tel:09129582600"
              className="flex items-center gap-1.5 rounded px-1 transition hover:text-sky-200/85 focus:outline-none focus:ring-2 focus:ring-teal-500"
            >
              <svg className="h-5 w-5 shrink-0 text-cyan-300" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24" aria-hidden="true">
                <rect x="6.5" y="2.5" width="11" height="19" rx="2.5" />
                <path strokeLinecap="round" d="M10.5 18.5h3" />
              </svg>
              <span dir="ltr">0912-9582600</span>
            </a>
          </div>
        </div>
        </div>
      </div>
    </div>
  )
}