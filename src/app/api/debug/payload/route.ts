import { NextRequest, NextResponse } from "next/server"
import { buildCreateInvoicePayload } from "@/lib/sepidar/mapOrder"

export async function GET(req: NextRequest) {
  const orderId = req.nextUrl.searchParams.get("orderId") || ""
  const { payload } = await buildCreateInvoicePayload(orderId)
  return NextResponse.json({ payload })
}
