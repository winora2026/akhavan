import { NextRequest, NextResponse } from "next/server"
import { jwtVerify } from "jose"

const COOKIE_NAME = "akhavan_session"
const SECRET = new TextEncoder().encode(
  process.env.AUTH_SECRET || "akhavan-secret-change-me-in-production-32chars"
)

// /p = صفحه‌های عمومی مشتری (پیش‌فاکتور و برگه‌ی خروج) که با لینک امضاشده باز می‌شوند
const PUBLIC = ["/login", "/api/auth/login", "/api/auth/seed", "/p", "/api/debug", "/api/sepidar/sync-invoice"]

// سینک خودکار حضور و غیاب از کرون سرور، بدون کوکی نشست و فقط با توکن مخصوص
const SYNC_PATH = "/api/hr/attendance/sync"

function hasValidSyncToken(req: NextRequest) {
  const expected = process.env.ATTENDANCE_SYNC_TOKEN?.trim()
  const given = req.headers.get("x-attendance-sync-token")?.trim()
  return !!expected && !!given && given === expected
}

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl

  if (
    PUBLIC.some((p) => pathname === p || pathname.startsWith(p + "/")) ||
    pathname.startsWith("/_next") ||
    pathname.startsWith("/favicon") ||
    pathname.match(/\.(.*)$/)
  ) {
    const res = NextResponse.next()
    res.headers.set("Cache-Control", "no-store, no-cache, must-revalidate")
    res.headers.set("Pragma", "no-cache")
    return res
  }

  if (pathname === SYNC_PATH && hasValidSyncToken(req)) {
    const r = NextResponse.next()
    r.headers.set("Cache-Control","no-store")
    return r
  }

  const token = req.cookies.get(COOKIE_NAME)?.value
  if (!token) {
    if (pathname.startsWith("/api/")) {
      const r = NextResponse.json({ error: "Unauthorized" }, { status: 401 })
      r.headers.set("Cache-Control", "no-store")
      return r
    }
    const r = NextResponse.redirect(new URL("/login", req.url))
    r.headers.set("Cache-Control","no-store")
    return r
  }

  try {
    const { payload } = await jwtVerify(token, SECRET)

    // نصاب: فقط «نصب» و «اندازه‌گیری» (و منوی اصلی برای رفتن بین این دو)
    if (String(payload.role || "") === "installer") {
      const allowed =
        pathname === "/" ||
        pathname === "/execution/install" ||
        pathname.startsWith("/execution/install/") ||
        pathname === "/execution/measurement" ||
        pathname.startsWith("/execution/measurement/") ||
        pathname === "/profile" ||
        pathname.startsWith("/api/profile") ||
        pathname.startsWith("/api/auth/") ||
        pathname.startsWith("/api/installations") ||
        pathname.startsWith("/api/measurements") ||
        pathname === "/api/upload" ||
        pathname.startsWith("/api/uploads/") ||
        pathname === "/api/sms/send"
      if (!allowed) {
        if (pathname.startsWith("/api/")) {
          return NextResponse.json({ error: "دسترسی ندارید" }, { status: 403 })
        }
        return NextResponse.redirect(new URL("/execution/install", req.url))
      }
    }

    // محدودیت صفحه‌هایی که مدیر در «تنظیمات → دسترسی کاربران» بسته است
    if (
      String(payload.role || "") !== "admin" &&
      !pathname.startsWith("/api/") &&
      pathname !== "/profile"
    ) {
      try {
        const checkUrl = new URL("/api/access/check", req.url)
        const r = await fetch(checkUrl, {
          headers: { cookie: req.headers.get("cookie") || "" },
          cache: "no-store",
        })
        if (r.ok) {
          const data = await r.json()
          const denied: string[] = Array.isArray(data.denied) ? data.denied : []
          const isDenied = denied.some(
            (p) => pathname === p || (p !== "/" && pathname.startsWith(p + "/"))
          )
          if (isDenied) {
            const r2 = NextResponse.redirect(new URL(pathname === "/" ? "/profile" : "/", req.url))
            r2.headers.set("Cache-Control","no-store")
            return r2
          }
        }
      } catch {}
    }

    const res = NextResponse.next()
    res.headers.set("Cache-Control", "no-store, no-cache, must-revalidate")
    res.headers.set("Pragma", "no-cache")
    return res
  } catch {
    const res = pathname.startsWith("/api/")
      ? NextResponse.json({ error: "نشست منقضی شده است" }, { status: 401 })
      : NextResponse.redirect(new URL("/login", req.url))
    res.headers.set("Cache-Control", "no-store")
    res.cookies.set(COOKIE_NAME, "", { path: "/", maxAge: 0 })
    return res
  }
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
}