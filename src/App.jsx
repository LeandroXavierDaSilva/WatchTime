import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { 
  Search, User, Star, Bookmark, LogOut, X, 
  Calendar, Clapperboard, Shield, Play, Users, Sparkles, Tv, Key, Edit3, Trash2, ArrowLeft, Filter, Plus, Globe, Tag, ChevronLeft, ChevronRight, Check,
  Send, Bot, Heart, Shuffle, BarChart3, ThumbsUp, Brain, MessageSquare
} from 'lucide-react';
import { createClient } from '@supabase/supabase-js';
import { 
  classifyIntent, extractEntities, rankByTfIdfCosine, INTENT_LABELS, 
  trainNewSample, resetCustomTraining, getModelStats, setCloudTrainingSamples,
  answerFromLocalKnowledge, recordImplicitUsage, normalizeText
} from './services/localAiModel';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;

const supabase = (SUPABASE_URL && SUPABASE_KEY) ? createClient(SUPABASE_URL, SUPABASE_KEY) : null;

const TMDB_API_KEY = '5f4dcdde8ea6335d5a63bf674d84d113';
const BASE_URL = 'https://api.themoviedb.org/3';
const IMG_URL = 'https://image.tmdb.org/t/p/w500';

const countryMap = { 
  'US': 'Estados Unidos', 'BR': 'Brasil', 'KR': 'Coreia do Sul', 'JP': 'Japão', 
  'GB': 'Reino Unido', 'FR': 'França', 'ES': 'Espanha', 'IT': 'Itália', 
  'DE': 'Alemanha', 'CA': 'Canadá', 'MX': 'México', 'IN': 'Índia', 
  'AR': 'Argentina', 'CN': 'China', 'AU': 'Austrália', 'RU': 'Rússia', 'SE': 'Suécia' 
};

const countryName = (code) => {
  if (!code) return '';
  if (countryMap[code]) return countryMap[code];
  try { return new Intl.DisplayNames(['pt-BR'], { type: 'region' }).of(code) || code; } catch (e) { return code; }
};

const mapGenreName = (name) => {
  const clean = String(name || '').trim();
  if (!clean) return '';
  return /^thriller$/i.test(clean) ? 'Suspense' : clean;
};

const formatGenreList = (raw) => {
  if (!raw || raw === 'N/A') return raw || '';
  return String(raw)
    .split(',')
    .map(g => mapGenreName(g))
    .filter(Boolean)
    .join(', ');
};

const formatRuntime = (minutes) => {
  const mins = Number(minutes);
  if (!mins || mins <= 0) return '';
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  if (hours === 0) return `${remMins}min`;
  if (remMins === 0) return `${hours}h`;
  return `${hours}h ${remMins}min`;
};

const AI_TEMPLATES = ['Porque você assistiu a', 'Como você assistiu a', 'Porque você gostou de'];

const norm = (v) => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

const cleanSearchTitle = (text) =>
  String(text || '')
    .replace(/[,:;!?()[\]{}"'“”‘’–—-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const normalizeTitleKey = (text) => cleanSearchTitle(norm(text));

const extractTmdbMovieId = (text) => {
  const trimmed = String(text || '').trim();
  const urlMatch = trimmed.match(/themoviedb\.org\/movie\/(\d+)/i);
  if (urlMatch) return urlMatch[1];
  const prefixMatch = trimmed.match(/^tmdb[:\s#]+(\d+)$/i);
  if (prefixMatch) return prefixMatch[1];
  return null;
};

const rankSearchResults = (results, rawQuery) => {
  const qKey = normalizeTitleKey(rawQuery);
  if (!qKey) return results;
  const score = (m) => {
    const tKey = normalizeTitleKey(m.title || m.name || '');
    const origKey = normalizeTitleKey(m.original_title || m.original_name || '');
    if (tKey === qKey || origKey === qKey) return 100;
    if (tKey.startsWith(qKey) || origKey.startsWith(qKey)) return 80;
    if (tKey.includes(qKey) || origKey.includes(qKey)) return 60;
    return 0;
  };
  return results
    .map((item, idx) => ({ item, idx, s: score(item) }))
    .sort((a, b) => (b.s - a.s) || (a.idx - b.idx))
    .map(x => x.item);
};

const searchMoviesSmart = async (rawQuery, { includePeople = true } = {}) => {
  const directId = extractTmdbMovieId(rawQuery);
  if (directId) {
    try {
      const res = await fetch(`${BASE_URL}/movie/${directId}?api_key=${TMDB_API_KEY}&language=pt-BR`);
      if (res.ok) {
        const movie = await res.json();
        return movie?.id ? [movie] : [];
      }
    } catch (e) {}
  }

  const cleaned = cleanSearchTitle(rawQuery) || rawQuery.trim();
  const requests = [1, 2, 3].map(p =>
    fetch(`${BASE_URL}/search/movie?api_key=${TMDB_API_KEY}&language=pt-BR&region=BR&include_adult=false&query=${encodeURIComponent(cleaned)}&page=${p}`)
      .then(r => r.json())
      .then(d => d.results || [])
      .catch(() => [])
  );

  if (includePeople) {
    requests.push(
      fetch(`${BASE_URL}/search/person?api_key=${TMDB_API_KEY}&language=pt-BR&query=${encodeURIComponent(cleaned)}&page=1`)
        .then(r => r.json())
        .then(d => (d.results || []).flatMap(p => (p.known_for || []).filter(kf => kf.media_type === 'movie')))
        .catch(() => [])
    );
  }

  const batches = await Promise.all(requests);
  const unique = Array.from(new Map(batches.flat().filter(m => m && m.id && m.poster_path).map(m => [m.id, m])).values());
  return rankSearchResults(unique, rawQuery);
};

const COUNTRY_ALIASES = {
  brasil: 'brasil', brasileiro: 'brasil', coreano: 'coreia', coreia: 'coreia', korea: 'coreia', dorama: 'coreia', doramas: 'coreia',
  espanhol: 'espanha', espanha: 'espanha', frances: 'franca', franca: 'franca', japao: 'japao', japones: 'japao',
  americano: 'estados unidos', eua: 'estados unidos'
};

const PLATFORM_ALIASES = { hbo: 'max', amazon: 'prime', 'disney+': 'disney' };
const IGNORED_SEARCH_WORDS = ['nota', 'notas', 'estrela', 'estrelas'];
const MONTH_NAMES = { janeiro: 1, fevereiro: 2, marco: 3, abril: 4, maio: 5, junho: 6, julho: 7, agosto: 8, setembro: 9, outubro: 10, novembro: 11, dezembro: 12 };
const MONTH_ABBR = { jan: 1, fev: 2, mar: 3, abr: 4, mai: 5, jun: 6, jul: 7, ago: 8, set: 9, out: 10, nov: 11, dez: 12 };
const MONTH_RE = [...Object.keys(MONTH_NAMES), ...Object.keys(MONTH_ABBR)].join('|');

const parseDateTerms = (q) => {
  const dates = [];
  let rest = ` ${q} `;
  const take = (re, build) => {
    rest = rest.replace(re, (...m) => { const d = build(m); if (d) { dates.push(d); return ' '; } return m[0]; });
  };
  const fullYear = (y) => (y === undefined || y === null || y === '') ? null : (String(y).length === 2 ? 2000 + Number(y) : Number(y));
  const okDay = (d) => d >= 1 && d <= 31;
  const okMonth = (m) => m >= 1 && m <= 12;
  const monthNum = (w) => MONTH_NAMES[w] || MONTH_ABBR[w];
  take(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/g, m => (okMonth(+m[2]) && okDay(+m[3])) ? { y: +m[1], m: +m[2], d: +m[3] } : null);
  take(/\b(?:dia\s+)?(\d{1,2})[/-](\d{1,2})(?:[/-](\d{4}|\d{2}))?\b/g, m => (okDay(+m[1]) && okMonth(+m[2])) ? { d: +m[1], m: +m[2], y: fullYear(m[3]) } : null);
  take(new RegExp(`\\b(?:dia\\s+)?(\\d{1,2})\\s+(?:de\\s+)?(${MONTH_RE})\\b\\.?(?:\\s+(?:de\\s+)?(\\d{4}))?`, 'g'),
    m => okDay(+m[1]) ? { d: +m[1], m: monthNum(m[2]), y: fullYear(m[3]) } : null);
  take(new RegExp(`\\b(${Object.keys(MONTH_NAMES).join('|')})\\b(?:\\s+(?:de\\s+)?(\\d{4}))?`, 'g'),
    m => ({ m: MONTH_NAMES[m[1]], y: fullYear(m[2]), d: null, bare: true, word: m[1] }));
  take(/\bdia\s+(\d{1,2})\b/g, m => okDay(+m[1]) ? { d: +m[1], m: null, y: null } : null);
  return { dates, rest };
};

const dateMatches = (spec, isoDates) => isoDates.some(iso => {
  const [y, m, d] = iso.split('-').map(Number);
  return (spec.d == null || spec.d === d) && (spec.m == null || spec.m === m) && (spec.y == null || spec.y === y);
});

const matchesProfileSearch = (entry, meta, query) => {
  const { dates, rest } = parseDateTerms(norm(query));
  const tokens = rest.split(/\s+/).filter(t => t && !IGNORED_SEARCH_WORDS.includes(t));
  if (tokens.length === 0 && dates.length === 0) return true;
  const m = meta || {};
  const pick = (a, b) => (a && a !== 'N/A') ? a : (b || '');
  const hay = norm([
    entry.title, pick(entry.director, m.director), pick(entry.actors, m.actors), formatGenreList(pick(entry.genre, m.genre)),
    pick(entry.country, m.country), pick(entry.year, m.year), entry.platform, entry.review, entry.extra, m.providers
  ].filter(Boolean).join(' | '));
  const isoDates = (entry.dates || [entry.date_watched]).filter(Boolean).map(x => String(x).slice(0, 10));
  const ratings = (entry.ratings || [entry.rating]).filter(v => v !== undefined && v !== null && v !== '').map(Number);

  const datesOk = dates.every(spec => dateMatches(spec, isoDates) || (spec.bare && hay.includes(spec.word)));
  if (!datesOk) return false;
  return tokens.every(t => {
    if (/^\d([.,]\d)?$/.test(t) && ratings.includes(Number(t.replace(',', '.')))) return true;
    if (/^\d+$/.test(t)) return new RegExp(`(^|[^0-9])${t}([^0-9]|$)`).test(hay);            
    if (COUNTRY_ALIASES[t]) return hay.includes(COUNTRY_ALIASES[t]);
    if (PLATFORM_ALIASES[t]) return hay.includes(PLATFORM_ALIASES[t]) || hay.includes(t);
    return hay.includes(t);
  });
};

const watchedTime = (x) => {
  const raw = String(x?.date_watched || '').trim();
  if (!raw) return 0;
  const m = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const parsed = Date.parse(raw);
  return Number.isNaN(parsed) ? 0 : parsed;
};

const byNewestWatched = (list) => {
  const created = (x) => Date.parse(x?.created_at) || 0;
  const num = (x) => (typeof x?.id === 'number' || /^\d+$/.test(String(x?.id ?? ''))) ? Number(x.id) : 0;
  return list.map((item, i) => ({ item, i }))
    .sort((a, b) => (watchedTime(b.item) - watchedTime(a.item)) || (created(b.item) - created(a.item)) || (num(b.item) - num(a.item)) || (a.i - b.i))
    .map(x => x.item);
};

const normalizeProviderName = (raw) => {
  let name = String(raw || '').trim();
  const n = norm(name);
  if (/amazon prime video|prime video/.test(n) && !/channel/.test(n)) return 'Amazon Prime Video';
  if (/apple tv/.test(n) && /channel/.test(n)) return null;   
  if (/amazon/.test(n) && /channel/.test(n)) return null;      
  if (/^apple tv\+?$|^apple tv plus$/.test(n)) return 'Apple TV+';
  name = name.replace(/\s+with ads$/i, '').replace(/\s+com an[uú]ncios$/i, '').replace(/\s+standard with ads$/i, '').trim();
  if (/^mgm\s*(\+|plus)$/i.test(name)) return 'MGM+';
  if (/^claro\s*tv\s*\+?$/i.test(name)) return 'Claro tv+';
  if (/^max$|^hbo max$/i.test(name)) return 'Max';
  return name;
};

const channelOf = (raw) => {
  const name = String(raw || '').trim();
  const n = norm(name);
  let host = null;
  if (/amazon/.test(n) && /channel/.test(n)) host = 'Prime Video';
  else if (/apple tv/.test(n) && /channel/.test(n)) host = 'Apple TV';
  if (!host) return null;
  let channel = name.replace(/\s*(amazon|apple tv)\s*channel$/i, '').replace(/\s*apple tv\s*channel$/i, '').replace(/\s*amazon\s*channel$/i, '').trim();
  channel = channel.replace(/\s*(\+|plus)$/i, '+').replace(/^(\w+)\s+Plus$/i, '$1+');
  return { host, channel: normalizeProviderName(channel) || channel };
};

const summarizeProviders = (br, { includePaid = false } = {}) => {
  if (!br) return '';
  const raw = [...(br.flatrate || []), ...(includePaid ? [...(br.rent || []), ...(br.buy || [])] : [])].map(p => p.provider_name);
  const apps = new Map();     
  const channels = new Map();  
  raw.forEach(r => {
    const ch = channelOf(r);
    if (ch) {
      if (!channels.has(ch.channel)) channels.set(ch.channel, new Set());
      channels.get(ch.channel).add(ch.host);
      return;
    }
    const clean = normalizeProviderName(r);
    if (clean) apps.set(clean, true);
  });
  const parts = [];
  apps.forEach((_, name) => {
    if (channels.has(name)) return;
    parts.push(name);
  });
  channels.forEach((hosts, name) => {
    const list = [...hosts];
    const via = list.length > 1 ? `${list.slice(0, -1).join(', ')} e ${list[list.length - 1]}` : list[0];
    parts.push(apps.has(name) ? `${name} (também via ${via})` : `${name} (via ${via})`);
  });
  return parts.join(', ');
};

const formatCreatedAt = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d)) return '';
  return `${d.toLocaleDateString('pt-BR')} às ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
};

const MovieCarousel = ({ movies, onClick }) => {
  const ref = useRef(null);
  const [edge, setEdge] = useState({ atStart: true, atEnd: false });
  const update = () => {
    const el = ref.current;
    if (!el) return;
    const atStart = el.scrollLeft <= 4;
    const atEnd = el.scrollLeft + el.clientWidth >= el.scrollWidth - 4;
    setEdge(prev => (prev.atStart === atStart && prev.atEnd === atEnd) ? prev : { atStart, atEnd });
  };
  useEffect(() => {
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [movies]);
  const scrollByPage = (dir) => ref.current?.scrollBy({ left: dir * ref.current.clientWidth * 0.85, behavior: 'smooth' });
  const arrow = "absolute top-1/2 -translate-y-1/2 z-20 w-10 h-10 md:w-12 md:h-12 rounded-full bg-slate-950/90 hover:bg-rose-600 border border-slate-700 hover:border-rose-600 text-white flex items-center justify-center shadow-xl transition-colors";
  return (
    <div className="relative">
      {!edge.atStart && <button type="button" aria-label="Anterior" onClick={() => scrollByPage(-1)} className={`${arrow} -left-3 md:-left-5`}><ChevronLeft size={22} /></button>}
      <div ref={ref} onScroll={update} className="flex gap-4 md:gap-6 overflow-x-auto scroll-smooth snap-x px-1 py-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {movies.map(m => (
          <div key={m.id} className="w-36 sm:w-40 md:w-44 lg:w-48 shrink-0 snap-start">
            <MovieCard movie={m} onClick={onClick} />
          </div>
        ))}
      </div>
      {!edge.atEnd && <button type="button" aria-label="Próximos" onClick={() => scrollByPage(1)} className={`${arrow} -right-3 md:-right-5`}><ChevronRight size={22} /></button>}
    </div>
  );
};

const GenreFilterBar = ({
  items,
  selectedValue,
  onSelect,
  inactiveBg = 'bg-slate-900',
  fadeFrom = 'from-slate-950',
  className = ''
}) => {
  const scrollRef = useRef(null);
  const dragState = useRef({ isDown: false, startX: 0, scrollLeft: 0, hasDragged: false });
  const [edge, setEdge] = useState({ atStart: true, atEnd: false });

  const updateEdges = () => {
    const el = scrollRef.current;
    if (!el) return;
    const atStart = el.scrollLeft <= 4;
    const atEnd = el.scrollLeft + el.clientWidth >= el.scrollWidth - 4;
    setEdge(prev => (prev.atStart === atStart && prev.atEnd === atEnd) ? prev : { atStart, atEnd });
  };

  useEffect(() => {
    const el = scrollRef.current;
    updateEdges();
    const raf = requestAnimationFrame(updateEdges);
    window.addEventListener('resize', updateEdges);
    let ro;
    if (el && typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(updateEdges);
      ro.observe(el);
    }
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', updateEdges);
      ro?.disconnect();
    };
  }, [items]);

  const scrollByStep = (dir) => {
    const el = scrollRef.current;
    if (!el) return;
    const step = Math.max(el.clientWidth * 0.7, 220);
    el.scrollBy({ left: dir * step, behavior: 'smooth' });
  };

  const handleMouseDown = (e) => {
    if (e.button !== 0) return;
    const el = scrollRef.current;
    if (!el) return;
    dragState.current = {
      isDown: true,
      startX: e.pageX,
      scrollLeft: el.scrollLeft,
      hasDragged: false
    };
    el.style.scrollBehavior = 'auto';
  };

  const handleMouseMove = (e) => {
    const state = dragState.current;
    if (!state.isDown) return;
    const el = scrollRef.current;
    if (!el) return;
    const dx = e.pageX - state.startX;
    if (Math.abs(dx) > 5) {
      state.hasDragged = true;
    }
    if (state.hasDragged) {
      e.preventDefault();
      el.scrollLeft = state.scrollLeft - dx;
    }
  };

  const stopDragging = () => {
    const el = scrollRef.current;
    if (el) el.style.scrollBehavior = '';
    dragState.current.isDown = false;
  };

  const handleClickCapture = (e) => {
    if (dragState.current.hasDragged) {
      e.stopPropagation();
      e.preventDefault();
      dragState.current.hasDragged = false;
    }
  };

  const fadeVia = fadeFrom === 'from-slate-900' ? 'via-slate-900/85' : 'via-slate-950/85';

  return (
    <div className={`relative ${className}`}>
      {!edge.atStart && (
        <div className={`absolute left-0 top-0 bottom-0 z-20 flex items-center bg-gradient-to-r ${fadeFrom} ${fadeVia} to-transparent pr-5 pl-0.5 pointer-events-none`}>
          <button
            type="button"
            aria-label="Gêneros anteriores"
            onClick={() => scrollByStep(-1)}
            className="pointer-events-auto w-8 h-8 rounded-full bg-slate-900/95 hover:bg-rose-600 border border-slate-700 hover:border-rose-500 text-white flex items-center justify-center shadow-lg transition-colors"
          >
            <ChevronLeft size={18} />
          </button>
        </div>
      )}

      <div
        ref={scrollRef}
        onScroll={updateEdges}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={stopDragging}
        onMouseLeave={stopDragging}
        onClickCapture={handleClickCapture}
        className={`flex flex-nowrap items-center gap-2 overflow-x-auto scroll-smooth touch-pan-x select-none cursor-grab active:cursor-grabbing py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${!edge.atStart ? 'pl-9' : ''} ${!edge.atEnd ? 'pr-9' : ''}`}
      >
        {items.map((item) => {
          const isSelected = selectedValue === item.matchValue;
          return (
            <button
              key={String(item.id)}
              type="button"
              onClick={() => onSelect(item)}
              className={`shrink-0 whitespace-nowrap px-4 py-2 rounded-full text-sm font-medium transition-all ${
                isSelected
                  ? 'bg-rose-600 text-white shadow-lg shadow-rose-900/20'
                  : `${inactiveBg} text-slate-300 hover:bg-slate-800 border border-slate-800`
              }`}
            >
              {item.name}
            </button>
          );
        })}
      </div>

      {!edge.atEnd && (
        <div className={`absolute right-0 top-0 bottom-0 z-20 flex items-center bg-gradient-to-l ${fadeFrom} ${fadeVia} to-transparent pl-5 pr-0.5 pointer-events-none`}>
          <button
            type="button"
            aria-label="Mais gêneros"
            onClick={() => scrollByStep(1)}
            className="pointer-events-auto w-8 h-8 rounded-full bg-slate-900/95 hover:bg-rose-600 border border-slate-700 hover:border-rose-500 text-white flex items-center justify-center shadow-lg transition-colors"
          >
            <ChevronRight size={18} />
          </button>
        </div>
      )}
    </div>
  );
};

const ChatSuggestionsBar = ({ suggestions, onSelect }) => {
  const scrollRef = useRef(null);
  const dragState = useRef({ isDown: false, startX: 0, scrollLeft: 0, hasDragged: false });
  const [isDragging, setIsDragging] = useState(false);
  const [edge, setEdge] = useState({ atStart: true, atEnd: false });

  const updateEdges = () => {
    const el = scrollRef.current;
    if (!el) return;
    const atStart = el.scrollLeft <= 4;
    const atEnd = el.scrollLeft + el.clientWidth >= el.scrollWidth - 4;
    setEdge(prev => (prev.atStart === atStart && prev.atEnd === atEnd) ? prev : { atStart, atEnd });
  };

  useEffect(() => {
    const el = scrollRef.current;
    updateEdges();
    const raf = requestAnimationFrame(updateEdges);
    window.addEventListener('resize', updateEdges);
    let ro;
    if (el && typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(updateEdges);
      ro.observe(el);
    }
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', updateEdges);
      ro?.disconnect();
    };
  }, [suggestions]);

  useEffect(() => {
    const handleWindowMouseMove = (e) => {
      const state = dragState.current;
      if (!state.isDown) return;
      const el = scrollRef.current;
      if (!el) return;
      const dx = e.pageX - state.startX;
      if (Math.abs(dx) > 4) {
        state.hasDragged = true;
      }
      if (state.hasDragged) {
        e.preventDefault();
        el.scrollLeft = state.scrollLeft - dx;
      }
    };

    const handleWindowMouseUp = () => {
      if (!dragState.current.isDown) return;
      dragState.current.isDown = false;
      setIsDragging(false);
      if (scrollRef.current) {
        scrollRef.current.style.scrollBehavior = '';
      }
    };

    window.addEventListener('mousemove', handleWindowMouseMove);
    window.addEventListener('mouseup', handleWindowMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleWindowMouseMove);
      window.removeEventListener('mouseup', handleWindowMouseUp);
    };
  }, []);

  const handleMouseDown = (e) => {
    if (e.button !== 0) return;
    const el = scrollRef.current;
    if (!el) return;
    dragState.current = {
      isDown: true,
      startX: e.pageX,
      scrollLeft: el.scrollLeft,
      hasDragged: false
    };
    setIsDragging(true);
    el.style.scrollBehavior = 'auto';
  };

  const handleClickCapture = (e) => {
    if (dragState.current.hasDragged) {
      e.stopPropagation();
      e.preventDefault();
      dragState.current.hasDragged = false;
    }
  };

  const handleWheel = (e) => {
    const el = scrollRef.current;
    if (!el) return;
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      el.scrollLeft += e.deltaY;
    }
  };

  const scrollByStep = (dir) => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * 200, behavior: 'smooth' });
  };

  return (
    <div className="relative bg-slate-950/90 border-t border-slate-800 shrink-0">
      {!edge.atStart && (
        <div className="absolute left-0 top-0 bottom-0 z-20 flex items-center bg-gradient-to-r from-slate-950 via-slate-950/90 to-transparent pr-4 pl-1.5 pointer-events-none">
          <button
            type="button"
            aria-label="Sugestões anteriores"
            onClick={() => scrollByStep(-1)}
            className="pointer-events-auto w-6 h-6 rounded-full bg-slate-900 hover:bg-rose-600 border border-slate-700 hover:border-rose-500 text-slate-200 hover:text-white flex items-center justify-center shadow transition-colors"
          >
            <ChevronLeft size={14} />
          </button>
        </div>
      )}

      <div
        ref={scrollRef}
        onScroll={updateEdges}
        onMouseDown={handleMouseDown}
        onClickCapture={handleClickCapture}
        onWheel={handleWheel}
        className={`px-3 py-2 flex gap-1.5 overflow-x-auto scroll-smooth touch-pan-x select-none [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${
          isDragging ? 'cursor-grabbing' : 'cursor-grab'
        } ${!edge.atStart ? 'pl-8' : ''} ${!edge.atEnd ? 'pr-8' : ''}`}
      >
        {suggestions.map((sug) => (
          <button
            key={sug}
            type="button"
            draggable={false}
            onClick={() => onSelect(sug)}
            className="shrink-0 whitespace-nowrap text-[11px] bg-slate-900 hover:bg-rose-600/20 text-slate-300 hover:text-rose-300 border border-slate-700 hover:border-rose-600/50 px-2.5 py-1 rounded-full transition-colors"
          >
            {sug}
          </button>
        ))}
      </div>

      {!edge.atEnd && (
        <div className="absolute right-0 top-0 bottom-0 z-20 flex items-center bg-gradient-to-l from-slate-950 via-slate-950/90 to-transparent pl-4 pr-1.5 pointer-events-none">
          <button
            type="button"
            aria-label="Mais sugestões"
            onClick={() => scrollByStep(1)}
            className="pointer-events-auto w-6 h-6 rounded-full bg-slate-900 hover:bg-rose-600 border border-slate-700 hover:border-rose-500 text-slate-200 hover:text-white flex items-center justify-center shadow transition-colors"
          >
            <ChevronRight size={14} />
          </button>
        </div>
      )}
    </div>
  );
};

const MetaChips = ({ genre, country }) => {
  const displayGenre = formatGenreList(genre);
  const genres = (displayGenre && displayGenre !== 'N/A') ? displayGenre.split(',').map(g => g.trim()).filter(Boolean) : [];
  const hasCountry = country && country !== 'N/A';
  if (genres.length === 0 && !hasCountry) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 mb-2 mt-1">
      {genres.map(g => (
        <span key={g} className="text-[11px] font-semibold text-rose-300 bg-rose-600/10 border border-rose-600/30 px-2 py-0.5 rounded-full flex items-center gap-1"><Tag size={10} /> {g}</span>
      ))}
      {hasCountry && (
        <span className="text-[11px] font-semibold text-sky-300 bg-sky-500/10 border border-sky-500/30 px-2 py-0.5 rounded-full flex items-center gap-1"><Globe size={10} /> {country}</span>
      )}
    </div>
  );
};

const GENRES = [
  { id: '', name: '🔥 Populares' },
  { id: 28, name: 'Ação' },
  { id: 16, name: 'Animação' },
  { id: 12, name: 'Aventura' },
  { id: 35, name: 'Comédia' },
  { id: 80, name: 'Crime' },
  { id: 99, name: 'Documentário' },
  { id: 18, name: 'Drama' },
  { id: 10751, name: 'Família' },
  { id: 14, name: 'Fantasia' },
  { id: 37, name: 'Faroeste' },
  { id: 878, name: 'Ficção Científica' },
  { id: 10752, name: 'Guerra' },
  { id: 36, name: 'História' },
  { id: 9648, name: 'Mistério' },
  { id: 10402, name: 'Música' },
  { id: 10749, name: 'Romance' },
  { id: 53, name: 'Suspense' },
  { id: 27, name: 'Terror' }
];

const CHAT_SUGGESTIONS = [
  'Filme mais bem avaliado por mim',
  'Qual meu gênero favorito?',
  'Filme mais recente que avaliei',
  'Como criar uma sala?',
  'Como trocar de perfil?',
  'Ano de lançamento do filme Interestelar',
  'Suspense com melhor nota no TMDB',
  'Lançamentos mais recentes'
];

const ConfirmModal = ({ dialog, onClose }) => {
  if (!dialog) return null;
  const danger = dialog.danger !== false;
  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-[120] flex items-center justify-center p-4 animate-in fade-in" onClick={() => onClose(false)}>
      <div role="dialog" aria-modal="true" className="w-full max-w-sm bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl p-6 text-center" onClick={(e) => e.stopPropagation()}>
        <div className={`w-14 h-14 mx-auto mb-4 rounded-full flex items-center justify-center ${danger ? 'bg-rose-600/15 text-rose-500' : 'bg-sky-500/15 text-sky-400'}`}>
          <Trash2 size={26} />
        </div>
        <h3 className="text-xl font-bold text-white mb-2">{dialog.title || 'Tem certeza?'}</h3>
        <p className="text-sm text-slate-400 mb-6 leading-relaxed">{dialog.message}</p>
        <div className="flex gap-3">
          <button type="button" autoFocus onClick={() => onClose(false)} className="flex-1 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-bold py-2.5 rounded-lg transition-colors">Cancelar</button>
          <button type="button" onClick={() => onClose(true)} className={`flex-1 ${danger ? 'bg-rose-600 hover:bg-rose-700' : 'bg-sky-600 hover:bg-sky-700'} text-white font-bold py-2.5 rounded-lg transition-colors`}>{dialog.confirmLabel || 'Confirmar'}</button>
        </div>
      </div>
    </div>
  );
};

const Toast = ({ message, type }) => {
  if (!message) return null;
  const bgColor = type === 'error' ? 'bg-red-600' : 'bg-emerald-600';
  return (
    <div className={`fixed bottom-4 left-4 right-4 sm:left-auto sm:right-4 ${bgColor} text-white px-5 py-3 rounded-lg shadow-xl font-medium z-[130] text-center sm:text-left animate-bounce`}>
      {message}
    </div>
  );
};

const MovieCard = React.memo(({ movie, onClick, userRating, onDelete }) => {
  if (!movie.poster_path) return null;
  return (
    <div onClick={() => onClick(movie.id)} className="group relative cursor-pointer rounded-xl overflow-hidden shadow-lg transition-transform hover:scale-105 border border-slate-800 bg-slate-800 aspect-[2/3]">
      <img src={`${IMG_URL}${movie.poster_path}`} alt={movie.title || movie.name} className="w-full h-full object-cover" loading="lazy" decoding="async" />
      
      {userRating && (
        <div className="absolute top-2 right-2 bg-rose-600 text-white text-xs font-bold px-2 py-1 rounded-md z-10 shadow flex items-center gap-1">
          <Star size={12} className="fill-white" /> {userRating}
        </div>
      )}

      {onDelete && (
        <button onClick={onDelete} className="absolute top-2 left-2 bg-slate-950/80 p-1.5 rounded-lg text-slate-400 hover:text-rose-500 opacity-0 group-hover:opacity-100 transition-all z-20" title="Apagar do diário">
          <Trash2 size={16} />
        </button>
      )}

      <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex flex-col justify-end p-4">
        <h3 className="text-white font-bold text-sm leading-tight">{movie.title || movie.name}</h3>
      </div>
    </div>
  );
});

const AuthScreen = ({ showToast }) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [isRegister, setIsRegister] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!supabase) { showToast('Configure as chaves do Supabase!', 'error'); return; }
    setLoading(true);

    try {
      if (isRegister && password.length < 6) {
        showToast('A senha deve ter pelo menos 6 caracteres.', 'error');
        setLoading(false); return;
      }
      if (isRegister) {
        const { error } = await supabase.auth.signUp({ email, password, options: { data: { full_name: name, avatar: '' } } });
        if (error) throw error;
        showToast('Conta criada com sucesso! Você já pode entrar.', 'success');
        setIsRegister(false);
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      }
    } catch (error) {
      showToast(error.status === 422 ? 'Este e-mail já cadastrado.' : 'Erro. Verifique os dados.', 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-[url('https://images.unsplash.com/photo-1574267432553-4b462808152a?q=80&w=2000&auto=format&fit=crop')] bg-cover bg-center">
      <div className="absolute inset-0 bg-slate-950/90 backdrop-blur-sm"></div>
      <div className="relative w-full max-w-md bg-slate-900 p-8 rounded-2xl shadow-2xl border border-slate-800">
        <div className="text-center mb-8">
          <h1 className="text-4xl font-extrabold text-rose-600 tracking-tighter mb-2">WatchTime.</h1>
          <p className="text-slate-400">Seu diário inteligente de filmes.</p>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4">
          {isRegister && (
            <div>
              <label className="block text-sm font-medium text-slate-400 mb-1">Nome Completo</label>
              <input type="text" required value={name} onChange={(e) => setName(e.target.value)} className="w-full bg-slate-950 border border-slate-800 rounded-lg px-4 py-3 text-white focus:outline-none focus:border-rose-600" />
            </div>
          )}
          <div>
            <label className="block text-sm font-medium text-slate-400 mb-1">E-mail</label>
            <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="w-full bg-slate-950 border border-slate-800 rounded-lg px-4 py-3 text-white focus:outline-none focus:border-rose-600" />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-400 mb-1">Senha</label>
            <input type="password" required minLength="6" value={password} onChange={(e) => setPassword(e.target.value)} className="w-full bg-slate-950 border border-slate-800 rounded-lg px-4 py-3 text-white focus:outline-none focus:border-rose-600" />
          </div>
          <button type="submit" disabled={loading} className="w-full bg-rose-600 hover:bg-rose-700 text-white font-bold py-3 px-4 rounded-lg transition-colors flex justify-center items-center mt-6 gap-2">
            {loading ? 'Processando...' : (isRegister ? 'Criar Conta' : <>Entrar <Play size={16} className="fill-white" /></>)}
          </button>
        </form>
        <p className="text-center text-sm text-slate-400 mt-6">
          {isRegister ? 'Já tem uma conta?' : 'Novo por aqui?'} 
          <button type="button" onClick={() => setIsRegister(!isRegister)} className="text-rose-500 hover:underline font-medium ml-1">{isRegister ? 'Entrar agora' : 'Criar conta'}</button>
        </p>
      </div>
    </div>
  );
};

const FormattedText = ({ text }) => {
  const parts = String(text || '').split(/(\*\*[^*]+\*\*)/g);
  return (
    <>
      {parts.map((part, idx) => {
        if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
          return (
            <strong key={idx} className="font-bold text-white">
              {part.slice(2, -2)}
            </strong>
          );
        }
        return <React.Fragment key={idx}>{part}</React.Fragment>;
      })}
    </>
  );
};

const IOS_MONTHS = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
];
const IOS_WEEKDAYS = ['DOM.', 'SEG.', 'TER.', 'QUA.', 'QUI.', 'SEX.', 'SÁB.'];
const IOS_YEAR_MIN = 1900;
const IOS_YEAR_MAX = 9999;
const IOS_YEAR_COUNT = IOS_YEAR_MAX - IOS_YEAR_MIN + 1;
const IOS_WHEEL_ITEM_HEIGHT = 40;
const IOS_WHEEL_VIEWPORT_HEIGHT = 220;
const IOS_WHEEL_PADDING = (IOS_WHEEL_VIEWPORT_HEIGHT - IOS_WHEEL_ITEM_HEIGHT) / 2;
const IOS_WHEEL_CYCLES = 5;
const IOS_WHEEL_ITEMS = Array.from(
  { length: IOS_MONTHS.length * IOS_WHEEL_CYCLES },
  (_, i) => ({ index: i, month: i % 12, label: IOS_MONTHS[i % 12] })
);

const pad2 = (n) => String(n).padStart(2, '0');
const toIso = (y, m, d) => `${String(y).padStart(4, '0')}-${pad2(m)}-${pad2(d)}`;
const todayIso = () => {
  const t = new Date();
  return toIso(t.getFullYear(), t.getMonth() + 1, t.getDate());
};
const isoToBr = (iso) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso || '')) return '';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
};
const brToIso = (br) => {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec((br || '').trim());
  if (!m) return null;
  const d = +m[1], mo = +m[2], y = +m[3];
  if (y < IOS_YEAR_MIN || y > IOS_YEAR_MAX) return null;
  const dt = new Date(0, mo - 1, d);
  dt.setFullYear(y);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
  return toIso(y, mo, d);
};
const maskBr = (v) => {
  const d = v.replace(/\D/g, '').slice(0, 8);
  if (d.length <= 2) return d;
  if (d.length <= 4) return `${d.slice(0, 2)}/${d.slice(2)}`;
  return `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}`;
};

const isIosDevice = () => {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const iOsByUa = /iPad|iPhone|iPod/.test(ua);
  const iPadOsDesktopMode = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
  return iOsByUa || iPadOsDesktopMode;
};

function IosNativeDateInput({ value, onChange }) {
  return (
    <input
      type="date"
      value={value || ''}
      onChange={(e) => onChange(e.target.value)}
      style={{ colorScheme: 'dark', WebkitAppearance: 'none' }}
      className="block w-full max-w-full min-w-0 box-border appearance-none cursor-pointer bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white text-xs sm:text-sm text-left focus:outline-none focus:border-rose-600"
    />
  );
}

function DesktopAndroidDatePicker({ value, onChange }) {
  const clampYear = (y) => Math.max(IOS_YEAR_MIN, Math.min(IOS_YEAR_MAX, y));

  const [open, setOpen] = useState(false);
  const [wheelMode, setWheelMode] = useState(false);
  const [isDraggingWheel, setIsDraggingWheel] = useState(false);
  const [text, setText] = useState(() => isoToBr(value));
  const [draftIso, setDraftIso] = useState(() => value || todayIso());
  const [viewYear, setViewYear] = useState(() => clampYear(+(value || todayIso()).split('-')[0]));
  const [viewMonth, setViewMonth] = useState(() => +(value || todayIso()).split('-')[1] - 1);
  const [yearScrollTop, setYearScrollTop] = useState(0);
  const [coords, setCoords] = useState({ top: 0, left: 0, width: 320 });

  const rootRef = useRef(null);
  const popRef = useRef(null);
  const monthWheelRef = useRef(null);
  const yearWheelRef = useRef(null);
  const monthScrollTimerRef = useRef(null);
  const yearScrollTimerRef = useRef(null);
  const clickSuppressTimerRef = useRef(null);
  const currentToday = todayIso();
  const skipNextWheelScrollRef = useRef(false);
  const viewMonthRef = useRef(viewMonth);
  const viewYearRef = useRef(viewYear);
  viewMonthRef.current = viewMonth;
  viewYearRef.current = viewYear;
  const dragStateRef = useRef({
    activeRef: null,
    startY: 0,
    startScrollTop: 0,
    moved: false,
  });
  const suppressClickRef = useRef(false);

  useEffect(() => () => {
    clearTimeout(monthScrollTimerRef.current);
    clearTimeout(yearScrollTimerRef.current);
    clearTimeout(clickSuppressTimerRef.current);
  }, []);

  useEffect(() => {
    setText(isoToBr(value));
    if (value) {
      const [y, m] = value.split('-').map(Number);
      setDraftIso(value);
      setViewYear(clampYear(y));
      setViewMonth(m - 1);
    }
  }, [value]);

const updatePosition = () => {
    if (!rootRef.current) return;
    const r = rootRef.current.getBoundingClientRect();
    const width = Math.min(340, window.innerWidth - 24);
    const left = Math.min(Math.max(12, r.left), window.innerWidth - width - 12);
    const measuredHeight = popRef.current?.getBoundingClientRect().height || 400;
    const gap = 8;
    const spaceBelow = window.innerHeight - r.bottom - gap - 12;
    const spaceAbove = r.top - gap - 12;

    let top;
    if (measuredHeight <= spaceBelow) {
      top = r.bottom + gap;
    } else if (measuredHeight <= spaceAbove) {
      top = r.top - measuredHeight - gap;
    } else {
      top = spaceAbove >= spaceBelow
        ? Math.max(12, r.top - measuredHeight - gap)
        : Math.max(12, Math.min(r.bottom + gap, window.innerHeight - measuredHeight - 12));
    }

    setCoords((prev) =>
      prev.top === top && prev.left === left && prev.width === width
        ? prev
        : { top, left, width }
    );
  };

  const openPicker = () => {
    const base = value || currentToday;
    const [y, m] = base.split('-').map(Number);
    setDraftIso(base);
    setViewYear(clampYear(y));
    setViewMonth(m - 1);
    setWheelMode(false);
    updatePosition();
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;
    const onDown = (e) => {
      if (
        !rootRef.current?.contains(e.target) &&
        !popRef.current?.contains(e.target)
      ) {
        setOpen(false);
      }
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    };
    const onResize = () => updatePosition();
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onResize);
    window.addEventListener('scroll', onResize, true);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', onResize, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const rafId = requestAnimationFrame(() => updatePosition());
    return () => cancelAnimationFrame(rafId);
  }, [open, wheelMode, viewMonth, viewYear]);

  useEffect(() => {
    if (!open || !wheelMode) {
      skipNextWheelScrollRef.current = false;
      return;
    }

    const middleCycleOffset = Math.floor(IOS_WHEEL_CYCLES / 2) * 12;
    const monthTop = (middleCycleOffset + viewMonthRef.current) * IOS_WHEEL_ITEM_HEIGHT;
    const safeYear = clampYear(viewYearRef.current);
    const yearTop = (safeYear - IOS_YEAR_MIN) * IOS_WHEEL_ITEM_HEIGHT;

    skipNextWheelScrollRef.current = true;
    clearTimeout(monthScrollTimerRef.current);
    clearTimeout(yearScrollTimerRef.current);
    setYearScrollTop(yearTop);

    let rafId = 0;
    let releaseTimerId = 0;

    const applyPositions = () => {
      const mEl = monthWheelRef.current;
      const yEl = yearWheelRef.current;

      if (mEl) {
        const prevBehavior = mEl.style.scrollBehavior;
        mEl.style.scrollBehavior = 'auto';
        mEl.scrollTop = monthTop;
        mEl.style.scrollBehavior = prevBehavior;
      }
      if (yEl) {
        const prevBehavior = yEl.style.scrollBehavior;
        yEl.style.scrollBehavior = 'auto';
        yEl.scrollTop = yearTop;
        yEl.style.scrollBehavior = prevBehavior;
      }
    };

    rafId = requestAnimationFrame(() => {
      applyPositions();
      releaseTimerId = window.setTimeout(() => {
        applyPositions();
        skipNextWheelScrollRef.current = false;
      }, 120);
    });

    return () => {
      cancelAnimationFrame(rafId);
      clearTimeout(releaseTimerId);
      skipNextWheelScrollRef.current = false;
    };
  }, [open, wheelMode]);

  const startWheelDrag = (ref, e) => {
    if (e.button !== 0 || !ref.current) return;
    dragStateRef.current = {
      activeRef: ref,
      startY: e.clientY,
      startScrollTop: ref.current.scrollTop,
      moved: false,
    };
    setIsDraggingWheel(true);
  };

  useEffect(() => {
    const onMouseMove = (e) => {
      const state = dragStateRef.current;
      const el = state.activeRef?.current;
      if (!el) return;

      const deltaY = e.clientY - state.startY;
      if (Math.abs(deltaY) > 4) {
        state.moved = true;
      }
      if (state.moved) {
        el.scrollTop = state.startScrollTop - deltaY;
      }
    };

    const onMouseUp = () => {
      const state = dragStateRef.current;
      if (!state.activeRef) return;
      if (state.moved) {
        suppressClickRef.current = true;
        clearTimeout(clickSuppressTimerRef.current);
        clickSuppressTimerRef.current = setTimeout(() => {
          suppressClickRef.current = false;
        }, 0);
      }
      state.activeRef = null;
      state.moved = false;
      setIsDraggingWheel(false);
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, []);

  const getDaysInMonth = (year, monthIdx) => {
    const dt = new Date(0, monthIdx + 1, 0);
    dt.setFullYear(year);
    return dt.getDate();
  };

  const applyMonthSelection = (monthIdx, targetCycleIndex = null) => {
    const normalized = ((monthIdx % 12) + 12) % 12;
    setViewMonth(normalized);
    setDraftIso((prev) => {
      const maxD = getDaysInMonth(viewYearRef.current, normalized);
      const curD = Math.min(+prev.split('-')[2] || 1, maxD);
      return toIso(viewYearRef.current, normalized + 1, curD);
    });

    if (monthWheelRef.current && targetCycleIndex !== null) {
      monthWheelRef.current.scrollTo({
        top: targetCycleIndex * IOS_WHEEL_ITEM_HEIGHT,
        behavior: 'smooth',
      });
    }
  };

  const handleMonthScroll = () => {
    if (skipNextWheelScrollRef.current || !monthWheelRef.current) return;
    clearTimeout(monthScrollTimerRef.current);
    monthScrollTimerRef.current = setTimeout(() => {
      const el = monthWheelRef.current;
      if (!el) return;
      const rawIdx = Math.round(el.scrollTop / IOS_WHEEL_ITEM_HEIGHT);
      const clampedIdx = Math.max(0, Math.min(IOS_WHEEL_ITEMS.length - 1, rawIdx));
      const normalized = clampedIdx % 12;
      setViewMonth(normalized);
      setDraftIso((prev) => {
        const maxD = getDaysInMonth(viewYearRef.current, normalized);
        const curD = Math.min(+prev.split('-')[2] || 1, maxD);
        return toIso(viewYearRef.current, normalized + 1, curD);
      });

      if (clampedIdx < 12 || clampedIdx >= IOS_WHEEL_ITEMS.length - 12) {
        const recentered = Math.floor(IOS_WHEEL_CYCLES / 2) * 12 + normalized;
        const prevBehavior = el.style.scrollBehavior;
        el.style.scrollBehavior = 'auto';
        el.scrollTop = recentered * IOS_WHEEL_ITEM_HEIGHT;
        el.style.scrollBehavior = prevBehavior;
      }
    }, 90);
  };

  const handleYearScroll = () => {
    if (skipNextWheelScrollRef.current || !yearWheelRef.current) return;
    const currentTop = yearWheelRef.current.scrollTop;
    setYearScrollTop(currentTop);

    clearTimeout(yearScrollTimerRef.current);
    yearScrollTimerRef.current = setTimeout(() => {
      const el = yearWheelRef.current;
      if (!el) return;
      const idx = Math.max(
        0,
        Math.min(IOS_YEAR_COUNT - 1, Math.round(el.scrollTop / IOS_WHEEL_ITEM_HEIGHT))
      );
      const yr = IOS_YEAR_MIN + idx;
      setViewYear(yr);
      setDraftIso((prev) => {
        const maxD = getDaysInMonth(yr, viewMonthRef.current);
        const curD = Math.min(+prev.split('-')[2] || 1, maxD);
        return toIso(yr, viewMonthRef.current + 1, curD);
      });
    }, 90);
  };

  const handleTextChange = (e) => {
    const masked = maskBr(e.target.value);
    setText(masked);
    if (!masked) {
      onChange('');
      return;
    }
    const parsed = brToIso(masked);
    if (parsed) {
      const [y, m] = parsed.split('-').map(Number);
      setDraftIso(parsed);
      setViewYear(clampYear(y));
      setViewMonth(m - 1);
      onChange(parsed);
    }
  };
  const commitDraft = () => {
    onChange(draftIso);
    setText(isoToBr(draftIso));
    setOpen(false);
  };

  const resetDate = () => {
    const t = todayIso();
    const [y, m] = t.split('-').map(Number);
    setDraftIso(t);
    setViewYear(clampYear(y));
    setViewMonth(m - 1);
    setText(isoToBr(t));
    onChange(t);
    setOpen(false);
  };

  const stepMonth = (delta) => {
    const totalMonths = viewYear * 12 + viewMonth + delta;
    const nextYear = clampYear(Math.floor(totalMonths / 12));
    const nextMonth = ((totalMonths % 12) + 12) % 12;
    setViewYear(nextYear);
    setViewMonth(nextMonth);
  };

  const firstWeekday = (() => {
    const dt = new Date(0, viewMonth, 1);
    dt.setFullYear(viewYear);
    return dt.getDay();
  })();
  const daysInMonth = getDaysInMonth(viewYear, viewMonth);
  const cells = [
    ...Array.from({ length: firstWeekday }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];

  const centerYearIdx = Math.max(
    0,
    Math.min(IOS_YEAR_COUNT - 1, Math.round(yearScrollTop / IOS_WHEEL_ITEM_HEIGHT))
  );
  const yearOverscan = 6;
  const startYearIdx = Math.max(0, centerYearIdx - yearOverscan);
  const endYearIdx = Math.min(IOS_YEAR_COUNT - 1, centerYearIdx + yearOverscan);
  const visibleYears = [];
  for (let i = startYearIdx; i <= endYearIdx; i++) {
    visibleYears.push(IOS_YEAR_MIN + i);
  }

  return (
    <div ref={rootRef} className="relative w-full min-w-0">
      <div className="flex items-center w-full bg-slate-950 border border-slate-700 focus-within:border-rose-600 rounded-lg overflow-hidden">
        <input
          type="text"
          inputMode="numeric"
          value={text}
          onChange={handleTextChange}
          placeholder="dd/mm/aaaa"
          maxLength={10}
          className="w-full min-w-0 bg-transparent px-3 py-2 text-white text-sm focus:outline-none tabular-nums"
        />
        <button
          type="button"
          onClick={() => (open ? setOpen(false) : openPicker())}
          aria-label="Abrir calendário"
          className="px-2.5 py-2 text-slate-400 hover:text-white shrink-0"
        >
          <Calendar size={16} strokeWidth={1.75} />
        </button>
      </div>

      {open && typeof document !== 'undefined' && createPortal(
        <div
          ref={popRef}
          style={{
            top: coords.top,
            left: coords.left,
            width: coords.width,
            fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", Inter, sans-serif',
          }}
          className="fixed z-[130] rounded-[28px] bg-[#232634]/95 backdrop-blur-xl border border-white/10 shadow-2xl p-4 text-slate-100 select-none"
        >
          <div className="flex items-center justify-between mb-3 px-1">
            <button
              type="button"
              onClick={() => setWheelMode((w) => !w)}
              className="flex items-center gap-1 text-[17px] font-semibold tracking-[-0.015em] text-white hover:text-sky-300 transition"
            >
              <span>{IOS_MONTHS[viewMonth]} de {viewYear}</span>
              <ChevronRight
                size={18}
                strokeWidth={2.2}
                className={`text-sky-400 transition-transform duration-200 ${wheelMode ? 'rotate-90' : ''}`}
              />
            </button>

            {!wheelMode && (
              <div className="flex items-center gap-1.5 text-sky-400">
                <button
                  type="button"
                  onClick={() => stepMonth(-1)}
                  aria-label="Mês anterior"
                  className="p-1.5 rounded-full hover:bg-white/10 transition"
                >
                  <ChevronLeft size={19} strokeWidth={1.85} />
                </button>
                <button
                  type="button"
                  onClick={() => stepMonth(1)}
                  aria-label="Próximo mês"
                  className="p-1.5 rounded-full hover:bg-white/10 transition"
                >
                  <ChevronRight size={19} strokeWidth={1.85} />
                </button>
              </div>
            )}
          </div>

          {!wheelMode ? (
            <>
              <div className="grid grid-cols-7 text-center text-[11px] font-semibold tracking-[0.04em] text-slate-400 mb-2">
                {IOS_WEEKDAYS.map((d) => (
                  <div key={d}>{d}</div>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-y-1 text-center text-[15px] tracking-[-0.01em]">
                {cells.map((day, idx) => {
                  if (!day) return <div key={`e-${idx}`} className="h-9" />;
                  const iso = toIso(viewYear, viewMonth + 1, day);
                  const isSelected = iso === draftIso;
                  const isToday = iso === currentToday;
                  return (
                    <button
                      key={iso}
                      type="button"
                      onClick={() => setDraftIso(iso)}
                      className={`mx-auto h-9 w-9 rounded-full flex items-center justify-center transition tabular-nums ${
                        isSelected
                          ? 'bg-white text-slate-950 font-semibold shadow'
                          : isToday
                          ? 'bg-sky-400/20 text-sky-300 font-semibold ring-1 ring-sky-400/40'
                          : 'text-slate-100 hover:bg-white/10'
                      }`}
                    >
                      {day}
                    </button>
                  );
                })}
              </div>
            </>
          ) : (
            <div className="relative grid grid-cols-2 gap-2 h-[220px]">
              <div className="pointer-events-none absolute inset-x-1 top-1/2 -translate-y-1/2 h-10 rounded-xl bg-white/10 border border-white/10" />

              <div
                ref={monthWheelRef}
                onScroll={handleMonthScroll}
                onMouseDown={(e) => startWheelDrag(monthWheelRef, e)}
                style={{
                  height: IOS_WHEEL_VIEWPORT_HEIGHT,
                  overscrollBehavior: 'contain',
                  overflowAnchor: 'none',
                }}
                className={`overflow-y-auto py-[90px] cursor-grab active:cursor-grabbing [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${
                  isDraggingWheel ? '' : 'snap-y snap-mandatory'
                }`}
              >
                {IOS_WHEEL_ITEMS.map((item) => {
                  const isCurrent = item.month === viewMonth;
                  return (
                    <button
                      key={item.index}
                      type="button"
                      onClick={() => {
                        if (suppressClickRef.current) return;
                        applyMonthSelection(item.month, item.index);
                      }}
                      className={`w-full h-10 snap-center flex items-center justify-center text-[17px] tracking-[-0.015em] transition ${
                        isCurrent ? 'text-white font-semibold' : 'text-slate-400/80'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>

              <div
                ref={yearWheelRef}
                onScroll={handleYearScroll}
                onMouseDown={(e) => startWheelDrag(yearWheelRef, e)}
                style={{
                  height: IOS_WHEEL_VIEWPORT_HEIGHT,
                  overscrollBehavior: 'contain',
                  overflowAnchor: 'none',
                }}
                className={`overflow-y-auto cursor-grab active:cursor-grabbing [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${
                  isDraggingWheel ? '' : 'snap-y snap-mandatory'
                }`}
              >
                <div
                  style={{
                    paddingTop: IOS_WHEEL_PADDING + startYearIdx * IOS_WHEEL_ITEM_HEIGHT,
                    paddingBottom:
                      IOS_WHEEL_PADDING + (IOS_YEAR_COUNT - 1 - endYearIdx) * IOS_WHEEL_ITEM_HEIGHT,
                  }}
                >
                  {visibleYears.map((y) => (
                    <button
                      key={y}
                      type="button"
                      onClick={() => {
                        if (suppressClickRef.current) return;
                        const safeY = clampYear(y);
                        setViewYear(safeY);
                        setDraftIso((prev) => {
                          const maxD = getDaysInMonth(safeY, viewMonthRef.current);
                          const curD = Math.min(+prev.split('-')[2] || 1, maxD);
                          return toIso(safeY, viewMonthRef.current + 1, curD);
                        });
                        if (yearWheelRef.current) {
                          yearWheelRef.current.scrollTo({
                            top: (safeY - IOS_YEAR_MIN) * IOS_WHEEL_ITEM_HEIGHT,
                            behavior: 'smooth',
                          });
                        }
                      }}
                      style={{ height: IOS_WHEEL_ITEM_HEIGHT }}
                      className={`w-full snap-center flex items-center justify-center text-[17px] tracking-[-0.015em] tabular-nums transition ${
                        y === viewYear ? 'text-white font-semibold' : 'text-slate-400/80'
                      }`}
                    >
                      {y}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          <div className="flex items-center justify-between mt-4 pt-1 px-1">
            <button
              type="button"
              onClick={resetDate}
              className="px-4 py-2 rounded-full bg-white/10 hover:bg-white/15 text-sm font-medium text-white transition"
            >
              Redefinir
            </button>
            <button
              type="button"
              onClick={commitDraft}
              aria-label="Confirmar data"
              className="h-11 w-11 rounded-full bg-sky-400 hover:bg-sky-300 text-slate-950 flex items-center justify-center shadow-lg transition"
            >
              <Check size={20} strokeWidth={2.5} />
            </button>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}

function ModernDatePicker({ value, onChange }) {
  if (isIosDevice()) {
    return <IosNativeDateInput value={value} onChange={onChange} />;
  }
  return <DesktopAndroidDatePicker value={value} onChange={onChange} />;
}

export default function App() {
  const [session, setSession] = useState(null);
  const [currentView, setCurrentView] = useState('home');
  const [searchQuery, setSearchQuery] = useState('');
  const [isAdmin, setIsAdmin] = useState(false);
  
  const [toastMsg, setToastMsg] = useState({ text: '', type: 'success' });
  const showToast = (text, type = 'success') => { setToastMsg({ text, type }); setTimeout(() => setToastMsg({ text: '', type: 'success' }), 4000); };
  
  const [confirmDialog, setConfirmDialog] = useState(null);
  const confirmResolver = useRef(null);
  const askConfirm = (opts) => new Promise((resolve) => { confirmResolver.current = resolve; setConfirmDialog(opts); });
  const closeConfirm = (result) => { confirmResolver.current?.(result); confirmResolver.current = null; setConfirmDialog(null); };

  const [avatarUrl, setAvatarUrl] = useState('');
  
  const [isEditingName, setIsEditingName] = useState(false);
  const [newUserName, setNewUserName] = useState('');
  const [isUpdatingName, setIsUpdatingName] = useState(false);

  const [movies, setMovies] = useState([]);
  const [aiSections, setAiSections] = useState([]);  
  const [aiGeneral, setAiGeneral] = useState([]);   
  const [aiGeneralVisible, setAiGeneralVisible] = useState(10);
  const [aiPage, setAiPage] = useState(1);
  const [aiExhausted, setAiExhausted] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiLoadingMore, setAiLoadingMore] = useState(false);
  const [diaryLoaded, setDiaryLoaded] = useState(false);

  const [isChatOpen, setIsChatOpen] = useState(false);
  const [chatTab, setChatTab] = useState('chat');
  const [chatInput, setChatInput] = useState('');
  const [chatThinking, setChatThinking] = useState(false);
  const [lastChatContext, setLastChatContext] = useState({ prompt: '', intent: 'sinopse' });
  const [modelStats, setModelStats] = useState(() => getModelStats());
  const [trainPhrase, setTrainPhrase] = useState('');
  const [trainIntent, setTrainIntent] = useState('recomendar_nota');
  const [chatMessages, setChatMessages] = useState([
    {
      id: 'welcome',
      role: 'bot',
      intentBadge: 'Modelo Local Ativo (Naive Bayes + TF-IDF)',
      text: 'Olá! Eu sou o WatchBot, o assistente local do WatchTime. Pergunte sobre o seu perfil (filme mais bem avaliado, gênero favorito, último avaliado), suas salas, como usar o site (criar sala, trocar perfil), detalhes de filmes no TMDB ou peça recomendações!',
      movies: []
    }
  ]);
  const chatEndRef = useRef(null);

  const [profileQuery, setProfileQuery] = useState('');
  const [profileMeta, setProfileMeta] = useState({}); 
  const profileMetaRef = useRef({});
  const [profileMetaLoading, setProfileMetaLoading] = useState(false);
  const metaRequested = useRef(new Set());
  const catalogCursor = useRef({ phase: 'recent', page: 0, totalPages: 1 });
  const catalogReqId = useRef(0);
  const [page, setPage] = useState(1);
  const [genreFilter, setGenreFilter] = useState('');
  const [isLoadingMovies, setIsLoadingMovies] = useState(false);
  
  const [selectedMovie, setSelectedMovie] = useState(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [watchlist, setWatchlist] = useState([]);
  const [diary, setDiary] = useState([]);
  
  const [rooms, setRooms] = useState([]);
  const [selectedRoom, setSelectedRoom] = useState(null);
  const [roomMovies, setRoomMovies] = useState([]);
  const [roomMembersData, setRoomMembersData] = useState([]);
  const [roomMemberWatchlists, setRoomMemberWatchlists] = useState([]);
  const [roomSessionVotes, setRoomSessionVotes] = useState([]);
  const [sessionNominateSearch, setSessionNominateSearch] = useState('');
  const [sessionNominateSuggestions, setSessionNominateSuggestions] = useState([]);
  const [drawnMatchMovie, setDrawnMatchMovie] = useState(null);

  const [newRoomName, setNewRoomName] = useState('');
  const [joinRoomCode, setJoinRoomCode] = useState('');
  const [roomMovieSearch, setRoomMovieSearch] = useState(''); 
  const [roomFilterQuery, setRoomFilterQuery] = useState(''); 
  const [roomMovieSuggestions, setRoomMovieSuggestions] = useState([]);
  const [editRoomModal, setEditRoomModal] = useState({ isOpen: false, id: null, name: '' });
  
  const [rating, setRating] = useState(0);
  const [review, setReview] = useState('');
  const [platform, setPlatform] = useState('');
  const [dateWatched, setDateWatched] = useState(() => todayIso());

  const [publicProfile, setPublicProfile] = useState({ name: '', diary: [], watchlist: [], loading: false });
  const [profileTab, setProfileTab] = useState('diary'); 
  const [publicProfileTab, setPublicProfileTab] = useState('diary'); 
  
  const [profileGenreFilter, setProfileGenreFilter] = useState('');
  const [profileRatingFilter, setProfileRatingFilter] = useState(0);

  const [roomGenreFilter, setRoomGenreFilter] = useState('');
  const [roomRatingFilter, setRoomRatingFilter] = useState(0);

  const currentRoomRef = useRef(null);
  useEffect(() => {
    currentRoomRef.current = selectedRoom;
  }, [selectedRoom]);

  useEffect(() => {
    document.body.classList.add('bg-slate-950');
    return () => document.body.classList.remove('bg-slate-950');
  }, []);

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data: { session } }) => setSession(session));
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => setSession(session));
    return () => subscription.unsubscribe();
  }, []);

  const syncCloudTraining = async () => {
    if (!supabase) return;
    const { data, error } = await supabase
      .from('ai_training_samples')
      .select('id, phrase, intent')
      .order('created_at', { ascending: true });

    if (error) {
      console.error('Erro ao carregar treinamentos da IA:', error.message);
      showToast(`Erro ao carregar treinamentos da IA: ${error.message}`, 'error');
      return;
    }
    if (data) {
      setCloudTrainingSamples(data);
      setModelStats(getModelStats());
    }
  };

  useEffect(() => {
    if (!session || !supabase) return;
    syncCloudTraining();

    const trainingChannel = supabase
      .channel('realtime-ai-training')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'ai_training_samples' },
        () => {
          syncCloudTraining();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(trainingChannel);
    };
  }, [session?.user?.id]);

  useEffect(() => {
    if (!session || !supabase) return;

    const channel = supabase.channel('realtime-watchtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'rooms' }, (payload) => {
        fetchRooms(); 
        if (currentRoomRef.current?.id && payload.new && payload.new.id === currentRoomRef.current.id) {
          setSelectedRoom(prev => ({ ...prev, name: payload.new.name }));
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'room_movies' }, () => {
        if (currentRoomRef.current?.id) fetchRoomMovies(currentRoomRef.current.id);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'membros_sala' }, () => {
        fetchRooms();
        if (currentRoomRef.current?.id) fetchRoomMembers(currentRoomRef.current.id, currentRoomRef.current.user_id);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'watchlist' }, () => {
        if (currentRoomRef.current?.id) fetchRoomMembers(currentRoomRef.current.id, currentRoomRef.current.user_id);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'room_session_votes' }, () => {
        if (currentRoomRef.current?.id) fetchRoomSessionVotes(currentRoomRef.current.id);
      })
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'diary', filter: `user_id=eq.${session.user.id}` },
        () => {
          fetchDiary(session.user.id);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [session?.user?.id]);

  const fetchDiary = async (userId) => {
    let { data: dData, error } = await supabase.from('diary').select('*').eq('user_id', userId).order('date_watched', { ascending: false });
    if (error) {
      const retry = await supabase.from('diary').select('*').eq('user_id', userId);
      dData = retry.data;
      error = retry.error;
    }
    if (error) { showToast(`Erro ao carregar o diário: ${error.message}`, 'error'); return; }
    setDiary(byNewestWatched(dData || []));
    setDiaryLoaded(true);
  };

  useEffect(() => {
    if (!session?.user?.id || !supabase) return;
    const fetchUserData = async () => {
      const { data: roleData } = await supabase.from('user_roles').select('is_admin').eq('user_id', session.user.id).maybeSingle();
      setIsAdmin(Boolean(roleData?.is_admin));
      const { data: wData } = await supabase.from('watchlist').select('*').eq('user_id', session.user.id);
      if (wData) setWatchlist(wData);
      const { data: pData } = await supabase.from('profiles').select('avatar').eq('user_id', session.user.id).maybeSingle();
      setAvatarUrl(pData?.avatar || '');
      await fetchDiary(session.user.id);
    };
    fetchUserData();
  }, [session?.user?.id]);

  useEffect(() => {
    const delayDebounceFn = setTimeout(async () => {
      if (searchQuery.trim().length >= 2) {
        setCurrentView('search');
        setIsLoadingMovies(true);
        const q = searchQuery.toLowerCase();
        
        const year = q.match(/\b(19|20)\d{2}\b/)?.[0];
        const pMap = { 'netflix': 8, 'prime': 119, 'max': 1899, 'hbo': 1899, 'disney': 337, 'apple': 350, 'star': 619, 'globoplay': 307 };
        const gMap = { 
            'ação': 28, 'acao': 28, 'comédia': 35, 'comedia': 35, 'terror': 27, 'romance': 10749, 
            'ficção': 878, 'ficcao': 878, 'drama': 18, 'animação': 16, 'animacao': 16, 
            'suspense': 53, 'thriller': 53, 'aventura': 12, 'crime': 80, 'mistério': 9648, 'misterio': 9648, 'fantasia': 14 
        };
        const cMap = { 'brasil': 'BR', 'brasileiro': 'BR', 'coreano': 'KR', 'coreia': 'KR', 'korea': 'KR', 'dorama': 'KR', 'doramas': 'KR', 'espanhol': 'ES', 'espanha': 'ES', 'frances': 'FR', 'frança': 'FR', 'japao': 'JP', 'japones': 'JP', 'americano': 'US', 'eua': 'US' };
        
        const hasWord = (text, word) => new RegExp(`(^|[^a-zA-ZÀ-ÿ0-9])${word}([^a-zA-ZÀ-ÿ0-9]|$)`, 'i').test(text);
        const removeWord = (text, word) => text.replace(new RegExp(`(^|[^a-zA-ZÀ-ÿ0-9])${word}([^a-zA-ZÀ-ÿ0-9]|$)`, 'gi'), ' ');

        const isDorama = hasWord(q, 'dorama') || hasWord(q, 'doramas');
        const matchedProviderKey = Object.keys(pMap).find(k => hasWord(q, k));
        const matchedGenreKey = Object.keys(gMap).find(k => hasWord(q, k));
        const matchedCountryKey = Object.keys(cMap).find(k => hasWord(q, k));

        const providerId = matchedProviderKey ? pMap[matchedProviderKey] : null;
        const genreId = matchedGenreKey ? gMap[matchedGenreKey] : null;
        const countryCode = matchedCountryKey ? cMap[matchedCountryKey] : (isDorama ? 'KR' : null);

        let finalMovies = [];
        let cleanFilterQuery = q;
        if (year) cleanFilterQuery = cleanFilterQuery.replace(year, ' ');
        if (isDorama) cleanFilterQuery = removeWord(removeWord(cleanFilterQuery, 'doramas'), 'dorama');
        if (matchedProviderKey) cleanFilterQuery = removeWord(cleanFilterQuery, matchedProviderKey);
        if (matchedGenreKey) cleanFilterQuery = removeWord(cleanFilterQuery, matchedGenreKey);
        if (matchedCountryKey) cleanFilterQuery = removeWord(cleanFilterQuery, matchedCountryKey);
        cleanFilterQuery = cleanSearchTitle(cleanFilterQuery);

        const isFilterOnlySearch = (providerId || genreId || countryCode || year) && cleanFilterQuery.length === 0;

        if (isFilterOnlySearch) {
          let url = `${BASE_URL}/discover/movie?api_key=${TMDB_API_KEY}&language=pt-BR&region=BR&sort_by=popularity.desc`;
          if (year) url += `&primary_release_year=${year}`;
          if (providerId) url += `&with_watch_providers=${providerId}&watch_region=BR`;
          if (genreId) url += `&with_genres=${genreId}`;
          if (countryCode) url += `&with_origin_country=${countryCode}`;
          
          const res = await fetch(url);
          const data = await res.json();
          finalMovies = (data.results || []).filter(m => m.poster_path);
        } else {
          finalMovies = await searchMoviesSmart(searchQuery, { includePeople: true });
        }
        setMovies(finalMovies); 
        setIsLoadingMovies(false);
      } else if (searchQuery.trim().length === 0 && currentView === 'search') {
        setCurrentView('home');
        loadMovies(1, true);
      }
    }, 600);
    return () => clearTimeout(delayDebounceFn);
  }, [searchQuery]);

  useEffect(() => {
    if (session && currentView === 'home' && searchQuery === '') loadMovies(1, true);
    if (session && currentView === 'rooms') fetchRooms();
  }, [session?.user?.id, currentView, genreFilter]);

  useEffect(() => {
    if (session && currentView === 'ai' && diaryLoaded) {
      loadAIRecommendations();
      fetchRooms();
    }
  }, [session?.user?.id, currentView, diaryLoaded]);

  useEffect(() => {
    if (isChatOpen && chatTab === 'chat') {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [chatMessages, chatThinking, isChatOpen, chatTab]);

  const ensureMeta = async (ids) => {
    const todo = [...new Set(ids.map(String))].filter(id => id && id !== 'undefined' && !metaRequested.current.has(id));
    if (todo.length === 0) return profileMetaRef.current;
    todo.forEach(id => metaRequested.current.add(id));
    setProfileMetaLoading(true);
    for (let i = 0; i < todo.length; i += 8) {
      const entries = await Promise.all(todo.slice(i, i + 8).map(async (id) => {
        try {
          const res = await fetch(`${BASE_URL}/movie/${id}?api_key=${TMDB_API_KEY}&language=pt-BR&append_to_response=credits,watch/providers`);
          const d = await res.json();
          const br = d['watch/providers']?.results?.BR;
          const code = d.origin_country?.[0] || d.production_countries?.[0]?.iso_3166_1 || '';
          return [id, {
            year: d.release_date?.split('-')[0] || '',
            director: d.credits?.crew?.find(c => c.job === 'Director')?.name || '',
            actors: d.credits?.cast?.slice(0, 8).map(a => a.name).join(', ') || '',
            genre: d.genres?.map(g => mapGenreName(g.name)).filter(Boolean).join(', ') || '',
            country: countryName(code),
            providers: [...(br?.flatrate || []), ...(br?.rent || []), ...(br?.buy || [])].map(x => x.provider_name).join(', ')
          }];
        } catch (e) { metaRequested.current.delete(id); return null; }
      }));
      const merged = { ...profileMetaRef.current, ...Object.fromEntries(entries.filter(Boolean)) };
      profileMetaRef.current = merged;
      setProfileMeta(merged);
    }
    setProfileMetaLoading(false);
    return profileMetaRef.current;
  };

  useEffect(() => {
    if (currentView !== 'profile' || profileQuery.trim().length === 0) return;
    ensureMeta([...watchlist.map(w => w.tmdb_id), ...diary.map(d => d.tmdb_id)]);
  }, [profileQuery, currentView, watchlist, diary]);

  useEffect(() => {
    if (currentView !== 'rooms' || !selectedRoom) return;
    ensureMeta(roomMovies.map(m => m.tmdb_id));
  }, [roomFilterQuery, currentView, selectedRoom, roomMovies, roomGenreFilter, roomRatingFilter]);

  useEffect(() => {
    const delayDebounceFn = setTimeout(async () => {
      if (roomMovieSearch.trim().length >= 2) {
        try {
          let rankedMovies = [];
          if (roomMovieSearch.toLowerCase().includes('dorama')) {
            const res = await fetch(`${BASE_URL}/discover/movie?api_key=${TMDB_API_KEY}&language=pt-BR&with_origin_country=KR`);
            const data = await res.json();
            rankedMovies = data.results || [];
          } else {
            rankedMovies = await searchMoviesSmart(roomMovieSearch, { includePeople: false });
          }

          const topResults = rankedMovies.slice(0, 8);
          const detailedResults = await Promise.all(
            topResults.map(async (m) => {
              const dRes = await fetch(`${BASE_URL}/movie/${m.id}?api_key=${TMDB_API_KEY}&language=pt-BR&append_to_response=credits`);
              return await dRes.json();
            })
          );
          setRoomMovieSuggestions(detailedResults); 
        } catch (e) {}
      } else {
        setRoomMovieSuggestions([]);
      }
    }, 500);
    return () => clearTimeout(delayDebounceFn);
  }, [roomMovieSearch]);

  useEffect(() => {
    const timer = setTimeout(async () => {
      if (sessionNominateSearch.trim().length >= 2) {
        const res = await searchMoviesSmart(sessionNominateSearch, { includePeople: false });
        setSessionNominateSuggestions(res.slice(0, 6));
      } else {
        setSessionNominateSuggestions([]);
      }
    }, 450);
    return () => clearTimeout(timer);
  }, [sessionNominateSearch]);

  const loadMovies = async (pageNum, reset = false) => {
    const reqId = ++catalogReqId.current;
    setIsLoadingMovies(true);
    if (reset) catalogCursor.current = { phase: 'recent', page: 0, totalPages: 1 };
    const cur = catalogCursor.current;

    const now = new Date();
    const today = todayIso();
    const cutoffObj = new Date(now);
    cutoffObj.setMonth(cutoffObj.getMonth() - 18);
    const cutoffDate = toIso(cutoffObj.getFullYear(), cutoffObj.getMonth() + 1, cutoffObj.getDate());

    const genreParam = genreFilter === '' ? '' : `&with_genres=${genreFilter}`;
    const rankRecentFame = (list) => {
      const nowMs = Date.now();
      return [...list].sort((a, b) => {
        const score = (m) => {
          const pop = Number(m.popularity) || 0;
          const votes = Math.min(Number(m.vote_count) || 0, 5000) / 50;
          const relMs = Date.parse(m.release_date || '') || 0;
          const daysOld = relMs > 0 ? Math.max(0, (nowMs - relMs) / 86400000) : 540;
          const recencyBonus = Math.max(0, 120 - daysOld * 0.25);
          return pop + votes + recencyBonus;
        };
        return score(b) - score(a);
      });
    };

    let collected = [];
    try {
      let guard = 0;
      while (collected.length < 15 && guard < 5) {
        guard++;
        if (cur.page >= cur.totalPages) {
          if (cur.phase === 'recent') {
            cur.phase = 'catalog';
            cur.page = 0;
            cur.totalPages = 1;
          } else {
            break;
          }
        }
        cur.page += 1;

        const isRecent = cur.phase === 'recent';
        const minVotes = isRecent ? (genreFilter ? 80 : 150) : (genreFilter ? 200 : 500);
        const dateFilter = isRecent
          ? `&release_date.gte=${cutoffDate}&release_date.lte=${today}`
          : `&release_date.lt=${cutoffDate}`;

        const url = `${BASE_URL}/discover/movie?api_key=${TMDB_API_KEY}&language=pt-BR&region=BR&include_adult=false&include_video=false&sort_by=popularity.desc${dateFilter}&vote_count.gte=${minVotes}${genreParam}&page=${cur.page}`;
        const res = await fetch(url);
        const data = await res.json();
        cur.totalPages = Math.min(data.total_pages || 1, 500);

        const relevant = (data.results || []).filter(
          m => m.poster_path && m.overview && m.overview.trim().length > 0
        );
        collected.push(...(isRecent ? rankRecentFame(relevant) : relevant));
      }

      if (reqId !== catalogReqId.current) return;
      if (reset) {
        setMovies(Array.from(new Map(collected.map(m => [m.id, m])).values()));
      } else {
        setMovies(prev => {
          const newMovies = [...prev, ...collected];
          return Array.from(new Map(newMovies.map(m => [m.id, m])).values());
        });
      }
      setPage(pageNum);
    } catch (e) {}
    if (reqId === catalogReqId.current) setIsLoadingMovies(false);
  };

  const fetchRecsFor = async (tmdbId, pageNum) => {
    try {
      const res = await fetch(`${BASE_URL}/movie/${tmdbId}/recommendations?api_key=${TMDB_API_KEY}&language=pt-BR&page=${pageNum}`);
      const data = await res.json();
      let results = data.results || [];
      if (results.length === 0 && pageNum === 1) {
        const res2 = await fetch(`${BASE_URL}/movie/${tmdbId}/similar?api_key=${TMDB_API_KEY}&language=pt-BR&page=1`);
        results = (await res2.json()).results || [];
      }
      return results.filter(r => r.poster_path);
    } catch (e) { return []; }
  };

  const fetchSimilarFor = async (tmdbId, pageNum) => {
    try {
      const res = await fetch(`${BASE_URL}/movie/${tmdbId}/similar?api_key=${TMDB_API_KEY}&language=pt-BR&page=${pageNum}`);
      return ((await res.json()).results || []).filter(r => r.poster_path);
    } catch (e) { return []; }
  };

  const fetchRecsUpTo = async (tmdbId, n, exclude) => {
    const byId = new Map();
    const add = (list) => list.forEach(m => { if (!exclude.has(String(m.id)) && String(m.id) !== String(tmdbId)) byId.set(m.id, m); });
    (await Promise.all([1, 2, 3].map(p => fetchRecsFor(tmdbId, p)))).forEach(add);
    if (byId.size < n) (await Promise.all([1, 2, 3].map(p => fetchSimilarFor(tmdbId, p)))).forEach(add);
    return [...byId.values()].sort((x, y) => y.vote_average - x.vote_average).slice(0, n);
  };

  const getAiSources = () => {
    const rated = diary.filter(d => Number(d.rating) >= 4);
    const fives = rated.filter(d => Number(d.rating) >= 5).slice(0, 4);
    const generalSources = rated.slice(0, 10);
    return { fives, generalSources };
  };

  const buildGeneral = (lists, exclude) => {
    const count = new Map(); const byId = new Map();
    lists.flat().forEach(m => { count.set(m.id, (count.get(m.id) || 0) + 1); byId.set(m.id, m); });
    return [...byId.values()]
      .filter(m => !exclude.has(String(m.id)))
      .sort((x, y) => (count.get(y.id) - count.get(x.id)) || (y.vote_average - x.vote_average));
  };

  const loadAIRecommendations = async () => {
    setAiLoading(true);
    setAiGeneralVisible(10);
    setAiPage(1);
    setAiExhausted(false);
    const { fives, generalSources } = getAiSources();
    if (generalSources.length === 0) {
      setAiSections([]); setAiGeneral([]); setAiLoading(false); return;
    }
    try {
      const inDiary = new Set(diary.map(d => String(d.tmdb_id)));

      const sectionResults = await Promise.all(fives.map(f => fetchRecsUpTo(f.tmdb_id, 50, inDiary)));
      const sections = fives.map((f, i) => ({
        id: f.tmdb_id, title: f.title, template: AI_TEMPLATES[i % AI_TEMPLATES.length], items: sectionResults[i]
      })).filter(sec => sec.items.length > 0);

      const generalLists = await Promise.all(generalSources.map(g => fetchRecsFor(g.tmdb_id, 1)));
      setAiSections(sections);
      setAiGeneral(buildGeneral(generalLists, inDiary));
    } catch (e) {
      setAiSections([]); setAiGeneral([]);
    }
    setAiLoading(false);
  };

  const loadMoreAI = async () => {
    setAiLoadingMore(true);
    const newVisible = aiGeneralVisible + 10;
    if (aiGeneral.length < newVisible && !aiExhausted) {
      const nextPage = aiPage + 1;
      const { generalSources } = getAiSources();
      const exclude = new Set(diary.map(d => String(d.tmdb_id)));
      aiGeneral.forEach(m => exclude.add(String(m.id)));
      const lists = await Promise.all(generalSources.map(g => fetchRecsFor(g.tmdb_id, nextPage)));
      const extra = buildGeneral(lists, exclude);
      setAiGeneral(prev => [...prev, ...extra]);
      setAiPage(nextPage);
      if (extra.length === 0) setAiExhausted(true);
    }
    setAiGeneralVisible(newVisible);
    setAiLoadingMore(false);
  };

  const handleTrainLive = async (e) => {
    e.preventDefault();
    const cleanPhrase = trainPhrase.replace(/\s+/g, ' ').trim();
    if (!cleanPhrase) return showToast('Digite uma frase de exemplo para treinar.', 'error');
    if (!supabase || !session?.user?.id) {
      const ok = trainNewSample(cleanPhrase, trainIntent);
      if (ok) {
        setModelStats(getModelStats());
        showToast('Modelo local treinado com a nova frase!');
        setTrainPhrase('');
      }
      return;
    }

    const { error } = await supabase
      .from('ai_training_samples')
      .upsert(
        [{
          phrase: cleanPhrase.toLowerCase(),
          intent: trainIntent,
          created_by: session.user.id
        }],
        { onConflict: 'phrase,intent', ignoreDuplicates: true }
      );

    if (error?.code === '23505') {
      showToast('Essa frase já estava treinada nessa categoria.');
      setTrainPhrase('');
      return;
    }

    if (error) {
      showToast(`Erro ao salvar treinamento na nuvem: ${error.message}`, 'error');
      return;
    }

    await syncCloudTraining();
    showToast('Treinamento salvo na nuvem! Outros usuários já poderão usar.');
    setTrainPhrase('');
  };

  const handleResetTraining = async () => {
    if (!supabase || !session?.user?.id) {
      resetCustomTraining();
      setModelStats(getModelStats());
      showToast('Treinamento restaurado para a base original.');
      return;
    }

    const { error } = await supabase
      .from('ai_training_samples')
      .delete()
      .eq('created_by', session.user.id);

    if (error) {
      showToast(`Erro ao resetar treinamento: ${error.message}`, 'error');
      return;
    }

    await syncCloudTraining();
    showToast('Seus treinamentos na nuvem foram removidos.');
  };

  const handleSendChat = async (customText) => {
    const prompt = String(customText ?? chatInput).trim();
    if (!prompt || chatThinking) return;

    setChatTab('chat');
    const userMsg = { id: `u-${Date.now()}`, role: 'user', text: prompt };
    setChatMessages(prev => [...prev, userMsg]);
    if (!customText) setChatInput('');
    setChatThinking(true);

    try {
      const { intent, confidence } = classifyIntent(prompt);
      const entities = extractEntities(prompt);
      setLastChatContext({ prompt, intent });
      const badge = `${INTENT_LABELS[intent] || 'NLP Local'} (${Math.round(confidence * 100)}%)`;

      let replyText = '';
      let replyMovies = [];
      let canTeachFallback = false;

      const cleanPrompt = normalizeText(prompt);
      const hasPersonalMarker = /\b(eu|meu|minha|meus|minhas|mim|diario|avaliei|assisti|registrei|dei nota)\b/.test(cleanPrompt);
      const isGlobalCatalogQuery = /\b(tmdb|catalogo|lancamento|lancamentos|estreia|estreias|cartaz|todos os tempos)\b/.test(cleanPrompt);

      const isGuideQuery =
        /(criar.*sala|nova.*sala|entrar.*sala|codigo.*sala|trocar.*perfil|mudar.*perfil|foto.*perfil|avatar|editar.*nome|como funciona|funcionalidades|o que o site faz|sobre o site)/.test(cleanPrompt);

      const isPersonalDiaryQuery =
        !isGlobalCatalogQuery && (
          /(vi por ultimo|avaliei por ultimo|ultima avaliacao|genero favorito|o que eu mais assisto|filme mais bem avaliado por mim|minha maior nota|minha melhor nota|meu filme favorito|(?:ultimo|ultima|mais recente).*(?:avaliei|assisti|registrei|diario|que vi\b))/.test(cleanPrompt) ||
          (hasPersonalMarker && /(mais bem avaliado|melhor nota|maior nota|nota 5|ultimo|ultima|mais recente|filme favorito)/.test(cleanPrompt))
        );

      const isDirectPersonalOrGuide = isGuideQuery || isPersonalDiaryQuery;

      if (isDirectPersonalOrGuide) {
        replyText = answerFromLocalKnowledge(prompt, { diary, watchlist, rooms });
      }
      else if (intent === 'recomendar_nota') {
        const extraParams = [];
        const filterLabels = [];
        if (entities.genreId) {
          extraParams.push(`&with_genres=${entities.genreId}`);
          filterLabels.push(`**${entities.genreName}**`);
        }
        if (entities.streaming?.id) {
          extraParams.push(`&with_watch_providers=${entities.streaming.id}&watch_region=BR`);
          filterLabels.push(`em **${entities.streaming.name}**`);
        }
        if (entities.country?.code) {
          extraParams.push(`&with_origin_country=${entities.country.code}`);
          filterLabels.push(`de **${entities.country.name}**`);
        }
        if (entities.decade) {
          const startYear = entities.decade.length === 2 ? 1900 + Number(entities.decade) : Number(entities.decade);
          extraParams.push(`&primary_release_date.gte=${startYear}-01-01&primary_release_date.lte=${startYear + 9}-12-31`);
          filterLabels.push(`dos **anos ${entities.decade}**`);
        } else if (entities.year) {
          extraParams.push(`&primary_release_year=${entities.year}`);
          filterLabels.push(`de **${entities.year}**`);
        }
        const minVotes = (entities.streaming || entities.country || entities.year || entities.decade) ? 100 : 500;
        const res = await fetch(`${BASE_URL}/discover/movie?api_key=${TMDB_API_KEY}&language=pt-BR&include_adult=false&sort_by=vote_average.desc&vote_count.gte=${minVotes}${extraParams.join('')}&page=1`);
        const data = await res.json();
        const ranked = rankByTfIdfCosine((data.results || []).filter(m => m.poster_path), diary, prompt);
        replyMovies = ranked.slice(0, 6);
        replyText = replyMovies.length === 0
          ? `Não encontrei filmes no TMDB com esses filtros (${filterLabels.join(' • ')}). Tente remover algum filtro!`
          : filterLabels.length > 0
            ? `Filtrei os filmes (${filterLabels.join(' • ')}) com as maiores notas no TMDB (mínimo de ${minVotes} votos) e reordenei localmente por afinidade TF-IDF com o seu diário:`
            : 'Aqui estão os filmes mais bem avaliados no TMDB, ranqueados localmente pelo seu perfil de gosto:';
      }
      else if (intent === 'recomendar_similar') {
        const target = entities.subject || prompt;
        const found = await searchMoviesSmart(target, { includePeople: false });
        if (found.length === 0) {
          replyText = `Não encontrei nenhum filme chamado "${target}" no catálogo para usar como referência. Tente escrever o título completo!`;
          canTeachFallback = true;
        } else {
          const base = found[0];
          const [simRes, recRes] = await Promise.all([
            fetch(`${BASE_URL}/movie/${base.id}/similar?api_key=${TMDB_API_KEY}&language=pt-BR&page=1`).then(r => r.json()),
            fetch(`${BASE_URL}/movie/${base.id}/recommendations?api_key=${TMDB_API_KEY}&language=pt-BR&page=1`).then(r => r.json())
          ]);
          const pool = Array.from(new Map([...(recRes.results || []), ...(simRes.results || [])].filter(m => m.poster_path && m.id !== base.id).map(m => [m.id, m])).values());
          const refContext = `${base.title} ${base.overview || ''}`;
          replyMovies = rankByTfIdfCosine(pool, diary, refContext).slice(0, 6);
          replyText = `Usei **${base.title}** (${base.release_date?.split('-')[0] || 'N/A'}) como vetor de referência local e calculei a similaridade de cosseno (TF-IDF) cruzada com suas notas no diário:`;
        }
      } 
      else if (intent === 'lancamentos') {
        const today = todayIso();
        const targetYear = entities.year || new Date().getFullYear();
        const extraParams = [];
        const filterLabels = [];
        if (entities.genreId) {
          extraParams.push(`&with_genres=${entities.genreId}`);
          filterLabels.push(`**${entities.genreName}**`);
        }
        if (entities.streaming?.id) {
          extraParams.push(`&with_watch_providers=${entities.streaming.id}&watch_region=BR`);
          filterLabels.push(`em **${entities.streaming.name}**`);
        }
        if (entities.country?.code) {
          extraParams.push(`&with_origin_country=${entities.country.code}`);
          filterLabels.push(`de **${entities.country.name}**`);
        }
        const minVotes = (entities.streaming || entities.country) ? 10 : 40;
        const res = await fetch(`${BASE_URL}/discover/movie?api_key=${TMDB_API_KEY}&language=pt-BR&region=BR&include_adult=false&sort_by=popularity.desc&primary_release_year=${targetYear}&primary_release_date.lte=${today}&vote_count.gte=${minVotes}${extraParams.join('')}&page=1`);
        const data = await res.json();
        replyMovies = rankByTfIdfCosine((data.results || []).filter(m => m.poster_path), diary, prompt).slice(0, 6);
        replyText = replyMovies.length === 0
          ? `Não encontrei lançamentos de ${targetYear}${filterLabels.length ? ` (${filterLabels.join(' • ')})` : ''} no TMDB com esses filtros.`
          : filterLabels.length > 0
            ? `Estes são os lançamentos de ${targetYear} (${filterLabels.join(' • ')}), priorizados localmente para o seu perfil:`
            : `Estes são os lançamentos mais recentes de ${targetYear} no catálogo, priorizados localmente para o seu perfil:`;
      }
      else if (intent === 'sinopse') {
        const target = entities.subject || prompt;
        const found = await searchMoviesSmart(target, { includePeople: false });
        if (found.length === 0) {
          replyText = `Não encontrei o filme "${target}" no catálogo. Verifique o nome e tente novamente.`;
          canTeachFallback = true;
        } else {
          const dRes = await fetch(`${BASE_URL}/movie/${found[0].id}?api_key=${TMDB_API_KEY}&language=pt-BR&append_to_response=credits,watch/providers`);
          const movie = await dRes.json();
          const diaryEntry = diary.find(d => String(d.tmdb_id) === String(movie.id));
          const director = movie.credits?.crew?.find(c => c.job === 'Director')?.name || 'N/A';
          const castList = movie.credits?.cast?.slice(0, 4).map(a => a.name).join(', ') || 'N/A';
          const releaseYear = movie.release_date?.split('-')[0] || 'N/A';
          const formattedReleaseDate = movie.release_date ? movie.release_date.split('-').reverse().join('/') : 'N/A';
          const runtimeText = formatRuntime(movie.runtime) || 'N/A';
          const genresText = movie.genres?.map(g => mapGenreName(g.name)).filter(Boolean).join(', ') || 'N/A';
          const countryCode = movie.origin_country?.[0] || movie.production_countries?.[0]?.iso_3166_1 || '';
          const originText = countryName(countryCode) || 'N/A';
          const providersText = summarizeProviders(movie['watch/providers']?.results?.BR, { includePaid: true });

          if (entities.asksReleaseYear) {
            replyText =
              `O filme **${movie.title}** foi lançado em **${releaseYear}**` +
              (formattedReleaseDate !== 'N/A' ? ` (data oficial: **${formattedReleaseDate}**)` : '') +
              `.\n\n` +
              `• **Direção:** ${director}\n` +
              `• **Gêneros:** ${genresText}\n` +
              `• **Nota no TMDB:** ★ ${movie.vote_average ? movie.vote_average.toFixed(1) : 'N/A'}`;
          } else if (entities.asksEnding) {
            replyText = `O banco de metadados do TMDB não armazena análises de final ou spoilers, e como sou um modelo local não invento teorias externas. Porém, aqui está a sinopse oficial de **${movie.title}** (${releaseYear}):\n\n"${movie.overview || 'Sinopse indisponível em português.'}"${diaryEntry?.review ? `\n\nSua resenha salva no Diário: "${diaryEntry.review}"` : ''}`;
          } else {
            replyText =
              `**${movie.title}** (${releaseYear}) • ★ ${movie.vote_average?.toFixed(1)} TMDB • ${runtimeText}\n` +
              `• **Gêneros:** ${genresText}\n` +
              `• **Direção:** ${director}\n` +
              `• **Elenco:** ${castList}\n` +
              `• **Origem:** ${originText}\n` +
              (providersText ? `• **Onde assistir (BR):** ${providersText}\n` : '') +
              (diaryEntry ? `• **Seu Diário:** Nota ★ ${diaryEntry.rating}/5${diaryEntry.review ? ` — "${diaryEntry.review}"` : ''}\n` : '') +
              `\n**Sinopse:** ${movie.overview || 'Sinopse indisponível em português no TMDB.'}`;
          }
          replyMovies = [movie];
        }
      } 
      else if (intent === 'onde_assistir') {
        const target = entities.subject || prompt;
        const found = await searchMoviesSmart(target, { includePeople: false });
        if (found.length === 0) {
          replyText = `Não localizei "${target}" no catálogo para checar os streamings.`;
          canTeachFallback = true;
        } else {
          const dRes = await fetch(`${BASE_URL}/movie/${found[0].id}?api_key=${TMDB_API_KEY}&language=pt-BR&append_to_response=watch/providers`);
          const movie = await dRes.json();
          const br = movie['watch/providers']?.results?.BR;
          const streamingText = summarizeProviders(br, { includePaid: true });
          replyText = streamingText
            ? `No Brasil, **${movie.title}** está disponível em: **${streamingText}**.`
            : `No momento, **${movie.title}** não aparece disponível em catálogos de streaming no Brasil segundo o TMDB.`;
          replyMovies = [movie];
        }
      } 
      else if (intent === 'ator_diretor') {
        const target = entities.subject || prompt;
        const pRes = await fetch(`${BASE_URL}/search/person?api_key=${TMDB_API_KEY}&language=pt-BR&query=${encodeURIComponent(target)}&page=1`);
        const pData = await pRes.json();
        const person = pData.results?.[0];
        if (!person) {
          replyText = `Não encontrei nenhum ator ou diretor chamado "${target}".`;
          canTeachFallback = true;
        } else {
          const cRes = await fetch(`${BASE_URL}/person/${person.id}/movie_credits?api_key=${TMDB_API_KEY}&language=pt-BR`);
          const cData = await cRes.json();
          const combined = [...(cData.cast || []), ...(cData.crew || []).filter(c => c.job === 'Director')];
          const unique = Array.from(new Map(combined.filter(m => m.poster_path).map(m => [m.id, m])).values());
          replyMovies = rankByTfIdfCosine(unique, diary, prompt).slice(0, 6);
          replyText = `Encontrei **${person.name}**! Aqui estão os principais filmes ligados a essa pessoa, ordenados pela afinidade com o seu diário:`;
        }
      } 
      else if (intent === 'minha_lista') {
        if (watchlist.length === 0) {
          replyText = 'Sua lista "Para ver depois" está vazia no momento! Salve alguns filmes no Catálogo para eu escolher por você.';
        } else {
          const latestMeta = await ensureMeta(watchlist.map(w => w.tmdb_id));
          let pool = watchlist;
          if (entities.genreName) {
            const byGenre = watchlist.filter(w => {
              const g = formatGenreList(latestMeta[String(w.tmdb_id)]?.genre || '');
              return norm(g).includes(norm(entities.genreName));
            });
            if (byGenre.length > 0) pool = byGenre;
          }
          const chosen = pool[Math.floor(Math.random() * pool.length)];
          replyText = entities.genreName
            ? `Analisei sua Watchlist (${watchlist.length} filmes) filtrando por **${entities.genreName}** e escolhi **${chosen.title}** para você assistir hoje!`
            : `Analisei sua Watchlist (${watchlist.length} filmes salvos) e minha escolha para você hoje é **${chosen.title}**:`;
          replyMovies = [{ id: chosen.tmdb_id, title: chosen.title, poster_path: chosen.poster_path }];
        }
      } 
      else if (intent === 'match_sala') {
        if (rooms.length === 0) {
          replyText = 'Você ainda não participa de nenhuma Sala compartilhada. Crie uma na aba "Salas" e convide alguém pelo código!';
        } else {
          const roomIds = rooms.map(r => r.id);
          const [{ data: members }, { data: votes }, { data: rMovies }] = await Promise.all([
            supabase.from('membros_sala').select('sala_id, user_id, user_name').in('sala_id', roomIds),
            supabase.from('room_session_votes').select('*').in('room_id', roomIds),
            supabase.from('room_movies').select('room_id, title, rating, user_name').in('room_id', roomIds)
          ]);
          const memberIds = [...new Set((members || []).map(m => m.user_id))];
          const { data: allWl } = await supabase.from('watchlist').select('*').in('user_id', memberIds);

          const matched = [];
          rooms.forEach(r => {
            const rMembers = (members || []).filter(m => m.sala_id === r.id);
            const rMemberSet = new Set(rMembers.map(m => m.user_id));
            const countMap = new Map();
            (allWl || []).filter(w => rMemberSet.has(w.user_id)).forEach(w => {
              const key = String(w.tmdb_id);
              if (!countMap.has(key)) countMap.set(key, { ...w, users: new Set() });
              countMap.get(key).users.add(w.user_id);
            });
            countMap.forEach(item => {
              if (item.users.size >= 2) matched.push({ id: item.tmdb_id, title: item.title, poster_path: item.poster_path, roomName: r.name });
            });
          });

          const matchedRoom = rooms.find(r => norm(cleanPrompt).includes(norm(r.name)));
          if (matched.length > 0) {
            replyMovies = matched.slice(0, 6);
            replyText = `Deu Match! Encontrei **${matched.length} filme(s)** em comum na lista "Para ver depois" dos membros das suas salas (como **${matched[0].roomName}**):`;
          } else if ((votes || []).length > 0) {
            const uniqueVotes = Array.from(new Map(votes.map(v => [v.tmdb_id, { id: v.tmdb_id, title: v.title, poster_path: v.poster_path }])).values());
            replyMovies = uniqueVotes.slice(0, 6);
            replyText = 'Ainda não há filmes idênticos nas Watchlists individuais, mas encontrei estas indicações na Próxima Sessão das suas salas:';
          } else if (matchedRoom) {
            const mList = (members || []).filter(m => m.sala_id === matchedRoom.id).map(m => (m.user_name || 'Usuário').split(' ')[0]);
            const rmCount = (rMovies || []).filter(m => m.room_id === matchedRoom.id).length;
            replyText = `Sala **${matchedRoom.name}** (código **${matchedRoom.room_code || 'N/A'}**): ${mList.length ? `membros ${mList.join(', ')} • ` : ''}${rmCount} avaliação(ões) registrada(s) e sem Match pendente nas listas agora.`;
          } else {
            const roomSummary = rooms.map(r => `${r.name} (código ${r.room_code || 'N/A'})`).join(', ');
            replyText = `Você participa de ${rooms.length} sala(s): **${roomSummary}**. No momento não há filmes em comum nas Watchlists dos membros nem indicações na Próxima Sessão.`;
          }
        }
      } 
      else if (intent === 'meu_perfil') {
        const localAnswer = answerFromLocalKnowledge(prompt, { diary, watchlist, rooms });
        if (diary.length === 0 || /(ultimo|ultima|mais bem avaliado|melhor nota|maior nota|nota 5|genero favorito|meu genero)/.test(cleanPrompt)) {
          replyText = localAnswer;
        } else {
          const avg = (diary.reduce((acc, d) => acc + Number(d.rating || 0), 0) / diary.length).toFixed(1);
          replyText = `${localAnswer}\n\n• **Total assistido:** ${diary.length} filme(s)\n• **Sua média geral:** ★ ${avg} / 5.0`;
        }
      } 
      else if (intent === 'ajuda_site') {
        replyText = answerFromLocalKnowledge(prompt, { diary, watchlist, rooms });
      } 
      else {
        const found = await searchMoviesSmart(entities.subject || prompt, { includePeople: true });
        replyMovies = rankByTfIdfCosine(found, diary, prompt).slice(0, 6);
        replyText = replyMovies.length > 0
          ? `Processamento semântico local concluído! Ordenei os resultados mais relevantes para "${prompt}" com base no seu perfil:`
          : `Não encontrei resultados para "${prompt}". Tente citar o nome de um filme, gênero ou pedir recomendações por nota!`;
        if (replyMovies.length === 0) canTeachFallback = true;
      }

      recordImplicitUsage(prompt, intent, replyMovies[0]?.title || '');
      setModelStats(getModelStats());

      setChatMessages(prev => [
        ...prev,
        {
          id: `b-${Date.now()}`,
          role: 'bot',
          intentBadge: badge,
          text: replyText,
          movies: replyMovies,
          canTeachFallback,
          sourcePrompt: prompt,
          suggestedIntent: intent
        }
      ]);
    } catch (e) {
      setChatMessages(prev => [
        ...prev,
        { id: `b-${Date.now()}`, role: 'bot', intentBadge: 'Aviso Local', text: 'Tive um problema ao consultar os metadados do filme agora. Tente novamente em instantes!', movies: [] }
      ]);
    } finally {
      setChatThinking(false);
    }
  };

  const filteredDiary = diary.filter(d => matchesProfileSearch(d, profileMeta[String(d.tmdb_id)], profileQuery));
  const filteredWatchlist = watchlist.filter(w => matchesProfileSearch(w, profileMeta[String(w.tmdb_id)], profileQuery));

  const finalDiary = filteredDiary.filter(entry => {
    const meta = profileMeta[String(entry.tmdb_id)] || {};
    const rawGenresStr = entry.genre && entry.genre !== 'N/A' ? entry.genre : (meta.genre || '');
    const genresStr = formatGenreList(rawGenresStr);
    const matchesGenre = profileGenreFilter === '' || genresStr.toLowerCase().includes(profileGenreFilter.toLowerCase());
    const matchesRating = profileRatingFilter === 0 || Number(entry.rating) === profileRatingFilter;
    return matchesGenre && matchesRating;
  });

  const goHome = () => {
    const alreadyClean = currentView === 'home' && searchQuery === '' && genreFilter === '';
    setSearchQuery('');
    setGenreFilter('');
    setSelectedRoom(null);
    setIsModalOpen(false);
    setCurrentView('home');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    if (alreadyClean) loadMovies(1, true);
  };

  const openModal = async (id, chatClickMeta = null) => {
    if (chatClickMeta?.prompt && chatClickMeta?.intent) {
      recordImplicitUsage(chatClickMeta.prompt, chatClickMeta.intent, chatClickMeta.movieTitle || '');
      setModelStats(getModelStats());
    }
    setSelectedMovie(null);
    setIsModalOpen(true);
    let existingEntry;
    if (currentView === 'rooms') existingEntry = roomMovies.find(m => m.tmdb_id === id.toString() && m.user_id === session.user.id);
    else existingEntry = diary.find(d => d.tmdb_id === id.toString());

    setRating(existingEntry ? existingEntry.rating : 0);
    setReview(existingEntry?.review || '');
    setPlatform(existingEntry?.platform || '');
    setDateWatched(existingEntry?.date_watched || todayIso());

    try {
      const res = await fetch(`${BASE_URL}/movie/${id}?api_key=${TMDB_API_KEY}&language=pt-BR&append_to_response=videos,credits,watch/providers`);
      setSelectedMovie(await res.json());
    } catch (e) {}
  };

  const toggleWatchlist = async () => {
    if (!selectedMovie || !session) return;
    const movieId = selectedMovie.id.toString();
    const isSaved = watchlist.find(w => w.tmdb_id === movieId);
    try {
      if (isSaved) {
        const { error } = await supabase.from('watchlist').delete().match({ user_id: session.user.id, tmdb_id: movieId });
        if (error) throw error;
        setWatchlist(prev => prev.filter(w => w.tmdb_id !== movieId));
        setRoomMemberWatchlists(prev => prev.filter(w => !(w.user_id === session.user.id && String(w.tmdb_id) === movieId)));
        showToast('Removido da sua lista');
      } else {
        const newEntry = { user_id: session.user.id, tmdb_id: movieId, title: selectedMovie.title, poster_path: selectedMovie.poster_path };
        const { error } = await supabase.from('watchlist').insert([newEntry]);
        if (error) throw error;
        setWatchlist(prev => [...prev, newEntry]);
        setRoomMemberWatchlists(prev => [...prev, newEntry]);
        showToast('Adicionado à sua lista!');
      }
    } catch (e) {
      showToast(`Erro ao atualizar sua lista: ${e.message}`, 'error');
    }
  };

  const saveToDiary = async () => {
    if (!selectedMovie || !session) return;
    if (rating === 0) return showToast('Por favor, selecione uma nota.', 'error');
    
    const movieId = selectedMovie.id.toString();
    const director = selectedMovie.credits?.crew?.find(c => c.job === 'Director')?.name || 'N/A';
    const actors = selectedMovie.credits?.cast?.slice(0, 3).map(a => a.name).join(', ') || 'N/A';
    const year = selectedMovie.release_date?.split('-')[0] || 'N/A';
    const genre = selectedMovie.genres?.map(g => mapGenreName(g.name)).filter(Boolean).join(', ') || 'N/A';
    const userName = session.user.user_metadata?.full_name || session.user.email.split('@')[0];
    const countryCode = selectedMovie.origin_country?.[0] || selectedMovie.production_countries?.[0]?.iso_3166_1 || '';
    const country = countryName(countryCode) || 'N/A';

    const finalDateWatched = dateWatched || todayIso();
    const fullDiaryEntry = {
      user_id: session.user.id, tmdb_id: movieId, title: selectedMovie.title, poster_path: selectedMovie.poster_path,
      year, director, actors, rating, review, platform, date_watched: finalDateWatched, genre, country
    };

    const safeDiaryEntry = {
      user_id: session.user.id, tmdb_id: movieId, title: selectedMovie.title, poster_path: selectedMovie.poster_path,
      rating, review, platform, date_watched: finalDateWatched
    };

    const performSave = async (tableName, fullEntry, safeEntry, matchCriteria) => {
        const { data: found, error: findError } = await supabase.from(tableName).select('id').match(matchCriteria).limit(1);
        if (findError) throw new Error(`[${tableName}] ao buscar: ${findError.message}`);
        const existing = found && found.length > 0 ? found[0] : null;

        const write = async (entry) => {
            if (existing) {
                let { data, error } = await supabase.from(tableName).update({ ...entry, created_at: new Date().toISOString() }).eq('id', existing.id).select();
                if (error) ({ data, error } = await supabase.from(tableName).update(entry).eq('id', existing.id).select());
                if (error) return { error };
                if (!data || data.length === 0) return { error: new Error('Nenhuma linha atualizada') };
                return { error: null };
            }
            let { data, error } = await supabase.from(tableName).insert([{ ...entry, created_at: new Date().toISOString() }]).select();
            if (error) ({ data, error } = await supabase.from(tableName).insert([entry]).select());
            if (error) return { error };
            if (!data || data.length === 0) return { error: new Error('Nenhuma linha inserida') };
            return { error: null };
        };

        let result = await write(fullEntry);
        if (result.error) {
            result = await write(safeEntry);
        }
        if (result.error) {
            throw new Error(`[${tableName}] ${result.error.message}`);
        }
    };

    try {
      if (currentView === 'rooms' && selectedRoom) {
        const fullRoomEntry = { ...fullDiaryEntry, room_id: selectedRoom.id, user_name: userName };
        const safeRoomEntry = { ...safeDiaryEntry, room_id: selectedRoom.id, user_name: userName };
        
        await performSave('room_movies', fullRoomEntry, safeRoomEntry, { room_id: selectedRoom.id, tmdb_id: movieId, user_id: session.user.id });
        await performSave('diary', fullDiaryEntry, safeDiaryEntry, { user_id: session.user.id, tmdb_id: movieId });
        
        fetchRoomMovies(selectedRoom.id);
        fetchDiary(session.user.id); 
        showToast('Avaliação salva na sala e no seu histórico!');
        setIsModalOpen(false);
        setRoomMovieSearch(''); setRoomMovieSuggestions([]); 
      } else {
        await performSave('diary', fullDiaryEntry, safeDiaryEntry, { user_id: session.user.id, tmdb_id: movieId });
        
        fetchDiary(session.user.id);
        showToast('Salvo no seu diário com sucesso!');
        setIsModalOpen(false);
      }
    } catch (e) {
      showToast(`Não foi possível salvar: ${e.message}`, 'error');
    }
  };

  const fetchRooms = async () => {
    const { data: mData, error } = await supabase
      .from('membros_sala')
      .select(`
        sala_id,
        rooms (*)
      `)
      .eq('user_id', session.user.id);

    if (error) {
      showToast('Erro ao carregar salas: ' + error.message, 'error');
      return;
    }

    if (mData) {
      const rData = mData.map(item => item.rooms).filter(Boolean);
      
      const { data: allMembersData } = await supabase.from('membros_sala').select('sala_id, user_name');
      const roomsWithMembers = rData.map(room => {
        const members = Array.from(new Set((allMembersData || []).filter(m => m.sala_id === room.id).map(m => m.user_name || 'Usuário')));
        return { ...room, members };
      });
      
      setRooms(roomsWithMembers.sort((a, b) => new Date(b.created_at) - new Date(a.created_at)));
    }
  };

  const fetchRoomMembers = async (roomId, ownerId = null) => {
    const { data } = await supabase.from('membros_sala').select('user_id, user_name').eq('sala_id', roomId);
    const list = [...(data || [])];
    if (ownerId && !list.some(m => m.user_id === ownerId)) {
      list.push({ user_id: ownerId, user_name: 'Criador' });
    }
    const uniqueMembers = Array.from(new Map(list.map(m => [m.user_id, m])).values());
    setRoomMembersData(uniqueMembers);
    const ids = uniqueMembers.map(m => m.user_id);
    if (ids.length > 0) {
      const { data: wlData } = await supabase.from('watchlist').select('*').in('user_id', ids);
      setRoomMemberWatchlists(wlData || []);
    } else {
      setRoomMemberWatchlists([]);
    }
  };

  const fetchRoomSessionVotes = async (roomId) => {
    const { data, error } = await supabase
      .from('room_session_votes')
      .select('*')
      .eq('room_id', roomId)
      .order('created_at', { ascending: false });
    if (!error && data) {
      setRoomSessionVotes(data);
    }
  };

  const toggleSessionVote = async (movieObj) => {
    if (!selectedRoom || !session) return;
    const tmdbId = String(movieObj.tmdb_id || movieObj.id);
    const existingVote = roomSessionVotes.find(
      v => String(v.tmdb_id) === tmdbId && v.user_id === session.user.id
    );
    const userName = session.user.user_metadata?.full_name || session.user.email.split('@')[0];

    if (existingVote) {
      const { error } = await supabase.from('room_session_votes').delete().eq('id', existingVote.id);
      if (!error) {
        setRoomSessionVotes(prev => prev.filter(v => v.id !== existingVote.id));
        showToast('Voto removido da sessão');
      }
    } else {
      const payload = {
        room_id: selectedRoom.id,
        tmdb_id: tmdbId,
        title: movieObj.title,
        poster_path: movieObj.poster_path || '',
        user_id: session.user.id,
        user_name: userName
      };
      const { data, error } = await supabase.from('room_session_votes').insert([payload]).select();
      if (error) {
        showToast('Erro ao registrar voto. Verifique se a tabela room_session_votes foi criada.', 'error');
        return;
      }
      if (data?.[0]) {
        setRoomSessionVotes(prev => [data[0], ...prev]);
        showToast('Topo assistir! Voto confirmado na sala.');
      }
      setSessionNominateSearch('');
      setSessionNominateSuggestions([]);
    }
  };

  const removeSessionCandidate = async (tmdbId) => {
    if (!selectedRoom) return;
    const { error } = await supabase
      .from('room_session_votes')
      .delete()
      .match({ room_id: selectedRoom.id, tmdb_id: String(tmdbId) });
    if (!error) {
      setRoomSessionVotes(prev => prev.filter(v => String(v.tmdb_id) !== String(tmdbId)));
      if (drawnMatchMovie && String(drawnMatchMovie.tmdb_id) === String(tmdbId)) setDrawnMatchMovie(null);
      showToast('Filme removido da Próxima Sessão.');
    }
  };

  const createRoom = async () => {
    if (!newRoomName.trim()) return showToast('Digite um nome para a sala', 'error');
    const shortCode = Math.random().toString(36).substring(2, 8).toUpperCase(); 
    const userName = session.user.user_metadata?.full_name || session.user.email.split('@')[0];
    
    const { data, error } = await supabase.from('rooms').insert([{ name: newRoomName, user_id: session.user.id, room_code: shortCode }]).select();
    
    if (!error && data) {
      await supabase.from('membros_sala').insert([{ sala_id: data[0].id, user_id: session.user.id, user_name: userName }]);
      
      setRooms([{...data[0], members: [userName]}, ...rooms]); 
      setNewRoomName('');
      showToast('Sala criada com sucesso!'); 
      openRoom(data[0]);
    } else {
      showToast('Erro ao criar sala.', 'error');
    }
  };

  const joinRoom = async () => {
    const cleanCode = joinRoomCode.trim().toUpperCase();
    if (!cleanCode) return showToast('Digite o código', 'error');
    const userName = session.user.user_metadata?.full_name || session.user.email.split('@')[0];
    
    const { data, error: roomError } = await supabase.from('rooms').select('*').eq('room_code', cleanCode).maybeSingle();
    if (roomError) {
      showToast(`Erro ao buscar sala: ${roomError.message}`, 'error');
      return;
    }
    
    if (data) { 
      const { error: linkError } = await supabase.from('membros_sala').insert([{ sala_id: data.id, user_id: session.user.id, user_name: userName }]);
      if (linkError && linkError.code !== '23505') {
        showToast(`Não foi possível entrar na sala: ${linkError.message}`, 'error');
        return;
      }

      setJoinRoomCode(''); 
      showToast(linkError?.code === '23505' ? 'Você já participa desta sala!' : 'Bem-vinda(o)! A sala agora está salva no seu perfil.');
      openRoom(data); 
      fetchRooms(); 
    } 
    else showToast('Código inválido ou sala não encontrada.', 'error');
  };

  const handleEditRoomSubmit = async (e) => {
    e.preventDefault();
    if (!editRoomModal.name.trim()) return;
    const { error } = await supabase.from('rooms').update({ name: editRoomModal.name }).eq('id', editRoomModal.id);
    if (!error) {
      setRooms(rooms.map(r => r.id === editRoomModal.id ? { ...r, name: editRoomModal.name } : r));
      if (selectedRoom?.id === editRoomModal.id) setSelectedRoom({...selectedRoom, name: editRoomModal.name});
      showToast('Sala atualizada!');
      setEditRoomModal({ isOpen: false, id: null, name: '' });
    }
  };

  const deleteRoom = async (e, id) => {
    e.stopPropagation(); 
    if (!(await askConfirm({ title: 'Excluir sala?', message: 'A sala e todos os filmes avaliados nela serão apagados.', confirmLabel: 'Excluir sala' }))) return;
    const { error } = await supabase.from('rooms').delete().eq('id', id);
    if (!error) {
      setRooms(rooms.filter(r => r.id !== id));
      if (selectedRoom?.id === id) setSelectedRoom(null);
      showToast('Sala excluída!');
    }
  };

  const leaveRoom = async (e, id) => {
    e.stopPropagation();
    if (!(await askConfirm({ title: 'Sair da sala?', message: 'Você não fará mais parte desta sala e seu nome será removido dos membros ativos.', confirmLabel: 'Sair da sala' }))) return;
    const { error } = await supabase.from('membros_sala').delete().match({ sala_id: id, user_id: session.user.id });
    if (!error) {
      setRooms(rooms.filter(r => r.id !== id));
      if (selectedRoom?.id === id) setSelectedRoom(null);
      showToast('Você saiu da sala.');
    } else {
      showToast('Erro ao sair da sala.', 'error');
    }
  };

  const fetchRoomMovies = async (roomId) => {
    let { data, error } = await supabase.from('room_movies').select('*').eq('room_id', roomId).order('date_watched', { ascending: false });
    if (error) {
      ({ data, error } = await supabase.from('room_movies').select('*').eq('room_id', roomId));
    }
    if (error) { showToast(`Erro ao carregar a sala: ${error.message}`, 'error'); return; }
    setRoomMovies(byNewestWatched(data || []));
  };

  const openRoom = (room) => {
    setSelectedRoom(room); 
    fetchRoomMovies(room.id);
    fetchRoomMembers(room.id, room.user_id);
    fetchRoomSessionVotes(room.id);
    setDrawnMatchMovie(null);
    setSessionNominateSearch('');
    setSessionNominateSuggestions([]);
    setRoomMovieSearch(''); setRoomFilterQuery(''); setRoomMovieSuggestions([]);
    setRoomGenreFilter(''); setRoomRatingFilter(0);
  };

  const openPublicProfile = async (userId, userName) => {
    setPublicProfile({ name: userName, diary: [], watchlist: [], loading: true });
    setCurrentView('public_profile');
    setPublicProfileTab('diary'); 
    const { data: dData } = await supabase.from('diary').select('*').eq('user_id', userId).order('date_watched', { ascending: false });
    const { data: wData } = await supabase.from('watchlist').select('*').eq('user_id', userId);
    setPublicProfile({ name: userName, diary: byNewestWatched(dData || []), watchlist: wData || [], loading: false });
  };

  const deleteRoomMovie = async (e, id) => {
    e.stopPropagation(); 
    const { error } = await supabase.from('room_movies').delete().eq('id', id);
    if (!error) {
      setRoomMovies(roomMovies.filter(m => m.id !== id));
      showToast('Sua avaliação foi removida da sala!');
    }
  };

  const deleteEntireMovieFromRoom = async (e, tmdbId) => {
    e.stopPropagation();
    if (!(await askConfirm({ title: 'Remover filme da sala?', message: 'O filme e as avaliações de todos os membros serão removidos desta sala.', confirmLabel: 'Remover filme' }))) return;
    const { error } = await supabase.from('room_movies').delete().match({ room_id: selectedRoom.id, tmdb_id: tmdbId });
    if (!error) {
      setRoomMovies(roomMovies.filter(m => m.tmdb_id !== tmdbId));
      showToast('Filme removido da sala!');
    } else showToast('Erro ao remover o filme.', 'error');
  };

  const deleteDiaryEntry = async (e, id) => {
    e.stopPropagation(); 
    if (!(await askConfirm({ title: 'Excluir do Diário?', message: 'Este filme será removido do seu histórico pessoal.', confirmLabel: 'Excluir' }))) return;
    
    const { error } = await supabase.from('diary').delete().eq('id', id);
    if (!error) {
      setDiary(diary.filter(d => d.id !== id));
      showToast('Filme excluído do seu diário!');
    } else {
      showToast('Erro ao excluir o filme.', 'error');
    }
  };

  const compressImage = (file) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = () => {
      const img = new Image();
      img.onerror = reject;
      img.onload = () => {
        const size = 256;
        const side = Math.min(img.width, img.height);
        const canvas = document.createElement('canvas');
        canvas.width = size; canvas.height = size;
        canvas.getContext('2d').drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, size, size);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });

  const handleAvatarChange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) return showToast('A imagem deve ter no máximo 5MB.', 'error');
    try {
      const avatar = await compressImage(file);
      const { error } = await supabase.from('profiles').upsert({ user_id: session.user.id, avatar }, { onConflict: 'user_id' });
      if (error) throw error;
      setAvatarUrl(avatar);
      showToast('Foto de perfil atualizada!');
    } catch (err) {
      showToast('Erro ao atualizar foto. Verifique se a tabela "profiles" foi criada.', 'error');
    } finally {
      e.target.value = '';
    }
  };

  const handleAvatarRemove = async (e) => {
    e.stopPropagation();
    if (!(await askConfirm({ title: 'Remover foto de perfil?', message: 'Sua foto será apagada e voltaremos para o círculo com a inicial do seu nome.', confirmLabel: 'Remover foto' }))) return;
    const { error } = await supabase.from('profiles').delete().eq('user_id', session.user.id);
    if (error) { showToast('Erro ao remover a foto.', 'error'); return; }
    setAvatarUrl('');
    showToast('Foto removida. Voltamos ao perfil padrão!');
  };

  const atualizarNomeUsuario = async () => {
    if (!newUserName.trim()) return showToast('Por favor, digite um nome válido.', 'error');
    
    setIsUpdatingName(true);
    const { data, error } = await supabase.auth.updateUser({
      data: { full_name: newUserName }
    });

    if (error) {
      showToast('Erro ao atualizar o nome: ' + error.message, 'error');
    } else {
      await supabase.from('room_movies').update({ user_name: newUserName }).eq('user_id', session.user.id);
      await supabase.from('membros_sala').update({ user_name: newUserName }).eq('user_id', session.user.id);
      await supabase.from('room_session_votes').update({ user_name: newUserName }).eq('user_id', session.user.id);
      
      showToast('Nome atualizado com sucesso!');
      setIsEditingName(false);
      setSession({ ...session, user: data.user });
    }
    setIsUpdatingName(false);
  };

  const sortedRoomMovies = byNewestWatched(roomMovies);

  const groupedRoomMovies = [...sortedRoomMovies.reduce((acc, movie) => {
    const key = String(movie.tmdb_id);
    if (!acc.has(key)) {
      acc.set(key, {
        tmdb_id: movie.tmdb_id, title: movie.title, poster_path: movie.poster_path,
        director: movie.director, actors: movie.actors, year: movie.year,
        genre: formatGenreList(movie.genre), country: movie.country, reviews: []
      });
    }
    acc.get(key).reviews.push(movie);
    return acc;
  }, new Map()).values()]
    .map(group => ({ ...group, reviews: byNewestWatched(group.reviews) }))
    .sort((a, b) => {
      const latestWatchedA = Math.max(...a.reviews.map(r => watchedTime(r)), 0);
      const latestWatchedB = Math.max(...b.reviews.map(r => watchedTime(r)), 0);
      if (latestWatchedB !== latestWatchedA) return latestWatchedB - latestWatchedA;
      const latestCreatedA = Math.max(...a.reviews.map(r => Date.parse(r?.created_at) || 0), 0);
      const latestCreatedB = Math.max(...b.reviews.map(r => Date.parse(r?.created_at) || 0), 0);
      return latestCreatedB - latestCreatedA;
    });

  const memberNameById = new Map(roomMembersData.map(m => [m.user_id, (m.user_name || 'Usuário').split(' ')[0]]));
  const totalRoomMembers = Math.max(roomMembersData.length, 1);

  const watchlistMatches = (() => {
    const map = new Map();
    roomMemberWatchlists.forEach(item => {
      const key = String(item.tmdb_id);
      if (!map.has(key)) {
        map.set(key, { tmdb_id: key, title: item.title, poster_path: item.poster_path, memberIds: new Set() });
      }
      map.get(key).memberIds.add(item.user_id);
    });
    return [...map.values()]
      .filter(m => m.memberIds.size >= 2)
      .map(m => ({
        ...m,
        count: m.memberIds.size,
        names: [...m.memberIds].map(id => memberNameById.get(id) || 'Membro')
      }))
      .sort((a, b) => b.count - a.count);
  })();

  const sessionCandidates = (() => {
    const map = new Map();
    roomSessionVotes.forEach(v => {
      const key = String(v.tmdb_id);
      if (!map.has(key)) {
        map.set(key, { tmdb_id: key, title: v.title, poster_path: v.poster_path, voters: [] });
      }
      if (!map.get(key).voters.some(x => x.user_id === v.user_id)) {
        map.get(key).voters.push({ user_id: v.user_id, name: (v.user_name || 'Usuário').split(' ')[0] });
      }
    });
    return [...map.values()].sort((a, b) => b.voters.length - a.voters.length);
  })();

  const roomAnalytics = (() => {
    const genreCounts = new Map();
    let totalGenreHits = 0;
    groupedRoomMovies.forEach(g => {
      const meta = profileMeta[String(g.tmdb_id)] || {};
      const rawStr = (g.genre && g.genre !== 'N/A') ? g.genre : (meta.genre || '');
      const str = formatGenreList(rawStr);
      const uniqueGenres = [...new Set(str.split(',').map(x => x.trim()).filter(Boolean))];
      uniqueGenres.forEach(gen => {
        genreCounts.set(gen, (genreCounts.get(gen) || 0) + 1);
        totalGenreHits += 1;
      });
    });

    const sortedGenres = [...genreCounts.entries()]
      .sort((a, b) => (b[1] - a[1]) || a[0].localeCompare(b[0], 'pt-BR'));

    const topSlice = sortedGenres.slice(0, 4);
    const restSlice = sortedGenres.slice(4);
    const otherCount = restSlice.reduce((acc, [, count]) => acc + count, 0);

    const rawItems = topSlice.map(([name, count]) => ({
      name,
      count,
      isOther: false,
      extraCount: 0,
      tooltip: ''
    }));

    if (otherCount > 0) {
      rawItems.push({
        name: 'Outros',
        count: otherCount,
        isOther: true,
        extraCount: restSlice.length,
        tooltip: restSlice.map(([name, count]) => `${name} (${count})`).join(', ')
      });
    }

    let topGenres = [];
    if (totalGenreHits > 0 && rawItems.length > 0) {
      const exactPcts = rawItems.map(item => (item.count / totalGenreHits) * 100);
      const floored = exactPcts.map(Math.floor);
      let remainder = 100 - floored.reduce((acc, v) => acc + v, 0);

      if (remainder > 0) {
        const byFraction = exactPcts
          .map((val, idx) => ({ idx, frac: val - floored[idx] }))
          .sort((a, b) => b.frac - a.frac);
        for (let i = 0; i < remainder; i++) {
          floored[byFraction[i % byFraction.length].idx] += 1;
        }
      } else if (remainder < 0) {
        const byFraction = exactPcts
          .map((val, idx) => ({ idx, frac: val - floored[idx] }))
          .sort((a, b) => a.frac - b.frac);
        for (let i = 0; i < Math.abs(remainder); i++) {
          const targetIdx = byFraction[i % byFraction.length].idx;
          if (floored[targetIdx] > 0) floored[targetIdx] -= 1;
        }
      }

      topGenres = rawItems.map((item, idx) => ({
        ...item,
        pct: floored[idx]
      }));
    }

    const sharedGroups = groupedRoomMovies.filter(g => g.reviews.length >= 2);
    let affinityPct = null;
    if (sharedGroups.length > 0) {
      const diffs = sharedGroups.map(g => {
        const vals = g.reviews.map(r => Number(r.rating || 0));
        const spread = Math.max(...vals) - Math.min(...vals);
        return Math.max(0, 1 - spread / 4);
      });
      affinityPct = Math.round((diffs.reduce((a, b) => a + b, 0) / diffs.length) * 100);
    }

    return { topGenres, affinityPct, sharedCount: sharedGroups.length };
  })();

  const filteredGroupedRoomMovies = groupedRoomMovies.filter(group => matchesProfileSearch({
    title: group.title, director: group.director, actors: group.actors, genre: group.genre, country: group.country, year: group.year,
    platform: group.reviews.map(r => r.platform).filter(Boolean).join(' '),
    review: group.reviews.map(r => r.review).filter(Boolean).join(' '),
    extra: group.reviews.map(r => r.user_name).filter(Boolean).join(' '),
    dates: group.reviews.map(r => r.date_watched).filter(Boolean),
    ratings: group.reviews.map(r => r.rating)
  }, profileMeta[String(group.tmdb_id)], roomFilterQuery));

  const finalRoomMovies = filteredGroupedRoomMovies.filter(group => {
    const meta = profileMeta[String(group.tmdb_id)] || {};
    const rawGenresStr = group.genre && group.genre !== 'N/A' ? group.genre : (meta.genre || '');
    const genresStr = formatGenreList(rawGenresStr);
    const matchesGenre = roomGenreFilter === '' || genresStr.toLowerCase().includes(roomGenreFilter.toLowerCase());
    const matchesRating = roomRatingFilter === 0 || group.reviews.some(r => Number(r.rating) === roomRatingFilter);
    return matchesGenre && matchesRating;
  });

  if (!session) return <><AuthScreen showToast={showToast} /><Toast message={toastMsg.text} type={toastMsg.type} /></>;

  return (
    <div className="min-h-screen bg-slate-950 font-sans text-slate-200">
      <Toast message={toastMsg.text} type={toastMsg.type} />
      <ConfirmModal dialog={confirmDialog} onClose={closeConfirm} />
      
      {editRoomModal.isOpen && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 w-full max-w-sm rounded-2xl p-6 relative shadow-2xl animate-in zoom-in-95">
            <h3 className="text-xl font-bold text-white mb-4 flex items-center gap-2"><Edit3 size={20} className="text-rose-500"/> Editar Sala</h3>
            <form onSubmit={handleEditRoomSubmit}>
              <input type="text" value={editRoomModal.name} onChange={(e) => setEditRoomModal({...editRoomModal, name: e.target.value})} className="w-full bg-slate-950 border border-slate-700 rounded-lg px-4 py-3 text-white focus:outline-none focus:border-rose-600 mb-4" />
              <div className="flex gap-3">
                <button type="button" onClick={() => setEditRoomModal({isOpen: false, id: null, name: ''})} className="flex-1 bg-slate-800 hover:bg-slate-700 text-white py-2 rounded-lg transition">Cancelar</button>
                <button type="submit" className="flex-1 bg-rose-600 hover:bg-rose-700 text-white font-bold py-2 rounded-lg transition">Salvar</button>
              </div>
            </form>
          </div>
        </div>
      )}
      
      <nav className="bg-slate-900 border-b border-slate-800 p-4 sticky top-0 z-40 shadow-lg">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row justify-between items-center gap-4">
          <div onClick={goHome} className="text-2xl font-extrabold text-rose-600 cursor-pointer tracking-tighter">WatchTime.</div>
          <div className="flex flex-wrap justify-center gap-4 md:gap-6 text-sm font-medium text-slate-300">
            <button onClick={() => setCurrentView('home')} className={`hover:text-white transition-colors ${currentView==='home'?'text-rose-500':''}`}>Catálogo</button>
            <button onClick={() => setCurrentView('rooms')} className={`hover:text-white transition-colors flex items-center gap-1.5 ${currentView==='rooms'?'text-rose-500':''}`}><Users size={16} /> Salas</button>
            <button onClick={() => setCurrentView('ai')} className={`hover:text-white transition-colors flex items-center gap-1.5 ${currentView==='ai'?'text-rose-500':''}`}><Sparkles size={16} /> IA</button>
            <button onClick={() => setCurrentView('profile')} className={`hover:text-white transition-colors flex items-center gap-1.5 ${currentView==='profile'?'text-rose-500':''}`}><User size={16} /> Perfil</button>
            {isAdmin && <button onClick={() => setCurrentView('admin')} className={`hover:text-white flex items-center gap-1.5 ${currentView==='admin'?'text-yellow-500':'text-yellow-600'}`}><Shield size={16} /> Admin</button>}
          </div>
          <div className="flex items-center gap-4 w-full md:w-auto">
            <form onSubmit={e => e.preventDefault()} className="relative flex-1 md:w-64">
              <input type="text" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} placeholder="Pesquise por título, gênero..." className="w-full bg-slate-950 border border-slate-800 rounded-full py-1.5 px-4 pr-10 text-sm text-white focus:outline-none focus:border-rose-600"/>
              <button type="button" className="absolute right-3 top-1.5 text-slate-500 hover:text-white"><Search size={16} /></button>
            </form>
            <button onClick={() => supabase.auth.signOut()} className="text-sm text-slate-400 hover:text-rose-500 flex items-center gap-2">Sair <LogOut size={16} /></button>
          </div>
        </div>
      </nav>

      <main className="pb-24 max-w-7xl mx-auto p-4 md:p-6">
        {(currentView === 'home' || currentView === 'search') && (
          <div className="animate-in fade-in">
            <div className="flex flex-col md:flex-row md:items-end justify-between mb-6 gap-4">
              <div>
                <h1 className="text-3xl font-bold mb-2 text-white">{currentView === 'home' ? 'Explorar Catálogo' : `Buscando: "${searchQuery}"`}</h1>
                <p className="text-slate-400">{currentView === 'home' ? 'Lançamentos mais recentes e mais conhecidos no Brasil e no mundo.' : 'Resultados inteligentes baseados na sua pesquisa.'}</p>
              </div>
            </div>
            
            {currentView === 'home' && (
              <GenreFilterBar
                items={GENRES.map(g => ({ ...g, matchValue: g.id }))}
                selectedValue={genreFilter}
                onSelect={(g) => { setGenreFilter(g.id); setSearchQuery(''); }}
                inactiveBg="bg-slate-900"
                fadeFrom="from-slate-950"
                className="mb-4"
              />
            )}
            
            {movies.length === 0 && isLoadingMovies ? (
              <div className="text-center py-20 text-slate-400 flex flex-col items-center gap-3">
                 <Search className="animate-spin text-rose-600" size={32} /> Buscando no banco de dados...
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4 md:gap-6">
                {movies.map(movie => <MovieCard key={movie.id} movie={movie} onClick={openModal} userRating={diary.find(d => d.tmdb_id === movie.id.toString())?.rating} />)}
              </div>
            )}
            
            {movies.length > 0 && currentView === 'home' && (
              <div className="flex justify-center mt-10">
                <button onClick={() => loadMovies(page + 1, false)} disabled={isLoadingMovies} className="bg-slate-900 hover:bg-slate-800 disabled:opacity-50 border border-slate-700 text-white font-bold py-3 px-8 rounded-full transition-colors flex items-center gap-2">
                  {isLoadingMovies ? <Search className="animate-spin" size={18} /> : <Plus size={18}/>}
                  {isLoadingMovies ? 'Carregando mais...' : 'Carregar mais filmes'}
                </button>
              </div>
            )}

            {movies.length === 0 && !isLoadingMovies && currentView === 'search' && (
              <div className="text-center py-20 text-slate-400">Nenhum resultado encontrado. Tente outras palavras.</div>
            )}
          </div>
        )}

        {currentView === 'ai' && (
          <div className="animate-in fade-in space-y-10 relative">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <h1 className="text-3xl font-bold flex items-center gap-3 text-white mb-2">
                  <Sparkles className="text-rose-600" /> Recomendações Inteligentes
                </h1>
                <p className="text-slate-400">
                  Sugestões personalizadas com base nos seus filmes favoritos — ou clique no botão circular do <span className="text-rose-400 font-semibold">WatchBot</span> no canto para conversar com a IA local.
                </p>
              </div>
              <button
                type="button"
                onClick={() => { setIsChatOpen(true); setChatTab('chat'); }}
                className="self-start md:self-auto bg-slate-900 hover:bg-rose-600/20 text-rose-400 border border-rose-600/40 px-4 py-2 rounded-full text-xs font-bold flex items-center gap-2 transition-colors"
              >
                <Bot size={16} /> Abrir WatchBot Local
              </button>
            </div>
            
            {aiLoading ? (
              <div className="text-center py-20 bg-slate-900 rounded-xl border border-slate-800 flex flex-col items-center">
                 <Sparkles className="animate-pulse text-rose-600 mb-3" size={48} />
                 <h3 className="text-xl font-bold text-white mb-2">A IA está analisando seu gosto...</h3>
                 <p className="text-slate-400 text-sm">Cruzando suas avaliações de 4 e 5 estrelas com o catálogo.</p>
              </div>
            ) : (aiSections.length === 0 && aiGeneral.length === 0) ? (
              <div className="text-center py-20 bg-slate-900 rounded-xl border border-slate-800 flex flex-col items-center">
                 <Sparkles className="text-slate-600 mb-3" size={48} />
                 <h3 className="text-xl font-bold text-white mb-2">Ainda precisamos conhecer você!</h3>
                 <p className="text-slate-400 text-sm max-w-md">Dê notas 4 ou 5 estrelas para filmes no catálogo, ou use o botão circular do WatchBot no canto inferior direito para pedir sugestões agora.</p>
              </div>
            ) : (
              <div className="space-y-12">
                {aiSections.map(sec => (
                  <section key={sec.id}>
                    <h2 className="text-xl md:text-2xl font-bold mb-1 text-white">{sec.template} <span className="text-rose-500">{sec.title}</span></h2>
                    <p className="text-sm text-slate-500 mb-2">{sec.items.length} filmes parecidos com um dos seus favoritos (nota 5).</p>
                    <MovieCarousel movies={sec.items} onClick={openModal} />
                  </section>
                ))}

                {aiGeneral.length > 0 && (
                  <section>
                    <h2 className="text-xl md:text-2xl font-bold mb-1 text-white flex items-center gap-2"><Sparkles size={20} className="text-rose-500" /> Achamos que você vai adorar</h2>
                    <p className="text-sm text-slate-500 mb-4">Escolhidos a partir de tudo que você avaliou com 4 e 5 estrelas.</p>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4 md:gap-6">
                      {aiGeneral.slice(0, aiGeneralVisible).map(movie => <MovieCard key={movie.id} movie={movie} onClick={openModal} />)}
                    </div>
                    {!(aiExhausted && aiGeneral.length <= aiGeneralVisible) && (
                      <div className="flex justify-center pt-8">
                        <button onClick={loadMoreAI} disabled={aiLoadingMore} className="bg-slate-900 hover:bg-slate-800 disabled:opacity-50 border border-slate-700 text-white font-bold py-3 px-8 rounded-full transition-colors flex items-center gap-2">
                          {aiLoadingMore ? <Search className="animate-spin" size={18} /> : <Plus size={18}/>}
                          {aiLoadingMore ? 'Carregando mais...' : 'Carregar mais filmes'}
                        </button>
                      </div>
                    )}
                  </section>
                )}
              </div>
            )}

            {!isChatOpen && (
              <button
                type="button"
                onClick={() => setIsChatOpen(true)}
                aria-label="Abrir chat com WatchBot IA Local"
                title="Conversar com WatchBot (IA Local)"
                className="fixed bottom-5 right-5 sm:bottom-7 sm:right-7 z-40 w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-rose-600 hover:bg-rose-700 active:scale-95 text-white shadow-2xl shadow-rose-950/80 border-2 border-rose-400/40 flex items-center justify-center transition-all group"
              >
                <Bot size={28} className="group-hover:scale-110 transition-transform" />
                <span className="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-emerald-400 border-2 border-slate-950" />
              </button>
            )}

            {isChatOpen && (
              <div className="fixed inset-2 sm:inset-auto sm:bottom-6 sm:right-6 sm:w-[440px] md:w-[480px] sm:h-[620px] sm:max-h-[85dvh] z-50 bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl flex flex-col overflow-hidden animate-in zoom-in-95">
                <div className="bg-slate-950 border-b border-slate-800 px-4 py-3 flex items-center justify-between gap-2 shrink-0">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-full bg-rose-600/20 border border-rose-500/40 text-rose-500 flex items-center justify-center shrink-0">
                      <Bot size={20} />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-sm font-bold text-white leading-tight truncate">WatchBot IA Local</h3>
                      <p className="text-[11px] text-emerald-400 truncate">Naive Bayes + TF-IDF • Aprende com o uso</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setChatTab(chatTab === 'chat' ? 'training' : 'chat')}
                      className={`text-xs font-bold px-2.5 py-1.5 rounded-lg border transition-colors flex items-center gap-1.5 ${
                        chatTab === 'training'
                          ? 'bg-emerald-600 border-emerald-500 text-white'
                          : 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-300'
                      }`}
                      title="Inspecionar e treinar modelo local"
                    >
                      {chatTab === 'training' ? <><MessageSquare size={13} /> Chat</> : <><Brain size={13} /> Treinamento</>}
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsChatOpen(false)}
                      aria-label="Fechar chat"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
                    >
                      <X size={18} />
                    </button>
                  </div>
                </div>

                {chatTab === 'chat' && (
                  <>
                    <div className="flex-1 p-3.5 sm:p-4 space-y-3.5 overflow-y-auto">
                      {chatMessages.map(msg => (
                        <div key={msg.id} className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}>
                          <div className={`max-w-[92%] rounded-2xl p-3.5 ${msg.role === 'user' ? 'bg-rose-600 text-white rounded-br-sm' : 'bg-slate-950 border border-slate-800 text-slate-200 rounded-bl-sm'}`}>
                            {msg.role === 'bot' && msg.intentBadge && (
                              <span className="inline-block text-[10px] font-semibold text-rose-400 bg-rose-600/10 border border-rose-600/30 px-2 py-0.5 rounded-full mb-1.5">
                                {msg.intentBadge}
                              </span>
                            )}
                            <p className="text-xs sm:text-sm leading-relaxed whitespace-pre-line">
                              <FormattedText text={msg.text} />
                            </p>

                            {msg.canTeachFallback && msg.sourcePrompt && (
                              <button
                                type="button"
                                onClick={() => {
                                  setTrainPhrase(msg.sourcePrompt);
                                  setTrainIntent(msg.suggestedIntent || 'sinopse');
                                  setChatTab('training');
                                }}
                                className="mt-2.5 inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-400 hover:text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 px-2.5 py-1 rounded-lg transition-colors"
                              >
                                <Brain size={12} /> Ensinar essa pergunta ao WatchBot
                              </button>
                            )}

                            {msg.movies && msg.movies.length > 0 && (
                              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 mt-3 pt-2.5 border-t border-slate-800">
                                {msg.movies.map((m, idx) => (
                                  <div
                                    key={`${m.id}-${m.roomName || idx}`}
                                    onClick={() => openModal(m.id, {
                                      prompt: msg.sourcePrompt || lastChatContext.prompt,
                                      intent: msg.suggestedIntent || lastChatContext.intent,
                                      movieTitle: m.title
                                    })}
                                    className="group cursor-pointer bg-slate-900 border border-slate-800 hover:border-rose-600 rounded-xl overflow-hidden transition-all"
                                  >
                                    <div className="relative aspect-[2/3] bg-slate-800">
                                      {m.poster_path ? (
                                        <img src={`${IMG_URL}${m.poster_path}`} alt={m.title} className="w-full h-full object-cover group-hover:scale-105 transition-transform" />
                                      ) : (
                                        <div className="w-full h-full flex items-center justify-center text-slate-500"><Clapperboard size={18} /></div>
                                      )}
                                      {m.vote_average > 0 && (
                                        <div className="absolute top-1 right-1 bg-slate-950/90 text-yellow-400 text-[10px] font-bold px-1.5 py-0.5 rounded flex items-center gap-0.5">
                                          <Star size={9} className="fill-yellow-400" /> {Number(m.vote_average).toFixed(1)}
                                        </div>
                                      )}
                                      {m.aiAffinity && (
                                        <div className="absolute bottom-1 left-1 bg-emerald-600/95 text-white text-[9px] font-bold px-1.5 py-0.5 rounded">
                                          {m.aiAffinity}% match
                                        </div>
                                      )}
                                    </div>
                                    <div className="p-1.5">
                                      <p className="text-[11px] font-bold text-white line-clamp-1 group-hover:text-rose-400">{m.title}</p>
                                      {m.roomName && <p className="text-[10px] text-rose-400 truncate">Sala: {m.roomName}</p>}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      ))}

                      {chatThinking && (
                        <div className="flex items-start">
                          <div className="bg-slate-950 border border-slate-800 text-slate-400 rounded-2xl px-3.5 py-2.5 text-xs flex items-center gap-2">
                            <Sparkles size={14} className="animate-spin text-rose-500" /> Classificando intenção localmente...
                          </div>
                        </div>
                      )}
                      <div ref={chatEndRef} />
                    </div>

                    <ChatSuggestionsBar suggestions={CHAT_SUGGESTIONS} onSelect={handleSendChat} />

                    <form
                      onSubmit={(e) => { e.preventDefault(); handleSendChat(); }}
                      className="p-3 bg-slate-950 border-t border-slate-800 flex gap-2 shrink-0"
                    >
                      <input
                        type="text"
                        value={chatInput}
                        onChange={(e) => setChatInput(e.target.value)}
                        placeholder="Pergunte sobre filmes, notas, sinopse..."
                        className="flex-1 min-w-0 bg-slate-900 border border-slate-700 rounded-xl px-3.5 py-2.5 text-base sm:text-sm text-white focus:outline-none focus:border-rose-600"
                      />
                      <button
                        type="submit"
                        disabled={chatThinking || !chatInput.trim()}
                        aria-label="Enviar mensagem"
                        className="bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white font-bold px-4 py-2.5 rounded-xl transition-colors flex items-center justify-center shrink-0"
                      >
                        <Send size={16} />
                      </button>
                    </form>
                  </>
                )}

                {chatTab === 'training' && (
                  <div className="flex-1 p-4 overflow-y-auto space-y-4">
                    <div className="grid grid-cols-3 gap-2 text-center">
                      <div className="bg-slate-950 border border-slate-800 rounded-xl p-2.5">
                        <span className="text-lg font-black text-emerald-400 block">{modelStats.vocabSize}</span>
                        <span className="text-[10px] text-slate-400 uppercase">Palavras</span>
                      </div>
                      <div className="bg-slate-950 border border-slate-800 rounded-xl p-2.5">
                        <span className="text-lg font-black text-rose-500 block">{modelStats.totalSamples}</span>
                        <span className="text-[10px] text-slate-400 uppercase">Frases</span>
                      </div>
                      <div className="bg-slate-950 border border-slate-800 rounded-xl p-2.5">
                        <span className="text-lg font-black text-sky-400 block">{modelStats.implicitCount || 0}</span>
                        <span className="text-[10px] text-slate-400 uppercase">Uso Real</span>
                      </div>
                    </div>

                    <form onSubmit={handleTrainLive} className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <h4 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-1.5">
                          <Brain size={14} className="text-emerald-400" /> Treinar Nova Frase ao Vivo
                        </h4>
                        {(modelStats.customCount > 0 || modelStats.implicitCount > 0) && (
                          <button type="button" onClick={handleResetTraining} className="text-[11px] text-slate-400 hover:text-rose-400 underline">
                            Resetar ({modelStats.customCount + (modelStats.implicitCount || 0)})
                          </button>
                        )}
                      </div>
                      <input
                        type="text"
                        value={trainPhrase}
                        onChange={(e) => setTrainPhrase(e.target.value)}
                        placeholder="Ex: quero ver algo assustador hoje"
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-base sm:text-xs text-white focus:outline-none focus:border-emerald-500"
                      />
                      <select
                        value={trainIntent}
                        onChange={(e) => setTrainIntent(e.target.value)}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                      >
                        {Object.entries(INTENT_LABELS).map(([key, label]) => (
                          <option key={key} value={key}>{label}</option>
                        ))}
                      </select>
                      <button
                        type="submit"
                        className="w-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold py-2.5 rounded-lg transition-colors"
                      >
                        Treinar Modelo Local Agora
                      </button>
                    </form>

                    <div>
                      <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">
                        Classes Treinadas (Naive Bayes Multinomial)
                      </h4>
                      <div className="space-y-2">
                        {modelStats.intents.map(item => (
                          <div key={item.key} className="bg-slate-950 border border-slate-800 rounded-xl p-3">
                            <div className="flex items-center justify-between gap-2 mb-1">
                              <span className="text-xs font-bold text-rose-400 truncate">{item.label}</span>
                              <span className="text-[10px] bg-slate-900 border border-slate-700 text-slate-300 px-2 py-0.5 rounded-full shrink-0">
                                {item.sampleCount} amostras
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-400 italic line-clamp-2">
                              Ex: "{item.examples.join('" • "')}"
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {currentView === 'rooms' && (
          <div className="animate-in fade-in max-w-7xl mx-auto">
            {!selectedRoom ? (
               <>
                <h1 className="text-3xl font-bold mb-2 flex items-center gap-3 text-white"><Users className="text-rose-600" /> Salas de Filmes</h1>
                <p className="text-slate-400 mb-8">Crie um diário compartilhado com seu parceiro(a) ou amigos para avaliarem filmes juntos e darem Match na próxima sessão.</p>
                <div className="flex flex-col md:flex-row gap-8 mb-8">
                  <div className="flex-1 bg-slate-900 p-8 rounded-2xl border border-slate-800 text-center">
                    <div className="w-16 h-16 bg-rose-600/20 text-rose-600 rounded-full flex items-center justify-center text-2xl mx-auto mb-4 font-bold">+</div>
                    <h2 className="text-xl font-bold mb-2 text-white">Criar Nova Sala</h2>
                    <input type="text" value={newRoomName} onChange={(e) => setNewRoomName(e.target.value)} placeholder="Ex: Filmes do Casal" className="w-full bg-slate-950 border border-slate-800 rounded-lg px-4 py-2 text-white mb-4 text-center focus:border-rose-600 focus:outline-none"/>
                    <button onClick={createRoom} className="w-full bg-slate-800 hover:bg-rose-600 text-slate-300 hover:text-white transition-colors font-bold py-2 px-4 rounded-lg">Criar Sala</button>
                  </div>
                  <div className="flex-1 bg-slate-900 p-8 rounded-2xl border border-slate-800 text-center">
                    <div className="w-16 h-16 bg-slate-800 text-slate-400 rounded-full flex items-center justify-center text-2xl mx-auto mb-4"><Users size={24}/></div>
                    <h2 className="text-xl font-bold mb-2 text-white">Entrar com Código</h2>
                    <input type="text" value={joinRoomCode} onChange={(e) => setJoinRoomCode(e.target.value)} placeholder="Ex: A7X9P2" maxLength={6} className="w-full bg-slate-950 border border-slate-800 rounded-lg px-4 py-2 text-white mb-4 text-center uppercase focus:border-rose-600 focus:outline-none"/>
                    <button onClick={joinRoom} className="w-full bg-slate-800 hover:bg-rose-600 text-slate-300 hover:text-white transition-colors font-bold py-2 px-4 rounded-lg">Entrar na Sala</button>
                  </div>
                </div>
                <h3 className="text-xl font-bold mb-4 text-white border-b border-slate-800 pb-2">Minhas Salas</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {rooms.length === 0 ? <p className="text-slate-500 text-center py-4 bg-slate-900 rounded-lg border border-slate-800 col-span-full">Você ainda não está em nenhuma sala.</p> : rooms.map(room => (
                    
                    <div key={room.id} onClick={() => openRoom(room)} className="group flex flex-col sm:flex-row justify-between sm:items-center bg-slate-900 p-4 rounded-xl border border-slate-800 gap-4 cursor-pointer hover:border-rose-600 transition-all duration-300">
                      <div>
                         <h3 className="font-bold text-lg text-white group-hover:text-rose-500 transition-colors duration-300">{room.name}</h3>
                         <div className="flex flex-wrap items-center gap-3 mt-1 text-xs text-slate-500">
                           <span className="flex items-center gap-1"><Key size={12}/> {room.room_code || 'Antiga'}</span>
                           {room.created_at && (
                             <span className="flex items-center gap-1 border-l border-slate-700 pl-3"><Calendar size={12}/> Criada em {formatCreatedAt(room.created_at)}</span>
                           )}
                           {room.members && room.members.length > 0 && (
                             <span className="flex items-center gap-1 border-l border-slate-700 pl-3">
                               <User size={12}/> {room.members.map(m => m.split(' ')[0]).join(', ')}
                             </span>
                           )}
                         </div>
                      </div>
                      <div className="flex gap-2">
                        {room.user_id === session.user.id ? (
                          <>
                            <button onClick={(e) => { e.stopPropagation(); setEditRoomModal({isOpen: true, id: room.id, name: room.name})}} className="bg-slate-800 hover:bg-slate-700 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors">Editar</button>
                            <button onClick={(e) => deleteRoom(e, room.id)} className="bg-rose-900/30 hover:bg-rose-600 border border-rose-900/50 text-rose-500 hover:text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors">Excluir</button>
                          </>
                        ) : (
                          <button onClick={(e) => leaveRoom(e, room.id)} className="bg-slate-800 hover:bg-rose-600 text-slate-300 hover:text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors">Sair da Sala</button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
               </>
            ) : (
              <div className="bg-slate-900 p-5 sm:p-8 rounded-2xl border border-slate-800 relative shadow-2xl">
                <button onClick={() => setSelectedRoom(null)} className="sm:absolute sm:top-6 sm:right-6 mb-4 sm:mb-0 text-slate-400 hover:text-white bg-slate-800 px-3 py-1.5 rounded-full text-xs sm:text-sm inline-flex items-center gap-1"><X size={14}/> Fechar Sala</button>
                <h2 className="text-2xl sm:text-3xl font-bold mb-2 text-rose-500 flex items-center gap-2"><Users size={24}/> {selectedRoom.name}</h2>
                {selectedRoom.created_at && (
                  <p className="text-slate-400 text-xs sm:text-sm flex items-center gap-2 mb-4"><Calendar size={14}/> Sala criada em {formatCreatedAt(selectedRoom.created_at)}</p>
                )}
                <div className="flex flex-col md:flex-row md:items-center gap-4 text-sm mb-6">
                  <p className="text-slate-400 flex items-center gap-2"><Key size={14}/> Código: <span className="text-white font-mono bg-slate-950 border border-slate-800 px-2 py-1 rounded tracking-widest">{selectedRoom.room_code || 'SEM CÓDIGO'}</span></p>
                  
                  {roomMembersData.length > 0 && (
                    <div className="flex items-center gap-2 flex-wrap md:ml-4 pl-0 md:pl-4 md:border-l border-slate-700">
                      <span className="text-slate-500 text-xs uppercase tracking-wider font-bold">Membros Ativos:</span>
                      {roomMembersData.map(member => (
                        <button key={member.user_id} onClick={() => openPublicProfile(member.user_id, member.user_name || 'Usuário')} className="bg-slate-800 hover:bg-rose-600 text-white text-xs px-3 py-1.5 rounded-full transition-colors flex items-center gap-1" title={`Ver perfil de ${member.user_name || 'Usuário'}`}>
                           <User size={12}/> {(member.user_name || 'Usuário').split(' ')[0]}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {(roomAnalytics.topGenres.length > 0 || roomAnalytics.affinityPct !== null) && (
                  <div className="mb-8 bg-slate-950 p-4 sm:p-6 rounded-xl border border-slate-800 grid grid-cols-1 md:grid-cols-3 gap-5 md:gap-6 items-stretch">
                    <div className="md:col-span-2 flex flex-col justify-center">
                      <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-3.5 flex items-center gap-2">
                        <BarChart3 size={14} className="text-rose-500" /> Gêneros mais assistidos na sala
                      </h4>
                      <div className="space-y-3">
                        {roomAnalytics.topGenres.map(g => (
                          <div key={g.name} title={g.tooltip || undefined}>
                            <div className="flex justify-between items-baseline gap-2 text-xs mb-1">
                              <span className={`font-semibold truncate ${g.isOther ? 'text-slate-300' : 'text-slate-200'}`}>
                                {g.name}
                                {g.isOther && g.extraCount > 0 && (
                                  <span className="text-[11px] font-normal text-slate-500 ml-1.5">
                                    ({g.extraCount} {g.extraCount === 1 ? 'gênero' : 'gêneros'})
                                  </span>
                                )}
                              </span>
                              <span className="text-slate-400 shrink-0 tabular-nums">
                                {g.count} {g.count === 1 ? 'filme' : 'filmes'} ({g.pct}%)
                              </span>
                            </div>
                            <div className="w-full h-2 bg-slate-900 rounded-full overflow-hidden border border-slate-800">
                              <div
                                className={`h-full rounded-full transition-all duration-500 ${
                                  g.isOther
                                    ? 'bg-gradient-to-r from-slate-600 to-slate-400'
                                    : 'bg-gradient-to-r from-rose-600 to-rose-400'
                                }`}
                                style={{ width: `${Math.min(Math.max(g.pct, 0), 100)}%` }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                    <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 sm:p-6 text-center flex flex-col items-center justify-center h-full">
                      <span className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">Sintonia de Notas</span>
                      {roomAnalytics.affinityPct !== null ? (
                        <>
                          <div className="text-4xl sm:text-5xl font-black text-emerald-400 leading-none tracking-tight tabular-nums my-1">
                            {roomAnalytics.affinityPct}%
                          </div>
                          <div className="w-full max-w-[180px] h-2 bg-slate-950 rounded-full overflow-hidden border border-slate-800 my-3">
                            <div
                              className="h-full bg-gradient-to-r from-emerald-600 to-emerald-400 rounded-full transition-all duration-500"
                              style={{ width: `${Math.min(Math.max(roomAnalytics.affinityPct, 0), 100)}%` }}
                            />
                          </div>
                          <p className="text-xs text-slate-400 leading-relaxed max-w-[200px]">
                            Baseado em {roomAnalytics.sharedCount} {roomAnalytics.sharedCount === 1 ? 'filme avaliado' : 'filmes avaliados'} juntos
                          </p>
                        </>
                      ) : (
                        <p className="text-xs text-slate-500 mt-2 leading-relaxed max-w-[200px]">
                          Avaliem o mesmo filme para calcular a sintonia da sala!
                        </p>
                      )}
                    </div>
                  </div>
                )}

                <div className="mb-8 bg-slate-950 p-4 sm:p-5 rounded-xl border border-slate-800 border-l-4 border-l-emerald-500">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                    <div>
                      <h3 className="text-base font-bold text-white flex items-center gap-2">
                        <Heart size={18} className="text-rose-500 fill-rose-500" /> Match da Sala & Próxima Sessão
                      </h3>
                      <p className="text-xs text-slate-400 mt-0.5">
                        Cruza automaticamente a lista "Para ver depois" dos membros e permite indicar ou aprovar filmes para assistir juntos.
                      </p>
                    </div>
                    {sessionCandidates.length >= 2 && (
                      <button
                        type="button"
                        onClick={() => {
                          const pool = sessionCandidates.filter(c => c.voters.length >= 2);
                          const list = pool.length > 0 ? pool : sessionCandidates;
                          const pick = list[Math.floor(Math.random() * list.length)];
                          setDrawnMatchMovie(pick);
                          showToast(`Sorteado para a sessão: ${pick.title}!`);
                        }}
                        className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-3.5 py-2 rounded-lg transition-colors flex items-center gap-1.5 self-start sm:self-auto"
                      >
                        <Shuffle size={14} /> Sortear Match
                      </button>
                    )}
                  </div>

                  {drawnMatchMovie && (
                    <div className="mb-4 p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        {drawnMatchMovie.poster_path && <img src={`${IMG_URL}${drawnMatchMovie.poster_path}`} className="w-10 h-14 object-cover rounded shrink-0" />}
                        <div>
                          <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-400 block">Escolhido no Sorteio</span>
                          <p className="font-bold text-white text-sm">{drawnMatchMovie.title}</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => openModal(drawnMatchMovie.tmdb_id)}
                        className="bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold px-3 py-2 rounded-lg self-start sm:self-auto"
                      >
                        Já assistimos / Avaliar
                      </button>
                    </div>
                  )}

                  {watchlistMatches.length > 0 && (
                    <div className="mb-5">
                      <span className="text-xs font-bold text-emerald-400 uppercase tracking-wider block mb-2.5">
                        🔥 Deu Match nas Listas ({watchlistMatches.length})
                      </span>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                        {watchlistMatches.map(m => (
                          <div key={m.tmdb_id} className="bg-slate-900 border border-emerald-500/30 rounded-xl p-3 flex items-center gap-3">
                            {m.poster_path && (
                              <img
                                src={`${IMG_URL}${m.poster_path}`}
                                onClick={() => openModal(m.tmdb_id)}
                                className="w-12 h-16 object-cover rounded cursor-pointer shrink-0"
                              />
                            )}
                            <div className="flex-1 min-w-0">
                              <h4 onClick={() => openModal(m.tmdb_id)} className="font-bold text-sm text-white truncate cursor-pointer hover:text-rose-400">{m.title}</h4>
                              <p className="text-[11px] text-emerald-400 font-semibold mt-0.5">
                                {m.count}/{totalRoomMembers} membros ({m.names.join(' & ')})
                              </p>
                              <button
                                type="button"
                                onClick={() => openModal(m.tmdb_id)}
                                className="mt-2 bg-slate-800 hover:bg-rose-600 text-slate-200 hover:text-white text-[11px] font-bold px-2.5 py-1 rounded transition-colors"
                              >
                                Avaliar juntos
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="relative mb-4">
                    <input
                      type="text"
                      value={sessionNominateSearch}
                      onChange={(e) => setSessionNominateSearch(e.target.value)}
                      placeholder="Indicar um filme para a próxima sessão da sala..."
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-4 py-2.5 text-base sm:text-sm text-white focus:outline-none focus:border-emerald-500"
                    />
                    {sessionNominateSuggestions.length > 0 && (
                      <div className="absolute top-full left-0 right-0 mt-1.5 bg-slate-800 border border-slate-700 rounded-xl shadow-2xl z-40 max-h-72 overflow-y-auto">
                        {sessionNominateSuggestions.map(m => (
                          <div
                            key={m.id}
                            onClick={() => toggleSessionVote(m)}
                            className="flex items-center justify-between gap-3 p-3 hover:bg-slate-700 cursor-pointer border-b border-slate-700/50 last:border-0"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              {m.poster_path && <img src={`${IMG_URL}${m.poster_path}`} className="w-9 h-12 object-cover rounded shrink-0" />}
                              <div className="min-w-0">
                                <p className="text-sm font-bold text-white truncate">{m.title}</p>
                                <p className="text-xs text-slate-400">{m.release_date?.split('-')[0] || 'N/A'}</p>
                              </div>
                            </div>
                            <span className="text-xs font-bold text-emerald-400 bg-emerald-500/10 border border-emerald-500/30 px-2.5 py-1 rounded-lg shrink-0">
                              + Indicar
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {sessionCandidates.length === 0 ? (
                    <p className="text-xs text-slate-500 text-center py-3 bg-slate-900/60 rounded-lg border border-slate-800/80">
                      Nenhum filme indicado para a próxima sessão ainda. Pesquise acima para sugerir o primeiro!
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {sessionCandidates.map(cand => {
                        const iVoted = cand.voters.some(v => v.user_id === session.user.id);
                        const isMatch = cand.voters.length >= 2;
                        return (
                          <div key={cand.tmdb_id} className={`bg-slate-900 border rounded-xl p-3 flex items-center gap-3 relative ${isMatch ? 'border-emerald-500/50' : 'border-slate-800'}`}>
                            {cand.poster_path && (
                              <img
                                src={`${IMG_URL}${cand.poster_path}`}
                                onClick={() => openModal(cand.tmdb_id)}
                                className="w-12 h-16 object-cover rounded cursor-pointer shrink-0"
                              />
                            )}
                            <div className="flex-1 min-w-0 pr-5">
                              <div className="flex items-center gap-1.5">
                                <h4 onClick={() => openModal(cand.tmdb_id)} className="font-bold text-sm text-white truncate cursor-pointer hover:text-rose-400">{cand.title}</h4>
                              </div>
                              <p className="text-[11px] text-slate-400 mt-0.5 truncate">
                                {isMatch ? `🔥 Match (${cand.voters.length}/${totalRoomMembers}): ` : 'Indicado por: '}
                                <span className={isMatch ? 'text-emerald-400 font-semibold' : 'text-slate-300'}>
                                  {cand.voters.map(v => v.name).join(', ')}
                                </span>
                              </p>
                              <div className="flex flex-wrap items-center gap-2 mt-2">
                                <button
                                  type="button"
                                  onClick={() => toggleSessionVote(cand)}
                                  className={`text-[11px] font-bold px-2.5 py-1 rounded flex items-center gap-1 transition-colors ${iVoted ? 'bg-emerald-600 text-white' : 'bg-slate-800 hover:bg-emerald-600 text-slate-200 hover:text-white'}`}
                                >
                                  <ThumbsUp size={11} /> {iVoted ? 'Topado!' : 'Topo assistir!'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openModal(cand.tmdb_id)}
                                  className="text-[11px] font-bold px-2 py-1 rounded bg-slate-800 hover:bg-rose-600 text-slate-300 hover:text-white transition-colors"
                                >
                                  Avaliar
                                </button>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => removeSessionCandidate(cand.tmdb_id)}
                              title="Remover indicação"
                              className="absolute top-2.5 right-2.5 text-slate-500 hover:text-rose-500 p-1"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
                
                <div className="relative mb-6 bg-slate-950 p-4 rounded-xl border border-slate-800 border-l-4 border-l-rose-600">
                  <span className="text-xs font-bold text-rose-500 mb-2 block uppercase tracking-wider">Avaliar Filme Já Assistido</span>
                  <input type="text" value={roomMovieSearch} onChange={(e) => setRoomMovieSearch(e.target.value)} placeholder="Pesquise o filme que vocês já assistiram para dar nota..." className="w-full bg-slate-900 border border-slate-700 rounded-lg px-4 py-3 text-base sm:text-sm text-white focus:outline-none focus:border-rose-600" />
                  
                  {roomMovieSuggestions.length > 0 && (
                     <div className="absolute top-full left-0 right-0 mt-2 bg-slate-800 border border-slate-700 rounded-xl shadow-2xl z-50 max-h-96 overflow-y-auto">
                        {roomMovieSuggestions.map(movie => (
                           <div key={movie.id} onClick={() => openModal(movie.id)} className="flex items-start gap-4 p-4 hover:bg-slate-700 cursor-pointer transition-colors border-b border-slate-700/50 last:border-0">
                              {movie.poster_path ? <img src={`${IMG_URL}${movie.poster_path}`} className="w-12 h-16 object-cover rounded shadow" /> : <div className="w-12 h-16 bg-slate-900 rounded flex items-center justify-center"><Clapperboard size={16}/></div>}
                              <div className="flex-1">
                                 <h4 className="font-bold text-white text-[15px] leading-tight mb-1">{movie.title} <span className="text-xs text-slate-400 font-normal">({movie.release_date?.split('-')[0]})</span></h4>
                                 {movie.credits && (
                                   <div className="text-xs text-slate-400 leading-tight space-y-0.5">
                                      <p><span className="font-semibold text-slate-300">Dir:</span> {movie.credits.crew.find(c => c.job === 'Director')?.name || 'N/A'}</p>
                                      <p className="line-clamp-1"><span className="font-semibold text-slate-300">Com:</span> {movie.credits.cast.slice(0, 3).map(a => a.name).join(', ')}</p>
                                      <p className="text-rose-400/80 mt-1">
                                        {movie.genres?.map(g => mapGenreName(g.name)).filter(Boolean).join(' • ')} 
                                        {movie.origin_country?.[0] ? ` • ${countryName(movie.origin_country[0])}` : ''}
                                      </p>
                                   </div>
                                 )}
                              </div>
                           </div>
                        ))}
                     </div>
                  )}
                </div>

                <div className="flex flex-col sm:flex-row sm:justify-between sm:items-end mb-4 border-b border-slate-800 pb-3 gap-3">
                   <h3 className="text-lg font-bold text-white flex items-center gap-2">
                     <Clapperboard className="text-slate-500" size={18}/> Avaliados na Sala
                     <span className="text-sm font-normal text-slate-500 bg-slate-950 px-2 py-0.5 rounded border border-slate-800 ml-2">Total: {finalRoomMovies.length < 10 && finalRoomMovies.length > 0 ? `0${finalRoomMovies.length}` : finalRoomMovies.length}</span>
                   </h3>
                   
                   <div className="relative w-full sm:w-80">
                     <Filter size={14} className="absolute left-3 top-2.5 text-slate-500" />
                     <input type="text" value={roomFilterQuery} onChange={(e) => setRoomFilterQuery(e.target.value)} placeholder="Filtrar ator, gênero, plataforma, data..." className="w-full bg-slate-950 border border-slate-800 rounded-full py-1.5 pl-9 pr-4 text-sm text-white focus:outline-none focus:border-rose-600"/>
                     {roomFilterQuery.trim() && profileMetaLoading && <p className="absolute -bottom-5 left-3 text-[11px] text-slate-500">Buscando detalhes dos filmes...</p>}
                   </div>
                </div>

                <GenreFilterBar
                  items={[
                    { id: '', name: 'Todos os Gêneros', matchValue: '' },
                    ...GENRES.filter(g => g.id !== '').map(g => ({ ...g, matchValue: g.name }))
                  ]}
                  selectedValue={roomGenreFilter}
                  onSelect={(g) => setRoomGenreFilter(g.matchValue)}
                  inactiveBg="bg-slate-950"
                  fadeFrom="from-slate-900"
                  className="mb-2"
                />
                
                <div className="flex gap-2 overflow-x-auto pb-6 mb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  <button 
                    onClick={() => setRoomRatingFilter(0)} 
                    className={`shrink-0 whitespace-nowrap px-4 py-2 rounded-full text-sm font-medium transition-all ${roomRatingFilter === 0 ? 'bg-yellow-500 text-slate-950 shadow-lg shadow-yellow-500/20 font-bold' : 'bg-slate-950 text-slate-300 hover:bg-slate-800 border border-slate-800'}`}
                  >
                    Todas as Notas
                  </button>
                  {[5, 4, 3, 2, 1].map(star => (
                    <button 
                      key={star} 
                      onClick={() => setRoomRatingFilter(star)} 
                      className={`shrink-0 whitespace-nowrap flex items-center gap-1 px-4 py-2 rounded-full text-sm font-medium transition-all ${roomRatingFilter === star ? 'bg-yellow-500 text-slate-950 shadow-lg shadow-yellow-500/20 font-bold' : 'bg-slate-950 text-slate-300 hover:bg-slate-800 border border-slate-800'}`}
                    >
                      {star} <Star size={14} className={roomRatingFilter === star ? 'fill-slate-950' : 'fill-slate-400'} />
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 md:gap-6">
                  {finalRoomMovies.length === 0 ? (
                     <div className="col-span-full text-center py-10 bg-slate-950 rounded-xl border border-slate-800 border-dashed">
                        <Clapperboard size={32} className="text-slate-600 mx-auto mb-3" />
                        <p className="text-slate-400">Nenhum filme corresponde aos seus filtros nesta sala.</p>
                     </div>
                  ) : finalRoomMovies.map(group => {
                    const userReview = group.reviews.find(r => r.user_id === session.user.id);
                    return (
                      <div key={group.tmdb_id} onClick={() => openModal(group.tmdb_id)} className="flex flex-col sm:flex-row bg-slate-900 rounded-xl overflow-hidden cursor-pointer hover:bg-slate-800 hover:border-slate-600 transition-all border border-slate-800 shadow relative group">
                        
                        <div className="w-full sm:w-40 md:w-48 shrink-0 relative aspect-[2/3]">
                           {group.poster_path && <img src={`${IMG_URL}${group.poster_path}`} className="w-full h-full object-cover border-b sm:border-b-0 sm:border-r border-slate-800" />}
                        </div>

                        <div className="p-4 md:p-5 flex-1 flex flex-col justify-center relative">
                           <div className="flex justify-between items-start mb-2">
                             <div className="pr-8">
                               <h4 className="font-bold text-lg text-white mb-1">
                                 {group.title} 
                                 {group.year && <span className="text-sm text-slate-400 font-normal ml-1">({group.year})</span>}
                               </h4>
                               <p className="text-xs text-slate-400 mb-3">Dirigido por {group.director || 'N/A'} • Com {group.actors || 'N/A'}</p>
                               <MetaChips genre={group.genre} country={group.country} />
                             </div>
                             
                             <button 
                               onClick={(e) => deleteEntireMovieFromRoom(e, group.tmdb_id)} 
                               className="absolute top-3 right-3 text-slate-500 hover:text-rose-500 bg-slate-950/80 p-2 rounded-lg opacity-0 group-hover:opacity-100 transition-all z-20" 
                               title="Remover filme da sala"
                             >
                               <Trash2 size={16}/>
                             </button>
                           </div>
                           
                           <div className="border-t border-slate-800 pt-4 mt-2">
                             <h5 className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-3">Avaliações da Sala</h5>
                             <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                 {group.reviews.map(review => (
                                   <div key={review.id} className="bg-slate-950 border border-slate-800 p-3 rounded-lg relative">
                                       <span className="font-bold text-rose-500 text-sm block mb-1">{(review.user_name || 'Usuário').split(' ')[0]}</span>
                                       <div className="flex flex-wrap items-center gap-3 mb-2">
                                         <div className="bg-rose-600/20 text-rose-500 text-xs font-bold px-2 py-0.5 rounded flex items-center gap-1"><Star size={10} className="fill-rose-500"/> {review.rating || 'S/N'}</div>
                                         {review.date_watched && <span className="text-xs text-slate-400 flex items-center gap-1"><Calendar size={12} /> {review.date_watched.split('-').reverse().join('/')}</span>}
                                       </div>
                                       {review.platform && <span className="text-xs text-slate-400 flex items-center gap-1 mb-2"><Tv size={12} /> {review.platform}</span>}
                                       {review.review && <p className="text-sm text-slate-300 italic border-l-2 border-slate-600 pl-2">"{review.review}"</p>}
                                       
                                       {review.user_id === session.user.id && (
                                         <div className="absolute top-3 right-3 flex items-center gap-1">
                                           <button onClick={(e) => { e.stopPropagation(); openModal(group.tmdb_id); }} className="text-slate-500 hover:text-blue-500 transition-colors p-1" title="Editar minha avaliação"><Edit3 size={14}/></button>
                                           <button onClick={(e) => deleteRoomMovie(e, review.id)} className="text-slate-500 hover:text-rose-500 transition-colors p-1" title="Apagar minha avaliação"><Trash2 size={14}/></button>
                                         </div>
                                       )}
                                   </div>
                                 ))}
                             </div>
                             {!userReview && (
                                <button onClick={(e) => { e.stopPropagation(); openModal(group.tmdb_id); }} className="mt-3 w-full sm:w-auto bg-slate-800 hover:bg-rose-600 border border-slate-700 text-slate-300 hover:text-white text-xs font-bold px-3 py-2 rounded-lg transition-colors flex items-center justify-center gap-1">+ Dar a minha nota</button>
                             )}
                           </div>

                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {currentView === 'public_profile' && (
          <div className="animate-in fade-in max-w-7xl mx-auto">
            <button onClick={() => setCurrentView('rooms')} className="text-rose-500 hover:text-rose-400 font-bold flex items-center gap-2 mb-6"><ArrowLeft size={16}/> Voltar para a Sala</button>
            <div className="bg-slate-900 p-6 rounded-2xl border border-slate-800 mb-8 flex flex-col md:flex-row items-center gap-6 shadow-lg">
              <div className="w-20 h-20 bg-rose-600 rounded-full flex items-center justify-center text-3xl font-extrabold text-white">{publicProfile.name.charAt(0).toUpperCase()}</div>
              <div className="text-center md:text-left flex-1">
                <h1 className="text-3xl font-bold mb-1 text-white">Perfil de {publicProfile.name}</h1>
                <p className="text-slate-400 mb-6">Visualização de Amigo</p>
                <div className="flex justify-center md:justify-start gap-8">
                  <div><span className="text-2xl font-black text-white">{publicProfile.loading ? '-' : publicProfile.diary.length}</span> <span className="text-xs text-slate-400 uppercase">Assistidos</span></div>
                  <div><span className="text-2xl font-black text-white">{publicProfile.loading ? '-' : publicProfile.watchlist.length}</span> <span className="text-xs text-slate-400 uppercase">Na Lista</span></div>
                </div>
              </div>
            </div>
            
            {publicProfile.loading ? (
               <div className="text-center py-10 text-slate-400">Carregando dados de {publicProfile.name}...</div>
            ) : (
              <div className="w-full">
                <div className="flex gap-6 mb-6 border-b border-slate-800 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  <button 
                    onClick={() => setPublicProfileTab('diary')} 
                    className={`whitespace-nowrap pb-4 font-bold text-lg transition-colors relative flex items-center gap-2 ${publicProfileTab === 'diary' ? 'text-rose-500' : 'text-slate-400 hover:text-slate-200'}`}
                  >
                    <Clapperboard size={20}/> Filmes Assistidos <span className="bg-slate-800 text-xs px-2 py-0.5 rounded-full text-slate-300 ml-1">{publicProfile.diary.length}</span>
                    {publicProfileTab === 'diary' && <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-rose-500 shadow-[0_-2px_10px_rgba(225,29,72,0.5)]"></div>}
                  </button>
                  <button 
                    onClick={() => setPublicProfileTab('watchlist')} 
                    className={`whitespace-nowrap pb-4 font-bold text-lg transition-colors relative flex items-center gap-2 ${publicProfileTab === 'watchlist' ? 'text-rose-500' : 'text-slate-400 hover:text-slate-200'}`}
                  >
                    <Bookmark size={20}/> Para ver depois <span className="bg-slate-800 text-xs px-2 py-0.5 rounded-full text-slate-300 ml-1">{publicProfile.watchlist.length}</span>
                    {publicProfileTab === 'watchlist' && <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-rose-500 shadow-[0_-2px_10px_rgba(225,29,72,0.5)]"></div>}
                  </button>
                </div>

                <div className="w-full min-h-[400px]">
                  {publicProfileTab === 'diary' && (
                    <div className="animate-in fade-in slide-in-from-bottom-2 duration-300">
                      {publicProfile.diary.length === 0 ? <p className="text-sm text-slate-500 bg-slate-900 p-8 rounded-lg text-center">Nenhum filme avaliado ainda.</p> : (
                        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 md:gap-6">
                          {publicProfile.diary.map(entry => (
                            <div key={entry.id || entry.tmdb_id} onClick={() => openModal(entry.tmdb_id)} className="flex flex-col sm:flex-row bg-slate-900 rounded-xl overflow-hidden cursor-pointer hover:bg-slate-800 hover:border-slate-600 transition-all border border-slate-800 shadow relative group">
                              <div className="w-full sm:w-40 md:w-48 shrink-0 relative aspect-[2/3]">
                                 {entry.poster_path && <img src={`${IMG_URL}${entry.poster_path}`} className="w-full h-full object-cover border-b sm:border-b-0 sm:border-r border-slate-800" />}
                                 <div className="absolute top-2 left-2 bg-rose-600 text-white text-xs font-bold px-2 py-1 rounded shadow flex items-center gap-1 z-10">
                                    <Star size={12} className="fill-white" /> {entry.rating}
                                 </div>
                              </div>
                              <div className="p-4 md:p-5 flex-1 flex flex-col justify-center relative">
                                 <h4 className="font-bold text-lg text-white mb-1 pr-8">{entry.title} <span className="text-sm text-slate-400 font-normal">({entry.year})</span></h4>
                                 <p className="text-xs text-slate-400 mb-3">Dirigido por {entry.director} • Com {entry.actors}</p>
                                 <MetaChips genre={entry.genre} country={entry.country} />
                                 <div className="flex flex-wrap items-center gap-3 mt-1 mb-2">
                                   <span className="text-xs text-slate-400 flex items-center gap-1"><Calendar size={12} /> {entry.date_watched?.split('-').reverse().join('/')}</span>
                                   {entry.platform && <span className="text-xs text-slate-400 flex items-center gap-1 border-l border-slate-700 pl-3"><Tv size={12} /> {entry.platform}</span>}
                                 </div>
                                 {entry.review && <p className="text-sm text-slate-300 italic border-l-2 border-slate-600 pl-3 mt-1 line-clamp-2">"{entry.review}"</p>}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {publicProfileTab === 'watchlist' && (
                    <div className="animate-in fade-in slide-in-from-bottom-2 duration-300">
                      {publicProfile.watchlist.length === 0 ? <p className="text-sm text-slate-500 bg-slate-900 p-4 rounded-lg">A lista está vazia.</p> : (
                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4 md:gap-6">
                          {publicProfile.watchlist.map(m => <MovieCard key={m.tmdb_id} movie={{...m, id: m.tmdb_id}} onClick={openModal} />)}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {currentView === 'profile' && (
          <div className="animate-in fade-in max-w-7xl mx-auto">
             <div className="bg-slate-900 p-6 rounded-2xl border border-slate-800 mb-8 flex flex-col md:flex-row items-center gap-6 shadow-lg">
               <div className="relative group cursor-pointer" onClick={() => document.getElementById('avatar-upload').click()} title="Mudar foto de perfil">
                 {avatarUrl ? (
                   <img src={avatarUrl} alt="Perfil" className="w-20 h-20 rounded-full object-cover border-2 border-rose-600 group-hover:opacity-75 transition-opacity" />
                 ) : (
                   <div className="w-20 h-20 bg-rose-600 rounded-full flex items-center justify-center text-3xl font-extrabold text-white group-hover:opacity-75 transition-opacity">
                     {session.user.user_metadata?.full_name?.charAt(0) || session.user.email.charAt(0).toUpperCase()}
                   </div>
                 )}
                 <div className="absolute inset-0 bg-black/60 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                   <Edit3 size={18} className="text-white"/>
                 </div>
                 <input type="file" id="avatar-upload" className="hidden" accept="image/*" onChange={handleAvatarChange} />
                 {avatarUrl && (
                   <button type="button" onClick={handleAvatarRemove} title="Remover foto de perfil" aria-label="Remover foto de perfil" className="absolute -bottom-1 -right-1 z-10 w-8 h-8 rounded-full bg-slate-950 border border-slate-700 text-slate-300 hover:bg-rose-600 hover:border-rose-600 hover:text-white flex items-center justify-center shadow-lg transition-colors"><Trash2 size={14} /></button>
                 )}
               </div>

               <div className="text-center md:text-left flex-1">
                 {isEditingName ? (
                   <div className="flex items-center gap-2 mb-1 justify-center md:justify-start">
                     <input 
                       type="text" 
                       value={newUserName} 
                       onChange={(e) => setNewUserName(e.target.value)}
                       autoFocus
                       className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-white focus:outline-none focus:border-rose-600 text-lg w-full max-w-[250px]"
                     />
                     <button onClick={atualizarNomeUsuario} disabled={isUpdatingName} className="bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 rounded-lg text-sm font-bold transition flex items-center gap-1">
                       {isUpdatingName ? '...' : <><Check size={14} /> Salvar</>}
                     </button>
                     <button onClick={() => setIsEditingName(false)} disabled={isUpdatingName} className="bg-slate-800 hover:bg-slate-700 text-white px-3 py-1.5 rounded-lg text-sm font-bold transition">
                       <X size={16}/>
                     </button>
                   </div>
                 ) : (
                   <h1 className="text-3xl font-bold mb-1 text-white flex items-center justify-center md:justify-start gap-3">
                     {session.user.user_metadata?.full_name || 'Usuário'}
                     <button onClick={() => { setIsEditingName(true); setNewUserName(session.user.user_metadata?.full_name || ''); }} className="text-slate-500 hover:text-rose-500 transition-colors" title="Editar nome">
                       <Edit3 size={18}/>
                     </button>
                   </h1>
                 )}
                 <p className="text-slate-400 mb-6">{session.user.email}</p>
                 <div className="flex justify-center md:justify-start gap-8">
                   <div><span className="text-2xl font-black text-white">{diary.length}</span> <span className="text-xs text-slate-400 uppercase">Assistidos</span></div>
                   <div><span className="text-2xl font-black text-white">{watchlist.length}</span> <span className="text-xs text-slate-400 uppercase">Na Lista</span></div>
                 </div>
               </div>
             </div>
             
             <div className="mb-8">
               <div className="relative">
                 <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500" />
                 <input
                   type="text" value={profileQuery} onChange={(e) => setProfileQuery(e.target.value)}
                   placeholder="Pesquise por título, gênero, ator, plataforma, ano, diretor, nacionalidade..."
                   className="w-full bg-slate-900 border border-slate-800 rounded-full py-3 pl-11 pr-11 text-sm text-white focus:outline-none focus:border-rose-600"
                 />
                 {profileQuery && (
                   <button type="button" onClick={() => setProfileQuery('')} aria-label="Limpar pesquisa" className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-500 hover:text-white"><X size={16} /></button>
                 )}
               </div>
               {profileQuery.trim() && (
                 <p className="text-xs text-slate-500 mt-2 ml-4">
                   {profileMetaLoading ? 'Buscando detalhes dos filmes...' : `${filteredDiary.length} no diário • ${filteredWatchlist.length} em "Para ver depois"`}
                 </p>
               )}
             </div>

             <div className="flex gap-6 mb-6 border-b border-slate-800 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
               <button 
                 onClick={() => setProfileTab('diary')} 
                 className={`whitespace-nowrap pb-4 font-bold text-lg transition-colors relative flex items-center gap-2 ${profileTab === 'diary' ? 'text-rose-500' : 'text-slate-400 hover:text-slate-200'}`}
               >
                 <Clapperboard size={20}/> Diário Histórico <span className="bg-slate-800 text-xs px-2 py-0.5 rounded-full text-slate-300 ml-1">{diary.length}</span>
                 {profileTab === 'diary' && <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-rose-500 shadow-[0_-2px_10px_rgba(225,29,72,0.5)]"></div>}
               </button>
               <button 
                 onClick={() => setProfileTab('watchlist')} 
                 className={`whitespace-nowrap pb-4 font-bold text-lg transition-colors relative flex items-center gap-2 ${profileTab === 'watchlist' ? 'text-rose-500' : 'text-slate-400 hover:text-slate-200'}`}
               >
                 <Bookmark size={20}/> Para ver depois <span className="bg-slate-800 text-xs px-2 py-0.5 rounded-full text-slate-300 ml-1">{watchlist.length}</span>
                 {profileTab === 'watchlist' && <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-rose-500 shadow-[0_-2px_10px_rgba(225,29,72,0.5)]"></div>}
               </button>
             </div>

             <div className="w-full min-h-[400px]">
               {profileTab === 'diary' && (
                 <div className="animate-in fade-in slide-in-from-bottom-2 duration-300">
                   
                   <GenreFilterBar
                     items={[
                       { id: '', name: 'Todos os Gêneros', matchValue: '' },
                       ...GENRES.filter(g => g.id !== '').map(g => ({ ...g, matchValue: g.name }))
                     ]}
                     selectedValue={profileGenreFilter}
                     onSelect={(g) => setProfileGenreFilter(g.matchValue)}
                     inactiveBg="bg-slate-900"
                     fadeFrom="from-slate-950"
                     className="mb-2"
                   />
                   
                   <div className="flex gap-2 overflow-x-auto pb-6 mb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                     <button 
                       onClick={() => setProfileRatingFilter(0)} 
                       className={`shrink-0 whitespace-nowrap px-4 py-2 rounded-full text-sm font-medium transition-all ${profileRatingFilter === 0 ? 'bg-yellow-500 text-slate-950 shadow-lg shadow-yellow-500/20 font-bold' : 'bg-slate-900 text-slate-300 hover:bg-slate-800 border border-slate-800'}`}
                     >
                       Todas as Notas
                     </button>
                     {[5, 4, 3, 2, 1].map(star => (
                       <button 
                         key={star} 
                         onClick={() => setProfileRatingFilter(star)} 
                         className={`shrink-0 whitespace-nowrap flex items-center gap-1 px-4 py-2 rounded-full text-sm font-medium transition-all ${profileRatingFilter === star ? 'bg-yellow-500 text-slate-950 shadow-lg shadow-yellow-500/20 font-bold' : 'bg-slate-900 text-slate-300 hover:bg-slate-800 border border-slate-800'}`}
                       >
                         {star} <Star size={14} className={profileRatingFilter === star ? 'fill-slate-950' : 'fill-slate-400'} />
                       </button>
                     ))}
                   </div>
                   
                   {diary.length === 0 ? (
                     <p className="text-sm text-slate-500 bg-slate-900 p-8 rounded-lg text-center">Nenhum filme avaliado ainda.</p>
                   ) : finalDiary.length === 0 ? (
                     <p className="text-sm text-slate-500 bg-slate-900 p-8 rounded-lg text-center">Nenhum filme corresponde aos seus filtros e pesquisa.</p>
                   ) : (
                     <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 md:gap-6">
                       {finalDiary.map(entry => (
                         <div key={entry.id || entry.tmdb_id} onClick={() => openModal(entry.tmdb_id)} className="flex flex-col sm:flex-row bg-slate-900 rounded-xl overflow-hidden cursor-pointer hover:bg-slate-800 hover:border-slate-600 transition-all border border-slate-800 shadow relative group">
                           <div className="w-full sm:w-40 md:w-48 shrink-0 relative aspect-[2/3]">
                              {entry.poster_path && <img src={`${IMG_URL}${entry.poster_path}`} className="w-full h-full object-cover border-b sm:border-b-0 sm:border-r border-slate-800" />}
                              <div className="absolute top-2 left-2 bg-rose-600 text-white text-xs font-bold px-2 py-1 rounded shadow flex items-center gap-1 z-10">
                                 <Star size={12} className="fill-white" /> {entry.rating}
                              </div>
                           </div>
                           <div className="p-4 md:p-5 flex-1 flex flex-col justify-center relative">
                              <h4 className="font-bold text-lg text-white mb-1 pr-8">{entry.title} <span className="text-sm text-slate-400 font-normal">({entry.year})</span></h4>
                              <p className="text-xs text-slate-400 mb-3">Dirigido por {entry.director} • Com {entry.actors}</p>
                              <MetaChips genre={entry.genre} country={entry.country} />
                              
                              <div className="flex flex-wrap items-center gap-3 mt-1 mb-2">
                                <span className="text-xs text-slate-400 flex items-center gap-1"><Calendar size={12} /> {entry.date_watched?.split('-').reverse().join('/')}</span>
                                {entry.platform && <span className="text-xs text-slate-400 flex items-center gap-1 border-l border-slate-700 pl-3"><Tv size={12} /> {entry.platform}</span>}
                              </div>
                              
                              {entry.review && <p className="text-sm text-slate-300 italic border-l-2 border-rose-600 pl-3 mt-1 line-clamp-2">"{entry.review}"</p>}

                              <button 
                                onClick={(e) => deleteDiaryEntry(e, entry.id)} 
                                className="absolute top-3 right-3 text-slate-500 hover:text-rose-500 bg-slate-950/80 p-2 rounded-lg opacity-0 group-hover:opacity-100 transition-all z-20" 
                                title="Apagar do diário"
                              >
                                <Trash2 size={16}/>
                              </button>
                           </div>
                         </div>
                       ))}
                     </div>
                   )}
                 </div>
               )}

               {profileTab === 'watchlist' && (
                 <div className="animate-in fade-in slide-in-from-bottom-2 duration-300">
                    {watchlist.length === 0 ? (
                      <p className="text-sm text-slate-500 bg-slate-900 p-8 rounded-lg text-center">Sua lista está vazia.</p>
                    ) : filteredWatchlist.length === 0 ? (
                      <p className="text-sm text-slate-500 bg-slate-900 p-8 rounded-lg text-center">Nenhum filme da lista corresponde à pesquisa.</p>
                    ) : (
                      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4 md:gap-6">
                        {filteredWatchlist.map(m => (
                          <MovieCard key={m.tmdb_id} movie={{...m, id: m.tmdb_id}} onClick={openModal} />
                        ))}
                      </div>
                    )}
                 </div>
               )}
             </div>
          </div>
        )}
      </main>

{isModalOpen && (
  <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-[60] flex items-center justify-center p-3 md:p-4 overflow-y-auto">
    <div className="bg-slate-900 border border-slate-800 w-full max-w-6xl max-h-[90dvh] md:h-[90vh] md:max-h-[90vh] rounded-2xl overflow-y-auto md:overflow-hidden relative shadow-2xl animate-in zoom-in-95 flex flex-col md:flex-row">
      <button onClick={() => setIsModalOpen(false)} className="absolute top-4 right-4 bg-black/60 hover:bg-rose-600 text-white p-2 rounded-full transition z-20"><X size={20} /></button>
      {!selectedMovie ? <div className="p-12 w-full text-center text-slate-400 flex items-center justify-center">Carregando detalhes...</div> : (() => {
        const isInWatchlist = watchlist.some(w => w.tmdb_id === selectedMovie.id.toString());
        const trailer = selectedMovie.videos?.results?.find(v => v.site === 'YouTube' && v.type === 'Trailer');
        const genresText = selectedMovie.genres?.map(g => mapGenreName(g.name)).filter(Boolean).join(', ');
        const runtimeText = formatRuntime(selectedMovie.runtime);
        const releaseYear = selectedMovie.release_date?.split('-')[0];

        return (
          <>
            <div className="order-2 md:order-1 w-full md:w-1/3 lg:w-1/4 bg-slate-950 p-6 flex flex-col items-center border-t md:border-t-0 md:border-r border-slate-800 overflow-visible md:overflow-y-auto">
              <img src={`${IMG_URL}${selectedMovie.poster_path}`} alt={selectedMovie.title} className="w-32 md:w-full rounded-lg shadow-lg mb-6 object-cover hidden md:block" />

              <button onClick={toggleWatchlist} className={`hidden md:flex mb-6 w-full font-medium py-3 px-4 rounded-xl transition-all items-center justify-center gap-2 shadow-sm border ${isInWatchlist ? 'bg-slate-900 border-rose-600 text-rose-500' : 'bg-slate-800 border-slate-700 text-white hover:bg-slate-700'}`}>
                <Bookmark size={18} className={isInWatchlist ? 'fill-rose-500' : ''} />
                {isInWatchlist ? 'Na Lista Pessoal' : 'Salvar na Lista'}
              </button>

              <div className="w-full bg-slate-900 p-4 rounded-xl border border-slate-800 overflow-visible shrink-0">
                <h3 className="text-sm font-bold text-white uppercase tracking-wider mb-3 text-center border-b border-slate-700 pb-2">{currentView === 'rooms' ? 'Sua Avaliação na Sala' : 'Registrar no Diário'}</h3>
                <div className="mb-3">
                  <label className="block text-xs text-slate-400 mb-1 text-center">Sua Nota</label>
                  <div className="flex justify-center gap-2">
                    {[1, 2, 3, 4, 5].map(star => <button key={star} type="button" onClick={() => setRating(star)} className="focus:outline-none"><Star size={28} className={star <= rating ? 'fill-yellow-500 text-yellow-500' : 'text-slate-600'} /></button>)}
                  </div>
                </div>
                <div className="mb-3">
                  <label className="block text-xs text-slate-400 mb-1">Data que assistiu</label>
                  <ModernDatePicker value={dateWatched} onChange={setDateWatched} />
                </div>
                <div className="mb-3">
                  <label className="block text-xs text-slate-400 mb-1">Onde assistiu?</label>
                  <select
                    value={platform}
                    onChange={(e) => setPlatform(e.target.value)}
                    className="w-full box-border bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-rose-600"
                  >
                    <option value="">Selecione...</option>
                    <option value="Cinema">Cinema</option>
                    <option value="Netflix">Netflix</option>
                    <option value="Prime Video">Prime Video</option>
                    <option value="HBO Max">HBO Max</option>
                    <option value="Disney+">Disney+</option>
                    <option value="GloboPlay">GloboPlay</option>
                    <option value="AppleTV">AppleTV</option>
                    <option value="Telecine">Telecine</option>
                    <option value="Paramount+">Paramount+</option>
                    <option value="Outros">Outros</option>
                  </select>
                </div>
                <div className="mb-3">
                  <label className="block text-xs text-slate-400 mb-1">Sua resenha (Opcional)</label>
                  <textarea value={review} onChange={(e) => setReview(e.target.value)} placeholder="O que achou do filme?" className="w-full box-border bg-slate-950 border border-slate-700 rounded-lg p-3 text-white text-sm focus:outline-none focus:border-rose-600 resize-none h-20" />
                </div>
                <button onClick={saveToDiary} className="w-full bg-rose-600 hover:bg-rose-700 text-white font-bold py-2.5 rounded-lg text-sm transition">Salvar Avaliação</button>
              </div>
            </div>

            <div className="order-1 md:order-2 w-full md:w-2/3 lg:w-3/4 p-5 md:p-6 md:overflow-y-auto flex flex-col gap-6">
              <div>
                <div className="flex gap-4 items-stretch md:hidden mb-5">
                  {selectedMovie.poster_path && (
                    <div className="w-28 shrink-0 rounded-lg overflow-hidden shadow-lg border border-slate-800 bg-slate-950">
                      <img
                        src={`${IMG_URL}${selectedMovie.poster_path}`}
                        alt={selectedMovie.title}
                        className="w-full h-full object-cover"
                      />
                    </div>
                  )}
                  <div className="flex-1 min-w-0 flex flex-col justify-between">
                    <div>
                      <h2 className="text-xl font-extrabold text-white leading-tight mb-1.5 pr-10 line-clamp-3">
                        {selectedMovie.title}
                      </h2>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300 mb-2">
                        <span className="font-bold">{releaseYear}</span>
                        {runtimeText && (
                          <>
                            <span>•</span>
                            <span className="font-bold">{runtimeText}</span>
                          </>
                        )}
                        <div className="flex items-center gap-1 bg-yellow-500/10 text-yellow-500 px-2 py-0.5 rounded-md border border-yellow-500/20">
                          <Star size={11} className="fill-yellow-500" /> <span className="font-bold">{selectedMovie.vote_average?.toFixed(1)}</span>
                        </div>
                      </div>
                      <p className="text-xs text-rose-400 font-medium mb-3 leading-snug line-clamp-2">
                        {genresText}
                      </p>
                    </div>
                    <button
                      onClick={toggleWatchlist}
                      className={`w-full font-medium py-2 px-3 rounded-lg text-xs transition-all flex items-center justify-center gap-1.5 border ${isInWatchlist ? 'bg-slate-900 border-rose-600 text-rose-500' : 'bg-slate-800 border-slate-700 text-white hover:bg-slate-700'}`}
                    >
                      <Bookmark size={14} className={isInWatchlist ? 'fill-rose-500' : ''} />
                      {isInWatchlist ? 'Na Lista' : '+ Minha Lista'}
                    </button>
                  </div>
                </div>

                <div className="hidden md:block">
                  <h2 className="text-3xl md:text-5xl font-extrabold mb-2 text-white">{selectedMovie.title}</h2>
                  <div className="flex flex-wrap items-center gap-3 text-sm text-slate-300 mb-4">
                    <span className="font-bold">{releaseYear}</span>
                    {runtimeText && (
                      <>
                        <span>•</span>
                        <span className="font-bold">{runtimeText}</span>
                      </>
                    )}
                    <span>•</span>
                    <span className="bg-slate-800 px-3 py-1 rounded-full border border-slate-700">{genresText}</span>
                    <div className="flex items-center gap-1 ml-auto bg-yellow-500/10 text-yellow-500 px-3 py-1 rounded-full border border-yellow-500/20">
                      <Star size={12} className="fill-yellow-500" /> <span className="font-bold">{selectedMovie.vote_average?.toFixed(1)}</span> TMDB
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6 text-sm bg-slate-900/50 p-4 rounded-xl border border-slate-800">
                  <div><span className="text-slate-500 font-bold">Direção:</span> <span className="text-slate-300">{selectedMovie.credits?.crew?.find(c => c.job === 'Director')?.name || 'N/A'}</span></div>
                  <div><span className="text-slate-500 font-bold">Elenco:</span> <span className="text-slate-300">{selectedMovie.credits?.cast?.slice(0, 3).map(a => a.name).join(', ') || 'N/A'}</span></div>

                  <div className="md:col-span-2 mt-2 pt-2 border-t border-slate-800 flex flex-col md:flex-row justify-between gap-2">
                    <div>
                      <span className="text-slate-500 font-bold">Nacionalidade:</span>
                      <span className="text-slate-300 font-medium ml-2">
                        {countryName(selectedMovie.origin_country?.[0] || selectedMovie.production_countries?.[0]?.iso_3166_1) || 'N/A'}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 font-bold">Assistir (Brasil):</span>
                      <span className="text-emerald-400 font-medium ml-2">
                        {summarizeProviders(selectedMovie['watch/providers']?.results?.BR) || 'Indisponível em streaming.'}
                      </span>
                    </div>
                  </div>
                </div>

              <p className="text-slate-300 leading-relaxed text-sm md:text-base">{selectedMovie.overview}</p>
              </div>
              <div>
                <h4 className="text-sm font-bold text-slate-400 uppercase tracking-wider mb-3 flex items-center gap-2"><Play size={16} className="text-rose-600" /> Trailer Oficial</h4>
                <div className="aspect-video w-full rounded-xl overflow-hidden bg-black shadow-inner relative border border-slate-800">
                  {trailer ? (
                    <iframe className="w-full h-full absolute inset-0" src={`https://www.youtube.com/embed/${trailer.key}?autoplay=0`} allowFullScreen></iframe>
                  ) : <div className="w-full h-full flex items-center justify-center text-slate-500 bg-slate-900">Trailer indisponível no TMDB.</div>}
                </div>
              </div>
            </div>
          </>
        );
      })()}
    </div>
  </div>
)}
    </div>
  );
}
