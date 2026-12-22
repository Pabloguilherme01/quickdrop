export const LIMITATIONS = [
  "Os registros ficam neste navegador, em IndexedDB. Outro aparelho não vê esses dados. Limpar os dados do site apaga tudo o que não estiver num arquivo de backup.",
  "Não há conta, servidor nem API paga. O app não envia o que você captura.",
  "A área de transferência não é lida por código. Colar no campo é uma ação sua, feita pelo navegador. Arquivos só entram pelo seletor, ao arrastar ou ao colar uma imagem no campo. Notificações não são pedidas.",
  "Imagens autorizadas: JPEG, PNG, WebP ou GIF, até 4 MB, uma por vez. SVG não entra.",
  "O menu de compartilhamento do Android usa a API Web Share Target, que só funciona se o manifesto da PWA declarar share_target. O manifesto deste endereço é da plataforma e não inclui esse campo, então o QuickDrop não entra na folha de compartilhamento do sistema. Se a página abrir com ?share=1 junto de title, text e url, o conteúdo vai para o campo e só é salvo quando você confirma. O registro manual cobre o caso comum.",
  "Links não guardam usuário nem senha escritos no próprio endereço.",
  "Enviar um item a outro app usa a Web Share API quando ela existe. Se não existir, exporte Markdown.",
  "O service worker que guarda a interface para uso offline só é registrado na versão publicada. Os dados em IndexedDB permanecem entre visitas deste navegador.",
  "PG Memory não está ligado. A exportação pg-memory.drop.v1 é um arquivo que você baixa de propósito. Uma integração futura deve pedir autorização de novo antes de ler esse arquivo.",
  "Deduplicação: o mesmo texto normalizado, a mesma URL canônica (sem # e sem barra final) ou a mesma imagem (SHA-256) não gera outro registro. Nota, ideia e tarefa com o mesmo texto podem coexistir.",
];
