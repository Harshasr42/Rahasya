import type { NextConfig } from "next";

// scripts/build-mobile.mjs builds the Android bundle as a static export. Cache Components and partial prefetching
// are not supported there, and a static export has no server to send headers.
const mobile = process.env.MOBILE_BUILD === "1";

const nextConfig: NextConfig = {
  ...(mobile ? { output: "export", trailingSlash: true, images: { unoptimized: true } } : { cacheComponents: true, partialPrefetching: true }),
  // The service worker must always be re-checked, and may only control this origin.
  headers: mobile ? undefined : async () => {
    return [
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
