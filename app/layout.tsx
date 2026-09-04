import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "বেবি শপ SaaS — Stock + Order Manager",
  description:
    "Baby clothing stock, Facebook orders, Steadfast courier tracking, profit/loss — mobile-first SaaS.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  themeColor: "#e91e63",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="bn">
      <body>{children}</body>
    </html>
  );
}
