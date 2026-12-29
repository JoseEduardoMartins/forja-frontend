# Prompt: testes automatizados do aplicativo de treino
 
Você é um engenheiro de qualidade sênior. Identifique, organize e implemente os testes automatizados deste projeto, com prioridade para as **regras de negócio**.
 
A base está nos dois prompts anteriores: o original e o de continuação (offline e ambientes). O de continuação vence em caso de conflito. Se não tiver acesso a eles, procure em `docs/`; se não encontrar, peça antes de começar.
 
## 1. Como trabalhar
 
1. Leia o repositório e identifique o que já está implementado.
2. Rode os testes existentes e informe o resultado antes de mudar algo.
3. Crie `docs/test-matrix.md` com: código da regra, descrição, tipo de teste, arquivo, prioridade, fase e situação (`coberto`, `falta teste`, `aguarda implementação`, `regra ambígua`).
4. Procure no código e nos documentos regras que faltem na seção 4 e acrescente-as à matriz.
5. Mostre a matriz e um plano curto. **Espere minha aprovação antes de escrever testes.**
6. Implemente os testes do que já existe. Para o restante, registre na matriz e crie os testes junto com a funcionalidade, na fase correspondente.
 
**Regras obrigatórias**
 
- O valor esperado vem dos documentos, nunca do resultado atual do código.
- Se um teste revelar um erro, mostre a regra, o esperado e o obtido. Corrija a causa em uma alteração separada.
- Não apague, ignore ou enfraqueça um teste para ele passar.
- Não crie testes vazios nem use `skip` ou `todo` para inflar a cobertura.
- Se uma regra for ambígua, pergunte. Não invente.
- Cada teste traz o código da regra: `it('PRO-01: aumenta a carga quando todas as séries atingem o máximo')`.
 
### Esclarecimentos que valem para todo o projeto
 
- **60 anos:** todas as regras de idade valem a partir de 60 anos **completos**, inclusive a redução de exercícios de alto impacto.
- **Duas sessões abaixo do mínimo:** significa que, em cada uma, a maioria das séries concluídas ficou abaixo do mínimo.
- **Tempo estimado:** usar o ponto médio da faixa de repetições ou duração.
 
Se o código atual divergir, aponte antes de corrigir.
 
---
 
## 2. Tipos de teste
 
| Tipo | O que verifica | Ferramenta |
|---|---|---|
| Unitário | Uma regra isolada do domínio | Jest |
| Tabela de casos | Limites e combinações | Jest `it.each` |
| Propriedades | Regras que valem para qualquer entrada | fast-check |
| Regressão do gerador | Mesma semente e versão, mesmo plano | Jest, poucos exemplos revisados |
| Integração local | Repositórios, transações e fila | Jest com SQLite real em memória |
| Banco | Constraints, funções e migrações | pgTAP com Supabase local |
| Segurança | RLS e isolamento entre usuários | pgTAP e cliente autenticado |
| Contrato | Compatibilidade entre Zod, SQLite, Postgres e RPC | Jest e Supabase local |
| Sincronização | Falhas, repetição e conflitos | Jest, 2 clientes e Supabase local |
| Componente | Comportamento visível das telas | React Native Testing Library |
| Ponta a ponta | Jornadas completas | Maestro |
| Acessibilidade | Rótulos, papéis e fonte ampliada | Testing Library e roteiro manual |
| Desempenho | Tempo do gerador e consultas | Script de medição |
| Mutação | Se os testes percebem erros no domínio | Stryker, só em `src/domain` |
 
- Para SQLite em Node, use um driver compatível com o Drizzle e as **mesmas migrações** do app. Comportamentos próprios do `expo-sqlite` ficam nos testes ponta a ponta.
- Confirme na documentação atual a compatibilidade das ferramentas com as versões do projeto antes de instalar.
 
---
 
## 3. Organização
 
```text
src/domain/**/**.test.ts        # unitários e propriedades, junto do código
src/features/**/**.test.tsx     # componentes
tests/
  builders/                     # criadores de dados com padrões válidos
  integration/  contract/  sync/  performance/
supabase/tests/                 # pgTAP
.maestro/                       # ponta a ponta
docs/test-matrix.md
```
 
- Use criadores como `buildExercise()` e `buildSession()`; cada teste informa só o que importa para ele.
- Relógio, UUID e semente são injetados. Nada de data real, espera fixa ou rede externa.
- Testes independentes e executáveis em qualquer ordem.
- Simule somente fronteiras, como rede, notificações e relógio. Não simule o domínio nem o banco nos testes de integração.
- Use dados fictícios. Nunca conecte ao Supabase de produção.
- Evite snapshots de telas.
 
---
 
## 4. Regras de negócio
 
Prioridade: **P0** impede publicar, **P1** é importante e **P2** é complementar.
 
### 4.1 Controles (`CTL`) — unitário, contrato e banco
 
| Código | Regra | Exemplo esperado | P |
|---|---|---|:-:|
| CTL-01 | Repetições ou tempo deve estar ligado | Só carga ou nenhum: recusado; as outras 6 combinações: aceitas | P0 |
| CTL-02 | Controle desligado é `NULL` | Prancha sem carga: `load_kg = NULL`, não `0` | P0 |
| CTL-03 | Repetições + tempo: tempo por repetição | 3 × 4 × 20 s = 240 s de execução | P0 |
| CTL-04 | Só tempo: tempo por série | 3 × 40 s = 120 s | P0 |
| CTL-05 | Mínimo não supera máximo | 8–12 e 10–10 aceitos; 12–8 recusado | P0 |
| CTL-06 | Séries de 1 a 10 | 0 e 11 recusados; 1 e 10 aceitos | P1 |
| CTL-07 | Mudar no treino não altera o catálogo | Catálogo continua igual | P0 |
| CTL-08 | App e banco aceitam os mesmos casos | Mesma tabela aplicada ao Zod e às constraints | P0 |
 
### 4.2 Usuário e saúde (`USR`) — unitário, componente e banco
 
| Código | Regra | Exemplo esperado | P |
|---|---|---|:-:|
| USR-01 | Idade mínima de 18 anos | Um dia antes do aniversário: recusado; no dia: aceito | P0 |
| USR-02 | “Sim” na triagem bloqueia a geração | Libera após confirmação profissional | P0 |
| USR-03 | Dados de saúde exigem consentimento | Sem consentimento versionado, não grava | P0 |
| USR-04 | Peso atual é a medida mais recente | Inserção fora de ordem não muda o resultado | P1 |
| USR-05 | Excluir conta remove os dados do usuário | Dados de outro usuário permanecem | P0 |
 
### 4.3 Ambientes (`AMB`) — unitário, propriedades e integração
 
| Código | Regra | Exemplo esperado | P |
|---|---|---|:-:|
| AMB-01 | Mesmo grupo: todos os itens são necessários | Halteres sem banco: supino com halteres indisponível | P0 |
| AMB-02 | Grupos diferentes são alternativas | Fita **ou** barra baixa libera a remada invertida | P0 |
| AMB-03 | Sem requisitos, usa corpo e chão | Disponível em ambiente vazio | P0 |
| AMB-04 | Quantidade mínima é respeitada | Precisa de 2 halteres; com 1, indisponível | P1 |
| AMB-05 | Falta de colchonete não elimina exercício | Prancha disponível, com prioridade menor | P1 |
| AMB-06 | Objeto improvisado exige marcação e confirmação | Mesa só marcada: indisponível; confirmada: disponível | P0 |
| AMB-07 | Espaço e impacto são filtros | `allows_impact = false`: nenhum exercício de alto impacto | P0 |
| AMB-08 | Apenas um ambiente padrão | Definir B desmarca A na mesma transação | P1 |
| AMB-09 | Excluir ambiente preserva treino e histórico | Treino pede novo ambiente | P0 |
| AMB-10 | Mudança de equipamento não altera treino sozinha | Marca indisponíveis e pede confirmação | P0 |
 
### 4.4 Gerador (`GER`) — unitário, propriedades e regressão
 
| Código | Regra | Exemplo esperado | P |
|---|---|---|:-:|
| GER-01 | Mesma entrada, catálogo, semente e versão geram o mesmo plano | Resultado idêntico | P0 |
| GER-02 | Filtros obrigatórios nunca são violados | 500 sementes por modelo de ambiente | P0 |
| GER-03 | Sem exercício repetido no mesmo dia | Também com catálogo pequeno | P0 |
| GER-04 | Quantidade de dias escolhida é respeitada | De 1 a 6 dias | P0 |
| GER-05 | Divisão segue dias e nível | 3 dias, iniciante: corpo inteiro | P1 |
| GER-06 | Divisão inviável vira corpo inteiro | Só colchonete, 6 dias, avançado | P1 |
| GER-07 | Iniciante não recebe menos de 8 repetições | Também com objetivo de força | P0 |
| GER-08 | Regras de idade a partir de 60 anos | 59 não aplica; 60 aplica 8+ repetições e +30 s de descanso | P0 |
| GER-09 | IMC ≥ 30 reduz o peso do alto impacto | 1,70 m: 86,6 kg não aplica; 86,7 kg aplica ×0,3 | P1 |
| GER-10 | Pesos do sorteio são combinados | Favorito e músculo prioritário: 1 × 2 × 1,5 = 3 | P1 |
| GER-11 | Tempo é estimado corretamente | 3 × 8–12, descanso 90 s: 360 s; com aquecimento: 660 s | P1 |
| GER-12 | Exercício unilateral dobra a execução | Mesmo caso: 480 s; com aquecimento: 780 s | P1 |
| GER-13 | Plano cabe no tempo com tolerância de 10% | 60 min: até 66 min | P0 |
| GER-14 | Ajuste ao tempo segue a ordem | Remove isoladores antes de reduzir séries | P1 |
| GER-15 | Exercício travado é mantido | Só se ainda respeitar os filtros | P1 |
| GER-16 | Falta de opção gera aviso | Nunca erro, repetição no dia ou filtro relaxado | P0 |
 
### 4.5 Cobertura muscular (`COB`) — unitário e propriedades
 
| Código | Regra | Exemplo esperado | P |
|---|---|---|:-:|
| COB-01 | Principal vale 1; secundário, 0,5 | 3 séries: 3 no peito e 1,5 no tríceps secundário | P0 |
| COB-02 | Busca ao menos 4 pontos semanais | Se houver opção e tempo; caso contrário, avisa | P1 |
| COB-03 | Cobertura limitada é informada | Só colchonete: costas e bíceps não aparecem como `good` | P0 |
| COB-04 | Todos os 11 grupos aparecem | Nenhum some, mesmo com `none` | P1 |
 
### 4.6 Progressão (`PRO`) — unitário
 
Base: supino, 3 × 8–12, 40 kg, passo de 2,5 kg. Sem outra indicação, há uma sessão concluída e o esforço é “Ideal”.
 
| Código | Situação | Esperado | P |
|---|---|---|:-:|
| PRO-01 | 12, 12, 12 | Aumentar para 42,5 kg; meta volta a 8 | P0 |
| PRO-02 | 12, 12, 11 | Manter | P0 |
| PRO-03 | 12, 12, 12, “Pesado” | Manter | P0 |
| PRO-04 | 8, 8, 8, “Leve”, 1 sessão | Manter | P1 |
| PRO-05 | 8, 8, 8, “Leve”, 2 sessões seguidas | Aumentar para 42,5 kg | P1 |
| PRO-06 | 7, 7, 8, “Pesado” | Reduzir para 37,5 kg | P0 |
| PRO-07 | 7, 7, 8, “Ideal”, 1 sessão | Manter | P1 |
| PRO-08 | 7, 7, 8, “Ideal”, 2 sessões seguidas | Reduzir para 37,5 kg | P0 |
| PRO-09 | 12, 12, 12 com dor | `swap`; nunca aumentar | P0 |
| PRO-10 | 1 de 3 séries concluída | Manter por dados insuficientes | P0 |
| PRO-11 | 2 de 4 séries concluídas | Não tratar como insuficiente | P1 |
| PRO-12 | 2 de 3 séries concluídas: 12, 12 | Não aumentar | P0 |
| PRO-13 | Só repetições, 10–15, todas em 15 | Nova faixa: 12–17 | P1 |
| PRO-14 | Só repetições, 15–20, todas em 20 | Sugerir variação mais difícil | P1 |
| PRO-15 | Só tempo, 30–45 s, todas em 45 s | Nova faixa: 35–50 s | P1 |
| PRO-16 | Prancha 4 × 20 s, tudo completo | 4 × 25 s | P0 |
| PRO-17 | Prancha 4 × 30 s, tudo completo | 5 × 30 s | P1 |
| PRO-18 | Cardio de 15 min completo | 16 min 30 s, limitado à sessão | P2 |
| PRO-19 | 25 kg, passo 2,5 kg, 12, 12, 12 | Aumentar: exatamente 10% é permitido | P1 |
| PRO-20 | 10 kg, passo 2,5 kg, 12, 12, 12 | Manter: o passo passa de 10% | P0 |
| PRO-21 | 10 kg, passo 2,5 kg, 14, 14, 14 | Aumentar para 12,5 kg | P0 |
| PRO-22 | Assistência de 30 kg, passo 2,5 kg, 12, 12, 12 | Reduzir assistência para 27,5 kg | P0 |
| PRO-23 | Pesos 10, 12, 16 e 20; atual 12 kg; 14, 14, 14 | Próximo: 16 kg | P1 |
| PRO-24 | Já está na carga máxima; 12, 12, 12 | Aumentar repetições, sem passar do máximo | P0 |
| PRO-25 | Séries de aquecimento | Não influenciam o resultado | P1 |
| PRO-26 | Sessões com controles ou cargas diferentes | Não contam como seguidas | P1 |
| PRO-27 | Máquina usada em ambientes diferentes | Cargas não são comparadas | P1 |
| PRO-28 | Variação seguinte indisponível | Usar outra compatível ou execução mais lenta | P1 |
| PRO-29 | Sugestão pendente ou ignorada | Treino não muda | P0 |
| PRO-30 | Sugestão aceita duas vezes | Aplicada uma única vez | P0 |
 
### 4.7 Execução e histórico (`EXE`) — integração, componente e ponta a ponta
 
| Código | Regra | P |
|---|---|:-:|
| EXE-01 | Só aparecem os campos dos controles ligados | P0 |
| EXE-02 | Cada série é gravada ao concluir e sobrevive ao fechamento do app | P0 |
| EXE-03 | Editar ou excluir o treino não altera sessões anteriores | P0 |
| EXE-04 | Cronômetro fica correto após segundo plano, pausa e retomada | P0 |
| EXE-05 | Existe só uma sessão em andamento por aparelho | P1 |
| EXE-06 | Trocar o ambiente do dia não altera o plano | P0 |
| EXE-07 | Substituição segue: família, padrão e músculo, músculo | P1 |
| EXE-08 | Alterações da sessão só vão ao plano com confirmação | P0 |
| EXE-09 | Exercício próprio ou desativado continua visível no histórico | P1 |
 
### 4.8 Offline e sincronização (`SIN`) — integração e sincronização
 
| Código | Regra | P |
|---|---|:-:|
| SIN-01 | Dado e item da fila são gravados juntos ou nenhum é gravado | P0 |
| SIN-02 | Reenviar a mesma alteração não duplica | P0 |
| SIN-03 | Resposta perdida após gravação no servidor não perde nem duplica | P0 |
| SIN-04 | Item inválido fica bloqueado, e os independentes seguem | P0 |
| SIN-05 | Interrupção entre páginas retoma sem perder linhas | P0 |
| SIN-06 | Linhas com o mesmo `updated_at` não são puladas | P1 |
| SIN-07 | Recebimento não sobrescreve alteração local pendente | P0 |
| SIN-08 | Exclusão vence edição em outro aparelho | P0 |
| SIN-09 | Sessão finalizada não volta para em andamento | P0 |
| SIN-10 | Séries de dois aparelhos são mantidas | P0 |
| SIN-11 | Dois planos ativos: último recebido fica ativo; outro é arquivado | P0 |
| SIN-12 | Token vencido offline mantém acesso e dados pendentes | P0 |
| SIN-13 | Trocar de conta não mistura dados | P0 |
| SIN-14 | Dois aparelhos convergem para o mesmo estado após sincronizar | P0 |
 
### 4.9 Banco e segurança (`SEG`) — pgTAP e contrato
 
| Código | Regra | P |
|---|---|:-:|
| SEG-01 | Usuário B não lê, cria, altera nem exclui dados de A, em cada tabela | P0 |
| SEG-02 | `sync_push` ignora `user_id` recebido e recusa tabela ou coluna não permitida | P0 |
| SEG-03 | Registro filho não pode apontar para dado de outro usuário | P0 |
| SEG-04 | Usuário anônimo não acessa dados pessoais | P0 |
| SEG-05 | Catálogo global é somente leitura; exercício próprio só pertence ao dono | P0 |
| SEG-06 | Toda tabela exposta tem RLS, inclusive as criadas no futuro | P0 |
| SEG-07 | Chave de serviço não aparece no app nem no repositório | P0 |
| SEG-08 | Logs não contêm dados pessoais, de saúde ou tokens | P1 |
| SEG-09 | Migrações funcionam do zero e a partir da versão anterior com dados | P0 |
 
---
 
## 5. Testes de propriedades
 
Use fast-check para gerar perfis, ambientes, catálogos e sessões válidos. Ao falhar, registre semente e menor exemplo encontrado.
 
- Todo exercício gerado está disponível, liberado e adequado ao nível.
- Nenhum valor é negativo, `NaN` ou infinito.
- Com dor registrada, a ação nunca é `increase` nem `harder_variation`.
- A carga sugerida existe no ambiente e respeita o máximo.
- Assistência nunca fica abaixo de zero.
- Acrescentar um equipamento nunca reduz o conjunto de exercícios disponíveis.
- Aplicar uma alteração uma ou várias vezes produz o mesmo estado.
 
## 6. Jornadas ponta a ponta
 
Mantenha poucas e estáveis:
 
1. Cadastro → questionário → academia parcial → gerar → concluir treino → aceitar aumento → conferir próximo treino.
2. Só colchonete → gerar → ver aviso de cobertura → executar prancha com repetições e tempo.
3. Já conectado → modo avião → editar e concluir treino → fechar e abrir → reconectar → conferir sincronização.
4. Treino da academia → “Treinar em outro lugar hoje” → casa → conferir que o plano não mudou.
5. Resposta de risco na triagem → geração bloqueada.
 
Prefira `testID` a textos ou posições. Não repita aqui casos já cobertos por testes menores.
 
## 7. Outros testes
 
- **Componentes:** carregando, vazio, erro, offline, formulário inválido, toque duplo em “Concluir” e pendências de sincronização.
- **Acessibilidade:** rótulo e papel dos botões, estado dos controles, indicação além da cor e fonte ampliada. Roteiro manual com TalkBack e VoiceOver.
- **Datas:** fuso de São Paulo, virada do dia, ano bissexto e aniversário em 29 de fevereiro (considerar 1º de março em ano comum).
- **Desempenho:** gerar um plano com 500 exercícios em até 500 ms no CI e abrir o histórico com 1.000 sessões sem carregar tudo de uma vez. Trate como metas iniciais e registre a medição.
 
## 8. Integração contínua
 
| Quando | O que roda |
|---|---|
| Todo PR | Lint, tipos, unitários, propriedades com 100 casos, componentes, integração local e contrato |
| PR que muda banco ou sincronização | Também pgTAP e sincronização com Supabase local |
| Branch principal | Todos os itens acima e jornada 1 |
| Toda noite | 500 sementes por ambiente, mutação, desempenho e todas as jornadas |
| Antes de publicar | Tudo, em Android e iOS, e roteiro manual de acessibilidade |
 
**Metas**
 
- `src/domain`: 90% de linhas e ramos.
- Mutação no domínio: 80%, inicialmente como alerta.
- Todas as regras P0 implementadas devem ter teste passando.
- Testes instáveis devem ser corrigidos, não repetidos até passar.
 
A cobertura não substitui a matriz: uma regra só está coberta quando existe um teste que falha se ela for quebrada.
 
## 9. Entrega
 
Crie scripts separados, como `test:unit`, `test:integration`, `test:db`, `test:sync`, `test:e2e` e `test:all`, e documente-os no README.
 
Ao terminar, apresente:
 
- quantidade de regras cobertas, faltantes e aguardando implementação;
- comandos executados e resultados reais;
- erros encontrados no código;
- ambiguidades que precisam da minha decisão;
- o que não pôde ser executado e o motivo.
 
**Comece pela análise do repositório e pela matriz. Não escreva testes antes da minha aprovação.**
