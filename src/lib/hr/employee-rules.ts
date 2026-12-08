/**
 * تنظیمات فردی پرسنل — برگرفته از چهار تب «ماموریت و مرخصی»، «پیشرفته»،
 * «تنظیمات اضافی» و «احکام و محاسبات» پنجرهٔ «مشخصات افراد» نرم‌افزار TPS.
 *
 * همهٔ تنظیمات ذخیره و در فرم پرسنل نمایش داده می‌شوند؛ این ماژول آن‌هایی را که
 * مستقیماً روی محاسبهٔ روزانهٔ تأخیر/تعجیل/اضافه‌کار اثر دارند اعمال می‌کند:
 *   minDelaySecondsToDeduct   تأخیر کمتر از این مقدار (ثانیه) نادیده گرفته می‌شود
 *   fillMissingCheckOut       اگر خروج ثبت نشده باشد، پایان شیفت مبنا می‌شود
 *   deductDelayFromOvertime   تأخیر از اضافه‌کار همان روز کسر می‌شود
 *   overtimeFirstCapMinutes / overtimeLastCapMinutes   سقف اضافه‌کار روز عادی
 *   overtimeHolidayCapMinutes  سقف اضافه‌کار روز تعطیل
 *   maxDailyWorkMinutes        سقف کارکرد روز؛ اضافه‌کار بیشتر از آن شمرده نمی‌شود
 *
 * بقیهٔ تنظیمات (سقف‌های ماهانه، ضریب تعطیل، قواعد مرخصی و ماموریت) در دیتابیس
 * نگه‌داری می‌شوند و در گزارش‌های ماهانه/مرخصی به‌کار می‌روند.
 */
import { computeShiftMetrics, hhmmToMinutes, type ShiftLike, type ShiftMetrics } from "./shift"

/** مقادیر پیش‌فرض — همان اعداد پیش‌فرض فرم TPS */
export const RULE_DEFAULTS = {
  // ماموریت و مرخصی
  maxHourlyLeaveMinutes: 480,
  convertHourlyLeaveToDay: true,
  maxHourlyMissionMinutes: 480,
  convertHourlyMissionToDay: true,
  maxDailyLeaveMinutes: 600,
  maxSickLeaveMinutes: 0,
  leaveCalcMode: "SHIFT",
  dayEquivalentMinutes: 500,
  sickAsWork: false,
  hourlyMissionInsideShift: false,
  dailyLeaveAsHourly: false,
  missionOnHoliday: false,
  sickLeaveOnHoliday: false,
  leaveOnNextShift: false,

  // پیشرفته
  absenceAdjustMinutes: 0,
  overtimeAdjustMinutes: 0,
  hourlyAbsenceMinutes: 0,
  monthlyLeaveEntitlementMinutes: 0,
  punchBaseMode: "NONE",
  treatPunchAsBase: false,

  // تنظیمات اضافی
  overtimeFirstCapMinutes: 480,
  overtimeLastCapMinutes: 0,
  overtimeAfterEarlyExitFrom: null as string | null,
  overtimeHolidayCapMinutes: 360,
  overtimeHoliday2CapMinutes: 0,
  earlyExitChangeMinutes: 0,
  holidayMultiplier: 1.5,
  includeFridayInOvertime: false,
  officialHolidayOff: false,
  deductDelayFromOvertime: false,
  overtimeOutOfShiftInMission: false,

  // احکام و محاسبات
  otMethodFirstShift: true,
  otMethodLastShift: false,
  otMethodOutsideShift: true,
  otMethodHourlyMission: false,
  otMethodBetweenShifts: false,
  otMethodHoliday: true,
  otMethodDailyMission: false,
  otMethodDailyLeave: false,
  maxDailyWorkMinutes: 720,
  maxMonthlyArrivalMinutes: 360,
  maxMonthlyOvertimeMinutes: 10800,
  dailyAbsenceCalc: false,
  sumMonthlyOvertime: false,
  minDelaySecondsToDeduct: 0,
  deductExitPerHour: false,
  fillMissingCheckOut: false,
}

type RuleValueType<T> = T extends boolean ? boolean : T extends number ? number : string

/** نوع مقدارهای تنظیمات؛ فقط «اضافه‌کار بعد از خروج زودتر» می‌تواند خالی باشد */
export type EmployeeRuleValues = {
  [K in Exclude<keyof typeof RULE_DEFAULTS, "overtimeAfterEarlyExitFrom">]: RuleValueType<
    (typeof RULE_DEFAULTS)[K]
  >
} & { overtimeAfterEarlyExitFrom: string | null }

/** ورودی خام (بدنهٔ API یا ردیف دیتابیس) را به مقدارهای معتبر تبدیل می‌کند */
export function normalizeRules(input: unknown): EmployeeRuleValues {
  const raw = (input && typeof input === "object" ? input : {}) as Record<string, unknown>
  const out: Record<string, unknown> = { ...RULE_DEFAULTS }
  const defaults = RULE_DEFAULTS as Record<string, unknown>
  for (const key of Object.keys(RULE_DEFAULTS)) {
    if (!(key in raw)) continue
    const def = defaults[key]
    const value = raw[key]
    if (typeof def === "boolean") {
      out[key] =
        value === true || value === "true" || value === 1 || value === "1"
    } else if (typeof def === "number") {
      const n = Number(value)
      out[key] = Number.isFinite(n) && n >= 0 ? n : def
    } else {
      const s = value == null ? "" : String(value).trim()
      out[key] = s || null
    }
  }
  return out as EmployeeRuleValues
}

/** طول شیفت بر حسب دقیقه (از lengthMinutes یا اختلاف ورود/خروج) */
function shiftLength(shift: ShiftLike): number {
  if (shift.lengthMinutes && shift.lengthMinutes > 0) return shift.lengthMinutes
  const start = hhmmToMinutes(shift.startTime)
  const end = hhmmToMinutes(shift.secondEndTime) ?? hhmmToMinutes(shift.endTime)
  if (start == null || end == null || end <= start) return 0
  return end - start
}

/**
 * محاسبهٔ روزانه با اعمال تنظیمات فردی.
 * وقتی تنظیماتی برای پرسنل ثبت نشده باشد، نتیجه همان computeShiftMetrics است.
 */
export function computeMetricsWithRules(
  shift: ShiftLike,
  rule: Partial<EmployeeRuleValues> | null | undefined,
  checkIn?: string | null,
  checkOut?: string | null
): ShiftMetrics {
  const r = { ...RULE_DEFAULTS, ...(rule || {}) } as EmployeeRuleValues
  const base = computeShiftMetrics(shift, checkIn, checkOut)
  let delay = base.delayMinutes
  let early = base.earlyMinutes
  let overtime = base.overtimeMin

  // خروج ثبت‌نشده: پایان شیفت مبنا قرار می‌گیرد (نه تعجیل و نه اضافه‌کار)
  if (r.fillMissingCheckOut && delay != null && early == null && overtime == null) {
    early = 0
    overtime = 0
  }

  // تأخیر کمتر از حد آستانه (ثانیه) نادیده گرفته می‌شود
  if (
    delay != null &&
    delay > 0 &&
    r.minDelaySecondsToDeduct > 0 &&
    delay * 60 < r.minDelaySecondsToDeduct
  ) {
    delay = 0
  }

  if (overtime != null) {
    if (shift.isHoliday) {
      // روز تعطیل: سقف اضافه‌کار تعطیل
      if (r.overtimeHolidayCapMinutes > 0) {
        overtime = Math.min(overtime, r.overtimeHolidayCapMinutes)
      }
    } else {
      // سقف اضافه‌کار روز عادی = سقف اول + سقف آخر (اگر تعریف شده باشد)
      const cap =
        r.overtimeLastCapMinutes > 0
          ? r.overtimeFirstCapMinutes + r.overtimeLastCapMinutes
          : r.overtimeFirstCapMinutes
      if (cap > 0) overtime = Math.min(overtime, cap)

      // سقف کارکرد روزانه: فقط تا این مقدار از حضور، اضافه‌کار شمرده می‌شود
      const work = shiftLength(shift)
      if (r.maxDailyWorkMinutes > 0 && work > 0) {
        overtime = Math.min(overtime, Math.max(0, r.maxDailyWorkMinutes - work))
      }
    }
  }

  // کسر تأخیر از اضافه‌کار همان روز
  if (r.deductDelayFromOvertime && delay != null && overtime != null && delay > 0) {
    overtime = Math.max(0, overtime - delay)
  }

  return { delayMinutes: delay, earlyMinutes: early, overtimeMin: overtime }
}
