import type { Metadata, Viewport } from "next";
import { ViewTransition } from "react";
import { Atkinson_Hyperlegible_Next, Bricolage_Grotesque } from "next/font/google";
import { AppStateProvider } from "@/components/AppState";
import { BottomNav } from "@/components/ui";
import { LanguageRoot } from "@/components/LanguageRoot";
import { ServiceWorker } from "@/components/ServiceWorker";
import "./globals.css";

const display = Bricolage_Grotesque({ subsets: ["latin"], variable: "--font-bricolage", display: "swap" });
const body = Atkinson_Hyperlegible_Next({ subsets: ["latin"], variable: "--font-atkinson", display: "swap" });

export const metadata: Metadata = {
  title: "RAHASYA — Know what’s in your food",
  description: "Scan a packet, understand its declared nutrition for your portion, and compare better choices — every number traceable.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#fbf8f1" };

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
