# ADR 0004: Exclusão Lógica com Snackbar "Desfazer" e Limpeza do Storage

- **Data:** 2026-12-09
- **Status:** Aceita

## Contexto

O modelo de dados utiliza `deleted_at` (exclusão lógica) para permitir que a remoção de pastas, imagens e anotações seja propagada na sincronização entre dispositivos. Paralelamente, o projeto opera no plano gratuito do Supabase, cujo limite de Storage é de **1 GB** (RNF03).

Surgiu a dúvida de produto e engenharia: manter ou não uma "Lixeira" persistente no MVP, e como proteger o usuário contra toques acidentais de exclusão sem desperdiçar espaço de armazenamento com arquivos órfãos.

## Alternativas Consideradas

1. **Exclusão imediata sem confirmação nem reversão:** Economiza Storage imediatamente, mas é punitiva caso o estudante esbarre no botão de excluir uma pasta inteira de uma disciplina.
2. **Lixeira completa no MVP (tela de itens excluídos + restauração ilimitada):** Excelente proteção contra erro humano, mas exigiria novas telas/fluxos fora do escopo inicial e manteria fotos pesadas ocupando o limite gratuito de 1 GB indefinidamente (ou exigiria já construir rotinas agendadas de expurgo no servidor).
3. **Exclusão com *Snackbar* temporário de "Desfazer" (~5–8 s) + Cascata de `deleted_at` + Remoção dos binários no Storage ao sincronizar:** Ao excluir, o item desaparece da lista imediatamente e um aviso *"Excluído — [Desfazer]"* aparece por alguns segundos. Se o usuário tocar em **Desfazer**, a ação é cancelada localmente sem tráfego de rede. Passada a janela de reversão, `deleted_at` é confirmado em cascata (pasta, subpastas, imagens e anotações filhas) e os arquivos binários correspondentes no bucket `images` são removidos na sincronização.

## Decisão

Adotar no MVP a **Alternativa 3**: *Snackbar* temporário de **"Desfazer"** na interface, propagação em cascata de `deleted_at` nos metadados (para sincronizar o sumiço em outros aparelhos) e remoção física dos arquivos de imagem/miniatura no Supabase Storage após o fim da janela de reversão.

## Motivo

- Protege o usuário do erro mais comum (toque acidental) com UX moderna e rápida (padrão Gmail / Google Keep);
- Preserva a cota gratuita de 1 GB do Supabase Storage, mantendo apenas alguns bytes de *tombstone* no banco Postgres (que possui 500 MB livres);
- Como todas as tabelas já possuem `deleted_at`, evoluir futuramente (pós-MVP) para uma Lixeira com retenção de 7 dias exigirá apenas adiar a limpeza do Storage por um job agendado, sem precisar alterar o schema do banco.
