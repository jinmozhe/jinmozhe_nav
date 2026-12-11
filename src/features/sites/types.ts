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

export type CrossTagSummary = TagSummary & {
  siteCount: number;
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

export type ManagedAccountRecord = {
  id: string;
  label: string;
  email: string;
  username: string;
  password: string;
  notes: string;
  sortOrder: number;
  isActive: boolean;
  createdAt: number;
  updatedAt: number;
};

export type SiteAccountRecord = ManagedAccountRecord & {
  siteId: string;
};

export type PrivateSiteAccountRecord = ManagedAccountRecord & {
  privateSiteId: string;
};

export type FetchedSiteMetadata = Readonly<{
  name: string;
  description: string;
  logoKey: string | null;
  warnings: string[];
}>;

export type PrivateTagSummary = {
  id: string;
  name: string;
};

export type PrivateTagRecord = {
  id: string;
  name: string;
  sortOrder: number;
  isActive: boolean;
  siteCount: number;
  createdAt: number;
  updatedAt: number;
};

export interface XSite {
  id?: string;
  name: string;
  url: string;
  description: string;
  logoKey?: string | null;
  tags?: PrivateTagSummary[];
}

export interface PrivateSiteRecord extends XSite {
  id: string;
  logoKey: string | null;
  tags: PrivateTagSummary[];
  sortOrder: number;
  isActive: boolean;
  createdAt: number;
  updatedAt: number;
  accountCount: number;
}
