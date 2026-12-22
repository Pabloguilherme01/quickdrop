import type { ItemKind, ItemSource } from "./types.ts";

export const KIND_LABEL: Record<ItemKind, string> = {
  note: "Nota",
  link: "Link",
  image: "Imagem",
  idea: "Ideia",
  task: "Tarefa",
};

export const SOURCE_LABEL: Record<ItemSource, string> = {
  manual: "manual",
  share: "compartilhamento",
  transform: "transformado",
  restore: "restauração",
};

export function kindLabel(kind: ItemKind): string {
  return KIND_LABEL[kind];
}
