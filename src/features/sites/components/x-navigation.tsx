"use client";

import { Check, Copy, ExternalLink, Tag, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import { SiteLogo } from "@/shared/ui";

import type { ManagedAccountRecord, PrivateTagSummary, XSite } from "../types";

function getDomain(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

function XSiteDetailDialog({
  site,
  accountsApiBase,
  onSelectTag,
  onClose,
}: {
  site: XSite;
  accountsApiBase?: string | undefined;
  onSelectTag: (tagId: string) => void;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const backdropPointerDownRef = useRef(false);
  const canLoadAccounts = Boolean(site.id && accountsApiBase);
  const [accounts, setAccounts] = useState<ManagedAccountRecord[] | null>(null);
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
    if (!canLoadAccounts || !site.id || !accountsApiBase) return;
    const controller = new AbortController();
    fetch(`${accountsApiBase}/${encodeURIComponent(site.id)}/accounts`, {
      signal: controller.signal,
      cache: "no-store",
    })
      .then(async (res) => {
        if (!res.ok) throw new Error("读取账号失败");
        const json = (await res.json()) as { accounts?: ManagedAccountRecord[] };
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
            <h2>{site.name}</h2>
            <div className="nav-detail-url">
              <span title={site.url}>{site.url}</span>
              <a href={site.url} target="_blank" rel="noopener noreferrer" aria-label="访问站点">
                <ExternalLink size={16} />
              </a>
            </div>
          </div>
        </header>
        {site.description ? <p className="nav-description">{site.description}</p> : null}

        {site.tags && site.tags.length > 0 ? (
          <div className="nav-standalone-detail-tags">
            {site.tags.map((tag) => (
              <button
                key={tag.id}
                type="button"
                className="nav-standalone-detail-tag"
                onClick={() => {
                  onSelectTag(tag.id);
                  onClose();
                }}
              >
                <Tag size={13} aria-hidden="true" />
                <span>{tag.name}</span>
              </button>
            ))}
          </div>
        ) : null}

        {canLoadAccounts ? (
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
            <section className="nav-accounts" aria-labelledby="x-nav-accounts-heading">
              <div className="nav-accounts-heading">
                <h3 id="x-nav-accounts-heading">账号资料</h3>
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

export function XNavigation({
  sites,
  tags = [],
  accountsApiBase,
}: {
  sites: XSite[];
  tags?: PrivateTagSummary[];
  accountsApiBase?: string;
}) {
  const [selected, setSelected] = useState<XSite | null>(null);
  const [selectedTagId, setSelectedTagId] = useState<string | null>(null);

  const tagCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const site of sites) {
      for (const tag of site.tags ?? []) {
        map.set(tag.id, (map.get(tag.id) ?? 0) + 1);
      }
    }
    return map;
  }, [sites]);

  const visibleSites = useMemo(() => {
    if (!selectedTagId) return sites;
    return sites.filter((site) => site.tags?.some((tag) => tag.id === selectedTagId));
  }, [sites, selectedTagId]);

  return (
    <div className="nav-standalone">
      <div className="nav-standalone-container">
        {tags.length > 0 ? (
          <nav className="nav-standalone-tags" aria-label="独立站点标签筛选">
            <button
              type="button"
              className="nav-standalone-tag"
              data-active={selectedTagId === null}
              aria-pressed={selectedTagId === null}
              onClick={() => setSelectedTagId(null)}
            >
              <span>全部</span>
              <span className="nav-standalone-tag-count">{sites.length}</span>
            </button>
            {tags.map((tag) => {
              const active = selectedTagId === tag.id;
              return (
                <button
                  key={tag.id}
                  type="button"
                  className="nav-standalone-tag"
                  data-active={active}
                  aria-pressed={active}
                  onClick={() => setSelectedTagId((prev) => (prev === tag.id ? null : tag.id))}
                >
                  <span>{tag.name}</span>
                  <span className="nav-standalone-tag-count">{tagCounts.get(tag.id) ?? 0}</span>
                </button>
              );
            })}
          </nav>
        ) : null}

        {visibleSites.length === 0 ? (
          <div className="nav-empty">
            <p>{selectedTagId ? "该标签下暂无可用站点。" : "当前暂无可用站点。"}</p>
            {selectedTagId ? (
              <button
                type="button"
                className="secondary-action"
                style={{ marginTop: 12 }}
                onClick={() => setSelectedTagId(null)}
              >
                查看全部站点
              </button>
            ) : null}
          </div>
        ) : (
          <div className="nav-grid">
            {visibleSites.map((site) => (
              <article key={site.id ?? site.url} className="nav-site">
                <button
                  type="button"
                  className="nav-site-body"
                  aria-label={`查看 ${site.name} 详情`}
                  onClick={() => setSelected(site)}
                />
                <a
                  href={site.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="nav-site-external"
                  aria-label={`打开 ${site.name}（新窗口）`}
                >
                  <ExternalLink size={16} />
                </a>
                <div className="nav-site-top">
                  <SiteLogo logoKey={site.logoKey} name={site.name} size={44} />
                  <div className="nav-site-name">
                    <h3 title={site.name}>{site.name}</h3>
                    <span title={site.url}>{getDomain(site.url)}</span>
                  </div>
                </div>
                <p title={site.description}>{site.description}</p>
              </article>
            ))}
          </div>
        )}
      </div>

      {selected ? (
        <XSiteDetailDialog
          key={selected.id ?? selected.url}
          site={selected}
          accountsApiBase={accountsApiBase}
          onSelectTag={(tagId) => setSelectedTagId(tagId)}
          onClose={() => setSelected(null)}
        />
      ) : null}
    </div>
  );
}
