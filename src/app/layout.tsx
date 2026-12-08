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
    ...(settings.siteLogoKey
      ? {
          icons: {
            icon: `/api/logos/${encodeURIComponent(settings.siteLogoKey)}/64`,
            apple: `/api/logos/${encodeURIComponent(settings.siteLogoKey)}/128`,
          },
        }
      : {}),
  };
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
