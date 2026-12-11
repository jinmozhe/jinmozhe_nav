"use client";

import { ChevronLeft, ChevronRight, MoreHorizontal } from "lucide-react";
import Link from "next/link";

import { buildPaginationItems, clampPage } from "@/shared/kernel";

type PublicPaginationProps = {
  page: number;
  totalPages: number;
  buildHref: (targetPage: number) => string;
};

/**
 * 前台列表标准分页导航，支持直接点击页码以及上一页/下一页切换。
 */
export function PublicPagination({ page, totalPages, buildHref }: PublicPaginationProps) {
  if (totalPages <= 1) return null;

  const currentPage = clampPage(page, totalPages);
  const items = buildPaginationItems(currentPage, totalPages);

  return (
    <nav className="nav-pagination" aria-label="分页导航">
      {currentPage > 1 ? (
        <Link
          className="nav-pagination-step"
          href={buildHref(currentPage - 1)}
          aria-label="上一页"
        >
          <ChevronLeft size={15} aria-hidden="true" />
          <span className="nav-pagination-step-label">上一页</span>
        </Link>
      ) : (
        <button
          type="button"
          className="nav-pagination-step"
          aria-label="上一页"
          disabled
        >
          <ChevronLeft size={15} aria-hidden="true" />
          <span className="nav-pagination-step-label">上一页</span>
        </button>
      )}

      <ol className="nav-pagination-list">
        {items.map((item) => {
          if (item.type === "ellipsis") {
            return (
              <li key={item.key} className="nav-pagination-item" aria-hidden="true">
                <span className="nav-pagination-ellipsis">
                  <MoreHorizontal size={15} />
                </span>
              </li>
            );
          }

          const isCurrent = item.page === currentPage;
          return (
            <li key={item.page} className="nav-pagination-item">
              {isCurrent ? (
                <span className="nav-pagination-page" aria-current="page">
                  {item.page}
                </span>
              ) : (
                <Link
                  className="nav-pagination-page"
                  href={buildHref(item.page)}
                  aria-label={`第 ${item.page} 页`}
                >
                  {item.page}
                </Link>
              )}
            </li>
          );
        })}
      </ol>

      {currentPage < totalPages ? (
        <Link
          className="nav-pagination-step"
          href={buildHref(currentPage + 1)}
          aria-label="下一页"
        >
          <span className="nav-pagination-step-label">下一页</span>
          <ChevronRight size={15} aria-hidden="true" />
        </Link>
      ) : (
        <button
          type="button"
          className="nav-pagination-step"
          aria-label="下一页"
          disabled
        >
          <span className="nav-pagination-step-label">下一页</span>
          <ChevronRight size={15} aria-hidden="true" />
        </button>
      )}
    </nav>
  );
}
