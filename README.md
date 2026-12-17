# 🎬 WatchTime

Aplicação web responsiva para catalogação, avaliação e descoberta inteligente de filmes. O **WatchTime** permite manter um diário cinematográfico pessoal, organizar listas de desejos, criar salas colaborativas com amigos/casais e interagir com o **WatchBot**, um assistente de Inteligência Artificial **100% local** executado diretamente no navegador.

🔗 **Aplicação em produção:** https://watchtime-three.vercel.app/  
📄 **Documento de Requisitos:** [`docs/REQUISITOS.md`](./docs/REQUISITOS.md)

---

## 👨‍💻 Autor e Contexto Acadêmico

- **Aluno:** Leandro Xavier da Silva
- **Curso:** Ciência da Computação — Matrícula: `20222045050255`
- **Disciplina:** Análise e Projeto de Sistemas (APS) — 2026.2 (Manhã)
- **Professor:** Henrique Leitão

---

## ✨ Funcionalidades Principais

- **Autenticação e Perfil (RF01):** Cadastro, login e logout via Supabase Auth (e-mail e senha), edição do nome de exibição e upload/remoção de foto de perfil (avatar).
- **Exploração e Busca no Catálogo (RF02):** Filmes populares e lançamentos recentes via API do TMDB, com pesquisa por título, pessoa, gênero, ano, país e plataforma de streaming no Brasil.
- **Diário Pessoal e Watchlist (RF03–RF04):** Registro completo de filmes assistidos (`diary`) com nota (1 a 5 estrelas), data, plataforma/cinema e resenha, além de lista "Para Ver Depois" (`watchlist`).
- **Filtros Avançados no Histórico (RF05):** Busca combinada por título, diretor, ator, país, plataforma, data, gênero e estrelas.
- **Salas Compartilhadas e Avaliação Colaborativa (RF06–RF07):** Criação de salas privadas com código único de 6 caracteres, entrada via código e agrupamento das notas, plataformas e comentários dos membros no mesmo card de filme.
- **Match da Sala e Próxima Sessão (RF08):** Cruzamento automático das watchlists dos membros ("Deu Match"), indicações e votos ("Topo assistir!") para a próxima sessão e sorteio entre os filmes votados.
- **Perfil Público de Membros (RF09):** Visualização do diário e da watchlist de outros participantes diretamente pela sala.
- **WatchBot — Assistente de IA 100% Local (RF10):** Classificação de intenções, recomendação personalizada por nota ou similaridade com o diário, consulta de sinopses/streamings, sorteio de filmes da watchlist ou das salas e treinamento incremental ao vivo pela interface.

---

## 🤖 Inteligência Artificial Local (`WatchBot`)

O motor de IA fica isolado em `src/services/localAiModel.js` e roda **integralmente no cliente (navegador) em JavaScript puro**, **sem uso de APIs externas de LLM** (como OpenAI, Gemini ou Claude).

- **Classificação de intenções:** Naive Bayes Multinomial treinado com frases base + frases ensinadas pelo usuário (`trainNewSample`) e reforço por uso implícito (`recordImplicitUsage`), com normalização, stemming em português, unigramas/bigramas e extração de entidades (gênero, streaming, país, ano/década e memória de conversa).
- **Ranqueamento personalizado:** Vetorização **TF-IDF + Similaridade de Cosseno** cruzando os metadados dos filmes com as avaliações positivas do usuário no diário.
- **Persistência do treino:** Cache em `localStorage` sincronizado via tabela `ai_training_samples` no Supabase (com atualização em tempo real).

> A API do TMDB é utilizada **exclusivamente** para consulta de catálogo e metadados de filmes/streamings.

---

## 🛠️ Arquitetura e Tecnologias

| Camada | Tecnologias |
| :--- | :--- |
| **Front-end** | React, Vite, Tailwind CSS, Lucide Icons |
| **Back-end / Banco (BaaS)** | Supabase (PostgreSQL, Auth, Row Level Security e Realtime) |
| **API de Catálogo** | The Movie Database (TMDB API v3) |
| **IA Local** | JavaScript puro (`Naive Bayes Multinomial` + `TF-IDF` / `Cosseno`) |
| **Deploy** | Vercel (deploy contínuo integrado ao GitHub) |

---

## 🗄️ Principais Tabelas do Banco (Supabase / PostgreSQL)

- **`profiles`:** Dados de perfil do usuário (avatar).
- **`diary`:** Avaliações individuais dos filmes assistidos (nota, resenha, data, plataforma e metadados).
- **`watchlist`:** Lista pessoal "Para Ver Depois".
- **`rooms`:** Salas privadas compartilhadas (`room_code` único de 6 caracteres).
- **`membros_sala`:** Associação N:N entre usuários e salas.
- **`room_movies`:** Avaliações dos membros dentro de cada sala (`ON DELETE CASCADE`).
- **`room_session_votes`:** Indicações e votos para o Match da Sala / Próxima Sessão.
- **`ai_training_samples`:** Frases de treinamento supervisionado do WatchBot.
- **`user_roles`:** Controle de permissões de usuário.

---

## 📁 Estrutura de Pastas

```text
WatchTime/
├── PrototiposDeTelas/      # Protótipos de interface do projeto
├── docs/
│   └── REQUISITOS.md       # Documento de requisitos (RF, RNF, RN)
├── public/                 # Arquivos estáticos
├── src/
│   ├── services/
│   │   └── localAiModel.js # Motor de IA local (WatchBot)
│   ├── App.jsx             # Aplicação principal e fluxos CRUD/Realtime
│   └── index.css           # Estilos globais (Tailwind CSS)
├── index.html
├── package.json
└── postcss.config.js
