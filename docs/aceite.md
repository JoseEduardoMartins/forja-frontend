# Revisão de aceite

Critérios de aceite dos dois prompts do app (`01-prompt-original.md`, seção 13, e
`02-prompt-continuacao.md`, seção 9), com as regras da matriz (`test-matrix.md`) que os provam.
Um critério está **atendido** quando todas as regras citadas estão `coberto`, ou seja, têm um teste
que falha se ela for quebrada. O conferidor da matriz (`npm run check:matrix`, MAT-06) confere que
toda regra citada aqui existe na matriz.

Revisado em 2027-01-01, no fim da Fase 9; aprovado em 2027-01-02.

## Resumo

| Situação                                 | Critérios |
| ---------------------------------------- | --------: |
| Atendido                                 |        15 |
| Atendido abaixo da tela; falta a jornada |         4 |
| **Total**                                |    **19** |

As jornadas ponta a ponta (E2E-01 a E2E-05) estão escritas e conferidas por contrato
(`fe/tests/contract/maestro.contract.test.ts`), mas ainda não rodaram: o workflow `e2e.yml` roda
na branch principal e de noite, num emulador Android, e estes branches ainda não foram mesclados.
Por isso elas e a SIN-23 continuam `aguarda implementação`. O que elas percorrem já tem teste
abaixo da tela (domínio, repositórios, sincronização com dois aparelhos no Supabase local e telas
no Testing Library).

## Prompt original (seção 13)

| #   | Critério                                                                 | Situação                                 | Regras                                                         |
| --- | ------------------------------------------------------------------------ | ---------------------------------------- | -------------------------------------------------------------- |
| 1   | O supino mostra apenas carga e repetições; a prancha, repetições e tempo | Atendido                                 | CTL-01, CTL-02, CTL-13, EXE-01                                 |
| 2   | O usuário consegue mudar esses controles no próprio treino               | Atendido                                 | CTL-07, TRN-06, TRN-07                                         |
| 3   | Dois usuários com perfis diferentes recebem treinos compatíveis          | Atendido                                 | GER-02, GER-05, GER-07, GER-08, GER-09, GER-17, GER-21, USR-02 |
| 4   | "Gerar outro" produz uma variação sem violar restrições                  | Atendido                                 | GER-27, GER-02, GER-03                                         |
| 5   | O treino pode ser editado por completo sem alterar o histórico           | Atendido                                 | EXE-03, EXE-09, TRN-03, TRN-04, TRN-05, TRN-07                 |
| 6   | O app indica aumentar, manter ou reduzir e explica o motivo              | Atendido                                 | PRO-01, PRO-02, PRO-06, PRO-08, PRO-41, PRO-49, A11Y-02        |
| 7   | Um treino inteiro pode ser feito sem internet e sincronizado depois      | Atendido abaixo da tela; falta a jornada | SIN-01, SIN-03, SIN-12, SIN-14, EXE-02, SIN-23, E2E-03         |
| 8   | Fechar o app no meio do treino não perde séries concluídas               | Atendido                                 | EXE-02, EXE-15, SIN-01                                         |
| 9   | Um usuário não acessa dados de outro                                     | Atendido                                 | SEG-01, SEG-02, SEG-03, SEG-04, SEG-12, SIN-13                 |
| 10  | README explica instalação, variáveis de ambiente, testes e build         | Atendido                                 | SEG-13 (variáveis da build); `README.md` dos dois repositórios |

## Prompt de continuação (seção 9)

| #   | Critério                                                                         | Situação                                 | Regras                                                 |
| --- | -------------------------------------------------------------------------------- | ---------------------------------------- | ------------------------------------------------------ |
| 1   | Os dados ficam no Postgres e também disponíveis no aparelho                      | Atendido                                 | SIN-14, SIN-25, SIN-29, SEG-09                         |
| 2   | Depois do primeiro login, o usuário cria, edita e executa treinos sem internet   | Atendido abaixo da tela; falta a jornada | SIN-12, NAV-03, SIN-01, SIN-23, E2E-03                 |
| 3   | Ao reconectar, tudo sincroniza sem perda ou duplicação                           | Atendido                                 | SIN-02, SIN-03, SIN-05, SIN-06, SIN-07, SIN-10, SIN-15 |
| 4   | O usuário cadastra vários ambientes e corrige a lista de equipamentos            | Atendido                                 | AMB-08, AMB-10, AMB-11, AMB-17, AMB-18, SIN-31         |
| 5   | O treino usa apenas o que existe no ambiente escolhido                           | Atendido                                 | AMB-01, AMB-02, AMB-03, AMB-04, AMB-06, GER-02, GER-31 |
| 6   | Quem só tem um colchonete recebe um treino de corpo inteiro e entende os limites | Atendido abaixo da tela; falta a jornada | COB-02, COB-03, COB-04, COB-05, AMB-14, E2E-02         |
| 7   | Quem tem uma academia parcial não recebe aparelhos inexistentes                  | Atendido                                 | AMB-01, AMB-04, GER-02, GER-32                         |
| 8   | É possível adaptar o treino de hoje para outro lugar                             | Atendido abaixo da tela; falta a jornada | EXE-06, EXE-17, E2E-04                                 |
| 9   | Exercícios sem peso evoluem por repetições, tempo ou variações mais difíceis     | Atendido                                 | PRO-13, PRO-14, PRO-15, PRO-16, PRO-17, PRO-33, PRO-37 |

## O que só você pode fazer

Passos que não rodam no CI nem nesta máquina, em ordem, no roteiro de publicação
(`publicacao.md`):

- rodar as jornadas uma vez (mesclar na branch principal ou disparar o workflow `Jornadas`);
- revisão do catálogo por profissional de educação física;
- roteiro manual de acessibilidade com TalkBack e VoiceOver (A11Y-04, `a11y-checklist.md`);
- teste em dois aparelhos com a mesma conta, com uma build de prévia do EAS;
- projeto Supabase real, Auth, variáveis no EAS e as lojas.
