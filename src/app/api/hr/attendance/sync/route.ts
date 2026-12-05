import { NextRequest, NextResponse } from "next/server"
import { getSession } from "@/lib/auth"
import { safeDate } from "@/lib/date"
import { isTpsConfigured, probeTps, syncTpsAttendance, tpsConfig } from "@/lib/hr/tps"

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
    if (!session || !["admin", "finance"].includes(session.role)) {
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
    const from = body.from ? safeDate(body.from) : new Date(to.getTime() - 7 * 24 * 60 * 60 * 1000)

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
