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
