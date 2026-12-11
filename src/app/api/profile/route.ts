import { NextRequest, NextResponse } from "next/server"
import { getSession } from "@/lib/auth"
import { prisma } from "@/lib/prisma"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

type PatchBody = {
  displayName?: string
  avatarUrl?: string | null
}

export async function PATCH(req: NextRequest) {
  const session = await getSession()
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const user = await prisma.user.findFirst({
    where: { OR: [{ id: session.id }, { username: session.username }] },
  })
  if (!user) {
    return NextResponse.json({ error: "کاربر پیدا نشد" }, { status: 404 })
  }

  const body = (await req.json().catch(() => ({}))) as PatchBody
  const data: { displayName?: string; avatarUrl?: string | null } = {}

  if (typeof body.displayName === "string") {
    const name = body.displayName.trim()
    if (name.length < 2 || name.length > 60) {
      return NextResponse.json(
        { error: "نام باید بین ۲ تا ۶۰ نویسه باشد" },
        { status: 400 }
      )
    }
    data.displayName = name
  }

  if (body.avatarUrl === null || typeof body.avatarUrl === "string") {
    const url = body.avatarUrl ?? null
    if (url && url.length > 500) {
      return NextResponse.json({ error: "آدرس عکس نامعتبر است" }, { status: 400 })
    }
    data.avatarUrl = url
  }

  if (Object.keys(data).length === 0) {
    return NextResponse.json({ error: "تغییری ارسال نشد" }, { status: 400 })
  }

  const updated = await prisma.user.update({
    where: { id: user.id },
    data,
  })

  return NextResponse.json({
    success: true,
    user: {
      id: updated.id,
      username: updated.username,
      displayName: updated.displayName,
      role: updated.role,
      avatarUrl: updated.avatarUrl,
    },
  })
}
