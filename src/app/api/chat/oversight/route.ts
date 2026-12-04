import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { getSession } from "@/lib/auth"

// نمای مدیریتی گفتگوهای خصوصی: فقط برای نقش admin
// هر گفتگوی مستقیم به صورت «دو نفره» (طرف اول ↔ طرف دوم) برگردانده می‌شود
// تا در لیست عادی چت با گفتگوهای شخصی مدیر قاطی نشود.
export async function GET() {
  try {
    const session = await getSession()
    if (!session) {
      return NextResponse.json({ error: "وارد نشده‌اید" }, { status: 401 })
    }
    if (session.role !== "admin") {
      return NextResponse.json({ error: "دسترسی مجاز نیست" }, { status: 403 })
    }

    const conversations = await prisma.conversation.findMany({
      where: {
        type: "DIRECT",
        messages: { some: {} },
      },
      include: {
        members: {
          include: {
            user: {
              select: {
                id: true,
                displayName: true,
                role: true,
                stationName: true,
              },
            },
          },
        },
        messages: {
          orderBy: { createdAt: "desc" },
          take: 1,
          include: {
            sender: { select: { id: true, displayName: true } },
            order: { select: { id: true, orderNumber: true } },
          },
        },
        _count: { select: { messages: true } },
      },
      orderBy: { updatedAt: "desc" },
    })

    const pairs = conversations.map((c) => {
      const last = c.messages[0] || null
      const members = c.members
        .map((m) => m.user)
        .sort((a, b) => a.displayName.localeCompare(b.displayName, "fa"))
      return {
        id: c.id,
        updatedAt: c.updatedAt,
        messageCount: c._count.messages,
        members,
        // برای نمایش «دو به دو» در سمت کلاینت
        pairTitle: members.map((m) => m.displayName).join(" ↔ "),
        lastMessage: last
          ? {
              id: last.id,
              body: last.body,
              createdAt: last.createdAt,
              senderName: last.sender.displayName,
              orderNumber: last.order?.orderNumber || null,
            }
          : null,
      }
    })

    return NextResponse.json({ pairs })
  } catch (e: any) {
    console.error(e)
    return NextResponse.json(
      { error: e.message || "خطا در دریافت نمای مدیریتی گفتگوها" },
      { status: 500 }
    )
  }
}
