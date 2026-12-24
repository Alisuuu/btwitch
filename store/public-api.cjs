'use strict';

const path = require('path');

const UPLOAD_WINDOW_MS = 10 * 60 * 1000;
const UPLOAD_MAX_PER_WINDOW = 10;
const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;
const uploadRateMap = new Map();

const MESSAGES = {
  en: {
    rate_limit: 'Upload rate limit exceeded. Please try again later.',
    storage_unavailable: 'Store storage is temporarily unavailable.',
    empty_body: 'Empty request body. Send a .zip binary payload.',
    invalid_zip: 'Invalid archive. Expected a .zip file.',
    invalid_theme_json: 'Invalid package: missing or unreadable theme.json',
    missing_liveavatar: 'Package does not contain a liveavatar widget.',
    storage_persist_failed: 'Failed to persist package in storage.',
    invalid_encoding: 'Invalid URL encoding.',
    invalid_asset_path: 'Invalid asset path.',
    item_not_found: 'Item not found.',
    avatar_not_found: 'Avatar not found.',
    report_unavailable: 'Report service temporarily unavailable.',
    invalid_json: 'Invalid JSON body.',
    missing_reason: 'Missing required field: reason.',
    invalid_item_id: 'Invalid item id.',
    asset_not_found: 'Asset not found.',
    preview_not_available: 'Preview not available.',
    archive_unavailable: 'Package archive unavailable.',
    unknown_endpoint: 'Unknown API v1 endpoint.'
  },
  pt: {
    rate_limit: 'Limite de envios excedido. Tente novamente mais tarde.',
    storage_unavailable: 'Armazenamento da loja temporariamente indisponível.',
    empty_body: 'Corpo da requisição vazio. Envie um arquivo .zip binário.',
    invalid_zip: 'Arquivo inválido. Era esperado um .zip.',
    invalid_theme_json: 'Pacote inválido: theme.json ausente ou ilegível.',
    missing_liveavatar: 'O pacote não contém um widget liveavatar.',
    storage_persist_failed: 'Falha ao salvar o pacote no armazenamento.',
    invalid_encoding: 'Codificação de URL inválida.',
    invalid_asset_path: 'Caminho de asset inválido.',
    item_not_found: 'Item não encontrado.',
    avatar_not_found: 'Live Avatar não encontrado.',
    report_unavailable: 'Serviço de denúncia temporariamente indisponível.',
    invalid_json: 'Corpo JSON inválido.',
    missing_reason: 'Campo obrigatório ausente: reason.',
    invalid_item_id: 'ID do item inválido.',
    asset_not_found: 'Asset não encontrado.',
    preview_not_available: 'Preview indisponível.',
    archive_unavailable: 'Arquivo .zip do pacote indisponível.',
    unknown_endpoint: 'Endpoint da API v1 desconhecido.'
  }
};

function resolveLang(req, u) {
  const qLang = String((u && u.searchParams && u.searchParams.get('lang')) || '').trim().toLowerCase();
  if (qLang.startsWith('pt')) return 'pt';
  if (qLang.startsWith('en')) return 'en';
  const hdr = String((req && req.headers && req.headers['accept-language']) || '').toLowerCase();
  if (hdr.startsWith('pt')) return 'pt';
  return 'en';
}

function msg(lang, key) {
  return (MESSAGES[lang] && MESSAGES[lang][key]) || MESSAGES.en[key] || key;
}

function setCorsHeaders(res) {
  if (!res || typeof res.setHeader !== 'function') return;
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept');
  res.setHeader('Access-Control-Max-Age', '86400');
}

function publicJson(res, code, obj) {
  if (res.headersSent || res.writableEnded) return true;
  setCorsHeaders(res);
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(JSON.stringify(obj, null, 2));
  return true;
}

function checkUploadRateLimit(getClientIp, req) {
  const now = Date.now();
  const ip = getClientIp(req);
  for (const [k, v] of uploadRateMap.entries()) {
    if (now - v.last > UPLOAD_WINDOW_MS) uploadRateMap.delete(k);
  }
  const rec = uploadRateMap.get(ip) || { count: 0, start: now, last: now };
  if (now - rec.start > UPLOAD_WINDOW_MS) {
    rec.count = 0;
    rec.start = now;
  }
  if (rec.count >= UPLOAD_MAX_PER_WINDOW) {
    return { ok: false, error: 'Upload rate limit exceeded. Please try again later.' };
  }
  rec.count += 1;
  rec.last = now;
  uploadRateMap.set(ip, rec);
  return { ok: true };
}

function isLiveAvatarTheme(theme) {
  if (!theme) return false;
  if (theme.hasLiveAvatar) return true;
  return Array.isArray(theme.widgets) && theme.widgets.some(w => w && w.type === 'liveavatar');
}

function encodeAssetPath(file) {
  if (!file) return null;
  const clean = String(file).replace(/\\/g, '/').replace(/^\/+/, '');
  if (!clean) return null;
  return clean.split('/').map(encodeURIComponent).join('/');
}

function sanitizeThemeItem(entry, opts) {
  if (!entry || !entry.theme) return null;
  const t = entry.theme;
  const isAvatar = isLiveAvatarTheme(t);
  const routeKind = (opts && opts.forceKind) || (isAvatar ? 'avatars' : 'themes');
  const itemBase = '/api/v1/' + routeKind + '/' + encodeURIComponent(entry.id);
  const assetBase = itemBase + '/assets/';

  const assetUrl = (file) => {
    const encoded = encodeAssetPath(file);
    return encoded ? (assetBase + encoded) : null;
  };

  const widgets = Array.isArray(t.widgets) ? t.widgets.map(w => {
    const out = {
      name: w.name || 'Widget',
      type: w.type || 'image',
      file: w.file || '',
      url: assetUrl(w.file),
      width: w.width ?? null,
      height: w.height ?? null,
      x: w.x ?? null,
      y: w.y ?? null,
      scale: w.scale ?? 1,
      opacity: w.opacity ?? 1
    };
    if (w.type === 'liveavatar') {
      out.avatar_idle_file = w.avatar_idle_file || '';
      out.avatar_talking_file = w.avatar_talking_file || '';
      out.avatar_blink_file = w.avatar_blink_file || '';
      out.avatar_expr1_name = w.avatar_expr1_name || '';
      out.avatar_expr1_file = w.avatar_expr1_file || '';
      out.avatar_expr2_name = w.avatar_expr2_name || '';
      out.avatar_expr2_file = w.avatar_expr2_file || '';
      out.avatar_expr3_name = w.avatar_expr3_name || '';
      out.avatar_expr3_file = w.avatar_expr3_file || '';
      out.avatar_sensitivity = w.avatar_sensitivity ?? 50;
      out.avatar_hold_time_ms = w.avatar_hold_time_ms ?? 180;
      out.avatar_blink_enabled = w.avatar_blink_enabled !== false;
      out.avatar_transitions_enabled = w.avatar_transitions_enabled !== false;
      out.avatar_manual_priority = w.avatar_manual_priority !== false;
    }
    return out;
  }) : [];

  let liveAvatar = null;
  if (isAvatar) {
    const av = (t.widgets || []).find(w => w && w.type === 'liveavatar') || {};
    const expressions = [
      av.avatar_expr1_file ? {
        slot: 1,
        name: av.avatar_expr1_name || 'Expression 1',
        file: av.avatar_expr1_file,
        url: assetUrl(av.avatar_expr1_file)
      } : null,
      av.avatar_expr2_file ? {
        slot: 2,
        name: av.avatar_expr2_name || 'Expression 2',
        file: av.avatar_expr2_file,
        url: assetUrl(av.avatar_expr2_file)
      } : null,
      av.avatar_expr3_file ? {
        slot: 3,
        name: av.avatar_expr3_name || 'Expression 3',
        file: av.avatar_expr3_file,
        url: assetUrl(av.avatar_expr3_file)
      } : null
    ].filter(Boolean);

    liveAvatar = {
      idleUrl: assetUrl(av.avatar_idle_file || av.file),
      talkingUrl: assetUrl(av.avatar_talking_file),
      blinkUrl: assetUrl(av.avatar_blink_file),
      sensitivity: av.avatar_sensitivity ?? 50,
      holdTimeMs: av.avatar_hold_time_ms ?? 180,
      blinkEnabled: av.avatar_blink_enabled !== false,
      transitionsEnabled: av.avatar_transitions_enabled !== false,
      manualPriority: av.avatar_manual_priority !== false,
      expressions
    };
  }

  const standby = t.standby ? {
    enabled: !!t.standby.enabled,
    type: t.standby.type || '',
    file: t.standby.file || '',
    url: (t.standby.enabled && t.standby.file) ? assetUrl(t.standby.file) : null,
    title: t.standby.title || '',
    subtitle: t.standby.subtitle || ''
  } : null;

  const background = t.background ? {
    enabled: !!t.background.enabled,
    file: t.background.file || '',
    url: (t.background.enabled && t.background.file) ? assetUrl(t.background.file) : null
  } : null;

  const frame = t.frame ? {
    enabled: !!t.frame.enabled,
    file: t.frame.file || '',
    url: (t.frame.enabled && t.frame.file) ? assetUrl(t.frame.file) : null,
    borderColor: t.frame.border_color || '',
    borderWidth: t.frame.border_width ?? 0
  } : null;

  const assets = Object.keys(entry.assets || {}).map(key => {
    const a = entry.assets[key] || {};
    return {
      name: key,
      mime: a.mime || null,
      size: a.size ?? null,
      url: assetUrl(key)
    };
  });

  const chatTicker = t.chat_ticker ? {
    enabled: t.chat_ticker.enabled !== false,
    format: t.chat_ticker.format || 'json',
    file: t.chat_ticker.file || '',
    fileUrl: t.chat_ticker.file ? assetUrl(t.chat_ticker.file) : null,
    customBgFile: t.chat_ticker.custom_bg_file || '',
    customBgUrl: t.chat_ticker.custom_bg_file ? assetUrl(t.chat_ticker.custom_bg_file) : null,
    content: t.chat_ticker.content || '',
    name: t.chat_ticker.name || ''
  } : null;

  return {
    id: entry.id,
    themeId: t.themeId || null,
    name: t.name || 'Untitled',
    description: t.description || '',
    author: t.author || '',
    version: t.version || '1.0',
    category: isAvatar ? 'liveavatar' : 'theme',
    hasLiveAvatar: isAvatar,
    hasChatTicker: !!(t.hasChatTicker || (chatTicker && chatTicker.enabled)),
    targetProfile: t.target_profile || '',
    size: entry.size || 0,
    uploadedAt: entry.uploadedAt || null,
    previewUrl: t.preview_image ? assetUrl(t.preview_image) : null,
    downloadUrl: itemBase + '/download',
    infoUrl: itemBase,
    assetBase,
    widgetCount: widgets.length,
    standby,
    background,
    frame,
    viewport: t.viewport || null,
    widgets,
    liveAvatar,
    chatTicker,
    assets
  };
}

function filterAndPaginate(items, u) {
  const q = String(u.searchParams.get('q') || '').trim().toLowerCase();
  const author = String(u.searchParams.get('author') || '').trim().toLowerCase();
  const typeFilter = String(u.searchParams.get('type') || '').trim().toLowerCase();

  let filtered = items;
  if (typeFilter === 'theme') {
    filtered = filtered.filter(i => !i.hasLiveAvatar);
  } else if (typeFilter === 'liveavatar' || typeFilter === 'avatar') {
    filtered = filtered.filter(i => i.hasLiveAvatar);
  }
  if (author) {
    filtered = filtered.filter(i => String(i.author || '').toLowerCase().includes(author));
  }
  if (q) {
    filtered = filtered.filter(i =>
      String(i.name || '').toLowerCase().includes(q) ||
      String(i.description || '').toLowerCase().includes(q) ||
      String(i.author || '').toLowerCase().includes(q)
    );
  }

  const total = filtered.length;
  const offsetRaw = parseInt(u.searchParams.get('offset') || '0', 10);
  const limitRaw = parseInt(u.searchParams.get('limit') || '0', 10);
  const offset = (!isNaN(offsetRaw) && offsetRaw > 0) ? offsetRaw : 0;
  const limit = (!isNaN(limitRaw) && limitRaw > 0) ? Math.min(limitRaw, 100) : 0;

  const paged = limit > 0 ? filtered.slice(offset, offset + limit) : filtered.slice(offset);
  return { total, count: paged.length, offset, limit: limit || null, items: paged };
}

function isPublicApiPath(p) {
  return p === '/api/v1' || p.startsWith('/api/v1/');
}

function createPublicApiHandler(deps) {
  const {
    getDb,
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
    isStorageReady,
    getClientIp
  } = deps;

  return async function handlePublicApi(req, res, u, p) {
    if (!isPublicApiPath(p)) return false;

    if (req.method === 'OPTIONS') {
      setCorsHeaders(res);
      res.writeHead(204);
      res.end();
      return true;
    }

    const lang = resolveLang(req, u);

    if ((p === '/api/v1' || p === '/api/v1/health') && req.method === 'GET') {
      const db = getDb();
      const allThemes = (db.files || []).filter(f => f.kind === 'theme' && f.theme);
      const avatarsCount = allThemes.filter(f => isLiveAvatarTheme(f.theme)).length;
      return publicJson(res, 200, {
        ok: true,
        apiVersion: 'v1',
        themesCount: allThemes.length - avatarsCount,
        avatarsCount,
        totalCount: allThemes.length,
        endpoints: {
          health: 'GET /api/v1/health',
          listThemes: 'GET /api/v1/themes?type=theme|liveavatar&q=&author=&limit=&offset=',
          getTheme: 'GET /api/v1/themes/:id',
          downloadTheme: 'GET /api/v1/themes/:id/download',
          previewTheme: 'GET /api/v1/themes/:id/preview',
          assetTheme: 'GET /api/v1/themes/:id/assets/:path',
          uploadTheme: 'POST /api/v1/themes?name=pack.zip',
          reportTheme: 'POST /api/v1/themes/:id/report',
          listAvatars: 'GET /api/v1/avatars?q=&author=&limit=&offset=',
          getAvatar: 'GET /api/v1/avatars/:id',
          downloadAvatar: 'GET /api/v1/avatars/:id/download',
          previewAvatar: 'GET /api/v1/avatars/:id/preview',
          assetAvatar: 'GET /api/v1/avatars/:id/assets/:path',
          uploadAvatar: 'POST /api/v1/avatars?name=avatar.zip',
          reportAvatar: 'POST /api/v1/avatars/:id/report'
        }
      });
    }

    if (p === '/api/v1/themes' && req.method === 'GET') {
      const db = getDb();
      const items = (db.files || [])
        .filter(f => f.kind === 'theme' && f.theme)
        .map(f => sanitizeThemeItem(f))
        .filter(Boolean);
      const paged = filterAndPaginate(items, u);
      return publicJson(res, 200, {
        ok: true,
        count: paged.count,
        total: paged.total,
        offset: paged.offset,
        limit: paged.limit,
        themes: paged.items
      });
    }

    if (p === '/api/v1/avatars' && req.method === 'GET') {
      const db = getDb();
      const items = (db.files || [])
        .filter(f => f.kind === 'theme' && f.theme && isLiveAvatarTheme(f.theme))
        .map(f => sanitizeThemeItem(f, { forceKind: 'avatars' }))
        .filter(Boolean);
      const paged = filterAndPaginate(items, u);
      return publicJson(res, 200, {
        ok: true,
        count: paged.count,
        total: paged.total,
        offset: paged.offset,
        limit: paged.limit,
        avatars: paged.items
      });
    }

    if ((p === '/api/v1/themes' || p === '/api/v1/avatars' || p === '/api/v1/upload') && req.method === 'POST') {
      const rl = checkUploadRateLimit(getClientIp, req);
      if (!rl.ok) {
        return publicJson(res, 429, { ok: false, error: msg(lang, 'rate_limit') });
      }
      if (!isStorageReady()) {
        return publicJson(res, 503, { ok: false, error: msg(lang, 'storage_unavailable') });
      }

      const rawName = u.searchParams.get('name') || ('package-' + Date.now() + '.zip');
      const safeName = path.basename(String(rawName)).replace(/[^a-zA-Z0-9._-]/g, '_') || ('package-' + Date.now() + '.zip');
      const body = await readBody(req, MAX_UPLOAD_BYTES);
      if (!body || !body.length) {
        return publicJson(res, 400, { ok: false, error: msg(lang, 'empty_body') });
      }
      if (body.length < 4 || body[0] !== 0x50 || body[1] !== 0x4B) {
        return publicJson(res, 400, { ok: false, error: msg(lang, 'invalid_zip') });
      }

      // Validate theme.json before persisting to storage
      let job = null;
      try {
        job = makeJob(body, safeName);
        if (!job.theme) {
          return publicJson(res, 400, {
            ok: false,
            error: msg(lang, 'invalid_theme_json'),
            details: job.errors || []
          });
        }
        if (p === '/api/v1/avatars' && !isLiveAvatarTheme(job.theme)) {
          return publicJson(res, 400, {
            ok: false,
            error: msg(lang, 'missing_liveavatar')
          });
        }
      } finally {
        if (job && typeof job.cleanup === 'function') {
          try { job.cleanup(); } catch (_) {}
        }
      }

      let zipFileId = null;
      let zipMsgId = null;
      try {
        const msgRes = await sendToStorage(body, safeName, null, '📦 ' + safeName);
        zipFileId = msgRes && msgRes.document && msgRes.document.file_id;
        zipMsgId = msgRes && msgRes.message_id;
      } catch (e) {
        return publicJson(res, 502, { ok: false, error: msg(lang, 'storage_persist_failed') });
      }

      const entry = await ingest(body, safeName, null, zipFileId, { ownedZip: true });
      if (zipMsgId) {
        entry.messageId = zipMsgId;
        saveDb();
      }
      const forceKind = p === '/api/v1/avatars' ? 'avatars' : undefined;
      return publicJson(res, 201, {
        ok: true,
        item: sanitizeThemeItem(entry, { forceKind })
      });
    }

    const reportMatch = /^\/api\/v1\/(themes|avatars)\/([^/]+)\/report$/.exec(p);
    if (reportMatch && req.method === 'POST') {
      const kind = reportMatch[1];
      let id;
      try {
        id = decodeURIComponent(reportMatch[2]);
      } catch (_) {
        return publicJson(res, 400, { ok: false, error: msg(lang, 'invalid_item_id') });
      }
      const entry = findThemeEntry(id);
      if (!entry || entry.kind !== 'theme' || !entry.theme) {
        return publicJson(res, 404, { ok: false, error: msg(lang, 'item_not_found') });
      }
      if (kind === 'avatars' && !isLiveAvatarTheme(entry.theme)) {
        return publicJson(res, 404, { ok: false, error: msg(lang, 'avatar_not_found') });
      }
      if (!isStorageReady()) {
        return publicJson(res, 503, { ok: false, error: msg(lang, 'report_unavailable') });
      }
      if (typeof deps.checkReportRateLimit === 'function') {
        const rl = deps.checkReportRateLimit(req, entry.id);
        if (!rl.ok) {
          return publicJson(res, 429, { ok: false, error: rl.error });
        }
      }
      const rawBody = await readBody(req, 64 * 1024);
      let payload = {};
      try {
        payload = JSON.parse(rawBody.toString('utf8') || '{}');
      } catch (_) {
        return publicJson(res, 400, { ok: false, error: msg(lang, 'invalid_json') });
      }
      const reason = String(payload.reason || '').trim().slice(0, 100);
      if (!reason) {
        return publicJson(res, 400, { ok: false, error: msg(lang, 'missing_reason') });
      }
      const details = String(payload.details || '').trim().slice(0, 400);
      if (typeof deps.submitReport === 'function') {
        await deps.submitReport(entry, { reason, details });
      }
      return publicJson(res, 200, { ok: true, reported: entry.id });
    }

    const assetMatch = /^\/api\/v1\/(themes|avatars)\/([^/]+)\/assets\/(.+)$/.exec(p);
    if (assetMatch && req.method === 'GET') {
      const kind = assetMatch[1];
      let id;
      let relAsset;
      try {
        id = decodeURIComponent(assetMatch[2]);
        relAsset = decodeURIComponent(assetMatch[3]);
      } catch (_) {
        return publicJson(res, 400, { ok: false, error: msg(lang, 'invalid_encoding') });
      }
      if (!relAsset || relAsset.includes('..') || relAsset.includes('\0')) {
        return publicJson(res, 400, { ok: false, error: msg(lang, 'invalid_asset_path') });
      }

      const entry = findThemeEntry(id);
      if (!entry || entry.kind !== 'theme' || !entry.theme) {
        return publicJson(res, 404, { ok: false, error: msg(lang, 'item_not_found') });
      }
      if (kind === 'avatars' && !isLiveAvatarTheme(entry.theme)) {
        return publicJson(res, 404, { ok: false, error: msg(lang, 'avatar_not_found') });
      }

      const asset = findAsset(entry, relAsset);
      if (asset && asset.fileId) {
        const buf = await tgFile(asset.fileId);
        setCorsHeaders(res);
        return sendBuffer(req, res, buf, asset.mime || mimeOf(relAsset), null, 86400);
      }
      if (entry.fileId) {
        const memKey = 'asset:' + entry.id + ':' + relAsset;
        let buf = memGet(memKey);
        if (!buf) {
          const zipBuf = await tgFile(entry.fileId);
          buf = extractFromZipBuffer(zipBuf, relAsset);
          if (buf) memSet(memKey, buf);
        }
        if (buf) {
          setCorsHeaders(res);
          return sendBuffer(req, res, buf, mimeOf(relAsset), null, 86400);
        }
      }
      return publicJson(res, 404, { ok: false, error: msg(lang, 'asset_not_found') });
    }

    const itemMatch = /^\/api\/v1\/(themes|avatars)\/([^/]+)(\/(download|preview))?$/.exec(p);
    if (itemMatch && req.method === 'GET') {
      const kind = itemMatch[1];
      let id;
      try {
        id = decodeURIComponent(itemMatch[2]);
      } catch (_) {
        return publicJson(res, 400, { ok: false, error: msg(lang, 'invalid_item_id') });
      }
      const action = itemMatch[4] || 'info';
      const entry = findThemeEntry(id);
      if (!entry || entry.kind !== 'theme' || !entry.theme) {
        return publicJson(res, 404, { ok: false, error: msg(lang, 'item_not_found') });
      }
      if (kind === 'avatars' && !isLiveAvatarTheme(entry.theme)) {
        return publicJson(res, 404, { ok: false, error: msg(lang, 'avatar_not_found') });
      }

      if (action === 'preview') {
        const previewName = entry.theme.preview_image;
        const asset = previewName ? findAsset(entry, previewName) : null;
        if (!asset || !asset.fileId) {
          return publicJson(res, 404, { ok: false, error: msg(lang, 'preview_not_available') });
        }
        const buf = await tgFile(asset.fileId);
        setCorsHeaders(res);
        return sendBuffer(req, res, buf, asset.mime || 'image/png', null, 3600);
      }

      if (action === 'download') {
        if (!entry.fileId) {
          return publicJson(res, 404, { ok: false, error: msg(lang, 'archive_unavailable') });
        }
        const buf = await tgFile(entry.fileId);
        setCorsHeaders(res);
        return sendBuffer(req, res, buf, 'application/zip', entry.name, 3600);
      }

      return publicJson(res, 200, {
        ok: true,
        item: sanitizeThemeItem(entry, { forceKind: kind })
      });
    }

    return publicJson(res, 404, { ok: false, error: msg(lang, 'unknown_endpoint') });
  };
}

module.exports = {
  isPublicApiPath,
  createPublicApiHandler,
  sanitizeThemeItem,
  isLiveAvatarTheme
};
