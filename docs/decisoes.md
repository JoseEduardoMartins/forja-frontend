# Decisões registradas

Decisões tomadas ao longo do projeto, para resolver contradições ou lacunas dos documentos de
produto. Quando um documento mais novo contradiz uma decisão daqui, vale o documento mais novo e
esta lista é atualizada.

Documentos de produto, em ordem de precedência (o mais novo vence):

1. [`03-prompt-testes.md`](03-prompt-testes.md) — testes automatizados; seus esclarecimentos valem
   para todo o projeto.
2. [`02-prompt-continuacao.md`](02-prompt-continuacao.md) — backend, offline e ambientes de treino.
3. [`01-prompt-original.md`](01-prompt-original.md) — aplicativo de treino personalizado.

## Esclarecimentos do prompt de testes (valem para todo o projeto)

- **60 anos:** todas as regras de idade valem a partir de 60 anos completos, inclusive a redução de
  alto impacto.
- **Duas sessões abaixo do mínimo:** em cada uma, a maioria das séries concluídas ficou abaixo do
  mínimo.
- **Tempo estimado:** ponto médio da faixa de repetições ou de duração. **Substitui a decisão 9.**

## Fase 1 (aprovadas em 2026-12-28)

| #   | Assunto                            | Decisão                                                                                                                                                            |
| --- | ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | Repositórios                       | `supabase/` fica no `forja-backend`; app em `forja-frontend` (rotas em `app/`, código em `src/`).                                                                  |
| 2   | FK de exercício                    | Exercício global tem `owner_id = NULL`, então referências a exercícios usam FK simples + gatilho que aceita só exercício global ou do próprio usuário.             |
| 3   | `SET NULL` em FK composta          | Usar `ON DELETE SET NULL (coluna)` (Postgres 15+), para não anular o `user_id`.                                                                                    |
| 4   | Só tempo: cardio × isometria       | Distinguir por `movement_pattern = 'cardio'` (cardio +10%; demais +5 s).                                                                                           |
| 5   | Idade                              | "60 anos ou mais" nas duas regras (pontuação e prescrição).                                                                                                        |
| 6   | Força para iniciante ou 60+        | Faixa de 8–10 repetições.                                                                                                                                          |
| 7   | Séries e descanso                  | Séries: iniciante = menor, intermediário = meio (arredonda para baixo), avançado = maior. Descanso: composto = maior, isolador = menor; +30 s a partir de 60 anos. |
| 8   | Emagrecimento "+ cardio"           | Uma vaga de cardio (só tempo) no fim de cada dia; no corte por tempo, sai junto com os isoladores.                                                                 |
| 9   | Tempo estimado                     | ~~Usa o máximo da faixa.~~ Substituída: ponto médio (prompt de testes).                                                                                            |
| 10  | `needs_clearance`                  | Bloqueia só a geração automática; plano manual continua permitido, com o aviso.                                                                                    |
| 11  | Sugestão sem `workout_exercise_id` | Exercício avulso da sessão não recebe sugestão.                                                                                                                    |
| 12  | Excluir conta                      | Função `delete_my_account()` com `SECURITY DEFINER`, apagando em cascata.                                                                                          |
| 13  | Versões                            | TypeScript 6.0 (o `typescript-eslint` não aceita a 7); NativeWind 4.2 com Tailwind 3.                                                                              |

## Regras ambíguas da matriz de testes (aprovadas em 2026-12-28)

| #   | Regra  | Decisão                                                                                                                                                                                                                                  |
| --- | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 14  | AMB-05 | Sem colchonete, exercícios com `prefers_mat` (deitado ou ajoelhado) têm peso × 0,5 no sorteio.                                                                                                                                           |
| 15  | COB-03 | `none`: nenhum exercício disponível tem o grupo como principal. `limited`: há, mas faltam os padrões essenciais do grupo (costas e bíceps: puxar) ou não chega a 4 pontos na semana. `good`: chega a 4 pontos com os padrões essenciais. |
| 16  | GER-29 | `balanced` com equipamento: exercício com carga × 1,5. `weights`: com carga × 2. `calisthenics`: sem carga × 2.                                                                                                                          |
| 17  | PRO-18 | "Duração da sessão" do cardio é `session_minutes` das preferências.                                                                                                                                                                      |
| 18  | PRO-24 | Na carga máxima, a faixa de repetições sobe 2 (como em "só repetições"); acima de 20, variação mais difícil.                                                                                                                             |
| 19  | PRO-34 | Se o arredondamento para o passo reduzir mais de 10%, mantém a carga e reduz a meta de repetições ou tempo.                                                                                                                              |
| 20  | AMB-17 | "Exclusão vence" vale para linhas com UUID; linhas de ligação com chave composta seguem a última alteração recebida, inclusive para reativar.                                                                                            |
| 21  | SIN-24 | Sair sempre apaga o banco local do usuário, depois de avisar das pendências, oferecer sincronizar e pedir confirmação; cancelar mantém a sessão.                                                                                         |

## Fase 2 (aprovadas em 2026-12-28)

| #   | Assunto                  | Decisão                                                                                                                                                                                                                   |
| --- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 22  | Catálogo de uma fonte só | A fonte fica no `forja-backend/catalog/` (TypeScript + Zod), com IDs UUID v5 gerados do slug. Um script gera o seed SQL, o `catalog.json` e o relatório de cobertura; o app guarda uma cópia conferida por versão e hash. |
| 23  | Relatório de cobertura   | O script do catálogo aplica a regra simples dos grupos de opção. Na Fase 4, um teste confere que o domínio dá o mesmo resultado.                                                                                          |
| 24  | Índices únicos           | No Postgres: um plano ativo e um ambiente padrão por usuário, mantidos pela RPC. No SQLite, sem índice: o repositório faz a regra valer. Sessão em andamento sem índice em lugar nenhum.                                  |
| 25  | Detalhes menores         | Gerador recebe um ambiente por dia. Tabelas do catálogo ganham `updated_at` e `deleted_at`. "Execução mais lenta" é `maintain` com código de motivo próprio. Cobertura usa os 11 grupos do documento.                     |
| 26  | CTL-08 em duas etapas    | Na Fase 2, uma tabela única de casos de controles roda contra o Postgres (backend) e o SQLite (app, cópia conferida por hash). Na Fase 4, o schema Zod do domínio entra no mesmo teste.                                   |
