"use client";

import {
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  ExternalLink,
  Folder,
  Globe,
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
  PublicSiteItem,
  SiteAccountRecord,
  SiteGroupPreview,
  TagSummary,
} from "../types";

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
  page: number;
  pageSize: number;
  search: string;
  selectedCategoryId?: string;
  selectedTagId?: string;
  crossTags?: TagSummary[];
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
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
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
              {accounts.map((account, idx) => (
                <article key={account.id} className="nav-account">
                  <div className="nav-account-heading">
                    <h4>{account.label || `账号 ${idx + 1}`}</h4>
                    <span className="nav-account-state" data-active={account.isActive}>
                      {account.isActive ? "已启用" : "已停用"}
                    </span>
                  </div>
                  {(
                    [
                      ["用户名", account.username, `${account.id}-user`],
                      ["密码", account.password, `${account.id}-pwd`],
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
                          {copiedField === copyKey ? <Check size={16} /> : <Copy size={16} />}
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
  const searchInputRef = useRef<HTMLInputElement>(null);

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = (searchInputRef.current?.value ?? "").trim();
    router.push(buildUrl({ search: trimmed || undefined }));
    setDrawerOpen(false);
  }

  const activeCategory = categories.find((c) => c.id === selectedCategoryId);
  const activeTag = tags.find((t) => t.id === selectedTagId);
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const year = new Date().getFullYear();

  const sidebarContent = (
    <>
      <div className="nav-sidebar-scroll">
        <nav className="nav-categories" aria-label="分类导航">
          <Link
            href="/"
            aria-current={mode === "home" ? "page" : undefined}
            onClick={() => setDrawerOpen(false)}
          >
            <Globe size={18} aria-hidden="true" />
            <span>全部站点</span>
          </Link>
          {categories.map((cat) => (
            <Link
              key={cat.id}
              href={buildUrl({ category: cat.id })}
              aria-current={selectedCategoryId === cat.id ? "page" : undefined}
              onClick={() => setDrawerOpen(false)}
            >
              <CategoryIcon value={cat.iconKey} size={18} />
              <span className="flex-1 truncate">{cat.name}</span>
              {cat.requiresLogin ? <Lock size={13} aria-label="仅登录可见" /> : null}
            </Link>
          ))}
        </nav>

        {tags.length > 0 ? (
          <section className="nav-sidebar-tags" aria-label="标签筛选">
            <h2>常用标签</h2>
            <nav>
              {tags.map((tag) => (
                <Link
                  key={tag.id}
                  href={buildUrl({ tag: tag.id })}
                  aria-current={!selectedCategoryId && selectedTagId === tag.id ? "page" : undefined}
                  onClick={() => setDrawerOpen(false)}
                >
                  {tag.name}
                </Link>
              ))}
            </nav>
          </section>
        ) : null}
      </div>
      <footer className="nav-copyright">
        © {year} {profile.siteName}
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
              {profile.siteLogoKey ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={`/api/logos/${encodeURIComponent(profile.siteLogoKey)}/64`} alt={profile.siteName} />
              ) : (
                <Globe size={18} aria-hidden="true" />
              )}
            </span>
            <span className="site-brand__name">{profile.siteName}</span>
          </Link>
        </div>

        <div className="nav-session">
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
          onClick={(e) => {
            if (e.target === e.currentTarget) setDrawerOpen(false);
          }}
        >
          <div className="nav-drawer-panel w-[300px] max-w-[85vw] bg-white">
            <header>
              <span className="font-bold">{profile.siteName}</span>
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

      <form key={search} className="nav-search" role="search" onSubmit={handleSearchSubmit}>
        <Search size={17} aria-hidden="true" />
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

      <main className="nav-results">
        {mode === "home" ? (
          groups.length === 0 ? (
            <div className="nav-empty">
              <p>当前暂无已发布的导航站点。</p>
            </div>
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
          <>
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
                    {crossTags.length > 0 ? (
                      <label>
                        <span>标签</span>
                        <span className="nav-select-wrap">
                          <select
                            aria-label="按标签筛选"
                            value={selectedTagId ?? ""}
                            onChange={(e) =>
                              router.push(
                                buildUrl({
                                  category: selectedCategoryId,
                                  tag: e.target.value || undefined,
                                }),
                              )
                            }
                          >
                            <option value="">全部标签</option>
                            {crossTags.map((tag) => (
                              <option key={tag.id} value={tag.id}>
                                {tag.name}
                              </option>
                            ))}
                          </select>
                        </span>
                      </label>
                    ) : null}
                  </div>
                </>
              ) : (
                <>
                  <span className="nav-results-bar-title">标签：{activeTag?.name ?? "站点列表"}</span>
                  <div className="nav-results-bar-right">
                    <span className="nav-results-bar-count">共 {total} 个</span>
                    {crossCategories.length > 0 ? (
                      <label>
                        <span>分类</span>
                        <span className="nav-select-wrap">
                          <select
                            aria-label="按分类筛选"
                            value={selectedCategoryId ?? ""}
                            onChange={(e) =>
                              router.push(
                                buildUrl({
                                  category: e.target.value || undefined,
                                  tag: selectedTagId,
                                }),
                              )
                            }
                          >
                            <option value="">全部分类</option>
                            {crossCategories.map((cat) => (
                              <option key={cat.id} value={cat.id}>
                                {cat.name}
                              </option>
                            ))}
                          </select>
                        </span>
                      </label>
                    ) : null}
                  </div>
                </>
              )}
            </div>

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

                {totalPages > 1 ? (
                  <nav className="nav-pagination" aria-label="分页导航">
                    {page > 1 ? (
                      <Link
                        className="secondary-action"
                        href={buildUrl({
                          top: mode === "top",
                          search: search || undefined,
                          category: selectedCategoryId,
                          tag: selectedTagId,
                          page: page - 1,
                        })}
                      >
                        <ArrowLeft size={14} /> 上一页
                      </Link>
                    ) : (
                      <button type="button" className="secondary-action" disabled>
                        <ArrowLeft size={14} /> 上一页
                      </button>
                    )}
                    <span>
                      第 {page} / {totalPages} 页
                    </span>
                    {page < totalPages ? (
                      <Link
                        className="secondary-action"
                        href={buildUrl({
                          top: mode === "top",
                          search: search || undefined,
                          category: selectedCategoryId,
                          tag: selectedTagId,
                          page: page + 1,
                        })}
                      >
                        下一页 <ArrowRight size={14} />
                      </Link>
                    ) : (
                      <button type="button" className="secondary-action" disabled>
                        下一页 <ArrowRight size={14} />
                      </button>
                    )}
                  </nav>
                ) : null}
              </>
            )}
          </>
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
