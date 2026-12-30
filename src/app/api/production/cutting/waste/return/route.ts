import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { SCRAPPED_STATUS } from "@/lib/createProductionOrder"

class ReturnError extends Error {}

// برگشت ضایعات: رکورد ضایعات حذف می‌شود و قطعه به تولید برمی‌گردد.
// اگر برای قطعه برش مجدد ثبت شده باشد — حتی اگر آن برش مجدد ایستگاه‌هایی را
// رد کرده باشد — برش مجدد لغو و مسیر ایستگاه‌ها روی قطعه‌ی اصلی از نو ساخته
// می‌شود (همه در انتظار) و قطعه به صف برش برمی‌گردد.
export async function POST(req: Request) {
  try {
    const body = await req.json()
    const wasteId = String(body?.wasteId || "").trim()
    const operatorName = body?.operatorName ? String(body.operatorName) : null

    if (!wasteId) {
      return NextResponse.json(
        { error: "شناسه ضایعات الزامی است" },
        { status: 400 }
      )
    }

    const cutStation = await prisma.productionStation.findFirst({
      where: { name: "برش" },
    })

    const result = await prisma.$transaction(
      async (tx) => {
        const waste = await tx.waste.findUnique({
          where: { id: wasteId },
          include: { productionItem: { include: { stations: true } } },
        })
        if (!waste) throw new ReturnError("رکورد ضایعات یافت نشد")

        const item = waste.productionItem
        const qty = waste.quantity > 0 ? waste.quantity : 1
        const recutItemId = (waste as any).recutItemId as string | null

        if (waste.isReworked && recutItemId) {
          const recut = await tx.productionItem.findUnique({
            where: { id: recutItemId },
            include: { stations: true },
          })
          if (!recut) throw new ReturnError("قطعه‌ی برش مجدد یافت نشد")

          const rqty = recut.quantity || qty

          if (item.status === SCRAPPED_STATUS) {
            // مسیر ایستگاه‌ها روی قطعه‌ی اصلی از نو ساخته می‌شود
            let path = [...recut.stations].sort(
              (a, b) => a.sequence - b.sequence
            )
            if (path.length === 0) {
              // اگر ایستگاه‌های برش مجدد پاک شده باشند (مثلاً خودش ضایعات شده)
              // مسیر را از قطعه‌ی هم‌خانواده‌ی همین سفارش می‌گیریم
              const sibling = await tx.productionItem.findFirst({
                where: {
                  productionOrderId: item.productionOrderId,
                  id: { not: item.id },
                  productName: item.productName,
                  stations: { some: {} },
                },
                include: { stations: true },
                orderBy: { createdAt: "desc" },
              })
              if (sibling) {
                const sorted = [...sibling.stations].sort(
                  (a, b) => a.sequence - b.sequence
                )
                const cutRow = sorted.find(
                  (s) => s.stationId === cutStation?.id
                )
                path = cutRow
                  ? sorted.filter((s) => s.sequence >= cutRow.sequence)
                  : sorted
              }
            }

            const existing = new Set(item.stations.map((s) => s.stationId))
            await tx.productionItemStation.deleteMany({
              where: { productionItemId: item.id },
            })
            if (path.length > 0) {
              for (const st of path) {
                await tx.productionItemStation.create({
                  data: {
                    productionItemId: item.id,
                    stationId: st.stationId,
                    sequence: st.sequence,
                    status: "در انتظار",
                    quantityIn: st.stationId === cutStation?.id ? rqty : null,
                  },
                })
              }
            } else if (cutStation && !existing.has(cutStation.id)) {
              await tx.productionItemStation.create({
                data: {
                  productionItemId: item.id,
                  stationId: cutStation.id,
                  sequence: 0,
                  status: "در انتظار",
                  quantityIn: rqty,
                },
              })
            }
            await tx.productionItem.update({
              where: { id: item.id },
              data: {
                status: "در انتظار",
                currentStationId:
                  cutStation?.id || recut.currentStationId || null,
              },
            })
          } else {
            // ضایعات جزئی: تعداد و متراژ به قطعه‌ی اصلی برمی‌گردد
            await tx.productionItem.update({
              where: { id: item.id },
              data: {
                quantity: (item.quantity || 0) + rqty,
                meterage:
                  item.meterage != null
                    ? item.meterage + (recut.meterage || 0)
                    : item.meterage,
              },
            })
            for (const st of item.stations) {
              if (
                ["در انتظار", "در حال انجام"].includes(st.status) &&
                st.quantityIn != null
              ) {
                await tx.productionItemStation.update({
                  where: { id: st.id },
                  data: { quantityIn: st.quantityIn + rqty },
                })
              }
            }
          }

          // برش مجدد (و هر ضایعات/برش مجدد وابسته به آن) لغو می‌شود.
          // رکورد ضایعاتِ در حال برگشت (waste) را نباید اینجا حذف کرد؛
          // آن در انتهای تراکنش حذف می‌شود. حذف زودهنگام آن باعث خطای
          // «رکورد برای حذف یافت نشد» در tx.waste.delete نهایی می‌شد.
          await tx.waste.deleteMany({
            where: {
              AND: [
                { id: { not: waste.id } },
                {
                  OR: [
                    { productionItemId: recut.id },
                    { recutItemId: recut.id } as any,
                  ],
                },
              ],
            },
          })
          await tx.productionHistory.deleteMany({
            where: { productionItemId: recut.id },
          })
          await tx.productionItemStation.deleteMany({
            where: { productionItemId: recut.id },
          })
          await tx.productionItem.delete({ where: { id: recut.id } })
        } else if (item.status === SCRAPPED_STATUS) {
          // قطعه‌ی ضایعات‌شده بدون برش مجدد: برگشت به صف برش
          if (cutStation) {
            const hasCut = item.stations.some(
              (s) => s.stationId === cutStation.id
            )
            if (!hasCut) {
              await tx.productionItemStation.create({
                data: {
                  productionItemId: item.id,
                  stationId: cutStation.id,
                  sequence: 0,
                  status: "در انتظار",
                  quantityIn: item.quantity || qty,
                },
              })
            }
          }
          await tx.productionItem.update({
            where: { id: item.id },
            data: {
              status: "در انتظار",
              currentStationId: cutStation?.id || null,
            },
          })
        }

        await tx.waste.delete({ where: { id: waste.id } })

        await tx.productionHistory.create({
          data: {
            productionOrderId: item.productionOrderId,
            productionItemId: item.id,
            stationId: waste.stationId || null,
            action: "برگشت ضایعات",
            description: `برگشت ضایعات | بارکد: ${item.barcode || "—"} | تعداد: ${qty} | علت قبلی: ${waste.reason || "—"}`,
            quantity: qty,
            operatorName,
          },
        })

        return { barcode: item.barcode, quantity: qty }
      },
      { timeout: 30000 }
    )

    return NextResponse.json({
      message: `ضایعات برگشت داده شد${
        result.barcode ? ` (بارکد ${result.barcode})` : ""
      }؛ قطعه به تولید برگشت`,
      ...result,
    })
  } catch (error: any) {
    if (error instanceof ReturnError) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }
    console.error(error)
    return NextResponse.json(
      {
        error: "خطا در برگشت ضایعات",
        details: String(error?.message || error),
      },
      { status: 500 }
    )
  }
}
