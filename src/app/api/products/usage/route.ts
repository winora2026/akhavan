import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"

export async function GET() {
  try {
    const rows = await prisma.orderItem.groupBy({
      by: ["productName"],
      _count: { productName: true },
      orderBy: { _count: { productName: "desc" } },
    })
    const items = rows
      .map((r: any) => ({
        name: String(r.productName || "").trim(),
        count: Number(r._count?.productName || 0),
      }))
      .filter((r: any) => r.name)
    return NextResponse.json(items)
  } catch (error: any) {
    console.error("Error fetching product usage:", error)
    return NextResponse.json([], { status: 200 })
  }
}