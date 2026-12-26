import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { getSession } from "@/lib/auth"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession()
    if (!session) {
      return NextResponse.json({ error: "وارد شوید" }, { status: 401 })
    }
    const { id } = await params
    const items = await prisma.employeeAttachment.findMany({
      where: { employeeId: id },
      orderBy: { createdAt: "desc" },
    })
    return NextResponse.json({ items })
  } catch (e: any) {
    console.error(e)
    return NextResponse.json(
      { error: e?.message || "خطا در دریافت فایل‌ها" },
      { status: 500 }
    )
  }
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession()
    if (!session || !["admin", "finance"].includes(session.role)) {
      return NextResponse.json({ error: "دسترسی ندارید" }, { status: 403 })
    }
    const { id } = await params
    const emp = await prisma.employee.findUnique({
      where: { id },
      select: { id: true },
    })
    if (!emp) {
      return NextResponse.json({ error: "پرسنل یافت نشد" }, { status: 404 })
    }
    const b = (await req.json().catch(() => ({}))) as {
      url?: string
      name?: string
      mimeType?: string
      size?: number
    }
    const url = String(b.url || "").trim()
    const name = String(b.name || "").trim() || "فایل"
    if (!url) {
      return NextResponse.json({ error: "لینک فایل لازم است" }, { status: 400 })
    }
    const sizeNum = Number(b.size)
    const item = await prisma.employeeAttachment.create({
      data: {
        employeeId: id,
        name,
        url,
        mimeType: b.mimeType ? String(b.mimeType) : null,
        size: Number.isFinite(sizeNum) && sizeNum > 0 ? Math.trunc(sizeNum) : null,
      },
    })
    return NextResponse.json({ item }, { status: 201 })
  } catch (e: any) {
    console.error(e)
    return NextResponse.json(
      { error: e?.message || "خطا در ثبت فایل" },
      { status: 500 }
    )
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession()
    if (!session || !["admin", "finance"].includes(session.role)) {
      return NextResponse.json({ error: "دسترسی ندارید" }, { status: 403 })
    }
    const { id } = await params
    const attachmentId = req.nextUrl.searchParams.get("attachmentId") || ""
    if (!attachmentId) {
      return NextResponse.json({ error: "شناسه فایل لازم است" }, { status: 400 })
    }
    const res = await prisma.employeeAttachment.deleteMany({
      where: { id: attachmentId, employeeId: id },
    })
    if (res.count === 0) {
      return NextResponse.json({ error: "فایل یافت نشد" }, { status: 404 })
    }
    return NextResponse.json({ success: true })
  } catch (e: any) {
    console.error(e)
    return NextResponse.json(
      { error: e?.message || "خطا در حذف فایل" },
      { status: 500 }
    )
  }
}
