# Roteiro de publicação

O que fazer, em ordem, para publicar uma versão do Forja. Os passos marcados com **(você)**
dependem da sua conta Expo, do projeto Supabase real ou de aparelhos, e não rodam no CI nem nesta
máquina. Os testes nunca conectam ao Supabase de produção.

## 1. Antes da primeira publicação (uma vez)

1. **(você)** Revisão do catálogo por profissional de educação física (instruções, músculos,
   dificuldade, impacto, contraindicações e controles padrão). O catálogo não vai para as lojas
   antes dela (`forja-backend/README.md`, "Catálogo de exercícios").
2. **(você)** Trocar o identificador provisório `app.forja.mobile` em `app.json`
   (`android.package` e `ios.bundleIdentifier`) pelo definitivo. Depois de publicado, ele não muda.
3. **(você)** Criar o projeto no Supabase e ligar o `forja-backend` a ele:
   `npx supabase link --project-ref <ref>`.
4. **(você)** Configurar o Auth do projeto igual ao `supabase/config.jsonc`:
   - cadastro ligado e **confirmação de e-mail desligada** (o app entra direto depois de criar a
     conta, NAV-03);
   - senha com no mínimo 8 caracteres;
   - código de 6 números, válido por 1 hora;
   - modelo do e-mail de recuperação com o código: `supabase/templates/recovery.html`;
   - SMTP próprio (o envio padrão do Supabase tem limite baixo e não serve para produção).
5. **(você)** Criar o projeto no Expo e ligar o app: `npx eas-cli@latest init`.
6. **(você)** Criar as variáveis em cada ambiente do EAS (`preview` e `production`), só com a
   chave **pública** (publishable/anon). A chave de serviço nunca vai para o EAS:

   ```bash
   npx eas-cli@latest env:set --environment production --name EXPO_PUBLIC_SUPABASE_URL --value https://<ref>.supabase.co --visibility plaintext
   ```

   ```bash
   npx eas-cli@latest env:set --environment production --name EXPO_PUBLIC_SUPABASE_ANON_KEY --value <chave pública> --visibility plaintext
   ```

   Repita com `--environment preview`, de preferência apontando para um segundo projeto
   Supabase de teste. Se uma variável faltar ou estiver errada, a build para logo no começo
   (SEG-13, `plugins/release-env.js`): exige https, recusa endereço local ou de teste, recusa a
   chave de serviço e a liberação de http das jornadas.

## 2. Antes de cada publicação

1. Todos os workflows verdes na `main`: CI (lint, tipos, testes, bundle de produção), Banco
   (migrações do zero e da versão anterior com dados, pgTAP), Acesso e sincronização e a rodada
   noturna com as jornadas.
2. Matriz (`docs/test-matrix.md`) sem regra P0 fora de `coberto`, a não ser as que dependem dos
   passos abaixo.
3. **(você)** Aplicar as migrações novas e o catálogo no projeto real, no `forja-backend`. Na CLI
   3.x o `db push` vai para o banco local se faltar `--remote`. Confira antes com `--dry-run`:

   ```bash
   npx supabase db push --remote --include-seed --dry-run
   ```

   ```bash
   npx supabase db push --remote --include-seed
   ```

   O seed do catálogo é idempotente (CAT-07). Migração já publicada nunca é editada: o teste de
   atualização recusa.

4. **(você)** Build de prévia e instalação em dois aparelhos:
   `npx eas-cli@latest build --profile preview --platform android` (e `ios`).
5. **(você)** Roteiro manual de acessibilidade (`docs/a11y-checklist.md`) com TalkBack e VoiceOver
   e a fonte no máximo (A11Y-04).
6. **(você)** Teste nos dois aparelhos com a mesma conta: criar ambiente, gerar e concluir um treino
   sem internet num deles, reconectar e conferir tudo no outro; exportar os dados; excluir uma
   conta de teste.

## 3. Publicar

1. **(você)** `npx eas-cli@latest build --profile production --platform all`.
2. **(você)** `npx eas-cli@latest submit --profile production --platform android` (e `ios`).
3. **(você)** Nas lojas, declarar a coleta de dados de saúde (triagem, limitações, dor) e o uso só
   para montar o treino, com o link da política de privacidade. Os dados podem ser exportados e a
   conta excluída pelo próprio app (Perfil → Privacidade).

## 4. Depois de publicar

1. Trocar o commit em `forja-backend/supabase/upgrade/previous-release` pelo commit publicado do
   `forja-backend`, para que o teste de atualização parta sempre da versão que está nas lojas
   (decisão 167).
2. Registrar a versão publicada (número da loja e commits dos dois repositórios) na descrição da
   release do GitHub.
