import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ImagePlus, Search } from "lucide-react";
import {
  mergePrepared,
  parseBackup,
  prepareBackup,
  replacePrepared,
  serializeBackup,
  bytesToDataUrl,
} from "@/lib/quickdrop/backup";
import { LIMITATIONS } from "@/lib/quickdrop/copy";
import {
  deleteCategory,
  deleteStoredItem,
  getBlob,
  loadLibrary,
  putCategory,
  saveItem,
  writeLibrary,
} from "@/lib/quickdrop/db";
import {
  addCategory,
  asTask,
  categoryName,
  checkImage,
  itemFromCapture,
  removeCategory,
  upsertItem,
  validateCapture,
  visibleItems,
} from "@/lib/quickdrop/domain";
import { sha256Hex } from "@/lib/quickdrop/hash";
import { KIND_LABEL } from "@/lib/quickdrop/labels";
import { libraryMarkdown, itemMarkdown } from "@/lib/quickdrop/markdown";
import { toPgMemory } from "@/lib/quickdrop/memory";
import { parseShareSearch, shareOut, shareToComposer } from "@/lib/quickdrop/share";
import { formatBytes, loneUrl } from "@/lib/quickdrop/text";
import {
  MAX_BACKUP_BYTES,
  type DropItem,
  type ImageMeta,
  type ItemKind,
  type ItemSource,
  type Library,
  type ViewFilter,
} from "@/lib/quickdrop/types";
import { ItemList } from "./item-list";
import { LibrarySheet, type ActionResult } from "./library-sheet";
import { Banner, Button, Chip, TextArea, TextInput } from "./ui";

const FILTERS: { id: ViewFilter; label: string }[] = [
  { id: "inbox", label: "Entrada" },
  { id: "all", label: "Tudo" },
  { id: "favorites", label: "Favoritos" },
  { id: "note", label: "Notas" },
  { id: "link", label: "Links" },
  { id: "image", label: "Imagens" },
  { id: "idea", label: "Ideias" },
  { id: "task", label: "Tarefas" },
];

const KINDS: ItemKind[] = ["note", "link", "idea", "task"];

type InstallPrompt = Event & { prompt: () => Promise<void> };

function uid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return `id-${Date.now().toString(16)}${Math.random().toString(16).slice(2, 10)}`;
}

function fileStamp(now = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

function fileSlug(title: string): string {
  const slug = title
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return slug.slice(0, 40) || "registro";
}

function downloadText(filename: string, text: string, mime: string) {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function blobFromBytes(bytes: Uint8Array, mime: string): Blob {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new Blob([copy.buffer], { type: mime });
}

function emptyMessage(filter: ViewFilter, query: string, total: number): string {
  if (query.trim()) return `Nada para “${query.trim()}”.`;
  if (total === 0) return "Nada guardado ainda. Escreva acima e toque em Guardar.";
  if (filter === "inbox") return "A entrada está limpa. O que você guardar sem categoria aparece aqui.";
  if (filter === "favorites") return "Nenhum favorito ainda.";
  return "Nada neste filtro.";
}

export function QuickDrop() {
  const [library, setLibrary] = useState<Library>({ items: [], categories: [] });
  const libraryRef = useRef(library);
  libraryRef.current = library;
  const [boot, setBoot] = useState<"loading" | "ready" | "error">("loading");
  const [bootError, setBootError] = useState("");
  const [filter, setFilter] = useState<ViewFilter>("inbox");
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [banner, setBanner] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [kind, setKind] = useState<ItemKind>("note");
  const [kindLocked, setKindLocked] = useState(false);
  const [text, setText] = useState("");
  const [url, setUrl] = useState("");
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [source, setSource] = useState<ItemSource>("manual");
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);
  const [canShareOut, setCanShareOut] = useState(false);
  const [standalone, setStandalone] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<InstallPrompt | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const busy = useRef(false);

  const reload = useCallback(async () => {
    const next = await loadLibrary();
    setLibrary(next);
  }, []);

  useEffect(() => {
    let alive = true;
    void loadLibrary()
      .then((next) => {
        if (!alive) return;
        setLibrary(next);
        setBoot("ready");
      })
      .catch((error: unknown) => {
        if (!alive) return;
        setBoot("error");
        setBootError(error instanceof Error ? error.message : "Não foi possível abrir os registros.");
      });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== "visible" || busy.current || boot !== "ready") return;
      void reload().catch(() => undefined);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [boot, reload]);

  useEffect(() => {
    setCanShareOut(typeof navigator.share === "function");
    setStandalone(window.matchMedia("(display-mode: standalone)").matches);
    const onPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPrompt);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    if (import.meta.env.PROD && "serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }
    const draft = parseShareSearch(window.location.search);
    if (draft) {
      const composer = shareToComposer(draft);
      setText(composer.text);
      setUrl(composer.url);
      setKind(composer.kind);
      setKindLocked(true);
      setFile(null);
      setEditingId(null);
      setSource("share");
      setCategoryId(null);
      setBanner({
        tone: "ok",
        text: "Compartilhamento recebido. Revise e guarde. Nada foi salvo ainda.",
      });
      const clean = new URL(window.location.href);
      for (const key of ["share", "title", "text", "url"]) clean.searchParams.delete(key);
      window.history.replaceState({}, "", `${clean.pathname}${clean.search}${clean.hash}`);
    }
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  const categories = useMemo(
    () => library.categories.slice().sort((a, b) => a.name.localeCompare(b.name, "pt-BR")),
    [library.categories],
  );
  const shown = useMemo(() => visibleItems(library, filter, query), [library, filter, query]);
  const inboxCount = library.items.filter((item) => item.categoryId === null).length;
  const editing = library.items.find((item) => item.id === editingId) ?? null;
  const effective: ItemKind = editing ? editing.kind : file ? "image" : !kindLocked && loneUrl(text) ? "link" : kind;

  function resetComposer(keepCategory = true) {
    setText("");
    setUrl("");
    setFile(null);
    setKind("note");
    setKindLocked(false);
    setEditingId(null);
    setSource("manual");
    if (!keepCategory) setCategoryId(null);
    textRef.current?.focus();
  }

  function takeFiles(files: File[]) {
    if (editing) return;
    if (files.length > 1) {
      setBanner({ tone: "bad", text: "Escolha uma imagem por vez." });
      return;
    }
    const next = files[0];
    if (!next) return;
    const checked = checkImage({ mime: next.type, size: next.size });
    if (!checked.ok) {
      setFile(null);
      setBanner({ tone: "bad", text: checked.error });
      return;
    }
    setFile(next);
    setKind("image");
    setKindLocked(true);
    setBanner({ tone: "ok", text: `${next.name} pronta para guardar (${formatBytes(next.size)}).` });
  }

  async function commit(input: {
    kind: ItemKind;
    text: string;
    url: string;
    categoryId: string | null;
    image: ImageMeta | null;
    blob: Blob | null;
    source: ItemSource;
    existing: DropItem | null;
  }): Promise<ActionResult> {
    const current = libraryRef.current;
    const valid = validateCapture(
      {
        kind: input.kind,
        text: input.text,
        url: input.url,
        categoryId: input.categoryId,
        image: input.image,
      },
      current.categories,
    );
    if (!valid.ok) return valid;
    const item = itemFromCapture(valid.value, {
      id: input.existing?.id ?? uid(),
      now: Date.now(),
      source: input.source,
      existing: input.existing,
    });
    const saved = upsertItem(current, item);
    if (!saved.ok) return { ok: false, error: saved.error };
    await saveItem(item, input.blob);
    setLibrary(saved.library);
    if (saved.status === "updated") return { ok: true, message: "Registro atualizado." };
    return valid.value.categoryId
      ? { ok: true, message: `Guardado em ${categoryName(saved.library, valid.value.categoryId)}.` }
      : { ok: true, message: "Guardado na entrada." };
  }

  async function onSubmit() {
    if (busy.current || boot !== "ready") return;
    busy.current = true;
    setSaving(true);
    try {
      const currentEditing = libraryRef.current.items.find((item) => item.id === editingId) ?? null;
      const nextKind: ItemKind = currentEditing
        ? currentEditing.kind
        : file
          ? "image"
          : !kindLocked && loneUrl(text)
            ? "link"
            : kind;
      let image = currentEditing?.image ?? null;
      let blob: Blob | null = null;
      if (!currentEditing && file) {
        const checked = checkImage({ mime: file.type, size: file.size });
        if (!checked.ok) {
          setBanner({ tone: "bad", text: checked.error });
          return;
        }
        const bytes = new Uint8Array(await file.arrayBuffer());
        image = {
          blobId: uid(),
          mime: checked.mime,
          name: file.name,
          size: file.size,
          sha256: await sha256Hex(bytes),
        };
        blob = file;
      }
      if (!currentEditing && nextKind !== "image") image = null;
      const result = await commit({
        kind: nextKind,
        text,
        url,
        categoryId,
        image,
        blob,
        source,
        existing: currentEditing,
      });
      setBanner({ tone: result.ok ? "ok" : "bad", text: result.ok ? result.message : result.error });
      if (result.ok) resetComposer(true);
    } catch (error) {
      setBanner({
        tone: "bad",
        text: error instanceof Error ? error.message : "Não foi possível guardar.",
      });
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  async function patch(item: DropItem, partial: Partial<DropItem>, message?: string) {
    const next = { ...item, ...partial, updatedAt: Date.now() };
    await saveItem(next, null);
    setLibrary({
      ...libraryRef.current,
      items: libraryRef.current.items.map((entry) => (entry.id === item.id ? next : entry)),
    });
    if (message) setBanner({ tone: "ok", text: message });
  }

  const onCreateCategory = async (name: string): Promise<ActionResult> => {
    const result = addCategory(libraryRef.current, name, uid(), Date.now());
    if (!result.ok) return result;
    await putCategory(result.category);
    setLibrary(result.library);
    return { ok: true, message: "Categoria criada." };
  };

  const onDeleteCategory = async (id: string): Promise<ActionResult> => {
    const next = removeCategory(libraryRef.current, id, Date.now());
    const moved = next.items.filter((item) => {
      const previous = libraryRef.current.items.find((entry) => entry.id === item.id);
      return previous && previous.categoryId !== item.categoryId;
    });
    await deleteCategory(id, moved);
    setLibrary(next);
    if (categoryId === id) setCategoryId(null);
    return { ok: true, message: "Categoria excluída. Os registros voltaram para a entrada." };
  };

  const onManualShare = async (input: { title: string; text: string; url: string }): Promise<ActionResult> => {
    const composer = shareToComposer({
      title: input.title,
      text: input.text,
      url: input.url,
    });
    if (!composer.text && !composer.url) {
      return { ok: false, error: "Escreva um texto ou um endereço." };
    }
    return commit({
      kind: composer.kind,
      text: composer.text,
      url: composer.url,
      categoryId: null,
      image: null,
      blob: null,
      source: "share",
      existing: null,
    });
  };

  const onExportMarkdown = async (): Promise<ActionResult> => {
    const items = visibleItems(libraryRef.current, filter, query);
    downloadText(
      `quickdrop-${fileStamp()}.md`,
      libraryMarkdown(items, libraryRef.current),
      "text/markdown;charset=utf-8",
    );
    return { ok: true, message: `Markdown da lista atual (${items.length}).` };
  };

  const onExportMemory = async (includeImages: boolean): Promise<ActionResult> => {
    const items = libraryRef.current.items;
    const imageDataUrls = new Map<string, string>();
    if (includeImages) {
      for (const item of items) {
        if (!item.image) continue;
        const blob = await getBlob(item.image.blobId);
        if (!blob) return { ok: false, error: `Não achei a imagem “${item.image.name}”.` };
        const bytes = new Uint8Array(await blob.arrayBuffer());
        imageDataUrls.set(item.image.blobId, bytesToDataUrl(item.image.mime, bytes));
      }
    }
    const file = toPgMemory(items, libraryRef.current, { imageDataUrls: includeImages ? imageDataUrls : undefined });
    downloadText(
      `quickdrop-pg-memory-${fileStamp()}.json`,
      JSON.stringify(file, null, 2),
      "application/json",
    );
    return { ok: true, message: "Arquivo PG Memory baixado. Nada foi enviado." };
  };

  const onExportBackup = async (): Promise<ActionResult> => {
    const current = libraryRef.current;
    const images = [];
    for (const item of current.items) {
      if (!item.image) continue;
      const blob = await getBlob(item.image.blobId);
      if (!blob) return { ok: false, error: `Não achei a imagem “${item.image.name}” para o backup.` };
      const bytes = new Uint8Array(await blob.arrayBuffer());
      images.push({ blobId: item.image.blobId, dataUrl: bytesToDataUrl(item.image.mime, bytes) });
    }
    const backup = serializeBackup(current, images, new Date().toISOString());
    downloadText(`quickdrop-backup-${fileStamp()}.json`, JSON.stringify(backup), "application/json");
    return { ok: true, message: "Backup baixado." };
  };

  const onRestore = async (fileToRead: File, mode: "merge" | "replace"): Promise<ActionResult> => {
    if (fileToRead.size <= 0) return { ok: false, error: "Arquivo vazio." };
    if (fileToRead.size > MAX_BACKUP_BYTES) return { ok: false, error: "Arquivo grande demais para restaurar." };
    let raw: unknown;
    try {
      raw = JSON.parse(await fileToRead.text());
    } catch {
      return { ok: false, error: "Backup inválido: JSON ilegível." };
    }
    const parsed = parseBackup(raw);
    if (!parsed.ok) return parsed;
    const prepared = await prepareBackup(parsed.backup, uid);
    if (!prepared.ok) return prepared;
    if (mode === "replace") {
      const replaced = replacePrepared(prepared.prepared);
      await writeLibrary(
        replaced.library,
        replaced.blobs.map((blob) => ({ id: blob.id, blob: blobFromBytes(blob.bytes, blob.mime) })),
        true,
      );
      setLibrary(replaced.library);
      return { ok: true, message: `Substituído. ${replaced.library.items.length} registros neste aparelho.` };
    }
    const merged = mergePrepared(libraryRef.current, prepared.prepared);
    await writeLibrary(
      merged.library,
      merged.blobs.map((blob) => ({ id: blob.id, blob: blobFromBytes(blob.bytes, blob.mime) })),
      false,
    );
    setLibrary(merged.library);
    return { ok: true, message: `Restaurado: ${merged.added} novos, ${merged.skipped} já existiam.` };
  };

  return (
    <main className="safe-pad mx-auto min-h-dvh w-full max-w-xl">
      <header className="mb-5 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-3xl font-medium tracking-tight text-ink">QuickDrop</h1>
          <p className="text-sm text-muted">Captura local, em segundos.</p>
        </div>
        <div className="flex shrink-0 gap-2">
          <Button
            aria-label="Pesquisar"
            aria-pressed={searchOpen}
            className="size-11 px-0"
            onClick={() => setSearchOpen((open) => !open)}
          >
            <Search aria-hidden="true" />
          </Button>
          <Button aria-label="Backup, categorias e limitações" onClick={() => setSheetOpen(true)}>
            Mais
          </Button>
        </div>
      </header>

      {searchOpen ? (
        <div className="mb-4">
          <label className="sr-only" htmlFor="search">
            Pesquisar registros
          </label>
          <TextInput
            id="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Pesquisar"
            autoFocus
          />
        </div>
      ) : null}

      <form
        className="mb-5 grid gap-3 rounded-xl border border-line bg-surface p-4"
        onSubmit={(event) => {
          event.preventDefault();
          void onSubmit();
        }}
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          takeFiles(Array.from(event.dataTransfer.files));
        }}
      >
        <label className="sr-only" htmlFor="capture">
          Captura rápida
        </label>
        <TextArea
          id="capture"
          ref={textRef}
          rows={4}
          value={text}
          placeholder="Nota, link ou ideia"
          disabled={boot !== "ready" || saving}
          onChange={(event) => setText(event.target.value)}
          onPaste={(event) => {
            const files = Array.from(event.clipboardData?.files ?? []);
            if (files.length === 0) return;
            event.preventDefault();
            takeFiles(files);
          }}
          onKeyDown={(event) => {
            if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }
          }}
        />
        {effective === "link" && !loneUrl(text) ? (
          <label className="grid gap-2 text-sm font-medium text-muted">
            Endereço
            <TextInput
              inputMode="url"
              value={url}
              placeholder="https://"
              disabled={saving}
              onChange={(event) => setUrl(event.target.value)}
            />
          </label>
        ) : null}
        {effective === "link" && loneUrl(text) ? <p className="text-sm text-faint">Link detectado.</p> : null}
        <div className="scroll-x -mx-1 flex gap-2 px-1">
          {KINDS.map((entry) => (
            <Chip
              key={entry}
              pressed={effective === entry}
              disabled={Boolean(editing) || saving}
              onClick={() => {
                setKind(entry);
                setKindLocked(true);
                setFile(null);
              }}
            >
              {KIND_LABEL[entry]}
            </Chip>
          ))}
          <Chip
            pressed={effective === "image"}
            disabled={Boolean(editing) || saving}
            onClick={() => fileRef.current?.click()}
          >
            <ImagePlus aria-hidden="true" className="size-4" />
            Imagem
          </Chip>
        </div>
        <input
          id="capture-image"
          ref={fileRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          className="sr-only"
          onChange={(event) => {
            takeFiles(Array.from(event.target.files ?? []));
            event.target.value = "";
          }}
        />
        {file ? (
          <div className="grid gap-2">
            <FilePreview file={file} />
            <div className="flex items-center justify-between gap-2">
              <p className="min-w-0 truncate text-sm text-muted">{file.name}</p>
              <Button
                onClick={() => {
                  setFile(null);
                  setKind("note");
                  setKindLocked(false);
                }}
              >
                Remover
              </Button>
            </div>
          </div>
        ) : null}
        {editing?.image && !file ? (
          <p className="text-sm text-faint">A imagem deste registro permanece. Edite só o texto.</p>
        ) : null}
        <label className="grid gap-2 text-sm font-medium text-muted">
          Categoria
          <select
            value={categoryId ?? ""}
            disabled={saving}
            onChange={(event) => setCategoryId(event.target.value || null)}
            className="h-11 w-full rounded-md border border-line bg-canvas px-3 text-base text-ink"
          >
            <option value="">Entrada</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
        </label>
        {banner ? <Banner tone={banner.tone} text={banner.text} /> : null}
        <Button type="submit" variant="primary" className="w-full" disabled={boot !== "ready" || saving}>
          {saving ? "Guardando…" : editing ? "Atualizar" : "Guardar"}
        </Button>
        <p className="text-sm text-faint">
          {editing ? "Edição deste registro. " : ""}
          Ctrl+Enter também guarda. Nada sai deste aparelho.
          {text.length > 18_000 ? ` ${text.length.toLocaleString("pt-BR")} caracteres.` : ""}
        </p>
        {editing ? (
          <Button onClick={() => resetComposer(true)} disabled={saving}>
            Cancelar edição
          </Button>
        ) : null}
      </form>

      {boot === "loading" ? <p className="text-sm text-muted">Abrindo os registros locais…</p> : null}
      {boot === "error" ? (
        <div className="grid gap-3">
          <Banner tone="bad" text={bootError} />
          <ul className="grid list-disc gap-2 pl-5 text-sm text-muted">
            {LIMITATIONS.slice(0, 3).map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {boot === "ready" ? (
        <>
          <div role="toolbar" aria-label="Filtros" className="scroll-x mb-4 flex gap-2">
            {FILTERS.map((entry) => (
              <Chip key={entry.id} pressed={filter === entry.id} onClick={() => setFilter(entry.id)}>
                {entry.label}
                {entry.id === "inbox" ? <span className="tabular-nums">{inboxCount}</span> : null}
              </Chip>
            ))}
          </div>
          <h2 className="sr-only">Registros</h2>
          <ItemList
            items={shown}
            categories={categories}
            editingId={editingId}
            pendingDeleteId={pendingDelete}
            canShareOut={canShareOut}
            empty={emptyMessage(filter, query, library.items.length)}
            onFavorite={(item) => void patch(item, { favorite: !item.favorite }).catch(showError(setBanner))}
            onDone={(item) => void patch(item, { done: !item.done }).catch(showError(setBanner))}
            onTask={(item) => {
              const result = asTask(libraryRef.current, item.id, Date.now());
              if (!result.ok) {
                setBanner({ tone: "bad", text: result.error });
                return;
              }
              void saveItem(result.item, null)
                .then(() => {
                  setLibrary(result.library);
                  setBanner({ tone: "ok", text: "Virou uma tarefa." });
                })
                .catch(showError(setBanner));
            }}
            onEdit={(item) => {
              setEditingId(item.id);
              setKind(item.kind);
              setKindLocked(true);
              setText(item.kind === "link" ? item.body : item.body || item.title);
              setUrl(item.url);
              setCategoryId(item.categoryId);
              setFile(null);
              setSource(item.source);
              setBanner(null);
              textRef.current?.focus();
              textRef.current?.scrollIntoView({ block: "center" });
            }}
            onMarkdown={(item) => {
              downloadText(
                `quickdrop-${fileSlug(item.title)}.md`,
                libraryMarkdown([item], libraryRef.current),
                "text/markdown;charset=utf-8",
              );
            }}
            onShare={(item) => {
              void shareOut({
                title: item.title,
                text: item.kind === "link" ? item.body || item.title : item.body || item.title,
                url: item.url || undefined,
              }).then((result) => {
                if (result === "unsupported") {
                  downloadText(
                    `quickdrop-${fileSlug(item.title)}.md`,
                    itemMarkdown(item, libraryRef.current),
                    "text/markdown;charset=utf-8",
                  );
                  setBanner({ tone: "ok", text: "Este navegador não compartilha. O Markdown foi baixado." });
                } else if (result === "shared") {
                  setBanner({ tone: "ok", text: "Enviado ao menu de compartilhamento." });
                }
              });
            }}
            onAskDelete={setPendingDelete}
            onCancelDelete={() => setPendingDelete(null)}
            onDelete={(item) => {
              void deleteStoredItem(item)
                .then(() => {
                  setLibrary({
                    ...libraryRef.current,
                    items: libraryRef.current.items.filter((entry) => entry.id !== item.id),
                  });
                  if (editingId === item.id) resetComposer(true);
                  setPendingDelete(null);
                  setBanner({ tone: "ok", text: "Registro excluído." });
                })
                .catch(showError(setBanner));
            }}
            onCategory={(item, nextCategory) => {
              void patch(item, { categoryId: nextCategory }).catch(showError(setBanner));
            }}
          />
        </>
      ) : null}

      <p className="mt-8 text-sm text-faint tabular-nums">
        {library.items.length === 0
          ? "Nenhum registro neste aparelho."
          : `${library.items.length} ${library.items.length === 1 ? "registro" : "registros"} neste aparelho.`}
      </p>

      <LibrarySheet
        open={sheetOpen}
        categories={categories}
        canShareOut={canShareOut}
        standalone={standalone}
        installPrompt={installPrompt}
        onClose={() => setSheetOpen(false)}
        onCreateCategory={onCreateCategory}
        onDeleteCategory={onDeleteCategory}
        onManualShare={onManualShare}
        onExportMarkdown={onExportMarkdown}
        onExportMemory={onExportMemory}
        onExportBackup={onExportBackup}
        onRestore={onRestore}
        onInstall={() => {
          if (!installPrompt) return;
          void installPrompt.prompt().then(() => setInstallPrompt(null));
        }}
      />
    </main>
  );
}

function showError(setBanner: (banner: { tone: "ok" | "bad"; text: string }) => void) {
  return (error: unknown) => {
    setBanner({
      tone: "bad",
      text: error instanceof Error ? error.message : "Não foi possível concluir.",
    });
  };
}

function FilePreview({ file }: { file: File }) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    const url = URL.createObjectURL(file);
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  if (!src) return null;
  return <img src={src} alt={file.name} className="max-h-40 w-full rounded-md object-cover" />;
}
