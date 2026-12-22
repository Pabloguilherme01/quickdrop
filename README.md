# QuickDrop

Captura rápida de notas, links, imagens, ideias e tarefas. Os registros ficam neste navegador (IndexedDB), funcionam offline e não são enviados a nenhum servidor.

## O que dá para fazer

- Guardar uma nota, link, ideia ou tarefa em poucos segundos
- Anexar uma imagem escolhida por você (JPEG, PNG, WebP ou GIF, até 4 MB)
- Organizar com categorias, favoritos, pesquisa e uma entrada para o que ainda não tem categoria
- Transformar um registro em tarefa
- Exportar Markdown ou um arquivo `pg-memory.drop.v1` (nada é enviado sozinho)
- Fazer backup e restaurar em JSON

## Limitações

- Sem conta, sem nuvem e sem API paga
- A área de transferência, arquivos e notificações não são lidos automaticamente
- O menu de compartilhamento do Android exige `share_target` no manifesto da PWA. O manifesto desta instalação não declara esse campo, então o app não aparece na folha do sistema. O registro manual continua disponível
- O cache da interface (service worker) entra na versão publicada. Os dados em IndexedDB permanecem neste navegador
