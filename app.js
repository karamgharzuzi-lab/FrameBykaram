/* FrameByKaram — Zero-Dependency Smooth App Controller */
(function () {
  'use strict';

  const DATA = window.FBK_DATA;
  const CAT_STEP_IDS = {
    frame: 'step-frame',
    rope: 'step-rope',
    carpet: 'step-carpet',
    cardboard: 'step-mount'
  };
  const CAT_SELECT_KEYS = {
    frame: 'select_frame',
    rope: 'select_rope',
    carpet: 'select_carpet',
    cardboard: 'select_mount'
  };
  const LANG_LOCALES = { en: 'en-US', he: 'he-IL', ar: 'ar-IL' };
  const FONT_URLS = {
    he: 'https://fonts.googleapis.com/css2?family=Frank+Ruhl+Libre:wght@400;500;700&family=Heebo:wght@300;400;500;600;700&display=swap',
    ar: 'https://fonts.googleapis.com/css2?family=Amiri:wght@400;700&family=Cairo:wght@300;400;600;700&display=swap'
  };
  const loadedFonts = new Set(['en']);

  const state = {
    lang: 'en',
    theme: 'dark',
    page: 'booking',
    selections: { frame: null, rope: null, carpet: null, cardboard: null },
    calDate: new Date(),
    selectedDate: null,
    activeCombo: null,
    detailsVisible: false,
    heroVisible: true
  };

  let pageTimer = null;
  let langTimer = null;
  let toastTimer = null;
  let lbCloseTimer = null;
  let lbToken = 0;
  let lastFocusedEl = null;

  /* Cached popup elements (populated on init) */
  let dom = {};

  function t(key) {
    return (DATA.translations[state.lang] && DATA.translations[state.lang][key]) ||
      DATA.translations.en[key] || '';
  }

  function svgIcon(name, cls) {
    return `<svg class="icon ${cls || ''}" aria-hidden="true"><use href="#ic-${name}"></use></svg>`;
  }

  function findItem(category, value) {
    return (DATA.categories[category] || []).find(item => item.value === value) || null;
  }

  function detectInitialLang() {
    try {
      const params = new URLSearchParams(window.location.search);
      const qLang = (params.get('lang') || '').toLowerCase();
      if (DATA.translations[qLang]) return qLang;

      const saved = localStorage.getItem('fbk_lang');
      if (saved && DATA.translations[saved]) return saved;

      const langs = navigator.languages && navigator.languages.length
        ? navigator.languages
        : [navigator.language || 'en'];
      for (const raw of langs) {
        const code = String(raw || '').toLowerCase().slice(0, 2);
        if (code === 'he' || code === 'iw') return 'he';
        if (code === 'ar') return 'ar';
        if (code === 'en') return 'en';
      }
    } catch (_) {}
    return 'en';
  }

  function ensureLanguageFont(lang) {
    if (loadedFonts.has(lang) || !FONT_URLS[lang]) return;
    loadedFonts.add(lang);
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = FONT_URLS[lang];
    document.head.appendChild(link);
  }

  /* ========================================================================
     Splash Screen (0.7s once per session, tap-to-skip)
     ======================================================================== */
  function initSplash() {
    const intro = document.getElementById('intro-screen');
    if (!intro) return;

    const prefersReduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let seen = false;
    try { seen = sessionStorage.getItem('fbk_intro_seen') === '1'; } catch (_) {}

    if (seen || prefersReduced) {
      intro.remove();
      return;
    }

    document.documentElement.classList.add('no-scroll');
    let dismissed = false;

    const dismiss = () => {
      if (dismissed) return;
      dismissed = true;
      try { sessionStorage.setItem('fbk_intro_seen', '1'); } catch (_) {}
      intro.classList.add('fade-out');
      document.documentElement.classList.remove('no-scroll');
      setTimeout(() => { if (intro.parentNode) intro.remove(); }, 340);
    };

    intro.addEventListener('click', dismiss, { once: true });
    setTimeout(dismiss, 700);
  }

  /* ========================================================================
     DOM Builders (Single source of truth from FBK_DATA)
     ======================================================================== */
  function buildOptionCard(category, item) {
    const card = document.createElement('div');
    card.className = 'option-card' + (item.spanMobile ? ' span-mobile' : '');
    card.setAttribute('role', 'radio');
    card.setAttribute('aria-checked', 'false');
    card.setAttribute('tabindex', '0');
    card.dataset.cat = category;
    card.dataset.value = item.value;
    card.id = `opt-${category}-${item.slug}`;

    const visual = document.createElement('div');
    visual.className = 'option-visual';

    if (item.thumb) {
      const zoomBtn = document.createElement('button');
      zoomBtn.type = 'button';
      zoomBtn.className = 'enlarge-btn';
      zoomBtn.setAttribute('data-i18n-aria', 'aria_zoom');
      zoomBtn.setAttribute('aria-label', t('aria_zoom'));
      zoomBtn.innerHTML = svgIcon('maximize', 'icon-sm');
      zoomBtn.addEventListener('click', e => {
        e.stopPropagation();
        openLightbox(item.full, item.alt);
      });
      visual.appendChild(zoomBtn);

      const img = document.createElement('img');
      img.loading = 'lazy';
      img.decoding = 'async';
      img.src = item.thumb;
      img.width = item.w;
      img.height = item.h;
      img.alt = item.alt;
      img.addEventListener('error', () => {
        img.style.display = 'none';
        if (item.fallback) visual.style.background = item.fallback;
      }, { once: true });
      visual.appendChild(img);
    } else {
      visual.innerHTML = svgIcon(item.icon || 'ban', 'icon-lg option-visual-icon');
    }

    const textWrap = document.createElement('div');
    textWrap.className = 'option-text-wrap';

    if (item.badgeI18n) {
      const badge = document.createElement('span');
      badge.className = 'special-badge';
      badge.setAttribute('data-i18n', item.badgeI18n);
      textWrap.appendChild(badge);
    }

    const title = document.createElement('h3');
    title.className = 'option-title';
    title.setAttribute('data-i18n', item.i18n);
    textWrap.appendChild(title);

    const check = document.createElement('span');
    check.className = 'selection-check';
    check.setAttribute('aria-hidden', 'true');
    check.innerHTML = svgIcon('check', 'icon-sm');

    card.appendChild(visual);
    card.appendChild(textWrap);
    card.appendChild(check);

    const handleSelect = () => selectOption(category, item.value);
    card.addEventListener('click', handleSelect);
    card.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        handleSelect();
      }
    });

    return card;
  }

  function renderAllOptions() {
    const map = [
      ['frame', 'grid-frame', null],
      ['rope', 'grid-rope', null],
      ['carpet', 'grid-carpet', null],
      ['cardboard', 'grid-mount-1pic', 'mount-1pic'],
      ['cardboard', 'grid-mount-3in1', 'mount-3in1'],
      ['cardboard', 'grid-mount-other', 'mount-other']
    ];

    map.forEach(([cat, targetId, group]) => {
      const host = document.getElementById(targetId);
      if (!host) return;
      const frag = document.createDocumentFragment();
      DATA.categories[cat]
        .filter(item => !group || item.group === group)
        .forEach(item => frag.appendChild(buildOptionCard(cat, item)));
      host.appendChild(frag);
    });
  }

  function renderCombos() {
    const host = document.getElementById('combos-row');
    if (!host) return;
    const frag = document.createDocumentFragment();

    DATA.combos.forEach(combo => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'combo-card';
      btn.dataset.comboId = combo.id;
      btn.innerHTML = `
        <img class="combo-thumb" src="${combo.thumb}" alt="" width="56" height="56" loading="lazy" decoding="async">
        <div class="combo-meta">
          <div class="combo-name" data-i18n="${combo.i18n}"></div>
          <div class="combo-desc" data-i18n="${combo.descI18n}"></div>
        </div>
        <span class="combo-arrow">${svgIcon('sparkles', 'icon-md')}</span>
      `;
      btn.addEventListener('click', () => applyCombo(combo.id, false));
      frag.appendChild(btn);
    });

    host.appendChild(frag);
  }

  function renderEventTypes() {
    const list = document.getElementById('eventTypeList');
    if (!list) return;
    const frag = document.createDocumentFragment();

    DATA.eventTypes.forEach(ev => {
      const li = document.createElement('li');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'dropdown-option';
      btn.setAttribute('role', 'option');
      btn.setAttribute('aria-selected', 'false');
      btn.dataset.value = ev.value;
      btn.innerHTML = `<span data-i18n="${ev.i18n}"></span>${svgIcon('check', 'icon-sm hidden')}`;
      btn.addEventListener('click', () => selectEventOption(ev.value, ev.i18n));
      li.appendChild(btn);
      frag.appendChild(li);
    });

    list.appendChild(frag);
  }

  function renderGallery() {
    const host = document.getElementById('gallery-masonry');
    if (!host) return;
    const frag = document.createDocumentFragment();

    DATA.gallery.forEach(item => {
      const card = document.createElement('article');
      card.className = 'masonry-item';

      const media = document.createElement('div');
      media.className = 'masonry-media';
      media.setAttribute('role', 'button');
      media.setAttribute('tabindex', '0');
      media.setAttribute('aria-label', item.alt);

      const img = document.createElement('img');
      img.loading = 'lazy';
      img.decoding = 'async';
      img.src = item.thumb;
      img.width = item.w;
      img.height = item.h;
      img.alt = item.alt;

      const zoomBadge = document.createElement('span');
      zoomBadge.className = 'enlarge-btn';
      zoomBadge.setAttribute('aria-hidden', 'true');
      zoomBadge.innerHTML = svgIcon('maximize', 'icon-sm');

      const openHandler = () => openLightbox(item.full, item.alt);
      media.addEventListener('click', openHandler);
      media.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openHandler();
        }
      });

      media.appendChild(img);
      media.appendChild(zoomBadge);
      card.appendChild(media);

      const actionBtn = document.createElement('button');
      actionBtn.type = 'button';
      actionBtn.className = 'masonry-action';
      if (item.comboId) {
        actionBtn.innerHTML = `${svgIcon('sparkles', 'icon-sm')}<span data-i18n="gallery_try_look"></span>`;
        actionBtn.addEventListener('click', () => applyCombo(item.comboId, true));
      } else if (item.customSelections) {
        actionBtn.innerHTML = `${svgIcon('sparkles', 'icon-sm')}<span data-i18n="gallery_try_look"></span>`;
        actionBtn.addEventListener('click', () => applySelectionPreset(item.customSelections, true));
      } else {
        actionBtn.innerHTML = `${svgIcon('sparkles', 'icon-sm')}<span data-i18n="gallery_explore_mounts"></span>`;
        actionBtn.addEventListener('click', () => {
          showPage('booking', true, () => {
            toggleMountCategory('mount-3in1', true);
            scrollToSection('step-mount');
          });
        });
      }
      card.appendChild(actionBtn);

      frag.appendChild(card);
    });

    host.appendChild(frag);
  }

  /* ========================================================================
     Theme & Language Switching
     ======================================================================== */
  function applyTheme(theme) {
    state.theme = theme === 'light' ? 'light' : 'dark';
    const isLight = state.theme === 'light';
    document.body.classList.toggle('light-theme', isLight);

    const sun = document.getElementById('theme-icon-sun');
    const moon = document.getElementById('theme-icon-moon');
    if (sun) sun.classList.toggle('hidden', !isLight);
    if (moon) moon.classList.toggle('hidden', isLight);

    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute('content', isLight ? '#fdfbf7' : '#0a0a0a');

    try { localStorage.setItem('fbk_theme', state.theme); } catch (_) {}
  }

  function applyTranslations() {
    document.querySelectorAll('[data-i18n]').forEach(el => {
      const val = t(el.getAttribute('data-i18n'));
      if (val) el.textContent = val;
    });
    document.querySelectorAll('[data-i18n-placeholder]').forEach(el => {
      const val = t(el.getAttribute('data-i18n-placeholder'));
      if (val) el.placeholder = val;
    });
    document.querySelectorAll('[data-i18n-aria]').forEach(el => {
      const val = t(el.getAttribute('data-i18n-aria'));
      if (val) el.setAttribute('aria-label', val);
    });

    document.title = t('page_title');
    const desc = document.querySelector('meta[name="description"]');
    if (desc) desc.setAttribute('content', t('page_desc'));

    updateSelectedDateLabel();
    updateAllPreviews();
    if (dom.cal && dom.cal.classList.contains('open')) renderCalendar();
  }

  function setLanguage(lang, silent) {
    if (!DATA.translations[lang]) return;
    ensureLanguageFont(lang);
    state.lang = lang;

    const dir = (lang === 'he' || lang === 'ar') ? 'rtl' : 'ltr';

    document.querySelectorAll('.lang-btn').forEach(btn => {
      const active = btn.dataset.lang === lang;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    });

    try { localStorage.setItem('fbk_lang', lang); } catch (_) {}

    const commitLang = () => {
      document.documentElement.setAttribute('lang', lang);
      document.documentElement.setAttribute('dir', dir);
      applyTranslations();
    };

    if (silent) {
      commitLang();
      return;
    }

    const activeEl = document.getElementById(`${state.page}-page`);
    if (activeEl) {
      activeEl.classList.add('is-fading');
      clearTimeout(langTimer);
      langTimer = setTimeout(() => {
        commitLang();
        activeEl.classList.remove('is-fading');
      }, 150);
    } else {
      commitLang();
    }
  }

  /* ========================================================================
     Page Routing (Hash-Aware, PushState Back Support, Zero Blank-Screen Race)
     ======================================================================== */
  function showPage(pageId, pushHash = true, onAfterShow = null, immediate = false) {
    const valid = ['booking', 'gallery', 'about'];
    const targetId = valid.includes(pageId) ? pageId : 'booking';
    const nextEl = document.getElementById(`${targetId}-page`);
    if (!nextEl) return;

    if (state.page === targetId && !nextEl.classList.contains('hidden')) {
      if (typeof onAfterShow === 'function') onAfterShow();
      return;
    }

    closePopups();
    clearTimeout(pageTimer);

    const prevEl = document.getElementById(`${state.page}-page`);
    state.page = targetId;

    document.querySelectorAll('.nav-link').forEach(link => {
      const active = link.dataset.page === targetId;
      link.classList.toggle('active', active);
      link.setAttribute('aria-current', active ? 'page' : 'false');
    });

    if (pushHash) {
      const hash = targetId === 'about' ? '#contact' : `#${targetId}`;
      if (window.location.hash !== hash) {
        try { history.pushState({ page: targetId }, '', hash); } catch (_) {}
      }
    }

    updateStickyBarVisibility();

    const activateNext = () => {
      valid.forEach(id => {
        const el = document.getElementById(`${id}-page`);
        if (!el) return;
        if (id === targetId) {
          el.classList.remove('hidden');
        } else {
          el.classList.add('hidden');
          el.classList.remove('is-fading');
        }
      });
      nextEl.querySelectorAll('.reveal-hidden').forEach(el => el.classList.add('reveal-visible'));
    };

    if (immediate || !prevEl || prevEl === nextEl) {
      activateNext();
      nextEl.classList.remove('is-fading');
      if (typeof onAfterShow === 'function') onAfterShow();
      return;
    }

    prevEl.classList.add('is-fading');
    pageTimer = setTimeout(() => {
      activateNext();
      nextEl.classList.add('is-fading');
      window.scrollTo({ top: 0, behavior: 'instant' });
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          nextEl.classList.remove('is-fading');
          if (typeof onAfterShow === 'function') onAfterShow();
        });
      });
    }, 170);
  }

  /* ========================================================================
     Selections, Mount Accordion, Live Preview & Sticky Bar
     ======================================================================== */
  function toggleMountCategory(panelId, forceOpen) {
    const ids = ['mount-1pic', 'mount-3in1'];
    ids.forEach(id => {
      const panel = document.getElementById(id);
      const arrow = document.getElementById(`arrow-${id}`);
      const btn = document.querySelector(`button[aria-controls="${id}"]`);
      if (!panel) return;
      const shouldOpen = id === panelId
        ? (typeof forceOpen === 'boolean' ? forceOpen : !panel.classList.contains('open'))
        : false;
      panel.classList.toggle('open', shouldOpen);
      panel.inert = !shouldOpen;
      if (arrow) arrow.classList.toggle('rotate', shouldOpen);
      if (btn) {
        btn.classList.toggle('is-open', shouldOpen);
        btn.setAttribute('aria-expanded', String(shouldOpen));
      }
    });
  }

  function selectOption(category, value, keepCombo) {
    state.selections[category] = value;
    if (!keepCombo) {
      state.activeCombo = null;
      document.querySelectorAll('.combo-card').forEach(c => c.classList.remove('active'));
    }

    const input = document.getElementById(`${category}Selection`);
    if (input) input.value = value;

    document.querySelectorAll(`.option-card[data-cat="${category}"]`).forEach(card => {
      const isSelected = card.dataset.value === value;
      card.classList.toggle('selected', isSelected);
      card.setAttribute('aria-checked', String(isSelected));
    });

    updateCategoryPreview(category);
    updateProgressAndStatus();
    if (category === 'cardboard') {
      updateMountGroupIndicators();
      const chosen = findItem('cardboard', value);
      if (chosen && chosen.group === 'mount-other') toggleMountCategory(null);
    }
  }

  function applySelectionPreset(preset, fromGallery) {
    state.activeCombo = null;
    document.querySelectorAll('.combo-card').forEach(c => c.classList.remove('active'));
    Object.entries(preset).forEach(([cat, val]) => selectOption(cat, val, true));
    const mountItem = findItem('cardboard', preset.cardboard);
    if (mountItem && (mountItem.group === 'mount-1pic' || mountItem.group === 'mount-3in1')) {
      toggleMountCategory(mountItem.group, true);
    }
    showToast(t('combo_applied'));
    if (fromGallery) {
      showPage('booking', true, () => scrollToSection('step-details'));
    }
  }

  function applyCombo(comboId, fromGallery) {
    const combo = DATA.combos.find(c => c.id === comboId);
    if (!combo) return;

    state.activeCombo = comboId;
    document.querySelectorAll('.combo-card').forEach(c => {
      c.classList.toggle('active', c.dataset.comboId === comboId);
    });

    Object.entries(combo.selections).forEach(([cat, val]) => selectOption(cat, val, true));

    const mountItem = findItem('cardboard', combo.selections.cardboard);
    if (mountItem && (mountItem.group === 'mount-1pic' || mountItem.group === 'mount-3in1')) {
      toggleMountCategory(mountItem.group, true);
    }

    showToast(t('combo_applied'));

    if (fromGallery) {
      showPage('booking', true, () => scrollToSection('step-details'));
    }
  }

  function updateMountGroupIndicators() {
    const selectedItem = findItem('cardboard', state.selections.cardboard);
    ['mount-1pic', 'mount-3in1'].forEach(groupId => {
      const btn = document.querySelector(`button[aria-controls="${groupId}"]`);
      const pill = document.getElementById(`pill-${groupId}`);
      const isMatch = selectedItem && selectedItem.group === groupId;
      if (btn) btn.classList.toggle('has-selection', Boolean(isMatch));
      if (pill) {
        if (isMatch) {
          pill.textContent = t(selectedItem.i18n);
          pill.classList.remove('hidden');
        } else {
          pill.classList.add('hidden');
        }
      }
    });
  }

  function updateCategoryPreview(cat) {
    const val = state.selections[cat];
    const item = val ? findItem(cat, val) : null;

    /* Step header selected badge */
    const stepBadge = document.getElementById(`badge-${cat}`);
    if (stepBadge) {
      if (item) {
        stepBadge.textContent = `✓ ${t(item.i18n)}`;
        stepBadge.classList.remove('hidden');
      } else {
        stepBadge.classList.add('hidden');
      }
    }

    /* Full Live Preview box */
    const box = document.getElementById(`preview-box-${cat}`);
    const img = document.getElementById(`preview-img-${cat}`);
    const iconEmpty = document.getElementById(`preview-empty-${cat}`);
    const iconMagnet = document.getElementById(`preview-magnet-${cat}`);
    const iconBan = document.getElementById(`preview-ban-${cat}`);
    const txt = document.getElementById(`preview-text-${cat}`);

    if (box && txt) {
      box.classList.toggle('filled', Boolean(item));
      if (item) {
        txt.textContent = t(item.i18n);
        if (item.thumb) {
          if (img.dataset.src !== item.thumb) {
            img.dataset.src = item.thumb;
            img.src = item.thumb;
            img.alt = item.alt;
          }
          img.classList.remove('hidden');
          if (iconEmpty) iconEmpty.classList.add('hidden');
          if (iconMagnet) iconMagnet.classList.add('hidden');
          if (iconBan) iconBan.classList.add('hidden');
        } else {
          img.classList.add('hidden');
          if (iconEmpty) iconEmpty.classList.add('hidden');
          const isMagnet = item.icon === 'magnet';
          if (iconMagnet) iconMagnet.classList.toggle('hidden', !isMagnet);
          if (iconBan) iconBan.classList.toggle('hidden', isMagnet);
        }
      } else {
        txt.textContent = t(CAT_SELECT_KEYS[cat]);
        if (img) img.classList.add('hidden');
        if (iconEmpty) iconEmpty.classList.remove('hidden');
        if (iconMagnet) iconMagnet.classList.add('hidden');
        if (iconBan) iconBan.classList.add('hidden');
      }
    }

    /* Mobile Sticky Bar mini-swatch */
    const slot = document.getElementById(`sticky-slot-${cat}`);
    const sImg = document.getElementById(`sticky-img-${cat}`);
    const sEmpty = document.getElementById(`sticky-empty-${cat}`);
    const sMagnet = document.getElementById(`sticky-magnet-${cat}`);
    const sBan = document.getElementById(`sticky-ban-${cat}`);
    if (slot) {
      slot.classList.toggle('filled', Boolean(item));
      if (item) {
        if (item.thumb) {
          if (sImg.dataset.src !== item.thumb) {
            sImg.dataset.src = item.thumb;
            sImg.src = item.thumb;
            sImg.alt = item.alt;
          }
          sImg.classList.remove('hidden');
          if (sEmpty) sEmpty.classList.add('hidden');
          if (sMagnet) sMagnet.classList.add('hidden');
          if (sBan) sBan.classList.add('hidden');
        } else {
          if (sImg) sImg.classList.add('hidden');
          if (sEmpty) sEmpty.classList.add('hidden');
          const isMagnet = item.icon === 'magnet';
          if (sMagnet) sMagnet.classList.toggle('hidden', !isMagnet);
          if (sBan) sBan.classList.toggle('hidden', isMagnet);
        }
      } else {
        if (sImg) sImg.classList.add('hidden');
        if (sEmpty) sEmpty.classList.remove('hidden');
        if (sMagnet) sMagnet.classList.add('hidden');
        if (sBan) sBan.classList.add('hidden');
      }
    }
  }

  function updateProgressAndStatus() {
    const cats = ['frame', 'rope', 'carpet', 'cardboard'];
    const count = cats.reduce((acc, c) => acc + (state.selections[c] ? 1 : 0), 0);
    const ratio = count / 4;
    const complete = count === 4;

    const bar = document.getElementById('preview-progress-bar');
    const status = document.getElementById('preview-status-text');
    if (bar) {
      bar.style.transform = `scaleX(${ratio})`;
      bar.classList.toggle('complete', complete);
    }
    if (status) {
      status.textContent = `${count}/4 · ${t(complete ? 'status_complete' : 'status_incomplete')}`;
      status.classList.toggle('complete', complete);
    }

    const stickyFill = document.getElementById('sticky-progress-fill');
    const stickyCta = document.getElementById('sticky-cta-btn');
    const stickyCtaLabel = document.getElementById('sticky-cta-label');
    if (stickyFill) stickyFill.style.transform = `scaleX(${ratio})`;
    if (stickyCta) stickyCta.classList.toggle('ready', complete);
    if (stickyCtaLabel) {
      stickyCtaLabel.textContent = complete ? `${t('sticky_finish')} (4/4)` : `${t('sticky_quick')} (${count}/4)`;
    }

    /* Step 5 adaptive Quick Mode note & submit label */
    const quickBanner = document.getElementById('quick-status-banner');
    const quickText = document.getElementById('quick-status-text');
    const submitLabel = document.getElementById('submit-btn-label');
    if (quickBanner && quickText) {
      quickBanner.classList.toggle('complete', complete);
      quickText.textContent = t(complete ? 'quick_mode_complete' : 'quick_mode_note');
    }
    if (submitLabel) {
      submitLabel.textContent = t(complete ? 'btn_submit' : 'btn_submit_quick');
    }
    updateStickyBarVisibility();
  }

  function updateAllPreviews() {
    ['frame', 'rope', 'carpet', 'cardboard'].forEach(updateCategoryPreview);
    updateProgressAndStatus();
    updateMountGroupIndicators();
  }

  function updateStickyBarVisibility() {
    const bar = document.getElementById('mobile-sticky-bar');
    if (!bar) return;
    const selectedCount = Object.values(state.selections).filter(Boolean).length;
    const hide = state.page !== 'booking' || state.detailsVisible || (state.heroVisible && selectedCount === 0);
    bar.classList.toggle('is-hidden', hide);
    bar.setAttribute('aria-hidden', String(hide));
    bar.inert = hide;
  }

  function scrollToSection(id) {
    const el = document.getElementById(id);
    if (!el) return;
    const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView({ behavior: reduced ? 'instant' : 'smooth', block: 'start' });
  }

  /* ========================================================================
     Popups: Event Type Dropdown & Localized Calendar (Mutually Exclusive)
     ======================================================================== */
  function closePopups(except) {
    if (except !== 'dropdown' && dom.dd && dom.dd.classList.contains('open')) {
      dom.dd.classList.remove('open');
      if (dom.ddArrow) dom.ddArrow.classList.remove('rotate');
      if (dom.ddBtn) dom.ddBtn.setAttribute('aria-expanded', 'false');
    }
    if (except !== 'calendar' && dom.cal && dom.cal.classList.contains('open')) {
      dom.cal.classList.remove('open');
      if (dom.calBtn) dom.calBtn.setAttribute('aria-expanded', 'false');
    }
  }

  function toggleDropdown() {
    if (!dom.dd) return;
    const opening = !dom.dd.classList.contains('open');
    closePopups('dropdown');
    dom.dd.classList.toggle('open', opening);
    if (dom.ddArrow) dom.ddArrow.classList.toggle('rotate', opening);
    if (dom.ddBtn) dom.ddBtn.setAttribute('aria-expanded', String(opening));
  }

  function selectEventOption(value, i18nKey) {
    const input = document.getElementById('eventType');
    const lbl = document.getElementById('eventTypeLabel');
    if (input) input.value = value;
    if (lbl) {
      lbl.setAttribute('data-i18n', i18nKey);
      lbl.textContent = t(i18nKey);
      lbl.classList.add('has-value');
    }
    if (dom.ddBtn) dom.ddBtn.classList.remove('is-invalid');
    clearErrorIfValid();

    document.querySelectorAll('#eventTypeList .dropdown-option').forEach(btn => {
      const selected = btn.dataset.value === value;
      btn.setAttribute('aria-selected', String(selected));
      const check = btn.querySelector('.icon');
      if (check) check.classList.toggle('hidden', !selected);
    });

    closePopups();
  }

  function toggleCalendar() {
    if (!dom.cal) return;
    const opening = !dom.cal.classList.contains('open');
    closePopups('calendar');
    dom.cal.classList.toggle('open', opening);
    if (dom.calBtn) dom.calBtn.setAttribute('aria-expanded', String(opening));
    if (opening) renderCalendar();
  }

  function changeMonth(delta) {
    const today = new Date();
    const minYear = today.getFullYear();
    const minMonth = today.getMonth();
    const next = new Date(state.calDate.getFullYear(), state.calDate.getMonth() + delta, 1);
    if (next.getFullYear() < minYear || (next.getFullYear() === minYear && next.getMonth() < minMonth)) {
      return;
    }
    state.calDate = next;
    renderCalendar();
  }

  function updateSelectedDateLabel() {
    const lbl = document.getElementById('dateDisplay');
    if (!lbl) return;
    if (!state.selectedDate) {
      lbl.textContent = t('date_placeholder');
      lbl.classList.remove('has-value');
      return;
    }
    try {
      const fmt = new Intl.DateTimeFormat(LANG_LOCALES[state.lang] || 'en-US', {
        day: '2-digit', month: 'short', year: 'numeric'
      });
      lbl.textContent = fmt.format(state.selectedDate);
    } catch (_) {
      lbl.textContent = state.selectedDate.toISOString().slice(0, 10);
    }
    lbl.classList.add('has-value');
  }

  function renderCalendar() {
    const header = document.getElementById('currentMonthYear');
    const daysEl = document.getElementById('calendarDays');
    const prevBtn = document.getElementById('cal-prev');
    if (!header || !daysEl) return;

    const locale = LANG_LOCALES[state.lang] || 'en-US';
    const y = state.calDate.getFullYear();
    const m = state.calDate.getMonth();
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    if (prevBtn) {
      prevBtn.disabled = (y === today.getFullYear() && m === today.getMonth());
    }

    try {
      header.textContent = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(new Date(y, m, 1));
    } catch (_) {
      header.textContent = `${m + 1} / ${y}`;
    }

    const frag = document.createDocumentFragment();
    /* Localized weekday headers starting Sunday (2024-01-07 is a Sunday) */
    const wdFmt = new Intl.DateTimeFormat(locale, { weekday: 'narrow' });
    for (let i = 0; i < 7; i++) {
      const head = document.createElement('div');
      head.className = 'calendar-day-name';
      head.textContent = wdFmt.format(new Date(2024, 0, 7 + i));
      frag.appendChild(head);
    }

    const firstDay = new Date(y, m, 1).getDay();
    const daysInMonth = new Date(y, m + 1, 0).getDate();

    for (let i = 0; i < firstDay; i++) {
      const spacer = document.createElement('div');
      spacer.className = 'calendar-day empty';
      spacer.setAttribute('aria-hidden', 'true');
      frag.appendChild(spacer);
    }

    for (let day = 1; day <= daysInMonth; day++) {
      const thisDay = new Date(y, m, day);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'calendar-day';
      btn.textContent = String(day);

      if (thisDay < today) {
        btn.disabled = true;
      } else {
        if (thisDay.getTime() === today.getTime()) btn.classList.add('is-today');
        if (
          state.selectedDate &&
          state.selectedDate.getDate() === day &&
          state.selectedDate.getMonth() === m &&
          state.selectedDate.getFullYear() === y
        ) {
          btn.classList.add('selected');
          btn.setAttribute('aria-pressed', 'true');
        }
        btn.addEventListener('click', () => {
          state.selectedDate = thisDay;
          const hiddenDate = document.getElementById('date');
          if (hiddenDate) {
            hiddenDate.value = `${y}-${String(m + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
          }
          if (dom.calBtn) dom.calBtn.classList.remove('is-invalid');
          clearErrorIfValid();
          updateSelectedDateLabel();
          closePopups();
        });
      }
      frag.appendChild(btn);
    }

    daysEl.textContent = '';
    daysEl.appendChild(frag);
  }

  /* ========================================================================
     Lightbox (Race-Free Token Guard, Modal Inert Trap, Scroll-Locked)
     ======================================================================== */
  function setBackgroundInert(inert) {
    ['nav.site-nav', 'main', 'footer.site-footer', '#mobile-sticky-bar'].forEach(sel => {
      const el = document.querySelector(sel);
      if (el) el.inert = inert;
    });
  }

  function openLightbox(src, altText) {
    const lb = document.getElementById('lightbox');
    const img = document.getElementById('lightbox-img');
    if (!lb || !img) return;

    const token = ++lbToken;
    clearTimeout(lbCloseTimer);
    lastFocusedEl = document.activeElement;
    document.documentElement.classList.add('no-scroll');
    setBackgroundInert(true);

    img.classList.remove('is-loaded');
    img.alt = altText || 'FrameByKaram preview';
    img.src = src;

    lb.classList.add('open');
    lb.setAttribute('aria-hidden', 'false');

    const reveal = () => {
      if (token !== lbToken) return;
      requestAnimationFrame(() => {
        if (token !== lbToken) return;
        requestAnimationFrame(() => {
          if (token === lbToken) img.classList.add('is-loaded');
        });
      });
    };

    if (typeof img.decode === 'function') {
      img.decode().then(reveal).catch(reveal);
    } else if (img.complete) {
      reveal();
    } else {
      img.onload = reveal;
    }

    const closeBtn = document.getElementById('lightbox-close-btn');
    if (closeBtn) closeBtn.focus({ preventScroll: true });
  }

  function closeLightbox() {
    const lb = document.getElementById('lightbox');
    const img = document.getElementById('lightbox-img');
    if (!lb || !lb.classList.contains('open')) return;

    lbToken++;
    if (img) img.classList.remove('is-loaded');
    lb.classList.remove('open');
    lb.setAttribute('aria-hidden', 'true');
    document.documentElement.classList.remove('no-scroll');
    setBackgroundInert(false);
    updateStickyBarVisibility();

    clearTimeout(lbCloseTimer);
    lbCloseTimer = setTimeout(() => {
      if (img) img.removeAttribute('src');
    }, 280);

    if (lastFocusedEl && typeof lastFocusedEl.focus === 'function') {
      lastFocusedEl.focus({ preventScroll: true });
    }
  }

  /* ========================================================================
     WhatsApp Builder, Validation & Instagram WebView-Safe Handoff
     ======================================================================== */
  function clearErrorIfValid() {
    if (!document.querySelector('#step-details .is-invalid')) {
      document.getElementById('form-error')?.classList.add('hidden');
    }
  }

  function validateContactFields() {
    const checks = [
      { id: 'name', target: document.getElementById('name') },
      { id: 'phone', target: document.getElementById('phone') },
      { id: 'date', target: dom.calBtn },
      { id: 'location', target: document.getElementById('location') },
      { id: 'eventType', target: dom.ddBtn }
    ];

    let firstInvalid = null;
    let errorKey = 'err_required_contact';

    checks.forEach(({ id, target }) => {
      const val = (document.getElementById(id)?.value || '').trim();
      const bad = !val;
      if (target) target.classList.toggle('is-invalid', bad);
      if (bad && !firstInvalid) firstInvalid = target;
    });

    const emailEl = document.getElementById('email');
    const emailVal = (emailEl?.value || '').trim();
    const emailBad = Boolean(emailVal && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailVal));
    if (emailEl) emailEl.classList.toggle('is-invalid', emailBad);
    if (emailBad && !firstInvalid) {
      firstInvalid = emailEl;
      errorKey = 'err_invalid_email';
    }

    const errBox = document.getElementById('form-error');
    if (firstInvalid) {
      if (errBox) {
        errBox.textContent = t(errorKey);
        errBox.classList.remove('hidden');
      }
      const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      firstInvalid.scrollIntoView({ behavior: reduced ? 'instant' : 'smooth', block: 'center' });
      if (typeof firstInvalid.focus === 'function') firstInvalid.focus({ preventScroll: true });
      return false;
    }

    if (errBox) errBox.classList.add('hidden');
    return true;
  }

  function formatMountForWhatsApp(val) {
    if (!val) return 'To be decided on WhatsApp';
    const item = findItem('cardboard', val);
    if (!item) return val;
    const enLabel = DATA.translations.en[item.i18n] || val;
    if (item.group === 'mount-1pic') return `1 Picture — ${enLabel}`;
    if (item.group === 'mount-3in1') return `Vertical Paper — ${enLabel}`;
    return enLabel;
  }

  function buildWhatsAppMessage() {
    const name = (document.getElementById('name')?.value || '').trim();
    const phone = (document.getElementById('phone')?.value || '').trim();
    const email = (document.getElementById('email')?.value || '').trim();
    const location = (document.getElementById('location')?.value || '').trim();
    const eventType = (document.getElementById('eventType')?.value || '').trim();
    const dateRaw = (document.getElementById('date')?.value || '').trim();

    let dateDisplay = dateRaw;
    if (state.selectedDate) {
      try {
        dateDisplay = new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).format(state.selectedDate);
      } catch (_) {}
    }

    const fallback = 'To be decided on WhatsApp';
    const f = state.selections.frame || fallback;
    const r = state.selections.rope || fallback;
    const c = state.selections.carpet || fallback;
    const m = formatMountForWhatsApp(state.selections.cardboard);
    const isQuick = !(state.selections.frame && state.selections.rope && state.selections.carpet && state.selections.cardboard);

    const lines = [
      isQuick ? '*New Quick Availability Check — FrameByKaram* ✨' : '*New Mirror Booth Reservation — FrameByKaram* ✨',
      `(Language: ${state.lang.toUpperCase()})`,
      '',
      `👤 *Name:* ${name}`,
      `📱 *Phone:* ${phone}`,
      `📅 *Date:* ${dateDisplay}`,
      ...(email ? [`📧 *Email:* ${email}`] : []),
      `📍 *Location:* ${location}`,
      `🎉 *Event:* ${eventType}`,
      '',
      '*Customizations:*',
      `🪞 *Frame:* ${f}`,
      `🧶 *Rope:* ${r}`,
      `🚩 *Carpet:* ${c}`,
      `🖼️ *Mount:* ${m}`,
      '',
      'Please confirm availability and quote. Thank you!'
    ];
    return lines.join('\n');
  }

  function sendToWhatsApp() {
    if (!validateContactFields()) return;
    const text = buildWhatsAppMessage();
    const waUrl = `https://wa.me/${DATA.whatsappNumber}?text=${encodeURIComponent(text)}`;

    showToast(t('toast_whatsapp'));

    /* Direct navigation on mobile/in-app WebViews; safe new tab on desktop without double-nav */
    const isMobileOrInApp = /Android|iPhone|iPad|iPod|Instagram|FBAN|FBAV|Mobile/i.test(navigator.userAgent);
    if (isMobileOrInApp) {
      window.location.href = waUrl;
    } else {
      const opened = window.open(waUrl, '_blank');
      if (opened) {
        try { opened.opener = null; } catch (_) {}
      } else {
        window.location.href = waUrl;
      }
    }
  }

  function copyWhatsAppDetails() {
    if (!validateContactFields()) return;
    const text = buildWhatsAppMessage();
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => showToast(t('copied_toast'))).catch(() => {});
    } else {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); showToast(t('copied_toast')); } catch (_) {}
      ta.remove();
    }
  }

  function showToast(msg) {
    const toast = document.getElementById('toast');
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 2800);
  }

  /* ========================================================================
     Deferred Analytics (Zero LCP Impact)
     ======================================================================== */
  function initDeferredAnalytics() {
    let loaded = false;
    const loadScripts = () => {
      if (loaded) return;
      loaded = true;

      window.dataLayer = window.dataLayer || [];
      window.gtag = window.gtag || function () { window.dataLayer.push(arguments); };
      window.gtag('js', new Date());
      window.gtag('config', 'G-08RMGHBKSV');

      const ga = document.createElement('script');
      ga.async = true;
      ga.src = 'https://www.googletagmanager.com/gtag/js?id=G-08RMGHBKSV';
      document.head.appendChild(ga);

      window.dataLayer.push({ 'gtm.start': Date.now(), event: 'gtm.js' });
      const gtm = document.createElement('script');
      gtm.async = true;
      gtm.src = 'https://www.googletagmanager.com/gtm.js?id=GTM-KN9PBXP7';
      document.head.appendChild(gtm);
    };

    const schedule = () => {
      if ('requestIdleCallback' in window) {
        requestIdleCallback(loadScripts, { timeout: 2200 });
      } else {
        setTimeout(loadScripts, 1600);
      }
    };

    window.addEventListener('load', schedule, { once: true });
    ['pointerdown', 'keydown'].forEach(ev => {
      window.addEventListener(ev, loadScripts, { once: true, passive: true });
    });
  }

  /* ========================================================================
     Initialization
     ======================================================================== */
  function initObservers() {
    /* Pre-triggered scroll reveal (never leaves blank gaps on fast phone flicks) */
    const revealEls = document.querySelectorAll('.reveal-hidden');
    if ('IntersectionObserver' in window) {
      const revealObs = new IntersectionObserver((entries, obs) => {
        entries.forEach(entry => {
          if (entry.isIntersecting) {
            entry.target.classList.add('reveal-visible');
            obs.unobserve(entry.target);
          }
        });
      }, { threshold: 0, rootMargin: '0px 0px 260px 0px' });
      revealEls.forEach(el => revealObs.observe(el));
    } else {
      revealEls.forEach(el => el.classList.add('reveal-visible'));
    }

    /* Hide mobile sticky bar on Step 5 Details and on initial Hero before first pick */
    if ('IntersectionObserver' in window) {
      const detailsEl = document.getElementById('step-details');
      if (detailsEl) {
        new IntersectionObserver(entries => {
          state.detailsVisible = entries[0].isIntersecting;
          updateStickyBarVisibility();
        }, { threshold: 0.12 }).observe(detailsEl);
      }
      const heroEl = document.querySelector('#booking-page .hero-card');
      if (heroEl) {
        new IntersectionObserver(entries => {
          state.heroVisible = entries[0].isIntersecting;
          updateStickyBarVisibility();
        }, { threshold: 0.25 }).observe(heroEl);
      }
    }
  }

  function bindEvents() {
    /* Brand click */
    document.getElementById('brand-home-btn')?.addEventListener('click', () => {
      if (state.page === 'booking') {
        const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        window.scrollTo({ top: 0, behavior: reduced ? 'instant' : 'smooth' });
      } else {
        showPage('booking');
      }
    });

    /* Theme toggle */
    document.getElementById('theme-toggle-btn')?.addEventListener('click', () => {
      applyTheme(state.theme === 'dark' ? 'light' : 'dark');
    });

    /* Language switcher */
    document.querySelectorAll('.lang-btn').forEach(btn => {
      btn.addEventListener('click', () => setLanguage(btn.dataset.lang, false));
    });

    /* Navigation tabs (desktop + persistent mobile) */
    document.querySelectorAll('.nav-link').forEach(link => {
      link.addEventListener('click', () => showPage(link.dataset.page));
    });

    /* Back to booking buttons */
    document.querySelectorAll('[data-action="back-booking"]').forEach(btn => {
      btn.addEventListener('click', () => showPage('booking'));
    });

    /* Hero CTAs */
    document.getElementById('hero-start-btn')?.addEventListener('click', () => scrollToSection('booking-form-start'));
    document.getElementById('hero-quick-btn')?.addEventListener('click', () => scrollToSection('step-details'));

    /* Mount accordions */
    document.querySelectorAll('.mount-toggle').forEach(btn => {
      btn.addEventListener('click', () => toggleMountCategory(btn.getAttribute('aria-controls')));
    });

    /* Clickable Live Preview tiles & Mobile Sticky Bar slots */
    document.querySelectorAll('[data-jump-cat]').forEach(btn => {
      btn.addEventListener('click', () => {
        const target = CAT_STEP_IDS[btn.dataset.jumpCat];
        if (target) scrollToSection(target);
      });
    });

    document.getElementById('sticky-cta-btn')?.addEventListener('click', () => scrollToSection('step-details'));

    /* Popups & Calendar */
    dom.ddBtn?.addEventListener('click', toggleDropdown);
    dom.calBtn?.addEventListener('click', toggleCalendar);
    document.getElementById('cal-prev')?.addEventListener('click', () => changeMonth(-1));
    document.getElementById('cal-next')?.addEventListener('click', () => changeMonth(1));

    /* Clear invalid border on input & auto-hide banner */
    ['name', 'phone', 'location', 'email'].forEach(id => {
      document.getElementById(id)?.addEventListener('input', e => {
        if (id === 'email') {
          const v = e.target.value.trim();
          if (!v || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) e.target.classList.remove('is-invalid');
        } else if (e.target.value.trim()) {
          e.target.classList.remove('is-invalid');
        }
        clearErrorIfValid();
      });
    });

    /* Form submit & copy fallback */
    document.getElementById('bookingForm')?.addEventListener('submit', e => {
      e.preventDefault();
      sendToWhatsApp();
    });
    document.getElementById('copy-details-btn')?.addEventListener('click', copyWhatsAppDetails);

    /* Lightbox close */
    document.getElementById('lightbox')?.addEventListener('click', closeLightbox);
    document.getElementById('lightbox-close-btn')?.addEventListener('click', e => {
      e.stopPropagation();
      closeLightbox();
    });
    document.getElementById('lightbox-img')?.addEventListener('click', e => e.stopPropagation());

    /* Fast O(1) outside-click close for open popups */
    window.addEventListener('click', e => {
      const ddOpen = dom.dd && dom.dd.classList.contains('open');
      const calOpen = dom.cal && dom.cal.classList.contains('open');
      if (!ddOpen && !calOpen) return;
      if (ddOpen && !dom.dd.contains(e.target) && !dom.ddBtn.contains(e.target)) closePopups('calendar');
      if (calOpen && !dom.cal.contains(e.target) && !dom.calBtn.contains(e.target)) closePopups('dropdown');
    });

    /* Escape key */
    document.addEventListener('keydown', e => {
      if (e.key !== 'Escape') return;
      const lb = document.getElementById('lightbox');
      if (lb && lb.classList.contains('open')) { closeLightbox(); return; }
      closePopups();
    });

    /* Hash & Back-button navigation */
    const syncHash = (immediate = false) => {
      const raw = (window.location.hash || '').replace('#', '').toLowerCase();
      if (raw === 'gallery') showPage('gallery', false, null, immediate);
      else if (raw === 'contact' || raw === 'about') showPage('about', false, null, immediate);
      else showPage('booking', false, null, immediate);
    };
    window.addEventListener('hashchange', () => syncHash(false));
    window.addEventListener('popstate', () => syncHash(false));
    syncHash(true);
  }

  document.addEventListener('DOMContentLoaded', () => {
    dom = {
      dd: document.getElementById('eventTypeDropdown'),
      ddBtn: document.getElementById('eventTypeTrigger'),
      ddArrow: document.getElementById('dropdownArrow'),
      cal: document.getElementById('customCalendar'),
      calBtn: document.getElementById('dateTrigger')
    };

    initSplash();

    let savedTheme = 'dark';
    try { savedTheme = localStorage.getItem('fbk_theme') || 'dark'; } catch (_) {}
    applyTheme(savedTheme);

    renderCombos();
    renderAllOptions();
    renderEventTypes();
    renderGallery();

    /* Keep collapsed accordion panels non-tabbable until opened */
    ['mount-1pic', 'mount-3in1'].forEach(id => {
      const panel = document.getElementById(id);
      if (panel) panel.inert = true;
    });

    setLanguage(detectInitialLang(), true);
    bindEvents();
    initObservers();
    updateStickyBarVisibility();
    initDeferredAnalytics();

    const isLocalHost = location.hostname === '127.0.0.1' || location.hostname === 'localhost';
    if ('serviceWorker' in navigator && !isLocalHost) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js').catch(() => {});
      });
    }
  });
})();
