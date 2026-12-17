const STORAGE_KEY = 'watchtime_custom_nlp_samples_v2';
const USAGE_LEARNING_KEY = 'watchtime_implicit_usage_learning_v1';

export const INTENT_LABELS = {
  recomendar_nota: 'Ranking por Nota & Gosto',
  recomendar_similar: 'Recomendação por Similaridade',
  lancamentos: 'Lançamentos & Estreias',
  sinopse: 'Sinopse & Detalhes do Filme',
  onde_assistir: 'Onde Assistir (Streaming)',
  ator_diretor: 'Elenco & Direção',
  minha_lista: 'Minha Watchlist (Supabase)',
  match_sala: 'Salas & Match do Grupo',
  meu_perfil: 'Meu Diário & Estatísticas',
  ajuda_site: 'Ajuda & Funcionamento do Site',
};

const STOPWORDS = new Set([
  'a', 'o', 'as', 'os', 'um', 'uma', 'uns', 'umas', 'de', 'do', 'da', 'dos', 'das',
  'em', 'no', 'na', 'nos', 'nas', 'por', 'para', 'pra', 'com', 'sem', 'sob', 'sobre',
  'e', 'ou', 'mas', 'que', 'qual', 'quais', 'quem', 'onde', 'como', 'quando', 'porque',
  'se', 'ao', 'aos', 'pelo', 'pela', 'pelos', 'pelas', 'num', 'numa',
  'isso', 'isto', 'aquilo', 'esse', 'essa', 'este', 'esta', 'aquele', 'aquela',
  'me', 'te', 'nos', 'vos', 'lhe', 'lhes', 'oi', 'ola', 'ei', 'bot', 'watchbot',
  'favor', 'porfavor', 'ai', 'la', 'ja', 'ainda', 'muito', 'muita', 'muitos', 'muitas',
  'pouco', 'pouca', 'mais', 'menos', 'bem', 'mal', 'ter', 'tem', 'tenho', 'tinha',
  'ser', 'foi', 'era', 'sao', 'estar', 'esta', 'estao', 'fazer', 'faz', 'quero',
  'queria', 'gostaria', 'pode', 'poderia', 'consegue', 'sabe', 'dizer', 'falar', 'ver'
]);

const GENRE_DICTIONARY = [
  { id: 28, name: 'Ação', keywords: ['acao', 'luta', 'tiro', 'explosao', 'adrenalina', 'heroi', 'super heroi', 'vingadores'] },
  { id: 12, name: 'Aventura', keywords: ['aventura', 'jornada', 'exploracao', 'viagem', 'epico'] },
  { id: 16, name: 'Animação', keywords: ['animacao', 'desenho', 'anime', 'pixar', 'disney', 'ghibli', 'infantil'] },
  { id: 35, name: 'Comédia', keywords: ['comedia', 'engracado', 'rir', 'humor', 'besteirol', 'satira', 'parodia'] },
  { id: 80, name: 'Crime', keywords: ['crime', 'policial', 'mafia', 'gangster', 'assalto', 'investigacao', 'detetive'] },
  { id: 99, name: 'Documentário', keywords: ['documentario', 'documental', 'historia real', 'biografia real'] },
  { id: 18, name: 'Drama', keywords: ['drama', 'dramatico', 'emocionante', 'chorar', 'triste', 'profundo', 'oscar'] },
  { id: 10751, name: 'Família', keywords: ['familia', 'crianca', 'criancas', 'todos', 'leve'] },
  { id: 14, name: 'Fantasia', keywords: ['fantasia', 'magia', 'bruxo', 'dragao', 'medieval', 'sobrenatural'] },
  { id: 36, name: 'História', keywords: ['historia', 'historico', 'epoca', 'antigo', 'imperio'] },
  { id: 27, name: 'Terror', keywords: ['terror', 'horror', 'medo', 'assustador', 'fantasma', 'demonio', 'zumbi', 'slasher'] },
  { id: 10402, name: 'Música', keywords: ['musica', 'musical', 'banda', 'cantor', 'show', 'danca'] },
  { id: 9648, name: 'Mistério', keywords: ['misterio', 'enigma', 'plot twist', 'reviravolta', 'segredo'] },
  { id: 10749, name: 'Romance', keywords: ['romance', 'romantico', 'amor', 'casal', 'paixao', 'namoro'] },
  { id: 878, name: 'Ficção Científica', keywords: ['ficcao cientifica', 'ficcao', 'sci fi', 'scifi', 'espaco', 'alien', 'futuro', 'cyberpunk', 'robo', 'viagem no tempo'] },
  { id: 53, name: 'Suspense', keywords: ['suspense', 'thriller', 'tensao', 'tenso', 'psicologico', 'angustiante'] },
  { id: 10752, name: 'Guerra', keywords: ['guerra', 'militar', 'soldado', 'batalha', 'exercito', 'segunda guerra'] },
  { id: 37, name: 'Faroeste', keywords: ['faroeste', 'western', 'bang bang', 'cowboy', 'velho oeste'] },
];

const TMDB_GENRE_ID_TO_NAME = Object.fromEntries(GENRE_DICTIONARY.map(g => [g.id, g.name]));

const STREAMING_DICTIONARY = [
  { id: 8, name: 'Netflix', aliases: ['netflix'] },
  { id: 119, name: 'Amazon Prime Video', aliases: ['prime video', 'amazon prime', 'amazon'] },
  { id: 1899, name: 'Max', aliases: ['max', 'hbo max', 'hbo'] },
  { id: 337, name: 'Disney+', aliases: ['disney+', 'disney plus', 'disney'] },
  { id: 350, name: 'Apple TV+', aliases: ['apple tv+', 'apple tv', 'apple'] },
  { id: 307, name: 'Globoplay', aliases: ['globoplay', 'globo'] },
  { id: 531, name: 'Paramount+', aliases: ['paramount+', 'paramount'] },
];

const COUNTRY_DICTIONARY = [
  { code: 'BR', name: 'Brasil', aliases: ['brasil', 'brasileiro', 'brasileira', 'nacional', 'nacionais'] },
  { code: 'KR', name: 'Coreia do Sul', aliases: ['coreia', 'coreano', 'coreana', 'dorama', 'k drama'] },
  { code: 'JP', name: 'Japão', aliases: ['japao', 'japones', 'japonesa'] },
  { code: 'US', name: 'Estados Unidos', aliases: ['americano', 'americana', 'eua', 'hollywood'] },
  { code: 'FR', name: 'França', aliases: ['franca', 'frances', 'francesa'] },
  { code: 'ES', name: 'Espanha', aliases: ['espanha', 'espanhol', 'espanhola'] },
  { code: 'GB', name: 'Reino Unido', aliases: ['britanico', 'britanica', 'ingles', 'inglaterra', 'reino unido'] },
];

const BASE_TRAINING_DATA = {
  recomendar_nota: [
    'quais sao os filmes mais bem avaliados',
    'me indica filmes com nota alta no tmdb',
    'melhores filmes de todos os tempos',
    'sugira um filme de terror com boa nota',
    'quero ver uma comedia bem avaliada',
    'top filmes de ficcao cientifica',
    'me recomenda um filme bom de suspense',
    'quais os melhores filmes de drama',
    'indica um filme aclamado pela critica',
    'filmes nota maxima para assistir hoje',
    'me recomenda um filme de acao',
    'sugestao de filme romantico bem avaliado',
    'quero uma animacao com nota boa',
    'filmes coreanos bem avaliados na netflix',
    'me indica um suspense psicologico bom',
    'quero assistir algo de misterio hoje',
    'melhores filmes brasileiros para ver',
    'indica um filme bom no prime video',
    'me sugere um filme vencedor do oscar',
    'quais filmes tem as maiores notas',
    'melhores filmes dos anos 90',
    'filmes bons de 2024 na max',
    'quero ver algo assustador hoje',
    'me recomenda algo engracado para rir',
    'quero assistir algo triste para chorar',
    'quero ver um filme tenso hoje',
    'algo romantico para ver hoje',
    'me indica algo leve para ver em familia',
    'quero algo cheio de adrenalina',
    'filme de medo para assistir hoje',
  ],
  recomendar_similar: [
    'me recomenda um filme parecido com interestelar',
    'filmes similares a clube da luta',
    'algo no estilo de parasita',
    'gostei de duna o que mais posso assistir',
    'indica filmes parecidos com origem',
    'quero algo parecido com esse filme',
    'me sugere filmes semelhantes a matrix',
    'parecido com o poderoso chefao',
    'tem algum filme na mesma pegada de coringa',
    'filmes do mesmo estilo de shutter island',
    'me recomenda outros parecidos com ele',
    'quero algo na vibe de blade runner',
    'filmes tipo harry potter para maratonar',
    'sugestoes parecidas com cidade de deus',
    'algo semelhante a se7en',
    'indica filmes iguais a esse',
    'me mostra filmes similares a toy story',
    'gostei muito desse filme me da parecidos',
  ],
  lancamentos: [
    'quais sao os lancamentos mais recentes',
    'filmes novos que sairam agora',
    'o que esta em cartaz nos cinemas',
    'estreias recentes de 2026',
    'novidades do cinema esse mes',
    'filmes recem lancados de terror',
    'quais os ultimos lancamentos de acao',
    'filmes novos para assistir hoje',
    'o que lancou recentemente no cinema',
    'estreias da semana no tmdb',
    'filmes atuais que acabaram de sair',
    'novos filmes de ficcao cientifica',
    'lancamentos mais populares do momento',
    'quais filmes estrearam esse ano',
  ],
  sinopse: [
    'qual a sinopse de interestelar',
    'sobre o que e o filme parasita',
    'me conta a historia de clube da luta',
    'resumo do filme duna',
    'do que se trata o filme origem',
    'qual o enredo de matrix',
    'explica o final de clube da luta',
    'como termina o filme ilha do medo',
    'qual o desfecho de interestelar',
    'fala sobre o filme oppenheimer',
    'me da detalhes sobre batman',
    'sinopse desse filme por favor',
    'o que acontece em cidade de deus',
    'qual a trama de pulp fiction',
    'me explica a historia desse filme',
    'o que voce sabe sobre o filme coringa',
    'ano de lancamento do filme interestelar',
    'ano de lancamento de interestelar',
    'qual o ano de lancamento de parasita',
    'que ano lancou clube da luta',
    'qual ano lancou o interestelar',
    'quando saiu o filme duna',
    'data de lancamento de origem',
  ],
  onde_assistir: [
    'onde assistir interestelar',
    'onde assistir',
    'em qual streaming tem duna',
    'onde passa o filme parasita',
    'tem clube da luta na netflix',
    'qual plataforma tem matrix',
    'onde posso ver oppenheimer online',
    'esta disponivel no prime video ou max',
    'onde tem esse filme para assistir',
    'qual streaming passa batman',
    'onde encontro cidade de deus para ver',
    'tem na disney plus ou globoplay',
    'onde assistir esse filme no brasil',
    'em qual servico de streaming esta disponivel',
    'onde da pra alugar ou assistir o poderoso chefao',
  ],
  ator_diretor: [
    'filmes dirigidos por christopher nolan',
    'quais filmes tem o leonardo dicaprio',
    'filmes com wagner moura',
    'filmografia de quentin tarantino',
    'quais filmes o martin scorsese dirigiu',
    'filmes com a fernanda torres',
    'elenco e diretor de interestelar',
    'quem dirigiu o filme parasita',
    'filmes estrelados por tom cruise',
    'quais filmes tem a zendaya',
    'diretor e atores principais de duna',
    'filmes feitos por denis villeneuve',
    'trabalhos do ator keanu reeves',
    'quem atua no filme clube da luta',
  ],
  minha_lista: [
    'escolhe um filme da minha lista para eu ver hoje',
    'o que tem na minha watchlist',
    'sorteia um filme da minha lista para assistir',
    'quais filmes eu salvei para ver depois',
    'me indica algo da minha watchlist',
    'tem alguma comedia na minha lista',
    'escolhe um terror da minha lista de desejos',
    'quantos filmes tenho salvos na lista',
    'qual filme da minha lista combina mais comigo',
    'me ajuda a escolher algo que ja salvei',
    'ver minha lista para assistir depois',
    'sugere um filme da minha watchlist agora',
  ],
  match_sala: [
    'qual filme combina com a minha sala',
    'o que assistir na sala com meus amigos',
    'tem algum match na nossa sala',
    'sugere um filme para a proxima sessao da sala',
    'qual filme deu match nas nossas listas',
    'o que o pessoal da sala quer assistir',
    'indica um filme para votarmos na sala',
    'quais filmes tem match na sala',
    'escolhe um filme para assistir em grupo na sala',
    'sintonia da sala e filmes em comum',
    'o que achamos dos filmes na sala',
    'recomendacao para nossa sessao em grupo',
    'quais sao as minhas salas',
    'quem participa da sala',
  ],
  meu_perfil: [
    'qual e o ultimo filme que eu avaliei',
    'ultimo filme que assisti e avaliei',
    'quais filmes eu ja avaliei no diario',
    'qual foi a minha ultima avaliacao',
    'quais filmes eu dei nota 5',
    'qual e o meu genero favorito',
    'quantos filmes eu ja assisti no total',
    'qual a minha media de notas no diario',
    'resumo do meu perfil e estatisticas',
    'analise do meu gosto cinematografico',
    'qual foi minha resenha no diario',
    'meus filmes favoritos no watchtime',
    'historico do meu diario de filmes',
    'quanto tempo de filme eu ja assisti',
    'o que eu mais assisto no meu perfil',
    'mostra minhas estatisticas pessoais',
    'filme mais bem avaliado por mim',
    'qual filme eu dei maior nota',
  ],
  ajuda_site: [
    'como funciona o watchtime',
    'o que voce consegue fazer',
    'como funciona o match da sala',
    'pra que serve a aba diario',
    'como criar ou entrar em uma sala',
    'como trocar de perfil',
    'como editar meu nome ou foto de perfil',
    'como funciona essa inteligencia artificial local',
    'quais comandos voce entende',
    'ajuda sobre as funcionalidades do site',
    'como salvo um filme na watchlist',
    'como avaliar um filme no diario',
    'como funciona a votacao da proxima sessao',
    'explica os recursos do site watchtime',
    'o que e o perfil publico de amigos',
    'voce usa internet ou roda offline',
  ],
};

const conversationMemory = {
  lastSubject: '',
  lastGenreId: null,
  lastGenreName: null,
  lastStreaming: null,
  lastCountry: null,
  lastIntent: null,
  turnCount: 0,
};

export function normalizeText(text) {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9+\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stemPtBr(word) {
  if (!word || word.length <= 3) return word;
  return word
    .replace(/(amentos|imentos|amento|imento|acoes|icoes|acao|icao)$/, '')
    .replace(/(adores|adoras|ador|adora|istas|ista|ismos|ismo)$/, '')
    .replace(/(aveis|iveis|avel|ivel|mente|idades|idade)$/, '')
    .replace(/(aram|eram|iram|ava|iam|ando|endo|indo|ado|ido|ei|ou|iu)$/, '')
    .replace(/(os|as|es|s)$/, '');
}

function tokenize(text) {
  const clean = normalizeText(text);
  if (!clean) return [];

  const rawWords = clean.split(' ');
  const unigrams = [];

  for (const w of rawWords) {
    if (w === 'eu' || w === 'meu' || w === 'minha' || w === 'meus' || w === 'minhas' || w === 'nosso' || w === 'nossa') {
      unigrams.push(stemPtBr(w));
      continue;
    }
    if (w.length > 1 && !STOPWORDS.has(w)) {
      unigrams.push(stemPtBr(w));
    }
  }

  const bigrams = [];
  for (let i = 0; i < unigrams.length - 1; i++) {
    bigrams.push(`${unigrams[i]}_${unigrams[i + 1]}`);
  }

  return [...unigrams, ...bigrams];
}

function loadCustomSamples() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveCustomSamples(data) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignora falha de armazenamento
  }
}

function loadImplicitUsage() {
  try {
    const raw = localStorage.getItem(USAGE_LEARNING_KEY);
    if (!raw) return { tokenIntentBoosts: {}, clickedQueries: [] };
    const parsed = JSON.parse(raw);
    return {
      tokenIntentBoosts: parsed?.tokenIntentBoosts && typeof parsed.tokenIntentBoosts === 'object' ? parsed.tokenIntentBoosts : {},
      clickedQueries: Array.isArray(parsed?.clickedQueries) ? parsed.clickedQueries : [],
    };
  } catch {
    return { tokenIntentBoosts: {}, clickedQueries: [] };
  }
}

function saveImplicitUsage(data) {
  try {
    localStorage.setItem(USAGE_LEARNING_KEY, JSON.stringify(data));
  } catch {
    // Ignora falha de armazenamento
  }
}

export function recordImplicitUsage(prompt, intent, clickedMovieTitle = '') {
  const cleanPrompt = normalizeText(prompt);
  if (!cleanPrompt || !INTENT_LABELS[intent]) return;

  const usage = loadImplicitUsage();
  const tokens = tokenize(cleanPrompt).filter(t => !t.includes('_') && t.length >= 3);

  for (const tok of tokens.slice(0, 6)) {
    const key = `${intent}::${tok}`;
    const current = Number(usage.tokenIntentBoosts[key] || 0);
    usage.tokenIntentBoosts[key] = Math.min(2.5, Number((current + 0.15).toFixed(2)));
  }

  if (clickedMovieTitle) {
    usage.clickedQueries = [
      { prompt: cleanPrompt, intent, movieTitle: clickedMovieTitle, at: Date.now() },
      ...usage.clickedQueries.filter(item => !(item.prompt === cleanPrompt && item.movieTitle === clickedMovieTitle)),
    ].slice(0, 50);
  }

  saveImplicitUsage(usage);
}

let cachedModel = null;

function buildNaiveBayesModel() {
  const customSamples = loadCustomSamples();
  const intents = Object.keys(INTENT_LABELS);

  const vocabulary = new Set();
  const wordCountsByIntent = {};
  const totalTokensByIntent = {};
  const docCountByIntent = {};
  let totalDocs = 0;

  for (const intent of intents) {
    wordCountsByIntent[intent] = {};
    totalTokensByIntent[intent] = 0;

    const baseList = BASE_TRAINING_DATA[intent] || [];
    const customList = Array.isArray(customSamples[intent]) ? customSamples[intent] : [];
    const allPhrases = [...baseList, ...customList, ...customList];

    docCountByIntent[intent] = allPhrases.length;
    totalDocs += allPhrases.length;

    for (const phrase of allPhrases) {
      const tokens = tokenize(phrase);
      for (const tok of tokens) {
        vocabulary.add(tok);
        const weight = tok.includes('_') ? 1.8 : 1.0;
        wordCountsByIntent[intent][tok] = (wordCountsByIntent[intent][tok] || 0) + weight;
        totalTokensByIntent[intent] += weight;
      }
    }
  }

  cachedModel = {
    intents,
    vocabulary,
    vocabSize: Math.max(vocabulary.size, 1),
    wordCountsByIntent,
    totalTokensByIntent,
    docCountByIntent,
    totalDocs: Math.max(totalDocs, 1),
  };

  return cachedModel;
}

function getModel() {
  return cachedModel || buildNaiveBayesModel();
}

export function setCloudTrainingSamples(samples = []) {
  const grouped = {};
  for (const row of Array.isArray(samples) ? samples : []) {
    const phrase = String(row?.phrase || '').trim();
    const intent = String(row?.intent || '').trim();
    if (!phrase || !INTENT_LABELS[intent]) continue;
    if (!grouped[intent]) grouped[intent] = [];
    if (!grouped[intent].some(item => normalizeText(item) === normalizeText(phrase))) {
      grouped[intent].push(phrase);
    }
  }
  saveCustomSamples(grouped);
  buildNaiveBayesModel();
}

export function classifyIntent(text) {
  const model = getModel();
  const usage = loadImplicitUsage();
  const clean = normalizeText(text);
  const tokens = tokenize(text);

  if (!clean || tokens.length === 0) {
    return { intent: 'ajuda_site', confidence: 0.5, isLowConfidence: false, scores: {} };
  }

  const isMovieReleaseYearQuery =
    /(ano de lancamento|data de lancamento|que ano lancou|que ano saiu|qual ano lancou|qual ano saiu|quando lancou|quando saiu|ano que lancou|ano que saiu)/.test(clean) &&
    !/(os lancamentos|lancamentos mais recentes|estreias|em cartaz|filmes novos|novos filmes)/.test(clean);

  const hasGenreKeyword = GENRE_DICTIONARY.some(g =>
    g.keywords.some(kw => kw !== 'todos' && new RegExp(`\\b${kw}\\b`).test(clean))
  );
  const isSpecificOtherIntent =
    /(parecidos?\s+com|similares?\s+a|no\s+estilo\s+de|semelhantes?\s+a|iguais?\s+a|mesma\s+pegada|vibe\s+de|lancamento|lancamentos|estreia|em\s+cartaz|recem\s+lancado|novos\s+filmes|filmes\s+novos|watchlist|minha\s+lista|para\s+ver\s+depois|salvei|sala|salas|match|votacao|sessao|grupo|onde\s+assistir|qual\s+streaming|passa\s+em|tem\s+n[ao]\s+|sinopse|enredo|trama|sobre\s+o\s+que|explica\s+o\s+final|como\s+termina|desfecho|dirigid|estrelad|elenco|ator|atriz|filmografia|quem\s+dirigiu|quem\s+atua|meu\s+genero|genero\s+favorito|diario|meu\s+perfil|avaliei|assisti|como\s+funciona|o\s+que\s+e)/.test(clean) ||
    isMovieReleaseYearQuery;

  const logProbs = {};
  let maxLogProb = -Infinity;

  for (const intent of model.intents) {
    let logProb = Math.log((model.docCountByIntent[intent] + 0.5) / (model.totalDocs + model.intents.length * 0.5));

    for (const tok of tokens) {
      const count = model.wordCountsByIntent[intent][tok] || 0;
      const weight = tok.includes('_') ? 1.6 : 1.0;
      const probTokenGivenIntent = (count + 0.6) / (model.totalTokensByIntent[intent] + 0.6 * model.vocabSize);
      logProb += weight * Math.log(probTokenGivenIntent);

      const implicitBoost = Number(usage.tokenIntentBoosts[`${intent}::${tok}`] || 0);
      if (implicitBoost > 0) {
        logProb += implicitBoost * 0.25;
      }
    }

    const hasPersonalMarker = /\b(eu|meu|minha|meus|minhas|mim|diario|perfil|avaliei|assisti|registrei|dei nota|resenha)\b/.test(clean);
    const isGlobalCatalogQuery = /\b(tmdb|catalogo|lancamento|lancamentos|estreia|estreias|cartaz|todos os tempos)\b/.test(clean);

    if (
      !isGlobalCatalogQuery && (
        /(avaliei|dei nota|minha nota|minha resenha|ja assisti|meu diario|meu perfil|minha media|quantos filmes|genero favorito)/.test(clean) ||
        (hasPersonalMarker && /(ultimo|ultima|mais recente|mais bem avaliado|melhor nota|maior nota|nota 5|filme favorito)/.test(clean))
      )
    ) {
      if (intent === 'meu_perfil') logProb += 2.6;
      if (intent === 'recomendar_nota') logProb -= 1.8;
    }
    
    if (/(melhor nota|maiores notas|mais bem avaliado|nota alta|boa nota|nota boa)/.test(clean) && !hasPersonalMarker) {
      if (intent === 'recomendar_nota') logProb += 2.4;
    }

    if (hasGenreKeyword && !isSpecificOtherIntent) {
      if (intent === 'recomendar_nota') logProb += 2.6;
      if (intent === 'recomendar_similar') logProb -= 1.2;
    }

    if (/(como funciona|o que e|pra que serve|ajuda|comandos|offline|trocar.*perfil|editar.*nome|foto.*perfil|avatar)/.test(clean)) {
      if (intent === 'ajuda_site') logProb += 2.4;
    }
    if (/(sala|salas|match|votacao|sessao|amigos|grupo|membros)/.test(clean) && !/(como funciona|o que e|criar.*sala|entrar.*sala)/.test(clean)) {
      if (intent === 'match_sala') logProb += 2.2;
    }
    if (/(watchlist|minha lista|para ver depois|salvei)/.test(clean) && !/(como funciona|como salvo)/.test(clean)) {
      if (intent === 'minha_lista') logProb += 2.2;
    }
    if (/(onde assistir|qual streaming|passa em|tem na netflix|tem no prime|tem na max|tem no disney)/.test(clean)) {
      if (intent === 'onde_assistir') logProb += 2.4;
    }
    if (/(sinopse|enredo|trama|sobre o que|explica o final|como termina|desfecho)/.test(clean) || isMovieReleaseYearQuery) {
      if (intent === 'sinopse') logProb += 2.8;
      if (isMovieReleaseYearQuery && intent === 'lancamentos') logProb -= 3.0;
    }
    if (/(parecido com|similar a|no estilo de|semelhante a|mesma pegada)/.test(clean)) {
      if (intent === 'recomendar_similar') logProb += 2.4;
    }
    if (/(lancamento|lancamentos|estreia|em cartaz|recem lancado)/.test(clean) && !isMovieReleaseYearQuery) {
      if (intent === 'lancamentos') logProb += 2.2;
    }

    logProbs[intent] = logProb;
    if (logProb > maxLogProb) maxLogProb = logProb;
  }

  let sumExp = 0;
  const expScores = {};
  for (const intent of model.intents) {
    const val = Math.exp(logProbs[intent] - maxLogProb);
    expScores[intent] = val;
    sumExp += val;
  }

  const ranked = model.intents
    .map(intent => ({
      intent,
      probability: sumExp > 0 ? expScores[intent] / sumExp : 0,
    }))
    .sort((a, b) => b.probability - a.probability);

  const top = ranked[0];
  const second = ranked[1] || { intent: 'ajuda_site', probability: 0 };

  conversationMemory.lastIntent = top.intent;
  conversationMemory.turnCount += 1;

  return {
    intent: top.intent,
    confidence: Number(top.probability.toFixed(4)),
    secondIntent: second.intent,
    secondConfidence: Number(second.probability.toFixed(4)),
    isLowConfidence: top.probability < 0.28,
    scores: Object.fromEntries(ranked.map(r => [r.intent, Number(r.probability.toFixed(4))])),
  };
}

export function trainNewSample(phrase, intent) {
  const clean = String(phrase || '').trim();
  if (!clean || !INTENT_LABELS[intent]) return false;

  const custom = loadCustomSamples();
  if (!Array.isArray(custom[intent])) custom[intent] = [];

  if (!custom[intent].some(item => normalizeText(item) === normalizeText(clean))) {
    custom[intent].push(clean);
    saveCustomSamples(custom);
    buildNaiveBayesModel();
  }
  return true;
}

export function resetCustomTraining() {
  try {
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(USAGE_LEARNING_KEY);
  } catch {
    // Ignora
  }
  buildNaiveBayesModel();
}

export function getModelStats() {
  const model = getModel();
  const custom = loadCustomSamples();
  const usage = loadImplicitUsage();

  let customCount = 0;
  const intents = model.intents.map(key => {
    const base = BASE_TRAINING_DATA[key] || [];
    const userAdded = Array.isArray(custom[key]) ? custom[key] : [];
    customCount += userAdded.length;

    return {
      key,
      label: INTENT_LABELS[key],
      sampleCount: base.length + userAdded.length,
      customCount: userAdded.length,
      examples: [...userAdded.slice(-2), ...base.slice(0, 3)].slice(0, 4),
    };
  });

  return {
    vocabSize: model.vocabSize,
    totalSamples: intents.reduce((acc, item) => acc + item.sampleCount, 0),
    customCount,
    implicitCount: Object.keys(usage.tokenIntentBoosts || {}).length,
    intents,
  };
}

export function extractEntities(text) {
  const original = String(text || '').trim();
  const clean = normalizeText(original);

  let genreId = null;
  let genreName = null;
  for (const genre of GENRE_DICTIONARY) {
    if (genre.keywords.some(kw => new RegExp(`\\b${kw}\\b`).test(clean))) {
      genreId = genre.id;
      genreName = genre.name;
      break;
    }
  }

  const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  let streaming = null;
  for (const st of STREAMING_DICTIONARY) {
    if (st.aliases.some(alias => new RegExp(`(?:^|\\s)${escapeRegex(alias)}(?:$|\\s)`).test(clean))) {
      streaming = st;
      break;
    }
  }

  let country = null;
  for (const c of COUNTRY_DICTIONARY) {
    if (c.aliases.some(alias => new RegExp(`\\b${alias}\\b`).test(clean))) {
      country = c;
      break;
    }
  }

  let year = null;
  let decade = null;
  const yearMatch = clean.match(/\b(19\d{2}|20\d{2})\b/);
  if (yearMatch) year = Number(yearMatch[1]);
  const decadeMatch = clean.match(/\banos\s+(70|80|90|2000|2010|2020)\b/);
  if (decadeMatch) decade = decadeMatch[1];

  const asksEnding = /(explica o final|explicacao do final|como termina|qual o final|desfecho|spoiler)/.test(clean);
  const asksReleaseYear = /(ano de lancamento|data de lancamento|que ano lancou|que ano saiu|qual ano lancou|qual ano saiu|quando lancou|quando saiu|ano que lancou|ano que saiu|ano do filme|ano desse filme)/.test(clean);

  const quotedMatch = original.match(/[“"']([^“"']{2,})[”"']/);

  let subject = original
    .replace(/^[“"'`]+|[”"'`]+$/g, '')
    .replace(/[?!.]+$/g, '')
    .replace(/^(oi|ola|ei|watchbot|bot)[,\s]+/i, '')
    .replace(
      /^(qual\s+(e\s+|foi\s+)?(o\s+)?ano\s+(de\s+lancamento|que\s+lancou|que\s+saiu|do\s+filme)\s+(de|do|da)\s+(o\s+filme\s+|a\s+serie\s+|filme\s+|serie\s+)?)/i,
      ''
    )
    .replace(
      /^(ano\s+(de\s+lancamento|que\s+lancou|que\s+saiu)\s+(de|do|da)\s+(o\s+filme\s+|a\s+serie\s+|filme\s+|serie\s+)?)/i,
      ''
    )
    .replace(
      /^(data\s+(de\s+lancamento|de\s+estreia)\s+(de|do|da)\s+(o\s+filme\s+|a\s+serie\s+|filme\s+|serie\s+)?)/i,
      ''
    )
    .replace(
      /^(qual\s+ano\s+(lancou|saiu|estreou)\s+(o\s+filme\s+|a\s+serie\s+|o\s+|a\s+)?)/i,
      ''
    )
    .replace(
      /^(que\s+ano\s+(lancou|saiu|estreou)\s+(o\s+filme\s+|a\s+serie\s+|o\s+|a\s+)?)/i,
      ''
    )
    .replace(
      /^(quando\s+(lancou|saiu|estreou)\s+(o\s+filme\s+|a\s+serie\s+|o\s+|a\s+)?)/i,
      ''
    )
    .replace(
      /^(me\s+)?(recomenda|indica|sugere|mostra|busca|procura|fala|explica|diz|conta)\s+(um\s+|uma\s+|uns\s+|umas\s+|o\s+|a\s+)?/i,
      ''
    )
    .replace(
      /^(qual\s+(e\s+|foi\s+)?(a\s+|o\s+)?(sinopse|historia|enredo|trama|final|desfecho)\s+(de|do|da)\s+(o\s+filme\s+|a\s+serie\s+|filme\s+|serie\s+)?)/i,
      ''
    )
    .replace(/^(sobre\s+o\s+que\s+(e|fala)\s+(o\s+filme\s+|filme\s+)?)/i, '')
    .replace(/^(onde\s+(posso\s+|da\s+pra\s+|consigo\s+)?(assistir|ver|encontrar)(\s+(o\s+filme\s+|filme\s+))?)/i, '')
    .replace(/^(em\s+qual\s+(streaming|plataforma)\s+(tem|passa|esta)(\s+(o\s+filme\s+|filme\s+))?)/i, '')
    .replace(/^(tem\s+)(.+?)(\s+na\s+netflix|\s+no\s+prime|\s+na\s+max|\s+no\s+disney.*|\s+online)$/i, '$2')
    .replace(/^(filmes?\s+)?(parecidos?\s+com|similares?\s+a|no\s+estilo\s+de|semelhantes?\s+a|iguais?\s+a)\s+/i, '')
    .replace(/^(filmes?\s+)?(dirigidos?\s+por|feitos?\s+por|com\s+o\s+ator|com\s+a\s+atriz|com)\s+/i, '')
    .replace(/^(o\s+filme\s+|a\s+serie\s+|filme\s+|serie\s+)/i, '')
    .replace(/^[“"'`]+|[”"'`]+$/g, '')
    .trim();

  if (
    quotedMatch &&
    (asksReleaseYear || asksEnding || /^(ano\s+de\s+lancamento|qual\s+ano|que\s+ano|quando|sinopse|onde\s+assistir)/i.test(clean))
  ) {
    subject = quotedMatch[1].trim();
  }

  const genericPhrases = /^(um filme|algum filme|algo|filmes|ele|ela|esse|essa|desse|dessa|disso|esse filme|este filme|filme bom|nota alta|lancamentos|recentes|onde assistir|qual streaming|qual o final|sinopse)$/i;
  const usesPronounReference = /\b(ele|ela|desse|dessa|disso|esse filme|este filme|mesmo filme)\b/.test(clean);

  const isGenreMoodOnly =
    Boolean(genreId) &&
    /(algo|algum|alguma|quero|queria|me\s+indica|me\s+recomenda|me\s+sugere|sugira|hoje|agora)/.test(clean) &&
    !asksReleaseYear &&
    !asksEnding &&
    !/(parecidos?\s+com|similares?\s+a|no\s+estilo\s+de|semelhantes?\s+a|iguais?\s+a|mesma\s+pegada|vibe\s+de|sinopse|enredo|trama|sobre\s+o\s+que|onde\s+(?:posso\s+)?assistir|tem\s+n[ao]\s+|dirigid|estrelad|elenco)/.test(clean);

  if (genericPhrases.test(normalizeText(subject)) || usesPronounReference || isGenreMoodOnly) {
    subject = '';
  }

  let resolvedFromMemory = false;
  if (!subject && !isGenreMoodOnly && conversationMemory.lastSubject) {
    subject = conversationMemory.lastSubject;
    resolvedFromMemory = true;
  }

  if (!genreId && /\b(mesmo genero|nesse estilo|desse genero)\b/.test(clean) && conversationMemory.lastGenreId) {
    genreId = conversationMemory.lastGenreId;
    genreName = conversationMemory.lastGenreName;
  }

  if (subject && !resolvedFromMemory && subject.length >= 2) {
    conversationMemory.lastSubject = subject;
  }
  if (genreId) {
    conversationMemory.lastGenreId = genreId;
    conversationMemory.lastGenreName = genreName;
  }
  if (streaming) conversationMemory.lastStreaming = streaming;
  if (country) conversationMemory.lastCountry = country;

  return {
    subject,
    resolvedFromMemory,
    genreId,
    genreName,
    streaming,
    country,
    year,
    decade,
    asksEnding,
    asksReleaseYear,
    memoryContext: { ...conversationMemory },
  };
}

function buildMovieDocument(movie) {
  const genreNames = Array.isArray(movie.genre_ids)
    ? movie.genre_ids.map(id => TMDB_GENRE_ID_TO_NAME[id] || '').filter(Boolean).join(' ')
    : (movie.genre || '');

  return [
    movie.title || '',
    movie.original_title || '',
    genreNames,
    genreNames,
    movie.overview || '',
    movie.director || '',
    movie.actors || '',
  ].join(' ');
}

export function rankByTfIdfCosine(movies, diary = [], queryContext = '') {
  if (!Array.isArray(movies) || movies.length === 0) return [];

  const likedEntries = Array.isArray(diary)
    ? diary.filter(d => Number(d.rating) >= 3.5)
    : [];

  const dislikedGenres = new Set(
    (Array.isArray(diary) ? diary.filter(d => Number(d.rating) > 0 && Number(d.rating) <= 2) : [])
      .flatMap(d => tokenize(d.genre || ''))
  );

  const userProfileParts = [];
  for (const entry of likedEntries) {
    const rating = Number(entry.rating) || 4;
    const repeat = rating >= 5 ? 3 : 2;
    const entryText = `${entry.title || ''} ${entry.genre || ''} ${entry.review || ''}`;
    for (let i = 0; i < repeat; i++) {
      userProfileParts.push(entryText);
    }
  }

  if (queryContext) {
    userProfileParts.push(queryContext, queryContext);
  }

  const userProfileText = userProfileParts.join(' ');
  const userTokens = tokenize(userProfileText);

  if (userTokens.length === 0) {
    return [...movies]
      .sort((a, b) => (Number(b.vote_average) || 0) - (Number(a.vote_average) || 0))
      .map(m => ({
        ...m,
        aiAffinity: Math.min(95, Math.max(55, Math.round((Number(m.vote_average) || 7) * 10))),
        aiReasons: Array.isArray(m.genre_ids)
          ? m.genre_ids.map(id => TMDB_GENRE_ID_TO_NAME[id]).filter(Boolean).slice(0, 2)
          : [],
      }));
  }

  const movieTokenLists = movies.map(m => tokenize(buildMovieDocument(m)));
  const allDocs = [userTokens, ...movieTokenLists];
  const totalDocs = allDocs.length;

  const docFreq = new Map();
  for (const docTokens of allDocs) {
    const unique = new Set(docTokens);
    for (const tok of unique) {
      docFreq.set(tok, (docFreq.get(tok) || 0) + 1);
    }
  }

  const toTfIdfVector = (docTokens) => {
    const tf = new Map();
    for (const tok of docTokens) {
      tf.set(tok, (tf.get(tok) || 0) + 1);
    }
    const vec = new Map();
    const len = Math.max(docTokens.length, 1);
    for (const [tok, count] of tf.entries()) {
      const df = docFreq.get(tok) || 1;
      const idf = Math.log((totalDocs + 1) / (df + 0.5)) + 1;
      vec.set(tok, (count / len) * idf);
    }
    return vec;
  };

  const userVec = toTfIdfVector(userTokens);
  let userNorm = 0;
  for (const val of userVec.values()) userNorm += val * val;
  userNorm = Math.sqrt(userNorm);

  const scored = movies.map((movie, idx) => {
    const movieVec = toTfIdfVector(movieTokenLists[idx]);
    let dotProduct = 0;
    let movieNorm = 0;
    const matchedTerms = [];

    for (const [tok, mVal] of movieVec.entries()) {
      movieNorm += mVal * mVal;
      const uVal = userVec.get(tok);
      if (uVal) {
        const contribution = uVal * mVal;
        dotProduct += contribution;
        if (!tok.includes('_') && tok.length >= 4) {
          matchedTerms.push({ tok, score: contribution });
        }
      }
    }

    movieNorm = Math.sqrt(movieNorm);
    const cosineSim = (userNorm > 0 && movieNorm > 0) ? dotProduct / (userNorm * movieNorm) : 0;

    let penalty = 0;
    for (const tok of movieTokenLists[idx]) {
      if (dislikedGenres.has(tok)) penalty += 0.03;
    }

    const tmdbBoost = ((Number(movie.vote_average) || 6.5) / 10) * 0.18;
    const rawScore = Math.max(0, cosineSim * 2.4 + tmdbBoost - penalty);
    const aiAffinity = Math.min(99, Math.max(42, Math.round(45 + rawScore * 52)));

    const movieGenres = Array.isArray(movie.genre_ids)
      ? movie.genre_ids.map(id => TMDB_GENRE_ID_TO_NAME[id]).filter(Boolean).slice(0, 2)
      : [];

    const topKeywords = matchedTerms
      .sort((a, b) => b.score - a.score)
      .slice(0, 2)
      .map(item => item.tok);

    return {
      ...movie,
      aiAffinity,
      aiReasons: movieGenres.length > 0 ? movieGenres : topKeywords,
      _finalRank: cosineSim * 0.72 + ((Number(movie.vote_average) || 0) / 10) * 0.28 - penalty,
    };
  });

  return scored
    .sort((a, b) => b._finalRank - a._finalRank)
    .map(({ _finalRank, ...cleanMovie }) => cleanMovie);
}

function getFavoriteGenreFromDiary(diary) {
  const counts = new Map();
  for (const entry of diary) {
    const raw = String(entry.genre || '').trim();
    if (!raw || raw === 'N/A') continue;
    const weight = Math.max(1, Number(entry.rating) || 3);
    raw.split(',').map(g => g.trim()).filter(Boolean).forEach(g => {
      counts.set(g, (counts.get(g) || 0) + weight);
    });
  }
  const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  return sorted[0]?.[0] || '';
}

export function answerFromLocalKnowledge(prompt, { diary = [], watchlist = [], rooms = [] } = {}) {
  const clean = normalizeText(prompt);

  const hasPersonalMarker = /\b(eu|meu|minha|meus|minhas|mim|diario|avaliei|assisti|registrei|dei nota)\b/.test(clean);
  const isGlobalCatalogQuery = /\b(tmdb|catalogo|lancamento|lancamentos|estreia|estreias|cartaz|todos os tempos)\b/.test(clean);

  if (
    !isGlobalCatalogQuery &&
    /(vi por ultimo|avaliei por ultimo|ultima avaliacao|(?:ultimo|ultima|mais recente).*(?:avaliei|assisti|registrei|diario|que vi\b))/.test(clean) &&
    !/(criar|entrar|sala|perfil)/.test(clean)
  ) {
    if (!diary.length) {
      return 'Você ainda não avaliou nenhum filme no seu Diário pessoal. Abra qualquer filme e clique em "Registrar no Diário" para começar!';
    }
    const last = diary[0];
    return `O último filme registrado no seu Diário foi "${last.title}" com nota ★ ${last.rating}/5${last.platform ? ` (assistido em ${last.platform})` : ''}${last.review ? `. Sua resenha: "${last.review}"` : '.'}`;
  }

  if (
    !isGlobalCatalogQuery && (
      /(filme mais bem avaliado por mim|minha maior nota|minha melhor nota|meu filme favorito)/.test(clean) ||
      (hasPersonalMarker && /(mais bem avaliado|melhor nota|maior nota|nota 5|estrelas|filme favorito)/.test(clean))
    )
  ) {
    if (!diary.length) {
      return 'Você ainda não tem avaliações no seu Diário para eu consultar sua maior nota.';
    }
    const topRating = Math.max(...diary.map(d => Number(d.rating) || 0));
    const bestMovies = diary.filter(d => Number(d.rating) === topRating).slice(0, 5);
    const listText = bestMovies.map(m => `"${m.title}" (★ ${m.rating}/5)`).join(', ');
    return `Sua maior nota registrada no Diário é ★ ${topRating}/5, dada a: ${listText}.`;
  }

  if (/(genero favorito|meu genero|o que eu mais assisto|estilo favorito)/.test(clean)) {
    const favGenre = getFavoriteGenreFromDiary(diary);
    if (!favGenre) {
      return 'Ainda não há gêneros suficientes registrados nas suas avaliações do Diário para definir seu gênero favorito.';
    }
    return `Com base no seu Diário e nas suas notas, o gênero que mais aparece no seu perfil é **${favGenre}**.`;
  }

  if (/(criar.*sala|nova.*sala|entrar.*sala|codigo.*sala|como funciona.*sala|o que e.*sala)/.test(clean)) {
    return 'Na aba **Salas**, você pode criar uma nova sala (que gera um código de 6 dígitos para compartilhar com amigos/parceiro) ou entrar em uma sala existente digitando o código. Dentro da sala você vê os membros ativos, dá Match nas Watchlists, indica filmes para a Próxima Sessão e avalia filmes juntos.';
  }

  if (/(trocar.*perfil|mudar.*perfil|editar.*nome|foto.*perfil|avatar|perfil publico)/.test(clean)) {
    return 'Na aba **Perfil**, você pode editar seu nome clicando no ícone de lápis ao lado do seu nome, e trocar ou remover sua foto de perfil clicando no círculo do avatar. Para ver o perfil de outro membro da sala, abra a sala e clique no nome dele em **Membros Ativos**.';
  }

  if (/(match|votacao|proxima sessao|sintonia)/.test(clean)) {
    return 'Na aba **Salas**, o **Match da Sala & Próxima Sessão** cruza automaticamente os filmes salvos na lista "Para ver depois" dos membros, permite indicar filmes para votação ("Topo assistir!") e sortear um filme para a sessão.';
  }

  if (/(como funciona|funcionalidades|o que o site faz|sobre o site|ajuda|comandos)/.test(clean)) {
    return 'O **WatchTime** reúne **Catálogo** (exploração e filtros por gênero/streaming/país/ano), **Salas** (diário compartilhado, Match e Próxima Sessão), **IA** (recomendações personalizadas + chat WatchBot local com aprendizado) e **Perfil** (seu Diário histórico com filtros por gênero, nota e busca, além da Watchlist "Para ver depois").';
  }

  const avg = diary.length
    ? (diary.reduce((acc, d) => acc + Number(d.rating || 0), 0) / diary.length).toFixed(1)
    : null;

  return `Você tem **${diary.length} filme(s)** no Diário${avg ? ` (média ★ ${avg}/5)` : ''}, **${watchlist.length} filme(s)** na Watchlist ("Para ver depois") e participa de **${rooms.length} sala(s)** no WatchTime.`;
}