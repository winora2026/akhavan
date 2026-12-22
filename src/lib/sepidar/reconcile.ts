import { prisma } from "@/lib/prisma"
import { computeOrderTotals } from "@/lib/orderTotals"
import { getAll } from "./client"
import { customerCodeMismatches, partiesCached } from "./party"
import { nameKey as mapNameKey, serviceCodeByName } from "./mapOrder"
import { getCachedInvoiceDetail, prefetchInvoiceDetails } from "./invoiceDetails"

const INVOICES_PATH = "/api/sepidar/v1/Sales/GetAllInvoices"

function toLatinDigits(s: string) {
  return (s || "")
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
}

function invoiceNumberOf(orderNumber: string) {
  const n = parseInt(toLatinDigits(String(orderNumber)).replace(/\D/g, ""), 10)
  return Number.isFinite(n) && n > 0 ? n : null
}

function tehranDay(d: Date) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tehran",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d)
}

/** مرز روز به وقت تهران از رشته YYYY-MM-DD یا ISO */
function parseBoundary(
  iso: string | undefined | null,
  endOfDay: boolean
): Date | null {
  if (!iso) return null
  const m = String(iso).trim().match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (m) {
    const t = endOfDay ? "T23:59:59.999+03:30" : "T00:00:00+03:30"
    const d = new Date(`${m[1]}-${m[2]}-${m[3]}${t}`)
    return isNaN(d.getTime()) ? null : d
  }
  const d = new Date(iso)
  if (isNaN(d.getTime())) return null
  const day = tehranDay(d)
  const t = endOfDay ? "T23:59:59.999+03:30" : "T00:00:00+03:30"
  return new Date(`${day}${t}`)
}

const numOf = (inv: any) => Number(inv?.Number ?? inv?.number)
const partyOf = (inv: any) =>
  Number(inv?.CustomerPartyRef ?? inv?.customerPartyRef)
const idOf = (inv: any) =>
  inv?.InvoiceId ?? inv?.invoiceId ?? inv?.Id ?? inv?.id ?? null
const netOf = (inv: any) => Number(inv?.NetPrice ?? inv?.netPrice)

function dateOf(inv: any): string | null {
  const raw =
    inv?.Date ??
    inv?.date ??
    inv?.InvoiceDate ??
    inv?.invoiceDate ??
    inv?.DocumentDate ??
    null
  if (!raw) return null
  const d = new Date(raw)
  if (isNaN(d.getTime())) return String(raw).slice(0, 10)
  return tehranDay(d)
}

function orderDay(o: any): string | null {
  const raw = o.invoicedAt || o.orderDate
  if (!raw) return null
  const d = new Date(raw)
  if (isNaN(d.getTime())) return null
  return tehranDay(d)
}

/** اقلام فاکتور سپیدار در صورت وجود */
function sepidarItems(inv: any): any[] {
  const list = inv?.Items ?? inv?.items ?? inv?.InvoiceItems ?? []
  return Array.isArray(list) ? list : []
}

function itemRefOf(line: any): number | null {
  const n = Number(
    line?.ItemRef ?? line?.itemRef ?? line?.ItemId ?? line?.itemId
  )
  return Number.isFinite(n) ? n : null
}

function itemCodeOf(line: any): string {
  return String(
    line?.ItemCode ??
      line?.itemCode ??
      line?.Code ??
      line?.code ??
      line?.TracingTitle ??
      line?.tracingTitle ??
      ""
  ).trim()
}

function itemQtyOf(line: any): number {
  return Number(line?.Quantity ?? line?.quantity ?? 0) || 0
}

function parseServices(raw: unknown): any[] {
  if (!raw) return []
  try {
    const parsed = typeof raw === "string" ? JSON.parse(raw) : raw
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

/**
 * apply=false فقط گزارش؛ apply=true اصلاح وضعیت در اخوان
 */
export async function reconcileSepidarInvoices(opts: {
  apply: boolean
  days?: number
  force?: boolean
  from?: string | null
  to?: string | null
}) {
  const g = globalThis as any
  // جلوگیری از اجرای هم‌زمان دو مغایرت‌گیری (کاربر + تایمر خودکار) که باعث agent_busy و 504 می‌شود
  if (g.__reconcileRunning) {
    const reportCache: Map<string, { at: number; data: any }> =
      (g.__reconcileReportCache ??= new Map())
    const cacheKey = JSON.stringify({
      apply: opts.apply,
      force: opts.force,
      from: opts.from,
      to: opts.to,
      days: opts.days,
    })
    const cached = reportCache.get(cacheKey)
    if (cached) return cached.data
    throw new Error(
      "مغایرت‌گیری در حال اجراست؛ چند ثانیه دیگر دوباره امتحان کنید."
    )
  }
  g.__reconcileRunning = true
  const __lockTimer = setTimeout(() => { g.__reconcileRunning = false }, 55_000)
  try {
  // کش کوتاه‌مدت گزارش (۶۰ ثانیه) برای بارگذاری سریع‌تر اجرای مجدد
  const reportCache: Map<string, { at: number; data: any }> = ((globalThis as any)
    .__reconcileReportCache ??= new Map())
  const cacheKey = JSON.stringify({
    apply: opts.apply,
    force: opts.force,
    from: opts.from,
    to: opts.to,
    days: opts.days,
  })
  if (!opts.apply && !opts.force) {
    const cached = reportCache.get(cacheKey)
    if (cached && Date.now() - cached.at < 60_000) return cached.data
  }
  if (opts.apply) reportCache.clear()

  const now = new Date()
  let startDate = parseBoundary(opts.from, false)
  let endDate = parseBoundary(opts.to, true)

  if (!startDate || !endDate) {
    const days = Math.min(Math.max(Math.floor(opts.days ?? 45), 1), 400)
    startDate = new Date(now.getTime() - days * 86_400_000)
    const s = tehranDay(startDate)
    startDate = new Date(`${s}T00:00:00+03:30`)
    const e = tehranDay(now)
    endDate = new Date(`${e}T23:59:59.999+03:30`)
  }

  if (endDate < startDate) {
    const t = startDate
    startDate = endDate
    endDate = t
  }

  const spanDays = Math.min(
    400,
    Math.max(
      1,
      Math.round((endDate.getTime() - startDate.getTime()) / 86_400_000) + 1
    )
  )

  const StartDate = `${tehranDay(startDate)}T00:00:00`
  const EndDate = `${tehranDay(endDate)}T23:59:59`

  const orders = await prisma.order.findMany({
    where: {
      status: "فاکتور",
      OR: [
        { invoicedAt: { gte: startDate, lte: endDate } },
        {
          invoicedAt: null,
          orderDate: { gte: startDate, lte: endDate },
        },
      ],
    },
    include: { customer: true, items: true },
  })

  const sentCount = orders.filter(
    (o: any) => o.sepidarSyncStatus === "SUCCESS"
  ).length

  let sepidarRows: any[] = []
  try {
    sepidarRows = await getAll(INVOICES_PATH, { StartDate, EndDate }, 20)
  } catch (e: any) {
    const msg = String(e?.message || e)
    if (/quota_exceeded/i.test(msg)) {
      throw new Error(
        "سهمیهٔ Sepidar تمام شده است (quota_exceeded). تا زمان ریست سهمیه گزارش مغایرت‌گیری کار نمی‌کند. لطفاً بعداً دوباره امتحان کنید یا با پشتیبانی Sepidar تماس بگیرید."
      )
    }
    throw e
  }


  if (sepidarRows.length === 0 && sentCount > 0) {
    throw new Error(
      "هیچ فاکتوری از سپیدار خوانده نشد؛ برای احتیاط چیزی بررسی یا تغییر نکرد. اتصال و دسترسی سپیدار را چک کنید."
    )
  }

  // شماره → همه فاکتورهای سپیدار با آن شماره (برای تشخیص تکراری)
  const byNumber = new Map<number, any[]>()
  // شناسه سپیدار → فاکتور
  const byId = new Map<string, any>()

  for (const inv of sepidarRows) {
    const n = numOf(inv)
    if (Number.isFinite(n)) {
      const arr = byNumber.get(n)
      if (arr) arr.push(inv)
      else byNumber.set(n, [inv])
    }
    const id = idOf(inv)
    if (id != null) byId.set(String(id), inv)
  }

  /** شماره‌های تکراری در خود سپیدار */
  const duplicateInSepidar: any[] = []
  for (const [n, list] of byNumber.entries()) {
    if (list.length < 2) continue
    duplicateInSepidar.push({
      orderNumber: String(n),
      customer: null,
      status: "تکراری در سپیدار",
      count: list.length,
      sepidarInvoiceIds: list.map((i) => idOf(i)).filter(Boolean),
      partyRefs: list.map((i) => partyOf(i)),
      nets: list.map((i) => netOf(i)),
      dates: list.map((i) => dateOf(i)),
    })
  }

  const missingInSepidar: any[] = []
  const markableAsSent: any[] = []
  const wrongParty: any[] = []
  const priceDiff: any[] = []
  const dateDiff: any[] = []
  const itemDiff: any[] = []
  const numberMismatch: any[] = []

  const toReset: string[] = []
  const toMark: { id: string; invoiceId: unknown }[] = []
  let matchedOk = 0

  // پیش‌خوانی موازی اقلام فاکتورهای سپیدار (GetInvoice) برای سرعت: به‌جای خواندن یکی‌یکی در حین حلقه، همهٔ فاکتورهای SUCCESS که اقلامشان خالی است را با هم‌زمانی ۴ تا می‌خوانیم.
  const neededInvIds: string[] = []
  for (const o of orders as any[]) {
    const num = invoiceNumberOf(o.orderNumber)
    if (!num) continue
    if (o.sepidarSyncStatus !== "SUCCESS") continue
    const list = byNumber.get(num) ?? []
    const myParty: number | null = o.customer?.sepidarPartyRef ?? null
    const inv =
      (myParty && list.find((i: any) => partyOf(i) === myParty)) ||
      (list.length === 1 ? list[0] : null) ||
      null
    if (!inv) continue
    if (sepidarItems(inv).length > 0) continue
    const invId = idOf(inv)
    if (invId != null) neededInvIds.push(String(invId))
  }
  const uniqueNeeded = Array.from(new Set(neededInvIds))
  const detailMap = new Map<string, any>()
  let itemCheckPending = 0
  const codeCheckPromise = (async () => {
    if (!partiesCached()) {
      // کش طرف‌حساب‌ها هنوز آماده نیست؛ برای جلوگیری از 504 صبر نمی‌کنیم و گرم شدن را در پس‌زمینه شروع می‌کنیم
      try {
        const { warmParties } = await import("./party")
        warmParties().catch(() => {})
      } catch {}
      return { linkedCustomers: 0, partyNotFound: 0, mismatches: [], __cold: true }
    }
    try {
      return await customerCodeMismatches()
    } catch (e) {
      console.error("reconcile party codes:", e)
      return null
    }
  })()
  // در حالت apply (اصلاح وضعیت) مقایسهٔ اقلام (GetInvoice) لازم نیست و فقط کوتا را مصرف می‌کند
  const skipItemFetch = Boolean(opts.apply)
  if (!skipItemFetch) {
    // اقلام از کش پایدار روی دیسک خوانده می‌شوند؛ فقط فاکتورهای تازه با سقف
    // زمانی کوتاه خوانده می‌شوند و بقیه در پس‌زمینه ادامه پیدا می‌کند.
    itemCheckPending = await prefetchInvoiceDetails(uniqueNeeded)
    for (const id of uniqueNeeded) {
      const cached = getCachedInvoiceDetail(id)
      if (cached) detailMap.set(id, cached)
    }
  }

  for (const o of orders as any[]) {
    const num = invoiceNumberOf(o.orderNumber)
    if (!num) continue

    const list = byNumber.get(num) ?? []
    const myParty: number | null = o.customer?.sepidarPartyRef ?? null
    const inv =
      (myParty && list.find((i) => partyOf(i) === myParty)) ||
      (list.length === 1 ? list[0] : null) ||
      null
    const status: string | null = o.sepidarSyncStatus ?? null
    const base = {
      orderNumber: o.orderNumber,
      customer: o.customer?.name ?? null,
      status,
    }

    // اگر با شناسه ذخیره‌شده به فاکتور دیگری وصل شده که شماره‌اش فرق دارد
    if (o.sepidarInvoiceId) {
      const linked = byId.get(String(o.sepidarInvoiceId))
      if (linked) {
        const linkedNum = numOf(linked)
        if (Number.isFinite(linkedNum) && linkedNum !== num) {
          numberMismatch.push({
            ...base,
            expectedNumber: num,
            sepidarNumber: linkedNum,
            sepidarInvoiceId: idOf(linked),
          })
        }
      }
    }

    if (status === "SUCCESS") {
      if (list.length === 0) {
        if (
          o.sepidarSyncedAt &&
          Date.now() - new Date(o.sepidarSyncedAt).getTime() < 15 * 60_000
        ) {
          continue
        }
        missingInSepidar.push({ ...base, expectedNumber: num })
        toReset.push(o.id)
        continue
      }

      // چند فاکتور با همین شماره در سپیدار
      if (list.length > 1) {
        // در duplicateInSepidar هم هست؛ اینجا به سفارش اخوان وصل می‌کنیم
        duplicateInSepidar.push({
          ...base,
          count: list.length,
          sepidarInvoiceIds: list.map((i) => idOf(i)).filter(Boolean),
          partyRefs: list.map((i) => partyOf(i)),
          note: "شماره فاکتور در سپیدار بیش از یک بار وجود دارد",
        })
      }

      if (!inv) {
        wrongParty.push({
          ...base,
          sepidarInvoiceId: idOf(list[0]),
          sepidarPartyRef: partyOf(list[0]),
          akhavanPartyRef: myParty,
        })
        continue
      }

      matchedOk++

      // مبلغ
      const totals = computeOrderTotals(o)
      const diff = netOf(inv) - totals.finalTotal
      if (Number.isFinite(diff) && Math.abs(diff) > 1) {
        priceDiff.push({
          ...base,
          appTotal: totals.finalTotal,
          sepidarNet: netOf(inv),
          diff: Math.round(diff),
        })
      }

      // تاریخ
      const appDay = orderDay(o)
      const sepDay = dateOf(inv)
      if (appDay && sepDay && appDay !== sepDay) {
        dateDiff.push({
          ...base,
          akhavanDate: appDay,
          sepidarDate: sepDay,
          sepidarInvoiceId: idOf(inv),
        })
      }

      // کالا: GetAllInvoices اقلام را برنمی‌گرداند، پس از نتیجهٔ پیش‌خوانی موازی (GetInvoice) استفاده می‌کنیم
      let sItems = sepidarItems(inv)
      if (sItems.length === 0) {
        const invId = idOf(inv)
        if (invId != null) {
          const single = detailMap.get(String(invId))
          if (single) sItems = sepidarItems(single)
        }
      }
      if (sItems.length > 0) {
        // ردیف‌های قیمت صفر به سپیدار منتقل نمی‌شوند (قاعدهٔ mapOrder)؛ پس در مقایسه هم
        // نباید شمرده شوند. اگر سپیدار قیمت ردیف را برنگرداند، ردیف حفظ می‌شود.
        const linePriceOf = (line: any): number | null => {
          const raw =
            line?.Price ??
            line?.price ??
            line?.Fee ??
            line?.fee ??
            line?.UnitPrice ??
            line?.unitPrice
          if (raw == null || raw === "") return null
          const n = Number(String(raw).replace(/,/g, ""))
          return Number.isFinite(n) ? n : null
        }
        const sepKeys = sItems
          .filter((line) => {
            const p = linePriceOf(line)
            return p == null || p > 0
          })
          .map((line) => ({
            ref: itemRefOf(line),
            code: itemCodeOf(line),
            title: String(
              line?.ItemTitle ??
                line?.itemTitle ??
                line?.Title ??
                line?.title ??
                ""
            ).trim(),
            qty: itemQtyOf(line),
            used: false,
          }))
        const round5 = (n: number) => Math.round(n * 100000) / 100000
        // گروه‌بندی مثل buildCreateInvoicePayload: کالاهای هم‌نام/کد/واحد/قیمت یک ردیف، و خدمات هر گروه هم یک ردیف
        type SGroup = { title: string; unit: string; fee: number; note: string; amount: number; total: number }
        type PGroup = { name: string; code: string | null; unit: string; fee: number; quantity: number; services: Map<string, SGroup> }
        const groups: PGroup[] = []
        const groupMap = new Map<string, PGroup>()
        for (const it of o.items || []) {
          const productCode =
            String(
              (it as any).productCode ||
                (it as any).code ||
                (it as any).itemCode ||
                ""
            ).trim() || null
          const fee = Number((it as any).unitPrice) || 0
          const unit = String((it as any).unit || "")
          const key = [mapNameKey(String((it as any).productName || "")), productCode || "", unit, fee].join("|")
          let g = groupMap.get(key)
          if (!g) {
            g = {
              name: String((it as any).productName || ""),
              code: productCode,
              unit,
              fee,
              quantity: 0,
              services: new Map<string, SGroup>(),
            }
            groupMap.set(key, g)
            groups.push(g)
          }
          const meterage = Number((it as any).meterage) || 0
          g.quantity += meterage > 0 ? meterage : Number((it as any).quantity) || 1
          for (const s of parseServices((it as any).servicesData)) {
            const title = String(s?.title || "").trim()
            if (!title) continue
            const cnt = parseFloat(s.count) || 1
            const unitQty =
              s.unit === "عددی" && !String(s.unitQuantity ?? "").trim()
                ? 1
                : parseFloat(s.unitQuantity) || 0
            const amount = cnt * unitQty
            const sFee = parseFloat(String(s?.unitPrice ?? "").replace(/,/g, "")) || 0
            const sTotal =
              parseFloat(String(s?.totalPrice ?? "").replace(/,/g, "")) ||
              amount * sFee
            const note = String(s?.note || "").trim()
            const sKey = [mapNameKey(title), String(s?.unit || ""), sFee, note].join("|")
            const existing = g.services.get(sKey)
            if (existing) {
              existing.amount += amount
              existing.total += sTotal
            } else {
              g.services.set(sKey, {
                title,
                unit: String(s?.unit || ""),
                fee: sFee,
                note,
                amount,
                total: sTotal,
              })
            }
          }
        }
        const appKeys: any[] = []
        for (const g of groups) {
          // مثل buildCreateInvoicePayload: ردیف قیمت صفر به سپیدار ارسال نمی‌شود
          const _qty = round5(g.quantity)
        const _rawBase = g.fee * _qty
        const basePrice = Math.round(_rawBase)
        // اگر حاصل ضرب قیمت واحد × تعداد دقیقاً عدد صحیح نباشد، سپیدار quantity را 1 و fee را مبلغ گردشده می‌گذارد؛
        // پس در مقایسه هم باید همان quantity را در نظر بگیریم تا مغایرت کاذب نشان داده نشود.
        const _baseNonInt = Math.abs(_rawBase - basePrice) > 0.001
        const _appQty = _baseNonInt ? 1 : _qty
        const _baseRawQty = _qty
        if (basePrice > 0) {
          appKeys.push({
            ref: null,
            code: (g.code && String(g.code).trim()) ||
              String(g.name || "").trim(),
            name: g.name,
            qty: _appQty,
            rawQty: _baseRawQty,
          })
        }
          for (const sg of g.services.values()) {
            const price = Math.round(sg.total)
            if (price <= 0) continue
            const code = serviceCodeByName.get(mapNameKey(sg.title))
            const _sAmt = round5(sg.amount)
            const _rawSvc = sg.fee * _sAmt
            const _svcNonInt = _sAmt > 0 && Math.abs(_rawSvc - price) > 0.001
            const _svcAppQty = _svcNonInt ? 1 : (_sAmt > 0 ? _sAmt : 1)
            const _svcRawQty = _sAmt > 0 ? _sAmt : 1
            appKeys.push({
              ref: null,
              code: (code && String(code).trim()) || sg.title,
              name: sg.title,
              qty: _svcAppQty,
              rawQty: _svcRawQty,
            })
          }
        }

        const problems: string[] = []
        // تعداد خطوط
        if (sepKeys.length !== appKeys.length) {
          problems.push(
            `تعداد اقلام: اخوان ${appKeys.length} / سپیدار ${sepKeys.length}`
          )
        }
        // هر قلم اخوان
        for (const a of appKeys) {
          let hit: any = null
          if (a.ref != null && Number.isFinite(a.ref)) {
            hit = sepKeys.find((s) => !s.used && s.ref === a.ref) || null
          }
          if (!hit && a.code) {
            hit = sepKeys.find((s) => !s.used && s.code && s.code === a.code) || null
          }
          if (!hit && a.name) {
            const aKey = mapNameKey(String(a.name))
            hit =
              sepKeys.find(
                (s) => !s.used && s.title && mapNameKey(s.title) === aKey
              ) || null
          }
          if (!hit) {
            problems.push(
              `کالای اخوان «${a.name}» با کد/رف ${a.ref ?? a.code} در سپیدار نیست`
            )
          } else {
            hit.used = true
            // سپیدار ممکن است quantity را به‌صورت اصلی (فاکتورهای قدیمی) یا
            // نرمال‌شدهٔ ۱ (فاکتورهای جدید) ذخیره کرده باشد؛ اگر با هر کدام
            // مطابقت داشت مغایرت محسوب نمی‌شود.
            const candQty = [a.qty, a.rawQty].filter(
              (v, i, arr) => arr.indexOf(v) === i
            )
            const qtyMismatch = candQty.every(
              (c) => Math.abs(hit.qty - c) > 0.0001
            )
            if (qtyMismatch) {
              problems.push(
                `تعداد «${a.name}»: اخوان ${a.qty} / سپیدار ${hit.qty}`
              )
            }
          }
        }

        if (problems.length) {
          itemDiff.push({
            ...base,
            sepidarInvoiceId: idOf(inv),
            detail: problems.join(" | "),
            akhavanItemCount: appKeys.length,
            sepidarItemCount: sepKeys.length,
          })
        }
      }
    } else if (inv) {
      markableAsSent.push({ ...base, sepidarInvoiceId: idOf(inv) })
      toMark.push({ id: o.id, invoiceId: idOf(inv) })
    }
  }

  // یکتا کردن duplicateها بر اساس شماره
  const dupSeen = new Set<string>()
  const duplicateRows = duplicateInSepidar.filter((r) => {
    const k = String(r.orderNumber)
    if (dupSeen.has(k)) return false
    dupSeen.add(k)
    return true
  })

  const suspicious =
    missingInSepidar.length >= 5 &&
    sentCount > 0 &&
    missingInSepidar.length / sentCount > 0.5

  const codeCheck = await codeCheckPromise

  let applied = false
  let refused: string | null = null

  if (opts.apply) {
    if (suspicious && !opts.force) {
      refused =
        "تعداد فاکتورهای «حذف‌شده» نسبت به کل ارسال‌شده‌ها غیرعادی زیاد است (احتمال خواندن ناقص لیست سپیدار). برای اعمال با اطمینان، force: true بفرستید."
    } else {
      for (const id of toReset) {
        await prisma.order.update({
          where: { id },
          data: {
            sepidarSyncStatus: null,
            sepidarInvoiceId: null,
            sepidarSyncedAt: null,
            sepidarSyncError: null,
            sepidarLastPayload: null,
          },
        })
      }
      for (const m of toMark) {
        await prisma.order.update({
          where: { id: m.id },
          data: {
            sepidarSyncStatus: "SUCCESS",
            sepidarInvoiceId:
              m.invoiceId != null ? String(m.invoiceId) : null,
            sepidarSyncedAt: new Date(),
            sepidarSyncError: null,
          },
        })
      }
      applied = true
    }
  }

  const __result = {
    range: { StartDate, EndDate, days: spanDays },
    sepidarInvoicesRead: sepidarRows.length,
    akhavanInvoicesChecked: orders.length,
    sentChecked: sentCount,
    matchedOk,
    applied,
    refused,
    missingInSepidar: {
      count: missingInSepidar.length,
      rows: missingInSepidar.slice(0, 200),
    },
    markableAsSent: {
      count: markableAsSent.length,
      rows: markableAsSent.slice(0, 200),
    },
    wrongParty: {
      count: wrongParty.length,
      rows: wrongParty.slice(0, 200),
    },
    priceDiff: {
      count: priceDiff.length,
      rows: priceDiff.slice(0, 200),
    },
    dateDiff: {
      count: dateDiff.length,
      rows: dateDiff.slice(0, 200),
    },
    itemDiff: {
      count: itemDiff.length,
      rows: itemDiff.slice(0, 200),
      pending: itemCheckPending,
    },
    numberMismatch: {
      count: numberMismatch.length,
      rows: numberMismatch.slice(0, 200),
    },
    duplicateInSepidar: {
      count: duplicateRows.length,
      rows: duplicateRows.slice(0, 200),
    },
    partyCodeMismatch: {
      count: codeCheck?.mismatches.length ?? 0,
      rows: (codeCheck?.mismatches ?? []).slice(0, 200),
      error: codeCheck
        ? (codeCheck as any).__cold
          ? "کش طرف‌حساب‌ها در حال آماده‌سازی است؛ گزارش کد را چند لحظه دیگر دوباره اجرا کنید"
          : null
        : "خواندن کدهای طرف‌حساب سپیدار ممکن نشد",
    },
  }
  if (!opts.apply && !opts.force) reportCache.set(cacheKey, { at: Date.now(), data: __result })
  return __result
  } finally {
    clearTimeout(__lockTimer)
    g.__reconcileRunning = false
  }
}