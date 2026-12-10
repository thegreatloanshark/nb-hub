import type { Metadata, Viewport } from "next";
import { Arimo, Inter } from "next/font/google";
import "./globals.css";
import { Providers } from "./providers";
import { Analytics } from "./analytics";

const inter = Inter({ subsets: ["latin"], display: "swap", variable: "--font-inter" });
// Arimo is the brand charter's type, used by CreateVE's graphics.
const arimo = Arimo({ subsets: ["latin"], display: "swap", variable: "--font-arimo" });

export const metadata: Metadata = {
  title: "NB Hub | NoBroker Loans",
  description: "All NoBroker Loans apps in one place.",
  icons: {
    icon: [
      { url: "/assets/favicon.ico", sizes: "any" },
      { url: "/assets/favicon-32.png", type: "image/png", sizes: "32x32" },
    ],
    apple: "/assets/apple-touch-icon.png",
  },
};

export const viewport: Viewport = { themeColor: "#d80000" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${arimo.variable}`}>
      <body className={inter.className}>
        <Analytics />
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
