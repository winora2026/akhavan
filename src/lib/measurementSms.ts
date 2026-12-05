// ───────────── پیامک‌های اندازه‌گیری ─────────────
// 1) ثبت درخواست: بعد از ثبت در /execution/measurement به اولین موبایل معتبر ارسال می‌شود.
//    نتیجه در همان رکورد (smsStatus / smsSentAt) ذخیره می‌شود.
//    - با MEASUREMENT_SMS_ENABLED=true در .env فعال می‌شود.
// 2) فیکس‌شدن زمان: وقتی نصاب زمان را با مشتری هماهنگ می‌کند، پیامک دیگری ارسال می‌شود
//    (از صفحه اندازه‌گیری) و همان smsStatus/smsSentAt روی رکورد به‌روز می‌شود.
// هیچ‌وقت ارور پرتاب نمی‌شود تا ثبت/ویرایش درخواست خراب نشود.

import { prisma } from "@/lib/prisma"
import { normalizeIranMobile, sendSms } from "@/lib/sms"

export const MEASUREMENT_INSTALLER_NAME = "آقای هادی زنگنه"
export const MEASUREMENT_INSTALLER_PHONE = "09127372431"

export function buildMeasurementSms(customerName: string, measurementNumber: string) {
  return (
    `مشتری گرامی ${customerName}، درخواست اندازه‌گیری شما با شماره ${measurementNumber} ` +
    `در شرکت شیشه و آینه اخوان ثبت شد. هماهنگی حضور در محل انجام می‌شود. تماس: ۰۲۱۹۱۰۰۵۱۰۳`
  )
}

function formatFaDate(dt?: Date | string | null) {
  if (!dt) return "—"
  try {
    return new Date(dt).toLocaleDateString("fa-IR")
  } catch {
    return "—"
  }
}

export function buildMeasurementAppointmentSms(row: {
  customerName: string
  appointmentDate?: Date | string | null
  appointmentTimeFrom?: string | null
  appointmentTimeTo?: string | null
  installerName?: string | null
  installerPhone?: string | null
}) {
  const dateFa = formatFaDate(row.appointmentDate)
  const from = row.appointmentTimeFrom || "—"
  const to = row.appointmentTimeTo || "—"
  const installerName = String(row.installerName || "").trim() || MEASUREMENT_INSTALLER_NAME
  const installerPhone = String(row.installerPhone || "").trim() || MEASUREMENT_INSTALLER_PHONE
  return (
    `مشتری گرامی ${row.customerName}،\n` +
    `${installerName}، نصاب شرکت شیشه و آینه اخوان، در تاریخ ${dateFa} بین ساعت ${from} تا ${to} برای اندازه‌گیری در محل شما حضور می‌یابد.\n` +
    `هماهنگی مجدد: ${installerPhone}`
  )
}

export async function notifyMeasurementRegistered(id: string): Promise<void> {
  try {
    if (process.env.MEASUREMENT_SMS_ENABLED !== "true") return

    const item = await prisma.measurementRequest.findUnique({ where: { id } })
    if (!item) return

    // اولین شماره‌ای که یک موبایل معتبر است
    let phones: string[] = []
    try {
      const v = JSON.parse(item.phones || "[]")
      phones = Array.isArray(v) ? v.map(String) : []
    } catch {
      phones = []
    }
    let mobile: string | null = null
    for (const p of phones) {
      const m = normalizeIranMobile(p)
      if (m) {
        mobile = m
        break
      }
    }

    if (!mobile) {
      await prisma.measurementRequest.update({
        where: { id },
        data: { smsStatus: "FAILED" },
      })
      console.error("measurement sms skipped: no valid mobile")
      return
    }

    const text = buildMeasurementSms(item.customerName, item.measurementNumber)
    const result = await sendSms(mobile, text)

    if (!result.ok) {
      console.error("measurement sms failed:", result.error)
      await prisma.measurementRequest.update({
        where: { id },
        data: { smsStatus: "FAILED" },
      })
      return
    }

    // حالت آزمایشی: وضعیت SENT ثبت نمی‌شود تا بعداً ارسال واقعی گمراه‌کننده نباشد
    if (result.mock) return

    await prisma.measurementRequest.update({
      where: { id },
      data: { smsStatus: "SENT", smsSentAt: new Date() },
    })
  } catch (e: any) {
    console.error("notifyMeasurementRegistered error:", e)
  }
}
