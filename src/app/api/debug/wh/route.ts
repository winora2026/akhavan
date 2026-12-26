import { NextRequest, NextResponse } from "next/server"
import { sepidarGet, extractList } from "@/lib/sepidar/client"

export async function GET(req: NextRequest) {
  const paths = [
    "/api/sepidar/v1/Inventory/GetAllStocks",
    "/api/sepidar/v1/Inventory/GetAllWarehouses",
    "/api/sepidar/v1/Stock/GetAll",
    "/api/sepidar/v1/Warehouse/GetAll",
  ]
  const out: any = {}
  for (const p of paths) {
    try { out[p] = await sepidarGet(p, { Page: 1, ItemCount: 50 }) } catch (e: any) { out[p] = { error: e.message } }
  }
  return NextResponse.json(out)
}
