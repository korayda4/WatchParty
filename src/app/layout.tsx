import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "WatchParty",
  description: "Arkadaşınla aynı videoyu aynı anda izle, sesli konuş, yazış.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#101216",
  width: "device-width",
  initialScale: 1,
  // Draw edge to edge; pages pad themselves with env(safe-area-inset-*) (see the `safe-area` utility).
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="tr" className="h-full">
      <body className="h-full">{children}</body>
    </html>
  );
}
