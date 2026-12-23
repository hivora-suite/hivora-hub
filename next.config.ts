import type { NextConfig } from "next";

// Server mode: API routes (auth, RSS proxy) run in Next; `standalone` keeps the image small.
const dev = process.env.NODE_ENV !== "production";

// Nothing loaded from, sent to or framed by another site. Inline scripts stay allowed: Next writes
// some in its static pages (a nonce would make every page dynamic).
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${dev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  `font-src 'self' data:${dev ? " https://esm.sh" : ""}`, // dev: the diagram fonts are copied by the Dockerfile only
  `connect-src 'self' data: blob:${dev ? " ws: https://esm.sh" : ""}`,
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const nextConfig: NextConfig = {
  output: "standalone",
  trailingSlash: true,
  images: { unoptimized: true },
  poweredByHeader: false,
  headers: async () => [
    {
      source: "/:path*",
      headers: [
        { key: "Content-Security-Policy", value: csp },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "same-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
      ],
    },
  ],
  // Native module (SQLCipher): loaded from node_modules at run time, not bundled.
  serverExternalPackages: ["better-sqlite3-multiple-ciphers"],
};

export default nextConfig;
