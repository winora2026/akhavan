import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { getSession } from "@/lib/auth"
import { safeDate, tehranDayEnd, tehranDayStart } from "@/lib/date"
import { resolveEmployee } from "@/lib/hr"
import { applyThursdayRule, computeWorkedMinutes, isTehranThursday, resolveShift } from "@/lib/hr/shift"
import { computeMetricsWithRules } from "@/lib/hr/employee-rules"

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

const hasOwn = (obj: any, key: string) =>
  Object.prototype.hasOwnProperty.call(obj, key)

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
      const hasAnyManualFlag = r.checkInManual || r.checkOutManual
      const legacyManual = r.source === "MANUAL" && !hasAnyManualFlag
      const leaveDurationType =
        r.leaveDurationType ??
        (r.leaveType === "ساعتی" ? "HOURLY" : r.leaveType ? "DAILY" : null)
      return {
        id: r.id,
        date: r.date.toISOString(),
        checkIn: r.checkIn,
        checkOut: r.checkOut,
        punches: r.punches,
        checkInManual: r.checkInManual || (legacyManual && !!r.checkIn),
        checkOutManual: r.checkOutManual || (legacyManual && !!r.checkOut),
        workMinutes: work,
        delayMinutes: r.delayMinutes,
        earlyMinutes: r.earlyMinutes,
        overtimeMin: r.overtimeMin,
        leaveType: r.leaveType,
        leaveDurationType,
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

export async function DELETE(req: NextRequest) {
  try {
    const session = await getSession()
    if (!session || !["admin", "finance"].includes(session.role)) {
      return NextResponse.json({ error: "دسترسی ندارید" }, { status: 403 })
    }

    const body = await req.json().catch(() => ({}))
    const id = String(body.id || "").trim()
    const field = String(body.field || "").trim().toUpperCase()
    if (!id || !["IN", "OUT", "LEAVE", "ALL"].includes(field)) {
      return NextResponse.json({ error: "ورودی نامعتبر" }, { status: 400 })
    }

    const rec = await prisma.attendanceLog.findUnique({ where: { id } })
    if (!rec) {
      return NextResponse.json({ error: "رکورد یافت نشد" }, { status: 404 })
    }

    // حذف کل رکورد آن روز (تردد و مرخصی)
    if (field === "ALL") {
      await prisma.attendanceLog.delete({ where: { id } })
      return NextResponse.json({ success: true, deleted: true })
    }

    // حذف فقط مرخصی (ساعت‌های ورود/خروج دست‌نخورده می‌مانند)
    if (field === "LEAVE") {
      if (!rec.leaveType) {
        return NextResponse.json({ error: "مرخصی ثبت نشده" }, { status: 400 })
      }
      // اگر رکورد فقط مرخصی بود، کل ردیف حذف می‌شود
      if (!rec.checkIn && !rec.checkOut) {
        await prisma.attendanceLog.delete({ where: { id } })
        return NextResponse.json({ success: true, deleted: true })
      }
      const updated = await prisma.attendanceLog.update({
        where: { id },
        data: {
          leaveType: null,
          leaveDurationType: null,
          leaveMinutes: null,
        },
      })
      return NextResponse.json({
        success: true,
        item: { id: updated.id, leaveType: null },
      })
    }

    const checkIn = field === "IN" ? null : rec.checkIn
    const checkOut = field === "OUT" ? null : rec.checkOut
    const checkInManual = field === "IN" ? false : rec.checkInManual
    const checkOutManual = field === "OUT" ? false : rec.checkOutManual

    // اگر بعد از حذف نه ورود ماند نه خروج و نه مرخصی، کل رکورد حذف می‌شود
    if (!checkIn && !checkOut && !rec.leaveType) {
      await prisma.attendanceLog.delete({ where: { id } })
      return NextResponse.json({ success: true, deleted: true })
    }

    const employee = await prisma.employee.findUnique({
      where: { id: rec.employeeId },
      include: { rules: true },
    })
    const shiftList = await prisma.shift
      .findMany({ where: { isActive: true } })
      .catch(() => [])
    const baseShift = resolveShift(shiftList, employee?.shiftName || rec.shiftName)
    const shift =
      baseShift && isTehranThursday(rec.date)
        ? applyThursdayRule(baseShift)
        : baseShift

    const rawWork = minutesBetween(checkIn, checkOut)
    const workMinutes =
      rawWork == null
        ? null
        : shift
          ? computeWorkedMinutes(shift, checkIn, checkOut)
          : rawWork
    const metrics = shift
      ? computeMetricsWithRules(shift, employee?.rules ?? null, checkIn, checkOut)
      : null

    const updated = await prisma.attendanceLog.update({
      where: { id },
      data: {
        checkIn,
        checkOut,
        checkInManual,
        checkOutManual,
        workMinutes,
        delayMinutes: metrics?.delayMinutes ?? null,
        earlyMinutes: metrics?.earlyMinutes ?? null,
        overtimeMin: metrics?.overtimeMin ?? null,
      },
    })

    return NextResponse.json({
      success: true,
      item: {
        id: updated.id,
        checkIn: updated.checkIn,
        checkOut: updated.checkOut,
      },
    })
  } catch (e: any) {
    console.error(e)
    return NextResponse.json(
      { error: e?.message || "خطا در حذف تردد" },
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

        const dayStart = startOfDay(date)
        const dayEnd = endOfDay(date)
        const existing = await prisma.attendanceLog.findFirst({
          where: { employeeId: employee.id, date: { gte: dayStart, lte: dayEnd } },
          orderBy: { createdAt: "asc" },
        })

        // شیفت پرسنل + قاعدهٔ پنجشنبه (پایان ۱۳:۰۰، بعد از آن اضافه‌کار)
        const baseShift = resolveShift(shiftList, employee.shiftName)
        const shift =
          baseShift && isTehranThursday(dayStart)
            ? applyThursdayRule(baseShift)
            : baseShift

        const modeRaw = String(row.mode || "").trim().toUpperCase()
        const mode = ["IN", "OUT", "BOTH", "LEAVE"].includes(modeRaw)
          ? modeRaw
          : ""
        const incomingIn = row.checkIn ? String(row.checkIn).trim() || null : null
        const incomingOut = row.checkOut ? String(row.checkOut).trim() || null : null

        let checkIn = existing?.checkIn ?? null
        let checkOut = existing?.checkOut ?? null
        let checkInManual = existing?.checkInManual ?? false
        let checkOutManual = existing?.checkOutManual ?? false
        let timesChanged = false

        if (mode === "IN") {
          if (!incomingIn) {
            errors.push("ساعت ورود را وارد کنید")
            continue
          }
          checkIn = incomingIn
          checkInManual = true
          timesChanged = true
        } else if (mode === "OUT") {
          if (!incomingOut) {
            errors.push("ساعت خروج را وارد کنید")
            continue
          }
          checkOut = incomingOut
          checkOutManual = true
          timesChanged = true
        } else if (mode === "BOTH") {
          if (!incomingIn && !incomingOut) {
            errors.push("ساعت ورود یا خروج را وارد کنید")
            continue
          }
          if (incomingIn) {
            checkIn = incomingIn
            checkInManual = true
          }
          if (incomingOut) {
            checkOut = incomingOut
            checkOutManual = true
          }
          timesChanged = true
        } else if (mode === "LEAVE") {
          // فقط مرخصی؛ ساعت‌های تردد دست‌نخورده می‌مانند
        } else if (hasOwn(row, "checkIn") || hasOwn(row, "checkOut")) {
          // حالت دسته‌ای / CSV / فرم قدیمی
          checkIn = incomingIn
          checkOut = incomingOut
          const manualSource =
            String(row.source || "MANUAL").toUpperCase() === "MANUAL"
          checkInManual =
            row.checkInManual != null
              ? !!row.checkInManual
              : manualSource && !!checkIn
          checkOutManual =
            row.checkOutManual != null
              ? !!row.checkOutManual
              : manualSource && !!checkOut
          timesChanged = true
        }

        let leaveType = existing?.leaveType ?? null
        let leaveMinutes = existing?.leaveMinutes ?? null
        let leaveDurationType =
          existing?.leaveDurationType ??
          (existing?.leaveType === "ساعتی"
            ? "HOURLY"
            : existing?.leaveType
              ? "DAILY"
              : null)

        if (
          mode === "LEAVE" ||
          hasOwn(row, "leaveType") ||
          hasOwn(row, "leaveDurationType")
        ) {
          const rawType = hasOwn(row, "leaveType")
            ? String(row.leaveType || "").trim()
            : existing?.leaveType || ""

          if (!rawType) {
            if (mode === "LEAVE") {
              errors.push("نوع مرخصی را انتخاب کنید")
              continue
            }
            leaveType = null
            leaveMinutes = null
            leaveDurationType = null
          } else {
            leaveType = rawType
            const rawDur = hasOwn(row, "leaveDurationType")
              ? row.leaveDurationType || ""
              : leaveDurationType || ""
            let dur: "DAILY" | "HOURLY" =
              String(rawDur).toUpperCase() === "HOURLY" ? "HOURLY" : "DAILY"
            if (rawType === "ساعتی") dur = "HOURLY"
            leaveDurationType = dur

            if (dur === "HOURLY") {
              let mins: number | null = null
              if (row.leaveStartTime && row.leaveEndTime) {
                mins = minutesBetween(
                  String(row.leaveStartTime),
                  String(row.leaveEndTime)
                )
              }
              if (
                mins == null &&
                row.leaveMinutes != null &&
                row.leaveMinutes !== ""
              ) {
                const n = Number(row.leaveMinutes)
                if (Number.isFinite(n) && n > 0) mins = Math.trunc(n)
              }
              if (mins == null || mins <= 0) {
                errors.push("ساعت شروع و پایان مرخصی ساعتی نامعتبر است")
                continue
              }
              leaveMinutes = mins
            } else {
              let mins =
                shift?.lengthMinutes ||
                employee.rules?.dayEquivalentMinutes ||
                480
              if (
                row.leaveMinutes != null &&
                row.leaveMinutes !== ""
              ) {
                const n = Number(row.leaveMinutes)
                if (Number.isFinite(n) && n > 0) mins = Math.trunc(n)
              }
              leaveMinutes = mins
            }
          }
        }

        // محاسبهٔ کارکرد و تأخیر/تعجیل/اضافه‌کار از روی ساعت‌های نهایی
        let workMinutes = existing?.workMinutes ?? null
        let delayMinutes = existing?.delayMinutes ?? null
        let earlyMinutes = existing?.earlyMinutes ?? null
        let overtimeMin = existing?.overtimeMin ?? null

        if (typeof row.workMinutes === "number") workMinutes = row.workMinutes
        if (typeof row.delayMinutes === "number") delayMinutes = row.delayMinutes
        if (typeof row.earlyMinutes === "number") earlyMinutes = row.earlyMinutes
        if (typeof row.overtimeMin === "number") overtimeMin = row.overtimeMin

        if (timesChanged || (!existing && (checkIn || checkOut))) {
          const rawWork = minutesBetween(checkIn, checkOut)
          if (typeof row.workMinutes !== "number") {
            workMinutes =
              shift && rawWork != null
                ? computeWorkedMinutes(shift, checkIn, checkOut)
                : rawWork
          }
          const metrics = shift
            ? computeMetricsWithRules(shift, employee.rules, checkIn, checkOut)
            : null
          if (typeof row.delayMinutes !== "number")
            delayMinutes = metrics ? metrics.delayMinutes : null
          if (typeof row.earlyMinutes !== "number")
            earlyMinutes = metrics ? metrics.earlyMinutes : null
          if (typeof row.overtimeMin !== "number")
            overtimeMin = metrics ? metrics.overtimeMin : null
        }

        // فهرست ترددهای روز برای نمایش در گزارش
        let computedPunches = existing?.punches ?? null
        if (timesChanged || (!existing && (checkIn || checkOut))) {
          if (checkIn && checkOut) computedPunches = `${checkIn}–${checkOut}`
          else if (checkIn) computedPunches = checkIn
          else if (checkOut) computedPunches = checkOut
          else computedPunches = null
        }

        // منبع: اگر فقط مرخصی روی رکورد دستگاه ثبت شده، منبع دستگاه حفظ شود
        const source =
          mode === "LEAVE" && existing
            ? existing.source
            : row.source || existing?.source || "MANUAL"

        const data = {
          checkIn,
          checkOut,
          punches: computedPunches,
          checkInManual,
          checkOutManual,
          workMinutes,
          delayMinutes,
          earlyMinutes,
          overtimeMin,
          shiftName:
            shift?.name ?? employee.shiftName ?? existing?.shiftName ?? null,
          leaveType,
          leaveDurationType,
          leaveMinutes,
          deviceName: row.deviceName?.trim() || existing?.deviceName || null,
          source,
          notes: hasOwn(row, "notes")
            ? row.notes?.trim() || null
            : existing?.notes ?? null,
        }

        const rec = existing
          ? await prisma.attendanceLog.update({
              where: { id: existing.id },
              data,
            })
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
