/**
 * تعریف شیفت‌های کاری کارخانه — برگرفته از فرم «شیفت» نرم‌افزار حضور و غیاب (TPS)
 *
 * اجرا:  node scripts/seed-shifts.js
 *
 * جدول Shift اگر وجود نداشته باشد ساخته می‌شود و ردیف‌ها بر اساس «کد شیفت»
 * به‌روزرسانی/درج می‌شوند (اجرای چندبارهٔ اسکریپت داده تکراری نمی‌سازد).
 */
const { PrismaClient } = require("@prisma/client")

const prisma = new PrismaClient()

const CREATE_SQL = `
CREATE TABLE IF NOT EXISTS "Shift" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "shortName" TEXT,
  "description" TEXT,
  "startTime" TEXT NOT NULL,
  "endTime" TEXT NOT NULL,
  "secondStartTime" TEXT,
  "secondEndTime" TEXT,
  "breakStartTime" TEXT,
  "breakEndTime" TEXT,
  "workStartTime" TEXT,
  "lengthMinutes" INTEGER,
  "overtimeFrom" TEXT,
  "overtimeTo" TEXT,
  "overtimeUnlimited" BOOLEAN NOT NULL DEFAULT true,
  "lateToleranceMinutes" INTEGER NOT NULL DEFAULT 0,
  "isHoliday" BOOLEAN NOT NULL DEFAULT false,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL
)`

const shifts = [
  {
    code: "3",
    name: "عادی",
    shortName: "عادی",
    description:
      "شیفت عادی کارخانه — ورود ۰۸:۱۵ (تأخیر مجاز تا ۰۸:۳۰)، ناهار ۱۳:۰۰–۱۴:۰۰، خروج ۱۷:۱۵",
    startTime: "08:15",
    endTime: "17:15",
    workStartTime: "08:15",
    breakStartTime: "13:00",
    breakEndTime: "14:00",
    lateToleranceMinutes: 15,
    lengthMinutes: 480,
    overtimeFrom: "17:15",
    overtimeUnlimited: true,
    sortOrder: 1,
  },
  {
    code: "4",
    name: "پنجشنبه عادی",
    shortName: "پنجشنبه عادی",
    description:
      "پنجشنبه‌ها — ورود ۰۸:۱۵ (تأخیر مجاز تا ۰۸:۳۰)، ناهار ۱۳:۰۰–۱۴:۰۰، خروج ۱۶:۱۵",
    startTime: "08:15",
    endTime: "16:15",
    workStartTime: "08:15",
    breakStartTime: "13:00",
    breakEndTime: "14:00",
    lateToleranceMinutes: 15,
    lengthMinutes: 420,
    overtimeFrom: "16:15",
    overtimeUnlimited: true,
    sortOrder: 2,
  },
  {
    code: "5",
    name: "عادی دختر",
    shortName: "عادی دختر",
    description:
      "ورود ۰۸:۳۰ (تأخیر مجاز تا ۰۸:۴۵)، ناهار ۱۳:۰۰–۱۴:۰۰، خروج ۱۷:۰۰",
    startTime: "08:30",
    endTime: "17:00",
    workStartTime: "08:30",
    breakStartTime: "13:00",
    breakEndTime: "14:00",
    lateToleranceMinutes: 15,
    lengthMinutes: 450,
    overtimeFrom: "17:00",
    overtimeUnlimited: true,
    sortOrder: 3,
  },
  {
    code: "1",
    name: "شنبه",
    shortName: "شنبه",
    description: "شنبه — ورود ۰۸:۱۵، خروج ۱۳:۰۰",
    startTime: "08:15",
    endTime: "13:00",
    workStartTime: "08:15",
    lengthMinutes: 285,
    overtimeFrom: "13:00",
    overtimeUnlimited: true,
    sortOrder: 4,
  },
  {
    code: "2",
    name: "یکشنبه",
    shortName: "یکشنبه",
    description: "یکشنبه — ورود ۰۸:۰۰، خروج ۱۲:۰۰",
    startTime: "08:00",
    endTime: "12:00",
    workStartTime: "08:00",
    lengthMinutes: 240,
    overtimeFrom: "12:00",
    overtimeUnlimited: true,
    sortOrder: 5,
  },
  {
    code: "6",
    name: "پنجشنبه عباسی",
    shortName: "پنجشنبه عباسی",
    description: "پنجشنبه — ورود ۰۹:۰۰، خروج ۱۳:۰۰",
    startTime: "09:00",
    endTime: "13:00",
    workStartTime: "09:00",
    lengthMinutes: 240,
    overtimeFrom: "13:00",
    overtimeUnlimited: true,
    sortOrder: 6,
  },
  {
    code: "7",
    name: "توافقی عباسی",
    shortName: "توافقی عباسی",
    description: "دو بازه‌ای: ۰۹:۰۰–۱۲:۰۰ و ۱۴:۰۰–۱۷:۱۵؛ شروع کار ساعتی ۰۹:۱۵، اضافه‌کار نامحدود از ۱۷:۱۵",
    startTime: "09:00",
    endTime: "17:15",
    secondStartTime: "14:00",
    secondEndTime: "17:15",
    workStartTime: "09:15",
    lengthMinutes: 435,
    overtimeFrom: "17:15",
    overtimeTo: "17:45",
    overtimeUnlimited: true,
    sortOrder: 7,
  },
  {
    code: "8",
    name: "توافقی پنجشنبه عباسی",
    shortName: "توافقی پنجشنبه عباسی",
    description: "پنجشنبه — ورود ۰۹:۰۰، خروج ۱۳:۰۰",
    startTime: "09:00",
    endTime: "13:00",
    workStartTime: "09:00",
    lengthMinutes: 240,
    overtimeFrom: "13:00",
    overtimeUnlimited: true,
    sortOrder: 8,
  },
  {
    code: "-",
    name: "تعطیل",
    shortName: "تعطیل",
    description: "روز تعطیل — کل حضور اضافه‌کار محاسبه می‌شود",
    startTime: "00:00",
    endTime: "00:00",
    isHoliday: true,
    sortOrder: 90,
  },
  {
    code: "+",
    name: "تعطیل ۲",
    shortName: "تعطیل ۲",
    description: "تعطیل دوم (مثل تعطیلی‌های مناسبتی)",
    startTime: "00:00",
    endTime: "00:00",
    isHoliday: true,
    sortOrder: 91,
  },
]

async function main() {
  await prisma.$executeRawUnsafe(CREATE_SQL)
  await prisma.$executeRawUnsafe(
    `CREATE UNIQUE INDEX IF NOT EXISTS "Shift_code_key" ON "Shift"("code")`
  )

  // جدول‌های ساخته‌شده با نسخهٔ قبلی اسکریپت ستون‌های جدید را ندارند
  const columns = await prisma.$queryRawUnsafe(`PRAGMA table_info("Shift")`)
  const names = (columns || []).map((c) => c.name)
  for (const col of ["breakStartTime", "breakEndTime"]) {
    if (!names.includes(col)) {
      await prisma.$executeRawUnsafe(
        `ALTER TABLE "Shift" ADD COLUMN "${col}" TEXT`
      )
    }
  }

  for (const shift of shifts) {
    const data = {
      name: shift.name,
      shortName: shift.shortName ?? null,
      description: shift.description ?? null,
      startTime: shift.startTime,
      endTime: shift.endTime,
      secondStartTime: shift.secondStartTime ?? null,
      secondEndTime: shift.secondEndTime ?? null,
      breakStartTime: shift.breakStartTime ?? null,
      breakEndTime: shift.breakEndTime ?? null,
      workStartTime: shift.workStartTime ?? null,
      lengthMinutes: shift.lengthMinutes ?? null,
      overtimeFrom: shift.overtimeFrom ?? null,
      overtimeTo: shift.overtimeTo ?? null,
      overtimeUnlimited: shift.overtimeUnlimited ?? true,
      lateToleranceMinutes: shift.lateToleranceMinutes ?? 0,
      isHoliday: shift.isHoliday ?? false,
      isActive: true,
      sortOrder: shift.sortOrder ?? 0,
    }
    await prisma.shift.upsert({
      where: { code: shift.code },
      update: data,
      create: { code: shift.code, ...data },
    })
  }

  console.log(`Shift seeded: ${shifts.length}`)
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
