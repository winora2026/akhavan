/**
 * Backfill: اضافه کردن ایستگاه «چاپ (رنگ‌کاری)» به قطعات تولیدیِ کالاهای لاکوبل
 * که قبلاً ایجاد شده بودند (سفارش‌های قدیمی)، تا در کارتابل این ایستگاه دیده شوند.
 *
 * اجرا: node scripts/backfill-lacquered-painting.js
 */
const { PrismaClient } = require("@prisma/client")
const prisma = new PrismaClient()

function isLacquered(name) {
  const n = String(name || "")
  return n.includes("لاکو") || n.includes("لاكو")
}

async function main() {
  const paintStation = await prisma.productionStation.findFirst({
    where: { name: "چاپ (رنگ‌کاری)" },
  })
  if (!paintStation) {
    console.error("ایستگاه «چاپ (رنگ‌کاری)» یافت نشد.")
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

  const lacquered = items.filter((it) => isLacquered(it.productName))

  let updated = 0
  let skipped = 0
  for (const it of lacquered) {
    const hasPaint = it.stations.some((s) => s.stationId === paintStation.id)
    if (hasPaint) {
      skipped++
      continue
    }

    // جدا کردن ردیف‌های آرشیوشده (sequence >= 9000) تا دست نخورند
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

    // renumber only active rows
    for (let i = 0; i < ordered.length; i++) {
      const r = ordered[i]
      if (r._new) {
        await prisma.productionItemStation.create({
          data: {
            productionItemId: it.id,
            stationId: paintStation.id,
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

  console.log("done. updated=" + updated + ", skipped=" + skipped + ", total=" + lacquered.length)
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
