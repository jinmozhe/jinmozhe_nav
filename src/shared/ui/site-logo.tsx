"use client";

import { Globe } from "lucide-react";
import { useState } from "react";

export function SiteLogo({
  logoKey,
  name,
  size = 44,
}: {
  logoKey: string | null | undefined;
  name: string;
  size?: 32 | 44 | 64;
}) {
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const failed = Boolean(logoKey && failedKey === logoKey);
  const imgSize = size === 64 ? 128 : 64;

  if (!logoKey || failed) {
    return (
      <span className="nav-site-icon" style={{ width: size, height: size, flexBasis: `${size}px` }}>
        <Globe size={Math.round(size * 0.45)} aria-hidden="true" />
      </span>
    );
  }

  return (
    <span className="nav-site-icon" style={{ width: size, height: size, flexBasis: `${size}px` }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={`/api/logos/${encodeURIComponent(logoKey)}/${imgSize}`}
        alt={name}
        width={size}
        height={size}
        onError={() => setFailedKey(logoKey)}
      />
    </span>
  );
}
