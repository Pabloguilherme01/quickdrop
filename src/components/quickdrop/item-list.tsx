import { useEffect, useState } from "react";
import { Star } from "lucide-react";
import { getBlob } from "@/lib/quickdrop/db";
import { kindLabel } from "@/lib/quickdrop/labels";
import { relativeTime } from "@/lib/quickdrop/text";
import type { Category, DropItem } from "@/lib/quickdrop/types";
import { Button } from "./ui";

function excerpt(item: DropItem): string {
  const body = item.body.trim();
  if (!body || body === item.title.trim()) return "";
  const lines = body.split("\n");
  if (lines[0]?.trim() === item.title.trim()) return lines.slice(1).join("\n").trim();
  return body;
}

function BlobThumb({ blobId, alt }: { blobId: string; alt: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let url = "";
    let alive = true;
    void getBlob(blobId)
      .then((blob) => {
        if (!alive || !blob) return;
        url = URL.createObjectURL(blob);
        setSrc(url);
      })
      .catch(() => {
        if (alive) setSrc(null);
      });
    return () => {
      alive = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [blobId]);
  if (!src) return <div className="h-24 rounded-md bg-elevated" aria-hidden="true" />;
  return <img src={src} alt={alt} className="max-h-48 w-full rounded-md object-cover" />;
}

export function ItemList({
  items,
  categories,
  editingId,
  pendingDeleteId,
  canShareOut,
  empty,
  onFavorite,
  onDone,
  onTask,
  onEdit,
  onMarkdown,
  onShare,
  onAskDelete,
  onCancelDelete,
  onDelete,
  onCategory,
}: {
  items: DropItem[];
  categories: Category[];
  editingId: string | null;
  pendingDeleteId: string | null;
  canShareOut: boolean;
  empty: string;
  onFavorite: (item: DropItem) => void;
  onDone: (item: DropItem) => void;
  onTask: (item: DropItem) => void;
  onEdit: (item: DropItem) => void;
  onMarkdown: (item: DropItem) => void;
  onShare: (item: DropItem) => void;
  onAskDelete: (id: string) => void;
  onCancelDelete: () => void;
  onDelete: (item: DropItem) => void;
  onCategory: (item: DropItem, categoryId: string | null) => void;
}) {
  if (items.length === 0) {
    return <p className="text-sm text-muted text-balance">{empty}</p>;
  }
  return (
    <ul className="grid gap-3">
      {items.map((item) => {
        const extra = excerpt(item);
        const confirming = pendingDeleteId === item.id;
        return (
          <li key={item.id}>
            <article
              className={`grid gap-3 rounded-lg border bg-surface p-4 ${editingId === item.id ? "border-accent" : "border-line"}`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-faint">{kindLabel(item.kind)}</p>
                  <h3 className={`break-words text-base font-medium text-ink ${item.done ? "line-through" : ""}`}>
                    {item.title}
                  </h3>
                </div>
                <button
                  type="button"
                  aria-pressed={item.favorite}
                  aria-label={item.favorite ? "Remover dos favoritos" : "Favoritar"}
                  className="grid size-11 shrink-0 place-items-center rounded-sm text-ink"
                  onClick={() => onFavorite(item)}
                >
                  <Star className={item.favorite ? "fill-current text-accent" : ""} aria-hidden="true" />
                </button>
              </div>
              {item.image ? <BlobThumb blobId={item.image.blobId} alt={item.image.name} /> : null}
              {extra ? <p className="break-words text-sm whitespace-pre-wrap text-muted">{extra}</p> : null}
              {item.url ? <p className="break-all text-sm text-muted">{item.url}</p> : null}
              <div className="flex flex-wrap items-center gap-2">
                <label className="sr-only" htmlFor={`cat-${item.id}`}>
                  Categoria de {item.title}
                </label>
                <select
                  id={`cat-${item.id}`}
                  value={item.categoryId ?? ""}
                  onChange={(event) => onCategory(item, event.target.value || null)}
                  className="h-11 max-w-full rounded-sm border border-line bg-canvas px-2 text-sm text-ink"
                >
                  <option value="">Entrada</option>
                  {categories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
                </select>
                <span className="text-sm text-faint tabular-nums">{relativeTime(item.updatedAt)}</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {item.kind === "task" ? (
                  <Button onClick={() => onDone(item)}>{item.done ? "Reabrir" : "Marcar feita"}</Button>
                ) : (
                  <Button onClick={() => onTask(item)}>Tornar tarefa</Button>
                )}
                <Button onClick={() => onEdit(item)}>Editar</Button>
                <Button onClick={() => onMarkdown(item)}>Markdown</Button>
                {canShareOut ? <Button onClick={() => onShare(item)}>Enviar</Button> : null}
                {confirming ? (
                  <>
                    <Button variant="danger" onClick={() => onDelete(item)}>
                      Confirmar
                    </Button>
                    <Button onClick={onCancelDelete}>Cancelar</Button>
                  </>
                ) : (
                  <Button variant="danger" onClick={() => onAskDelete(item.id)}>
                    Excluir
                  </Button>
                )}
              </div>
            </article>
          </li>
        );
      })}
    </ul>
  );
}
