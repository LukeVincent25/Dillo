import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: false,
  serverExternalPackages: ["@electric-sql/pglite", "pg"],
};

export default nextConfig;
