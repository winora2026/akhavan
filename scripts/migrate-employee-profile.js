/**
 * افزودن فیلدهای «مشخصات افراد» به دیتابیس — برگرفته از پنجرهٔ TPS
 *
 * اجرا:  node scripts/migrate-employee-profile.js
 *
 * چرا اسکریپت و نه migration: جدول‌های این پروژه با db push/اسکریپت ساخته شده‌اند
 * و migrations قدیمی با schema هم‌خوان نیست. این اسکریپت idempotent است؛ ستون یا
 * جدولی که وجود داشته باشد دوباره ساخته نمی‌شود و هیچ داده‌ای حذف نمی‌شود.
 */
const { PrismaClient } = require("@prisma/client")

const prisma = new PrismaClient()

// ستون‌های جدید جدول Employee (تب فردی و استخدامی)
const EMPLOYEE_COLUMNS = [
  ["insuranceNumber", "TEXT"],
  ["idCardNumber", "TEXT"],
  ["idCardIssuePlace", "TEXT"],
  ["idCardIssueDate", "DATETIME"],
  ["bankCardNumber", "TEXT"],
  ["maritalStatus", "TEXT"],
  ["nationality", "TEXT"],
  ["citizenship", "TEXT"],
  ["educationLevel", "TEXT"],
  ["educationField", "TEXT"],
  ["militaryStatus", "TEXT"],
  ["roomName", "TEXT"],
  ["blockName", "TEXT"],
  ["organizationalPost", "TEXT"],
  ["workplace", "TEXT"],
  ["subGroup", "TEXT"],
  ["detailGroup", "TEXT"],
  ["workDate", "DATETIME"],
  ["licenseNumber", "TEXT"],
  ["isSettled", "BOOLEAN NOT NULL DEFAULT false"],
  ["hideInPayroll", "BOOLEAN NOT NULL DEFAULT false"],
]

// جدول تنظیمات فردی (۱:۱ با پرسنل)
const RULE_SQL = `
CREATE TABLE IF NOT EXISTS "EmployeeRule" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "employeeId" TEXT NOT NULL UNIQUE,

  "maxHourlyLeaveMinutes" INTEGER NOT NULL DEFAULT 480,
  "convertHourlyLeaveToDay" BOOLEAN NOT NULL DEFAULT true,
  "maxHourlyMissionMinutes" INTEGER NOT NULL DEFAULT 480,
  "convertHourlyMissionToDay" BOOLEAN NOT NULL DEFAULT true,
  "maxDailyLeaveMinutes" INTEGER NOT NULL DEFAULT 600,
  "maxSickLeaveMinutes" INTEGER NOT NULL DEFAULT 0,
  "leaveCalcMode" TEXT NOT NULL DEFAULT 'SHIFT',
  "dayEquivalentMinutes" INTEGER NOT NULL DEFAULT 500,
  "sickAsWork" BOOLEAN NOT NULL DEFAULT false,
  "hourlyMissionInsideShift" BOOLEAN NOT NULL DEFAULT false,
  "dailyLeaveAsHourly" BOOLEAN NOT NULL DEFAULT false,
  "missionOnHoliday" BOOLEAN NOT NULL DEFAULT false,
  "sickLeaveOnHoliday" BOOLEAN NOT NULL DEFAULT false,
  "leaveOnNextShift" BOOLEAN NOT NULL DEFAULT false,

  "absenceAdjustMinutes" INTEGER NOT NULL DEFAULT 0,
  "overtimeAdjustMinutes" INTEGER NOT NULL DEFAULT 0,
  "hourlyAbsenceMinutes" INTEGER NOT NULL DEFAULT 0,
  "monthlyLeaveEntitlementMinutes" INTEGER NOT NULL DEFAULT 0,
  "punchBaseMode" TEXT NOT NULL DEFAULT 'NONE',
  "treatPunchAsBase" BOOLEAN NOT NULL DEFAULT false,

  "overtimeFirstCapMinutes" INTEGER NOT NULL DEFAULT 480,
  "overtimeLastCapMinutes" INTEGER NOT NULL DEFAULT 0,
  "overtimeAfterEarlyExitFrom" TEXT,
  "overtimeHolidayCapMinutes" INTEGER NOT NULL DEFAULT 360,
  "overtimeHoliday2CapMinutes" INTEGER NOT NULL DEFAULT 0,
  "earlyExitChangeMinutes" INTEGER NOT NULL DEFAULT 0,
  "holidayMultiplier" REAL NOT NULL DEFAULT 1.5,
  "includeFridayInOvertime" BOOLEAN NOT NULL DEFAULT false,
  "officialHolidayOff" BOOLEAN NOT NULL DEFAULT false,
  "deductDelayFromOvertime" BOOLEAN NOT NULL DEFAULT false,
  "overtimeOutOfShiftInMission" BOOLEAN NOT NULL DEFAULT false,

  "otMethodFirstShift" BOOLEAN NOT NULL DEFAULT true,
  "otMethodLastShift" BOOLEAN NOT NULL DEFAULT false,
  "otMethodOutsideShift" BOOLEAN NOT NULL DEFAULT true,
  "otMethodHourlyMission" BOOLEAN NOT NULL DEFAULT false,
  "otMethodBetweenShifts" BOOLEAN NOT NULL DEFAULT false,
  "otMethodHoliday" BOOLEAN NOT NULL DEFAULT true,
  "otMethodDailyMission" BOOLEAN NOT NULL DEFAULT false,
  "otMethodDailyLeave" BOOLEAN NOT NULL DEFAULT false,
  "maxDailyWorkMinutes" INTEGER NOT NULL DEFAULT 720,
  "maxMonthlyArrivalMinutes" INTEGER NOT NULL DEFAULT 360,
  "maxMonthlyOvertimeMinutes" INTEGER NOT NULL DEFAULT 10800,
  "dailyAbsenceCalc" BOOLEAN NOT NULL DEFAULT false,
  "sumMonthlyOvertime" BOOLEAN NOT NULL DEFAULT false,
  "minDelaySecondsToDeduct" INTEGER NOT NULL DEFAULT 0,
  "deductExitPerHour" BOOLEAN NOT NULL DEFAULT false,
  "fillMissingCheckOut" BOOLEAN NOT NULL DEFAULT false,

  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL
)`

async function main() {
  const existing = await prisma.$queryRawUnsafe(`PRAGMA table_info("Employee")`)
  const names = new Set(existing.map((c) => c.name))

  let added = 0
  for (const [name, type] of EMPLOYEE_COLUMNS) {
    if (names.has(name)) continue
    await prisma.$executeRawUnsafe(
      `ALTER TABLE "Employee" ADD COLUMN "${name}" ${type}`
    )
    added++
  }

  await prisma.$executeRawUnsafe(RULE_SQL)

  // پاسخ پیش‌فرض برای همهٔ پرسنلی که هنوز ردیف تنظیمات ندارند
  const inserted = await prisma.$executeRawUnsafe(`
    INSERT INTO "EmployeeRule" ("id", "employeeId", "updatedAt")
    SELECT lower(hex(randomblob(12))) || lower(hex(randomblob(4))), "id", CURRENT_TIMESTAMP
    FROM "Employee"
    WHERE "id" NOT IN (SELECT "employeeId" FROM "EmployeeRule")
  `)

  const rules = await prisma.$queryRawUnsafe(
    `SELECT COUNT(*) AS c FROM "EmployeeRule"`
  )
  console.log(
    `Employee columns added: ${added} | EmployeeRule rows: ${Number(
      rules[0]?.c || 0
    )} (created now: ${inserted})`
  )
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
