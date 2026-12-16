import { promises as fs } from "fs"
import path from "path"

/** تنظیمات ثبت تردد در فایل JSON کنار داده‌های پروژه نگهداری می‌شود */
const FILE = path.join(process.cwd(), "data", "attendance-settings.json")

export type AttendanceSettings = {
  /** جلوگیری از ثبت تردد تکراری (دو بار انگشت زدن پشت سر هم) */
  dedupeEnabled: boolean
  /** فاصله مجاز بین دو تردد به دقیقه؛ تردد نزدیک‌تر از این مقدار نادیده گرفته می‌شود */
  dedupeGapMinutes: number
}

export const DEFAULT_ATTENDANCE_SETTINGS: AttendanceSettings = {
  dedupeEnabled: true,
  dedupeGapMinutes: 10,
}

export async function readAttendanceSettings(): Promise<AttendanceSettings> {
  try {
    const raw = await fs.readFile(FILE, "utf8")
    const data = JSON.parse(raw)
    if (data && typeof data === "object") {
      const gap = Number(data.dedupeGapMinutes)
      return {
        dedupeEnabled:
          typeof data.dedupeEnabled === "boolean"
            ? data.dedupeEnabled
            : DEFAULT_ATTENDANCE_SETTINGS.dedupeEnabled,
        dedupeGapMinutes:
          Number.isFinite(gap) && gap >= 0 && gap <= 240
            ? Math.trunc(gap)
            : DEFAULT_ATTENDANCE_SETTINGS.dedupeGapMinutes,
      }
    }
  } catch {}
  return { ...DEFAULT_ATTENDANCE_SETTINGS }
}

export async function writeAttendanceSettings(
  settings: AttendanceSettings
): Promise<AttendanceSettings> {
  const gap = Number(settings.dedupeGapMinutes)
  const clean: AttendanceSettings = {
    dedupeEnabled: !!settings.dedupeEnabled,
    dedupeGapMinutes:
      Number.isFinite(gap) && gap >= 0 && gap <= 240
        ? Math.trunc(gap)
        : DEFAULT_ATTENDANCE_SETTINGS.dedupeGapMinutes,
  }
  await fs.mkdir(path.dirname(FILE), { recursive: true })
  await fs.writeFile(FILE, JSON.stringify(clean, null, 2), "utf8")
  return clean
}
