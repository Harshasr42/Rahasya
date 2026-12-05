import type { Metadata, Viewport } from "next";
import { Atkinson_Hyperlegible_Next, Bricolage_Grotesque } from "next/font/google";
import { AppStateProvider } from "@/components/AppState";
import "./globals.css";

const display = Bricolage_Grotesque({ subsets: ["latin"], variable: "--font-bricolage", display: "swap" });
const body = Atkinson_Hyperlegible_Next({ subsets: ["latin"], variable: "--font-atkinson", display: "swap" });

export const metadata: Metadata = {
  title: "RAHASYA — Know what’s in your food",
  description: "Scan a packet, understand its declared nutrition for your portion, and compare better choices — every number traceable.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#120d09" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <AppStateProvider>{children}</AppStateProvider>
      </body>
    </html>
  );
}
