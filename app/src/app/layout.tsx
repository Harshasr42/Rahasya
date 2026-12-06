import type { Metadata, Viewport } from "next";
import { ViewTransition } from "react";
import { DM_Sans, DM_Serif_Display } from "next/font/google";
import { AppStateProvider } from "@/components/AppState";
import { BottomNav } from "@/components/ui";
import { LanguageRoot } from "@/components/LanguageRoot";
import { ServiceWorker } from "@/components/ServiceWorker";
import "./globals.css";

// Editorial pairing: DM Serif Display for headings and figures, DM Sans for everything you read or tap.
const display = DM_Serif_Display({ subsets: ["latin"], weight: "400", style: ["normal", "italic"], variable: "--font-serif", display: "swap" });
const body = DM_Sans({ subsets: ["latin"], variable: "--font-sans-dm", display: "swap", axes: ["opsz"] });

export const metadata: Metadata = {
  title: "RAHASYA — Know what’s in your food",
  description: "Scan a packet, understand its declared nutrition for your portion, and compare better choices — every number traceable.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#fbe9dc" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <AppStateProvider>
          <LanguageRoot>
            {/* Page changes cross-fade (Next 16 navigations are transitions); reduced motion disables it in CSS. */}
            <ViewTransition default="page">
              <div className="flex flex-1 flex-col">{children}</div>
            </ViewTransition>
            <BottomNav />
            <ServiceWorker />
          </LanguageRoot>
        </AppStateProvider>
      </body>
    </html>
  );
}
