import { NextRequest, NextResponse } from "next/server"
import { getSession } from "@/lib/auth"
import {
  readAttendanceSettings,
  writeAttendanceSettings,
} from "@/lib/attendance-settings"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

async function requireAdmin() {
  const session = await getSession()
  if (!session || session.role !== "admin") return null
  return session
}

export async function GET() {
  const session = await requireAdmin()
  if (!session) {
    return NextResponse.json({ error: "فقط مدیر دسترسی دارد" }, { status: 403 })
  }
  const settings = await readAttendanceSettings()
  return NextResponse.json({ settings })
}

export async function POST(req: NextRequest) {
  const session = await requireAdmin()
  if (!session) {
    return NextResponse.json({ error: "فقط مدیر دسترسی دارد" }, { status: 403 })
  }
  const body = await req.json().catch(() => ({}))
  const gap = Number(body.dedupeGapMinutes)
  if (body.dedupeEnabled !== false && body.dedupeEnabled !== true) {
    return NextResponse.json({ error: "مقدار نامعتبر" }, { status: 400 })
  }
  if (!Number.isFinite(gap) || gap < 0 || gap > 240) {
    return NextResponse.json(
      { error: "فاصله باید بین ۰ تا ۲۴۰ دقیقه باشد" },
      { status: 400 }
    )
  }
  const settings = await writeAttendanceSettings({
    dedupeEnabled: body.dedupeEnabled,
    dedupeGapMinutes: gap,
  })
  return NextResponse.json({ success: true, settings })
}
