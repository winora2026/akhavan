import { promises as fs } from "fs"
import path from "path"

/** دسترسی‌ها در فایل JSON کنار داده‌های پروژه نگهداری می‌شود: { "نام کاربری": ["/order", ...] } */
const FILE = path.join(process.cwd(), "data", "page-access.json")

export type AccessMap = Record<string, string[]>

export async function readAccess(): Promise<AccessMap> {
  try {
    const raw = await fs.readFile(FILE, "utf8")
    const data = JSON.parse(raw)
    if (data && typeof data === "object" && !Array.isArray(data)) {
      return data as AccessMap
    }
  } catch {}
  return {}
}

export async function writeAccess(map: AccessMap): Promise<void> {
  await fs.mkdir(path.dirname(FILE), { recursive: true })
  await fs.writeFile(FILE, JSON.stringify(map, null, 2), "utf8")
}

export async function getDeniedPages(username: string): Promise<string[]> {
  const map = await readAccess()
  const list = map[username]
  return Array.isArray(list) ? list : []
}
