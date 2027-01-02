# Roteiro manual de acessibilidade

Roteiro do A11Y-03 e do A11Y-04 (decisão 155). Rode antes de publicar, num Android com TalkBack e
num iPhone com VoiceOver, com a build de preview (`eas build --profile preview`). Use uma conta de
teste com dados fictícios.

Os testes automáticos já conferem:

- rótulo, papel e estado dos botões e das opções;
- área de toque de 48 dp;
- contraste de 4,5:1 nos dois temas;
- que nenhum texto trava o tamanho ou corta linhas e que toda tela rola;
- que os estados e o aviso de sem internet aparecem.

Este roteiro cobre o que só se vê no aparelho: a ordem da leitura, os anúncios e o layout com a
fonte no máximo.

## Preparação

| Sistema | Leitor de tela                            | Fonte no máximo                                                                                              |
| ------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Android | Configurações → Acessibilidade → TalkBack | Configurações → Acessibilidade → Tamanho e estilo da fonte: fonte no máximo e "Tamanho da exibição" no maior |
| iOS     | Ajustes → Acessibilidade → VoiceOver      | Ajustes → Acessibilidade → Tela e Tamanho do Texto → Texto Maior: ligar "Tamanhos Maiores" e levar ao máximo |

Passe pelo roteiro duas vezes em cada aparelho: uma com o leitor de tela e a fonte normal, outra
sem o leitor e com a fonte no máximo. Repita as telas principais no tema escuro (Perfil → Tema).

## Em toda tela

Marque cada item em cada tela da lista abaixo.

1. O leitor começa pelo título da tela, anunciado como cabeçalho.
2. A ordem de leitura segue a ordem visual, de cima para baixo.
3. Todo botão diz o que faz (não só "botão") e anuncia quando está desativado.
4. Nenhum ícone ou imagem decorativa é lido sozinho; o gráfico da evolução é lido como uma frase.
5. Com a fonte no máximo, nenhum texto fica cortado, sobreposto ou escondido, e todos os botões
   continuam visíveis depois de rolar.
6. Nada depende só de cor: estado marcado, treino concluído, aumento e redução, erro e sincronização
   têm texto ou ícone.

## Telas

| Tela                                             | O que conferir além do item "Em toda tela"                                                               |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| Entrar, Criar conta, Recuperar senha             | Erros do formulário são anunciados; sem internet, o aviso é anunciado e o botão fica desativado          |
| Questionário (todos os passos)                   | O progresso do passo é lido ("Passo 3 de 11"); opções de escolha anunciam marcada ou não                 |
| Consentimento e triagem                          | As perguntas são lidas por inteiro; "Sim" e "Não" anunciam a escolha                                     |
| Hoje                                             | Próximo treino, "Começar" e "Continuar"; sugestões pendentes                                             |
| Meu treino e edição do exercício                 | Cada exercício com séries e faixas lidas; trocar, remover e "Desfazer" anunciados                        |
| Catálogo e exercício do catálogo                 | Busca, filtros e a marca de favorito ou bloqueado lidas em texto                                         |
| Treino em andamento                              | Séries, cronômetro e descanso anunciados; o fim do descanso avisa por som ou vibração                    |
| Resumo do treino e cartão da sugestão            | Recordes e a sugestão ("Aumentar para 42,5 kg") lidos; aceitar, ajustar e ignorar                        |
| Histórico (calendário, lista, detalhe, evolução) | Cada dia do calendário diz a data e se teve treino; "Carregar mais"; o gráfico lido como frase           |
| Perfil (dados, preferências, ambientes, tema)    | Editar dados e preferências; tema atual anunciado                                                        |
| Exportar meus dados e Excluir conta              | A opção de compartilhar do sistema abre; em excluir, o aviso de pendências e o campo "EXCLUIR" são lidos |

## Sem internet

1. Com o app aberto em Hoje, ligue o modo avião.
2. O aviso "Sem internet…" aparece no topo e é anunciado pelo leitor de tela.
3. Confira o aviso em Meu treino, Histórico, Perfil e nas telas do treino em andamento.
4. Desligue o modo avião: o aviso some.

## Resultado

Registre cada rodada. Um item que falhou vira tarefa com a tela, o aparelho e o que aconteceu.

| Data | Aparelho e sistema | Leitor / fonte | Versão do app | Resultado | Problemas |
| ---- | ------------------ | -------------- | ------------- | --------- | --------- |
|      |                    |                |               |           |           |
