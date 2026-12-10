# Diário de Bordo — Fase 5: Visualizador com Zoom/Arraste, Editor Skia e "Traço suave"

- **Data:** 10 de dezembro de 2026
- **Branch:** `feat/fase-05-desenho`
- **Issue relacionada:** `#11`

---

## 1. O que foi construído nesta fase

Na Fase 5 construímos o coração interativo do **Dote** (**RF04**, **RF05**, **RF06**, **RF12**, **RNF04** e **RNF09**):

1. **Tela de Configurações e Preferência Local `"Traço suave"` (`src/features/settings/`):**
   - Persistência local em `AsyncStorage` (`@dote/preferences:smooth_stroke_v1`) iniciando **desativada (`false`) por padrão** na primeira instalação (**RF12**);
   - `PreferencesProvider` global permitindo alternar a opção a qualquer momento e observar o efeito imediato em todos os desenhos (novos e antigos) sem alterar nenhum dado salvo (**RNF09**).
2. **Motor Geométrico Puro, Borracha e Undo/Redo (`src/features/annotations/stroke-geometry.ts` e `history.ts`):**
   - Transformação bijetora entre coordenadas da tela e pixels da imagem base (`0..width`, `0..height`) compondo ajuste `contain` + zoom (`1x` a `6x` ancorado no ponto focal) + arraste;
   - Captura de pressão real da caneta stylus via `event.stylusData?.pressure` (com fallback `0.5` para dedo/mouse e detecção automática de `simulatePressure` no `perfect-freehand`);
   - Geração dupla de caminhos SVG para o Skia: curvas com `strokeCap="round"` quando `"Traço suave"` está desligado e contorno caligráfico fechado (`getStroke` do `perfect-freehand`) quando ligado;
   - Borracha de traço inteiro (`findTopmostHitStrokeId`) baseada na menor distância euclidiana ponto-a-segmento, com raio de toque adaptativo ao nível de zoom (~18 dp constantes na tela);
   - Pilha imutável de comandos **Desfazer / Refazer** (`history.ts`) cobrindo tanto novos traços quanto exclusões feitas com a borracha.
3. **Palco Skia Multiplataforma e Salvamento com Debounce (`SkiaAnnotationStage` e Repositórios):**
   - Renderização acelerada por GPU com `@shopify/react-native-skia`: imagem original intacta ao fundo + traços vetoriais recortados (`clip`) exatamente às bordas da página;
   - Gestos com a nova API de hooks do `react-native-gesture-handler` v3 (`usePanGesture`, `usePinchGesture`, `useSimultaneousGestures`): **1 dedo/caneta/mouse desenha**, **2 dedos fazem zoom e arraste** (mais suporte a roda do mouse e pílula de zoom `- / 100% / +` para Web);
   - Carregamento sob demanda do CanvasKit WASM na Web via `WithSkiaWeb` (`skia-stage-host.web.tsx`) e script `postinstall` (`setup-skia-web public`);
   - Salvamento automático com *debounce* de `450 ms` no `expo-sqlite` (Android, enfileirando na `sync_outbox`) e no Supabase (Web), com *flush* imediato no `unmount` para nunca perder o último traço ao voltar;
   - 8 novos testes unitários adicionados (`44/44` testes totais aprovados).

---

## 2. Problemas/Detalhes Técnicos Encontrados e Como Foram Resolvidos

- **Detecção do Metro no script `setup-skia-web` com `app.config.ts`:** Ao inspecionar o código-fonte de `setup-canvaskit.js` do `@shopify/react-native-skia`, descobrimos que ele procura apenas um arquivo estático `app.json`; como usamos `app.config.ts`, rodá-lo sem argumentos copiaria o `canvaskit.wasm` para `web/static/js/` (padrão antigo do Webpack) em vez de `public/`. Além disso, em rotas aninhadas como `/image/123`, uma URL relativa buscaria `/image/canvaskit.wasm` (`404`). **Solução:** Passamos o argumento explícito `setup-skia-web public` no `postinstall` (ignorando o binário de 8 MB no `.gitignore`) e configuramos `locateFile: (file) => '/' + file` no `WithSkiaWeb`.
- **Migração para os Hooks do Gesture Handler v3 (`~3.3.0`):** Ao verificar as declarações TypeScript da versão instalada pelo SDK 58, notamos que o builder clássico `Gesture.Pan()` foi depreciado em favor dos hooks `usePanGesture`, `usePinchGesture` e `useSimultaneousGestures`. Adotar diretamente a API v3 manteve o projeto livre de avisos de depreciação.
- **Prevenção de "pontos fantasmas" ao iniciar zoom de pinça:** Em telas multitoque, os dois dedos raramente encostam no vidro no mesmo microssegundo — o 1º dedo toca ~20–40 ms antes do 2º. Sem tratamento, todo zoom de pinça deixaria um pontinho de tinta na folha. **Solução:** Assim que o 2º ponteiro entra em cena, cancelamos imediatamente o `draftStroke` em andamento e descartamos rascunhos abortados com `<= 4` amostras.

---

## 3. O que aprendi / Conceitos aplicados

- **Separação entre Modelo de Dados e Visão (*Data vs. Presentation*):** Guardar sempre os pontos crus `[x, y, pressure]` permite evoluir algoritmos de suavização (como `perfect-freehand`) como uma função pura de exibição $f(\text{pontos crus}) \rightarrow \text{SVG Path}$, sem migrações destrutivas no banco.
- **Álgebra de Transformações Afins em Computação Gráfica 2D:** Empilhar matrizes na ordem `Pan/Zoom da Câmera -> Offset/Escala Contain -> Espaço de Pixels da Imagem` no Skia permite desenhar vetores nítidos em qualquer zoom (até 600%) e mapear toques pela transformação inversa exata.
- **Debounce com *Flush-on-Unmount*:** Durante escrita rápida à mão, gravar no banco a cada milissegundo travaria o I/O; usar *debounce* de `450 ms` agrupa rajadas de traços em uma única escrita, enquanto o *flush* na desmontagem da tela garante durabilidade caso o usuário saia imediatamente após rabiscar.

---

## 4. Próximos Passos (Fase 6)

- Revisar e refinar o documento `docs/sincronizacao.md` detalhando o protocolo completo do motor de sincronização bidirecional (*outbox*, cursor `updated_at` do servidor, upload/download e cache local de binários, tratamento de conflitos *last-write-wins* e máquina de estados do indicador visual) e **aguardar aprovação explícita do autor antes de implementar o código da Fase 6**.
