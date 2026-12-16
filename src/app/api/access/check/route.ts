import { NextRequest, NextResponse } from "next/server"
import { getSession } from "@/lib/auth"
import { getDeniedPages } from "@/lib/access"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** برای میدل‌ور: فهرست صفحه‌های بسته‌شدهٔ کاربر واردشده */
export async function GET(req: NextRequest) {
  const session = await getSession()
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }
  if (session.role === "admin") {
    return NextResponse.json({ denied: [] })
  }
  const denied = await getDeniedPages(session.username)
  return NextResponse.json({ denied })
}
