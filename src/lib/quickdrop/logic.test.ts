import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  mergePrepared,
  parseBackup,
  prepareBackup,
  replacePrepared,
  serializeBackup,
} from "./backup.ts";
import { LIMITATIONS } from "./copy.ts";
import {
  addCategory,
  asTask,
  checkImage,
  itemFromCapture,
  removeCategory,
  upsertItem,
  validateCapture,
  visibleItems,
} from "./domain.ts";
import { sha256Hex } from "./hash.ts";
import { libraryMarkdown } from "./markdown.ts";
import { toPgMemory } from "./memory.ts";
import { parseShareSearch, shareToComposer } from "./share.ts";
import { canonicalUrl } from "./text.ts";
import { MAX_IMAGE_BYTES, MAX_TEXT, type Category, type DropItem, type Library } from "./types.ts";

const PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const PNG_URL = `data:image/png;base64,${PNG}`;

function empty(): Library {
  return { items: [], categories: [] };
}

function capture(
  library: Library,
  input: { kind: DropItem["kind"]; text?: string; url?: string; image?: DropItem["image"] },
  id: string,
  now = 1_700_000_000_000,
) {
  const valid = validateCapture(
    {
      kind: input.kind,
      text: input.text ?? "",
      url: input.url ?? "",
      categoryId: null,
      image: input.image ?? null,
    },
    library.categories,
  );
  assert.equal(valid.ok, true, valid.ok ? "" : valid.error);
  if (!valid.ok) throw new Error("capture rejected");
  const item = itemFromCapture(valid.value, { id, now, source: "manual" });
  const saved = upsertItem(library, item);
  return { item, saved, valid: valid.value };
}

describe("validation", () => {
  it("rejects empty and whitespace notes", () => {
    for (const text of ["", "   ", "\n\t"]) {
      const result = validateCapture(
        { kind: "note", text, url: "", categoryId: null, image: null },
        [],
      );
      assert.equal(result.ok, false);
      if (!result.ok) assert.match(result.error, /Escreva algo/);
    }
  });

  it("rejects oversized text and bad urls", () => {
    const huge = validateCapture(
      { kind: "note", text: "a".repeat(MAX_TEXT + 1), url: "", categoryId: null, image: null },
      [],
    );
    assert.equal(huge.ok, false);
    const script = validateCapture(
      { kind: "link", text: "", url: "javascript:alert(1)", categoryId: null, image: null },
      [],
    );
    assert.equal(script.ok, false);
    const data = validateCapture(
      { kind: "link", text: "data:text/html,hi", url: "", categoryId: null, image: null },
      [],
    );
    assert.equal(data.ok, false);
  });

  it("canonicalizes links and strips secrets", () => {
    assert.equal(canonicalUrl("HTTPS://Example.COM/a/#frag"), "https://example.com/a");
    assert.equal(canonicalUrl("https://example.com/a/"), "https://example.com/a");
    assert.equal(canonicalUrl("https://user:pass@example.com/a"), "https://example.com/a");
    assert.equal(canonicalUrl("javascript:alert(1)"), null);
  });

  it("rejects bad images and accepts the size boundary", () => {
    assert.equal(checkImage({ mime: "image/svg+xml", size: 10 }).ok, false);
    assert.equal(checkImage({ mime: "image/png", size: 0 }).ok, false);
    assert.equal(checkImage({ mime: "image/png", size: MAX_IMAGE_BYTES + 1 }).ok, false);
    assert.equal(checkImage({ mime: "image/jpeg", size: MAX_IMAGE_BYTES }).ok, true);
  });
});

describe("dedupe and tasks", () => {
  it("collapses the same link and the same normalized note", () => {
    const first = capture(empty(), { kind: "link", url: "https://Example.com/a/#x" }, "id-link-1");
    assert.equal(first.saved.ok, true);
    if (!first.saved.ok) return;
    const second = capture(first.saved.library, { kind: "link", text: "outro título", url: "https://example.com/a/" }, "id-link-2");
    assert.equal(second.saved.ok, false);

    const note = capture(empty(), { kind: "note", text: "  Comprar   café " }, "id-note-1");
    assert.equal(note.saved.ok, true);
    if (!note.saved.ok) return;
    const again = capture(note.saved.library, { kind: "note", text: "comprar café" }, "id-note-2");
    assert.equal(again.saved.ok, false);
    const idea = capture(note.saved.library, { kind: "idea", text: "comprar café" }, "id-idea-1");
    assert.equal(idea.saved.ok, true);
  });

  it("turns a record into a task and blocks a duplicate task", () => {
    const note = capture(empty(), { kind: "note", text: "Ligar amanhã" }, "id-note-9", 10);
    assert.equal(note.saved.ok, true);
    if (!note.saved.ok) return;
    const task = asTask(note.saved.library, "id-note-9", 20);
    assert.equal(task.ok, true);
    if (!task.ok) return;
    assert.equal(task.item.kind, "task");
    assert.equal(task.item.source, "transform");
    const existing = capture(empty(), { kind: "task", text: "Ligar amanhã" }, "id-task-1", 5);
    assert.equal(existing.saved.ok, true);
    if (!existing.saved.ok) return;
    const blocked = asTask(
      { items: [...existing.saved.library.items, note.item], categories: [] },
      note.item.id,
      30,
    );
    assert.equal(blocked.ok, false);
  });
});

describe("categories, search, share", () => {
  it("creates, rejects duplicates, and returns items to the inbox", () => {
    const created = addCategory(empty(), "  Mercado ", "cat-mercado", 5);
    assert.equal(created.ok, true);
    if (!created.ok) return;
    assert.equal(addCategory(created.library, "mercado", "cat-2", 6).ok, false);
    assert.equal(addCategory(created.library, "", "cat-3", 6).ok, false);
    const item: DropItem = {
      ...capture(created.library, { kind: "note", text: "Arroz" }, "id-arroz").item,
      categoryId: "cat-mercado",
    };
    const library = { ...created.library, items: [item] };
    const removed = removeCategory(library, "cat-mercado", 9);
    assert.equal(removed.categories.length, 0);
    assert.equal(removed.items[0]?.categoryId, null);
    assert.deepEqual(
      visibleItems(removed, "inbox", "").map((entry) => entry.id),
      ["id-arroz"],
    );
    assert.equal(visibleItems(library, "inbox", "").length, 0);
    assert.equal(visibleItems(library, "all", "arroz").length, 1);
    assert.equal(visibleItems(library, "note", "nada").length, 0);
  });

  it("reads an official share target only when share=1", () => {
    assert.equal(parseShareSearch("?title=Oi&text=segredo"), null);
    assert.equal(parseShareSearch("?share=1"), null);
    const draft = parseShareSearch("?share=1&title=Do%20Android&text=nota&url=https://example.com/pasta/");
    assert.ok(draft);
    const composer = shareToComposer(draft!);
    assert.equal(composer.kind, "link");
    assert.equal(composer.url, "https://example.com/pasta");
    assert.match(composer.text, /Do Android/);
  });
});

describe("exports", () => {
  it("writes markdown and a PG Memory file without image bytes by default", () => {
    const note = capture(empty(), { kind: "task", text: "Pagar luz" }, "id-task-md", 50);
    assert.equal(note.saved.ok, true);
    if (!note.saved.ok) return;
    const done: DropItem = { ...note.item, done: true };
    const library = { items: [done], categories: [] };
    const markdown = libraryMarkdown([done], library, new Date("2026-12-08T16:00:00.000Z"));
    assert.match(markdown, /# QuickDrop/);
    assert.match(markdown, /- \[x\] Pagar luz/);
    assert.match(markdown, /Nenhum dado foi enviado/);
    const memory = toPgMemory([done], library, { exportedAt: "2026-12-08T16:00:00.000Z" });
    assert.equal(memory.schema, "pg-memory.drop.v1");
    assert.equal(memory.contact, "none");
    assert.equal(memory.records[0]?.image, null);
    assert.equal(JSON.stringify(memory).includes("dataUrl"), false);
    const withImage = toPgMemory(
      [{ ...done, image: { blobId: "blob-1-id", mime: "image/png", name: "a.png", size: 10, sha256: "ab".repeat(32) } }],
      library,
      { imageDataUrls: new Map([["blob-1-id", "data:image/png;base64,aaaa"]]) },
    );
    assert.equal(withImage.records[0]?.image?.dataUrl, "data:image/png;base64,aaaa");
  });

  it("documents the MVP limits", () => {
    const text = LIMITATIONS.join("\n");
    assert.match(text, /IndexedDB/);
    assert.match(text, /share_target/);
    assert.match(text, /pg-memory\.drop\.v1/);
    assert.match(text, /4 MB/);
    assert.match(text, /transferência/);
    assert.match(text, /Notificações/);
  });
});

describe("backup", () => {
  it("rejects invalid files and oversized or foreign images", () => {
    assert.equal(parseBackup(null).ok, false);
    assert.equal(parseBackup({ schema: "nope" }).ok, false);
    assert.equal(parseBackup({ schema: "quickdrop.backup.v1", categories: [], items: [], images: [] }).ok, true);
    const svg = parseBackup({
      schema: "quickdrop.backup.v1",
      categories: [],
      items: [],
      images: [{ blobId: "blob-svg-1", dataUrl: "data:image/svg+xml;base64,PHN2Zy8+" }],
    });
    assert.equal(svg.ok, false);
    const huge = `data:image/png;base64,${"A".repeat(Math.ceil((MAX_IMAGE_BYTES + 50) * 4 / 3))}`;
    const fat = parseBackup({
      schema: "quickdrop.backup.v1",
      categories: [],
      items: [],
      images: [{ blobId: "blob-fat-1", dataUrl: huge }],
    });
    assert.equal(fat.ok, false);
  });

  it("merges new records, skips duplicates, and replaces when asked", async () => {
    const current = capture(empty(), { kind: "note", text: "Já estava" }, "id-current1", 10);
    assert.equal(current.saved.ok, true);
    if (!current.saved.ok) return;
    const bytes = Uint8Array.from(atob(PNG), (char) => char.charCodeAt(0));
    const sha = await sha256Hex(bytes);
    const imageItem: DropItem = {
      id: "id-image-1",
      kind: "image",
      title: "pixel",
      body: "",
      url: "",
      categoryId: null,
      favorite: false,
      done: false,
      createdAt: 3,
      updatedAt: 3,
      source: "manual",
      fingerprint: `image:${sha}`,
      image: { blobId: "blob-old-image", mime: "image/png", name: "pixel.png", size: bytes.byteLength, sha256: sha },
    };
    const library: Library = { items: [...current.saved.library.items, imageItem], categories: [] as Category[] };
    const fresh = capture(empty(), { kind: "idea", text: "Nova ideia" }, "id-idea-99", 12);
    assert.equal(fresh.saved.ok, true);
    if (!fresh.saved.ok) return;
    const duplicateNote = { ...current.item, id: "id-dup-note" };
    const backup = serializeBackup(
      {
        categories: [{ id: "cat-viagem01", name: "Viagem", createdAt: 4 }],
        items: [duplicateNote, fresh.item, { ...imageItem, id: "id-image-copy", fingerprint: "errado" }],
      },
      [{ blobId: imageItem.image!.blobId, dataUrl: PNG_URL }],
      "2026-12-08T00:00:00.000Z",
    );
    const parsed = parseBackup(JSON.parse(JSON.stringify(backup)));
    assert.equal(parsed.ok, true);
    if (!parsed.ok) return;
    let n = 0;
    const prepared = await prepareBackup(parsed.backup, () => `new-blob-${n++}`);
    assert.equal(prepared.ok, true);
    if (!prepared.ok) return;
    const merged = mergePrepared(library, prepared.prepared);
    assert.equal(merged.added, 1);
    assert.equal(merged.skipped, 2);
    assert.equal(merged.library.categories.some((category) => category.name === "Viagem"), true);
    assert.equal(merged.library.items.some((item) => item.id === "id-idea-99"), true);
    const replaced = replacePrepared(prepared.prepared);
    assert.equal(replaced.library.items.some((item) => item.kind === "idea"), true);
    assert.equal(replaced.library.items.some((item) => item.id === "id-current1"), false);
  });
});

describe("sha256", () => {
  it("hashes a known string", async () => {
    const hash = await sha256Hex(new TextEncoder().encode("abc"));
    assert.equal(hash, "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
});
