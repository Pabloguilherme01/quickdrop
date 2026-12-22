import { checkImage, fingerprintFor, upsertItem } from "./domain.ts";
import { sha256Hex } from "./hash.ts";
import { canonicalUrl, normalizeText, stripControl } from "./text.ts";
import {
  BACKUP_SCHEMA,
  IMAGE_MIMES,
  ITEM_KINDS,
  ITEM_SOURCES,
  MAX_BACKUP_CATEGORIES,
  MAX_BACKUP_ITEMS,
  MAX_CATEGORY,
  MAX_IMAGE_BYTES,
  MAX_NAME,
  MAX_TEXT,
  MAX_TITLE,
  MAX_URL,
  type Category,
  type DropItem,
  type ImageMime,
  type ItemKind,
  type ItemSource,
  type Library,
} from "./types.ts";

export type BackupImage = {
  blobId: string;
  dataUrl: string;
};

export type BackupFile = {
  schema: typeof BACKUP_SCHEMA;
  app: "QuickDrop";
  exportedAt: string;
  categories: Category[];
  items: DropItem[];
  images: BackupImage[];
};

export type PreparedBlob = {
  id: string;
  mime: ImageMime;
  bytes: Uint8Array;
};

export type PreparedBackup = {
  categories: Category[];
  items: DropItem[];
  blobs: PreparedBlob[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function dataUrlByteLength(dataUrl: string): number | null {
  const comma = dataUrl.indexOf(",");
  if (comma < 0) return null;
  const b64 = dataUrl.slice(comma + 1).replace(/\s/g, "");
  if (!b64 || !/^[A-Za-z0-9+/=]+$/.test(b64)) return null;
  const padding = b64.endsWith("==") ? 2 : b64.endsWith("=") ? 1 : 0;
  return Math.floor((b64.length * 3) / 4) - padding;
}

export function decodeDataUrl(dataUrl: string): { mime: string; bytes: Uint8Array } | null {
  const match = /^data:([^;,]+);base64,([A-Za-z0-9+/=\s]+)$/.exec(dataUrl);
  if (!match) return null;
  const mime = match[1] ?? "";
  const b64 = (match[2] ?? "").replace(/\s/g, "");
  try {
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return { mime, bytes };
  } catch {
    return null;
  }
}

export function bytesToDataUrl(mime: string, bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x4000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return `data:${mime};base64,${btoa(binary)}`;
}

function bad(error: string): { ok: false; error: string } {
  return { ok: false, error };
}

function readString(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const cleaned = stripControl(value);
  if (cleaned.length > max) return null;
  return cleaned;
}

function readTime(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  if (value < 0 || value > 4_102_444_800_000) return null;
  return value;
}

function readId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const id = value.trim();
  if (id.length < 8 || id.length > 80 || /\s/.test(id)) return null;
  return id;
}

export function parseBackup(raw: unknown): { ok: true; backup: BackupFile } | { ok: false; error: string } {
  if (!isRecord(raw)) return bad("Backup inválido: o arquivo não é um objeto JSON.");
  if (raw.schema !== BACKUP_SCHEMA) return bad("Backup inválido: schema não reconhecido.");
  if (!Array.isArray(raw.categories) || !Array.isArray(raw.items) || !Array.isArray(raw.images)) {
    return bad("Backup inválido: faltam listas de categorias, registros ou imagens.");
  }
  if (raw.categories.length > MAX_BACKUP_CATEGORIES) return bad("Backup inválido: categorias demais.");
  if (raw.items.length > MAX_BACKUP_ITEMS) return bad("Backup inválido: registros demais.");

  const categories: Category[] = [];
  const categoryIds = new Set<string>();
  for (const entry of raw.categories) {
    if (!isRecord(entry)) return bad("Backup inválido: categoria malformada.");
    const id = readId(entry.id);
    const name = readString(entry.name, MAX_CATEGORY)?.trim() ?? null;
    const createdAt = readTime(entry.createdAt);
    if (!id || !name || createdAt === null) return bad("Backup inválido: categoria incompleta.");
    if (categoryIds.has(id)) return bad("Backup inválido: categoria repetida.");
    categoryIds.add(id);
    categories.push({ id, name, createdAt });
  }

  const images: BackupImage[] = [];
  const imageIds = new Set<string>();
  for (const entry of raw.images) {
    if (!isRecord(entry)) return bad("Backup inválido: imagem malformada.");
    const blobId = readId(entry.blobId);
    const dataUrl = typeof entry.dataUrl === "string" ? entry.dataUrl : "";
    if (!blobId || !dataUrl.startsWith("data:image/")) return bad("Backup inválido: imagem sem dados.");
    if (!IMAGE_MIMES.some((mime) => dataUrl.startsWith(`data:${mime};base64,`))) {
      return bad("Backup inválido: formato de imagem não aceito.");
    }
    const size = dataUrlByteLength(dataUrl);
    if (size === null) return bad("Backup inválido: imagem ilegível.");
    if (size > MAX_IMAGE_BYTES) return bad("Backup inválido: imagem acima de 4 MB.");
    if (imageIds.has(blobId)) return bad("Backup inválido: imagem repetida.");
    imageIds.add(blobId);
    images.push({ blobId, dataUrl });
  }

  const items: DropItem[] = [];
  const itemIds = new Set<string>();
  for (const entry of raw.items) {
    const item = readItem(entry, categoryIds, imageIds);
    if (!item.ok) return item;
    if (itemIds.has(item.item.id)) return bad("Backup inválido: registro repetido.");
    itemIds.add(item.item.id);
    items.push(item.item);
  }

  return {
    ok: true,
    backup: {
      schema: BACKUP_SCHEMA,
      app: "QuickDrop",
      exportedAt: typeof raw.exportedAt === "string" ? raw.exportedAt : new Date(0).toISOString(),
      categories,
      items,
      images,
    },
  };
}

function readItem(
  entry: unknown,
  categoryIds: Set<string>,
  imageIds: Set<string>,
): { ok: true; item: DropItem } | { ok: false; error: string } {
  if (!isRecord(entry)) return bad("Backup inválido: registro malformado.");
  const id = readId(entry.id);
  const kind = entry.kind;
  const title = readString(entry.title, MAX_TITLE);
  const body = readString(entry.body, MAX_TEXT);
  const urlRaw = readString(entry.url, MAX_URL);
  const createdAt = readTime(entry.createdAt);
  const updatedAt = readTime(entry.updatedAt);
  if (!id || !title || body === null || urlRaw === null || createdAt === null || updatedAt === null) {
    return bad("Backup inválido: registro incompleto.");
  }
  if (typeof kind !== "string" || !ITEM_KINDS.includes(kind as ItemKind)) {
    return bad("Backup inválido: tipo de registro desconhecido.");
  }
  if (typeof entry.favorite !== "boolean" || typeof entry.done !== "boolean") {
    return bad("Backup inválido: registro incompleto.");
  }
  if (typeof entry.source !== "string" || !ITEM_SOURCES.includes(entry.source as ItemSource)) {
    return bad("Backup inválido: origem desconhecida.");
  }
  if (typeof entry.fingerprint !== "string" || entry.fingerprint.length > 200) {
    return bad("Backup inválido: registro incompleto.");
  }
  let categoryId: string | null = null;
  if (entry.categoryId !== null) {
    if (typeof entry.categoryId !== "string" || !categoryIds.has(entry.categoryId)) {
      categoryId = null;
    } else {
      categoryId = entry.categoryId;
    }
  }
  let image: DropItem["image"] = null;
  if (entry.image !== null) {
    if (!isRecord(entry.image)) return bad("Backup inválido: imagem do registro malformada.");
    const blobId = readId(entry.image.blobId);
    const mime = entry.image.mime;
    const name = readString(entry.image.name, MAX_NAME);
    const size = entry.image.size;
    const sha256 = entry.image.sha256;
    if (!blobId || !name || typeof mime !== "string" || typeof size !== "number" || typeof sha256 !== "string") {
      return bad("Backup inválido: imagem do registro incompleta.");
    }
    if (!imageIds.has(blobId)) return bad("Backup inválido: imagem sem dados.");
    image = { blobId, mime, name, size, sha256 };
  }
  if (kind === "image" && !image) return bad("Backup inválido: imagem sem dados.");
  const url = kind === "link" ? (canonicalUrl(urlRaw) ?? "") : "";
  if (kind === "link" && !url) return bad("Backup inválido: link sem endereço http(s).");
  const itemKind = kind as ItemKind;
  return {
    ok: true,
    item: {
      id,
      kind: itemKind,
      title: title.trim() || "Sem título",
      body,
      url,
      categoryId,
      favorite: entry.favorite,
      done: itemKind === "task" ? entry.done : false,
      createdAt,
      updatedAt,
      source: entry.source === "restore" ? "restore" : (entry.source as ItemSource),
      fingerprint: typeof entry.fingerprint === "string" ? entry.fingerprint : "",
      image,
    },
  };
}

export async function prepareBackup(
  backup: BackupFile,
  newId: () => string,
): Promise<{ ok: true; prepared: PreparedBackup } | { ok: false; error: string }> {
  const decoded = new Map<string, { mime: ImageMime; bytes: Uint8Array; sha256: string }>();
  for (const image of backup.images) {
    const parsed = decodeDataUrl(image.dataUrl);
    if (!parsed) return bad("Backup inválido: imagem ilegível.");
    const imageCheck = checkImage({ mime: parsed.mime, size: parsed.bytes.byteLength });
    if (!imageCheck.ok) return imageCheck.error.includes("4 MB") ? bad("Backup inválido: imagem acima de 4 MB.") : bad(imageCheck.error);
    const sha256 = await sha256Hex(parsed.bytes);
    decoded.set(image.blobId, { mime: imageCheck.mime, bytes: parsed.bytes, sha256 });
  }

  const blobs: PreparedBlob[] = [];
  const items: DropItem[] = [];
  for (const item of backup.items) {
    let image = item.image;
    if (image) {
      const data = decoded.get(image.blobId);
      if (!data) return bad("Backup inválido: imagem sem dados.");
      const id = newId();
      blobs.push({ id, mime: data.mime, bytes: data.bytes });
      image = {
        blobId: id,
        mime: data.mime,
        name: image.name,
        size: data.bytes.byteLength,
        sha256: data.sha256,
      };
    }
    const next: DropItem = {
      ...item,
      image,
      source: "restore",
      fingerprint: fingerprintFor({
        kind: item.kind,
        title: item.title,
        body: item.body,
        url: item.url,
        imageSha: image?.sha256 ?? null,
      }),
    };
    items.push(next);
  }

  return { ok: true, prepared: { categories: backup.categories, items, blobs } };
}

export function mergePrepared(
  current: Library,
  prepared: PreparedBackup,
): { library: Library; added: number; skipped: number; blobs: PreparedBlob[] } {
  let library: Library = {
    items: current.items.slice(),
    categories: current.categories.slice(),
  };
  const nameToId = new Map(library.categories.map((category) => [normalizeText(category.name), category.id]));
  for (const category of prepared.categories) {
    const key = normalizeText(category.name);
    if (library.categories.some((existing) => existing.id === category.id) || nameToId.has(key)) continue;
    library = { ...library, categories: [...library.categories, category] };
    nameToId.set(key, category.id);
  }
  const remap = (categoryId: string | null) => {
    if (!categoryId) return null;
    if (library.categories.some((category) => category.id === categoryId)) return categoryId;
    const fromBackup = prepared.categories.find((category) => category.id === categoryId);
    if (!fromBackup) return null;
    return nameToId.get(normalizeText(fromBackup.name)) ?? null;
  };

  let added = 0;
  let skipped = 0;
  const usedBlobIds = new Set<string>();
  for (const item of prepared.items) {
    const next = { ...item, categoryId: remap(item.categoryId) };
    const saved = upsertItem(library, next);
    if (!saved.ok) {
      skipped += 1;
      continue;
    }
    library = saved.library;
    added += 1;
    if (next.image) usedBlobIds.add(next.image.blobId);
  }
  return {
    library,
    added,
    skipped,
    blobs: prepared.blobs.filter((blob) => usedBlobIds.has(blob.id)),
  };
}

export function replacePrepared(prepared: PreparedBackup): { library: Library; blobs: PreparedBlob[] } {
  let library: Library = { items: [], categories: prepared.categories.slice() };
  const blobs: PreparedBlob[] = [];
  for (const item of prepared.items) {
    const saved = upsertItem(library, item);
    if (!saved.ok) continue;
    library = saved.library;
    if (item.image) {
      const blob = prepared.blobs.find((entry) => entry.id === item.image?.blobId);
      if (blob) blobs.push(blob);
    }
  }
  return { library, blobs };
}

export function serializeBackup(library: Library, images: BackupImage[], exportedAt: string): BackupFile {
  return {
    schema: BACKUP_SCHEMA,
    app: "QuickDrop",
    exportedAt,
    categories: library.categories,
    items: library.items,
    images,
  };
}
