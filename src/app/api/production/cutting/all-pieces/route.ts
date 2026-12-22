import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { buildServicesText } from "@/lib/production/servicesText"
import { SCRAPPED_STATUS } from "@/lib/createProductionOrder"

// جستجوی همه‌ی قطعات تولیدی (حتی وارد صف تولید / تکمیل‌شده / خروج‌خورده) برای چاپ مجدد لیبل
// q: شماره سفارش / نام مشتری / بارکد / نام کالا — خالی: ۳۰۰ قطعه‌ی آخر
const toFa = (s: string) => s.replace(/ي/g, "ی").replace(/ك/g, "ک")
const toAr = (s: string) => s.replace(/ی/g, "ي").replace(/ک/g, "ك")
const faDigits = (s: string) =>
  s
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
const enDigitsToFa = (s: string) =>
  s.replace(/[0-9]/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)])

// استخراج ضخامت‌ها از نام کالا: «10 میل»، «10میل»، «2.2 میل»، «لمینیت 6+6»
function extractThicknesses(name: string): number[] {
  const out: number[] = []
  for (const m of name.matchAll(/(\d+(?:\.\d+)?)\s*(?:ميل|میل|mm)/g)) {
    out.push(Number(m[1]))
  }
  for (const m of name.matchAll(/(\d+(?:\.\d+)?(?:\s*\+\s*\d+(?:\.\d+)?)+)/g)) {
    out.push(m[1].split("+").reduce((s, x) => s + Number(x), 0))
  }
  const lead = name.match(/^(\d+(?:\.\d+)?)(?![\d.])/)
  if (lead) out.push(Number(lead[1]))
  return out
}

function resolveSalesItem(order: any, item: any) {
  const list = order?.items
  if (!Array.isArray(list) || list.length === 0) return null
  if (item.orderItemId) {
    const byId = list.find((si: any) => si.id === item.orderItemId)
    if (byId) return byId
  }
  const name = (item.productName || "").trim()
  if (!name) return null
  const same = list.filter(
    (si: any) =>
      (si.productName || "").trim() === name &&
      Number(si.length) === Number(item.length) &&
      Number(si.width) === Number(item.width)
  )
  if (same.length === 1) return same[0]
  if (same.length > 1) {
    const sig = (si: any) => JSON.stringify([si.notes || "", si.servicesData || ""])
    if (same.every((si: any) => sig(si) === sig(same[0]))) return same[0]
  }
  return null
}

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url)
    const raw = faDigits((searchParams.get("q") || "").trim())
    const base = raw.includes("-") ? raw.split("-")[0] : raw
    // همه‌ی شکل‌ها: فارسی/عربی حروف و ارقام فارسی/انگلیسی (مثلاً «4» و «۴»)
    const variants = raw
      ? Array.from(
          new Set(
            [raw, base, toFa(raw), toAr(raw), enDigitsToFa(raw)].flatMap(
              (v) => [v, toFa(v), toAr(v)]
            )
          )
        )
      : []

    // عدد یک‌رقمی/دورقمی = ضخامت (مثلاً ۴ یا ۱۰)؛ جستجوی «contains» روی شماره سفارش
    // نتیجه‌های بی‌ربط زیادی می‌آورد، پس فقط نام کالا را می‌گردیم و ضخامت را دقیق فیلتر می‌کنیم.
    const thicknessQ = /^[0-9]{1,2}$/.test(raw) ? Number(raw) : null

    const where = raw
      ? thicknessQ != null
        ? {
            OR: [
              { barcode: { in: variants } },
              ...variants.map((v) => ({ productName: { contains: v } })),
            ],
          }
        : {
            OR: [
              { barcode: { in: variants } },
              ...variants.map((v) => ({ barcode: { contains: v } })),
              ...variants.map((v) => ({ productName: { contains: v } })),
              ...variants.map((v) => ({ notes: { contains: v } })),
              ...variants.map((v) => ({
                productionOrder: { order: { orderNumber: { contains: v } } },
              })),
              ...variants.map((v) => ({
                productionOrder: {
                  order: { customer: { name: { contains: v } } },
                },
              })),
            ],
          }
      : {}

    const found = await prisma.productionItem.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: thicknessQ != null ? 1000 : 300,
      include: {
        stations: {
          include: { station: true },
          orderBy: { sequence: "asc" },
        },
        productionOrder: {
          include: {
            order: {
              include: { customer: true, items: true },
            },
          },
        },
      },
    })

    const rows =
      thicknessQ != null
        ? found
            .filter(
              (r) =>
                extractThicknesses(r.productName || "").includes(thicknessQ) ||
                variants.includes(r.barcode || "")
            )
            .slice(0, 300)
        : found

    const ids = rows.map((r) => r.id)
    const exitRows = ids.length
      ? await prisma.exitSlipItem.findMany({
          where: { productionItemId: { in: ids } },
          include: { exitSlip: true },
        })
      : []
    const exitOf = new Map<string, any>()
    for (const e of exitRows) exitOf.set(e.productionItemId, e)

    const items = rows.map((i) => {
      const order = i.productionOrder
      const salesOrder = order?.order
      const salesItem = resolveSalesItem(salesOrder, i)
      const st = [...i.stations].sort((a, b) => a.sequence - b.sequence)
      const open = st.find(
        (s) =>
          s.status !== "تکمیل شده" && s.status !== "انجام در ایستگاه دیگر"
      )
      const ex = exitOf.get(i.id)

      return {
        productionItemId: i.id,
        productName: i.productName,
        barcode: i.barcode,
        length: i.length,
        width: i.width,
        quantity: i.quantity,
        meterage: i.meterage,
        recutNumber: (i as any).recutNumber || 0,
        notes: i.notes || (salesItem as any)?.notes || null,
        servicesText: buildServicesText(
          (salesItem as any)?.servicesData ?? null
        ),
        pieceNumber: (salesItem as any)?.pieceNumber ?? null,
        installationCode: (salesItem as any)?.installationCode ?? null,
        labelStatus: i.labelStatus || "چاپ‌نشده",
        labelPrintCount: i.labelPrintCount || 0,
        labelReprintAllowed: i.labelReprintAllowed || false,
        productionNumber: order?.productionNumber,
        priority: order?.priority,
        orderNumber: salesOrder?.orderNumber,
        customerName: salesOrder?.customer?.name,
        orderDate: salesOrder?.orderDate
          ? salesOrder.orderDate.toISOString()
          : null,
        deliveryDate: salesOrder?.deliveryDate
          ? salesOrder.deliveryDate.toISOString()
          : null,
        itemStatus: i.status,
        currentStation:
          i.status === SCRAPPED_STATUS
            ? "ضایعات (خارج از تولید)"
            : open
              ? open.station?.name || "—"
              : "تکمیل مسیر",
        exited: !!ex,
        exitNumber: ex?.exitSlip?.exitNumber ?? null,
      }
    })

    return NextResponse.json({ items })
  } catch (error: any) {
    console.error(error)
    return NextResponse.json(
      {
        error: "خطا در جستجوی قطعات",
        details: String(error?.message || error),
      },
      { status: 500 }
    )
  }
}
