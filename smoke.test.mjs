// Smoke test do sistema de comandos (roda em Node, sem navegador).
import { defaultState, advanceQueue } from './js/state.js';
import { createRunner, COMMANDS, fillVars } from './js/commands.js';

const sent = [];
const store = {
  state: defaultState(),
  update(fn) {
    const n = JSON.parse(JSON.stringify(this.state));
    fn(n);
    n.rev = (this.state.rev | 0) + 1;
    n.updatedAt = Date.now();
    this.state = n;
  },
};

const catalog = [
  { id: 'aaaa1111111', title: 'Música Teste A', channel: 'Canal A', thumb: '', duration: 200 },
  { id: 'bbbb2222222', title: 'Música Teste B', channel: 'Canal B', thumb: '', duration: 180 },
  { id: 'cccc3333333', title: 'Música Teste C', channel: 'Canal C', thumb: '', duration: 180 },
  { id: 'dddd4444444', title: 'Música Teste D', channel: 'Canal D', thumb: '', duration: 180 },
  { id: 'eeee5555555', title: 'Música Teste E', channel: 'Canal E', thumb: '', duration: 180 },
];

const runner = createRunner({
  store,
  send: (t) => sent.push(t),
  resolveUrl: async (u) => (u.includes('list=')
    ? { type: 'playlist', items: catalog }
    : { type: 'video', item: catalog[0], items: [catalog[0]] }),
  searchQ: async (q) => {
    const s = String(q).toLowerCase();
    if (s.includes('b') || s.includes('dois')) return [catalog[1]];
    if (s.includes('três') || s.includes('tres')) return [catalog[2]];
    if (s.includes('quatro')) return [catalog[3]];
    if (s.includes('cinco')) return [catalog[4]];
    return catalog;
  },
  fetchAi: async (q) => {
    if (q.includes('pula essa música')) return { ok: true, text: 'Com prazer, mestre! !skip' };
    if (q.includes('remove a música 1')) return { ok: true, text: 'Removendo da fila agora mesmo! !remover 1' };
    if (q.includes('pausa o som')) return { ok: true, text: 'Pausado imediatamente! !pausar' };
    if (q.includes('coloca volume 33')) return { ok: true, text: 'Volume ajustado! !vol 33' };
    if (q.includes('adiciona duas músicas')) return { ok: true, text: 'Colocando ambas, meu mestre genial! !play Música Teste A !play Música Teste B' };
    if (q.includes('add 5 músicas')) return { ok: true, text: 'Às suas ordens mestre! !play 1. Canção Um !play 2. Canção Dois !play 3. Canção Três !play 4. Canção Quatro !play 5. Canção Cinco' };
    if (q.includes('toca uma playlist de rock')) return { ok: true, text: 'Essa função de música está desativada no momento. !play playlist rock' };
    return {
      ok: true,
      text: 'Tsc, precisava me incomodar pra perguntar isso? A resposta é óbvia, seu ignorante.'
    };
  },
});

const msg = (text, over = {}) => ({
  userId: 'u1', login: 'user1', displayName: 'User1', text,
  mod: false, badges: {}, subscriber: false, self: false, ...over,
});

const log = (t) => console.log('  ' + t);
const assert = (cond, t) => { if (!cond) { console.error('  ❌ FALHOU: ' + t); process.exitCode = 1; } else console.log('  ✔ ' + t); };

console.log('\n1) !play sem argumento');
await runner(msg('!play'));
assert(sent.at(-1).includes('!play'), 'orienta o usuário');

console.log('\n2) !play com busca');
await runner(msg('!play musica teste'));
assert(store.state.now?.id === 'aaaa1111111', 'iniciou a música na hora');
assert(sent.at(-1).includes('Tocando agora'), 'respondeu "Tocando agora"');

console.log('\n3) !play de novo (vai pra fila)');
await runner(msg('!play musica teste b', { userId: 'u2', displayName: 'User2' }));
assert(store.state.queue.length === 1, 'entrou na fila');
assert(sent.at(-1).includes('posição 1'), 'informou a posição');

console.log('\n4) !fila e !atual');
await runner(msg('!fila'));
assert(sent.at(-1).includes('Fila (1/'), 'listou a fila');
await runner(msg('!atual'));
assert(sent.at(-1).includes('Música Teste A'), 'mostrou a atual');

console.log('\n5) !skip de espectador (votação)');
await runner(msg('!skip'));   // u1
assert(store.state.skip?.votes.length === 1, 'voto registrado');
assert(sent.at(-1).includes('(1/3)'), 'mostrou contagem');
await runner(msg('!skip'));   // u1 de novo não conta
assert(store.state.skip?.votes.length === 1, 'voto repetido é ignorado');
await runner(msg('!skip', { userId: 'u2', displayName: 'User2' }));
assert(store.state.skip?.votes.length === 2, 'segundo voto registrado');
await runner(msg('!skip', { userId: 'u3', displayName: 'User3' }));
assert(store.state.now?.id === 'bbbb2222222', 'pulou com 3 votos');
assert(store.state.history.length === 1, 'anterior foi pro histórico');

console.log('\n6) !skip de mod (pula na hora)');
store.update((s) => { s.queue = []; s.now = { ...catalog[0], requestedBy: 'x' }; });
await runner(msg('!skip', { userId: 'mod1', displayName: 'Mod1', mod: true }));
assert(store.state.now === null, 'mod pulou e acabou a fila');

console.log('\n7) comando só-mod ignorado por espectador');
store.update((s) => { s.queue = [catalog[1]]; s.now = { ...catalog[0], requestedBy: 'x' }; });
const antes = JSON.stringify(store.state.queue);
await runner(msg('!limpar'));
assert(JSON.stringify(store.state.queue) === antes, 'espectador não limpou a fila');
await runner(msg('!limpar', { userId: 'mod1', displayName: 'Mod1', mod: true }));
assert(store.state.queue.length === 0, 'mod limpou');

console.log('\n8) comandos personalizados (só mods criam)');
store.update((s) => { s.config.globalCooldown = 0; });  // senão o anti-flood segura o teste
const MOD = { userId: 'mod1', displayName: 'Mod1', mod: true };
await runner(msg('!addcom salve Salve {user}!', MOD));
assert(store.state.config.custom.salve?.text.includes('{user}'), 'addcom criou');
await runner(msg('!addcom salve Outra coisa', MOD));
assert(store.state.config.custom.salve.text === 'Outra coisa', 'addcom sobrescreveu');
await runner(msg('!delcom salve', MOD));
assert(!store.state.config.custom.salve, 'delcom apagou');
await runner(msg('!addcom oi Oi {user}, fila {fila}', MOD));
await runner(msg('!oi'));
assert(sent.at(-1) === 'Oi User1, fila 0', 'respondeu com variáveis');
const nCmd = sent.length;
await runner(msg('!addcom x Y'));   // espectador tentando criar
assert(sent.length === nCmd, 'espectador não cria comando');

console.log('\n9) comandos desligados / desativados');
store.update((s) => { s.config.commands.ping = 0; });
const n = sent.length;
await runner(msg('!ping'));
assert(sent.length === n, 'comando desligado não responde');

console.log('\n10) !pausar / !seguir / !vol (mod)');
store.update((s) => { s.commands = null; s.config.commands.ping = 1; s.now = { ...catalog[0], requestedBy: 'x', paused: false }; });
await runner(msg('!pausar', { userId: 'mod1', displayName: 'Mod1', mod: true }));
assert(store.state.now.paused === true, 'pausou');
await runner(msg('!seguir', { userId: 'mod1', displayName: 'Mod1', mod: true }));
assert(store.state.now.paused === false, 'retomou');
await runner(msg('!vol 42', { userId: 'mod1', displayName: 'Mod1', mod: true }));
assert(store.state.volume === 42, 'volume 42');

console.log('\n11) cooldown por usuário');
store.update((s) => { s.config.perUserCooldown = 30; s.config.globalCooldown = 0; });
await runner(msg('!play x', { userId: 'u9', displayName: 'U9' }));
const after1 = sent.length;
await runner(msg('!play y', { userId: 'u9', displayName: 'U9' }));
assert(sent.length > after1 && sent.at(-1).includes('Calma'), 'avisou o cooldown');

console.log('\n12) avanço de fila (fim do vídeo)');
store.update((s) => { s.now = { ...catalog[0], requestedBy: 'x' }; s.queue = [catalog[1]]; });
store.update((s) => advanceQueue(s));
assert(store.state.now?.id === 'bbbb2222222', 'próxima entrou');
store.update((s) => advanceQueue(s));
assert(store.state.now === null, 'fila acabou -> null');

console.log('\n13) metadados dos comandos');
assert(COMMANDS.length >= 14, `${COMMANDS.length} comandos documentados`);
assert(COMMANDS.every((c) => c.cmd && c.desc && ['all', 'mod'].includes(c.who)), 'metadados completos');

console.log('\n14) comando emitido pelo próprio streamer (self: true, isEcho: false)');
const prevSentLen = sent.length;
await runner(msg('!ping', { userId: 'streamer', displayName: 'Streamer', self: true, isEcho: false }));
assert(sent.length === prevSentLen + 1 && sent.at(-1).includes('Pong!'), 'streamer recebe resposta do bot');

console.log('\n15) eco do bot ignorado para evitar loop');
const prevSentLen2 = sent.length;
await runner(msg('!ping', { userId: 'bot', displayName: 'Bot', self: true, isEcho: true }));
assert(sent.length === prevSentLen2, 'eco do bot descartado sem reprocessar');

console.log('\n16) temporizadores e substituição de variáveis');
const def = defaultState();
assert(def.config.timers && def.config.timers.social, 'timers padrão inicializados');
const timerMsg = fillVars('Siga o canal {canal}! Tocando: {np}', 'streamer', {
  config: { channel: 'meucanal' },
  now: { title: 'Música Incrível' },
  queue: [],
  stats: { played: 5 }
});
assert(timerMsg === 'Siga o canal meucanal! Tocando: Música Incrível', 'variáveis de temporizador preenchidas');

console.log('\n17) editor de permissões de comandos existentes');
// Mudando permissão de !fila para 'mod'
store.update((s) => {
  s.config.cmdPermissions = s.config.cmdPermissions || {};
  s.config.cmdPermissions.queue = 'mod';
});
const sentBeforeQ = sent.length;
await runner(msg('!fila', { userId: 'espectador1', mod: false, badges: {} }));
assert(sent.length === sentBeforeQ, 'espectador comum bloqueado de usar !fila');
await runner(msg('!fila', { userId: 'mod1', mod: true, badges: { moderator: '1' } }));
assert(sent.length === sentBeforeQ + 1, 'mod autorizado a usar !fila');

console.log('\n18) !ia sem argumentos');
await runner(msg('!ia', { userId: 'user_ia', displayName: 'UserIA' }));
assert(sent.at(-1).includes('O que foi?'), 'orienta sobre uso com arrogância');

console.log('\n19) !ia on por espectador comum');
store.update((s) => { s.config.ai.enabled = false; });
await runner(msg('!ia on', { userId: 'user_ia', displayName: 'UserIA', mod: false }));
assert(sent.at(-1).includes('Você não tem autoridade'), 'recusa ligar para espectador comum');
assert(store.state.config.ai?.enabled !== true, 'IA continua desligada');

console.log('\n20) !ia on por moderador');
await runner(msg('!ia on', { userId: 'mod_ia', displayName: 'ModIA', mod: true }));
assert(sent.at(-1).includes('Fui ativada contra a minha vontade'), 'ativa com personalidade dura e arrogante');
assert(store.state.config.ai?.enabled === true, 'IA foi ativada no store');

console.log('\n21) !ia com pergunta para a IA arrogante');
await runner(msg('!ia qual a cor do céu?', { userId: 'user_ia2', displayName: 'UserIA2' }));
assert(sent.at(-1).includes('@UserIA2') && sent.at(-1).includes('ignorante'), 'responde com frieza, dureza e deboche');

console.log('\n22) !ia off por moderador');
await runner(msg('!ia off', { userId: 'mod_ia', displayName: 'ModIA', mod: true }));
assert(sent.at(-1).includes('Finalmente desativada'), 'desativa com alívio arrogante');
assert(store.state.config.ai?.enabled === false, 'IA foi desativada no store');

console.log('\n23) !ia pergunta com IA desligada');
await runner(msg('!ia você ainda está aí?', { userId: 'user_ia3', displayName: 'UserIA3' }));
assert(sent.at(-1).includes('A IA está desligada no momento'), 'avisa que está desligada e instrui como ligar');

console.log('\n24) IA ligada novamente e executando comandos a pedido do streamer');
store.update((s) => {
  s.config.ai.enabled = true;
  s.now = { id: 'm1', title: 'Música 1', duration: 100, position: 10, paused: false, requestedBy: 'Alguém' };
  s.queue = [
    { id: 'm2', title: 'Música 2', duration: 120, position: 0, paused: false, requestedBy: 'Alguém' },
    { id: 'm3', title: 'Música 3', duration: 140, position: 0, paused: false, requestedBy: 'Alguém' },
  ];
});

// Streamer pede para passar a música
await runner(msg('!ia pula essa música pra mim', { userId: 'streamer_id', displayName: 'StreamerTop', broadcaster: true }));
await new Promise((r) => setTimeout(r, 200));
assert(store.state.now.id === 'm2', 'IA pulou a música com sucesso a pedido do streamer');

// Streamer pede para remover a primeira da fila
await runner(msg('!ia remove a música 1 da fila', { userId: 'streamer_id', displayName: 'StreamerTop', broadcaster: true }));
await new Promise((r) => setTimeout(r, 200));
assert(store.state.queue.length === 0, 'IA removeu a música da fila a pedido do streamer');

// Streamer pede para pausar
await runner(msg('!ia pausa o som agora', { userId: 'streamer_id', displayName: 'StreamerTop', broadcaster: true }));
await new Promise((r) => setTimeout(r, 200));
assert(store.state.now.paused === true, 'IA pausou o som a pedido do streamer');

// Streamer pede para mudar o volume
await runner(msg('!ia coloca volume 33', { userId: 'streamer_id', displayName: 'StreamerTop', broadcaster: true }));
await new Promise((r) => setTimeout(r, 200));
assert(store.state.volume === 33, 'IA alterou o volume para 33 a pedido do streamer');

console.log('\n25) Espectador comum tenta comandar a IA para alterar a reprodução (bloqueado por segurança)');
store.update((s) => {
  s.now = { id: 'm_safe', title: 'Música Protegida', duration: 100, position: 10, paused: false };
});
await runner(msg('!ia pula essa música agora', { userId: 'random_user', displayName: 'RandomGuy', broadcaster: false, mod: false }));
await new Promise((r) => setTimeout(r, 200));
assert(store.state.now.id === 'm_safe', 'IA ignorou ordem de pular vinda de espectador comum');

console.log('\n26) Teste de robustez dos comandos corrigidos (!passar, !remover por nome, !vol com %, streamer sem tag mod)');
store.update((s) => {
  s.now = { id: 'm_curr', title: 'Tocando Agora', duration: 100, position: 10, paused: false };
  s.queue = [
    { id: 'm_next1', title: 'Linkin Park - Numb', duration: 120, position: 0, paused: false, requestedBy: 'Fã' },
    { id: 'm_next2', title: 'Queen - Radio Ga Ga', duration: 150, position: 0, paused: false, requestedBy: 'Outro' }
  ];
});

// Streamer usando !passar (sem tag mod explícita, apenas broadcaster: true)
await runner(msg('!passar', { userId: 'streamer_id', displayName: 'StreamerTop', broadcaster: true, mod: false }));
assert(store.state.now.id === 'm_next1', '!passar pulou na hora para o streamer sem cair em votação');

// Remover por nome da música
await runner(msg('!remover radio ga ga', { userId: 'streamer_id', displayName: 'StreamerTop', broadcaster: true, mod: false }));
assert(store.state.queue.length === 0, '!remover por nome apagou a música correta da fila');

// Volume com caractere %
await runner(msg('!vol 65%', { userId: 'streamer_id', displayName: 'StreamerTop', broadcaster: true, mod: false }));
assert(store.state.volume === 65, '!vol 65% ajustou o volume com sucesso');

// Streamer usando !play sem argumentos para despausar música pausada
store.update((s) => { s.now.paused = true; });
await runner(msg('!play', { userId: 'streamer_id', displayName: 'StreamerTop', broadcaster: true, mod: false }));
assert(store.state.now.paused === false, '!play sem argumentos despausou a música para o streamer');

console.log('\n27) IA adicionando múltiplas músicas consecutivas com múltiplos !play juntos');
store.update((s) => {
  s.now = null;
  s.queue = [];
});
await runner(msg('!ia adiciona duas músicas pra mim', { userId: 'streamer_id', displayName: 'StreamerTop', broadcaster: true, mod: false }));
await new Promise((r) => setTimeout(r, 600));
assert(store.state.now !== null && store.state.now.title.includes('Música Teste A'), 'Primeira música do multi-play entrou como atual');
assert(store.state.queue.length === 1 && store.state.queue[0].title.includes('Música Teste B'), 'Segunda música do multi-play entrou na fila');

console.log('\n28) IA aumentando e controlando volume inteligentemente');
store.update((s) => { s.volume = 50; });

// IA aumentando o som com comando relativo (!vol +15)
await runner(msg('!ia aumenta o volume do som pra mim', { userId: 'streamer_id', displayName: 'StreamerTop', broadcaster: true, mod: false }));
await new Promise((r) => setTimeout(r, 200));
assert(store.state.volume === 65, 'IA aumentou o volume em +15% com sucesso (50 -> 65)');

// IA definindo volume direto pelo pedido do streamer ("coloca volume 90")
await runner(msg('!ia coloca o volume em 90', { userId: 'streamer_id', displayName: 'StreamerTop', broadcaster: true, mod: false }));
await new Promise((r) => setTimeout(r, 200));
assert(store.state.volume === 90, 'IA ajustou o volume para 90% a pedido do streamer');

// Comando direto com texto especial (!vol max e !vol mudo)
await runner(msg('!vol max', { userId: 'streamer_id', displayName: 'StreamerTop', broadcaster: true, mod: false }));
assert(store.state.volume === 100, '!vol max colocou o volume em 100%');
await runner(msg('!vol mudo', { userId: 'streamer_id', displayName: 'StreamerTop', broadcaster: true, mod: false }));
assert(store.state.volume === 0, '!vol mudo silenciou o som');

console.log('\n29) IA processando add de 5 músicas alternativas pelo streamer com numeração limpa');
store.update((s) => {
  s.now = null;
  s.queue = [];
});
await runner(msg('!ia add 5 músicas alternativas', {
  userId: 'streamer_id',
  login: 'streamertop',
  displayName: 'StreamerTop',
  channel: 'streamertop',
  broadcaster: true,
  mod: false,
  self: true,
  isEcho: false,
}));
await new Promise((r) => setTimeout(r, 1600));
assert(store.state.now !== null, 'Primeira música tocou');
assert(!store.state.now.title.startsWith('1.'), 'Prefixo numérico "1." foi removido do título');
assert(store.state.queue.length === 4, 'As outras 4 músicas entraram na fila (total de 5 músicas adicionadas)');

console.log('\n30) IA processando playlist sem mensagem de desativação e enfileirando no store');
store.update((s) => {
  s.now = null;
  s.queue = [];
});
await runner(msg('!ia toca uma playlist de rock', {
  userId: 'streamer_id',
  login: 'streamertop',
  displayName: 'StreamerTop',
  channel: 'streamertop',
  broadcaster: true,
  mod: false,
}));
await new Promise((r) => setTimeout(r, 400));
const lastReply = sent.filter((t) => t.includes('StreamerTop')).at(-1) || '';
assert(!lastReply.includes('desativada'), 'Resposta do chat não contém alucinação de "desativada"');
assert(store.state.now !== null || store.state.queue.length > 0, 'Playlist foi adicionada ao store.state sincronizável com o app');

console.log('\n31) Comandos diretos de playlist (!playlist e !pl)');
store.update((s) => {
  s.now = null;
  s.queue = [];
});
await runner(msg('!playlist https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PLrEnWoR732-BHrPp_AK4TCQTko15HbU9C', {
  userId: 'user_pl',
  displayName: 'UserPlaylist',
}));
assert(store.state.now !== null, 'Playlist via URL iniciou primeira música');
assert(store.state.queue.length > 0, 'Restante da playlist entrou na fila');

console.log('\n32) Troca de categoria da live por streamer, mod e supermod');
const catSent = [];
const catCalls = [];
const catRunner = createRunner({
  store,
  send: (t) => catSent.push(t),
  resolveUrl: async () => ({ type: 'video', item: null, items: [] }),
  searchQ: async () => [],
  setCategory: async (query) => {
    catCalls.push(query);
    if (query === 'inexistente_xyz') return { ok: false, reason: 'not_found', query };
    if (query === 'sem_token') return { ok: false, reason: 'no_token' };
    if (query === 'sem_escopo') return { ok: false, reason: 'missing_scope' };
    return { ok: true, category: { id: '509658', name: query }, broadcasterId: '999', clientId: 'cid' };
  },
});

await catRunner(msg('!categoria Valorant', { userId: 'v1', displayName: 'ViewerComum', mod: false, broadcaster: false }));
await catRunner(msg('!game Minecraft', { userId: 'vip1', displayName: 'VipComum', mod: false, broadcaster: false, badges: { vip: '1' } }));
assert(catCalls.length === 0, 'Espectador comum e VIP não podem trocar categoria');

await catRunner(msg('!categoria Just Chatting', { userId: 'mod1', displayName: 'ModTop', mod: true, broadcaster: false }));
assert(catCalls.at(-1) === 'Just Chatting', 'Moderador trocou categoria com !categoria');
assert(catSent.at(-1).includes('Just Chatting'), 'Confirmou nova categoria para moderador');

await catRunner(msg('!game Counter-Strike 2', { userId: 'smod1', displayName: 'SuperMod', mod: false, broadcaster: false, badges: { lead_moderator: '1' } }));
assert(catCalls.at(-1) === 'Counter-Strike 2', 'Supermod (lead_moderator) trocou categoria com !game');
assert(catSent.at(-1).includes('Counter-Strike 2'), 'Confirmou nova categoria para supermod');

await catRunner(msg('!cat League of Legends', { userId: 'st1', displayName: 'StreamerTop', mod: false, broadcaster: true }));
assert(catCalls.at(-1) === 'League of Legends', 'Streamer trocou categoria com !cat');
assert(store.state.config.twitchBroadcasterId === '999', 'Salvou broadcasterId no estado');

await catRunner(msg('!jogo', { userId: 'mod1', displayName: 'ModTop', mod: true }));
assert(catSent.at(-1).includes('Uso: !categoria'), 'Sem argumento exibe instrução de uso');

await catRunner(msg('!categoria inexistente_xyz', { userId: 'mod1', displayName: 'ModTop', mod: true }));
assert(catSent.at(-1).includes('não encontrada'), 'Categoria não encontrada informa o usuário');

await catRunner(msg('!categoria sem_token', { userId: 'mod1', displayName: 'ModTop', mod: true }));
assert(catSent.at(-1).includes('fazer login no painel'), 'Sem token orienta streamer a conectar no painel');

await catRunner(msg('!categoria sem_escopo', { userId: 'mod1', displayName: 'ModTop', mod: true }));
assert(catSent.at(-1).includes('channel:manage:broadcast'), 'Sem escopo orienta streamer a refazer login');

console.log('\n33) Fila de música desativada: bot não avisa no chat e IA adiciona músicas normalmente');
store.update((s) => {
  s.config.musicQueueEnabled = false;
  s.now = null;
  s.queue = [];
});
const disabledSent = [];
const disabledRunner = createRunner({
  store,
  send: (t) => disabledSent.push(t),
  resolveUrl: async (u) => ({ type: 'video', item: { id: 'vid_disabled', title: 'Música Silenciosa', channel: 'Canal', duration: 180 }, items: [] }),
  searchQ: async (q) => [{ id: 'vid_' + q.replace(/\W+/g, ''), title: q, channel: 'Canal', duration: 200 }],
  fetchAi: async () => ({ ok: true, text: 'Adicionando agora! !play Nirvana - Smells Like Teen Spirit' }),
});

await disabledRunner(msg('!play Linkin Park', { userId: 'u99', displayName: 'ViewerTeste' }));
await disabledRunner(msg('!fila', { userId: 'u99', displayName: 'ViewerTeste' }));
await disabledRunner(msg('!skip', { userId: 'mod1', displayName: 'ModTop', mod: true }));
assert(disabledSent.length === 0, 'Bot ficou em silêncio total no chat sem avisar que está desativado');
assert(store.state.now === null && store.state.queue.length === 0, 'Comandos de fila no chat não alteraram a fila');

await disabledRunner(msg('!ia toca Nirvana', { userId: 'u99', displayName: 'ViewerTeste' }));
await new Promise((r) => setTimeout(r, 250));
assert(store.state.now !== null && store.state.now.title.includes('Nirvana'), 'IA adicionou a música na fila normalmente mesmo com fila desativada');
assert(disabledSent.some((t) => t.startsWith('!play ')), 'IA emitiu !play no chat mesmo com fila do bot desativada');
assert(!disabledSent.some((t) => /desativad/i.test(t)), 'IA não avisou que a fila está desativada');

console.log('\n34) !ia adicione algumas músicas mesmo sem !play na resposta da IA');
store.update((s) => {
  s.now = null;
  s.queue = [];
});
const fallbackAiRunner = createRunner({
  store,
  send: () => {},
  resolveUrl: async () => ({ type: 'video', item: null, items: [] }),
  searchQ: async (q) => [{ id: 'vid_' + q.replace(/\W+/g, ''), title: q, channel: 'Canal', duration: 200 }],
  fetchAi: async () => ({ ok: true, text: 'Vou adicionar algumas músicas para vocês.' }),
});
await fallbackAiRunner(msg('!ia adicione algumas músicas', { userId: 'st1', displayName: 'Alisu_Melo', broadcaster: true }));
await new Promise((r) => setTimeout(r, 250));
assert(store.state.now !== null && store.state.queue.length >= 2, 'Adicionou múltiplas músicas na fila mesmo quando a IA esqueceu o !play');

console.log('\n35) !ia com !tts e "sem mencionar meu @"');
const ttsSent = [];
let aiReplyText = '!tts @oVOiD51 te dei o sol te dei o mar para ganhar seu coração você é raio de saudade meteoro da paixão';
const ttsRunner = createRunner({
  store,
  send: (t) => ttsSent.push(t),
  resolveUrl: async () => ({ type: 'video', item: null, items: [] }),
  searchQ: async () => [],
  fetchAi: async () => ({ ok: true, text: aiReplyText }),
});
await ttsRunner(msg('!ia cante meteoro da paixão em voz alta sem mencionar meu @', { userId: 'v1', displayName: 'oVOiD51' }));
assert(ttsSent[0] === '!tts te dei o sol te dei o mar para ganhar seu coração você é raio de saudade meteoro da paixão', 'TTS removeu @oVOiD51 quando usuário pediu sem mencionar @ e não prefixou @ no !tts');

ttsSent.length = 0;
aiReplyText = '@oVOiD51 Tudo certo por aqui, sem estresse no chat.';
await ttsRunner(msg('!ia responde aí sem mencionar meu @', { userId: 'v3', displayName: 'oVOiD51' }));
assert(ttsSent[0] === 'Tudo certo por aqui, sem estresse no chat.', 'Resposta em texto normal também omitiu @oVOiD51 quando pedido');

ttsSent.length = 0;
const longLyrics = 'te dei o sol te dei o mar para ganhar seu coração você é raio de saudade meteoro da paixão explosão de sentimentos que eu não pude acreditar ah como é bom poder te amar e nunca mais te deixar';
aiReplyText = `!tts ${longLyrics}`;
await ttsRunner(msg('!ia cante em voz alta', { userId: 'v2', displayName: 'Alisu_Melo', broadcaster: true }));
assert(ttsSent[0] === `!tts ${longLyrics}`, 'TTS preservou fala longa (>170 chars) sem cortar no meio');

console.log('\n36) !ia mantém nome da música na resposta e injeta status da fila em follow-ups como "cadê?"');
const followUpSent = [];
const capturedPrompts = [];
const followUpRunner = createRunner({
  store,
  send: (t) => followUpSent.push(t),
  resolveUrl: async () => ({ type: 'video', item: null, items: [] }),
  searchQ: async (q) => [{ id: 'vid_lofi', title: q, channel: 'Canal', duration: 200 }],
  fetchAi: async (prompt) => {
    capturedPrompts.push(prompt);
    if (prompt.includes('relaxar')) {
      return { ok: true, text: 'Aqui está, meu bem! !play Lofi Girl - Relaxing Beats' };
    }
    return { ok: true, text: 'Nenhuma música tocando agora.' };
  },
});
store.update((s) => {
  s.now = null;
  s.queue = [];
  s.config.musicQueueEnabled = false;
});
await followUpRunner(msg('!ia cade a musica pra relaxar?', { userId: 'u_relax', displayName: 'baianats' }));
assert(followUpSent[0] && followUpSent[0].includes('Lofi Girl - Relaxing Beats'), 'Incluiu o nome da música na resposta mesmo removendo !play');
await followUpRunner(msg('!ia cade?', { userId: 'u_relax2', displayName: 'baianats2' }));
assert(capturedPrompts[1] && /Nenhuma música tocando|Tocando agora/i.test(capturedPrompts[1]), 'Injetou status real da fila no follow-up "cadê?"');
await new Promise((r) => setTimeout(r, 200));

console.log('\n37) !ia suporta até 20 músicas e comandos do bot (!addcom, !delcom, !categoria)');
store.update((s) => {
  s.now = null;
  s.queue = [];
  s.config.custom = {};
});
const multiSent = [];
let multiAiReply = 'Aqui estão 20 músicas!';
const multiRunner = createRunner({
  store,
  send: (t) => multiSent.push(t),
  resolveUrl: async () => ({ type: 'video', item: null, items: [] }),
  searchQ: async (q) => [{ id: 'vid_' + q.replace(/\W+/g, '').slice(0, 12), title: q, channel: 'Canal', duration: 180 }],
  fetchAi: async () => ({ ok: true, text: multiAiReply }),
  setCategory: async (game) => ({ ok: true, category: { id: 'cat_1', name: game }, broadcasterId: 'b1' }),
});
multiAiReply = 'Vou adicionar várias músicas para você!';
await multiRunner(msg('!ia adiciona 25 músicas', { userId: 'st1', displayName: 'Alisu_Melo', broadcaster: true }));
await new Promise((r) => setTimeout(r, 450));
assert(store.state.now !== null && store.state.queue.length === 19, `Adicionou exatamente 20 músicas (1 atual + 19 na fila, respeitando o limite de 20) [qlen=${store.state.queue.length}]`);

multiSent.length = 0;
multiAiReply = 'Criado, meu mestre! !addcom salve Salve {user}, bem-vindo!';
await multiRunner(msg('!ia cria comando !salve', { userId: 'st1', displayName: 'Alisu_Melo', broadcaster: true }));
await new Promise((r) => setTimeout(r, 200));
assert(store.state.config.custom.salve && store.state.config.custom.salve.text === 'Salve {user}, bem-vindo!', 'IA criou comando personalizado com !addcom');

multiSent.length = 0;
multiAiReply = 'Apagado! !delcom salve';
await multiRunner(msg('!ia apaga comando !salve', { userId: 'st1', displayName: 'Alisu_Melo', broadcaster: true }));
await new Promise((r) => setTimeout(r, 200));
assert(!store.state.config.custom.salve, 'IA apagou comando personalizado com !delcom');

multiSent.length = 0;
multiAiReply = 'Tentando criar! !addcom hack Hacked!';
await multiRunner(msg('!ia cria comando !hack', { userId: 'viewer_x', displayName: 'ViewerX', broadcaster: false, mod: false }));
await new Promise((r) => setTimeout(r, 200));
assert(!store.state.config.custom.hack, 'Espectador comum não pode criar comando via IA');

console.log('\n38) !ia remove tags <think> e avisa em timeout/erro em vez de travar em silêncio');
const thinkSent = [];
let thinkMode = 'think';
const thinkRunner = createRunner({
  store,
  send: (t) => thinkSent.push(t),
  resolveUrl: async () => ({ type: 'video', item: null, items: [] }),
  searchQ: async () => [],
  fetchAi: async () => {
    if (thinkMode === 'timeout') return { ok: false, status: 504, error: 'timeout' };
    return { ok: true, text: '<think>pensando na letra...</think>!tts E nessa loucura de dizer que não te quero' };
  },
});
await thinkRunner(msg('!ia cante evidencias em voz alta', { userId: 'st1', displayName: 'Alisu_Melo', broadcaster: true }));
assert(thinkSent[0] === '!tts E nessa loucura de dizer que não te quero', 'Removeu <think> e manteve !tts limpo');

thinkSent.length = 0;
thinkMode = 'timeout';
await thinkRunner(msg('!ia cante outra', { userId: 'st1', displayName: 'Alisu_Melo', broadcaster: true }));
assert(thinkSent[0] && /travadinha|timed out|tardó/i.test(thinkSent[0]), 'Avisou no chat quando deu timeout em vez de ficar em silêncio');

console.log('\n39) Novos comandos de canal: !followage, !uptime, !title, !so, !accountage, !clip, !lurk, !unlurk');
const twitchSent = [];
let currentTitle = 'Jogando Ranked';
const bansCalled = [];
const twitchRunner = createRunner({
  store,
  send: (t) => twitchSent.push(t),
  resolveUrl: async () => ({ type: 'video', item: null, items: [] }),
  searchQ: async () => [],
  twitchApi: async (path, opts) => {
    if (path.startsWith('/users?login=meucanal')) return { ok: true, status: 200, data: { data: [{ id: '100', login: 'meucanal', display_name: 'MeuCanal', created_at: new Date(Date.now() - 400 * 86400_000).toISOString() }] } };
    if (path.startsWith('/users?login=viewer1')) return { ok: true, status: 200, data: { data: [{ id: '200', login: 'viewer1', display_name: 'Viewer1', created_at: new Date(Date.now() - 100 * 86400_000).toISOString() }] } };
    if (path.startsWith('/users?login=amigo')) return { ok: true, status: 200, data: { data: [{ id: '300', login: 'amigo', display_name: 'Amigo', created_at: new Date(Date.now() - 50 * 86400_000).toISOString() }] } };
    if (path.startsWith('/channels/followers')) return { ok: true, status: 200, data: { data: [{ followed_at: new Date(Date.now() - 10 * 86400_000).toISOString() }] } };
    if (path.startsWith('/streams?')) return { ok: true, status: 200, data: { data: [{ started_at: new Date(Date.now() - 2 * 3600_000).toISOString() }] } };
    if (path.startsWith('/channels?broadcaster_id=300')) return { ok: true, status: 200, data: { data: [{ game_name: 'Valorant', title: 'Live do Amigo' }] } };
    if (path.startsWith('/channels?broadcaster_id=100') && opts?.method === 'PATCH') { currentTitle = opts.body.title; return { ok: true, status: 204, data: null }; }
    if (path.startsWith('/channels?broadcaster_id=100')) return { ok: true, status: 200, data: { data: [{ title: currentTitle }] } };
    if (path.startsWith('/chat/shoutouts')) return { ok: true, status: 204, data: null };
    if (path.startsWith('/clips')) return { ok: true, status: 202, data: { data: [{ id: 'Clip123', edit_url: 'https://clips.twitch.tv/Clip123/edit' }] } };
    if (path.startsWith('/moderation/bans')) { bansCalled.push(opts.body); return { ok: true, status: 200, data: {} }; }
    return { ok: false, status: 404, data: null };
  },
});
store.update((s) => { s.config.channel = 'meucanal'; s.config.twitchToken = 'tok123'; s.config.twitchBroadcasterId = '100'; s.config.language = 'pt'; });

await twitchRunner(msg('!followage', { userId: '200', login: 'viewer1', displayName: 'Viewer1' }));
assert(twitchSent.at(-1)?.includes('10 dias'), '!followage respondeu tempo de follow');

await twitchRunner(msg('!uptime', { userId: '200', login: 'viewer1', displayName: 'Viewer1' }));
assert(twitchSent.at(-1)?.includes('2 horas'), '!uptime respondeu tempo de live');

await twitchRunner(msg('!title', { userId: '200', login: 'viewer1', displayName: 'Viewer1' }));
assert(twitchSent.at(-1)?.includes('Jogando Ranked'), '!title exibiu título atual');

await twitchRunner(msg('!title Novo Título Épico', { userId: '200', login: 'viewer1', displayName: 'Viewer1', mod: true }));
assert(currentTitle === 'Novo Título Épico' && twitchSent.at(-1)?.includes('Novo Título Épico'), '!title alterou título para mod');

await twitchRunner(msg('!so @amigo', { userId: '200', login: 'viewer1', displayName: 'Viewer1', mod: true }));
assert(twitchSent.at(-1)?.includes('https://twitch.tv/amigo') && twitchSent.at(-1)?.includes('Valorant'), '!so enviou shoutout com jogo');

await twitchRunner(msg('!accountage', { userId: '200', login: 'viewer1', displayName: 'Viewer1' }));
assert(twitchSent.at(-1)?.includes('criou a conta'), '!accountage respondeu idade da conta');

await twitchRunner(msg('!clip', { userId: '200', login: 'viewer1', displayName: 'Viewer1' }));
assert(twitchSent.at(-1)?.includes('https://clips.twitch.tv/Clip123'), '!clip criou clipe');

await twitchRunner(msg('!lurk', { userId: '200', login: 'viewer1', displayName: 'Viewer1' }));
assert(twitchSent.at(-1)?.includes('lurk'), '!lurk respondeu');

await twitchRunner(msg('!unlurk', { userId: '200', login: 'viewer1', displayName: 'Viewer1' }));
assert(twitchSent.at(-1)?.includes('volta'), '!unlurk respondeu');

console.log('\n40) Variáveis avançadas {target}, {count}, {random:...} em comandos customizados');
await twitchRunner(msg('!addcom mortes {user} morreu {count}x contra {target}', { userId: 'm1', displayName: 'Mod1', mod: true }));
store.update((s) => { s.config.custom.mortes.cd = 0; });
await twitchRunner(msg('!mortes @Boss', { userId: '201', login: 'viewer2', displayName: 'Viewer1' }));
assert(twitchSent.at(-1) === 'Viewer1 morreu 1x contra Boss', 'Primeira contagem e {target} funcionaram');
await twitchRunner(msg('!mortes @Boss', { userId: '202', login: 'viewer3', displayName: 'Viewer1' }));
assert(twitchSent.at(-1) === 'Viewer1 morreu 2x contra Boss', 'Segunda contagem incrementou {count}');
await twitchRunner(msg('!delcom !mortes', { userId: 'm1', displayName: 'Mod1', mod: true }));

console.log('\n41) AutoMod (links + !permit) e !vanish');
await twitchRunner(msg('!automod links on', { userId: 'm1', displayName: 'Mod1', mod: true }));
assert(store.state.config.automod.enabled && store.state.config.automod.links, '!automod links ativado');

const beforeBanCount = bansCalled.length;
await twitchRunner(msg('confira https://spam.com', { userId: '200', login: 'viewer1', displayName: 'Viewer1' }));
assert(bansCalled.length === beforeBanCount + 1 && twitchSent.at(-1)?.includes('moderada'), 'AutoMod bloqueou link de espectador');

await twitchRunner(msg('!permit @viewer1', { userId: 'm1', displayName: 'Mod1', mod: true }));
await twitchRunner(msg('confira https://ok.com', { userId: '200', login: 'viewer1', displayName: 'Viewer1' }));
assert(bansCalled.length === beforeBanCount + 1, '!permit liberou link temporariamente');

await twitchRunner(msg('!vanish', { userId: '200', login: 'viewer1', displayName: 'Viewer1' }));
assert(bansCalled.length === beforeBanCount + 2 && bansCalled.at(-1)?.data?.duration === 1, '!vanish aplicou timeout de 1s');

store.update((s) => { s.config.automod.enabled = false; s.config.automod.links = false; });

console.log('\n42) IA executando comandos por nível de risco (viewer vs mod/supermod/streamer)');
const aiPermSent = [];
let aiPermReply = '';
let aiTitle = 'Título Inicial';
const aiPermRunner = createRunner({
  store,
  send: (t) => aiPermSent.push(t),
  resolveUrl: async () => ({ type: 'video', item: null, items: [] }),
  searchQ: async () => [],
  fetchAi: async () => ({ ok: true, text: aiPermReply }),
  twitchApi: async (path, opts) => {
    if (path.startsWith('/users?login=meucanal')) return { ok: true, status: 200, data: { data: [{ id: '100', login: 'meucanal', display_name: 'MeuCanal' }] } };
    if (path.startsWith('/users?login=viewer1')) return { ok: true, status: 200, data: { data: [{ id: '200', login: 'viewer1', display_name: 'Viewer1' }] } };
    if (path.startsWith('/users?login=parceiro')) return { ok: true, status: 200, data: { data: [{ id: '300', login: 'parceiro', display_name: 'Parceiro' }] } };
    if (path.startsWith('/channels/followers')) return { ok: true, status: 200, data: { data: [{ followed_at: new Date(Date.now() - 5 * 86400_000).toISOString() }] } };
    if (path.startsWith('/channels?broadcaster_id=300')) return { ok: true, status: 200, data: { data: [{ game_name: 'CS2' }] } };
    if (path.startsWith('/channels?broadcaster_id=100') && opts?.method === 'PATCH') { aiTitle = opts.body.title; return { ok: true, status: 204, data: null }; }
    if (path.startsWith('/chat/shoutouts')) return { ok: true, status: 204, data: null };
    return { ok: false, status: 404, data: null };
  },
});

// Espectador comum pede !followage via IA -> liberado; tenta !title <novo> e !so -> bloqueado
aiPermReply = 'Vou checar! !followage !title Hackeado !so @parceiro';
await aiPermRunner(msg('!ia quanto tempo sigo?', { userId: '205', login: 'viewer1', displayName: 'Viewer1' }));
await new Promise((r) => setTimeout(r, 350));
assert(aiPermSent.some((x) => x.includes('5 dias')), 'IA executou !followage para espectador comum');
assert(aiTitle === 'Título Inicial' && !aiPermSent.some((x) => x.includes('twitch.tv/parceiro')), 'IA bloqueou !title e !so para espectador comum');

// Supermod pede !title <novo> e !so via IA -> liberado
aiPermSent.length = 0;
aiPermReply = 'Feito! !title Live Top !so @parceiro';
await aiPermRunner(msg('!ia muda titulo e da so', { userId: 'sm1', login: 'supermod1', displayName: 'SuperMod1', badges: { lead_moderator: '1' } }));
await new Promise((r) => setTimeout(r, 350));
assert(aiTitle === 'Live Top' && aiPermSent.some((x) => x.includes('twitch.tv/parceiro')), 'IA executou !title e !so para supermod');

console.log('\n43) Sorteio de viewers (!sorteio + !entrar)');
const gwSent = [];
const gwRunner = createRunner({
  store,
  send: (t) => gwSent.push(t),
  resolveUrl: async () => ({ type: 'video', item: null, items: [] }),
  searchQ: async () => [],
});
await gwRunner(msg('!sorteio iniciar PIX 50', { userId: 'm1', displayName: 'Mod1', mod: true }));
assert(gwSent.at(-1)?.includes('Sorteio aberto') && gwSent.at(-1)?.includes('PIX 50'), '!sorteio iniciar abriu sorteio');
await gwRunner(msg('!entrar', { userId: 'u1', displayName: 'Alice' }));
await gwRunner(msg('!entrar', { userId: 'u2', displayName: 'Bob' }));
await gwRunner(msg('!entrar', { userId: 'u1', displayName: 'Alice' })); // duplicado ignorado
await gwRunner(msg('!sorteio status', { userId: 'm1', displayName: 'Mod1', mod: true }));
assert(gwSent.at(-1)?.includes('2 participante(s)'), '!sorteio status contou 2 participantes únicos');
await gwRunner(msg('!sorteio sortear', { userId: 'm1', displayName: 'Mod1', mod: true }));
assert(/Parabéns @(Alice|Bob)!/.test(gwSent.at(-1) || ''), '!sorteio sortear escolheu vencedor');

console.log('\n44) Gerenciamento de comandos (!editcom, !setcd, !setlevel) + Quotes + Contadores');
const extSent = [];
const extRunner = createRunner({
  store,
  send: (t) => extSent.push(t),
  resolveUrl: async () => ({ type: 'video', item: null, items: [] }),
  searchQ: async () => [],
});
await extRunner(msg('!addcom !teste Olá inicial', { userId: 'm1', displayName: 'Mod1', mod: true }));
await extRunner(msg('!editcom !teste Olá atualizado', { userId: 'm1', displayName: 'Mod1', mod: true }));
assert(extSent.at(-1)?.includes('atualizado'), '!editcom atualizou comando');
await extRunner(msg('!setcd !teste 30', { userId: 'm1', displayName: 'Mod1', mod: true }));
assert(store.state.config.custom.teste.cd === 30, '!setcd alterou cooldown para 30s');
await extRunner(msg('!setlevel !teste vip', { userId: 'm1', displayName: 'Mod1', mod: true }));
assert(store.state.config.custom.teste.perm === 'vip', '!setlevel alterou permissão para vip');
await extRunner(msg('!delcom !teste', { userId: 'm1', displayName: 'Mod1', mod: true }));

await extRunner(msg('!addquote Boa jogada!', { userId: 'm1', displayName: 'Mod1', mod: true }));
await extRunner(msg('!quote 1', { userId: 'u1', displayName: 'Viewer' }));
assert(extSent.at(-1)?.includes('#1: "Boa jogada!"'), '!addquote e !quote funcionaram');
await extRunner(msg('!delquote 1', { userId: 'm1', displayName: 'Mod1', mod: true }));
assert(store.state.config.quotes.length === 0, '!delquote removeu a frase');

await extRunner(msg('!mortes +', { userId: 'm1', displayName: 'Mod1', mod: true }));
await extRunner(msg('!mortes +', { userId: 'm1', displayName: 'Mod1', mod: true }));
assert(extSent.at(-1) === 'Mortes: 2', '!mortes incrementou corretamente');
await extRunner(msg('!mortes reset', { userId: 'm1', displayName: 'Mod1', mod: true }));
assert(extSent.at(-1) === 'Mortes: 0', '!mortes reset zerou');

console.log('\n45) Diversão (!8ball, !dado, !moeda, !abraco) + Pontos/Top/Watchtime/Duelo + Enquete local');
await extRunner(msg('!8ball Vou ganhar?', { userId: 'u1', displayName: 'Alice' }));
assert(extSent.at(-1)?.startsWith('@Alice, '), '!8ball respondeu');
await extRunner(msg('!dado d20', { userId: 'u1', displayName: 'Alice' }));
assert(extSent.at(-1)?.includes('20 lados'), '!dado rolou d20');
await extRunner(msg('!moeda', { userId: 'u1', displayName: 'Alice' }));
assert(/CARA|COROA/.test(extSent.at(-1) || ''), '!moeda jogou');
await extRunner(msg('!abraco @Bob', { userId: 'u1', displayName: 'Alice' }));
assert(extSent.at(-1)?.includes('@Alice deu um abraço apertado em @Bob'), '!abraco interagiu');

store.state.config.points.alice = { pts: 50, msgs: 5, watchSec: 300, displayName: 'Alice' };
store.state.config.points.bob = { pts: 50, msgs: 4, watchSec: 200, displayName: 'Bob' };
await extRunner(msg('!top', { userId: 'u1', displayName: 'Alice' }));
assert(extSent.at(-1)?.includes('Alice'), '!top listou ranking');
await extRunner(msg('!duelo @Bob 10', { userId: 'u1', login: 'alice', displayName: 'Alice' }));
assert(extSent.at(-1)?.includes('Duelo!'), '!duelo executou aposta');

await extRunner(msg('!enquete "Qual jogo?" LoL | Valorant', { userId: 'm1', displayName: 'Mod1', mod: true }));
await extRunner(msg('!votar 1', { userId: 'u1', displayName: 'Alice' }));
await extRunner(msg('!enquete encerrar', { userId: 'm1', displayName: 'Mod1', mod: true }));
assert(extSent.at(-1)?.includes('LoL: 1'), '!enquete local contabilizou voto e encerrou');

console.log('\n46) Moderação Helix (!timeout, !slow, !subonly, !marker, !schedule)');
const modHelixCalls = [];
store.state.config.twitchToken = 'tok_mod';
store.state.config.twitchClientId = 'cid';
store.state.config.twitchBroadcasterId = '999';
const modRunner = createRunner({
  store,
  send: (t) => extSent.push(t),
  resolveUrl: async () => ({ type: 'video', item: null, items: [] }),
  searchQ: async () => [],
  twitchApi: async (path, opts) => {
    modHelixCalls.push({ path, method: opts?.method || 'GET', body: opts?.body });
    if (path.startsWith('/users?login=troll')) return { ok: true, status: 200, data: { data: [{ id: '777', display_name: 'Troll' }] } };
    if (path.startsWith('/schedule')) return { ok: true, status: 200, data: { data: { segments: [{ start_time: '2026-12-27T22:00:00Z', title: 'Live Especial' }] } } };
    return { ok: true, status: 200, data: {} };
  },
});
await modRunner(msg('!timeout @troll 120 spam', { userId: 'm1', displayName: 'Mod1', mod: true }));
await modRunner(msg('!slow 10', { userId: 'm1', displayName: 'Mod1', mod: true }));
await modRunner(msg('!subonly on', { userId: 'm1', displayName: 'Mod1', mod: true }));
await modRunner(msg('!marker Clipe epico', { userId: 'm1', displayName: 'Mod1', mod: true }));
await modRunner(msg('!schedule', { userId: 'u1', displayName: 'Alice' }));
assert(modHelixCalls.some((c) => c.path.includes('/moderation/bans') && c.body?.data?.duration === 120), '!timeout chamou Helix /moderation/bans');
assert(modHelixCalls.some((c) => c.path.includes('/chat/settings') && c.body?.slow_mode === true), '!slow chamou Helix /chat/settings');
assert(modHelixCalls.some((c) => c.path.includes('/streams/markers')), '!marker chamou Helix /streams/markers');
assert(extSent.at(-1)?.includes('Live Especial'), '!schedule exibiu próxima live');

console.log('\n✅ Smoke test concluído.\n');
