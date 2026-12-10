# ADR 0007: Pipeline de Compressão JPEG em Cascata e URLs Assinadas em Lote

- **Data:** 2026-12-10
- **Status:** Aceita

## Contexto

Na Fase 4 implementamos a importação de fotos de cadernos e prints (**RF03**, **RF04**), respeitando dois requisitos não funcionais simultâneos:
- **RNF01 (Segurança):** Imagens em bucket privado (`images`, `public = false`), acessíveis somente pelo dono via URLs assinadas temporárias;
- **RNF03 (Desempenho e Armazenamento):** Redimensionar antes do upload (lado maior ~2000 px, WebP ou JPEG qualidade ~0.8) e gerar miniatura (~400 px), respeitando o limite gratuito de 1 GB do Supabase Storage, com compatibilidade plena em Android, Chrome, Edge e Safari (**RNF05**).

## Alternativas Consideradas

1. **Codificação em WebP vs. JPEG no `expo-image-manipulator`:**
   - *WebP:* Levemente menor em alguns cenários gráficos, porém na Web o `expo-image-manipulator` delega para `HTMLCanvasElement.toDataURL('image/webp')`; em versões/contextos do Safari, quando a codificação WebP via Canvas não é suportada, o navegador faz fallback silencioso para `image/png` sem perda (gerando arquivos de 4–8 MB!).
   - *JPEG (`SaveFormat.JPEG`, qualidade `0.8` na principal e `0.75` na miniatura):* Suporte universal e previsível em 100% dos aparelhos Android, iOS futuro, Chrome, Edge e Safari, gerando ~250–450 KB para páginas de caderno de 2000 px e ~25–40 KB para miniaturas de 400 px.
2. **Geração da miniatura a partir da foto original de 48 MP vs. em cascata a partir da imagem de 2000 px:**
   - Decodificar duas vezes uma foto de câmera moderna (`8000 × 6000` px = ~192 MB de bitmap RGBA bruto em RAM) durante importação múltipla pressiona a memória de celulares intermediários. Gerar primeiro a imagem de `<= 2000 px` e extrair a miniatura de `<= 400 px` a partir dela reduz o consumo de memória da 2ª etapa em ~16 vezes.
3. **URLs assinadas individuais (`createSignedUrl` por item) vs. em lote (`createSignedUrls`) com cache em memória:**
   - Chamar `createSignedUrl` 20 vezes ao abrir uma pasta com 20 fotos geraria 20 requisições HTTPS paralelas. Usar `createSignedUrls(paths, 3600)` resolve toda a pasta em **1 única requisição** e o cache em memória (com margem de segurança de 2 minutos antes da expiração) evita reconsultas ao navegar entre pastas.

## Decisão

1. Padronizar a saída do `processPickedImage` em **JPEG** (`<= 2000 px` com `compress: 0.8` e miniatura `<= 400 px` em cascata com `compress: 0.75`), sem jamais ampliar (*upscale*) imagens menores;
2. Resolver URLs assinadas na Web em lote (`createSignedUrls`) com cache em memória;
3. Executar a remoção física dos binários (`purgeDeletedImageBinaries`) somente **após** expirar a janela do *snackbar* **"Desfazer"** (ou ao desmontar a tela sem reversão), conciliando reversão instantânea e economia do limite de 1 GB.

## Motivo

Garante previsibilidade multiplataforma (inclusive Safari), uso enxuto de RAM e franquia de Storage (~2.500 páginas de caderno dentro de 1 GB gratuito) e abertura rápida da grade privada de miniaturas.
