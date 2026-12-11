import { NextRequest, NextResponse } from "next/server"
import { getSession } from "@/lib/auth"
import { prisma } from "@/lib/prisma"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/

// تاریخ امروز/فردا در تهران
function tehranDay(offset = 0) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tehran",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(Date.now() + offset * 86400000))
}

async function currentUser() {
  const session = await getSession()
  if (!session) return null
  return prisma.user.findFirst({
    where: { OR: [{ id: session.id }, { username: session.username }] },
  })
}

export async function GET() {
  const user = await currentUser()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  if (!user.tasksSeeded) {
    await prisma.dashTask.createMany({
      data: [
        { userId: user.id, title: "ارسال پیش فاکتور به اردکان", dueDay: tehranDay(0) },
        { userId: user.id, title: "تأیید برنامه تولید", dueDay: tehranDay(1) },
        { userId: user.id, title: "پیگیری با مشتری", dueDay: tehranDay(1) },
      ],
    })
    await prisma.user.update({ where: { id: user.id }, data: { tasksSeeded: true } })
  }

  const tasks = await prisma.dashTask.findMany({
    where: { userId: user.id },
    orderBy: [{ done: "asc" }, { dueDay: "asc" }, { createdAt: "asc" }],
  })
  return NextResponse.json(tasks)
}

export async function POST(req: NextRequest) {
  const user = await currentUser()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const body = (await req.json().catch(() => ({}))) as {
    title?: string
    dueDay?: string
    reminderTime?: string | null
  }
  const title = String(body.title || "").trim()
  if (title.length < 2 || title.length > 80) {
    return NextResponse.json({ error: "عنوان باید بین ۲ تا ۸۰ نویسه باشد" }, { status: 400 })
  }
  const dueDay = DAY_RE.test(String(body.dueDay || "")) ? String(body.dueDay) : tehranDay(0)
  const reminderTime =
    body.reminderTime && TIME_RE.test(String(body.reminderTime))
      ? String(body.reminderTime)
      : null

  const task = await prisma.dashTask.create({
    data: { userId: user.id, title, dueDay, reminderTime },
  })
  return NextResponse.json(task, { status: 201 })
}

export async function PATCH(req: NextRequest) {
  const user = await currentUser()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const body = (await req.json().catch(() => ({}))) as {
    id?: string
    done?: boolean
    title?: string
    dueDay?: string
    reminderTime?: string | null
  }
  if (!body.id) return NextResponse.json({ error: "شناسه لازم است" }, { status: 400 })

  const data: {
    done?: boolean
    title?: string
    dueDay?: string
    reminderTime?: string | null
  } = {}
  if (typeof body.done === "boolean") data.done = body.done
  if (typeof body.title === "string") {
    const title = body.title.trim()
    if (title.length < 2 || title.length > 80) {
      return NextResponse.json({ error: "عنوان معتبر نیست" }, { status: 400 })
    }
    data.title = title
  }
  if (body.dueDay && DAY_RE.test(String(body.dueDay))) data.dueDay = String(body.dueDay)
  if (body.reminderTime === null) data.reminderTime = null
  else if (body.reminderTime && TIME_RE.test(String(body.reminderTime))) {
    data.reminderTime = String(body.reminderTime)
  }
  if (Object.keys(data).length === 0) {
    return NextResponse.json({ error: "تغییری ارسال نشد" }, { status: 400 })
  }

  const res = await prisma.dashTask.updateMany({
    where: { id: body.id, userId: user.id },
    data,
  })
  if (res.count === 0) return NextResponse.json({ error: "کار پیدا نشد" }, { status: 404 })
  return NextResponse.json({ success: true })
}

export async function DELETE(req: NextRequest) {
  const user = await currentUser()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const id = req.nextUrl.searchParams.get("id") || ""
  if (!id) return NextResponse.json({ error: "شناسه لازم است" }, { status: 400 })

  const res = await prisma.dashTask.deleteMany({ where: { id, userId: user.id } })
  if (res.count === 0) return NextResponse.json({ error: "کار پیدا نشد" }, { status: 404 })
  return NextResponse.json({ success: true })
}
