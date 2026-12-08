"use client";

import { ExternalLink, Globe, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import type { XSite } from "../types";

function getDomain(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

export function XNavigation({ sites }: { sites: XSite[] }) {
  const [selected, setSelected] = useState<XSite | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (selected && dialog && !dialog.open) {
      dialog.showModal();
    }
  }, [selected]);

  return (
    <div className="nav-standalone">
      <div className="nav-standalone-container">
        {sites.length === 0 ? (
          <div className="nav-empty">
            <p>当前暂无可用站点。</p>
          </div>
        ) : (
          <div className="nav-grid">
            {sites.map((site) => (
              <article key={site.url} className="nav-site">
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
                  <span className="nav-site-icon">
                    <Globe size={20} aria-hidden="true" />
                  </span>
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
        <dialog
          ref={dialogRef}
          className="nav-dialog"
          onCancel={(e) => {
            e.preventDefault();
            setSelected(null);
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelected(null);
          }}
        >
          <div className="nav-dialog-close">
            <button
              type="button"
              className="nav-icon-button"
              aria-label="关闭详情"
              onClick={() => setSelected(null)}
            >
              <X size={20} />
            </button>
          </div>
          <div className="nav-dialog-content">
            <header className="nav-detail-header">
              <span className="nav-site-icon">
                <Globe size={28} aria-hidden="true" />
              </span>
              <div className="nav-detail-name">
                <h2>{selected.name}</h2>
                <div className="nav-detail-url">
                  <span title={selected.url}>{selected.url}</span>
                  <a href={selected.url} target="_blank" rel="noopener noreferrer" aria-label="访问站点">
                    <ExternalLink size={16} />
                  </a>
                </div>
              </div>
            </header>
            {selected.description ? <p className="nav-description">{selected.description}</p> : null}
          </div>
        </dialog>
      ) : null}
    </div>
  );
}
