import type { NextConfig } from "next";

const config: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [
      ...[
        "/",
        "/my-work",
        "/projects/:path*",
        "/team",
        "/reports",
        "/notifications",
        "/settings/:path*",
      ].map((source) => ({
        source,
        headers: [{ key: "Cache-Control", value: "no-store, private" }],
      })),
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
        ],
      },
    ];
  },
};
export default config;
