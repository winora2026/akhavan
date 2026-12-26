import { NextRequest, NextResponse } from "next/server"
import { sepidarGet, extractList } from "@/lib/sepidar/client"

export async function GET(req: NextRequest) {
  const code = req.nextUrl.searchParams.get("code") || ""
  const data = await sepidarGet("/api/sepidar/v1/Inventory/GetAllItems", { Code: code, Page: 1, ItemCount: 50 })
  const list = extractList(data)
  const hits = list.filter((it: any) => String(it?.Code ?? it?.code) === code)
  return NextResponse.json({ code, count: hits.length, hits })
}
