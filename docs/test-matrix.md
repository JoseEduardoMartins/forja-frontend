# Matriz de testes

Fonte: [`01-prompt-original.md`](01-prompt-original.md), [`02-prompt-continuacao.md`](02-prompt-continuacao.md)
(vence em conflito), [`03-prompt-testes.md`](03-prompt-testes.md) e [`decisoes.md`](decisoes.md).

Esta é a cópia principal; a do `forja-backend` é uma cópia. Uma regra só está **coberta** quando há um
teste que falha se ela for quebrada.

**Situação:** `coberto` · `falta teste` (o código existe, o teste não) · `aguarda implementação`
(o teste nasce com a funcionalidade, na fase indicada) · `regra ambígua` (precisa de decisão antes
do teste).

**Fases** (continuação, seção 7): 1 Base · 2 Banco · 3 Offline e sincronização · 4 Domínio ·
5 Entrada · 6 Treino · 7 Execução · 8 Evolução · 9 Finalização.

**Repositório no caminho:** `fe/` = `forja-frontend`, `be/` = `forja-backend`.

## Resumo

| Situação              |  Regras |
| --------------------- | ------: |
| coberto               |      88 |
| falta teste           |       0 |
| aguarda implementação |     150 |
| regra ambígua         |       0 |
| **total**             | **238** |

### Parte do banco já coberta

Estas regras têm teste em mais de um lugar. A parte do banco já tem teste que falha se ela for
quebrada; a regra passa a `coberto` quando a parte do app ou da RPC também tiver.

| Regra                          | Já coberto no banco (`be/supabase/tests/`)                                                                      | Falta                                                       |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| CTL-01, 02, 05, 06, 09, 10, 12 | `010_controls`: tabela única de casos no treino e na cópia da sessão                                            | Zod do domínio (Fase 4)                                     |
| CTL-08                         | `010_controls` (Postgres) e `fe/tests/contract/controls.contract.test.ts` (SQLite), com a mesma tabela de casos | Zod (Fase 4)                                                |
| CTL-11                         | `010_controls`: série recusa valor de controle desligado                                                        | validação no domínio (Fase 4)                               |
| USR-03                         | `020_health`: sem consentimento versionado, não grava                                                           | tela da triagem (Fase 5)                                    |
| USR-11                         | `020_health`: limites de dias, duração, nível, objetivo e estilo                                                | Zod do domínio (Fase 4)                                     |
| AMB-06                         | `030_environments`: improvisado exige confirmação; repositório do app recusa antes de gravar                    | disponibilidade no domínio (Fase 4)                         |
| AMB-09                         | `030_environments`: treino e sessão continuam                                                                   | tela do treino (Fase 6)                                     |
| EXE-03                         | `050_history`: editar ou excluir treino não muda sessões                                                        | repositório (Fase 7)                                        |
| EXE-16                         | `070_integrity`: banco aceita duas sessões em andamento                                                         | tela Hoje (Fase 7)                                          |
| SIN-05, 06                     | `041_sync_pull`: ordem, cursor e desempate pela chave                                                           | retomada no app (Fase 3)                                    |
| SEG-09                         | CI do zero (Postgres) e `local-migrations.test.ts` (SQLite do zero e ao reabrir)                                | dados da versão anterior (após a primeira versão publicada) |

---

## 1. Regras da seção 4 do prompt de testes

### 1.1 Controles (`CTL`)

| Código | Regra                                                                                       | Tipo            | Arquivo                                                                                  |  P  | Fase | Situação              |
| ------ | ------------------------------------------------------------------------------------------- | --------------- | ---------------------------------------------------------------------------------------- | :-: | :--: | --------------------- |
| CTL-01 | Repetições ou tempo deve estar ligado (só carga ou nenhum: recusado; 6 combinações aceitas) | Tabela, Banco   | `fe/src/domain/tracking/controls.test.ts`, `be/supabase/tests/010_controls.test.sql`     | P0  | 2, 4 | aguarda implementação |
| CTL-02 | Controle desligado é gravado como `NULL`, nunca `0`                                         | Unitário, Banco | `fe/src/domain/tracking/controls.test.ts`, `be/supabase/tests/010_controls.test.sql`     | P0  | 2, 4 | aguarda implementação |
| CTL-03 | Repetições + tempo: tempo por repetição (3 × 4 × 20 s = 240 s)                              | Unitário        | `fe/src/domain/tracking/execution-time.test.ts`                                          | P0  |  4   | coberto               |
| CTL-04 | Só tempo: tempo por série (3 × 40 s = 120 s)                                                | Unitário        | `fe/src/domain/tracking/execution-time.test.ts`                                          | P0  |  4   | coberto               |
| CTL-05 | Mínimo não supera máximo (8–12 e 10–10 aceitos; 12–8 recusado)                              | Tabela, Banco   | `fe/src/domain/tracking/controls.test.ts`, `be/supabase/tests/010_controls.test.sql`     | P0  | 2, 4 | aguarda implementação |
| CTL-06 | Séries de 1 a 10 (0 e 11 recusados)                                                         | Tabela, Banco   | `fe/src/domain/tracking/controls.test.ts`, `be/supabase/tests/010_controls.test.sql`     | P1  | 2, 4 | aguarda implementação |
| CTL-07 | Mudar controles no treino não altera o catálogo                                             | Integração      | `fe/tests/integration/workout-exercises.test.ts`                                         | P0  |  6   | aguarda implementação |
| CTL-08 | Zod, SQLite e Postgres aceitam e recusam os mesmos casos                                    | Contrato        | `fe/tests/contract/controls.contract.test.ts`, `be/supabase/tests/010_controls.test.sql` | P0  |  2   | aguarda implementação |

### 1.2 Usuário e saúde (`USR`)

| Código | Regra                                                                      | Tipo                      | Arquivo                                                                                  |  P  | Fase | Situação              |
| ------ | -------------------------------------------------------------------------- | ------------------------- | ---------------------------------------------------------------------------------------- | :-: | :--: | --------------------- |
| USR-01 | Idade mínima de 18 anos (véspera do aniversário: recusado; no dia: aceito) | Tabela                    | `fe/src/domain/profile/age.test.ts`                                                      | P0  |  4   | coberto               |
| USR-02 | "Sim" na triagem bloqueia a geração até a confirmação profissional         | Unitário, Componente, E2E | `fe/src/domain/profile/screening.test.ts`, `fe/.maestro/05-triagem-bloqueia.yaml`        | P0  | 4, 5 | aguarda implementação |
| USR-03 | Dados de saúde só são gravados com consentimento versionado                | Banco, Integração         | `be/supabase/tests/020_health.test.sql`, `fe/tests/integration/health-screening.test.ts` | P0  | 2, 5 | aguarda implementação |
| USR-04 | Peso atual é a medida mais recente, mesmo com inserção fora de ordem       | Integração                | `fe/tests/integration/body-measurements.test.ts`                                         | P1  |  3   | coberto               |
| USR-05 | Excluir conta remove todos os dados do usuário e preserva os de outro      | Banco                     | `be/supabase/tests/060_delete_account.test.sql`                                          | P0  |  2   | coberto               |

### 1.3 Ambientes (`AMB`)

| Código | Regra                                                                                                       | Tipo                   | Arquivo                                                                                                                                                                   |  P  | Fase | Situação              |
| ------ | ----------------------------------------------------------------------------------------------------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-: | :--: | --------------------- |
| AMB-01 | Mesmo `option_group`: todos os itens são necessários (halteres sem banco: supino com halteres indisponível) | Unitário               | `fe/src/domain/environment/availability.test.ts`                                                                                                                          | P0  |  4   | aguarda implementação |
| AMB-02 | Grupos diferentes são alternativas (fita **ou** barra baixa libera a remada invertida)                      | Unitário               | `fe/src/domain/environment/availability.test.ts`                                                                                                                          | P0  |  4   | aguarda implementação |
| AMB-03 | Sem requisitos, só corpo e chão: disponível em ambiente vazio                                               | Unitário               | `fe/src/domain/environment/availability.test.ts`                                                                                                                          | P0  |  4   | aguarda implementação |
| AMB-04 | Quantidade mínima respeitada (precisa de 2 halteres; com 1, indisponível)                                   | Tabela                 | `fe/src/domain/environment/availability.test.ts`                                                                                                                          | P1  |  4   | aguarda implementação |
| AMB-05 | Falta de colchonete não elimina exercício; reduz a prioridade                                               | Unitário               | `fe/src/domain/generator/scoring.test.ts`                                                                                                                                 | P1  |  4   | aguarda implementação |
| AMB-06 | Objeto improvisado só conta marcado **e** confirmado como seguro                                            | Tabela, Banco          | `fe/src/domain/environment/availability.test.ts`, `be/supabase/tests/030_environments.test.sql`, `fe/tests/integration/environments.test.ts`                              | P0  | 2, 4 | aguarda implementação |
| AMB-07 | Espaço e impacto filtram (`allows_impact = false`: nenhum alto impacto)                                     | Propriedade            | `fe/src/domain/environment/availability.test.ts`                                                                                                                          | P0  |  4   | aguarda implementação |
| AMB-08 | Apenas um ambiente padrão; definir B desmarca A na mesma transação (aparelho e RPC)                         | Banco, Integração      | `be/supabase/tests/030_environments.test.sql`, `be/supabase/tests/040_sync_push.test.sql`, `fe/tests/integration/environments.test.ts`, `fe/tests/sync/conflicts.test.ts` | P1  | 2, 3 | coberto               |
| AMB-09 | Excluir ambiente preserva treino e histórico; treino pede novo ambiente                                     | Banco, Integração      | `be/supabase/tests/030_environments.test.sql`, `fe/tests/integration/environments.test.ts`                                                                                | P0  | 2, 6 | aguarda implementação |
| AMB-10 | Mudar equipamentos marca exercícios indisponíveis e pede confirmação; nada muda sozinho                     | Integração, Componente | `fe/tests/integration/environment-impact.test.ts`                                                                                                                         | P0  |  6   | aguarda implementação |

### 1.4 Gerador (`GER`)

| Código | Regra                                                                              | Tipo        | Arquivo                                              |  P  | Fase | Situação              |
| ------ | ---------------------------------------------------------------------------------- | ----------- | ---------------------------------------------------- | :-: | :--: | --------------------- |
| GER-01 | Mesma entrada, catálogo, semente e versão: plano idêntico                          | Regressão   | `fe/src/domain/generator/regression.test.ts`         | P0  |  4   | aguarda implementação |
| GER-02 | Filtros obrigatórios nunca violados (100 sementes no PR, 500 por modelo à noite)   | Propriedade | `fe/src/domain/generator/generator.property.test.ts` | P0  |  4   | aguarda implementação |
| GER-03 | Sem exercício repetido no mesmo dia, também com catálogo pequeno                   | Propriedade | `fe/src/domain/generator/generator.property.test.ts` | P0  |  4   | aguarda implementação |
| GER-04 | Quantidade de dias escolhida (1 a 6) é respeitada                                  | Tabela      | `fe/src/domain/generator/split.test.ts`              | P0  |  4   | aguarda implementação |
| GER-05 | Divisão segue dias e nível (tabela 6.1 inteira; 3 dias iniciante: corpo inteiro)   | Tabela      | `fe/src/domain/generator/split.test.ts`              | P1  |  4   | aguarda implementação |
| GER-06 | Divisão inviável (menos de 4 exercícios por dia) vira corpo inteiro                | Unitário    | `fe/src/domain/generator/split.test.ts`              | P1  |  4   | aguarda implementação |
| GER-07 | Iniciante não recebe menos de 8 repetições, também em força                        | Tabela      | `fe/src/domain/generator/prescription.test.ts`       | P0  |  4   | aguarda implementação |
| GER-08 | Regras de idade a partir de 60 anos completos (59: não; 60: 8+ repetições e +30 s) | Tabela      | `fe/src/domain/generator/prescription.test.ts`       | P0  |  4   | aguarda implementação |
| GER-09 | IMC ≥ 30 multiplica alto impacto por 0,3 (1,70 m: 86,6 kg não; 86,7 kg sim)        | Tabela      | `fe/src/domain/generator/scoring.test.ts`            | P1  |  4   | aguarda implementação |
| GER-10 | Pesos do sorteio se multiplicam (favorito × prioritário = 3)                       | Tabela      | `fe/src/domain/generator/scoring.test.ts`            | P1  |  4   | aguarda implementação |
| GER-11 | Tempo estimado pelo ponto médio (3 × 8–12, 90 s: 360 s; com aquecimento 660 s)     | Unitário    | `fe/src/domain/generator/estimate.test.ts`           | P1  |  4   | coberto               |
| GER-12 | Unilateral dobra a execução (480 s; com aquecimento 780 s)                         | Unitário    | `fe/src/domain/generator/estimate.test.ts`           | P1  |  4   | coberto               |
| GER-13 | Plano cabe no tempo com tolerância de 10% (60 min: até 66 min)                     | Propriedade | `fe/src/domain/generator/generator.property.test.ts` | P0  |  4   | aguarda implementação |
| GER-14 | Ajuste ao tempo remove isoladores antes de reduzir séries                          | Unitário    | `fe/src/domain/generator/fit-time.test.ts`           | P1  |  4   | aguarda implementação |
| GER-15 | Exercício travado é mantido se ainda respeitar os filtros                          | Unitário    | `fe/src/domain/generator/regenerate.test.ts`         | P1  |  4   | aguarda implementação |
| GER-16 | Falta de opção gera aviso; nunca erro, repetição no dia ou filtro relaxado         | Propriedade | `fe/src/domain/generator/generator.property.test.ts` | P0  |  4   | aguarda implementação |

### 1.5 Cobertura muscular (`COB`)

| Código | Regra                                                                             | Tipo        | Arquivo                                    |  P  | Fase | Situação              |
| ------ | --------------------------------------------------------------------------------- | ----------- | ------------------------------------------ | :-: | :--: | --------------------- |
| COB-01 | Principal vale 1 por série; secundário 0,5 (3 séries: peito 3, tríceps 1,5)       | Unitário    | `fe/src/domain/generator/coverage.test.ts` | P0  |  4   | aguarda implementação |
| COB-02 | Busca ao menos 4 pontos semanais por grupo, se houver opção e tempo; senão, avisa | Propriedade | `fe/src/domain/generator/coverage.test.ts` | P1  |  4   | aguarda implementação |
| COB-03 | Cobertura limitada é informada (só colchonete: costas e bíceps não são `good`)    | Unitário    | `fe/src/domain/generator/coverage.test.ts` | P0  |  4   | aguarda implementação |
| COB-04 | Os 11 grupos sempre aparecem, mesmo com `none`                                    | Propriedade | `fe/src/domain/generator/coverage.test.ts` | P1  |  4   | aguarda implementação |

### 1.6 Progressão (`PRO`)

Base: supino, 3 × 8–12, 40 kg, passo 2,5 kg, uma sessão concluída, esforço "Ideal".
Arquivo de todos, salvo indicação: `fe/src/domain/progression/progression.test.ts`.

| Código | Situação                                   | Esperado                                                            | Tipo                  |  P  | Fase | Situação              |
| ------ | ------------------------------------------ | ------------------------------------------------------------------- | --------------------- | :-: | :--: | --------------------- |
| PRO-01 | 12, 12, 12                                 | Aumentar para 42,5 kg; meta volta a 8                               | Unitário              | P0  |  4   | aguarda implementação |
| PRO-02 | 12, 12, 11                                 | Manter                                                              | Unitário              | P0  |  4   | aguarda implementação |
| PRO-03 | 12, 12, 12, "Pesado"                       | Manter                                                              | Unitário              | P0  |  4   | aguarda implementação |
| PRO-04 | 8, 8, 8, "Leve", 1 sessão                  | Manter                                                              | Unitário              | P1  |  4   | aguarda implementação |
| PRO-05 | 8, 8, 8, "Leve", 2 sessões seguidas        | Aumentar para 42,5 kg                                               | Unitário              | P1  |  4   | aguarda implementação |
| PRO-06 | 7, 7, 8, "Pesado"                          | Reduzir para 37,5 kg                                                | Unitário              | P0  |  4   | aguarda implementação |
| PRO-07 | 7, 7, 8, "Ideal", 1 sessão                 | Manter                                                              | Unitário              | P1  |  4   | aguarda implementação |
| PRO-08 | 7, 7, 8, "Ideal", 2 sessões seguidas       | Reduzir para 37,5 kg                                                | Unitário              | P0  |  4   | aguarda implementação |
| PRO-09 | 12, 12, 12 com dor                         | `swap`; nunca aumentar                                              | Unitário, Propriedade | P0  |  4   | aguarda implementação |
| PRO-10 | 1 de 3 séries concluída                    | Manter por dados insuficientes                                      | Unitário              | P0  |  4   | aguarda implementação |
| PRO-11 | 2 de 4 séries concluídas                   | Não tratar como insuficiente                                        | Unitário              | P1  |  4   | aguarda implementação |
| PRO-12 | 2 de 3 concluídas: 12, 12                  | Não aumentar                                                        | Unitário              | P0  |  4   | aguarda implementação |
| PRO-13 | Só repetições, 10–15, todas em 15          | Nova faixa 12–17                                                    | Unitário              | P1  |  4   | aguarda implementação |
| PRO-14 | Só repetições, 15–20, todas em 20          | Variação mais difícil                                               | Unitário              | P1  |  4   | aguarda implementação |
| PRO-15 | Só tempo, 30–45 s, todas em 45 s           | Nova faixa 35–50 s                                                  | Unitário              | P1  |  4   | aguarda implementação |
| PRO-16 | Prancha 4 repetições × 20 s, tudo completo | 4 × 25 s                                                            | Unitário              | P0  |  4   | aguarda implementação |
| PRO-17 | Prancha 4 repetições × 30 s, tudo completo | 5 × 30 s                                                            | Unitário              | P1  |  4   | aguarda implementação |
| PRO-18 | Cardio de 15 min completo                  | 16 min 30 s, limitado à duração da sessão                           | Unitário              | P2  |  4   | aguarda implementação |
| PRO-19 | 25 kg, passo 2,5, 12, 12, 12               | Aumentar (exatamente 10% é permitido)                               | Unitário              | P1  |  4   | aguarda implementação |
| PRO-20 | 10 kg, passo 2,5, 12, 12, 12               | Manter (passo passa de 10%)                                         | Unitário              | P0  |  4   | aguarda implementação |
| PRO-21 | 10 kg, passo 2,5, 14, 14, 14               | Aumentar para 12,5 kg                                               | Unitário              | P0  |  4   | aguarda implementação |
| PRO-22 | Assistência 30 kg, passo 2,5, 12, 12, 12   | Reduzir assistência para 27,5 kg                                    | Unitário              | P0  |  4   | aguarda implementação |
| PRO-23 | Pesos 10, 12, 16, 20; atual 12; 14, 14, 14 | Próximo: 16 kg                                                      | Unitário              | P1  |  4   | aguarda implementação |
| PRO-24 | Na carga máxima; 12, 12, 12                | Aumentar repetições, sem passar do máximo                           | Unitário              | P0  |  4   | aguarda implementação |
| PRO-25 | Séries de aquecimento                      | Não influenciam                                                     | Unitário              | P1  |  4   | aguarda implementação |
| PRO-26 | Sessões com controles ou cargas diferentes | Não contam como seguidas                                            | Unitário              | P1  |  4   | aguarda implementação |
| PRO-27 | Máquina usada em ambientes diferentes      | Cargas não são comparadas                                           | Unitário              | P1  |  4   | aguarda implementação |
| PRO-28 | Variação seguinte indisponível             | Outra compatível da família ou execução mais lenta                  | Unitário              | P1  |  4   | aguarda implementação |
| PRO-29 | Sugestão pendente ou ignorada              | Treino não muda (`fe/tests/integration/suggestions.test.ts`)        | Integração            | P0  |  8   | aguarda implementação |
| PRO-30 | Sugestão aceita duas vezes                 | Aplicada uma única vez (`fe/tests/integration/suggestions.test.ts`) | Integração            | P0  |  8   | aguarda implementação |

### 1.7 Execução e histórico (`EXE`)

| Código | Regra                                                                                                 | Tipo                   | Arquivo                                                                                  |  P  | Fase | Situação              |
| ------ | ----------------------------------------------------------------------------------------------------- | ---------------------- | ---------------------------------------------------------------------------------------- | :-: | :--: | --------------------- |
| EXE-01 | Só aparecem os campos dos controles ligados (supino: carga e repetições; prancha: repetições e tempo) | Componente             | `fe/src/features/session/SetEditor.test.tsx`                                             | P0  |  7   | aguarda implementação |
| EXE-02 | Cada série é gravada ao concluir e sobrevive ao fechamento do app                                     | Integração, E2E        | `fe/tests/integration/session.test.ts`, `fe/.maestro/03-offline.yaml`                    | P0  |  7   | aguarda implementação |
| EXE-03 | Editar ou excluir o treino não altera sessões anteriores                                              | Integração, Banco      | `fe/tests/integration/session-history.test.ts`, `be/supabase/tests/050_history.test.sql` | P0  | 2, 7 | aguarda implementação |
| EXE-04 | Cronômetro correto após segundo plano, pausa e retomada (horário de término)                          | Unitário               | `fe/src/domain/tracking/timer.test.ts`                                                   | P0  |  7   | aguarda implementação |
| EXE-05 | Só uma sessão em andamento por aparelho                                                               | Integração             | `fe/tests/integration/session.test.ts`                                                   | P1  |  7   | aguarda implementação |
| EXE-06 | Trocar o ambiente do dia não altera o plano                                                           | Unitário, E2E          | `fe/src/domain/generator/adapt.test.ts`, `fe/.maestro/04-outro-lugar.yaml`               | P0  | 4, 7 | aguarda implementação |
| EXE-07 | Substituição: mesma família → padrão e músculo → músculo                                              | Unitário               | `fe/src/domain/generator/adapt.test.ts`                                                  | P1  |  4   | aguarda implementação |
| EXE-08 | Alterações da sessão só vão ao plano com confirmação                                                  | Integração, Componente | `fe/tests/integration/session.test.ts`                                                   | P0  |  7   | aguarda implementação |
| EXE-09 | Exercício próprio ou desativado continua visível no histórico                                         | Integração             | `fe/tests/integration/session-history.test.ts`                                           | P1  |  8   | aguarda implementação |

### 1.8 Offline e sincronização (`SIN`)

| Código | Regra                                                                   | Tipo                       | Arquivo                                                                                                                                                                                                           |  P  | Fase | Situação |
| ------ | ----------------------------------------------------------------------- | -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-: | :--: | -------- |
| SIN-01 | Dado e item da fila gravados juntos ou nenhum                           | Integração                 | `fe/tests/integration/outbox.test.ts`, `fe/tests/integration/profile.test.ts`                                                                                                                                     | P0  |  3   | coberto  |
| SIN-02 | Reenviar a mesma alteração não duplica                                  | Banco, Sincronização       | `be/supabase/tests/040_sync_push.test.sql`, `fe/tests/sync/push.test.ts`, `fe/tests/integration/sync-engine.test.ts` (uma sincronização por vez)                                                                  | P0  | 2, 3 | coberto  |
| SIN-03 | Resposta perdida após gravação no servidor: sem perda nem duplicação    | Sincronização              | `fe/tests/sync/push.test.ts`                                                                                                                                                                                      | P0  |  3   | coberto  |
| SIN-04 | Item inválido fica `blocked`; independentes seguem; dependentes esperam | Sincronização              | `be/supabase/tests/040_sync_push.test.sql`, `fe/tests/sync/push.test.ts`, `fe/tests/integration/sync-engine.test.ts`                                                                                              | P0  |  3   | coberto  |
| SIN-05 | Interrupção entre páginas retoma sem perder linhas                      | Sincronização              | `be/supabase/tests/041_sync_pull.test.sql`, `fe/tests/sync/pull.test.ts`, `fe/tests/integration/sync-engine.test.ts`                                                                                              | P0  |  3   | coberto  |
| SIN-06 | Linhas com o mesmo `updated_at` não são puladas                         | Banco, Sincronização       | `be/supabase/tests/041_sync_pull.test.sql`, `fe/tests/sync/pull.test.ts`                                                                                                                                          | P1  | 2, 3 | coberto  |
| SIN-07 | Recebimento não sobrescreve alteração local pendente                    | Sincronização              | `fe/tests/sync/pull.test.ts`, `fe/tests/integration/sync-engine.test.ts`                                                                                                                                          | P0  |  3   | coberto  |
| SIN-08 | Exclusão vence edição em outro aparelho                                 | Banco, Sincronização       | `be/supabase/tests/070_integrity.test.sql`, `be/supabase/tests/040_sync_push.test.sql`, `be/supabase/tests/041_sync_pull.test.sql`, `fe/tests/sync/conflicts.test.ts`, `fe/tests/integration/sync-engine.test.ts` | P0  | 2, 3 | coberto  |
| SIN-09 | Sessão finalizada não volta para em andamento                           | Banco, Sincronização       | `be/supabase/tests/070_integrity.test.sql`, `be/supabase/tests/040_sync_push.test.sql`, `fe/tests/sync/conflicts.test.ts`                                                                                         | P0  | 2, 3 | coberto  |
| SIN-10 | Séries de dois aparelhos são mantidas                                   | Sincronização              | `be/supabase/tests/070_integrity.test.sql`, `be/supabase/tests/040_sync_push.test.sql`, `fe/tests/sync/conflicts.test.ts`                                                                                         | P0  |  3   | coberto  |
| SIN-11 | Dois planos ativos: o último recebido fica ativo, o outro é arquivado   | Banco, Sincronização       | `be/supabase/tests/070_integrity.test.sql`, `be/supabase/tests/040_sync_push.test.sql`, `fe/tests/sync/conflicts.test.ts`                                                                                         | P0  | 2, 3 | coberto  |
| SIN-12 | Token vencido offline mantém acesso e pendências                        | Integração                 | `fe/tests/integration/auth-session.test.ts`                                                                                                                                                                       | P0  |  3   | coberto  |
| SIN-13 | Trocar de conta não mistura dados (um SQLite por usuário)               | Integração                 | `fe/src/data/local/database-name.test.ts`, `fe/tests/integration/account-switch.test.ts`, `fe/tests/integration/local-data-provider.test.tsx`                                                                     | P0  |  3   | coberto  |
| SIN-14 | Dois aparelhos convergem para o mesmo estado                            | Sincronização, Propriedade | `fe/tests/sync/convergence.test.ts`                                                                                                                                                                               | P0  |  3   | coberto  |

### 1.9 Banco e segurança (`SEG`)

| Código | Regra                                                                            | Tipo      | Arquivo                                                                                                                                                                                   |  P  | Fase | Situação              |
| ------ | -------------------------------------------------------------------------------- | --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-: | :--: | --------------------- |
| SEG-01 | B não lê, cria, altera nem exclui dados de A, em cada tabela                     | Segurança | `be/supabase/tests/100_rls_isolation.test.sql`                                                                                                                                            | P0  |  2   | coberto               |
| SEG-02 | `sync_push` ignora `user_id` recebido e recusa tabela ou coluna fora da lista    | Segurança | `be/supabase/tests/040_sync_push.test.sql`, `fe/tests/integration/outbox.test.ts` (o app não envia dono nem `updated_at`)                                                                 | P0  |  2   | coberto               |
| SEG-03 | Filho não aponta para dado de outro usuário (FK composta e gatilho de exercício) | Banco     | `be/supabase/tests/101_ownership.test.sql`; no aparelho, `fe/tests/integration/local-migrations.test.ts` (chaves estrangeiras ligadas)                                                    | P0  |  2   | coberto               |
| SEG-04 | Anônimo não acessa dados pessoais                                                | Segurança | `be/supabase/tests/100_rls_isolation.test.sql`                                                                                                                                            | P0  |  2   | coberto               |
| SEG-05 | Catálogo global só leitura; exercício próprio só do dono                         | Segurança | `be/supabase/tests/102_catalog_access.test.sql`                                                                                                                                           | P0  |  2   | coberto               |
| SEG-06 | Toda tabela exposta tem RLS, inclusive as futuras                                | Segurança | `be/supabase/tests/103_rls_enabled.test.sql`                                                                                                                                              | P0  |  2   | coberto               |
| SEG-07 | Chave de serviço não aparece no app nem no repositório                           | Segurança | `fe/tests/contract/secrets.test.ts`, `be/tests/secrets.test.mjs`                                                                                                                          | P0  |  1   | coberto               |
| SEG-08 | Logs não contêm dados pessoais, de saúde ou tokens                               | Unitário  | `fe/src/data/logger.test.ts`                                                                                                                                                              | P1  |  9   | aguarda implementação |
| SEG-09 | Migrações funcionam do zero e a partir da versão anterior com dados              | Banco     | CI `supabase db start` (do zero); `fe/tests/integration/local-migrations.test.ts` (SQLite do zero e ao reabrir); teste com dados da versão anterior a partir da primeira versão publicada | P0  |  2   | aguarda implementação |

---

## 2. Regras encontradas nos documentos e no código (não listadas na seção 4)

### 2.1 Base já implementada (fase 1)

| Código | Regra                                                                                          | Tipo       | Arquivo                                             |  P  | Fase | Situação |
| ------ | ---------------------------------------------------------------------------------------------- | ---------- | --------------------------------------------------- | :-: | :--: | -------- |
| UI-01  | Pares de texto e fundo com contraste ≥ 4,5:1 nos dois temas                                    | Unitário   | `fe/src/ui/theme/tokens.test.ts`                    | P1  |  1   | coberto  |
| UI-02  | Tokens de cor e `tailwind.config.js` em sincronia                                              | Unitário   | `fe/src/ui/theme/tokens.test.ts`                    | P2  |  1   | coberto  |
| UI-03  | Botão com papel, rótulo e estados desabilitado e ocupado para leitor de tela                   | Componente | `fe/src/ui/components/Button.test.tsx`              | P1  |  1   | coberto  |
| UI-04  | Área de toque de pelo menos 48 dp nos botões                                                   | Componente | `fe/tests/integration/touch-area.test.tsx`          | P1  |  1   | coberto  |
| UI-05  | Estados de carregamento, vazio e erro com papel acessível e "Tentar de novo"                   | Componente | `fe/src/ui/components/StateViews.test.tsx`          | P1  |  1   | coberto  |
| UI-06  | Tema segue o sistema; Perfil fixa claro ou escuro e mostra a escolha sem depender só de cor    | Componente | `fe/src/features/profile/ProfileScreen.test.tsx`    | P2  |  1   | coberto  |
| NAV-01 | Rotas abrem as telas certas (abas, acesso, questionário)                                       | Integração | `fe/tests/integration/routes.test.tsx`              | P2  |  1   | coberto  |
| NAV-02 | Rota inexistente mostra "Página não encontrada"                                                | Integração | `fe/tests/integration/routes.test.tsx`              | P2  |  1   | coberto  |
| ENV-01 | Variáveis públicas validadas, com mensagem em português                                        | Unitário   | `fe/src/data/remote/env.test.ts`                    | P1  |  1   | coberto  |
| ARQ-01 | `src/domain` não importa outras camadas, React, Expo, Supabase nem Drizzle                     | Contrato   | `fe/tests/contract/layers.test.ts`                  | P1  |  1   | coberto  |
| ARQ-02 | `src/domain` não usa `Math.random`, `Date.now` nem `new Date()` sem argumento                  | Contrato   | `fe/tests/contract/layers.test.ts`                  | P1  |  1   | coberto  |
| ARQ-03 | `data` só usa `domain`; `ui` não usa `features`, `data` nem rotas; `features` não usam rotas   | Contrato   | `fe/tests/contract/layers.test.ts`                  | P2  |  1   | coberto  |
| ARQ-04 | Todo `fc.assert` é esperado com `await` ou `return` (no fast-check 5 ele devolve uma promessa) | Contrato   | `fe/tests/contract/property-tests.contract.test.ts` | P1  |  3   | coberto  |
| ARQ-05 | O catálogo embutido tem exatamente os campos e valores dos tipos do domínio                    | Contrato   | `fe/tests/contract/domain-catalog.contract.test.ts` | P1  |  4   | coberto  |
| UI-07  | Títulos têm papel de cabeçalho                                                                 | Integração | `fe/tests/integration/routes.test.tsx`              | P2  |  1   | coberto  |

### 2.2 Controles, usuário e saúde

| Código | Regra                                                                                                        | Tipo                   | Arquivo                                                                                    |  P  | Fase | Situação              |
| ------ | ------------------------------------------------------------------------------------------------------------ | ---------------------- | ------------------------------------------------------------------------------------------ | :-: | :--: | --------------------- |
| CTL-09 | Valores nunca negativos (faixas, carga, descanso, séries registradas)                                        | Tabela, Banco          | `fe/src/domain/tracking/controls.test.ts`, `be/supabase/tests/010_controls.test.sql`       | P0  | 2, 4 | aguarda implementação |
| CTL-10 | Faixas obrigatórias com o controle ligado e `NULL` com ele desligado; `target_load_kg` pode ficar vazio      | Tabela, Banco          | `fe/src/domain/tracking/controls.test.ts`, `be/supabase/tests/010_controls.test.sql`       | P0  | 2, 4 | aguarda implementação |
| CTL-11 | `session_sets` valida os valores conforme `prescription_snapshot`                                            | Banco, Unitário        | `be/supabase/tests/010_controls.test.sql`, `fe/src/domain/tracking/set-validation.test.ts` | P0  | 2, 4 | aguarda implementação |
| CTL-12 | `load_mode` só aceita `total`, `per_side`, `added`, `assisted`                                               | Tabela, Banco          | `fe/src/domain/tracking/controls.test.ts`, `be/supabase/tests/010_controls.test.sql`       | P1  | 2, 4 | aguarda implementação |
| CTL-13 | Exibição dos controles no formato do documento ("3 × 8–12, 40 kg", "3 × 4 repetições de 20 s", "1 × 15 min") | Tabela                 | `fe/src/domain/tracking/format.test.ts`                                                    | P1  |  4   | coberto               |
| USR-06 | Com `needs_clearance`, o plano manual continua permitido, com aviso (decisão 10)                             | Unitário               | `fe/src/domain/profile/screening.test.ts`                                                  | P1  |  4   | aguarda implementação |
| USR-07 | Aviso "Este app não substitui avaliação médica…" é exibido                                                   | Componente             | `fe/src/features/onboarding/ScreeningScreen.test.tsx`                                      | P1  |  5   | aguarda implementação |
| USR-08 | Triagem obrigatória antes do primeiro treino                                                                 | Componente, Integração | `fe/src/features/onboarding/ScreeningScreen.test.tsx`                                      | P0  |  5   | aguarda implementação |
| USR-09 | Exportar dados do usuário (LGPD) inclui tudo o que é dele e nada de outro                                    | Integração             | `fe/tests/integration/export.test.ts`                                                      | P1  |  9   | aguarda implementação |
| USR-10 | Consentimento traz versão e data; nova versão exige novo aceite                                              | Unitário               | `fe/src/domain/profile/consent.test.ts`                                                    | P1  |  5   | aguarda implementação |
| USR-11 | Perfil: dias 1–6, duração 20–120 min, nível, objetivo e estilo de treino válidos                             | Tabela, Banco          | `fe/src/domain/profile/preferences.test.ts`, `be/supabase/tests/020_health.test.sql`       | P1  | 2, 4 | aguarda implementação |

### 2.3 Ambientes e catálogo

| Código | Regra                                                                                                                     | Tipo                 | Arquivo                                                                                                                                                                |  P  | Fase | Situação              |
| ------ | ------------------------------------------------------------------------------------------------------------------------- | -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-: | :--: | --------------------- |
| AMB-11 | Modelos ("Só o corpo" … "Academia completa") só preenchem a lista; o usuário corrige                                      | Unitário, Componente | `fe/src/domain/environment/templates.test.ts`                                                                                                                          | P1  | 4, 5 | aguarda implementação |
| AMB-12 | Modelo nunca inclui objeto improvisado                                                                                    | Unitário             | `fe/src/domain/environment/templates.test.ts`                                                                                                                          | P0  |  4   | aguarda implementação |
| AMB-13 | Sem detalhes de carga, o app funciona e não inventa limites                                                               | Unitário             | `fe/src/domain/progression/loads.test.ts`                                                                                                                              | P1  |  4   | aguarda implementação |
| AMB-14 | Em tempo real: exercícios disponíveis, músculos atendidos/limitados/sem opção e até 3 itens que mais ampliariam as opções | Unitário             | `fe/src/domain/environment/suggest-equipment.test.ts`                                                                                                                  | P1  |  4   | aguarda implementação |
| AMB-15 | Acrescentar equipamento nunca reduz os exercícios disponíveis                                                             | Propriedade          | `fe/src/domain/environment/availability.test.ts`                                                                                                                       | P0  |  4   | aguarda implementação |
| AMB-16 | Alerta de segurança aparece no exercício que usa objeto improvisado                                                       | Componente           | `fe/src/features/workouts/ExerciseCard.test.tsx`                                                                                                                       | P1  |  6   | aguarda implementação |
| AMB-17 | Reativar um equipamento desmarcado (linha de ligação excluída)                                                            | Sincronização        | `be/supabase/tests/070_integrity.test.sql`, `be/supabase/tests/040_sync_push.test.sql`, `fe/tests/integration/environments.test.ts`, `fe/tests/sync/conflicts.test.ts` | P1  |  3   | coberto               |
| CAT-01 | Catálogo com ≥ 120 exercícios, ≥ 40 só com corpo e chão                                                                   | Unitário             | `be/catalog/catalog.test.ts`                                                                                                                                           | P0  |  2   | coberto               |
| CAT-02 | Puxar com barra fixa, elástico e fita; máquinas, polias, barra, halteres e kettlebell presentes                           | Unitário             | `be/catalog/catalog.test.ts`                                                                                                                                           | P1  |  2   | coberto               |
| CAT-03 | ≥ 8 famílias com 3+ níveis (flexão, agachamento, afundo, ponte, prancha, remada, barra fixa, tríceps)                     | Unitário             | `be/catalog/catalog.test.ts`                                                                                                                                           | P0  |  2   | coberto               |
| CAT-04 | Opções de chão para costas e lombar sem objeto improvisado                                                                | Unitário             | `be/catalog/catalog.test.ts`                                                                                                                                           | P1  |  2   | coberto               |
| CAT-05 | Todo exercício tem músculos, dificuldade, impacto, contraindicações e controles padrão válidos                            | Unitário             | `be/catalog/catalog.test.ts`                                                                                                                                           | P0  |  2   | coberto               |
| CAT-06 | App e servidor usam os mesmos IDs, gerados da mesma fonte                                                                 | Contrato             | `fe/tests/contract/catalog.contract.test.ts`, `fe/tests/integration/local-catalog.test.ts`                                                                             | P0  |  2   | coberto               |
| CAT-07 | Seed idempotente: rodar duas vezes não muda nada                                                                          | Banco                | `be/supabase/tests/005_seed.test.sql`, `fe/tests/integration/local-catalog.test.ts` (catálogo embutido)                                                                | P1  |  2   | coberto               |
| CAT-08 | Relatório de cobertura por modelo, músculo e dificuldade é gerado e confere com o domínio                                 | Contrato             | `be/catalog/coverage-report.test.ts`, `fe/tests/contract/coverage-report.test.ts`                                                                                      | P1  | 2, 4 | aguarda implementação |
| CAT-09 | Exercício com histórico é desativado, não apagado                                                                         | Banco                | `be/supabase/tests/050_history.test.sql`                                                                                                                               | P1  |  2   | coberto               |
| CAT-10 | Famílias têm níveis em ordem, sem lacunas nem repetição                                                                   | Unitário             | `be/catalog/catalog.test.ts`                                                                                                                                           | P1  |  2   | coberto               |

### 2.4 Gerador e cobertura

| Código | Regra                                                                                                       | Tipo        | Arquivo                                                                                         |  P  | Fase | Situação              |
| ------ | ----------------------------------------------------------------------------------------------------------- | ----------- | ----------------------------------------------------------------------------------------------- | :-: | :--: | --------------------- |
| GER-17 | Prescrição por objetivo (tabela 6.3: repetições, séries, descanso)                                          | Tabela      | `fe/src/domain/generator/prescription.test.ts`                                                  | P0  |  4   | aguarda implementação |
| GER-18 | Séries por nível e descanso por tipo de exercício (decisão 7)                                               | Tabela      | `fe/src/domain/generator/prescription.test.ts`                                                  | P1  |  4   | aguarda implementação |
| GER-19 | Força para iniciante ou 60+ usa 8–10 repetições (decisão 6)                                                 | Tabela      | `fe/src/domain/generator/prescription.test.ts`                                                  | P1  |  4   | aguarda implementação |
| GER-20 | Isometria: 15–30 s iniciante, 30–60 s demais; com repetições, 3–5 × 10–20 s                                 | Tabela      | `fe/src/domain/generator/prescription.test.ts`                                                  | P1  |  4   | aguarda implementação |
| GER-21 | 60+: menos séries e um exercício de equilíbrio ou mobilidade por treino                                     | Unitário    | `fe/src/domain/generator/prescription.test.ts`                                                  | P1  |  4   | aguarda implementação |
| GER-22 | Carga inicial vem da última registrada; sem histórico fica vazia, com a orientação de começar leve          | Unitário    | `fe/src/domain/generator/prescription.test.ts`                                                  | P0  |  4   | aguarda implementação |
| GER-23 | Emagrecimento recebe vaga de cardio no fim do dia (decisão 8)                                               | Unitário    | `fe/src/domain/generator/split.test.ts`                                                         | P2  |  4   | aguarda implementação |
| GER-24 | Usado no plano anterior × 0,4; 60+ com alto impacto × 0,3                                                   | Tabela      | `fe/src/domain/generator/scoring.test.ts`                                                       | P1  |  4   | aguarda implementação |
| GER-25 | Antes de omitir a vaga, tenta padrão semelhante para o mesmo músculo                                        | Unitário    | `fe/src/domain/generator/slots.test.ts`                                                         | P1  |  4   | aguarda implementação |
| GER-26 | Plano guarda `seed`, `generator_version` e `generation_input`                                               | Unitário    | `fe/src/domain/generator/regression.test.ts`                                                    | P0  |  4   | aguarda implementação |
| GER-27 | "Gerar outro" usa nova semente e só substitui após a prévia                                                 | Integração  | `fe/tests/integration/plans.test.ts`                                                            | P1  |  6   | aguarda implementação |
| GER-28 | "Trocar exercício" sorteia do mesmo padrão e músculo                                                        | Unitário    | `fe/src/domain/generator/swap.test.ts`                                                          | P1  |  4   | aguarda implementação |
| GER-29 | Estilo de treino (`balanced`, `weights`, `calisthenics`) e preferência por exercícios com carga progressiva | Unitário    | `fe/src/domain/generator/scoring.test.ts`                                                       | P1  |  4   | aguarda implementação |
| GER-30 | Poucas opções: repete em dias diferentes, nunca no mesmo dia; varia antes na família                        | Propriedade | `fe/src/domain/generator/generator.property.test.ts`                                            | P1  |  4   | aguarda implementação |
| GER-31 | Cada dia pode ter um ambiente; o filtro usa o ambiente do dia                                               | Propriedade | `fe/src/domain/generator/generator.property.test.ts`                                            | P0  |  4   | aguarda implementação |
| GER-32 | Carga sugerida existe no ambiente e respeita o máximo                                                       | Propriedade | `fe/src/domain/generator/generator.property.test.ts`                                            | P0  |  4   | aguarda implementação |
| GER-33 | Nenhum valor gerado é negativo, `NaN` ou infinito                                                           | Propriedade | `fe/src/domain/generator/generator.property.test.ts`                                            | P0  |  4   | aguarda implementação |
| GER-34 | Todos os números do gerador vêm de um arquivo de configuração versionado                                    | Unitário    | `fe/tests/contract/generator-config.contract.test.ts`, `fe/src/domain/generator/config.test.ts` | P2  |  4   | coberto               |
| COB-05 | Cobertura `limited` ou `none` traz o motivo e a sugestão de equipamento                                     | Unitário    | `fe/src/domain/generator/coverage.test.ts`                                                      | P1  |  4   | aguarda implementação |

### 2.5 Progressão

| Código | Regra                                                                                 | Tipo        | Arquivo                                                  |  P  | Fase | Situação              |
| ------ | ------------------------------------------------------------------------------------- | ----------- | -------------------------------------------------------- | :-: | :--: | --------------------- |
| PRO-31 | Carga + tempo: aumenta a carga e o tempo volta ao mínimo                              | Unitário    | `fe/src/domain/progression/progression.test.ts`          | P1  |  4   | aguarda implementação |
| PRO-32 | Os três controles: aumenta a carga e mantém tempo e repetições                        | Unitário    | `fe/src/domain/progression/progression.test.ts`          | P1  |  4   | aguarda implementação |
| PRO-33 | Só tempo em isometria acima de 60 s: sugere variação                                  | Unitário    | `fe/src/domain/progression/progression.test.ts`          | P1  |  4   | aguarda implementação |
| PRO-34 | Redução de 5% a 10%, arredondada para baixo no passo; sem passo cabível, reduz a meta | Unitário    | `fe/src/domain/progression/progression.test.ts`          | P0  |  4   | aguarda implementação |
| PRO-35 | Sem carga definida, usa a menor carga das séries concluídas                           | Unitário    | `fe/src/domain/progression/progression.test.ts`          | P1  |  4   | aguarda implementação |
| PRO-36 | Difícil demais sem carga para reduzir: nível anterior da família                      | Unitário    | `fe/src/domain/progression/progression.test.ts`          | P1  |  4   | aguarda implementação |
| PRO-37 | Calistenia: no limite de repetições ou tempo, próximo nível da família                | Unitário    | `fe/src/domain/progression/progression.test.ts`          | P1  |  4   | aguarda implementação |
| PRO-38 | Com dor, nunca `increase` nem `harder_variation`                                      | Propriedade | `fe/src/domain/progression/progression.property.test.ts` | P0  |  4   | aguarda implementação |
| PRO-39 | Assistência nunca abaixo de zero                                                      | Propriedade | `fe/src/domain/progression/progression.property.test.ts` | P0  |  4   | aguarda implementação |
| PRO-40 | Pesos livres podem ser comparados entre ambientes                                     | Unitário    | `fe/src/domain/progression/progression.test.ts`          | P2  |  4   | aguarda implementação |
| PRO-41 | Toda sugestão traz o motivo em texto ("Você completou 12 repetições…")                | Tabela      | `fe/src/domain/progression/messages.test.ts`             | P0  |  4   | aguarda implementação |
| PRO-42 | Controles desligados e esforço ausente são ignorados                                  | Unitário    | `fe/src/domain/progression/progression.test.ts`          | P1  |  4   | aguarda implementação |
| PRO-43 | Exercício avulso da sessão não recebe sugestão (decisão 11)                           | Unitário    | `fe/src/domain/progression/progression.test.ts`          | P2  |  4   | aguarda implementação |
| PRO-44 | Aceitar variação troca o exercício pela faixa inicial da nova e mantém o histórico    | Integração  | `fe/tests/integration/suggestions.test.ts`               | P0  |  8   | aguarda implementação |
| PRO-45 | "Ajustar valor" aplica o valor escolhido pelo usuário                                 | Componente  | `fe/src/features/history/SuggestionCard.test.tsx`        | P1  |  8   | aguarda implementação |
| PRO-46 | Uma sugestão por exercício da sessão (`session_exercise_id` único)                    | Banco       | `be/supabase/tests/050_history.test.sql`                 | P1  |  2   | coberto               |

### 2.6 Execução

| Código | Regra                                                                              | Tipo                 | Arquivo                                                                                  |  P  | Fase | Situação              |
| ------ | ---------------------------------------------------------------------------------- | -------------------- | ---------------------------------------------------------------------------------------- | :-: | :--: | --------------------- |
| EXE-10 | A sessão copia nome, controles e metas ao iniciar (snapshot), inclusive o ambiente | Integração           | `fe/tests/integration/session.test.ts`                                                   | P0  |  7   | aguarda implementação |
| EXE-11 | Campos já vêm preenchidos com a última série ou a meta                             | Componente           | `fe/src/features/session/SetEditor.test.tsx`                                             | P1  |  7   | aguarda implementação |
| EXE-12 | Concluir série inicia o descanso; pular e +15 s funcionam                          | Unitário, Componente | `fe/src/domain/tracking/timer.test.ts`                                                   | P1  |  7   | aguarda implementação |
| EXE-13 | Toque duplo em "Concluir" grava uma única série                                    | Componente           | `fe/src/features/session/SetEditor.test.tsx`                                             | P0  |  7   | aguarda implementação |
| EXE-14 | Pular, trocar, adicionar exercício e editar séries já feitas                       | Integração           | `fe/tests/integration/session.test.ts`                                                   | P1  |  7   | aguarda implementação |
| EXE-15 | Ao reabrir com sessão em andamento, oferece continuar                              | Componente           | `fe/src/features/today/TodayScreen.test.tsx`                                             | P0  |  7   | aguarda implementação |
| EXE-16 | Duas sessões em andamento após sincronizar: app pede concluir ou descartar uma     | Componente           | `be/supabase/tests/070_integrity.test.sql`, `fe/src/features/today/TodayScreen.test.tsx` | P1  |  7   | aguarda implementação |
| EXE-17 | Exercício sem substituto no outro ambiente é informado e omitido                   | Unitário             | `fe/src/domain/generator/adapt.test.ts`                                                  | P1  |  4   | aguarda implementação |
| EXE-18 | Histórico mostra a métrica adequada (carga, repetições ou tempo)                   | Unitário             | `fe/src/domain/tracking/metrics.test.ts`                                                 | P2  |  8   | aguarda implementação |
| EXE-19 | Resumo mostra duração, séries concluídas e recordes                                | Unitário             | `fe/src/domain/tracking/summary.test.ts`                                                 | P2  |  8   | aguarda implementação |

### 2.7 Sincronização

| Código | Regra                                                                                                                                              | Tipo          | Arquivo                                                                                                                                                        |  P  | Fase | Situação              |
| ------ | -------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-: | :--: | --------------------- |
| SIN-15 | Item só sai da fila após confirmação do servidor                                                                                                   | Sincronização | `fe/tests/sync/push.test.ts`, `fe/tests/integration/sync-engine.test.ts`                                                                                       | P0  |  3   | coberto               |
| SIN-16 | Falha de rede: nova tentativa com espera crescente (relógio injetado)                                                                              | Unitário      | `fe/src/data/sync/backoff.test.ts`, `fe/tests/integration/sync-engine.test.ts`                                                                                 | P1  |  3   | coberto               |
| SIN-17 | Cursor volta 5 min a cada ciclo; reaplicar a mesma linha é inofensivo                                                                              | Sincronização | `fe/tests/sync/pull.test.ts`, `fe/tests/integration/sync-engine.test.ts`                                                                                       | P0  |  3   | coberto               |
| SIN-18 | Página e cursor aplicados na mesma transação local                                                                                                 | Integração    | `fe/tests/integration/sync-engine.test.ts`                                                                                                                     | P0  |  3   | coberto               |
| SIN-19 | `updated_at` é definido pelo servidor, ignorando o valor enviado                                                                                   | Banco         | `be/supabase/tests/070_integrity.test.sql`                                                                                                                     | P0  |  2   | coberto               |
| SIN-20 | Gatilhos: abrir, voltar ao primeiro plano, reconectar, após alteração e manual                                                                     | Unitário      | `fe/tests/integration/sync-scheduler.test.ts`, `fe/tests/integration/local-data-provider.test.tsx`, `fe/tests/integration/sync-screens.test.tsx`               | P1  |  3   | coberto               |
| SIN-21 | Indicador: Sincronizado, Salvo neste aparelho, Sincronizando, Precisa de atenção                                                                   | Componente    | `fe/src/features/sync/status.test.ts`, `fe/tests/integration/sync-screens.test.tsx`                                                                            | P1  |  3   | coberto               |
| SIN-22 | Perfil mostra última sincronização, pendências e "Sincronizar agora"                                                                               | Componente    | `fe/src/features/sync/status.test.ts`, `fe/tests/integration/sync-screens.test.tsx`                                                                            | P1  |  3   | coberto               |
| SIN-23 | Falta de internet nunca bloqueia nem interrompe um treino                                                                                          | E2E           | `fe/.maestro/03-offline.yaml`                                                                                                                                  | P0  |  7   | aguarda implementação |
| SIN-24 | Sair com pendências: avisa, oferece sincronizar e só apaga com confirmação                                                                         | Componente    | `fe/tests/integration/sync-screens.test.tsx`, `fe/tests/integration/local-data-provider.test.tsx`                                                              | P0  |  3   | coberto               |
| SIN-25 | Atualização do catálogo global chega pela sincronização                                                                                            | Sincronização | `fe/tests/integration/local-catalog.test.ts` (o embutido não sobrescreve o recebido), `fe/tests/sync/pull.test.ts`, `fe/tests/integration/sync-engine.test.ts` | P1  |  3   | coberto               |
| SIN-26 | Ativar plano arquiva os demais na mesma transação da RPC                                                                                           | Banco         | `be/supabase/tests/040_sync_push.test.sql`                                                                                                                     | P0  |  2   | coberto               |
| SIN-27 | `processed_mutations` e a alteração ocorrem na mesma transação                                                                                     | Banco         | `be/supabase/tests/040_sync_push.test.sql`                                                                                                                     | P0  |  2   | coberto               |
| SIN-28 | Ao voltar a internet, renova a sessão; se falhar, pede login sem apagar pendências                                                                 | Integração    | `fe/tests/integration/auth-session.test.ts`, `fe/tests/integration/auth-screens.test.tsx`, `fe/tests/sync/auth.test.ts`                                        | P0  |  3   | coberto               |
| SIN-29 | Tabelas e colunas sincronizadas são as mesmas no contrato, na RPC, no Postgres e no SQLite; o que o recebimento devolve volta pelo envio sem mudar | Contrato      | `be/supabase/tests/042_sync_contract.test.sql`, `fe/tests/contract/sync-tables.contract.test.ts`, `fe/tests/contract/sync-codec.contract.test.ts`              | P0  |  2   | coberto               |

### 2.8 Segurança, datas, acessibilidade e desempenho

| Código  | Regra                                                                                              | Tipo                   | Arquivo                                                                                 |  P  | Fase | Situação              |
| ------- | -------------------------------------------------------------------------------------------------- | ---------------------- | --------------------------------------------------------------------------------------- | :-: | :--: | --------------------- |
| SEG-10  | Tokens de sessão em armazenamento seguro                                                           | Integração             | `fe/src/data/auth/chunked-storage.test.ts`, `fe/tests/integration/auth-session.test.ts` | P0  |  3   | coberto               |
| SEG-11  | `delete_my_account()` só apaga a conta de quem chama                                               | Segurança              | `be/supabase/tests/060_delete_account.test.sql`                                         | P0  |  2   | coberto               |
| SEG-12  | Usuário não lê nem altera dados de outro pela RPC (`sync_push` e `sync_pull`)                      | Segurança              | `be/supabase/tests/040_sync_push.test.sql`, `be/supabase/tests/041_sync_pull.test.sql`  | P0  |  2   | coberto               |
| DAT-01  | Datas gravadas em UTC; "hoje" e calendário no fuso do usuário (testes em São Paulo, virada do dia) | Tabela                 | `fe/src/domain/time/dates.test.ts`                                                      | P1  |  4   | coberto               |
| DAT-02  | Aniversário em 29/02 conta como 1º/03 em ano comum; anos bissextos                                 | Tabela                 | `fe/src/domain/profile/age.test.ts`, `fe/src/domain/time/dates.test.ts`                 | P1  |  4   | coberto               |
| DAT-03  | Unidades: banco em kg, cm e s; interface formata em pt-BR ("42,5 kg", "16 min 30 s")               | Tabela                 | `fe/src/domain/tracking/format.test.ts`                                                 | P1  |  4   | coberto               |
| A11Y-01 | Todas as telas com estados de carregamento, vazio, erro e offline                                  | Componente             | `fe/src/features/**`                                                                    | P1  | 5–8  | aguarda implementação |
| A11Y-02 | Aumento e redução indicados além da cor (texto ou ícone)                                           | Componente             | `fe/src/features/history/SuggestionCard.test.tsx`                                       | P1  |  8   | aguarda implementação |
| A11Y-03 | Fonte ampliada não esconde conteúdo nem botões                                                     | Componente, Manual     | `fe/src/features/**`, roteiro em `docs/a11y-checklist.md`                               | P1  |  9   | aguarda implementação |
| A11Y-04 | Roteiro manual com TalkBack e VoiceOver                                                            | Manual                 | `docs/a11y-checklist.md`                                                                | P1  |  9   | aguarda implementação |
| PERF-01 | Gerar plano com 500 exercícios em até 500 ms no CI                                                 | Desempenho             | `fe/tests/performance/generator.perf.ts`                                                | P2  |  4   | aguarda implementação |
| PERF-02 | Histórico com 1.000 sessões carrega por páginas                                                    | Desempenho, Integração | `fe/tests/performance/history.perf.ts`                                                  | P2  |  8   | aguarda implementação |
| MUT-01  | Mutação em `src/domain` ≥ 80% (alerta)                                                             | Mutação                | `fe/stryker.config.mjs`                                                                 | P2  |  4   | aguarda implementação |
| COV-01  | Cobertura de `src/domain` ≥ 90% de linhas e ramos                                                  | Cobertura              | `fe/jest.config.js`                                                                     | P1  |  4   | aguarda implementação |

---

### 2.9 Acesso (fase 3)

Regras de acesso que o prompt de testes não lista, vindas do original (seção "Acesso") e das
decisões 27, 28 e 32.

| Código | Regra                                                                                                                                         | Tipo                                  | Arquivo                                                                                                                 |  P  | Fase | Situação |
| ------ | --------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | :-: | :--: | -------- |
| ACE-01 | Criar conta, entrar e recuperar a senha precisam de internet: sem conexão, aviso claro e nenhuma conta local criada                           | Integração, Componente                | `fe/tests/integration/auth-session.test.ts`, `fe/tests/integration/auth-screens.test.tsx`                               | P1  |  3   | coberto  |
| ACE-02 | Recuperar a senha por código do e-mail: código certo grava a senha nova e entra; errado é recusado; o pedido não revela se o e-mail tem conta | Componente, Sincronização             | `fe/tests/integration/auth-screens.test.tsx`, `fe/tests/sync/auth.test.ts`                                              | P1  |  3   | coberto  |
| ACE-03 | Senha com pelo menos 8 caracteres, igual no app e no servidor; confirmação precisa conferir                                                   | Componente, Contrato                  | `fe/tests/integration/auth-screens.test.tsx`, `fe/tests/sync/auth.test.ts`                                              | P1  |  3   | coberto  |
| ACE-04 | Senha errada e e-mail já cadastrado dão mensagem em português e não criam conta local                                                         | Integração, Componente, Sincronização | `fe/tests/integration/auth-session.test.ts`, `fe/tests/integration/auth-screens.test.tsx`, `fe/tests/sync/auth.test.ts` | P1  |  3   | coberto  |
| ACE-05 | Dois toques seguidos em "Entrar" enviam um pedido só                                                                                          | Componente                            | `fe/tests/integration/auth-screens.test.tsx`                                                                            | P1  |  3   | coberto  |
| NAV-03 | Sem conta, só as telas de acesso; com conta (mesmo com a sessão terminada), o app; entrar ou criar conta abre Hoje                            | Integração, Componente                | `fe/tests/integration/routes.test.tsx`, `fe/tests/integration/auth-screens.test.tsx`, `fe/tests/sync/auth.test.ts`      | P1  |  3   | coberto  |
| UI-08  | Campo de texto com rótulo visível como nome acessível, erro em texto anunciado ao leitor de tela e estado desabilitado                        | Componente                            | `fe/src/ui/components/TextField.test.tsx`                                                                               | P1  |  3   | coberto  |

### 2.10 Dados no aparelho (fase 3)

Regras do caminho tela → repositório → SQLite + fila, vindas da seção 2.3 da continuação e das
decisões 29 a 31.

| Código | Regra                                                                                                                                                                          | Tipo       | Arquivo                                                                                                                               |  P  | Fase | Situação |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------- | ------------------------------------------------------------------------------------------------------------------------------------- | :-: | :--: | -------- |
| SIN-30 | O aparelho recusa, antes de gravar, o que o servidor recusaria (limites, listas fechadas, carga máxima, questionário incompleto): nada vira item bloqueado por regra conhecida | Integração | `fe/tests/integration/environments.test.ts`, `fe/tests/integration/profile.test.ts`, `fe/tests/integration/body-measurements.test.ts` | P1  |  3   | coberto  |
| SIN-31 | Trocar a lista de equipamentos envia só o que entrou, saiu ou mudou                                                                                                            | Integração | `fe/tests/integration/environments.test.ts`                                                                                           | P2  |  3   | coberto  |
| SIN-32 | A fila guarda a ordem de gravação, com um `mutation_id` por item, e só tira o que o servidor confirmou                                                                         | Integração | `fe/tests/integration/outbox.test.ts`                                                                                                 | P0  |  3   | coberto  |
| SIN-33 | Excluir no aparelho preenche `deleted_at`, esconde a linha e põe `delete` na fila; nada some antes da confirmação (decisão 31)                                                 | Integração | `fe/tests/integration/environments.test.ts`, `fe/tests/integration/outbox.test.ts`                                                    | P0  |  3   | coberto  |

## 3. Jornadas ponta a ponta (`fe/.maestro/`)

| Código | Jornada                                                                                          |  P  | Fase | Situação              |
| ------ | ------------------------------------------------------------------------------------------------ | :-: | :--: | --------------------- |
| E2E-01 | Cadastro → questionário → academia parcial → gerar → concluir → aceitar aumento → próximo treino | P0  |  9   | aguarda implementação |
| E2E-02 | Só colchonete → gerar → aviso de cobertura → prancha com repetições e tempo                      | P0  |  9   | aguarda implementação |
| E2E-03 | Conectado → modo avião → editar e concluir → fechar e abrir → reconectar → sincronizado          | P0  |  9   | aguarda implementação |
| E2E-04 | Academia → "Treinar em outro lugar hoje" → casa → plano inalterado                               | P1  |  9   | aguarda implementação |
| E2E-05 | Resposta de risco na triagem → geração bloqueada                                                 | P0  |  9   | aguarda implementação |

As jornadas são executadas na fase 9, mas cada uma nasce na fase da funcionalidade final que ela usa.

---

## 4. Regras que eram ambíguas (decididas em 2026-12-28)

Aprovadas pelo usuário; registradas em [`decisoes.md`](decisoes.md), decisões 14 a 21. Os testes
de cada uma seguem a decisão.

| Código | Dúvida                                                                                                                         | Decisão                                                                                                                                                                                                                             |
| ------ | ------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AMB-05 | Quanto cai a prioridade de exercício deitado ou ajoelhado sem colchonete?                                                      | #14: Peso × 0,5 no sorteio                                                                                                                                                                                                          |
| COB-03 | O que separa `good`, `limited` e `none`? Só com colchonete há exercícios de chão para costas, então os pontos podem chegar a 4 | #15: `none`: nenhum exercício disponível tem o grupo como principal. `limited`: tem, mas faltam os padrões essenciais do grupo (costas e bíceps: puxar) ou não chega a 4 pontos. `good`: chega a 4 pontos com os padrões essenciais |
| GER-29 | Quanto pesa "preferir exercícios com carga progressiva" e cada `training_style`?                                               | #16: `balanced` com equipamento: com carga × 1,5; `weights`: com carga × 2; `calisthenics`: sem carga × 2                                                                                                                           |
| PRO-18 | "Limitado à duração da sessão" é `session_minutes` das preferências?                                                           | #17: Sim                                                                                                                                                                                                                            |
| PRO-24 | Na carga máxima, quanto aumentam as repetições?                                                                                | #18: Igual a "só repetições": +2 na faixa; acima de 20, variação mais difícil                                                                                                                                                       |
| PRO-34 | Se o passo arredondado reduzir mais de 10% (10 kg → 7,5 kg), reduz a carga ou a meta?                                          | #19: Reduz a meta de repetições ou tempo e mantém a carga                                                                                                                                                                           |
| AMB-17 | "Exclusão vence" impede marcar de novo um equipamento desmarcado                                                               | #20: Exclusão vence só em linhas com UUID; linhas de ligação seguem a última alteração recebida                                                                                                                                     |
| SIN-24 | Sair: o original manda limpar os dados; a continuação só apaga com confirmação                                                 | #21: Sair sempre apaga o banco local do usuário, depois de avisar, oferecer sincronizar e confirmar; cancelar mantém a sessão                                                                                                       |
