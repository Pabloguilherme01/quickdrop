import { useEffect, useRef, useState } from "react";
import { LIMITATIONS } from "@/lib/quickdrop/copy";
import type { Category } from "@/lib/quickdrop/types";
import { Banner, Button, Field, TextArea, TextInput } from "./ui";

export type ActionResult = { ok: true; message: string } | { ok: false; error: string };

type InstallPrompt = Event & { prompt: () => Promise<void> };

export function LibrarySheet({
  open,
  categories,
  canShareOut,
  standalone,
  installPrompt,
  onClose,
  onCreateCategory,
  onDeleteCategory,
  onManualShare,
  onExportMarkdown,
  onExportMemory,
  onExportBackup,
  onRestore,
  onInstall,
}: {
  open: boolean;
  categories: Category[];
  canShareOut: boolean;
  standalone: boolean;
  installPrompt: InstallPrompt | null;
  onClose: () => void;
  onCreateCategory: (name: string) => Promise<ActionResult>;
  onDeleteCategory: (id: string) => Promise<ActionResult>;
  onManualShare: (input: { title: string; text: string; url: string }) => Promise<ActionResult>;
  onExportMarkdown: () => Promise<ActionResult>;
  onExportMemory: (includeImages: boolean) => Promise<ActionResult>;
  onExportBackup: () => Promise<ActionResult>;
  onRestore: (file: File, mode: "merge" | "replace") => Promise<ActionResult>;
  onInstall: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState("");
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [url, setUrl] = useState("");
  const [includeImages, setIncludeImages] = useState(false);
  const [restoreFile, setRestoreFile] = useState<File | null>(null);
  const [confirmReplace, setConfirmReplace] = useState(false);
  const [feedback, setFeedback] = useState<ActionResult | null>(null);
  const [working, setWorking] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  async function run(action: () => Promise<ActionResult>) {
    setWorking(true);
    setFeedback(null);
    try {
      setFeedback(await action());
    } catch (error) {
      setFeedback({
        ok: false,
        error: error instanceof Error ? error.message : "Não foi possível concluir.",
      });
    } finally {
      setWorking(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="panel"
      aria-labelledby="library-title"
      onClose={onClose}
    >
      <div className="grid gap-8 p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="library-title" className="font-display text-2xl font-medium tracking-tight">
              Biblioteca
            </h2>
            <p className="text-sm text-muted">Backup, categorias e o que este app não faz.</p>
          </div>
          <Button onClick={onClose}>Fechar</Button>
        </div>

        {feedback ? <Banner tone={feedback.ok ? "ok" : "bad"} text={feedback.ok ? feedback.message : feedback.error} /> : null}

        <section className="grid gap-3">
          <h3 className="text-lg font-medium">Categorias</h3>
          <form
            className="flex flex-wrap gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              void run(async () => {
                const result = await onCreateCategory(name);
                if (result.ok) setName("");
                return result;
              });
            }}
          >
            <label className="sr-only" htmlFor="category-name">
              Nova categoria
            </label>
            <TextInput
              id="category-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Nova categoria"
              className="min-w-0 flex-1"
              maxLength={40}
            />
            <Button type="submit" variant="primary" disabled={working}>
              Criar
            </Button>
          </form>
          {categories.length === 0 ? (
            <p className="text-sm text-muted">Nenhuma categoria. Sem categoria, o registro fica na entrada.</p>
          ) : (
            <ul className="grid gap-2">
              {categories.map((category) => (
                <li key={category.id} className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm text-ink">{category.name}</span>
                  {confirmId === category.id ? (
                    <span className="flex gap-2">
                      <Button
                        variant="danger"
                        disabled={working}
                        onClick={() =>
                          void run(async () => {
                            const result = await onDeleteCategory(category.id);
                            if (result.ok) setConfirmId(null);
                            return result;
                          })
                        }
                      >
                        Confirmar
                      </Button>
                      <Button onClick={() => setConfirmId(null)}>Cancelar</Button>
                    </span>
                  ) : (
                    <Button variant="danger" onClick={() => setConfirmId(category.id)}>
                      Excluir
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="grid gap-3">
          <h3 className="text-lg font-medium">Backup e restauração</h3>
          <p className="text-sm text-muted">
            O arquivo JSON guarda textos e imagens deste navegador. Nada é enviado.
          </p>
          <Button variant="primary" disabled={working} onClick={() => void run(onExportBackup)}>
            Baixar backup
          </Button>
          <Field label="Arquivo de backup">
            <input
              id="restore-file"
              type="file"
              accept="application/json,.json"
              className="block w-full text-sm text-muted file:mr-3 file:min-h-11 file:rounded-md file:border-0 file:bg-elevated file:px-3 file:text-sm file:text-ink"
              onChange={(event) => {
                setRestoreFile(event.target.files?.[0] ?? null);
                setConfirmReplace(false);
              }}
            />
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={working || !restoreFile}
              onClick={() => {
                const file = restoreFile;
                if (!file) return;
                void run(() => onRestore(file, "merge"));
              }}
            >
              Restaurar mesclando
            </Button>
            {confirmReplace ? (
              <Button
                variant="danger"
                disabled={working || !restoreFile}
                onClick={() => {
                  const file = restoreFile;
                  if (!file) return;
                  void run(() => onRestore(file, "replace"));
                }}
              >
                Confirmar substituição
              </Button>
            ) : (
              <Button variant="danger" disabled={!restoreFile} onClick={() => setConfirmReplace(true)}>
                Substituir neste aparelho
              </Button>
            )}
          </div>
        </section>

        <section className="grid gap-3">
          <h3 className="text-lg font-medium">Exportar</h3>
          <Button disabled={working} onClick={() => void run(onExportMarkdown)}>
            Markdown da lista atual
          </Button>
          <label className="flex min-h-11 items-center gap-3 text-sm text-muted">
            <input
              type="checkbox"
              checked={includeImages}
              onChange={(event) => setIncludeImages(event.target.checked)}
              className="size-5 accent-accent"
            />
            Incluir imagens no arquivo PG Memory
          </label>
          <Button disabled={working} onClick={() => void run(() => onExportMemory(includeImages))}>
            Exportar para PG Memory
          </Button>
          <p className="text-sm text-muted">
            O arquivo usa o schema pg-memory.drop.v1. O QuickDrop não envia esse arquivo a lugar nenhum.
          </p>
        </section>

        <section className="grid gap-3">
          <h3 className="text-lg font-medium">Compartilhamento</h3>
          <div className="grid gap-2 rounded-lg border border-line p-4 text-sm text-muted">
            <p>Receber pelo menu do Android: não registrado. O manifesto da plataforma não declara share_target.</p>
            <p>
              Enviar deste navegador: {canShareOut ? "disponível pela Web Share API." : "não disponível. Use Markdown."}
            </p>
            <p>{standalone ? "Aberto como app instalado." : "Aberto no navegador."}</p>
          </div>
          <form
            className="grid gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              void run(async () => {
                const result = await onManualShare({ title, text, url });
                if (result.ok) {
                  setTitle("");
                  setText("");
                  setUrl("");
                }
                return result;
              });
            }}
          >
            <Field label="Título">
              <TextInput value={title} onChange={(event) => setTitle(event.target.value)} maxLength={180} />
            </Field>
            <Field label="Texto">
              <TextArea rows={3} value={text} onChange={(event) => setText(event.target.value)} maxLength={20000} />
            </Field>
            <Field label="Endereço">
              <TextInput
                inputMode="url"
                value={url}
                onChange={(event) => setUrl(event.target.value)}
                placeholder="https://"
                maxLength={2000}
              />
            </Field>
            <Button type="submit" variant="primary" disabled={working}>
              Guardar registro manual
            </Button>
          </form>
        </section>

        <section className="grid gap-3">
          <h3 className="text-lg font-medium">Instalação</h3>
          {installPrompt ? (
            <Button variant="primary" onClick={onInstall}>
              Instalar
            </Button>
          ) : (
            <p className="text-sm text-muted">
              O navegador ainda não ofereceu a instalação. No Chrome do Android, o menu do site pode ter
              “Instalar app” ou “Adicionar à tela inicial”. No iPhone, use Compartilhar e depois Adicionar à Tela
              de Início.
            </p>
          )}
        </section>

        <section className="grid gap-3">
          <h3 className="text-lg font-medium">Limitações do MVP</h3>
          <ul className="grid list-disc gap-3 pl-5 text-sm text-muted">
            {LIMITATIONS.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </section>
      </div>
    </dialog>
  );
}
