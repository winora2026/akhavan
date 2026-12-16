export type PageDef = { path: string; label: string }
export type PageGroup = { key: string; title: string; pages: PageDef[] }

/** فهرست همهٔ صفحه‌های سامانه برای کنترل دسترسی کاربران */
export const PAGE_GROUPS: PageGroup[] = [
  {
    key: "general",
    title: "عمومی",
    pages: [{ path: "/", label: "داشبورد" }],
  },
  {
    key: "sales",
    title: "فروش و مشتریان",
    pages: [
      { path: "/order/new", label: "ثبت سفارش" },
      { path: "/box-design", label: "طراحی باکس" },
      { path: "/order", label: "لیست پیش‌فاکتورها" },
      { path: "/order/cancelled", label: "پیش‌فاکتورهای لغوشده" },
      { path: "/invoices", label: "لیست فاکتورها" },
      { path: "/customers", label: "مشتریان" },
      { path: "/sms-report", label: "گزارش پیامک‌ها" },
      { path: "/crm/leads", label: "سرنخ‌ها" },
      { path: "/crm/calls/dashboard", label: "مدیریت مکالمه" },
      { path: "/crm/calls", label: "تاریخچه تماس‌ها" },
    ],
  },
  {
    key: "execution",
    title: "اجرا",
    pages: [
      { path: "/execution/measurement", label: "اندازه‌گیری" },
      { path: "/execution/install", label: "نصب" },
    ],
  },
  {
    key: "production",
    title: "تولید",
    pages: [
      { path: "/production/stations", label: "مدیریت ایستگاه‌ها" },
      { path: "/production/queue", label: "مشاهده روند کاری" },
      { path: "/production/station-queue", label: "کارتابل ایستگاه" },
      { path: "/production/dashboard", label: "داشبورد تولید" },
      { path: "/production/cutting", label: "برنامه‌ریزی برش" },
    ],
  },
  {
    key: "finance",
    title: "مالی",
    pages: [
      { path: "/finance/deposits", label: "واریزی‌های مشتریان" },
      { path: "/finance/convert", label: "کانورت فاکتورها" },
      { path: "/finance/reconcile", label: "مغایرت‌گیری سپیدار" },
    ],
  },
  {
    key: "hr",
    title: "منابع انسانی",
    pages: [
      { path: "/hr", label: "داشبورد منابع انسانی" },
      { path: "/hr/leave", label: "درخواست مرخصی / مأموریت" },
      { path: "/hr/approvals", label: "کارتابل مرخصی (مدیر)" },
      { path: "/hr/attendance", label: "گزارش تردد" },
      { path: "/hr/employees", label: "پرسنل" },
      { path: "/hr/shifts", label: "شیفت‌های کاری" },
    ],
  },
  {
    key: "reports",
    title: "گزارش‌ها",
    pages: [{ path: "/reports", label: "گزارش‌ها" }],
  },
  {
    key: "settings",
    title: "تنظیمات",
    pages: [{ path: "/settings/access", label: "دسترسی کاربران" }],
  },
]

export const ALL_PAGES: PageDef[] = PAGE_GROUPS.flatMap((g) => g.pages)

export function isPathDenied(pathname: string, denied: string[]): boolean {
  return denied.some(
    (p) => pathname === p || (p !== "/" && pathname.startsWith(p + "/"))
  )
}
