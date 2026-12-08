import { prisma } from "@/lib/prisma"

/** سال شمسی تقریبی از تاریخ میلادی (برای مانده مرخصی) */
export function persianYear(d: Date = new Date()) {
  const gy = d.getFullYear()
  const gm = d.getMonth() + 1
  return gm < 3 ? gy - 622 : gy - 621
}

/** نوع مانده‌ای که برای هر نوع درخواست کم می‌شود */
export function resolveLeaveType(type: string) {
  if (type.includes("استعلاجی")) return "استعلاجی"
  if (type.includes("بدون")) return "بدون‌حقوق"
  if (type.includes("تشویقی")) return "تشویقی"
  return "استحقاقی"
}

const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100

/**
 * بازمحاسبهٔ ماندهٔ استحقاقی از روی درخواست‌های تأییدشده.
 * «used» همیشه جمع روزهای تأییدشده است، نه عددی که دستی بالا/پایین رفته باشد.
 */
export async function recalcLeaveBalances(year: number = persianYear()) {
  const requests = await prisma.leaveRequest.findMany({
    where: { status: "APPROVED" },
    select: {
      employeeId: true,
      type: true,
      amount: true,
      amountUnit: true,
      startDate: true,
    },
  })

  const sums = new Map<string, { days: number; hours: number }>()
  for (const r of requests) {
    if (resolveLeaveType(r.type) !== "استحقاقی") continue
    if (persianYear(new Date(r.startDate)) !== year) continue
    const cur = sums.get(r.employeeId) || { days: 0, hours: 0 }
    if (r.amountUnit === "HOUR") cur.hours += Number(r.amount) || 0
    else cur.days += Number(r.amount) || 0
    sums.set(r.employeeId, cur)
  }

  const balances = await prisma.leaveBalance.findMany({
    where: { year, leaveType: "استحقاقی" },
  })

  const jobs = []
  for (const b of balances) {
    const s = sums.get(b.employeeId) || { days: 0, hours: 0 }
    // استفاده‌شده تا امروز + مرخصی‌های تأییدشده‌ی همین سال
    const used = round2((b.usedOpening || 0) + s.days)
    const usedHours = round2((b.usedOpeningHours || 0) + s.hours)
    const remaining = round2(Math.max(0, (b.entitled || 0) - used))
    const remainingHours = round2(Math.max(0, (b.entitledHours || 0) - usedHours))

    if (
      round2(b.used) !== used ||
      round2(b.usedHours) !== usedHours ||
      round2(b.remaining) !== remaining ||
      round2(b.remainingHours) !== remainingHours
    ) {
      jobs.push(
        prisma.leaveBalance.update({
          where: { id: b.id },
          data: { used, remaining, usedHours, remainingHours },
        })
      )
    }
  }

  if (jobs.length) await prisma.$transaction(jobs)
  return { year, updated: jobs.length }
}

/** اگر ردیف ماندهٔ استحقاقی برای این سال نبود، با مقدار پیش‌فرض ساخته می‌شود */
export async function ensureLeaveBalance(
  employeeId: string,
  year: number = persianYear(),
  entitled = 30,
  usedOpening = 0
) {
  const existing = await prisma.leaveBalance.findUnique({
    where: {
      employeeId_year_leaveType: { employeeId, year, leaveType: "استحقاقی" },
    },
  })
  if (existing) return existing
  return prisma.leaveBalance.create({
    data: {
      employeeId,
      year,
      leaveType: "استحقاقی",
      entitled,
      usedOpening,
      used: usedOpening,
      remaining: Math.max(0, entitled - usedOpening),
      entitledHours: 0,
      usedOpeningHours: 0,
      usedHours: 0,
      remainingHours: 0,
    },
  })
}
