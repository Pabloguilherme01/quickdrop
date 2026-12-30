import { MAX_CATEGORY, MAX_NAME, MAX_TEXT, MAX_TITLE, MAX_URL } from "./types.ts";

export function stripControl(value: string): string {
  let out = "";
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (
      (code >= 0x00 && code <= 0x08) ||
      code === 0x0b ||
      code === 0x0c ||
      (code >= 0x0e && code <= 0x1f) ||
      code === 0x7f
    ) {
      continue;
    }
    out += value[i];
  }
  return out;
}

export function normalizeText(value: string): string {
  return stripControl(value).trim().replace(/\s+/g, " ").toLowerCase();
}

export function clip(value: string, max: number): string {
  return value.length <= max ? value : value.slice(0, max);
}

export function boundedText(
  value: string,
  max: number,
): { ok: true; value: string } | { ok: false; error: string } {
  const cleaned = stripControl(value);
  if (cleaned.length > max) {
    return { ok: false, error: `Texto longo demais. O limite é ${max.toLocaleString("pt-BR")} caracteres.` };
  }
  return { ok: true, value: cleaned };
}

export function canonicalUrl(raw: string): string | null {
  const trimmed = stripControl(raw).trim();
  if (!trimmed || trimmed.length > MAX_URL || /\s/.test(trimmed)) return null;
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (!url.hostname) return null;
  url.username = "";
  url.password = "";
  url.hash = "";
  url.hostname = url.hostname.toLowerCase();
  if (url.pathname.length > 1 && url.pathname.endsWith("/")) {
    url.pathname = url.pathname.slice(0, -1);
  }
  const serialized = url.toString();
  return serialized.length > MAX_URL ? null : serialized;
}

export function loneUrl(text: string): string | null {
  const trimmed = text.trim();
  if (!trimmed || /\s/.test(trimmed)) return null;
  return canonicalUrl(trimmed);
}

export function safeFileName(name: string): string {
  const base = stripControl(name).replace(/[/\\]/g, "").trim();
  const clipped = clip(base || "imagem", MAX_NAME);
  return clipped;
}

export function formatBytes(size: number): string {
  if (!Number.isFinite(size) || size < 0) return "0 B";
  if (size < 1024) return `${Math.round(size)} B`;
  if (size < 1024 * 1024) return `${Math.round(size / 1024)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

export function relativeTime(ts: number, now = Date.now()): string {
  const delta = Math.max(0, now - ts);
  const seconds = Math.round(delta / 1000);
  if (seconds < 45) return "agora";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `há ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `há ${hours} h`;
  const days = Math.round(hours / 24);
  if (days < 30) return `há ${days} d`;
  return new Date(ts).toLocaleDateString("pt-BR");
}

export const TEXT_LIMITS = { MAX_TEXT, MAX_TITLE, MAX_URL, MAX_CATEGORY, MAX_NAME };
