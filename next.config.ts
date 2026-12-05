import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // درایورهای دیتابیس خارجی (تردد و تلفن) در باندل نشوند تا اتصال ساکت شکسته نشود
  serverExternalPackages: ["mssql", "tedious", "mysql2"],
};

export default nextConfig;
