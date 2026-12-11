import type { Metadata, Viewport } from "next";
import Script from "next/script";

import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"),
  title: "Botnet Pets — Taller de robots mineros",
  description:
    "Cría robots chatarreros, cuídalos y mina Botcoins. Retira TON al llegar a 1.000.000.",
  applicationName: "Botnet Pets",
  other: { "telegram-web-app": "true" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  themeColor: "#070a0d",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" suppressHydrationWarning>
      <head>
        <Script
          src="https://telegram.org/js/telegram-web-app.js"
          strategy="beforeInteractive"
        />
        {process.env.NEXT_PUBLIC_ADSGRAM_BLOCK_ID ? (
          <Script src="https://sad.adsgram.ai/js/sad.min.js" strategy="afterInteractive" />
        ) : null}
      </head>
      <body>{children}</body>
    </html>
  );
}
