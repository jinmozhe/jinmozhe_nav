export type TagRecord = {
  id: string;
  name: string;
  description: string;
  sortOrder: number;
  isActive: boolean;
  createdAt: number;
  updatedAt: number;
};

export type TagWithCount = TagRecord & {
  siteCount: number;
};
