import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { getSession } from "@/lib/auth"
import { safeDate } from "@/lib/date"
import { normalizeRules } from "@/lib/hr/employee-rules"

// فیلدهای متنی که خالی‌شدنشان باید در دیتابیس null ذخیره شود
const NULLABLE_STRINGS = [
  "deviceCode",
  "fatherName",
  "nationalId",
  "mobile",
  "phone",
  "email",
  "gender",
  "employmentType",
  "jobTitle",
  "department",
  "groupName",
  "shiftName",
  "managerName",
  "address",
  "emergencyPhone",
  "bankAccount",
  "photoUrl",
  "notes",
  // تب فردی و استخدامی
  "insuranceNumber",
  "idCardNumber",
  "idCardIssuePlace",
  "bankCardNumber",
  "maritalStatus",
  "nationality",
  "citizenship",
  "educationLevel",
  "educationField",
  "militaryStatus",
  "roomName",
  "blockName",
  "organizationalPost",
  "workplace",
  "subGroup",
  "detailGroup",
  "licenseNumber",
] as const

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession()
    if (!session || !["admin", "finance"].includes(session.role)) {
      return NextResponse.json({ error: "دسترسی مجاز نیست" }, { status: 403 })
    }
    const { id } = await params
    const b = await req.json()

    const existing = await prisma.employee.findUnique({ where: { id } })
    if (!existing) {
      return NextResponse.json({ error: "پرسنل یافت نشد" }, { status: 404 })
    }

    const has = (k: string) => Object.prototype.hasOwnProperty.call(b, k)
    const str = (v: unknown) => (v == null ? "" : String(v).trim())
    const data: any = {}

    // کد پرسنلی
    if (has("personnelCode")) {
      const code = str(b.personnelCode)
      if (!code) {
        return NextResponse.json(
          { error: "کد پرسنلی الزامی است" },
          { status: 400 }
        )
      }
      data.personnelCode = code
    }

    // نام و نام خانوادگی + نام نمایشی
    let firstName = existing.firstName
    let lastName = existing.lastName
    if (has("firstName")) {
      firstName = str(b.firstName)
      if (!firstName) {
        return NextResponse.json(
          { error: "نام الزامی است" },
          { status: 400 }
        )
      }
      data.firstName = firstName
    }
    if (has("lastName")) {
      lastName = str(b.lastName)
      if (!lastName) {
        return NextResponse.json(
          { error: "نام خانوادگی الزامی است" },
          { status: 400 }
        )
      }
      data.lastName = lastName
    }
    if (has("firstName") || has("lastName")) {
      data.displayName = `${firstName} ${lastName}`.trim()
    }

    // فیلدهای متنی اختیاری
    for (const k of NULLABLE_STRINGS) {
      if (!has(k)) continue
      const value = str(b[k])
      data[k] = value || null
    }

    // تاریخ‌ها
    if (has("birthDate")) {
      data.birthDate = b.birthDate ? safeDate(b.birthDate) : null
    }
    if (has("hireDate")) {
      data.hireDate = b.hireDate ? safeDate(b.hireDate) : null
    }
    if (has("endDate")) {
      data.endDate = b.endDate ? safeDate(b.endDate) : null
    }
    if (has("idCardIssueDate")) {
      data.idCardIssueDate = b.idCardIssueDate ? safeDate(b.idCardIssueDate) : null
    }
    if (has("workDate")) {
      data.workDate = b.workDate ? safeDate(b.workDate) : null
    }

    if (has("isSettled")) data.isSettled = Boolean(b.isSettled)
    if (has("hideInPayroll")) data.hideInPayroll = Boolean(b.hideInPayroll)

    if (has("isActive")) data.isActive = Boolean(b.isActive)
    if (has("userId")) data.userId = b.userId ? String(b.userId) : null

    // مانده مرخصی استحقاقی (همان سال جاری سیستم)
    const YEAR = 1405
    const LEAVE_TYPE = "استحقاقی"
    const entitledDays =
      has("entitledDays") && Number.isFinite(Number(b.entitledDays))
        ? Number(b.entitledDays)
        : null
    const entitledHours =
      has("entitledHours") && Number.isFinite(Number(b.entitledHours))
        ? Number(b.entitledHours)
        : null
    // استفاده‌شده تا امروز (قبل از ثبت در سیستم)
    const usedOpening =
      has("usedOpening") && Number.isFinite(Number(b.usedOpening))
        ? Number(b.usedOpening)
        : null
    const usedOpeningHours =
      has("usedOpeningHours") && Number.isFinite(Number(b.usedOpeningHours))
        ? Number(b.usedOpeningHours)
        : null

    if (
      Object.keys(data).length === 0 &&
      entitledDays == null &&
      entitledHours == null &&
      usedOpening == null &&
      usedOpeningHours == null &&
      !has("rules")
    ) {
      return NextResponse.json(
        { error: "هیچ فیلدی برای به‌روزرسانی ارسال نشده" },
        { status: 400 }
      )
    }

    const item = await prisma.$transaction(async (tx) => {
      const updated = await tx.employee.update({
        where: { id },
        data,
        include: { leaveBalances: { where: { year: YEAR } }, rules: true },
      })

      // تنظیمات فردی: اگر ردیف نبود ساخته می‌شود، وگرنه به‌روز می‌شود
      if (has("rules")) {
        const values = normalizeRules(b.rules)
        await tx.employeeRule.upsert({
          where: { employeeId: id },
          create: { employeeId: id, ...values },
          update: values,
        })
      }

      if (
        entitledDays != null ||
        entitledHours != null ||
        usedOpening != null ||
        usedOpeningHours != null
      ) {
        const bal = await tx.leaveBalance.findUnique({
          where: {
            employeeId_year_leaveType: {
              employeeId: id,
              year: YEAR,
              leaveType: LEAVE_TYPE,
            },
          },
        })

        if (bal) {
          const nextEntitled = entitledDays ?? bal.entitled
          const nextEntitledHours = entitledHours ?? (bal.entitledHours || 0)
          const nextOpening = usedOpening ?? (bal.usedOpening || 0)
          const nextOpeningHours =
            usedOpeningHours ?? (bal.usedOpeningHours || 0)
          // استفاده‌شده = استفاده‌شده تا امروز + مرخصی‌های تأییدشده
          const approvedDays = Math.max(0, (bal.used || 0) - (bal.usedOpening || 0))
          const approvedHours = Math.max(
            0,
            (bal.usedHours || 0) - (bal.usedOpeningHours || 0)
          )
          const used = nextOpening + approvedDays
          const usedHours = nextOpeningHours + approvedHours
          await tx.leaveBalance.update({
            where: { id: bal.id },
            data: {
              entitled: nextEntitled,
              entitledHours: nextEntitledHours,
              usedOpening: nextOpening,
              usedOpeningHours: nextOpeningHours,
              used,
              remaining: Math.max(0, nextEntitled - used),
              usedHours,
              remainingHours: Math.max(0, nextEntitledHours - usedHours),
            },
          })
        } else {
          const opening = usedOpening ?? 0
          const openingHours = usedOpeningHours ?? 0
          await tx.leaveBalance.create({
            data: {
              employeeId: id,
              year: YEAR,
              leaveType: LEAVE_TYPE,
              entitled: entitledDays ?? 30,
              usedOpening: opening,
              usedOpeningHours: openingHours,
              used: opening,
              remaining: Math.max(0, (entitledDays ?? 30) - opening),
              entitledHours: entitledHours ?? 0,
              usedHours: openingHours,
              remainingHours: Math.max(0, (entitledHours ?? 0) - openingHours),
            },
          })
        }
      }

      return updated
    })

    return NextResponse.json({ success: true, item })
  } catch (e: any) {
    if (e?.code === "P2002") {
      return NextResponse.json(
        { error: "این کد پرسنلی یا حساب کاربری قبلاً به پرسنل دیگری وصل است" },
        { status: 409 }
      )
    }
    if (e?.code === "P2025") {
      return NextResponse.json({ error: "پرسنل یافت نشد" }, { status: 404 })
    }
    console.error(e)
    return NextResponse.json({ error: e.message }, { status: 500 })
  }
}
