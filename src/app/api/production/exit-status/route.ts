import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"

// همیشه از دیتابیس تازه بخواند (نباید کش شود)
export const dynamic = "force-dynamic"

/**
 * قطعاتی که در یک برگه‌ی خروج فعال (غیر ابطال) ثبت شده‌اند.
 * همان تعریفی که صدور برگه‌ی خروج و صفحه‌ی جزئیات سفارش برای «خروج خورده» استفاده می‌کنند.
 * قطعه‌ای که بعد از خروج خدمت جدید گرفته و دوباره به بارگیری برگشته (ردیف بارگیری‌اش
 * در حال انجام است) دیگر «خروج خورده» حساب نمی‌شود تا بتوان دوباره برگه صادر کرد.
 */
export async function GET() {
  try {
    const rows = await prisma.exitSlipItem.findMany({
      where: { exitSlip: { status: { not: "ابطال" } } },
      select: { productionItemId: true, barcode: true },
    })

    const ids = Array.from(
      new Set(rows.map((r) => r.productionItemId).filter(Boolean))
    ) as string[]

    // ردیف بارگیریِ هر قطعه را برای تشخیص «برگشت‌خورده» می‌خوانیم
    const items = ids.length
      ? await prisma.productionItem.findMany({
          where: { id: { in: ids } },
          select: {
            id: true,
            stations: { select: { status: true, station: { select: { name: true } } } },
          },
        })
      : []
    const reworked = new Set<string>()
    for (const it of items) {
      const loadRow = it.stations.find((s) =>
        (s.station?.name || "").includes("بارگیری")
      )
      const readyRow = it.stations.find((s) => {
        const n = (s.station?.name || "").replace(/[\u200c\u200f\u200e]/g, "")
        return n.includes("آماده تحویل") || n.includes("انبار محصول دو")
      })
      const readyOpen = !!readyRow && readyRow.status !== "تکمیل شده"
      if ((loadRow && loadRow.status === "در حال انجام") || readyOpen)
        reworked.add(it.id)
    }

    const exitedItemIds = ids.filter((id) => !reworked.has(id))
    const exitedBarcodes = Array.from(
      new Set(
        rows
          .filter((r) => !reworked.has(r.productionItemId as string))
          .map((r) => r.barcode)
          .filter((b): b is string => !!b)
      )
    )

    return NextResponse.json({ exitedItemIds, exitedBarcodes })
  } catch (e: any) {
    console.error(e)
    return NextResponse.json(
      { error: "خطا در دریافت وضعیت خروج", details: String(e?.message) },
      { status: 500 }
    )
  }
}