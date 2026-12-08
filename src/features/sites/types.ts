export type CategorySummary = {
  id: string;
  name: string;
  iconKey: string | null;
  requiresLogin: boolean;
};

export type TagSummary = {
  id: string;
  name: string;
};

export type PublicSiteItem = {
  id: string;
  name: string;
  url: string;
  host: string;
  description: string;
  isPinned: boolean;
  logoKey: string | null;
  category: CategorySummary;
  tags: TagSummary[];
};

export type AdminSiteItem = {
  id: string;
  name: string;
  url: string;
  host: string;
  description: string;
  categoryId: string | null;
  category: CategorySummary | null;
  tags: TagSummary[];
  logoKey: string | null;
  sortOrder: number;
  isPublished: boolean;
  isPinned: boolean;
  deletedAt: number | null;
  updatedAt: number;
  accountCount: number;
};

export type SiteGroupPreview = {
  category: CategorySummary & { description: string };
  total: number;
  items: PublicSiteItem[];
};

export type SiteAccountRecord = {
  id: string;
  siteId: string;
  label: string;
  username: string;
  password: string;
  notes: string;
  sortOrder: number;
  isActive: boolean;
  createdAt: number;
  updatedAt: number;
};

export type FetchedSiteMetadata = Readonly<{
  name: string;
  description: string;
  logoKey: string | null;
  warnings: string[];
}>;

export interface XSite {
  name: string;
  url: string;
  description: string;
}

export interface PrivateSiteRecord extends XSite {
  id: string;
  sortOrder: number;
  isActive: boolean;
  createdAt: number;
  updatedAt: number;
}
