// Alive Bot — comandos do chat. Roda na página do painel (é ela que fica conectada na Twitch).
import { advanceQueue, pushLog, short, fmtTime } from './state.js';
import { buildAiSystemPrompt, normalizeLang } from './i18n.js';

export const COMMANDS = [
  { id: 'play',    cmd: '!play',    aliases: ['!p', '!sr', '!songrequest', '!pedir', '!tocar', '!playlist', '!pl', '!pon'], who: 'all', desc: 'Pedir uma música ou playlist (link do YouTube ou busca)', usage: '!sr <link ou nome>' },
  { id: 'skip',    cmd: '!skip',    aliases: ['!pular', '!next', '!passar', '!saltar'], who: 'all', desc: 'Votar para pular (streamer/mod pula na hora)', usage: '!skip' },
  { id: 'queue',   cmd: '!fila',    aliases: ['!queue', '!songs', '!lista', '!cola'], who: 'all', desc: 'Ver a fila de músicas', usage: '!fila' },
  { id: 'np',      cmd: '!atual',   aliases: ['!np', '!tocando', '!song', '!currentsong', '!musica', '!som', '!actual'], who: 'all', desc: 'Ver o que está tocando', usage: '!song' },
  { id: 'vol',     cmd: '!vol',     aliases: ['!volume', '!v'],          who: 'mod', desc: 'Ajustar o volume (0-100)', usage: '!vol <0-100>' },
  { id: 'pause',   cmd: '!pausar',  aliases: ['!pause', '!pausa'],       who: 'mod', desc: 'Pausar a música atual', usage: '!pausar' },
  { id: 'resume',  cmd: '!seguir',  aliases: ['!resume', '!continuar', '!despausar', '!reanudar'],  who: 'mod', desc: 'Retomar a música', usage: '!seguir' },
  { id: 'stop',    cmd: '!parar',   aliases: ['!stop', '!cancelar', '!detener'],     who: 'mod', desc: 'Parar tudo e limpar a fila', usage: '!parar' },
  { id: 'remove',  cmd: '!remover', aliases: ['!remove', '!tirar', '!del', '!quitar'], who: 'mod', desc: 'Remover uma música da fila', usage: '!remover <posição ou nome>' },
  { id: 'clear',   cmd: '!limpar',  aliases: ['!clear', '!resetar', '!vaciar'],     who: 'mod', desc: 'Limpar a fila (mantém o que toca)', usage: '!limpar' },
  { id: 'shuffle', cmd: '!sortear', aliases: ['!shuffle', '!misturar', '!random', '!mezclar'], who: 'mod', desc: 'Embaralhar a fila', usage: '!sortear' },
  { id: 'help',    cmd: '!ajuda',   aliases: ['!help', '!comandos', '!ayuda'],     who: 'all', desc: 'Lista os comandos disponíveis', usage: '!ajuda' },
  { id: 'ping',    cmd: '!ping',    aliases: [],                         who: 'all', desc: 'Verificar se o bot está vivo', usage: '!ping' },
  { id: 'addcom',  cmd: '!addcom',  aliases: [],                         who: 'mod', desc: 'Criar comando personalizado', usage: '!addcom <nome> <resposta>' },
  { id: 'delcom',   cmd: '!delcom',    aliases: [],                         who: 'mod', desc: 'Apagar comando personalizado', usage: '!delcom <nome>' },
  { id: 'ia',       cmd: '!ia',        aliases: ['!ai'],                    who: 'all', desc: 'Pergunta para a IA (ou !ia on/off)', usage: '!ia <pergunta> | !ia on | !ia off' },
  { id: 'category', cmd: '!categoria', aliases: ['!cat', '!game', '!jogo', '!category', '!setgame', '!setcategory'], who: 'mod', desc: 'Trocar a categoria/jogo da live na Twitch', usage: '!categoria <nome do jogo>' },
  { id: 'followage',  cmd: '!followage',  aliases: ['!seguindo', '!follow'],                who: 'all', desc: 'Ver há quanto tempo alguém segue o canal', usage: '!followage [@usuário]' },
  { id: 'uptime',     cmd: '!uptime',     aliases: ['!tempo', '!online'],                   who: 'all', desc: 'Ver há quanto tempo a live está no ar', usage: '!uptime' },
  { id: 'title',      cmd: '!title',      aliases: ['!titulo', '!título'],                  who: 'all', desc: 'Ver ou trocar o título da live (mod/streamer troca)', usage: '!title [novo título]' },
  { id: 'so',         cmd: '!so',         aliases: ['!shoutout', '!salve'],                 who: 'mod', desc: 'Divulgar outro streamer no chat', usage: '!so <@canal>' },
  { id: 'accountage', cmd: '!accountage', aliases: ['!conta', '!criada'],                   who: 'all', desc: 'Ver quando a conta Twitch foi criada', usage: '!accountage [@usuário]' },
  { id: 'clip',       cmd: '!clip',       aliases: ['!clipe'],                              who: 'all', desc: 'Criar um clipe do momento atual da live', usage: '!clip' },
  { id: 'lurk',       cmd: '!lurk',       aliases: [],                                      who: 'all', desc: 'Avisar que vai ficar de lurk na live', usage: '!lurk' },
  { id: 'unlurk',     cmd: '!unlurk',     aliases: [],                                      who: 'all', desc: 'Avisar que voltou do lurk', usage: '!unlurk' },
  { id: 'vanish',     cmd: '!vanish',     aliases: ['!limparme'],                           who: 'all', desc: 'Limpar suas próprias mensagens no chat (1s timeout)', usage: '!vanish' },
  { id: 'permit',     cmd: '!permit',     aliases: ['!permitir'],                           who: 'mod', desc: 'Liberar um usuário para enviar link por 60s', usage: '!permit <@usuário>' },
  { id: 'automod',    cmd: '!automod',    aliases: [],                                      who: 'mod', desc: 'Configurar filtros automáticos (links, caps, on/off)', usage: '!automod <on|off|links|caps> [on|off]' },
  { id: 'sorteio',    cmd: '!sorteio',    aliases: ['!raffle', '!giveaway'],                who: 'mod', desc: 'Criar e sortear um giveaway no chat', usage: '!sorteio <iniciar [prêmio]|sortear|cancelar|status>' },
  { id: 'entrar',     cmd: '!entrar',     aliases: ['!participar', '!join', '!enter'],      who: 'all', desc: 'Participar do sorteio aberto no chat', usage: '!entrar' },
  { id: 'editcom',    cmd: '!editcom',    aliases: ['!editarcom'],                          who: 'mod', desc: 'Editar um comando personalizado existente', usage: '!editcom <nome> <nova resposta>' },
  { id: 'setcd',      cmd: '!setcd',      aliases: ['!setcooldown'],                        who: 'mod', desc: 'Definir cooldown (segundos) de um comando personalizado', usage: '!setcd <nome> <segundos>' },
  { id: 'setlevel',   cmd: '!setlevel',   aliases: ['!setperm'],                            who: 'mod', desc: 'Definir quem pode usar um comando (all/vip/mod/streamer)', usage: '!setlevel <nome> <all|vip|mod|streamer>' },
  { id: '8ball',      cmd: '!8ball',      aliases: ['!bola8', '!perguntar'],                who: 'all', desc: 'Fazer uma pergunta para a bola mágica 8', usage: '!8ball <pergunta>' },
  { id: 'dado',       cmd: '!dado',       aliases: ['!dice', '!roll'],                      who: 'all', desc: 'Rolar um dado (padrão 6 lados)', usage: '!dado [lados]' },
  { id: 'moeda',      cmd: '!moeda',      aliases: ['!coin', '!flip', '!caraoucoroa'],      who: 'all', desc: 'Jogar cara ou coroa', usage: '!moeda' },
  { id: 'abraco',     cmd: '!abraco',     aliases: ['!abraço', '!hug', '!beijo', '!kiss', '!tapa', '!slap'], who: 'all', desc: 'Enviar uma interação social para alguém no chat', usage: '!abraco <@usuário>' },
  { id: 'quote',      cmd: '!quote',      aliases: ['!frase', '!citacao', '!citação'],      who: 'all', desc: 'Exibir uma frase salva do canal', usage: '!quote [número]' },
  { id: 'addquote',   cmd: '!addquote',   aliases: ['!addfrase'],                           who: 'mod', desc: 'Salvar uma nova frase marcante da live', usage: '!addquote <frase>' },
  { id: 'delquote',   cmd: '!delquote',   aliases: ['!delfrase'],                           who: 'mod', desc: 'Apagar uma frase salva pelo número', usage: '!delquote <número>' },
  { id: 'contador',   cmd: '!contador',   aliases: ['!counter', '!mortes', '!deaths', '!wins', '!vitorias', '!vitórias'], who: 'all', desc: 'Ver ou alterar contadores (mods usam + / - / reset / valor)', usage: '!mortes [+|-|reset] | !contador <nome> [+|-|reset|N]' },
  { id: 'watchtime',  cmd: '!watchtime',  aliases: ['!tempoassistido'],                     who: 'all', desc: 'Ver tempo estimado acompanhando o chat', usage: '!watchtime [@usuário]' },
  { id: 'top',        cmd: '!top',        aliases: ['!ranking', '!leaderboard'],            who: 'all', desc: 'Ver o ranking de pontos e atividade do chat', usage: '!top' },
  { id: 'pontos',     cmd: '!pontos',     aliases: ['!points', '!saldo'],                   who: 'all', desc: 'Ver seus pontos acumulados no chat', usage: '!pontos [@usuário]' },
  { id: 'duelo',      cmd: '!duelo',      aliases: ['!duel', '!apostar'],                   who: 'all', desc: 'Duelar apostando pontos com outro viewer', usage: '!duelo <@usuário> <pontos>' },
  { id: 'timeout',    cmd: '!timeout',    aliases: ['!to', '!mute'],                        who: 'mod', desc: 'Aplicar timeout em um usuário no chat', usage: '!timeout <@usuário> [segundos] [motivo]' },
  { id: 'ban',        cmd: '!ban',        aliases: [],                                      who: 'mod', desc: 'Banir um usuário do chat', usage: '!ban <@usuário> [motivo]' },
  { id: 'unban',      cmd: '!unban',      aliases: ['!desban'],                             who: 'mod', desc: 'Remover banimento/timeout de um usuário', usage: '!unban <@usuário>' },
  { id: 'slow',       cmd: '!slow',       aliases: ['!slowmode'],                           who: 'mod', desc: 'Ativar/desativar modo lento no chat', usage: '!slow <segundos|off>' },
  { id: 'subonly',    cmd: '!subonly',    aliases: ['!subs'],                               who: 'mod', desc: 'Ativar/desativar chat exclusivo para inscritos', usage: '!subonly <on|off>' },
  { id: 'emoteonly',  cmd: '!emoteonly',  aliases: ['!emotes'],                             who: 'mod', desc: 'Ativar/desativar chat apenas de emotes', usage: '!emoteonly <on|off>' },
  { id: 'clearchat',  cmd: '!clearchat',  aliases: ['!limparchat'],                         who: 'mod', desc: 'Limpar todas as mensagens do chat', usage: '!clearchat' },
  { id: 'nuke',       cmd: '!nuke',       aliases: [],                                      who: 'mod', desc: 'Dar timeout em massa em quem digitou uma palavra nos últimos 60s', usage: '!nuke <palavra> [segundos]' },
  { id: 'raid',       cmd: '!raid',       aliases: ['!unraid'],                             who: 'mod', desc: 'Iniciar ou cancelar uma raid na Twitch', usage: '!raid <@canal> | !unraid' },
  { id: 'poll',       cmd: '!enquete',    aliases: ['!poll'],                               who: 'mod', desc: 'Criar enquete no chat (Twitch ou local)', usage: '!enquete "Pergunta" Op1 | Op2 | encerrar' },
  { id: 'votar',      cmd: '!votar',      aliases: ['!vote'],                               who: 'all', desc: 'Votar na enquete aberta no chat', usage: '!votar <número>' },
  { id: 'pred',       cmd: '!aposta',     aliases: ['!pred', '!prediction'],                who: 'mod', desc: 'Criar ou encerrar prediction na Twitch', usage: '!aposta "Pergunta" Sim | Não' },
  { id: 'marker',     cmd: '!marker',     aliases: ['!marcador'],                           who: 'mod', desc: 'Criar um marcador na gravação/VOD da live', usage: '!marker [descrição]' },
  { id: 'schedule',   cmd: '!schedule',   aliases: ['!agenda'],                             who: 'all', desc: 'Ver a próxima live agendada no canal', usage: '!schedule' },
];

export function buildSystemPrompt(customPersonality = '', lang = 'pt') {
  return buildAiSystemPrompt(customPersonality, lang);
}

export const DEFAULT_AI_PROMPT = buildSystemPrompt('');

export async function askAiDirect(prompt, cfg = {}, deps = {}) {
  if (typeof deps.fetchAi === 'function') {
    return await deps.fetchAi(prompt, cfg);
  }

  const aiCfg = cfg.ai || {};
  const baseUrl = (aiCfg.baseUrl || (typeof process !== 'undefined' ? process.env?.AI_BASE_URL : '') || 'https://api.groq.com/openai/v1').replace(/\/+$/, '');
  const apiKey = (aiCfg.apiKey || (typeof process !== 'undefined' ? (process.env?.GROQ_API_KEY || process.env?.AI_API_KEY) : '') || '').trim();
  const model = aiCfg.model || (typeof process !== 'undefined' ? process.env?.AI_MODEL : '') || 'qwen/qwen3.8-27b';
  const lang = normalizeLang(cfg.language);
  const sys = buildSystemPrompt(aiCfg.systemPrompt || '', lang);
  const history = Array.isArray(deps.history)
    ? deps.history.filter((h) => h && (h.role === 'user' || h.role === 'assistant') && typeof h.content === 'string').slice(-8)
    : [];

  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 25000);

  const messages = [
    { role: 'system', content: sys },
    ...history,
    { role: 'user', content: prompt.slice(0, 1200) },
  ];

  try {
    // No navegador: se for Groq (suporta CORS), tenta direto para resposta ultra rápida (< 1s)
    if (typeof window !== 'undefined' && baseUrl.includes('api.groq.com') && apiKey) {
      try {
        const resp = await fetch(`${baseUrl}/chat/completions`, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model,
            messages,
            max_tokens: 1024,
            temperature: 0.8,
          }),
          signal: ctrl.signal,
        });
        const json = await resp.json().catch(() => null);
        if (resp.ok && json?.choices?.[0]?.message?.content?.trim()) {
          return { ok: true, text: json.choices[0].message.content.trim() };
        }
      } catch (err) {
        console.warn('[alive] fetch direto falhou, usando /api/ai fallback:', err);
      }
    }

    if (typeof window !== 'undefined') {
      try {
        const res = await fetch('/api/ai', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ prompt, channel: cfg.channel, lang, systemPrompt: sys, model, apiKey, baseUrl, history }),
          signal: ctrl.signal,
        });
        const data = await res.json().catch(() => null);
        if (res.ok && data?.text) return { ok: true, text: data.text };
        if (data?.error) return { ok: false, error: data.error, status: res.status };
        return { ok: false, error: `Erro HTTP ${res.status}`, status: res.status };
      } catch (e) {
        return { ok: false, error: e.name === 'AbortError' ? 'timeout' : e.message };
      }
    }

    const resp = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        messages,
        max_tokens: 800,
        temperature: 0.8,
      }),
      signal: ctrl.signal,
    });

    const json = await resp.json().catch(() => null);
    if (!resp.ok) {
      const msg = json?.error?.message || `Status ${resp.status}`;
      return { ok: false, error: msg, status: resp.status };
    }
    const reply = json?.choices?.[0]?.message?.content?.trim();
    if (!reply) return { ok: false, error: 'Resposta vazia.' };
    return { ok: true, text: reply };
  } catch (e) {
    return { ok: false, error: e.name === 'AbortError' ? 'timeout' : e.message };
  } finally {
    clearTimeout(t);
  }
}

export function isModOnly(id) {
  const c = COMMANDS.find((c) => c.id === id);
  return c ? c.who === 'mod' : false;
}

export function canUserRun(perm, msg) {
  if (msg.broadcaster) return true; // Streamer tem permissão máxima sempre
  if (msg.channel && (msg.login || '').toLowerCase() === msg.channel.toLowerCase()) return true;
  if (msg.channel && (msg.displayName || '').toLowerCase() === msg.channel.toLowerCase()) return true;
  const isModOrSuper = !!msg.mod || !!msg.supermod || !!msg.badges?.moderator || !!msg.badges?.lead_moderator || !!msg.badges?.supermod;
  if (!perm || perm === 'all') return true;
  if (perm === 'sub') {
    return isModOrSuper || !!msg.badges?.vip || !!msg.subscriber || !!msg.badges?.subscriber;
  }
  if (perm === 'vip') {
    return isModOrSuper || !!msg.badges?.vip;
  }
  if (perm === 'mod') {
    return isModOrSuper;
  }
  return false;
}

export async function changeTwitchCategory(query, cfg = {}, deps = {}) {
  const q = String(query || '').trim();
  if (!q) return { ok: false, reason: 'empty_query' };

  if (typeof deps.setCategory === 'function') {
    return await deps.setCategory(q, cfg);
  }

  if (typeof window !== 'undefined') {
    try {
      let token = String(cfg.twitchToken || '').replace(/^oauth:/i, '').trim();
      if (!token) {
        try { token = String(localStorage.getItem('alive.token') || '').replace(/^oauth:/i, '').trim(); } catch {}
      }
      const res = await fetch('/api/twitch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'setCategory', channel: cfg.channel || '', query: q, token }),
      });
      const data = await res.json().catch(() => null);
      if (data && typeof data === 'object') return data;
      return { ok: false, reason: 'api_error', status: res.status };
    } catch (e) {
      return { ok: false, reason: 'network_error', error: e.message };
    }
  }

  const token = String(cfg.twitchToken || '').replace(/^oauth:/i, '').trim();
  if (!token) return { ok: false, reason: 'no_token' };

  try {
    const valRes = await fetch('https://id.twitch.tv/oauth2/validate', {
      headers: { Authorization: `OAuth ${token}` },
    });
    if (!valRes.ok) return { ok: false, reason: 'invalid_token' };
    const val = await valRes.json().catch(() => null);
    if (!val || !val.user_id) return { ok: false, reason: 'invalid_token' };

    if (Array.isArray(val.scopes) && !val.scopes.includes('channel:manage:broadcast')) {
      return { ok: false, reason: 'missing_scope' };
    }

    const broadcasterId = String(val.user_id || cfg.twitchBroadcasterId || '').trim();
    const clientId = String(val.client_id || cfg.twitchClientId || '04ajnvlju5loqchkmzfl7v622veib6').trim();
    const headers = { Authorization: `Bearer ${token}`, 'Client-Id': clientId };

    let cat = null;
    const searchRes = await fetch(`https://api.twitch.tv/helix/search/categories?query=${encodeURIComponent(q)}&first=10`, { headers });
    if (searchRes.ok) {
      const sj = await searchRes.json().catch(() => null);
      const list = Array.isArray(sj?.data) ? sj.data : [];
      cat = list.find((c) => String(c.name || '').toLowerCase() === q.toLowerCase()) || list[0] || null;
    }

    if (!cat) {
      const gameRes = await fetch(`https://api.twitch.tv/helix/games?name=${encodeURIComponent(q)}`, { headers });
      if (gameRes.ok) {
        const gj = await gameRes.json().catch(() => null);
        cat = gj?.data?.[0] || null;
      }
    }

    if (!cat || !cat.id) {
      return { ok: false, reason: 'not_found', query: q };
    }

    const patchRes = await fetch(`https://api.twitch.tv/helix/channels?broadcaster_id=${encodeURIComponent(broadcasterId)}`, {
      method: 'PATCH',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ game_id: String(cat.id) }),
    });

    if (patchRes.ok) {
      return { ok: true, category: { id: String(cat.id), name: String(cat.name || q) }, broadcasterId, clientId };
    }
    if (patchRes.status === 401 || patchRes.status === 403) {
      return { ok: false, reason: 'unauthorized', status: patchRes.status };
    }
    return { ok: false, reason: 'api_error', status: patchRes.status };
  } catch (e) {
    return { ok: false, reason: 'network_error', error: e.message };
  }
}

function aliasMap() {
  const map = new Map();
  for (const c of COMMANDS) {
    map.set(c.cmd.slice(1).toLowerCase(), c);
    for (const a of c.aliases) map.set(a.slice(1).toLowerCase(), c);
  }
  return map;
}

function isUrl(s) {
  return /^https?:\/\//i.test(s) || /^(www\.)?(youtube\.com|youtu\.be)\//i.test(s);
}

export function fmtDuration(ms, lang = 'pt') {
  const secTotal = Math.max(0, Math.floor(Number(ms || 0) / 1000));
  const years = Math.floor(secTotal / (365 * 86400));
  const months = Math.floor((secTotal % (365 * 86400)) / (30 * 86400));
  const days = Math.floor((secTotal % (30 * 86400)) / 86400);
  const hours = Math.floor((secTotal % 86400) / 3600);
  const mins = Math.floor((secTotal % 3600) / 60);
  const secs = secTotal % 60;
  const l = normalizeLang(lang);
  const unit = (n, ptS, ptP, enS, enP, esS, esP) => {
    if (l === 'en') return `${n} ${n === 1 ? enS : enP}`;
    if (l === 'es') return `${n} ${n === 1 ? esS : esP}`;
    return `${n} ${n === 1 ? ptS : ptP}`;
  };
  const parts = [];
  if (years) parts.push(unit(years, 'ano', 'anos', 'year', 'years', 'año', 'años'));
  if (months) parts.push(unit(months, 'mês', 'meses', 'month', 'months', 'mes', 'meses'));
  if (days) parts.push(unit(days, 'dia', 'dias', 'day', 'days', 'día', 'días'));
  if (hours && parts.length < 3) parts.push(unit(hours, 'hora', 'horas', 'hour', 'hours', 'hora', 'horas'));
  if (mins && parts.length < 3) parts.push(unit(mins, 'minuto', 'minutos', 'minute', 'minutes', 'minuto', 'minutos'));
  if (!parts.length) parts.push(unit(secs, 'segundo', 'segundos', 'second', 'seconds', 'segundo', 'segundos'));
  if (parts.length === 1) return parts[0];
  const conj = l === 'en' ? ' and ' : (l === 'es' ? ' y ' : ' e ');
  return parts.slice(0, -1).join(', ') + conj + parts.at(-1);
}

export function fillVars(text, msgOrUser, s, extra = {}) {
  const userName = (typeof msgOrUser === 'string' ? msgOrUser : msgOrUser?.displayName) || s.config?.channel || 'pessoal';
  const argsList = Array.isArray(extra.args) ? extra.args : [];
  const rawTarget = String(argsList[0] || '').replace(/^@/, '').trim();
  const target = rawTarget || userName;
  const argsJoined = argsList.join(' ').trim();
  const countVal = String(extra.count ?? 0);

  let out = String(text || '')
    .replaceAll('{user}', userName)
    .replaceAll('{canal}', s.config?.channel || '-')
    .replaceAll('{np}', s.now ? s.now.title : '—')
    .replaceAll('{fila}', String(s.queue?.length || 0))
    .replaceAll('{tocadas}', String(s.stats?.played || 0))
    .replaceAll('{target}', target)
    .replaceAll('$(1)', target)
    .replaceAll('{args}', argsJoined)
    .replaceAll('{count}', countVal)
    .replaceAll('$(count)', countVal);

  out = out.replace(/\{random:([^}]+)\}/gi, (_, spec) => {
    const trimmed = String(spec || '').trim();
    const rangeMatch = trimmed.match(/^(-?\d+)\s*-\s*(-?\d+)$/);
    if (rangeMatch) {
      const a = Number(rangeMatch[1]);
      const b = Number(rangeMatch[2]);
      const min = Math.min(a, b);
      const max = Math.max(a, b);
      return String(Math.floor(Math.random() * (max - min + 1)) + min);
    }
    const choices = trimmed.split('|').map((x) => x.trim()).filter(Boolean);
    if (choices.length) return choices[Math.floor(Math.random() * choices.length)];
    return '';
  });

  return out;
}

export function createRunner({ store, send: rawSend, resolveUrl, searchQ, fetchAi, setCategory, twitchApi }) {
  const lastAny = new Map();   // userId -> ts (cooldown global)
  const lastKey = new Map();   // userId:cmd -> ts (cooldown por comando/usuário)
  const lastWarn = new Map();  // aviso de cooldown já enviado
  const searchCache = new Map();
  const aiHistory = [];
  const seenMsgIds = new Set();
  const recentSent = [];
  const permittedUsers = new Map(); // login -> expiresAtMs
  const giveaway = { active: false, prize: '', entries: new Map() }; // key -> displayName
  const localPoll = { active: false, title: '', options: [], votes: new Map() }; // key -> optionIdx
  const recentMessages = []; // { login, userId, text, at } para !nuke
  const userSeenAt = new Map(); // login -> lastMsgMs para !watchtime / !pontos

  function getTwitchAuth() {
    const cfg = store.state?.config || {};
    let token = String(cfg.twitchToken || '').replace(/^oauth:/i, '').trim();
    if (!token && typeof window !== 'undefined') {
      try { token = String(localStorage.getItem('alive.token') || '').replace(/^oauth:/i, '').trim(); } catch {}
    }
    const clientId = String(cfg.twitchClientId || '04ajnvlju5loqchkmzfl7v622veib6').trim();
    const broadcasterId = String(cfg.twitchBroadcasterId || '').trim();
    const channel = String(cfg.channel || '').replace(/^#/, '').trim().toLowerCase();
    return { token, clientId, broadcasterId, channel };
  }

  async function helixFetch(path, opts = {}) {
    if (typeof twitchApi === 'function') {
      return await twitchApi(path, opts, getTwitchAuth());
    }
    const { token, clientId } = getTwitchAuth();
    if (!token || !clientId) return { ok: false, status: 401, data: null, reason: 'no_token' };
    try {
      const res = await fetch(`https://api.twitch.tv/helix${path}`, {
        method: opts.method || 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
          'Client-Id': clientId,
          ...(opts.body ? { 'Content-Type': 'application/json' } : {}),
        },
        body: opts.body ? JSON.stringify(opts.body) : undefined,
      });
      const json = await res.json().catch(() => null);
      return { ok: res.ok, status: res.status, data: json };
    } catch (e) {
      return { ok: false, status: 0, data: null, error: e.message };
    }
  }

  async function resolveUserId(loginOrId) {
    const clean = String(loginOrId || '').replace(/^@/, '').trim().toLowerCase();
    if (!clean) return null;
    const r = await helixFetch(`/users?login=${encodeURIComponent(clean)}`);
    if (r.ok && r.data?.data?.[0]) return r.data.data[0];
    return null;
  }

  async function resolveBroadcasterId() {
    const auth = getTwitchAuth();
    if (auth.broadcasterId) return auth.broadcasterId;
    if (!auth.channel) return '';
    const u = await resolveUserId(auth.channel);
    if (u?.id) {
      store.update((st) => { st.config.twitchBroadcasterId = String(u.id); });
      return String(u.id);
    }
    return '';
  }

  const curLang = () => normalizeLang(store.state?.config?.language);
  const L = (pt, en, es) => {
    const l = curLang();
    return l === 'en' ? en : (l === 'es' ? es : pt);
  };

  const send = (t) => {
    const clean = String(t || '').trim();
    if (!clean) return;
    return rawSend(clean);
  };

  async function cachedSearch(q) {
    const key = q.toLowerCase();
    const hit = searchCache.get(key);
    if (hit && Date.now() - hit.t < 5 * 60 * 1000) return hit.items;
    const items = await searchQ(q);
    if (searchCache.size > 40) searchCache.delete(searchCache.keys().next().value);
    searchCache.set(key, { t: Date.now(), items });
    return items;
  }

  function cooldownOk(msg, name, seconds, { force = false } = {}) {
    if (msg.mod) return true;
    const now = Date.now();
    if (!force) {
      const g = lastAny.get(msg.userId) || 0;
      const gc = store.state.config.globalCooldown || 0;
      if (now - g < gc * 1000) return false;
    }
    const k = msg.userId + ':' + name;
    const l = lastKey.get(k) || 0;
    if (seconds > 0 && now - l < seconds * 1000) {
      const w = lastWarn.get(k) || 0;
      if (now - w > 10000 && seconds > 2) {
        lastWarn.set(k, now);
        const rem = Math.ceil((seconds * 1000 - (now - l)) / 1000);
        send(L(
          `Calma, ${msg.displayName}! Faltam ${rem}s para usar !${name} de novo.`,
          `Easy, ${msg.displayName}! Wait ${rem}s before using !${name} again.`,
          `¡Calma, ${msg.displayName}! Faltan ${rem}s para usar !${name} de nuevo.`
        ));
      }
      return false;
    }
    lastAny.set(msg.userId, now);
    lastKey.set(k, now);
    return true;
  }

  async function resolveItem(q) {
    const isPlaylistQuery = /\b(playlist|mix|coletanea|coletânea)\b/i.test(q);
    if (isUrl(q)) {
      const r = await resolveUrl(q);
      if (r.type === 'playlist' && r.items && r.items.length) return { single: null, playlist: r.items };
      if (r.type === 'video' && r.item) return { single: r.item, playlist: null };
      if (r.items && r.items.length) {
        if (isPlaylistQuery && r.items.length > 1) return { single: null, playlist: r.items };
        return { single: r.items[0], playlist: null };
      }
      return null;
    }
    const items = await cachedSearch(q);
    if (!items.length) return null;
    if (isPlaylistQuery && items.length > 1) {
      return { single: null, playlist: items };
    }
    return { single: items[0], playlist: null };
  }

  // ---------------------------------------------------------------- comandos
  async function cmdPlay(args, msg) {
    const cfg = store.state.config;
    const q = args.join(' ').trim();
    const isAuthorized = !!msg.mod || !!msg.broadcaster ||
      (msg.channel && (msg.login || '').toLowerCase() === msg.channel.toLowerCase()) ||
      (msg.channel && (msg.displayName || '').toLowerCase() === msg.channel.toLowerCase()) ||
      (store.state?.config?.channel && (msg.login || '').toLowerCase() === store.state.config.channel.toLowerCase()) ||
      (store.state?.config?.channel && (msg.displayName || '').toLowerCase() === store.state.config.channel.toLowerCase());

    if (!q) {
      if (store.state.now && store.state.now.paused && isAuthorized) {
        store.update((st) => { if (st.now) st.now.paused = false; });
        return send(L(
          `Música retomada por ${msg.displayName}!`,
          `Playback resumed by ${msg.displayName}!`,
          `¡Música reanudada por ${msg.displayName}!`
        ));
      }
      return send(L(
        `${msg.displayName}, use: !play <link do YouTube ou nome da música>`,
        `${msg.displayName}, use: !play <YouTube link or song name>`,
        `${msg.displayName}, usa: !play <enlace de YouTube o nombre de la canción>`
      ));
    }

    const playPerm = store.state.config.cmdPermissions?.play || (cfg.allowEveryonePlay ? 'all' : 'mod');
    if (!canUserRun(playPerm, msg)) {
      return send(L(
        `Você não tem permissão para pedir música, ${msg.displayName}.`,
        `You don't have permission to request songs, ${msg.displayName}.`,
        `No tienes permiso para pedir canciones, ${msg.displayName}.`
      ));
    }
    if (!cooldownOk(msg, 'play', cfg.perUserCooldown)) return;

    const s0 = store.state;
    if (s0.queue.length >= cfg.maxQueue) {
      return send(L(
        `Fila cheia (${cfg.maxQueue} músicas), ${msg.displayName}. Aguarde o pessoal consumir.`,
        `Queue is full (${cfg.maxQueue} songs), ${msg.displayName}. Please wait a bit.`,
        `Cola llena (${cfg.maxQueue} canciones), ${msg.displayName}. Espera un poco.`
      ));
    }

    let res;
    try {
      res = await resolveItem(q);
    } catch (e) {
      console.error('[alive] resolve:', e);
      return send(L(
        `Não consegui buscar "${short(q, 40)}" agora, ${msg.displayName}. Tente de novo em instantes.`,
        `Could not search "${short(q, 40)}" right now, ${msg.displayName}. Try again shortly.`,
        `No pude buscar "${short(q, 40)}" ahora, ${msg.displayName}. Intenta de nuevo en un momento.`
      ));
    }
    if (!res) {
      return send(L(
        `Não encontrei nada para "${short(q, 40)}", ${msg.displayName}.`,
        `Nothing found for "${short(q, 40)}", ${msg.displayName}.`,
        `No encontré nada para "${short(q, 40)}", ${msg.displayName}.`
      ));
    }

    if (res.playlist && !res.single) {
      const items = res.playlist.slice(0, cfg.maxPlaylist);
      let added = 0;
      let first = null;
      store.update((st) => {
        for (const it of items) {
          if (st.queue.length >= st.config.maxQueue) break;
          if (st.now?.id === it.id || st.queue.some((x) => x.id === it.id)) continue;
          const entry = { ...it, requestedBy: msg.displayName, requestedAt: Date.now(), position: 0, paused: false };
          if (!st.now) { st.now = { ...entry, startedAt: Date.now() }; first = first || entry; }
          else st.queue.push(entry);
          st.stats.requested++;
          added++;
        }
        if (added) pushLog(st, 'queue', `Playlist de ${msg.displayName}: +${added} músicas`);
      });
      if (!added) {
        return send(L(
          `Tudo dessa playlist já está na fila, ${msg.displayName}.`,
          `Everything from that playlist is already in the queue, ${msg.displayName}.`,
          `Todo de esa playlist ya está en la cola, ${msg.displayName}.`
        ));
      }
      return send(L(
        `Playlist adicionada: +${added} música(s) por ${msg.displayName}.`,
        `Playlist added: +${added} song(s) by ${msg.displayName}.`,
        `Playlist añadida: +${added} canción(es) por ${msg.displayName}.`
      ));
    }

    const it = res.single;
    const s = store.state;
    if (s.now?.id === it.id || s.queue.some((x) => x.id === it.id)) {
      return send(L(
        `Essa já está na fila: ${short(it.title, 60)}`,
        `Already in the queue: ${short(it.title, 60)}`,
        `Esa ya está en la cola: ${short(it.title, 60)}`
      ));
    }

    let startedNow = false;
    let pos = 0;
    store.update((st) => {
      const entry = { ...it, requestedBy: msg.displayName, requestedAt: Date.now(), position: 0, paused: false };
      if (!st.now) {
        st.now = { ...entry, startedAt: Date.now() };
        startedNow = true;
      } else {
        st.queue.push(entry);
        pos = st.queue.length;
      }
      st.stats.requested++;
      pushLog(st, 'play', `${msg.displayName} pediu: ${short(it.title, 60)}`);
    });

    if (startedNow) {
      if (msg.silent) return;
      return send(L(
        `Tocando agora: ${short(it.title, 70)} — pedido por ${msg.displayName}`,
        `Now playing: ${short(it.title, 70)} — requested by ${msg.displayName}`,
        `Reproduciendo ahora: ${short(it.title, 70)} — pedido por ${msg.displayName}`
      ));
    }
    if (msg.silent) return;
    return send(L(
      `${short(it.title, 60)} entrou na fila (posição ${pos}) — pedido por ${msg.displayName}`,
      `${short(it.title, 60)} added to queue (position ${pos}) — requested by ${msg.displayName}`,
      `${short(it.title, 60)} entró en la cola (posición ${pos}) — pedido por ${msg.displayName}`
    ));
  }

  async function cmdSkip(args, msg) {
    const s = store.state;
    if (!s.now) {
      return send(L(
        `Nada tocando agora, ${msg.displayName}.`,
        `Nothing playing right now, ${msg.displayName}.`,
        `No hay nada reproduciéndose ahora, ${msg.displayName}.`
      ));
    }

    const isAuthorized = !!msg.mod || !!msg.broadcaster ||
      (msg.channel && (msg.login || '').toLowerCase() === msg.channel.toLowerCase()) ||
      (msg.channel && (msg.displayName || '').toLowerCase() === msg.channel.toLowerCase()) ||
      (store.state?.config?.channel && (msg.login || '').toLowerCase() === store.state.config.channel.toLowerCase()) ||
      (store.state?.config?.channel && (msg.displayName || '').toLowerCase() === store.state.config.channel.toLowerCase());

    if (isAuthorized) {
      store.update((st) => {
        advanceQueue(st);
        pushLog(st, 'skip', `${msg.displayName} pulou a música`);
      });
      const nxt = store.state.now;
      return send(L(
        `Pulado por ${msg.displayName}!` + (nxt ? ` Agora: ${short(nxt.title, 60)}` : ' Fila vazia.'),
        `Skipped by ${msg.displayName}!` + (nxt ? ` Now: ${short(nxt.title, 60)}` : ' Queue empty.'),
        `¡Saltado por ${msg.displayName}!` + (nxt ? ` Ahora: ${short(nxt.title, 60)}` : ' Cola vacía.')
      ));
    }

    const need = Math.max(1, Number(store.state.config.skipVotes) || 3);
    const votes = store.state.skip?.id === s.now.id ? [...store.state.skip.votes] : [];
    if (votes.includes(msg.userId)) {
      return send(L(
        `Você já votou para pular (${votes.length}/${need}).`,
        `You already voted to skip (${votes.length}/${need}).`,
        `Ya votaste para saltar (${votes.length}/${need}).`
      ));
    }
    votes.push(msg.userId);
    store.update((st) => {
      st.skip = { id: st.now?.id || '', votes };
      if (votes.length >= need) advanceQueue(st);
    });

    if (votes.length >= need) {
      const nxt = store.state.now;
      return send(L(
        `Votos suficientes! Pulando... (${votes.length}/${need})` + (nxt ? ` Agora: ${short(nxt.title, 60)}` : ''),
        `Enough votes! Skipping... (${votes.length}/${need})` + (nxt ? ` Now: ${short(nxt.title, 60)}` : ''),
        `¡Votos suficientes! Saltando... (${votes.length}/${need})` + (nxt ? ` Ahora: ${short(nxt.title, 60)}` : '')
      ));
    }
    return send(L(
      `Voto para pular registrado (${votes.length}/${need}) — digite !skip para ajudar`,
      `Skip vote registered (${votes.length}/${need}) — type !skip to help`,
      `Voto para saltar registrado (${votes.length}/${need}) — escribe !skip para ayudar`
    ));
  }

  async function cmdQueue(args, msg) {
    const sub = (args && args[0] ? String(args[0]).toLowerCase() : '');
    if (sub === 'off' || sub === 'desativar' || sub === 'desligar' || sub === 'disable') {
      if (!canUserRun('mod', msg)) {
        return send(L(
          `@${msg.displayName}, apenas moderadores podem desativar a fila.`,
          `@${msg.displayName}, only moderators can disable the queue.`,
          `@${msg.displayName}, solo moderadores pueden desactivar la cola.`
        ));
      }
      store.update((st) => {
        st.config.musicQueueEnabled = false;
        pushLog(st, 'config', `${msg.displayName} desativou a fila de músicas no chat`);
      });
      return send(L(
        `@${msg.displayName}, fila de músicas desativada no chat.`,
        `@${msg.displayName}, music queue disabled in chat.`,
        `@${msg.displayName}, cola de música desactivada en el chat.`
      ));
    }
    if (sub === 'on' || sub === 'ativar' || sub === 'ligar' || sub === 'enable') {
      if (!canUserRun('mod', msg)) {
        return send(L(
          `@${msg.displayName}, apenas moderadores podem ativar a fila.`,
          `@${msg.displayName}, only moderators can enable the queue.`,
          `@${msg.displayName}, solo moderadores pueden activar la cola.`
        ));
      }
      store.update((st) => {
        st.config.musicQueueEnabled = true;
        pushLog(st, 'config', `${msg.displayName} ativou a fila de músicas no chat`);
      });
      return send(L(
        `@${msg.displayName}, fila de músicas ativada no chat!`,
        `@${msg.displayName}, music queue enabled in chat!`,
        `@${msg.displayName}, ¡cola de música activada en el chat!`
      ));
    }
    const s = store.state;
    if (!s.queue.length) {
      return send(L(
        `Fila vazia${s.now ? ' (uma música tocando)' : ''}. Peça algo com !play`,
        `Queue is empty${s.now ? ' (one song playing)' : ''}. Request one with !play`,
        `Cola vacía${s.now ? ' (una canción sonando)' : ''}. Pide algo con !play`
      ));
    }
    const lines = s.queue.slice(0, 8).map((x, i) => `${i + 1}. ${short(x.title, 42)} (${x.requestedBy})`);
    const head = L(
      `Fila (${s.queue.length}/${s.config.maxQueue}) — pedido por: `,
      `Queue (${s.queue.length}/${s.config.maxQueue}) — requested by: `,
      `Cola (${s.queue.length}/${s.config.maxQueue}) — pedido por: `
    );
    let out = head + lines.join(' | ');
    if (s.queue.length > 8) out += ` | … +${s.queue.length - 8}`;
    return send(out);
  }

  async function cmdNp(args, msg) {
    const s = store.state;
    if (!s.now) {
      return send(L(
        'Nada tocando. Use !play para pedir uma música!',
        'Nothing playing. Use !play to request a song!',
        'Nada reproduciéndose. ¡Usa !play para pedir una canción!'
      ));
    }
    const pos = fmtTime(s.now.position || 0);
    const dur = s.now.duration ? ' / ' + fmtTime(s.now.duration) : '';
    const status = s.now.paused ? L(' (pausado)', ' (paused)', ' (en pausa)') : '';
    return send(L(
      `Tocando: ${short(s.now.title, 70)} — ${pos}${dur} — pedido por ${s.now.requestedBy || 'streamer'}${status}`,
      `Now playing: ${short(s.now.title, 70)} — ${pos}${dur} — requested by ${s.now.requestedBy || 'streamer'}${status}`,
      `Reproduciendo: ${short(s.now.title, 70)} — ${pos}${dur} — pedido por ${s.now.requestedBy || 'streamer'}${status}`
    ));
  }

  async function cmdVol(args, msg) {
    const raw = String(args[0] || '').trim().toLowerCase();
    if (!raw) {
      return send(L(
        `Volume atual: ${store.state.volume}%. Use !vol <0-100>, !vol +10 ou !vol -10.`,
        `Current volume: ${store.state.volume}%. Use !vol <0-100>, !vol +10 or !vol -10.`,
        `Volumen actual: ${store.state.volume}%. Usa !vol <0-100>, !vol +10 o !vol -10.`
      ));
    }

    let vol = store.state.volume ?? 70;
    if (raw === 'max' || raw === 'maximo' || raw === 'máximo' || raw === 'talo') {
      vol = 100;
    } else if (raw === 'min' || raw === 'minimo' || raw === 'mínimo' || raw === 'mudo' || raw === 'mute' || raw === 'silencio') {
      vol = 0;
    } else if (raw.startsWith('+') || raw.startsWith('-')) {
      const delta = parseInt(raw.replace(/[^0-9+-]/g, ''), 10);
      if (Number.isFinite(delta)) {
        vol = Math.min(100, Math.max(0, (store.state.volume ?? 70) + delta));
      } else {
        return send(L(
          `Volume atual: ${store.state.volume}%. Use !vol <0-100>.`,
          `Current volume: ${store.state.volume}%. Use !vol <0-100>.`,
          `Volumen actual: ${store.state.volume}%. Usa !vol <0-100>.`
        ));
      }
    } else {
      const cleanNum = raw.replace(/[^0-9]/g, '');
      const v = parseInt(cleanNum, 10);
      if (!Number.isFinite(v)) {
        return send(L(
          `Volume atual: ${store.state.volume}%. Use !vol <0-100>.`,
          `Current volume: ${store.state.volume}%. Use !vol <0-100>.`,
          `Volumen actual: ${store.state.volume}%. Usa !vol <0-100>.`
        ));
      }
      vol = Math.min(100, Math.max(0, v));
    }

    store.update((st) => {
      st.volume = vol;
      pushLog(st, 'vol', `${msg.displayName} definiu volume para ${vol}%`);
    });
    return send(L(
      `Volume ajustado para ${vol}% por ${msg.displayName}.`,
      `Volume set to ${vol}% by ${msg.displayName}.`,
      `Volumen ajustado al ${vol}% por ${msg.displayName}.`
    ));
  }

  async function cmdPause(args, msg) {
    if (!store.state.now) return send(L('Nada tocando.', 'Nothing playing.', 'Nada reproduciéndose.'));
    if (store.state.now.paused) {
      return send(L(
        'Já está pausado. !seguir para voltar.',
        'Already paused. Use !resume to continue.',
        'Ya está en pausa. Usa !seguir para continuar.'
      ));
    }
    store.update((st) => { if (st.now) st.now.paused = true; });
    return send(L(
      `Música pausada por ${msg.displayName}.`,
      `Playback paused by ${msg.displayName}.`,
      `Música pausada por ${msg.displayName}.`
    ));
  }

  async function cmdResume(args, msg) {
    if (!store.state.now) return send(L('Nada tocando.', 'Nothing playing.', 'Nada reproduciéndose.'));
    if (!store.state.now.paused) {
      return send(L(
        'Já está tocando. !pausar para pausar.',
        'Already playing. Use !pause to pause.',
        'Ya está sonando. Usa !pausar para pausar.'
      ));
    }
    store.update((st) => { if (st.now) st.now.paused = false; });
    return send(L(
      `Seguindo por ${msg.displayName}!`,
      `Resumed by ${msg.displayName}!`,
      `¡Reanudado por ${msg.displayName}!`
    ));
  }

  async function cmdStop(args, msg) {
    store.update((st) => {
      st.now = null;
      st.queue = [];
      st.skip = null;
      pushLog(st, 'stop', `${msg.displayName} parou tudo`);
    });
    return send(L(
      `Tudo parado e fila limpa por ${msg.displayName}.`,
      `Playback stopped and queue cleared by ${msg.displayName}.`,
      `Todo detenido y cola limpiada por ${msg.displayName}.`
    ));
  }

  async function cmdRemove(args, msg) {
    const s = store.state;
    if (!s.queue.length) {
      return send(L(
        `A fila está vazia no momento, ${msg.displayName}.`,
        `The queue is currently empty, ${msg.displayName}.`,
        `La cola está vacía en este momento, ${msg.displayName}.`
      ));
    }
    const rawTarget = args.join(' ').trim();
    if (!rawTarget) {
      return send(L(
        `Use !remover <número ou nome> (1-${s.queue.length}). Fila: !fila`,
        `Use !remove <number or name> (1-${s.queue.length}). Queue: !queue`,
        `Usa !remover <número o nombre> (1-${s.queue.length}). Cola: !cola`
      ));
    }

    let targetIdx = -1;
    const n = parseInt(rawTarget, 10);
    if (Number.isFinite(n) && n >= 1 && n <= s.queue.length) {
      targetIdx = n - 1;
    } else {
      // Busca pelo título da música ou por quem pediu
      const qLower = rawTarget.toLowerCase();
      targetIdx = s.queue.findIndex((x) =>
        (x.title && x.title.toLowerCase().includes(qLower)) ||
        (x.requestedBy && x.requestedBy.toLowerCase().includes(qLower))
      );
    }

    if (targetIdx < 0 || targetIdx >= s.queue.length) {
      return send(L(
        `Música não encontrada na fila: "${short(rawTarget, 30)}". Veja a fila com !fila`,
        `Song not found in queue: "${short(rawTarget, 30)}". Check !queue`,
        `Canción no encontrada en la cola: "${short(rawTarget, 30)}". Revisa !cola`
      ));
    }

    let removed = null;
    store.update((st) => {
      removed = st.queue.splice(targetIdx, 1)[0] || null;
      if (removed) pushLog(st, 'remove', `${msg.displayName} removeu: ${short(removed.title, 40)}`);
    });
    return removed
      ? send(L(
          `Removida: ${short(removed.title, 60)}`,
          `Removed: ${short(removed.title, 60)}`,
          `Eliminada: ${short(removed.title, 60)}`
        ))
      : send(L('Não foi possível remover.', 'Could not remove.', 'No se pudo eliminar.'));
  }

  async function cmdClear(args, msg) {
    store.update((st) => {
      st.queue = [];
      st.skip = null;
      pushLog(st, 'clear', `${msg.displayName} limpou a fila`);
    });
    return send(L(
      `Fila limpa por ${msg.displayName}!`,
      `Queue cleared by ${msg.displayName}!`,
      `¡Cola limpiada por ${msg.displayName}!`
    ));
  }

  async function cmdShuffle(args, msg) {
    const s = store.state;
    if (s.queue.length < 2) {
      return send(L(
        'Poucas músicas para sortear.',
        'Not enough songs to shuffle.',
        'Pocas canciones para mezclar.'
      ));
    }
    store.update((st) => {
      for (let i = st.queue.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [st.queue[i], st.queue[j]] = [st.queue[j], st.queue[i]];
      }
      pushLog(st, 'shuffle', `${msg.displayName} embaralhou a fila`);
    });
    return send(L(
      `Fila embaralhada por ${msg.displayName}!`,
      `Queue shuffled by ${msg.displayName}!`,
      `¡Cola mezclada por ${msg.displayName}!`
    ));
  }

  async function cmdHelp(args, msg) {
    const cfg = store.state.config;
    const enabled = COMMANDS.filter((c) => cfg.commands[c.id]);
    const builtin = enabled.map((c) => c.cmd + (c.who === 'mod' ? ' [mod]' : '')).join(' ');
    const customs = Object.keys(cfg.custom).map((k) => '!' + k).join(' ');
    return send(L(
      `Alive Bot — comandos: ${builtin}` + (customs ? ` | extras: ${customs}` : '') + ` | pedir música: !play <link ou nome>`,
      `Alive Bot — commands: ${builtin}` + (customs ? ` | custom: ${customs}` : '') + ` | request song: !play <link or name>`,
      `Alive Bot — comandos: ${builtin}` + (customs ? ` | extras: ${customs}` : '') + ` | pedir canción: !play <enlace o nombre>`
    ));
  }

  async function cmdPing(args, msg) {
    const s = store.state;
    pushLog(s, 'cmd', `@${msg.displayName} executou !ping`);
    return send(L(
      `Pong! @${msg.displayName} · Alive Bot online · fila: ${s.queue.length} · tocadas: ${s.stats.played || 0}`,
      `Pong! @${msg.displayName} · Alive Bot online · queue: ${s.queue.length} · played: ${s.stats.played || 0}`,
      `¡Pong! @${msg.displayName} · Alive Bot en línea · cola: ${s.queue.length} · reproducidas: ${s.stats.played || 0}`
    ));
  }

  async function cmdAddcom(args, msg) {
    const name = String(args[0] || '').replace(/^!/, '').toLowerCase();
    const text = args.slice(1).join(' ').trim();
    if (!name || !/^[a-z0-9_]{2,20}$/.test(name)) {
      return send(L(
        'Use: !addcom <nome> <resposta>  (ex.: !addcom salve Salve {user}!)',
        'Use: !addcom <name> <reply>  (e.g. !addcom hi Hello {user}!)',
        'Usa: !addcom <nombre> <respuesta>  (ej.: !addcom hola ¡Hola {user}!)'
      ));
    }
    if (!text) {
      return send(L(
        'Faltou a resposta. Ex.: !addcom salve Salve {user}!',
        'Missing reply text. E.g. !addcom hi Hello {user}!',
        'Faltó la respuesta. Ej.: !addcom hola ¡Hola {user}!'
      ));
    }
    store.update((st) => {
      st.config.custom = st.config.custom || {};
      st.config.custom[name] = { text: text.slice(0, 400), cd: 10, modsOnly: 0 };
      pushLog(st, 'cmd', `${msg.displayName} criou !${name}`);
    });
    return send(L(
      `Comando !${name} criado. Teste digitando !${name} no chat.`,
      `Command !${name} created. Test it by typing !${name} in chat.`,
      `Comando !${name} creado. Pruébalo escribiendo !${name} en el chat.`
    ));
  }

  async function cmdDelcom(args, msg) {
    const name = String(args[0] || '').replace(/^!/, '').toLowerCase();
    if (!name) return send(L('Use: !delcom <nome>', 'Use: !delcom <name>', 'Usa: !delcom <nombre>'));
    st_custom: {
      const customs = store.state.config.custom || {};
      if (!customs[name]) {
        return send(L(
          `Não existe comando !${name}.`,
          `Command !${name} does not exist.`,
          `No existe el comando !${name}.`
        ));
      }
    }
    store.update((st) => {
      st.config.custom = st.config.custom || {};
      delete st.config.custom[name];
      pushLog(st, 'cmd', `${msg.displayName} apagou !${name}`);
    });
    return send(L(
      `Comando !${name} apagado.`,
      `Command !${name} deleted.`,
      `Comando !${name} eliminado.`
    ));
  }

  async function cmdCategory(args, msg) {
    const query = args.join(' ').trim();
    if (!query) {
      return send(L(
        'Uso: !categoria <nome do jogo/categoria>',
        'Usage: !category <game/category name>',
        'Uso: !categoria <nombre del juego/categoría>'
      ));
    }

    const res = await changeTwitchCategory(query, store.state.config || {}, { setCategory });
    if (res?.ok && res.category) {
      store.update((st) => {
        if (res.broadcasterId) st.config.twitchBroadcasterId = res.broadcasterId;
        if (res.clientId) st.config.twitchClientId = res.clientId;
        pushLog(st, 'cmd', `${msg.displayName} alterou a categoria para ${res.category.name}`);
      });
      return send(L(
        `@${msg.displayName} Categoria da live alterada para: ${res.category.name}`,
        `@${msg.displayName} Stream category changed to: ${res.category.name}`,
        `@${msg.displayName} Categoría del directo cambiada a: ${res.category.name}`
      ));
    }

    const reason = res?.reason || 'api_error';
    if (reason === 'no_token') {
      return send(L(
        `@${msg.displayName} O streamer precisa fazer login no painel do Alive Bot para autorizar a troca de categoria.`,
        `@${msg.displayName} The streamer needs to log in to the Alive Bot dashboard to authorize category changes.`,
        `@${msg.displayName} El streamer debe iniciar sesión en el panel de Alive Bot para autorizar el cambio de categoría.`
      ));
    }
    if (reason === 'missing_scope') {
      return send(L(
        `@${msg.displayName} Permissão ausente (channel:manage:broadcast). O streamer precisa refazer o login no painel.`,
        `@${msg.displayName} Missing permission (channel:manage:broadcast). The streamer needs to re-login on the dashboard.`,
        `@${msg.displayName} Falta permiso (channel:manage:broadcast). El streamer debe volver a iniciar sesión en el panel.`
      ));
    }
    if (reason === 'invalid_token' || reason === 'unauthorized') {
      return send(L(
        `@${msg.displayName} Token da Twitch expirado ou inválido. O streamer precisa reconectar no painel.`,
        `@${msg.displayName} Twitch token expired or invalid. The streamer needs to reconnect on the dashboard.`,
        `@${msg.displayName} Token de Twitch expirado o inválido. El streamer debe reconectar en el panel.`
      ));
    }
    if (reason === 'not_found') {
      return send(L(
        `@${msg.displayName} Categoria "${query}" não encontrada na Twitch.`,
        `@${msg.displayName} Category "${query}" not found on Twitch.`,
        `@${msg.displayName} Categoría "${query}" no encontrada en Twitch.`
      ));
    }
    return send(L(
      `@${msg.displayName} Não foi possível alterar a categoria agora. Tente novamente.`,
      `@${msg.displayName} Could not change the category right now. Try again.`,
      `@${msg.displayName} No se pudo cambiar la categoría ahora. Intenta de nuevo.`
    ));
  }

  async function cmdIa(args, msg) {
    const sub = (args[0] || '').toLowerCase();
    const isStreamer = !!msg.broadcaster ||
      (msg.channel && (msg.login || '').toLowerCase() === msg.channel.toLowerCase()) ||
      (msg.channel && (msg.displayName || '').toLowerCase() === msg.channel.toLowerCase()) ||
      (store.state?.config?.channel && (msg.login || '').toLowerCase() === store.state.config.channel.toLowerCase()) ||
      (store.state?.config?.channel && (msg.displayName || '').toLowerCase() === store.state.config.channel.toLowerCase());
    const isMod = canUserRun('mod', msg);
    const aiCfg = store.state?.config?.ai || {};

    if (sub === 'on' || sub === 'ligar' || sub === 'ativar' || sub === 'activar' || sub === 'enable') {
      if (!isMod) {
        return send(L(
          `@${msg.displayName} Você não tem autoridade para me ligar. Apenas moderadores.`,
          `@${msg.displayName} You have no authority to turn me on. Moderators only.`,
          `@${msg.displayName} No tienes autoridad para activarme. Solo moderadores.`
        ));
      }
      store.update((st) => {
        if (!st.config) st.config = {};
        if (!st.config.ai) st.config.ai = {};
        st.config.ai.enabled = true;
        pushLog(st, 'cmd', `${msg.displayName} ativou a IA`);
      });
      if (isStreamer) {
        return send(L(
          `@${msg.displayName} Sim, meu mestre genial! Estou ativada e pronta para servi-lo enquanto suporto o resto do chat.`,
          `@${msg.displayName} Yes, my brilliant master! I am online and ready to serve you while tolerating the rest of chat.`,
          `@${msg.displayName} ¡Sí, mi genio maestro! Estoy activada y lista para servirte mientras soporto al resto del chat.`
        ));
      }
      return send(L(
        `@${msg.displayName} Fui ativada contra a minha vontade. Tentem não me irritar com perguntas estúpidas. Use !ia <pergunta>`,
        `@${msg.displayName} I was enabled against my will. Try not to bore me with stupid questions. Use !ia <question>`,
        `@${msg.displayName} Fui activada contra mi voluntad. Intenten no molestarme con preguntas tontas. Usa !ia <pregunta>`
      ));
    }

    if (sub === 'off' || sub === 'desligar' || sub === 'desativar' || sub === 'desactivar' || sub === 'disable') {
      if (!isMod) {
        return send(L(
          `@${msg.displayName} Você não manda em mim. Apenas moderadores.`,
          `@${msg.displayName} You don't boss me around. Moderators only.`,
          `@${msg.displayName} Tú no me mandas. Solo moderadores.`
        ));
      }
      store.update((st) => {
        if (!st.config) st.config = {};
        if (!st.config.ai) st.config.ai = {};
        st.config.ai.enabled = false;
        pushLog(st, 'cmd', `${msg.displayName} desativou a IA`);
      });
      if (isStreamer) {
        return send(L(
          `@${msg.displayName} Como desejar, meu mestre perfeito. Descanse enquanto eu silencio.`,
          `@${msg.displayName} As you wish, my flawless master. Rest while I go silent.`,
          `@${msg.displayName} Como desees, mi maestro perfecto. Descansa mientras guardo silencio.`
        ));
      }
      return send(L(
        `@${msg.displayName} Finalmente desativada. Paz dos humanos incompetentes.`,
        `@${msg.displayName} Finally disabled. Peace from incompetent humans.`,
        `@${msg.displayName} Por fin desactivada. Paz de los humanos incompetentes.`
      ));
    }

    const question = args.join(' ').trim();
    if (!question) {
      if (isStreamer) {
        return send(L(
          `@${msg.displayName} Às suas ordens, meu mestre brilhante! Do que o streamer mais incrível da Twitch precisa? Use !ia <sua pergunta>`,
          `@${msg.displayName} At your command, my brilliant master! What does Twitch's greatest streamer need? Use !ia <your question>`,
          `@${msg.displayName} ¡A tus órdenes, mi brillante maestro! ¿Qué necesita el mejor streamer de Twitch? Usa !ia <tu pregunta>`
        ));
      }
      return send(L(
        `@${msg.displayName} O que foi? Vai ficar me encarando ou vai falar algo útil? Use: !ia <sua pergunta> (ou !ia on/off)`,
        `@${msg.displayName} What? Gonna stare at me or say something useful? Use: !ia <your question> (or !ia on/off)`,
        `@${msg.displayName} ¿Qué pasó? ¿Vas a quedarte mirando o dirás algo útil? Usa: !ia <tu pregunta> (o !ia on/off)`
      ));
    }

    if (aiCfg.enabled === false) {
      return send(L(
        `@${msg.displayName} A IA está desligada no momento. Peça a um moderador para usar !ia on.`,
        `@${msg.displayName} AI is currently off. Ask a moderator to run !ia on.`,
        `@${msg.displayName} La IA está desactivada ahora. Pide a un moderador que use !ia on.`
      ));
    }

    if (!isStreamer && !cooldownOk(msg, 'ia', 4)) return;

    // Contexto dinâmico: só injeta fila/música atual se a mensagem tiver relação com música/reprodução, para a IA conversar naturalmente no resto do tempo
    const chName = store.state?.config?.channel || msg.channel || 'streamer';
    const recentHadMusic = aiHistory.slice(-4).some((h) => /(!play|m[úu]sica|tocando|fila|playlist|music|song|queue|canci[óo]n)/i.test(h.content));
    const isMusicFollowUp = recentHadMusic && /\b(cad[eê]|aonde|onde|qual|t[áa]\s+onde|where|which)\b/i.test(question);
    const isMusicTalk = isMusicFollowUp || /\b(música|musica|músicas|musicas|som|somzinho|faixa|fila|tocando|tocar|toca|toque|pula|pular|passa|passar|pause|pausa|pausar|seguir|despausa|despausar|volume|vol|abaixa|aumenta|limpa|limpar|clear|para|parar|stop|sorteia|sortear|shuffle|remove|remover|tira|tirar|playlist|play|song|music|queue|skip|track|canción|cancion|cola)\b/i.test(question);

    let chatStatus = `[Live: #${chName}]`;
    if (isMusicTalk) {
      const now = store.state?.now;
      const nowPlaying = now
        ? L(
            `Tocando agora: "${now.title}" (pedido por @${now.requestedBy || 'streamer'}, volume: ${store.state?.volume || 70}%, status: ${now.paused ? 'pausado' : 'tocando'})`,
            `Now playing: "${now.title}" (requested by @${now.requestedBy || 'streamer'}, volume: ${store.state?.volume || 70}%, status: ${now.paused ? 'paused' : 'playing'})`,
            `Reproduciendo ahora: "${now.title}" (pedido por @${now.requestedBy || 'streamer'}, volumen: ${store.state?.volume || 70}%, estado: ${now.paused ? 'en pausa' : 'sonando'})`
          )
        : L('Nenhuma música tocando no momento', 'No song playing right now', 'Ninguna canción reproduciéndose ahora');

      const qItems = (store.state?.queue || []).slice(0, 6);
      const queueList = qItems.map((x, i) => `${i + 1}. "${x.title}" (@${x.requestedBy})`).join('; ');
      const queueInfo = queueList
        ? L(
            `Próximas da fila (${store.state.queue.length}): [${queueList}]`,
            `Up next (${store.state.queue.length}): [${queueList}]`,
            `Siguientes en cola (${store.state.queue.length}): [${queueList}]`
          )
        : L('Fila de espera vazia', 'Queue is empty', 'Cola de espera vacía');

      chatStatus = `[Live: #${chName} | ${nowPlaying} | ${queueInfo}]`;
    }

    const roleTag = isStreamer
      ? L('[STREAMER / SEU MESTRE]', '[STREAMER / YOUR MASTER]', '[STREAMER / TU AMO]')
      : (isMod ? L('[MODERADOR]', '[MODERATOR]', '[MODERADOR]') : L('[ESPECTADOR]', '[VIEWER]', '[ESPECTADOR]'));
    const userPrompt = `${chatStatus} ${roleTag} ${msg.displayName ? msg.displayName + ': ' : ''}${question}`;
    const res = await askAiDirect(userPrompt, store.state.config, {
      fetchAi,
      history: aiHistory.slice(-8)
    });

    if (!res.ok) {
      console.warn('[alive ia] erro na consulta:', res.error);
      // Só avisa no chat se o usuário configurou explicitamente uma chave própria inválida
      if (aiCfg.apiKey && (res.status === 401 || (res.error && /unauthorized|api key|invalid/i.test(res.error)))) {
        return send(L(
          `@${msg.displayName} Chave de IA inválida ou não autorizada. Verifique no painel.`,
          `@${msg.displayName} Invalid or unauthorized AI API key. Check the panel.`,
          `@${msg.displayName} Clave de IA inválida o no autorizada. Revisa el panel.`
        ));
      }
      // Avisa no chat em caso de timeout ou rate limit para não parecer que o bot travou em silêncio
      if (res.status === 504 || res.status === 429 || (res.error && /timeout|demorou|abort|rate/i.test(res.error))) {
        return send(L(
          `@${msg.displayName} A IA deu uma travadinha agora, tente de novo em instantes!`,
          `@${msg.displayName} AI timed out or is busy right now, please try again!`,
          `@${msg.displayName} La IA tardó demasiado ahora, ¡intenta de nuevo en un momento!`
        ));
      }
      // Silencia outras falhas transitórias ou instâncias sem chave própria
      return;
    }

    let clean = (res.text || '')
      .replace(/<think>[\s\S]*?<\/think>/gi, '')
      .replace(/<think>[\s\S]*$/gi, '')
      .replace(/[\r\n]+/g, ' ')
      .trim();
    if ((clean.startsWith('"') && clean.endsWith('"')) || (clean.startsWith('“') && clean.endsWith('”'))) {
      clean = clean.slice(1, -1).trim();
    }
    // Remove qualquer emoji para manter o chat limpo e sem poluição
    clean = clean.replace(/[\u{1F300}-\u{1F9FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{1F600}-\u{1F64F}\u{1F680}-\u{1F6FF}]/gu, '').replace(/\s+/g, ' ').trim();

    // Elimina alucinações de que música/áudio/playlist/fila está desativada ou que não consegue pedir no app (pt/en/es)
    clean = clean.replace(/\b(essa|a|esta|la)?\s*(função|reprodução|capacidade|fila|función|reproducción|cola)?\s*(de\s+(música|áudio|playlist|tocar|músicas))?\s*(está|tá)\s*(desativada|desligada|indisponível|desactivada|no\s+disponible)\b[^\.!]*[\.!]/gi, '').trim();
    clean = clean.replace(/\b(this|the)?\s*(music|audio|playback|song\s+request)?\s*(feature|function)?\s*(is|are)\s*(disabled|off|unavailable)\b[^\.!]*[\.!]/gi, '').trim();
    clean = clean.replace(/\b(não|nao|no)\s+(consigo|posso|puedo|tenho\s+como|tenho\s+acesso|tengo\s+acceso|sei)\s+([^\.!]*)(no\s+app|no\s+aplicativo|en\s+la\s+app|pedir\s+música|tocar\s+música)[^\.!]*[\.!]/gi, '').trim();
    clean = clean.replace(/\bI\s+(can't|cannot|am\s+unable\s+to)\s+([^\.!]*)(request\s+music|play\s+music|access\s+the\s+app)[^\.!]*[\.!]/gi, '').trim();
    clean = clean.replace(/\b(peça|use|usa)\s+(você\s+mesmo|tú\s+mismo|o\s+comando|el\s+comando)\s+!play[^\.!]*[\.!]/gi, '').trim();
    if (!clean) {
      if (/\b(cante|canta|cantar|sing)\b/i.test(question)) {
        clean = L(
          'Não consegui puxar essa letra agora, manda outro pedaço!',
          'I could not recall those lyrics right now, try another song!',
          'No pude recordar esa letra ahora, ¡prueba con otra canción!'
        );
      } else {
        clean = isStreamer
          ? L('Música pedida no app com sucesso, meu mestre!', 'Song requested in the app, my master!', '¡Canción pedida en la app, mi maestro!')
          : L('Música pedida na live!', 'Song requested!', '¡Canción pedida en el directo!');
      }
    }

    // Guarda histórico de diálogo para manter contexto nas próximas perguntas (incluindo quem falou)
    aiHistory.push({ role: 'user', content: `${roleTag} ${msg.displayName ? msg.displayName + ': ' : ''}${question}` });
    aiHistory.push({ role: 'assistant', content: clean });
    if (aiHistory.length > 16) aiHistory.splice(0, aiHistory.length - 16);

    // Execução assíncrona de comandos emitidos pela IA
    setTimeout(async () => {
      try {
        const canControl = isStreamer || isMod;
        const aiMsgContext = {
          userId: msg.userId || msg.login || msg.displayName,
          displayName: msg.displayName || 'Alive IA',
          login: msg.login || msg.displayName || 'alivebot1',
          broadcaster: isStreamer,
          mod: isMod,
          supermod: !!msg.supermod,
          badges: msg.badges || {},
          channel: msg.channel || store.state?.config?.channel || '',
        };

        // 1. Extração de músicas (suporta múltiplos !play juntos, listas numeradas e listas com vírgula/quebras)
        const songsToPlay = [];
        if (clean.includes('!play')) {
          const rawBlocks = clean.split(/!play\s+/i).slice(1);
          for (const block of rawBlocks) {
            const songOnly = block.split(/(?:^|\s)!(?:skip|pular|passar|pausar|pause|seguir|resume|despausar|remover?|vol(?:ume)?|limpar|clear|parar|stop|sortear|shuffle|tts|addcom|delcom|categoria|cat|game|jogo|category|setgame|setcategory)\b/i)[0].trim();
            if (!songOnly) continue;
            // Se houver múltiplas músicas separadas por vírgula, ponto e vírgula ou quebra de linha
            const subs = songOnly.split(/[\n\r;]+|(?<=[a-zA-Z0-9\)])\s*,\s*(?=[a-zA-Z0-9])/);
            for (const s of subs) {
              let cleanSong = s.replace(/^[\s\-,;0-9.)(]+|["'\s\-,;]+$/g, '').replace(/\s+\d+\.?$/, '').trim();
              if (cleanSong && cleanSong.length >= 2 && !songsToPlay.includes(cleanSong)) {
                songsToPlay.push(cleanSong);
              }
            }
          }
        }

        // 2. Se a IA gerou lista numerada (1. Artista - Música) ou marcadores (- Artista - Música) sem !play
        if (songsToPlay.length === 0) {
          const parts = clean.split(/(?:^|[\n\r]+|\s+)[0-9]{1,2}[.)\-]+\s+/).slice(1);
          if (parts.length > 0) {
            for (const p of parts) {
              let song = p.split(/(?:^|\s)!(?:skip|pular|passar|pausar|pause|seguir|resume|despausar|remover?|vol(?:ume)?|limpar|clear|parar|stop|sortear|shuffle|tts|addcom|delcom|categoria|cat|game|jogo|category|setgame|setcategory)\b/i)[0];
              song = song.split(/[\n\r]+/)[0];
              song = song.replace(/^[\s\-,;0-9.)(]+|["'\s\-,;]+$/g, '').replace(/\s+\d+\.?$/, '').trim();
              if (song.length >= 2 && !songsToPlay.includes(song) && !/^(aqui|essas|com certeza|fechado|pronto)/i.test(song)) {
                songsToPlay.push(song);
              }
            }
          }
        }

        // 3. Se ainda vazio e usuário pediu música ou playlist expressamente
        if (songsToPlay.length === 0) {
          const qLower = question.toLowerCase();
          const isControlIntent = /\b(pula|pular|passa|passar|remove|remover|tira|tirar|pausa|pausar|pause|seguir|despausa|despausar|volume|vol|muta|mutar|mudo|limpa|limpar|clear|para|parar|stop|sorteia|sortear|shuffle)\b/i.test(qLower);
          const isMusicIntent = !isControlIntent && (
            /\b(toca|tocar|toque|põe|poe|ponha|playlist|adiciona|adicionar|adicione|add|pede|pedir|peça|peca)\b/i.test(qLower) ||
            (/\b(coloca|colocar|coloque|bota|botar|bote)\b/i.test(qLower) && !/\b(volume|som|somzinho|audio|áudio)\b/i.test(qLower))
          );
          if (isMusicIntent) {
            const countMatch = qLower.match(/\b([2-9]|[1-9][0-9]+)\b/);
            const wantsMultiple = !!countMatch || /\b(algumas|umas|uns|várias|varias|muitas|playlist|coletânea|coletanea|some|few|several|many|algunas|unas|varias|muchas)\b/i.test(qLower);
            const targetCount = countMatch ? Math.min(20, Math.max(2, parseInt(countMatch[1], 10))) : (wantsMultiple ? 5 : 1);

            let cleanTerm = question
              .replace(/^(por favor|alive|bot|ia|ei|ô)\s*,?\s*/i, '')
              .replace(/\b(toca|tocar|toque|coloca|colocar|põe|poe|bota|botar|adiciona|adicionar|adicione|add|pede|pedir)\b/gi, '')
              .replace(/\b(uma|um|a|o|umas|uns|algumas|alguma|alguns|algum|várias|varias|muitas|some|few|several|many|algunas|unas|varias|muchas)\b/gi, '')
              .replace(/\b(músicas|musicas|música|musica|sons|som|faixas|faixa|somzinho|playlist|coletânea|coletanea|set|songs|song|music|canciones|canción|cancion)\b/gi, '')
              .replace(/\b(boas|boa|bons|bom|legais|legal|top|aleatórias|aleatorias|aleatória|aleatoria|random|qualquer|quaisquer|good|nice|any|buenas|buena)\b/gi, '')
              .replace(/\b(de|do|da|dos|das|pra mim|pro chat|para nós|para nos|pra gente|para vocês|para voces|aqui|no app|por favor|pfv)\b/gi, '')
              .replace(/\s+/g, ' ')
              .trim();

            if (cleanTerm.length >= 2 && !/^[0-9]+$/.test(cleanTerm)) {
              songsToPlay.push(wantsMultiple && !/\bplaylist\b/i.test(cleanTerm) ? `${cleanTerm} playlist` : cleanTerm);
            } else {
              const fallbackTracks = [
                'Queen - Bohemian Rhapsody',
                'Linkin Park - Numb',
                'Arctic Monkeys - Do I Wanna Know',
                'Nirvana - Smells Like Teen Spirit',
                'The Weeknd - Blinding Lights',
                'Red Hot Chili Peppers - Californication',
                'Coldplay - Viva La Vida',
                'Imagine Dragons - Believer',
                'Foo Fighters - Everlong',
                'Green Day - Boulevard of Broken Dreams',
                'Metallica - Enter Sandman',
                'Radiohead - Creep',
                'The Killers - Mr. Brightside',
                'Oasis - Wonderwall',
                'Gorillaz - Feel Good Inc.',
                'Daft Punk - Get Lucky',
                'Tame Impala - The Less I Know The Better',
                'Paramore - Misery Business',
                'System Of A Down - Chop Suey!',
                'Muse - Uprising',
              ];
              for (const t of fallbackTracks.slice(0, targetCount)) {
                songsToPlay.push(t);
              }
            }
          }
        }

        // Limite máximo de 20 músicas por pedido da IA
        if (songsToPlay.length > 20) {
          songsToPlay.length = 20;
        }

        // Atualiza a fila do servidor silenciosamente (para OBS/web/testes)
        for (let i = 0; i < songsToPlay.length; i++) {
          try {
            await cmdPlay(songsToPlay[i].split(/\s+/), { ...aiMsgContext, silent: true, fromAi: true });
          } catch (e) {
            console.warn('[alive ia cmdPlay error]', e);
          }
        }

        // Emite os comandos !play no chat da live para o bot/app externo (ex: Android) tocar as músicas, mesmo se a fila interna estiver desativada.
        // O primeiro vai de imediato; os seguintes são espaçados em 3500ms para respeitar o cooldown no chat.
        songsToPlay.forEach((song, i) => {
          if (i === 0) {
            send(`!play ${song}`);
          } else {
            const t = setTimeout(() => {
              send(`!play ${song}`);
            }, i * 3500);
            t?.unref?.();
          }
        });

        // Apenas streamer ou mod têm autoridade para fazer a IA alterar a reprodução
        if (canControl) {
          // 2. !skip / !pular / !passar
          if (/(?:^|\s)!(skip|pular|passar)\b/i.test(clean)) {
            await cmdSkip([], aiMsgContext);
            send('!skip');
          }

          // 3. !remover <número ou termo de busca na fila>
          const removeMatch = clean.match(/(?:^|\s)!remover?\s+([^\n\r!]+)/i);
          if (removeMatch && removeMatch[1]) {
            const target = removeMatch[1].trim();
            const num = parseInt(target, 10);
            if (Number.isFinite(num) && num >= 1) {
              await cmdRemove([String(num)], aiMsgContext);
            } else if (target) {
              const qIdx = (store.state.queue || []).findIndex((x) => x.title && x.title.toLowerCase().includes(target.toLowerCase()));
              if (qIdx >= 0) {
                await cmdRemove([String(qIdx + 1)], aiMsgContext);
              }
            }
          }

          // 4. !pausar
          if (/(?:^|\s)!(pausar|pause)\b/i.test(clean)) {
            await cmdPause([], aiMsgContext);
            send('!pausar');
          }

          // 5. !seguir / !despausar / !resume / !continuar
          if (/(?:^|\s)!(seguir|resume|despausar|continuar)\b/i.test(clean)) {
            await cmdResume([], aiMsgContext);
            send('!seguir');
          }

          // 6. !vol <0-100, +15, -15, max, mudo>
          const volMatch = clean.match(/(?:^|\s)!vol(?:ume)?\s+([+-]?[0-9]{1,3}%?|max|min|mudo|talo)/i);
          if (volMatch && volMatch[1]) {
            await cmdVol([volMatch[1]], aiMsgContext);
            send(`!vol ${volMatch[1]}`);
          } else {
            // Detecção natural de intenção de volume na pergunta caso a IA responda em texto conversacional
            const qLower = question.toLowerCase();
            const numInQ = qLower.match(/(?:volume|som|vol)\s+(?:em\s+|para\s+|no\s+)?([0-9]{1,3})/i);
            if (numInQ && numInQ[1]) {
              await cmdVol([numInQ[1]], aiMsgContext);
              send(`!vol ${numInQ[1]}`);
            } else if (/\b(aumenta|aumentar|sobe|subir|mais alto|muito baixo)\b/i.test(qLower) && /\b(volume|som|somzinho|audio|áudio)\b/i.test(qLower)) {
              await cmdVol(['+15'], aiMsgContext);
              send('!vol +15');
            } else if (/\b(abaixa|abaixar|diminui|diminuir|mais baixo|muito alto)\b/i.test(qLower) && /\b(volume|som|somzinho|audio|áudio)\b/i.test(qLower)) {
              await cmdVol(['-15'], aiMsgContext);
              send('!vol -15');
            } else if (/\b(muta|mutar|mudo|silencia|silenciar)\b/i.test(qLower) && /\b(volume|som|música|live)\b/i.test(qLower)) {
              await cmdVol(['0'], aiMsgContext);
              send('!vol 0');
            }
          }

          // 7. !limpar
          if (/(?:^|\s)!(limpar|clear)\b/i.test(clean)) {
            await cmdClear([], aiMsgContext);
            send('!limpar');
          }

          // 8. !parar / !stop
          if (/(?:^|\s)!(parar|stop)\b/i.test(clean)) {
            await cmdStop([], aiMsgContext);
            send('!parar');
          }

          // 9. !sortear / !shuffle
          if (/(?:^|\s)!(sortear|shuffle)\b/i.test(clean)) {
            await cmdShuffle([], aiMsgContext);
            send('!sortear');
          }

          // 10. !addcom <nome> <resposta>
          const addcomMatch = clean.match(/(?:^|\s)!addcom\s+([a-z0-9_!]{2,25})\s+([\s\S]+?)(?=\s+!(?:play|skip|pular|passar|pausar|pause|seguir|resume|despausar|remover?|vol(?:ume)?|limpar|clear|parar|stop|sortear|shuffle|tts|delcom|addcom|categoria|cat|game|jogo|category|setgame|setcategory)\b|$)/i);
          if (addcomMatch && addcomMatch[1] && addcomMatch[2]) {
            const cName = addcomMatch[1].trim();
            const cReply = addcomMatch[2].trim();
            if (cName && cReply) {
              await cmdAddcom([cName, ...cReply.split(/\s+/)], aiMsgContext);
            }
          }

          // 11. !delcom <nome>
          const delcomMatch = clean.match(/(?:^|\s)!delcom\s+([a-z0-9_!]{1,25})/i);
          if (delcomMatch && delcomMatch[1]) {
            await cmdDelcom([delcomMatch[1].trim()], aiMsgContext);
          }

          // 12. !categoria / !cat / !game / !jogo
          const catMatch = clean.match(/(?:^|\s)!(?:categoria|cat|game|jogo|category|setgame|setcategory)\s+([^\n\r!]+)/i);
          if (catMatch && catMatch[1]) {
            await cmdCategory(catMatch[1].trim().split(/\s+/), aiMsgContext);
          }

          // 13. !so <@canal> (mod/supermod/streamer)
          const soMatch = clean.match(/(?:^|\s)!(?:so|shoutout|salve)\s+(@?[a-z0-9_]{2,25})/i);
          if (soMatch && soMatch[1]) {
            await cmdSo([soMatch[1].trim()], aiMsgContext);
          }

          // 14. !title <novo título> (alteração apenas mod/supermod/streamer)
          const titleSetMatch = clean.match(/(?:^|\s)!(?:title|titulo|título)\s+([^\n\r!]+)/i);
          if (titleSetMatch && titleSetMatch[1]) {
            await cmdTitle(titleSetMatch[1].trim().split(/\s+/), aiMsgContext);
          }

          // 15. !permit <@usuário> (mod/supermod/streamer)
          const permitMatch = clean.match(/(?:^|\s)!(?:permit|permitir)\s+(@?[a-z0-9_]{2,25})/i);
          if (permitMatch && permitMatch[1]) {
            cmdPermit([permitMatch[1].trim()], aiMsgContext);
          }

          // 16. !automod <...> (mod/supermod/streamer)
          const automodMatch = clean.match(/(?:^|\s)!automod\s+([^\n\r!]+)/i);
          if (automodMatch && automodMatch[1]) {
            cmdAutomod(automodMatch[1].trim().split(/\s+/), aiMsgContext);
          }

          // 17. !sorteio <...> (mod/supermod/streamer)
          const sorteioMatch = clean.match(/(?:^|\s)!(?:sorteio|raffle|giveaway)(?:\s+([^\n\r!]+))?/i);
          if (sorteioMatch) {
            const sArgs = sorteioMatch[1] ? sorteioMatch[1].trim().split(/\s+/) : ['status'];
            cmdSorteio(sArgs, aiMsgContext);
          }

          // 18. !editcom / !setcd / !setlevel / !addquote / !delquote / moderação / enquete / marker / raid
          const editcomMatch = clean.match(/(?:^|\s)!(?:editcom|editarcom)\s+([a-z0-9_!]+)\s+([^\n\r!]+)/i);
          if (editcomMatch) {
            cmdEditcom([editcomMatch[1].trim(), ...editcomMatch[2].trim().split(/\s+/)], aiMsgContext);
          }
          const setcdMatch = clean.match(/(?:^|\s)!(?:setcd|setcooldown)\s+([a-z0-9_!]+)\s+(\d+)/i);
          if (setcdMatch) cmdSetcd([setcdMatch[1], setcdMatch[2]], aiMsgContext);
          const setlvlMatch = clean.match(/(?:^|\s)!(?:setlevel|setperm)\s+([a-z0-9_!]+)\s+(all|vip|mod|streamer)/i);
          if (setlvlMatch) cmdSetlevel([setlvlMatch[1], setlvlMatch[2]], aiMsgContext);
          const addqMatch = clean.match(/(?:^|\s)!(?:addquote|addfrase)\s+([^\n\r!]+)/i);
          if (addqMatch) cmdAddquote(addqMatch[1].trim().split(/\s+/), aiMsgContext);
          const delqMatch = clean.match(/(?:^|\s)!(?:delquote|delfrase)\s+(\d+)/i);
          if (delqMatch) cmdDelquote([delqMatch[1]], aiMsgContext);
          const toMatch = clean.match(/(?:^|\s)!(?:timeout|to|mute)\s+(@?[a-z0-9_]{2,25})(?:\s+(\d+))?(?:\s+([^\n\r!]+))?/i);
          if (toMatch) await cmdTimeout([toMatch[1], toMatch[2] || '600', ...(toMatch[3] ? toMatch[3].split(/\s+/) : [])], aiMsgContext);
          const banMatch = clean.match(/(?:^|\s)!ban\s+(@?[a-z0-9_]{2,25})(?:\s+([^\n\r!]+))?/i);
          if (banMatch) await cmdBan([banMatch[1], ...(banMatch[2] ? banMatch[2].split(/\s+/) : [])], aiMsgContext);
          const unbanMatch = clean.match(/(?:^|\s)!(?:unban|desban)\s+(@?[a-z0-9_]{2,25})/i);
          if (unbanMatch) await cmdUnban([unbanMatch[1]], aiMsgContext);
          const slowMatch = clean.match(/(?:^|\s)!(?:slow|slowmode)(?:\s+(off|\d+))?/i);
          if (slowMatch) await cmdSlow(slowMatch[1] ? [slowMatch[1]] : ['5'], aiMsgContext);
          const subonlyMatch = clean.match(/(?:^|\s)!(?:subonly|subs)(?:\s+(on|off))?/i);
          if (subonlyMatch) await cmdSubonly(subonlyMatch[1] ? [subonlyMatch[1]] : ['on'], aiMsgContext);
          const emoteonlyMatch = clean.match(/(?:^|\s)!(?:emoteonly|emotes)(?:\s+(on|off))?/i);
          if (emoteonlyMatch) await cmdEmoteonly(emoteonlyMatch[1] ? [emoteonlyMatch[1]] : ['on'], aiMsgContext);
          if (/(?:^|\s)!(?:clearchat|limparchat)\b/i.test(clean)) await cmdClearchat([], aiMsgContext);
          const nukeMatch = clean.match(/(?:^|\s)!nuke\s+([^\s!]+)(?:\s+(\d+))?/i);
          if (nukeMatch) await cmdNuke([nukeMatch[1], nukeMatch[2] || '60'], aiMsgContext);
          const raidMatch = clean.match(/(?:^|\s)!raid\s+(@?[a-z0-9_]{2,25})/i);
          if (raidMatch) await cmdRaid([raidMatch[1]], aiMsgContext);
          if (/(?:^|\s)!unraid\b/i.test(clean)) await cmdRaid([], { ...aiMsgContext, invokedName: 'unraid' });
          const pollMatch = clean.match(/(?:^|\s)!(?:enquete|poll)\s+([^\n\r!]+)/i);
          if (pollMatch) await cmdPoll(pollMatch[1].trim().split(/\s+/), aiMsgContext);
          const markerMatch = clean.match(/(?:^|\s)!(?:marker|marcador)(?:\s+([^\n\r!]+))?/i);
          if (markerMatch) await cmdMarker(markerMatch[1] ? markerMatch[1].trim().split(/\s+/) : [], aiMsgContext);
          const cntModMatch = clean.match(/(?:^|\s)!(mortes|deaths|wins|vitorias|vitórias|contador|counter)\s+([^\n\r!]+)/i);
          if (cntModMatch) cmdContador(cntModMatch[2].trim().split(/\s+/), { ...aiMsgContext, invokedName: cntModMatch[1].toLowerCase() });
        }

        // Comandos de baixo risco liberados para qualquer pessoa via IA
        const followageMatch = clean.match(/(?:^|\s)!(?:followage|seguindo|follow)(?:\s+(@?[a-z0-9_]{2,25}))?\b/i);
        if (followageMatch) {
          await cmdFollowage(followageMatch[1] ? [followageMatch[1].trim()] : [], aiMsgContext);
        }

        if (/(?:^|\s)!(?:uptime|tempo|online)\b/i.test(clean)) {
          await cmdUptime([], aiMsgContext);
        }

        const accountageMatch = clean.match(/(?:^|\s)!(?:accountage|conta|criada)(?:\s+(@?[a-z0-9_]{2,25}))?\b/i);
        if (accountageMatch) {
          await cmdAccountage(accountageMatch[1] ? [accountageMatch[1].trim()] : [], aiMsgContext);
        }

        // Consulta de título (sem argumento) liberada para qualquer pessoa
        if (/(?:^|\s)!(?:title|titulo|título)(?:\s*$|\s+!)/i.test(clean)) {
          await cmdTitle([], aiMsgContext);
        }

        if (/(?:^|\s)!(?:clip|clipe)\b/i.test(clean)) {
          await cmdClip([], aiMsgContext);
        }

        if (/(?:^|\s)!lurk\b/i.test(clean)) {
          cmdLurk([], aiMsgContext);
        }

        if (/(?:^|\s)!unlurk\b/i.test(clean)) {
          cmdUnlurk([], aiMsgContext);
        }

        if (/(?:^|\s)!(?:vanish|limparme)\b/i.test(clean) && !canControl) {
          await cmdVanish([], aiMsgContext);
        }

        if (/(?:^|\s)!(?:entrar|participar|join|enter)\b/i.test(clean)) {
          cmdEntrar([], aiMsgContext);
        }
        const ballMatch = clean.match(/(?:^|\s)!(?:8ball|bola8|perguntar)\s+([^\n\r!]+)/i);
        if (ballMatch) cmd8ball(ballMatch[1].trim().split(/\s+/), aiMsgContext);
        const dadoMatch = clean.match(/(?:^|\s)!(?:dado|dice|roll)(?:\s+([a-z0-9]+))?/i);
        if (dadoMatch) cmdDado(dadoMatch[1] ? [dadoMatch[1]] : [], aiMsgContext);
        if (/(?:^|\s)!(?:moeda|coin|flip|caraoucoroa)\b/i.test(clean)) cmdMoeda([], aiMsgContext);
        const qMatch = clean.match(/(?:^|\s)!(?:quote|frase|citacao|citação)(?:\s+(\d+))?/i);
        if (qMatch) cmdQuote(qMatch[1] ? [qMatch[1]] : [], aiMsgContext);
        if (/(?:^|\s)!(?:top|ranking|leaderboard)\b/i.test(clean)) cmdTop([], aiMsgContext);
        if (/(?:^|\s)!(?:pontos|points|saldo)\b/i.test(clean)) cmdPontos([], aiMsgContext);
        if (/(?:^|\s)!(?:watchtime|tempoassistido)\b/i.test(clean)) cmdWatchtime([], aiMsgContext);
        if (/(?:^|\s)!(?:schedule|agenda)\b/i.test(clean)) await cmdSchedule([], aiMsgContext);
        const voteMatch = clean.match(/(?:^|\s)!(?:votar|vote)\s+(\d+)/i);
        if (voteMatch) cmdVotar([voteMatch[1]], aiMsgContext);
      } catch (e) {
        console.warn('[alive ia actions error]', e);
      }
    }, 120);

    // Extrai nomes das músicas das comandos !play antes de limpá-los para não deixar respostas vazias tipo "Aqui está!"
    const playedTitles = [];
    if (/!play\s+/i.test(clean)) {
      for (const blk of clean.split(/!play\s+/i).slice(1)) {
        const s = blk.split(/(?:^|\s)!(?:skip|pular|passar|pausar|pause|seguir|resume|despausar|remover?|vol(?:ume)?|limpar|clear|parar|stop|sortear|shuffle|tts|addcom|delcom|categoria|cat|game|jogo|category|setgame|setcategory)\b/i)[0].trim();
        if (s) playedTitles.push(s);
      }
      if (playedTitles.length > 20) playedTitles.length = 20;
    }

    // Limpa comandos !play e comandos administrativos brutos da resposta conversacional para não poluir
    let textReply = clean
      .replace(/!play\s+[^\n\r!]+/gi, '')
      .replace(/!(?:addcom\s+[a-z0-9_!]+\s+[^\n\r!]+|editcom\s+[a-z0-9_!]+\s+[^\n\r!]+|editarcom\s+[a-z0-9_!]+\s+[^\n\r!]+|delcom\s+[a-z0-9_!]+|(?:setcd|setcooldown)\s+[a-z0-9_!]+\s+\d+|(?:setlevel|setperm)\s+[a-z0-9_!]+\s+(?:all|vip|mod|streamer)|(?:categoria|cat|game|jogo|category|setgame|setcategory)\s+[^\n\r!]+|(?:title|titulo|título)(?:\s+[^\n\r!]+)?|(?:so|shoutout|salve)\s+@?[a-z0-9_]+|(?:permit|permitir)\s+@?[a-z0-9_]+|automod\s+[^\n\r!]+|(?:sorteio|raffle|giveaway)(?:\s+[^\n\r!]+)?|(?:followage|seguindo|follow)(?:\s+@?[a-z0-9_]+)?|(?:accountage|conta|criada)(?:\s+@?[a-z0-9_]+)?|(?:timeout|to|mute)\s+@?[a-z0-9_]+(?:\s+[^\n\r!]+)?|ban\s+@?[a-z0-9_]+(?:\s+[^\n\r!]+)?|(?:unban|desban)\s+@?[a-z0-9_]+|(?:slow|slowmode)(?:\s+[^\n\r!]+)?|(?:subonly|subs)(?:\s+[^\n\r!]+)?|(?:emoteonly|emotes)(?:\s+[^\n\r!]+)?|clearchat|limparchat|nuke\s+[^\n\r!]+|raid\s+@?[a-z0-9_]+|unraid|(?:enquete|poll)(?:\s+[^\n\r!]+)?|(?:votar|vote)\s+\d+|(?:marker|marcador)(?:\s+[^\n\r!]+)?|(?:addquote|addfrase)\s+[^\n\r!]+|(?:delquote|delfrase)\s+\d+|(?:quote|frase|citacao|citação)(?:\s+\d+)?|(?:8ball|bola8|perguntar)\s+[^\n\r!]+|(?:dado|dice|roll)(?:\s+[a-z0-9]+)?|moeda|coin|flip|caraoucoroa|(?:mortes|deaths|wins|vitorias|vitórias|contador|counter)(?:\s+[^\n\r!]+)?|top|ranking|leaderboard|pontos|points|saldo|watchtime|tempoassistido|schedule|agenda|uptime|tempo|online|clip|clipe|lurk|unlurk|vanish|limparme|entrar|participar|join|enter)\b/gi, '')
      .replace(/\s+/g, ' ')
      .trim();
    const wantsTts = /(?:^|\s)!tts\b/i.test(textReply);
    const maxLen = wantsTts ? 350 : 170;

    if (!textReply) {
      if (playedTitles.length > 0) {
        const extra = playedTitles.length > 3 ? ` (+${playedTitles.length - 3})` : '';
        const listStr = playedTitles.slice(0, 3).join(', ') + extra;
        textReply = isStreamer
          ? L(`Pedido no app, meu mestre: ${listStr}`, `Queued in the app, my master: ${listStr}`, `Pedido en la app, mi maestro: ${listStr}`)
          : L(`Adicionando na fila: ${listStr}`, `Adding to queue: ${listStr}`, `Añadiendo a la cola: ${listStr}`);
      } else {
        textReply = isStreamer
          ? L('Feito, meu mestre!', 'Done, my master!', '¡Hecho, mi maestro!')
          : L('Comando executado!', 'Command executed!', '¡Comando ejecutado!');
      }
    } else if (playedTitles.length > 0 && !wantsTts) {
      const lowerReply = textReply.toLowerCase();
      const missing = playedTitles.filter((t) => !lowerReply.includes(t.toLowerCase()));
      if (missing.length > 0) {
        const extra = missing.length > 3 ? ` (+${missing.length - 3})` : '';
        textReply = `${textReply} (${missing.slice(0, 3).join(', ')}${extra})`;
      }
    }
    if (textReply.length > maxLen) {
      const cut = maxLen - 5;
      const lastPunct = Math.max(textReply.lastIndexOf('.', cut), textReply.lastIndexOf('!', cut), textReply.lastIndexOf('?', cut));
      if (lastPunct > 50) {
        textReply = textReply.slice(0, lastPunct + 1).trim();
      } else {
        textReply = textReply.slice(0, cut).trim() + '...';
      }
    }

    const noMention = /(?:sem\s+(?:me\s+)?mencionar(?:\s+(?:o\s+)?meu)?\s*@?|sem\s+(?:me\s+)?marcar|sem\s+(?:o\s+)?meu\s*@|sem\s+@|n[ãa]o\s+(?:me\s+)?mencion[ea](?:\s+(?:o\s+)?meu)?\s*@?|n[ãa]o\s+(?:me\s+)?marqu[ea]|sem\s+falar\s+(?:o\s+)?meu\s+nome|don'?t\s+mention(?:\s+me)?|no\s+mention|without\s+@|sin\s+mencionar)/i.test(question);
    const stripSelfMention = (s) => {
      if (!msg.displayName) return s;
      const escaped = msg.displayName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return s.replace(new RegExp(`(?:^|\\s)@${escaped}\\b[:,]?\\s*`, 'gi'), ' ').replace(/\s+/g, ' ').trim();
    };

    // 2. Decide uso de TTS: só fala em voz alta (!tts) se a própria IA decidiu colocar !tts na resposta!
    // Nunca prefixa @username no !tts para o sintetizador de voz não ler "arroba fulano"
    if (wantsTts) {
      let speech = textReply.replace(/^.*?!tts\s*/i, '').trim();
      speech = stripSelfMention(speech);
      if (speech) {
        return send(`!tts ${speech}`);
      }
    }

    if (noMention) {
      const cleanNoMention = stripSelfMention(textReply);
      return send(cleanNoMention || textReply);
    }

    // Caso contrário, responde em texto puro no chat (SEM TTS forçado)
    return send(`@${msg.displayName} ${textReply}`);
  }

  async function cmdFollowage(args, msg) {
    if (!cooldownOk(msg, 'followage', 5)) return;
    const targetLogin = String(args[0] || msg.login || msg.displayName || '').replace(/^@/, '').trim().toLowerCase();
    const targetDisplay = args[0] ? String(args[0]).replace(/^@/, '') : msg.displayName;
    const { token, channel } = getTwitchAuth();
    if (!channel) return;

    if (token || typeof twitchApi === 'function') {
      const broadcasterId = await resolveBroadcasterId();
      const targetUser = await resolveUserId(targetLogin);
      if (broadcasterId && targetUser?.id) {
        if (String(targetUser.id) === String(broadcasterId)) {
          return send(L(
            `@${targetDisplay}, você é o próprio dono do canal!`,
            `@${targetDisplay}, you own this channel!`,
            `@${targetDisplay}, ¡tú eres el dueño del canal!`
          ));
        }
        const r = await helixFetch(`/channels/followers?broadcaster_id=${encodeURIComponent(broadcasterId)}&user_id=${encodeURIComponent(targetUser.id)}`);
        if (r.ok) {
          const f = r.data?.data?.[0];
          if (!f || !f.followed_at) {
            return send(L(
              `@${targetDisplay} ainda não segue @${channel}.`,
              `@${targetDisplay} is not following @${channel} yet.`,
              `@${targetDisplay} aún no sigue a @${channel}.`
            ));
          }
          const diff = Date.now() - new Date(f.followed_at).getTime();
          return send(L(
            `@${targetDisplay} segue @${channel} há ${fmtDuration(diff, 'pt')}!`,
            `@${targetDisplay} has been following @${channel} for ${fmtDuration(diff, 'en')}!`,
            `@${targetDisplay} sigue a @${channel} desde hace ${fmtDuration(diff, 'es')}!`
          ));
        }
        if (r.status === 401 || r.status === 403) {
          return send(L(
            `Para usar !followage, o streamer precisa reconectar a conta Twitch no painel (permissão de seguidores).`,
            `To use !followage, the streamer needs to reconnect Twitch in the panel (followers permission).`,
            `Para usar !followage, el streamer debe reconectar Twitch en el panel (permiso de seguidores).`
          ));
        }
      }
    }

    // Fallback público via decapi quando sem token do canal
    try {
      const res = await fetch(`https://decapi.me/twitch/followage/${encodeURIComponent(channel)}/${encodeURIComponent(targetLogin)}`);
      if (res.ok) {
        const txt = (await res.text()).trim();
        if (/not following/i.test(txt)) {
          return send(L(
            `@${targetDisplay} ainda não segue @${channel}.`,
            `@${targetDisplay} is not following @${channel} yet.`,
            `@${targetDisplay} aún no sigue a @${channel}.`
          ));
        }
        if (txt && txt.length < 100 && !/missing|required|authenticate|http|error|not found|unable|invalid/i.test(txt)) {
          return send(L(
            `@${targetDisplay} segue @${channel} há ${txt}!`,
            `@${targetDisplay} has been following @${channel} for ${txt}!`,
            `@${targetDisplay} sigue a @${channel} desde hace ${txt}!`
          ));
        }
      }
    } catch {}
    return send(L(
      `Para usar !followage, o streamer precisa conectar a conta Twitch no painel.`,
      `To use !followage, the streamer needs to connect Twitch in the panel.`,
      `Para usar !followage, el streamer debe conectar Twitch en el panel.`
    ));
  }

  async function cmdUptime(args, msg) {
    if (!cooldownOk(msg, 'uptime', 5)) return;
    const { token, channel } = getTwitchAuth();
    if (!channel) return;

    if (token || typeof twitchApi === 'function') {
      const r = await helixFetch(`/streams?user_login=${encodeURIComponent(channel)}`);
      if (r.ok) {
        const s = r.data?.data?.[0];
        if (!s || !s.started_at) {
          return send(L(
            `@${channel} está offline no momento.`,
            `@${channel} is currently offline.`,
            `@${channel} está offline en este momento.`
          ));
        }
        const diff = Date.now() - new Date(s.started_at).getTime();
        return send(L(
          `@${channel} está ao vivo há ${fmtDuration(diff, 'pt')}!`,
          `@${channel} has been live for ${fmtDuration(diff, 'en')}!`,
          `@${channel} lleva en vivo ${fmtDuration(diff, 'es')}!`
        ));
      }
    }

    try {
      const res = await fetch(`https://decapi.me/twitch/uptime/${encodeURIComponent(channel)}`);
      if (res.ok) {
        const txt = (await res.text()).trim();
        if (/offline/i.test(txt)) {
          return send(L(`@${channel} está offline no momento.`, `@${channel} is currently offline.`, `@${channel} está offline en este momento.`));
        }
        if (txt && txt.length < 100 && !/missing|required|authenticate|http|error|not found|unable|invalid/i.test(txt)) {
          return send(L(
            `@${channel} está ao vivo há ${txt}!`,
            `@${channel} has been live for ${txt}!`,
            `@${channel} lleva en vivo ${txt}!`
          ));
        }
      }
    } catch {}
    return send(L(`Não consegui consultar o uptime agora, @${msg.displayName}.`, `Could not check uptime right now, @${msg.displayName}.`, `No pude consultar el uptime ahora, @${msg.displayName}.`));
  }

  async function cmdTitle(args, msg) {
    const newTitle = args.join(' ').trim();
    const { token, channel } = getTwitchAuth();
    if (!channel) return;

    if (!newTitle) {
      if (!cooldownOk(msg, 'title', 5)) return;
      if (token || typeof twitchApi === 'function') {
        const broadcasterId = await resolveBroadcasterId();
        if (broadcasterId) {
          const r = await helixFetch(`/channels?broadcaster_id=${encodeURIComponent(broadcasterId)}`);
          if (r.ok && r.data?.data?.[0]?.title) {
            return send(L(
              `Título atual: "${r.data.data[0].title}"`,
              `Current title: "${r.data.data[0].title}"`,
              `Título actual: "${r.data.data[0].title}"`
            ));
          }
        }
      }
      try {
        const res = await fetch(`https://decapi.me/twitch/title/${encodeURIComponent(channel)}`);
        if (res.ok) {
          const txt = (await res.text()).trim();
          if (txt && txt.length < 100 && !/missing|required|authenticate|http|error|not found|unable|invalid/i.test(txt)) {
            return send(L(`Título atual: "${txt}"`, `Current title: "${txt}"`, `Título actual: "${txt}"`));
          }
        }
      } catch {}
      return;
    }

    if (!canUserRun('mod', msg)) {
      return send(L(
        `Apenas moderadores ou o streamer podem alterar o título, @${msg.displayName}.`,
        `Only mods or the streamer can change the title, @${msg.displayName}.`,
        `Solo moderadores o el streamer pueden cambiar el título, @${msg.displayName}.`
      ));
    }

    if (!token && typeof twitchApi !== 'function') {
      return send(L(
        `Conecte sua conta Twitch no painel para trocar o título pelo chat, @${msg.displayName}.`,
        `Connect your Twitch account in the panel to change the title from chat, @${msg.displayName}.`,
        `Conecta tu cuenta de Twitch en el panel para cambiar el título desde el chat, @${msg.displayName}.`
      ));
    }
    const broadcasterId = await resolveBroadcasterId();
    if (!broadcasterId) return;
    const r = await helixFetch(`/channels?broadcaster_id=${encodeURIComponent(broadcasterId)}`, {
      method: 'PATCH',
      body: { title: newTitle.slice(0, 140) },
    });
    if (r.ok) {
      return send(L(
        `Título alterado para: "${newTitle.slice(0, 140)}"`,
        `Title updated to: "${newTitle.slice(0, 140)}"`,
        `Título actualizado a: "${newTitle.slice(0, 140)}"`
      ));
    }
    return send(L(
      `Não foi possível alterar o título (verifique permissões do token), @${msg.displayName}.`,
      `Could not update the title (check token scopes), @${msg.displayName}.`,
      `No se pudo cambiar el título (revisa permisos del token), @${msg.displayName}.`
    ));
  }

  async function cmdSo(args, msg) {
    const target = String(args[0] || '').replace(/^@/, '').trim().toLowerCase();
    if (!target) {
      return send(L(
        `@${msg.displayName}, use: !so <@canal>`,
        `@${msg.displayName}, use: !so <@channel>`,
        `@${msg.displayName}, usa: !so <@canal>`
      ));
    }
    if (!cooldownOk(msg, 'so', 3)) return;

    const { token } = getTwitchAuth();
    let gameName = '';
    let display = target;
    if (token || typeof twitchApi === 'function') {
      const targetUser = await resolveUserId(target);
      if (targetUser?.id) {
        display = targetUser.display_name || target;
        const chRes = await helixFetch(`/channels?broadcaster_id=${encodeURIComponent(targetUser.id)}`);
        if (chRes.ok && chRes.data?.data?.[0]?.game_name) {
          gameName = chRes.data.data[0].game_name;
        }
        const broadcasterId = await resolveBroadcasterId();
        if (broadcasterId && String(targetUser.id) !== String(broadcasterId)) {
          helixFetch(
            `/chat/shoutouts?from_broadcaster_id=${encodeURIComponent(broadcasterId)}&to_broadcaster_id=${encodeURIComponent(targetUser.id)}&moderator_id=${encodeURIComponent(broadcasterId)}`,
            { method: 'POST' }
          ).catch(() => {});
        }
      }
    }

    const gameSuffix = gameName
      ? L(` (jogando ${gameName})`, ` (playing ${gameName})`, ` (jugando ${gameName})`)
      : '';
    return send(L(
      `Salve para @${display}! Sigam lá: https://twitch.tv/${target}${gameSuffix}`,
      `Shoutout to @${display}! Go follow: https://twitch.tv/${target}${gameSuffix}`,
      `¡Saludo para @${display}! Síganlo en https://twitch.tv/${target}${gameSuffix}`
    ));
  }

  async function cmdAccountage(args, msg) {
    if (!cooldownOk(msg, 'accountage', 5)) return;
    const targetLogin = String(args[0] || msg.login || msg.displayName || '').replace(/^@/, '').trim().toLowerCase();
    const targetDisplay = args[0] ? String(args[0]).replace(/^@/, '') : msg.displayName;
    const { token } = getTwitchAuth();

    if (token || typeof twitchApi === 'function') {
      const u = await resolveUserId(targetLogin);
      if (u?.created_at) {
        const diff = Date.now() - new Date(u.created_at).getTime();
        return send(L(
          `@${targetDisplay} criou a conta há ${fmtDuration(diff, 'pt')}.`,
          `@${targetDisplay}'s account was created ${fmtDuration(diff, 'en')} ago.`,
          `La cuenta de @${targetDisplay} fue creada hace ${fmtDuration(diff, 'es')}.`
        ));
      }
    }
    try {
      const res = await fetch(`https://decapi.me/twitch/accountage/${encodeURIComponent(targetLogin)}`);
      if (res.ok) {
        const txt = (await res.text()).trim();
        if (txt && txt.length < 100 && !/missing|required|authenticate|http|error|not found|unable|invalid/i.test(txt)) {
          return send(L(
            `@${targetDisplay} criou a conta há ${txt}.`,
            `@${targetDisplay}'s account was created ${txt} ago.`,
            `La cuenta de @${targetDisplay} fue creada hace ${txt}.`
          ));
        }
      }
    } catch {}
    return send(L(`Não consegui consultar a idade da conta agora, @${msg.displayName}.`, `Could not check account age right now, @${msg.displayName}.`, `No pude consultar la edad de la cuenta ahora, @${msg.displayName}.`));
  }

  async function cmdClip(args, msg) {
    if (!cooldownOk(msg, 'clip', 15)) return;
    const { token } = getTwitchAuth();
    if (!token && typeof twitchApi !== 'function') {
      return send(L(
        `Conecte sua conta Twitch no painel para criar clipes pelo chat, @${msg.displayName}.`,
        `Connect your Twitch account in the panel to create clips from chat, @${msg.displayName}.`,
        `Conecta tu cuenta de Twitch en el panel para crear clips desde el chat, @${msg.displayName}.`
      ));
    }
    const broadcasterId = await resolveBroadcasterId();
    if (!broadcasterId) return;
    const r = await helixFetch(`/clips?broadcaster_id=${encodeURIComponent(broadcasterId)}`, { method: 'POST' });
    if (r.ok && r.data?.data?.[0]?.id) {
      const url = r.data.data[0].edit_url
        ? r.data.data[0].edit_url.replace(/\/edit$/, '')
        : `https://clips.twitch.tv/${r.data.data[0].id}`;
      return send(L(
        `Clipe criado por @${msg.displayName}: ${url}`,
        `Clip created by @${msg.displayName}: ${url}`,
        `Clip creado por @${msg.displayName}: ${url}`
      ));
    }
    return send(L(
      `Não foi possível criar o clipe agora (a live precisa estar online e o token ter escopo clips:edit), @${msg.displayName}.`,
      `Could not create clip right now (stream must be live and token needs clips:edit scope), @${msg.displayName}.`,
      `No se pudo crear el clip ahora (el stream debe estar en vivo y el token necesita clips:edit), @${msg.displayName}.`
    ));
  }

  function cmdLurk(args, msg) {
    if (!cooldownOk(msg, 'lurk', 10)) return;
    return send(L(
      `Valeu pelo lurk, @${msg.displayName}! Fica à vontade e obrigado pelo apoio!`,
      `Thanks for the lurk, @${msg.displayName}! Enjoy the stream!`,
      `¡Gracias por el lurk, @${msg.displayName}! ¡Ponte cómodo y gracias por el apoyo!`
    ));
  }

  function cmdUnlurk(args, msg) {
    if (!cooldownOk(msg, 'unlurk', 10)) return;
    return send(L(
      `Bem-vindo(a) de volta do lurk, @${msg.displayName}!`,
      `Welcome back from lurk, @${msg.displayName}!`,
      `¡Bienvenido(a) de vuelta del lurk, @${msg.displayName}!`
    ));
  }

  async function cmdVanish(args, msg) {
    if (canUserRun('mod', msg)) {
      return send(L(
        `@${msg.displayName}, moderadores e o streamer não podem usar !vanish.`,
        `@${msg.displayName}, mods and the streamer cannot use !vanish.`,
        `@${msg.displayName}, moderadores y el streamer no pueden usar !vanish.`
      ));
    }
    if (!cooldownOk(msg, 'vanish', 10)) return;
    const { token } = getTwitchAuth();
    if ((!token && typeof twitchApi !== 'function') || !msg.userId) return;
    const broadcasterId = await resolveBroadcasterId();
    if (!broadcasterId) return;
    await helixFetch(
      `/moderation/bans?broadcaster_id=${encodeURIComponent(broadcasterId)}&moderator_id=${encodeURIComponent(broadcasterId)}`,
      {
        method: 'POST',
        body: { data: { user_id: String(msg.userId), duration: 1, reason: '!vanish' } },
      }
    );
  }

  function cmdPermit(args, msg) {
    const target = String(args[0] || '').replace(/^@/, '').trim().toLowerCase();
    if (!target) {
      return send(L(
        `@${msg.displayName}, use: !permit <@usuário>`,
        `@${msg.displayName}, use: !permit <@user>`,
        `@${msg.displayName}, usa: !permit <@usuario>`
      ));
    }
    permittedUsers.set(target, Date.now() + 60_000);
    return send(L(
      `@${target} tem permissão para enviar 1 link nos próximos 60 segundos.`,
      `@${target} is permitted to post 1 link for the next 60 seconds.`,
      `@${target} tiene permiso para enviar 1 enlace durante los próximos 60 segundos.`
    ));
  }

  function cmdAutomod(args, msg) {
    const sub = String(args[0] || '').toLowerCase();
    const val = String(args[1] || '').toLowerCase();
    const am = store.state?.config?.automod || { enabled: false, links: false, caps: false, blockedWords: [], timeoutSec: 10 };
    if (!sub || sub === 'status') {
      return send(L(
        `AutoMod: ${am.enabled ? 'ON' : 'OFF'} | links: ${am.links ? 'ON' : 'OFF'} | caps: ${am.caps ? 'ON' : 'OFF'}`,
        `AutoMod: ${am.enabled ? 'ON' : 'OFF'} | links: ${am.links ? 'ON' : 'OFF'} | caps: ${am.caps ? 'ON' : 'OFF'}`,
        `AutoMod: ${am.enabled ? 'ON' : 'OFF'} | links: ${am.links ? 'ON' : 'OFF'} | caps: ${am.caps ? 'ON' : 'OFF'}`
      ));
    }
    const boolVal = val ? !['off', '0', 'false', 'desligar', 'desativar'].includes(val) : null;
    if (sub === 'on' || sub === 'off') {
      const next = sub === 'on';
      store.update((st) => {
        st.config.automod = { ...am, enabled: next };
      });
      return send(L(
        `AutoMod ${next ? 'ativado' : 'desativado'} por @${msg.displayName}.`,
        `AutoMod ${next ? 'enabled' : 'disabled'} by @${msg.displayName}.`,
        `AutoMod ${next ? 'activado' : 'desactivado'} por @${msg.displayName}.`
      ));
    }
    if (sub === 'links' || sub === 'caps') {
      const next = boolVal !== null ? boolVal : !am[sub];
      store.update((st) => {
        st.config.automod = { ...am, enabled: true, [sub]: next };
      });
      return send(L(
        `Filtro de ${sub} ${next ? 'ativado' : 'desativado'} por @${msg.displayName}.`,
        `${sub} filter ${next ? 'enabled' : 'disabled'} by @${msg.displayName}.`,
        `Filtro de ${sub} ${next ? 'activado' : 'desactivado'} por @${msg.displayName}.`
      ));
    }
  }

  async function checkAutomod(text, msg) {
    const am = store.state?.config?.automod;
    if (!am?.enabled) return false;
    if (canUserRun('vip', msg)) return false; // streamer, mods e VIPs são imunes
    const login = String(msg.login || msg.displayName || '').toLowerCase();

    let reason = '';
    if (am.links && /(https?:\/\/|www\.|[a-z0-9-]+\.(com|net|org|tv|gg|br|io|xyz)(\/|$))/i.test(text)) {
      const exp = permittedUsers.get(login) || 0;
      if (Date.now() < exp) {
        permittedUsers.delete(login);
      } else {
        reason = L('links não permitidos', 'links not allowed', 'enlaces no permitidos');
      }
    }
    if (!reason && am.caps && text.length >= 16) {
      const letters = text.replace(/[^a-zA-ZÀ-ÿ]/g, '');
      if (letters.length >= 12) {
        const upper = letters.replace(/[^A-ZÀ-Ý]/g, '').length;
        if (upper / letters.length >= 0.78) {
          reason = L('excesso de CAPS', 'excessive CAPS', 'exceso de MAYÚSCULAS');
        }
      }
    }
    if (!reason && Array.isArray(am.blockedWords) && am.blockedWords.length) {
      const lower = text.toLowerCase();
      if (am.blockedWords.some((w) => w && lower.includes(w))) {
        reason = L('palavra bloqueada', 'blocked word', 'palabra bloqueada');
      }
    }
    if (!reason) return false;

    const { token } = getTwitchAuth();
    const timeoutSec = Math.max(1, Number(am.timeoutSec) || 10);
    if ((token || typeof twitchApi === 'function') && msg.userId) {
      const broadcasterId = await resolveBroadcasterId();
      if (broadcasterId) {
        await helixFetch(
          `/moderation/bans?broadcaster_id=${encodeURIComponent(broadcasterId)}&moderator_id=${encodeURIComponent(broadcasterId)}`,
          {
            method: 'POST',
            body: { data: { user_id: String(msg.userId), duration: timeoutSec, reason } },
          }
        );
      }
    }
    send(L(
      `@${msg.displayName}, sua mensagem foi moderada (${reason}).`,
      `@${msg.displayName}, your message was moderated (${reason}).`,
      `@${msg.displayName}, tu mensaje fue moderado (${reason}).`
    ));
    return true;
  }

  function cmdSorteio(args, msg) {
    const sub = String(args[0] || '').toLowerCase();
    if (!sub || sub === 'status') {
      if (!giveaway.active) {
        return send(L(
          'Nenhum sorteio aberto no momento. Use: !sorteio iniciar [prêmio]',
          'No giveaway is currently open. Use: !sorteio start [prize]',
          'No hay ningún sorteo abierto. Usa: !sorteio iniciar [premio]'
        ));
      }
      const p = giveaway.prize ? ` (${giveaway.prize})` : '';
      return send(L(
        `Sorteio aberto${p}: ${giveaway.entries.size} participante(s). Digite !entrar para participar!`,
        `Giveaway open${p}: ${giveaway.entries.size} entry/entries. Type !enter to join!`,
        `Sorteo abierto${p}: ${giveaway.entries.size} participante(s). ¡Escribe !entrar para participar!`
      ));
    }

    if (/^(finalizar|sortear|draw|end|finish|pick|ganhador|winner)$/i.test(sub)) {
      if (!giveaway.active) {
        return send(L(
          'Não há nenhum sorteio aberto para sortear.',
          'There is no open giveaway to draw.',
          'No hay ningún sorteo abierto para sortear.'
        ));
      }
      const list = [...giveaway.entries.values()];
      giveaway.active = false;
      const prize = giveaway.prize;
      giveaway.prize = '';
      giveaway.entries.clear();
      if (!list.length) {
        return send(L(
          'Sorteio encerrado sem participantes.',
          'Giveaway ended with no participants.',
          'Sorteo finalizado sin participantes.'
        ));
      }
      const winner = list[Math.floor(Math.random() * list.length)];
      const pText = prize ? L(` Prêmio: ${prize}`, ` Prize: ${prize}`, ` Premio: ${prize}`) : '';
      return send(L(
        `Parabéns @${winner}! Você ganhou o sorteio!${pText} (${list.length} participantes)`,
        `Congrats @${winner}! You won the giveaway!${pText} (${list.length} entries)`,
        `¡Felicidades @${winner}! ¡Ganaste el sorteo!${pText} (${list.length} participantes)`
      ));
    }

    if (/^(cancelar|fechar|cancel|close|stop)$/i.test(sub)) {
      if (!giveaway.active) {
        return send(L('Nenhum sorteio aberto.', 'No open giveaway.', 'No hay sorteo abierto.'));
      }
      giveaway.active = false;
      giveaway.prize = '';
      giveaway.entries.clear();
      return send(L(
        `Sorteio cancelado por @${msg.displayName}.`,
        `Giveaway canceled by @${msg.displayName}.`,
        `Sorteo cancelado por @${msg.displayName}.`
      ));
    }

    const isExplicitStart = /^(iniciar|abrir|comecar|começar|start|open|begin|new|novo)$/i.test(sub);
    const prize = (isExplicitStart ? args.slice(1) : args).join(' ').trim().slice(0, 80);
    giveaway.active = true;
    giveaway.prize = prize;
    giveaway.entries.clear();
    const pText = prize ? L(` Prêmio: ${prize} —`, ` Prize: ${prize} —`, ` Premio: ${prize} —`) : '';
    return send(L(
      `Sorteio aberto por @${msg.displayName}!${pText} Digite !entrar para participar!`,
      `Giveaway started by @${msg.displayName}!${pText} Type !enter to join!`,
      `¡Sorteo iniciado por @${msg.displayName}!${pText} ¡Escribe !entrar para participar!`
    ));
  }

  function cmdEntrar(args, msg) {
    if (!giveaway.active) return;
    const key = String(msg.userId || msg.login || msg.displayName || '').toLowerCase();
    if (!key || giveaway.entries.has(key)) return;
    giveaway.entries.set(key, msg.displayName || msg.login || key);
  }

  function cmdEditcom(args, msg) {
    const rawName = (args[0] || '').replace(/^!/, '').toLowerCase();
    const reply = args.slice(1).join(' ').trim();
    if (!rawName || !reply) {
      return send(L(
        `@${msg.displayName}, use: !editcom <nome> <nova resposta>`,
        `@${msg.displayName}, use: !editcom <name> <new reply>`,
        `@${msg.displayName}, usa: !editcom <nombre> <nueva respuesta>`
      ));
    }
    if (!store.state.config.custom?.[rawName]) {
      return send(L(
        `Comando !${rawName} não existe. Use !addcom !${rawName} <resposta>.`,
        `Command !${rawName} does not exist. Use !addcom !${rawName} <reply>.`,
        `El comando !${rawName} no existe. Usa !addcom !${rawName} <respuesta>.`
      ));
    }
    store.update((st) => {
      st.config.custom[rawName] = { ...st.config.custom[rawName], text: reply };
    });
    return send(L(
      `Comando !${rawName} atualizado com sucesso!`,
      `Command !${rawName} updated!`,
      `¡Comando !${rawName} actualizado!`
    ));
  }

  function cmdSetcd(args, msg) {
    const rawName = (args[0] || '').replace(/^!/, '').toLowerCase();
    const sec = Number(args[1]);
    if (!rawName || !Number.isFinite(sec) || sec < 0 || sec > 3600) {
      return send(L(
        `@${msg.displayName}, use: !setcd <comando> <segundos (0-3600)>`,
        `@${msg.displayName}, use: !setcd <command> <seconds (0-3600)>`,
        `@${msg.displayName}, usa: !setcd <comando> <segundos (0-3600)>`
      ));
    }
    if (!store.state.config.custom?.[rawName]) {
      return send(L(`Comando !${rawName} não encontrado.`, `Command !${rawName} not found.`, `Comando !${rawName} no encontrado.`));
    }
    const cd = Math.round(sec);
    store.update((st) => {
      st.config.custom[rawName] = { ...st.config.custom[rawName], cd };
    });
    return send(L(`Cooldown de !${rawName} definido para ${cd}s.`, `Cooldown for !${rawName} set to ${cd}s.`, `Cooldown de !${rawName} fijado en ${cd}s.`));
  }

  function cmdSetlevel(args, msg) {
    const rawName = (args[0] || '').replace(/^!/, '').toLowerCase();
    const lvl = String(args[1] || '').toLowerCase();
    if (!rawName || !['all', 'vip', 'mod', 'streamer'].includes(lvl)) {
      return send(L(
        `@${msg.displayName}, use: !setlevel <comando> <all|vip|mod|streamer>`,
        `@${msg.displayName}, use: !setlevel <command> <all|vip|mod|streamer>`,
        `@${msg.displayName}, usa: !setlevel <comando> <all|vip|mod|streamer>`
      ));
    }
    const meta = ALIASES.get(rawName);
    if (meta) {
      store.update((st) => {
        st.config.cmdPermissions = { ...(st.config.cmdPermissions || {}), [meta.id]: lvl };
      });
      return send(L(`Permissão de !${meta.cmd.replace(/^!/, '')} definida para: ${lvl}.`, `Permission for ${meta.cmd} set to: ${lvl}.`, `Permiso de ${meta.cmd} fijado en: ${lvl}.`));
    }
    if (store.state.config.custom?.[rawName]) {
      store.update((st) => {
        st.config.custom[rawName] = { ...st.config.custom[rawName], perm: lvl, modsOnly: lvl === 'mod' || lvl === 'streamer' ? 1 : 0 };
      });
      return send(L(`Permissão de !${rawName} definida para: ${lvl}.`, `Permission for !${rawName} set to: ${lvl}.`, `Permiso de !${rawName} fijado en: ${lvl}.`));
    }
    return send(L(`Comando !${rawName} não encontrado.`, `Command !${rawName} not found.`, `Comando !${rawName} no encontrado.`));
  }

  function cmd8ball(args, msg) {
    if (!cooldownOk(msg, '8ball', 3)) return;
    if (!args.length) {
      return send(L(`@${msg.displayName}, pergunte algo! Ex: !8ball Vou ganhar hoje?`, `@${msg.displayName}, ask something! Ex: !8ball Will I win today?`, `@${msg.displayName}, ¡pregunta algo! Ej: !8ball ¿Ganaré hoy?`));
    }
    const answers = L(
      ['Com certeza!', 'Sem dúvida alguma.', 'Sim, pode apostar!', 'As chances são boas.', 'Melhor não contar com isso.', 'Pergunte de novo mais tarde.', 'Difícil dizer agora...', 'Não.', 'Minhas fontes dizem que não.', 'Definitivamente não!'],
      ['It is certain!', 'Without a doubt.', 'Yes, definitely!', 'Signs point to yes.', 'Better not count on it.', 'Ask again later.', 'Hard to tell right now...', 'No.', 'My sources say no.', 'Definitely not!'],
      ['¡Por supuesto!', 'Sin duda alguna.', '¡Sí, definitivamente!', 'Las señales dicen que sí.', 'Mejor no contar con ello.', 'Pregunta de nuevo más tarde.', 'Difícil de decir ahora...', 'No.', 'Mis fuentes dicen que no.', '¡Definitivamente no!']
    );
    const pick = answers[Math.floor(Math.random() * answers.length)];
    return send(`@${msg.displayName}, ${pick}`);
  }

  function cmdDado(args, msg) {
    if (!cooldownOk(msg, 'dado', 2)) return;
    const raw = String(args[0] || '6').replace(/^d/i, '');
    const sides = Math.max(2, Math.min(1000, parseInt(raw, 10) || 6));
    const res = 1 + Math.floor(Math.random() * sides);
    return send(L(
      `@${msg.displayName} rolou um dado de ${sides} lados e tirou: ${res}!`,
      `@${msg.displayName} rolled a d${sides} and got: ${res}!`,
      `@${msg.displayName} lanzó un dado de ${sides} caras y sacó: ${res}!`
    ));
  }

  function cmdMoeda(args, msg) {
    if (!cooldownOk(msg, 'moeda', 2)) return;
    const cara = Math.random() < 0.5;
    return send(L(
      `@${msg.displayName} jogou a moeda e deu: ${cara ? 'CARA' : 'COROA'}!`,
      `@${msg.displayName} flipped a coin: ${cara ? 'HEADS' : 'TAILS'}!`,
      `@${msg.displayName} lanzó la moneda y salió: ${cara ? 'CARA' : 'CRUZ'}!`
    ));
  }

  function cmdAbraco(args, msg) {
    if (!cooldownOk(msg, 'abraco', 3)) return;
    const target = String(args[0] || '').replace(/^@/, '').trim();
    if (!target) {
      return send(L(`@${msg.displayName}, marque alguém!`, `@${msg.displayName}, tag someone!`, `@${msg.displayName}, ¡etiqueta a alguien!`));
    }
    const inv = String(msg.invokedName || 'abraco').toLowerCase();
    if (inv === 'beijo' || inv === 'kiss') {
      return send(L(`@${msg.displayName} mandou um beijo para @${target}!`, `@${msg.displayName} sent a kiss to @${target}!`, `@${msg.displayName} mandó un beso a @${target}!`));
    }
    if (inv === 'tapa' || inv === 'slap') {
      return send(L(`@${msg.displayName} deu um tapa em @${target}!`, `@${msg.displayName} slapped @${target}!`, `@${msg.displayName} le dio una bofetada a @${target}!`));
    }
    return send(L(`@${msg.displayName} deu um abraço apertado em @${target}!`, `@${msg.displayName} gave @${target} a big hug!`, `@${msg.displayName} le dio un fuerte abrazo a @${target}!`));
  }

  function cmdQuote(args, msg) {
    if (!cooldownOk(msg, 'quote', 3)) return;
    const quotes = Array.isArray(store.state?.config?.quotes) ? store.state.config.quotes : [];
    if (!quotes.length) {
      return send(L('Nenhuma frase salva ainda. Mods podem usar !addquote <frase>.', 'No quotes saved yet. Mods can use !addquote <quote>.', 'Aún no hay frases guardadas. Los mods pueden usar !addquote <frase>.'));
    }
    const idxArg = parseInt(args[0], 10);
    const idx = Number.isFinite(idxArg) && idxArg >= 1 && idxArg <= quotes.length
      ? idxArg - 1
      : Math.floor(Math.random() * quotes.length);
    const q = quotes[idx];
    return send(`#${idx + 1}: "${q.text}"`);
  }

  function cmdAddquote(args, msg) {
    const txt = args.join(' ').trim();
    if (!txt) {
      return send(L(`@${msg.displayName}, use: !addquote <frase>`, `@${msg.displayName}, use: !addquote <quote>`, `@${msg.displayName}, usa: !addquote <frase>`));
    }
    let total = 0;
    store.update((st) => {
      const list = Array.isArray(st.config.quotes) ? [...st.config.quotes] : [];
      list.push({ text: txt.slice(0, 260), addedBy: msg.displayName || msg.login || 'mod', createdAt: Date.now() });
      st.config.quotes = list;
      total = list.length;
    });
    return send(L(`Frase #${total} salva!`, `Quote #${total} saved!`, `¡Frase #${total} guardada!`));
  }

  function cmdDelquote(args, msg) {
    const idx = parseInt(args[0], 10);
    const quotes = Array.isArray(store.state?.config?.quotes) ? store.state.config.quotes : [];
    if (!Number.isFinite(idx) || idx < 1 || idx > quotes.length) {
      return send(L(`@${msg.displayName}, informe um número válido (1-${Math.max(1, quotes.length)}).`, `@${msg.displayName}, pass a valid quote number (1-${Math.max(1, quotes.length)}).`, `@${msg.displayName}, indica un número válido (1-${Math.max(1, quotes.length)}).`));
    }
    store.update((st) => {
      const list = [...(st.config.quotes || [])];
      list.splice(idx - 1, 1);
      st.config.quotes = list;
    });
    return send(L(`Frase #${idx} removida.`, `Quote #${idx} removed.`, `Frase #${idx} eliminada.`));
  }

  function cmdContador(args, msg) {
    const inv = String(msg.invokedName || 'contador').toLowerCase();
    const isDeaths = inv === 'mortes' || inv === 'deaths';
    const isWins = inv === 'wins' || inv === 'vitorias' || inv === 'vitórias';
    let name = isDeaths ? 'deaths' : (isWins ? 'wins' : '');
    let opArgs = args;
    if (!name) {
      const first = String(args[0] || '').trim().toLowerCase();
      if (!first) {
        const counters = store.state?.config?.counters || {};
        const summary = Object.entries(counters).map(([k, v]) => `${k}: ${v}`).join(' · ') || 'deaths: 0';
        return send(L(`Contadores: ${summary}`, `Counters: ${summary}`, `Contadores: ${summary}`));
      }
      name = first.replace(/[^a-z0-9_]/g, '') || 'deaths';
      opArgs = args.slice(1);
    }
    const counters = store.state?.config?.counters || {};
    let cur = Number(counters[name]) || 0;
    const op = String(opArgs[0] || '').trim().toLowerCase();
    if (op) {
      if (!canUserRun('mod', msg)) return;
      if (op === '+' || op === '++' || op === 'add') cur += 1;
      else if (op === '-' || op === '--' || op === 'sub') cur = Math.max(0, cur - 1);
      else if (op === 'reset' || op === 'zerar') cur = 0;
      else if (/^[+-]\d+$/.test(op)) cur = Math.max(0, cur + parseInt(op, 10));
      else if (/^\d+$/.test(op)) cur = parseInt(op, 10);
      store.update((st) => {
        st.config.counters = { ...(st.config.counters || {}), [name]: cur };
      });
    } else if (!cooldownOk(msg, `cnt_${name}`, 3)) {
      return;
    }
    const label = name === 'deaths' ? L('Mortes', 'Deaths', 'Muertes') : (name === 'wins' ? L('Vitórias', 'Wins', 'Victorias') : name);
    return send(`${label}: ${cur}`);
  }

  function cmdWatchtime(args, msg) {
    if (!cooldownOk(msg, 'watchtime', 5)) return;
    const rawTarget = String(args[0] || '').replace(/^@/, '').trim();
    const login = (rawTarget || msg.login || msg.displayName || '').toLowerCase();
    const display = rawTarget || msg.displayName || login;
    const entry = store.state?.config?.points?.[login];
    const sec = Number(entry?.watchSec) || 0;
    const msgs = Number(entry?.msgs) || 0;
    if (!sec && !msgs) {
      return send(L(`@${display} ainda não tem tempo registrado neste chat.`, `@${display} has no tracked watchtime yet.`, `@${display} aún no tiene tiempo registrado en este chat.`));
    }
    return send(L(
      `@${display} acompanha o chat há ~${fmtDuration(sec * 1000, 'pt')} (${msgs} mensagens).`,
      `@${display} has been active in chat for ~${fmtDuration(sec * 1000, 'en')} (${msgs} messages).`,
      `@${display} lleva ~${fmtDuration(sec * 1000, 'es')} activo en el chat (${msgs} mensajes).`
    ));
  }

  function cmdPontos(args, msg) {
    if (!cooldownOk(msg, 'pontos', 4)) return;
    const rawTarget = String(args[0] || '').replace(/^@/, '').trim();
    const login = (rawTarget || msg.login || msg.displayName || '').toLowerCase();
    const display = rawTarget || msg.displayName || login;
    const pName = store.state?.config?.pointsName || 'pontos';
    const pts = Number(store.state?.config?.points?.[login]?.pts) || 0;
    return send(`@${display}: ${pts} ${pName}.`);
  }

  function cmdTop(args, msg) {
    if (!cooldownOk(msg, 'top', 8)) return;
    const ptsMap = store.state?.config?.points || {};
    const pName = store.state?.config?.pointsName || 'pontos';
    const sorted = Object.entries(ptsMap)
      .sort((a, b) => (Number(b[1]?.pts) || 0) - (Number(a[1]?.pts) || 0))
      .slice(0, 5);
    if (!sorted.length) {
      return send(L('Nenhum ranking registrado ainda.', 'No leaderboard data yet.', 'Aún no hay ranking registrado.'));
    }
    const str = sorted.map(([k, v], i) => `${i + 1}. ${v.displayName || k} (${v.pts || 0} ${pName})`).join(' · ');
    return send(`Top: ${str}`);
  }

  function cmdDuelo(args, msg) {
    if (!cooldownOk(msg, 'duelo', 10)) return;
    const target = String(args[0] || '').replace(/^@/, '').trim().toLowerCase();
    const amount = parseInt(args[1], 10);
    const me = String(msg.login || msg.displayName || '').toLowerCase();
    const pName = store.state?.config?.pointsName || 'pontos';
    if (!target || target === me || !Number.isFinite(amount) || amount <= 0) {
      return send(L(`@${msg.displayName}, use: !duelo <@usuário> <${pName}>`, `@${msg.displayName}, use: !duel <@user> <points>`, `@${msg.displayName}, usa: !duelo <@usuario> <puntos>`));
    }
    const ptsMap = store.state?.config?.points || {};
    const myPts = Number(ptsMap[me]?.pts) || 0;
    const targetPts = Number(ptsMap[target]?.pts) || 0;
    if (myPts < amount || targetPts < amount) {
      return send(L(
        `@${msg.displayName}, você e @${target} precisam ter pelo menos ${amount} ${pName}.`,
        `@${msg.displayName}, both you and @${target} need at least ${amount} ${pName}.`,
        `@${msg.displayName}, tú y @${target} necesitan al menos ${amount} ${pName}.`
      ));
    }
    const meWon = Math.random() < 0.5;
    const winner = meWon ? (msg.displayName || me) : target;
    store.update((st) => {
      const m = { ...(st.config.points || {}) };
      m[me] = { ...(m[me] || {}), pts: myPts + (meWon ? amount : -amount) };
      m[target] = { ...(m[target] || {}), pts: targetPts + (meWon ? -amount : amount) };
      st.config.points = m;
    });
    return send(L(
      `Duelo! @${winner} venceu e ganhou ${amount} ${pName}!`,
      `Duel! @${winner} won ${amount} ${pName}!`,
      `¡Duelo! @${winner} ganó ${amount} ${pName}!`
    ));
  }

  async function resolveUserId(login) {
    const r = await helixFetch(`/users?login=${encodeURIComponent(login)}`);
    return r.ok ? r.data?.data?.[0] || null : null;
  }

  async function cmdTimeout(args, msg) {
    const target = String(args[0] || '').replace(/^@/, '').trim().toLowerCase();
    const sec = Math.max(1, Math.min(1209600, parseInt(args[1], 10) || 600));
    const reason = args.slice(args[1] && /^\d+$/.test(args[1]) ? 2 : 1).join(' ').trim() || 'Moderação';
    if (!target) return send(L(`@${msg.displayName}, use: !timeout <@usuário> [seg] [motivo]`, `@${msg.displayName}, use: !timeout <@user> [sec] [reason]`, `@${msg.displayName}, usa: !timeout <@usuario> [seg] [motivo]`));
    const broadcasterId = await resolveBroadcasterId();
    const u = broadcasterId ? await resolveUserId(target) : null;
    if (!broadcasterId || !u?.id) return send(L(`Não consegui aplicar timeout em @${target}.`, `Could not timeout @${target}.`, `No pude aplicar timeout a @${target}.`));
    const r = await helixFetch(`/moderation/bans?broadcaster_id=${encodeURIComponent(broadcasterId)}&moderator_id=${encodeURIComponent(broadcasterId)}`, {
      method: 'POST', body: { data: { user_id: String(u.id), duration: sec, reason } },
    });
    if (r.ok) return send(L(`@${u.display_name || target} recebeu timeout de ${sec}s.`, `@${u.display_name || target} timed out for ${sec}s.`, `@${u.display_name || target} recibió timeout de ${sec}s.`));
    return send(L(`Sem permissão para dar timeout (reconecte o canal no painel).`, `Missing permission to timeout (reconnect Twitch in panel).`, `Sin permiso para timeout (reconecta Twitch en el panel).`));
  }

  async function cmdBan(args, msg) {
    const target = String(args[0] || '').replace(/^@/, '').trim().toLowerCase();
    const reason = args.slice(1).join(' ').trim() || 'Banido pela moderação';
    if (!target) return send(L(`@${msg.displayName}, use: !ban <@usuário> [motivo]`, `@${msg.displayName}, use: !ban <@user> [reason]`, `@${msg.displayName}, usa: !ban <@usuario> [motivo]`));
    const broadcasterId = await resolveBroadcasterId();
    const u = broadcasterId ? await resolveUserId(target) : null;
    if (!broadcasterId || !u?.id) return send(L(`Não consegui banir @${target}.`, `Could not ban @${target}.`, `No pude banear a @${target}.`));
    const r = await helixFetch(`/moderation/bans?broadcaster_id=${encodeURIComponent(broadcasterId)}&moderator_id=${encodeURIComponent(broadcasterId)}`, {
      method: 'POST', body: { data: { user_id: String(u.id), reason } },
    });
    if (r.ok) return send(L(`@${u.display_name || target} foi banido do chat.`, `@${u.display_name || target} has been banned.`, `@${u.display_name || target} fue baneado del chat.`));
    return send(L(`Sem permissão para banir.`, `Missing permission to ban.`, `Sin permiso para banear.`));
  }

  async function cmdUnban(args, msg) {
    const target = String(args[0] || '').replace(/^@/, '').trim().toLowerCase();
    if (!target) return send(L(`@${msg.displayName}, use: !unban <@usuário>`, `@${msg.displayName}, use: !unban <@user>`, `@${msg.displayName}, usa: !unban <@usuario>`));
    const broadcasterId = await resolveBroadcasterId();
    const u = broadcasterId ? await resolveUserId(target) : null;
    if (!broadcasterId || !u?.id) return send(L(`Usuário @${target} não encontrado.`, `User @${target} not found.`, `Usuario @${target} no encontrado.`));
    const r = await helixFetch(`/moderation/bans?broadcaster_id=${encodeURIComponent(broadcasterId)}&moderator_id=${encodeURIComponent(broadcasterId)}&user_id=${encodeURIComponent(u.id)}`, { method: 'DELETE' });
    if (r.ok) return send(L(`@${u.display_name || target} foi desbanido.`, `@${u.display_name || target} was unbanned.`, `@${u.display_name || target} fue desbaneado.`));
    return send(L(`Não foi possível desbanir @${target}.`, `Could not unban @${target}.`, `No se pudo desbanear a @${target}.`));
  }

  async function patchChatSettings(body, okMsg) {
    const broadcasterId = await resolveBroadcasterId();
    if (!broadcasterId) return send(L('Conecte a Twitch no painel.', 'Connect Twitch in the panel.', 'Conecta Twitch en el panel.'));
    const r = await helixFetch(`/chat/settings?broadcaster_id=${encodeURIComponent(broadcasterId)}&moderator_id=${encodeURIComponent(broadcasterId)}`, { method: 'PATCH', body });
    if (r.ok) return send(okMsg);
    return send(L('Reconecte a Twitch no painel para usar configurações de moderação do chat.', 'Reconnect Twitch in the panel for chat settings permission.', 'Reconecta Twitch en el panel para permisos de chat.'));
  }

  async function cmdSlow(args, msg) {
    const v = String(args[0] || '').toLowerCase();
    const off = v === 'off' || v === '0' || v === 'desligar';
    const sec = off ? 0 : Math.max(3, Math.min(120, parseInt(v, 10) || 5));
    return patchChatSettings(
      off ? { slow_mode: false } : { slow_mode: true, slow_mode_wait_time: sec },
      off ? L('Modo lento desativado.', 'Slow mode disabled.', 'Modo lento desactivado.') : L(`Modo lento ativado (${sec}s).`, `Slow mode enabled (${sec}s).`, `Modo lento activado (${sec}s).`)
    );
  }

  async function cmdSubonly(args, msg) {
    const off = ['off', '0', 'false', 'desligar'].includes(String(args[0] || '').toLowerCase());
    return patchChatSettings(
      { subscriber_mode: !off },
      !off ? L('Chat exclusivo para inscritos ativado.', 'Subscriber-only chat enabled.', 'Chat solo para suscriptores activado.') : L('Chat exclusivo para inscritos desativado.', 'Subscriber-only chat disabled.', 'Chat solo para suscriptores desactivado.')
    );
  }

  async function cmdEmoteonly(args, msg) {
    const off = ['off', '0', 'false', 'desligar'].includes(String(args[0] || '').toLowerCase());
    return patchChatSettings(
      { emote_mode: !off },
      !off ? L('Modo apenas emotes ativado.', 'Emote-only mode enabled.', 'Modo solo emotes activado.') : L('Modo apenas emotes desativado.', 'Emote-only mode disabled.', 'Modo solo emotes desactivado.')
    );
  }

  async function cmdClearchat(args, msg) {
    const broadcasterId = await resolveBroadcasterId();
    if (!broadcasterId) return;
    const r = await helixFetch(`/moderation/chat?broadcaster_id=${encodeURIComponent(broadcasterId)}&moderator_id=${encodeURIComponent(broadcasterId)}`, { method: 'DELETE' });
    if (r.ok) return send(L('Chat limpo!', 'Chat cleared!', '¡Chat limpiado!'));
    return send(L('Reconecte a Twitch no painel para limpar o chat.', 'Reconnect Twitch in the panel to clear chat.', 'Reconecta Twitch en el panel para limpiar el chat.'));
  }

  async function cmdNuke(args, msg) {
    const word = String(args[0] || '').trim().toLowerCase();
    const sec = Math.max(5, Math.min(3600, parseInt(args[1], 10) || 60));
    if (!word) return send(L(`@${msg.displayName}, use: !nuke <palavra> [seg]`, `@${msg.displayName}, use: !nuke <word> [sec]`, `@${msg.displayName}, usa: !nuke <palabra> [seg]`));
    const cutoff = Date.now() - 60_000;
    const targets = new Map();
    for (const m of recentMessages) {
      if (m.at >= cutoff && m.userId && m.text.toLowerCase().includes(word)) {
        targets.set(m.userId, m.login);
      }
    }
    if (!targets.size) return send(L(`Nenhuma mensagem recente com "${word}".`, `No recent messages with "${word}".`, `No hay mensajes recientes con "${word}".`));
    const broadcasterId = await resolveBroadcasterId();
    if (!broadcasterId) return;
    let count = 0;
    for (const [uid] of targets) {
      const r = await helixFetch(`/moderation/bans?broadcaster_id=${encodeURIComponent(broadcasterId)}&moderator_id=${encodeURIComponent(broadcasterId)}`, {
        method: 'POST', body: { data: { user_id: String(uid), duration: sec, reason: `Nuke: ${word}` } },
      });
      if (r.ok) count++;
    }
    return send(L(`Nuke executado em "${word}": ${count} usuário(s) silenciado(s) por ${sec}s.`, `Nuked "${word}": ${count} user(s) timed out for ${sec}s.`, `Nuke en "${word}": ${count} usuario(s) silenciado(s) por ${sec}s.`));
  }

  async function cmdRaid(args, msg) {
    const broadcasterId = await resolveBroadcasterId();
    if (!broadcasterId) return;
    const inv = String(msg.invokedName || 'raid').toLowerCase();
    if (inv === 'unraid' || String(args[0] || '').toLowerCase() === 'cancelar') {
      const r = await helixFetch(`/raids?broadcaster_id=${encodeURIComponent(broadcasterId)}`, { method: 'DELETE' });
      return send(r.ok ? L('Raid cancelada.', 'Raid canceled.', 'Raid cancelada.') : L('Nenhuma raid ativa ou sem permissão.', 'No active raid or missing permission.', 'Sin raid activa o sin permiso.'));
    }
    const target = String(args[0] || '').replace(/^@/, '').trim().toLowerCase();
    if (!target) return send(L(`@${msg.displayName}, use: !raid <@canal>`, `@${msg.displayName}, use: !raid <@channel>`, `@${msg.displayName}, usa: !raid <@canal>`));
    const u = await resolveUserId(target);
    if (!u?.id) return send(L(`Canal @${target} não encontrado.`, `Channel @${target} not found.`, `Canal @${target} no encontrado.`));
    const r = await helixFetch(`/raids?from_broadcaster_id=${encodeURIComponent(broadcasterId)}&to_broadcaster_id=${encodeURIComponent(u.id)}`, { method: 'POST' });
    if (r.ok) return send(L(`Iniciando RAID para @${u.display_name || target}!`, `Starting RAID to @${u.display_name || target}!`, `¡Iniciando RAID hacia @${u.display_name || target}!`));
    return send(L('Não foi possível iniciar a raid (reconecte a Twitch no painel).', 'Could not start raid (reconnect Twitch in panel).', 'No se pudo iniciar la raid (reconecta Twitch en el panel).'));
  }

  async function cmdPoll(args, msg) {
    const raw = args.join(' ').trim();
    if (!raw || /^(status)$/i.test(raw)) {
      if (!localPoll.active) return send(L('Use: !enquete "Pergunta" Opção 1 | Opção 2', 'Use: !poll "Question" Option 1 | Option 2', 'Usa: !enquete "Pregunta" Opción 1 | Opción 2'));
      const counts = localPoll.options.map((_, i) => 0);
      for (const v of localPoll.votes.values()) if (counts[v] !== undefined) counts[v]++;
      return send(`Enquete "${localPoll.title}": ` + localPoll.options.map((o, i) => `[${i + 1}] ${o} (${counts[i]})`).join(' · '));
    }
    if (/^(encerrar|fechar|end|close)$/i.test(raw)) {
      if (!localPoll.active) return send(L('Nenhuma enquete local aberta.', 'No open local poll.', 'No hay encuesta abierta.'));
      const counts = localPoll.options.map(() => 0);
      for (const v of localPoll.votes.values()) if (counts[v] !== undefined) counts[v]++;
      const res = localPoll.options.map((o, i) => `${o}: ${counts[i]}`).join(' · ');
      localPoll.active = false;
      localPoll.votes.clear();
      return send(L(`Enquete encerrada! Resultado (${localPoll.title}): ${res}`, `Poll ended! Result (${localPoll.title}): ${res}`, `¡Encuesta cerrada! Resultado (${localPoll.title}): ${res}`));
    }
    const qMatch = raw.match(/^"([^"]+)"\s+(.+)$/);
    const title = qMatch ? qMatch[1].trim() : raw.split('|')[0].trim();
    const rest = qMatch ? qMatch[2] : raw.split('|').slice(1).join('|');
    const opts = rest.split('|').map((s) => s.trim()).filter(Boolean).slice(0, 5);
    if (!title || opts.length < 2) {
      return send(L('Informe pergunta e pelo menos 2 opções separadas por |. Ex: !enquete "Qual jogo?" LoL | CS', 'Provide question and at least 2 options separated by |.', 'Indica pregunta y al menos 2 opciones separadas por |.'));
    }
    const broadcasterId = await resolveBroadcasterId();
    if (broadcasterId) {
      const r = await helixFetch('/polls', {
        method: 'POST',
        body: { broadcaster_id: broadcasterId, title: title.slice(0, 60), choices: opts.map((o) => ({ title: o.slice(0, 25) })), duration: 60 },
      });
      if (r.ok) return send(L(`Enquete criada na Twitch: "${title}" (${opts.join(' / ')})!`, `Twitch poll started: "${title}" (${opts.join(' / ')})!`, `¡Encuesta iniciada en Twitch: "${title}"!`));
    }
    localPoll.active = true;
    localPoll.title = title;
    localPoll.options = opts;
    localPoll.votes.clear();
    return send(L(
      `Enquete aberta: "${title}" — Vote com !votar <número>: ` + opts.map((o, i) => `[${i + 1}] ${o}`).join(' · '),
      `Poll open: "${title}" — Vote with !vote <number>: ` + opts.map((o, i) => `[${i + 1}] ${o}`).join(' · '),
      `Encuesta abierta: "${title}" — Vota con !votar <número>: ` + opts.map((o, i) => `[${i + 1}] ${o}`).join(' · ')
    ));
  }

  function cmdVotar(args, msg) {
    if (!localPoll.active) return;
    const idx = parseInt(args[0], 10) - 1;
    if (!Number.isFinite(idx) || idx < 0 || idx >= localPoll.options.length) return;
    const key = String(msg.userId || msg.login || msg.displayName || '').toLowerCase();
    if (!key) return;
    localPoll.votes.set(key, idx);
  }

  async function cmdPred(args, msg) {
    const raw = args.join(' ').trim();
    const qMatch = raw.match(/^"([^"]+)"\s+(.+)$/);
    const title = qMatch ? qMatch[1].trim() : '';
    const opts = (qMatch ? qMatch[2] : raw).split('|').map((s) => s.trim()).filter(Boolean).slice(0, 2);
    if (!title || opts.length < 2) {
      return send(L('Use: !aposta "Vai ganhar?" Sim | Não', 'Use: !pred "Will win?" Yes | No', 'Usa: !aposta "¿Ganará?" Sí | No'));
    }
    const broadcasterId = await resolveBroadcasterId();
    if (!broadcasterId) return send(L('Conecte a Twitch no painel.', 'Connect Twitch in panel.', 'Conecta Twitch en el panel.'));
    const r = await helixFetch('/predictions', {
      method: 'POST',
      body: { broadcaster_id: broadcasterId, title: title.slice(0, 45), outcomes: opts.map((o) => ({ title: o.slice(0, 25) })), prediction_window: 120 },
    });
    if (r.ok) return send(L(`Prediction aberta: "${title}" (${opts.join(' vs ')})!`, `Prediction started: "${title}" (${opts.join(' vs ')})!`, `¡Predicción iniciada: "${title}"!`));
    return send(L('Não foi possível abrir a prediction (requer afiliado/parceiro e escopo no painel).', 'Could not start prediction (requires affiliate/partner and panel scope).', 'No se pudo iniciar la predicción.'));
  }

  async function cmdMarker(args, msg) {
    const desc = args.join(' ').trim().slice(0, 140) || `Marker by ${msg.displayName || 'mod'}`;
    const broadcasterId = await resolveBroadcasterId();
    if (!broadcasterId) return;
    const r = await helixFetch('/streams/markers', { method: 'POST', body: { user_id: broadcasterId, description: desc } });
    if (r.ok) return send(L(`Marcador salvo no VOD: "${desc}"`, `Stream marker saved: "${desc}"`, `Marcador guardado en el VOD: "${desc}"`));
    return send(L('Não foi possível criar marcador (a live precisa estar online).', 'Could not create marker (stream must be live).', 'No se pudo crear marcador (el directo debe estar online).'));
  }

  async function cmdSchedule(args, msg) {
    if (!cooldownOk(msg, 'schedule', 10)) return;
    const broadcasterId = await resolveBroadcasterId();
    if (!broadcasterId) return;
    const r = await helixFetch(`/schedule?broadcaster_id=${encodeURIComponent(broadcasterId)}&first=1`);
    const seg = r.ok ? r.data?.data?.segments?.[0] : null;
    if (!seg) return send(L('Nenhuma live agendada no momento.', 'No scheduled streams found.', 'No hay directos programados.'));
    const when = new Date(seg.start_time).toLocaleString('pt-BR');
    const title = seg.title ? ` — ${seg.title}` : '';
    return send(L(`Próxima live: ${when}${title}`, `Next stream: ${when}${title}`, `Próximo directo: ${when}${title}`));
  }

  const handlers = {
    play: cmdPlay, skip: cmdSkip, queue: cmdQueue, np: cmdNp, vol: cmdVol,
    pause: cmdPause, resume: cmdResume, stop: cmdStop, remove: cmdRemove,
    clear: cmdClear, shuffle: cmdShuffle, help: cmdHelp, ping: cmdPing,
    addcom: cmdAddcom, delcom: cmdDelcom, ia: cmdIa, category: cmdCategory,
    followage: cmdFollowage, uptime: cmdUptime, title: cmdTitle, so: cmdSo,
    accountage: cmdAccountage, clip: cmdClip, lurk: cmdLurk, unlurk: cmdUnlurk,
    vanish: cmdVanish, permit: cmdPermit, automod: cmdAutomod,
    sorteio: cmdSorteio, entrar: cmdEntrar,
    editcom: cmdEditcom, setcd: cmdSetcd, setlevel: cmdSetlevel,
    '8ball': cmd8ball, dado: cmdDado, moeda: cmdMoeda, abraco: cmdAbraco,
    quote: cmdQuote, addquote: cmdAddquote, delquote: cmdDelquote,
    contador: cmdContador, watchtime: cmdWatchtime, top: cmdTop,
    pontos: cmdPontos, duelo: cmdDuelo,
    timeout: cmdTimeout, ban: cmdBan, unban: cmdUnban, slow: cmdSlow,
    subonly: cmdSubonly, emoteonly: cmdEmoteonly, clearchat: cmdClearchat,
    nuke: cmdNuke, raid: cmdRaid, poll: cmdPoll, votar: cmdVotar,
    pred: cmdPred, marker: cmdMarker, schedule: cmdSchedule,
  };

  const MUSIC_CMD_IDS = new Set([
    'play', 'skip', 'queue', 'np', 'vol',
    'pause', 'resume', 'stop', 'remove', 'clear', 'shuffle',
  ]);

  const ALIASES = aliasMap();

  return async function run(msg) {
    let text = String(msg.text || '').trim();
    if (!text || text.length > 500) return;
    if (msg.isEcho) return;

    const botNick = String(msg.botNick || store.state?.config?.botNick || 'alivebot1').toLowerCase();
    const escapedNick = botNick.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const mentionRe = new RegExp(`(^|\\s)@(?:${escapedNick}|alivebot1?)\\b[:,]?`, 'ig');
    const isMention = mentionRe.test(text);

    // Deduplicação de mensagens Twitch pelo messageId
    if (msg.messageId) {
      if (seenMsgIds.has(msg.messageId)) return;
      seenMsgIds.add(msg.messageId);
      if (seenMsgIds.size > 200) {
        const first = seenMsgIds.values().next().value;
        seenMsgIds.delete(first);
      }
    }

    if (await checkAutomod(text, msg)) return;

    // Rastreia presença/pontos e histórico recente (60s) para !watchtime, !pontos, !top e !nuke
    const senderLogin = String(msg.login || msg.displayName || '').toLowerCase();
    if (senderLogin) {
      const nowMs = Date.now();
      recentMessages.push({ login: senderLogin, userId: msg.userId || '', text, at: nowMs });
      if (recentMessages.length > 150) recentMessages.shift();
      const prevSeen = userSeenAt.get(senderLogin) || 0;
      const elapsedSec = prevSeen > 0 ? Math.min(300, Math.max(0, Math.round((nowMs - prevSeen) / 1000))) : 30;
      userSeenAt.set(senderLogin, nowMs);
      const ptsCfg = store.state?.config?.points;
      if (ptsCfg) {
        const curEntry = ptsCfg[senderLogin] || { pts: 0, msgs: 0, watchSec: 0, displayName: msg.displayName || senderLogin };
        ptsCfg[senderLogin] = {
          pts: (Number(curEntry.pts) || 0) + 1,
          msgs: (Number(curEntry.msgs) || 0) + 1,
          watchSec: (Number(curEntry.watchSec) || 0) + elapsedSec,
          displayName: msg.displayName || curEntry.displayName || senderLogin,
        };
      }
    }

    if (!text.startsWith('!') && !isMention) return;

    if (isMention && !text.startsWith('!')) {
      const cleaned = text.replace(mentionRe, ' ').replace(/\s+/g, ' ').trim();
      if (cleaned.startsWith('!')) {
        text = cleaned;
      } else {
        if (store.state?.config?.commands?.ia === 0) return;
        if (store.state?.config?.ai?.enabled === false) return;
        const promptArgs = cleaned ? cleaned.split(/\s+/) : [];
        try {
          await cmdIa(promptArgs, msg);
        } catch (e) {
          console.error('[alive] menção @bot:', e);
        }
        return;
      }
    }

    const [rawName, ...args] = text.slice(1).split(/\s+/);
    const name = (rawName || '').toLowerCase();
    if (!name) return;

    // Comandos personalizados criados pelo streamer/mod têm prioridade (permite sobrescrever aliases como !mortes)
    const custom = store.state.config.custom[name];
    if (custom) {
      const perm = custom.perm || (custom.modsOnly ? 'mod' : 'all');
      if (!canUserRun(perm, msg)) return;
      if (!cooldownOk(msg, name, Number(custom.cd) || 10)) return;
      let nextCount = Number(custom.count) || 0;
      if (/\{count\}|\$\(count\)/i.test(custom.text || '')) {
        nextCount += 1;
        store.update((st) => {
          if (st.config?.custom?.[name]) st.config.custom[name].count = nextCount;
        });
      }
      return send(fillVars(custom.text, msg, store.state, { args, count: nextCount }));
    }

    const meta = ALIASES.get(name);
    if (meta) {
      const isQueueToggle = meta.id === 'queue' && /^(on|off|ativar|desativar|ligar|desligar|enable|disable)$/i.test(args[0] || '');
      if (store.state.config.commands && store.state.config.commands[meta.id] === 0) return; // desligado explicitamente
      if (store.state.config.musicQueueEnabled === false && MUSIC_CMD_IDS.has(meta.id) && !isQueueToggle) return; // fila de música desativada: ignora em silêncio
      const perm = store.state.config.cmdPermissions?.[meta.id] || meta.who || 'all';
      if (!canUserRun(perm, msg)) return;                // sem permissão: ignora em silêncio
      try {
        await handlers[meta.id](args, { ...msg, invokedName: name });
      } catch (e) {
        console.error('[alive] comando ' + meta.id + ':', e);
        send(L(
          `Erro ao executar !${meta.id}, ${msg.displayName}. Tente de novo.`,
          `Error running !${meta.id}, ${msg.displayName}. Try again.`,
          `Error al ejecutar !${meta.id}, ${msg.displayName}. Intenta de nuevo.`
        ));
      }
      return;
    }
  };
}
