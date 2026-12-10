/**
 * قواعد شیفت کاری — برگرفته از فرم «شیفت» نرم‌افزار حضور و غیاب (TPS)
 *
 * مفاهیم:
 *   startTime / endTime        ساعت ورود و خروج شیفت
 *   secondStartTime/EndTime    شیفت دوم (شیفت‌های توافقی دو بازه‌ای)
 *   workStartTime              «شروع کار ساعتی»؛ مبنای محاسبهٔ تأخیر
 *   overtimeFrom / overtimeTo  بازهٔ اضافه‌کار بعد از پایان شیفت
 *   lateToleranceMinutes       تأخیر مجاز: ورود تا این مقدار بعد از شروع کار، بی‌تأخیر
 *   breakStartTime/breakEndTime بازهٔ ناهار/استراحت؛ از کارکرد روز کم می‌شود
 *   isHoliday                  شیفت تعطیل؛ کل کارکرد اضافه‌کار حساب می‌شود
 *
 * قواعد محاسبه (ساده و قابل توضیح برای کاربر):
 *   تأخیر     = اگر ورود تا «شروع کار + تأخیر مجاز» باشد صفر؛ وگرنه ورود − شروع کار
 *               (مثال شیفت عادی: ورود تا ۰۸:۳۰ بدون تأخیر؛ ورود ۰۸:۳۱ → ۱۶ دقیقه تأخیر)
 *   کارکرد    = (خروج − ورود) − هم‌پوشانی با بازهٔ ناهار
 *               (مثال شیفت عادی: ۰۸:۱۵–۱۷:۱۵ منهای ناهار ۱۳:۰۰–۱۴:۰۰ = ۸ ساعت)
 *   تعجیل خروج = max(0, پایان شیفت − خروج)
 *   اضافه‌کار = max(0, خروج − شروع اضافه‌کار)  و اگر «نامحدود» نباشد تا پایان اضافه‌کار محدود می‌شود
 */

export type ShiftLike = {
  code: string
  name: string
  shortName?: string | null
  startTime: string
  endTime: string
  secondStartTime?: string | null
  secondEndTime?: string | null
  breakStartTime?: string | null
  breakEndTime?: string | null
  workStartTime?: string | null
  lengthMinutes?: number | null
  overtimeFrom?: string | null
  overtimeTo?: string | null
  overtimeUnlimited?: boolean | null
  lateToleranceMinutes?: number | null
  isHoliday?: boolean | null
}

/** یکسان‌سازی نام فارسی: ي/ى→ی، ك→ک، حذف نیم‌فاصله و فاصله‌های اضافه */
function normKey(value: unknown) {
  return String(value ?? "")
    .replace(/[يى]/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/[\u200c\u200e\u200f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase()
}

/** ورودی ساعت را به شکل استاندارد HH:mm تبدیل می‌کند (۸:۵ → 08:05) */
export function normalizeHhmm(value: unknown): string | null {
  if (value == null) return null
  const s = String(value).trim()
  if (!s) return null
  const match = s.match(/^(\d{1,2}):(\d{1,2})(?::\d{2})?$/)
  if (!match) return null
  const h = Number(match[1])
  const m = Number(match[2])
  if (!Number.isFinite(h) || !Number.isFinite(m) || h > 23 || m > 59) return null
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`
}

/** ساعت HH:mm به دقیقه از نیمه‌شب */
export function hhmmToMinutes(value?: string | null): number | null {
  const t = normalizeHhmm(value)
  if (!t) return null
  const [h, m] = t.split(":").map(Number)
  return h * 60 + m
}

/**
 * یافتن شیفت یک پرسنل از روی مقداری که در فیلد «شیفت» کارت پرسنل ذخیره شده است.
 * کد شیفت، نام کامل یا نام مختصر پذیرفته می‌شود.
 */
export function resolveShift<T extends ShiftLike>(
  shifts: readonly T[],
  key?: string | null
): T | null {
  const k = normKey(key)
  if (!k || !shifts.length) return null
  return (
    shifts.find((s) => normKey(s.code) === k) ||
    shifts.find((s) => normKey(s.name) === k) ||
    shifts.find((s) => normKey(s.shortName) === k) ||
    null
  )
}

/**
 * مقدار هم‌پوشانی حضور فرد با بازهٔ ناهار شیفت (دقیقه).
 * اگر پرسنل وسط ناهار آمده یا قبل از پایان ناهار رفته باشد، فقط همان مقدار کم می‌شود.
 */
export function computeBreakMinutes(
  shift: ShiftLike,
  checkIn?: string | null,
  checkOut?: string | null
): number {
  const inM = hhmmToMinutes(checkIn)
  const outM = hhmmToMinutes(checkOut)
  const breakFrom = hhmmToMinutes(shift.breakStartTime)
  const breakTo = hhmmToMinutes(shift.breakEndTime)
  if (inM == null || outM == null) return 0
  if (breakFrom == null || breakTo == null || breakTo <= breakFrom) return 0
  const from = Math.max(inM, breakFrom)
  const to = Math.min(outM, breakTo)
  return to > from ? to - from : 0
}

/** کارکرد خالص روز (دقیقه) = حضور منهای بازهٔ ناهار شیفت */
export function computeWorkedMinutes(
  shift: ShiftLike,
  checkIn?: string | null,
  checkOut?: string | null
): number | null {
  const inM = hhmmToMinutes(checkIn)
  const outM = hhmmToMinutes(checkOut)
  if (inM == null || outM == null || outM <= inM) return null
  return outM - inM - computeBreakMinutes(shift, checkIn, checkOut)
}

const THURSDAY_FORMAT = new Intl.DateTimeFormat("en-US", {
  weekday: "long",
  timeZone: "Asia/Tehran",
})

/** آیا روز داده‌شده (به وقت تهران) پنجشنبه است */
export function isTehranThursday(value: Date | string): boolean {
  const d = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(d.getTime())) return false
  return THURSDAY_FORMAT.format(d) === "Thursday"
}

/**
 * قاعدهٔ پنجشنبه: ساعت شروع مثل بقیهٔ روزها، پایان کار ۱۳:۰۰ و بعد از آن اضافه‌کار.
 * روی همهٔ شیفت‌ها اعمال می‌شود تا تأخیر پنجشنبه هم مثل روزهای دیگر حساب شود.
 */
export function applyThursdayRule<T extends ShiftLike>(shift: T): T {
  const startM = hhmmToMinutes(shift.workStartTime) ?? hhmmToMinutes(shift.startTime)
  const endM = hhmmToMinutes("13:00") as number
  return {
    ...shift,
    endTime: "13:00",
    secondEndTime: null,
    breakStartTime: null,
    breakEndTime: null,
    overtimeFrom: "13:00",
    overtimeUnlimited: true,
    lengthMinutes:
      startM != null && endM > startM
        ? endM - startM
        : (shift.lengthMinutes ?? null),
  } as T
}

export type ShiftMetrics = {
  delayMinutes: number | null
  earlyMinutes: number | null
  overtimeMin: number | null
}

/** محاسبهٔ تأخیر، تعجیل خروج و اضافه‌کار یک روز بر اساس تعریف شیفت */
export function computeShiftMetrics(
  shift: ShiftLike,
  checkIn?: string | null,
  checkOut?: string | null
): ShiftMetrics {
  const inM = hhmmToMinutes(checkIn)
  const outM = hhmmToMinutes(checkOut)

  // شیفت تعطیل: کل حضور اضافه‌کار است و تأخیر/تعجیل معنا ندارد
  if (shift.isHoliday) {
    return {
      delayMinutes: null,
      earlyMinutes: null,
      overtimeMin: inM != null && outM != null && outM > inM ? outM - inM : null,
    }
  }

  const startM = hhmmToMinutes(shift.workStartTime) ?? hhmmToMinutes(shift.startTime)
  const endM = hhmmToMinutes(shift.secondEndTime) ?? hhmmToMinutes(shift.endTime)
  const tolerance = Math.max(0, Number(shift.lateToleranceMinutes) || 0)

  const delayMinutes =
    inM != null && startM != null && inM > startM + tolerance
      ? inM - startM
      : inM != null && startM != null
        ? 0
        : null

  const earlyMinutes =
    outM != null && endM != null && outM < endM ? endM - outM : outM != null && endM != null ? 0 : null

  const overtimeFromM = hhmmToMinutes(shift.overtimeFrom) ?? endM
  let overtimeMin: number | null = null
  if (outM != null && overtimeFromM != null) {
    overtimeMin = outM > overtimeFromM ? outM - overtimeFromM : 0
    if (shift.overtimeUnlimited === false) {
      const overtimeToM = hhmmToMinutes(shift.overtimeTo)
      if (overtimeToM != null) {
        overtimeMin = Math.min(overtimeMin, Math.max(0, overtimeToM - overtimeFromM))
      }
    }
  }

  return { delayMinutes, earlyMinutes, overtimeMin }
}
