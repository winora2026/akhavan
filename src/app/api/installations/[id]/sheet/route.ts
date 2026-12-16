import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { buildServicesText } from "@/lib/production/servicesText"

// برگه‌ی خروج/اقلام سفارش برای نصاب — فقط ابعاد، تعداد و مشخصات؛ بدون قیمت
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const job = await prisma.installationJob.findUnique({ where: { id } })
    if (!job) return NextResponse.json({ error: "یافت نشد" }, { status: 404 })

    const order = await prisma.order.findUnique({
      where: { id: job.orderId },
      include: {
        customer: true,
        items: { orderBy: { sortOrder: "asc" } },
      },
    })
    if (!order) return NextResponse.json({ error: "سفارش یافت نشد" }, { status: 404 })

    const items = order.items.map((it) => ({
      id: it.id,
      productName: it.productName,
      length: it.length,
      width: it.width,
      quantity: it.quantity,
      meterage: it.meterage,
      installationCode: it.installationCode || null,
      servicesText: buildServicesText(it.servicesData || null) || null,
      notes: it.notes || null,
    }))

    return NextResponse.json({
      orderNumber: order.orderNumber,
      customerName: order.customer?.name || job.customerName,
      customerPhone: order.customer?.phone || job.customerPhone || null,
      invoiceDate: (order.invoicedAt || order.orderDate)?.toISOString() || null,
      items,
    })
  } catch (e: any) {
    console.error(e)
    return NextResponse.json(
      { error: e?.message || "خطا در دریافت برگه خروج" },
      { status: 500 }
    )
  }
}
