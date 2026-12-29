import sql from "mssql"
import { prisma } from "@/lib/prisma"
import { safeDate, tehranDateString, tehranDayStart, tehranYmd } from "@/lib/date"
import { fetchZkPunches } from "./zk"
import { applyThursdayRule, computeWorkedMinutes, isTehranThursday, resolveShift } from "./shift"
import { computeMetricsWithRules } from "./employee-rules"
import { readAttendanceSettings } from "@/lib/attendance-settings"

/**
 * خواندن تردد از دیتابیس دستگاه ساعت‌زنی (TPS / SQL Server)
 * سرور: 192.168.10.89 روی پورت 14330  |  دیتابیس: GBgVKH
 *   (اینستنس DESKTOP-N4TTTU3\TPS است و SQL Browser پورت را به 14330 می‌دهد)
 * جدول لاگ تردد: ACCHECKINOUT  →  ستون‌های Userid و CHECKTIME (میلادی "yyyy/MM/dd HH:mm:ss")
 * جدول تردد پردازش‌شده: Gvkhrooj  →  STID (کد دستگاه)، DATE_ (شمسی yyyymmdd)، TIME_ (HHMM)،
 *   KINDVKH (۱ ورود / ۲ خروج)، isDel
 * جدول پرسنل دستگاه: STUDENTS  →  ستون‌های STID (همان Userid دستگاه)، FNAME، LNAME
 *
 * چرا از هر دو جدول خوانده می‌شود: در ACCHECKINOUT بعضی خروج‌ها (مثلاً خروج‌های عصر) وجود ندارد،
 * ولی همان ترددها در Gvkhrooj ثبت شده‌اند؛ پس ترددهای دو جدول با هم ادغام (بدون تکرار) می‌شوند.
 */
export const tpsConfig = {
  host: process.env.TPS_MSSQL_HOST || "192.168.10.89",
  port: Number(process.env.TPS_MSSQL_PORT || 14330),
  instanceName: process.env.TPS_MSSQL_INSTANCE || "",
  user: process.env.TPS_MSSQL_USER || "sa",
  password: process.env.TPS_MSSQL_PASSWORD || "",
  database: process.env.TPS_MSSQL_DATABASE || "GBgVKH",
  table: process.env.TPS_MSSQL_TABLE || "ACCHECKINOUT",
  columnCode: process.env.TPS_COL_CODE || "Userid",
  /** ستون زمان تردد (میلادی، تاریخ و ساعت با هم) */
  columnPunch: process.env.TPS_COL_PUNCH || "CHECKTIME",
  /** جدول تردد پردازش‌شدهٔ دستگاه (تاریخ شمسی + نوع تردد) */
  processedTable: process.env.TPS_MSSQL_PROCESSED_TABLE || "Gvkhrooj",
  processedCodeColumn: process.env.TPS_COL_PROCESSED_CODE || "STID",
  processedDateColumn: process.env.TPS_COL_PROCESSED_DATE || "DATE_",
  processedTimeColumn: process.env.TPS_COL_PROCESSED_TIME || "TIME_",
  processedKindColumn: process.env.TPS_COL_PROCESSED_KIND || "KINDVKH",
  personTable: process.env.TPS_MSSQL_PERSON_TABLE || "STUDENTS",
  personIdColumn: process.env.TPS_PERSON_ID_COLUMN || "STID",
  personFirstColumn: process.env.TPS_PERSON_FIRST_COLUMN || "FNAME",
  personLastColumn: process.env.TPS_PERSON_LAST_COLUMN || "LNAME",
  deviceName: process.env.TPS_DEVICE_NAME || "دستگاه تردد",
}

export function isTpsConfigured() {
  return !!tpsConfig.password
}

const globalCache = globalThis as unknown as { __tpsPool?: sql.ConnectionPool }

async function getPool(): Promise<sql.ConnectionPool> {
  if (globalCache.__tpsPool?.connected) return globalCache.__tpsPool
  const pool = new sql.ConnectionPool({
    server: tpsConfig.host,
    port: tpsConfig.port,
    ...(tpsConfig.instanceName ? { options: { instanceName: tpsConfig.instanceName } } : {}),
    user: tpsConfig.user,
    password: tpsConfig.password,
    database: tpsConfig.database,
    connectionTimeout: 12_000,
    requestTimeout: 30_000,
    options: {
      encrypt: false,
      trustServerCertificate: true,
      enableArithAbort: true,
      ...(tpsConfig.instanceName ? { instanceName: tpsConfig.instanceName } : {}),
    },
    pool: { max: 2, min: 0, idleTimeoutMillis: 30_000 },
  })
  await pool.connect()
  globalCache.__tpsPool = pool
  return pool
}

async function query<T = any>(text: string, params?: { name: string; value: unknown }[]) {
  const pool = await getPool()
  const request = pool.request()
  for (const p of params || []) request.input(p.name, p.value as any)
  const result = await request.query<T>(text)
  return result.recordset || []
}

/** تقویم شمسی برای تبدیل تاریخ (با Intl تا به تقویم داخلی و منطقهٔ زمانی سرور وابسته نباشد) */
const PERSIAN_DATE_FORMAT = new Intl.DateTimeFormat("en-u-ca-persian", {
  year: "numeric",
  month: "numeric",
  day: "numeric",
  timeZone: "UTC",
})

/** تاریخ شمسی به عدد yyyymmdd (برای دیتابیس‌هایی که تاریخ شمسی عددی ذخیره می‌کنند) */
export function toJalaliInt(value: Date | string): number {
  const d = value instanceof Date ? value : safeDate(value)
  const parts = PERSIAN_DATE_FORMAT.formatToParts(d)
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value || 0)
  return get("year") * 10000 + get("month") * 100 + get("day")
}

/**
 * عدد شمسی روز تقویمی تهران برای یک لحظهٔ زمانی.
 * (تبدیل مستقیم لحظهٔ UTC برای پایان بازه یک روز عقب می‌افتد)
 */
function tehranJalaliInt(value: Date | string): number {
  const { year, month, day } = tehranYmd(value)
  // ظهر همان روز میلادی؛ تا اختلاف منطقهٔ زمانی سرور روی تبدیل شمسی اثر نگذارد
  return toJalaliInt(new Date(Date.UTC(year, month - 1, day, 12, 0, 0)))
}

function ymdToDate(ymd: number): Date | null {
  if (!Number.isFinite(ymd)) return null
  const s = String(Math.trunc(ymd))
  if (s.length < 8) return null
  const y = Number(s.slice(0, 4))
  const m = Number(s.slice(4, 6))
  const d = Number(s.slice(6, 8))
  if (y < 1300 || y > 1600 || m < 1 || m > 12 || d < 1 || d > 31) return null
  const date = safeDate(`${y}/${m}/${d}`)
  date.setHours(0, 0, 0, 0)
  return Number.isNaN(date.getTime()) ? null : date
}

/** HHMM / HHMMSS / "HH:MM" دستگاه را به "HH:mm" تبدیل می‌کند */
export function normalizeDeviceTime(raw: unknown): string | null {
  if (raw == null) return null
  if (raw instanceof Date) {
    const h = raw.getHours()
    const m = raw.getMinutes()
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`
  }
  let s = String(raw).trim()
  if (!s) return null
  if (s.includes(":")) {
    const [h, m] = s.split(":")
    const hh = Number(h)
    const mm = Number(m)
    if (!Number.isFinite(hh) || !Number.isFinite(mm)) return null
    if (hh > 23 || mm > 59) return null
    return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`
  }
  const digits = s.replace(/\D/g, "")
  if (!digits) return null
  const base = digits.length >= 5 ? digits.slice(0, digits.length - 2) : digits
  const padded = base.padStart(4, "0").slice(-4)
  const hh = Number(padded.slice(0, 2))
  const mm = Number(padded.slice(2, 4))
  if (hh > 23 || mm > 59) return null
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`
}

function minutesBetween(a?: string | null, b?: string | null) {
  if (!a || !b) return null
  const [ah, am] = a.split(":").map(Number)
  const [bh, bm] = b.split(":").map(Number)
  if ([ah, am, bh, bm].some((n) => Number.isNaN(n))) return null
  const diff = bh * 60 + bm - (ah * 60 + am)
  return diff > 0 ? diff : null
}

export type TpsPunch = {
  code: string
  date: Date
  time: string | null
  /** ۱ ورود، ۲ خروج (فقط در جدول پردازش‌شدهٔ دستگاه مشخص است) */
  kind?: 1 | 2 | null
}

/** وضعیت اتصال و ساختار جدول — برای عیب‌یابی بدون نمایش رمز */
export async function probeTps() {
  const columns = await query<{ COLUMN_NAME: string; DATA_TYPE: string }>(
    `SELECT COLUMN_NAME, DATA_TYPE FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_NAME = @table ORDER BY ORDINAL_POSITION`,
    [{ name: "table", value: tpsConfig.table }]
  )
  const rows = await query(
    `SELECT TOP 5 * FROM [dbo].[${tpsConfig.table}] ORDER BY [${tpsConfig.columnPunch}] DESC`
  )
  const count = await query<{ c: number }>(`SELECT COUNT(*) AS c FROM [dbo].[${tpsConfig.table}]`)
  return {
    server: `${tpsConfig.host}:${tpsConfig.port}`,
    database: tpsConfig.database,
    table: tpsConfig.table,
    columns: columns.map((c) => `${c.COLUMN_NAME} (${c.DATA_TYPE})`),
    totalRows: count[0]?.c ?? 0,
    sample: rows.map((r) => {
      const out: Record<string, unknown> = {}
      for (const [k, v] of Object.entries(r as Record<string, unknown>)) {
        out[k] = v instanceof Date ? v.toISOString() : v
      }
      return out
    }),
  }
}

/** فهرست پرسنل ثبت‌شده روی دستگاه: کد دستگاه ← نام */
export async function fetchTpsUsers(): Promise<Map<string, string>> {
  const map = new Map<string, string>()
  try {
    const rows = await query<Record<string, unknown>>(
      `SELECT [${tpsConfig.personIdColumn}] AS code,
              [${tpsConfig.personFirstColumn}] AS fname,
              [${tpsConfig.personLastColumn}] AS lname
       FROM [dbo].[${tpsConfig.personTable}]`
    )
    for (const row of rows) {
      const code = String(row.code ?? "").trim()
      if (!code) continue
      const name = `${String(row.fname ?? "").trim()} ${String(row.lname ?? "").trim()}`.trim()
      map.set(code, name)
    }
  } catch {
    // جدول پرسنل دستگاه اجباری نیست؛ فقط برای نمایش نام در گزارش خطا استفاده می‌شود
  }
  return map
}

/**
 * خواندن ترددهای جدول پردازش‌شدهٔ دستگاه (Gvkhrooj).
 * این جدول خروج‌هایی را هم دارد که در ACCHECKINOUT ثبت نشده‌اند و نوع تردد (ورود/خروج) را مشخص می‌کند.
 */
export async function fetchTpsProcessedPunches(
  from: Date | string,
  to: Date | string
): Promise<TpsPunch[]> {
  const text = `
    SELECT [${tpsConfig.processedCodeColumn}] AS code,
           [${tpsConfig.processedDateColumn}] AS day,
           [${tpsConfig.processedTimeColumn}] AS time,
           [${tpsConfig.processedKindColumn}] AS kind
    FROM [dbo].[${tpsConfig.processedTable}]
    WHERE RTRIM([${tpsConfig.processedDateColumn}]) >= @from
      AND RTRIM([${tpsConfig.processedDateColumn}]) <= @to
      AND ISNULL(isDel, 0) = 0
  `
  const rows = await query<{ code: unknown; day: unknown; time: unknown; kind: unknown }>(text, [
    { name: "from", value: String(tehranJalaliInt(from)) },
    { name: "to", value: String(tehranJalaliInt(to)) },
  ])

  const punches: TpsPunch[] = []
  for (const row of rows) {
    const code = String(row.code ?? "").trim()
    if (!code) continue
    const digits = String(row.day ?? "").replace(/\D/g, "")
    // ردیف‌های قدیمی با تاریخ غیراستاندارد (مثل «200104») نادیده گرفته می‌شوند
    if (digits.length !== 8) continue
    const date = ymdToDate(Number(digits))
    if (!date) continue
    const time = normalizeDeviceTime(row.time)
    if (!time) continue
    const kind = Number(row.kind) === 1 ? 1 : Number(row.kind) === 2 ? 2 : null
    punches.push({ code, date: tehranDayStart(date), time, kind })
  }
  return punches
}

/** خواندن ترددهای خام ACCHECKINOUT یک بازه — مرز روزها به وقت تهران محاسبه می‌شود */
async function fetchTpsRawPunches(from: Date | string, to: Date | string): Promise<TpsPunch[]> {
  const text = `
    SELECT [${tpsConfig.columnCode}] AS code,
           [${tpsConfig.columnPunch}] AS punch
    FROM [dbo].[${tpsConfig.table}]
    WHERE [${tpsConfig.columnPunch}] >= @from AND [${tpsConfig.columnPunch}] <= @to
    ORDER BY [${tpsConfig.columnPunch}] ASC
  `
  const rows = await query<{ code: unknown; punch: unknown }>(text, [
    { name: "from", value: `${tehranDateString(from)} 00:00:00` },
    { name: "to", value: `${tehranDateString(to)} 23:59:59` },
  ])

  const punches: TpsPunch[] = []
  for (const row of rows) {
    const code = String(row.code ?? "").trim()
    if (!code) continue
    const parsed = parsePunch(row.punch)
    if (!parsed) continue
    punches.push({ code, date: tehranDayStart(parsed.day), time: parsed.time, kind: null })
  }
  return punches
}

const punchKey = (p: TpsPunch) => `${p.code}|${p.date.getTime()}|${p.time ?? ""}`

/**
 * خواندن همهٔ ترددهای یک بازه از سه منبع و ادغام بدون تکرار:
 *   ۱) جدول پردازش‌شدهٔ دستگاه (Gvkhrooj) — اولویت اول، چون نوع تردد (ورود/خروج) را دارد
 *   ۲) جدول خام دستگاه در دیتابیس TPS (ACCHECKINOUT)
 *   ۳) خود دستگاه به‌صورت مستقیم (تا حتی وقتی برنامهٔ قدیمی اجرا نشده، ترددها بیایند)
 */
export async function fetchTpsPunchesDetailed(
  from: Date | string,
  to: Date | string
): Promise<{ punches: TpsPunch[]; livePunches: number }> {
  const [processed, raw, live] = await Promise.all([
    // نبود یک جدول نباید کل دریافت را متوقف کند
    fetchTpsProcessedPunches(from, to).catch(() => [] as TpsPunch[]),
    fetchTpsRawPunches(from, to).catch(() => [] as TpsPunch[]),
    // خطای اتصال به دستگاه هم نباید سینک دیتابیس را خراب کند
    fetchZkPunches(from, to).catch((e: unknown) => {
      console.error(
        "[hr/tps] خواندن مستقیم از دستگاه انجام نشد:",
        e instanceof Error ? e.message : e
      )
      return [] as TpsPunch[]
    }),
  ])

  const byKey = new Map<string, TpsPunch>()
  for (const p of processed) byKey.set(punchKey(p), p)
  for (const p of raw) {
    const k = punchKey(p)
    if (!byKey.has(k)) byKey.set(k, p)
  }
  for (const p of live) {
    const k = punchKey(p)
    if (!byKey.has(k)) byKey.set(k, p)
  }

  const punches = [...byKey.values()].sort((a, b) => {
    const d = a.date.getTime() - b.date.getTime()
    if (d !== 0) return d
    return (a.time ?? "").localeCompare(b.time ?? "")
  })

  return { punches, livePunches: live.length }
}

/** فهرست ترددهای یک بازه (بدون آمار خواندن مستقیم) */
export async function fetchTpsPunches(from: Date | string, to: Date | string): Promise<TpsPunch[]> {
  return (await fetchTpsPunchesDetailed(from, to)).punches
}

/**
 * زمان تردد دستگاه را به روز (میلادی yyyy/mm/dd) و ساعت تبدیل می‌کند.
 * حالت رایج: "2026/12/05 09:37:08" — حالت قدیمی: 14040101 + "0937"
 */
function parsePunch(raw: unknown): { day: string; time: string | null } | null {
  if (raw == null) return null
  if (raw instanceof Date) {
    if (Number.isNaN(raw.getTime())) return null
    return { day: tehranDateString(raw), time: normalizeDeviceTime(raw) }
  }
  const s = String(raw).trim()
  if (!s) return null

  const gregorian = s.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})(?:[ T](\d{1,2}):(\d{2}))?/)
  if (gregorian) {
    const [, y, m, d, hh, mm] = gregorian
    const month = Number(m)
    const day = Number(d)
    if (month < 1 || month > 12 || day < 1 || day > 31) return null
    const dayText = `${Number(y)}/${String(month).padStart(2, "0")}/${String(day).padStart(2, "0")}`
    const time =
      hh != null && mm != null && Number(hh) < 24 && Number(mm) < 60
        ? `${String(Number(hh)).padStart(2, "0")}:${mm}`
        : null
    return { day: dayText, time }
  }

  const digits = s.replace(/\D/g, "")
  if (digits.length >= 8) {
    const jDate = ymdToDate(Number(digits.slice(0, 8)))
    if (!jDate) return null
    return { day: tehranDateString(jDate), time: normalizeDeviceTime(digits.slice(8)) }
  }
  return null
}

export type TpsSyncResult = {
  success: boolean
  from: string
  to: string
  devicePunches: number
  /** تعداد ترددهایی که مستقیم از خود دستگاه خوانده شد */
  deviceLive: number
  matchedPunches: number
  days: number
  created: number
  updated: number
  unmatchedCodes: string[]
  invalidTimes: number
  dryRun: boolean
  preview?: {
    code: string
    name?: string
    date: string
    checkIn: string | null
    checkOut: string | null
    workMinutes: number | null
  }[]
}

/** ترددهای دستگاه را در AttendanceLog ثبت/به‌روزرسانی می‌کند (بدون حذف داده) */
export async function syncTpsAttendance(options: {
  from: Date | string
  to: Date | string
  dryRun?: boolean
}): Promise<TpsSyncResult> {
  const { from, to, dryRun = false } = options
  const { punches, livePunches } = await fetchTpsPunchesDetailed(from, to)

  const employees = await prisma.employee.findMany({
    where: { isActive: true },
    select: {
      id: true,
      personnelCode: true,
      deviceCode: true,
      displayName: true,
      // برای محاسبهٔ تأخیر/اضافه‌کار بر اساس شیفت همان پرسنل
      shiftName: true,
      // تنظیمات فردی (سقف اضافه‌کار، حد آستانهٔ تأخیر، ...)
      rules: true,
    },
  })

  // تعریف شیفت‌ها؛ اگر جدول شیفت هنوز ساخته/پر نشده باشد، سینک متوقف نمی‌شود
  const shiftList = await prisma.shift.findMany({ where: { isActive: true } }).catch(() => [])
  const byDeviceCode = new Map<string, (typeof employees)[number]>()
  for (const emp of employees) {
    if (emp.deviceCode) byDeviceCode.set(String(emp.deviceCode).trim(), emp)
    // اگر کد دستگاه خالی بود، کد پرسنلی هم پذیرفته می‌شود
    if (!emp.deviceCode) byDeviceCode.set(String(emp.personnelCode).trim(), emp)
  }

  const invalidTimes = punches.filter((p) => !p.time).length

  // گروه‌بندی بر اساس پرسنل و روز
  const groups = new Map<
    string,
    {
      employee: (typeof employees)[number]
      date: Date
      times: { raw: string | null; minutes: number | null; kind: 1 | 2 | null }[]
    }
  >()

  const unmatched = new Set<string>()
  let matchedPunches = 0

  for (const p of punches) {
    const employee = byDeviceCode.get(p.code)
    if (!employee) {
      unmatched.add(p.code)
      continue
    }
    matchedPunches++
    const key = `${employee.id}|${p.date.getTime()}`
    const existing = groups.get(key)
    const entry = { raw: p.time, minutes: null as number | null, kind: p.kind ?? null }
    if (p.time) entry.minutes = Number(p.time.split(":")[0]) * 60 + Number(p.time.split(":")[1])
    if (existing) existing.times.push(entry)
    else groups.set(key, { employee, date: p.date, times: [entry] })
  }

  const result: TpsSyncResult = {
    success: true,
    from: tehranDateString(from),
    to: tehranDateString(to),
    devicePunches: punches.length,
    deviceLive: livePunches,
    matchedPunches,
    days: groups.size,
    created: 0,
    updated: 0,
    unmatchedCodes: [...unmatched].sort(),
    invalidTimes,
    dryRun,
  }

  // نام پرسنل دستگاه برای کدهایی که در نرم‌افزار پرسنل متناظر ندارند
  if (result.unmatchedCodes.length) {
    const users = await fetchTpsUsers()
    result.unmatchedCodes = result.unmatchedCodes.map((code) =>
      users.get(code) ? `${code} (${users.get(code)})` : code
    )
  }

  const preview: NonNullable<TpsSyncResult["preview"]> = []
  const attSettings = await readAttendanceSettings()

  for (const group of groups.values()) {
    const sorted = group.times
      .filter((t) => t.raw && t.minutes != null)
      .sort((a, b) => (a.minutes as number) - (b.minutes as number))
    if (sorted.length === 0) continue

    // حذف تردد تکراری: اگر کسی دوبار پشت سر هم انگشت بزند، فقط تردد اول می‌ماند
    let valid = sorted
    if (attSettings.dedupeEnabled && attSettings.dedupeGapMinutes > 0) {
      const gap = attSettings.dedupeGapMinutes
      const kept: typeof sorted = []
      for (const t of sorted) {
        const last = kept[kept.length - 1]
        if (last && (t.minutes as number) - (last.minutes as number) < gap) continue
        kept.push(t)
      }
      valid = kept
    }

    const fmt = (mins: number) =>
      `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`

    // فهرست ترددهای روز برای نمایش در گزارش (هر چرخهٔ ورود-خروج)
    const hasKind = valid.some((t) => t.kind != null)
    const punchPairs: string[] = []
    if (hasKind) {
      let currentIn: number | null = null
      for (const t of valid) {
        if (t.kind === 2) {
          if (currentIn != null) {
            punchPairs.push(`${fmt(currentIn)}–${fmt(t.minutes as number)}`)
            currentIn = null
          } else {
            punchPairs.push(`–${fmt(t.minutes as number)}`)
          }
        } else {
          if (currentIn != null) punchPairs.push(fmt(currentIn))
          currentIn = t.minutes as number
        }
      }
      if (currentIn != null) punchPairs.push(fmt(currentIn))
    } else {
      for (let j = 0; j < valid.length; j += 2) {
        const a = valid[j]
        const b = valid[j + 1]
        punchPairs.push(
          b
            ? `${fmt(a.minutes as number)}–${fmt(b.minutes as number)}`
            : fmt(a.minutes as number)
        )
      }
    }
    const punches = punchPairs.length ? punchPairs.join("، ") : null

    // نوع تردد (۱ ورود / ۲ خروج) از جدول پردازش‌شدهٔ دستگاه؛ اگر نبود، اولین/آخرین تردد روز
    const ins = valid.filter((t) => t.kind !== 2)
    const outs = valid.filter((t) => t.kind === 2)
    // وقتی روز فقط یک تردد دارد و در نیمهٔ دوم روز است (مثل کسی که ورودش ثبت نشده)،
    // همان یک تردد «خروج» است نه «ورود».
    const singleEvening =
      valid.length === 1 && outs.length === 0 && (valid[0].minutes as number) >= 12 * 60
    const inPunch = ins[0] ?? valid[0]
    const outPunch = outs.length
      ? outs[outs.length - 1]
      : valid.length > 1
        ? valid[valid.length - 1]
        : null
    const checkIn = singleEvening ? null : fmt(inPunch.minutes as number)
    // خروج فقط وقتی معتبر است که بعد از ورود باشد
    const checkOut = singleEvening
      ? fmt(valid[0].minutes as number)
      : outPunch && (outPunch.minutes as number) > (inPunch.minutes as number)
        ? fmt(outPunch.minutes as number)
        : null
    // group.date خودش لحظهٔ آغاز روز به وقت تهران است
    const dayStart = new Date(group.date)
    const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000 - 1)

    // شیفت پرسنل (فیلد «شیفت» در کارت پرسنل) مبنای تأخیر، تعجیل خروج، اضافه‌کار و کسر ناهار است.
    // پنجشنبه‌ها قاعدهٔ ثابت دارد: شروع مثل بقیه روزها، پایان ۱۳:۰۰، بعد از آن اضافه‌کار.
    const baseShift = resolveShift(shiftList, group.employee.shiftName)
    const shift = baseShift && isTehranThursday(dayStart) ? applyThursdayRule(baseShift) : baseShift
    // کارکرد = حضور منهای بازهٔ ناهار تعریف‌شده در شیفت
    const rawWorkMinutes = minutesBetween(checkIn, checkOut)
    const workMinutes =
      shift && rawWorkMinutes != null
        ? computeWorkedMinutes(shift, checkIn, checkOut)
        : rawWorkMinutes

    if (dryRun) {
      preview.push({
        code: group.employee.personnelCode,
        name: group.employee.displayName,
        date: tehranDateString(dayStart),
        checkIn,
        checkOut,
        workMinutes,
      })
      continue
    }

    const existing = await prisma.attendanceLog.findFirst({
      where: { employeeId: group.employee.id, date: { gte: dayStart, lte: dayEnd } },
      orderBy: { createdAt: "asc" },
    })

        // ثبت دستی (مرخصی/ورود/خروج) نباید توسط سینک دستگاه پاک یا بازنویسی شود.
    const hasManualLeave = !!existing?.leaveType
    const legacyManual = existing?.source === "MANUAL"
    const existingManualIn =
      !!existing?.checkInManual || (legacyManual && !!existing?.checkIn)
    const existingManualOut =
      !!existing?.checkOutManual || (legacyManual && !!existing?.checkOut)

    const useExistingIn = existingManualIn && existing?.checkIn != null
    const mergedCheckIn = useExistingIn
      ? existing!.checkIn
      : checkIn ?? existing?.checkIn ?? null
    const mergedCheckInManual = useExistingIn

    const useExistingOut = hasManualLeave
      ? existing?.checkOut != null
      : existingManualOut && existing?.checkOut != null
    const mergedCheckOut = useExistingOut
      ? existing!.checkOut
      : checkOut ?? existing?.checkOut ?? null
    const mergedCheckOutManual = useExistingOut
      ? existingManualOut
      : false

    const bothPresent = !!mergedCheckIn && !!mergedCheckOut
    const mergedWorkMinutes = bothPresent
      ? shift
        ? computeWorkedMinutes(shift, mergedCheckIn, mergedCheckOut)
        : minutesBetween(mergedCheckIn, mergedCheckOut)
      : existing?.workMinutes ?? null
    // تأخیر فقط به ورود نیاز دارد و تعجیل فقط به خروج؛ پس حتی وقتی فقط یکی از ترددها ثبت شده باشد
    // هم باید محاسبه شود. قبلاً فقط وقتی هر دو تردد بودند محاسبه می‌شد و تأخیر/تعجیل null می‌ماند.
    const mergedMetrics =
      shift && (mergedCheckIn || mergedCheckOut)
        ? computeMetricsWithRules(shift, group.employee.rules, mergedCheckIn, mergedCheckOut)
        : null

    // تنظیمات فردی پرسنل روی نتیجهٔ شیفت اعمال می‌شود (اگر ثبت نشده باشد، فقط شیفت)
    const metrics = mergedMetrics
    const shiftData = {
      shiftName: shift?.name ?? group.employee.shiftName ?? existing?.shiftName ?? null,
      delayMinutes:
        metrics?.delayMinutes ?? existing?.delayMinutes ?? null,
      earlyMinutes:
        metrics?.earlyMinutes ?? existing?.earlyMinutes ?? null,
      overtimeMin:
        metrics?.overtimeMin ?? existing?.overtimeMin ?? null,
    }

    const hasManual = hasManualLeave || mergedCheckInManual || mergedCheckOutManual
    const mergedSource = hasManual ? existing?.source || "MANUAL" : "DEVICE"

    if (existing) {
      await prisma.attendanceLog.update({
        where: { id: existing.id },
        data: {
          checkIn: mergedCheckIn,
          checkOut: mergedCheckOut,
          punches: punches ?? existing?.punches ?? null,
          checkInManual: mergedCheckInManual,
          checkOutManual: mergedCheckOutManual,
          workMinutes: mergedWorkMinutes,
          deviceName: tpsConfig.deviceName,
          source: mergedSource,
          ...shiftData,
        },
      })
      result.updated++
    } else {
      await prisma.attendanceLog.create({
        data: {
          employeeId: group.employee.id,
          date: dayStart,
          checkIn,
          checkOut,
          punches,
          checkInManual: false,
          checkOutManual: false,
          workMinutes,
          deviceName: tpsConfig.deviceName,
          source: "DEVICE",
          ...shiftData,
        },
      })
      result.created++
    }
  }

  if (dryRun) result.preview = preview.slice(0, 20)
  return result
}
