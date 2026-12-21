import fs from "fs"
import path from "path"
import { sepidarGet } from "./client"

/**
 * کش پایدار اقلام فاکتورهای سپیدار (GetInvoice).
 * خواندن اقلام برای هر فاکتور یک درخواست جداست و برای ۴۵ روز حدود ۸۰۰ درخواست
 * می‌شود (~۴ دقیقه). پس نتیجه‌ها روی دیسک ذخیره می‌شوند تا فقط یک‌بار خوانده
 * شوند و اجراهای بعدی (حتی بعد از ری‌استارت) سریع باشند.
 */

type Entry = { at: number; data: any }

type Store = {
  entries: Record<string, Entry>
  loaded: boolean
  dirty: boolean
  saveTimer: any
  inflight: Set<string>
  bgRunning: boolean
}

const TTL_MS = 7 * 24 * 60 * 60_000 // ۷ روز
const FOREGROUND_BUDGET_MS = 15_000 // حداکثر انتظار درخواست گزارش
const CONCURRENCY = 4

const store: Store = ((globalThis as any).__sepidarInvoiceDetailsStore ??= {
  entries: {},
  loaded: false,
  dirty: false,
  saveTimer: null,
  inflight: new Set<string>(),
  bgRunning: false,
} as Store)

function cacheFile() {
  return path.join(process.cwd(), "data", "sepidar-invoice-details.json")
}

function load() {
  if (store.loaded) return
  store.loaded = true
  try {
    const raw = fs.readFileSync(cacheFile(), "utf8")
    const obj = JSON.parse(raw)
    if (obj && typeof obj === "object") store.entries = obj
  } catch {
    // فایل هنوز ساخته نشده
  }
}

function persistNow() {
  if (!store.dirty) return
  store.dirty = false
  try {
    const file = cacheFile()
    const dir = path.dirname(file)
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
    const tmp = file + ".tmp"
    fs.writeFileSync(tmp, JSON.stringify(store.entries))
    fs.renameSync(tmp, file)
  } catch (e) {
    console.error("ذخیرهٔ کش اقلام فاکتور:", e)
    store.dirty = true
  }
}

function schedulePersist() {
  if (store.saveTimer) return
  store.saveTimer = setTimeout(() => {
    store.saveTimer = null
    persistNow()
  }, 3000)
  // در تایمر بعدی هم دوباره نوشته می‌شود؛ نیازی به جلوگیری از خروج نیست
  if (store.saveTimer?.unref) store.saveTimer.unref()
}

export function getCachedInvoiceDetail(id: string): any | null {
  load()
  const e = store.entries[id]
  if (!e) return null
  if (!e.data) return null
  if (Date.now() - (e.at || 0) > TTL_MS) return null
  return e.data
}

async function runFetch(ids: string[], deadlineAt: number | null) {
  let cursor = 0
  const workers = Array.from(
    { length: Math.min(CONCURRENCY, ids.length) },
    async () => {
      while (cursor < ids.length) {
        if (deadlineAt != null && Date.now() >= deadlineAt) return
        const id = ids[cursor++]
        if (getCachedInvoiceDetail(id)) continue
        if (store.inflight.has(id)) continue
        store.inflight.add(id)
        try {
          const single = await sepidarGet(
            "/api/sepidar/v1/Sales/GetInvoice",
            { InvoiceId: id },
            {}
          )
          if (single && typeof single === "object") {
            load()
            store.entries[id] = { at: Date.now(), data: single }
            store.dirty = true
            schedulePersist()
          }
        } catch (e) {
          console.error("reconcile GetInvoice:", e)
        } finally {
          store.inflight.delete(id)
        }
      }
    }
  )
  await Promise.all(workers)
}

/**
 * اقلامِ فاکتورهای داده‌شده را تا سقف بودجهٔ زمانی می‌خواند؛ بقیه در پس‌زمینه
 * ادامه پیدا می‌کند تا اجرای بعدی سریع باشد. خروجی: تعداد فاکتورهای در انتظار.
 */
export async function prefetchInvoiceDetails(
  ids: string[],
  budgetMs: number = FOREGROUND_BUDGET_MS
): Promise<number> {
  load()
  const missing = ids.filter(
    (id) => !getCachedInvoiceDetail(id) && !store.inflight.has(id)
  )
  if (missing.length === 0) return 0

  await runFetch(missing, Date.now() + budgetMs)

  const stillMissing = ids.filter((id) => !getCachedInvoiceDetail(id))
  if (stillMissing.length > 0 && !store.bgRunning) {
    store.bgRunning = true
    runFetch(stillMissing, null)
      .catch(() => {})
      .finally(() => {
        store.bgRunning = false
        persistNow()
      })
  }
  return ids.filter((id) => !getCachedInvoiceDetail(id)).length
}
