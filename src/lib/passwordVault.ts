import { promises as fs } from "fs"
import path from "path"

/** رمزهای قابل نمایش در فایل JSON کنار داده‌ها: { "نام کاربری": "رمز" } */
const FILE = path.join(process.cwd(), "data", "passwords.json")

export type PasswordMap = Record<string, string>

export async function readPasswords(): Promise<PasswordMap> {
  try {
    const raw = await fs.readFile(FILE, "utf8")
    const data = JSON.parse(raw)
    if (data && typeof data === "object" && !Array.isArray(data)) {
      return data as PasswordMap
    }
  } catch {}
  return {}
}

export async function writePassword(username: string, plain: string): Promise<void> {
  if (!username) return
  const map = await readPasswords()
  map[username] = plain
  await fs.mkdir(path.dirname(FILE), { recursive: true })
  await fs.writeFile(FILE, JSON.stringify(map, null, 2), "utf8")
}
