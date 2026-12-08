import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { getSession } from "@/lib/auth"
import { normalizeHhmm } from "@/lib/hr/shift"

/** فهرست شیفت‌های تعریف‌شده */
export async function GET() {
  try {
    const session = await getSession()
    if (!session) {
      return NextResponse.json({ error: "وارد شوید" }, { status: 401 })
    }
    const items = await prisma.shift.findMany({
      orderBy: [{ sortOrder: "asc" }, { code: "asc" }],
    })
    return NextResponse.json({ items })
  } catch (e: any) {
    console.error(e)
    return NextResponse.json({ error: e.message || "خطا" }, { status: 500 })
  }
}

/** تبدیل ورودی فرم به رکورد شیفت (ساعت‌ها استانداردسازی می‌شوند) */
function shiftDataFromBody(b: any) {
  const code = String(b.code ?? "").trim()
  const name = String(b.name ?? "").trim()
  const startTime = normalizeHhmm(b.startTime)
  const endTime = normalizeHhmm(b.endTime)
  const secondStartTime = normalizeHhmm(b.secondStartTime)
  const secondEndTime = normalizeHhmm(b.secondEndTime)
  const breakStartTime = normalizeHhmm(b.breakStartTime)
  const breakEndTime = normalizeHhmm(b.breakEndTime)
  const workStartTime = normalizeHhmm(b.workStartTime)
  const overtimeFrom = normalizeHhmm(b.overtimeFrom)
  const overtimeTo = normalizeHhmm(b.overtimeTo)
  const lengthMinutes = Number(b.lengthMinutes)

  return {
    code,
    name,
    shortName: String(b.shortName ?? "").trim() || null,
    description: String(b.description ?? "").trim() || null,
    startTime,
    endTime,
    secondStartTime,
    secondEndTime,
    breakStartTime,
    breakEndTime,
    workStartTime,
    overtimeFrom,
    overtimeTo,
    overtimeUnlimited: b.overtimeUnlimited !== false,
    lateToleranceMinutes: Math.max(0, Number(b.lateToleranceMinutes) || 0),
    isHoliday: !!b.isHoliday,
    isActive: b.isActive !== false,
    lengthMinutes: Number.isFinite(lengthMinutes) ? Math.trunc(lengthMinutes) : null,
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getSession()
    if (!session || !["admin", "finance"].includes(session.role)) {
      return NextResponse.json({ error: "دسترسی ندارید" }, { status: 403 })
    }
    const body = await req.json()
    const data = shiftDataFromBody(body)

    if (!data.code || !data.name) {
      return NextResponse.json(
        { error: "کد و نام شیفت الزامی است" },
        { status: 400 }
      )
    }
    if (!data.startTime || !data.endTime) {
      return NextResponse.json(
        { error: "ساعت ورود و خروج الزامی است (مثال: 08:15)" },
        { status: 400 }
      )
    }

    const duplicate = await prisma.shift.findUnique({ where: { code: data.code } })
    if (duplicate) {
      return NextResponse.json(
        { error: `شیفتی با کد ${data.code} وجود دارد` },
        { status: 400 }
      )
    }

    const item = await prisma.shift.create({ data: data as any })
    return NextResponse.json({ success: true, item })
  } catch (e: any) {
    console.error(e)
    return NextResponse.json({ error: e.message || "خطا" }, { status: 500 })
  }
}
