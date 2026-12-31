import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"

const INSTALLER_NAME = "آقای هادی زنگنه"
const INSTALLER_PHONE = "09127372431"

function norm(s: string) {
  return (s || "")
    .replace(/[\u200c\u200f\u200e]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase()
}

function isReadyWh(name: string) {
  const n = norm(name)
  return n.includes("آماده تحویل") || n === norm("انبار محصول دو")
}

/** آیا سفارش «اجرت نصب» یا «بسته‌بندی با نصب بیرون کارگاه» در خدمات اقلامش دارد؟ */
function isPackagingTitle(title: string) {
  const n = norm(title)
  return n.includes("بسته") || n.includes("پکیج") || n.includes("پکيج") || n.includes("pack")
}
function hasInstallFee(items: { servicesData?: string | null }[]): boolean {
  for (const it of items) {
    const raw = it.servicesData
    if (!raw) continue
    try {
      const parsed = typeof raw === "string" ? JSON.parse(raw) : raw
      const arr = Array.isArray(parsed)
        ? parsed
        : parsed?.services ?? parsed?.items ?? []
      for (const s of arr) {
        const title = norm(
          String(s?.title || s?.name || s?.serviceName || s || "")
        )
        if (title.includes("اجرت") && title.includes("نصب")) {
          // اگر یادداشت «داخل کارگاه» باشد، نصب داخل کارگاه است و کار نصب مشتری نیست
          const note = norm(String(s?.note || ""))
          if (!(note.includes("داخل"))) return true
        }
        // بسته‌بندی با نصب بیرون کارگاه → نصب در محل مشتری
        if (isPackagingTitle(title)) {
          const note = norm(String(s?.note || ""))
          if (note.includes("بيرون") || note.includes("بیرون")) return true
        }
      }
    } catch {
      const n = norm(String(raw))
      if (n.includes("اجرت") && n.includes("نصب")) return true
    }
  }
  return false
}

/** آیا همه اقلام تولید سفارش مسیرشان تا انبار آماده تحویل تمام شده؟ */
async function computeReady(orderId: string): Promise<{ ready: boolean; at: Date | null }> {
  const prod = await prisma.productionOrder.findFirst({
    where: { orderId },
    include: {
      items: {
        include: {
          stations: { include: { station: true } },
        },
      },
    },
  })
  if (!prod || !prod.items.length) return { ready: false, at: null }

  let latest: Date | null = null
  for (const item of prod.items) {
    const readyRows = item.stations.filter((s) => isReadyWh(s.station.name))
    if (!readyRows.length) return { ready: false, at: null }
    const done = readyRows.every(
      (s) => s.status === "تکمیل شده" || s.status === "انجام در ایستگاه دیگر"
    )
    if (!done) return { ready: false, at: null }
    for (const s of readyRows) {
      if (s.completedAt && (!latest || s.completedAt > latest)) latest = s.completedAt
    }
  }
  return { ready: true, at: latest }
}

/** سفارش‌های دارای نصب را با جدول InstallationJob همگام می‌کند */
async function syncJobsFromOrders() {
  const allOrders = await prisma.order.findMany({
    where: {
      status: { notIn: ["لغو شده", "پیش‌فاکتور"] },
      OR: [
        { hasInstallation: true },
        { items: { some: { servicesData: { contains: "نصب" } } } },
      ],
    },
    include: {
      customer: true,
      items: { select: { servicesData: true } },
    },
    orderBy: { installationDate: "asc" },
  })

  // نصب یا با تیک «دارد» ثبت می‌شود یا با خدمت «اجرت نصب» روی فاکتور
  const orders = allOrders.filter(
    (o) => o.hasInstallation || hasInstallFee(o.items)
  )

  for (const o of orders) {
    const existing = await prisma.installationJob.findUnique({
      where: { orderId: o.id },
    })
    const { ready, at } = await computeReady(o.id)
    const phone =
      o.installationPhone ||
      o.customer?.phone ||
      null
    const address = o.installationAddress || o.customer?.address || null

    if (!existing) {
      await prisma.installationJob.create({
        data: {
          orderId: o.id,
          orderNumber: o.orderNumber,
          customerName: o.customer?.name || "—",
          customerPhone: phone,
          address,
          installationDate: o.installationDate,
          salesRep: o.salesRep || o.convertedBy || null,
          installerName: INSTALLER_NAME,
          installerPhone: INSTALLER_PHONE,
          isReadyForInstall: ready,
          readyAt: at,
          status: "PENDING",
        },
      })
    } else {
      // فقط فیلدهای همگام‌شونده (وضعیت نصب دستی را دست نمی‌زنیم)
      await prisma.installationJob.update({
        where: { id: existing.id },
        data: {
          orderNumber: o.orderNumber,
          customerName: o.customer?.name || existing.customerName,
          customerPhone: phone || existing.customerPhone,
          address: existing.address || address,
          installationDate: o.installationDate || existing.installationDate,
          salesRep: o.salesRep || existing.salesRep,
          isReadyForInstall: ready,
          readyAt: at,
          installerName: existing.installerName || INSTALLER_NAME,
          installerPhone: existing.installerPhone || INSTALLER_PHONE,
        },
      })
    }
  }
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url)
    const status = searchParams.get("status") || "PENDING" // PENDING | DONE | ALL
    const q = (searchParams.get("q") || "").trim()

    await syncJobsFromOrders()

    const where: any = {}
    if (status === "DONE") {
      where.status = "DONE"
    } else if (status === "PENDING") {
      where.status = { in: ["PENDING", "PROBLEM"] }
    } else if (status !== "ALL") {
      where.status = status
    }

    if (q) {
      where.OR = [
        { customerName: { contains: q } },
        { orderNumber: { contains: q } },
        { customerPhone: { contains: q } },
        { address: { contains: q } },
      ]
    }

    const jobs = await prisma.installationJob.findMany({
      where,
      orderBy: [
        { isReadyForInstall: "desc" },
        { installationDate: "asc" },
        { createdAt: "desc" },
      ],
    })

    // تاریخ فاکتور و نقشه‌های سفارش از خود فاکتور خوانده می‌شود
    const orderIds = Array.from(new Set(jobs.map((j) => j.orderId)))
    const orders = orderIds.length
      ? await prisma.order.findMany({
          where: { id: { in: orderIds } },
          select: {
            id: true,
            invoicedAt: true,
            orderDate: true,
            mapImageUrl: true,
            mapImages: true,
          },
        })
      : []
    const orderMap = new Map(orders.map((o) => [o.id, o]))

    const items = jobs.map((j) => {
      const o = orderMap.get(j.orderId)
      let mapFiles: { url: string; name: string; type: string }[] = []
      if (o?.mapImages) {
        try {
          const parsed = JSON.parse(o.mapImages)
          if (Array.isArray(parsed)) {
            mapFiles = parsed
              .map((m: any) =>
                typeof m === "string"
                  ? { url: m, name: "نقشه", type: "image" }
                  : {
                      url: String(m?.url || ""),
                      name: String(m?.name || "نقشه"),
                      type: String(m?.type || "image"),
                    }
              )
              .filter((m) => m.url)
          }
        } catch {}
      }
      if (!mapFiles.length && o?.mapImageUrl) {
        mapFiles = [{ url: o.mapImageUrl, name: "نقشه", type: "image" }]
      }
      return {
        ...j,
        invoiceDate: (o?.invoicedAt || o?.orderDate)?.toISOString() || null,
        mapFiles,
      }
    })

    return NextResponse.json({ items })
  } catch (e: any) {
    console.error(e)
    return NextResponse.json(
      { error: e.message || "خطا در دریافت لیست نصب" },
      { status: 500 }
    )
  }
}