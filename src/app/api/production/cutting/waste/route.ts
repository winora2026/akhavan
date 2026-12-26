import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { buildServicesText } from "@/lib/production/servicesText"
import { SCRAPPED_STATUS } from "@/lib/createProductionOrder"

// تاریخچه‌ی ضایعات + وضعیت برش مجدد
// all=1 → همه‌ی رکوردها (گزارش)؛ بدون آن فقط موارد قابل برش مجدد
export async function GET(req: Request) {
  try {
    const showAll = new URL(req.url).searchParams.get("all") === "1"
    const cutStation = await prisma.productionStation.findFirst({
      where: { name: "برش" },
    })
    const stations = await prisma.productionStation.findMany()
    const stationName = new Map(stations.map((s) => [s.id, s.name]))

    // موارد برش‌مجددشده و مواردی که قطعه‌شان قبلاً ضایعات/خارج از تولید شده،
    // از لیست انتظار برش مجدد پاک می‌شوند؛ در تب «گزارش ضایعات» (all=1) می‌مانند.
    const wastes = await prisma.waste.findMany({
      where: showAll
        ? {}
        : {
            isReworked: false,
            productionItem: { status: { not: SCRAPPED_STATUS } },
          },
      orderBy: { createdAt: "desc" },
      take: 1000,
      include: {
        productionItem: {
          include: {
            stations: true,
            productionOrder: {
              include: {
                order: { include: { customer: true, items: true } },
              },
            },
          },
        },
      },
    })

    const recutIds = wastes
      .map((w) => (w as any).recutItemId)
      .filter(Boolean) as string[]
    const recutItems = recutIds.length
      ? await prisma.productionItem.findMany({
          where: { id: { in: recutIds } },
          select: {
            id: true,
            barcode: true,
            status: true,
            labelPrintCount: true,
            stations: { select: { status: true } },
          },
        })
      : []
    const recutMap = new Map(recutItems.map((r) => [r.id, r]))

    const items = wastes.map((w) => {
      const item = w.productionItem
      const order = item.productionOrder
      const salesOrder = order.order
      const salesItem =
        salesOrder?.items?.find((si) => si.id === item.orderItemId) || null

      const inCuttingQueue = item.stations.some(
        (s) =>
          s.stationId === cutStation?.id &&
          ["در انتظار", "در حال انجام"].includes(s.status)
      )

      // برگشت ضایعات تا وقتی ممکن است که برش مجدد شروع نشده باشد
      const recutId = (w as any).recutItemId as string | null
      const recutItem = recutId ? recutMap.get(recutId) : null
      const recutStarted =
        w.isReworked &&
        (!recutItem ||
          recutItem.status !== "در انتظار" ||
          (recutItem.labelPrintCount || 0) > 0 ||
          recutItem.stations.some((s) => s.status !== "در انتظار"))

      return {
        wasteId: w.id,
        createdAt: w.createdAt.toISOString(),
        quantity: w.quantity,
        reason: w.reason,
        notes: w.notes,
        stationName: w.stationId ? stationName.get(w.stationId) || null : null,
        isReworked: w.isReworked,
        recutBarcode: recutItem ? recutItem.barcode : null,
        canReturn: !recutStarted,
        returnNote: recutStarted
          ? "برش مجدد شروع شده؛ برگشت ممکن نیست"
          : null,
        inCuttingQueue,
        itemStatus: item.status,
        productionItemId: item.id,
        productName: item.productName,
        barcode: item.barcode,
        length: item.length,
        width: item.width,
        orderNumber: salesOrder?.orderNumber,
        customerName: salesOrder?.customer?.name,
        servicesText: buildServicesText(
          (salesItem as any)?.servicesData ?? null
        ),
      }
    })

    const productNames = Array.from(
      new Set(items.map((i) => i.productName))
    ).sort()

    return NextResponse.json({ items, productNames })
  } catch (error: any) {
    console.error(error)
    return NextResponse.json(
      {
        error: "خطا در دریافت تاریخچه ضایعات",
        details: String(error?.message || error),
      },
      { status: 500 }
    )
  }
}

/**
 * ثبت ضایعات با بارکد — حتی اگر قطعه از صف برش خارج شده باشد
 * body: { barcode, quantity?, reason, department, responsiblePerson, operatorName? }
 */
export async function POST(req: Request) {
  try {
    const body = await req.json()
    const {
      barcode,
      quantity,
      reason,
      department,
      responsiblePerson,
      operatorName,
      stationName,
    } = body

    // ثبت ضایعات از روی لیست قطعات یک سفارش (بدون بارکد، حتی برای قطعه‌ی خروج‌خورده)
    // body.items = [{ productionItemId, quantity }]
    if (Array.isArray(body.items) && body.items.length > 0) {
      if (!reason || !String(reason).trim()) {
        return NextResponse.json({ error: "علت ضایعات الزامی است" }, { status: 400 })
      }
      if (!department || !["تولید", "اداری"].includes(department)) {
        return NextResponse.json(
          { error: "بخش مسبب باید تولید یا اداری باشد" },
          { status: 400 }
        )
      }
      if (!responsiblePerson || !String(responsiblePerson).trim()) {
        return NextResponse.json({ error: "شخص مسبب الزامی است" }, { status: 400 })
      }
      const note = `بخش: ${department} | شخص: ${String(responsiblePerson).trim()}`
      const wasteIds: string[] = []
      for (const row of body.items as { productionItemId: string; quantity?: number }[]) {
        const it = await prisma.productionItem.findUnique({
          where: { id: String(row.productionItemId) },
        })
        if (!it) continue
        const qn = Number(row.quantity)
        const q =
          Number.isFinite(qn) && qn > 0
            ? Math.min(Math.floor(qn), it.quantity || 1)
            : it.quantity || 1
        const waste = await prisma.waste.create({
          data: {
            productionItemId: it.id,
            quantity: q,
            reason: String(reason).trim(),
            notes: note,
            operatorId: operatorName ? String(operatorName) : null,
          },
        })
        wasteIds.push(waste.id)
        await prisma.productionHistory.create({
          data: {
            productionOrderId: it.productionOrderId,
            productionItemId: it.id,
            action: "ثبت ضایعات",
            description: `بارکد ${it.barcode || "—"} | تعداد: ${q} | علت: ${String(reason).trim()} | ${note} | (ثبت از روی سفارش)`,
            quantity: q,
            operatorName: operatorName ? String(operatorName) : null,
          },
        })
      }
      if (wasteIds.length === 0) {
        return NextResponse.json({ error: "قطعه‌ای یافت نشد" }, { status: 404 })
      }
      return NextResponse.json({
        success: true,
        message: `ضایعات ${wasteIds.length} قطعه ثبت شد`,
        wasteIds,
      })
    }

    const raw = String(barcode || "").trim()
    if (!raw) {
      return NextResponse.json({ error: "بارکد الزامی است" }, { status: 400 })
    }
    if (!reason || !String(reason).trim()) {
      return NextResponse.json({ error: "علت ضایعات الزامی است" }, { status: 400 })
    }
    if (!department || !["تولید", "اداری"].includes(department)) {
      return NextResponse.json(
        { error: "بخش مسبب باید تولید یا اداری باشد" },
        { status: 400 }
      )
    }
    if (!responsiblePerson || !String(responsiblePerson).trim()) {
      return NextResponse.json({ error: "شخص مسبب الزامی است" }, { status: 400 })
    }

    const baseBarcode = raw.includes("-") ? raw.split("-")[0] : raw

    let item = await prisma.productionItem.findFirst({
      where: { barcode: raw },
      include: {
        stations: { include: { station: true } },
        productionOrder: {
          include: { order: { include: { customer: true } } },
        },
      },
    })
    if (!item) {
      item = await prisma.productionItem.findFirst({
        where: { barcode: baseBarcode },
        include: {
          stations: { include: { station: true } },
          productionOrder: {
            include: { order: { include: { customer: true } } },
          },
        },
      })
    }

    if (!item) {
      return NextResponse.json(
        { error: `بارکد «${raw}» یافت نشد` },
        { status: 404 }
      )
    }

    const cutStation = await prisma.productionStation.findFirst({
      where: { name: "برش" },
    })
    const inCuttingQueue = item.stations.some(
      (s) =>
        cutStation &&
        s.stationId === cutStation.id &&
        ["در انتظار", "در حال انجام"].includes(s.status)
    )

    // اگر هنوز در صف برش است، بهتر است از «اجازه چاپ مجدد» استفاده شود
    // ولی اجازه ثبت می‌دهیم؛ فقط هشدار می‌دهیم
    const qtyRaw = Number(quantity)
    const qty =
      Number.isFinite(qtyRaw) && qtyRaw > 0
        ? Math.min(Math.floor(qtyRaw), item.quantity || 1)
        : item.quantity || 1

    let stationId: string | null = null
    if (stationName) {
      const st = await prisma.productionStation.findFirst({
        where: { name: String(stationName).trim() },
      })
      stationId = st?.id || null
    }

    const wasteNote = `بخش: ${department} | شخص: ${String(responsiblePerson).trim()}`

    const waste = await prisma.waste.create({
      data: {
        productionItemId: item.id,
        stationId,
        quantity: qty,
        reason: String(reason).trim(),
        notes: wasteNote,
        operatorId: operatorName ? String(operatorName) : null,
      },
    })

    await prisma.productionHistory.create({
      data: {
        productionOrderId: item.productionOrderId,
        productionItemId: item.id,
        stationId,
        action: "ثبت ضایعات",
        description: `بارکد ${item.barcode || raw} | تعداد: ${qty} | علت: ${String(reason).trim()} | ${wasteNote}${
          inCuttingQueue ? " | (هنوز در صف برش)" : ""
        }`,
        quantity: qty,
        operatorName: operatorName ? String(operatorName) : null,
      },
    })

    return NextResponse.json({
      success: true,
      message: inCuttingQueue
        ? "ضایعات ثبت شد. قطعه هنوز در صف برش است — برای برش مجدد ابتدا برش را رد کنید یا از چاپ مجدد استفاده کنید."
        : "ضایعات ثبت شد. از لیست زیر انتخاب کنید و برش مجدد بزنید.",
      wasteId: waste.id,
      wasteIds: [waste.id],
      inCuttingQueue,
      productName: item.productName,
      barcode: item.barcode,
      orderNumber: item.productionOrder.order?.orderNumber,
      customerName: item.productionOrder.order?.customer?.name,
      quantity: qty,
    })
  } catch (error: any) {
    console.error(error)
    return NextResponse.json(
      {
        error: "خطا در ثبت ضایعات",
        details: String(error?.message || error),
      },
      { status: 500 }
    )
  }
}