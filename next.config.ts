import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // درایورهای دیتابیس خارجی (تردد و تلفن) در باندل نشوند تا اتصال ساکت شکسته نشود
  serverExternalPackages: ["mssql", "tedious", "mysql2"],
  experimental: {
    serverActions: {
      bodySizeLimit: "20mb",
    },
  },
};

export default nextConfig;
