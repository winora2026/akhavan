"use client"

import { useRouter, useSearchParams } from "next/navigation"

type Props = {
  accounts: { id: string; name: string; bankName?: string | null }[]
  value: string
}

export default function AccountPicker({ accounts, value }: Props) {
  const router = useRouter()
  const params = useSearchParams()

  const handleChange = (id: string) => {
    const next = new URLSearchParams(params.toString())
    if (id) next.set("acc", id)
    else next.delete("acc")
    router.replace(`?${next.toString()}`, { scroll: false })
  }

  return (
    <label className="flex items-center gap-2 text-sm font-bold text-gray-700">
      حساب واریز:
      <select
        value={value}
        onChange={(e) => handleChange(e.target.value)}
        title="حسابی که پایین پیش‌فاکتور نمایش داده می‌شود (پیش‌فرض: همان حساب قبلی)"
        className="rounded-lg border border-gray-300 bg-white px-2 py-1.5 text-sm font-bold text-gray-800"
      >
        <option value="">حساب پیش‌فرض</option>
        {accounts.map((a) => (
          <option key={a.id} value={a.id}>
            {a.name}
            {a.bankName ? ` — ${a.bankName}` : ""}
          </option>
        ))}
      </select>
    </label>
  )
}