import type { NextConfig } from "next";

// Server mode: API routes (auth, RSS proxy) run in Next; `standalone` keeps the image small.
const nextConfig: NextConfig = {
  output: "standalone",
  trailingSlash: true,
  images: { unoptimized: true },
  poweredByHeader: false,
  // Native module (SQLCipher): loaded from node_modules at run time, not bundled.
  serverExternalPackages: ["better-sqlite3-multiple-ciphers"],
};

export default nextConfig;
