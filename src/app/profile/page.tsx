"use client"

import { useEffect, useRef, useState } from "react"
import Link from "next/link"

type Profile = {
  username: string
  displayName: string
  role: string
  avatarUrl?: string | null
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

export default function ProfilePage() {
  const [profile, setProfile] = useState<Profile | null>(null)
  const [name, setName] = useState("")
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [currentPassword, setCurrentPassword] = useState("")
  const [avatarPortrait, setAvatarPortrait] = useState(false)
  const [newPassword, setNewPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [pwBusy, setPwBusy] = useState(false)
  const [pwMessage, setPwMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    ;(async () => {
      try {
        const res = await fetch("/api/auth/me")
        if (!res.ok) return
        const data = await res.json()
        if (data.user) {
          setProfile(data.user)
          setName(data.user.displayName || "")
        }
      } finally {
        setLoading(false)
      }
    })()
  }, [])

  const save = async (payload: { displayName?: string; avatarUrl?: string | null }) => {
    setBusy(true)
    setMessage(null)
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setMessage({ ok: false, text: data.error || "ذخیره نشد" })
        return
      }
      setProfile((p) => (p ? { ...p, ...data.user } : p))
      setName(data.user?.displayName || "")
      setMessage({ ok: true, text: "ذخیره شد" })
    } catch {
      setMessage({ ok: false, text: "خطا در ارتباط با سرور" })
    } finally {
      setBusy(false)
    }
  }

  const compressImage = (file: File): Promise<File> =>
    new Promise((resolve) => {
      const img = new Image()
      const url = URL.createObjectURL(file)
      img.onload = () => {
        URL.revokeObjectURL(url)
        const MAX = 1280
        let { width, height } = img
        if (width > MAX || height > MAX) {
          const scale = MAX / Math.max(width, height)
          width = Math.round(width * scale)
          height = Math.round(height * scale)
        }
        const canvas = document.createElement("canvas")
        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext("2d")
        if (!ctx) {
          resolve(file)
          return
        }
        ctx.drawImage(img, 0, 0, width, height)
        canvas.toBlob(
          (blob) => {
            if (!blob) {
              resolve(file)
              return
            }
            resolve(
              new File([blob], file.name.replace(/\.[^.]+$/, ".jpg"), {
                type: "image/jpeg",
              })
            )
          },
          "image/jpeg",
          0.82
        )
      }
      img.onerror = () => {
        URL.revokeObjectURL(url)
        resolve(file)
      }
      img.src = url
    })

  const uploadPhoto = async (file: File) => {
    if (!file.type.startsWith("image/")) {
      setMessage({ ok: false, text: "فقط فایل عکس مجاز است" })
      return
    }
    if (file.size > 10 * 1024 * 1024) {
      setMessage({ ok: false, text: "حجم عکس باید کمتر از ۱۰ مگابایت باشد" })
      return
    }
    setBusy(true)
    setMessage(null)
    try {
      const compressed = await compressImage(file)
      const form = new FormData()
      form.append("file", compressed)
      const up = await fetch("/api/upload", { method: "POST", body: form })
      const upData = await up.json().catch(() => ({}))
      if (!up.ok || !upData.url) {
        setMessage({ ok: false, text: upData.error || "آپلود عکس انجام نشد" })
        return
      }
      await save({ avatarUrl: upData.url })
    } catch {
      setMessage({ ok: false, text: "خطا در آپلود عکس" })
    } finally {
      setBusy(false)
    }
  }

  const changePassword = async () => {
    setPwMessage(null)
    if (!currentPassword || !newPassword) {
      setPwMessage({ ok: false, text: "رمز فعلی و رمز جدید را وارد کنید" })
      return
    }
    if (newPassword.length < 4) {
      setPwMessage({ ok: false, text: "رمز جدید باید حداقل ۴ نویسه باشد" })
      return
    }
    if (newPassword !== confirmPassword) {
      setPwMessage({ ok: false, text: "تکرار رمز جدید مطابقت ندارد" })
      return
    }
    setPwBusy(true)
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setPwMessage({ ok: false, text: data.error || "رمز عوض نشد" })
        return
      }
      setCurrentPassword("")
      setNewPassword("")
      setConfirmPassword("")
      setPwMessage({ ok: true, text: "رمز عبور تغییر کرد" })
    } catch {
      setPwMessage({ ok: false, text: "خطا در ارتباط با سرور" })
    } finally {
      setPwBusy(false)
    }
  }

  const initial = (profile?.displayName || "م").trim().charAt(0)

  return (
    <div className="app-min-h px-3 py-4 sm:px-6 sm:py-6" dir="rtl">
      <div className="mx-auto w-full max-w-2xl">
        <div className="mb-3 flex items-center justify-between gap-2">
          <Link
            href="/"
            className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.06] px-3 py-2 text-sm font-bold text-white/80 backdrop-blur transition hover:bg-white/10 hover:text-white"
          >
            <span className="text-lg leading-none">›</span>
            بازگشت به داشبورد
          </Link>
          <h1 className="text-lg font-black text-white/95 sm:text-xl">پروفایل کاربری</h1>
        </div>

        <div className="rounded-3xl border border-white/10 bg-white/[0.06] p-5 backdrop-blur-2xl sm:p-7">
          <div className="flex flex-col items-center gap-3 sm:flex-row sm:items-center">
            <div className="relative">
              {profile?.avatarUrl ? (
                <img
                  key={profile.avatarUrl}
                  src={profile.avatarUrl}
                  alt=""
                  onLoad={(e) => {
                    const img = e.currentTarget
                    setAvatarPortrait(img.naturalHeight > img.naturalWidth)
                  }}
                  className={`h-32 w-32 rounded-full border border-sky-200/25 bg-[#0b1a26] shadow-[0_18px_40px_-18px_rgba(56,189,248,0.8)] ${
                    avatarPortrait && profile?.role !== "admin"
                      ? "object-cover object-top"
                      : "object-contain"
                  }`}
                />
              ) : (
                <div className="flex h-32 w-32 items-center justify-center rounded-full border border-sky-200/25 bg-gradient-to-br from-sky-300/30 to-cyan-400/10 text-4xl font-black text-white/90">
                  {initial}
                </div>
              )}
              <span className="absolute bottom-1 left-1 h-3.5 w-3.5 rounded-full bg-emerald-400 ring-2 ring-[#0b1a26]" />
            </div>

            <div className="flex-1 text-center sm:text-right">
              {loading ? (
                <p className="text-sm font-bold text-white/55">در حال دریافت...</p>
              ) : (
                <>
                  <p className="text-xl font-black text-white/95">
                    {profile?.displayName}
                  </p>
                  <p className="mt-0.5 text-xs font-bold text-sky-200/85">
                    {profile ? roleLabel(profile.role) : ""}
                    {profile?.username ? ` · ${profile.username}` : ""}
                  </p>
                </>
              )}
              <div className="mt-3 flex flex-wrap justify-center gap-2 sm:justify-start">
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    if (f) uploadPhoto(f)
                    e.target.value = ""
                  }}
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => fileRef.current?.click()}
                  className="rounded-xl bg-gradient-to-br from-teal-400 to-cyan-600 px-4 py-2 text-sm font-bold text-white shadow-lg shadow-cyan-900/30 transition hover:brightness-110 disabled:opacity-60"
                >
                  انتخاب عکس
                </button>
                {profile?.avatarUrl && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => save({ avatarUrl: null })}
                    className="rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-sm font-bold text-white/75 transition hover:bg-white/10 disabled:opacity-60"
                  >
                    حذف عکس
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="mt-6 space-y-4">
            <div>
              <label className="mb-1.5 block text-sm font-bold text-white/70">
                نام نمایشی
              </label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-xl border border-white/15 bg-white/[0.06] px-3 py-2.5 text-base font-bold text-white outline-none transition placeholder:text-white/35 focus:border-sky-300/50 focus:ring-2 focus:ring-sky-400/30"
                placeholder="نام و نام خانوادگی"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <p className="mb-1.5 text-sm font-bold text-white/70">نام کاربری</p>
                <p className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-base font-bold text-white/60">
                  {profile?.username || "-"}
                </p>
              </div>
              <div>
                <p className="mb-1.5 text-sm font-bold text-white/70">نقش</p>
                <p className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-base font-bold text-white/60">
                  {profile ? roleLabel(profile.role) : "-"}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 pt-1">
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
                disabled={busy || !name.trim() || name.trim() === profile?.displayName}
                onClick={() => save({ displayName: name })}
                className="mr-auto rounded-xl bg-gradient-to-br from-sky-400 to-blue-600 px-5 py-2.5 text-sm font-bold text-white shadow-lg shadow-sky-900/30 transition hover:brightness-110 disabled:opacity-50"
              >
                ذخیره تغییرات
              </button>
            </div>
          </div>

          <div className="mt-6 border-t border-white/10 pt-6">
            <h2 className="mb-4 text-base font-black text-white/95">
              تغییر رمز عبور
            </h2>
            <div className="space-y-3">
              <div>
                <label className="mb-1.5 block text-sm font-bold text-white/70">
                  رمز فعلی
                </label>
                <input
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  dir="rtl"
                  autoComplete="current-password"
                  className="w-full rounded-xl border border-white/15 bg-white/[0.06] px-3 py-2.5 text-base font-bold text-white outline-none transition placeholder:text-white/35 focus:border-sky-300/50 focus:ring-2 focus:ring-sky-400/30"
                  placeholder="رمز فعلی را وارد کنید"
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-sm font-bold text-white/70">
                    رمز جدید
                  </label>
                  <input
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    dir="rtl"
                    autoComplete="new-password"
                    className="w-full rounded-xl border border-white/15 bg-white/[0.06] px-3 py-2.5 text-base font-bold text-white outline-none transition placeholder:text-white/35 focus:border-sky-300/50 focus:ring-2 focus:ring-sky-400/30"
                    placeholder="حداقل ۴ نویسه"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-bold text-white/70">
                    تکرار رمز جدید
                  </label>
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    dir="rtl"
                    autoComplete="new-password"
                    className="w-full rounded-xl border border-white/15 bg-white/[0.06] px-3 py-2.5 text-base font-bold text-white outline-none transition placeholder:text-white/35 focus:border-sky-300/50 focus:ring-2 focus:ring-sky-400/30"
                    placeholder="رمز جدید را دوباره وارد کنید"
                  />
                </div>
              </div>
              <div className="flex items-center justify-between gap-3 pt-1">
                {pwMessage && (
                  <p
                    className={`text-sm font-bold ${
                      pwMessage.ok ? "text-emerald-300" : "text-rose-300"
                    }`}
                  >
                    {pwMessage.text}
                  </p>
                )}
                <button
                  type="button"
                  disabled={pwBusy}
                  onClick={changePassword}
                  className="mr-auto rounded-xl bg-gradient-to-br from-teal-400 to-cyan-600 px-5 py-2.5 text-sm font-bold text-white shadow-lg shadow-cyan-900/30 transition hover:brightness-110 disabled:opacity-50"
                >
                  {pwBusy ? "در حال ذخیره..." : "تغییر رمز عبور"}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
