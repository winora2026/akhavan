/**
 * افزودن ستون «استفاده‌شده تا امروز» (usedOpening) به جدول LeaveBalance
 *
 * اجرا:  node scripts/migrate-leave-opening.js
 *
 * چرا اسکریپت و نه migration: جدول‌های این پروژه با db push/اسکریپت ساخته شده‌اند
 * و migrations قدیمی با schema هم‌خوان نیست. این اسکریپت idempotent است و
 * هیچ داده‌ای حذف نمی‌کند.
 */
const { PrismaClient } = require("@prisma/client")

const prisma = new PrismaClient()

const COLUMNS = [
  ["usedOpening", "REAL NOT NULL DEFAULT 0"],
  ["usedOpeningHours", "REAL NOT NULL DEFAULT 0"],
]

async function main() {
  const rows = await prisma.$queryRawUnsafe(
    'PRAGMA table_info("LeaveBalance")'
  )
  const existing = new Set(rows.map((r) => r.name))

  for (const [name, type] of COLUMNS) {
    if (existing.has(name)) {
      console.log(`skip ${name} (exists)`)
      continue
    }
    await prisma.$executeRawUnsafe(
      `ALTER TABLE "LeaveBalance" ADD COLUMN "${name}" ${type}`
    )
    console.log(`added ${name}`)
  }

  const total = await prisma.leaveBalance.count()
  console.log(`LeaveBalance rows: ${total}`)
}

main()
  .catch((e) => console.error(e.message))
  .finally(() => prisma.$disconnect())
