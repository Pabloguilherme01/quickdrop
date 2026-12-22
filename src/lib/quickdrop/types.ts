export const ITEM_KINDS = ["note", "link", "image", "idea", "task"] as const;
export type ItemKind = (typeof ITEM_KINDS)[number];

export const ITEM_SOURCES = ["manual", "share", "transform", "restore"] as const;
export type ItemSource = (typeof ITEM_SOURCES)[number];

export type ImageMeta = {
  blobId: string;
  mime: string;
  name: string;
  size: number;
  sha256: string;
};

export type DropItem = {
  id: string;
  kind: ItemKind;
  title: string;
  body: string;
  url: string;
  categoryId: string | null;
  favorite: boolean;
  done: boolean;
  createdAt: number;
  updatedAt: number;
  source: ItemSource;
  fingerprint: string;
  image: ImageMeta | null;
};

export type Category = {
  id: string;
  name: string;
  createdAt: number;
};

export type Library = {
  items: DropItem[];
  categories: Category[];
};

export type ViewFilter = "inbox" | "all" | "favorites" | ItemKind;

export const BACKUP_SCHEMA = "quickdrop.backup.v1" as const;
export const PG_MEMORY_SCHEMA = "pg-memory.drop.v1" as const;

export const MAX_TEXT = 20_000;
export const MAX_TITLE = 180;
export const MAX_URL = 2_000;
export const MAX_CATEGORY = 40;
export const MAX_NAME = 120;
export const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
export const MAX_BACKUP_BYTES = 28 * 1024 * 1024;
export const MAX_BACKUP_ITEMS = 5_000;
export const MAX_BACKUP_CATEGORIES = 200;
export const IMAGE_MIMES = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const;
export type ImageMime = (typeof IMAGE_MIMES)[number];
