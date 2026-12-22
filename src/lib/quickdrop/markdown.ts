import { categoryName } from "./domain.ts";
import { kindLabel, SOURCE_LABEL } from "./labels.ts";
import { formatBytes } from "./text.ts";
import type { DropItem, Library } from "./types.ts";

function stamp(ts: number): string {
  const date = new Date(ts);
  if (Number.isNaN(date.getTime())) return "";
  return date.toISOString().replace("T", " ").slice(0, 16);
}

function fence(value: string): string {
  return value.replaceAll("```", "'''");
}

export function itemMarkdown(item: DropItem, library: Library): string {
  const lines = [
    `## ${item.title}`,
    "",
    `- tipo: ${kindLabel(item.kind).toLowerCase()}`,
    `- categoria: ${categoryName(library, item.categoryId)}`,
    `- favorito: ${item.favorite ? "sim" : "não"}`,
    `- origem: ${SOURCE_LABEL[item.source]}`,
    `- atualizado: ${stamp(item.updatedAt)}`,
  ];
  if (item.kind === "task") lines.push(`- estado: ${item.done ? "feita" : "aberta"}`);
  if (item.url) lines.push(`- endereço: ${item.url}`);
  if (item.image) {
    lines.push(`- arquivo: ${item.image.name}`);
    lines.push(`- tipo de arquivo: ${item.image.mime}`);
    lines.push(`- tamanho: ${formatBytes(item.image.size)}`);
  }
  lines.push("");
  if (item.kind === "task") {
    lines.push(`- [${item.done ? "x" : " "}] ${item.title}`);
    lines.push("");
  }
  const body = item.body.trim();
  const repeatsTitle = body === item.title.trim();
  if (body && !repeatsTitle) {
    lines.push(fence(body));
    lines.push("");
  }
  return lines.join("\n");
}

export function libraryMarkdown(items: DropItem[], library: Library, now = new Date()): string {
  const header = [
    "# QuickDrop",
    "",
    "Exportação local em Markdown. Nenhum dado foi enviado.",
    "",
    `- quando: ${now.toISOString()}`,
    `- registros: ${items.length}`,
    "",
  ];
  if (items.length === 0) {
    return `${header.join("\n")}Nenhum registro nesta lista.\n`;
  }
  return `${header.join("\n")}${items.map((item) => itemMarkdown(item, library)).join("\n")}`;
}
