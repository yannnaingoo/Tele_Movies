import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Direct <img> tags go through /api/proxy-image; keep remotePatterns for any next/image usage.
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "**" },
      { protocol: "http", hostname: "**" },
    ],
  },
  // Keep heavy/native packages out of the OpenNext/Cloudflare bundle.
  serverExternalPackages: ["playwright", "playwright-core", "nodemailer"],
};

export default nextConfig;

// OpenNext Cloudflare local bindings support (dev only; no-op impact on production builds).
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";
void initOpenNextCloudflareForDev();
