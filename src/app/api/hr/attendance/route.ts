import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { getSession } from "@/lib/auth"
import { safeDate, tehranDayEnd, tehranDayStart } from "@/lib/date"
import { resolveEmployee } from "@/lib/hr"
import { applyThursdayRule, computeWorkedMinutes, isTehranThursday, resolveShift } from "@/lib/hr/shift"
import { computeMetricsWithRules } from "@/lib/hr/employee-rules"

/** نوع‌های مجاز مرخصی در گزارش تردد */
const LEAVE_TYPES = ["استعلاجی", "استحقاقی", "ساعتی"] as const

// مرز روز به وقت تهران محاسبه می‌شود تا تاریخ شمسی انتخاب‌شده در فرم با رکوردها یکی باشد
function startOfDay(d: Date) {
  return tehranDayStart(d)
}

function endOfDay(d: Date) {
  return tehranDayEnd(d)
}

/** اختلاف دقیقه بین دو ساعت "HH:mm" */
function minutesBetween(a?: string | null, b?: string | null) {
  if (!a || !b) return null
  const [ah, am] = a.split(":").map(Number)
  const [bh, bm] = b.split(":").map(Number)
  if ([ah, am, bh, bm].some((n) => Number.isNaN(n))) return null
  const diff = bh * 60 + bm - (ah * 60 + am)
  return diff >= 0 ? diff : null
}

export async function GET(req: NextRequest) {
  try {
    const session = await getSession()
    if (!session) {
      return NextResponse.json({ error: "وارد شوید" }, { status: 401 })
    }

    const { searchParams } = new URL(req.url)
    const fromStr = searchParams.get("from")
    const toStr = searchParams.get("to")
    const employeeId = searchParams.get("employeeId") || ""
    const q = (searchParams.get("q") || "").trim()
    const groupName = (searchParams.get("group") || "").trim()

    const from = fromStr ? safeDate(fromStr) : null
    const to = toStr ? safeDate(toStr) : null

    const where: any = {}
    if (from || to) {
      where.date = {}
      if (from) where.date.gte = startOfDay(from)
      if (to) where.date.lte = endOfDay(to)
    }
    if (employeeId) where.employeeId = employeeId

    if (q || groupName) {
      where.employee = {}
      if (groupName) where.employee.groupName = { contains: groupName }
      if (q) {
        where.employee.OR = [
          { personnelCode: { contains: q } },
          { displayName: { contains: q } },
          { firstName: { contains: q } },
          { lastName: { contains: q } },
        ]
      }
    }

    // پرسنل غیرمدیر فقط تردد خودش
    if (!["admin", "finance"].includes(session.role)) {
      const emp = await resolveEmployee(session)
      if (!emp) return NextResponse.json({ items: [], summary: null })
      where.employeeId = emp.id
    }

    const rows = await prisma.attendanceLog.findMany({
      where,
      include: {
        employee: {
          select: {
            id: true,
            personnelCode: true,
            displayName: true,
            groupName: true,
            department: true,
            shiftName: true,
          },
        },
      },
      orderBy: [{ date: "desc" }, { checkIn: "asc" }],
      take: 2000,
    })

    const items = rows.map((r) => {
      const work =
        r.workMinutes ??
        minutesBetween(r.checkIn, r.checkOut)
      return {
        id: r.id,
        date: r.date.toISOString(),
        checkIn: r.checkIn,
        checkOut: r.checkOut,
        workMinutes: work,
        delayMinutes: r.delayMinutes,
        earlyMinutes: r.earlyMinutes,
        overtimeMin: r.overtimeMin,
        leaveType: r.leaveType,
        leaveMinutes: r.leaveMinutes,
        shiftName: r.shiftName || r.employee.shiftName,
        deviceName: r.deviceName,
        source: r.source,
        notes: r.notes,
        employee: r.employee,
      }
    })

    const totalWork = items.reduce((s, i) => s + (i.workMinutes || 0), 0)
    const totalDelay = items.reduce((s, i) => s + (i.delayMinutes || 0), 0)
    const totalEarly = items.reduce((s, i) => s + (i.earlyMinutes || 0), 0)
    const totalOvertime = items.reduce((s, i) => s + (i.overtimeMin || 0), 0)
    const totalLeave = items.reduce((s, i) => s + (i.leaveMinutes || 0), 0)

    return NextResponse.json({
      items,
      summary: {
        count: items.length,
        totalWorkMinutes: totalWork,
        totalDelayMinutes: totalDelay,
        totalEarlyMinutes: totalEarly,
        totalOvertimeMinutes: totalOvertime,
        totalLeaveMinutes: totalLeave,
      },
    })
  } catch (e: any) {
    console.error(e)
    return NextResponse.json(
      { error: e.message || "خطا در دریافت تردد" },
      { status: 500 }
    )
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getSession()
    if (!session || !["admin", "finance"].includes(session.role)) {
      return NextResponse.json({ error: "دسترسی ندارید" }, { status: 403 })
    }

    const body = await req.json()

    // حالت دسته‌ای: { items: [...] }
    const list = Array.isArray(body.items) ? body.items : [body]
    if (!list.length) {
      return NextResponse.json({ error: "داده‌ای ارسال نشده" }, { status: 400 })
    }

    const created: string[] = []
    const errors: string[] = []
    const shiftList = await prisma.shift
      .findMany({ where: { isActive: true } })
      .catch(() => [])

    for (const row of list) {
      try {
        let employeeId = row.employeeId as string | undefined
        const code = String(row.personnelCode || "").trim()

        if (!employeeId && code) {
          const emp = await prisma.employee.findFirst({
            where: { personnelCode: code },
          })
          if (!emp) {
            errors.push(`پرسنل با کد ${code} یافت نشد`)
            continue
          }
          employeeId = emp.id
        }
        if (!employeeId) {
          errors.push("employeeId یا personnelCode الزامی است")
          continue
        }

        const employee = await prisma.employee.findUnique({
          where: { id: employeeId },
          include: { rules: true },
        })
        if (!employee) {
          errors.push("پرسنل یافت نشد")
          continue
        }

        const date = safeDate(row.date)
        if (!date) {
          errors.push("تاریخ نامعتبر")
          continue
        }

        const checkIn = row.checkIn ? String(row.checkIn).trim() || null : null
        const checkOut = row.checkOut ? String(row.checkOut).trim() || null : null
        const dayStart = startOfDay(date)
        const dayEnd = endOfDay(date)

        // شیفت پرسنل + قاعدهٔ پنجشنبه (پایان ۱۳:۰۰، بعد از آن اضافه‌کار)
        const baseShift = resolveShift(shiftList, employee.shiftName)
        const shift =
          baseShift && isTehranThursday(dayStart)
            ? applyThursdayRule(baseShift)
            : baseShift

        const rawWork = minutesBetween(checkIn, checkOut)
        const workMinutes =
          typeof row.workMinutes === "number"
            ? row.workMinutes
            : shift && rawWork != null
              ? computeWorkedMinutes(shift, checkIn, checkOut)
              : rawWork

        const metrics = shift
          ? computeMetricsWithRules(shift, employee.rules, checkIn, checkOut)
          : null

        const leaveTypeRaw = String(row.leaveType || "").trim()
        const leaveType = (LEAVE_TYPES as readonly string[]).includes(leaveTypeRaw)
          ? leaveTypeRaw
          : null
        let leaveMinutes: number | null = null
        if (row.leaveMinutes != null && row.leaveMinutes !== "") {
          const n = Number(row.leaveMinutes)
          if (Number.isFinite(n) && n >= 0) leaveMinutes = Math.trunc(n)
        }

        const data = {
          checkIn,
          checkOut,
          workMinutes,
          delayMinutes:
            typeof row.delayMinutes === "number"
              ? row.delayMinutes
              : metrics
                ? metrics.delayMinutes
                : null,
          earlyMinutes:
            typeof row.earlyMinutes === "number"
              ? row.earlyMinutes
              : metrics
                ? metrics.earlyMinutes
                : null,
          overtimeMin:
            typeof row.overtimeMin === "number"
              ? row.overtimeMin
              : metrics
                ? metrics.overtimeMin
                : null,
          shiftName: shift?.name ?? employee.shiftName ?? null,
          leaveType,
          leaveMinutes,
          deviceName: row.deviceName?.trim() || null,
          source: row.source || "MANUAL",
          notes: row.notes?.trim() || null,
        }

        // ثبت دستی برای روزی که قبلاً رکورد دارد، همان رکورد را کامل می‌کند (تکراری نمی‌سازد)
        const existing = await prisma.attendanceLog.findFirst({
          where: { employeeId: employee.id, date: { gte: dayStart, lte: dayEnd } },
          orderBy: { createdAt: "asc" },
        })
        const rec = existing
          ? await prisma.attendanceLog.update({ where: { id: existing.id }, data })
          : await prisma.attendanceLog.create({
              data: { employeeId: employee.id, date: dayStart, ...data },
            })
        created.push(rec.id)
      } catch (err: any) {
        errors.push(err.message || "خطا در یک ردیف")
      }
    }

    return NextResponse.json({
      success: true,
      created: created.length,
      ids: created,
      errors,
    })
  } catch (e: any) {
    console.error(e)
    return NextResponse.json({ error: e.message }, { status: 500 })
  }
}