# Forja — aplicativo

Aplicativo de treino personalizado: o usuário informa seus dados e preferências, recebe um treino
sorteado por regras, edita o que quiser, executa registrando cada série e recebe a indicação de
aumentar, manter ou reduzir a carga.

Este repositório tem o app (React Native + Expo). O banco, as migrações, a RLS e o seed ficam em
[`forja-backend`](https://github.com/JoseEduardoMartins/forja-backend).

> **Estado:** Fases 1 a 9 concluídas e aprovadas (base, banco, offline e sincronização, domínio, entrada,
> treino, execução, evolução e finalização). Critérios de aceite em
> [`docs/aceite.md`](docs/aceite.md); decisões em [`docs/decisoes.md`](docs/decisoes.md);
> publicação em [`docs/publicacao.md`](docs/publicacao.md).

## Stack

| Camada         | Escolha                                                    |
| -------------- | ---------------------------------------------------------- |
| App            | Expo SDK 58, React Native 0.88, TypeScript 6 (`strict`)    |
| Navegação      | Expo Router (rotas por arquivos em `app/`)                 |
| Dados remotos  | Supabase (Postgres, Auth, RLS) + TanStack Query            |
| Banco local    | `expo-sqlite` + Drizzle ORM                                |
| Estado de tela | Zustand                                                    |
| Formulários    | React Hook Form + Zod                                      |
| Estilo         | NativeWind 4 (Tailwind 3) com tokens de tema claro/escuro  |
| Testes         | Jest (`jest-expo`) + React Native Testing Library; Maestro |
| Qualidade      | ESLint, Prettier, GitHub Actions                           |
| Build          | EAS Build                                                  |

Versões: o Expo SDK fixa React, React Native e os módulos nativos; instale pacotes com
`npx expo install <pacote>` para receber a versão compatível. O TypeScript fica na 6.0 porque o
`typescript-eslint` ainda não aceita a 7, e o Tailwind fica na 3 porque o NativeWind estável (4.2)
depende dele.

## Requisitos

- Node.js 22 e npm
- Para rodar no aparelho: o app Expo Go, ou um emulador Android / simulador iOS
- Para o Supabase local: Docker e o `forja-backend` clonado ao lado deste repositório
  (`../forja-backend`)
- Só para as jornadas fora do CI: Android SDK com emulador, Java 17 e o Maestro

## Instalação

Com o Supabase local (dados fictícios, nada de produção):

```bash
(cd ../forja-backend && npm install && npm run db:start && npm run db:status)
```

```bash
npm install
cp .env.example .env.local   # cole a chave pública (PUBLISHABLE_KEY) mostrada pelo db:status
npm start                    # abre o Metro; leia o QR code com o Expo Go
```

No celular, `127.0.0.1` é o próprio celular: troque o endereço em `.env.local` pelo IP do
computador na rede (`http://192.168.x.x:54321`). No emulador Android, use `http://10.0.2.2:54321`.
Depois do primeiro login, o app funciona sem internet.

## Variáveis de ambiente

| Variável                        | Descrição                                                 |
| ------------------------------- | --------------------------------------------------------- |
| `EXPO_PUBLIC_SUPABASE_URL`      | URL do projeto Supabase (local: `http://127.0.0.1:54321`) |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` | Chave **pública** (anon/publishable) do Supabase          |

Todas são validadas com Zod em `src/data/remote/env.ts`. **A chave de serviço (`service_role`)
nunca entra no aplicativo**: variáveis `EXPO_PUBLIC_*` vão embutidas no bundle e qualquer pessoa
pode lê-las.

## Scripts

| Comando                   | O que faz                                                                                   |
| ------------------------- | ------------------------------------------------------------------------------------------- |
| `npm start`               | Servidor de desenvolvimento (Metro)                                                         |
| `npm run lint`            | ESLint, sem tolerar avisos                                                                  |
| `npm run typecheck`       | Tipos do app e, à parte, dos testes em `tests/`                                             |
| `npm test`                | Todos os testes do Jest                                                                     |
| `npm run test:coverage`   | Testes com cobertura; falha se `src/domain` ficar abaixo de 90% de linhas ou ramos (COV-01) |
| `npm run format`          | Formata com Prettier                                                                        |
| `npm run check`           | Lint + tipos + formatação + testes (igual ao CI)                                            |
| `npm run db:generate`     | Gera a migração do SQLite após mudar o schema                                               |
| `npm run db:check`        | Falha se o schema mudou sem migração gerada                                                 |
| `npm run contracts:copy`  | Copia os contratos do `forja-backend`                                                       |
| `npm run contracts:check` | Confere se a cópia está igual à do backend                                                  |
| `npm run check:bundle`    | Gera o bundle de produção (Android e iOS) e confere o que foi embutido (SEG-07)             |
| `npm run check:matrix`    | Confere a matriz de testes contra os dois repositórios (precisa do `forja-backend` ao lado) |

O CI (`.github/workflows/ci.yml`) roda lint, tipos, formatação e testes a cada PR, e o bundle de
produção com um Supabase fictício: o endereço dado precisa estar lá e não pode haver chave de
serviço, endereço do Supabase local nem a liberação de http das jornadas. A rodada noturna
(`nightly.yml`, 03:00 em São Paulo, ou à mão em Actions) roda as propriedades com 500 casos, o
desempenho e a mutação do domínio; a nota de mutação abaixo de 80% vira um aviso, sem quebrar.

## Testes

Cada regra de negócio tem um código (`CTL-01`, `PRO-12`...) e está na matriz
[`docs/test-matrix.md`](docs/test-matrix.md), com o tipo de teste, o arquivo e a situação. Todo teste
traz o código da regra no nome, então `npx jest -t PRO-12` roda só os testes daquela regra.
`npm run check:matrix` confere a matriz contra os dois repositórios: o resumo, uma linha por regra,
os arquivos apontados e o código em cada teste (MAT-01 a MAT-06). Roda no CI, no job que baixa também
o `forja-backend`.

| Comando                    | O que roda                                                                                                                                             |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `npm run test:unit`        | Unitários e de componente, junto do código em `src/`                                                                                                   |
| `npm run test:integration` | Integração em `tests/integration/`: rotas e SQLite real (better-sqlite3, mesmas migrações)                                                             |
| `npm run test:contract`    | Contratos em `tests/contract/`: camadas, chave de serviço, catálogo, controles e sync                                                                  |
| `npm run test:sync`        | Acesso e sincronização em `tests/sync/`, contra o Supabase local (veja abaixo)                                                                         |
| `npm run test:perf`        | Desempenho do gerador (PERF-01): 500 exercícios em até 500 ms, medido 17 ms; histórico (PERF-02): página com 1.000 sessões em até 50 ms, medido 1,8 ms |
| `npm run test:mutation`    | Mutação em `src/domain` com o Stryker (MUT-01); relatório em `reports/mutation/` e nota com `node scripts/mutation-score.mjs`                          |
| `npm run test:nightly`     | O que roda à noite, menos a mutação: propriedades com 500 casos e desempenho                                                                           |
| `npm run test:e2e`         | Jornadas E2E-01 a E2E-05 do Maestro em `.maestro/` (`--main` só a 1); precisa do Maestro, de um emulador e do Supabase local                           |
| `npm run test:all`         | Todo o Jest, a conferência da matriz e as jornadas                                                                                                     |

Os testes de banco (pgTAP) ficam no `forja-backend` (`npm run test:db`).

`npm test` não usa rede. Os testes de `tests/sync/` falam com o Supabase **local** e recusam qualquer
outro endereço. Para rodá-los, suba o Supabase no `forja-backend` ao lado:

```bash
npx supabase start -x storage-api,realtime,studio,edge-runtime,logflare,vector,postgres-meta,imgproxy
```

O endereço e a chave pública vêm de `npx supabase status` (ou de `SUPABASE_URL`,
`SUPABASE_PUBLISHABLE_KEY` e `MAILPIT_URL`); os usuários são fictícios, criados pelo cadastro normal.
No CI, o workflow `sync.yml` faz o mesmo em PRs que mexem em dados, acesso ou sincronização.

### Jornadas ponta a ponta

As cinco jornadas ficam em `.maestro/` (uma por arquivo; as partes repetidas em `.maestro/common/`)
e rodam no GitHub Actions (`e2e.yml`): a jornada 1 a cada push na `main` e todas toda noite, num
emulador Android com uma build de release que fala com o Supabase local do próprio CI. Depois,
`scripts/e2e-check.mjs` confere no Postgres local o que as jornadas 1 e 3 deixaram.

Nada disso roda no `npm test`, mas `tests/contract/maestro.contract.test.ts` confere em todo PR que
os subfluxos existem e que todo `id` e texto usado nas jornadas existe no app. E
`tests/sync/e2e-check.test.ts` confere a conferência do Postgres com dados de verdade.

Para rodar numa máquina com Android SDK, emulador e Maestro (com o Supabase local no ar):

```bash
FORJA_E2E=1 EXPO_PUBLIC_SUPABASE_URL=http://10.0.2.2:54321 EXPO_PUBLIC_SUPABASE_ANON_KEY=<chave pública de npx supabase status> npx expo prebuild --platform android --no-install
```

```bash
(cd android && ./gradlew assembleRelease) && bash scripts/e2e-android.sh
```

`FORJA_E2E=1` libera http no Android só nessa build (`app.config.js`); as builds do EAS não ligam
isso.

Regras para escrever testes:

- O valor esperado vem dos documentos em `docs/`, nunca do resultado atual do código.
- Relógio, UUID e semente entram como parâmetro; nada de data real, espera fixa ou rede externa.
- Simule só fronteiras (rede, notificações, relógio). Sem snapshots de tela.
- Proibido `skip`, `todo` ou enfraquecer um teste para ele passar.

## Arquitetura

```text
app/                    # rotas do Expo Router (só rotas e layouts)
src/
  domain/               # TypeScript puro: geração, progressão, controles
  features/             # telas, componentes e hooks por funcionalidade
  data/                 # local (SQLite/Drizzle), remote (Supabase), sync
  ui/                   # componentes base e tokens do tema
tests/                  # integração, contrato, sincronização e desempenho (unitários ficam junto do código)
```

Dependências permitidas: `app → features → domain / data / ui`. O ESLint impõe as fronteiras
(`import/no-restricted-paths`):

- `src/domain` não importa nenhuma outra camada, nem React, Expo, Supabase ou Drizzle, e não usa
  `Math.random`, `Date.now` ou `new Date()` sem argumentos: data e aleatoriedade entram como
  parâmetros.
- `src/data` só usa `src/domain`.
- `src/ui` não conhece features, dados nem rotas.
- `features` não importam rotas.

Além das pastas previstas no documento do produto, há `features/auth` (acesso) e `features/today`
(tela Hoje).

### Acesso e sessão

- E-mail e senha pelo Supabase Auth, com a chave pública. Criar conta, entrar e recuperar a senha
  precisam de internet; a recuperação manda um código de 6 números por e-mail, digitado no app.
- A sessão fica inteira no armazenamento seguro (`expo-secure-store`), em pedaços de até 1.800 bytes
  (`src/data/auth/chunked-storage.ts`), porque o sistema pode recusar valores maiores.
- A **conta local** (só o id do último usuário, também no armazenamento seguro) é o que abre o app:
  com token vencido e sem internet, os dados do aparelho continuam acessíveis. Ao voltar a
  internet, a sessão é renovada; se o servidor recusar, o app pede login e não apaga nada.
- Rotas: sem conta, só as telas de acesso; com conta, o app (`Stack.Protected` em `app/_layout.tsx`).

### Banco local

- `src/data/local/schema.ts` é o schema Drizzle. As 22 tabelas sincronizadas têm exatamente as
  colunas do Postgres; os CHECK dos controles são os mesmos. Datas e UUIDs ficam como texto,
  booleanos como 0/1, `jsonb` e listas como JSON.
- Também há `sync_outbox` (fila de envio), `sync_cursors` (um cursor por tabela) e `local_meta`.
- As migrações saem do `drizzle-kit` em `src/data/local/migrations/`. O app aplica a versão
  embutida (`migrations.js`); os testes aplicam os mesmos `.sql` num SQLite real em memória.
  Depois de mudar o schema, rode `npm run db:generate`; o CI roda `db:check`.
- Um banco por usuário (`forja-<id>.db`), para nunca misturar contas no mesmo aparelho.
- Contratos copiados do `forja-backend`, cada um com hash conferido nos testes:
  `src/data/local/catalog.json` (catálogo embutido, com os mesmos IDs do servidor),
  `src/data/sync/sync-tables.json` (tabelas e colunas sincronizadas) e
  `tests/contract/fixtures/controls-cases.json` (casos aceitos e recusados dos controles). Ao mudar o
  backend, rode `npm run contracts:copy` com o `forja-backend` ao lado (ou em `FORJA_BACKEND_DIR`).

### Repositórios e fila de envio

- As telas só falam com os repositórios de `src/data/repositories/` (perfil, preferências, medidas,
  ambientes, triagem, limitações, plano e treinos, favoritos e bloqueios). Cada gravação roda em uma transação que grava a linha **e** põe o item em
  `sync_outbox`: os dois entram juntos ou nenhum entra (`write` em `src/data/local/context.ts`).
- O repositório confere as mesmas regras do Postgres antes de gravar, para nada ficar bloqueado na
  fila por uma regra conhecida. Um ambiente padrão só: marcar outro desmarca o anterior na mesma
  transação, e excluir o padrão passa o padrão para o primeiro que sobra, pelo nome.
- `plans.ts` grava o plano aceito arquivando o anterior e edita os exercícios do treino (adicionar,
  trocar, remover e desfazer com novo id, duplicar, reordenar), recalculando o tempo do dia.
  `generation-input.ts` monta a entrada do gerador com o que está no aparelho.
- Gerar o treino: Hoje e Meu treino oferecem "Gerar meu treino", que abre a prévia
  (`app/plan-preview.tsx`) com os dias, o tempo estimado, os avisos e a cobertura. Nada é gravado
  até "Usar este plano"; "Gerar outro" sorteia com nova semente. Com a triagem bloqueando, só
  "Montar meu treino" (plano manual).
- Editar o treino: em Meu treino cada exercício tem "Editar" (séries, faixas, carga, descanso,
  notas, controles e trava, em `app/workout-exercise/[id].tsx`), "Subir", "Descer", "Trocar",
  "Duplicar" e "Remover" (com "Desfazer" por 10 s). "Adicionar exercício" (`app/workout-add/`)
  mostra só o que é possível no ambiente do dia. Tudo grava na hora e vai para a fila.
- Testes de tela com `renderRouter`: ele liga os temporizadores falsos do Jest. Para o relógio do
  app, use `data.timers.advance` (de `fakeDataRuntime`), não `jest.advanceTimersByTime`.
- Catálogo (`app/catalog/`): em Meu treino, "Ver catálogo de exercícios". Busca, filtros por
  músculo, padrão e ambiente; no detalhe, favoritar, bloquear e, nos exercícios próprios, editar e
  excluir (desativa). Criar e editar o próprio em `app/custom-exercise/[id].tsx` ('new' cria).
- Ambiente do dia (`app/workout-environment/[workoutId].tsx`): em Meu treino, "Trocar ambiente".
  `dayChanges` (domínio) diz o que fica, troca ou sai; `plans.changeWorkoutEnvironment` grava o
  ambiente e os exercícios numa transação. Salvar os equipamentos de um ambiente com treinos mostra
  a mesma revisão antes (`proposeEnvironmentImpact`).
- Sessões (`src/data/repositories/sessions.ts`): `start` copia o treino e o ambiente (e aceita as
  trocas de "Treinar em outro lugar hoje", sem mudar o plano); `recordSet` grava cada série na hora
  e recebe o número da série, para o toque duplo não duplicar. A cópia da prescrição fica no formato
  que o banco confere (`src/domain/tracking/snapshot.ts`), com a origem do exercício.
- Hoje (`src/features/today/`): o próximo treino com "Começar", outro dia à escolha e "Treinar em
  outro lugar hoje" (`app/session-elsewhere/[workoutId].tsx`, revisa as trocas antes). Com sessão
  em andamento, "Continuar"; com duas (vindas de dois aparelhos), concluir ou descartar até sobrar
  uma. A sessão abre em `app/session/[id].tsx`.
- Execução (`src/features/session/`): a série atual vem preenchida e mostra só os campos dos
  controles ligados; cada série é gravada ao concluir. Os cronômetros da série e do descanso ficam
  num estado fora da tela (`timers.ts`, zustand, só na memória). Vibrar e o aviso do fim do
  descanso ficam atrás de `device.ts` (expo-haptics e expo-notifications); nos testes entra
  `tests/support/fake-session-device.ts`. O aviso tem só o texto "Descanso encerrado".
- Durante a sessão: "Pular" (a marca fica na cópia da prescrição, chave `skipped`), "Trocar" (só
  sem série feita, no ambiente copiado ao começar, `exercises.ts`), "Ajustar"
  (`app/session-exercise/[id].tsx`, sem mudar os controles), "Adicionar exercício"
  (`app/session-add/[id].tsx`) e "Corrigir" nas séries feitas; esforço e dor ao terminar as séries.
- Concluir (`src/data/repositories/session-end.ts`): `preview` lista o que pode ir para o treino
  (regra em `src/domain/tracking/plan-changes.ts`) e `finish` grava no plano só o confirmado, junto
  com a sessão concluída, numa transação (`writeTogether`).
- Sugestões (`src/data/repositories/suggestions.ts`): `finish` cria as sugestões na mesma transação
  (`createSessionSuggestions`), comparando com o treino já atualizado. `pending` é o que vai para
  Hoje (sem "manter"), `forSession` o resumo. `accept` (com valor, "Ajustar valor") grava o treino e
  a situação juntos; treino mudado recusa com `STALE_MESSAGE` e marca como ignorada. A troca por dor
  vai por `acceptSwap`. O texto do motivo fica guardado na coluna `message`.
- Histórico (`src/data/repositories/history.ts`): `page` em páginas de 20 pelo cursor
  (`startedAt`, `id`) e pelo índice `workout_sessions_user_started`; `trainedDays` no fuso de São
  Paulo; `detail` com o resumo e os recordes; `series` para o gráfico.
- Resumo e sugestões na tela: "Concluir" abre `app/session-summary/[id].tsx` (duração, séries,
  recordes e as sugestões da sessão, inclusive "manter"); "Fechar" volta para Hoje. O cartão
  (`src/features/history/SuggestionCard.tsx`) tem Aceitar, Ajustar valor e Ignorar; a troca por
  dor abre Meu treino com `?swap=<exercício do treino>&suggestion=<id>&at=<agora>` (o `at` faz
  cada toque abrir a proposta de novo). Hoje lista `suggestions.pending()`.
- Telas do histórico: a aba `app/(tabs)/history.tsx` tem o calendário (`HistoryCalendar`, grade em
  `src/domain/time/calendar.ts`, sem `Date`) e a lista com "Carregar mais"; o detalhe fica em
  `app/history-session/[id].tsx` e a evolução de um exercício em `app/history-exercise/[id].tsx`.
  O gráfico (`ExerciseChart`, com `react-native-svg`) é uma imagem só para o leitor de tela, com a
  descrição de `src/features/history/chart.ts`; os valores vêm também em lista de texto.
- Perfil e privacidade: "Editar dados" (`app/profile-data.tsx`) e "Editar preferências"
  (`app/preferences.tsx`) gravam pelo `profileEditor` (`src/data/repositories/profile-edit.ts`):
  peso novo vira medida nova e, sem mudança, nada vai para a fila. "Exportar meus dados" monta o
  JSON em `src/data/repositories/export.ts` (toda tabela do contrato de sincronização com dono, sem
  o catálogo global nem a fila) e compartilha por `expo-sharing`; o arquivo fica em
  `cache/exportacoes/` e é apagado ao sair ou excluir a conta. "Excluir conta"
  (`app/delete-account.tsx`) chama a RPC `delete_my_account`, só com internet.
- Registros (`src/data/logger.ts`): a única saída para o console; cada evento tem nome fixo e só
  campos curtos da lista (`code`, `table`, `kind`, `count`, `attempt`). Nada pessoal, de saúde ou
  token; nada sai do aparelho. Um teste de contrato recusa `console` em outro arquivo.
- Acessibilidade e estados: toda tela usa o `Screen`, que sempre rola (decisão 159). Não use
  `numberOfLines`, tamanho de fonte fixo nem altura fixa em caixa com texto: o teste
  `tests/contract/accessibility.contract.test.ts` recusa, e também `Pressable` sem `min-h-12` e cor de
  texto abaixo de 4,5:1. Abas e telas da execução começam com `<OfflineNotice />` (decisão 158); as
  telas de acesso usam `online` do `useAuth()`. O roteiro manual com TalkBack, VoiceOver e fonte no
  máximo está em `docs/a11y-checklist.md`.
- Rota nova precisa do tipo gerado pelo Expo Router (`.expo/types/router.d.ts`, fora do git):
  rode `npx expo start` uma vez, ou o `tsc` recusa o caminho.
- Migrações locais: `npm run db:generate` cria a próxima a partir do schema. Coluna obrigatória nova
  precisa de valor padrão no SQL (o SQLite não aceita sem), como na `0001_evolution.sql`.
- Cronômetros (`src/domain/tracking/timer.ts`) são calculados pelo horário: guarde o estado e leia
  com o `now` do runtime; nada conta em memória.
- Na fila, `rowId` é a chave em JSON (`["id"]`), não o id puro: compare com `rowId(tabela, linha)`.
- Em teste de tela, volte entre telas pelos botões (Fechar, Voltar), não por `router.navigate`:
  ele pode montar a tela de novo e esconder um dado velho.
- `catalog.domainCatalog()` lê do SQLite o catálogo global no formato do domínio, para o resumo do
  ambiente e o gerador; `environmentTemplates()` traz os cinco modelos.
- Excluir preenche `deleted_at` e põe `delete` na fila; a linha só some quando o servidor confirmar.
- `src/data/sync/tables.ts` converte entre o SQLite (propriedades do Drizzle) e o servidor (nomes de
  coluna), sempre pelo contrato `sync-tables.json`. O envio leva só as colunas permitidas, sem dono
  nem `updated_at`, que o servidor define.
- Relógio e gerador de ids entram pelo contexto (`LocalContext`), para os testes serem
  determinísticos (`tests/builders/local-context.ts`).

### Sincronizador

`src/data/sync/engine.ts` é o único módulo que troca dados de treino com o Supabase, só pelas RPCs
`sync_push` e `sync_pull` (`transport.ts`). Cada `sync()` envia a fila e depois recebe as tabelas;
chamadas durante uma sincronização em andamento recebem o mesmo resultado.

- **Envio** (`push.ts`): lotes de 100, na ordem de gravação. `applied`, `duplicate` e `superseded`
  tiram o item da fila; `superseded` (exclusão venceu) marca a linha como excluída e recebe a
  tabela do início, para trazer a versão do servidor. `rejected` bloqueia o item; os itens da mesma
  linha e os que apontam para ela (chaves estrangeiras do schema) esperam, o resto segue.
- **Recebimento** (`pull.ts`): páginas de 200, pais antes dos filhos, um cursor por tabela. A cada
  ciclo o cursor volta 5 min. Página e cursor entram na mesma transação; linha com envio na fila
  não é sobrescrita.
- **Falhas**: sem rede, espera 2 s, 4 s, 8 s… até 5 min (`backoff.ts`), e "Sincronizar agora"
  passa na frente. Sessão recusada para a sincronização sem contar falha nem mexer na fila.
- Os testes de `tests/sync/` usam dois aparelhos (dois SQLite e duas sessões da mesma conta) contra
  o Supabase local. O de convergência roda 25 casos (`SYNC_CONVERGENCE_RUNS` muda o número). Um teste
  publica uma versão nova do catálogo direto no banco **local** (`psql` em `DB_URL`), o que o app
  não consegue fazer.

### Sincronização no app

`LocalDataProvider` abre o banco da conta (um arquivo por usuário), aplica o catálogo embutido e
liga o sincronizador aos gatilhos de `scheduler.ts`: abrir o app, voltar ao primeiro plano, volta
da internet (passa na frente da espera), 3 s depois de uma gravação e "Sincronizar agora". Nada
roda em segundo plano. A tela Hoje mostra o estado (Sincronizado, Salvo neste aparelho,
Sincronizando, Precisa de atenção); o Perfil mostra a última sincronização, as pendências, os itens
recusados e o fluxo de sair, que avisa das alterações não enviadas, oferece sincronizar e só apaga
o banco do aparelho com confirmação.

Nos testes de tela, `tests/support/fake-data-runtime.ts` dá um SQLite real em memória por conta e
um servidor simulado. O `renderRouter` liga os temporizadores falsos do Jest: para esperar a
sincronização, esvazie as promessas (veja `settle()` em `tests/integration/sync-screens.test.tsx`).

### Domínio

`src/domain` é TypeScript puro, sem banco nem tela: recebe objetos simples e devolve resultados.

- `generator/config.ts` guarda todos os números do gerador, com a versão (`forja-gen/1`). Mudar
  qualquer número exige uma versão nova e a impressão digital dela em
  `tests/contract/generator-config.contract.test.ts`; outro teste recusa números soltos na lógica.
- `random/seeded.ts`: sorteio reproduzível (cyrb128 + sfc32). Nada de `Math.random` no domínio.
- `tracking/`: tempo de execução e texto dos controles ("3 × 8–12, 40 kg"); `generator/estimate.ts`:
  tempo estimado do treino.
- `environment/`: o que o ambiente permite (combinações alternativas, quantidade, espaço, impacto,
  improvisados só confirmados), de onde vem a carga, modelos de ambiente e o resumo do cadastro
  com até 3 equipamentos que mais ampliariam as opções. `environment/form.ts`: o estado do
  cadastro (modelo, marcar e desmarcar, objetos da casa só com confirmação, pesos digitados). `generator/coverage.ts`: pontos da semana
  e cobertura dos 11 grupos, com motivo e sugestão.
- `generator/generate.ts`: `generateWorkoutPlan(input, catalog, seed)`. Filtro obrigatório,
  divisão viável, vagas, pontuação, sorteio com semente, prescrição, carga inicial, ajuste ao tempo
  e avisos de cobertura. Mesma entrada, catálogo, semente e versão dão o mesmo plano. A geração é
  recusada sem triagem ou com liberação médica pendente. `generator/swap.ts`: "trocar exercício".
  Exercícios travados entram por `input.locked`.
- `generator/adapt.ts`: `adaptWorkout` ("treinar em outro lugar hoje") mantém o que dá para fazer e
  troca o resto por mesma família, mesmo padrão e músculo, mesmo músculo, ou omite com aviso.
  `environmentImpact` aponta os treinos afetados ao editar um ambiente. Nada muda o plano.
- `progression/`: `suggestProgression(prescription, recentSessions, options)` aplica a primeira regra
  que servir (dor, dados insuficientes, reduzir, aumentar, manter) sobre as sessões seguidas com os
  mesmos controles e a mesma carga. Carga pelos pesos do ambiente, sem passar do máximo; sem carga,
  repetições, tempo e variações da família. Toda sugestão traz o motivo em texto.
  `applySuggestion` aplica a sugestão aceita com valores absolutos. Versão em `progression/config.ts`.
  `progression/adjust.ts`: os valores que "Ajustar valor" aceita (pesos do ambiente até o máximo,
  ou o passo; inteiros nos limites) e `suggestionFit`, que diz se a sugestão ainda cabe no treino,
  já foi aplicada ou ficou velha.
- `tracking/metrics.ts`: a métrica de cada exercício (maior carga, menor ajuda, melhor série, maior
  tempo, tempo total no cardio) e os pontos do gráfico. `tracking/summary.ts`: duração, séries e
  recordes da sessão.
- `controls/schema.ts`: as regras dos controles em Zod, conferidas com a mesma tabela de casos do
  Postgres e do SQLite. `profile/`: preferências (Zod), IMC, triagem e idade.
- `profile/age.ts` e `time/dates.ts`: idade em anos completos e datas no fuso de São Paulo.
- Os testes usam os criadores de `tests/builders/domain.ts`, `generator.ts` e `arbitraries.ts`. Os
  testes de propriedades rodam 100 casos; `FORJA_PROPERTY_RUNS=500` aumenta.

### Tema e acessibilidade

- Cores em `src/ui/theme/tokens.ts`, aplicadas como variáveis CSS (`vars()` do NativeWind) e
  usadas como classes (`bg-surface`, `text-muted-foreground`…). Um teste confere o contraste
  mínimo de 4,5:1 (WCAG AA) de todos os pares de texto e fundo, nos dois temas.
- O tema segue o sistema; o Perfil permite fixar claro ou escuro.
- `Button` garante área de toque de 48 dp e rótulo para leitor de tela; o `Text` respeita o
  tamanho de fonte do sistema.

## Build

Os builds usam o EAS Build (`eas.json`), na conta Expo do dono do projeto (decisão 157):

| Perfil       | Ambiente do EAS | Gera                                     |
| ------------ | --------------- | ---------------------------------------- |
| `preview`    | `preview`       | APK para distribuição interna            |
| `production` | `production`    | Pacotes das lojas, com versão automática |

Cada ambiente do EAS guarda `EXPO_PUBLIC_SUPABASE_URL` e `EXPO_PUBLIC_SUPABASE_ANON_KEY` do
projeto Supabase real (a chave **pública**). Nada disso fica no repositório. Numa build do EAS, o
`app.config.js` confere as variáveis antes de começar (SEG-13, `plugins/release-env.js`): exige
https, recusa endereço local ou de teste, a chave de serviço, variável `EXPO_PUBLIC_` de serviço ou
segredo e `FORJA_E2E=1`.

```bash
npx eas-cli@latest login
```

```bash
npx eas-cli@latest build --profile preview --platform android
```

O passo a passo completo (projeto Supabase, Auth, variáveis, migrações, testes manuais e lojas)
está em [`docs/publicacao.md`](docs/publicacao.md). O identificador do app (`app.forja.mobile` em
`app.json`) é provisório e deve ser trocado antes da primeira publicação.
