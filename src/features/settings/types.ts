export type SiteProfile = Readonly<{
  siteName: string;
  siteTitle: string;
  siteDescription: string;
  siteKeywords: string;
  footerCopyright: string;
  privateNavSlug: string;
  siteLogoKey: string | null;
}>;
