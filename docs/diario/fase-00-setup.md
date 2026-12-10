# Diário de Bordo — Fase 0: Plano, Setup e Arquitetura Inicial

- **Data:** 09 de dezembro de 2026
- **Branch:** `feat/fase-00-setup`
- **Issue relacionada:** `#1`

---

## 1. O que foi construído nesta fase

Antes de escrever telas ou migrações de banco, dedicamos a Fase 0 a pavimentar a fundação de Engenharia de Software do **Dote**:

1. **Configuração do repositório e ambiente seguro:**
   - Clonagem do repositório em caminho sem caracteres acentuados no Windows (`C:\dev\Dote`) para evitar incompatibilidades clássicas do Metro Bundler e ferramentas Android com caminhos não-ASCII;
   - Criação do `.gitignore` cobrindo Node, Expo, artefatos nativos (`.apk`, `.aab`, chaves) e bloqueio rigoroso de arquivos `.env` (permitindo apenas `.env.example`);
   - Criação do `.env.example` documentando `EXPO_PUBLIC_SUPABASE_URL` e `EXPO_PUBLIC_SUPABASE_ANON_KEY` sem valores sensíveis.
2. **Inicialização do Expo SDK 58 + TypeScript Estrito + Expo Router:**
   - Estruturação em `src/` com TypeScript em modo estrito (`strict: true`, `noUncheckedIndexedAccess: true`);
   - Centralização do nome provisório do aplicativo (`Dote`) em um único módulo (`src/config/app-meta.ts`), consumido tanto pela configuração de build (`app.config.ts`) quanto pela interface React Native;
   - Validador tipado de variáveis públicas de ambiente (`src/config/env.ts`) e suíte inicial de testes unitários com `jest` + `jest-expo`;
   - Configuração preliminar do `eas.json` com perfil Android gerando `.apk` direto.
3. **Documentação viva e governança do projeto:**
   - Criação do `AGENTS.md` na raiz para preservar regras e decisões entre sessões;
   - Documentação completa de requisitos (`docs/requisitos.md`), modelo de dados com diagrama ER em Mermaid (`docs/modelo-de-dados.md`), arquitetura em camadas (`docs/arquitetura.md`) e desenho preliminar da sincronização (`docs/sincronizacao.md`);
   - Registro de quatro ADRs (*Architecture Decision Records*) em `docs/decisoes/`;
   - Configuração do quadro Kanban no **GitHub Projects** vinculado ao repositório.

---

## 2. Problemas/Riscos Identificados e Como Foram Resolvidos

- **Risco de retrabalho entre as Fases 3–5 e a Fase 6 (Offline-First):** Se implementássemos Pastas, Imagens e Desenhos acoplados diretamente à rede e só introduzíssemos o SQLite na Fase 6, teríamos que reescrever a camada de dados inteira. **Solução:** Adotamos o padrão *Repository* desde o início (ADR 0002), onde o Android já lerá/gravará no `expo-sqlite` local a partir da Fase 3, deixando a Fase 6 concentrada no motor bidirecional de sincronização (*outbox* e cursores).
- **Distorção geométrica em traços normalizados (`0..1`):** Em fotos retangulares de caderno (ex.: `1500 × 2000` px), normalizar coordenadas para `0..1` cria escalas diferentes em X e Y, deformando o contorno calculado pelo `perfect-freehand`. **Solução:** Definimos que os pontos crus serão salvos em pixels do espaço da imagem base (`width` × `height`), mantendo proporção `1:1` e independência de tela via transformação uniforme no Skia (ADR 0003).
- **Limite de 2048 bytes do `expo-secure-store` e futuro suporte a iOS:** Sessões JWT completas do Supabase podem ultrapassar 2 KB e falhar no Keychain. **Solução:** Planejamos para a Fase 2 o padrão `LargeSecureStore` (chave AES-256 guardada no `expo-secure-store` e payload criptografado no `AsyncStorage`).
- **Equilíbrio entre proteção contra exclusão acidental e limite gratuito de 1 GB no Storage:** Em vez de uma lixeira permanente que reteria imagens pesadas no plano gratuito, optamos por um *snackbar* temporário com botão **"Desfazer"** na UI antes de consolidar a exclusão dos binários no Storage (ADR 0004).
- **Resolução de módulos no `app.config.ts` (`@expo/require-utils`):** Ao testar `npx expo config`, verificamos que o Expo transpila apenas o arquivo `app.config.ts` isoladamente em memória para CommonJS; por isso, um `import` sem extensão para outro `.ts` falhava no carregador CJS do Node. **Solução:** Mantivemos os valores centralizados em um único arquivo `src/config/app-meta.json` (resolvido nativamente por qualquer versão do Node/EAS no `app.config.ts`) e reexportamos o objeto tipado em `src/config/app-meta.ts` para o restante do aplicativo.

---

## 3. O que aprendi / Conceitos aplicados

- **Fonte Única de Verdade (*Single Source of Truth*) em Expo:** Ao trocar o `app.json` estático por um `app.config.ts` dinâmico que importa constantes TypeScript relativas (`./src/config/app-meta`), evitamos divergência entre o nome exibido dentro do app, o título da aba Web e os metadados do instalador Android.
- **ADRs (*Architecture Decision Records*):** Documentar *por que* uma alternativa foi descartada (como coordenadas `0..1` vs. pixels da imagem) economiza horas de discussão futura e demonstra maturidade de projeto em portfólio.
- **Segurança por padrão (*Secure by Default*):** Configurar `.gitignore`, `.env.example` e validação de variáveis *antes* mesmo de integrar o SDK do backend reduz drasticamente o risco de vazar credenciais no histórico do Git.

---

## 4. Próximos Passos (Fase 1)

- Escrever as migrações SQL versionadas em `supabase/migrations/` criando `profiles`, `folders`, `images` e `annotations`;
- Implementar triggers de `updated_at` no servidor, criação automática de perfil no cadastro e proteção recursiva anti-ciclo em `folders`;
- Configurar políticas de RLS otimizadas com `(select auth.uid())`, conceder privilégios explícitos (`GRANT`) somente ao papel `authenticated` (sem `anon`) e configurar o bucket privado `images` no Supabase Storage.
