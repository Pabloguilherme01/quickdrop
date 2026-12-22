import { canonicalUrl, stripControl } from "./text.ts";
import { MAX_TEXT, MAX_TITLE, MAX_URL } from "./types.ts";

export type ShareDraft = {
  title: string;
  text: string;
  url: string;
};

export type ShareComposer = {
  text: string;
  url: string;
  kind: "note" | "link";
};

function param(params: URLSearchParams, key: string, max: number): string {
  return stripControl(params.get(key) ?? "").slice(0, max);
}

/** Official Web Share Target GET shape, only when this page was opened on purpose with share=1. */
export function parseShareSearch(search: string): ShareDraft | null {
  const raw = search.startsWith("?") ? search.slice(1) : search;
  const params = new URLSearchParams(raw);
  if (params.get("share") !== "1") return null;
  const title = param(params, "title", MAX_TITLE).trim();
  const text = param(params, "text", MAX_TEXT).trim();
  const url = param(params, "url", MAX_URL).trim();
  if (!title && !text && !url) return null;
  return { title, text, url };
}

export function shareToComposer(draft: ShareDraft): ShareComposer {
  const url = canonicalUrl(draft.url) ?? "";
  const parts = [draft.title.trim(), draft.text.trim()].filter(Boolean);
  const text = parts.filter((part) => (url ? canonicalUrl(part) !== url : true)).join("\n\n");
  if (url) return { text, url, kind: "link" };
  return { text: text || draft.title.trim(), url: "", kind: "note" };
}

export type OutgoingShare = "shared" | "unsupported" | "aborted";

export async function shareOut(data: { title: string; text: string; url?: string }): Promise<OutgoingShare> {
  if (typeof navigator === "undefined" || typeof navigator.share !== "function") return "unsupported";
  const payload: ShareData = { title: data.title, text: data.text };
  if (data.url) payload.url = data.url;
  try {
    if (typeof navigator.canShare === "function" && !navigator.canShare(payload)) {
      delete payload.url;
      if (!navigator.canShare(payload)) return "unsupported";
    }
    await navigator.share(payload);
    return "shared";
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") return "aborted";
    return "unsupported";
  }
}
