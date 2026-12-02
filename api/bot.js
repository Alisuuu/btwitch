// GET /api/bot  -> status do bot backend (@alivebot1)
// POST /api/bot -> gerencia canais e envio de mensagens
import { botService, BOT_DEFAULTS } from './_lib/irc-bot.js';
import { loadState, saveState } from './_lib/store.js';

async function persistBroadcasterToken(channel, rawToken, rawClientId = '', rawBroadcasterId = '') {
  const token = String(rawToken || '').replace(/^oauth:/i, '').trim();
  if (!token || token === BOT_DEFAULTS.token) return;
  try {
    const valRes = await fetch('https://id.twitch.tv/oauth2/validate', {
      headers: { authorization: `OAuth ${token}` },
    });
    if (!valRes.ok) return;
    const val = await valRes.json().catch(() => null);
    if (!val || !val.login || String(val.login).toLowerCase() !== channel) return;

    const s = await loadState(channel);
    const nextClientId = String(val.client_id || rawClientId || s.config?.twitchClientId || BOT_DEFAULTS.clientId).trim();
    const nextBroadcasterId = String(val.user_id || rawBroadcasterId || s.config?.twitchBroadcasterId || '').trim();
    if (
      s.config.twitchToken !== token ||
      s.config.twitchClientId !== nextClientId ||
      s.config.twitchBroadcasterId !== nextBroadcasterId
    ) {
      s.config.channel = channel;
      s.config.twitchToken = token;
      s.config.twitchClientId = nextClientId;
      s.config.twitchBroadcasterId = nextBroadcasterId;
      s.rev = (s.rev || 0) + 1;
      s.updatedAt = Date.now();
      await saveState(s, channel);
      console.log(`[alive api/bot] Token OAuth salvo para #${channel} (broadcasterId=${nextBroadcasterId})`);
    }
  } catch (e) {
    console.warn(`[alive api/bot] falha ao persistir token de #${channel}:`, e.message);
  }
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'GET') {
    const ch = req.query?.channel ? String(req.query.channel).replace(/^#/, '').trim().toLowerCase() : '';
    const status = botService.getStatus(ch);
    const sinceChat = Number(req.query?.sinceChat || 0);
    const chat = sinceChat > 0
      ? botService.recentChat.filter((m) => (!ch || m.channel === ch) && m.time > sinceChat)
      : botService.recentChat.filter((m) => !ch || m.channel === ch).slice(-50);

    return res.status(200).json({
      ...status,
      chat,
    });
  }

  if (req.method === 'POST') {
    const body = req.body || {};
    const action = body.action || 'status';

    if (action === 'start' || action === 'join') {
      const channel = String(body.channel || '').replace(/^#/, '').trim().toLowerCase();
      if (!channel) {
        return res.status(400).json({ error: 'Canal não informado.' });
      }

      console.log(`[alive api/bot] @alivebot1 entrando no canal: #${channel}`);
      botService.joinChannel(channel);
      if (body.token) {
        await persistBroadcasterToken(channel, body.token, body.clientId, body.broadcasterId);
      }

      if (process.env.VERCEL) {
        fetch('https://alive-bot-j126.onrender.com/api/bot', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }).catch(() => {});
      }

      return res.status(200).json({ ok: true, status: botService.getStatus(channel) });
    }

    if (action === 'send') {
      const channel = String(body.channel || '').replace(/^#/, '').trim().toLowerCase();
      const text = String(body.text || '').trim();
      if (channel && text) {
        const ok = botService.send(text, channel);
        return res.status(200).json({ ok });
      }
      return res.status(400).json({ error: 'Parâmetros inválidos.' });
    }

    if (action === 'part' || action === 'stop') {
      const channel = String(body.channel || '').replace(/^#/, '').trim().toLowerCase();
      if (channel) {
        botService.partChannel(channel);
      } else {
        botService.stop();
      }
      return res.status(200).json({ ok: true, status: botService.getStatus(channel) });
    }

    return res.status(200).json(botService.getStatus(body.channel));
  }

  res.setHeader('Allow', 'GET, POST');
  return res.status(405).json({ error: 'Método não permitido' });
}
