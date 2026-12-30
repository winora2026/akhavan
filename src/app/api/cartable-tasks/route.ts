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

/** نام‌های پیش‌فرض اعضای کارتابل وقتی کاربر متناظر در سامانه ثبت نشده است */
const ROLE_FALLBACK_MEMBERS: Record<string, string[]> = {
  installer: ["آقای هادی زنگنه"],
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
    prisma.user.findMany({
      where: { isActive: true },
      select: { displayName: true, username: true, role: true },
      orderBy: { createdAt: "asc" },
    }),
  ])

  const roles = new Set(users.map((u) => u.role))
  const cartables: { key: string; label: string; group: string; members: string[] }[] = []

  for (const station of stations) {
    cartables.push({
      key: `station:${station.name}`,
      label: station.name,
      group: "کارتابل‌های تولید",
      members: [],
    })
  }
  for (const [role, label] of Object.entries(ROLE_CARTABLES)) {
    if (role === "admin" || roles.has(role)) {
      const members = users
        .filter((u) => u.role === role)
        .map((u) => u.displayName || u.username)
      if (members.length === 0) {
        members.push(...(ROLE_FALLBACK_MEMBERS[role] || []))
      }
      cartables.push({
        key: `role:${role}`,
        label: members.length ? `${label} — ${members.join("، ")}` : label,
        group: "کارتابل‌های بخش‌ها",
        members,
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

  const labelMap = new Map(cartables.map((c) => [c.key, c.label]))
  const withFreshLabel = <T extends { cartableKey: string; cartableLabel: string }>(task: T): T => ({
    ...task,
    cartableLabel: labelMap.get(task.cartableKey) || task.cartableLabel,
  })

  // کارهای کارتابل‌های خود کاربر
  const ownTasks = keys.size
    ? await prisma.cartableTask.findMany({
        where: { cartableKey: { in: Array.from(keys) } },
        include: includeUpdates,
        orderBy: [{ done: "asc" }, { dueDay: "asc" }, { createdAt: "desc" }],
      })
    : []

  // کارهایی که خود کاربر (غیرمدیریت) به مدیریت محول کرده است، تا بتواند پیگیری کند
  const createdTasks =
    !isAdmin && (user.displayName || user.username)
      ? await prisma.cartableTask.findMany({
          where: { createdByName: user.displayName || user.username },
          include: includeUpdates,
          orderBy: [{ done: "asc" }, { dueDay: "asc" }, { createdAt: "desc" }],
        })
      : []

  const seenIds = new Set<string>()
  const tasks = [...ownTasks, ...createdTasks]
    .filter((t) => {
      if (seenIds.has(t.id)) return false
      seenIds.add(t.id)
      return true
    })
    .map(withFreshLabel)

  const manageTasks = isAdmin
    ? (
        await prisma.cartableTask.findMany({
          include: includeUpdates,
          orderBy: [{ done: "asc" }, { dueDay: "asc" }, { createdAt: "desc" }],
        })
      ).map(withFreshLabel)
    : []

  // علامت خوانده‌شدن: کارهایی که به کارتابل‌های خود کاربر محول شده‌اند
  const recipientIds = tasks
    .filter((t) => keys.has(t.cartableKey) && !t.seenAt)
    .map((t) => t.id)
  if (recipientIds.length) {
    const now = new Date()
    const seenBy = user.displayName || user.username
    await prisma.cartableTask.updateMany({
      where: { id: { in: recipientIds } },
      data: { seenAt: now, seenByName: seenBy },
    })
    const idSet = new Set(recipientIds)
    for (const t of tasks) {
      if (idSet.has(t.id)) {
        t.seenAt = now
        t.seenByName = seenBy
      }
    }
    for (const t of manageTasks) {
      if (idSet.has(t.id)) {
        t.seenAt = now
        t.seenByName = seenBy
      }
    }
  }

  return NextResponse.json({
    tasks,
    manageTasks,
    cartables,
    isAdmin,
    currentCartables: Array.from(keys),
    currentUserName: user.displayName || user.username,
  })
}

export async function POST(req: NextRequest) {
  const user = await currentUser()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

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

  // مدیریت به همه کارتابل‌ها و سایر کاربران فقط به کارتابل مدیریت می‌توانند کار محول کنند
  if (user.role !== "admin" && cartableKey !== "role:admin") {
    return NextResponse.json(
      { error: "شما فقط می‌توانید کار به مدیریت محول کنید" },
      { status: 403 }
    )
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
    editUpdateId?: string
    editText?: string
  }
  const id = String(body.id || "").trim()
  if (!id) return NextResponse.json({ error: "شناسه لازم است" }, { status: 400 })

  const task = await prisma.cartableTask.findUnique({ where: { id } })
  if (!task) return NextResponse.json({ error: "کار پیدا نشد" }, { status: 404 })

  const isAdmin = user.role === "admin"
  const { stations } = await buildCartables()
  const keys = userCartableKeys(user, stations)
  if (!isAdmin && !keys.has(task.cartableKey) && task.cartableKey !== "role:admin") {
    return NextResponse.json(
      { error: "این کار به کارتابل شما محول نشده است" },
      { status: 403 }
    )
  }

  const updateText = String(body.updateText || "").trim()
  const editUpdateId = String(body.editUpdateId || "").trim()
  const editText = String(body.editText || "").trim()

  if (editUpdateId) {
    if (!editText || editText.length > 500) {
      return NextResponse.json(
        { error: "متن ویرایش‌شده باید بین ۱ تا ۵۰۰ نویسه باشد" },
        { status: 400 }
      )
    }
    const existing = await prisma.cartableTaskUpdate.findUnique({
      where: { id: editUpdateId },
    })
    if (!existing || existing.taskId !== id) {
      return NextResponse.json({ error: "توضیح پیدا نشد" }, { status: 404 })
    }
    const myName = user.displayName || user.username
    if (!isAdmin && existing.authorName !== myName) {
      return NextResponse.json(
        { error: "فقط نویسنده یا مدیریت می‌تواند توضیح را ویرایش کند" },
        { status: 403 }
      )
    }
    await prisma.cartableTaskUpdate.update({
      where: { id: editUpdateId },
      data: { text: editText, editedAt: new Date() },
    })
    return NextResponse.json({ success: true })
  }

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
