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
          // تم تیره: گرادیان تیرهٔ مشتری (رنگ‌ها را globals.css تعریف می‌کند)
          backgroundImage:
            "radial-gradient(1000px 700px at 82% -10%, rgba(83,193,217,0.18), transparent 62%), radial-gradient(900px 620px at 8% 112%, rgba(83,193,217,0.10), transparent 60%), linear-gradient(160deg, #14343e 0%, #0f2027 55%, #0b1a20 100%)",
          backgroundSize: "cover",
          backgroundPosition: "center",
          backgroundRepeat: "no-repeat",
          backgroundAttachment: "fixed",
          backgroundColor: "#0f2027",
        }}
      >
        <AppTabs />
        {children}
        <ChatWidget />
        <IncomingCallPopup />
      </body>
    </html>
  )
}