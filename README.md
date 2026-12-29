# Forja — aplicativo

Aplicativo de treino personalizado: o usuário informa seus dados e preferências, recebe um treino
sorteado por regras, edita o que quiser, executa registrando cada série e recebe a indicação de
aumentar, manter ou reduzir a carga.

Este repositório tem o app (React Native + Expo). O banco, as migrações, a RLS e o seed ficam em
[`forja-backend`](https://github.com/JoseEduardoMartins/forja-backend).

> **Estado:** Fase 1 (base) — projeto, tema, navegação, qualidade e CI. As telas ainda são esqueletos.

## Stack

| Camada         | Escolha                                                    |
| -------------- | ---------------------------------------------------------- |
| App            | Expo SDK 58, React Native 0.88, TypeScript 6 (`strict`)    |
| Navegação      | Expo Router (rotas por arquivos em `app/`)                 |
| Dados remotos  | Supabase (Postgres, Auth, RLS) + TanStack Query            |
| Banco local    | `expo-sqlite` + Drizzle ORM (a partir da Fase 4)           |
| Estado de tela | Zustand (a partir da Fase 6)                               |
| Formulários    | React Hook Form + Zod (a partir da Fase 4)                 |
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
- Para o banco local: Docker (veja o `forja-backend`)

## Instalação

```bash
npm install
cp .env.example .env.local   # preencha as variáveis
npm start                    # abre o Metro; leia o QR code com o Expo Go
```

## Variáveis de ambiente

| Variável                        | Descrição                                                 |
| ------------------------------- | --------------------------------------------------------- |
| `EXPO_PUBLIC_SUPABASE_URL`      | URL do projeto Supabase (local: `http://127.0.0.1:54321`) |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` | Chave **pública** (anon/publishable) do Supabase          |

Todas são validadas com Zod em `src/data/remote/env.ts`. **A chave de serviço (`service_role`)
nunca entra no aplicativo**: variáveis `EXPO_PUBLIC_*` vão embutidas no bundle e qualquer pessoa
pode lê-las.

## Scripts

| Comando                 | O que faz                                        |
| ----------------------- | ------------------------------------------------ |
| `npm start`             | Servidor de desenvolvimento (Metro)              |
| `npm run lint`          | ESLint, sem tolerar avisos                       |
| `npm run typecheck`     | `tsc --noEmit`                                   |
| `npm test`              | Testes (Jest)                                    |
| `npm run test:coverage` | Testes com cobertura                             |
| `npm run format`        | Formata com Prettier                             |
| `npm run check`         | Lint + tipos + formatação + testes (igual ao CI) |

O CI (`.github/workflows/ci.yml`) roda lint, tipos, formatação e testes a cada PR.

## Arquitetura

```text
app/                    # rotas do Expo Router (só rotas e layouts)
src/
  domain/               # TypeScript puro: geração, progressão, controles
  features/             # telas, componentes e hooks por funcionalidade
  data/                 # local (SQLite/Drizzle), remote (Supabase), sync
  ui/                   # componentes base e tokens do tema
__tests__/              # testes de telas, rotas e UI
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

### Tema e acessibilidade

- Cores em `src/ui/theme/tokens.ts`, aplicadas como variáveis CSS (`vars()` do NativeWind) e
  usadas como classes (`bg-surface`, `text-muted-foreground`…). Um teste confere o contraste
  mínimo de 4,5:1 (WCAG AA) de todos os pares de texto e fundo, nos dois temas.
- O tema segue o sistema; o Perfil permite fixar claro ou escuro.
- `Button` garante área de toque de 48 dp e rótulo para leitor de tela; o `Text` respeita o
  tamanho de fonte do sistema.

## Build

Os builds usam o EAS Build (`eas.json`): `preview` gera um APK para distribuição interna e
`production` gera os pacotes das lojas.

```bash
npx eas-cli@latest login
npx eas-cli@latest build --profile preview --platform android
```

O identificador do app (`app.forja.mobile` em `app.json`) é provisório e deve ser trocado antes
da primeira publicação.
