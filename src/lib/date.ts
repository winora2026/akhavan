import DateObject from "react-date-object"
import persian from "react-date-object/calendars/persian"
import persian_fa from "react-date-object/locales/persian_fa"

export function toEnglishDigits(str: string): string {
  return str
    .replace(/[۰-۹]/g, (d) => "۰۱۲۳۴۵۶۷۸۹".indexOf(d).toString())
    .replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d).toString())
}

// تبدیل درست تاریخ شمسی به میلادی (قبلاً با فرمول سال+۶۲۱ محاسبه می‌شد که غلط بود)
export function safeDate(value: any): Date {
  if (!value) return new Date()
  if (value instanceof Date && !isNaN(value.getTime())) return value

  const str = toEnglishDigits(String(value).trim())

  // تاریخ میلادی/ISO (مثل 2026-12-05T20:30:00.000Z) هرگز نباید شمسی تفسیر شود
  const gregorianMatch = str.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})/)
  if (gregorianMatch && Number(gregorianMatch[1]) >= 1700) {
    const g = new Date(str)
    if (!isNaN(g.getTime())) return g
  }

  const jalaliMatch = str.match(/^(\d{3,4})[\/\-](\d{1,2})[\/\-](\d{1,2})/)

  if (jalaliMatch) {
    try {
      const dObj = new DateObject({
        date: str,
        format: "YYYY/M/D",
        calendar: persian,
        locale: persian_fa,
      })
      const d = dObj.toDate()
      if (!isNaN(d.getTime())) return d
    } catch {
      // ادامه به حالت زیر
    }
  }

  const d = new Date(str)
  if (!isNaN(d.getTime()) && d.getFullYear() > 1900 && d.getFullYear() < 2100) return d
  return new Date()
}

/** اختلاف ساعت تهران با UTC (ایران از ۱۴۰۱ ساعت تابستانی ندارد) */
const TEHRAN_OFFSET_MINUTES = 3 * 60 + 30

/** روز تقویمی تهران برای یک لحظهٔ زمانی */
export function tehranYmd(value: Date | string): { year: number; month: number; day: number } {
  const d = safeDate(value)
  const shifted = new Date(d.getTime() + TEHRAN_OFFSET_MINUTES * 60_000)
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
  }
}

/** لحظهٔ آغاز روز به وقت تهران (برای ذخیره و فیلتر یکسان AttendanceLog) */
export function tehranDayStart(value: Date | string): Date {
  const { year, month, day } = tehranYmd(value)
  return new Date(Date.UTC(year, month - 1, day, 0, 0, 0) - TEHRAN_OFFSET_MINUTES * 60_000)
}

/** لحظهٔ پایان روز به وقت تهران */
export function tehranDayEnd(value: Date | string): Date {
  return new Date(tehranDayStart(value).getTime() + 24 * 60 * 60 * 1000 - 1)
}

/** تاریخ روز تهران به شکل yyyy/mm/dd */
export function tehranDateString(value: Date | string): string {
  const { year, month, day } = tehranYmd(value)
  return `${year}/${String(month).padStart(2, "0")}/${String(day).padStart(2, "0")}`
}