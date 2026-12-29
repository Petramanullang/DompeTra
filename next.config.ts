import type { NextConfig } from "next";

const config: NextConfig = {
  poweredByHeader: false,
  // Tab yang baru dibuka tampil seketika; isinya tetap disegarkan di belakang layar.
  experimental: { staleTimes: { dynamic: 30 } },
  turbopack: { root: import.meta.dirname },
  headers: async () => [{
    source: "/:path*",
    headers: [
      { key: "x-frame-options", value: "DENY" },
      { key: "x-content-type-options", value: "nosniff" },
      { key: "referrer-policy", value: "no-referrer" },
      { key: "x-robots-tag", value: "noindex, nofollow" },
    ],
  }],
};
export default config;
