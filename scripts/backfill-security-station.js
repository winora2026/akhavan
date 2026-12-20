/**
 * Backfill: اضافه کردن ایستگاه «سکوریت» به قطعات تولیدیِ کالاهایی که نامشان
 * حاوی کلمهٔ «سکوریت»/«تمپر» است (با هر دو نوشتار عربی/فارسی) اما قبلاً
 * ایستگاه سکوریت نداشتند، تا در کارتابل این ایستگاه دیده شوند.
 *
 * اجرا: node scripts/backfill-security-station.js
 */
const { PrismaClient } = require("@prisma/client")
const prisma = new PrismaClient()

function norm(s) {
  return String(s || "")
    .replace(/[\u200c\u200f\u200e]/g, "")
    .replace(/ك/g, "ک")
    .replace(/[يى]/g, "ی")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase()
}

function isSecurityName(name) {
  const n = norm(name)
  return n.includes("سکوریت") || n.includes("تمپر")
}

async function main() {
  const secStation = await prisma.productionStation.findFirst({
    where: { name: "سکوریت" },
  })
  if (!secStation) {
    console.error("ایستگاه «سکوریت» یافت نشد.")
    process.exit(1)
  }

  const items = await prisma.productionItem.findMany({
    where: {
      status: { notIn: ["تکمیل شده", "تکمیل‌شده", "ضایعات"] },
    },
    include: {
      stations: { include: { station: true }, orderBy: { sequence: "asc" } },
    },
  })

  const targets = items.filter((it) => isSecurityName(it.productName))

  let updated = 0
  let skipped = 0
  for (const it of targets) {
    const hasSec = it.stations.some((s) => s.stationId === secStation.id)
    if (hasSec) {
      skipped++
      continue
    }

    const allRows = [...it.stations].sort((a, b) => a.sequence - b.sequence)
    const archived = allRows.filter((r) => (r.sequence || 0) >= 9000)
    const active = allRows.filter((r) => (r.sequence || 0) < 9000)

    const insertBeforeNames = ["شست و شو", "انبار کالای نیمه‌ساخته", "انبار آماده تحویل", "بارگیری"]
    let pos = active.findIndex((r) =>
      insertBeforeNames.includes(r.station?.name)
    )
    if (pos === -1) pos = active.length

    const ordered = [...active]
    ordered.splice(pos, 0, { _new: true })

    for (let i = 0; i < ordered.length; i++) {
      const r = ordered[i]
      if (r._new) {
        await prisma.productionItemStation.create({
          data: {
            productionItemId: it.id,
            stationId: secStation.id,
            sequence: i + 1,
            status: "در انتظار",
            quantityIn: it.quantity,
          },
        })
      } else {
        await prisma.productionItemStation.update({
          where: { id: r.id },
          data: { sequence: i + 1 },
        })
      }
    }

    updated++
    console.log("updated: " + it.productName + " (" + (it.barcode || "—") + ")")
  }

  console.log("done. updated=" + updated + ", skipped=" + skipped + ", total=" + targets.length)
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
