import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [
      {
        hostname: "images.unsplash.com",
        protocol: "https",
      },
      {
        hostname: "via.placeholder.com",
        protocol: "https",
      },
      {
        hostname: "img.clerk.com",
        protocol: "https",
      },
    ],
  },
  reactStrictMode: true,
  serverExternalPackages: ["@prisma/adapter-pg", "pg"],
  outputFileTracingIncludes: {
    "/api/catalog/[destination]": [
      "./data/destinations/**/*",
      "./data/catalogs/*.json",
    ],
    "/api/inngest": [
      "./scripts/destination-engine.mjs",
      "./scripts/ingest-travel-knowledge.mjs",
      "./lib/rag/**/*.ts",
      "./lib/domain/**/*.ts",
      "./data/catalogs/*.json",
      "./data/destinations/**/*",
    ],
  },
  async headers() {
    return [
      {
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Permitted-Cross-Domain-Policies", value: "none" },
          { key: "Origin-Agent-Cluster", value: "?1" },
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains; preload",
          },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=(self)",
          },
        ],
        source: "/(.*)",
      },
    ];
  },
};

export default nextConfig;
