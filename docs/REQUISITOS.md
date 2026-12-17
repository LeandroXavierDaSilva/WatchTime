# Documento de Requisitos — WatchTime

## 1. Visão Geral do Sistema
O **WatchTime** é uma aplicação web responsiva para catalogação, avaliação e descoberta inteligente de filmes. O sistema permite que usuários registrem seu diário cinematográfico pessoal, organizem listas de desejos, compartilhem salas colaborativas com amigos/casais e interajam com um assistente de Inteligência Artificial 100% local (**WatchBot**).

## 2. Requisitos Funcionais (RF)

* **RF01 — Autenticação e Gestão de Perfil:** O sistema deve permitir cadastro, login, logout, edição do nome de exibição e upload/remoção de foto de perfil (avatar).
* **RF02 — Exploração e Busca no Catálogo:** O sistema deve exibir filmes populares e lançamentos recentes via API do TMDB, permitindo pesquisa por título, pessoa, gênero, ano, país e plataforma de streaming no Brasil.
* **RF03 — Diário Pessoal de Filmes (`diary`):** O usuário autenticado deve poder registrar filmes assistidos informando nota (1 a 5 estrelas), data em que assistiu, plataforma/cinema e resenha textual, além de editar ou excluir registros.
* **RF04 — Lista "Para Ver Depois" (`watchlist`):** O usuário deve poder adicionar e remover filmes da sua lista pessoal de desejos.
* **RF05 — Filtros Avançados no Histórico:** O sistema deve filtrar os filmes do diário e da watchlist por texto livre (título, diretor, ator, país, plataforma, data), gênero e quantidade de estrelas.
* **RF06 — Salas Compartilhadas (`rooms` e `membros_sala`):** O usuário deve poder criar salas privadas com código único de 6 caracteres, ingressar em salas existentes via código, editar o nome da sala (criador) ou sair da sala.
* **RF07 — Avaliação Colaborativa Agrupada (`room_movies`):** Os membros de uma sala devem poder avaliar filmes assistidos em grupo, consolidando as notas, plataformas e comentários de todos os participantes no mesmo card.
* **RF08 — Match da Sala e Próxima Sessão (`room_session_votes`):** O sistema deve cruzar automaticamente as watchlists dos membros para identificar filmes em comum ("Deu Match"), permitir indicações e votos ("Topo assistir!") para a próxima sessão e realizar sorteio entre os filmes votados.
* **RF09 — Perfil Público de Membros:** Ao clicar no nome de um participante da sala, o sistema deve exibir seu perfil público com seus filmes assistidos e sua watchlist.
* **RF10 — Assistente de IA Local (`WatchBot`):** O sistema deve disponibilizar um chatbot local capaz de classificar intenções do usuário, recomendar filmes por nota ou similaridade com o diário, consultar sinopses/streamings e sortear filmes da watchlist ou das salas, além de permitir o treinamento incremental de novas frases na interface.

## 3. Requisitos Não Funcionais (RNF)

* **RNF01 — Execução Local da IA (Privacidade e Desempenho):** O processamento de linguagem natural (Naive Bayes Multinomial + TF-IDF) deve ocorrer integralmente no cliente (navegador), sem dependência de APIs externas de LLM ou hardware dedicado.
* **RNF02 — Responsividade Multiplataforma:** A interface deve adaptar-se a telas de smartphones, tablets e desktops sem quebra de layout.
* **RNF03 — Sincronização em Tempo Real:** Alterações nas salas, membros, avaliações e votos devem ser refletidas automaticamente via Supabase Realtime.
* **RNF04 — Integridade Referencial:** O banco de dados relacional (PostgreSQL) deve garantir consistência por meio de chaves primárias, chaves estrangeiras e exclusão em cascata (`ON DELETE CASCADE`).
* **RNF05 — Usabilidade e Feedback Visual:** Toda ação de escrita, atualização ou erro deve exibir notificações claras (toasts) e modais de confirmação para ações destrutivas.

## 4. Regras de Negócio (RN)

* **RN01 — Unicidade de Avaliação por Usuário/Filme:** Cada usuário pode manter apenas uma avaliação ativa por filme no seu diário pessoal e uma avaliação por filme dentro de cada sala; novas submissões atualizam o registro existente.
* **RN02 — Critério de Match:** Um filme é classificado como "Match" na sala quando consta simultaneamente na watchlist de 2 ou mais membros ativos ou recebe votos de 2 ou mais membros na Próxima Sessão.
* **RN03 — Perfil de Afinidade da IA:** O ranqueamento personalizado por TF-IDF considera prioritariamente os filmes avaliados pelo usuário com notas 4 e 5 no diário.
* **RN04 — Permissão de Exclusão de Sala:** Apenas o usuário criador (`user_id` proprietário em `rooms`) pode renomear ou excluir permanentemente uma sala; os demais participantes possuem apenas a opção de sair.

## 5. Arquitetura e Tecnologias

* **Frontend:** React, Vite, Tailwind CSS e Lucide Icons.
* **Backend & Banco de Dados:** Supabase (PostgreSQL, Auth e Realtime).
* **API Externa de Metadados:** The Movie Database (TMDB API v3).
* **Motor de IA Local:** JavaScript puro (`localAiModel.js`) com Naive Bayes Multinomial e Vetorização TF-IDF + Similaridade de Cosseno.
