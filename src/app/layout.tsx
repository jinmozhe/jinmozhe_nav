import type { Metadata } from "next";

import { getPublicSiteSettings } from "@/features/settings";

import "./globals.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const settings = getPublicSiteSettings();
  return {
    title: settings.siteTitle,
    description: settings.siteDescription,
    keywords: settings.siteKeywords,
    icons: settings.siteLogoKey
      ? {
          icon: `/api/logos/${encodeURIComponent(settings.siteLogoKey)}/64`,
          apple: `/api/logos/${encodeURIComponent(settings.siteLogoKey)}/128`,
        }
      : {
          icon: [
            { url: "/logo.svg", type: "image/svg+xml" },
            { url: "/favicon.ico", sizes: "any" },
          ],
          apple: "/apple-touch-icon.png",
        },
  };
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
