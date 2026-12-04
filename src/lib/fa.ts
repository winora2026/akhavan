/** ابزارهای یکسان‌سازی متن فارسی/عربی برای جستجو */

const FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹"
const AR_DIGITS = "٠١٢٣٤٥٦٧٨٩"

/** ارقام فارسی/عربی را به انگلیسی تبدیل می‌کند تا جستجوی شماره موبایل/سفارش همیشه کار کند */
export function normalizeFaDigits(value: unknown): string {
  return String(value ?? "")
    .replace(/[۰-۹]/g, (d) => String(FA_DIGITS.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d)))
}

/**
 * یکسان‌سازی برای جستجوی فارسی:
 * - ي/ى/ئ → ی و ك → ک
 * - أ/إ/آ → ا، ؤ → و، ة → ه
 * - حذف اعراب، کشیده و کاراکترهای کنترلی
 * - نیم‌فاصله به فاصله، فاصله‌های تکراری به یک فاصله
 * - ارقام فارسی/عربی → انگلیسی
 */
export function normalizeFaText(value: unknown): string {
  return normalizeFaDigits(value)
    .replace(/[\u064A\u0649\u0626]/g, "ی")
    .replace(/\u0643/g, "ک")
    .replace(/[\u0623\u0625\u0622]/g, "ا")
    .replace(/\u0624/g, "و")
    .replace(/\u0629/g, "ه")
    .replace(/[\u064B-\u0652\u0640]/g, "")
    .replace(/[\u200B-\u200F\u202A-\u202E\uFEFF]/g, "")
    .replace(/[\u200C\u200D]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase()
}

/** نسخه‌ی بدون فاصله برای مقایسه‌ی «نیم فاصله» با «نیم‌فاصله» */
export function compactFaText(value: unknown): string {
  return normalizeFaText(value).replace(/\s+/g, "")
}

/** آیا متن مورد جستجو در مقدار وجود دارد؟ (با یکسان‌سازی کامل فارسی) */
export function faIncludes(haystack: unknown, needle: unknown): boolean {
  const h = normalizeFaText(haystack)
  const n = normalizeFaText(needle)
  if (!n) return true
  if (h.includes(n)) return true
  return compactFaText(h).includes(compactFaText(n))
}
