# ADR 0002: Padrão Repository e SQLite Local desde a Fase 3

- **Data:** 2026-12-09
- **Status:** Aceita

## Contexto

O cronograma de desenvolvimento entrega Pastas (Fase 3), Imagens (Fase 4) e Editor de Desenho (Fase 5) antes da fase dedicada ao Modo Offline e Sincronização (Fase 6). Ao mesmo tempo:
- O celular precisa ser *offline-first* (`expo-sqlite`), calculando `"Última alteração"` recursiva a partir do banco local (RF11) e salvando desenhos com *debounce* no SQLite (Fase 5);
- A versão Web não precisa funcionar offline e opera diretamente conectada ao Supabase.

Se as telas das Fases 3 a 5 chamassem o SDK do Supabase diretamente, seria necessário refatorar toda a camada de dados na Fase 6 e manter desvios condicionais (`if (Platform.OS === 'web')`) espalhados pelos componentes visuais.

## Alternativas Consideradas

1. **Acoplamento direto ao Supabase nas Fases 3–5 e reescrita na Fase 6:** Mais rápido no primeiro dia da Fase 3, porém gera alto retrabalho na Fase 6 e mistura código de UI com detalhes de infraestrutura.
2. **Opção B — Repository online temporário nas Fases 3–5 para ambas as plataformas:** Isola a interface por trás de um contrato `Repository`, mas adia a validação real das queries SQLite (como a CTE recursiva de `"Última alteração"`) para a Fase 6.
3. **Opção A — Padrão Repository com `expo-sqlite` no Android já a partir da Fase 3 e adaptador Supabase na Web:** As telas consomem apenas interfaces de repositório; no Android os dados já são lidos/gravados no SQLite local desde a Fase 3, deixando a Fase 6 focada exclusivamente no motor completo de sincronização bidirecional (*outbox*, cursor incremental, fila de arquivos e indicador de estado).

## Decisão

Adotar a **Opção A**: isolar o acesso a dados por meio do padrão **Repository** desde a Fase 3, utilizando `expo-sqlite` como fonte local no Android desde o início e acesso online direto na Web.

## Motivo

- Elimina retrabalho estrutural entre as Fases 3–5 e a Fase 6;
- Permite testar desde cedo queries relacionais locais críticas (como o cálculo recursivo de `"Última alteração"` em árvores de pastas);
- Mantém os componentes React limpos, testáveis com repositórios em memória (*mocks/fakes*) e independentes de plataforma.
