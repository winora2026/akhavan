import type { Metadata } from "next"
import "./globals.css"

import "@fontsource/vazirmatn/400.css"
import "@fontsource/vazirmatn/500.css"
import "@fontsource/vazirmatn/600.css"
import "@fontsource/vazirmatn/700.css"
import "@fontsource/vazirmatn/800.css"

import AppTabs from "@/components/AppTabs"
import ChatWidget from "@/components/chat/ChatWidget"
import IncomingCallPopup from "@/components/IncomingCallPopup"

export const metadata: Metadata = {
  title: "اخوان | نرم‌افزار شیشه و آینه",
  description: "نرم‌افزار مدیریت فروش و تولید شیشه و آینه اخوان",
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="fa" dir="rtl">
      <body
        style={{
          fontFamily: "Vazirmatn, Tahoma, Arial, sans-serif",
          margin: 0,
          padding: 0,
          minHeight: "100vh",
        }}
      >
        <AppTabs />
        {children}
        {/* لایهٔ برف و سفیدی روی همهٔ صفحه‌ها */}
        <div className="snow-overlay print:hidden" aria-hidden="true" />
        <ChatWidget />
        <IncomingCallPopup />
      </body>
    </html>
  )
}
