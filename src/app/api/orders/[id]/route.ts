import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { safeDate } from "@/lib/date"
import { withTotals } from "@/lib/orderTotals"
import { getSession } from "@/lib/auth"
import { syncProductionOrderFromSales } from "@/lib/createProductionOrder"

// ───────────── سریال شماره‌ی سفارش (هم‌راستا با src/app/api/orders/route.ts) ─────────────
// خریداری: چهار رقمی (از ۳۳۹۶ به بعد) — اجرتی: ۹۰۰xxx (از ۹۰۰۵۷۴ به بعد)
const PURCHASE_ORDER_NUMBER_START = 3396
const PURCHASE_ORDER_NUMBER_MAX = 99999

const RENTAL_ORDER_NUMBER_START = 900574
const RENTAL_ORDER_NUMBER_MIN = 900000
const RENTAL_ORDER_NUMBER_MAX = 999999

async function getNextOrderNumberInSeries(isRental: boolean) {
  const all = await prisma.order.findMany({ select: { orderNumber: true } })
  const nums = all
    .map((o: any) => parseInt(String(o.orderNumber), 10))
    .filter((n: number) => !isNaN(n))

  const start = isRental ? RENTAL_ORDER_NUMBER_START : PURCHASE_ORDER_NUMBER_START
  const min = isRental ? RENTAL_ORDER_NUMBER_MIN : PURCHASE_ORDER_NUMBER_START
  const max = isRental ? RENTAL_ORDER_NUMBER_MAX : PURCHASE_ORDER_NUMBER_MAX

  const inSeries = nums.filter((n: number) => n >= min && n <= max)
  const next = inSeries.length > 0 ? Math.max(...inSeries) + 1 : start
  return Math.max(next, start)
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params

    const order = await prisma.order.findUnique({
      where: { id },
      include: {
        customer: true,
        items: { orderBy: { sortOrder: "asc" } },
      },
    })

    if (!order) {
      return NextResponse.json({ error: "سفارش یافت نشد" }, { status: 404 })
    }

    const orderWithParsedServices = {
      ...order,
      mapImages: (() => {
        if (!order.mapImages) return []
        try {
          return JSON.parse(order.mapImages)
        } catch (e) {
          console.error(`mapImages نامعتبر برای سفارش ${order.id}:`, e)
          return []
        }
      })(),
      items: order.items.map((item: any) => {
        let servicesData: any[] = []
        if (item.servicesData) {
          try {
            servicesData = JSON.parse(item.servicesData)
          } catch (e) {
            console.error(
              `servicesData نامعتبر برای آیتم ${item.id}:`,
              e
            )
            servicesData = []
          }
        }
        return { ...item, servicesData }
      }),
    }

    // مبالغ (جمع، ارزش افزوده، مبلغ نهایی) همراه سفارش برمی‌گردد
    return NextResponse.json(withTotals(orderWithParsedServices))
  } catch (error: any) {
    console.error("Error fetching order:", error)
    return NextResponse.json(
      { error: error.message || "خطا در دریافت سفارش" },
      { status: 500 }
    )
  }
}

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const body = await req.json()

    const {
      customerName,
      customerCode,
      customerPhone,
      customerGroup,
      productionLine,
      priority,
      orderDate,
      deliveryDate,
      hasInstallation,
      installDate,
      installAddress,
      installPhone,
      installNotes,
      discountAmount,
      discountPercent,
      extraAmount,
      isOfficialInvoice,
      totalQuantity,
      totalMeterage,
      items,
      notes,
      mapImageUrl,
      mapImages,
    } = body

    if (!customerName) {
      return NextResponse.json(
        { error: "نام مشتری الزامی است" },
        { status: 400 }
      )
    }

    const existingOrder = await prisma.order.findUnique({ where: { id } })
    if (!existingOrder) {
      return NextResponse.json({ error: "سفارش یافت نشد" }, { status: 404 })
    }

    const customerNameTrimmed = String(customerName).trim()
    const customerCodeTrimmed = String(customerCode || "").trim()
    const customerPhoneTrimmed = String(customerPhone || "").trim()

    // اول با کد مشتری (سپیدار/seed) و بعد با نام پیدا می‌شود تا رکورد تکراری ساخته نشود
    let customer = customerCodeTrimmed
      ? await prisma.customer.findUnique({ where: { customerCode: customerCodeTrimmed } })
      : null
    if (!customer) {
      customer = await prisma.customer.findFirst({
        where: { name: customerNameTrimmed },
      })
    }

    if (!customer) {
      let newCode = customerCodeTrimmed
      if (newCode) {
        const codeOwner = await prisma.customer.findUnique({
          where: { customerCode: newCode },
        })
        if (codeOwner) newCode = ""
      }
      customer = await prisma.customer.create({
        data: {
          name: customerNameTrimmed,
          customerCode: newCode || `C-${Date.now()}`,
          customerGroup: customerGroup || "همکار",
          phone: customerPhoneTrimmed || null,
          notes: productionLine ? `خط تولید: ${productionLine}` : null,
        },
      })
    } else if (customerPhoneTrimmed && !customer.phone) {
      // شماره‌ی نمایش‌داده‌شده در فرم روی مشتری ذخیره می‌شود تا در روند کاری هم بیاید
      customer = await prisma.customer.update({
        where: { id: customer.id },
        data: { phone: customerPhoneTrimmed },
      })
    }

    // قطعه‌های تولید با orderItemId به قلم‌های سفارش وصل‌اند. چون ویرایش، قلم‌ها را پاک و دوباره
    // می‌سازد (شناسه‌ی جدید)، قبل از حذف وضعیت قدیمی را نگه می‌داریم تا بعد از ساخت، دوباره وصل شوند
    // وگرنه «سختی کار» و توضیحات قلم در کارتابل ایستگاه‌ها گم می‌شود.
    const oldItems = await prisma.orderItem.findMany({
      where: { orderId: id },
      orderBy: { sortOrder: "asc" },
      select: {
        id: true,
        productName: true,
        length: true,
        width: true,
        sortOrder: true,
      },
    })
    const prodItems = await prisma.productionItem.findMany({
      where: { productionOrder: { orderId: id }, orderItemId: { not: null } },
      select: { id: true, orderItemId: true },
    })

    await prisma.orderItem.deleteMany({ where: { orderId: id } })

    // اولویت: mapImageUrl مستقیم، وگرنه اولین فایل از mapImages
    const resolvedMapImageUrl =
      mapImageUrl ||
      (Array.isArray(mapImages) && mapImages[0]?.url
        ? mapImages[0].url
        : null)

    const resolvedMapImages =
      Array.isArray(mapImages) && mapImages.length
        ? JSON.stringify(mapImages)
        : null

    const order = await prisma.order.update({
      where: { id },
      data: {
        customerId: customer.id,
        orderDate: safeDate(orderDate),
        deliveryDate: deliveryDate ? safeDate(deliveryDate) : null,
        priority: priority || "عادی",
        totalMeterage: parseFloat(totalMeterage) || 0,
        totalQuantity: parseInt(totalQuantity) || 0,
        hasInstallation: Boolean(hasInstallation),
        installationDate: installDate ? safeDate(installDate) : null,
        installationAddress: installAddress || null,
        installationPhone: installPhone || null,
        installationNotes: installNotes || null,
        discountAmount: parseFloat(discountAmount) || 0,
        discountPercent:
          discountPercent != null && discountPercent !== ""
            ? parseFloat(discountPercent)
            : null,
        extraAmount: parseFloat(extraAmount) || 0,
        isOfficialInvoice: Boolean(isOfficialInvoice),
        mapImageUrl: resolvedMapImageUrl,
        mapImages: resolvedMapImages,
        notes: (() => {
          // خط تولید همیشه در notes نگه داشته می‌شود تا در ویرایش بعدی بازیابی شود؛
          // یادداشتِ کاربر (در صورت وجود) حفظ می‌شود و خط تولید قبلی جایگزین می‌گردد.
          const effectiveLine =
            (productionLine && String(productionLine).trim()) ||
            (() => {
              const m = /خط تولید:\s*([^\n]+)/.exec(existingOrder.notes || "")
              if (m?.[1]?.trim()) return m[1].trim()
              const n = parseInt(String(existingOrder.orderNumber || ""), 10)
              if (!isNaN(n) && n >= 900000) return "اجرتی"
              return "دکوراتیو"
            })()
          const userNotes = String(notes || "").trim()
          const cleanedUserNotes = userNotes
            .replace(/خط تولید:\s*[^\n]*/g, "")
            .trim()
          const lineStr = effectiveLine ? `خط تولید: ${effectiveLine}` : null
          if (lineStr && cleanedUserNotes)
            return `${cleanedUserNotes}
${lineStr}`
          return lineStr || cleanedUserNotes || null
        })(),
        items: {
          create: (items || []).map((item: any, index: number) => ({
            productName: item.productName || "بدون نام",
            productCode: item.productCode ? String(item.productCode).trim() : null,
            pieceNumber: item.partNumber || null,
            installationCode: item.installCode || null,
            unit: item.unit || null,
            length: parseFloat(item.length) || 0,
            width: parseFloat(item.width) || 0,
            quantity: parseInt(item.quantity) || 1,
            meterage: parseFloat(item.meterage) || 0,
            perimeter: parseFloat(item.perimeter) || 0,
            unitPrice:
              parseFloat(String(item.unitPrice || "0").replace(/,/g, "")) || 0,
            totalPrice:
              parseFloat(String(item.totalPrice || "0").replace(/,/g, "")) ||
              0,
            notes: item.description || null,
            flagged: Boolean(item.flagged),
            servicesData: item.services?.length
              ? JSON.stringify(item.services)
              : null,
            sortOrder: index,
          })),
        },
      },
      include: {
        customer: true,
        items: true,
      },
    })

    // وصل کردن دوباره‌ی قطعه‌های تولید به قلم‌های جدید (تطبیق با نام کالا + طول + عرض)
    try {
      if (prodItems.length > 0 && oldItems.length > 0) {
        const nm = (v: any) =>
          String(v ?? "")
            .replace(/[\u200c\u200f\u200e]/g, "")
            .replace(/\s+/g, " ")
            .trim()
            .toLowerCase()
        const used = new Set<string>()
        const oldToNew = new Map<string, string>()
        for (const o of oldItems) {
          const sameKey = (n: any) =>
            nm(n.productName) === nm(o.productName) &&
            Number(n.length || 0) === Number(o.length || 0) &&
            Number(n.width || 0) === Number(o.width || 0)
          const cand =
            order.items.find((n: any) => !used.has(n.id) && n.sortOrder === o.sortOrder && sameKey(n)) ||
            order.items.find((n: any) => !used.has(n.id) && sameKey(n)) ||
            order.items.find(
              (n: any) => !used.has(n.id) && nm(n.productName) === nm(o.productName)
            )
          if (cand) {
            used.add(cand.id)
            oldToNew.set(o.id, cand.id)
          }
        }
        for (const p of prodItems) {
          const newId = p.orderItemId ? oldToNew.get(p.orderItemId) : null
          if (newId) {
            await prisma.productionItem.update({
              where: { id: p.id },
              data: { orderItemId: newId },
            })
          }
        }
      }
    } catch (relinkErr) {
      console.error("relink production items failed:", relinkErr)
    }

    // اگر خط تولید به سری دیگری منتقل شده باشد (مثلاً دکوراتیو ← اجرتی)، شماره‌ی سفارش باید
    // از سری همان خط تولید باشد. روی فاکتورِ قطعی (status = فاکتور) شماره را عوض نمی‌کنیم.
    let renumbered = false
    try {
      // فقط وقتی کاربر صریحاً خط تولید را فرستاده است، امکان جابه‌جایی سری شماره بررسی می‌شود؛
      // در غیر این صورت (مقدار ناموجود) هرگز سریال تغییر نمی‌کند تا از تغییر اشتباه جلوگیری شود.
      const hasExplicitLine =
        productionLine != null && String(productionLine).trim() !== ""
      const isRentalLine = String(productionLine || "").trim() === "اجرتی"
      const currentNumber = parseInt(String(existingOrder.orderNumber || ""), 10)
      const inRentalSeries = !isNaN(currentNumber) && currentNumber >= RENTAL_ORDER_NUMBER_MIN
      const needsRenumber =
        hasExplicitLine &&
        existingOrder.status !== "فاکتور" &&
        !isNaN(currentNumber) &&
        isRentalLine !== inRentalSeries

      if (needsRenumber) {
        let candidate = await getNextOrderNumberInSeries(isRentalLine)
        for (let attempt = 0; attempt < 5; attempt++) {
          try {
            await prisma.order.update({
              where: { id },
              data: { orderNumber: String(candidate) },
            })
            order.orderNumber = String(candidate)
            renumbered = true
            break
          } catch (err: any) {
            if (err?.code !== "P2002") throw err
            candidate += 1
          }
        }
        if (!renumbered) {
          console.error("renumber order failed: no free order number found")
        }
      }
    } catch (renumberErr) {
      console.error("renumber order failed:", renumberErr)
    }

    // مسیر ایستگاه‌های قطعه‌های تولید باید با خدماتِ ویرایش‌شده یکی شود؛
    // وگرنه قطعه در کارتابل ایستگاه قدیمی (مثلاً دیاموند) باقی می‌ماند.
    let productionSync: any = null
    try {
      const prod = await prisma.productionOrder.findFirst({
        where: { orderId: id },
        select: { id: true },
      })
      if (prod) {
        const sync = await syncProductionOrderFromSales(id)
        productionSync = sync.ok
          ? sync
          : { ok: false, error: sync.error }
        if (!sync.ok) console.error("production sync after edit failed:", sync.error)
      }
    } catch (syncErr) {
      console.error("production sync after edit failed:", syncErr)
      productionSync = { ok: false, error: "خطا در همگام‌سازی تولید" }
    }

    return NextResponse.json({
      success: true,
      order: withTotals(order),
      renumbered,
      productionSync,
    })
  } catch (error: any) {
    console.error("Error updating order:", error)
    return NextResponse.json(
      { error: error.message || "خطا در بروزرسانی سفارش", details: error.meta || null },
      { status: 500 }
    )
  }
}

// حذف کامل سفارش (فقط پیش‌فاکتور). اگر سفارش وارد تولید شده باشد،
// قطعات تولید، ایستگاه‌ها و تاریخچه‌ی آن هم پاک می‌شود.
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession()
    if (!session) {
      return NextResponse.json({ error: "ابتدا وارد سیستم شوید" }, { status: 401 })
    }

    const { id } = await params

    const order = await prisma.order.findUnique({
      where: { id },
      select: {
        id: true,
        orderNumber: true,
        status: true,
        sepidarInvoiceId: true,
        sepidarSyncStatus: true,
      },
    })
    if (!order) {
      return NextResponse.json({ error: "سفارش یافت نشد" }, { status: 404 })
    }

    if (order.status === "فاکتور") {
      return NextResponse.json(
        {
          error:
            "این سفارش فاکتور است. اول از لیست فاکتورها «برگشت به پیش‌فاکتور» بزنید، بعد حذفش کنید.",
        },
        { status: 400 }
      )
    }

    // فاکتوری که در سپیدار ثبت شده با حذف محلی از سپیدار پاک نمی‌شود
    if (order.sepidarSyncStatus === "SUCCESS" || order.sepidarInvoiceId) {
      return NextResponse.json(
        {
          error:
            "این سفارش قبلاً به سپیدار ارسال شده و از اینجا قابل حذف نیست. اول باید در سپیدار رسیدگی شود.",
        },
        { status: 409 }
      )
    }

    let hadProduction = false

    await prisma.$transaction(async (tx) => {
      const prods = await tx.productionOrder.findMany({
        where: { orderId: id },
        select: { id: true },
      })
      const prodIds = prods.map((p) => p.id)

      if (prodIds.length > 0) {
        hadProduction = true
        await tx.productionHistory.deleteMany({
          where: { productionOrderId: { in: prodIds } },
        })
        await tx.productionItemStation.deleteMany({
          where: { productionItem: { productionOrderId: { in: prodIds } } },
        })
        await tx.productionItem.deleteMany({
          where: { productionOrderId: { in: prodIds } },
        })
        await tx.productionOrder.deleteMany({ where: { id: { in: prodIds } } })
      }

      await tx.orderItem.deleteMany({ where: { orderId: id } })
      await tx.order.delete({ where: { id } })
    })

    console.log(
      `[order delete] سفارش ${order.orderNumber} توسط ${session?.displayName || "نامشخص"} حذف شد` +
        (hadProduction ? " (همراه با داده‌ی تولید)" : "")
    )

    return NextResponse.json({
      success: true,
      orderNumber: order.orderNumber,
      hadProduction,
    })
  } catch (error: any) {
    console.error("Error deleting order:", error)
    // P2003 = رکورد دیگری (مثل ضایعات یا برگه‌ی خروج) هنوز به این سفارش وصل است
    if (error?.code === "P2003") {
      return NextResponse.json(
        {
          error:
            "این سفارش هنوز رکوردهای وابسته دارد (مثلاً ضایعات یا برگه‌ی خروج) و حذف نشد. فایل prisma/schema.prisma را بفرستید تا حذف آن‌ها هم اضافه شود.",
        },
        { status: 409 }
      )
    }
    return NextResponse.json(
      { error: error.message || "خطا در حذف سفارش" },
      { status: 500 }
    )
  }
}