import type { Metadata, Viewport } from "next";
import { Atkinson_Hyperlegible_Next, Bricolage_Grotesque, Noto_Sans_Kannada } from "next/font/google";
import { AppStateProvider } from "@/components/AppState";
import "./globals.css";

const display = Bricolage_Grotesque({ subsets: ["latin"], variable: "--font-bricolage", display: "swap" });
const body = Atkinson_Hyperlegible_Next({ subsets: ["latin"], variable: "--font-atkinson", display: "swap" });
const kannada = Noto_Sans_Kannada({ subsets: ["kannada"], variable: "--font-kannada", display: "swap", weight: ["500", "700"] });

export const metadata: Metadata = {
  title: "RAHASYA (ರಹಸ್ಯ)",
  description: "A Kannada-first food-label understanding platform for Indian families.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#120d09" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable} ${kannada.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <AppStateProvider>{children}</AppStateProvider>
      </body>
    </html>
  );
}
