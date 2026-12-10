import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  images: { unoptimized: true },
  // Allow opening the dev server on both localhost and 127.0.0.1.
  allowedDevOrigins: ["127.0.0.1"],
};

export default nextConfig;
