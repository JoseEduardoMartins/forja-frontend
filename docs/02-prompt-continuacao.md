# Prompt de continuação: backend, offline e ambientes de treino
 
A **Fase 1 (base do projeto) já está implementada**. Continue a partir do código existente. Não recrie o projeto nem troque o que já funciona.
 
Este documento complementa o prompt original do aplicativo de treino:
 
- O que não for citado aqui continua valendo.
- Em caso de conflito, **este documento vence**.
- As fases da seção 7 substituem as fases 2 a 8 do original.
- Se você não tiver acesso ao prompt original, pare e me peça antes de programar.
 
## Antes de programar
 
1. Leia o repositório e resuma o que a Fase 1 entregou.
2. Rode lint, checagem de tipos e testes. Informe falhas já existentes.
3. Aponte diferenças entre o código e os dois documentos.
4. Salve os dois prompts em `docs/`, se ainda não estiverem lá.
5. Apresente um plano curto da Fase 2 e espere minha aprovação.
 
Ao fim de cada fase, rode as verificações, resuma as mudanças e espere aprovação.
 
---
 
## 1. O que muda
 
| Assunto | Antes | Agora |
|---|---|---|
| Sincronização | Completada na última fase | Construída logo após o banco |
| Conflitos | Vence o `updated_at` mais recente | Regras por tipo de dado (seção 2.4) |
| Equipamentos | Uma lista por usuário | Vários ambientes, cada um com sua lista |
| Local de treino | Campo em `training_preferences` | Tabela `training_environments` |
| Requisitos do exercício | Todos os equipamentos listados | Combinações alternativas |
| Divisão semanal | Só por dias e nível | Também considera o que o ambiente permite |
| Evolução sem peso | Mais repetições ou tempo | Também muda para variações mais difíceis |
 
---
 
## 2. Backend e funcionamento offline
 
### 2.1 Responsabilidades
 
- **Supabase é o backend.** O Postgres guarda a cópia oficial dos dados, e o Auth cuida das contas. Não crie um servidor separado.
- **SQLite é a cópia de trabalho no aparelho.** As telas leem e gravam sempre nele, com ou sem internet. Nenhuma tela consulta o Supabase diretamente.
- **O sincronizador** é o único módulo que troca dados de treino entre os dois.
 
```text
Tela → repositório → SQLite + sync_outbox (mesma transação)
                              ↓ quando houver internet
                       sincronizador ⇄ Supabase (RPC + RLS) ⇄ Postgres
```
 
### 2.2 O que funciona sem internet
 
| Ação | Offline |
|---|:-:|
| Criar conta, primeiro login, recuperar senha, excluir conta | Não |
| Abrir o app já conectado antes, mesmo com o token vencido | Sim |
| Criar e editar ambientes | Sim |
| Gerar, trocar e editar treinos | Sim |
| Executar treino e registrar séries | Sim |
| Ver histórico já baixado e sugestões | Sim |
 
- O catálogo global vai embutido no app, com os mesmos IDs do servidor. Ambos são gerados de um único arquivo-fonte versionado. Atualizações chegam pela sincronização.
- Token vencido offline não bloqueia o acesso local. Ao voltar a internet, renove a sessão; se falhar, peça login sem apagar dados pendentes.
- Use um banco SQLite separado por usuário, para nunca misturar contas no mesmo aparelho.
 
### 2.3 Envio e recebimento
 
**Envio (`push`)**
 
- `sync_outbox`: `mutation_id`, `table_name`, `row_id` (texto; chaves compostas em formato canônico), `operation`, `payload`, `created_at`, `attempts`, `last_error`, `status` (`pending`, `blocked`).
- Envie em lotes, em ordem, para a RPC `sync_push`. Ela roda como `security invoker`, respeita RLS, usa lista fixa de tabelas e colunas permitidas e ignora qualquer `user_id` enviado, usando `auth.uid()`.
- A tabela `processed_mutations`, com chave (`user_id`, `mutation_id`), evita aplicar o mesmo envio duas vezes. A alteração e esse registro ocorrem na mesma transação.
- Remova da fila só depois da confirmação do servidor.
- Falha de rede: tentar de novo com espera crescente. Erro de validação: marcar como `blocked`, manter o dado local, avisar o usuário e pular apenas os itens que dependem dele.
 
**Recebimento (`pull`)**
 
- `updated_at` é definido pelo servidor em toda alteração.
- Busque por páginas ordenadas por `(updated_at, chave primária)`, com um cursor por tabela. Ao começar cada ciclo, volte 5 minutos no cursor para não perder transações confirmadas fora de ordem. Aplicar a mesma linha duas vezes deve ser inofensivo.
- Aplique página e cursor na mesma transação local.
- Não sobrescreva uma linha que ainda tenha envio pendente.
- Exclusões chegam por `deleted_at`.
 
**Quando sincronizar:** ao abrir, ao voltar para o primeiro plano, ao recuperar a conexão, poucos segundos após uma alteração e por ação manual. Não dependa de execução em segundo plano.
 
### 2.4 Conflitos entre aparelhos
 
| Dado | Regra |
|---|---|
| Perfil, preferências, ambientes e treinos | Vale a última alteração recebida pelo servidor |
| Linha excluída em um aparelho e editada em outro | Exclusão vence |
| Séries e medidas | IDs únicos: registros de aparelhos diferentes são mantidos |
| Sessão finalizada | Nunca volta para “em andamento” |
| Dois planos ativos | O último recebido fica ativo; o outro é arquivado, sem ser apagado |
| Duas sessões em andamento | Ambas são mantidas; o app pede para concluir ou descartar uma |
 
- A regra de uma sessão em andamento passa a ser validada **no aparelho**. Remova o índice único correspondente do banco remoto, para não rejeitar dados registrados offline.
- A ativação de um plano arquiva os demais na mesma transação da RPC.
 
### 2.5 Interface
 
- Mostrar discretamente: **Sincronizado**, **Salvo neste aparelho**, **Sincronizando** ou **Precisa de atenção**.
- No perfil: última sincronização, quantidade pendente e botão “Sincronizar agora”.
- Falta de internet nunca bloqueia nem interrompe um treino.
- Ao sair com dados pendentes, avisar e oferecer sincronizar antes. Só apagar os dados locais com confirmação explícita.
 
---
 
## 3. Ambientes de treino
 
O usuário pode ter vários ambientes, como “Casa”, “Academia do prédio” e “Praça”. O treino usa **somente** o que existe no ambiente escolhido.
 
### 3.1 Cadastro
 
1. **Onde você treina?** Academia, casa, condomínio, ao ar livre ou outro.
2. **O que você tem?** Escolher um ponto de partida:
   - Só o corpo
   - Corpo e colchonete
   - Casa com alguns acessórios
   - Academia parcial
   - Academia completa
3. **Ajuste a lista:** marcar e desmarcar por categoria, com busca, “marcar todos” e ícones.
4. **Detalhes opcionais:** pesos disponíveis, menor aumento, carga máxima, espaço e se pode saltar ou fazer barulho.
 
Os modelos apenas preenchem a lista; o usuário sempre pode corrigir. Na academia parcial, comece com os itens mais comuns marcados e peça revisão. Sem detalhes de carga, o app funciona e não inventa limites.
 
Durante o cadastro, mostrar em tempo real:
 
- quantidade de exercícios disponíveis;
- músculos bem atendidos, limitados e sem opção;
- até 3 itens que mais ampliariam as opções, sem links nem propaganda.
 
### 3.2 Equipamentos
 
Categorias: peso livre, bancos e suportes, máquinas, polias, calistenia, acessórios, cardio e objetos da casa.
 
Objetos da casa, como cadeira, mesa, toalha e mochila, têm `is_improvised = true`. **Nunca presuma que o usuário os possui.** Só use depois que ele marcar e confirmar que o objeto é firme, estável e suporta o peso. Mostre o alerta de segurança também no exercício.
 
Chão e corpo estão sempre disponíveis. O colchonete é um conforto: sua falta não elimina exercícios, mas reduz a prioridade dos feitos deitado ou ajoelhado.
 
### 3.3 Entidades
 
```mermaid
erDiagram
  USERS ||--o{ TRAINING_ENVIRONMENTS : possui
  TRAINING_ENVIRONMENTS ||--o{ ENVIRONMENT_EQUIPMENT : contem
  EQUIPMENT ||--o{ ENVIRONMENT_EQUIPMENT : disponivel
  TRAINING_ENVIRONMENTS |o--o{ WORKOUTS : usado_em
  TRAINING_ENVIRONMENTS |o--o{ WORKOUT_SESSIONS : ocorreu_em
  EXERCISES ||--o{ EXERCISE_EQUIPMENT : exige
  EQUIPMENT ||--o{ EXERCISE_EQUIPMENT : atende
  EXERCISE_FAMILIES |o--o{ EXERCISES : agrupa
  EXERCISES |o--o{ PROGRESSION_SUGGESTIONS : variacao_sugerida
```
 
**Novas tabelas**
 
- `training_environments`: `id`, `user_id`, `name`, `type` (`gym`, `home`, `condo`, `outdoor`, `other`), `space` (`small`, `normal`), `allows_impact`, `is_default`, datas e `deleted_at`
- `environment_equipment`: PK (`environment_id`, `equipment_id`), `user_id`, `quantity`, `available_loads_kg` (lista opcional), `load_step_kg`, `max_load_kg`, `safety_confirmed_at`, datas e `deleted_at`
- `exercise_families`: `id`, `slug`, `name`
 
**Alterações**
 
- `equipment`: adicionar `category` e `is_improvised`
- `exercises`: adicionar `family_id`, `family_level` (ordem de dificuldade), `space_required`, `prefers_mat`
- `exercise_equipment`: PK (`exercise_id`, `option_group`, `equipment_id`) e `min_quantity`
- `workouts`: adicionar `environment_id`
- `workout_sessions`: adicionar `environment_id` e `environment_snapshot` (nome e equipamentos)
- `progression_suggestions`: adicionar `suggested_exercise_id` e as ações `harder_variation` e `easier_variation`
- Remover do modelo `user_equipment` e `training_preferences.location`. Se já existirem no código, criar uma migração que preserve os dados como um ambiente.
 
**Regras**
 
- Apenas um ambiente padrão por usuário. Ao definir outro, desmarque o anterior na mesma transação, no aparelho e na RPC.
- Excluir ambiente não apaga treinos nem histórico; o treino passa a pedir um novo ambiente.
- Manter RLS e chaves compostas com `user_id`, como no original.
 
### 3.4 Quando um exercício está disponível
 
Itens com o mesmo `option_group` são necessários **juntos**. Grupos diferentes são **alternativas**. O exercício fica disponível se pelo menos um grupo estiver completo. Sem registros, exige apenas o corpo e o chão.
 
Exemplo da remada invertida:
 
- grupo 1: barra fixa baixa;
- grupo 2: fita de suspensão;
- grupo 3: mesa firme, confirmada como segura.
 
Use alternativas somente quando o movimento e o significado da carga forem iguais. Supino com barra, com halteres e na máquina são exercícios diferentes.
 
---
 
## 4. Mudanças no gerador
 
`GeneratorInput` recebe o ambiente e seus equipamentos. Um plano pode usar ambientes diferentes em cada dia.
 
1. **Filtro obrigatório:** equipamento, quantidade, espaço, impacto, limitações, dificuldade e bloqueios.
2. **Divisão viável:** cada dia precisa de pelo menos 4 exercícios distintos adequados à sua proposta. Se não houver, use corpo inteiro nesse plano.
3. **Aproveitar o ambiente:** com equipamentos, prefira exercícios que permitam evoluir a carga, sem excluir calistenia. Se o usuário preferir calistenia, priorize-a mesmo na academia. Adicione `training_style` (`balanced`, `weights`, `calisthenics`) às preferências.
4. **Poucas opções:** permita repetir exercícios em dias diferentes, mas não no mesmo dia. Varie primeiro dentro da mesma família.
5. **Carga:** sugira somente pesos disponíveis no ambiente.
 
### 4.1 Cobertura de todos os músculos
 
Avalie na semana: peito, costas, ombros, bíceps, tríceps, abdômen, lombar, glúteos, quadríceps, posteriores de coxa e panturrilhas.
 
- Cada série vale 1 para músculo principal e 0,5 para secundário.
- Tente alcançar pelo menos 4 pontos semanais por grupo, respeitando o tempo do usuário. Depois distribua o restante conforme objetivo e músculos prioritários.
- O resultado inclui `coverage` por músculo: `good`, `limited` ou `none`, com o motivo.
- Seja honesto. **Só com colchonete, costas e bíceps têm opções limitadas**, porque faltam movimentos de puxar. Use os exercícios de chão possíveis e explique: “Costas e bíceps terão menos estímulo neste ambiente. Uma barra fixa ou um elástico ampliaria as opções.”
- Falta de cobertura gera aviso, nunca erro nem exercício inseguro.
 
### 4.2 “Treinar em outro lugar hoje”
 
Na tela **Hoje**, o usuário pode trocar o ambiente apenas daquela sessão:
 
```ts
adaptWorkout(workout, environment, catalog, seed): AdaptedWorkout
```
 
- Manter os exercícios possíveis.
- Substituir os demais nesta ordem: mesma família, mesmo padrão de movimento e músculo, mesmo músculo.
- Mostrar as trocas antes de começar. Se não houver substituto, informar e omitir.
- Não alterar o plano original.
 
Ao editar os equipamentos de um ambiente, verificar os treinos ligados a ele, marcar exercícios que ficaram indisponíveis e oferecer a troca. Nunca alterar sem confirmação.
 
---
 
## 5. Mudanças na progressão
 
- **Peso disponível:** o próximo aumento é o próximo valor de `available_loads_kg`; na falta da lista, usar `load_step_kg` e depois o padrão do equipamento. Nunca passar de `max_load_kg`.
- **Carga máxima atingida:** aumentar repetições ou tempo; depois sugerir variação mais difícil.
- **Calistenia:** aumentar repetições ou tempo até o limite do original e então sugerir o próximo nível da família. Exemplo: flexão na parede → inclinada → com joelhos → tradicional → com pés elevados.
- **Difícil demais:** na mesma condição de “Reduzir” do original, sugerir o nível anterior da família quando não houver carga para reduzir.
- **Variação indisponível no ambiente:** pular para outra compatível da família. Sem opção, sugerir execução mais lenta ou pausa no movimento.
- **Dor continua tendo prioridade** e nunca leva a aumento nem variação mais difícil.
- **Ambientes diferentes:** comparar cargas de máquinas e polias apenas no mesmo ambiente, pois os aparelhos variam. Pesos livres podem ser comparados entre ambientes.
 
Ao aceitar uma variação, substituir o exercício no plano com a faixa inicial da nova variação, mantendo o histórico anterior.
 
---
 
## 6. Catálogo inicial
 
Substitua a meta original por pelo menos **120 exercícios**:
 
- pelo menos 40 possíveis só com o corpo e o chão;
- opções de puxar com barra fixa, elástico e fita de suspensão;
- máquinas, polias, barra, halteres e kettlebell;
- pelo menos 8 famílias com 3 ou mais níveis: flexão, agachamento, afundo, ponte de glúteo, prancha, remada, barra fixa e tríceps;
- opções de chão para costas e lombar, sem objetos improvisados.
 
Crie um relatório automático de cobertura por modelo de ambiente, músculo e dificuldade. Mantenha a indicação de revisão por profissional de educação física.
 
---
 
## 7. Novas fases
 
1. ~~Base do projeto~~ — **concluída**.
2. **Banco:** schema completo, ambientes, migrações, RLS, RPC, seed e testes. Incluir o schema SQLite equivalente.
3. **Offline e sincronização:** autenticação mínima, repositórios, fila, envio, recebimento, conflitos e indicador de estado. Validar com perfil e ambientes.
4. **Domínio:** controles, disponibilidade, cobertura, gerador, adaptação e progressão, com testes e sem interface.
5. **Entrada:** questionário, triagem de saúde e cadastro de ambientes.
6. **Treino:** geração, prévia com cobertura, catálogo, edição e escolha do ambiente por dia.
7. **Execução:** séries, cronômetros, recuperação e “Treinar em outro lugar hoje”.
8. **Evolução:** sugestões, variações, resumo, histórico e gráficos.
9. **Finalização:** privacidade, acessibilidade, teste em dois aparelhos, fluxo completo e builds.
 
Toda funcionalidade criada a partir da fase 3 já deve funcionar offline e sincronizar.
 
---
 
## 8. Testes adicionais
 
**Offline e banco**
 
- Criar ambiente, gerar treino e concluir sessão sem internet; reconectar e conferir tudo no Postgres.
- Entrar em outro aparelho e receber os mesmos dados.
- Perder a conexão depois que o servidor gravou, mas antes da confirmação: não duplicar.
- Fechar o app durante a sincronização e continuar depois.
- Cobrir cada conflito da seção 2.4 com dois aparelhos simulados.
- Um item inválido não bloqueia itens independentes.
- Trocar de conta não mistura dados. Um usuário não lê nem altera dados de outro pela RPC.
 
**Ambientes**
 
- Em 500 sementes para cada modelo, nenhum treino usa equipamento ausente.
- Só com colchonete, o plano tem exercícios para todos os músculos com opção e informa os limitados.
- Academia parcial com halteres, mas sem banco, não recebe supino com halteres no banco.
- Objetos improvisados só aparecem depois de marcados e confirmados.
- Sugestões de carga respeitam os pesos disponíveis.
- Trocar o ambiente do dia não altera o plano.
 
## 9. Critérios de aceite
 
- [ ] Os dados ficam no Postgres e também disponíveis no aparelho.
- [ ] Depois do primeiro login, o usuário cria, edita e executa treinos sem internet.
- [ ] Ao reconectar, tudo sincroniza sem perda ou duplicação.
- [ ] O usuário cadastra vários ambientes e corrige a lista de equipamentos.
- [ ] O treino usa apenas o que existe no ambiente escolhido.
- [ ] Quem só tem um colchonete recebe um treino de corpo inteiro e entende as limitações.
- [ ] Quem tem uma academia parcial não recebe aparelhos inexistentes.
- [ ] É possível adaptar o treino de hoje para outro lugar.
- [ ] Exercícios sem peso evoluem por repetições, tempo ou variações mais difíceis.
 
**Comece pela seção “Antes de programar”.**
