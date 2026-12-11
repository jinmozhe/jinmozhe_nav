export type PaginationItem =
  | { type: "page"; page: number }
  | { type: "ellipsis"; key: "left" | "right" };

/**
 * 将页码收敛到有效范围 [1, totalPages]，避免越界页码导致状态异常。
 */
export function clampPage(currentPage: number, totalPages: number): number {
  const safeTotal = Math.max(1, Math.floor(totalPages));
  const safeCurrent = Number.isFinite(currentPage) ? Math.floor(currentPage) : 1;
  return Math.min(Math.max(1, safeCurrent), safeTotal);
}

/**
 * 生成标准分页项序列：总页数不超过 7 页时全部展示，超过 7 页时折叠中间区间并保留首尾页与当前页邻近页码。
 */
export function buildPaginationItems(currentPage: number, totalPages: number): PaginationItem[] {
  const safeTotal = Math.max(1, Math.floor(totalPages));
  const safeCurrent = clampPage(currentPage, safeTotal);

  if (safeTotal <= 7) {
    return Array.from({ length: safeTotal }, (_, index) => ({
      type: "page" as const,
      page: index + 1,
    }));
  }

  if (safeCurrent <= 4) {
    return [
      { type: "page", page: 1 },
      { type: "page", page: 2 },
      { type: "page", page: 3 },
      { type: "page", page: 4 },
      { type: "page", page: 5 },
      { type: "ellipsis", key: "right" },
      { type: "page", page: safeTotal },
    ];
  }

  if (safeCurrent >= safeTotal - 3) {
    return [
      { type: "page", page: 1 },
      { type: "ellipsis", key: "left" },
      { type: "page", page: safeTotal - 4 },
      { type: "page", page: safeTotal - 3 },
      { type: "page", page: safeTotal - 2 },
      { type: "page", page: safeTotal - 1 },
      { type: "page", page: safeTotal },
    ];
  }

  return [
    { type: "page", page: 1 },
    { type: "ellipsis", key: "left" },
    { type: "page", page: safeCurrent - 1 },
    { type: "page", page: safeCurrent },
    { type: "page", page: safeCurrent + 1 },
    { type: "ellipsis", key: "right" },
    { type: "page", page: safeTotal },
  ];
}
