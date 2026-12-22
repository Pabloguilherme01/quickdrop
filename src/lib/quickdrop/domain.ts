import { kindLabel } from "./labels.ts";
import { canonicalUrl, clip, normalizeText, safeFileName, stripControl } from "./text.ts";
import {
  IMAGE_MIMES,
  ITEM_KINDS,
  MAX_CATEGORY,
  MAX_IMAGE_BYTES,
  MAX_TEXT,
  MAX_TITLE,
  type Category,
  type DropItem,
  type ImageMeta,
  type ImageMime,
  type ItemKind,
  type ItemSource,
  type Library,
  type ViewFilter,
} from "./types.ts";

export type CaptureInput = {
  kind: ItemKind;
  text: string;
  url: string;
  categoryId: string | null;
  image: ImageMeta | null;
};

export type ValidCapture = {
  kind: ItemKind;
  title: string;
  body: string;
  url: string;
  categoryId: string | null;
  image: ImageMeta | null;
};

export function checkImage(input: { mime: string; size: number }): { ok: true; mime: ImageMime } | { ok: false; error: string } {
  if (!IMAGE_MIMES.includes(input.mime as ImageMime)) {
    return { ok: false, error: "Formato não aceito. Use JPEG, PNG, WebP ou GIF." };
  }
  if (!Number.isFinite(input.size) || input.size <= 0) {
    return { ok: false, error: "Arquivo vazio." };
  }
  if (input.size > MAX_IMAGE_BYTES) {
    return { ok: false, error: "Arquivo grande demais. O limite é 4 MB." };
  }
  return { ok: true, mime: input.mime as ImageMime };
}

export function fingerprintFor(input: {
  kind: ItemKind;
  title: string;
  body: string;
  url: string;
  imageSha: string | null;
}): string {
  if (input.kind === "image") {
    return `image:${input.imageSha ?? ""}`;
  }
  if (input.kind === "link") {
    return `link:${canonicalUrl(input.url) ?? normalizeText(input.url)}`;
  }
  const text = normalizeText(`${input.title}\n${input.body}`);
  const imagePart = input.imageSha ? `\n${input.imageSha}` : "";
  return `${input.kind}:${text}${imagePart}`;
}

function categoryOk(categoryId: string | null, categories: Category[]): string | null {
  if (!categoryId) return null;
  return categories.some((category) => category.id === categoryId) ? categoryId : null;
}

export function validateCapture(
  input: CaptureInput,
  categories: Category[],
): { ok: true; value: ValidCapture } | { ok: false; error: string } {
  if (!ITEM_KINDS.includes(input.kind)) {
    return { ok: false, error: "Tipo de registro inválido." };
  }
  if (input.text.length > MAX_TEXT) {
    return {
      ok: false,
      error: `Texto longo demais. O limite é ${MAX_TEXT.toLocaleString("pt-BR")} caracteres.`,
    };
  }
  const text = stripControl(input.text).trim();
  const categoryId = categoryOk(input.categoryId, categories);

  if (input.kind === "image") {
    if (!input.image) return { ok: false, error: "Escolha uma imagem." };
    const imageCheck = checkImage({ mime: input.image.mime, size: input.image.size });
    if (!imageCheck.ok) return imageCheck;
    if (!/^[a-f0-9]{64}$/.test(input.image.sha256)) {
      return { ok: false, error: "Não foi possível identificar a imagem." };
    }
    const title = text ? clip(firstLine(text), MAX_TITLE) : safeFileName(input.image.name);
    return {
      ok: true,
      value: {
        kind: "image",
        title,
        body: text,
        url: "",
        categoryId,
        image: {
          ...input.image,
          name: safeFileName(input.image.name),
          mime: imageCheck.mime,
        },
      },
    };
  }

  if (input.kind === "link") {
    const url = canonicalUrl(input.url) ?? canonicalUrl(text);
    if (!url) return { ok: false, error: "Informe um endereço http(s) válido." };
    const body = canonicalUrl(text) === url ? "" : text;
    const titleSource = body ? firstLine(body) : "";
    const title = titleSource && !canonicalUrl(titleSource) ? clip(titleSource, MAX_TITLE) : hostTitle(url);
    return {
      ok: true,
      value: { kind: "link", title, body, url, categoryId, image: input.image },
    };
  }

  if (!text) return { ok: false, error: "Escreva algo antes de guardar." };
  return {
    ok: true,
    value: {
      kind: input.kind,
      title: clip(firstLine(text), MAX_TITLE),
      body: text,
      url: "",
      categoryId,
      image: input.image,
    },
  };
}

function firstLine(text: string): string {
  return text.split("\n").map((line) => line.trim()).find(Boolean) ?? "Sem título";
}

function hostTitle(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return clip(url, MAX_TITLE);
  }
}

export function itemFromCapture(
  value: ValidCapture,
  meta: { id: string; now: number; source: ItemSource; existing?: DropItem | null },
): DropItem {
  const existing = meta.existing ?? null;
  const image = value.image;
  return {
    id: meta.id,
    kind: value.kind,
    title: value.title,
    body: value.body,
    url: value.url,
    categoryId: value.categoryId,
    favorite: existing?.favorite ?? false,
    done: value.kind === "task" ? (existing?.done ?? false) : false,
    createdAt: existing?.createdAt ?? meta.now,
    updatedAt: meta.now,
    source: existing?.source ?? meta.source,
    image,
    fingerprint: fingerprintFor({
      kind: value.kind,
      title: value.title,
      body: value.body,
      url: value.url,
      imageSha: image?.sha256 ?? null,
    }),
  };
}

export function upsertItem(
  library: Library,
  item: DropItem,
): { ok: true; library: Library; status: "created" | "updated" } | { ok: false; error: string; existingId: string } {
  const clash = library.items.find((other) => other.fingerprint === item.fingerprint && other.id !== item.id);
  if (clash) {
    return {
      ok: false,
      error: "Já existia um registro igual. Nada foi duplicado.",
      existingId: clash.id,
    };
  }
  const items = library.items.slice();
  const index = items.findIndex((other) => other.id === item.id);
  if (index >= 0) {
    items[index] = item;
    return { ok: true, library: { ...library, items }, status: "updated" };
  }
  items.push(item);
  return { ok: true, library: { ...library, items }, status: "created" };
}

export function asTask(
  library: Library,
  id: string,
  now: number,
): { ok: true; library: Library; item: DropItem } | { ok: false; error: string } {
  const current = library.items.find((item) => item.id === id);
  if (!current) return { ok: false, error: "Registro não encontrado." };
  if (current.kind === "task") return { ok: false, error: "Já é uma tarefa." };
  const next: DropItem = {
    ...current,
    kind: "task",
    source: "transform",
    done: false,
    updatedAt: now,
    fingerprint: fingerprintFor({
      kind: "task",
      title: current.title,
      body: current.body,
      url: current.url,
      imageSha: current.image?.sha256 ?? null,
    }),
  };
  const saved = upsertItem(library, next);
  if (!saved.ok) return { ok: false, error: saved.error };
  return { ok: true, library: saved.library, item: next };
}

export function addCategory(
  library: Library,
  name: string,
  id: string,
  now: number,
): { ok: true; library: Library; category: Category } | { ok: false; error: string } {
  const cleaned = stripControl(name).trim().replace(/\s+/g, " ");
  if (!cleaned) return { ok: false, error: "Dê um nome à categoria." };
  if (cleaned.length > MAX_CATEGORY) {
    return { ok: false, error: `Nome longo demais. O limite é ${MAX_CATEGORY} caracteres.` };
  }
  const exists = library.categories.some((category) => normalizeText(category.name) === normalizeText(cleaned));
  if (exists) return { ok: false, error: "Essa categoria já existe." };
  const category: Category = { id, name: cleaned, createdAt: now };
  return { ok: true, library: { ...library, categories: [...library.categories, category] }, category };
}

export function removeCategory(library: Library, id: string, now: number): Library {
  return {
    categories: library.categories.filter((category) => category.id !== id),
    items: library.items.map((item) =>
      item.categoryId === id ? { ...item, categoryId: null, updatedAt: now } : item,
    ),
  };
}

export function sortItems(items: DropItem[]): DropItem[] {
  return items.slice().sort((a, b) => b.updatedAt - a.updatedAt || b.createdAt - a.createdAt);
}

export function visibleItems(library: Library, filter: ViewFilter, query: string): DropItem[] {
  const q = normalizeText(query);
  return sortItems(library.items).filter((item) => {
    if (filter === "inbox" && item.categoryId !== null) return false;
    if (filter === "favorites" && !item.favorite) return false;
    if (filter !== "inbox" && filter !== "all" && filter !== "favorites" && item.kind !== filter) return false;
    if (!q) return true;
    const category = library.categories.find((entry) => entry.id === item.categoryId)?.name ?? "entrada";
    const hay = normalizeText([item.title, item.body, item.url, category, kindLabel(item.kind)].join("\n"));
    return hay.includes(q);
  });
}

export function categoryName(library: Library, id: string | null): string {
  if (!id) return "Entrada";
  return library.categories.find((category) => category.id === id)?.name ?? "Entrada";
}
