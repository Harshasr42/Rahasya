import { Suspense } from "react";
import type { Metadata, Viewport } from "next";
import { Fira_Code, Noto_Sans_Kannada, Outfit, Plus_Jakarta_Sans } from "next/font/google";
import { AppStateProvider } from "@/components/AppState";
import { AppColumn, BottomNav } from "@/components/ui";
import { LanguageRoot } from "@/components/LanguageRoot";
import { NativeShell } from "@/components/NativeShell";
import { ServiceWorker } from "@/components/ServiceWorker";
import "./globals.css";

// Stitch type families and weights, self-hosted by next/font (the export loads the same ones from Google Fonts).
const outfit = Outfit({ subsets: ["latin"], weight: ["600", "700", "800"], variable: "--font-outfit", display: "swap" });
const jakarta = Plus_Jakarta_Sans({ subsets: ["latin"], weight: ["500", "600", "700"], variable: "--font-jakarta", display: "swap" });
const fira = Fira_Code({ subsets: ["latin"], weight: ["500"], variable: "--font-fira", display: "swap" });
const kannada = Noto_Sans_Kannada({ subsets: ["kannada"], weight: ["500", "600", "700"], variable: "--font-kannada", display: "swap" });

export const metadata: Metadata = {
  title: "RAHASYA — Know what’s in your food",
  description: "Scan a packet, understand its declared nutrition for your portion, and compare better choices — every number traceable.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#F8F7F0" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${outfit.variable} ${jakarta.variable} ${fira.variable} ${kannada.variable}`}>
      <body className="bg-surface text-on-surface antialiased">
        <AppStateProvider>
          <LanguageRoot>
            {/* usePathname() is runtime data on a route with unknown params (/share/[token]): it needs a boundary. */}
            <AppColumn>{children}</AppColumn>
            <Suspense fallback={null}>
              <BottomNav />
            </Suspense>
            <ServiceWorker />
            <NativeShell />
          </LanguageRoot>
        </AppStateProvider>
      </body>
    </html>
  );
}
