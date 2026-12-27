import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"

export const dynamic = "force-dynamic"

export async function GET() {
  try {
    const drivers = await prisma.driver.findMany({
      orderBy: { name: "asc" },
    })
    return NextResponse.json(drivers)
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || "خطا" }, { status: 500 })
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json()
    const name = String(body?.name || "").trim()
    if (!name) {
      return NextResponse.json({ error: "نام راننده الزامی است" }, { status: 400 })
    }
    const data = {
      name,
      nationalId: body?.nationalId ? String(body.nationalId).trim() : null,
      phone: body?.phone ? String(body.phone).trim() : null,
      vehicleName: body?.vehicleName ? String(body.vehicleName).trim() : null,
      plateNumber: body?.plateNumber ? String(body.plateNumber).trim() : null,
    }
    const driver = await prisma.driver.upsert({
      where: { name },
      update: {
        nationalId: data.nationalId,
        phone: data.phone,
        vehicleName: data.vehicleName,
        plateNumber: data.plateNumber,
      },
      create: data,
    })
    return NextResponse.json({ success: true, driver })
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || "خطا" }, { status: 500 })
  }
}