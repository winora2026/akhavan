import ZKLib from "node-zklib"
import { tehranDayStart } from "@/lib/date"
import type { TpsPunch } from "./tps"

/**
 * خواندن مستقیم تردد از خود دستگاه ساعت‌زنی (ZKTeco، پروتکل TCP روی پورت 4370)
 *
 * چرا لازم است: ترددها در حالت عادی با برنامهٔ قدیمی (VKH) از دستگاه خوانده و در
 * دیتابیس TPS تبدیل می‌شوند. اگر آن برنامه اجرا نشود، تردد جدید وارد TPS نمی‌شود.
 * این ماژول همان لاگ دستگاه را مستقیم می‌خواند تا اخوان به آن برنامه وابسته نباشد.
 *
 * ⚠ فقط خواندن: هیچ دستوری برای حذف یا پاک‌کردن لاگ دستگاه فرستاده نمی‌شود.
 * دستگاه حدود ۱۰۰٬۰۰۰ تردد ظرفیت دارد و تا وقتی از خود دستگاه پاک نشود، داده از دست نمی‌رود.
 *
 * تنظیمات با متغیرهای محیطی (اختیاری):
 *   TPS_DEVICE_IP         پیش‌فرض 192.168.10.202
 *   TPS_DEVICE_PORT       پیش‌فرض 4370
 *   TPS_DEVICE_TIMEOUT_MS پیش‌فرض 25000
 *   TPS_DEVICE_DIRECT=0   خواندن مستقیم خاموش شود (فقط دیتابیس TPS خوانده شود)
 *   TPS_DEVICE_INPORT     پورت محلی حالت UDP (پیش‌فرض 5200)
 */
export const zkConfig = {
  ip: process.env.TPS_DEVICE_IP || "192.168.10.202",
  port: Number(process.env.TPS_DEVICE_PORT || 4370),
  timeoutMs: Number(process.env.TPS_DEVICE_TIMEOUT_MS || 25_000),
  inport: Number(process.env.TPS_DEVICE_INPORT || 5200),
  enabled: process.env.TPS_DEVICE_DIRECT !== "0",
}

/** اختلاف ساعت تهران با UTC — ساعت داخلی دستگاه به وقت تهران تنظیم شده است */
const TEHRAN_OFFSET_MS = (3 * 60 + 30) * 60_000

const pad = (n: number) => String(n).padStart(2, "0")

/**
 * تبدیل یک رکورد خام دستگاه به تردد.
 * node-zklib زمان دستگاه را از اجزای ساعت دستگاه با سازندهٔ محلی Date می‌سازد؛
 * پس getFullYear/getHours همان ساعت دیواری دستگاه است و به منطقهٔ زمانی سرور وابسته نیست.
 */
export function recordToPunch(record: {
  deviceUserId?: unknown
  recordTime?: unknown
}): TpsPunch | null {
  const code = String(record.deviceUserId ?? "").trim()
  if (!code) return null
  const t = record.recordTime
  if (!(t instanceof Date) || Number.isNaN(t.getTime())) return null

  const year = t.getFullYear()
  const month = t.getMonth() + 1
  const day = t.getDate()
  const hour = t.getHours()
  const minute = t.getMinutes()
  if (year < 2000 || year > 2100) return null

  // ساعت دیواری دستگاه (تهران) → لحظهٔ واقعی، تا مرز روزها مثل بقیهٔ سینک باشد
  const instant = new Date(Date.UTC(year, month - 1, day, hour, minute, 0) - TEHRAN_OFFSET_MS)
  return { code, date: tehranDayStart(instant), time: `${pad(hour)}:${pad(minute)}`, kind: null }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** چند بار تلاش برای خواندن سالم دستگاه (بعضی وقت‌ها اولین خواندن ناهم‌تراز برمی‌گردد) */
const MAX_ATTEMPTS = 3

/**
 * کش آخرین خواندن موفق دستگاه در حافظهٔ همین پروسه.
 * دستگاه با این پروتکل «فقط رکوردهای جدید» نمی‌دهد و همیشه کل لاگ را می‌فرستد؛
 * پس هر بار اول شمارندهٔ لاگ دستگاه خوانده می‌شود (یک بستهٔ کوچک) و اگر تغییری نکرده
 * باشد، همان نتیجهٔ قبلی استفاده می‌شود و هیچ خواندن سنگینی انجام نمی‌شود.
 */
type ZkCache = { key: string; logCounts: number; punches: TpsPunch[] }
const cacheHolder = globalThis as unknown as { __zkAttendanceCache?: ZkCache }

/** فقط شمارندهٔ لاگ دستگاه را می‌خواند؛ در صورت خطا null */
async function readDeviceLogCount(): Promise<number | null> {
  const zk = new ZKLib(zkConfig.ip, zkConfig.port, zkConfig.timeoutMs, zkConfig.inport)
  try {
    await zk.createSocket()
    const info = await zk.getInfo()
    return Number.isFinite(info?.logCounts) ? info.logCounts : null
  } catch {
    return null
  } finally {
    try {
      await zk.disconnect()
    } catch {
      // نادیده گرفتن خطای قطع اتصال
    }
  }
}

/**
 * خواندن ترددهای دستگاه در بازهٔ روزهای تهران.
 * اگر لاگ ناهم‌تراز یا ناقص خوانده شود (کد خالی یا تاریخ نامعتبر)، دوباره تلاش می‌کند
 * و در نهایت به‌جای ثبت دادهٔ خراب، خطا می‌دهد تا سینک با دیتابیس TPS ادامه پیدا کند.
 */
export async function fetchZkPunches(
  from: Date | string,
  to: Date | string,
  options: { force?: boolean } = {}
): Promise<TpsPunch[]> {
  if (!zkConfig.enabled) return []

  const startMs = tehranDayStart(from).getTime()
  const endMs = tehranDayStart(to).getTime()
  const inRange = (list: TpsPunch[]) =>
    list.filter((p) => {
      const t = p.date.getTime()
      return t >= startMs && t <= endMs
    })

  const cacheKey = `${zkConfig.ip}:${zkConfig.port}`
  const cached = cacheHolder.__zkAttendanceCache
  if (cached && cached.key === cacheKey && !options.force) {
    const currentCount = await readDeviceLogCount()
    if (currentCount != null && currentCount === cached.logCounts) {
      // تردد جدیدی روی دستگاه ثبت نشده؛ همان نتیجهٔ خواندن قبلی کافی است
      return inRange(cached.punches)
    }
  }

  let lastError = ""
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const zk = new ZKLib(zkConfig.ip, zkConfig.port, zkConfig.timeoutMs, zkConfig.inport)
    try {
      // در بعضی مدل‌ها مقدار برگشتی false است ولی اتصال برقرار می‌شود
      await zk.createSocket()
      // مکث کوتاه تا دستگاه آمادهٔ ارسال لاگ شود
      await sleep(150)
      const info = await zk.getInfo().catch(() => null)
      const res = await zk.getAttendances()
      const rows = res?.data ?? []

      const punches: TpsPunch[] = []
      for (const row of rows) {
        const punch = recordToPunch(row)
        if (punch) punches.push(punch)
      }

      // اعتبارسنجی: تقریباً همهٔ رکوردها باید معتبر باشند و تعدادشان با حافظهٔ دستگاه بخواند
      const expected = info?.logCounts ?? 0
      const aligned =
        rows.length > 0 &&
        punches.length >= Math.ceil(rows.length * 0.9) &&
        (expected === 0 || rows.length >= Math.floor(expected * 0.95))

      if (aligned) {
        cacheHolder.__zkAttendanceCache = {
          key: cacheKey,
          logCounts: expected || rows.length,
          punches,
        }
        return inRange(punches)
      }
      lastError = `لاگ ناهم‌تراز خوانده شد (${punches.length}/${rows.length})`
    } catch (e) {
      lastError = e instanceof Error ? e.message : String(e)
    } finally {
      // اتصال به دستگاه باز نماند تا برنامهٔ قدیمی هم بتواند وصل شود
      try {
        await zk.disconnect()
      } catch {
        // نادیده گرفتن خطای قطع اتصال
      }
    }
    await sleep(700)
  }

  throw new Error(`خواندن مستقیم از دستگاه ممکن نشد: ${lastError || "خطای نامشخص"}`)
}
