# Especificação de Requisitos — MVP

Este documento consolida os requisitos funcionais, não funcionais e os limites de escopo acordados para o MVP do **Dote**.

---

## 1. Requisitos Funcionais (RF)

| Código | Requisito | Detalhamento e Critérios de Aceitação |
| :---: | :--- | :--- |
| **RF01** | Autenticação por e-mail e senha | Cadastro, login e logout via Supabase Auth. No celular, a sessão é persistida com chave protegida no `expo-secure-store` (padrão `LargeSecureStore`); na Web, via armazenamento local do navegador. |
| **RF02** | Gestão hierárquica de pastas | Criar, renomear, mover e excluir pastas com subpastas em profundidade arbitrária. O sistema deve impedir que uma pasta seja movida para dentro de si mesma ou de qualquer descendente (prevenção de ciclos na UI e no banco). |
| **RF03** | Importação de imagens | No Android: seleção múltipla pela galeria e captura pela câmera. Na Web: seletor de arquivos do navegador. |
| **RF04** | Grade e visualização | Exibir grade de miniaturas dentro de cada pasta e permitir abrir qualquer imagem em tela cheia com gestos de zoom e arraste. |
| **RF05** | Editor estilo Sketchbook sobre imagens | Instrumentos: **caneta**, **lápis grafite**, **pincel artístico**, **marca-texto** e **borracha real** (apaga apenas a região por onde passa na camada ativa via composição `dstOut`, sem afetar a foto original); ajustes por barra deslizante e entrada numérica de **espessura**, **dureza** e **opacidade**; seletor de cores com **matriz 2D + escala de matiz**; **camadas (layers)** com visibilidade e opacidade individual; **textos editáveis** (`Título 1`, `Título 2`, `Título 3`, `Texto`, fontes e cores) e **Post-its/stickers** arrastáveis; desfazer/refazer em todo o documento. Suporte a dedo, caneta stylus (pressão real) e mouse na Web, em tema claro consistente com o app. No toque: **1 dedo desenha em tempo real**, **2 dedos fazem zoom e arraste**. |
| **RF06** | Edição não destrutiva | Os traços ficam armazenados separadamente da imagem original, nunca alteram o arquivo de imagem e permanecem editáveis em sessões futuras. |
| **RF07** | Gestão de imagens e proteção contra exclusão acidental | Renomear, mover entre pastas e excluir imagens. Os botões de exclusão exigem **pressionar e segurar por ~2 segundos** (preenchendo progressivamente o botão em um tom mais escuro) e, após confirmar, exibem ainda o aviso temporário (*snackbar*) com botão **"Desfazer"** antes de consolidar a remoção dos arquivos remotos (ver [ADR 0004](./decisoes/0004-exclusao-logica-desfazer-e-storage.md)). |
| **RF08** | Operação offline no celular | No Android, visualizar conteúdos já sincronizados, criar/organizar pastas, importar novas imagens e desenhar sem conexão com a internet. |
| **RF09** | Sincronização automática | Sincronização bidirecional automática ao abrir o app, ao recuperar conexão e após alterações locais, acompanhada de indicador visual de estado: `Sincronizado`, `Pendente`, `Offline` ou `Erro`. |
| **RF10** | Plataformas do MVP | Aplicativo nativo Android (distribuído por `.apk`) e versão Web responsiva hospedada na Vercel (a versão Web opera conectada). |
| **RF11** | Indicador `"Última alteração"` | Exibir nas **pastas e nos cartões da grade de imagens** `"Última alteração há X"` (abaixo de 1 min: `"agora mesmo"`), recalculado na tela a cada ~30–60 s (omitido dentro da tela de edição da imagem para manter o estúdio visualmente limpo). Toque longo na grade/pasta exibe data e hora exatas. Para imagens: `max(image.updated_at, annotation.updated_at)`. Para pastas: maior data entre a própria pasta e **toda** a sua subárvore (subpastas, imagens e desenhos), calculada a partir do banco local no celular. |
| **RF12** | Configuração `"Traço suave"` | Tela de Configurações com a opção `"Traço suave"` (`perfect-freehand`), **desativada por padrão** (`false`) na primeira instalação e alternável a qualquer momento pelo usuário. |

---

## 2. Requisitos Não Funcionais (RNF)

| Código | Categoria | Especificação |
| :---: | :--- | :--- |
| **RNF01** | Segurança | Row Level Security (RLS) ativo em todas as tabelas; privilégios SQL concedidos explicitamente apenas ao papel `authenticated` (nunca a `anon`); bucket `images` privado com URLs assinadas restritas ao dono; zero chaves secretas no cliente ou repositório. |
| **RNF02** | Offline-First (Mobile) | No celular, a interface lê e grava diretamente no SQLite local (`expo-sqlite`) com resposta imediata; a rede atua exclusivamente em segundo plano. |
| **RNF03** | Desempenho e Armazenamento | Antes do upload, redimensionar a imagem para lado maior de ~2000 px (WebP ou JPEG com qualidade ~0.8) e gerar miniatura de ~400 px, respeitando os limites do plano gratuito do Supabase (1 GB de Storage e 500 MB de banco). |
| **RNF04** | Usabilidade | Interface projetada primeiro para toque e caneta stylus, com alvos de toque amplos (mínimo recomendado de 48×48 dp) e renderização fluida sem travamentos. |
| **RNF05** | Compatibilidade | Android moderno (SDK suportado pelo Expo SDK 58) e navegadores Chrome, Edge e Safari recentes na Web; arquitetura compatível com futura compilação para iOS. |
| **RNF06** | Privacidade | Exclusão completa e irreversível da conta, registros relacionais (`ON DELETE CASCADE`), arquivos privados do Storage e cache SQLite/arquivos locais do aparelho, executada pela Supabase Edge Function `delete-account` mantendo a chave `service_role` restrita exclusivamente ao backend (ver [ADR 0012](./decisoes/0012-recuperacao-de-senha-e-exclusao-de-conta-edge-function.md)). |
| **RNF07** | Manutenibilidade | TypeScript em modo estrito (`strict: true`), código modularizado por funcionalidade, testes unitários nas regras críticas (sincronização, tempo relativo, serialização de traços e anti-ciclo) e documentação contínua no GitHub. |
| **RNF08** | Custo | R$ 0,00 de infraestrutura mensal (planos gratuitos do Supabase, Vercel, GitHub e EAS). |
| **RNF09** | Isolamento de Preferência Visual | A preferência `"Traço suave"` é persistida apenas localmente no dispositivo (`AsyncStorage` / `localStorage`) e jamais regrava ou converte os pontos crus dos desenhos. |

---

## 3. Fora do Escopo do MVP

Os seguintes itens **não** fazem parte do escopo atual (Fases 0 a 9):
- Compartilhamento de pastas/anotações entre usuários ou colaboração em tempo real;
- Busca textual, sistema de tags/etiquetas ou reconhecimento óptico de caracteres (OCR);
- Exportação para PDF ou imagem mesclada ("achatada");
- Compilação/publicação para iOS e operação offline na versão Web;
- Lixeira persistente com retenção de múltiplos dias (no MVP usa-se *snackbar* de **"Desfazer"** imediato para preservar a cota gratuita de 1 GB do Storage; a coluna `deleted_at` já deixa o modelo preparado caso uma lixeira com expiração seja desejada no futuro).
