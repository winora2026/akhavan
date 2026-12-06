import { NextRequest, NextResponse } from "next/server"
import { timingSafeEqual } from "node:crypto"
import { getSession } from "@/lib/auth"
import { safeDate } from "@/lib/date"
import { isTpsConfigured, probeTps, syncTpsAttendance, tpsConfig } from "@/lib/hr/tps"

/** بازهٔ پیش‌فرض سینک خودکار (کرون): دو روز اخیر */
const AUTO_SYNC_DAYS = 2

/**
 * سینک خودکار از کرون سرور با هدر x-attendance-sync-token و توکن ATTENDANCE_SYNC_TOKEN.
 * اگر توکن در env تنظیم نشده باشد، این راه بسته است و فقط کاربر واردشده می‌تواند سینک کند.
 */
function hasValidSyncToken(req: NextRequest) {
  const expected = process.env.ATTENDANCE_SYNC_TOKEN?.trim()
  const given = req.headers.get("x-attendance-sync-token")?.trim()
  if (!expected || !given) return false
  const a = Buffer.from(given)
  const b = Buffer.from(expected)
  return a.length === b.length && timingSafeEqual(a, b)
}

/** وضعیت اتصال به دستگاه تردد — بدون نمایش رمز */
export async function GET() {
  try {
    const session = await getSession()
    if (!session || !["admin", "finance"].includes(session.role)) {
      return NextResponse.json({ error: "دسترسی ندارید" }, { status: 403 })
    }

    const base = {
      server: `${tpsConfig.host}:${tpsConfig.port}`,
      database: tpsConfig.database,
      table: tpsConfig.table,
      user: tpsConfig.user,
      configured: isTpsConfigured(),
    }

    if (!isTpsConfigured()) {
      return NextResponse.json({
        ...base,
        connected: false,
        error: "رمز اتصال دیتابیس دستگاه تنظیم نشده است (TPS_MSSQL_PASSWORD)",
      })
    }

    try {
      const info = await probeTps()
      return NextResponse.json({ ...base, connected: true, ...info })
    } catch (e: any) {
      return NextResponse.json({
        ...base,
        connected: false,
        error: e?.message || "اتصال به دیتابیس دستگاه برقرار نشد",
      })
    }
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getSession()
    const roleOk = !!session && ["admin", "finance"].includes(session.role)
    if (!roleOk && !hasValidSyncToken(req)) {
      return NextResponse.json({ error: "دسترسی ندارید" }, { status: 403 })
    }
    if (!isTpsConfigured()) {
      return NextResponse.json(
        { error: "رمز اتصال دیتابیس دستگاه تنظیم نشده است (TPS_MSSQL_PASSWORD)" },
        { status: 400 }
      )
    }

    const body = await req.json().catch(() => ({}))
    const to = body.to ? safeDate(body.to) : new Date()
    const daysBack = body.from ? 0 : body.auto === true ? AUTO_SYNC_DAYS : 7
    const from = body.from
      ? safeDate(body.from)
      : new Date(to.getTime() - daysBack * 24 * 60 * 60 * 1000)

    const result = await syncTpsAttendance({
      from,
      to,
      dryRun: body.dryRun === true,
    })

    return NextResponse.json(result)
  } catch (e: any) {
    console.error("[hr/tps] sync failed:", e)
    return NextResponse.json(
      { error: e?.message || "خطا در دریافت تردد از دستگاه" },
      { status: 500 }
    )
  }
}
