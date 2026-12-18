import { NextRequest, NextResponse } from "next/server"
import { getSession } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { readAccess, writeAccess } from "@/lib/access"
import { ALL_PAGES } from "@/lib/pages"
import bcrypt from "bcryptjs"
import { readPasswords } from "@/lib/passwordVault"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

async function requireAdmin() {
  const session = await getSession()
  if (!session) return null
  if (session.role !== "admin") return null
  return session
}

export async function GET() {
  const session = await requireAdmin()
  if (!session) {
    return NextResponse.json({ error: "فقط مدیر دسترسی دارد" }, { status: 403 })
  }
  const rawUsers = await prisma.user.findMany({
    orderBy: { username: "asc" },
    select: { id: true, username: true, displayName: true, role: true, isActive: true, passwordHash: true },
  })
  const vault = await readPasswords()
  const users = await Promise.all(
    rawUsers.map(async (u) => {
      const isDefault = await bcrypt.compare("123456", u.passwordHash)
      const plain = vault[u.username]
      return {
        ...u,
        passwordDisplay: plain || (isDefault ? "123456" : ""),
      }
    })
  )
  const access = await readAccess()
  return NextResponse.json({ users, access })
}

export async function POST(req: NextRequest) {
  const session = await requireAdmin()
  if (!session) {
    return NextResponse.json({ error: "فقط مدیر دسترسی دارد" }, { status: 403 })
  }
  const body = await req.json().catch(() => ({}))
  const username = String(body.username || "").trim()
  const deniedIn = Array.isArray(body.denied) ? body.denied : []
  if (!username) {
    return NextResponse.json({ error: "نام کاربری لازم است" }, { status: 400 })
  }
  if (username === session.username) {
    return NextResponse.json(
      { error: "دسترسی حساب مدیریت قابل بستن نیست" },
      { status: 400 }
    )
  }
  const valid = new Set(ALL_PAGES.map((p) => p.path))
  const denied: string[] = Array.from(
    new Set<string>(
      deniedIn
        .map((p: unknown) => String(p))
        .filter((p: string) => valid.has(p))
    )
  )
  const map = await readAccess()
  if (denied.length) map[username] = denied
  else delete map[username]
  await writeAccess(map)
  return NextResponse.json({ success: true, username, denied })
}
