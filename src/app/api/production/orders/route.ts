import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { createProductionOrderFromSales } from "@/lib/createProductionOrder"

/** فاکتوری که به پیش‌فاکتور برگشته (یا لغو شده) از روند کاری حذف می‌شود */
const ACTIVE_ORDER_STATUS = "فاکتور"

const ITEM_CLOSED = new Set(["تکمیل‌شده", "ضایعات"])

export async function GET() {
  try {
    const productionOrders = await prisma.productionOrder.findMany({
      where: { order: { status: ACTIVE_ORDER_STATUS } },
      include: {
        order: { include: { customer: true } },
        items: true,
      },
      orderBy: { createdAt: "desc" },
    })

    // وضعیت ذخیره‌شده‌ی سفارش تولید ممکن است وقتی همه اقلام تمام شده‌اند هنوز «در حال تولید» بماند
    const result = productionOrders.map((po) => ({
      ...po,
      status:
        (po.status === "در انتظار" || po.status === "در حال تولید") &&
        po.items.length > 0 &&
        po.items.every((i) => ITEM_CLOSED.has(i.status))
          ? "تکمیل‌شده"
          : po.status,
    }))

    return NextResponse.json(result)
  } catch (error) {
    console.error(error)
    return NextResponse.json(
      { error: "خطا در دریافت لیست تولید" },
      { status: 500 }
    )
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json()
    const { orderId } = body
    if (!orderId) {
      return NextResponse.json(
        { error: "شناسه سفارش الزامی است" },
        { status: 400 }
      )
    }

    const result = await createProductionOrderFromSales(orderId)
    if (!result.ok) {
      return NextResponse.json(
        { error: result.error },
        { status: result.status }
      )
    }
    return NextResponse.json(result.data)
  } catch (error) {
    console.error(error)
    return NextResponse.json(
      { error: "خطا در ایجاد سفارش تولید" },
      { status: 500 }
    )
  }
}