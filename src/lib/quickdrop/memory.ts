import { categoryName } from "./domain.ts";
import { PG_MEMORY_SCHEMA, type DropItem, type Library } from "./types.ts";

export type PgMemoryImage = {
  name: string;
  mime: string;
  size: number;
  sha256: string;
  dataUrl?: string;
};

export type PgMemoryRecord = {
  id: string;
  kind: DropItem["kind"];
  title: string;
  text: string;
  url: string | null;
  category: string | null;
  favorite: boolean;
  done: boolean;
  createdAt: string;
  updatedAt: string;
  source: DropItem["source"];
  image: PgMemoryImage | null;
};

export type PgMemoryFile = {
  schema: typeof PG_MEMORY_SCHEMA;
  app: "QuickDrop";
  exportedAt: string;
  authorization: "user-initiated";
  transport: "file";
  contact: "none";
  notice: string;
  records: PgMemoryRecord[];
};

function iso(ts: number): string {
  return new Date(ts).toISOString();
}

export function toPgMemory(
  items: DropItem[],
  library: Library,
  options?: { exportedAt?: string; imageDataUrls?: ReadonlyMap<string, string> },
): PgMemoryFile {
  const images = options?.imageDataUrls;
  return {
    schema: PG_MEMORY_SCHEMA,
    app: "QuickDrop",
    exportedAt: options?.exportedAt ?? new Date().toISOString(),
    authorization: "user-initiated",
    transport: "file",
    contact: "none",
    notice:
      "Exportação autorizada pelo usuário. O QuickDrop não envia este arquivo. Uma integração futura com PG Memory deve importar o schema pg-memory.drop.v1 somente após nova autorização.",
    records: items.map((item) => {
      const category = item.categoryId ? categoryName(library, item.categoryId) : null;
      const dataUrl = item.image && images ? images.get(item.image.blobId) : undefined;
      const image: PgMemoryImage | null = item.image
        ? {
            name: item.image.name,
            mime: item.image.mime,
            size: item.image.size,
            sha256: item.image.sha256,
            ...(dataUrl ? { dataUrl } : {}),
          }
        : null;
      return {
        id: item.id,
        kind: item.kind,
        title: item.title,
        text: item.body,
        url: item.url || null,
        category,
        favorite: item.favorite,
        done: item.done,
        createdAt: iso(item.createdAt),
        updatedAt: iso(item.updatedAt),
        source: item.source,
        image,
      };
    }),
  };
}
