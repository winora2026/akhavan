"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { PAGE_GROUPS } from "@/lib/pages"

type UserRow = {
  id: string
  username: string
  displayName: string
  role: string
  isActive: boolean
  passwordHash?: string
  passwordDisplay?: string
}

function roleLabel(role: string) {
  switch (role) {
    case "sales":
      return "فروش"
    case "finance":
      return "مالی"
    case "production":
      return "تولید"
    case "admin":
      return "مدیریت"
    case "designer":
      return "طراح"
    case "installer":
      return "نصاب"
    default:
      return role
  }
}

export default function AccessSettingsPage() {
  const [users, setUsers] = useState<UserRow[]>([])
  const [access, setAccess] = useState<Record<string, string[]>>({})
  const [selected, setSelected] = useState<string>("")
  const [denied, setDenied] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  useEffect(() => {
    ;(async () => {
      try {
        const res = await fetch("/api/access", { cache: "no-store" })
        const data = await res.json().catch(() => ({}))
        if (!res.ok) {
          setMessage({ ok: false, text: data.error || "خطا در دریافت اطلاعات" })
          return
        }
        const list: UserRow[] = data.users || []
        const map: Record<string, string[]> = data.access || {}
        setUsers(list)
        setAccess(map)
        const first = list.find((u) => u.role !== "admin") || list[0]
        if (first) {
          setSelected(first.username)
          setDenied(new Set(map[first.username] || []))
        }
      } catch {
        setMessage({ ok: false, text: "خطا در ارتباط با سرور" })
      } finally {
        setLoading(false)
      }
    })()
  }, [])

  const current = useMemo(
    () => users.find((u) => u.username === selected) || null,
    [users, selected]
  )
  const isAdminSelected = current?.role === "admin"

  const selectUser = (username: string) => {
    setSelected(username)
    setDenied(new Set(access[username] || []))
    setMessage(null)
  }

  const toggle = (path: string) => {
    setDenied((prev) => {
      const next = new Set(prev)
      if (next.has(path)) next.delete(path)
      else next.add(path)
      return next
    })
    setMessage(null)
  }

  const toggleGroup = (paths: string[], close: boolean) => {
    setDenied((prev) => {
      const next = new Set(prev)
      for (const p of paths) {
        if (close) next.add(p)
        else next.delete(p)
      }
      return next
    })
    setMessage(null)
  }

  const save = async () => {
    if (!selected) return
    setBusy(true)
    setMessage(null)
    try {
      const list = Array.from(denied)
      const res = await fetch("/api/access", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: selected, denied: list }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setMessage({ ok: false, text: data.error || "ذخیره نشد" })
        return
      }
      setAccess((prev) => {
        const next = { ...prev }
        if (list.length) next[selected] = list
        else delete next[selected]
        return next
      })
      setMessage({ ok: true, text: "ذخیره شد" })
    } catch {
      setMessage({ ok: false, text: "خطا در ارتباط با سرور" })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="app-min-h px-3 py-4 sm:px-6 sm:py-6" dir="rtl">
      <div className="mx-auto w-full max-w-4xl">
        <div className="mb-3 flex items-center justify-between gap-2">
          <Link
            href="/"
            className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.06] px-3 py-2 text-sm font-bold text-white/80 backdrop-blur transition hover:bg-white/10 hover:text-white"
          >
            <span className="text-lg leading-none">›</span>
            بازگشت به داشبورد
          </Link>
          <h1 className="text-lg font-black text-white/95 sm:text-xl">
            دسترسی کاربران
          </h1>
        </div>

        <div className="rounded-3xl border border-white/10 bg-white/[0.06] p-4 backdrop-blur-2xl sm:p-6">
          {loading ? (
            <p className="text-sm font-bold text-white/60">در حال دریافت...</p>
          ) : users.length === 0 ? (
            <p className="text-sm font-bold text-rose-300">
              {message?.text || "کاربری یافت نشد"}
            </p>
          ) : (
            <>
              <div className="mb-4 flex flex-wrap items-end gap-3">
                <div className="flex-1 min-w-[220px]">
                  <label className="mb-1.5 block text-sm font-bold text-white/70">
                    کاربر
                  </label>
                  <select
                    value={selected}
                    onChange={(e) => selectUser(e.target.value)}
                    className="w-full rounded-xl border border-white/15 bg-[#0d2434] px-3 py-2.5 text-base font-bold text-white outline-none focus:border-sky-300/50"
                  >
                    {users.map((u) => (
                      <option key={u.username} value={u.username}>
                        {u.displayName} — {u.username} ({roleLabel(u.role)})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="text-xs font-bold text-sky-200/80">
                  تعداد صفحه‌های بسته‌شده: {denied.size}
                </div>
              </div>

              <div className="mb-4 rounded-xl border border-white/10 bg-white/[0.03] p-3">
                <label className="mb-1.5 block text-xs font-bold text-white/60">
                  رمز عبور کاربر انتخاب‌شده
                </label>
                <div className="flex items-center gap-2">
                  <input
                    readOnly
                    value={current?.passwordDisplay || "(هنوز ثبت نشده — رمز را دوباره تغییر دهید)"}
                    className="flex-1 rounded-lg border border-white/15 bg-[#0d2434] px-3 py-2 text-sm font-bold text-white/90 outline-none"
                  />
                </div>
                <label className="mt-2 mb-1.5 block text-xs font-bold text-white/60">
                  هش پسورد (برای کپی)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    readOnly
                    value={current?.passwordHash || ""}
                    className="flex-1 rounded-lg border border-white/15 bg-[#0d2434] px-3 py-2 text-xs font-mono text-white/80 outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (current?.passwordHash)
                        navigator.clipboard?.writeText(current.passwordHash)
                    }}
                    className="rounded-lg border border-white/15 bg-white/[0.06] px-3 py-2 text-xs font-bold text-white/80 hover:bg-white/10"
                  >
                    کپی
                  </button>
                </div>
              </div>

              {isAdminSelected ? (
                <p className="rounded-xl border border-amber-300/25 bg-amber-500/10 px-4 py-3 text-sm font-bold text-amber-200">
                  دسترسی حساب مدیریت همیشه باز است و قابل بستن نیست.
                </p>
              ) : (
                <>
                  <div className="space-y-4">
                    {PAGE_GROUPS.map((group) => {
                      const paths = group.pages.map((p) => p.path)
                      const allClosed = paths.every((p) => denied.has(p))
                      return (
                        <div
                          key={group.key}
                          className="rounded-2xl border border-white/10 bg-white/[0.03] p-3"
                        >
                          <div className="mb-2 flex items-center justify-between gap-2">
                            <h2 className="text-sm font-black text-white/90">
                              {group.title}
                            </h2>
                            <div className="flex items-center gap-2 text-xs font-bold">
                              <button
                                type="button"
                                onClick={() => toggleGroup(paths, true)}
                                className="rounded-lg border border-rose-300/25 bg-rose-500/10 px-2 py-1 text-rose-200 hover:bg-rose-500/20"
                              >
                                بستن همه
                              </button>
                              <button
                                type="button"
                                onClick={() => toggleGroup(paths, false)}
                                className="rounded-lg border border-emerald-300/25 bg-emerald-500/10 px-2 py-1 text-emerald-200 hover:bg-emerald-500/20"
                              >
                                باز کردن همه
                              </button>
                            </div>
                          </div>
                          <div className="grid gap-1.5 sm:grid-cols-2">
                            {group.pages.map((p) => {
                              const closed = denied.has(p.path)
                              return (
                                <label
                                  key={p.path}
                                  className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-sm font-bold transition ${
                                    closed
                                      ? "border-rose-300/25 bg-rose-500/10 text-rose-200"
                                      : "border-white/10 bg-white/[0.04] text-white/85 hover:bg-white/10"
                                  }`}
                                >
                                  <input
                                    type="checkbox"
                                    checked={closed}
                                    onChange={() => toggle(p.path)}
                                    className="h-4 w-4 accent-rose-500"
                                  />
                                  <span className="flex-1">{p.label}</span>
                                  <span
                                    className={`text-[11px] font-semibold ${
                                      closed ? "text-rose-300/80" : "text-emerald-300/80"
                                    }`}
                                  >
                                    {closed ? "بسته" : "باز"}
                                  </span>
                                </label>
                              )
                            })}
                          </div>
                          {allClosed && (
                            <p className="mt-2 text-[11px] font-bold text-rose-300/80">
                              همهٔ صفحه‌های این بخش بسته است.
                            </p>
                          )}
                        </div>
                      )
                    })}
                  </div>

                  <div className="mt-4 flex items-center justify-between gap-3">
                    {message && (
                      <p
                        className={`text-sm font-bold ${
                          message.ok ? "text-emerald-300" : "text-rose-300"
                        }`}
                      >
                        {message.text}
                      </p>
                    )}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={save}
                      className="mr-auto rounded-xl bg-gradient-to-br from-sky-400 to-blue-600 px-5 py-2.5 text-sm font-bold text-white shadow-lg shadow-sky-900/30 transition hover:brightness-110 disabled:opacity-50"
                    >
                      {busy ? "در حال ذخیره..." : "ذخیره تغییرات"}
                    </button>
                  </div>
                </>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
