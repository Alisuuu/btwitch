/* ==========================================================================
   ALIVE STORE — Integração de Overlays de Anime Sob Demanda
   ========================================================================== */
(function () {
  'use strict';

  const TMDB_API_KEY = '5e5da432e96174227b25086fe8637985';
  const TMDB_BASE = 'https://api.themoviedb.org/3';
  const IMG_BASE = 'https://image.tmdb.org/t/p/';
  const I = window.ALIVE_I18N;
  const t = (k, vars) => (I ? I.t(k, vars) : k);

  const PRESETS = [
    'Naruto Shippuden', 'Demon Slayer', 'One Piece', 'Attack on Titan',
    'Jujutsu Kaisen', 'Dragon Ball Z', 'Bleach', 'Solo Leveling',
    'Death Note', 'Chainsaw Man', 'Spy x Family', 'Akame ga Kill'
  ];

  const STATE = {
    items: [],
    activeProduct: null,
    activeLogoUrl: null,
    activeBackdropUrl: null,
    activeStandbyUrl: null,
    allBackdrops: [],
    standbyEnabled: true,
    device: 'celular',
    bannerPosition: 'bottom',
    modalView: 'composition'
  };

  function uuidv4() {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      const r = Math.random() * 16 | 0;
      const v = c === 'x' ? r : (r & 0x3 | 0x8);
      return v.toString(16);
    });
  }

  /* ---------------- Modelo themeInfo para o Modal Padrão Alive ---------------- */
  function createAnimeThemeInfo(p, device, position, hasLogo) {
    if (hasLogo === undefined) hasLogo = !!STATE.activeLogoUrl;
    const isCelular = device === 'celular';
    const isNone = position === 'none';
    const isBottom = position === 'bottom';
    const isLeft = position === 'left';

    let viewport = {};
    if (isNone) {
      viewport = { locked: true, offset_x: 0.0, offset_y: 0.0, scale_x: 1.0, scale_y: 1.0 };
    } else if (isCelular) {
      if (isBottom) {
        viewport = { locked: true, offset_x: 0.0, offset_y: -0.1, scale_x: 1.0, scale_y: 0.8 };
      } else {
        viewport = { locked: true, offset_x: 0.0, offset_y: 0.1, scale_x: 1.0, scale_y: 0.8 };
      }
    } else {
      if (isLeft) {
        viewport = { locked: true, offset_x: 0.1, offset_y: 0.0, scale_x: 0.8, scale_y: 1.0 };
      } else {
        viewport = { locked: true, offset_x: -0.1, offset_y: 0.0, scale_x: 0.8, scale_y: 1.0 };
      }
    }

    const bannerWidth = isCelular ? 1920 : 384;
    const bannerHeight = isCelular ? 216 : 1080;
    const bannerX = isCelular ? 0.5 : (isLeft ? 0.1 : 0.9);
    const bannerY = isCelular ? (isBottom ? 0.9 : 0.1) : 0.5;
    const bannerName = isCelular ? (isBottom ? 'Banner Base Celular' : 'Banner Topo Celular') : (isLeft ? 'Banner Tablet Esquerda' : 'Banner Tablet Direita');

    const widgets = [];

    if (!isNone) {
      widgets.push({
        name: bannerName,
        type: 'image',
        width: bannerWidth,
        height: bannerHeight,
        x: bannerX,
        y: bannerY,
        normalized_x: bannerX,
        normalized_y: bannerY,
        scale: 1,
        opacity: 1,
        file: 'widget_1_banner.png',
        previewUrl: getProxiedImageUrl(STATE.activeBackdropUrl || p.backdropUrl || p.posterUrl || '')
      });
    }

    widgets.push({
      name: 'Fila de Músicas',
      type: 'musicqueue',
      width: isCelular ? 640 : 560,
      height: isCelular ? 180 : 276,
      x: isCelular ? 0.16666669 : (isLeft ? 0.8541666 : 0.1458334),
      y: isCelular ? (isBottom ? 0.9166666 : 0.12777779) : 0.12777779,
      normalized_x: isCelular ? 0.16666669 : (isLeft ? 0.8541666 : 0.1458334),
      normalized_y: isCelular ? (isBottom ? 0.9166666 : 0.12777779) : 0.12777779,
      scale: 1,
      opacity: 1,
      file: ''
    });

    if (hasLogo) {
      widgets.push({
        name: 'Logo Oficial',
        type: 'image',
        width: isCelular ? 625 : 574,
        height: 640,
        x: isCelular ? 0.10292492 : (isLeft ? 0.90412366 : 0.09587634),
        y: isCelular ? (isBottom ? 0.70789355 : 0.29210645) : 0.8099548,
        normalized_x: isCelular ? 0.10292492 : (isLeft ? 0.90412366 : 0.09587634),
        normalized_y: isCelular ? (isBottom ? 0.70789355 : 0.29210645) : 0.8099548,
        scale: isCelular ? 0.5637166 : 0.6414024,
        opacity: 1,
        file: 'widget_3_logo.png',
        previewUrl: getProxiedImageUrl(STATE.activeLogoUrl || '')
      });
    }

    const pal = p.omarchyPalette || null;
    const frameCfg = {
      enabled: false,
      border_color: (pal && pal.accent) || '#ffffff',
      border_width: 0,
      corner_radius: 0,
      glow: false
    };
    const chatTickerCfg = pal ? {
      enabled: true,
      format: 'json',
      name: p.name,
      content: JSON.stringify({
        style: 'advanced',
        message: {
          background: pal.bg || '#14161D',
          opacity: 0.94,
          radius: 2,
          gradient: { enabled: true, colors: [pal.bg || '#14161D', pal.dark_bg || pal.bg || '#0B0D12'] },
          border: { enabled: true, color: pal.accent || '#A78BFA', width: 1.5 },
          shadow: { enabled: true, blur: 6, opacity: 0.45 }
        },
        username: { visible: true, color: pal.accent || '#A78BFA', bold: true },
        text: { color: pal.fg || '#ECEFF2' },
        avatar: { visible: true }
      })
    } : undefined;

    const info = {
      themeId: String(p.animeId || p.id),
      name: p.name,
      author: p.author || 'Alive Studio',
      version: '1.0',
      widgetCount: widgets.length,
      target_profile: 'custom',
      frame: frameCfg,
      viewport: viewport,
      standby: {
        enabled: STATE.standbyEnabled,
        type: STATE.standbyEnabled ? 'video' : '',
        file: STATE.standbyEnabled ? 'standby.mp4' : '',
        title: '',
        subtitle: ''
      },
      widgets: widgets
    };
    if (chatTickerCfg) info.chat_ticker = chatTickerCfg;
    return info;
  }

  /* ---------------- Filtro exclusivo de Animes e Desenhos (Gênero 16: Animação) ---------------- */
  function isAnimeOrCartoon(item) {
    if (!item) return false;
    if (item.media_type !== 'tv' && item.media_type !== 'movie') return false;
    if (!item.poster_path && !item.backdrop_path) return false;
    const genres = item.genre_ids || [];
    return genres.includes(16);
  }

  /* ---------------- Busca de Animes e Desenhos ---------------- */
  async function searchAnimes(query) {
    if (!query || !query.trim()) return [];
    const q = encodeURIComponent(query.trim());
    try {
      const tmdbLang = I ? I.tmdbLang() : 'pt-BR';
      const res = await fetch(`${TMDB_BASE}/search/multi?api_key=${TMDB_API_KEY}&query=${q}&language=${tmdbLang}&include_adult=false`);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      let list = (data.results || []).filter(isAnimeOrCartoon);

      if (!list.length) {
        const resEn = await fetch(`${TMDB_BASE}/search/multi?api_key=${TMDB_API_KEY}&query=${q}&include_adult=false`);
        if (resEn.ok) {
          const dataEn = await resEn.json();
          list = (dataEn.results || []).filter(isAnimeOrCartoon);
        }
      }

      const seen = new Set();
      const uniqueList = [];
      for (const item of list) {
        const norm = (item.name || item.title || item.original_name || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
        if (!seen.has(item.id) && (!norm || !seen.has(norm))) {
          seen.add(item.id);
          if (norm) seen.add(norm);
          uniqueList.push(item);
        }
      }

      return uniqueList.map(toProduct);
    } catch (e) {
      console.error(e);
      return [];
    }
  }

  /* ---------------- Conversão de resultado TMDB em produto da loja ---------------- */
  function toProduct(item) {
    const p = {
      id: 'anime-' + item.id,
      animeId: item.id,
      mediaType: item.media_type,
      name: item.name || item.title || item.original_name || 'Anime',
      author: 'Alive Studio',
      tagline: ((item.first_air_date || item.release_date || '').slice(0, 4) || '2026') + ' · Overlay sob demanda',
      description: item.overview || 'Overlay completo com banner e tela de espera pronto para o Alive.',
      category: 'tema',
      price: 0,
      badge: null,
      size: '4 MB',
      version: '1.0',
      image: item.backdropUrl || item.posterUrl || (item.backdrop_path ? `${IMG_BASE}original${item.backdrop_path}` : null),
      isAnime: true,
      posterUrl: item.poster_path ? `${IMG_BASE}w500${item.poster_path}` : null,
      backdropUrl: item.backdrop_path ? `${IMG_BASE}original${item.backdrop_path}` : null,
      includes: [
        'Todos os assets originais em .zip',
        'Tema do Alive Studio · versão 1.0',
        'Standby em vídeo: "Aguarde um momento"',
        '3 widget(s): Banner, Fila de Músicas, Logo Oficial',
        'Compatível com Alive App'
      ]
    };
    p.themeInfo = createAnimeThemeInfo(p, 'celular', 'bottom');
    return p;
  }

  /* ---------------- Catálogo estendido (discover TMDB por popularidade) ----------------
     A aba Alive começa com os presets curados e é complementada pelos animes mais
     populares do TMDB, em paralelo, para o grid não ficar limitado a 10 itens.        */
  const DISCOVER_CACHE_PREFIX = 'alive.store.anime.discover.v1:';
  const DISCOVER_TTL_MS = 6 * 60 * 60 * 1000; // 6 horas

  function discoverUrl(page, country) {
    const lang = I ? I.tmdbLang() : 'pt-BR';
    let url = `${TMDB_BASE}/discover/tv?api_key=${TMDB_API_KEY}` +
      `&with_genres=16&sort_by=popularity.desc&page=${page}&language=${lang}&include_adult=false`;
    if (country) url += `&with_origin_country=${country}`;
    return url;
  }

  // Títulos sem nenhuma letra latina (ex.: クレヨンしんちゃん) ficariam ilegíveis no card
  function hasReadableName(name) {
    return /[A-Za-z]{2}/.test(name || '');
  }

  async function fetchDiscoverList() {
    const lang = I ? I.tmdbLang() : 'pt-BR';
    const cacheKey = DISCOVER_CACHE_PREFIX + lang;
    try {
      const cached = JSON.parse(localStorage.getItem(cacheKey) || 'null');
      if (cached && Array.isArray(cached.items) && cached.items.length &&
          (Date.now() - (cached.at || 0)) < DISCOVER_TTL_MS) {
        return cached.items;
      }
    } catch (e) {}

    const requests = [
      discoverUrl(1, 'JP'), discoverUrl(2, 'JP'), discoverUrl(3, 'JP'),
      discoverUrl(1, null)
    ];
    const responses = await Promise.all(requests.map(function (url) {
      return fetch(url)
        .then(function (res) { return res && res.ok ? res.json() : null; })
        .catch(function () { return null; });
    }));

    const seen = new Set();
    const list = [];
    for (const data of responses) {
      if (!data || !Array.isArray(data.results)) continue;
      for (const raw of data.results) {
        if (!raw) continue;
        const item = Object.assign({}, raw, { media_type: 'tv' });
        if (!isAnimeOrCartoon(item)) continue;
        const name = item.name || item.original_name || '';
        if (!hasReadableName(name)) continue;
        const norm = name.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
        if (seen.has(item.id) || (norm && seen.has(norm))) continue;
        seen.add(item.id);
        if (norm) seen.add(norm);
        list.push(item);
      }
    }

    if (list.length) {
      try { localStorage.setItem(cacheKey, JSON.stringify({ at: Date.now(), items: list })); } catch (e) {}
    }
    return list;
  }

  async function fetchLogosAndBackdrops(mediaType, id) {
    const mType = mediaType === 'movie' ? 'movie' : 'tv';
    if (!id) return { logos: [], backdrops: [] };
    let d = null;
    try {
      const res = await fetch(`${TMDB_BASE}/${mType}/${id}/images?api_key=${TMDB_API_KEY}`);
      if (res.ok) d = await res.json();
    } catch (e) {}

    if (!d || (!Array.isArray(d.logos) && !Array.isArray(d.backdrops))) {
      try {
        const fallback = await fetch(`/api/tmdb/images?type=${encodeURIComponent(mType)}&id=${encodeURIComponent(id)}`);
        if (fallback.ok) d = await fallback.json();
      } catch (e2) {}
    }

    if (!d) return { logos: [], backdrops: [] };

    const seenLogos = new Set();
    const rawLogos = (d.logos || []).slice().sort((a, b) => {
      const rank = (x) => (x.iso_639_1 === 'en' ? 0 : x.iso_639_1 === 'pt' ? 1 : !x.iso_639_1 ? 2 : 3);
      return rank(a) - rank(b);
    });
    const logos = [];
    for (const l of rawLogos) {
      if (!l || !l.file_path || seenLogos.has(l.file_path)) continue;
      seenLogos.add(l.file_path);
      logos.push(`${IMG_BASE}original${l.file_path}`);
    }

    const seenBd = new Set();
    const backdrops = [];
    for (const b of (d.backdrops || [])) {
      if (!b || !b.file_path || seenBd.has(b.file_path)) continue;
      seenBd.add(b.file_path);
      backdrops.push(`${IMG_BASE}original${b.file_path}`);
    }

    return { logos, backdrops };
  }

  /* ---------------- Helpers de Proxy de Imagem ---------------- */
  function getProxiedImageUrl(url) {
    if (!url) return '';
    if (url.startsWith('https://image.tmdb.org/') || url.startsWith('http://image.tmdb.org/') || url.startsWith('https://raw.githubusercontent.com/') || url.startsWith('https://cdn.themes.omarchy.org/')) {
      return '/api/proxy-image?url=' + encodeURIComponent(url);
    }
    return url;
  }

  function tmdbThumb(url, size) {
    if (!url) return '';
    // SVG logos do not have smaller variants on TMDB; keep as original
    if (url.endsWith('.svg')) return url;
    return String(url).replace('/t/p/original/', '/t/p/' + (size || 'w300') + '/');
  }

  function proxyThumb(url, size) {
    const thumb = tmdbThumb(url, size);
    if (!thumb) return '';
    if (thumb.startsWith('https://image.tmdb.org/') || thumb.startsWith('http://image.tmdb.org/')) {
      return '/api/proxy-image?url=' + encodeURIComponent(thumb);
    }
    return thumb;
  }

  /* ---------------- Render do Banner (Canvas) ---------------- */
  function loadImage(url) {
    return new Promise(resolve => {
      if (!url) return resolve(null);
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => {
        if (url.includes('image.tmdb.org') && !url.includes('/api/proxy-image')) {
          const proxied = new Image();
          proxied.crossOrigin = 'anonymous';
          proxied.onload = () => resolve(proxied);
          proxied.onerror = () => resolve(null);
          proxied.src = '/api/proxy-image?url=' + encodeURIComponent(url);
          return;
        }
        resolve(null);
      };
      img.src = url;
    });
  }

  async function renderBannerCanvas() {
    const dev = STATE.device;
    const pos = STATE.bannerPosition;
    const p = STATE.activeProduct;

    const width = dev === 'celular' ? 1920 : 384;
    const height = dev === 'celular' ? 216 : 1080;

    function drawContent(canvas, ctx, withImg) {
      ctx.fillStyle = '#07070a';
      ctx.fillRect(0, 0, width, height);

      if (withImg) {
        try {
          const scale = Math.max(width / withImg.width, height / withImg.height);
          const w = withImg.width * scale;
          const h = withImg.height * scale;
          ctx.drawImage(withImg, (width - w) / 2, (height - h) / 2, w, h);
        } catch (e) {}
      }

      if (dev === 'celular') {
        const grad = ctx.createLinearGradient(0, 0, width, 0);
        grad.addColorStop(0, 'rgba(0, 0, 0, 0.88)');
        grad.addColorStop(0.35, 'rgba(0, 0, 0, 0.45)');
        grad.addColorStop(0.7, 'rgba(0, 0, 0, 0.2)');
        grad.addColorStop(1, 'rgba(0, 0, 0, 0.82)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, width, height);

        ctx.fillStyle = '#ffffff';
        const lineY = pos === 'bottom' ? 0 : height - 4;
        ctx.fillRect(0, lineY, width, 4);
      } else {
        const grad = ctx.createLinearGradient(0, 0, 0, height);
        grad.addColorStop(0, 'rgba(0, 0, 0, 0.88)');
        grad.addColorStop(0.35, 'rgba(0, 0, 0, 0.45)');
        grad.addColorStop(0.7, 'rgba(0, 0, 0, 0.2)');
        grad.addColorStop(1, 'rgba(0, 0, 0, 0.88)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, width, height);

        ctx.fillStyle = '#ffffff';
        const lineX = pos === 'left' ? width - 4 : 0;
        ctx.fillRect(lineX, 0, 4, height);
      }
    }

    let img = null;
    if (STATE.activeBackdropUrl) {
      img = await loadImage(getProxiedImageUrl(STATE.activeBackdropUrl));
      if (!img) img = await loadImage(STATE.activeBackdropUrl);
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    drawContent(canvas, ctx, img);

    let blob = await new Promise(resolve => {
      try {
        canvas.toBlob(resolve, 'image/png');
      } catch (e) {
        resolve(null);
      }
    });

    if (!blob) {
      const fallbackCanvas = document.createElement('canvas');
      fallbackCanvas.width = width;
      fallbackCanvas.height = height;
      const fCtx = fallbackCanvas.getContext('2d');
      drawContent(fallbackCanvas, fCtx, null);
      blob = await new Promise(resolve => fallbackCanvas.toBlob(resolve, 'image/png'));
    }

    return blob;
  }

  async function renderPreviewImage(backdropUrl, animeName) {
    const canvas = document.createElement('canvas');
    canvas.width = 1920;
    canvas.height = 1080;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#07070a';
    ctx.fillRect(0, 0, 1920, 1080);

    let img = null;
    if (backdropUrl) {
      img = await loadImage(getProxiedImageUrl(backdropUrl));
      if (!img) img = await loadImage(backdropUrl);
    }
    if (img) {
      try {
        const scale = Math.max(1920 / img.width, 1080 / img.height);
        const w = img.width * scale;
        const h = img.height * scale;
        ctx.drawImage(img, (1920 - w) / 2, (1080 - h) / 2, w, h);
      } catch (e) {}
    }

    const grad = ctx.createLinearGradient(0, 0, 0, 1080);
    grad.addColorStop(0, 'rgba(0,0,0,0.3)');
    grad.addColorStop(1, 'rgba(0,0,0,0.85)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1920, 1080);

    return new Promise(resolve => {
      try {
        canvas.toBlob(resolve, 'image/png');
      } catch (e) {
        resolve(null);
      }
    });
  }

  /* ---------------- Geração do Logo Oficial (PNG) ---------------- */
  async function generateLogoBlob(p) {
    if (STATE.activeLogoUrl) {
      try {
        const lRes = await fetch(getProxiedImageUrl(STATE.activeLogoUrl));
        if (lRes.ok) {
          const lBlob = await lRes.blob();
          if (lBlob && lBlob.size > 0) return lBlob;
        }
      } catch (err) {}
    }

    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 640;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, 640, 640);

    const title = (p ? p.name : 'ALIVE').toUpperCase();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = 'rgba(255, 255, 255, 0.8)';
    ctx.shadowBlur = 18;
    ctx.font = '900 48px Sora, Inter, sans-serif';

    const words = title.split(' ');
    if (words.length > 2) {
      ctx.fillText(words.slice(0, 2).join(' '), 320, 280);
      ctx.fillText(words.slice(2).join(' '), 320, 350);
    } else {
      ctx.fillText(title, 320, 320);
    }

    return new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
  }

  /* ---------------- Geração Dinâmica da Tela de Espera do Anime ---------------- */
  async function generateAnimeStandbyVideo(backdropUrl, animeName) {
    const width = 1920;
    const height = 1080;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    let img = null;
    if (backdropUrl) {
      try {
        img = await loadImage(getProxiedImageUrl(backdropUrl));
        if (!img) img = await loadImage(backdropUrl);
      } catch (e) {
        console.warn('Falha ao carregar backdrop para tela de espera:', e);
      }
    }

    function renderStandbyCanvas(progress) {
      ctx.fillStyle = '#07070a';
      ctx.fillRect(0, 0, width, height);

      if (img) {
        try {
          const zoom = 1.0 + (progress || 0) * 0.025;
          const scale = Math.max(width / img.width, height / img.height) * zoom;
          const w = img.width * scale;
          const h = img.height * scale;
          const x = (width - w) / 2;
          const y = (height - h) / 2;
          ctx.drawImage(img, x, y, w, h);
        } catch (err) {}
      }

      // Gradiente suave e cinematográfico
      const grad = ctx.createLinearGradient(0, 0, 0, height);
      grad.addColorStop(0, 'rgba(7, 7, 10, 0.45)');
      grad.addColorStop(0.5, 'rgba(7, 7, 10, 0.65)');
      grad.addColorStop(1, 'rgba(7, 7, 10, 0.90)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);

      const centerY = 540;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      // Cena de espera limpa (sem texto embutido — o texto é adicionado direto no app)
    }

    // Renderiza frame inicial
    renderStandbyCanvas(0);

    // Se o navegador suporta MediaRecorder com canvas.captureStream
    if (typeof MediaRecorder !== 'undefined' && typeof canvas.captureStream === 'function') {
      let mime = '';
      const candidateMimes = [
        'video/mp4;codecs=avc1',
        'video/mp4',
        'video/webm;codecs=vp9',
        'video/webm;codecs=vp8',
        'video/webm'
      ];
      for (const m of candidateMimes) {
        if (MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(m)) {
          mime = m;
          break;
        }
      }

      if (mime) {
        try {
          const stream = canvas.captureStream(25);
          const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 2500000 });
          const chunks = [];
          recorder.ondataavailable = (e) => {
            if (e.data && e.data.size > 0) chunks.push(e.data);
          };

          const recorded = await new Promise((resolve) => {
            let finished = false;
            const finish = () => {
              if (finished) return;
              finished = true;
              if (chunks.length > 0) {
                resolve({ blob: new Blob(chunks, { type: mime }), isVideo: true });
              } else {
                resolve(null);
              }
            };

            recorder.onstop = finish;
            recorder.onerror = () => finish();

            recorder.start();

            let frame = 0;
            const totalFrames = 30; // 1.2s de animação suave
            const interval = setInterval(() => {
              frame++;
              renderStandbyCanvas(frame / totalFrames);
              if (frame >= totalFrames) {
                clearInterval(interval);
                try { recorder.stop(); } catch (e) { finish(); }
              }
            }, 40);

            setTimeout(() => {
              clearInterval(interval);
              try { if (recorder.state === 'recording') recorder.stop(); } catch (e) {}
              finish();
            }, 2500);
          });

          if (recorded && recorded.blob && recorded.blob.size > 1000) {
            return recorded;
          }
        } catch (recErr) {
          console.warn('MediaRecorder falhou:', recErr);
        }
      }
    }

    // Fallback limpo: PNG de alta fidelidade
    const imageBlob = await new Promise((resolve) => {
      try {
        canvas.toBlob(resolve, 'image/png');
      } catch (e) {
        resolve(null);
      }
    });

    if (imageBlob) {
      return { blob: imageBlob, isVideo: false };
    }
    return null;
  }

  /* ---------------- Geração do ZIP ---------------- */
  async function downloadAnimeZip() {
    if (!window.JSZip) return alert('JSZip não carregado.');
    const p = STATE.activeProduct;
    if (!p) return;

    const btn = document.getElementById('modalBuy');
    const note = document.getElementById('modalNote');
    if (btn) btn.disabled = true;
    if (note) note.textContent = t('anime_prep_dl');

    try {
      const zip = new window.JSZip();
      const dev = STATE.device;
      const pos = STATE.bannerPosition;

      // 1. Tela de espera (standby) personalizada do anime
      let standbyFile = '';
      let standbyType = '';
      let standbyBlob = null;

      if (STATE.standbyEnabled) {
        if (note) note.textContent = t('anime_gen_standby');
        const targetStandbyUrl = STATE.activeStandbyUrl || STATE.activeBackdropUrl;

        const pNameLower = (p.name || '').toLowerCase();
        const pIdLower = String(p.id || '').toLowerCase();

        // Temas de demonstração pré-gravados apenas se for realmente Akame ou Artery E o usuário não escolheu outro backdrop
        if (!STATE.activeStandbyUrl && (pIdLower === 'akame' || pNameLower.includes('akame'))) {
          try {
            const sRes = await fetch(dev === 'tablet' ? 'assets/standby_tablet.mp4' : 'assets/standby_akame.mp4');
            if (sRes.ok) standbyBlob = await sRes.blob();
          } catch (e) {}
        } else if (!STATE.activeStandbyUrl && (pIdLower === 'artery' || pNameLower.includes('artery'))) {
          try {
            const sRes = await fetch('assets/standby_artery.mp4');
            if (sRes.ok) standbyBlob = await sRes.blob();
          } catch (e) {}
        }

        // Para qualquer outro anime ou quando o usuário escolheu uma imagem específica de espera
        if (!standbyBlob) {
          const generated = await generateAnimeStandbyVideo(targetStandbyUrl, p.name);
          if (generated && generated.blob) {
            standbyBlob = generated.blob;
            if (generated.isVideo) {
              standbyFile = 'standby.mp4';
              standbyType = 'video';
            } else {
              standbyFile = 'standby.png';
              standbyType = 'image';
            }
          }
        }

        if (standbyBlob) {
          zip.file(standbyFile, standbyBlob);
        }
      }

      // 2. Banner oficial (widget_1_banner.png) - apenas se não for "Sem banner"
      const hasBanner = (pos !== 'none');
      const bannerFilename = 'widget_1_banner.png';
      const previewFilename = 'preview.png';

      if (hasBanner) {
        if (note) note.textContent = t('anime_gen_banner');
        const bannerBlob = await renderBannerCanvas();
        if (bannerBlob) {
          zip.file(bannerFilename, bannerBlob);
        }
      } else {
        if (note) note.textContent = t('anime_gen_preview');
        const previewBlob = await renderPreviewImage(STATE.activeBackdropUrl, p.name);
        if (previewBlob) {
          zip.file(previewFilename, previewBlob);
        }
      }

      // 3. Logo oficial (widget_3_logo.png) - apenas se não for "Sem logo"
      const logoFilename = 'widget_3_logo.png';
      let hasLogo = false;
      if (STATE.activeLogoUrl) {
        if (note) note.textContent = t('anime_gen_logo');
        const logoBlob = await generateLogoBlob(p);
        if (logoBlob) {
          zip.file(logoFilename, logoBlob);
          hasLogo = true;
        }
      }

      // 3b. Extra wallpapers for scene backgrounds (up to 8 images inside backgrounds/)
      const extraBackgroundFiles = [];
      const bgPoolRaw = (Array.isArray(STATE.allBackdrops) && STATE.allBackdrops.length)
        ? STATE.allBackdrops
        : (STATE.activeBackdropUrl ? [STATE.activeBackdropUrl] : []);
      const bgPool = Array.from(new Set(bgPoolRaw.filter(Boolean))).slice(0, 8);
      for (let bi = 0; bi < bgPool.length; bi++) {
        const bgUrl = bgPool[bi];
        try {
          const fetchUrl = (typeof proxyThumb === 'function') ? proxyThumb(bgUrl, 'original') : bgUrl;
          const resp = await fetch(fetchUrl);
          if (!resp.ok) continue;
          const bBlob = await resp.blob();
          if (!bBlob || !bBlob.size) continue;
          const cleanUrl = String(bgUrl).split('?')[0].toLowerCase();
          const ext = cleanUrl.endsWith('.png') ? 'png' : (cleanUrl.endsWith('.webp') ? 'webp' : 'jpg');
          const relPath = `backgrounds/bg_${bi + 1}.${ext}`;
          zip.file(relPath, bBlob);
          extraBackgroundFiles.push(relPath);
        } catch (e) {}
      }

      // 3c. Cor dominante para o Chat Flutuante (JSON sem baixar imagem)
      let chatTickerCfg = null;
      const cropMode = STATE.chatCropMode || 'dominant';
      if (cropMode !== 'none' && STATE.activeBackdropUrl) {
        try {
          const img = await loadImageCors(proxyThumb(STATE.activeBackdropUrl, 'w300'));
          if (img) {
            const c = document.createElement('canvas');
            c.width = 16; c.height = 16;
            const ctx = c.getContext('2d');
            ctx.drawImage(img, 0, 0, 16, 16);
            const pxData = ctx.getImageData(0, 0, 16, 16).data;
            let rSum = 0, gSum = 0, bSum = 0, wSum = 0;
            for (let i = 0; i < pxData.length; i += 4) {
              const r = pxData[i], g = pxData[i + 1], b = pxData[i + 2];
              const maxC = Math.max(r, g, b), minC = Math.min(r, g, b);
              if (maxC < 30) continue;
              const sat = maxC > 0 ? (maxC - minC) / maxC : 0;
              const w = 1 + sat * 4;
              rSum += r * w; gSum += g * w; bSum += b * w; wSum += w;
            }
            const dr = wSum > 0 ? Math.round(rSum / wSum) : 33;
            const dg = wSum > 0 ? Math.round(gSum / wSum) : 27;
            const db = wSum > 0 ? Math.round(bSum / wSum) : 61;
            const toHex = (r, g, b) => '#' + [r, g, b].map(v => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0')).join('').toUpperCase();
            const bg1 = toHex(Math.round(dr * 0.35), Math.round(dg * 0.35), Math.round(db * 0.35));
            const bg2 = toHex(Math.round(dr * 0.18), Math.round(dg * 0.18), Math.round(db * 0.18));
            const accent = toHex(Math.min(255, Math.round(dr * 1.25 + 32)), Math.min(255, Math.round(dg * 1.25 + 32)), Math.min(255, Math.round(db * 1.25 + 32)));
            const tickerJson = {
              name: `${p.name} Chat`,
              style: 'advanced',
              message: {
                background: bg1,
                opacity: 0.9,
                radius: 14,
                gradient: { enabled: true, colors: [bg1, bg2] },
                border: { enabled: true, color: accent, width: 1.5 }
              },
              username: { color: accent, bold: true },
              text: { color: '#FFFFFF' }
            };
            chatTickerCfg = { enabled: true, format: 'json', content: JSON.stringify(tickerJson), name: `${p.name} Chat` };
          }
        } catch (_) {}
      }

      // 4. Viewport e Widgets
      let viewport = {};
      const widgets = [];

      if (!hasBanner) {
        // Sem banner: tela cheia (100% de escala e sem deslocamento)
        viewport = { locked: true, offset_x: 0.0, offset_y: 0.0, scale_x: 1.0, scale_y: 1.0 };
        widgets.push({
          name: 'Fila de Músicas', type: 'musicqueue', file: '',
          width: dev === 'celular' ? 640 : 560, height: dev === 'celular' ? 180 : 276,
          normalized_x: dev === 'celular' ? 0.16666669 : 0.8541666, normalized_y: dev === 'celular' ? 0.9166666 : 0.12777779,
          scale: 1.0, opacity: 1.0, position_index: 6
        });
        if (hasLogo) {
          widgets.push({
            name: 'Logo', type: 'image', file: logoFilename,
            width: dev === 'celular' ? 625 : 574, height: 640,
            normalized_x: dev === 'celular' ? 0.10292492 : 0.90412366, normalized_y: dev === 'celular' ? 0.70789355 : 0.8099548,
            scale: dev === 'celular' ? 0.5637166 : 0.6414024, opacity: 1.0, position_index: 6
          });
        }
      } else if (dev === 'celular') {
        if (pos === 'bottom') {
          viewport = { locked: true, offset_x: 0.0, offset_y: -0.1, scale_x: 1.0, scale_y: 0.8 };
          widgets.push({
            name: 'Banner Base Celular', type: 'image', file: bannerFilename,
            width: 1920, height: 216, normalized_x: 0.5, normalized_y: 0.9, scale: 1.0, opacity: 1.0, position_index: 6
          });
          widgets.push({
            name: 'Fila de Músicas', type: 'musicqueue', file: '', width: 640, height: 180,
            normalized_x: 0.16666669, normalized_y: 0.9166666, scale: 1.0, opacity: 1.0, position_index: 6
          });
          if (hasLogo) {
            widgets.push({
              name: 'Logo', type: 'image', file: logoFilename, width: 625, height: 640,
              normalized_x: 0.10292492, normalized_y: 0.70789355, scale: 0.5637166, opacity: 1.0, position_index: 6
            });
          }
        } else {
          viewport = { locked: true, offset_x: 0.0, offset_y: 0.1, scale_x: 1.0, scale_y: 0.8 };
          widgets.push({
            name: 'Banner Topo Celular', type: 'image', file: bannerFilename,
            width: 1920, height: 216, normalized_x: 0.5, normalized_y: 0.1, scale: 1.0, opacity: 1.0, position_index: 6
          });
          widgets.push({
            name: 'Fila de Músicas', type: 'musicqueue', file: '', width: 640, height: 180,
            normalized_x: 0.16666669, normalized_y: 0.12777779, scale: 1.0, opacity: 1.0, position_index: 6
          });
          if (hasLogo) {
            widgets.push({
              name: 'Logo', type: 'image', file: logoFilename, width: 625, height: 640,
              normalized_x: 0.10292492, normalized_y: 0.29210645, scale: 0.5637166, opacity: 1.0, position_index: 6
            });
          }
        }
      } else {
        if (pos === 'left') {
          viewport = { locked: true, offset_x: 0.1, offset_y: 0.0, scale_x: 0.8, scale_y: 1.0 };
          widgets.push({
            name: 'Banner Tablet Esquerda', type: 'image', file: bannerFilename,
            width: 384, height: 1080, normalized_x: 0.1, normalized_y: 0.5, scale: 1.0, opacity: 1.0, position_index: 6
          });
          widgets.push({
            name: 'Fila de Músicas', type: 'musicqueue', file: '', width: 560, height: 276,
            normalized_x: 0.8541666, normalized_y: 0.12777779, scale: 1.0, opacity: 1.0, position_index: 6
          });
          if (hasLogo) {
            widgets.push({
              name: 'Logo', type: 'image', file: logoFilename, width: 574, height: 640,
              normalized_x: 0.90412366, normalized_y: 0.8099548, scale: 0.6414024, opacity: 1.0, position_index: 6
            });
          }
        } else {
          viewport = { locked: true, offset_x: -0.1, offset_y: 0.0, scale_x: 0.8, scale_y: 1.0 };
          widgets.push({
            name: 'Banner Tablet Direita', type: 'image', file: bannerFilename,
            width: 384, height: 1080, normalized_x: 0.9, normalized_y: 0.5, scale: 1.0, opacity: 1.0, position_index: 6
          });
          widgets.push({
            name: 'Fila de Músicas', type: 'musicqueue', file: '', width: 560, height: 276,
            normalized_x: 0.1458334, normalized_y: 0.12777779, scale: 1.0, opacity: 1.0, position_index: 6
          });
          if (hasLogo) {
            widgets.push({
              name: 'Logo', type: 'image', file: logoFilename, width: 574, height: 640,
              normalized_x: 0.09587634, normalized_y: 0.8099548, scale: 0.6414024, opacity: 1.0, position_index: 6
            });
          }
        }
      }

      // 5. theme.json
      const themeJson = {
        id: uuidv4(),
        name: `${p.name} (${dev === 'celular' ? 'Celular' : 'Tablet'}${!hasBanner ? ' · Sem banner' : ''})`,
        description: `Overlay completo criado no Alive. ${p.name}.`,
        author: 'Alive Studio',
        version: '1.0',
        preview_image: hasBanner ? bannerFilename : previewFilename,
        target_profile: 'custom',
        standby: {
          enabled: STATE.standbyEnabled,
          file: STATE.standbyEnabled ? (standbyFile || 'standby.mp4') : '',
          title: '',
          subtitle: '',
          type: STATE.standbyEnabled ? (standbyType || 'video') : ''
        },
        background: { enabled: false, file: '', fit_mode: 'crop', opacity: 1.0 },
        frame: {
          border_color: '#ffffff', border_width: 3.0, corner_radius: 0.0,
          enabled: false, file: '', fit_mode: 'stretch', glow: false, opacity: 1.0
        },
        viewport: viewport,
        widgets: widgets,
        ...(extraBackgroundFiles.length ? { backgrounds: extraBackgroundFiles } : {}),
        ...(chatTickerCfg ? { chat_ticker: chatTickerCfg } : {})
      };

      zip.file('theme.json', JSON.stringify(themeJson, null, 2));

      // 6. Compressão e Download
      if (note) note.textContent = t('anime_zipping');
      const zipBlob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });

      const cleanSlug = p.name.toLowerCase().replace(/[^a-z0-9]/g, '_').slice(0, 18);
      const filename = `theme_${cleanSlug}_${dev}_${pos}_${Date.now()}.zip`;

      const a = document.createElement('a');
      a.href = URL.createObjectURL(zipBlob);
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);

      if (note) note.textContent = t('anime_dl_done');
    } catch (err) {
      console.error(err);
      alert(t('anime_gen_err', { err: err.message }));
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  /* ---------------- Seletores e Controles do Modal de Personalização ---------------- */
  function setGroupCount(groupEl, count) {
    if (!groupEl) return;
    const lbl = groupEl.querySelector('.seg-label');
    if (!lbl) return;
    let badge = lbl.querySelector('.seg-count');
    if (!badge) {
      badge = document.createElement('span');
      badge.className = 'seg-count';
      lbl.appendChild(badge);
    }
    badge.textContent = count > 0 ? t('modal_options_count', { n: count }) : '';
  }

  function renderBackdropSelector(backdrops, isLoading) {
    const backdropGroup = document.getElementById('segBackdropGroup');
    const backdropsRow = document.getElementById('modalBackdropsRow');
    if (!backdropGroup || !backdropsRow) return;

    if (STATE.bannerPosition === 'none') {
      backdropGroup.style.display = 'none';
      return;
    }
    backdropGroup.style.display = 'flex';

    const list = (backdrops && backdrops.length) ? backdrops : (STATE.activeBackdropUrl ? [STATE.activeBackdropUrl] : []);
    if (!list.length) {
      backdropGroup.style.display = 'none';
      return;
    }

    const shown = list.slice(0, 10);
    setGroupCount(backdropGroup, shown.length);
    backdropsRow.innerHTML = shown.map((url, i) => `
      <div class="backdrop-pick ${STATE.activeBackdropUrl === url ? 'active' : ''}" style="background-image:url('${proxyThumb(url, 'w300')}')" data-url="${url}" title="Banner ${i + 1}"></div>
    `).join('') + (isLoading ? `<span class="seg-loading-pill">${t('modal_loading_opts')}</span>` : '');

    backdropsRow.querySelectorAll('.backdrop-pick').forEach(item => {
      item.addEventListener('click', () => {
        backdropsRow.querySelectorAll('.backdrop-pick').forEach(x => x.classList.remove('active'));
        item.classList.add('active');
        STATE.activeBackdropUrl = item.dataset.url;
        updateModalArtPreview();
      });
    });
  }

  function renderStandbySelector(backdrops, isLoading) {
    const standbyGroup = document.getElementById('segStandbyGroup');
    const standbyRow = document.getElementById('modalStandbyRow');
    if (!standbyGroup || !standbyRow) return;

    standbyGroup.style.display = 'flex';

    const sameBtn = `<button type="button" class="standby-pick-btn ${!STATE.activeStandbyUrl && STATE.standbyEnabled ? 'active' : ''}" data-mode="same">${t('label_banner')}</button>`;
    const noneBtn = `<button type="button" class="standby-pick-btn ${!STATE.standbyEnabled ? 'active' : ''}" data-mode="none">${t('anime_btn_no_standby')}</button>`;
    const list = (backdrops && backdrops.length) ? backdrops : (STATE.activeBackdropUrl ? [STATE.activeBackdropUrl] : []);
    const shown = list.slice(0, 8);
    setGroupCount(standbyGroup, shown.length);

    const listHtml = shown.map((url, i) => `
      <div class="backdrop-pick ${STATE.activeStandbyUrl === url ? 'active' : ''}" style="background-image:url('${proxyThumb(url, 'w300')}')" data-url="${url}" data-mode="custom" title="Arte de espera ${i + 1}"></div>
    `).join('');

    standbyRow.innerHTML = sameBtn + listHtml + (isLoading ? `<span class="seg-loading-pill">${t('modal_loading_opts')}</span>` : '') + noneBtn;

    if (STATE.chatCropMode === undefined) STATE.chatCropMode = 'dominant';

    const existingChatGroup = document.getElementById('segChatCropGroup');
    if (!existingChatGroup && standbyGroup.parentNode) {
      const chatGroup = document.createElement('div');
      chatGroup.id = 'segChatCropGroup';
      chatGroup.className = standbyGroup.className;
      chatGroup.style.display = 'flex';
      chatGroup.innerHTML = `
        <div class="seg-group-head">
          <span class="seg-group-title">Chat Flutuante</span>
        </div>
        <div class="seg-row" id="modalChatCropRow"></div>
      `;
      standbyGroup.parentNode.insertBefore(chatGroup, standbyGroup.nextSibling);
    }
    const chatRow = document.getElementById('modalChatCropRow');
    if (chatRow) {
      const opts = [
        { id: 'dominant', label: 'Cor Dominante' },
        { id: 'none', label: 'Sem Chat' }
      ];
      chatRow.innerHTML = opts.map(o =>
        `<button type="button" class="standby-pick-btn ${STATE.chatCropMode === o.id ? 'active' : ''}" data-chat-crop="${o.id}">${o.label}</button>`
      ).join('');
      chatRow.querySelectorAll('[data-chat-crop]').forEach(btn => {
        btn.addEventListener('click', () => {
          chatRow.querySelectorAll('[data-chat-crop]').forEach(x => x.classList.remove('active'));
          btn.classList.add('active');
          STATE.chatCropMode = btn.dataset.chatCrop;
        });
      });
    }

    standbyRow.querySelectorAll('.standby-pick-btn, .backdrop-pick').forEach(item => {
      item.addEventListener('click', () => {
        standbyRow.querySelectorAll('.standby-pick-btn, .backdrop-pick').forEach(x => x.classList.remove('active'));
        item.classList.add('active');

        const mode = item.dataset.mode;
        if (mode === 'none') {
          STATE.standbyEnabled = false;
          STATE.activeStandbyUrl = null;
        } else if (mode === 'same') {
          STATE.standbyEnabled = true;
          STATE.activeStandbyUrl = null;
        } else {
          STATE.standbyEnabled = true;
          STATE.activeStandbyUrl = item.dataset.url;
        }

        updateModalArtPreview();
      });
    });
  }

  function renderLogoSelector(logos, isLoading) {
    const logoGroup = document.getElementById('segLogoGroup');
    const logosRow = document.getElementById('modalLogosRow');
    if (!logoGroup || !logosRow) return;

    logoGroup.style.display = 'flex';
    const shown = (logos || []).slice(0, 8);
    setGroupCount(logoGroup, shown.length);

    const noneBtn = `<button type="button" class="logo-pick logo-pick-none ${!STATE.activeLogoUrl ? 'active' : ''}" data-url="">${t('anime_btn_no_logo')}</button>`;
    const listHtml = shown.map((url, i) => `
      <img class="logo-pick ${STATE.activeLogoUrl === url ? 'active' : ''}" src="${proxyThumb(url, 'w300')}" loading="lazy" decoding="async" data-url="${url}" alt="Logo ${i + 1}">
    `).join('');
    const emptyHint = (!isLoading && !shown.length)
      ? `<span class="seg-loading-pill">${t('modal_no_logos')}</span>`
      : (isLoading ? `<span class="seg-loading-pill">${t('modal_loading_opts')}</span>` : '');

    logosRow.innerHTML = noneBtn + listHtml + emptyHint;

    logosRow.querySelectorAll('.logo-pick').forEach(item => {
      item.addEventListener('click', () => {
        logosRow.querySelectorAll('.logo-pick').forEach(x => x.classList.remove('active'));
        item.classList.add('active');
        STATE.activeLogoUrl = item.dataset.url || null;
        updateModalArtPreview();
      });
    });
  }

  /* ---------------- Atualização do Preview e do themeInfo ---------------- */
  function updateModalArtPreview() {
    const artContainer = document.getElementById('modalArt');
    const p = STATE.activeProduct;
    if (!artContainer || !p || !p.isAnime) return;

    // Sincroniza visibilidade do grupo Banner com a posição escolhida
    const backdropGroup = document.getElementById('segBackdropGroup');
    if (backdropGroup) {
      backdropGroup.style.display = STATE.bannerPosition === 'none' ? 'none' : 'flex';
    }

    // 1. Atualiza themeInfo e a seção oficial de Composição (blueprint 1920x1080)
    const dev = STATE.device;
    const pos = STATE.bannerPosition;
    const hasLogo = !!STATE.activeLogoUrl;

    p.themeInfo = createAnimeThemeInfo(p, dev, pos, hasLogo);

    // 2. Renderiza visualizador no topo com chaveador de Composição e Tela de espera
    const view = STATE.modalView || 'composition';
    const switcherHtml = `
      <div class="modal-art-switcher">
        <button type="button" class="art-switch-btn ${view === 'composition' ? 'active' : ''}" data-view="composition">${t('anime_btn_composition')}</button>
        <button type="button" class="art-switch-btn ${view === 'standby' ? 'active' : ''}" data-view="standby">${t('anime_btn_standby')}</button>
      </div>
    `;

    if (view === 'composition') {
      const compSvg = window.AliveArt ? window.AliveArt.layoutSvg(p.themeInfo.widgets, null, p.themeInfo.viewport) : '';
      artContainer.innerHTML = `
        <div class="anime-art-wrapper">
          ${switcherHtml}
          ${compSvg}
        </div>
      `;
    } else {
      let standbyBody = '';
      if (!STATE.standbyEnabled) {
        standbyBody = `
          <div class="anime-standby-stage" style="background:#07070a;width:100%;height:100%;">
            <div class="standby-center-box">
              <span class="anime-standby-title" style="color:var(--muted);font-size:24px;">${t('anime_standby_disabled')}</span>
            </div>
            <div class="standby-footer-tag">ALIVE STUDIO</div>
          </div>
        `;
      } else {
        const bgRaw = STATE.activeStandbyUrl || STATE.activeBackdropUrl || p.backdropUrl || p.posterUrl || p.image || '';
        const bgUrl = getProxiedImageUrl(bgRaw);
        standbyBody = `
          <div class="anime-standby-stage" style="background-image:linear-gradient(to bottom, rgba(0,0,0,0.45), rgba(0,0,0,0.85)), url('${bgUrl}');width:100%;height:100%;">
            <div class="standby-center-box">
              <div class="standby-pulse-dot"></div>
              <span class="anime-standby-title">${t('standby_wait')}</span>
            </div>
            <div class="standby-footer-tag">ALIVE STUDIO · ${t('anime_btn_standby').toUpperCase()}</div>
          </div>
        `;
      }

      artContainer.innerHTML = `
        <div class="anime-art-wrapper">
          ${switcherHtml}
          ${standbyBody}
        </div>
      `;
    }

    // Adiciona listener dos botões do chaveador
    artContainer.querySelectorAll('.art-switch-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        STATE.modalView = btn.dataset.view;
        updateModalArtPreview();
      });
    });

    const extraContainer = document.getElementById('modalExtra');
    if (extraContainer && window.ALIVE_UI && window.ALIVE_UI.themeExtraHtml) {
      // Falha num helper de UI jamais pode abortar o modal (senão os seletores ficam presos em "carregando")
      try {
        extraContainer.innerHTML = window.ALIVE_UI.themeExtraHtml(p);
      } catch (e) {
        if (window.console) console.warn('themeExtraHtml:', e);
        extraContainer.innerHTML = '';
      }
    }
  }

  async function setupModalForAnime(p) {
    STATE.activeProduct = p;
    STATE.activeBackdropUrl = p.backdropUrl || p.posterUrl || p.image || null;
    STATE.activeStandbyUrl = null;
    STATE.standbyEnabled = true;
    STATE.device = 'celular';
    STATE.bannerPosition = 'bottom';
    STATE.activeLogoUrl = null;
    STATE.modalView = 'composition';

    // Reseta estado dos botões de controle no DOM
    document.querySelectorAll('#modalCustomOptions [data-device]').forEach(b => {
      b.classList.toggle('active', b.dataset.device === 'celular');
    });

    const celGroup = document.getElementById('segPosCelular');
    const tabGroup = document.getElementById('segPosTablet');
    if (celGroup) celGroup.style.display = 'flex';
    if (tabGroup) tabGroup.style.display = 'none';

    document.querySelectorAll('#segPosCelular .seg-item').forEach(b => {
      b.classList.toggle('active', b.dataset.pos === 'bottom');
    });
    document.querySelectorAll('#segPosTablet .seg-item').forEach(b => {
      b.classList.toggle('active', b.dataset.pos === 'left');
    });

    const customOptions = document.getElementById('modalCustomOptions');
    if (customOptions) customOptions.style.display = 'flex';

    const note = document.getElementById('modalNote');
    if (note) note.style.display = 'none';

    const includes = document.getElementById('modalIncludes');
    if (includes) includes.innerHTML = '';

    const buyBtn = document.getElementById('modalBuy');
    if (buyBtn) {
      buyBtn.textContent = t('btn_download');
      buyBtn.className = 'btn btn-lg btn-primary';
      buyBtn.onclick = downloadAnimeZip;
    }

    // Renderiza seletores imediatamente com estado de carregamento
    const initialBackdrops = [STATE.activeBackdropUrl].filter(Boolean);
    renderBackdropSelector(initialBackdrops, true);
    renderStandbySelector(initialBackdrops, true);
    renderLogoSelector([], true);

    updateModalArtPreview();

    // Carrega acervo completo assincronamente e atualiza seletores
    let logos = [];
    let backdrops = [];
    if (p.isOmarchy && p.omarchyRepo) {
      try {
        const res = await fetch('/api/omarchy/images?repo=' + encodeURIComponent(p.omarchyRepo));
        if (res.ok) {
          const om = await res.json();
          backdrops = Array.isArray(om.backdrops) ? om.backdrops : [];
          if (om.palette) {
            p.omarchyPalette = om.palette;
            p.themeInfo = createAnimeThemeInfo(p, STATE.device, STATE.bannerPosition, STATE.includeLogo);
          }
        }
      } catch (e) {}
    } else {
      const imgs = await fetchLogosAndBackdrops(p.mediaType, p.animeId);
      logos = imgs.logos || [];
      backdrops = imgs.backdrops || [];
    }
    if (STATE.activeProduct !== p) return; // Modal foi fechado ou trocado

    if (backdrops && backdrops.length) {
      STATE.allBackdrops = backdrops.slice();
      STATE.activeBackdropUrl = backdrops[0];
      renderBackdropSelector(backdrops, false);
      renderStandbySelector(backdrops, false);
    } else {
      STATE.allBackdrops = Array.isArray(initialBackdrops) ? initialBackdrops.slice() : [];
      renderBackdropSelector(initialBackdrops, false);
      renderStandbySelector(initialBackdrops, false);
    }

    if (logos && logos.length) {
      STATE.activeLogoUrl = logos[0];
    }
    renderLogoSelector(logos || [], false);

    updateModalArtPreview();
  }

  function resetModalForStandard() {
    STATE.activeProduct = null;
    const customOptions = document.getElementById('modalCustomOptions');
    if (customOptions) customOptions.style.display = 'none';
    const bRow = document.getElementById('modalBackdropsRow');
    if (bRow) bRow.innerHTML = '';
    const sRow = document.getElementById('modalStandbyRow');
    if (sRow) sRow.innerHTML = '';
    const lRow = document.getElementById('modalLogosRow');
    if (lRow) lRow.innerHTML = '';

    const backdropGroup = document.getElementById('segBackdropGroup');
    if (backdropGroup) backdropGroup.style.display = 'none';

    const standbyGroup = document.getElementById('segStandbyGroup');
    if (standbyGroup) standbyGroup.style.display = 'none';

    const logoGroup = document.getElementById('segLogoGroup');
    if (logoGroup) logoGroup.style.display = 'none';

    const note = document.getElementById('modalNote');
    if (note) note.style.display = 'none';
  }

  /* ---------------- Inicialização e API Global ----------------
     Carregamento sob demanda: o grid pinta com os presets curados assim que
     eles chegam; o catálogo popular (discover) é buscado depois, em background,
     e entra na lista pelo evento `alive:anime-more`.                              */
  let CACHED_PRESETS = null;
  let searchMode = false;     // usuário está com busca ativa (não mexer na lista)
  let discoverLoading = false;
  let discoverDone = false;

  function appendUnique(target, item) {
    if (!item) return false;
    const norm = (item.name || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
    for (const existing of target) {
      if (existing.id === item.id) return false;
      const existingNorm = (existing.name || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
      if (existingNorm && existingNorm === norm) return false;
    }
    target.push(item);
    return true;
  }

  function notifyMoreItems() {
    try {
      document.dispatchEvent(new CustomEvent('alive:anime-more'));
    } catch (e) {
      const ev = document.createEvent('Event');
      ev.initEvent('alive:anime-more', false, false);
      document.dispatchEvent(ev);
    }
  }

  async function loadPresets(forceRefresh) {
    if (!forceRefresh && CACHED_PRESETS && CACHED_PRESETS.length) {
      searchMode = false;
      STATE.items = CACHED_PRESETS.slice();
      return STATE.items;
    }

    // 1) Só os presets curados primeiro → primeiro paint rápido do grid
    const presetResults = await Promise.all(
      PRESETS.slice(0, 10).map(function (name) { return searchAnimes(name); })
    );

    const list = [];
    for (const res of presetResults) {
      if (res && res[0]) appendUnique(list, res[0]);
    }

    if (list.length) CACHED_PRESETS = list.slice();
    searchMode = false;
    STATE.items = list;

    // 2) Catálogo popular sob demanda (depois da pintura inicial)
    scheduleDiscoverLoad();

    return list;
  }

  function scheduleDiscoverLoad() {
    if (discoverLoading || discoverDone) return;
    discoverLoading = true;
    const run = function () {
      loadMoreCatalog()
        .catch(function (e) { if (window.console) console.warn('[anime] catálogo popular:', e); })
        .then(function () { discoverLoading = false; });
    };
    if (window.requestIdleCallback) window.requestIdleCallback(run, { timeout: 2500 });
    else setTimeout(run, 350);
  }

  function omarchyItemToProduct(item) {
    if (!item || !item.repo) return null;
    const thumb = item.previewUrl || '';
    const p = {
      id: 'omarchy-' + item.repo.replace(/[^a-z0-9]/gi, '-').toLowerCase(),
      animeId: item.repo,
      name: item.name + ' (Omarchy)',
      author: item.author || 'Omarchy',
      tagline: 'Omarchy · Escolha wallpapers, corte e dispositivo',
      description: 'Tema Omarchy (' + item.repo + '). Escolha entre todos os wallpapers originais, defina o corte para Celular ou Tablet/iPad e baixe com cores do colors.toml.',
      category: 'tema',
      price: 0,
      badge: null,
      size: '2 MB',
      version: '1.0',
      image: thumb,
      backdropUrl: thumb,
      isAnime: true,
      isOmarchy: true,
      omarchyRepo: item.repo,
      omarchyPalette: null,
      includes: [
        'Todos os wallpapers originais para escolher e cortar',
        'Chat flutuante com as cores exatas de colors.toml',
        'Compatível com Celular e Tablet/iPad',
        'Standby e moldura incluídos'
      ]
    };
    p.themeInfo = createAnimeThemeInfo(p, 'celular', 'bottom');
    return p;
  }

  async function fetchOmarchyProducts(query, page) {
    try {
      const qs = new URLSearchParams({ limit: '24', page: String(page || 1), v: '3' });
      if (query) qs.set('q', query);
      const res = await fetch('/api/omarchy/themes?' + qs.toString(), { cache: 'no-store' });
      if (!res.ok) return { items: [], total: 0 };
      const data = await res.json();
      const list = Array.isArray(data.items) ? data.items : [];
      const total = Number(data.total) || list.length;
      return { items: list.map(omarchyItemToProduct).filter(Boolean), total };
    } catch (e) {
      return { items: [], total: 0 };
    }
  }

  let OMARCHY_ITEMS = [];
  let OMARCHY_SEARCH_ITEMS = [];
  let omarchySearchActive = false;
  let omarchyLoading = false;
  let omarchyLoadingMore = false;
  let omarchyDone = false;
  let omarchyPage = 1;
  let omarchyTotal = 0;
  let omarchySearchQuery = '';
  let omarchySearchPage = 1;
  let omarchySearchTotal = 0;

  async function loadOmarchy(forceRefresh) {
    if (!forceRefresh && omarchyDone && OMARCHY_ITEMS.length) return OMARCHY_ITEMS;
    if (omarchyLoading) return OMARCHY_ITEMS;
    omarchyLoading = true;
    try {
      const res = await fetchOmarchyProducts('', 1);
      if (res.items && res.items.length) {
        OMARCHY_ITEMS = res.items;
        omarchyPage = 1;
        omarchyTotal = res.total;
        omarchyDone = true;
      }
      return OMARCHY_ITEMS;
    } finally {
      omarchyLoading = false;
    }
  }

  async function searchOmarchy(q) {
    const clean = String(q || '').trim();
    if (!clean) {
      omarchySearchActive = false;
      OMARCHY_SEARCH_ITEMS = [];
      omarchySearchQuery = '';
      omarchySearchPage = 1;
      omarchySearchTotal = 0;
      return OMARCHY_ITEMS;
    }
    omarchySearchActive = true;
    omarchySearchQuery = clean;
    omarchySearchPage = 1;
    const res = await fetchOmarchyProducts(clean, 1);
    OMARCHY_SEARCH_ITEMS = res.items;
    omarchySearchTotal = res.total;
    return res.items;
  }

  async function loadMoreOmarchy() {
    if (omarchyLoading || omarchyLoadingMore) return [];
    const curList = omarchySearchActive ? OMARCHY_SEARCH_ITEMS : OMARCHY_ITEMS;
    const curTotal = omarchySearchActive ? omarchySearchTotal : omarchyTotal;
    if (curList.length >= curTotal) return [];
    omarchyLoadingMore = true;
    try {
      const nextPage = (omarchySearchActive ? omarchySearchPage : omarchyPage) + 1;
      const res = await fetchOmarchyProducts(omarchySearchActive ? omarchySearchQuery : '', nextPage);
      if (!res.items || !res.items.length) return [];
      const seen = new Set(curList.map(x => x.id));
      const added = res.items.filter(x => !seen.has(x.id));
      if (omarchySearchActive) {
        omarchySearchPage = nextPage;
        omarchySearchTotal = Math.max(omarchySearchTotal, res.total);
        OMARCHY_SEARCH_ITEMS = OMARCHY_SEARCH_ITEMS.concat(added);
      } else {
        omarchyPage = nextPage;
        omarchyTotal = Math.max(omarchyTotal, res.total);
        OMARCHY_ITEMS = OMARCHY_ITEMS.concat(added);
      }
      return added;
    } finally {
      omarchyLoadingMore = false;
    }
  }

  async function loadMoreCatalog() {
    const discoverItems = await fetchDiscoverList().catch(function () { return []; });
    discoverDone = true;
    if (!discoverItems.length) return;

    const merged = (CACHED_PRESETS || []).slice();
    for (const item of discoverItems) appendUnique(merged, toProduct(item));
    if (!merged.length) return;

    CACHED_PRESETS = merged;
    // Com busca ativa, a lista visível é resultado de busca: só o cache cresce
    if (!searchMode) STATE.items = CACHED_PRESETS.slice();
    notifyMoreItems();
  }

  function resetToPresets() {
    if (CACHED_PRESETS && CACHED_PRESETS.length) {
      searchMode = false;
      STATE.items = CACHED_PRESETS.slice();
      return true;
    }
    return false;
  }

  function initListeners() {
    document.querySelectorAll('#modalCustomOptions [data-device]').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('#modalCustomOptions [data-device]').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        STATE.device = btn.dataset.device;

        const celGroup = document.getElementById('segPosCelular');
        const tabGroup = document.getElementById('segPosTablet');
        if (STATE.device === 'celular') {
          if (celGroup) celGroup.style.display = 'flex';
          if (tabGroup) tabGroup.style.display = 'none';
          if (STATE.bannerPosition !== 'none') STATE.bannerPosition = 'bottom';
          document.querySelectorAll('#segPosCelular .seg-item').forEach(b => b.classList.toggle('active', b.dataset.pos === STATE.bannerPosition));
        } else {
          if (celGroup) celGroup.style.display = 'none';
          if (tabGroup) tabGroup.style.display = 'flex';
          if (STATE.bannerPosition !== 'none') STATE.bannerPosition = 'left';
          document.querySelectorAll('#segPosTablet .seg-item').forEach(b => b.classList.toggle('active', b.dataset.pos === STATE.bannerPosition));
        }
        updateModalArtPreview();
      });
    });

    document.querySelectorAll('#segPosCelular .seg-item').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('#segPosCelular .seg-item').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        STATE.bannerPosition = btn.dataset.pos;
        updateModalArtPreview();
      });
    });

    document.querySelectorAll('#segPosTablet .seg-item').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('#segPosTablet .seg-item').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        STATE.bannerPosition = btn.dataset.pos;
        updateModalArtPreview();
      });
    });
  }

  window.ALIVE_ANIME = {
    loadPresets: loadPresets,
    resetToPresets: resetToPresets,
    loadOmarchy: loadOmarchy,
    searchOmarchy: searchOmarchy,
    loadMoreOmarchy: loadMoreOmarchy,
    getOmarchyItems: function () { return omarchySearchActive ? OMARCHY_SEARCH_ITEMS : OMARCHY_ITEMS; },
    getOmarchyTotal: function () { return omarchySearchActive ? omarchySearchTotal : omarchyTotal; },
    search: searchAnimes,
    getItems: function () { return STATE.items; },
    setItems: function (list) { searchMode = true; STATE.items = list; },
    setupModalForAnime: setupModalForAnime,
    resetModalForStandard: resetModalForStandard,
    setModalView: function (v) {
      STATE.modalView = v;
      updateModalArtPreview();
    },
    getComposerUrl: function (p) {
      const target = p || STATE.activeProduct;
      if (!target) return 'composer.html';
      const qs = new URLSearchParams();
      if (I && I.lang) qs.set('lang', I.lang);
      qs.set('tmdbType', target.mediaType === 'movie' ? 'movie' : 'tv');
      qs.set('tmdbId', String(target.animeId || ''));
      qs.set('name', target.name || '');
      qs.set('device', STATE.device || 'celular');
      qs.set('pos', STATE.bannerPosition || 'bottom');
      const bd = STATE.activeBackdropUrl || '';
      const sb = STATE.activeStandbyUrl || '';
      if (bd) qs.set('backdrop', target.isOmarchy ? getProxiedImageUrl(bd) : bd);
      if (STATE.activeLogoUrl) qs.set('logo', STATE.activeLogoUrl);
      if (sb) qs.set('standby', target.isOmarchy ? getProxiedImageUrl(sb) : sb);
      return 'composer.html?' + qs.toString();
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initListeners);
  } else {
    initListeners();
  }
})();
