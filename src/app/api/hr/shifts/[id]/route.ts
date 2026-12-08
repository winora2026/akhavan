import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { getSession } from "@/lib/auth"
import { normalizeHhmm } from "@/lib/hr/shift"

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession()
    if (!session || !["admin", "finance"].includes(session.role)) {
      return NextResponse.json({ error: "دسترسی ندارید" }, { status: 403 })
    }
    const { id } = await params
    const b = await req.json()

    const existing = await prisma.shift.findUnique({ where: { id } })
    if (!existing) {
      return NextResponse.json({ error: "شیفت یافت نشد" }, { status: 404 })
    }

    const code = String(b.code ?? "").trim()
    const name = String(b.name ?? "").trim()
    const startTime = normalizeHhmm(b.startTime)
    const endTime = normalizeHhmm(b.endTime)

    if (!code || !name) {
      return NextResponse.json(
        { error: "کد و نام شیفت الزامی است" },
        { status: 400 }
      )
    }
    if (!startTime || !endTime) {
      return NextResponse.json(
        { error: "ساعت ورود و خروج الزامی است (مثال: 08:15)" },
        { status: 400 }
      )
    }

    if (code !== existing.code) {
      const duplicate = await prisma.shift.findUnique({ where: { code } })
      if (duplicate) {
        return NextResponse.json(
          { error: `شیفتی با کد ${code} وجود دارد` },
          { status: 400 }
        )
      }
    }

    const lengthMinutes = Number(b.lengthMinutes)
    const item = await prisma.shift.update({
      where: { id },
      data: {
        code,
        name,
        shortName: String(b.shortName ?? "").trim() || null,
        description: String(b.description ?? "").trim() || null,
        startTime,
        endTime,
        secondStartTime: normalizeHhmm(b.secondStartTime),
        secondEndTime: normalizeHhmm(b.secondEndTime),
        breakStartTime: normalizeHhmm(b.breakStartTime),
        breakEndTime: normalizeHhmm(b.breakEndTime),
        workStartTime: normalizeHhmm(b.workStartTime),
        overtimeFrom: normalizeHhmm(b.overtimeFrom),
        overtimeTo: normalizeHhmm(b.overtimeTo),
        overtimeUnlimited: b.overtimeUnlimited !== false,
        lateToleranceMinutes: Math.max(0, Number(b.lateToleranceMinutes) || 0),
        isHoliday: !!b.isHoliday,
        isActive: b.isActive !== false,
        lengthMinutes: Number.isFinite(lengthMinutes) ? Math.trunc(lengthMinutes) : null,
      },
    })
    return NextResponse.json({ success: true, item })
  } catch (e: any) {
    console.error(e)
    return NextResponse.json({ error: e.message || "خطا" }, { status: 500 })
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession()
    if (!session || !["admin", "finance"].includes(session.role)) {
      return NextResponse.json({ error: "دسترسی ندارید" }, { status: 403 })
    }
    const { id } = await params
    const existing = await prisma.shift.findUnique({ where: { id } })
    if (!existing) {
      return NextResponse.json({ error: "شیفت یافت نشد" }, { status: 404 })
    }

    // شیفتی که به پرسنل تخصیص یافته حذف نمی‌شود؛ فقط غیرفعال می‌شود
    const inUse = await prisma.employee.count({
      where: {
        OR: [
          { shiftName: existing.name },
          { shiftName: existing.code },
          ...(existing.shortName ? [{ shiftName: existing.shortName }] : []),
        ],
      },
    })
    if (inUse > 0) {
      return NextResponse.json(
        {
          error: `این شیفت به ${inUse} پرسنل تخصیص یافته است؛ ابتدا شیفت آن‌ها را تغییر دهید یا شیفت را غیرفعال کنید`,
        },
        { status: 400 }
      )
    }

    await prisma.shift.delete({ where: { id } })
    return NextResponse.json({ success: true })
  } catch (e: any) {
    console.error(e)
    return NextResponse.json({ error: e.message || "خطا" }, { status: 500 })
  }
}
