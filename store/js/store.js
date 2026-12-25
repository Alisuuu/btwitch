/* ==========================================================================
   ALIVE STORE — controller da página inicial (catálogo)
   Abas: Alive (integração de animes sob demanda) | Comunidade (storage) | Pagos
   ========================================================================== */
(function () {
  'use strict';

  var U = window.ALIVE_UI;
  var A = window.ALIVE_ACTIONS;
  var I = window.ALIVE_I18N;
  function t(k, vars) { return I ? I.t(k, vars) : k; }

  function ALL() { return window.ALIVE_CATALOG; }

  var state = { q: '', tab: 'alive' };
  var grid, searchEl, countEl, modal;
  var searchDebounce = null;

  function isLiveAvatarItem(p) {
    if (!p) return false;
    if (p.category === 'liveavatar') return true;
    var info = p.themeInfo || p.theme;
    if (!info) return false;
    if (info.hasLiveAvatar) return true;
    return Array.isArray(info.widgets) && info.widgets.some(function (w) { return w && w.type === 'liveavatar'; });
  }

  /* ---------------- Filtros ---------------- */
  function applyFilters() {
    var list = [];

    if (state.tab === 'alive') {
      list = (window.ALIVE_ANIME ? window.ALIVE_ANIME.getItems() : []).slice();
    } else if (state.tab === 'omarchy') {
      list = (window.ALIVE_ANIME && window.ALIVE_ANIME.getOmarchyItems ? window.ALIVE_ANIME.getOmarchyItems() : []).slice();
    } else if (state.tab === 'comunidade') {
      list = ALL().filter(function (p) { return (!p.price || p.price === 0) && !isLiveAvatarItem(p); });
    } else if (state.tab === 'liveavatar') {
      list = ALL().filter(isLiveAvatarItem);
    } else if (state.tab === 'pagos') {
      return [];
    }

    var q = state.q.trim().toLowerCase();
    if (q && state.tab !== 'alive' && state.tab !== 'omarchy') {
      list = list.filter(function (p) {
        var author = p.author || (p.themeInfo && p.themeInfo.author) || (p.theme && p.theme.author) || '';
        var hay = (p.name + ' ' + author + ' ' + (p.tagline || '') + ' ' + (p.description || '') + ' ' +
          (p.includes || []).join(' ')).toLowerCase();
        return hay.indexOf(q) !== -1;
      });
    }

    // Deduplicação: por id e por (nome + autor) para preservar criações de autores diferentes
    var seenKeys = {};
    list = list.filter(function (p) {
      var normName = String(p.name || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
      var normAuthor = String(p.author || (p.themeInfo && p.themeInfo.author) || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
      var idKey = p.id || '';
      var nameAuthorKey = normName + '::' + normAuthor;

      if ((idKey && seenKeys[idKey]) || (normName && seenKeys[nameAuthorKey])) return false;
      if (idKey) seenKeys[idKey] = true;
      if (normName) seenKeys[nameAuthorKey] = true;
      return true;
    });

    list.sort(function (a, b) {
      var d = (b.featured || 0) - (a.featured || 0);
      if (d) return d;
      return String(a.name).localeCompare(String(b.name), I ? I.locale() : 'pt-BR');
    });
    return list;
  }

  /* ---------------- Grid com carregamento sob demanda ----------------
     Só a primeira página de cards é pintada; as demais entram conforme o
     usuário rola, evitando montar dezenas de cards (e animações) de uma vez. */
  var GRID_PAGE_SIZE = 24;
  var gridPage = 1;
  var gridList = [];
  var loadPending = false;

  function cardChunkHtml(items) {
    return items.map(function (p) {
      try { return U.cardHtml(p); } catch (e) { return ''; }
    }).join('');
  }

  function loadMoreGrid() {
    var start = gridPage * GRID_PAGE_SIZE;
    if (start >= gridList.length) return false;
    gridPage++;
    var html = cardChunkHtml(gridList.slice(start, gridPage * GRID_PAGE_SIZE));
    if (!html) return false;

    var tpl = document.createElement('template');
    tpl.innerHTML = html;
    var hasVideo = !!tpl.content.querySelector('video');
    grid.appendChild(tpl.content);

    U.observeReveal(grid);
    if (hasVideo) U.manageVideos(grid);
    return true;
  }

  function gridNearBottom() {
    var doc = document.documentElement;
    var bottom = window.innerHeight + (window.pageYOffset || doc.scrollTop || 0);
    var height = Math.max(doc.scrollHeight, document.body ? document.body.scrollHeight : 0);
    return bottom >= height - 700;
  }

  var omarchyMoreFetching = false;

  function maybeLoadMoreGrid() {
    if (!gridList.length) return;
    var guard = 0;
    while (gridNearBottom() && loadMoreGrid() && guard++ < 12) {
      /* continua enchendo a viewport enquanto houver cards */
    }
    if (state.tab === 'omarchy' && gridNearBottom() && !omarchyMoreFetching &&
        window.ALIVE_ANIME && window.ALIVE_ANIME.loadMoreOmarchy) {
      var totalOm = window.ALIVE_ANIME.getOmarchyTotal ? window.ALIVE_ANIME.getOmarchyTotal() : 0;
      if (gridList.length < totalOm) {
        omarchyMoreFetching = true;
        window.ALIVE_ANIME.loadMoreOmarchy().then(function (added) {
          omarchyMoreFetching = false;
          if (state.tab !== 'omarchy' || !added || !added.length) return;
          gridList = gridList.concat(added);
          var html = cardChunkHtml(added);
          if (html) {
            var tpl = document.createElement('template');
            tpl.innerHTML = html;
            grid.appendChild(tpl.content);
            gridPage = Math.ceil(gridList.length / GRID_PAGE_SIZE);
            U.observeReveal(grid);
          }
          scheduleLoadMoreGrid();
        }).catch(function () {
          omarchyMoreFetching = false;
        });
      }
    }
  }

  function scheduleLoadMoreGrid() {
    if (loadPending) return;
    loadPending = true;
    var run = function () { loadPending = false; maybeLoadMoreGrid(); };
    if (window.requestAnimationFrame) window.requestAnimationFrame(run);
    else setTimeout(run, 16);
  }

  function render() {
    try {
      if (state.tab === 'pagos') {
        grid.innerHTML =
          '<div class="coming-soon-card">' +
            '<span class="coming-soon-pill">' + U.esc(t('coming_soon_pill')) + '</span>' +
            '<h3 class="coming-soon-title">' + U.esc(t('coming_soon_title')) + '</h3>' +
            '<p class="coming-soon-desc">' + U.esc(t('coming_soon_desc')) + '</p>' +
          '</div>';
        countEl.textContent = t('coming_soon_pill');
        return;
      }

      var list = applyFilters();
      var emptyMsg = state.q
        ? t('empty_search')
        : (state.tab === 'liveavatar'
            ? t('empty_live_avatar')
            : (state.tab === 'comunidade'
                ? t('empty_community')
                : t('empty_anime')));

      gridList = list;
      gridPage = 1;

      grid.innerHTML = list.length
        ? cardChunkHtml(list.slice(0, GRID_PAGE_SIZE))
        : '<div class="empty"><b>' + U.esc(t('empty_title')) + '</b>' + U.esc(emptyMsg) + '</div>';

      var displayTotal = list.length;
      if (state.tab === 'omarchy' && window.ALIVE_ANIME && window.ALIVE_ANIME.getOmarchyTotal) {
        var omTotal = window.ALIVE_ANIME.getOmarchyTotal();
        if (omTotal > displayTotal) displayTotal = omTotal;
      }
      countEl.textContent = displayTotal === 1 ? t('count_one') : t('count_many', { n: displayTotal });

      U.observeReveal(grid);
      U.manageVideos(grid);
      scheduleLoadMoreGrid();
    } catch (err) {
      if (window.console) console.error('Erro na renderização:', err);
    }
  }

  /* ---------------- Modal de produto ---------------- */
  var lastFocused = null;

  function openProduct(id) {
    var p = null;
    if (state.tab === 'alive' && window.ALIVE_ANIME) {
      p = window.ALIVE_ANIME.getItems().find(function (x) { return x.id === id; });
    } else if (state.tab === 'omarchy' && window.ALIVE_ANIME && window.ALIVE_ANIME.getOmarchyItems) {
      p = window.ALIVE_ANIME.getOmarchyItems().find(function (x) { return x.id === id; });
    }
    if (!p) p = window.ALIVE_HELPERS.byId(id);
    if (!p) return;

    lastFocused = document.activeElement;

    var authorName = p.author || (p.themeInfo && p.themeInfo.author) || (p.theme && p.theme.author) || 'Alive Studio';
    var authorEl = document.getElementById('modalAuthor');
    if (authorEl) {
      authorEl.innerHTML = U.esc(t('card_by')) + '<b>' + U.esc(authorName) + '</b>';
    }
    var badgeEl = document.getElementById('modalBadge');
    if (badgeEl) badgeEl.innerHTML = U.badgeHtml(p);

    if (p.isAnime && window.ALIVE_ANIME) {
      document.getElementById('modalCat').textContent = p.isOmarchy ? 'Omarchy Themes' : 'Alive Studio';
      document.getElementById('modalName').textContent = p.name;
      document.getElementById('modalTag').textContent = t('modal_subtitle_anime');
      document.getElementById('modalExtra').innerHTML = '';
      document.getElementById('modalPriceBox').innerHTML =
        '<span class="tag tag-cyan">' + U.esc(t('modal_tag_ondemand')) + '</span>' +
        '<span class="info-chip"><strong>' + U.esc(t('modal_free_pill')) + '</strong></span>' +
        '<span class="info-chip">' + U.esc(t('card_ready')) + '</span>';
      document.getElementById('modalIncludes').innerHTML = '';

      var note = document.getElementById('modalNote');
      if (note) note.style.display = 'none';
      var repBtn = document.getElementById('modalReport');
      if (repBtn) repBtn.style.display = 'none';
      var editBtn = document.getElementById('modalEditComposer');
      if (editBtn) {
        editBtn.style.display = '';
        editBtn.onclick = function () {
          window.location.href = window.ALIVE_ANIME.getComposerUrl(p);
        };
      }

      window.ALIVE_ANIME.setupModalForAnime(p);
    } else if (isLiveAvatarItem(p)) {
      if (window.ALIVE_ANIME) window.ALIVE_ANIME.resetModalForStandard();

      var artElAvatar = document.getElementById('modalArt');
      var info = p.themeInfo || p.theme || {};
      var base = info.assetBase || p.assetBase || '';
      var avWidget = (info.widgets || []).find(function (w) { return w && w.type === 'liveavatar'; }) || {};

      var avStates = [];
      if (avWidget.avatar_idle_file || avWidget.file) {
        avStates.push({ key: 'idle', label: t('avatar_state_idle'), file: avWidget.avatar_idle_file || avWidget.file });
      }
      if (avWidget.avatar_talking_file) {
        avStates.push({ key: 'talking', label: t('avatar_state_talking'), file: avWidget.avatar_talking_file });
      }
      if (avWidget.avatar_blink_file) {
        avStates.push({ key: 'blink', label: t('avatar_state_blink'), file: avWidget.avatar_blink_file });
      }
      if (avWidget.avatar_expr1_file) {
        avStates.push({ key: 'expr1', label: avWidget.avatar_expr1_name || 'Expr 1', file: avWidget.avatar_expr1_file });
      }
      if (avWidget.avatar_expr2_file) {
        avStates.push({ key: 'expr2', label: avWidget.avatar_expr2_name || 'Expr 2', file: avWidget.avatar_expr2_file });
      }
      if (avWidget.avatar_expr3_file) {
        avStates.push({ key: 'expr3', label: avWidget.avatar_expr3_name || 'Expr 3', file: avWidget.avatar_expr3_file });
      }

      var activeStateIdx = 0;
      function renderAvatarStage() {
        var cur = avStates[activeStateIdx] || avStates[0];
        var imgUrl = (cur && base && cur.file) ? (base + encodeURIComponent(cur.file)) : (p.image || '');
        var switcherHtml = avStates.length > 1
          ? '<div class="modal-art-switcher">' +
              avStates.map(function (st, idx) {
                return '<button type="button" class="art-switch-btn' + (idx === activeStateIdx ? ' active' : '') + '" data-av-idx="' + idx + '">' + U.esc(st.label) + '</button>';
              }).join('') +
            '</div>'
          : '';
        var stageHtml =
          '<div style="width:100%;height:260px;display:flex;align-items:center;justify-content:center;border-radius:8px;overflow:hidden;background:repeating-conic-gradient(#1f2430 0% 25%, #141822 0% 50%) 0 0 / 18px 18px;">' +
            '<img src="' + U.esc(imgUrl) + '" alt="' + U.esc(p.name) + '" style="max-width:86%;max-height:86%;object-fit:contain;filter:drop-shadow(0 6px 18px rgba(0,0,0,0.45));">' +
          '</div>';
        artElAvatar.innerHTML = '<div class="anime-art-wrapper">' + switcherHtml + stageHtml + '</div>';
        artElAvatar.querySelectorAll('[data-av-idx]').forEach(function (b) {
          b.addEventListener('click', function (e) {
            e.stopPropagation();
            activeStateIdx = Number(b.getAttribute('data-av-idx')) || 0;
            renderAvatarStage();
          });
        });
      }
      renderAvatarStage();

      document.getElementById('modalCat').textContent = t('tab_live_avatar');
      document.getElementById('modalName').textContent = p.name;
      document.getElementById('modalTag').textContent = p.tagline || t('avatar_modal_subtitle');
      document.getElementById('modalExtra').innerHTML = avStates.length
        ? '<div class="theme-extra-box" style="margin-top:8px;padding:10px 12px;border-radius:8px;background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.08);font-size:12px;color:#cbd5e1;">' +
            avStates.map(function (s) { return '<span class="info-chip" style="margin:2px 4px 2px 0;">' + U.esc(s.label) + '</span>'; }).join('') +
          '</div>'
        : '';
      document.getElementById('modalPriceBox').innerHTML =
        '<span class="tag tag-cyan">' + U.esc(t('tab_live_avatar')) + '</span>' +
        '<span class="info-chip"><strong>' + U.esc(t('modal_free_pill')) + '</strong></span>' +
        (p.version ? '<span class="info-chip">v' + U.esc(p.version) + '</span>' : '') +
        (p.size ? '<span class="info-chip">' + U.esc(p.size) + '</span>' : '') +
        (avStates.length ? '<span class="info-chip">' + U.esc(t('avatar_states_count', { n: avStates.length })) + '</span>' : '');
      document.getElementById('modalIncludes').innerHTML = '';

      var avNote = document.getElementById('modalNote');
      if (avNote) avNote.style.display = 'none';
      var avEditBtn = document.getElementById('modalEditComposer');
      if (avEditBtn) {
        avEditBtn.style.display = 'none';
        avEditBtn.onclick = null;
      }
      var avBuyBtn = document.getElementById('modalBuy');
      avBuyBtn.textContent = t('btn_download');
      avBuyBtn.className = 'btn btn-lg btn-primary';
      avBuyBtn.onclick = function () { A.download(p); };
      var avRepBtn = document.getElementById('modalReport');
      if (avRepBtn) {
        avRepBtn.style.display = '';
        avRepBtn.onclick = function () { A.openReport(p); };
      }
    } else {
      if (window.ALIVE_ANIME) window.ALIVE_ANIME.resetModalForStandard();

      var artEl = document.getElementById('modalArt');
      var hasComp = !!(p.themeInfo && p.themeInfo.widgets && p.themeInfo.widgets.length && window.AliveArt);
      var stdView = 'composition';

      function renderStandardArt() {
        if (!hasComp) {
          artEl.innerHTML = U.previewHtml(p, { controls: true });
          return;
        }
        var switcher =
          '<div class="modal-art-switcher">' +
            '<button type="button" class="art-switch-btn' + (stdView === 'composition' ? ' active' : '') + '" data-view="composition">' + U.esc(t('anime_btn_composition')) + '</button>' +
            '<button type="button" class="art-switch-btn' + (stdView === 'standby' ? ' active' : '') + '" data-view="standby">' + U.esc(t('anime_btn_standby')) + '</button>' +
          '</div>';
        var body = stdView === 'composition'
          ? window.AliveArt.layoutSvg(p.themeInfo.widgets, p.themeInfo.assetBase, p.themeInfo.viewport)
          : U.previewHtml(p, { controls: true });
        artEl.innerHTML = '<div class="anime-art-wrapper">' + switcher + body + '</div>';
        artEl.querySelectorAll('.art-switch-btn').forEach(function (b) {
          b.addEventListener('click', function (e) {
            e.stopPropagation();
            stdView = b.getAttribute('data-view');
            renderStandardArt();
          });
        });
      }

      renderStandardArt();
      var isAvatarPkg = isLiveAvatarItem(p);
      var catLabel = isAvatarPkg ? t('tab_live_avatar') : t('tab_community');
      document.getElementById('modalCat').textContent = catLabel;
      document.getElementById('modalName').textContent = p.name;
      document.getElementById('modalTag').textContent = p.tagline || t('modal_tag_community_default');
      var extraHtml = '';
      if (p.themeInfo) {
        try { extraHtml = U.themeExtraHtml(p); } catch (e) { if (window.console) console.warn('themeExtraHtml:', e); }
      }
      document.getElementById('modalExtra').innerHTML = extraHtml;
      var wCount = (p.themeInfo && p.themeInfo.widgetCount) || (p.themeInfo && p.themeInfo.widgets && p.themeInfo.widgets.length) || 0;
      document.getElementById('modalPriceBox').innerHTML =
        '<span class="tag tag-cyan">' + U.esc(catLabel) + '</span>' +
        '<span class="info-chip"><strong>' + U.esc(t('modal_free_pill')) + '</strong></span>' +
        (p.version ? '<span class="info-chip">v' + U.esc(p.version) + '</span>' : '') +
        (p.size ? '<span class="info-chip">' + U.esc(p.size) + '</span>' : '') +
        (wCount ? '<span class="info-chip">' + wCount + ' widgets</span>' : '');
      document.getElementById('modalIncludes').innerHTML = '';

      var note = document.getElementById('modalNote');
      if (note) note.style.display = 'none';

      var buyBtn = document.getElementById('modalBuy');
      buyBtn.textContent = t('btn_download');
      buyBtn.className = 'btn btn-lg btn-primary';
      var editBtn2 = document.getElementById('modalEditComposer');
      if (editBtn2) {
        editBtn2.style.display = 'none';
        editBtn2.onclick = null;
      }
      buyBtn.onclick = function () {
        U.isFree(p) ? A.download(p) : A.buy(p, { button: buyBtn });
      };
      var repBtn = document.getElementById('modalReport');
      if (repBtn) {
        repBtn.style.display = '';
        repBtn.onclick = function () { A.openReport(p); };
      }
    }

    modal.classList.add('open');
    modal.dataset.id = p.id;
    document.body.style.overflow = 'hidden';
    document.getElementById('modalClose').focus();
  }

  function closeProduct() {
    modal.classList.remove('open');
    document.body.style.overflow = '';
    if (window.ALIVE_ANIME && window.ALIVE_ANIME.resetModalForStandard) {
      window.ALIVE_ANIME.resetModalForStandard();
    }
    var artEl = document.getElementById('modalArt');
    if (artEl) artEl.innerHTML = '';
    if (lastFocused && lastFocused.focus) {
      try { lastFocused.focus({ preventScroll: true }); } catch (e) { lastFocused.focus(); }
    }
  }

  /* ---------------- Init ---------------- */
  function init() {
    grid = document.getElementById('grid');
    searchEl = document.getElementById('search');
    countEl = document.getElementById('resultCount');
    modal = document.getElementById('productModal');
    var clearBtn = document.getElementById('searchClearBtn');
    var closeBtn = document.getElementById('searchCloseBtn');
    var searchBar = document.getElementById('searchBar');
    var searchToggleBtn = document.getElementById('btnSearchToggle');

    function updateClearBtn() {
      if (!clearBtn) return;
      var hasVal = Boolean(searchEl && searchEl.value.trim());
      clearBtn.style.display = hasVal ? 'inline-flex' : 'none';
      if (searchEl) {
        searchEl.style.paddingRight = hasVal ? '72px' : '42px';
      }
    }

    function resetSearch() {
      if (searchEl) searchEl.value = '';
      state.q = '';
      updateClearBtn();

      if (state.tab === 'alive' && window.ALIVE_ANIME) {
        if (window.ALIVE_ANIME.resetToPresets) {
          window.ALIVE_ANIME.resetToPresets();
          render();
        } else {
          window.ALIVE_ANIME.loadPresets().then(render);
        }
      } else if (state.tab === 'omarchy' && window.ALIVE_ANIME && window.ALIVE_ANIME.searchOmarchy) {
        window.ALIVE_ANIME.searchOmarchy('').then(render);
      } else {
        render();
      }
    }

    function openSearch() {
      if (!searchBar) return;
      searchBar.classList.add('open');
      searchBar.style.display = 'flex';
      if (searchToggleBtn) {
        searchToggleBtn.classList.add('active');
        searchToggleBtn.setAttribute('aria-expanded', 'true');
      }
      if (searchEl) {
        searchEl.focus();
      }
    }

    function closeSearch() {
      if (!searchBar) return;
      searchBar.classList.remove('open');
      searchBar.style.display = 'none';
      if (searchToggleBtn) {
        searchToggleBtn.classList.remove('active');
        searchToggleBtn.setAttribute('aria-expanded', 'false');
      }
      resetSearch();
    }

    function toggleSearch() {
      if (searchBar && searchBar.classList.contains('open')) {
        closeSearch();
      } else {
        openSearch();
      }
    }

    if (searchToggleBtn) {
      searchToggleBtn.addEventListener('click', function (e) {
        e.preventDefault();
        toggleSearch();
      });
    }

    if (closeBtn) {
      closeBtn.addEventListener('click', function (e) {
        e.preventDefault();
        closeSearch();
      });
    }

    if (clearBtn) {
      clearBtn.addEventListener('click', function (e) {
        e.preventDefault();
        resetSearch();
        if (searchEl) searchEl.focus();
      });
    }

    if (searchEl) {
      searchEl.addEventListener('search', function () {
        if (!searchEl.value) resetSearch();
      });
      searchEl.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') {
          e.preventDefault();
          closeSearch();
        }
      });
    }

    // Menu hambúrguer lateral
    var navDrawer = document.getElementById('navDrawer');
    var navDrawerBackdrop = document.getElementById('navDrawerBackdrop');
    var btnMenuToggle = document.getElementById('btnMenuToggle');
    var navDrawerClose = document.getElementById('navDrawerClose');
    var headerActiveTab = document.getElementById('headerActiveTab');

    function syncActiveTabLabel(btn) {
      if (headerActiveTab && btn) {
        headerActiveTab.textContent = btn.textContent.trim();
      }
    }
    function openDrawer() {
      if (!navDrawer) return;
      navDrawer.classList.add('open');
      navDrawer.setAttribute('aria-hidden', 'false');
      if (navDrawerBackdrop) navDrawerBackdrop.classList.add('open');
      if (btnMenuToggle) btnMenuToggle.setAttribute('aria-expanded', 'true');
    }
    function closeDrawer() {
      if (!navDrawer) return;
      navDrawer.classList.remove('open');
      navDrawer.setAttribute('aria-hidden', 'true');
      if (navDrawerBackdrop) navDrawerBackdrop.classList.remove('open');
      if (btnMenuToggle) btnMenuToggle.setAttribute('aria-expanded', 'false');
    }
    if (btnMenuToggle) btnMenuToggle.addEventListener('click', function () {
      if (navDrawer && navDrawer.classList.contains('open')) closeDrawer();
      else openDrawer();
    });
    if (navDrawerClose) navDrawerClose.addEventListener('click', closeDrawer);
    if (navDrawerBackdrop) navDrawerBackdrop.addEventListener('click', closeDrawer);

    // Abas de navegação
    document.querySelectorAll('.tab-btn[data-tab]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        document.querySelectorAll('.tab-btn[data-tab]').forEach(function (b) { b.classList.remove('active'); });
        btn.classList.add('active');
        syncActiveTabLabel(btn);
        closeDrawer();
        state.tab = btn.dataset.tab;
        state.q = '';
        if (searchEl) searchEl.value = '';
        updateClearBtn();

        if (state.tab === 'alive') {
          if (searchEl) searchEl.placeholder = t('search_placeholder_anime');
          if (window.ALIVE_ANIME) {
            if (window.ALIVE_ANIME.resetToPresets && window.ALIVE_ANIME.resetToPresets()) {
              render();
            } else {
              window.ALIVE_ANIME.loadPresets().then(render);
            }
          } else {
            render();
          }
        } else if (state.tab === 'omarchy') {
          if (searchEl) searchEl.placeholder = 'Buscar temas Omarchy…';
          if (window.ALIVE_ANIME && window.ALIVE_ANIME.loadOmarchy) {
            var curOm = window.ALIVE_ANIME.getOmarchyItems ? window.ALIVE_ANIME.getOmarchyItems() : [];
            if (curOm.length) {
              render();
            } else {
              grid.innerHTML = '<div class="empty"><b>Omarchy Themes</b>Carregando temas e wallpapers do GitHub...</div>';
              window.ALIVE_ANIME.loadOmarchy().then(render);
            }
          } else {
            render();
          }
        } else if (state.tab === 'comunidade') {
          if (searchEl) searchEl.placeholder = t('search_placeholder_community');
          render();
        } else if (state.tab === 'liveavatar') {
          if (searchEl) searchEl.placeholder = t('search_placeholder_community');
          render();
        } else if (state.tab === 'pagos') {
          if (searchEl) searchEl.placeholder = t('search_placeholder_soon');
          render();
        }
      });
    });

    // Busca com suporte à integração de animes
    if (searchEl) {
      searchEl.addEventListener('input', function () {
        state.q = searchEl.value;
        updateClearBtn();

        if (!state.q.trim()) {
          clearTimeout(searchDebounce);
          resetSearch();
          return;
        }

        if (state.tab === 'omarchy' && window.ALIVE_ANIME && window.ALIVE_ANIME.searchOmarchy) {
          clearTimeout(searchDebounce);
          searchDebounce = setTimeout(function () {
            if (!state.q.trim()) {
              window.ALIVE_ANIME.searchOmarchy('').then(render);
            } else {
              window.ALIVE_ANIME.searchOmarchy(state.q).then(render);
            }
          }, 320);
          return;
        }

        if (state.tab === 'alive' && window.ALIVE_ANIME) {
          clearTimeout(searchDebounce);
          searchDebounce = setTimeout(function () {
            if (!state.q.trim()) {
              resetSearch();
            } else {
              window.ALIVE_ANIME.search(state.q).then(function (results) {
                window.ALIVE_ANIME.setItems(results);
                render();
              });
            }
          }, 280);
        } else {
          render();
        }
      });
    }

    grid.addEventListener('click', function (e) {
      var rep = e.target.closest('.card-report-btn');
      if (rep) {
        e.preventDefault();
        e.stopPropagation();
        var rid = rep.getAttribute('data-report-id');
        var rp = rid ? window.ALIVE_HELPERS.byId(rid) : null;
        if (rp) A.openReport(rp);
        return;
      }
      var card = e.target.closest('.card');
      if (card) openProduct(card.dataset.id);
    });

    grid.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      var card = e.target.closest('.card');
      if (card) { e.preventDefault(); openProduct(card.dataset.id); }
    });

    document.getElementById('modalClose').addEventListener('click', closeProduct);
    modal.querySelector('.modal-backdrop').addEventListener('click', closeProduct);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        if (navDrawer && navDrawer.classList.contains('open')) closeDrawer();
        else if (modal.classList.contains('open')) closeProduct();
        else A.closeFallback();
      }
    });

    // Temas do storage (Telegram) chegam depois
    document.addEventListener('alive:themes', function (e) {
      if (state.tab === 'comunidade' || state.tab === 'liveavatar') render();
    });

    // Catálogo popular da aba Alive chegou em background → repinta a lista
    document.addEventListener('alive:anime-more', function () {
      if (state.tab === 'alive' && !state.q) render();
    });

    // Carregamento sob demanda: mais cards conforme o usuário rola
    window.addEventListener('scroll', scheduleLoadMoreGrid, { passive: true });
    window.addEventListener('resize', scheduleLoadMoreGrid, { passive: true });

    // Carga inicial dos animes na aba Alive
    if (window.ALIVE_ANIME) {
      window.ALIVE_ANIME.loadPresets().then(render);
    } else {
      render();
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
