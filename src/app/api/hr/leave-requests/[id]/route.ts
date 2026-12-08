import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { getSession } from "@/lib/auth"
import {
  ensureLeaveBalance,
  persianYear,
  recalcLeaveBalances,
  resolveLeaveType,
} from "@/lib/hr/leave-balance"

/**
 * بعد از تأیید، مانده از روی همهٔ درخواست‌های تأییدشده بازمحاسبه می‌شود.
 * این کار از کسر دوباره یا جاماندن عدد جلوگیری می‌کند.
 */
async function deductBalance(existing: {
  employeeId: string
  type: string
  startDate: Date
}) {
  const year = persianYear(new Date(existing.startDate))
  if (resolveLeaveType(existing.type) === "استحقاقی") {
    await ensureLeaveBalance(existing.employeeId, year)
  }
  await recalcLeaveBalances(year)
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession()
    if (!session) {
      return NextResponse.json({ error: "وارد شوید" }, { status: 401 })
    }

    const { id } = await params
    const body = await req.json()
    const action = String(body.action || "").toUpperCase()

    const existing = await prisma.leaveRequest.findUnique({
      where: { id },
      include: { employee: true },
    })
    if (!existing) {
      return NextResponse.json({ error: "یافت نشد" }, { status: 404 })
    }

    // ——— لغو توسط خود درخواست‌دهنده ———
    if (action === "CANCEL") {
      if (existing.status !== "PENDING") {
        return NextResponse.json(
          { error: "فقط درخواست در انتظار قابل لغو است" },
          { status: 400 }
        )
      }
      // فقط صاحب درخواست یا مدیر
      const isManager = ["admin", "finance"].includes(session.role)
      const isOwner =
        existing.requestedBy === session.displayName ||
        (existing.employee as any)?.userId === session.id
      if (!isManager && !isOwner) {
        return NextResponse.json({ error: "دسترسی ندارید" }, { status: 403 })
      }

      const item = await prisma.leaveRequest.update({
        where: { id },
        data: {
          status: "CANCELLED",
          approvalStep: "DONE",
        } as any,
        include: { employee: true },
      })
      return NextResponse.json({ success: true, item })
    }

    // ——— تأیید / رد ———
    if (!["admin", "finance"].includes(session.role)) {
      return NextResponse.json(
        { error: "دسترسی مدیر لازم است" },
        { status: 403 }
      )
    }
    if (!["APPROVE", "REJECT"].includes(action)) {
      return NextResponse.json({ error: "عملیات نامعتبر" }, { status: 400 })
    }
    if (existing.status !== "PENDING") {
      return NextResponse.json(
        { error: "این درخواست قبلاً بررسی شده" },
        { status: 400 }
      )
    }

    const step = String((existing as any).approvalStep || "MANAGER").toUpperCase()
    const note = body.reviewNote?.trim() || null

    // رد در هر مرحله
    if (action === "REJECT") {
      const item = await prisma.leaveRequest.update({
        where: { id },
        data: {
          status: "REJECTED",
          approvalStep: "DONE",
          reviewedBy: session.displayName,
          reviewedAt: new Date(),
          reviewNote: note,
          ...(step === "SUPERVISOR"
            ? { supervisorName: session.displayName }
            : { managerName: session.displayName }),
        } as any,
        include: { employee: true },
      })
      return NextResponse.json({ success: true, item, nextStep: "DONE" })
    }

    // تأیید — مرحله سرپرست: فقط به مرحله مدیر می‌رود (هنوز PENDING)
    if (step === "SUPERVISOR") {
      const item = await prisma.leaveRequest.update({
        where: { id },
        data: {
          approvalStep: "MANAGER",
          supervisorName: session.displayName,
          reviewedBy: session.displayName,
          reviewedAt: new Date(),
          reviewNote: note,
          // status همچنان PENDING
        } as any,
        include: { employee: true },
      })
      return NextResponse.json({
        success: true,
        item,
        nextStep: "MANAGER",
        message: "تأیید سرپرست ثبت شد؛ در کارتابل مدیریت قرار گرفت",
      })
    }

    // تأیید — مرحله مدیر (یا پیش‌فرض): نهایی + کسر مانده
    const item = await prisma.leaveRequest.update({
      where: { id },
      data: {
        status: "APPROVED",
        approvalStep: "DONE",
        managerName: session.displayName,
        reviewedBy: session.displayName,
        reviewedAt: new Date(),
        reviewNote: note,
      } as any,
      include: { employee: true },
    })

    await deductBalance(existing as any)

    return NextResponse.json({
      success: true,
      item,
      nextStep: "DONE",
    })
  } catch (e: any) {
    console.error(e)
    return NextResponse.json({ error: e.message }, { status: 500 })
  }
}