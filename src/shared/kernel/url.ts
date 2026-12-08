/** 校验并返回安全的 HTTP(S) 网址以及解析出的主机名 */
export function normalizeHttpUrl(raw: string): { url: string; host: string } {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2000) {
    throw new Error("网址长度必须在 1 至 2000 个字符之间");
  }
  if (/[\u0000-\u001f\\]/.test(trimmed)) {
    throw new Error("网址包含非法字符");
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("请输入有效的 HTTP 或 HTTPS 网址");
  }
  if (!["http:", "https:"].includes(parsed.protocol) || !parsed.hostname) {
    throw new Error("网址必须以 http:// 或 https:// 开头");
  }
  if (parsed.username || parsed.password) {
    throw new Error("网址中不能包含登录凭据");
  }
  return {
    url: trimmed,
    host: parsed.hostname.toLowerCase(),
  };
}

/** 转义 SQLite LIKE 通配符 */
export function escapeLikePattern(term: string): string {
  return term.replace(/[\\%_]/g, (char) => `\\${char}`);
}
