# Prompt: aplicativo de treino personalizado
 
Você é um engenheiro de software sênior, especialista em React Native, TypeScript e PostgreSQL. Construa o aplicativo descrito abaixo.
 
**Como trabalhar**
 
- Siga as fases da seção 12, uma por vez. Ao fim de cada fase, rode lint, checagem de tipos e testes, resuma o que foi feito e espere minha aprovação.
- As decisões deste documento já estão tomadas. Se encontrar uma contradição ou um problema sério, avise antes de mudar.
- Não crie funcionalidades fora do escopo.
- Use as versões estáveis atuais das bibliotecas e consulte a documentação oficial em vez de confiar na memória.
- Interface em português do Brasil. Código, tabelas e colunas em inglês.
 
---
 
## 1. Visão do produto
 
O usuário informa seus dados e preferências, recebe um treino sorteado de forma inteligente, edita o que quiser, executa o treino registrando cada série e recebe a indicação de aumentar, manter ou reduzir a carga.
 
**Escopo do MVP**
 
1. Cadastro, login e questionário inicial.
2. Geração de treino aleatório respeitando perfil e preferências.
3. Edição completa do treino.
4. Execução com controle opcional de repetições, tempo e carga.
5. Indicação de progressão por exercício.
6. Histórico e evolução.
 
**Fora do MVP:** rede social, área do personal trainer, dieta, pagamentos, relógios inteligentes, vídeos próprios, séries em pirâmide, bi-set, circuito e geração por IA generativa.
 
---
 
## 2. Regra central: controles opcionais
 
Todo exercício tem **séries**. Além disso, há três controles independentes, cada um ligado ou desligado:
 
| Controle | Campo | Unidade |
|---|---|---|
| Repetições | `tracks_reps` | número |
| Tempo | `tracks_time` | segundos |
| Carga | `tracks_load` | kg |
 
| Exercício | Repetições | Tempo | Carga | Exemplo exibido |
|---|:-:|:-:|:-:|---|
| Supino | sim | não | sim | 3 × 8–12, 40 kg |
| Prancha | sim | sim | não | 3 × 4 repetições de 20 s |
| Flexão | sim | não | não | 3 × 10–15 |
| Bicicleta | não | sim | não | 1 × 15 min |
| Caminhada do fazendeiro | não | sim | sim | 3 × 40 s, 20 kg |
 
**Regras**
 
- Pelo menos repetições ou tempo deve estar ligado. Só carga é inválido.
- Se repetições e tempo estiverem ligados, o tempo vale **por repetição**. Se só tempo estiver ligado, vale **por série**.
- O catálogo define o padrão do exercício. O usuário pode ligar ou desligar cada controle no próprio treino, sem alterar o catálogo.
- Controle desligado não aparece na tela, não é exigido e é gravado como `NULL`, nunca como `0`.
- `load_mode` define o significado da carga: `total`, `per_side` (cada halter ou lado), `added` (peso extra no corpo) ou `assisted` (ajuda da máquina).
- Essas regras devem existir na validação do app **e** em `CHECK` no banco.
 
---
 
## 3. Tecnologias
 
| Camada | Escolha | Motivo |
|---|---|---|
| App | React Native com Expo e TypeScript `strict` | Android e iOS com um só código |
| Navegação | Expo Router | Rotas por arquivos |
| Backend | Supabase (Postgres, Auth, Row Level Security) | Evita manter uma API própria no MVP |
| Dados remotos | TanStack Query | Cache, repetição e estados de carregamento |
| Banco local | `expo-sqlite` com Drizzle ORM | Treinar sem internet |
| Estado de tela | Zustand | Cronômetro e sessão ativa |
| Formulários | React Hook Form e Zod | Validação tipada e reaproveitável |
| Estilo | NativeWind com tokens de tema | Consistência, temas claro e escuro |
| Avisos | `expo-notifications`, `expo-haptics` | Fim do descanso |
| Testes | Jest, React Native Testing Library, pgTAP, Maestro | Domínio, telas, banco e fluxo completo |
| Qualidade | ESLint, Prettier, GitHub Actions | Verificação a cada PR |
| Build | EAS Build | Publicação nas lojas |
 
---
 
## 4. Decisões de arquitetura
 
1. **Domínio isolado.** Geração e progressão são funções TypeScript puras, sem React, rede, banco ou relógio global. Data e aleatoriedade entram como parâmetros.
2. **Algoritmo de regras, sem IA.** Resultado previsível, testável, gratuito e disponível offline.
3. **Aleatoriedade com semente.** A mesma entrada, semente, catálogo e versão do algoritmo gera o mesmo treino. Salve `seed`, `generator_version` e `generation_input`.
4. **Offline-first.** A tela lê e grava no SQLite. Cada gravação local e seu item na fila `sync_outbox` ocorrem na mesma transação.
5. **Sincronização.** IDs são UUIDs criados no aparelho, e os envios são `upsert` idempotentes, em ordem de dependência. Conflitos: vence o `updated_at` mais recente. Exclusões usam `deleted_at`.
6. **Histórico imutável.** A sessão copia nome, controles e metas do exercício ao iniciar. Editar o treino depois nunca altera o passado.
7. **Sugestão não altera sozinha.** A progressão só muda o treino quando o usuário aceita.
8. **Segurança no banco.** RLS em todas as tabelas. O app usa somente a chave pública; a chave de serviço nunca entra no aplicativo.
9. **Unidades.** Banco em kg, cm e segundos; datas em UTC. A interface formata para o usuário.
 
### Estrutura de pastas
 
```text
app/                    # rotas do Expo Router
src/
  domain/               # TypeScript puro
    generator/
    progression/
    tracking/
  features/             # telas, componentes e hooks por funcionalidade
    onboarding/  workouts/  session/  history/  profile/
  data/
    local/              # schema Drizzle, migrações, repositórios
    remote/             # cliente Supabase
    sync/               # fila e reconciliação
  ui/                   # componentes e tokens
supabase/
  migrations/  seed/  tests/
```
 
Dependências permitidas: `app → features → domain/data/ui`. O `domain` não importa nenhuma outra camada.
 
---
 
## 5. Entidades e relacionamentos
 
```mermaid
erDiagram
  USERS ||--|| PROFILES : possui
  USERS ||--|| TRAINING_PREFERENCES : define
  USERS ||--o{ HEALTH_SCREENINGS : responde
  USERS ||--o{ BODY_MEASUREMENTS : registra
  USERS ||--o{ USER_EQUIPMENT : tem
  EQUIPMENT ||--o{ USER_EQUIPMENT : disponivel
  USERS ||--o{ USER_LIMITATIONS : informa
  USERS ||--o{ USER_EXERCISE_PREFERENCES : escolhe
  EXERCISES ||--o{ USER_EXERCISE_PREFERENCES : recebe
  USERS |o--o{ EXERCISES : cria
  EXERCISES ||--|{ EXERCISE_MUSCLES : trabalha
  MUSCLE_GROUPS ||--o{ EXERCISE_MUSCLES : participa
  EXERCISES ||--o{ EXERCISE_EQUIPMENT : exige
  EQUIPMENT ||--o{ EXERCISE_EQUIPMENT : usado
  EXERCISES ||--o{ EXERCISE_CONTRAINDICATIONS : evita
  USERS ||--o{ WORKOUT_PLANS : possui
  WORKOUT_PLANS ||--|{ WORKOUTS : contem
  WORKOUTS ||--o{ WORKOUT_EXERCISES : contem
  EXERCISES ||--o{ WORKOUT_EXERCISES : prescrito
  USERS ||--o{ WORKOUT_SESSIONS : executa
  WORKOUTS |o--o{ WORKOUT_SESSIONS : origina
  WORKOUT_SESSIONS ||--|{ SESSION_EXERCISES : contem
  EXERCISES ||--o{ SESSION_EXERCISES : referencia
  WORKOUT_EXERCISES |o--o{ SESSION_EXERCISES : origina
  SESSION_EXERCISES ||--o{ SESSION_SETS : registra
  WORKOUT_EXERCISES ||--o{ PROGRESSION_SUGGESTIONS : recebe
  SESSION_EXERCISES ||--o| PROGRESSION_SUGGESTIONS : fundamenta
```
 
### Campos principais
 
`USERS` é `auth.users`, do Supabase. Todas as tabelas de dados do usuário têm `user_id`, `created_at`, `updated_at` e `deleted_at`. Salvo quando a chave for composta, use `id uuid`.
 
**Usuário**
 
- `profiles`: `user_id` (PK), `name`, `birth_date`, `height_cm`, `sex` (opcional), `experience_level` (`beginner`, `intermediate`, `advanced`), `onboarding_completed_at`
- `body_measurements`: `weight_kg`, `measured_at`. O peso atual é o registro mais recente.
- `training_preferences`: `user_id` (PK), `goal` (`strength`, `hypertrophy`, `endurance`, `weight_loss`, `general_health`), `days_per_week` (1–6), `session_minutes` (20–120), `location` (`gym`, `home`, `outdoor`), `priority_muscle_ids`
- `user_equipment`: PK (`user_id`, `equipment_id`), `load_step_kg` (menor aumento disponível, opcional)
- `user_limitations`: `body_area` (`shoulder`, `elbow`, `wrist`, `neck`, `lower_back`, `hip`, `knee`, `ankle`), `notes`
- `user_exercise_preferences`: PK (`user_id`, `exercise_id`), `preference` (`favorite`, `blocked`)
- `health_screenings`: `answers` (jsonb), `needs_clearance`, `clearance_confirmed_at`, `consent_version`, `consented_at`
 
**Catálogo**
 
- `muscle_groups`: `slug`, `name`
- `equipment`: `slug`, `name`, `default_load_step_kg`
- `exercises`: `owner_id` (`NULL` = catálogo global), `name`, `instructions`, `movement_pattern` (`squat`, `hinge`, `lunge`, `horizontal_push`, `vertical_push`, `horizontal_pull`, `vertical_pull`, `isolation`, `core`, `cardio`, `mobility`), `difficulty` (1–3), `impact` (`low`, `medium`, `high`), `is_compound`, `is_unilateral`, `tracks_reps`, `tracks_time`, `tracks_load`, `load_mode`, `is_active`
- `exercise_muscles`: PK (`exercise_id`, `muscle_group_id`), `role` (`primary`, `secondary`)
- `exercise_equipment`: PK (`exercise_id`, `equipment_id`). Todos os itens listados são necessários.
- `exercise_contraindications`: PK (`exercise_id`, `body_area`)
 
**Planejamento**
 
- `workout_plans`: `name`, `status` (`active`, `archived`), `source` (`generated`, `manual`), `seed`, `generator_version`, `generation_input` (jsonb)
- `workouts`: `plan_id`, `name`, `position`, `estimated_minutes`
- `workout_exercises`: `workout_id`, `exercise_id`, `position`, `sets`, `tracks_reps`, `tracks_time`, `tracks_load`, `load_mode`, `reps_min`, `reps_max`, `duration_min_s`, `duration_max_s`, `target_load_kg`, `rest_s`, `notes`, `is_locked`
 
**Execução**
 
- `workout_sessions`: `workout_id` (opcional), `workout_name_snapshot`, `status` (`in_progress`, `completed`, `abandoned`), `started_at`, `finished_at`, `notes`
- `session_exercises`: `session_id`, `exercise_id`, `workout_exercise_id` (opcional), `exercise_name_snapshot`, `position`, `prescription_snapshot` (jsonb com controles, faixas, carga, séries e descanso), `effort` (`easy`, `right`, `hard`, opcional), `had_pain`
- `session_sets`: `session_exercise_id`, `set_number`, `is_warmup`, `reps`, `duration_s`, `load_kg`, `completed_at`
- `progression_suggestions`: `workout_exercise_id`, `session_exercise_id` (único), `action` (`increase`, `maintain`, `decrease`, `swap`), `variable` (`load`, `reps`, `time`, opcional), `current_value`, `suggested_value`, `reason_code`, `status` (`pending`, `accepted`, `dismissed`), `algorithm_version`
 
### Integridade
 
- Só um plano `active` e uma sessão `in_progress` por usuário: índices únicos parciais.
- Validar mínimo ≤ máximo, séries entre 1 e 10 e valores não negativos.
- Em `workout_exercises`, faixas de repetições e tempo são obrigatórias quando o controle está ligado e `NULL` quando desligado. `target_load_kg` pode ficar vazio mesmo com carga ligada.
- `session_sets` valida os valores preenchidos conforme `prescription_snapshot`.
- Chaves estrangeiras compostas com `user_id` impedem que uma linha aponte para dados de outro usuário.
- Excluir um treino não apaga sessões. Excluir a conta apaga todos os dados do usuário.
- Exercício com histórico é desativado, não apagado.
- Criar índices para chaves estrangeiras, `(user_id, updated_at)` e `(user_id, started_at desc)`.
 
### RLS
 
- Tabelas do usuário: leitura e escrita somente quando `user_id = auth.uid()`.
- `exercises`: leitura dos globais e dos próprios; escrita somente dos próprios.
- Tabelas ligadas a exercícios seguem o dono do exercício.
- `equipment` e `muscle_groups`: somente leitura para usuários autenticados.
- Testar com dois usuários que nenhum acessa dados do outro.
 
---
 
## 6. Gerador de treino
 
```ts
generateWorkoutPlan(input: GeneratorInput, catalog: Exercise[], seed: string): GeneratedPlan
```
 
### 6.1 Divisão semanal
 
| Dias | Iniciante | Intermediário ou avançado |
|---|---|---|
| 1–2 | Corpo inteiro | Corpo inteiro |
| 3 | Corpo inteiro | Empurrar / Puxar / Pernas |
| 4 | Superior / Inferior ×2 | Superior / Inferior ×2 |
| 5 | Superior / Inferior ×2 + corpo inteiro leve | Superior / Inferior + Empurrar / Puxar / Pernas |
| 6 | Superior / Inferior ×2 + 2 dias leves de cardio e mobilidade | Empurrar / Puxar / Pernas ×2 |
 
### 6.2 Etapas
 
1. **Filtrar (obrigatório):** remover exercícios bloqueados, sem equipamento disponível, contraindicados para as limitações ou acima da dificuldade do nível.
2. **Montar vagas:** cada dia tem vagas por padrão de movimento. Exemplo de corpo inteiro: agachar, empurrar, puxar, dobrar o quadril, core.
3. **Pontuar:** base 1,0; favorito ×2; músculo prioritário ×1,5; usado no plano anterior ×0,4; alto impacto ×0,3 para maiores de 60 anos ou IMC ≥ 30.
4. **Sortear:** sorteio ponderado com semente, sem repetir exercício no mesmo dia e evitando repetir na semana.
5. **Prescrever** conforme objetivo e idade.
6. **Ajustar ao tempo:** remover primeiro isoladores, depois reduzir séries. Tolerância de 10%.
7. **Validar:** se faltar exercício, tentar outro padrão semelhante para o mesmo músculo. Se ainda faltar, omitir a vaga e devolver um aviso. Nunca relaxar os filtros da etapa 1.
 
### 6.3 Prescrição inicial
 
| Objetivo | Repetições | Séries | Descanso |
|---|---|---|---|
| Força | 4–6 | 3–5 | 150–180 s |
| Hipertrofia | 8–12 | 3–4 | 60–120 s |
| Resistência | 15–20 | 2–3 | 30–60 s |
| Emagrecimento | 10–15 + cardio | 2–4 | 45–75 s |
| Saúde geral | 8–15 | 2–3 | 60–90 s |
 
- Iniciantes usam o menor número de séries e não recebem faixa abaixo de 8 repetições.
- A partir de 60 anos: faixa mínima de 8 repetições, menor número de séries, 30 s extras de descanso e um exercício de equilíbrio ou mobilidade por treino.
- Isometria: 15–30 s para iniciantes e 30–60 s para os demais. Com repetições e tempo ligados, usar 3–5 repetições de 10–20 s.
- Peso corporal e idade **não** definem uma carga exata. Use a última carga registrada; sem histórico, deixe vazia e oriente: “Comece leve, com um peso que permita fazer cerca de 3 repetições a mais.”
- O peso corporal serve para o filtro de impacto e o acompanhamento da evolução.
 
**Tempo estimado:** 5 min de aquecimento + soma de `séries × execução + (séries − 1) × descanso` + 60 s de troca por exercício. Execução: 4 s por repetição; tempo por série; ou repetições × tempo. Exercício unilateral dobra a execução.
 
### 6.4 Gerar novamente
 
- “Gerar outro” usa nova semente e mostra prévia antes de substituir o plano.
- “Trocar exercício” sorteia uma alternativa do mesmo padrão e músculo.
- `is_locked` mantém o exercício escolhido ao gerar de novo, se ainda respeitar os filtros obrigatórios.
- Todos os números ficam em um arquivo de configuração versionado.
 
---
 
## 7. Indicação de progressão
 
```ts
suggestProgression(prescription, recentSessions, options): ProgressionSuggestion
```
 
Ao terminar um exercício, o usuário pode responder com um toque: **Leve**, **Ideal** ou **Pesado**, além de marcar **Senti dor**. Séries de aquecimento e controles desligados são ignorados.
 
Compare apenas sessões com os mesmos controles e a mesma carga. Aplique a primeira regra que servir:
 
1. **Dor:** nunca sugerir aumento. Sugerir `swap` e recomendar interromper o exercício e procurar um profissional se a dor persistir.
2. **Dados insuficientes** (menos da metade das séries concluídas): `maintain`.
3. **Reduzir:** maioria das séries abaixo do mínimo e esforço “Pesado”; ou abaixo do mínimo em 2 sessões seguidas.
4. **Aumentar:** todas as séries previstas no máximo da faixa e esforço diferente de “Pesado”; ou esforço “Leve” em 2 sessões seguidas com todas no mínimo ou acima.
5. **Manter:** demais casos, com meta de aproximar-se do máximo da faixa.
 
| Controles | O que muda primeiro | Depois |
|---|---|---|
| Carga + repetições | Carga | Volta ao mínimo de repetições |
| Carga + tempo | Carga | Volta ao tempo mínimo |
| Só repetições | +2 na faixa | Acima de 20, sugerir variação mais difícil |
| Só tempo | +5 s na faixa | Acima de 60 s em isometria, sugerir variação |
| Repetições + tempo | +5 s por repetição até 30 s | Depois, +1 repetição |
| Os três | Carga | Mantém tempo e repetições |
 
- **Cardio só com tempo:** aumentar 10%, limitado à duração da sessão.
- **Aumento de carga:** menor passo disponível do equipamento. Se ele passar de 10% da carga atual, exigir antes 2 repetições (ou 5 s) acima do máximo em todas as séries.
- **Redução de carga:** 5% a 10%, arredondada para baixo no passo disponível. Se não houver passo menor, reduzir a meta de repetições ou tempo.
- **Carga assistida:** a lógica inverte; evoluir significa reduzir a assistência.
- **Sem carga definida:** usar a menor carga das séries concluídas como referência.
- Mostrar sempre o motivo: “Você completou 12 repetições em todas as séries. Tente 42,5 kg no próximo treino.”
- Ações: **Aceitar**, **Ajustar valor** e **Ignorar**.
 
---
 
## 8. Telas e comportamento
 
1. **Acesso:** e-mail e senha, recuperação de senha. Login com Google e Apple fica preparado para depois.
2. **Questionário inicial:** uma pergunta por tela, com progresso: dados, objetivo, nível, dias, duração, local, equipamentos, limitações, triagem de saúde e consentimento.
3. **Hoje:** próximo treino, botão “Começar”, sessão em andamento e sugestões pendentes.
4. **Meu treino:** dias, exercícios e botão de gerar novamente.
5. **Editar treino:** adicionar, remover, trocar, duplicar, reordenar; alterar séries, faixas, carga, descanso e notas; ligar ou desligar os três controles; desfazer remoção.
6. **Catálogo:** busca, filtros, favoritos, bloqueio e exercícios próprios.
7. **Execução:** detalhada abaixo.
8. **Resumo:** duração, séries concluídas, recordes e indicações de progressão.
9. **Histórico:** calendário, sessões e gráfico por exercício com a métrica adequada: carga, repetições ou tempo.
10. **Perfil:** dados, peso, preferências, tema, exportar dados e excluir conta.
 
### Tela de execução
 
- Mostrar só os campos dos controles ligados, já preenchidos com a última série ou a meta.
- Botões grandes de `−` e `+`, usáveis com uma mão.
- Tempo por série: contagem regressiva com iniciar, pausar e concluir. Tempo por repetição: contador que avança a cada repetição.
- Concluir a série inicia o descanso, com opções de pular ou somar 15 s.
- Cronômetros calculados por horário de término, não por contagem em memória, para funcionarem com o app em segundo plano.
- Gravar cada série imediatamente. Fechar o app não pode perder dados; ao voltar, oferecer continuar.
- Permitir pular, trocar, adicionar exercício e editar séries já feitas.
- Alteração feita durante a sessão vale só para ela. No fim, perguntar se deve atualizar o treino.
 
Todas as telas precisam de estados de carregamento, vazio, erro e offline. Acessibilidade: áreas de toque de pelo menos 48 dp, rótulos para leitor de tela, fonte ampliada e contraste adequado. Nunca usar apenas cor para indicar aumento ou redução.
 
---
 
## 9. Saúde e privacidade
 
- Exigir 18 anos ou mais no MVP.
- Triagem antes do primeiro treino: problema cardíaco, dor no peito, tontura ou desmaio, gravidez ou pós-parto recente, cirurgia ou lesão recente e orientação médica para evitar exercício.
- Qualquer “sim” ativa `needs_clearance` e bloqueia a geração automática até o usuário confirmar que tem liberação profissional.
- Exibir: “Este app não substitui avaliação médica nem acompanhamento de um profissional de educação física.”
- Tratar informações de saúde como dados sensíveis pela LGPD: consentimento específico e versionado, coleta mínima, exportação e exclusão.
- Não registrar dados pessoais ou de saúde em logs ou ferramentas de análise.
- Guardar os tokens de sessão em armazenamento seguro. Limpar os dados locais ao sair, avisando se houver itens não sincronizados.
 
---
 
## 10. Dados iniciais
 
Crie um seed idempotente com pelo menos **80 exercícios** em português, cobrindo todos os padrões de movimento, academia, halteres, elástico e peso corporal. Inclua supino, prancha, flexão, agachamento, levantamento terra, remada, desenvolvimento, puxada, afundo, elevação de panturrilha, bicicleta e caminhada do fazendeiro.
 
Cada exercício deve ter instruções originais, músculos, equipamentos, dificuldade, impacto, contraindicações e controles padrão. Marque o conteúdo como **pendente de revisão por profissional de educação física** no README. Não copie textos ou imagens de terceiros.
 
---
 
## 11. Testes obrigatórios
 
- **Controles:** todas as combinações válidas e a recusa das inválidas.
- **Gerador:** mesma semente gera o mesmo plano; em 500 sementes, nunca viola bloqueios, equipamentos, limitações ou dificuldade; catálogo insuficiente gera aviso, não erro.
- **Progressão:** um teste para cada regra, incluindo dor, carga assistida, falta de dados e passo acima de 10%.
- **Banco:** constraints e isolamento por RLS entre dois usuários.
- **Sincronização:** offline → online sem perda nem duplicação; falha no meio; reenvio.
- **Fluxo completo:** cadastro → geração → edição → execução → sugestão aceita → próximo treino atualizado.
 
Cobertura mínima de 90% em `src/domain`.
 
---
 
## 12. Fases de entrega
 
1. **Base:** projeto, tema, navegação, qualidade e CI.
2. **Banco:** migrações, RLS, seed e testes.
3. **Domínio:** controles, gerador e progressão, com testes e sem interface.
4. **Entrada:** autenticação, questionário e triagem.
5. **Treino:** geração, prévia, catálogo e edição.
6. **Execução:** séries, cronômetros, recuperação e funcionamento offline.
7. **Evolução:** sugestões, resumo, histórico e gráficos.
8. **Finalização:** sincronização completa, privacidade, acessibilidade, fluxo completo e builds.
 
Desde a fase 4, use os repositórios locais. A fase 8 completa a sincronização, sem reescrever as telas.
 
## 13. Critérios de aceite
 
- [ ] O supino mostra apenas carga e repetições; a prancha, apenas repetições e tempo.
- [ ] O usuário consegue mudar esses controles no próprio treino.
- [ ] Dois usuários com perfis diferentes recebem treinos compatíveis com cada perfil.
- [ ] “Gerar outro” produz uma variação sem violar restrições.
- [ ] O treino pode ser editado por completo sem alterar o histórico.
- [ ] O app indica aumentar, manter ou reduzir e explica o motivo.
- [ ] Um treino inteiro pode ser feito sem internet e sincronizado depois.
- [ ] Fechar o app no meio do treino não perde séries concluídas.
- [ ] Um usuário não acessa dados de outro.
- [ ] README explica instalação, variáveis de ambiente, testes e build.
 
**Comece agora pela Fase 1.** Antes de programar, apresente um plano curto da fase e liste qualquer contradição encontrada neste documento.
