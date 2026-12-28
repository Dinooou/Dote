# Arquitetura do Sistema

Este documento apresenta a organização arquitetural do **Dote**, explicando como o mesmo código-fonte atende **Android nativo (offline-first)** e **Web (online)** mantendo baixo acoplamento e alta testabilidade.

---

## 1. Visão em Camadas e Fluxo por Plataforma

Para evitar reescrever as telas quando o motor de sincronização completo entrar na Fase 6, adotamos o padrão **Repository (Repositório)** desde a Fase 3 (ver [ADR 0002](./decisoes/0002-arquitetura-offline-first-repository-pattern.md)):

```mermaid
flowchart TD
    subgraph UI["Camada de Apresentacao (React Native + Expo Router)"]
        Routes["src/app/ (Rotas e Layouts)"]
        FeaturesUI["src/features/*/components & hooks"]
        SkiaCanvas["Canvas Skia + Gesture Handler + Reanimated"]
    end

    subgraph Domain["Contrato de Dominio (Interfaces TypeScript)"]
        RepoInterface["Repositories (Folders, Images, Annotations)"]
    end

    subgraph MobileImpl["Implementacao Mobile (Android - Offline-First)"]
        SQLite["expo-sqlite (Tabelas locais + Outbox)"]
        LocalFS["expo-file-system (Cache e arquivos locais)"]
        SyncEngine["Motor de Sincronizacao (Fase 6)"]
    end

    subgraph WebImpl["Implementacao Web (Vercel - Online)"]
        DirectClient["Adapter Online (Leitura/Escrita direta)"]
    end

    subgraph Backend["Backend (Supabase - Regiao Sao Paulo)"]
        SupaAuth["Supabase Auth (JWT)"]
        SupaDB["PostgreSQL (RLS + Triggers)"]
        SupaStorage["Storage Privado (Bucket images)"]
    end

    Routes --> FeaturesUI
    FeaturesUI --> SkiaCanvas
    FeaturesUI --> RepoInterface

    RepoInterface -->|"Android / iOS futuro"| SQLite
    SQLite --> LocalFS
    SQLite <--> SyncEngine
    LocalFS <--> SyncEngine

    RepoInterface -->|"Web"| DirectClient

    SyncEngine <-->|"HTTPS (quando conectado)"| SupaDB
    SyncEngine <-->|"Signed URLs / Upload"| SupaStorage
    DirectClient <--> SupaDB
    DirectClient <--> SupaStorage
    FeaturesUI <--> SupaAuth
```

---

## 2. Organização Modular por Funcionalidade (`src/`)

Seguindo o requisito de manutenibilidade (**RNF07**), o código é dividido por **domínio de negócio** em vez de agrupar centenas de arquivos desconexos em pastas genéricas:

- `src/app/`: Exclusivo para roteamento do **Expo Router**. Os arquivos aqui são finos: apenas leem parâmetros de rota, verificam sessão no `_layout.tsx` e compõem telas exportadas por `src/features/`.
- `src/config/`:
  - `app-meta.json` + `app-meta.ts`: **Fonte única de verdade** para o nome provisório (`Dote`), slug, scheme e pacote Android/iOS. Os valores ficam em `app-meta.json` (compatível com o carregador CJS do `app.config.ts` em tempo de build) e são reexportados com tipagem estrita por `app-meta.ts` para a interface.
  - `env.ts`: Validação tipada de `EXPO_PUBLIC_SUPABASE_URL` e `EXPO_PUBLIC_SUPABASE_ANON_KEY`.
- `src/core/`: Infraestrutura transversal compartilhada por todas as funcionalidades:
  - `db/`: Conexão e migrações locais do `expo-sqlite` (mobile).
  - `supabase/`: Inicialização única do `@supabase/supabase-js` e tipos gerados do banco.
- `src/features/`: Cada subpasta encapsula uma capacidade completa do produto:
  - `auth/`: Fluxos de cadastro, login, logout, recuperação/redefinição de senha (`/forgot-password` e `/reset-password`), exclusão completa de conta via invocação da Edge Function `delete-account` + limpeza local (`local-account-cleanup`) e adaptador de armazenamento seguro de sessão (`LargeSecureStore` no mobile usando `expo-secure-store` + `AsyncStorage` criptografado; `localStorage` na Web).
  - `folders/`: CRUD de pastas, algoritmo de validação anti-ciclo e cálculo recursivo da `"Última alteração"` da subárvore.
  - `images/`: Captura/seleção de imagens, pipeline de redimensionamento (~2000 px) e miniatura (~400 px) via `expo-image-manipulator`, grade e ações de gerenciamento.
  - `annotations/`: Renderização com `@shopify/react-native-skia`, distinção de gestos (1 dedo/caneta/mouse para desenhar vs. 2 dedos para zoom/arraste), serialização JSON v1 dos pontos crus, filtro opcional `perfect-freehand`, pilha de desfazer/refazer e salvamento com *debounce*.
  - `sync/`: Fila `outbox`, cursor incremental de `updated_at`, upload/download de imagens em segundo plano e máquina de estados do indicador visual (`Sincronizado | Pendente | Offline | Erro`).
  - `settings/`: Popover rápido e tela completa de Configurações com seletor de tema (`Claro / Escuro / Sistema`), chave `"Traço suave"` salva localmente (`AsyncStorage`, padrão `false`), alteração de senha e exclusão permanente de conta e dados (`RNF06`).
- `src/shared/`: Componentes visuais genéricos (`ui/`) com alvos de toque amplos e funções puras reutilizáveis (`utils/`, como formatação `date-fns` em `pt-BR`).

---

## 3. Pipeline de Renderização dos Desenhos (RF05, RF06, RF12)

1. **Entrada:** Eventos de ponteiro/gesto capturam `(x_tela, y_tela, pressure)` e convertem pela matriz inversa de câmera (zoom/pan atual + escala da imagem) para `(x_imagem, y_imagem, pressure)` em pixels da imagem base.
2. **Persistência não destrutiva:** Apenas os pontos crus são gravados em `annotations.strokes` (com *debounce* no SQLite local no celular, marcando o item na fila `outbox`). A imagem original permanece intacta.
3. **Exibição condicional:**
   - **Traço suave DESLIGADO (padrão):** Os pontos crus são conectados em um `SkPath` com traçado contínuo e extremidades arredondadas (`StrokeCap.Round`, `StrokeJoin.Round`).
   - **Traço suave LIGADO:** Os mesmos pontos crus passam em memória por `getStroke(points, options)` da biblioteca `perfect-freehand`, gerando o polígono de contorno desenhado como `SkPath` preenchido no Skia. Alternar a preferência muda instantaneamente a visualização de todos os desenhos (novos e antigos) sem alterar um único byte no banco.

---

## 4. Adaptações Específicas da Versão Web

- **Skia Web (WASM):** Navegadores não executam o binário C++ nativo do Skia; na Web, carrega-se o **CanvasKit** (`.wasm`) de forma assíncrona via `LoadSkiaWeb` antes de montar o canvas de desenho.
- **Armazenamento:** Como a versão Web opera sempre conectada (fora de escopo para modo offline), ela consome o repositório online conectado ao Supabase com RLS e URLs assinadas do Storage, dispensando `expo-sqlite` e `expo-file-system` no navegador.
- **Resolução por extensão de plataforma (`.native.ts` vs `.web.ts`):** Para impedir que o bundle Web importe `expo-sqlite` (o que exigiria carregar `wa-sqlite.wasm` e cabeçalhos restritivos de `SharedArrayBuffer` COOP/COEP desnecessários na Web), cada repositório expõe `repository.native.ts` (Android/iOS -> SQLite local) e `repository.web.ts` (Web -> cliente Supabase), além de `repository.ts` para checagem estática do TypeScript.
