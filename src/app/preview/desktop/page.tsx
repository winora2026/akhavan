"use client"

// پیش‌نمایش موقت دسکتاپ با ظاهر شیشه‌ای (Glass) — برای تأیید طراحی
import { useEffect, useState } from "react"
import Link from "next/link"
import {
  ShoppingBag,
  ClipboardList,
  Factory,
  Users,
  BarChart3,
  Wallet,
  Settings,
  ChevronLeft,
  ArrowUpRight,
} from "lucide-react"

const MENU = [
  { title: "فروش", desc: "سفارش، پیش‌فاکتور و فاکتور", href: "/order", icon: ShoppingBag },
  { title: "اجرا", desc: "اندازه‌گیری و نصب", href: "/execution/measurement", icon: ClipboardList },
  { title: "تولید", desc: "ایستگاه‌ها، برش و کارتابل", href: "/production/dashboard", icon: Factory },
  { title: "منابع انسانی", desc: "تردد، مرخصی و پرسنل", href: "/hr", icon: Users },
  { title: "گزارش‌ها", desc: "فروش و تولید", href: "/reports", icon: BarChart3 },
  { title: "مالی", desc: "واریزی و مغایرت سپیدار", href: "/finance/deposits", icon: Wallet },
]

export default function DesktopGlassPreview() {
  const [now, setNow] = useState<Date | null>(null)

  useEffect(() => {
    setNow(new Date())
    const t = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(t)
  }, [])

  const time = now
    ? now.toLocaleTimeString("fa-IR", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false,
        timeZone: "Asia/Tehran",
      })
    : "--:--:--"
  const [hhmm, ss] = time.split(/:(?=\d{2}$)/)
  const date = now
    ? now.toLocaleDateString("fa-IR", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
        timeZone: "Asia/Tehran",
      })
    : ""

  return (
    <div className="relative min-h-[100dvh] overflow-hidden bg-[#0b1220] text-white">
      {/* پس‌زمینهٔ عکس + تیره‌کردن و بلور */}
      <div
        className="absolute inset-0 bg-cover bg-center"
        style={{ backgroundImage: "linear-gradient(180deg, rgba(5,13,21,0.9) 0%, rgba(7,18,32,0.82) 45%, rgba(3,7,12,0.94) 100%), url('/background.png')" }}
      />
      <div className="absolute inset-0 bg-gradient-to-b from-[#050d15]/92 via-[#071220]/86 to-[#03070c]/95" />
      <div className="absolute -top-40 right-1/4 h-[520px] w-[520px] rounded-full bg-sky-400/20 blur-[140px]" />
      <div className="absolute bottom-0 left-1/4 h-[420px] w-[420px] rounded-full bg-cyan-300/10 blur-[130px]" />

      <div className="relative mx-auto flex h-[calc(100dvh-2.5rem)] min-h-[600px] max-w-[1500px] flex-col overflow-hidden p-2 pt-10 md:p-4 md:pt-11">
        <div className="flex min-h-0 flex-1 flex-col rounded-[36px] border border-white/10 bg-white/[0.02] p-3 shadow-[0_30px_120px_-40px_rgba(0,0,0,0.9)] backdrop-blur-[2px] md:p-5">
        {/* نوار بالا */}
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-white/15 bg-white/10 backdrop-blur-xl">
              <span className="text-lg font-black tracking-tight">ا</span>
            </div>
            <div className="leading-tight">
              <p className="text-[15px] font-bold text-white/95">اخوان</p>
              <p className="text-[11px] text-white/45">نرم‌افزار شیشه و آینه</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden items-center gap-2 rounded-full border border-white/12 bg-white/8 px-4 py-2 text-[12px] text-white/60 backdrop-blur-xl md:flex">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-300" />
              سامانه فعال
            </div>
            <Link
              href="/"
              className="hidden rounded-full border border-white/12 bg-white/8 px-4 py-2 text-[12px] text-white/55 backdrop-blur-xl transition hover:bg-white/15 hover:text-white/80 md:block"
            >
              بازگشت به دسکتاپ فعلی
            </Link>
            <Link
              href="/hr"
              className="flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white/80 backdrop-blur-xl transition hover:bg-white/15"
              aria-label="حساب کاربری"
            >
              <Settings className="h-5 w-5" />
            </Link>
          </div>
        </header>

        {/* محتوا */}
        <main className="mt-4 grid min-h-0 flex-1 grid-cols-1 gap-4 overflow-hidden lg:grid-cols-2">
          {/* کارت ساعت */}
          <section className="relative flex min-h-0 min-w-0 flex-col justify-between overflow-hidden rounded-[34px] border border-white/10 bg-white/[0.055] p-6 shadow-[inset_0_1px_0_rgba(255,255,255,0.14)] backdrop-blur-2xl md:p-8">
            <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/40 to-transparent" />
            <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-sky-400/20 blur-[90px]" />

            <div className="flex items-center justify-between">
              <p className="text-[13px] tracking-wide text-white/50">ساعت و تاریخ امروز</p>
              <span className="rounded-full border border-white/10 bg-white/8 px-3 py-1 text-[11px] text-sky-200/90 backdrop-blur">
                تهران
              </span>
            </div>

            <div className="my-6">
              <div className="flex items-end justify-start gap-2 overflow-hidden" dir="ltr">
                <span className="bg-gradient-to-b from-white to-white/55 bg-clip-text text-[52px] font-extralight leading-none tracking-tight text-transparent tabular-nums whitespace-nowrap md:text-[76px]">
                  {hhmm}
                </span>
                <span className="mb-2 text-[22px] font-light tabular-nums text-sky-300/90 md:mb-3.5 md:text-[30px]">
                  {ss}
                </span>
              </div>
              <p className="mt-5 text-[15px] font-medium text-white/70 md:text-lg">{date}</p>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-[11px] text-white/50">
              <span className="rounded-full border border-white/10 bg-white/[0.06] px-3 py-1.5 backdrop-blur">
                شنبه تا چهارشنبه ۰۸:۱۵ – ۱۷:۰۰
              </span>
              <span className="rounded-full border border-sky-300/20 bg-sky-300/10 px-3 py-1.5 text-sky-100/80 backdrop-blur">
                پنجشنبه تا ۱۳:۰۰
              </span>
            </div>
          </section>

          {/* منوی شیشه‌ای */}
          <section className="min-h-0 min-w-0 overflow-hidden rounded-[34px] border border-white/10 bg-white/[0.045] p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)] backdrop-blur-2xl md:p-5">
            <div className="mb-2 flex items-center justify-between px-2 pt-1">
              <h2 className="text-[15px] font-bold text-white/90">دسترسی سریع</h2>
              <span className="text-[11px] text-white/35">۶ بخش</span>
            </div>

            <div className="flex flex-col gap-1">
              {MENU.map(({ title, desc, href, icon: Icon }) => (
                <Link
                  key={title}
                  href={href}
                  className="group flex items-center gap-3 rounded-3xl border border-transparent px-3 py-2 transition hover:border-white/12 hover:bg-white/[0.08]"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.07] text-sky-200/85 transition group-hover:border-sky-300/25 group-hover:bg-sky-300/15 group-hover:text-sky-100">
                    <Icon className="h-[19px] w-[19px]" strokeWidth={1.8} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[14px] font-bold text-white/90">{title}</span>
                    <span className="block truncate text-[11px] text-white/40">{desc}</span>
                  </span>
                  <ChevronLeft className="h-4 w-4 text-white/25 transition group-hover:-translate-x-0.5 group-hover:text-white/60" />
                </Link>
              ))}
            </div>

            <Link
              href="/hr"
              className="mt-3 flex items-center justify-between rounded-3xl bg-gradient-to-l from-sky-300 to-cyan-200 px-5 py-3.5 text-[13px] font-bold text-[#07202e] shadow-lg shadow-sky-400/20 transition hover:brightness-105"
            >
              رفتن به داشبورد منابع انسانی
              <ArrowUpRight className="h-4 w-4" />
            </Link>
          </section>
        </main>

        </div>
      </div>
    </div>
  )
}
