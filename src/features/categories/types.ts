export type CategoryRecord = {
  id: string;
  name: string;
  iconKey: string | null;
  description: string;
  sortOrder: number;
  isActive: boolean;
  requiresLogin: boolean;
  createdAt: number;
  updatedAt: number;
};

export type CategoryWithCount = CategoryRecord & {
  siteCount: number;
};
