import { NextRequest, NextResponse } from "next/server"
import { getSession } from "@/lib/auth"
import { prisma } from "@/lib/prisma"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/

/** برچسب کارتابل‌های غیرتولیدی بر اساس نقش کاربر */
const ROLE_CARTABLES: Record<string, string> = {
  sales: "فروش",
  designer: "طراحی",
  finance: "مالی",
  admin: "مدیریت",
  installer: "نصب",
}

/** یکسان‌سازی نام ایستگاه (فاصله، نیم‌فاصله و رقم فارسی/عربی) */
function canon(value: unknown) {
  return String(value || "")
    .replace(/[\u064A\u0649]/g, "ی")
    .replace(/\u0643/g, "ک")
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[\s\u200c\u200e\u200f]+/g, "")
    .trim()
}

async function currentUser() {
  const session = await getSession()
  if (!session) return null
  return prisma.user.findFirst({
    where: { OR: [{ id: session.id }, { username: session.username }] },
  })
}

async function buildCartables() {
  const [stations, users] = await Promise.all([
    prisma.productionStation.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    }),
    prisma.user.findMany({ where: { isActive: true }, select: { role: true } }),
  ])

  const roles = new Set(users.map((u) => u.role))
  const cartables: { key: string; label: string; group: string }[] = []

  for (const station of stations) {
    cartables.push({
      key: `station:${station.name}`,
      label: station.name,
      group: "کارتابل‌های تولید",
    })
  }
  for (const [role, label] of Object.entries(ROLE_CARTABLES)) {
    if (role === "admin" || roles.has(role)) {
      cartables.push({
        key: `role:${role}`,
        label,
        group: "کارتابل‌های بخش‌ها",
      })
    }
  }

  return { stations, cartables }
}

/** کلیدهای کارتابل‌هایی که کاربر جاری عضو آن‌هاست */
function userCartableKeys(
  user: { role: string; stationName: string | null },
  stations: { name: string }[]
) {
  const keys = new Set<string>()
  if (user.stationName) {
    const target = canon(user.stationName)
    const matched = stations.find((s) => canon(s.name) === target)
    keys.add(`station:${matched ? matched.name : user.stationName}`)
  }
  if (ROLE_CARTABLES[user.role]) keys.add(`role:${user.role}`)
  return keys
}

const includeUpdates = {
  updates: { orderBy: { createdAt: "asc" as const } },
}

export async function GET() {
  const user = await currentUser()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const isAdmin = user.role === "admin"
  const { stations, cartables } = await buildCartables()
  const keys = userCartableKeys(user, stations)

  const tasks = keys.size
    ? await prisma.cartableTask.findMany({
        where: { cartableKey: { in: Array.from(keys) } },
        include: includeUpdates,
        orderBy: [{ done: "asc" }, { dueDay: "asc" }, { createdAt: "desc" }],
      })
    : []

  const manageTasks = isAdmin
    ? await prisma.cartableTask.findMany({
        include: includeUpdates,
        orderBy: [{ done: "asc" }, { dueDay: "asc" }, { createdAt: "desc" }],
      })
    : []

  return NextResponse.json({
    tasks,
    manageTasks,
    cartables,
    isAdmin,
    currentCartables: Array.from(keys),
  })
}

export async function POST(req: NextRequest) {
  const user = await currentUser()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  if (user.role !== "admin") {
    return NextResponse.json(
      { error: "فقط مدیریت می‌تواند کار محول کند" },
      { status: 403 }
    )
  }

  const body = (await req.json().catch(() => ({}))) as {
    title?: string
    cartableKey?: string
    dueDay?: string
  }
  const title = String(body.title || "").trim()
  if (title.length < 2 || title.length > 120) {
    return NextResponse.json(
      { error: "عنوان باید بین ۲ تا ۱۲۰ نویسه باشد" },
      { status: 400 }
    )
  }
  const cartableKey = String(body.cartableKey || "").trim()
  const dueDay = String(body.dueDay || "").trim()
  if (!DAY_RE.test(dueDay)) {
    return NextResponse.json({ error: "تاریخ ددلاین معتبر نیست" }, { status: 400 })
  }

  const { cartables } = await buildCartables()
  const cartable = cartables.find((c) => c.key === cartableKey)
  if (!cartable) {
    return NextResponse.json({ error: "کارتابل مقصد معتبر نیست" }, { status: 400 })
  }

  const task = await prisma.cartableTask.create({
    data: {
      title,
      cartableKey: cartable.key,
      cartableLabel: cartable.label,
      dueDay,
      createdByName: user.displayName || user.username,
    },
    include: includeUpdates,
  })
  return NextResponse.json(task, { status: 201 })
}

export async function PATCH(req: NextRequest) {
  const user = await currentUser()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const body = (await req.json().catch(() => ({}))) as {
    id?: string
    done?: boolean
    updateText?: string
  }
  const id = String(body.id || "").trim()
  if (!id) return NextResponse.json({ error: "شناسه لازم است" }, { status: 400 })

  const task = await prisma.cartableTask.findUnique({ where: { id } })
  if (!task) return NextResponse.json({ error: "کار پیدا نشد" }, { status: 404 })

  const isAdmin = user.role === "admin"
  const { stations } = await buildCartables()
  const keys = userCartableKeys(user, stations)
  if (!isAdmin && !keys.has(task.cartableKey)) {
    return NextResponse.json(
      { error: "این کار به کارتابل شما محول نشده است" },
      { status: 403 }
    )
  }

  const updateText = String(body.updateText || "").trim()
  if (typeof body.done !== "boolean" && !updateText) {
    return NextResponse.json({ error: "تغییری ارسال نشد" }, { status: 400 })
  }
  if (updateText && (updateText.length < 1 || updateText.length > 500)) {
    return NextResponse.json(
      { error: "توضیح باید بین ۱ تا ۵۰۰ نویسه باشد" },
      { status: 400 }
    )
  }

  if (typeof body.done === "boolean") {
    await prisma.cartableTask.update({
      where: { id },
      data: { done: body.done },
    })
  }
  if (updateText) {
    await prisma.cartableTaskUpdate.create({
      data: {
        taskId: id,
        authorName: user.displayName || user.username,
        text: updateText,
      },
    })
  }
  return NextResponse.json({ success: true })
}

export async function DELETE(req: NextRequest) {
  const user = await currentUser()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  if (user.role !== "admin") {
    return NextResponse.json(
      { error: "فقط مدیریت می‌تواند کار را حذف کند" },
      { status: 403 }
    )
  }

  const id = req.nextUrl.searchParams.get("id") || ""
  if (!id) return NextResponse.json({ error: "شناسه لازم است" }, { status: 400 })

  const res = await prisma.cartableTask.deleteMany({ where: { id } })
  if (res.count === 0) return NextResponse.json({ error: "کار پیدا نشد" }, { status: 404 })
  return NextResponse.json({ success: true })
}
