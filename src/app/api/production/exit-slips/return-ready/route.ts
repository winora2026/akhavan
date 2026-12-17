import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"

export const dynamic = "force-dynamic"

function norm(s: string) {
  return (s || "")
    .replace(/[\u200c\u200f\u200e]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase()
}

function isReadyWh(name: string) {
  const n = norm(name)
  return n.includes("آماده تحویل") || n === norm("انبار محصول دو")
}

function isLoading(name: string) {
  return norm(name).includes("بارگیری")
}

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}))
    const ids: string[] = Array.isArray(body?.productionItemIds)
      ? body.productionItemIds.filter((x: any) => typeof x === "string")
      : []
    const operatorName =
      typeof body?.operatorName === "string" ? body.operatorName.trim() : ""

    if (ids.length === 0) {
      return NextResponse.json(
        { error: "حداقل یک قلم باید انتخاب شود" },
        { status: 400 }
      )
    }

    const stations = await prisma.productionStation.findMany()
    const loadingIds = stations.filter((s) => isLoading(s.name)).map((s) => s.id)
    const readyIds = stations.filter((s) => isReadyWh(s.name)).map((s) => s.id)

    if (loadingIds.length === 0) {
      return NextResponse.json(
        { error: "ایستگاه بارگیری تعریف نشده" },
        { status: 400 }
      )
    }
    if (readyIds.length === 0) {
      return NextResponse.json(
        { error: "ایستگاه انبار آماده تحویل تعریف نشده" },
        { status: 400 }
      )
    }

    const items = await prisma.productionItem.findMany({
      where: { id: { in: ids } },
      include: {
        stations: { include: { station: true } },
        productionOrder: true,
      },
    })
    if (items.length === 0) {
      return NextResponse.json({ error: "اقلام انتخاب‌شده پیدا نشد" }, { status: 404 })
    }

    const now = new Date()
    let returned = 0
    let skipped = 0
    const failed: string[] = []

    for (const item of items) {
      const label = item.barcode || item.productName

      const loadRow = item.stations.find((s) => loadingIds.includes(s.stationId))
      if (!loadRow) {
        failed.push(`${label} (مسیر بارگیری ندارد)`)
        continue
      }
      if (loadRow.status !== "در حال انجام" && loadRow.status !== "تکمیل شده") {
        skipped++
        continue
      }

      const readyRow = item.stations.find((s) => readyIds.includes(s.stationId))
      if (!readyRow) {
        failed.push(`${label} (مسیر انبار آماده تحویل ندارد)`)
        continue
      }

      // بارگیری دوباره در انتظار می‌شود تا بعداً بتوان دوباره به آن فرستاد
      await prisma.productionItemStation.update({
        where: { id: loadRow.id },
        data: {
          status: "در انتظار",
          startedAt: null,
          completedAt: null,
          quantityOut: null,
          operatorId: null,
        },
      })

      // انبار آماده تحویل دوباره «در حال انجام» می‌شود تا قلم در کارتابلش دیده شود
      await prisma.productionItemStation.update({
        where: { id: readyRow.id },
        data: {
          status: "در حال انجام",
          startedAt: readyRow.startedAt || now,
          completedAt: null,
          quantityOut: null,
        },
      })

      await prisma.productionItem.update({
        where: { id: item.id },
        data: {
          status: "در حال تولید",
          currentStationId: readyRow.stationId,
        },
      })

      await prisma.productionHistory.create({
        data: {
          productionOrderId: item.productionOrderId,
          productionItemId: item.id,
          productionItemStationId: loadRow.id,
          stationId: loadRow.stationId,
          action: "برگشت از بارگیری به انبار آماده تحویل",
          description: `برگشت از کارتابل بارگیری | بارکد ${item.barcode ?? "—"}`,
          oldStatus: loadRow.status,
          newStatus: "در انتظار",
          quantity: loadRow.quantityIn ?? item.quantity ?? 1,
          operatorName: operatorName || null,
        },
      })

      // برگشت از بارگیری: قلم را از برگهٔ خروج (در صورت وجود) حذف کن؛
      // اگر برگه خالی شد، آن را «ابطال» کن تا در سابقهٔ خروج نماند.
      const slipItems = await prisma.exitSlipItem.findMany({
        where: {
          productionItemId: item.id,
          exitSlip: { status: { not: "ابطال" } },
        },
        select: { id: true, exitSlipId: true },
      })
      for (const si of slipItems) {
        await prisma.exitSlipItem.delete({ where: { id: si.id } })
        const remaining = await prisma.exitSlipItem.count({
          where: { exitSlipId: si.exitSlipId },
        })
        if (remaining === 0) {
          await prisma.exitSlip.update({
            where: { id: si.exitSlipId },
            data: { status: "ابطال" },
          })
        }
      }

      returned++
    }

    if (returned === 0 && failed.length > 0) {
      return NextResponse.json({ error: failed.join("؛ ") }, { status: 400 })
    }

    return NextResponse.json({
      success: true,
      returned,
      skipped,
      failed,
      message:
        `${returned} قلم از بارگیری به انبار آماده تحویل برگشت` +
        (skipped > 0 ? ` | ${skipped} قلم در وضعیت قابل برگشت نبود` : "") +
        (failed.length > 0 ? ` | ${failed.length} قلم برگشت نخورد` : ""),
    })
  } catch (e: any) {
    console.error(e)
    return NextResponse.json(
      { error: "خطا در برگشت از بارگیری", details: String(e?.message) },
      { status: 500 }
    )
  }
}
