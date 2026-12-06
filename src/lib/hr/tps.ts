import sql from "mssql"
import DateObject from "react-date-object"
import persian from "react-date-object/calendars/persian"
import persian_fa from "react-date-object/locales/persian_fa"
import { prisma } from "@/lib/prisma"
import { safeDate } from "@/lib/date"

/**
 * خواندن تردد از دیتابیس دستگاه ساعت‌زنی (TPS / SQL Server)
 * سرور: 192.168.10.89 روی پورت 14330  |  دیتابیس: GBgVKH
 *   (اینستنس DESKTOP-N4TTTU3\TPS است و SQL Browser پورت را به 14330 می‌دهد)
 * جدول لاگ تردد: ACCHECKINOUT  →  ستون‌های Userid و CHECKTIME (میلادی "yyyy/MM/dd HH:mm:ss")
 * جدول پرسنل دستگاه: STUDENTS  →  ستون‌های STID (همان Userid دستگاه)، FNAME، LNAME
 * نکته: در جدول قدیمی Gvkhrooj ستون KINDVKH «نوع تردد» (۱ ورود / ۲ خروج) است، نه کد پرسنل.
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

/** تاریخ شمسی به عدد yyyymmdd (برای دیتابیس‌هایی که تاریخ شمسی عددی ذخیره می‌کنند) */
export function toJalaliInt(value: Date | string): number {
  const d = value instanceof Date ? value : safeDate(value)
  const o = new DateObject({ date: d, calendar: persian, locale: persian_fa })
  return Number(o.year) * 10000 + Number(o.month.number) * 100 + Number(o.day)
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

/** "yyyy/MM/dd HH:mm:ss" برای مقایسهٔ متنی با ستون CHECKTIME */
function toSqlDateTime(date: Date, endOfDay = false): string {
  const p = (n: number) => String(n).padStart(2, "0")
  const day = `${date.getFullYear()}/${p(date.getMonth() + 1)}/${p(date.getDate())}`
  return endOfDay ? `${day} 23:59:59` : `${day} 00:00:00`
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

/** خواندن ترددهای خام یک بازه (تاریخ‌های ورودی میلادی هستند) */
export async function fetchTpsPunches(from: Date | string, to: Date | string): Promise<TpsPunch[]> {
  const fromDate = safeDate(from)
  const toDate = safeDate(to)
  const text = `
    SELECT [${tpsConfig.columnCode}] AS code,
           [${tpsConfig.columnPunch}] AS punch
    FROM [dbo].[${tpsConfig.table}]
    WHERE [${tpsConfig.columnPunch}] >= @from AND [${tpsConfig.columnPunch}] <= @to
    ORDER BY [${tpsConfig.columnPunch}] ASC
  `
  const rows = await query<{ code: unknown; punch: unknown }>(text, [
    { name: "from", value: toSqlDateTime(fromDate) },
    { name: "to", value: toSqlDateTime(toDate, true) },
  ])

  const punches: TpsPunch[] = []
  for (const row of rows) {
    const code = String(row.code ?? "").trim()
    if (!code) continue
    const parsed = parsePunch(row.punch)
    if (!parsed) continue
    punches.push({ code, date: parsed.date, time: parsed.time })
  }
  return punches
}

/**
 * زمان تردد دستگاه را به تاریخ+ساعت تبدیل می‌کند.
 * حالت رایج: "2026/12/05 09:37:08" (میلادی) — حالت قدیمی: 14040101 + "0937"
 */
function parsePunch(raw: unknown): { date: Date; time: string | null } | null {
  if (raw == null) return null
  if (raw instanceof Date) {
    const d = new Date(raw)
    if (Number.isNaN(d.getTime())) return null
    const day = safeDate(`${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`)
    day.setHours(0, 0, 0, 0)
    return { date: day, time: normalizeDeviceTime(raw) }
  }
  const s = String(raw).trim()
  if (!s) return null

  const gregorian = s.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})(?:[ T](\d{1,2}):(\d{2}))?/)
  if (gregorian) {
    const [, y, m, d, hh, mm] = gregorian
    const date = safeDate(`${Number(y)}/${Number(m)}/${Number(d)}`)
    date.setHours(0, 0, 0, 0)
    if (Number.isNaN(date.getTime())) return null
    const time =
      hh != null && mm != null && Number(hh) < 24 && Number(mm) < 60
        ? `${String(Number(hh)).padStart(2, "0")}:${mm}`
        : null
    return { date, time }
  }

  const digits = s.replace(/\D/g, "")
  if (digits.length >= 12) {
    const date = ymdToDate(Number(digits.slice(0, 8)))
    if (!date) return null
    return { date, time: normalizeDeviceTime(digits.slice(8)) }
  }
  return null
}

export type TpsSyncResult = {
  success: boolean
  from: string
  to: string
  devicePunches: number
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
  const punches = await fetchTpsPunches(from, to)

  const employees = await prisma.employee.findMany({
    where: { isActive: true },
    select: { id: true, personnelCode: true, deviceCode: true, displayName: true },
  })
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
      times: { raw: string | null; minutes: number | null }[]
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
    const key = `${employee.id}|${p.date.toISOString().slice(0, 10)}`
    const existing = groups.get(key)
    const entry = { raw: p.time, minutes: null as number | null }
    if (p.time) entry.minutes = Number(p.time.split(":")[0]) * 60 + Number(p.time.split(":")[1])
    if (existing) existing.times.push(entry)
    else groups.set(key, { employee, date: p.date, times: [entry] })
  }

  const result: TpsSyncResult = {
    success: true,
    from: safeDate(from).toISOString().slice(0, 10),
    to: safeDate(to).toISOString().slice(0, 10),
    devicePunches: punches.length,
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

  for (const group of groups.values()) {
    const valid = group.times
      .filter((t) => t.raw && t.minutes != null)
      .sort((a, b) => (a.minutes as number) - (b.minutes as number))
    if (valid.length === 0) continue

    const fmt = (mins: number) =>
      `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`
    const checkIn = fmt(valid[0].minutes as number)
    const checkOut = valid.length > 1 ? fmt(valid[valid.length - 1].minutes as number) : null
    const workMinutes = minutesBetween(checkIn, checkOut)

    const dayStart = new Date(group.date)
    dayStart.setHours(0, 0, 0, 0)
    const dayEnd = new Date(dayStart)
    dayEnd.setHours(23, 59, 59, 999)

    if (dryRun) {
      preview.push({
        code: group.employee.personnelCode,
        name: group.employee.displayName,
        date: dayStart.toISOString().slice(0, 10),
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

    const data = {
      checkIn,
      checkOut,
      workMinutes,
      deviceName: tpsConfig.deviceName,
      source: "DEVICE",
      shiftName: null as string | null,
    }

    if (existing) {
      await prisma.attendanceLog.update({
        where: { id: existing.id },
        data: {
          checkIn,
          checkOut,
          workMinutes,
          deviceName: tpsConfig.deviceName,
          source: "DEVICE",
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
          workMinutes,
          deviceName: tpsConfig.deviceName,
          source: "DEVICE",
        },
      })
      result.created++
    }
  }

  if (dryRun) result.preview = preview.slice(0, 20)
  return result
}
