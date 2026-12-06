import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "RAHASYA — Know what’s in your food",
    short_name: "RAHASYA",
    description: "Scan a packet, understand its declared nutrition for your portion, and compare better choices.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#fbe9dc",
    theme_color: "#fbe9dc",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-512-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
