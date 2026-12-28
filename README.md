# Dote

> *O nome **Dote** é provisório e está centralizado em [`src/config/app-meta.json`](./src/config/app-meta.json) (exposto de forma tipada por [`src/config/app-meta.ts`](./src/config/app-meta.ts)).*

Aplicativo multiplataforma (Android nativo + Web) para estudantes universitários organizarem fotos de cadernos e imagens de estudo em pastas e subpastas, com suporte a marcações e desenhos livres diretamente sobre as imagens — funcionando **100% offline no celular** com sincronização automática em nuvem.

Projeto desenvolvido com foco em boas práticas de **Engenharia de Software**: arquitetura *offline-first*, segurança em nível de linha (PostgreSQL RLS), tipagem estrita em TypeScript, testes automatizados e documentação arquitetural completa (ADRs e diário de bordo por fase).

---

## Funcionalidades do MVP

- **Autenticação individual e ciclo completo de conta:** Cadastro, login, logout e **recuperação/redefinição de senha por e-mail**, com sessão persistida com criptografia via `expo-secure-store` no celular e opção de **exclusão permanente da conta, dados e arquivos** (`RNF06`) via Supabase Edge Function.
- **Organização hierárquica livre:** Criação, renomeação, movimentação (com proteção contra ciclos) e exclusão (com opção de *Desfazer*) de pastas e subpastas em qualquer nível.
- **Importação inteligente de imagens:** Câmera e galeria (múltiplas fotos) no Android ou seletor de arquivos na Web, com redimensionamento (~2000 px), compressão (~0.8) e geração de miniatura (~400 px).
- **Editor de anotações estilo Sketchbook (não destrutivo):** Desenho em tempo real com 5 instrumentos (**caneta**, **lápis grafite**, **pincel artístico**, **marca-texto** e **borracha real localizada** via composição `dstOut`), controles deslizantes + numéricos de **espessura**, **dureza** (desfoque Gaussiano) e **opacidade**, seletor de cores por **matriz 2D (Saturação × Brilho) + escala de matiz**, sistema de **camadas (layers) com opacidade individual**, **textos editáveis** (`Título 1/2/3/Texto`, fontes e cores) e **Post-its/stickers** arrastáveis sobre a foto — mantendo a imagem original 100% intacta.
- **Modo "Traço suave" opcional:** Alternância em tempo real na tela de Configurações usando `perfect-freehand` apenas na camada de exibição, preservando os pontos crus originais.
- **Tema dinâmico (`Claro / Escuro / Sistema`):** Acompanha automaticamente o modo claro ou escuro do celular/navegador por padrão (`userInterfaceStyle: "automatic"`), com opção de fixar `Claro` ou `Escuro` nas Configurações sem alterar as cores das fotos nem do papel de estudo.
- **Tempo relativo em tempo real:** Indicador `"Última alteração há X"` em pastas (calculado recursivamente em toda a subárvore) e imagens, atualizado automaticamente com `date-fns` (`pt-BR`).
- **Offline-first no Android:** Leitura e gravação instantâneas em banco local SQLite (`expo-sqlite`), com fila de pendências (*outbox*) e sincronização bidirecional automática ao recuperar conexão.

---

## Stack Tecnológica

| Camada | Tecnologias |
| :--- | :--- |
| **App Mobile & Web** | [Expo SDK 58](https://docs.expo.dev/), [React Native 0.88](https://reactnative.dev/), [TypeScript 6](https://www.typescriptlang.org/) (`strict: true`), [Expo Router](https://docs.expo.dev/router/introduction/) |
| **Desenho & Gestos** | [`@shopify/react-native-skia`](https://shopify.github.io/react-native-skia/), `react-native-gesture-handler`, `react-native-reanimated`, [`perfect-freehand`](https://github.com/steveruizok/perfect-freehand) |
| **Persistência Local** | `expo-sqlite` (dados e fila *outbox* no Android), `expo-file-system` (cache de imagens), `expo-secure-store` + `AsyncStorage` |
| **Backend (BaaS)** | [Supabase](https://supabase.com/) (Auth, PostgreSQL com RLS estrito, Storage privado com URLs assinadas — região São Paulo) |
| **Utilitários & Testes** | `date-fns` (`pt-BR`), `expo-crypto`, `jest` + `jest-expo` |
| **Hospedagem & Build** | **EAS Build** (geração de APK Android) e **Vercel** (versão Web estática) |

---

## Como Configurar as Variáveis de Ambiente

1. Na raiz do projeto, copie o arquivo de exemplo `.env.example` para um novo arquivo chamado `.env`:

   ```bash
   cp .env.example .env
   ```
   *(No PowerShell do Windows: `Copy-Item .env.example .env`)*

2. No painel do seu projeto no [Supabase](https://supabase.com/dashboard), acesse **Project Settings > API / Data API** e preencha no seu `.env`:
   - `EXPO_PUBLIC_SUPABASE_URL`: URL do projeto (ex.: `https://xxxx.supabase.co`)
   - `EXPO_PUBLIC_SUPABASE_ANON_KEY`: Chave pública `anon` / `publishable` do projeto

> **Segurança:** O arquivo `.env` está no `.gitignore` e **nunca** deve ser enviado ao Git. Utilize exclusivamente a chave pública `anon` no aplicativo — **jamais** coloque a chave `service_role` no `.env` ou no código cliente.

---

## Como Rodar Localmente

### Pré-requisitos
- **Node.js** LTS/atual (testado com Node 22+ / 26) e `npm`
- Aparelho Android físico (com **Expo Go** ou *Development Build*) na mesma rede Wi-Fi ou via cabo USB, **ou** navegador moderno (Chrome, Edge, Safari) para a versão Web

### Passos

```bash
# 1. Instalar dependências
npm install

# 2. Iniciar o servidor de desenvolvimento do Expo
npm start
```

Atalhos úteis durante o desenvolvimento:
- `npm run android` — abre no dispositivo/emulador Android conectado
- `npm run web` — abre a versão Web no navegador
- `npm run build:web` — gera o pacote estático de produção Web em `dist/` (incluindo `canvaskit.wasm`)
- `npm run typecheck` — valida a tipagem estrita do TypeScript (`tsc --noEmit`)
- `npm test` — executa a suíte de testes unitários com Jest

---

## Como Publicar a Versão Web na Vercel

O repositório já inclui o arquivo declarativo [`vercel.json`](./vercel.json) pré-configurado com `buildCommand: "npm run build:web"`, `outputDirectory: "dist"`, MIME type `application/wasm` + cache imutável para o motor gráfico Skia (`canvaskit.wasm`), cabeçalhos de segurança e *rewrite* SPA para rotas dinâmicas (`/folder/[folderId]`, `/image/[imageId]`).

1. Acesse [vercel.com/new](https://vercel.com/new) com sua conta GitHub (plano gratuito *Hobby*) e importe o repositório **`Dinooou/Dote`**.
2. Em **Environment Variables**, adicione as duas variáveis públicas do seu projeto Supabase (para os ambientes *Production* e *Preview*):
   - `EXPO_PUBLIC_SUPABASE_URL`
   - `EXPO_PUBLIC_SUPABASE_ANON_KEY`
   *(Nunca adicione a chave `service_role` na Vercel).*
3. Clique em **Deploy**: a Vercel detectará automaticamente o `vercel.json`, executará `npm run build:web` e publicará o site com HTTPS automático (e URLs de *Preview* automáticas a cada novo Pull Request).
4. No painel do **Supabase**, acesse **Authentication → URL Configuration**:
   - Defina **Site URL** como a URL pública da Vercel (ex.: `https://dote-psi.vercel.app`) em vez do padrão `http://localhost:3000`;
   - Em **Redirect URLs**, adicione `https://dote-psi.vercel.app` e `https://dote-psi.vercel.app/reset-password` para que links de confirmação de e-mail e de recuperação de senha levem o usuário diretamente ao aplicativo publicado.

---

## Como Publicar a Edge Function de Exclusão de Conta (`RNF06`)

Para que o botão **"Excluir minha conta e todos os dados"** apague os arquivos do Storage e o usuário em `auth.users` sem jamais expor a chave `service_role` no aplicativo, publique a função [`supabase/functions/delete-account/index.ts`](./supabase/functions/delete-account/index.ts) no seu projeto Supabase usando **uma** das duas opções abaixo *(as variáveis `SUPABASE_URL`, `SUPABASE_ANON_KEY` e `SUPABASE_SERVICE_ROLE_KEY` já são injetadas automaticamente pelo próprio Supabase)*:

- **Opção A — Direto pelo navegador no Painel do Supabase (sem instalar nada):**
  1. No painel do seu projeto Supabase, abra **Edge Functions** no menu lateral → clique em **Deploy a new function** → **Via Editor**.
  2. Nomeie a função exatamente como **`delete-account`**.
  3. Substitua o código do editor pelo conteúdo integral de [`supabase/functions/delete-account/index.ts`](./supabase/functions/delete-account/index.ts) e clique em **Deploy function**.
- **Opção B — Via terminal com a CLI oficial do Supabase:**
  ```powershell
  npm run supabase:login
  npx supabase functions deploy delete-account --project-ref <SEU_PROJECT_REF>
  ```

---

## Como Gerar o APK Android

A distribuição para Android é feita via instalador `.apk` direto (sem depender da Google Play Store), configurado em [`eas.json`](./eas.json) nos perfis `preview` e `production` com `"buildType": "apk"` e compilado gratuitamente na nuvem pelo **EAS Build** (sem necessidade de instalar o Android Studio na máquina local).

### Passo a passo (PowerShell, dentro da pasta do projeto)

```powershell
# 1. Entrar na sua conta gratuita da Expo (https://expo.dev/signup — apenas na 1ª vez)
npm run eas:login

# 2. Vincular o repositório à sua conta Expo (grava o projectId automaticamente em app.json)
npm run eas:init

# 3. Enviar com segurança as variáveis EXPO_PUBLIC_* do seu .env local para o ambiente preview do EAS
npm run eas:env:preview

# 4. Disparar a compilação do .apk na nuvem (aceite com Y gerar a Android Keystore automática na 1ª vez)
npm run build:apk:preview
```

Ao final do build (~10–15 minutos nos servidores da Expo), o terminal exibirá um **QR Code** e um **link direto de download do `.apk`** para instalar no aparelho Android (permitindo *"Instalar apps desconhecidos"* do navegador no celular).
*(Observação: após o `npm run eas:init` gravar o `projectId` em `app.json`, faça commit desse `app.json` — o ID público do projeto EAS não é secreto).*

---

## Documentação de Engenharia

Toda a documentação técnica vive na pasta [`docs/`](./docs/):

- [Requisitos Funcionais e Não Funcionais](./docs/requisitos.md)
- [Modelo de Dados, RLS e Storage (com diagrama ER)](./docs/modelo-de-dados.md)
- [Arquitetura do Sistema e Organização de Pastas](./docs/arquitetura.md)
- [Protocolo de Sincronização Offline-First](./docs/sincronizacao.md)
- [Decisões Arquiteturais (ADRs)](./docs/decisoes/)
- [Diário de Bordo por Fase](./docs/diario/)

---

## Status do Projeto

| Fase | Descrição | Status |
| :---: | :--- | :---: |
| **Fase 0** | Plano, setup do projeto, documentação inicial e `AGENTS.md` | Concluída |
| **Fase 1** | Banco de dados, RLS, privilégios (`GRANT`) e Storage (migrações SQL) | Concluída |
| **Fase 2** | Autenticação (cadastro, login, logout e sessão segura) | Concluída |
| **Fase 3** | Pastas e subpastas (anti-ciclo) + indicador `"Última alteração"` | Concluída |
| **Fase 4** | Importação de imagens (compressão, miniatura, upload) e grade | Concluída |
| **Fase 5** | Visualizador em tela cheia e editor de desenho (`"Traço suave"`) | Concluída |
| **Fase 6** | Modo offline completo e sincronização bidirecional | Concluída |
| **Fase 7** | Versão Web (CanvasKit WASM) e deploy na Vercel | Concluída |
| **Fase 8** | Geração do APK Android via EAS Build + Tema `Claro / Escuro / Sistema` | Concluída |
| **Fase 9** | Recuperação de senha e exclusão de conta + dados (`Edge Function`) | Concluída |

---

## Licença

Distribuído sob a licença **MIT**. Consulte o arquivo [`LICENSE`](./LICENSE) para mais informações.
