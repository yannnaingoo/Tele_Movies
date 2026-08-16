import type { NextConfig } from "next";
import path from "path";
import { fileURLToPath } from "url";

const configDir = path.dirname(fileURLToPath(import.meta.url));

const nextConfig: NextConfig = {
  // Direct <img> tags go through /api/proxy-image; keep remotePatterns for any next/image usage.
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "**" },
      { protocol: "http", hostname: "**" },
    ],
  },
  // Keep Node-only packages out of the OpenNext/Cloudflare bundle where possible.
  serverExternalPackages: ["nodemailer"],
  // Monorepo: Coolify may clone repo root while building nextjs-frontend/.
  outputFileTracingRoot: path.join(configDir, ".."),
};

export default nextConfig;

// OpenNext Cloudflare local bindings — dev only. Do NOT run during Coolify `next build`.
if (process.env.NODE_ENV === "development") {
  import("@opennextjs/cloudflare").then(({ initOpenNextCloudflareForDev }) => {
    void initOpenNextCloudflareForDev();
  });
}
