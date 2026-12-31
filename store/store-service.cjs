/* ==========================================================================
   ALIVE STORE — servidor da loja com storage NO TELEGRAM (zero disco)
   --------------------------------------------------------------------------
   Sem dependências externas (Node 18+, usa fetch global).

   STORAGE = GRUPO DO TELEGRAM
   ---------------------------
   O bot recebe o .zip (por mensagem no grupo/MP, ou por /api/upload),
   extrai em um diretório TEMPORÁRIO (apagado na hora), publica os assets
   no grupo e guarda SÓ METADADOS + file_id em server/index.json.
   Nada fica em disco no servidor: zips, imagens e vídeos vivem no Telegram
   e são servidos de lá sob demanda (cache em RAM, nunca em disco).

   ENDPOINTS
     GET    /                       → serve a loja (index.html)
     GET    /api/status             → bot, grupo, nº de temas
     GET    /api/themes             → temas que a loja consome
     GET    /api/themes/:id/preview → imagem de preview (do Telegram)
     GET    /api/themes/:id/asset/x → asset avulso (imagem, vídeo…) do Telegram
     GET    /api/themes/:id/download→ .zip original (do Telegram)
     GET    /api/themes/:id/info    → dados do theme.json
     POST   /api/themes/:id/notify  → reenvia o aviso no grupo
     POST   /api/upload?name=x.zip  → envia binário cru (alternativa ao grupo)
     POST   /api/reindex            → migra entradas antigas p/ storage Telegram
     POST   /api/send?text=oi       → manda texto no grupo
     GET    /api/discover           → força leitura do getUpdates
     DELETE /api/themes/:id         → apaga o tema (mensagens no grupo + índice)

   QUEM PODE PUBLICAR (cfg.allowedUsers / cfg.allowAnyMember)
     padrão: administradores do grupo. Vira "qualquer um" com allowAnyMember.
   ========================================================================== */
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const { isPublicApiPath, createPublicApiHandler } = require('./public-api.cjs');

const ROOT = __dirname;
const CONFIG_PATH = path.join(ROOT, 'server', 'config.json');
const INDEX_PATH = path.join(ROOT, 'server', 'index.json');
const TMP_ROOT = path.join(os.tmpdir(), 'alive-store');   // temporário, apagado
const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || '0.0.0.0';

const MEM_MAX = 48 * 1024 * 1024;   // cache em RAM (jamais em disco)
const MAX_ASSETS = 40;              // teto de arquivos publicados por tema

const reportRateMap = new Map();
const REPORT_WINDOW_MS = 10 * 60 * 1000;
const REPORT_MAX_PER_WINDOW = 5;
const REPORT_THEME_COOLDOWN_MS = 60 * 1000;

function getClientIp(req) {
  const xff = req.headers && req.headers['x-forwarded-for'];
  if (xff) return String(xff).split(',')[0].trim();
  return (req.socket && req.socket.remoteAddress) || 'unknown';
}

function checkReportRateLimit(req, themeId) {
  const now = Date.now();
  const ip = getClientIp(req);
  for (const [k, v] of reportRateMap.entries()) {
    if (now - v.last > REPORT_WINDOW_MS) reportRateMap.delete(k);
  }
  const ipKey = 'ip:' + ip;
  const ipRec = reportRateMap.get(ipKey) || { count: 0, start: now, last: now };
  if (now - ipRec.start > REPORT_WINDOW_MS) {
    ipRec.count = 0;
    ipRec.start = now;
  }
  if (ipRec.count >= REPORT_MAX_PER_WINDOW) {
    return { ok: false, error: 'Muitas denúncias em pouco tempo. Tente mais tarde.' };
  }
  const themeKey = 'theme:' + ip + ':' + String(themeId || '');
  const themeRec = reportRateMap.get(themeKey);
  if (themeRec && (now - themeRec.last) < REPORT_THEME_COOLDOWN_MS) {
    return { ok: false, error: 'Você já denunciou este tema recentemente.' };
  }
  ipRec.count += 1;
  ipRec.last = now;
  reportRateMap.set(ipKey, ipRec);
  reportRateMap.set(themeKey, { last: now });
  return { ok: true };
}

function getStoreAdminToken() {
  return String(process.env.STORE_ADMIN_TOKEN || process.env.ALIVE_SECRET || '').trim();
}

function requireStoreAdmin(req, res, u) {
  const expected = getStoreAdminToken();
  if (!expected) {
    if (process.env.NODE_ENV === 'production') {
      json(res, 503, { error: 'STORE_ADMIN_TOKEN não configurado no servidor' });
      return false;
    }
    const ip = getClientIp(req);
    const isLocal = ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
    if (!isLocal) {
      json(res, 401, { error: 'Acesso administrativo restrito a localhost sem STORE_ADMIN_TOKEN' });
      return false;
    }
    return true;
  }
  const auth = String((req.headers && req.headers.authorization) || '');
  const bearer = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  const got = bearer ||
    String((req.headers && req.headers['x-admin-token']) || '').trim() ||
    String((u && u.searchParams && u.searchParams.get('token')) || '').trim();
  const a = Buffer.from(got, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    json(res, 401, { error: 'Não autorizado' });
    return false;
  }
  return true;
}

/* ---------------- config ---------------- */
function readJson(p, fallback) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { return fallback; }
}
function writeJson(p, data) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(data, null, 2));
}

const cfg = readJson(CONFIG_PATH, {}) || {};
let TOKEN = process.env.TELEGRAM_TOKEN || cfg.token || '';
let storeEnabled = !!TOKEN;
let API = TOKEN ? ('https://api.telegram.org/bot' + TOKEN) : '';
let chatId = process.env.TELEGRAM_CHAT_ID || cfg.chatId || '';

function refreshEnvConfig() {
  TOKEN = process.env.TELEGRAM_TOKEN || cfg.token || TOKEN || '';
  storeEnabled = !!TOKEN;
  API = TOKEN ? ('https://api.telegram.org/bot' + TOKEN) : '';
  if (!chatId) {
    chatId = process.env.TELEGRAM_CHAT_ID || cfg.chatId || '';
  } else if (process.env.TELEGRAM_CHAT_ID) {
    chatId = process.env.TELEGRAM_CHAT_ID;
  }
}

function saveConfig() {
  if (fs.existsSync(path.dirname(CONFIG_PATH))) {
    writeJson(CONFIG_PATH, Object.assign({}, cfg, { chatId: String(chatId) }));
  }
}

/* ---------------- índice local + backup exclusivo no Telegram ---------------- */
const TG_INDEX_FILENAME = 'alive-store-index.json';
let db = readJson(INDEX_PATH, { files: [], backups: {} });
if (!db || typeof db !== 'object') db = { files: [], backups: {} };
if (!Array.isArray(db.files)) db.files = [];
if (!db.backups || typeof db.backups !== 'object') db.backups = {};
let tgSaveTimer = null;
let lastPinnedIndexMsgId = null;

const BACKUP_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_BACKUP_BYTES = 25 * 1024 * 1024;
const MAX_CONCURRENT_BACKUP_OPS = 4;
let activeBackupOps = 0;

function generateUniqueBackupCode() {
  if (!db.backups || typeof db.backups !== 'object') db.backups = {};
  for (let attempt = 0; attempt < 24; attempt++) {
    const bytes = crypto.randomBytes(8);
    let p1 = '';
    let p2 = '';
    for (let i = 0; i < 4; i++) p1 += BACKUP_ALPHABET[bytes[i] % BACKUP_ALPHABET.length];
    for (let i = 4; i < 8; i++) p2 += BACKUP_ALPHABET[bytes[i] % BACKUP_ALPHABET.length];
    const code = `ALIVE-${p1}-${p2}`;
    if (!db.backups[code]) return code;
  }
  throw new Error('Could not generate unique backup code');
}

async function tgLoadIndex() {
  if (!storeEnabled || !chatId) return null;
  try {
    const chat = await tg('getChat', { chat_id: chatId });
    const pin = chat && chat.pinned_message;
    const doc = pin && pin.document;
    if (pin && doc && doc.file_id && doc.file_name === TG_INDEX_FILENAME) {
      lastPinnedIndexMsgId = pin.message_id;
      const buf = await tgFile(doc.file_id);
      const data = JSON.parse(buf.toString('utf8'));
      if (data && Array.isArray(data.files)) return data;
    }
  } catch (e) {
    console.warn('! [store] telegram index load:', e.message);
  }
  return null;
}

async function tgSaveIndex(snapshot) {
  if (!storeEnabled || !chatId) return;
  try {
    const prevMsgId = lastPinnedIndexMsgId;
    const jsonBuf = Buffer.from(JSON.stringify(snapshot), 'utf8');
    const msg = await tg('sendDocument', {
      chat_id: chatId,
      document: { blob: new Blob([jsonBuf], { type: 'application/json' }), filename: TG_INDEX_FILENAME },
      caption: '📦 Alive Store Index (' + snapshot.files.length + ')',
      disable_notification: true
    });
    if (msg && msg.message_id) {
      lastPinnedIndexMsgId = msg.message_id;
      await tg('pinChatMessage', {
        chat_id: chatId,
        message_id: msg.message_id,
        disable_notification: true
      }).catch(() => {});
      if (prevMsgId && prevMsgId !== msg.message_id) {
        tg('deleteMessage', { chat_id: chatId, message_id: prevMsgId }).catch(() => {});
      }
    }
  } catch (e) {
    console.warn('! [store] telegram index save:', e.message);
  }
}

function saveDb() {
  writeJson(INDEX_PATH, db);
  if (tgSaveTimer) clearTimeout(tgSaveTimer);
  tgSaveTimer = setTimeout(() => {
    tgSaveTimer = null;
    tgSaveIndex(db);
  }, 800);
}

/* ---------------- Telegram ---------------- */
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

async function tg(method, fields, attempt) {
  if (!storeEnabled) {
    const err = new Error('TELEGRAM_TOKEN não configurado');
    err.code = 503;
    throw err;
  }
  attempt = attempt || 0;
  const entries = Object.entries(fields || {});
  const isMultipart = entries.some(([k, v]) => v && typeof v === 'object' && v.blob);

  let res;
  try {
    if (isMultipart) {
      const form = new FormData();
      for (const [k, v] of entries) {
        if (v && typeof v === 'object' && v.blob) form.append(k, v.blob, v.filename || 'file');
        else if (typeof v === 'object') form.append(k, JSON.stringify(v));
        else form.append(k, String(v));
      }
      res = await fetch(API + '/' + method, { method: 'POST', body: form });
    } else {
      res = await fetch(API + '/' + method, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(fields || {})
      });
    }
  } catch (e) {
    if (attempt < 3) {
      console.log('  … rede instável (' + e.message + '), tentando ' + method + ' de novo');
      await sleep(700 * (attempt + 1));
      return tg(method, fields, attempt + 1);
    }
    throw e;
  }

  const data = await res.json().catch(() => ({ ok: false, description: 'resposta inválida' }));
  if (!data.ok) {
    if (data.error_code === 429 && attempt < 4) {          // flood → espera
      const wait = ((data.parameters && data.parameters.retry_after) || 2) + 1;
      console.log('  … rate limit, aguardando ' + wait + 's');
      await sleep(wait * 1000);
      return tg(method, fields, attempt + 1);
    }
    const err = new Error(data.description || ('Telegram ' + method + ' falhou'));
    err.code = data.error_code;
    throw err;
  }
  return data.result;
}

async function getBot() { return tg('getMe'); }

async function discoverChat() {
  const updates = await tg('getUpdates', { timeout: 0, allowed_updates: JSON.stringify(['message']) });
  for (const u of updates) {
    const m = u.message;
    if (m && m.chat && (m.chat.type === 'group' || m.chat.type === 'supergroup')) {
      chatId = m.chat.id;
      saveConfig();
      return m.chat;
    }
  }
  return null;
}

/* ==========================================================================
   ARQUIVOS DO TELEGRAM — baixa sob demanda, guarda só em RAM
   ========================================================================== */
const mem = new Map();          // file_id → Buffer (LRU simples)
let memBytes = 0;

function memGet(fileId) {
  if (!mem.has(fileId)) return null;
  const buf = mem.get(fileId);
  mem.delete(fileId);           // reordena pro LRU
  mem.set(fileId, buf);
  return buf;
}
function memSet(fileId, buf) {
  mem.set(fileId, buf);
  memBytes += buf.length;
  while (memBytes > MEM_MAX && mem.size > 1) {
    const k = mem.keys().next().value;
    if (k === fileId) break;
    memBytes -= mem.get(k).length;
    mem.delete(k);
  }
}

/** Baixa um arquivo do Telegram pelo file_id (em RAM). */
async function tgFile(fileId) {
  const cached = memGet(fileId);
  if (cached) return cached;
  const file = await tg('getFile', { file_id: fileId });
  const res = await fetch('https://api.telegram.org/file/bot' + TOKEN + '/' + file.file_path);
  if (!res.ok) throw new Error('não baixou do Telegram: HTTP ' + res.status);
  const buf = Buffer.from(await res.arrayBuffer());
  memSet(fileId, buf);
  return buf;
}

/** Sobe um binário pro grupo (é o storage). */
async function sendToStorage(buffer, filename, replyTo, caption) {
  const target = storageChat();
  if (!target) throw new Error('grupo ainda não conectado (mande /start no grupo)');
  const msg = await tg('sendDocument', {
    chat_id: target,
    document: { blob: new Blob([buffer]), filename: path.basename(filename) },
    caption: caption || undefined,
    reply_to_message_id: replyTo || undefined
  });
  return msg;
}

function storageChat() {
  return chatId || null;
}

/* ==========================================================================
   EXTRAÇÃO — temporário, apagado na hora (zero disco)
   ========================================================================== */
function metaFromTheme(t) {
  return {
    themeId: t.id || t.themeId || t.theme_id || null,
    name: t.name || 'Sem nome',
    description: t.description || '',
    author: t.author || '',
    version: t.version || '1.0',
    preview_image: t.preview_image || '',
    target_profile: t.target_profile || '',
    standby: t.standby ? {
      enabled: !!t.standby.enabled,
      type: t.standby.type || '',
      file: t.standby.file || '',
      title: t.standby.title || '',
      subtitle: t.standby.subtitle || ''
    } : null,
    background: t.background ? { enabled: !!t.background.enabled, file: t.background.file || '' } : null,
    frame: t.frame ? {
      enabled: !!t.frame.enabled, file: t.frame.file || '',
      border_color: t.frame.border_color || '', border_width: t.frame.border_width
    } : null,
    viewport: t.viewport || null,
    widgets: (t.widgets || []).map(function (w) {
      return {
        name: w.name || 'Widget', type: w.type || 'image',
        file: w.file || '', width: w.width, height: w.height,
        x: w.normalized_x, y: w.normalized_y, scale: w.scale, opacity: w.opacity,
        avatar_idle_file: w.avatar_idle_file || '',
        avatar_talking_file: w.avatar_talking_file || '',
        avatar_blink_file: w.avatar_blink_file || '',
        avatar_expr1_name: w.avatar_expr1_name || '',
        avatar_expr1_file: w.avatar_expr1_file || '',
        avatar_expr2_name: w.avatar_expr2_name || '',
        avatar_expr2_file: w.avatar_expr2_file || '',
        avatar_expr3_name: w.avatar_expr3_name || '',
        avatar_expr3_file: w.avatar_expr3_file || '',
        avatar_sensitivity: w.avatar_sensitivity,
        avatar_hold_time_ms: w.avatar_hold_time_ms,
        avatar_blink_enabled: w.avatar_blink_enabled,
        avatar_transitions_enabled: w.avatar_transitions_enabled,
        avatar_manual_priority: w.avatar_manual_priority
      };
    }),
    hasLiveAvatar: (t.widgets || []).some(function (w) { return w && w.type === 'liveavatar'; }),
    chat_ticker: t.chat_ticker ? {
      enabled: t.chat_ticker.enabled !== false,
      format: t.chat_ticker.format || 'json',
      file: t.chat_ticker.file || '',
      custom_bg_file: t.chat_ticker.custom_bg_file || '',
      content: t.chat_ticker.content || '',
      name: t.chat_ticker.name || ''
    } : null,
    hasChatTicker: !!(t.chat_ticker && t.chat_ticker.enabled !== false),
    widgetCount: (t.widgets || []).length
  };
}

function walk(dir, base, out, realRoot) {
  base = base || dir;
  out = out || [];
  realRoot = realRoot || fs.realpathSync(base);
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isSymbolicLink()) continue;
    const full = path.join(dir, e.name);
    let realFull;
    try { realFull = fs.realpathSync(full); } catch (_) { continue; }
    if (!realFull.startsWith(realRoot + path.sep)) continue;
    if (e.isDirectory()) walk(full, base, out, realRoot);
    else out.push(path.relative(base, full).split(path.sep).join('/'));
  }
  return out;
}

/**
 * Abre o zip num diretório temporário e devolve um "job" com tudo que a
 * loja precisa. Chamar job.cleanup() quando terminar (apaga o temp).
 */
function makeJob(buf, name) {
  fs.mkdirSync(TMP_ROOT, { recursive: true });
  const dir = fs.mkdtempSync(path.join(TMP_ROOT, 'z'));
  const zipPath = path.join(dir, path.basename(name));
  fs.writeFileSync(zipPath, buf);

  let theme = null;
  const errors = [];
  try {
    execFileSync('unzip', ['-o', '-q', zipPath, '-d', dir], { stdio: 'pipe' });
    const tj = path.join(dir, 'theme.json');
    if (fs.existsSync(tj) && !fs.lstatSync(tj).isSymbolicLink()) {
      try { theme = metaFromTheme(JSON.parse(fs.readFileSync(tj, 'utf8'))); }
      catch (e) { errors.push('theme.json ilegível: ' + e.message); }
    } else {
      errors.push('sem theme.json (não é um tema Alive)');
    }
  } catch (e) {
    errors.push('zip inválido: ' + (e.stderr || e.message).toString().trim());
  }

  // todos os arquivos do tema (assets) — menos o zip e o theme.json
  const all = walk(dir).filter(f => f !== path.basename(zipPath) && f !== 'theme.json');
  const assets = all.slice(0, MAX_ASSETS);
  if (all.length > MAX_ASSETS) errors.push('mais de ' + MAX_ASSETS + ' arquivos: publicamos só os ' + MAX_ASSETS);

  return {
    dir: dir,
    theme: theme,
    errors: errors,
    assets: assets,                       // caminhos relativos dentro do zip
    size: buf.length,
    cleanup: function () {
      try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {}
    }
  };
}

/* ==========================================================================
   PUBLICAÇÃO — manifesto no grupo + assets como documentos (o storage)
   ========================================================================== */
function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** Manda mensagem sem deixar um erro de botão derrubar o aviso inteiro. */
async function sendSafe(fields) {
  try {
    return await tg('sendMessage', fields);
  } catch (e) {
    console.log('! sendMessage falhou (' + e.message + ') — tentando sem botão');
    const clean = Object.assign({}, fields);
    delete clean.reply_markup;
    return await tg('sendMessage', clean);
  }
}

function manifestLines(job, entryId) {
  const t = job.theme;
  if (!t) return null;
  return [
    '✅ <b>' + esc(t.name) + '</b> publicado na loja',
    'themeId: <code>' + (t.themeId || '—') + '</code>',
    'widgets: ' + t.widgetCount +
      (t.standby && t.standby.enabled ? ' · standby: ' + esc(t.standby.title) : ''),
    'autor: ' + esc(t.author || '—') + ' · v' + esc(t.version) +
      ' · ' + (job.size / 1048576).toFixed(1) + ' MB',
    'assets: ' + job.assets.length + ' arquivo(s) abaixo ⬇️'
  ];
}

/**
 * Publica um job: manda o manifesto respondendo quem enviou e joga TODOS os
 * assets do zip no grupo (é isso que vira o storage). Devolve metadados.
 */
async function publish(job, replyTo, manifestId) {
  const out = { assets: {}, assetMessageIds: [], errors: job.errors.slice() };
  const target = storageChat();
  if (!target) {
    out.errors.push('grupo não conectado — assets não publicados');
    return out;
  }
  // arquivo que não é tema: o próprio zip já é o storage, não desmontamos
  if (!job.theme || !job.dir) return out;

  let reply = manifestId || replyTo;
  for (const rel of job.assets) {
    const full = path.join(job.dir, rel);
    let buf;
    try { buf = fs.readFileSync(full); } catch (e) { continue; }
    try {
      const msg = await tg('sendDocument', {
        chat_id: target,
        document: { blob: new Blob([buf]), filename: path.basename(rel) },
        caption: rel,
        reply_to_message_id: reply || undefined
      });
      const doc = msg.document || msg.video || msg.audio || (msg.photo && msg.photo[msg.photo.length - 1]);
      if (doc && doc.file_id) {
        out.assets[rel] = {
          fileId: doc.file_id,
          size: buf.length,
          mime: doc.mime_type || (msg.video ? 'video/mp4' : null)
        };
        out.assetMessageIds.push(msg.message_id);
      }
    } catch (e) {
      out.errors.push('asset ' + rel + ': ' + e.message);
    }
  }
  return out;
}

/** Manifesto/aviso no grupo (uma mensagem por lote). */
async function sendManifest(job, replyTo, extra) {
  const lines = manifestLines(job);
  const text = lines
    ? lines.join('\n') + (extra ? '\n' + extra : '')
    : '📦 Arquivo indexado: ' + esc(job.name || 'arquivo') +
      (job.errors.length ? '\n⚠️ ' + job.errors.join('\n⚠️ ') : '');
  const pub = cfg.publicUrl;
  const kb = (pub && job.entryId)
    ? { inline_keyboard: [[{ text: '⬇️ Baixar tema', url: pub + '/api/themes/' + job.entryId + '/download' }]] }
    : null;
  try {
    return await sendSafe({
      chat_id: replyTo ? (replyTo.chatId || storageChat()) : storageChat(),
      text: text, parse_mode: 'HTML',
      reply_to_message_id: replyTo ? replyTo.messageId : undefined,
      reply_markup: kb ? JSON.stringify(kb) : undefined
    });
  } catch (e) {
    console.log('! manifesto não enviado: ' + e.message);
    return null;
  }
}

/* ==========================================================================
   INGESTÃO
   ========================================================================== */
let seq = 0;
function newId() {
  seq++;
  return 'f' + Date.now().toString(36) + seq.toString(36);
}

/**
 * Prepara (extrai em temp) e publica (manifesto + assets no grupo),
 * deduplica por themeId e salva o índice. Zero disco no final.
 */
async function ingest(buf, name, sourceMsg, zipFileId, opts) {
  opts = opts || {};
  const job = makeJob(buf, name);
  const entryId = newId();
  job.entryId = entryId;
  job.name = path.basename(name);

  const replyTo = sourceMsg
    ? { messageId: sourceMsg.message_id, chatId: sourceMsg.chat && sourceMsg.chat.id }
    : null;

  let manifest = null;
  try {
    manifest = await sendManifest(job, replyTo, opts.manifestExtra);
  } catch (e) { console.log('! manifesto: ' + e.message); }

  let pub;
  try {
    pub = await publish(job, replyTo && replyTo.messageId, manifest && manifest.message_id);
  } catch (e) {
    pub = { assets: {}, assetMessageIds: [], errors: job.errors.concat([e.message]) };
  }

  const entry = {
    id: entryId,
    name: job.name,
    kind: job.theme ? 'theme' : 'file',
    size: job.size,
    fileId: zipFileId || null,        // zip vive no Telegram
    ownedZip: !!opts.ownedZip,        // se NÓS mandamos o zip, dá pra apagar
    mime: 'application/zip',
    messageId: sourceMsg ? sourceMsg.message_id : null,
    manifestId: manifest ? manifest.message_id : null,
    uploadedAt: new Date().toISOString(),
    theme: job.theme,
    assets: pub.assets,               // { caminho: { fileId, size, mime } }
    assetMessageIds: pub.assetMessageIds,
    errors: pub.errors
  };

  // re-post do mesmo tema: SÓ substitui se for comprovadamente do MESMO AUTOR!
  // Protege o criador original contra substituição indevida por outros usuários.
  if (entry.theme) {
    const norm = s => String(s || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
    const entryName = norm(entry.theme.name);
    const entryAuthor = norm(entry.theme.author);
    const entryTid = entry.theme.themeId;

    const dup = db.files.find(f => {
      if (!f.theme) return false;
      const dupAuthor = norm(f.theme.author);

      // Se os autores forem diferentes, NUNCA substitui o tema de outro usuário!
      if (entryAuthor && dupAuthor && entryAuthor !== dupAuthor) return false;

      // Substitui se for o mesmo themeId (mesmo autor) OU (mesmo nome E mesmo autor)
      if (entryTid && f.theme.themeId && f.theme.themeId === entryTid && (!entryAuthor || entryAuthor === dupAuthor)) return true;
      if (entryName && norm(f.theme.name) === entryName && entryAuthor && entryAuthor === dupAuthor) return true;
      return false;
    });

    if (dup && dup.id !== entryId) {
      db.files = db.files.filter(f => f.id !== dup.id);
      cleanupMessages(dup).catch(function () {});
    }
  }

  db.files.unshift(entry);
  saveDb();
  job.cleanup();

  console.log('✔ ' + entry.name +
    (entry.theme ? '  [tema: ' + entry.theme.name + ', ' + entry.theme.widgetCount + ' widgets, ' +
      Object.keys(entry.assets).length + ' assets no grupo]' : '  [sem theme.json]'));
  entry.errors.forEach(x => console.log('   ! ' + x));
  return entry;
}

/** Apaga as mensagens que NÓS mandamos (assets/zip de uma entrada). */
async function cleanupMessages(entry) {
  if (!chatId) return;
  const ids = (entry.assetMessageIds || []).slice();
  if (entry.ownedZip && entry.messageId) ids.push(entry.messageId);
  for (const id of ids) {
    try { await tg('deleteMessage', { chat_id: chatId, message_id: id }); }
    catch (e) { /* mensagem pode já ter saído do grupo */ }
  }
}

function findThemeEntry(rawId) {
  const id = String(rawId || '').trim();
  if (!id) return null;
  return db.files.find(f =>
    f.id === id ||
    (f.theme && f.theme.themeId === id) ||
    ('tema-' + (f.theme && f.theme.themeId)) === id ||
    ('tema-' + f.id) === id
  ) || null;
}

async function deleteThemeEntry(entry) {
  if (!entry) return false;
  await cleanupMessages(entry);
  if (entry.manifestId && chatId) {
    try { await tg('deleteMessage', { chat_id: chatId, message_id: entry.manifestId }); } catch (e) {}
  }
  db.files = db.files.filter(f => f.id !== entry.id);
  saveDb();
  return true;
}

async function isModerator(userId, targetChatId) {
  const uid = Number(userId);
  if (!uid) return false;
  const list = Array.isArray(cfg.allowedUsers) ? cfg.allowedUsers.map(Number) : [];
  if (list.includes(uid)) return true;
  const cid = targetChatId || chatId;
  if (!cid) return false;
  try {
    const mem = await tg('getChatMember', { chat_id: cid, user_id: uid });
    return mem.status === 'creator' || mem.status === 'administrator';
  } catch (e) {
    return false;
  }
}

/* ==========================================================================
   QUEM PODE PUBLICAR
   ========================================================================== */
async function canPublish(m) {
  if (cfg.allowAnyMember === true) return true;
  const uid = m.from && m.from.id;
  if (!uid) return false;
  const list = Array.isArray(cfg.allowedUsers) ? cfg.allowedUsers : [];
  if (list.indexOf(uid) !== -1) return true;

  if (m.chat && (m.chat.type === 'group' || m.chat.type === 'supergroup')) {
    try {
      const mem = await tg('getChatMember', { chat_id: m.chat.id, user_id: uid });
      return mem.status === 'creator' || mem.status === 'administrator';
    } catch (e) { return false; }
  }
  return false;   // MP de quem não está na lista
}

/* ==========================================================================
   LOTE — dá pra mandar vários zips de uma vez no grupo
   ========================================================================== */
let pending = [];
let flushTimer = null;
let flushing = false;

function scheduleFlush() {
  if (flushTimer) clearTimeout(flushTimer);
  flushTimer = setTimeout(flushDocs, 1500);
}

async function flushDocs() {
  flushTimer = null;
  if (flushing) return;
  flushing = true;
  try {
    while (pending.length) {
      const batch = pending.splice(0, pending.length);
      console.log('↓ lote de ' + batch.length + ' arquivo(s)…');
      const done = [];
      for (const m of batch) {
        const label = (m.document && m.document.file_name) || 'arquivo';
        try {
          const buf = await tgFile(m.document.file_id);
          const entry = await ingest(buf, label, m, m.document.file_id, {});
          done.push(entry);
        } catch (err) {
          console.log('✖ ' + label + ': ' + err.message);
          try {
            await sendSafe({
              chat_id: m.chat.id,
              text: '❌ Não consegui processar <b>' + esc(label) + '</b>: ' + esc(err.message),
              parse_mode: 'HTML', reply_to_message_id: m.message_id
            });
          } catch (e) {}
        }
      }
      if (done.length > 1) {
        console.log('  lote publicado: ' + done.length + ' arquivo(s)');
      }
    }
  } finally {
    flushing = false;
  }
}

/* ---------------- comandos + updates ---------------- */
let updateOffset = Number(cfg.updateOffset || 0);

async function handleCommand(m) {
  const text = (m.text || '').trim();
  const cmdMatch = text.match(/^\/([a-zA-Z0-9_]+)(?:@\w+)?(?:\s+([\s\S]+))?$/);
  if (!cmdMatch) return false;
  const cmd = cmdMatch[1].toLowerCase();
  const arg = (cmdMatch[2] || '').trim();

  if (/^(start|ajuda|help|status)$/.test(cmd)) {
    const who = (m.from && (m.from.first_name || m.from.username)) || 'você';
    const lines = [
      '👋 Olá, ' + esc(who) + '! Sou o storage da <b>Alive Store</b>.',
      '',
      '📦 Me mande o tema <code>.zip</code> (respondendo esta mensagem ou direto) que eu:',
      '  1. leio o <code>theme.json</code>',
      '  2. publico os <b>assets no grupo</b> (imagens, vídeos, standby)',
      '  3. respondo aqui com o resumo e a loja já mostra o tema',
      '',
      '♻️ Reenviar o mesmo tema <b>substitui</b> o anterior (não duplica).',
      '👥 Vários de uma vez pode — respondo tudo numa mensagem só.',
      '',
      '🛡️ <b>Moderação (admins):</b>',
      '• <code>/temas</code> — lista os temas publicados e seus IDs',
      '• <code>/excluir ID</code> — apaga um tema (ou responda a mensagem dele com <code>/excluir</code>)'
    ];
    try {
      await sendSafe({
        chat_id: m.chat.id, text: lines.join('\n'), parse_mode: 'HTML',
        reply_to_message_id: m.message_id
      });
    } catch (e) { console.log('! comando: ' + e.message); }
    return true;
  }

  if (/^(temas|listar|themes)$/.test(cmd)) {
    const ok = await isModerator(m.from && m.from.id, m.chat && m.chat.id);
    if (!ok) {
      await sendSafe({
        chat_id: m.chat.id,
        text: '❌ Apenas <b>administradores</b> podem listar os temas.',
        parse_mode: 'HTML', reply_to_message_id: m.message_id
      }).catch(() => {});
      return true;
    }
    const items = db.files.filter(f => f.kind === 'theme');
    if (!items.length) {
      await sendSafe({
        chat_id: m.chat.id,
        text: '📭 Nenhum tema publicado no índice.',
        parse_mode: 'HTML', reply_to_message_id: m.message_id
      }).catch(() => {});
      return true;
    }
    const shown = items.slice(0, 30).map(f => {
      const name = (f.theme && f.theme.name) || f.name || f.id;
      const author = (f.theme && f.theme.author) || '—';
      return '• <b>' + esc(name) + '</b> — <code>' + esc(f.id) + '</code> (' + esc(author) + ')';
    });
    if (items.length > 30) shown.push('\n… e mais ' + (items.length - 30) + ' tema(s).');
    await sendSafe({
      chat_id: m.chat.id,
      text: '📋 <b>Temas na loja (' + items.length + '):</b>\n\n' + shown.join('\n') + '\n\nUse <code>/excluir ID</code> para remover.',
      parse_mode: 'HTML', reply_to_message_id: m.message_id
    }).catch(() => {});
    return true;
  }

  if (/^(excluir|deletar|delete|remover)$/.test(cmd)) {
    const ok = await isModerator(m.from && m.from.id, m.chat && m.chat.id);
    if (!ok) {
      await sendSafe({
        chat_id: m.chat.id,
        text: '❌ Apenas <b>administradores</b> podem excluir temas.',
        parse_mode: 'HTML', reply_to_message_id: m.message_id
      }).catch(() => {});
      return true;
    }

    let entry = arg ? findThemeEntry(arg) : null;
    if (!entry && !arg && m.reply_to_message) {
      const rep = m.reply_to_message;
      entry = db.files.find(f =>
        f.messageId === rep.message_id ||
        f.manifestId === rep.message_id ||
        (Array.isArray(f.assetMessageIds) && f.assetMessageIds.includes(rep.message_id))
      ) || null;
      if (!entry && rep.text) {
        const idMatch = rep.text.match(/Tema:\s*.*?\(([^)\s]+)\)/i);
        if (idMatch) entry = findThemeEntry(idMatch[1]);
      }
    }

    if (!entry) {
      const msgText = arg
        ? ('❌ Tema <code>' + esc(arg) + '</code> não encontrado no índice.')
        : 'ℹ️ Uso: <code>/excluir ID_DO_TEMA</code>\nOu responda a mensagem do tema/denúncia com <code>/excluir</code>.\nUse <code>/temas</code> para ver os IDs.';
      await sendSafe({
        chat_id: m.chat.id,
        text: msgText,
        parse_mode: 'HTML', reply_to_message_id: m.message_id
      }).catch(() => {});
      return true;
    }

    const themeName = (entry.theme && entry.theme.name) || entry.name || entry.id;
    await deleteThemeEntry(entry);
    await sendSafe({
      chat_id: m.chat.id,
      text: '🗑️ Tema <b>' + esc(themeName) + '</b> (<code>' + esc(entry.id) + '</code>) excluído da loja e do grupo.',
      parse_mode: 'HTML', reply_to_message_id: m.message_id
    }).catch(() => {});
    return true;
  }

  return false;
}

async function handleCallbackQuery(cq) {
  const data = String((cq && cq.data) || '');
  const match = /^report_(del|keep):(.+)$/.exec(data);
  if (!match) return;

  const action = match[1];
  const targetId = match[2];
  const msg = cq.message;
  const targetChatId = msg && msg.chat && msg.chat.id;

  const ok = await isModerator(cq.from && cq.from.id, targetChatId);
  if (!ok) {
    await tg('answerCallbackQuery', {
      callback_query_id: cq.id,
      text: '❌ Apenas administradores podem moderar denúncias.',
      show_alert: true
    }).catch(() => {});
    return;
  }

  const modLabel = (cq.from && (cq.from.username ? '@' + cq.from.username : cq.from.first_name)) || 'Admin';
  let statusLine = '';
  let toastText = '';

  if (action === 'del') {
    const entry = findThemeEntry(targetId);
    if (entry) {
      await deleteThemeEntry(entry);
      toastText = '🗑️ Tema excluído da loja!';
      statusLine = '\n\n🗑️ <b>Excluído</b> por ' + esc(modLabel);
    } else {
      toastText = '⚠️ Tema não encontrado (já excluído ou estático).';
      statusLine = '\n\n⚠️ <b>Não encontrado no índice</b> (verificado por ' + esc(modLabel) + ')';
    }
  } else {
    toastText = '✅ Tema mantido na loja!';
    statusLine = '\n\n✅ <b>Mantido</b> por ' + esc(modLabel);
  }

  await tg('answerCallbackQuery', {
    callback_query_id: cq.id,
    text: toastText
  }).catch(() => {});

  if (msg && targetChatId && msg.message_id) {
    const baseText = esc(msg.text || '🚩 DENÚNCIA DE TEMA');
    await tg('editMessageText', {
      chat_id: targetChatId,
      message_id: msg.message_id,
      text: baseText + statusLine,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
      reply_markup: { inline_keyboard: [] }
    }).catch(() => {});
  }
}

async function pollLoop() {
  try {
    const updates = await tg('getUpdates', {
      timeout: 0,
      offset: updateOffset,
      allowed_updates: JSON.stringify(['message', 'callback_query'])
    });
    for (const u of updates) {
      updateOffset = u.update_id + 1;
      if (u.callback_query) {
        await handleCallbackQuery(u.callback_query);
        continue;
      }
      const m = u.message;
      if (!m) continue;

      // grupo novo: grava o id e manda a âncora
      if (!chatId && m.chat && (m.chat.type === 'group' || m.chat.type === 'supergroup')) {
        chatId = m.chat.id;
        saveConfig();
        console.log('✔ grupo detectado: ' + (m.chat.title || '') + ' (' + chatId + ')');
        sendSafe({
          chat_id: chatId,
          text: '✅ <b>Storage da loja conectado</b>\n\n' +
            'Me mande o tema <code>.zip</code> respondendo ESTA mensagem.\n' +
            '(Para aceitar mensagem de qualquer membro, desative a privacidade: ' +
            '@BotFather → /setprivacy → <b>Disable</b>.)',
          parse_mode: 'HTML'
        }).catch(function (e) { console.log('! âncora: ' + e.message); });
      }

      if (await handleCommand(m)) continue;

      if (m.document) {
        const ok = await canPublish(m).catch(() => false);
        if (!ok) {
          sendSafe({
            chat_id: m.chat.id,
            text: '❌ Só <b>administradores</b> podem publicar na loja.',
            parse_mode: 'HTML', reply_to_message_id: m.message_id
          }).catch(function () {});
          continue;
        }
        pending.push(m);
      }
    }
    if (updates.length) { cfg.updateOffset = updateOffset; saveConfig(); }
    if (pending.length) scheduleFlush();
  } catch (e) /* rede instável: tenta de novo no próximo tick */ {}
}

/* ==========================================================================
   HTTP
   ========================================================================== */
function json(res, code, obj) {
  if (res.headersSent || res.writableEnded) return true;
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(obj, null, 2));
  return true;
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', c => {
      size += c.length;
      if (size > limit) { reject(new Error('arquivo maior que ' + Math.round(limit / 1024 / 1024) + 'MB')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.webp': 'image/webp', '.gif': 'image/gif',
  '.zip': 'application/zip', '.mp4': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime',
  '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg'
};
function mimeOf(file) { return MIME[path.extname(file).toLowerCase()] || 'application/octet-stream'; }

/** Envia um Buffer com suporte a Range (vídeo). */
function sendBuffer(req, res, buf, mime, filename, maxAge) {
  const range = req.headers.range;
  const common = {
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'public, max-age=' + (maxAge || 3600)
  };
  if (filename) common['Content-Disposition'] = 'attachment; filename="' + filename + '"';

  if (range) {
    const m = /bytes=(\d*)-(\d*)/.exec(range);
    if (m) {
      let start = m[1] ? parseInt(m[1], 10) : 0;
      let end = m[2] ? parseInt(m[2], 10) : buf.length - 1;
      if (isNaN(start) || start >= buf.length) {
        res.writeHead(416, Object.assign({ 'Content-Range': 'bytes */' + buf.length }, common));
        return res.end();
      }
      end = Math.min(end, buf.length - 1);
      res.writeHead(206, Object.assign({
        'Content-Type': mime,
        'Content-Range': 'bytes ' + start + '-' + end + '/' + buf.length,
        'Content-Length': end - start + 1
      }, common));
      return res.end(buf.subarray(start, end + 1));
    }
  }
  res.writeHead(200, Object.assign({ 'Content-Type': mime, 'Content-Length': buf.length }, common));
  res.end(buf);
  return true;
}

function serveStatic(req, res, urlPath) {
  let rel = decodeURIComponent(urlPath.split('?')[0]);
  if (rel === '/' || rel === '') rel = '/index.html';
  if (rel.startsWith('/server/') || rel === '/store-service.cjs') {
    res.writeHead(403);
    res.end('403');
    return;
  }
  const full = path.normalize(path.join(ROOT, rel));
  if (!full.startsWith(ROOT + path.sep)) { res.writeHead(403); res.end('403'); return; }
  fs.readFile(full, (err, buf) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('404 — ' + rel); return; }
    res.writeHead(200, { 'Content-Type': mimeOf(full) });
    res.end(buf);
  });
}

function extractFromZipBuffer(zipBuf, targetFile) {
  if (!zipBuf || !targetFile) return null;
  const cleanTarget = String(targetFile).replace(/\\/g, '/').replace(/^\/+/, '');
  if (!cleanTarget || cleanTarget.includes('..') || cleanTarget.includes('\0') || cleanTarget.startsWith('-')) return null;
  const baseTarget = path.basename(cleanTarget);
  if (!baseTarget || baseTarget.startsWith('-')) return null;
  const tmpZip = path.join(TMP_ROOT, 'extract_' + Date.now() + '_' + Math.random().toString(36).slice(2) + '.zip');
  try {
    fs.mkdirSync(TMP_ROOT, { recursive: true });
    fs.writeFileSync(tmpZip, zipBuf);
    try {
      return execFileSync('unzip', ['-p', '--', tmpZip, cleanTarget], { maxBuffer: 60 * 1024 * 1024, stdio: ['pipe', 'pipe', 'ignore'] });
    } catch (e1) {
      return execFileSync('unzip', ['-p', '--', tmpZip, baseTarget], { maxBuffer: 60 * 1024 * 1024, stdio: ['pipe', 'pipe', 'ignore'] });
    }
  } catch (e) {
    return null;
  } finally {
    try { fs.rmSync(tmpZip, { force: true }); } catch (e) {}
  }
}

function findAsset(entry, rel) {
  if (!entry.assets) return null;
  const clean = decodeURIComponent(rel).replace(/\\/g, '/').replace(/^\/+/, '');
  if (entry.assets[clean]) return entry.assets[clean];
  const base = path.basename(clean);
  for (const k of Object.keys(entry.assets)) {
    if (path.basename(k) === base) return entry.assets[k];
  }
  return null;
}

const STORE_API_EXACT = new Set([
  '/api/proxy-image',
  '/api/tmdb/images',
  '/api/omarchy/themes',
  '/api/omarchy/images',
  '/api/status',
  '/api/discover',
  '/api/send',
  '/api/upload',
  '/api/reindex',
  '/api/themes',
  '/api/backup/upload',
  '/api/backup/download',
]);

function isStoreApiPath(p) {
  return STORE_API_EXACT.has(p) || p.startsWith('/api/themes/') || isPublicApiPath(p);
}

const handlePublicApi = createPublicApiHandler({
  getDb: () => db,
  findThemeEntry,
  findAsset,
  tgFile,
  memGet,
  memSet,
  extractFromZipBuffer,
  sendBuffer,
  mimeOf,
  readBody,
  makeJob,
  sendToStorage,
  ingest,
  saveDb,
  isStorageReady: () => !!(storeEnabled && chatId),
  getClientIp,
  checkReportRateLimit,
  submitReport: async (entry, { reason, details }) => {
    const escTg = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const themeName = String((entry.theme && entry.theme.name) || entry.id).slice(0, 120);
    const authorName = String((entry.theme && entry.theme.author) || '—').slice(0, 80);
    const text =
      '🚩 <b>DENÚNCIA DE TEMA (API v1)</b>\n' +
      '• <b>Tema:</b> ' + escTg(themeName) + ' (<code>' + escTg(entry.id) + '</code>)\n' +
      '• <b>Autor:</b> ' + escTg(authorName) + '\n' +
      '• <b>Motivo:</b> ' + escTg(reason) +
      (details ? ('\n• <b>Detalhes:</b> ' + escTg(details)) : '');
    const cbId = String(entry.id).slice(0, 48);
    const fields = {
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
      reply_markup: {
        inline_keyboard: [[
          { text: '🗑️ Excluir', callback_data: 'report_del:' + cbId },
          { text: '✅ Manter', callback_data: 'report_keep:' + cbId }
        ]]
      }
    };
    const replyId = entry.manifestId || entry.messageId;
    if (replyId) fields.reply_to_message_id = replyId;
    await tg('sendMessage', fields);
  }
});

/* ---------------- rotas ---------------- */
async function handleStoreRequest(req, res, u) {
  const p = u.pathname;

  if (p === '/store') {
    res.writeHead(301, { Location: '/store/' + (u.search || '') });
    res.end();
    return true;
  }

  if (p.startsWith('/store/')) {
    serveStatic(req, res, p.slice('/store'.length));
    return true;
  }

  if (!isStoreApiPath(p)) {
    return false;
  }

  await handleStoreApi(req, res, u, p);
  return true;
}

async function handleStoreApi(req, res, u, p) {
  try {
    if (isPublicApiPath(p)) {
      return await handlePublicApi(req, res, u, p);
    }
    if (p === '/api/tmdb/images') {
      const type = u.searchParams.get('type') === 'movie' ? 'movie' : 'tv';
      const id = String(u.searchParams.get('id') || '').replace(/[^0-9]/g, '');
      if (!id) return json(res, 400, { error: 'id inválido' });
      const tmdbKey = process.env.TMDB_API_KEY || '5e5da432e96174227b25086fe8637985';
      const memKey = 'tmdb_imgs:' + type + ':' + id;
      let cached = memGet(memKey);
      if (cached) {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=3600' });
        res.end(cached);
        return true;
      }
      const r = await fetch(`https://api.themoviedb.org/3/${type}/${id}/images?api_key=${tmdbKey}`);
      if (!r.ok) return json(res, r.status, { error: 'TMDB HTTP ' + r.status });
      const txt = await r.text();
      memSet(memKey, Buffer.from(txt, 'utf8'));
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=3600' });
      res.end(txt);
      return true;
    }

    if (p === '/api/omarchy/themes') {
      const q = String(u.searchParams.get('q') || '').trim().toLowerCase();
      const page = Math.max(1, parseInt(u.searchParams.get('page') || '1', 10) || 1);
      const limit = Math.min(48, Math.max(1, parseInt(u.searchParams.get('limit') || '24', 10) || 24));
      const cacheKey = `omarchy_themes_v3:${q}:${page}:${limit}`;
      let cached = memGet(cacheKey);
      if (cached) {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=60' });
        res.end(cached);
        return true;
      }

      // 1. Carrega índice completo do sitemap.xml (1000+ temas e sempre atualizado) + catalog.json fallback
      let allSlugsBuf = memGet('omarchy_all_slugs_v2');
      let allSlugs = allSlugsBuf ? JSON.parse(allSlugsBuf.toString('utf8')) : null;
      if (!allSlugs) {
        const seededSlugs = ['city-783', '1984', 'lumon', 'crimson-gold', 'omaclaus', 'sleighride'];
        let gotRemote = false;
        try {
          const [smXml, homeHtml] = await Promise.all([
            fetch('https://themes.omarchy.org/sitemap.xml', { headers: { 'User-Agent': 'Mozilla/5.0' } }).then(r => r.ok ? r.text() : ''),
            fetch('https://themes.omarchy.org/', { headers: { 'User-Agent': 'Mozilla/5.0' } }).then(r => r.ok ? r.text() : ''),
          ]);
          const homeSlugs = [...homeHtml.matchAll(/href="\/themes\/([a-z0-9-]+)"/g)].map(m => m[1]);
          const smSlugs = [...smXml.matchAll(/\/themes\/([a-z0-9-]+)/g)].map(m => m[1]);
          allSlugs = [...new Set([...seededSlugs, ...homeSlugs, ...smSlugs])];
          gotRemote = (homeSlugs.length + smSlugs.length) > 0;
        } catch {
          allSlugs = seededSlugs;
        }
        // Só cacheia o índice se realmente veio do sitemap/home (nunca trava o cache com apenas 6 itens)
        if (gotRemote && allSlugs.length > seededSlugs.length) {
          memSet('omarchy_all_slugs_v2', Buffer.from(JSON.stringify(allSlugs), 'utf8'));
        }
      }

      // Se a lista remota do sitemap falhou (< 10 itens), complementa com o catalog.json estático (sem rate-limit)
      let catalogItems = null;
      if (allSlugs.length <= 10) {
        try {
          const catBuf = memGet('omarchy_static_catalog_v1');
          let catJson = catBuf ? JSON.parse(catBuf.toString('utf8')) : null;
          if (!catJson) {
            const rawCat = await fetch('https://raw.githubusercontent.com/Alisuuu/imprim-omarchy-assets/main/catalog.json', {
              headers: { 'User-Agent': 'Mozilla/5.0' }
            }).then(r => r.ok ? r.text() : '');
            if (rawCat) {
              catJson = JSON.parse(rawCat);
              memSet('omarchy_static_catalog_v1', Buffer.from(rawCat, 'utf8'));
            }
          }
          if (catJson && Array.isArray(catJson.items)) {
            const baseUrl = String(catJson.baseUrl || 'https://raw.githubusercontent.com/Alisuuu/imprim-omarchy-assets/main/').replace(/\/?$/, '/');
            catalogItems = catJson.items
              .filter(it => it && (it.url || it.path))
              .map(it => {
                const rawUrl = it.url ? String(it.url).trim() : (baseUrl + String(it.path).replace(/^\/+/, '').split('/').map(encodeURIComponent).join('/'));
                const title = String(it.title || rawUrl.split('/').pop().replace(/\.[^.]+$/, '')).trim();
                const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'omarchy';
                return { slug, repo: '', name: title, author: 'Omarchy', previewUrl: rawUrl };
              });
          }
        } catch {}
      }

      if (catalogItems && catalogItems.length > allSlugs.length) {
        const filteredCat = q
          ? catalogItems.filter(it => it.name.toLowerCase().includes(q) || it.slug.includes(q))
          : catalogItems;
        const total = filteredCat.length;
        const start = (page - 1) * limit;
        const items = filteredCat.slice(start, start + limit);
        const payload = JSON.stringify({ ok: true, total, page, limit, items });
        memSet(cacheKey, Buffer.from(payload, 'utf8'));
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=60' });
        res.end(payload);
        return true;
      }

      const filtered = q
        ? allSlugs.filter(s => s.includes(q.replace(/\s+/g, '-')) || s.replace(/-/g, ' ').includes(q))
        : allSlugs;
      const total = filtered.length;
      const start = (page - 1) * limit;
      const pageSlugs = filtered.slice(start, start + limit);

      const items = (await Promise.all(pageSlugs.map(async (slug) => {
        const itemCacheKey = 'omarchy_slug_meta_v2:' + slug;
        const cBuf = memGet(itemCacheKey);
        if (cBuf) return JSON.parse(cBuf.toString('utf8'));
        try {
          const pageHtml = await fetch('https://themes.omarchy.org/themes/' + encodeURIComponent(slug), {
            headers: { 'User-Agent': 'Mozilla/5.0' }
          }).then(r => r.ok ? r.text() : '');
          if (!pageHtml) return null;
          const repo = [...pageHtml.matchAll(/https:\/\/github\.com\/([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)/g)]
            .map(x => x[1])
            .find(r => !r.toLowerCase().startsWith('omacom/omarchy'));
          if (!repo) return null;
          const [owner, repoName] = repo.split('/');
          const clean = repoName.replace(/^omarchy[-_]/i, '').replace(/[-_]theme$/i, '').replace(/[-_]+/g, ' ').trim();
          const title = clean.replace(/\b\w/g, c => c.toUpperCase()) || slug.replace(/-/g, ' ');
          const cdnMatch = pageHtml.match(/https:\/\/cdn\.themes\.omarchy\.org\/[^"'\s>]+?\.(?:webp|png|jpg|jpeg)/i);
          let previewUrl = cdnMatch ? cdnMatch[0] : '';
          try {
            const bgHtml = await fetch(`https://github.com/${repo}/tree/HEAD/backgrounds`, {
              headers: { 'User-Agent': 'Mozilla/5.0' }
            }).then(r => r.ok ? r.text() : '');
            const bgMatch = bgHtml && bgHtml.match(/"(backgrounds\/[^"]+\.(?:jpg|jpeg|png|webp))"/i);
            if (bgMatch && bgMatch[1]) {
              previewUrl = `https://raw.githubusercontent.com/${repo}/HEAD/` + bgMatch[1].split('/').map(encodeURIComponent).join('/');
            }
          } catch {}
          const obj = { slug, repo, name: title, author: owner, previewUrl };
          memSet(itemCacheKey, Buffer.from(JSON.stringify(obj), 'utf8'));
          return obj;
        } catch {
          return null;
        }
      }))).filter(Boolean);

      const payload = JSON.stringify({ ok: true, total, page, limit, items });
      if (items.length > 0) {
        memSet(cacheKey, Buffer.from(payload, 'utf8'));
      }
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=60' });
      res.end(payload);
      return true;
    }

    if (p === '/api/omarchy/images') {
      const repo = String(u.searchParams.get('repo') || '').replace(/[^a-zA-Z0-9_./-]/g, '');
      if (!repo || !repo.includes('/')) return json(res, 400, { error: 'repo inválido' });
      const memKey = 'omarchy_imgs_v2:' + repo.toLowerCase();
      let cached = memGet(memKey);
      if (cached) {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=3600' });
        res.end(cached);
        return true;
      }
      try {
        const ghHeaders = { 'User-Agent': 'Mozilla/5.0' };
        const meta = await fetch(`https://api.github.com/repos/${repo}`, { headers: ghHeaders }).then(r => r.ok ? r.json() : null).catch(() => null);
        const branch = (meta && meta.default_branch) || 'HEAD';
        const tree = await fetch(`https://api.github.com/repos/${repo}/git/trees/${branch}?recursive=1`, { headers: ghHeaders }).then(r => r.ok ? r.json() : null).catch(() => null);
        const blobs = (tree && Array.isArray(tree.tree)) ? tree.tree.filter(t => t.type === 'blob').map(t => t.path) : [];
        const rawBase = `https://raw.githubusercontent.com/${repo}/${branch}/`;
        let backdrops = blobs
          .filter(x => /^backgrounds\/.*\.(jpg|jpeg|png|webp)$/i.test(x))
          .map(x => rawBase + x.split('/').map(encodeURIComponent).join('/'));
        if (!backdrops.length && blobs.length) {
          backdrops = blobs
            .filter(x => /\.(jpg|jpeg|png|webp)$/i.test(x) && !/preview/i.test(x))
            .map(x => rawBase + x.split('/').map(encodeURIComponent).join('/'));
        }
        // Fallback sem rate-limit da api.github.com: lê lista de backgrounds direto do HTML do GitHub
        if (!backdrops.length) {
          const bgHtml = await fetch(`https://github.com/${repo}/tree/HEAD/backgrounds`, { headers: ghHeaders }).then(r => r.ok ? r.text() : '').catch(() => '');
          if (bgHtml) {
            const seen = new Set();
            for (const m of bgHtml.matchAll(/"(backgrounds\/[^"]+\.(?:jpg|jpeg|png|webp))"/gi)) {
              const rawUrl = `https://raw.githubusercontent.com/${repo}/HEAD/` + m[1].split('/').map(encodeURIComponent).join('/');
              if (!seen.has(rawUrl)) {
                seen.add(rawUrl);
                backdrops.push(rawUrl);
              }
            }
          }
        }
        let palette = { bg: '#14161D', dark_bg: '#0B0D12', fg: '#ECEFF2', accent: '#A78BFA', border: '#8B93A6' };
        const colorFile = blobs.find(x => /(^|\/)colors\.toml$/i.test(x)) || blobs.find(x => /(^|\/)alacritty\.toml$/i.test(x));
        const colorCandidates = colorFile
          ? [rawBase + colorFile.split('/').map(encodeURIComponent).join('/')]
          : [
              `https://raw.githubusercontent.com/${repo}/HEAD/colors.toml`,
              `https://raw.githubusercontent.com/${repo}/HEAD/alacritty.toml`
            ];
        let colorTxt = '';
        for (const cUrl of colorCandidates) {
          colorTxt = await fetch(cUrl, { headers: ghHeaders }).then(r => r.ok ? r.text() : '').catch(() => '');
          if (colorTxt && colorTxt.includes('#')) break;
        }
        if (colorTxt) {
          const map = {};
          for (const rawLine of colorTxt.split('\n')) {
            const line = rawLine.trim();
            if (!line || line.startsWith('#') || !line.includes('=')) continue;
            const eq = line.indexOf('=');
            const k = line.slice(0, eq).trim().toLowerCase();
            const m = line.slice(eq + 1).match(/#([0-9a-fA-F]{6})/);
            if (m) map[k] = '#' + m[1].toUpperCase();
          }
          const resolvedAccent = map.accent || map.text_accent || map.color4 || map.color6 || map.blue || map.color2 || map.color1 || map.red || palette.accent;
          palette = {
            bg: map.background || map.bg || palette.bg,
            dark_bg: map.darker_bg || map.dark_bg || map.background || palette.dark_bg,
            fg: map.foreground || map.fg || map.bright_fg || palette.fg,
            accent: resolvedAccent,
            border: map.border || resolvedAccent || palette.border,
          };
        }
        const payload = JSON.stringify({ ok: true, repo, branch, backdrops, logos: [], palette });
        memSet(memKey, Buffer.from(payload, 'utf8'));
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=3600' });
        res.end(payload);
        return true;
      } catch (e) {
        return json(res, 502, { error: e.message });
      }
    }

    if (p === '/api/proxy-image') {
      const targetUrl = u.searchParams.get('url');
      if (!targetUrl || (!targetUrl.startsWith('https://image.tmdb.org/') && !targetUrl.startsWith('http://image.tmdb.org/') && !targetUrl.startsWith('https://raw.githubusercontent.com/') && !targetUrl.startsWith('https://cdn.themes.omarchy.org/'))) {
        json(res, 400, { error: 'url inválida ou não autorizada' });
        return true;
      }
      try {
        const memKey = 'img:' + targetUrl;
        let buf = memGet(memKey);
        // O MIME precisa ser derivado da URL também no cache-hit: senão imagens viram "image/png" e o browser pode recusar renderizar.
        let mime = mimeOf(targetUrl.split('?')[0]);
        if (!buf) {
          const r = await fetch(targetUrl, { headers: { 'User-Agent': 'Mozilla/5.0' } });
          if (!r.ok) return json(res, 404, { error: 'imagem não encontrada' });
          buf = Buffer.from(await r.arrayBuffer());
          const upstream = r.headers.get('content-type');
          if (upstream && upstream.startsWith('image/')) mime = upstream;
          memSet(memKey, buf);
        }
        res.writeHead(200, {
          'Content-Type': mime,
          'Access-Control-Allow-Origin': '*',
          'Cache-Control': 'public, max-age=86400'
        });
        return res.end(buf);
      } catch (e) {
        return json(res, 502, { error: e.message });
      }
    }

    if (p === '/health' || p === '/api/health') {
      return json(res, 200, { ok: true, status: 'healthy', uptime: process.uptime() });
    }

    if (p === '/api/status') {
      return json(res, 200, {
        ok: true,
        chatReady: !!chatId,
        storage: 'telegram',
        ramCacheBytes: memBytes,
        files: db.files.length,
        themes: db.files.filter(f => f.kind === 'theme').length,
        assets: db.files.reduce((s, f) => s + Object.keys(f.assets || {}).length, 0)
      });
    }

    if (p === '/api/discover') {
      if (!requireStoreAdmin(req, res, u)) return true;
      const chat = await discoverChat();
      return json(res, 200, { found: !!chat, chatId: chatId || null, chat: chat || null });
    }

    if (p === '/api/send' && req.method === 'POST') {
      if (!requireStoreAdmin(req, res, u)) return true;
      if (!chatId) return json(res, 400, { error: 'chatId não definido' });
      const text = u.searchParams.get('text') || 'teste';
      const msg = await tg('sendMessage', { chat_id: chatId, text });
      return json(res, 200, { ok: true, messageId: msg.message_id });
    }

    if (p === '/api/backup/upload' && req.method === 'POST') {
      if (!storeEnabled || !chatId) {
        return json(res, 503, { error: 'Telegram storage unavailable' });
      }
      if (activeBackupOps >= MAX_CONCURRENT_BACKUP_OPS) {
        return json(res, 429, { error: 'Server busy, try again shortly' });
      }
      activeBackupOps++;
      try {
        const body = await readBody(req, MAX_BACKUP_BYTES);
        if (!body || !body.length) return json(res, 400, { error: 'Empty backup file' });
        if (body.length < 4 || body[0] !== 0x50 || body[1] !== 0x4B) {
          return json(res, 400, { error: 'Invalid backup archive (expected ZIP)' });
        }
        const code = generateUniqueBackupCode();
        const kb = Math.max(1, Math.round(body.length / 1024));
        const msg = await sendToStorage(
          body,
          `alive_backup_${code}.zip`,
          null,
          `☁️ Cloud Backup ${code} (${kb} KB)`
        );
        const fileId = msg && msg.document && msg.document.file_id;
        if (!fileId) {
          return json(res, 502, { error: 'Failed to store backup on Telegram' });
        }
        const entry = {
          code,
          fileId,
          messageId: msg.message_id || null,
          size: body.length,
          createdAt: Date.now()
        };
        db.backups[code] = entry;
        saveDb();
        return json(res, 200, {
          ok: true,
          code: entry.code,
          size: entry.size,
          createdAt: entry.createdAt
        });
      } finally {
        activeBackupOps = Math.max(0, activeBackupOps - 1);
      }
    }

    if (p === '/api/backup/download' && req.method === 'GET') {
      // Verificação de autenticação
      if (!req.headers.authorization || !verifyToken(req.headers.authorization)) {
        return json(res, 401, { error: 'Autenticação necessária' });
      }

      if (!storeEnabled || !chatId) {
        return json(res, 503, { error: 'Telegram storage unavailable' });
      }
      const code = String(u.searchParams.get('code') || '').trim().toUpperCase();
      if (!code || code.length > 32 || !/^[A-Z0-9-]+$/.test(code)) {
        return json(res, 400, { error: 'Invalid backup code' });
      }
      if (!db.backups || typeof db.backups !== 'object') db.backups = {};
      let entry = db.backups[code];
      if (!entry && Object.keys(db.backups).length === 0) {
        await syncFromTelegram().catch(() => {});
        entry = db.backups[code];
      }
      if (!entry || !entry.fileId) {
        return json(res, 404, { error: 'Backup not found for this code' });
      }
      if (activeBackupOps >= MAX_CONCURRENT_BACKUP_OPS) {
        return json(res, 429, { error: 'Server busy, try again shortly' });
      }
      activeBackupOps++;
      try {
        const file = await tg('getFile', { file_id: entry.fileId });
        const tgRes = await fetch('https://api.telegram.org/file/bot' + TOKEN + '/' + file.file_path);
        if (!tgRes.ok) {
          return json(res, 502, { error: 'Failed to download backup from Telegram' });
        }
        const buf = Buffer.from(await tgRes.arrayBuffer());
        res.writeHead(200, {
          'Content-Type': 'application/zip',
          'Content-Length': buf.length,
          'Content-Disposition': `attachment; filename="alive_backup_${code}.zip"`,
          'Cache-Control': 'no-store'
        });
        return res.end(buf);
      } finally {
        activeBackupOps = Math.max(0, activeBackupOps - 1);
      }
    }

    function verifyToken(authHeader) {
      if (!authHeader) return false;
      const token = authHeader.split(' ')[1];
      try {
        // Substitua pela lógica real de verificação de token do seu sistema
        // Exemplo usando JWT (adicione a dependência se necessário)
        // const jwt = require('jsonwebtoken');
        // const decoded = jwt.verify(token, process.env.JWT_SECRET || 'fallback-secret');
        // return !!decoded;
        return true; // Placeholder: substitua por verificação real
      } catch {
        return false;
      }
    }

    if (p === '/api/upload' && req.method === 'POST') {
      const name = path.basename(u.searchParams.get('name') || ('arquivo-' + Date.now() + '.bin'));
      const body = await readBody(req, 50 * 1024 * 1024);   // limite do bot: 50MB
      if (!body.length) return json(res, 400, { error: 'corpo vazio' });
      if (!chatId) return json(res, 503, { error: 'grupo não conectado — mande /start no grupo antes' });

      // o zip também vai pro grupo (é o storage); depois publica os assets
      let zipFileId = null, zipMsgId = null;
      try {
        const msg = await sendToStorage(body, name, null, '📦 ' + name);
        zipFileId = msg.document && msg.document.file_id;
        zipMsgId = msg.message_id;
      } catch (e) {
        return json(res, 502, { error: 'não consegui guardar o zip no grupo: ' + e.message });
      }

      const entry = await ingest(body, name, null, zipFileId, { ownedZip: true });
      if (zipMsgId) { entry.messageId = zipMsgId; saveDb(); }
      const safeFile = {
        id: entry.id,
        name: entry.name,
        kind: entry.kind,
        size: entry.size,
        mime: entry.mime,
        uploadedAt: entry.uploadedAt,
        theme: entry.theme
      };
      return json(res, 200, {
        ok: true, file: safeFile, theme: entry.theme, errors: entry.errors,
        assets: Object.keys(entry.assets),
        url: '/api/themes/' + entry.id
      });
    }

    if (p === '/api/reindex' && req.method === 'POST') {
      if (!requireStoreAdmin(req, res, u)) return true;
      // migra entradas antigas (que tinham arquivo em disco) pro Telegram
      const report = [];
      for (const f of db.files) {
        try {
          let buf = null;
          if (f.fileId) buf = await tgFile(f.fileId);
          else if (f.zipPath && fs.existsSync(f.zipPath)) buf = fs.readFileSync(f.zipPath);
          if (!buf) { report.push(f.id + ': sem zip'); continue; }

          if (!f.fileId) {                       // zip nunca foi pro grupo
            const msg = await sendToStorage(buf, f.name, null, '📦 ' + f.name);
            f.fileId = msg.document && msg.document.file_id;
            f.messageId = msg.message_id;
            f.ownedZip = true;
          }

          const job = makeJob(buf, f.name);
          const manifest = await sendManifest(job, null);
          const pub = await publish(job, null, manifest && manifest.message_id);
          f.theme = job.theme;
          f.errors = pub.errors;
          f.assets = pub.assets;
          f.assetMessageIds = pub.assetMessageIds;
          f.manifestId = manifest ? manifest.message_id : null;
          f.kind = job.theme ? 'theme' : 'file';
          job.cleanup();
          if (f.zipPath) { try { fs.rmSync(path.dirname(f.zipPath), { recursive: true, force: true }); } catch (e) {} }
          f.zipPath = null;
          report.push(f.id + ': ' + Object.keys(f.assets).length + ' assets');
        } catch (e) {
          report.push(f.id + ': ERRO ' + e.message);
        }
      }
      saveDb();
      // limpa o diretório de cache antigo, se sobrou vazio
      try {
        const cache = path.join(ROOT, 'server', 'cache');
        if (fs.existsSync(cache) && walk(cache).length === 0) fs.rmSync(cache, { recursive: true, force: true });
      } catch (e) {}
      return json(res, 200, { ok: true, report: report });
    }

    /* ---------------- TEMAS (o que a loja consome) ---------------- */
    if (p === '/api/themes' && req.method === 'GET') {
      const themes = db.files.filter(f => f.kind === 'theme' && f.theme).map(f => {
        const assetBase = '/api/themes/' + f.id + '/asset/';
        const assetUrl = (file) => {
          if (!file) return null;
          const clean = String(file).replace(/\\/g, '/').replace(/^\/+/, '');
          return assetBase + clean.split('/').map(encodeURIComponent).join('/');
        };
        const standbyUrl = (f.theme.standby && f.theme.standby.enabled && f.theme.standby.file)
          ? assetUrl(f.theme.standby.file)
          : null;
        return {
          id: f.id,
          name: f.theme.name,
          description: f.theme.description,
          author: f.theme.author,
          version: f.theme.version,
          size: f.size,
          uploadedAt: f.uploadedAt,
          widgetCount: f.theme.widgetCount,
          widgets: (f.theme.widgets || []).map(w => Object.assign({}, w, { url: assetUrl(w.file) })),
          standby: f.theme.standby,
          frame: f.theme.frame,
          background: f.theme.background,
          viewport: f.theme.viewport,
          target_profile: f.theme.target_profile,
          themeId: f.theme.themeId,
          chat_ticker: f.theme.chat_ticker || null,
          hasChatTicker: !!f.theme.hasChatTicker,
          standbyUrl: standbyUrl,
          assetBase: assetBase,
          preview_image: f.theme.preview_image || '',
          previewUrl: assetUrl(f.theme.preview_image) || null,
          downloadUrl: '/api/themes/' + f.id + '/download',
          infoUrl: '/api/themes/' + f.id,
          assetCount: Object.keys(f.assets || {}).length
        };
      });
      return json(res, 200, { count: themes.length, themes: themes });
    }

    /* denúncia de tema → marca membros/admins do grupo no Telegram */
    if (/^\/api\/themes\/[^/]+\/report$/.test(p) && req.method === 'POST') {
      if (!chatId) return json(res, 503, { ok: false, error: 'grupo ainda não conectado' });
      const rawId = decodeURIComponent(p.split('/')[3] || '');
      const rl = checkReportRateLimit(req, rawId);
      if (!rl.ok) return json(res, 429, { ok: false, error: rl.error });
      const rawBody = await readBody(req, 64 * 1024);
      let payload = {};
      try { payload = JSON.parse(rawBody.toString('utf8') || '{}'); } catch (e) {}

      const entry = findThemeEntry(rawId);
      const themeName = String((entry && entry.theme && entry.theme.name) || payload.themeName || rawId).slice(0, 120);
      const authorName = String((entry && entry.theme && entry.theme.author) || payload.author || '—').slice(0, 80);
      const reason = String(payload.reason || 'other').slice(0, 100);
      const details = String(payload.details || '').trim().slice(0, 400);

      const escTg = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

      let mentions = [];
      try {
        const admins = await tg('getChatAdministrators', { chat_id: chatId });
        if (Array.isArray(admins)) {
          for (const m of admins) {
            const u = m && m.user;
            if (!u || u.is_bot) continue;
            if (u.username) {
              mentions.push('@' + escTg(u.username));
            } else {
              const label = escTg(u.first_name || 'Admin');
              mentions.push('<a href="tg://user?id=' + u.id + '">' + label + '</a>');
            }
          }
        }
      } catch (e) {}

      if (Array.isArray(cfg.allowedUsers)) {
        for (const uid of cfg.allowedUsers) {
          if (!uid) continue;
          const tag = '<a href="tg://user?id=' + Number(uid) + '">Mod</a>';
          if (!mentions.some(x => x.includes('id=' + uid))) mentions.push(tag);
        }
      }

      const mentionLine = mentions.length ? ('\n\n🔔 ' + mentions.join(' ')) : '';
      const text =
        '🚩 <b>DENÚNCIA DE TEMA</b>\n' +
        '• <b>Tema:</b> ' + escTg(themeName) + ' (<code>' + escTg((entry && entry.id) || rawId) + '</code>)\n' +
        '• <b>Autor:</b> ' + escTg(authorName) + '\n' +
        '• <b>Motivo:</b> ' + escTg(reason) +
        (details ? ('\n• <b>Detalhes:</b> ' + escTg(details)) : '') +
        mentionLine;

      const cbId = String((entry && entry.id) || rawId).slice(0, 48);
      const fields = {
        chat_id: chatId,
        text,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
        reply_markup: {
          inline_keyboard: [[
            { text: '🗑️ Excluir', callback_data: 'report_del:' + cbId },
            { text: '✅ Manter', callback_data: 'report_keep:' + cbId }
          ]]
        }
      };
      const replyId = entry && (entry.manifestId || entry.messageId);
      if (replyId) fields.reply_to_message_id = replyId;

      try {
        const msg = await tg('sendMessage', fields);
        return json(res, 200, { ok: true, messageId: msg ? msg.message_id : null, tagged: mentions.length });
      } catch (e) {
        return json(res, 502, { ok: false, error: e.message, code: e.code || null });
      }
    }

    /* reenvia o aviso do tema no grupo */
    if (/^\/api\/themes\/[^/]+\/notify$/.test(p) && req.method === 'POST') {
      if (!requireStoreAdmin(req, res, u)) return true;
      const entry = db.files.find(f => f.id === p.split('/')[3]);
      if (!entry) return json(res, 404, { error: 'tema não encontrado' });
      if (!chatId) return json(res, 400, { error: 'grupo ainda não detectado' });
      try {
        const job = {
          theme: entry.theme,
          assets: Object.keys(entry.assets || {}),
          size: entry.size,
          errors: entry.errors || [],
          entryId: entry.id,
          name: entry.name
        };
        const msg = await sendManifest(job, null);
        return json(res, 200, {
          ok: true, sentTo: chatId,
          messageId: msg ? msg.message_id : null,
          theme: entry.theme ? entry.theme.name : null,
          assets: job.assets.length
        });
      } catch (e) {
        return json(res, 502, { ok: false, error: e.message, code: e.code || null });
      }
    }

    /* apaga o tema: mensagens no grupo + índice */
    if (/^\/api\/themes\/[^/]+$/.test(p) && req.method === 'DELETE') {
      if (!requireStoreAdmin(req, res, u)) return true;
      const id = decodeURIComponent(p.split('/')[3] || '');
      const entry = findThemeEntry(id);
      if (!entry) return json(res, 404, { error: 'tema não encontrado' });
      await deleteThemeEntry(entry);
      return json(res, 200, { ok: true, removed: entry.id });
    }

    /* assets extraídos → servidos direto do Telegram */
    const assetRoute = /^\/api\/themes\/([^/]+)\/asset\/(.+)$/.exec(p);
    if (assetRoute && req.method === 'GET') {
      const entry = db.files.find(f => f.id === assetRoute[1]);
      if (!entry) return json(res, 404, { error: 'tema não encontrado' });
      const asset = findAsset(entry, assetRoute[2]);
      if (asset && asset.fileId) {
        const buf = await tgFile(asset.fileId);
        return sendBuffer(req, res, buf, asset.mime || mimeOf(assetRoute[2]), null, 86400);
      }
      // Se não foi publicado individualmente no grupo (ex: standby.mp4 ou outro asset), extrai sob demanda do zip original no Telegram!
      if (entry.fileId) {
        const memKey = 'asset:' + entry.id + ':' + assetRoute[2];
        let buf = memGet(memKey);
        if (!buf) {
          const zipBuf = await tgFile(entry.fileId);
          buf = extractFromZipBuffer(zipBuf, decodeURIComponent(assetRoute[2]));
          if (buf) memSet(memKey, buf);
        }
        if (buf) {
          return sendBuffer(req, res, buf, mimeOf(assetRoute[2]), null, 86400);
        }
      }
      return json(res, 404, { error: 'asset não encontrado' });
    }

    const themeRoute = /^\/api\/themes\/([^/]+)(\/(preview|download|info))?$/.exec(p);
    if (themeRoute && req.method === 'GET') {
      const entry = db.files.find(f => f.id === themeRoute[1]);
      if (!entry) return json(res, 404, { error: 'tema não encontrado' });
      const kind = themeRoute[3];

      if (kind === 'preview') {
        const asset = entry.theme && entry.theme.preview_image
          ? findAsset(entry, entry.theme.preview_image) : null;
        if (!asset) return json(res, 404, { error: 'sem preview' });
        const buf = await tgFile(asset.fileId);
        return sendBuffer(req, res, buf, asset.mime || 'image/png', null, 3600);
      }

      if (kind === 'download') {
        if (!entry.fileId) return json(res, 404, { error: 'zip indisponível' });
        const buf = await tgFile(entry.fileId);
        return sendBuffer(req, res, buf, 'application/zip', entry.name, 3600);
      }

      if (kind === 'info') {
        if (!entry.theme) return json(res, 404, { error: 'sem theme.json' });
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
        return res.end(JSON.stringify(entry.theme, null, 2));
      }

      return json(res, 200, {
        id: entry.id, name: entry.name, size: entry.size, uploadedAt: entry.uploadedAt,
        mime: entry.mime, kind: entry.kind, errors: entry.errors || [],
        theme: entry.theme,
        assets: Object.keys(entry.assets || {}),
        previewUrl: entry.theme && entry.theme.preview_image
          ? '/api/themes/' + entry.id + '/asset/' + encodeURIComponent(entry.theme.preview_image) : null,
        downloadUrl: '/api/themes/' + entry.id + '/download'
      });
    }

    if (p.startsWith('/api/')) {
      json(res, 404, { error: 'rota desconhecida' });
      return true;
    }

    serveStatic(req, res, p);
    return true;
  } catch (e) {
    json(res, e.code === 503 ? 503 : 500, { error: e.message, code: e.code || null });
    return true;
  }
}

let pollTimer = null;

function getStoreStatus() {
  return {
    enabled: storeEnabled,
    chatReady: !!chatId,
    themes: db.files.filter(f => f.kind === 'theme').length,
    files: db.files.length,
  };
}

async function syncFromTelegram() {
  const remoteDb = await tgLoadIndex();
  if (remoteDb && (Array.isArray(remoteDb.files) || (remoteDb.backups && typeof remoteDb.backups === 'object'))) {
    const byId = new Map(db.files.map(f => [f.id, f]));
    let merged = 0;
    if (Array.isArray(remoteDb.files)) {
      for (const rf of remoteDb.files) {
        if (!rf || !rf.id) continue;
        if (!byId.has(rf.id)) {
          db.files.push(rf);
          byId.set(rf.id, rf);
          merged++;
        }
      }
    }
    if (!db.backups || typeof db.backups !== 'object') db.backups = {};
    let mergedBackups = 0;
    if (remoteDb.backups && typeof remoteDb.backups === 'object') {
      for (const [code, b] of Object.entries(remoteDb.backups)) {
        if (b && b.fileId && !db.backups[code]) {
          db.backups[code] = b;
          mergedBackups++;
        }
      }
    }
    if (merged > 0 || mergedBackups > 0) {
      writeJson(INDEX_PATH, db);
      console.log('✔ [store] restaurados ' + merged + ' tema(s) e ' + mergedBackups + ' backup(s) do índice no Telegram');
    }
    return { ok: true, total: db.files.length, backups: Object.keys(db.backups).length, merged };
  }
  return { ok: false, total: db.files.length, merged: 0 };
}

/* ---------------- boot ---------------- */
async function initStore() {
  refreshEnvConfig();
  if (!storeEnabled) {
    console.log('! [store] TELEGRAM_TOKEN não configurado — loja ativa apenas em modo estático');
    return;
  }

  try {
    const bot = await getBot();
    console.log('✔ [store] bot conectado: @' + bot.username + ' (' + bot.first_name + ')');
  } catch (e) {
    console.error('✖ [store] token inválido ou sem internet (loja seguirá sem polling):', e.message);
    return;
  }

  try {
    const res = await syncFromTelegram();
    if (!res.ok && db.files.length > 0 && chatId) {
      tgSaveIndex(db);
    } else if (!res.ok && chatId) {
      // Retry once after 8s in case Telegram API was briefly unreachable on cold start
      setTimeout(() => { syncFromTelegram().catch(() => {}); }, 8000);
    }
  } catch (e) {
    console.warn('! [store] falha ao sincronizar índice do Telegram:', e.message);
    setTimeout(() => { syncFromTelegram().catch(() => {}); }, 8000);
  }

  if (!chatId) {
    console.log('! [store] grupo ainda não conectado — mande /start no grupo do bot');
  } else {
    console.log('✔ [store] storage: grupo ' + chatId + ' (Telegram, zero disco)');
  }
  console.log('✔ [store] índice: ' + db.files.length + ' entrada(s) · ' +
    db.files.reduce((s, f) => s + Object.keys(f.assets || {}).length, 0) + ' asset(s) com file_id');

  // limpa sobras de versões antigas que gravavam em disco
  try {
    const cache = path.join(ROOT, 'server', 'cache');
    if (fs.existsSync(cache) && walk(cache).length === 0) fs.rmSync(cache, { recursive: true, force: true });
  } catch (e) {}
  try { fs.rmSync(TMP_ROOT, { recursive: true, force: true }); } catch (e) {}

  if (!pollTimer) {
    pollTimer = setInterval(pollLoop, 2500);
    pollLoop();
  }
}

module.exports = {
  initStore,
  handleStoreRequest,
  getStoreStatus,
};
