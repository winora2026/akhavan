"use client"

import { useEffect, useMemo, useState } from "react"
import { createPortal } from "react-dom"
import Link from "next/link"

type ReadyItem = {
  productionItemId: string
  productionOrderId?: string | null
  barcode?: string | null
  productName: string
  length: number | null
  width: number | null
  quantity: number
  meterage: number | null
  orderId?: string | null
  orderNumber?: string | null
  customerId?: string | null
  customerName: string
  customerPhone?: string | null
  installationCode?: string | null
  servicesText?: string | null
  notes?: string | null
  stage?: "ready" | "loading" | "pending"
  statusText?: string | null
  currentStation?: string | null
  canExit?: boolean
  canTransfer?: boolean
  readySms?: "none" | "sent" | "failed" | "sending"
  readySmsAt?: string | null
  readySmsNote?: string | null
}

type ExitSlip = {
  id: string
  exitNumber: string
  customerCode?: string | null
  customerName: string
  customerPhone?: string | null
  exitDate: string
  driverName?: string | null
  driverNationalId?: string | null
  driverPhone?: string | null
  vehicleName?: string | null
  plateNumber?: string | null
  printCount: number
  notes?: string | null
  status: string
  items: {
    id: string
    productionItemId: string
    orderNumber?: string | null
    productName: string
    length: number | null
    width: number | null
    quantity: number
    meterage: number | null
    installationCode?: string | null
    servicesText?: string | null
    notes?: string | null
    barcode?: string | null
    loadedAt?: string | null
  }[]
}

/**
 * نرمال‌سازی متن فارسی برای جستجو:
 * ي/ى → ی ، ك → ک ، حذف اعراب، ارقام فارسی/عربی → لاتین، حذف فاصله و نیم‌فاصله
 */
const compact = (value: string | null | undefined): string => {
  if (!value) return ""
  return String(value)
    .toLowerCase()
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[يى]/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/ة/g, "ه")
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/[\s\u200c\u200d\u200e\u200f]+/g, "")
}

export default function ExitSlipPage() {
  const [customerQuery, setCustomerQuery] = useState("")
  const [lockedCustomer, setLockedCustomer] = useState<string | null>(null)
  const [readyItems, setReadyItems] = useState<ReadyItem[]>([])
  const [customers, setCustomers] = useState<
    { name: string; phone?: string | null; id?: string | null }[]
  >([])
  const [loading, setLoading] = useState(false)
  const [selected, setSelected] = useState<string[]>([])
  const [showDriverModal, setShowDriverModal] = useState(false)
  const [saving, setSaving] = useState(false)
  const [currentSlip, setCurrentSlip] = useState<ExitSlip | null>(null)
  const [showPrint, setShowPrint] = useState(false)
  const [debugMsg, setDebugMsg] = useState("")
  const [history, setHistory] = useState<ExitSlip[]>([])
  const [sendingSmsId, setSendingSmsId] = useState<string | null>(null)

  // مشخصات راننده
  const [driverName, setDriverName] = useState("")
  const [driverNationalId, setDriverNationalId] = useState("")
  const [driverPhone, setDriverPhone] = useState("")
  const [vehicleName, setVehicleName] = useState("")
  const [plateNumber, setPlateNumber] = useState("")
  const [slipNotes, setSlipNotes] = useState("")

  const fetchReady = async (customer?: string) => {
    try {
      setLoading(true)
      const q = customer ? `?customer=${encodeURIComponent(customer)}` : ""
      const res = await fetch(`/api/production/exit-slips/ready${q}`)
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "خطا")
      setReadyItems(data.items || [])
      if (!customer) setCustomers(data.customers || [])
    } catch (e: any) {
      console.error(e)
      alert(e.message || "خطا در بارگذاری")
    } finally {
      setLoading(false)
    }
  }

  const fetchHistory = async () => {
    try {
      const res = await fetch("/api/production/exit-slips")
      const data = await res.json()
      if (res.ok) setHistory(Array.isArray(data) ? data : [])
    } catch (e) {
      console.error(e)
    }
  }

  useEffect(() => {
    fetchReady()
    fetchHistory()
  }, [])

  const filteredCustomers = useMemo(() => {
    const q = compact(customerQuery)
    if (!q) return customers.slice(0, 15)
    return customers
      .filter((c) => compact(c.name).includes(q))
      .slice(0, 15)
  }, [customers, customerQuery])

  const displayItems = useMemo(() => {
    if (!lockedCustomer) return []
    return readyItems.filter((i) => i.customerName === lockedCustomer)
  }, [readyItems, lockedCustomer])

  /** فقط اقلامی که وارد بارگیری شده‌اند قابل انتخاب‌اند؛ باقی‌مانده‌ها فقط برای اطلاع نمایش داده می‌شوند */
  const selectableItems = useMemo(
    () => displayItems.filter((i) => i.stage === "loading"),
    [displayItems]
  )

  const lockCustomer = async (name: string) => {
    setLockedCustomer(name)
    setCustomerQuery(name)
    setSelected([])
    setCurrentSlip(null)
    setShowPrint(false)
    await fetchReady(name)
  }

  const unlockCustomer = async () => {
    setLockedCustomer(null)
    setCustomerQuery("")
    setSelected([])
    setCurrentSlip(null)
    setShowPrint(false)
    await fetchReady()
  }

  /** تایپ در فیلد مشتری؛ اگر مشتری انتخاب شده بود و متن عوض شد، قفل خودکار باز می‌شود */
  const handleCustomerInput = (value: string) => {
    setCustomerQuery(value)
    if (lockedCustomer && value !== lockedCustomer) {
      setLockedCustomer(null)
      setSelected([])
    }
  }

  const toggleAll = () => {
    if (selectableItems.length > 0 && selected.length === selectableItems.length)
      setSelected([])
    else setSelected(selectableItems.map((i) => i.productionItemId))
  }

  const toggleOne = (id: string) => {
    setSelected((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    )
  }

  const openDriverModal = () => {
    if (selected.length === 0) {
      alert("حداقل یک قلم انتخاب کنید")
      return
    }
    setShowDriverModal(true)
  }

  const createSlip = async () => {
    if (!lockedCustomer) return
    try {
      setSaving(true)
      const sample = displayItems.find((i) => selected.includes(i.productionItemId))
      const res = await fetch("/api/production/exit-slips", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerName: lockedCustomer,
          customerId: sample?.customerId,
          customerPhone: sample?.customerPhone,
          productionItemIds: selected,
          driverName,
          driverNationalId,
          driverPhone,
          vehicleName,
          plateNumber,
          notes: slipNotes,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "خطا در ثبت")
      setCurrentSlip(data.slip)
      setShowDriverModal(false)
      setShowPrint(true)
      setSelected([])
      await fetchReady(lockedCustomer)
      await fetchHistory()
    } catch (e: any) {
      alert(e.message || "خطا")
    } finally {
      setSaving(false)
    }
  }

  const sendReadySms = async (it: ReadyItem) => {
    const poId = it.productionOrderId
    if (!poId) {
      alert("شناسه سفارش تولید پیدا نشد")
      return
    }
    const again = it.readySms === "sent"
    const question = again
      ? `پیامک آماده تحویل سفارش ${it.orderNumber || ""} قبلاً ارسال شده.\nدوباره برای ${it.customerName} ارسال شود؟`
      : `پیامک «آماده تحویل» سفارش ${it.orderNumber || ""} برای ${it.customerName} ارسال شود؟`
    if (!confirm(question)) return
    setSendingSmsId(poId)
    try {
      const res = await fetch("/api/production/ready-sms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productionOrderId: poId, force: again }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        alert(data.error || "خطا در ارسال پیامک")
      } else if (data.mock) {
        alert("حالت آزمایشی: پیامک واقعی ارسال نشد.")
      } else {
        alert("پیامک ارسال شد")
      }
      await fetchReady(lockedCustomer || undefined)
    } catch {
      alert("خطا در ارتباط با سرور")
    } finally {
      setSendingSmsId(null)
    }
  }

  const markPrinted = async () => {
    if (!currentSlip) return
    try {
      const res = await fetch(`/api/production/exit-slips/${currentSlip.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "print" }),
      })
      const data = await res.json()
      if (res.ok && data.slip) setCurrentSlip(data.slip)
      window.print()
    } catch {
      window.print()
    }
  }

  const exportExcel = () => {
    if (!currentSlip) return
    const header = [
      "ردیف",
      "ش سفارش",
      "نام کالا",
      "طول",
      "عرض",
      "تعداد",
      "متراژ",
      "کد نصب",
      "خدمات",
      "توضیحات",
      "بارکد",
    ]
    const rows = currentSlip.items.map((it, idx) => [
      idx + 1,
      it.orderNumber || "",
      it.productName,
      it.length ?? "",
      it.width ?? "",
      it.quantity,
      it.meterage ?? "",
      it.installationCode || "",
      it.servicesText || "",
      it.notes || "",
      it.barcode || "",
    ])
    const totalQty = currentSlip.items.reduce((s, i) => s + (i.quantity || 0), 0)
    const totalM = currentSlip.items.reduce(
      (s, i) => s + (Number(i.meterage) || 0),
      0
    )
    rows.push(["", "", "جمع", "", "", totalQty, totalM.toFixed(4), "", "", "", ""])

    const lines = [header, ...rows]
      .map((r) =>
        r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")
      )
      .join("\n")
    const bom = "\uFEFF"
    const blob = new Blob([bom + lines], {
      type: "text/csv;charset=utf-8;",
    })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `exit-${currentSlip.exitNumber}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const formatFa = (iso?: string | null) => {
    if (!iso) return "—"
    try {
      return new Date(iso).toLocaleDateString("fa-IR")
    } catch {
      return "—"
    }
  }

  const formatFaTime = (iso?: string | null) => {
    if (!iso) return ""
    try {
      return new Date(iso).toLocaleTimeString("fa-IR", {
        hour: "2-digit",
        minute: "2-digit",
      })
    } catch {
      return ""
    }
  }

  const totals = useMemo(() => {
    const list = currentSlip?.items || []
    return {
      qty: list.reduce((s, i) => s + (i.quantity || 0), 0),
      meterage: list.reduce((s, i) => s + (Number(i.meterage) || 0), 0),
    }
  }, [currentSlip])

  /** ردیف‌های یکسان برگه‌ی خروج (کالا + ابعاد + خدمات + توضیحات) در یک سطر با تعداد جمع‌شده */
  const printItems = useMemo(() => {
    const list = currentSlip?.items || []
    const map = new Map<string, ExitSlip["items"][number]>()
    for (const it of list) {
      const key = [
        it.orderNumber ?? "",
        it.productName ?? "",
        it.length ?? "",
        it.width ?? "",
        it.installationCode ?? "",
        it.servicesText ?? "",
        it.notes ?? "",
      ]
        .map((v) => String(v).trim())
        .join("||")
      const cur = map.get(key)
      if (cur) {
        cur.quantity = (cur.quantity || 0) + (it.quantity || 0)
        cur.meterage = (Number(cur.meterage) || 0) + (Number(it.meterage) || 0)
      } else {
        map.set(key, { ...it, meterage: it.meterage != null ? Number(it.meterage) : null })
      }
    }
    return Array.from(map.values())
  }, [currentSlip])

  return (
    <div
      className="min-h-screen p-4 bg-cover bg-center bg-fixed print:bg-white print:p-0"
      style={{
        backgroundImage:
          "linear-gradient(180deg, rgba(5,13,21,0.9) 0%, rgba(7,18,32,0.82) 45%, rgba(3,7,12,0.94) 100%), url('/background.png')",
        fontFamily: "Vazirmatn, Tahoma, Arial, sans-serif",
      }}
      dir="rtl"
    >
      <div className="pointer-events-none fixed inset-0 bg-white/50 print:hidden" />

      <div className="relative z-10 max-w-6xl mx-auto print:hidden">
        {debugMsg && <div className="mb-2 rounded bg-red-600 px-3 py-2 text-white font-bold">{debugMsg}</div>}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-teal-500/15 backdrop-blur p-5 border border-teal-500/30">
          <div>
            <h1 className="text-2xl font-black text-blue-950">
              برگه خروج / بارگیری
            </h1>
            <p className="text-sm text-blue-800 mt-1">
              سرچ مشتری → انتخاب اقلام آماده → راننده → چاپ برگه خروج
            </p>
          </div>
          <div className="flex gap-2">
            <Link
              href="/production/station-queue"
              className="rounded-xl border border-teal-400 bg-white/60 px-4 py-2 font-bold text-blue-900"
            >
              کارتابل
            </Link>
            <Link
              href="/"
              className="rounded-xl bg-teal-600 text-white px-4 py-2 font-bold"
            >
              بازگشت
            </Link>
          </div>
        </div>

        {/* سرچ مشتری */}
        <div className="mb-4 rounded-2xl bg-white/90 border border-teal-200 p-4 shadow">
          <label className="block text-sm font-bold text-blue-900 mb-1">
            نام مشتری
          </label>
          <div className="flex flex-wrap gap-2">
            <input
              value={customerQuery}
              onChange={(e) => handleCustomerInput(e.target.value)}
              placeholder="جستجوی مشتری..."
              className="flex-1 min-w-[200px] rounded-xl border border-teal-400 px-4 py-2.5 font-bold"
            />
            {lockedCustomer ? (
              <button
                type="button"
                onClick={unlockCustomer}
                className="rounded-xl border border-orange-400 bg-orange-50 px-4 py-2.5 font-bold text-orange-800"
              >
                پاک کردن مشتری ({lockedCustomer})
              </button>
            ) : null}
          </div>
          {!lockedCustomer && filteredCustomers.length > 0 && (
            <div className="mt-2 rounded-xl border border-teal-100 bg-white max-h-48 overflow-y-auto">
              {filteredCustomers.map((c) => (
                <button
                  key={c.name}
                  type="button"
                  onClick={() => lockCustomer(c.name)}
                  className="w-full text-right px-4 py-2 hover:bg-teal-50 font-bold text-blue-900 border-b border-teal-50"
                >
                  {c.name}
                  {c.phone ? (
                    <span className="text-xs text-gray-500 mr-2">{c.phone}</span>
                  ) : null}
                </button>
              ))}
            </div>
          )}
          {lockedCustomer && (
            <p className="mt-2 text-sm font-bold text-teal-800">
              مشتری انتخاب‌شده: {lockedCustomer} — برای عوض کردن مشتری، نام
              جدید را در همین کادر تایپ کنید
            </p>
          )}
        </div>

        {/* اقلام آماده */}
        {lockedCustomer && (
          <div className="mb-4 rounded-2xl bg-white/90 border border-teal-200 p-4 shadow">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <h2 className="font-black text-blue-950">
                اقلام سفارش ({displayItems.length}) — قابل خروج:{" "}
                {selectableItems.length}
              </h2>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={toggleAll}
                  className="rounded-xl border px-3 py-2 text-sm font-bold"
                >
                  {selectableItems.length > 0 &&
                  selected.length === selectableItems.length
                    ? "لغو انتخاب همه"
                    : "انتخاب همه"}
                </button>
                <button
                  type="button"
                  onClick={openDriverModal}
                  disabled={selected.length === 0}
                  className="rounded-xl bg-green-600 text-white px-4 py-2 font-bold disabled:opacity-50"
                >
                  صدور برگه خروج ({selected.length})
                </button>
              </div>
            </div>

            {loading ? (
              <p className="text-center py-8 font-bold text-blue-800">
                در حال بارگذاری...
              </p>
            ) : displayItems.length === 0 ? (
              <p className="text-center py-8 font-bold text-blue-800">
                قلمی در تولید برای این مشتری نیست
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-teal-600 text-white">
                    <tr>
                      <th className="p-2">انتخاب</th>
                      <th className="p-2">ش سفارش</th>
                      <th className="p-2">کالا</th>
                      <th className="p-2">ابعاد</th>
                      <th className="p-2">تعداد</th>
                      <th className="p-2">متراژ</th>
                      <th className="p-2">خدمات</th>
                      <th className="p-2">بارکد</th>
                      <th className="p-2">وضعیت</th>
                      <th className="p-2">پیامک آماده تحویل</th>
                    </tr>
                  </thead>
                  <tbody>
                    {displayItems.map((it) => {
                      const notReady = it.stage !== "loading"
                      return (
                        <tr
                          key={it.productionItemId}
                          className={`border-b border-teal-100 ${
                            notReady
                              ? "bg-amber-50"
                              : "hover:bg-teal-50"
                          }`}
                        >
                          <td className="p-2 text-center">
                            <input
                              type="checkbox"
                              disabled={notReady}
                              checked={selected.includes(it.productionItemId)}
                              onChange={() => toggleOne(it.productionItemId)}
                            />
                          </td>
                          <td className="p-2 text-center font-bold">
                            {it.orderNumber}
                          </td>
                          <td
                            className={`p-2 font-bold ${
                              notReady ? "text-amber-900" : ""
                            }`}
                          >
                            {it.productName}
                          </td>
                          <td className="p-2 text-center">
                            {it.length ?? "—"}×{it.width ?? "—"}
                          </td>
                          <td className="p-2 text-center">{it.quantity}</td>
                          <td className="p-2 text-center">
                            {it.meterage != null
                              ? Number(it.meterage).toFixed(3)
                              : "—"}
                          </td>
                          <td className="p-2 text-xs">
                            {it.servicesText || "—"}
                          </td>
                          <td className="p-2 text-center font-mono text-xs">
                            {it.barcode || "—"}
                          </td>
                          <td
                            className={`p-2 text-center text-xs font-bold ${
                              notReady
                                ? "text-amber-800"
                                : it.stage === "loading"
                                  ? "text-emerald-700"
                                  : "text-teal-700"
                            }`}
                          >
                            {it.stage === "ready"
                              ? "در آماده تحویل — هنوز به بارگیری منتقل نشده"
                              : it.statusText ||
                                (notReady ? "در حال تولید" : "آماده خروج")}
                          </td>
                          <td className="p-2 text-center">
                            {it.readySms === "sent" ? (
                              <div className="flex flex-col items-center gap-1">
                                <span className="inline-block rounded-lg bg-green-100 px-2 py-1 text-[11px] font-bold text-green-800" title={it.readySmsNote || ""}>
                                  ✓ ارسال شد
                                </span>
                                {it.readySmsAt && <span className="text-[10px] text-gray-500">{formatFa(it.readySmsAt)}</span>}
                                <button type="button" disabled={sendingSmsId === it.productionOrderId} onClick={() => sendReadySms(it)} className="text-[10px] font-bold text-sky-700 underline disabled:opacity-50">
                                  ارسال مجدد
                                </button>
                              </div>
                            ) : it.readySms === "failed" ? (
                              <div className="flex flex-col items-center gap-1">
                                <span className="inline-block rounded-lg bg-red-100 px-2 py-1 text-[11px] font-bold text-red-800" title={it.readySmsNote || "ارسال ناموفق"}>
                                  ناموفق
                                </span>
                                <button type="button" disabled={sendingSmsId === it.productionOrderId || !it.productionOrderId} onClick={() => sendReadySms(it)} className="rounded-lg bg-amber-500 hover:bg-amber-600 disabled:bg-gray-400 px-2 py-1 text-[10px] font-bold text-white">
                                  {sendingSmsId === it.productionOrderId ? "..." : "تلاش مجدد"}
                                </button>
                              </div>
                            ) : it.readySms === "sending" ? (
                              <span className="text-[11px] font-bold text-amber-700">در حال ارسال...</span>
                            ) : (
                              <button
                                type="button"
                                disabled={sendingSmsId === it.productionOrderId || !it.productionOrderId}
                                onClick={() => sendReadySms(it)}
                                title={it.productionOrderId ? "ارسال پیامک آماده تحویل به مشتری" : "شناسه سفارش تولید پیدا نشد"}
                                className="rounded-lg bg-sky-600 hover:bg-sky-700 disabled:bg-gray-400 disabled:cursor-not-allowed px-2 py-1.5 text-[11px] font-bold text-white"
                              >
                                {sendingSmsId === it.productionOrderId ? "..." : "ارسال پیامک"}
                              </button>
                            )}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}


        {/* تاریخچه کوتاه */}
        <div className="mb-8 rounded-2xl bg-white/90 border border-teal-200 p-4 shadow">
          <h2 className="font-black text-blue-950 mb-2">آخرین برگه‌های خروج</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-teal-100">
                <tr>
                  <th className="p-2">شماره</th>
                  <th className="p-2">مشتری</th>
                  <th className="p-2">تاریخ</th>
                  <th className="p-2">اقلام</th>
                  <th className="p-2">چاپ</th>
                  <th className="p-2">عملیات</th>
                </tr>
              </thead>
              <tbody>
                {history.slice(0, 20).map((h) => (
                  <tr key={h.id} className="border-b">
                    <td className="p-2 font-bold text-teal-800">
                      {h.exitNumber}
                    </td>
                    <td className="p-2">{h.customerName}</td>
                    <td className="p-2 text-center">{formatFa(h.exitDate)}</td>
                    <td className="p-2 text-center">{h.items?.length || 0}</td>
                    <td className="p-2 text-center">{h.printCount}</td>
                    <td className="p-2 text-center">
                      <button
                        type="button"
                        className="text-teal-700 font-bold underline"
                        onClick={() => {
                          setDebugMsg("clicked " + h.exitNumber + " at " + new Date().toLocaleTimeString())
                          setCurrentSlip(h)
                          setShowPrint(true)
                        }}
                      >
                        مشاهده / چاپ
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* پاپ‌آپ راننده */}
      {showDriverModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 print:hidden">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl" dir="rtl">
            <h2 className="text-lg font-black text-blue-950 mb-4">
              مشخصات راننده / تحویل‌گیرنده
            </h2>
            <div className="space-y-3">
              <input
                placeholder="نام و نام خانوادگی"
                value={driverName}
                onChange={(e) => setDriverName(e.target.value)}
                className="w-full rounded-xl border px-3 py-2 font-bold"
              />
              <input
                placeholder="کد ملی"
                value={driverNationalId}
                onChange={(e) => setDriverNationalId(e.target.value)}
                className="w-full rounded-xl border px-3 py-2 font-bold"
              />
              <input
                placeholder="شماره تلفن"
                value={driverPhone}
                onChange={(e) => setDriverPhone(e.target.value)}
                className="w-full rounded-xl border px-3 py-2 font-bold"
              />
              <input
                placeholder="نام ماشین"
                value={vehicleName}
                onChange={(e) => setVehicleName(e.target.value)}
                className="w-full rounded-xl border px-3 py-2 font-bold"
              />
              <input
                placeholder="شماره پلاک"
                value={plateNumber}
                onChange={(e) => setPlateNumber(e.target.value)}
                className="w-full rounded-xl border px-3 py-2 font-bold"
              />
              <textarea
                placeholder="توضیحات (اختیاری)"
                value={slipNotes}
                onChange={(e) => setSlipNotes(e.target.value)}
                className="w-full rounded-xl border px-3 py-2 font-bold"
                rows={2}
              />
            </div>
            <div className="mt-4 flex gap-2 justify-end">
              <button
                type="button"
                onClick={() => setShowDriverModal(false)}
                className="rounded-xl border px-4 py-2 font-bold"
              >
                انصراف
              </button>
              <button
                type="button"
                onClick={createSlip}
                disabled={saving}
                className="rounded-xl bg-green-600 text-white px-4 py-2 font-bold disabled:opacity-50"
              >
                {saving ? "..." : "ثبت و نمایش برگه"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* پیش‌نمایش چاپ */}
      {showPrint && currentSlip && typeof document !== "undefined" &&
        createPortal(
          <div
            id="exit-print-portal"
            className="fixed inset-0 z-40 overflow-auto bg-black/40 p-4 print:static print:bg-white print:p-0 print:inset-auto"
          >
          <div className="mx-auto max-w-[210mm] bg-white shadow-xl print:shadow-none print:max-w-none print:w-full">
            <div className="flex gap-2 p-3 print:hidden border-b">
              <button
                type="button"
                onClick={markPrinted}
                className="rounded-xl bg-teal-600 text-white px-4 py-2 font-bold"
              >
                چاپ (ثبت شمارش)
              </button>
              <button
                type="button"
                onClick={exportExcel}
                className="rounded-xl border border-teal-500 px-4 py-2 font-bold text-teal-800"
              >
                خروجی اکسل
              </button>
              <span className="px-3 py-2 text-sm font-bold text-blue-800">
                تعداد چاپ: {currentSlip.printCount}
              </span>
              <button
                type="button"
                onClick={() => setShowPrint(false)}
                className="mr-auto rounded-xl border px-4 py-2 font-bold"
              >
                بستن
              </button>
            </div>

            {/* محتوای برگه خروج */}
            <div className="p-6 text-black print:p-0" dir="rtl" id="exit-print-area">
              <div className="text-center mb-4">
                <h1 className="text-2xl font-black">
                  خروج کالا
                </h1>
              </div>
              <p className="mb-2 text-xs font-bold text-gray-500">تعداد اقلام: {currentSlip.items?.length ?? 0} (نمایش: {printItems.length})</p>
              <div className="mb-3 flex justify-between gap-4 rounded-xl border border-gray-300 p-3 text-sm leading-7">
                <div>
                  {currentSlip.customerCode && (
                    <p>
                      <strong>کد مشتری:</strong>{" "}
                      <bdi>{currentSlip.customerCode}</bdi>
                    </p>
                  )}
                  <p>
                    <strong>نام مشتری:</strong> {currentSlip.customerName}
                  </p>
                  {currentSlip.customerPhone && (
                    <p>
                      <strong>شماره تماس:</strong>{" "}
                      <bdi dir="ltr">{currentSlip.customerPhone}</bdi>
                    </p>
                  )}
                </div>
                <div className="text-left">
                  <p>
                    <strong>شماره خروج:</strong> {currentSlip.exitNumber}
                  </p>
                  <p>
                    <strong>تاریخ خروج:</strong>{" "}
                    {formatFa(currentSlip.exitDate)}
                  </p>
                  <p>
                    <strong>ساعت خروج:</strong>{" "}
                    {formatFaTime(currentSlip.exitDate) || "—"}
                  </p>
                </div>
              </div>

              <table className="w-full border-collapse border border-black text-xs">
                <thead>
                  <tr className="bg-gray-100">
                    <th className="border border-black p-1">ردیف</th>
                    <th className="border border-black p-1">ش سفارش</th>
                    <th className="border border-black p-1">نام کالا</th>
                    <th className="border border-black p-1">طول</th>
                    <th className="border border-black p-1">عرض</th>
                    <th className="border border-black p-1">تعداد</th>
                    <th className="border border-black p-1">متراژ</th>
                    <th className="border border-black p-1">کد نصب</th>
                    <th className="border border-black p-1">خدمات</th>
                    <th className="border border-black p-1">توضیحات</th>
                  </tr>
                </thead>
                <tbody>
                  {printItems.map((it, idx) => (
                    <tr key={it.id}>
                      <td className="border border-black p-1 text-center font-bold">
                        {idx + 1}
                      </td>
                      <td className="border border-black p-1 text-center font-bold">
                        {it.orderNumber || "—"}
                      </td>
                      <td className="border border-black p-1 font-bold">
                        {it.productName}
                      </td>
                      <td className="border border-black p-1 text-center font-bold">
                        {it.length ?? "—"}
                      </td>
                      <td className="border border-black p-1 text-center font-bold">
                        {it.width ?? "—"}
                      </td>
                      <td className="border border-black p-1 text-center font-bold">
                        {it.quantity}
                      </td>
                      <td className="border border-black p-1 text-center font-bold">
                        {it.meterage != null
                          ? Number(it.meterage).toFixed(4)
                          : "—"}
                      </td>
                      <td className="border border-black p-1 text-center font-bold">
                        {it.installationCode || ""}
                      </td>
                      <td className="border border-black p-1 font-bold">
                        {it.servicesText || ""}
                      </td>
                      <td className="border border-black p-1 font-bold">
                        {it.notes || ""}
                      </td>
                    </tr>
                  ))}
                  <tr className="font-bold bg-gray-50">
                    <td className="border border-black p-1" colSpan={5}>
                      جمع
                    </td>
                    <td className="border border-black p-1 text-center">
                      {totals.qty}
                    </td>
                    <td className="border border-black p-1 text-center">
                      {totals.meterage.toFixed(4)}
                    </td>
                    <td className="border border-black p-1" colSpan={3}></td>
                  </tr>
                </tbody>
              </table>

              <p className="mt-4 text-sm font-bold leading-7">
                اجناس فوق سالم و شمارش‌شده تحویل اینجانب گردید و تا تسویه نهایی
                به‌صورت امانی نزد اینجانب می‌باشد.
              </p>

              <div className="mt-3 grid grid-cols-2 gap-2 text-sm font-bold">
                <p>
                  راننده / تحویل‌گیرنده:{" "}
                  <strong>{currentSlip.driverName || "—"}</strong>
                </p>
                <p>
                  کد ملی:{" "}
                  <strong>{currentSlip.driverNationalId || "—"}</strong>
                </p>
                <p>
                  تلفن: <strong>{currentSlip.driverPhone || "—"}</strong>
                </p>
                <p>
                  ماشین: <strong>{currentSlip.vehicleName || "—"}</strong>
                </p>
                <p>
                  پلاک: <strong>{currentSlip.plateNumber || "—"}</strong>
                </p>
              </div>

              <div className="mt-10 grid grid-cols-3 gap-4 text-sm text-center">
                <div>
                  <p className="font-bold mb-8">مسئول بارگیری</p>
                  <p>امضا: ............</p>
                </div>
                <div>
                  <p className="font-bold mb-8">تحویل‌گیرنده</p>
                  <p>امضا: ............</p>
                </div>
                <div>
                  <p className="font-bold mb-8">شماره ماشین</p>
                  <p>{currentSlip.plateNumber || "............"}</p>
                </div>
              </div>
            </div>
          </div>
        </div>,
          document.body
        )}

      <style jsx global>{`
        @media print {
          @page {
            size: A4 portrait;
            /* حاشیه با padding خود برگه اعمال می‌شود تا چاپگر لبه‌ها را نبرد */
            margin: 0;
          }
          html,
          body {
            background: #fff !important;
          }
          /* همه‌ی صفحه مخفی؛ فقط برگه‌ی خروج که با پورتال مستقیم زیر body است چاپ می‌شود. */
          body > * {
            display: none !important;
          }
          body > #exit-print-portal {
            display: block !important;
            position: static !important;
            inset: auto !important;
            width: 100% !important;
            padding: 0 !important;
            background: #fff !important;
            overflow: visible !important;
          }
          #exit-print-portal > div {
            max-width: none !important;
            width: 100% !important;
            margin: 0 !important;
            box-shadow: none !important;
          }
          #exit-print-area {
            position: static !important;
            width: 100% !important;
            max-width: 100% !important;
            /* حاشیه‌ی امن داخل کاغذ؛ حتی وقتی کاغذ با حاشیه‌ی صفر چاپ شود لبه‌ها بریده نمی‌شوند */
            padding: 8mm !important;
            box-sizing: border-box !important;
            overflow: visible !important;
          }
          #exit-print-area table {
            width: 100% !important;
            table-layout: fixed;
          }
          #exit-print-area * {
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
          tr,
          td,
          th {
            page-break-inside: avoid;
          }
        }
      `}</style>
    </div>
  )
}