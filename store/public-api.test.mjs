import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createPublicApiHandler } = require('./public-api.cjs');

const sampleThemeEntry = {
  id: 'theme123',
  name: 'cyber_overlay.zip',
  kind: 'theme',
  size: 12345,
  fileId: 'SECRET_TG_FILE_ID',
  ownedZip: true,
  mime: 'application/zip',
  messageId: 999,
  manifestId: 888,
  assetMessageIds: [101, 102],
  uploadedAt: '2026-12-01T10:00:00.000Z',
  theme: {
    themeId: 'uuid-theme-1',
    name: 'Cyber Overlay',
    description: 'Neon HUD',
    author: 'Alice',
    version: '1.0',
    preview_image: 'preview.png',
    target_profile: 'tablet_16_10',
    hasLiveAvatar: false,
    widgets: [{ name: 'Banner', type: 'image', file: 'banner.png', width: 1920, height: 200, x: 0.5, y: 0.9, scale: 1, opacity: 1 }]
  },
  assets: {
    'preview.png': { fileId: 'SECRET_ASSET_1', messageId: 101, mime: 'image/png', size: 100 },
    'banner.png': { fileId: 'SECRET_ASSET_2', messageId: 102, mime: 'image/png', size: 200 }
  }
};

const sampleAvatarEntry = {
  id: 'avatar456',
  name: 'ghost_avatar.zip',
  kind: 'theme',
  size: 54321,
  fileId: 'SECRET_TG_AVATAR_ZIP',
  ownedZip: true,
  mime: 'application/zip',
  messageId: 777,
  manifestId: 666,
  assetMessageIds: [201, 202, 203],
  uploadedAt: '2026-12-02T10:00:00.000Z',
  theme: {
    themeId: 'uuid-avatar-1',
    name: 'Ghost Flame',
    description: 'Voice reactive avatar',
    author: 'Bob',
    version: '1.2',
    preview_image: 'avatar_idle.png',
    target_profile: 'custom',
    hasLiveAvatar: true,
    widgets: [
      {
        name: 'Ghost',
        type: 'liveavatar',
        file: 'avatar_idle.png',
        avatar_idle_file: 'avatar_idle.png',
        avatar_talking_file: 'avatar_talking.png',
        avatar_blink_file: 'avatar_blink.png',
        avatar_expr1_name: 'Happy',
        avatar_expr1_file: 'avatar_expr1.png',
        avatar_sensitivity: 55,
        avatar_hold_time_ms: 200,
        avatar_blink_enabled: true,
        avatar_transitions_enabled: true,
        avatar_manual_priority: true
      }
    ]
  },
  assets: {
    'avatar_idle.png': { fileId: 'SECRET_IDLE', messageId: 201, mime: 'image/png', size: 111 },
    'avatar_talking.png': { fileId: 'SECRET_TALK', messageId: 202, mime: 'image/png', size: 222 },
    'avatar_blink.png': { fileId: 'SECRET_BLINK', messageId: 203, mime: 'image/png', size: 333 },
    'avatar_expr1.png': { fileId: 'SECRET_EXPR1', messageId: 204, mime: 'image/png', size: 444 }
  }
};

const db = { files: [sampleThemeEntry, sampleAvatarEntry] };

function makeMockRes() {
  const headers = {};
  let statusCode = 200;
  let bodyBuf = Buffer.alloc(0);
  let ended = false;
  return {
    headersSent: false,
    writableEnded: false,
    setHeader(k, v) { headers[k.toLowerCase()] = v; },
    writeHead(code, h = {}) {
      statusCode = code;
      for (const [k, v] of Object.entries(h)) headers[k.toLowerCase()] = v;
      this.headersSent = true;
    },
    end(chunk) {
      if (chunk) bodyBuf = Buffer.concat([bodyBuf, Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk))]);
      ended = true;
      this.writableEnded = true;
    },
    get result() {
      return {
        statusCode,
        headers,
        ended,
        text: bodyBuf.toString('utf8'),
        json() { return JSON.parse(this.text); }
      };
    }
  };
}

const handler = createPublicApiHandler({
  getDb: () => db,
  findThemeEntry: (id) => db.files.find(f => f.id === id) || null,
  findAsset: (entry, rel) => entry.assets[rel] || null,
  tgFile: async (fid) => Buffer.from('bytes:' + fid),
  memGet: () => null,
  memSet: () => {},
  extractFromZipBuffer: () => null,
  sendBuffer: (req, res, buf, mime) => {
    res.writeHead(200, { 'Content-Type': mime, 'Content-Length': buf.length });
    res.end(buf);
    return true;
  },
  mimeOf: () => 'image/png',
  readBody: async (req) => req._mockBody || Buffer.alloc(0),
  makeJob: (buf) => {
    if (buf.toString('utf8').includes('VALID_AVATAR_ZIP')) {
      return { theme: sampleAvatarEntry.theme, errors: [], cleanup() {} };
    }
    if (buf.toString('utf8').includes('VALID_THEME_ZIP')) {
      return { theme: sampleThemeEntry.theme, errors: [], cleanup() {} };
    }
    return { theme: null, errors: ['sem theme.json'], cleanup() {} };
  },
  sendToStorage: async () => ({ document: { file_id: 'SECRET_NEW_FID' }, message_id: 1234 }),
  ingest: async () => ({
    ...sampleAvatarEntry,
    id: 'uploaded789',
    fileId: 'SECRET_NEW_FID',
    messageId: 1234
  }),
  saveDb: () => {},
  isStorageReady: () => true,
  getClientIp: () => '127.0.0.1'
});

function assertNoSensitiveData(text) {
  for (const forbidden of ['SECRET_', 'fileId', 'messageId', 'manifestId', 'assetMessageIds', 'chatId', 'TELEGRAM_TOKEN']) {
    assert.equal(text.includes(forbidden), false, `Response leaked sensitive field/value: ${forbidden}`);
  }
}

// 1. OPTIONS preflight
{
  const res = makeMockRes();
  const u = new URL('http://localhost/api/v1/themes');
  await handler({ method: 'OPTIONS', headers: {} }, res, u, u.pathname);
  assert.equal(res.result.statusCode, 204);
  assert.equal(res.result.headers['access-control-allow-origin'], '*');
}

// 2. GET /api/v1/health
{
  const res = makeMockRes();
  const u = new URL('http://localhost/api/v1/health');
  await handler({ method: 'GET', headers: {} }, res, u, u.pathname);
  assert.equal(res.result.statusCode, 200);
  const data = res.result.json();
  assert.equal(data.ok, true);
  assert.equal(data.themesCount, 1);
  assert.equal(data.avatarsCount, 1);
  assertNoSensitiveData(res.result.text);
}

// 3. GET /api/v1/themes?type=theme
{
  const res = makeMockRes();
  const u = new URL('http://localhost/api/v1/themes?type=theme');
  await handler({ method: 'GET', headers: {} }, res, u, u.pathname);
  const data = res.result.json();
  assert.equal(data.count, 1);
  assert.equal(data.themes[0].id, 'theme123');
  assertNoSensitiveData(res.result.text);
}

// 4. GET /api/v1/avatars
{
  const res = makeMockRes();
  const u = new URL('http://localhost/api/v1/avatars');
  await handler({ method: 'GET', headers: {} }, res, u, u.pathname);
  const data = res.result.json();
  assert.equal(data.count, 1);
  assert.equal(data.avatars[0].id, 'avatar456');
  assert.equal(data.avatars[0].liveAvatar.idleUrl, '/api/v1/avatars/avatar456/assets/avatar_idle.png');
  assert.equal(data.avatars[0].liveAvatar.expressions.length, 1);
  assertNoSensitiveData(res.result.text);
}

// 5. Path traversal protection on assets
{
  const res = makeMockRes();
  const u = new URL('http://localhost/api/v1/avatars/avatar456/assets/..%2F..%2Fsecret');
  await handler({ method: 'GET', headers: {} }, res, u, u.pathname);
  assert.equal(res.result.statusCode, 400);
}

// 6. POST /api/v1/themes rejects non-zip
{
  const res = makeMockRes();
  const u = new URL('http://localhost/api/v1/themes?name=bad.zip');
  await handler({ method: 'POST', headers: {}, _mockBody: Buffer.from('not-a-zip') }, res, u, u.pathname);
  assert.equal(res.result.statusCode, 400);
}

// 7. POST /api/v1/avatars rejects theme without liveavatar widget
{
  const res = makeMockRes();
  const u = new URL('http://localhost/api/v1/avatars?name=theme.zip');
  await handler({ method: 'POST', headers: {}, _mockBody: Buffer.from('PK\x03\x04VALID_THEME_ZIP') }, res, u, u.pathname);
  assert.equal(res.result.statusCode, 400);
}

// 8. POST /api/v1/avatars succeeds and returns sanitized item
{
  const res = makeMockRes();
  const u = new URL('http://localhost/api/v1/avatars?name=ghost.zip');
  await handler({ method: 'POST', headers: {}, _mockBody: Buffer.from('PK\x03\x04VALID_AVATAR_ZIP') }, res, u, u.pathname);
  assert.equal(res.result.statusCode, 201);
  const data = res.result.json();
  assert.equal(data.ok, true);
  assert.equal(data.item.id, 'uploaded789');
  assertNoSensitiveData(res.result.text);
}

// 9. POST /api/v1/themes/:id/report validates reason and returns sanitized response
{
  const resBad = makeMockRes();
  const uBad = new URL('http://localhost/api/v1/themes/theme123/report');
  await handler({ method: 'POST', headers: {}, _mockBody: Buffer.from('{}') }, resBad, uBad, uBad.pathname);
  assert.equal(resBad.result.statusCode, 400);

  const resOk = makeMockRes();
  const uOk = new URL('http://localhost/api/v1/themes/theme123/report');
  await handler({ method: 'POST', headers: {}, _mockBody: Buffer.from(JSON.stringify({ reason: 'spam', details: 'test' })) }, resOk, uOk, uOk.pathname);
  assert.equal(resOk.result.statusCode, 200);
  const data = resOk.result.json();
  assert.equal(data.ok, true);
  assert.equal(data.reported, 'theme123');
  assertNoSensitiveData(resOk.result.text);
}

// 10. ?lang=pt returns Portuguese error messages while default/en returns English
{
  const resPt = makeMockRes();
  const uPt = new URL('http://localhost/api/v1/themes/does_not_exist?lang=pt');
  await handler({ method: 'GET', headers: {} }, resPt, uPt, uPt.pathname);
  assert.equal(resPt.result.statusCode, 404);
  assert.equal(resPt.result.json().error, 'Item não encontrado.');

  const resEn = makeMockRes();
  const uEn = new URL('http://localhost/api/v1/themes/does_not_exist?lang=en');
  await handler({ method: 'GET', headers: {} }, resEn, uEn, uEn.pathname);
  assert.equal(resEn.result.statusCode, 404);
  assert.equal(resEn.result.json().error, 'Item not found.');
}

console.log('ALL public-api tests passed!');
