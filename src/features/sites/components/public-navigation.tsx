"use client";

import {
  ArrowRight,
  Check,
  Copy,
  ExternalLink,
  Folder,
  Lock,
  Menu,
  Pin,
  RefreshCw,
  Search,
  Settings,
  Tag,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import type { CategoryRecord } from "@/features/categories/types";
import type { SiteProfile } from "@/features/settings/types";
import type { TagRecord } from "@/features/tags/types";
import { CategoryIcon, SiteLogo } from "@/shared/ui";

import type {
  CategorySummary,
  CrossTagSummary,
  PublicSiteItem,
  SiteAccountRecord,
  SiteGroupPreview,
} from "../types";
import { FilterDropdown } from "./filter-dropdown";
import { PublicPagination } from "./public-pagination";

type Mode = "home" | "list" | "top";

type Props = {
  mode: Mode;
  profile: SiteProfile;
  isAuthenticated: boolean;
  adminConsolePath?: string;
  accountsApiBase?: string;
  categories: CategoryRecord[];
  tags: TagRecord[];
  groups?: SiteGroupPreview[];
  items?: PublicSiteItem[];
  total?: number;
  categoryTotal?: number;
  page: number;
  pageSize: number;
  search: string;
  selectedCategoryId?: string;
  selectedTagId?: string;
  crossTags?: CrossTagSummary[];
  crossCategories?: CategorySummary[];
};

function buildUrl(params: {
  top?: boolean | undefined;
  search?: string | undefined;
  category?: string | undefined;
  tag?: string | undefined;
  page?: number | undefined;
}) {
  const base = params.top ? "/top" : "/";
  const query = new URLSearchParams();
  if (params.search?.trim()) {
    query.set("search", params.search.trim());
  } else if (!params.top) {
    if (params.category) query.set("category", params.category);
    if (params.tag) query.set("tag", params.tag);
  }
  if (params.page && params.page > 1) {
    query.set("page", String(params.page));
  }
  const str = query.toString();
  return str ? `${base}?${str}` : base;
}

function SiteCard({
  site,
  onSelect,
}: {
  site: PublicSiteItem;
  onSelect: (site: PublicSiteItem) => void;
}) {
  return (
    <article className="nav-site">
      <button
        type="button"
        className="nav-site-body"
        aria-label={`查看 ${site.name} 详情`}
        onClick={() => onSelect(site)}
      />
      <a
        href={site.url}
        target="_blank"
        rel="noopener noreferrer"
        className="nav-site-external"
        aria-label={`打开 ${site.name}（新窗口）`}
        title="访问站点（新窗口）"
      >
        <ExternalLink size={16} />
      </a>
      <div className="nav-site-top">
        <SiteLogo logoKey={site.logoKey} name={site.name} size={44} />
        <div className="nav-site-name">
          <h3 title={site.name}>{site.name}</h3>
          <span title={site.host}>{site.host}</span>
        </div>
      </div>
      <p title={site.description}>{site.description || "暂无站点简介"}</p>
    </article>
  );
}

function SiteDetailModal({
  site,
  isAuthenticated,
  accountsApiBase,
  onClose,
}: {
  site: PublicSiteItem;
  isAuthenticated: boolean;
  accountsApiBase?: string | undefined;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const backdropPointerDownRef = useRef(false);
  const canLoadAccounts = Boolean(isAuthenticated && accountsApiBase);
  const [accounts, setAccounts] = useState<SiteAccountRecord[] | null>(null);
  const [loadingAccounts, setLoadingAccounts] = useState(canLoadAccounts);
  const [accountError, setAccountError] = useState<string | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) {
      dialog.showModal();
    }
  }, []);

  useEffect(() => {
    if (!canLoadAccounts || !accountsApiBase) return;
    const controller = new AbortController();
    fetch(`${accountsApiBase}/${encodeURIComponent(site.id)}/accounts`, {
      signal: controller.signal,
      cache: "no-store",
    })
      .then(async (res) => {
        if (!res.ok) throw new Error("读取账号失败");
        const json = (await res.json()) as { accounts?: SiteAccountRecord[] };
        setAccounts(json.accounts ?? []);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setAccountError(err instanceof Error ? err.message : "无法读取账号信息");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingAccounts(false);
      });
    return () => controller.abort();
  }, [site.id, canLoadAccounts, accountsApiBase]);

  async function copyText(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(key);
      setTimeout(() => setCopiedField((prev) => (prev === key ? null : prev)), 1500);
    } catch {
      setCopiedField(null);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="nav-dialog"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onPointerDown={(e) => {
        backdropPointerDownRef.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        const shouldClose = backdropPointerDownRef.current && e.target === e.currentTarget;
        backdropPointerDownRef.current = false;
        if (shouldClose) onClose();
      }}
      aria-labelledby="nav-detail-title"
    >
      <div className="nav-dialog-close">
        <button type="button" className="nav-icon-button" aria-label="关闭详情" onClick={onClose}>
          <X size={20} />
        </button>
      </div>
      <div className="nav-dialog-content">
        <header className="nav-detail-header">
          <SiteLogo logoKey={site.logoKey} name={site.name} size={64} />
          <div className="nav-detail-name">
            <h2 id="nav-detail-title">{site.name}</h2>
            <div className="nav-detail-url">
              <span title={site.url}>{site.url}</span>
              <a
                href={site.url}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`访问 ${site.name}（新窗口）`}
                title="访问站点（新窗口）"
              >
                <ExternalLink size={16} />
              </a>
            </div>
          </div>
        </header>

        {site.description ? <p className="nav-description">{site.description}</p> : null}

        <div className="nav-detail-taxonomy">
          <Link
            href={buildUrl({ category: site.category.id })}
            className="nav-taxonomy-link"
            onClick={onClose}
          >
            <Folder size={16} aria-hidden="true" />
            <span>{site.category.name}</span>
          </Link>
          {site.tags.length > 0 ? (
            <div className="nav-detail-tags">
              {site.tags.map((tag) => (
                <Link
                  key={tag.id}
                  href={buildUrl({ tag: tag.id })}
                  className="nav-taxonomy-link"
                  onClick={onClose}
                >
                  <Tag size={16} aria-hidden="true" />
                  <span>{tag.name}</span>
                </Link>
              ))}
            </div>
          ) : null}
        </div>

        {isAuthenticated ? (
          loadingAccounts ? (
            <div className="nav-account-status nav-account-skeleton" role="status" aria-label="正在加载账号资料">
              <span />
              <span />
            </div>
          ) : accountError ? (
            <div className="nav-account-status" role="alert">
              <p className="text-sm text-red-600">{accountError}</p>
            </div>
          ) : accounts && accounts.length > 0 ? (
            <section className="nav-accounts" aria-labelledby="nav-accounts-heading">
              <div className="nav-accounts-heading">
                <h3 id="nav-accounts-heading">账号资料</h3>
                <span>{accounts.length} 个账号</span>
              </div>
              {accounts.map((account) => (
                <article key={account.id} className="nav-account">
                  {(
                    [
                      ["用户名", account.username, `${account.id}-user`],
                      ["密码", account.password, `${account.id}-pwd`],
                      ["邮箱", account.email, `${account.id}-email`],
                      ["备注", account.notes, `${account.id}-notes`],
                    ] as const
                  ).map(([label, value, copyKey]) =>
                    value ? (
                      <div className="nav-secret-row" key={copyKey}>
                        <span>{label}</span>
                        <pre>{value}</pre>
                        <button
                          type="button"
                          className="nav-icon-button"
                          title={`复制${label}`}
                          onClick={() => void copyText(copyKey, value)}
                        >
                          {copiedField === copyKey ? <Check size={14} /> : <Copy size={14} />}
                        </button>
                      </div>
                    ) : null,
                  )}
                </article>
              ))}
              {copiedField ? (
                <p className="nav-copy-notice" role="status">
                  已复制到剪贴板
                </p>
              ) : null}
            </section>
          ) : null
        ) : null}
      </div>
    </dialog>
  );
}

export function PublicNavigation({
  mode,
  profile,
  isAuthenticated,
  adminConsolePath,
  accountsApiBase,
  categories,
  tags,
  groups = [],
  items = [],
  total = 0,
  categoryTotal,
  page,
  pageSize,
  search,
  selectedCategoryId,
  selectedTagId,
  crossTags = [],
  crossCategories = [],
}: Props) {
  const router = useRouter();
  const [selectedSite, setSelectedSite] = useState<PublicSiteItem | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const drawerBackdropDownRef = useRef(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = (searchInputRef.current?.value ?? "").trim();
    router.push(buildUrl({ search: trimmed || undefined }));
    setDrawerOpen(false);
  }

  const activeCategory = categories.find((c) => c.id === selectedCategoryId);
  const activeTag = tags.find((t) => t.id === selectedTagId);
  // 仅管理员登录后可见的分类页面，在站点列表前直接展开该分类下的全部标签用于快速筛选
  const showInlineCategoryTags = Boolean(
    mode === "list" && !search && selectedCategoryId && activeCategory?.requiresLogin && crossTags.length > 0,
  );
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const sidebarContent = (
    <>
      <div className="nav-sidebar-scroll">
        {categories.length > 0 ? (
          <section className="nav-sidebar-categories" aria-label="站点分类">
            <h2>站点分类</h2>
            <nav className="nav-categories" aria-label="分类导航">
              {categories.map((cat) => {
                const isSelected = selectedCategoryId === cat.id;
                return (
                  <Link
                    key={cat.id}
                    href={isSelected ? "/" : buildUrl({ category: cat.id })}
                    aria-current={isSelected ? "page" : undefined}
                    title={isSelected ? "再次点击返回首页" : undefined}
                    onClick={() => setDrawerOpen(false)}
                  >
                    <CategoryIcon value={cat.iconKey} size={18} />
                    <span className="flex-1 truncate">{cat.name}</span>
                    {cat.requiresLogin ? <Lock size={13} aria-label="仅登录可见" /> : null}
                  </Link>
                );
              })}
            </nav>
          </section>
        ) : null}

        {tags.length > 0 ? (
          <section className="nav-sidebar-tags" aria-label="标签筛选">
            <h2>常用标签</h2>
            <nav>
              {tags.map((tag) => {
                const isSelected = !selectedCategoryId && selectedTagId === tag.id;
                return (
                  <Link
                    key={tag.id}
                    href={isSelected ? "/" : buildUrl({ tag: tag.id })}
                    aria-current={isSelected ? "page" : undefined}
                    title={isSelected ? "再次点击返回首页" : undefined}
                    onClick={() => setDrawerOpen(false)}
                  >
                    {tag.name}
                  </Link>
                );
              })}
            </nav>
          </section>
        ) : null}
      </div>
      <footer className="nav-copyright">
        近墨者的私藏导航
      </footer>
    </>
  );

  return (
    <div className="nav-shell">
      <header className="nav-header">
        <div className="nav-header-brand">
          <button
            type="button"
            className="nav-icon-button nav-menu-toggle"
            aria-label="打开导航菜单"
            onClick={() => setDrawerOpen(true)}
          >
            <Menu size={20} />
          </button>
          <Link href="/" className="site-brand">
            <span className="site-brand__logo">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={profile.siteLogoKey ? `/api/logos/${encodeURIComponent(profile.siteLogoKey)}/64` : "/logo.svg"}
                alt={profile.siteName}
              />
            </span>
            <span className="site-brand__name">{profile.siteName}</span>
          </Link>
        </div>

        <div className="nav-session">
          <form key={search} className="nav-search" role="search" onSubmit={handleSearchSubmit}>
            <Search size={16} aria-hidden="true" />
            <input
              ref={searchInputRef}
              type="search"
              aria-label="搜索站点名称或域名"
              placeholder="搜索名称或域名..."
              defaultValue={search}
            />
            {search ? (
              <button
                type="button"
                className="nav-icon-button"
                aria-label="清空搜索"
                onClick={() => {
                  if (searchInputRef.current) searchInputRef.current.value = "";
                  router.push("/");
                }}
              >
                <X size={15} />
              </button>
            ) : null}
          </form>
          <Link
            href="/top"
            className="nav-header-top-link"
            aria-current={mode === "top" ? "page" : undefined}
          >
            <Pin size={15} aria-hidden="true" />
            <span>置顶站点</span>
          </Link>
          {isAuthenticated && adminConsolePath ? (
            <Link href={adminConsolePath} className="nav-header-top-link" title="前往管理后台">
              <Settings size={15} aria-hidden="true" />
              <span>管理后台</span>
            </Link>
          ) : null}
        </div>
      </header>

      <aside className="nav-sidebar">{sidebarContent}</aside>

      {drawerOpen ? (
        <div
          className="fixed inset-0 z-50 flex bg-black/35"
          onPointerDown={(e) => {
            drawerBackdropDownRef.current = e.target === e.currentTarget;
          }}
          onClick={(e) => {
            const shouldClose = drawerBackdropDownRef.current && e.target === e.currentTarget;
            drawerBackdropDownRef.current = false;
            if (shouldClose) setDrawerOpen(false);
          }}
        >
          <div className="nav-drawer-panel w-[300px] max-w-[85vw] bg-white">
            <header>
              <Link href="/" className="site-brand" onClick={() => setDrawerOpen(false)}>
                <span className="site-brand__logo">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={
                      profile.siteLogoKey ? `/api/logos/${encodeURIComponent(profile.siteLogoKey)}/64` : "/logo.svg"
                    }
                    alt={profile.siteName}
                  />
                </span>
                <span className="site-brand__name">{profile.siteName}</span>
              </Link>
              <button
                type="button"
                className="nav-icon-button"
                aria-label="关闭导航菜单"
                onClick={() => setDrawerOpen(false)}
              >
                <X size={20} />
              </button>
            </header>
            {sidebarContent}
          </div>
        </div>
      ) : null}

      <main className="nav-results">
        {mode === "home" ? (
          groups.length === 0 ? (
            <section className="nav-card">
              <div className="nav-empty">
                <p>当前暂无已发布的导航站点。</p>
              </div>
            </section>
          ) : (
            groups.map((group) => (
              <section key={group.category.id} className="nav-group">
                <header>
                  <div>
                    <h2>{group.category.name}</h2>
                    <span>{group.total} 个站点</span>
                  </div>
                  <Link href={buildUrl({ category: group.category.id })}>
                    <span>查看全部</span>
                    <ArrowRight size={14} aria-hidden="true" />
                  </Link>
                </header>
                <div className="nav-grid">
                  {group.items.map((site) => (
                    <SiteCard key={site.id} site={site} onSelect={setSelectedSite} />
                  ))}
                </div>
              </section>
            ))
          )
        ) : (
          <section className="nav-card">
            <div className="nav-results-bar">
              {search ? (
                <div className="nav-results-bar-info">
                  <span className="nav-results-bar-title">搜索结果</span>
                  <span className="nav-search-term">“{search}”</span>
                  <span>共 {total} 个</span>
                  <Link href="/">清除搜索</Link>
                </div>
              ) : mode === "top" ? (
                <>
                  <span className="nav-results-bar-title">置顶站点</span>
                  <div className="nav-results-bar-right">
                    <span className="nav-results-bar-count">共 {total} 个</span>
                    <Link href="/">返回首页</Link>
                  </div>
                </>
              ) : selectedCategoryId ? (
                <>
                  <span className="nav-results-bar-title">{activeCategory?.name ?? "分类列表"}</span>
                  <div className="nav-results-bar-right">
                    <span className="nav-results-bar-count">共 {total} 个</span>
                    {!showInlineCategoryTags && crossTags.length > 0 ? (
                      <FilterDropdown
                        label="标签"
                        ariaLabel="按标签筛选"
                        placeholder="全部标签"
                        value={selectedTagId ?? ""}
                        options={crossTags.map((tag) => ({ value: tag.id, label: tag.name }))}
                        onChange={(nextTagId) =>
                          router.push(
                            buildUrl({
                              category: selectedCategoryId,
                              tag: nextTagId || undefined,
                            }),
                          )
                        }
                      />
                    ) : null}
                  </div>
                </>
              ) : (
                <>
                  <span className="nav-results-bar-title">标签：{activeTag?.name ?? "站点列表"}</span>
                  <div className="nav-results-bar-right">
                    <span className="nav-results-bar-count">共 {total} 个</span>
                    {crossCategories.length > 0 ? (
                      <FilterDropdown
                        label="分类"
                        ariaLabel="按分类筛选"
                        placeholder="全部分类"
                        value={selectedCategoryId ?? ""}
                        options={crossCategories.map((cat) => ({ value: cat.id, label: cat.name }))}
                        onChange={(nextCategoryId) =>
                          router.push(
                            buildUrl({
                              category: nextCategoryId || undefined,
                              tag: selectedTagId,
                            }),
                          )
                        }
                      />
                    ) : null}
                  </div>
                </>
              )}
            </div>

            {showInlineCategoryTags && selectedCategoryId ? (
              <nav className="nav-standalone-tags" aria-label="当前分类标签筛选">
                <Link
                  href={buildUrl({ category: selectedCategoryId })}
                  className="nav-standalone-tag"
                  data-active={!selectedTagId}
                  aria-current={!selectedTagId ? "page" : undefined}
                >
                  <span>全部</span>
                  <span className="nav-standalone-tag-count">{categoryTotal ?? total}</span>
                </Link>
                {crossTags.map((tag) => {
                  const isActive = selectedTagId === tag.id;
                  return (
                    <Link
                      key={tag.id}
                      href={
                        isActive
                          ? buildUrl({ category: selectedCategoryId })
                          : buildUrl({ category: selectedCategoryId, tag: tag.id })
                      }
                      className="nav-standalone-tag"
                      data-active={isActive}
                      aria-current={isActive ? "page" : undefined}
                      title={isActive ? "再次点击查看该分类全部站点" : `仅查看标签“${tag.name}”`}
                    >
                      <span>{tag.name}</span>
                      <span className="nav-standalone-tag-count">{tag.siteCount}</span>
                    </Link>
                  );
                })}
              </nav>
            ) : null}

            {items.length === 0 ? (
              <div className="nav-empty">
                <p>当前条件下没有匹配的站点。</p>
                <Link href={mode === "top" ? "/top" : "/"}>
                  <span className="inline-flex items-center gap-1">
                    <RefreshCw size={14} /> 返回浏览全部
                  </span>
                </Link>
              </div>
            ) : (
              <>
                <div className="nav-grid">
                  {items.map((site) => (
                    <SiteCard key={site.id} site={site} onSelect={setSelectedSite} />
                  ))}
                </div>

                <PublicPagination
                  page={page}
                  totalPages={totalPages}
                  buildHref={(targetPage) =>
                    buildUrl({
                      top: mode === "top",
                      search: search || undefined,
                      category: selectedCategoryId,
                      tag: selectedTagId,
                      page: targetPage,
                    })
                  }
                />
              </>
            )}
          </section>
        )}

        <footer className="nav-footer">
          <span>
            © {new Date().getFullYear()} {profile.siteName}
            {profile.footerCopyright ? ` · ${profile.footerCopyright}` : ""}
          </span>
        </footer>
      </main>

      {selectedSite ? (
        <SiteDetailModal
          site={selectedSite}
          isAuthenticated={isAuthenticated}
          accountsApiBase={accountsApiBase}
          onClose={() => setSelectedSite(null)}
        />
      ) : null}
    </div>
  );
}
