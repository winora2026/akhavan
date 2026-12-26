import { NextRequest, NextResponse } from "next/server"
import { getAll, extractList } from "@/lib/sepidar/client"

export async function GET(req: NextRequest) {
  const code = req.nextUrl.searchParams.get("code") || ""
  const list = await getAll("/api/sepidar/v1/Inventory/GetAllItems", {}, 100)
  const hits = list.filter((it: any) => String(it?.Code ?? it?.code) === code)
  return NextResponse.json({ code, total: list.length, count: hits.length, hits })
}
