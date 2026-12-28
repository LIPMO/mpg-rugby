// Mon Brémus — console d'administration (page /admin).
// JavaScript sans dépendance, servi par le serveur (CSP stricte : aucun script ni style inline).
'use strict';

(() => {
  const KEY_STORAGE = 'bremus.admin';
  const STATUS = { mercato: ['Mercato', 'warn'], season: ['Saison en cours', 'info'], finished: ['Terminée', 'ok'] };
  const ROLE_LABEL = { admin: ['👑 Admin', 'gold'], modo: ['🛡️ Modo', 'info'], membre: ['Membre', ''] };
  const JOURNAL_ICON = { compte: '🧑', connexion: '🔐', admin: '👑', moderation: '🛡️', chat: '💬', ligue: '🏆', mercato: '🔨', journee: '📅', joueurs: '🏉', maj: '⬆️', systeme: '⚙️', erreur: '🟥' };
  const MUTE_CHOICES = [[10, '10 minutes'], [60, '1 heure'], [360, '6 heures'], [1440, '24 heures'], [4320, '3 jours'], [10080, '7 jours'], [43200, '30 jours']];
  const EXAMPLES = {
    players: 'prenom;nom;club;poste;prix\nJean;Dupont;Stade Toulousain;DM;35\nPierre;Martin;Union Bordeaux-Bègles;AIL;28',
    stats: 'journee;prenom;nom;club;minutes;note;essais;transformations;penalites;drops\n1;Jean;Dupont;Stade Toulousain;80;7.5;1;0;0;0\n1;Pierre;Martin;Union Bordeaux-Bègles;65;6;0;0;0;0',
  };
  const IMPORT_INFO = {
    players: {
      title: '📥 Importer des joueurs (CSV)',
      help: 'Colonnes : <code>prenom;nom;club;poste;prix</code> (+ facultatives <code>photo</code> = adresse http(s) d’une image libre de droits, et <code>credit_photo</code>). Postes : PIL, TAL, 2L, 3L, DM, DO, CEN, AIL, ARR. Un joueur existant (même prénom + nom + club) est mis à jour. Séparateur <code>;</code> ou <code>,</code>.',
      cols: ['prenom', 'nom', 'club', 'poste', 'prix'],
    },
    stats: {
      title: '📥 Importer les notes d’une journée (CSV)',
      help: 'Colonnes : <code>journee;prenom;nom;club;minutes;note;essais;transformations;penalites;drops</code>. Un joueur absent du fichier = n’a pas joué. Note sur 10.',
      cols: ['journee', 'prenom', 'nom', 'club', 'minutes', 'note', 'essais', 'transformations', 'penalites', 'drops'],
    },
  };
  const SECTIONS = {
    tableau: { title: 'Tableau de bord', sub: 'Le pouls du comptoir, en direct' },
    utilisateurs: { title: 'Utilisateurs', sub: 'Tous les comptes du serveur : rôles, sanctions, fiches complètes' },
    chat: { title: 'Chat & modération', sub: 'Salon général, ligues, signalements et filtres' },
    top14: { title: 'Top 14 en direct', sub: 'Effectifs, calendrier et scores réels, mis à jour tout seuls' },
    joueurs: { title: 'Joueurs du Top 14', sub: 'La base des joueurs, leurs photos et leurs prix' },
    ligues: { title: 'Ligues', sub: 'Les ligues privées et leurs managers' },
    journees: { title: 'Journées & notes', sub: 'Calendrier, notes des matchs et calcul des scores' },
    journal: { title: 'Journal', sub: 'Tout ce qui se passe sur le serveur, au même endroit' },
    base: { title: 'Base de données', sub: 'Lecture de toutes les tables (sans les secrets) et sauvegardes' },
    serveur: { title: 'Mises à jour & serveur', sub: 'Version, mise à jour depuis GitHub, redémarrage et santé' },
    reglages: { title: 'Réglages', sub: 'Maintenance, annonce, rôles et permissions' },
  };

  let key = sessionStorage.getItem(KEY_STORAGE) || '';
  const state = {
    tab: 'tableau',
    positions: [],
    perms: null,
    stats: null,
    users: { page: 1 },
    drawerId: null,
    chat: { view: 'messages', room: 'all', page: 1, userId: null, userName: null, reportStatus: 'open', words: [] },
    players: { page: 1, rows: [], clubs: null },
    leagues: { overview: null, id: null },
    days: { view: 'journees', gameweeks: null, stats: [] },
    journal: { page: 1, type: '', userId: null, userName: null, rows: [] },
    db: { table: null, page: 1, sort: '', dir: 'desc', tables: [] },
    imports: { players: null, stats: null },
    fillTimer: null,
    majTimer: null,
    heartbeat: null,
  };

  // ---------------------------------------------------------------- Utilitaires
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const fmtDate = (iso) => (iso ? new Date(iso).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');
  const fmtDateTime = (iso) => (iso ? new Date(iso).toLocaleString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');
  const fmtBytes = (n) => (n == null ? '—' : n < 1024 ? `${n} o` : n < 1048576 ? `${(n / 1024).toFixed(1)} Ko` : n < 1073741824 ? `${(n / 1048576).toFixed(1)} Mo` : `${(n / 1073741824).toFixed(2)} Go`);
  const fmtNum = (n) => Number(n || 0).toLocaleString('fr-FR');
  const plural = (n, word, pl) => `${fmtNum(n)} ${n > 1 ? pl || `${word}s` : word}`;
  const shortSha = (s) => (s ? String(s).slice(0, 7) : '—');
  function fmtDuration(s) {
    s = Math.max(0, Math.round(s));
    const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
    return d ? `${d} j ${h} h` : h ? `${h} h ${m} min` : m ? `${m} min ${s % 60} s` : `${s} s`;
  }
  function ago(iso) {
    if (!iso) return 'jamais';
    const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
    if (s < 45) return 'à l’instant';
    if (s < 3600) return `il y a ${Math.max(1, Math.floor(s / 60))} min`;
    if (s < 86400) return `il y a ${Math.floor(s / 3600)} h`;
    if (s < 30 * 86400) return `il y a ${Math.floor(s / 86400)} j`;
    return fmtDate(iso);
  }
  function until(iso) {
    if (!iso) return '';
    const s = Math.round((new Date(iso).getTime() - Date.now()) / 1000);
    return s <= 0 ? 'terminé' : `encore ${fmtDuration(s)}`;
  }
  function toLocalInput(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }
  function debounce(fn, ms = 250) {
    let t;
    return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
  }
  const badge = (label, kind = '') => `<span class="badge ${kind}">${esc(label)}</span>`;
  const roleBadge = (role) => { const [l, k] = ROLE_LABEL[role] || ROLE_LABEL.membre; return role && role !== 'membre' ? badge(l, k) : ''; };
  const initials = (name) => esc(String(name || '?').replace(/[^\p{L}\p{N}]/gu, '').slice(0, 2).toUpperCase() || '?');
  const avatar = (name, online, big) => `<span class="avatar${big ? ' big' : ''}" aria-hidden="true">${initials(name)}${online != null ? `<span class="dot${online ? ' on' : ''}"></span>` : ''}</span>`;
  const seg = (action, items, current, attrs = '') =>
    `<div class="seg" role="group" ${attrs}>${items.map(([v, l]) => `<button type="button" data-action="${action}" data-value="${esc(v)}" aria-pressed="${String(v) === String(current)}">${l}</button>`).join('')}</div>`;

  function toast(msg, ok = true) {
    const box = $('#toasts');
    const t = document.createElement('div');
    t.className = `toast ${ok ? 'ok' : 'bad'}`;
    t.setAttribute('role', ok ? 'status' : 'alert');
    t.innerHTML = `<span aria-hidden="true">${ok ? '✅' : '⚠️'}</span><span>${esc(msg)}</span>`;
    box.appendChild(t);
    while (box.children.length > 4) box.firstChild.remove();
    setTimeout(() => { t.classList.add('leaving'); setTimeout(() => t.remove(), 260); }, ok ? 3800 : 8000);
  }

  /**
   * Boîte de dialogue. Options : title, text, html, ok, danger, input (placeholder), value,
   * requireText (texte à recopier), cancel (false = pas d'annulation), read (fonction qui lit le contenu).
   * Renvoie la valeur lue (ou true) si confirmé, null sinon.
   */
  function dialog(opts) {
    const d = $('#dialog');
    $('#dialog-title').textContent = opts.title || 'Confirmer';
    $('#dialog-text').textContent = opts.text || '';
    $('#dialog-text').hidden = !opts.text;
    $('#dialog-extra').innerHTML = opts.html || '';
    const input = $('#dialog-input');
    const okBtn = $('#dialog-ok');
    const cancelBtn = $('#dialog-cancel');
    input.hidden = !(opts.input || opts.requireText);
    input.value = opts.value || '';
    input.type = opts.inputType || 'text';
    input.placeholder = opts.requireText ? `Tape ${opts.requireText}` : opts.input || '';
    input.setAttribute('aria-label', input.placeholder);
    okBtn.textContent = opts.ok || 'Confirmer';
    okBtn.className = opts.danger ? 'danger' : '';
    cancelBtn.hidden = opts.cancel === false;
    const check = () => { okBtn.disabled = !!opts.requireText && input.value.trim() !== opts.requireText; };
    input.oninput = check;
    check();
    return new Promise((resolve) => {
      d.onclose = () => {
        if (d.returnValue !== 'ok') return resolve(null);
        const v = input.value.trim();
        if (opts.read) return resolve(opts.read(v));
        resolve(opts.input || opts.requireText ? v : true);
      };
      d.returnValue = '';
      d.showModal();
      const first = $('input:not([type=hidden]), select', $('#dialog-extra'));
      (first || (input.hidden ? (opts.cancel === false ? okBtn : cancelBtn) : input)).focus();
    });
  }

  async function api(method, path, body) {
    const res = await fetch('/api/admin' + path, {
      method,
      headers: { 'x-admin-key': key, ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      cache: 'no-store',
    });
    const json = await res.json().catch(() => ({}));
    if (res.status === 401) {
      logout();
      throw new Error('Clé admin refusée : reconnecte-toi');
    }
    if (!res.ok) throw new Error(json.error || json.message || `Erreur ${res.status}`);
    return json;
  }

  async function act(fn, success) {
    try {
      const r = await fn();
      if (success) toast(typeof success === 'function' ? success(r) : success);
      return r ?? true;
    } catch (e) {
      toast(e.message, false);
      return undefined;
    }
  }

  function pager(el, data, onPage) {
    if (!el) return;
    const pages = Math.max(1, Math.ceil(data.total / data.pageSize));
    el.innerHTML = `<span>${plural(data.total, 'résultat')} · page ${data.page}/${pages}</span>
      <button class="secondary sm" data-page="${data.page - 1}" ${data.page <= 1 ? 'disabled' : ''} aria-label="Page précédente">‹</button>
      <button class="secondary sm" data-page="${data.page + 1}" ${data.page >= pages ? 'disabled' : ''} aria-label="Page suivante">›</button>`;
    el.onclick = (e) => {
      const b = e.target.closest('[data-page]');
      if (b && !b.disabled) onPage(Number(b.dataset.page));
    };
  }

  async function downloadFile(path, fallbackName) {
    const res = await fetch('/api/admin' + path, { headers: { 'x-admin-key': key }, cache: 'no-store' });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `Erreur ${res.status}`);
    const name = /filename="([^"]+)"/.exec(res.headers.get('content-disposition') || '')?.[1] || fallbackName;
    saveBlob(await res.blob(), name);
    return name;
  }
  function saveBlob(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
  function readAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = () => reject(new Error('Lecture du fichier impossible'));
      r.readAsDataURL(file);
    });
  }

  // ---------------------------------------------------------------- Graphiques SVG
  const NS = 'http://www.w3.org/2000/svg';
  function svgEl(tag, attrs, parent) {
    const el = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    if (parent) parent.appendChild(el);
    return el;
  }
  /** Histogramme (empilé si plusieurs séries) : data = [{ day, ...valeurs }], series = [{ key, color, label }]. */
  function barChart(container, data, series, unit) {
    if (!container) return;
    const W = 640, H = 190, top = 14, bottom = 24, left = 30, right = 6;
    const totals = data.map((d) => series.reduce((s, x) => s + (d[x.key] || 0), 0));
    const max = Math.max(1, ...totals);
    const niceMax = max <= 4 ? max : Math.ceil(max / 4) * 4;
    const plotH = H - top - bottom;
    const step = (W - left - right) / data.length;
    const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img' });
    svgEl('title', {}, svg).textContent = `${plural(totals.reduce((a, b) => a + b, 0), unit)} sur ${data.length} jours`;
    const defs = svgEl('defs', {}, svg);
    for (const s of series) {
      const g = svgEl('linearGradient', { id: `g-${s.key}-${container.id}`, x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
      svgEl('stop', { offset: '0%', 'stop-color': s.color, 'stop-opacity': 1 }, g);
      svgEl('stop', { offset: '100%', 'stop-color': s.color, 'stop-opacity': 0.55 }, g);
    }
    for (let i = 0; i <= 4; i++) {
      const v = (niceMax / 4) * i;
      const y = top + plotH - (v / niceMax) * plotH;
      svgEl('line', { x1: left, x2: W - right, y1: y, y2: y, class: 'grid-line' }, svg);
      if (Number.isInteger(v)) svgEl('text', { x: left - 6, y: y + 3, 'text-anchor': 'end', class: 'axis' }, svg).textContent = v;
    }
    data.forEach((d, i) => {
      let acc = 0;
      const x = left + i * step + step * 0.16;
      const w = Math.max(2, step * 0.68);
      for (const s of series) {
        const v = d[s.key] || 0;
        if (!v) continue;
        const h = (v / niceMax) * plotH;
        const y = top + plotH - ((acc + v) / niceMax) * plotH;
        const r = svgEl('rect', { x, y, width: w, height: Math.max(1, h), rx: Math.min(4, w / 2), fill: `url(#g-${s.key}-${container.id})`, class: 'bar' }, svg);
        svgEl('title', {}, r).textContent = `${new Date(d.day).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })} : ${v} ${s.label || unit}`;
        acc += v;
      }
      if (i % 5 === 0 || i === data.length - 1) {
        svgEl('text', { x: x + w / 2, y: H - 6, 'text-anchor': 'middle', class: 'axis' }, svg).textContent = new Date(d.day).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
      }
    });
    container.replaceChildren(svg);
    if (series.length > 1) {
      const lg = document.createElement('div');
      lg.className = 'legend';
      lg.innerHTML = series.map((s) => `<span><i style-color="${esc(s.color)}"></i>${esc(s.label)}</span>`).join('');
      for (const i of $$('i[style-color]', lg)) { i.style.background = i.getAttribute('style-color'); i.removeAttribute('style-color'); }
      container.appendChild(lg);
    }
  }
  function ringChart(container, value, total, label) {
    if (!container) return;
    const pct = total ? value / total : 0;
    const R = 42, C = 2 * Math.PI * R;
    const svg = svgEl('svg', { viewBox: '0 0 110 110', role: 'img' });
    svgEl('title', {}, svg).textContent = `${Math.round(pct * 100)} % ${label}`;
    svgEl('circle', { cx: 55, cy: 55, r: R, fill: 'none', stroke: 'rgba(255,240,220,0.1)', 'stroke-width': 12 }, svg);
    svgEl('circle', { cx: 55, cy: 55, r: R, fill: 'none', stroke: '#f5a524', 'stroke-width': 12, 'stroke-linecap': 'round', 'stroke-dasharray': `${C * pct} ${C}`, transform: 'rotate(-90 55 55)' }, svg);
    const t = svgEl('text', { x: 55, y: 61, 'text-anchor': 'middle', fill: '#fbf1e3', 'font-size': 20, 'font-weight': 800 }, svg);
    t.textContent = `${Math.round(pct * 100)}%`;
    container.replaceChildren(svg);
  }

  // ---------------------------------------------------------------- Connexion
  async function connect(k) {
    key = k;
    try {
      const res = await fetch('/api/admin/server', { headers: { 'x-admin-key': key }, cache: 'no-store' });
      if (!res.ok) throw new Error(res.status === 401 ? 'Clé admin invalide' : `Erreur ${res.status}`);
      sessionStorage.setItem(KEY_STORAGE, key);
      $('#login').hidden = true;
      $('#app').hidden = false;
      await loadCommon();
      openTab(location.hash.slice(1) || 'tableau');
      startHeartbeat();
    } catch (e) {
      key = '';
      sessionStorage.removeItem(KEY_STORAGE);
      $('#login').hidden = false;
      $('#app').hidden = true;
      toast(e.message, false);
    }
  }
  function logout() {
    sessionStorage.removeItem(KEY_STORAGE);
    key = '';
    clearInterval(state.heartbeat);
    closeDrawer();
    $('#app').hidden = true;
    $('#login').hidden = false;
    $('#key').value = '';
    $('#key').focus();
  }

  async function loadCommon() {
    const [rules, perms] = await Promise.all([
      fetch('/api/rules').then((r) => r.json()).catch(() => ({ positions: [] })),
      api('GET', '/permissions').catch(() => null),
    ]);
    state.positions = rules.positions || [];
    state.perms = perms;
    await heartbeat();
  }

  function startHeartbeat() {
    clearInterval(state.heartbeat);
    state.heartbeat = setInterval(() => { if (!document.hidden) heartbeat(); }, 30000);
  }
  async function heartbeat() {
    const [stats, server, ann] = await Promise.all([
      api('GET', '/statistiques').catch(() => null),
      api('GET', '/server').catch(() => null),
      fetch('/api/announcement').then((r) => r.json()).catch(() => null),
    ]);
    if (stats) {
      state.stats = stats;
      $('#live-pill').hidden = false;
      $('#live-count').textContent = fmtNum(stats.online);
      const nr = $('#nav-reports');
      nr.hidden = !stats.reportsOpen;
      nr.textContent = stats.reportsOpen;
      const no = $('#nav-online');
      no.hidden = !stats.online;
      no.textContent = stats.online;
      no.className = 'count green';
    }
    if (server) {
      $('#foot-version').textContent = `Version ${server.version}`;
      $('#foot-uptime').textContent = `En ligne depuis ${fmtDuration(server.uptimeSeconds)}`;
    }
    $('#maint-pill').hidden = !ann?.maintenance;
    if (state.tab === 'tableau' && stats) act(loadDashboard);
  }

  // ---------------------------------------------------------------- Navigation
  const LOADERS = {
    tableau: loadDashboard,
    utilisateurs: loadUsers,
    chat: loadChat,
    top14: loadTop14,
    joueurs: loadPlayers,
    ligues: loadLeagues,
    journees: loadDays,
    journal: loadJournal,
    base: loadDb,
    serveur: loadServer,
    reglages: loadSettings,
  };
  const RENDERERS = {
    tableau: renderDashboardShell,
    utilisateurs: renderUsersShell,
    chat: renderChatShell,
    top14: renderTop14Shell,
    joueurs: renderPlayersShell,
    ligues: renderLeaguesShell,
    journees: renderDaysShell,
    journal: renderJournalShell,
    base: renderDbShell,
    serveur: renderServerShell,
    reglages: renderSettingsShell,
  };
  function openTab(name) {
    if (!LOADERS[name]) name = 'tableau';
    state.tab = name;
    if (location.hash.slice(1) !== name) history.replaceState(null, '', `#${name}`);
    for (const b of $$('.nav')) {
      if (b.dataset.tab === name) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    }
    for (const p of $$('.panel')) p.hidden = p.id !== `tab-${name}`;
    const panel = $(`#tab-${name}`);
    if (!panel.dataset.ready) {
      panel.innerHTML = RENDERERS[name]();
      panel.dataset.ready = '1';
    }
    $('#page-title').textContent = SECTIONS[name].title;
    $('#page-sub').textContent = SECTIONS[name].sub;
    document.title = `${SECTIONS[name].title} — Admin Mon Brémus`;
    $('#sidebar').classList.remove('open');
    window.scrollTo({ top: 0 });
    act(LOADERS[name]);
  }
  function refresh() {
    act(LOADERS[state.tab]);
    heartbeat();
    if (state.drawerId) act(() => openUser(state.drawerId));
  }

  // ================================================================ Tableau de bord
  function renderDashboardShell() {
    return `
      <div id="dash-notices"></div>
      <div class="kpis" id="dash-kpis"></div>
      <div class="grid grid-2">
        <div class="card"><div class="card-head"><h2>🧑 Inscriptions</h2><span class="chart-total" id="c-signups-total"></span></div><div id="c-signups"></div></div>
        <div class="card"><div class="card-head"><h2>💬 Messages par jour</h2><span class="chart-total" id="c-messages-total"></span></div><div id="c-messages"></div></div>
      </div>
      <div class="grid grid-3" style-gap>
        <div class="card"><div class="card-head"><h2>🔐 Connexions</h2><span class="chart-total" id="c-logins-total"></span></div><div id="c-logins"></div></div>
        <div class="card"><div class="card-head"><h2>🗣️ Les plus bavards (7 j)</h2></div><div id="dash-chatters" class="bars-h"></div></div>
        <div class="card"><div class="card-head"><h2>📷 Photos des joueurs</h2></div><div class="ring"><div id="c-photos"></div><div id="dash-photos"></div></div></div>
      </div>
      <div class="card">
        <h2>🍺 Le week-end type</h2>
        <p class="muted">1) <b>Journées &amp; notes</b> : mets la date du premier coup d’envoi (les compos se verrouillent à cette heure). 2) Après les matchs, saisis ou importe les notes. 3) Clique « Calculer » : tous les matchs de toutes les ligues sont calculés, les managers reçoivent leurs résultats.</p>
      </div>`;
  }
  async function loadDashboard() {
    const [d, s, server, chat] = await Promise.all([
      api('GET', '/dashboard'),
      state.stats ? Promise.resolve(state.stats) : api('GET', '/statistiques'),
      api('GET', '/server'),
      api('GET', '/chat/settings').catch(() => null),
    ]);
    if (!$('#dash-kpis')) return;
    const gw = d.currentGameweek;
    const kpi = (icon, label, value, sub, cls = '', subCls = '') =>
      `<div class="kpi ${cls}"><div class="label"><span aria-hidden="true">${icon}</span>${esc(label)}</div><div class="value${typeof value === 'string' && value.length > 6 ? ' text' : ''}">${esc(value)}</div><div class="sub ${subCls}">${esc(sub)}</div></div>`;
    $('#dash-kpis').innerHTML = [
      kpi('🟢', 'En ligne maintenant', fmtNum(s.online), `${fmtNum(s.active24h)} actifs sur 24 h`, 'green'),
      kpi('🧑‍🤝‍🧑', 'Comptes', fmtNum(s.accounts), d.newUsers7d ? `+${d.newUsers7d} cette semaine` : 'aucune inscription cette semaine', 'accent', d.newUsers7d ? 'up' : ''),
      kpi('🔥', 'Actifs (7 j)', fmtNum(s.active7d), s.accounts ? `${Math.round((100 * s.active7d) / s.accounts)} % des comptes` : ''),
      kpi('🏆', 'Ligues', fmtNum(s.leagues), `${s.leaguesActive} en cours`),
      kpi('💬', 'Messages', fmtNum(s.generalMessages + s.leagueMessages), `${fmtNum(s.generalMessages)} au général · ${fmtNum(s.directMessages)} privés`),
      kpi('🔨', 'Enchères', fmtNum(s.bids), `${fmtNum(s.bidsPending)} en attente`),
      kpi('🏉', 'Joueurs', fmtNum(s.players), `${fmtNum(s.playersWithPhoto)} avec photo`),
      kpi('🚩', 'Signalements', fmtNum(s.reportsOpen), s.reportsOpen ? 'à traiter' : 'rien à signaler', s.reportsOpen ? 'red' : ''),
      kpi('🖥️', 'Serveur', server.version, `en ligne depuis ${fmtDuration(server.uptimeSeconds)}`),
      kpi('📅', 'Journée en cours', gw ? gw.label : 'Aucune', gw ? `compos verrouillées le ${fmtDateTime(gw.first_kickoff)}` : 'ajoute une journée'),
    ].join('');
    const notices = [];
    if (d.maintenance?.active) notices.push(`<div class="notice bad">🛠️ <b>Mode maintenance actif</b> depuis ${esc(fmtDateTime(d.maintenance.since))} : l’appli est fermée aux joueurs. <a href="#reglages">Le désactiver</a></div>`);
    if (s.reportsOpen) notices.push(`<div class="notice warn">🚩 <b>${plural(s.reportsOpen, 'signalement')} en attente.</b> <a href="#chat" data-action="goto-reports">Les traiter</a></div>`);
    if (chat?.generalClosed) notices.push(`<div class="notice warn">🔒 Le salon général est <b>fermé</b>. <a href="#chat" data-action="goto-chat-settings">Le rouvrir</a></div>`);
    if (chat?.slowModeSeconds) notices.push(`<div class="notice info">🐢 Mode lent actif au salon général : un message toutes les ${chat.slowModeSeconds} s.</div>`);
    if (d.announcement) notices.push(`<div class="notice ${d.announcement.level === 'alerte' ? 'bad' : 'info'}">📣 Annonce en ligne : « ${esc(d.announcement.message)} »${d.announcement.endsAt ? ` (jusqu’au ${esc(fmtDateTime(d.announcement.endsAt))})` : ''}</div>`);
    if (s.suspended) notices.push(`<div class="notice">⛔ ${plural(s.suspended, 'compte suspendu', 'comptes suspendus')} · 🔇 ${plural(s.muted, 'compte en sourdine', 'comptes en sourdine')}</div>`);
    $('#dash-notices').innerHTML = notices.join('');
    barChart($('#c-signups'), s.signupsPerDay, [{ key: 'n', color: '#ffcf7a', label: 'inscriptions' }], 'inscription');
    barChart($('#c-messages'), s.messagesPerDay, [{ key: 'general', color: '#f5a524', label: 'Salon général' }, { key: 'leagues', color: '#4ade80', label: 'Ligues' }], 'message');
    barChart($('#c-logins'), s.loginsPerDay, [{ key: 'n', color: '#e8a0a0', label: 'connexions' }], 'connexion');
    const sum = (arr) => arr.reduce((a, x) => a + x.n, 0);
    $('#c-signups-total').innerHTML = `<b>${sum(s.signupsPerDay)}</b> sur 30 jours`;
    $('#c-messages-total').innerHTML = `<b>${sum(s.messagesPerDay)}</b> sur 30 jours`;
    $('#c-logins-total').innerHTML = `<b>${sum(s.loginsPerDay)}</b> sur 30 jours`;
    const top = s.topChatters || [];
    const maxN = Math.max(1, ...top.map((x) => x.n));
    $('#dash-chatters').innerHTML = top.length
      ? top.map((x) => `<div class="item"><a href="#utilisateurs" data-action="user-open" data-id="${x.id}">${esc(x.username)}</a><div class="track"><div class="fill" data-w="${Math.round((100 * x.n) / maxN)}"></div></div><span class="right">${x.n}</span></div>`).join('')
      : '<p class="muted">Personne n’a encore parlé au salon général cette semaine.</p>';
    for (const f of $$('#dash-chatters .fill')) f.style.width = `${f.dataset.w}%`;
    ringChart($('#c-photos'), s.playersWithPhoto, s.players, 'des joueurs ont une photo');
    $('#dash-photos').innerHTML = `<p><b>${fmtNum(s.playersWithPhoto)}</b> / ${fmtNum(s.players)} joueurs ont une photo.</p>${s.players > s.playersWithPhoto ? '<button class="secondary sm" data-action="goto-photos">📷 Remplir les manquantes</button>' : ''}`;
  }

  // ================================================================ Utilisateurs
  function renderUsersShell() {
    return `
      <div class="card">
        <div class="card-head"><h2>Tous les comptes</h2><span class="muted" id="users-count"></span></div>
        <form class="toolbar" id="users-filters" data-filter="users">
          <input type="search" name="q" placeholder="Rechercher un pseudo…" aria-label="Rechercher un compte">
          <select name="filter" aria-label="Filtrer">
            <option value="all">Tous</option><option value="online">🟢 En ligne</option><option value="active">Actifs (non suspendus)</option>
            <option value="staff">🛡️ Équipe (admin, modos, permissions)</option><option value="muted">🔇 En sourdine</option>
            <option value="suspended">⛔ Suspendus</option><option value="provisional">🔑 Mot de passe provisoire</option><option value="inactive">😴 Absents depuis 30 j</option>
          </select>
          <select name="sort" aria-label="Trier par">
            <option value="created_at">Inscription</option><option value="last_seen_at">Dernière visite</option><option value="username">Pseudo</option>
            <option value="leagues">Ligues</option><option value="messages">Messages</option>
          </select>
          <select name="dir" aria-label="Ordre"><option value="desc">↓ Décroissant</option><option value="asc">↑ Croissant</option></select>
        </form>
        <div class="table-wrap"><table>
          <thead><tr><th>Utilisateur</th><th>État</th><th class="right">Ligues</th><th class="right hide-sm">Messages</th><th class="hide-sm">Inscrit</th><th class="hide-sm">Vu</th><th></th></tr></thead>
          <tbody id="users"></tbody>
        </table></div>
        <div class="pager" id="users-pager"></div>
      </div>
      <div class="notice info">💡 Pas d’e-mail dans Mon Brémus : un pote a oublié son mot de passe ? Ouvre sa fiche, « Mot de passe provisoire », puis envoie-le lui (SMS, WhatsApp…).</div>`;
  }
  async function loadUsers() {
    const form = $('#users-filters');
    if (!form) return;
    const f = new FormData(form);
    const qs = new URLSearchParams({ q: f.get('q') || '', filter: f.get('filter'), sort: f.get('sort'), dir: f.get('dir'), page: state.users.page, pageSize: 25 });
    const data = await api('GET', `/accounts?${qs}`);
    $('#users-count').textContent = plural(data.total, 'compte');
    $('#users').innerHTML =
      data.rows
        .map((u) => {
          const muted = u.muted_until && new Date(u.muted_until) > new Date();
          const st = [
            u.suspended ? badge('⛔ Suspendu', 'bad') : badge('Actif', 'ok'),
            muted ? badge('🔇 Sourdine', 'warn') : '',
            u.must_change_password ? badge('🔑 Provisoire', 'warn') : '',
          ].join(' ');
          return `<tr class="clickable" data-action="user-open" data-id="${u.id}">
            <td><div class="user-cell">${avatar(u.username, !!u.online)}<div><b>${esc(u.username)}</b> ${roleBadge(u.role)}<div class="faint small">#${u.id}</div></div></div></td>
            <td>${st}</td>
            <td class="right">${u.leagues}</td>
            <td class="right hide-sm">${fmtNum(u.messages)}</td>
            <td class="hide-sm nowrap">${esc(fmtDate(u.created_at))}</td>
            <td class="hide-sm nowrap" title="${esc(fmtDateTime(u.last_seen_at))}">${u.online ? '<span class="ok-text">en ligne</span>' : esc(ago(u.last_seen_at))}</td>
            <td class="actions"><button class="secondary sm" data-action="user-open" data-id="${u.id}">Fiche ›</button></td></tr>`;
        })
        .join('') || '<tr><td colspan="7" class="empty">Aucun compte ne correspond.</td></tr>';
    pager($('#users-pager'), data, (p) => { state.users.page = p; act(loadUsers); });
  }

  // ---------------------------------------------------------------- Fiche utilisateur (tiroir)
  function closeDrawer() {
    state.drawerId = null;
    $('#drawer').hidden = true;
    $('#drawer-back').hidden = true;
  }
  async function openUser(id) {
    const data = await api('GET', `/users/${id}/full`);
    state.drawerId = id;
    state.drawerData = data;
    $('#drawer').innerHTML = renderUserCard(data);
    $('#drawer').hidden = false;
    $('#drawer-back').hidden = false;
  }
  function renderPermEditor(user) {
    const p = state.perms;
    if (!p) return '<p class="muted">Catalogue des permissions indisponible.</p>';
    const role = state.roleDraft || user.role;
    const inherited = new Set(p.roleDefaults[role] || []);
    const extra = new Set(user.extraPermissions || []);
    return `
      <div class="row">${seg('role-pick', p.roles.map((r) => [r, (ROLE_LABEL[r] || [r])[0]]), role)}</div>
      <div class="perm-grid" id="perm-grid" style-top>
        ${Object.entries(p.permissions)
          .map(([k, label]) => {
            const inh = inherited.has(k);
            return `<label class="perm${inh ? ' inherited' : ''}"><input type="checkbox" name="perm" value="${esc(k)}" ${inh || extra.has(k) ? 'checked' : ''} ${inh ? 'disabled' : ''}><span><b>${esc(k)}</b><small>${esc(label)}${inh ? ' · inclus dans le rôle' : ''}</small></span></label>`;
          })
          .join('')}
      </div>
      <div class="row"><span class="grow"></span><button data-action="role-save" data-id="${user.id}">Enregistrer le rôle</button></div>`;
  }
  function renderUserCard(d) {
    const u = d.user;
    state.roleDraft = null;
    const st = d.stats || {};
    const muted = !!u.mutedUntil;
    return `
      <div class="row"><span class="grow"></span><button class="ghost sm" data-action="drawer-close" aria-label="Fermer la fiche">✕ Fermer</button></div>
      <div class="profile-head">
        ${avatar(u.username, u.online, true)}
        <div class="grow">
          <h2>${esc(u.username)} ${roleBadge(u.role)}</h2>
          <div class="muted small">#${u.id} · inscrit le ${esc(fmtDate(u.createdAt))} · ${u.online ? '<span class="ok-text">en ligne</span>' : `vu ${esc(ago(u.lastSeen))}`}</div>
          <div class="row" style-top>
            ${u.suspended ? badge(`⛔ Suspendu${u.suspendedReason ? ` : ${u.suspendedReason}` : ''}`, 'bad') : badge('Actif', 'ok')}
            ${muted ? badge(`🔇 Sourdine (${until(u.mutedUntil)})${u.mutedReason ? ` — ${u.mutedReason}` : ''}`, 'warn') : ''}
            ${u.mustChangePassword ? badge('🔑 Mot de passe provisoire', 'warn') : ''}
          </div>
        </div>
      </div>
      <div class="section">
        <div class="mini-stats">
          <div><b>${st.leagues ?? 0}</b><span>ligues</span></div>
          <div><b>${st.wins ?? 0}-${st.draws ?? 0}-${st.losses ?? 0}</b><span>V-N-D</span></div>
          <div><b>${st.points ?? 0}</b><span>points</span></div>
          <div><b>${st.titles ?? 0}</b><span>titres 🏆</span></div>
          <div><b>${fmtNum(st.messages ?? 0)}</b><span>messages</span></div>
          <div><b>${d.social.friends}</b><span>amis</span></div>
          <div><b>${d.social.reportsAgainst}</b><span>signalé</span></div>
          <div><b>${d.social.blockedBy}</b><span>bloqué par</span></div>
        </div>
      </div>
      <div class="section">
        <h3>Actions</h3>
        <div class="row">
          <button class="secondary sm" data-action="u-reset" data-id="${u.id}" data-name="${esc(u.username)}">🔑 Mot de passe provisoire</button>
          ${muted
            ? `<button class="ok sm" data-action="u-unmute" data-id="${u.id}" data-name="${esc(u.username)}">🔊 Lever la sourdine</button>`
            : `<button class="warn sm" data-action="u-mute" data-id="${u.id}" data-name="${esc(u.username)}">🔇 Sourdine</button>`}
          ${u.suspended
            ? `<button class="ok sm" data-action="u-suspend" data-on="0" data-id="${u.id}" data-name="${esc(u.username)}">Réactiver</button>`
            : `<button class="warn sm" data-action="u-suspend" data-on="1" data-id="${u.id}" data-name="${esc(u.username)}">⛔ Suspendre</button>`}
          <button class="secondary sm" data-action="u-logout" data-id="${u.id}" data-name="${esc(u.username)}">🚪 Déconnecter partout</button>
          <button class="danger sm" data-action="u-delete" data-id="${u.id}" data-name="${esc(u.username)}">🗑️ Supprimer</button>
        </div>
        <div class="row">
          <button class="ghost sm" data-action="u-chat" data-id="${u.id}" data-name="${esc(u.username)}">💬 Tous ses messages</button>
          <button class="ghost sm" data-action="u-journal" data-id="${u.id}" data-name="${esc(u.username)}">📜 Son journal complet</button>
        </div>
      </div>
      <div class="section">
        <h3>Rôle et permissions</h3>
        <p class="muted small">Un modo agit depuis l’appli avec son propre compte. Les permissions en plus s’ajoutent à celles du rôle.</p>
        <div id="perm-editor">${renderPermEditor(u)}</div>
      </div>
      <div class="section">
        <h3>Ligues (${d.leagues.length})</h3>
        ${d.leagues.length
          ? `<div class="table-wrap"><table><thead><tr><th>Ligue</th><th>Équipe</th><th class="right">Effectif</th><th class="right">Budget</th></tr></thead><tbody>${d.leagues
              .map((l) => `<tr class="clickable" data-action="league-goto" data-id="${l.id}"><td><b>${esc(l.name)}</b> ${badge((STATUS[l.status] || [l.status])[0], (STATUS[l.status] || [])[1])} ${l.owner ? badge('👑', 'gold') : ''}</td><td>${esc(l.team)}</td><td class="right">${l.roster}</td><td class="right">${l.budget} M€</td></tr>`)
              .join('')}</tbody></table></div>`
          : '<p class="muted">Dans aucune ligue pour l’instant.</p>'}
      </div>
      <div class="section">
        <h3>Messages récents</h3>
        <div class="chat-list">${d.recentMessages.length
          ? d.recentMessages.map((m) => `<div class="bubble${m.deleted ? ' deleted' : ''}"><span aria-hidden="true">${m.room === 'general' ? '🍻' : '🏆'}</span><div><div class="meta">${m.room === 'general' ? badge('Salon général', 'warn') : badge(m.league, 'info')}<span>${esc(fmtDateTime(m.createdAt))}</span>${m.deleted ? badge('supprimé', 'bad') : ''}</div><div class="text">${esc(m.text || '')}</div></div>${m.deleted ? '<span></span>' : `<button class="danger sm icon" data-action="${m.room === 'general' ? 'msg-del-general' : 'msg-del-league'}" data-id="${m.id}" aria-label="Supprimer ce message" title="Supprimer">🗑️</button>`}</div>`).join('')
          : '<p class="muted">Aucun message.</p>'}</div>
      </div>
      <div class="section">
        <h3>Vie sociale</h3>
        <dl class="kv">
          <dt>Messages privés</dt><dd>${d.social.dmSent} envoyés · ${d.social.dmReceived} reçus <span class="faint small">(contenu privé, jamais affiché)</span></dd>
          <dt>Blocages</dt><dd>bloque ${plural(d.social.blocks, 'compte')} · bloqué par ${d.social.blockedBy}</dd>
          <dt>Signalements</dt><dd>${d.social.reportsMade} faits · ${d.social.reportsAgainst} reçus</dd>
          <dt>CGU acceptées</dt><dd>${esc(fmtDateTime(u.acceptedTermsAt))}</dd>
        </dl>
      </div>
      <div class="section">
        <h3>Journal</h3>
        ${renderTimeline(d.journal)}
      </div>`;
  }
  function renderTimeline(rows) {
    if (!rows?.length) return '<p class="muted">Rien pour l’instant.</p>';
    return `<div class="timeline">${rows
      .map((r) => `<div class="ev"><span class="type-dot ${esc(r.type)}" aria-hidden="true"></span><div><b>${esc(r.action)}</b>${r.target ? ` · ${esc(r.target)}` : ''}<div class="t">${esc(fmtDateTime(r.created_at))} · ${esc(r.actor_name || r.actor_type)}${r.ip ? ` · ${esc(r.ip)}` : ''}</div>${r.details ? `<code class="small">${esc(r.details)}</code>` : ''}</div></div>`)
      .join('')}</div>`;
  }
  async function reloadAfterUserChange(id) {
    if (state.drawerId === id) await act(() => openUser(id));
    if (state.tab === 'utilisateurs') act(loadUsers);
  }

  // ================================================================ Chat & modération
  function renderChatShell() {
    return `
      <div class="row" style-bottom>${seg('chat-view', [['messages', '💬 Messages'], ['reports', '🚩 Signalements'], ['settings', '⚙️ Réglages du salon']], state.chat.view, 'id="chat-tabs"')}</div>
      <div id="chat-messages-view" class="card">
        <div class="toolbar">
          ${seg('chat-room', [['all', 'Tous'], ['general', '🍻 Salon général'], ['ligues', '🏆 Ligues']], state.chat.room, 'id="chat-rooms"')}
          <input type="search" id="chat-q" data-filter="chat" placeholder="Chercher un mot, un pseudo…" aria-label="Chercher dans les messages">
          <span id="chat-user-chip"></span>
        </div>
        <div class="chat-list" id="chat-list"></div>
        <div class="pager" id="chat-pager"></div>
      </div>
      <div id="chat-reports-view" class="card" hidden>
        <div class="toolbar">${seg('report-status', [['open', 'À traiter'], ['resolved', 'Traités'], ['dismissed', 'Classés'], ['all', 'Tous']], state.chat.reportStatus, 'id="report-tabs"')}</div>
        <div class="chat-list" id="reports-list"></div>
      </div>
      <div id="chat-settings-view" hidden>
        <form class="card" id="chat-settings" data-form="chat-settings">
          <div class="card-head"><h2>🍻 Salon général</h2></div>
          <label class="switch"><input type="checkbox" name="generalClosed"> Fermer le salon général (lecture seule pour tous sauf l’équipe)</label>
          <div class="form-grid" style-top>
            <label class="field wide">Message affiché quand le salon est fermé<input name="closedMessage" maxlength="300" placeholder="Le salon est fermé pour le moment, reviens plus tard 🍺"></label>
            <label class="field">Mode lent
              <select name="slowModeSeconds">
                <option value="0">Désactivé</option><option value="5">1 message / 5 s</option><option value="10">1 message / 10 s</option>
                <option value="30">1 message / 30 s</option><option value="60">1 message / minute</option><option value="300">1 message / 5 min</option><option value="900">1 message / 15 min</option>
              </select>
            </label>
          </div>
          <div class="card-head" style-top><h2>🧼 Filtre de mots</h2></div>
          <p class="muted small">Les mots sont reconnus sans tenir compte des majuscules ni des accents, mot entier uniquement. S’applique au salon général.</p>
          <div class="row">
            <label class="check"><input type="radio" name="filterMode" value="mask"> Masquer le mot (★★★)</label>
            <label class="check"><input type="radio" name="filterMode" value="block"> Refuser le message</label>
          </div>
          <div class="row" style-top><input id="word-add" placeholder="Ajouter des mots (séparés par des virgules)" aria-label="Ajouter des mots interdits" class="grow"><button type="button" class="secondary" data-action="word-add">Ajouter</button></div>
          <div class="chips" id="words" style-top></div>
          <div class="row" style-top><span class="grow"></span><button type="submit">Enregistrer les réglages</button></div>
        </form>
      </div>`;
  }
  async function loadChat() {
    for (const v of ['messages', 'reports', 'settings']) {
      const el = $(`#chat-${v}-view`);
      if (el) el.hidden = state.chat.view !== v;
    }
    setPressed('#chat-tabs', state.chat.view);
    if (state.chat.view === 'messages') return loadChatMessages();
    if (state.chat.view === 'reports') return loadReports();
    return loadChatSettings();
  }
  function setPressed(sel, value) {
    for (const b of $$(`${sel} button`)) b.setAttribute('aria-pressed', String(b.dataset.value === String(value)));
  }
  async function loadChatMessages() {
    const qs = new URLSearchParams({ room: state.chat.room, page: state.chat.page, pageSize: 40 });
    const q = $('#chat-q')?.value.trim();
    if (q) qs.set('q', q);
    if (state.chat.userId) qs.set('userId', state.chat.userId);
    setPressed('#chat-rooms', state.chat.room);
    $('#chat-user-chip').innerHTML = state.chat.userId ? `<button class="chip" aria-pressed="true" data-action="chat-user-clear">👤 ${esc(state.chat.userName)} ✕</button>` : '';
    const data = await api('GET', `/chat/messages?${qs}`);
    $('#chat-list').innerHTML =
      data.rows
        .map((m) => {
          const deleted = !!m.deletedAt;
          return `<div class="bubble${deleted ? ' deleted' : ''}">
            ${avatar(m.username)}
            <div>
              <div class="meta"><b>${m.userId ? `<a href="#" data-action="user-open" data-id="${m.userId}">${esc(m.username)}</a>` : esc(m.username || 'Équipe supprimée')}</b>${roleBadge(m.role)}
                ${m.room === 'general' ? badge('Salon général', 'warn') : badge(m.place, 'info')}
                <span>${esc(fmtDateTime(m.createdAt))}</span>${m.editedAt ? '<span>(modifié)</span>' : ''}
                ${m.reports ? badge(`🚩 ${m.reports}`, 'bad') : ''}${deleted ? badge(`supprimé par ${m.deletedBy || '?'}`, 'bad') : ''}</div>
              <div class="text">${deleted ? '<span class="faint">Message supprimé</span>' : esc(m.text)}</div>
            </div>
            ${deleted ? '<span></span>' : `<div class="row">${m.userId && m.room === 'general' ? `<button class="secondary sm icon" data-action="u-mute" data-id="${m.userId}" data-name="${esc(m.username)}" title="Sourdine" aria-label="Mettre ${esc(m.username)} en sourdine">🔇</button>` : ''}<button class="danger sm icon" data-action="${m.room === 'general' ? 'msg-del-general' : 'msg-del-league'}" data-id="${m.id}" title="Supprimer" aria-label="Supprimer ce message">🗑️</button></div>`}
          </div>`;
        })
        .join('') || '<p class="empty">Aucun message.</p>';
    pager($('#chat-pager'), data, (p) => { state.chat.page = p; act(loadChatMessages); });
  }
  async function loadReports() {
    setPressed('#report-tabs', state.chat.reportStatus);
    const data = await api('GET', `/chat/reports?status=${state.chat.reportStatus}`);
    $('#reports-list').innerHTML =
      data.reports
        .map((r) => `<div class="bubble report">
            <span aria-hidden="true">🚩</span>
            <div>
              <div class="meta"><b>${r.authorId ? `<a href="#" data-action="user-open" data-id="${r.authorId}">${esc(r.author)}</a>` : esc(r.author || 'compte supprimé')}</b>
                <span>signalé par ${r.reporterId ? `<a href="#" data-action="user-open" data-id="${r.reporterId}">${esc(r.reporter)}</a>` : 'un compte supprimé'}</span>
                <span>${esc(ago(r.createdAt))}</span>${r.status === 'open' ? badge('À traiter', 'warn') : badge(r.resolution || r.status, r.status === 'resolved' ? 'ok' : '')}
                ${r.messageDeleted ? badge('message déjà supprimé', 'bad') : ''}</div>
              <div class="text">« ${esc(r.messageText)} »</div>
              ${r.reason ? `<div class="muted small">Motif : ${esc(r.reason)}</div>` : ''}
              ${r.status !== 'open' && r.resolvedBy ? `<div class="faint small">Traité par ${esc(r.resolvedBy)} ${esc(ago(r.resolvedAt))}</div>` : ''}
            </div>
            ${r.status === 'open'
              ? `<div class="row"><button class="secondary sm" data-action="report-resolve" data-mode="dismiss" data-id="${r.id}">Classer</button>
                 <button class="danger sm" data-action="report-resolve" data-mode="delete" data-id="${r.id}">Supprimer</button>
                 <button class="danger sm" data-action="report-resolve" data-mode="delete_mute" data-id="${r.id}">Supprimer + sourdine</button></div>`
              : '<span></span>'}
          </div>`)
        .join('') || `<p class="empty">${state.chat.reportStatus === 'open' ? 'Aucun signalement à traiter 🎉' : 'Rien ici.'}</p>`;
  }
  async function loadChatSettings() {
    const s = await api('GET', '/chat/settings');
    const f = $('#chat-settings');
    f.generalClosed.checked = !!s.generalClosed;
    f.closedMessage.value = s.closedMessage || '';
    const sel = f.slowModeSeconds;
    if (![...sel.options].some((o) => Number(o.value) === s.slowModeSeconds)) sel.insertAdjacentHTML('beforeend', `<option value="${s.slowModeSeconds}">1 message / ${s.slowModeSeconds} s</option>`);
    sel.value = String(s.slowModeSeconds);
    for (const r of $$('input[name="filterMode"]', f)) r.checked = r.value === s.filterMode;
    state.chat.words = [...s.filterWords];
    renderWords();
  }
  function renderWords() {
    $('#words').innerHTML = state.chat.words.length
      ? state.chat.words.map((w, i) => `<span class="word-chip">${esc(w)}<button type="button" data-action="word-remove" data-i="${i}" aria-label="Retirer ${esc(w)}">✕</button></span>`).join('')
      : '<span class="muted small">Aucun mot filtré.</span>';
  }

  // ================================================================ Joueurs
  // ---------------------------------------------------------------- Le vrai Top 14
  const MATCH_STATE = { scheduled: ['À venir', ''], live: ['En cours', 'warn'], finished: ['Terminé', 'ok'], postponed: ['Reporté', 'bad'] };
  const clubDot = (c) => `<span class="club" data-c1="${esc(c.colors[0])}" data-c2="${esc(c.colors[1])}" aria-hidden="true"></span>`;
  const paintClubs = (root) => root.querySelectorAll('.club').forEach((e) => { e.style.background = `linear-gradient(135deg, ${e.dataset.c1} 50%, ${e.dataset.c2} 50%)`; });
  function renderTop14Shell() {
    return `
      <div class="card" id="t14-state"></div>
      <div class="card">
        <div class="card-head"><h2>Matchs</h2>
          <div class="row"><button class="secondary sm icon" data-action="t14-step" data-d="-1" aria-label="Journée précédente">◀</button>
            <select id="t14-round" aria-label="Journée"></select>
            <button class="secondary sm icon" data-action="t14-step" data-d="1" aria-label="Journée suivante">▶</button></div></div>
        <p class="muted small" id="t14-note" style-bottom></p>
        <div class="table-wrap"><table>
          <thead><tr><th>Match</th><th class="right">Score</th><th class="right hide-sm">Essais</th><th>Coup d’envoi</th><th>État</th><th class="hide-sm">Notes</th><th></th></tr></thead>
          <tbody id="t14-matches"></tbody>
        </table></div>
      </div>
      <div class="card">
        <div class="card-head"><h2>Classement réel</h2><span class="muted small">calculé d’après les résultats</span></div>
        <div class="table-wrap"><table>
          <thead><tr><th>#</th><th>Club</th><th class="right">Pts</th><th class="right">J</th><th class="right">G</th><th class="right">N</th><th class="right">P</th><th class="right hide-sm">Bonus</th><th class="right hide-sm">Diff.</th><th class="hide-sm">Forme</th></tr></thead>
          <tbody id="t14-table"></tbody>
        </table></div>
        <p class="faint small" style-top id="t14-credits"></p>
      </div>`;
  }
  async function loadTop14() {
    const d = await api('GET', '/top14');
    state.top14 = { ...(state.top14 || {}), data: d };
    const box = $('#t14-state');
    const p = d.photos;
    const line = !d.enabled
      ? badge('Coupée (TOP14_AUTO=false)', 'warn')
      : d.paused
        ? badge('Effectifs en pause : joueurs remplacés à la main', 'warn')
        : d.running
          ? '<span class="spinner" aria-hidden="true"></span> Mise à jour en cours…'
          : badge('Automatique', 'ok');
    box.innerHTML = `
      <div class="card-head"><h2>Mise à jour automatique</h2><div>${line}</div></div>
      <div class="kpis">
        ${[['🏉', 'Vrais joueurs', fmtNum(d.players)], ['📷', 'Avec photo libre', fmtNum(d.withPhoto)], ['🏟️', 'Matchs joués', `${d.finished}/${d.matches}`], ['🕒', 'Scores relus', d.lastScores ? ago(d.lastScores) : 'bientôt']]
          .map(([icon, label, value]) => `<div class="kpi"><div class="label"><span aria-hidden="true">${icon}</span>${label}</div><div class="value${String(value).length > 6 ? ' text' : ''}">${esc(value)}</div></div>`)
          .join('')}
      </div>
      ${d.demoPlayers ? `<p class="small" style-top>${badge(`${plural(d.demoPlayers, 'joueur ajouté', 'joueurs ajoutés')} à la main ou de démonstration`)}${d.blockingLeagues ? ` ${badge(`${plural(d.blockingLeagues, 'ligue')} avec des joueurs fictifs`, 'warn')}` : ''}</p>` : ''}
      ${p.running ? `<p class="small" style-top><span class="spinner" aria-hidden="true"></span> Photos : ${p.done}/${p.total} examinés, ${plural(p.found, 'trouvée')}</p>` : ''}
      ${d.lastError ? `<p class="small" style-top>${badge('Dernier souci', 'bad')} ${esc(d.lastError.message)} <span class="faint">(${esc(ago(d.lastError.at))}, nouvel essai automatique)</span></p>` : ''}
      <div class="row" style-top>
        <button data-action="t14-sync" ${d.enabled && !d.running ? '' : 'disabled'}>🔄 Actualiser maintenant</button>
        <button class="secondary" data-action="players-reset">♻️ Recharger les effectifs…</button>
      </div>
      <p class="muted small" style-top>Les scores sont relus toutes les 10 minutes pendant les matchs, les effectifs deux fois par jour. Les duels de toutes les ligues sont calculés tout seuls 3 heures après le dernier match de la journée.</p>`;
    const rounds = $('#t14-round');
    const wanted = Number(rounds.value) || d.overview.current;
    rounds.innerHTML = d.overview.rounds.map((r) => `<option value="${r.number}" ${r.number === wanted ? 'selected' : ''}>${esc(r.label)} — ${r.finished}/${r.total}</option>`).join('');
    $('#t14-table').innerHTML = d.overview.table
      .map((r) => `<tr><td><b>${r.rank}</b></td><td class="nowrap">${clubDot(r)} ${esc(r.club)}</td><td class="right"><b>${r.points}</b></td><td class="right">${r.played}</td><td class="right">${r.won}</td><td class="right">${r.drawn}</td><td class="right">${r.lost}</td><td class="right hide-sm">${r.bonus}</td><td class="right hide-sm">${r.pointsFor - r.pointsAgainst > 0 ? '+' : ''}${r.pointsFor - r.pointsAgainst}</td><td class="hide-sm nowrap">${r.form.map((f) => badge(f, { V: 'ok', N: 'warn', D: 'bad' }[f])).join(' ')}</td></tr>`)
      .join('');
    paintClubs($('#t14-table'));
    $('#t14-credits').textContent = d.overview.credits;
    if (d.overview.available) await loadTop14Round();
    else $('#t14-matches').innerHTML = '<tr><td colspan="7" class="empty">Calendrier pas encore chargé.</td></tr>';
    clearTimeout(state.top14Timer);
    if (d.running || p.running) state.top14Timer = setTimeout(() => { if (state.tab === 'top14') loadTop14().catch(() => {}); }, 4000);
  }
  async function loadTop14Round() {
    const r = await api('GET', `/top14/rounds/${$('#t14-round').value}`);
    state.top14.round = r;
    $('#t14-note').textContent = r.closed ? 'Duels calculés dans toutes les ligues.' : `Duels calculés automatiquement ${r.duelsAt ? `à partir du ${fmtDateTime(r.duelsAt)}` : 'après le dernier match'}.`;
    $('#t14-matches').innerHTML = r.matches
      .map((m) => {
        const [label, kind] = MATCH_STATE[m.status];
        return `<tr>
          <td class="nowrap">${clubDot(m.home)} ${esc(m.home.club)}<br>${clubDot(m.away)} ${esc(m.away.club)}</td>
          <td class="right"><b>${m.home.score ?? '–'}</b><br><b>${m.away.score ?? '–'}</b></td>
          <td class="right hide-sm">${m.home.tries ?? '–'}<br>${m.away.tries ?? '–'}</td>
          <td class="nowrap">${fmtDateTime(m.kickoff)}</td>
          <td>${badge(label, kind)}${m.edited ? ` ${badge('Corrigé', 'info')}` : ''}</td>
          <td class="hide-sm">${esc(m.ratings || '—')}</td>
          <td class="actions"><button class="secondary sm icon" data-action="t14-edit" data-id="${m.id}" title="Corriger" aria-label="Corriger ${esc(m.home.club)} – ${esc(m.away.club)}">✏️</button></td></tr>`;
      })
      .join('');
    paintClubs($('#t14-matches'));
  }

  function renderPlayersShell() {
    const pos = state.positions.map((p) => `<option value="${esc(p.id)}">${esc(p.id)} — ${esc(p.label)}</option>`).join('');
    return `
      <div class="card">
        <div class="card-head"><h2>🧰 Actions sur la base</h2></div>
        <div class="row">
          <button data-action="player-new">➕ Ajouter un joueur</button>
          <button class="secondary" data-action="fill-start">📷 Remplir toutes les photos manquantes</button>
          <button class="secondary" data-action="players-reset">🔄 Réinitialiser…</button>
          <button class="danger" data-action="players-remove-all">🗑️ Retirer tous les joueurs</button>
        </div>
        <p class="muted small" style-top>Les photos viennent de Wikimedia Commons (licences libres, auteur crédité). À l’ajout d’un joueur, sa photo est cherchée automatiquement. Les photos des clubs et de la LNR sont protégées : n’en mets jamais.</p>
        <div id="fill-box" hidden></div>
      </div>
      <div class="card" id="player-form" hidden></div>
      <div class="card" id="photo-form" hidden></div>
      <div class="card">
        <div class="card-head"><h2>Joueurs</h2><span class="muted" id="players-count"></span></div>
        <form class="toolbar" id="players-filters" data-filter="players">
          <input type="search" name="q" placeholder="Rechercher un joueur…" aria-label="Rechercher un joueur">
          <select name="club" id="players-club" aria-label="Club"><option value="">Tous les clubs</option></select>
          <select name="position" aria-label="Poste"><option value="">Tous les postes</option>${pos}</select>
          <select name="status" aria-label="Statut">
            <option value="all">Tous</option><option value="available">Disponibles</option><option value="unavailable">🚑 Indisponibles</option>
            <option value="nophoto">📷 Sans photo</option><option value="inactive">Retirés de la base</option>
          </select>
        </form>
        <div class="table-wrap"><table>
          <thead><tr><th></th><th>Joueur</th><th>Club</th><th>Poste</th><th class="right">Prix</th><th>Statut</th><th class="right hide-sm">Effectifs</th><th class="right hide-sm hide-md">Matchs</th><th></th></tr></thead>
          <tbody id="players"></tbody>
        </table></div>
        <div class="pager" id="players-pager"></div>
      </div>
      <div class="card" data-import="players"></div>`;
  }
  async function loadPlayers() {
    const form = $('#players-filters');
    if (!form) return;
    const f = new FormData(form);
    const qs = new URLSearchParams({ page: state.players.page, pageSize: 30 });
    for (const k of ['q', 'club', 'position', 'status']) if (f.get(k)) qs.set(k, f.get(k));
    const [data] = await Promise.all([api('GET', `/players?${qs}`), loadFill()]);
    state.players.rows = data.rows;
    state.players.clubs = data.clubs;
    fillClubSelect($('#players-club'), data.clubs, 'Tous les clubs');
    $('#players-count').textContent = plural(data.total, 'joueur');
    $('#players').innerHTML =
      data.rows
        .map((p) => {
          const st = !p.active ? badge('Retiré') : p.unavailable ? badge('🚑 Indispo', 'bad') : badge('Disponible', 'ok');
          return `<tr>
            <td>${thumb(p)}</td>
            <td><b>${esc(p.first_name)} ${esc(p.last_name)}</b>${p.photo_credit ? `<div class="faint small" title="${esc(p.photo_credit)}">📷 ${esc(p.photo_credit.slice(0, 40))}</div>` : ''}</td>
            <td>${esc(p.club)}</td><td>${badge(p.position, 'info')}</td>
            <td class="right nowrap"><b>${p.price}</b> M€</td><td>${st}</td>
            <td class="hide-sm right">${p.owned_in}</td><td class="hide-sm hide-md right">${p.matches}</td>
            <td class="actions">
              <button class="secondary sm icon" data-action="player-edit" data-id="${p.id}" title="Modifier" aria-label="Modifier ${esc(p.first_name)} ${esc(p.last_name)}">✏️</button>
              <button class="secondary sm icon" data-action="photo-edit" data-id="${p.id}" title="Photo" aria-label="Photo de ${esc(p.first_name)} ${esc(p.last_name)}">📷</button>
              <button class="${p.unavailable ? 'ok' : 'warn'} sm icon" data-action="player-toggle" data-id="${p.id}" data-on="${p.unavailable ? 0 : 1}" title="${p.unavailable ? 'Remettre disponible' : 'Marquer indisponible'}" aria-label="${p.unavailable ? 'Remettre disponible' : 'Marquer indisponible'} ${esc(p.first_name)} ${esc(p.last_name)}">${p.unavailable ? '✅' : '🚑'}</button>
              <button class="danger sm icon" data-action="player-delete" data-id="${p.id}" data-name="${esc(p.first_name)} ${esc(p.last_name)}" title="Supprimer" aria-label="Supprimer ${esc(p.first_name)} ${esc(p.last_name)}">🗑️</button>
            </td></tr>`;
        })
        .join('') || '<tr><td colspan="9" class="empty">Aucun joueur ne correspond.</td></tr>';
    pager($('#players-pager'), data, (p) => { state.players.page = p; act(loadPlayers); });
    renderImport('players');
  }
  function thumb(p, big) {
    const cls = `thumb${big ? ' big' : ''}`;
    if (p.photo) return `<img class="${cls}" src="${esc(p.photo)}" alt="" loading="lazy">`;
    return `<span class="${cls}" aria-hidden="true">${esc(`${p.first_name.charAt(0)}${p.last_name.charAt(0)}`.toUpperCase())}</span>`;
  }
  function fillClubSelect(select, clubs, first) {
    if (!select) return;
    const cur = select.value;
    select.innerHTML = `<option value="">${esc(first)}</option>` + clubs.map((c) => `<option ${c === cur ? 'selected' : ''}>${esc(c)}</option>`).join('');
  }
  function showPlayerForm(p) {
    $('#photo-form').hidden = true;
    const box = $('#player-form');
    box.hidden = false;
    const pos = state.positions.map((x) => `<option value="${esc(x.id)}" ${p && p.position === x.id ? 'selected' : ''}>${esc(x.id)} — ${esc(x.label)}</option>`).join('');
    box.innerHTML = `
      <div class="card-head"><h2>${p ? `✏️ ${esc(p.first_name)} ${esc(p.last_name)}` : '➕ Nouveau joueur'}</h2><button class="ghost sm" data-action="hide" data-target="#player-form" aria-label="Fermer le formulaire">✕</button></div>
      <form class="form-grid" data-form="player" data-id="${p ? p.id : ''}">
        <label class="field">Prénom<input name="first_name" value="${esc(p?.first_name)}" required maxlength="60"></label>
        <label class="field">Nom<input name="last_name" value="${esc(p?.last_name)}" required maxlength="60"></label>
        <label class="field">Club<input name="club" value="${esc(p?.club)}" required maxlength="60" list="clubs-list"></label>
        <label class="field">Poste<select name="position" required>${pos}</select></label>
        <label class="field">Prix (M€)<input name="price" type="number" min="1" max="500" value="${p ? p.price : 5}" required></label>
        <label class="check"><input type="checkbox" name="unavailable" ${p?.unavailable ? 'checked' : ''}> Indisponible (blessé, suspendu…)</label>
        ${p ? `<label class="check"><input type="checkbox" name="active" ${p.active ? 'checked' : ''}> Présent dans la base</label>` : '<p class="muted small wide">📷 La photo sera cherchée automatiquement sur Wikimedia après l’ajout.</p>'}
        <div class="row wide"><button type="submit">${p ? 'Enregistrer' : 'Ajouter le joueur'}</button></div>
      </form>
      <datalist id="clubs-list">${(state.players.clubs || []).map((c) => `<option value="${esc(c)}">`).join('')}</datalist>`;
    box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    $('input', box).focus();
  }
  const MAX_PHOTO = 2 * 1024 * 1024;
  function showPhotoForm(p) {
    if (!p) return;
    $('#player-form').hidden = true;
    const box = $('#photo-form');
    box.hidden = false;
    const source = p.photo_source && /^https?:\/\//.test(p.photo_source) ? `<a href="${esc(p.photo_source)}" target="_blank" rel="noopener noreferrer">${esc(p.photo_source)}</a>` : esc(p.photo_source || '');
    box.innerHTML = `
      <div class="card-head"><h2>📷 Photo de ${esc(p.first_name)} ${esc(p.last_name)}</h2><button class="ghost sm" data-action="hide" data-target="#photo-form" aria-label="Fermer">✕</button></div>
      <div class="photo-panel">
        ${thumb(p, true)}
        <form data-form="photo" data-id="${p.id}">
          <label class="field">Image (JPEG, PNG ou WebP, 2 Mo max — idéalement un carré d’environ 256 px)<input type="file" name="file" accept="image/jpeg,image/png,image/webp"></label>
          <label class="field">Crédit / licence<input name="credit" maxlength="300" value="${esc(p.photo_credit)}" placeholder="Photo : Prénom Nom — CC BY-SA 4.0"></label>
          ${source ? `<p class="muted small">Source : ${source}</p>` : ''}
          <div class="row">
            <button type="submit">${p.photo ? 'Remplacer / enregistrer' : 'Envoyer la photo'}</button>
            ${p.photo ? `<button type="button" class="danger" data-action="photo-delete" data-id="${p.id}">🗑️ Supprimer la photo</button>` : ''}
          </div>
        </form>
      </div>`;
    box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  // Remplissage des photos en arrière-plan
  async function loadFill() {
    const s = await api('GET', '/photos/fill').catch(() => null);
    if (s) renderFill(s);
    return s;
  }
  function renderFill(s) {
    const box = $('#fill-box');
    if (!box) return;
    const show = s.running || s.finishedAt;
    box.hidden = !show;
    if (!show) return;
    const pct = s.total ? Math.round((100 * s.done) / s.total) : 0;
    box.innerHTML = `
      <div class="section" style-top>
        <div class="card-head"><h3>${s.running ? '<span class="spinner" aria-hidden="true"></span> Recherche des photos en cours…' : `📷 Dernière recherche terminée ${esc(ago(s.finishedAt))}`}</h3>
          ${s.running ? '<button class="secondary sm" data-action="fill-stop">Arrêter</button>' : '<button class="ghost sm" data-action="hide" data-target="#fill-box">✕</button>'}</div>
        <div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><div data-w="${pct}"></div></div>
        <p class="small" style-top>${s.done}/${s.total} examinés · ${badge(`✅ ${plural(s.found, 'trouvée')}`, 'ok')} ${badge(`🤷 ${plural(s.none, 'introuvable')}`)} ${badge(`👯 ${plural(s.ambiguous, 'homonyme')}`, 'warn')} ${s.errors ? badge(`❌ ${plural(s.errors, 'erreur')}`, 'bad') : ''}
          ${s.current ? `<span class="muted">· ${esc(s.current)}</span>` : ''} <span class="faint">· ${plural(s.missing, 'joueur')} encore sans photo</span></p>
        ${s.log?.length ? `<details><summary>Détail (${s.log.length} derniers)</summary><ul>${s.log.map((l) => `<li>${{ found: '✅', none: '🤷', ambiguous: '👯', error: '❌' }[l.outcome] || '•'} ${esc(l.player)}${l.detail ? ` — <span class="faint">${esc(l.detail)}</span>` : ''}</li>`).join('')}</ul></details>` : ''}
      </div>`;
    const bar = $('.progress > div', box);
    if (bar) bar.style.width = `${pct}%`;
    clearTimeout(state.fillTimer);
    if (s.running) {
      state.fillTimer = setTimeout(async () => {
        const n = await api('GET', '/photos/fill').catch(() => null);
        if (!n) return;
        renderFill(n);
        if (!n.running) {
          toast(`Photos : ${plural(n.found, 'trouvée')} sur ${plural(n.done, 'joueur examiné', 'joueurs examinés')} 📷`);
          if (state.tab === 'joueurs') act(loadPlayers);
        }
      }, 1500);
    }
  }

  // Import CSV avec aperçu
  function renderImport(kind) {
    const box = $(`[data-import="${kind}"]`);
    if (!box || box.dataset.ready) return;
    box.dataset.ready = '1';
    const info = IMPORT_INFO[kind];
    box.innerHTML = `
      <div class="card-head"><h2>${info.title}</h2></div>
      <p class="muted">${info.help}</p>
      <div class="row"><input type="file" accept=".csv,text/csv" data-file="${kind}" aria-label="Choisir un fichier CSV"><button class="secondary sm" data-action="import-example" data-kind="${kind}">Exemple</button></div>
      <textarea data-csv="${kind}" placeholder="${info.cols.join(';')}" aria-label="Contenu CSV" style-top></textarea>
      <div class="row" style-top><button class="secondary" data-action="import-preview" data-kind="${kind}">👀 Aperçu</button>
      <button data-action="import-commit" data-kind="${kind}" disabled>✅ Valider l’import</button></div>
      <div data-preview="${kind}" style-top></div>`;
  }
  function renderPreview(kind, p) {
    const cols = IMPORT_INFO[kind].cols;
    $(`[data-preview="${kind}"]`).innerHTML = `
      <div class="row">${badge(plural(p.total, 'ligne'))} ${badge(`✅ ${plural(p.valid, 'valide')}`, 'ok')} ${p.invalid ? badge(`❌ ${plural(p.invalid, 'erreur')}`, 'bad') : ''}</div>
      ${p.invalid ? '<p class="muted">Les lignes en erreur seront ignorées.</p>' : ''}
      <div class="table-wrap" style-top><table>
        <thead><tr><th>Ligne</th>${cols.map((c) => `<th>${esc(c)}</th>`).join('')}<th>Résultat</th></tr></thead>
        <tbody>${p.rows
          .map((r) => `<tr class="${r.ok ? 'row-ok' : 'row-error'}"><td>${r.line}</td>${cols.map((c) => `<td>${esc(r.data[c])}</td>`).join('')}<td>${r.ok ? badge(r.action, r.action === 'création' ? 'info' : '') : esc(r.error)}</td></tr>`)
          .join('') || `<tr><td colspan="${cols.length + 2}" class="empty">Aucune ligne lue : vérifie la ligne d’en-têtes.</td></tr>`}</tbody>
      </table></div>
      ${p.total > p.rows.length ? `<p class="muted small">Aperçu limité aux ${p.rows.length} premières lignes.</p>` : ''}`;
    $(`[data-action="import-commit"][data-kind="${kind}"]`).disabled = p.valid === 0;
  }

  // ================================================================ Ligues
  function renderLeaguesShell() {
    return `
      <div class="card">
        <div class="card-head"><h2>Toutes les ligues</h2><span class="muted" id="leagues-count"></span></div>
        <div class="toolbar"><input type="search" id="leagues-search" data-filter="leagues" placeholder="Rechercher une ligue ou un code…" aria-label="Rechercher une ligue"></div>
        <div class="table-wrap"><table>
          <thead><tr><th>#</th><th>Nom</th><th>Statut</th><th class="right">Managers</th><th class="hide-sm">Code</th><th class="hide-sm right">Tour mercato</th><th></th></tr></thead>
          <tbody id="leagues"></tbody>
        </table></div>
      </div>
      <div class="card" id="league-detail" hidden></div>`;
  }
  async function loadLeagues() {
    state.leagues.overview = await api('GET', '/overview');
    renderLeagues();
    if (state.leagues.id) await loadLeagueDetail(state.leagues.id);
  }
  function renderLeagues() {
    const ov = state.leagues.overview;
    if (!ov || !$('#leagues')) return;
    const q = ($('#leagues-search')?.value || '').trim().toLowerCase();
    const rows = ov.leagues.filter((l) => !q || l.name.toLowerCase().includes(q) || l.invite_code.toLowerCase().includes(q));
    $('#leagues-count').textContent = plural(ov.leagues.length, 'ligue');
    $('#leagues').innerHTML =
      rows
        .map((l) => {
          const [label, kind] = STATUS[l.status] || [l.status, ''];
          return `<tr class="clickable${l.id === state.leagues.id ? ' selected' : ''}" data-action="league-open" data-id="${l.id}">
            <td class="faint">${l.id}</td><td><b>${esc(l.name)}</b></td><td>${badge(label, kind)}</td><td class="right">${l.members}</td>
            <td class="hide-sm"><code>${esc(l.invite_code)}</code></td><td class="hide-sm right">${l.status === 'mercato' ? l.mercato_round : '—'}</td>
            <td class="actions"><button class="secondary sm" data-action="league-open" data-id="${l.id}">Gérer ›</button></td></tr>`;
        })
        .join('') || '<tr><td colspan="7" class="empty">Aucune ligue pour l’instant.</td></tr>';
  }
  async function loadLeagueDetail(id) {
    state.leagues.id = id;
    const l = await api('GET', `/leagues/${id}`);
    const [label, kind] = STATUS[l.status] || [l.status, ''];
    const mercato = l.status === 'mercato';
    const box = $('#league-detail');
    box.hidden = false;
    box.innerHTML = `
      <div class="card-head"><h2>🏆 ${esc(l.name)} ${badge(label, kind)}</h2><button class="ghost sm" data-action="league-close" aria-label="Fermer la fiche">✕ Fermer</button></div>
      <p class="muted">Code <code>${esc(l.invite_code)}</code> · créée le ${esc(fmtDate(l.created_at))} · président(e) : <b>${esc(l.owner_username || 'personne')}</b> · budget ${l.budget} M€</p>
      <form class="row" data-form="league-rename" data-id="${l.id}" style-top>
        <label class="field grow">Nom de la ligue<input name="name" value="${esc(l.name)}" minlength="3" maxlength="40" required></label>
        <button type="submit">Renommer</button>
      </form>
      <h3 style-top>Managers (${l.members.length}/${l.max_members})</h3>
      ${mercato ? '' : '<p class="muted small">L’exclusion n’est possible que pendant le mercato (avant le début de la saison).</p>'}
      <div class="table-wrap" style-top><table>
        <thead><tr><th>Équipe</th><th>Compte</th><th class="right">Effectif</th><th class="right hide-sm">Budget restant</th><th class="hide-sm">Arrivé le</th><th></th></tr></thead>
        <tbody>${l.members
          .map((m) => `<tr>
            <td><b>${esc(m.team_name)}</b> ${m.is_owner ? badge('👑 Président', 'gold') : ''}</td>
            <td>${m.username ? `<a href="#" data-action="user-open" data-id="${m.user_id}">${esc(m.username)}</a>` : m.is_bot ? badge('🤖 Bot') : '<span class="muted">compte supprimé</span>'} ${m.suspended ? badge('Suspendu', 'bad') : ''}</td>
            <td class="right">${m.roster_size}</td><td class="right hide-sm">${m.budget_remaining} M€</td>
            <td class="hide-sm">${esc(fmtDate(m.joined_at))}</td>
            <td class="actions">
              ${!m.is_owner && m.user_id ? `<button class="secondary sm" data-action="league-owner" data-league="${l.id}" data-id="${m.id}" data-name="${esc(m.team_name)}">👑 <span class="hide-sm">Président</span></button>` : ''}
              ${!m.is_owner ? `<button class="danger sm" data-action="league-exclude" data-league="${l.id}" data-id="${m.id}" data-name="${esc(m.team_name)}" ${mercato ? '' : 'disabled title="Seulement pendant le mercato"'}>Exclure</button>` : ''}
            </td></tr>`)
          .join('')}</tbody>
      </table></div>
      <div class="row" style-top><span class="grow"></span><button class="danger" data-action="league-delete" data-id="${l.id}" data-name="${esc(l.name)}">🗑️ Supprimer la ligue</button></div>`;
    renderLeagues();
  }

  // ================================================================ Journées & notes
  function renderDaysShell() {
    return `
      <div class="row" style-bottom>${seg('days-view', [['journees', '📅 Journées'], ['notes', '📝 Notes des joueurs']], state.days.view, 'id="days-tabs"')}</div>
      <div id="days-journees">
        <div class="card">
          <div class="card-head"><h2>Calendrier</h2></div>
          <div class="table-wrap"><table>
            <thead><tr><th>N°</th><th>Libellé</th><th>1er coup d’envoi</th><th class="right">Notes</th><th>État</th><th></th></tr></thead>
            <tbody id="gameweeks"></tbody>
          </table></div>
        </div>
        <form class="card" id="gw-new" data-form="gw-new">
          <div class="card-head"><h2>➕ Ajouter une journée</h2></div>
          <div class="form-grid">
            <label class="field">Numéro<input name="number" type="number" min="1" max="60" required></label>
            <label class="field">Libellé<input name="label" maxlength="60"></label>
            <label class="field">Premier coup d’envoi<input name="date" type="datetime-local" required></label>
            <div class="row"><button type="submit">Créer la journée</button></div>
          </div>
        </form>
      </div>
      <div id="days-notes" hidden>
        <div class="card">
          <div class="card-head"><h2>Notes de la journée</h2></div>
          <form class="toolbar" id="stats-filters" data-filter="stats">
            <select name="gameweek" id="stats-gw" aria-label="Journée"></select>
            <input type="search" name="q" placeholder="Rechercher un joueur…" aria-label="Rechercher un joueur">
            <select name="club" id="stats-club" aria-label="Club"><option value="">Tous les clubs</option></select>
          </form>
          <div class="table-wrap"><table>
            <thead><tr><th>Joueur</th><th class="hide-sm">Club</th><th>Poste</th><th class="right">Min.</th><th class="right">Note</th><th class="right">Essais</th><th class="right hide-sm">Transf.</th><th class="right hide-sm">Pén.</th><th class="right hide-sm">Drops</th><th></th></tr></thead>
            <tbody id="stats"></tbody>
          </table></div>
        </div>
        <div class="card" id="stat-form" hidden></div>
        <div class="card" data-import="stats"></div>
      </div>`;
  }
  async function loadDays() {
    setPressed('#days-tabs', state.days.view);
    $('#days-journees').hidden = state.days.view !== 'journees';
    $('#days-notes').hidden = state.days.view !== 'notes';
    if (state.days.view === 'journees') return loadGameweeks();
    return loadStatsTab();
  }
  async function loadGameweeks() {
    const gws = await api('GET', '/gameweeks');
    state.days.gameweeks = gws;
    const now = Date.now();
    $('#gameweeks').innerHTML =
      gws
        .map((g) => {
          const live = new Date(g.first_kickoff).getTime() <= now;
          const st = g.closed_at ? badge('Calculée', 'ok') : live ? badge('Commencée', 'warn') : badge('À venir');
          return `<tr>
            <td><b>${g.number}</b></td>
            <td><input data-gw-label="${g.number}" value="${esc(g.label)}" maxlength="60" aria-label="Libellé de la journée ${g.number}"></td>
            <td class="nowrap"><input data-gw-date="${g.number}" type="datetime-local" value="${toLocalInput(g.first_kickoff)}" aria-label="Coup d’envoi de la journée ${g.number}">
              <button class="secondary sm icon" data-action="gw-save" data-n="${g.number}" aria-label="Enregistrer la journée ${g.number}" title="Enregistrer">💾</button></td>
            <td class="right">${g.stats_count}</td>
            <td>${st}</td>
            <td class="actions">
              ${g.real_matches ? `<span class="muted small nowrap">🏟️ ${g.real_finished}/${g.real_matches} joués</span>` : `<button class="secondary sm" data-action="gw-simulate" data-n="${g.number}" title="Génère des notes aléatoires (tests uniquement)">🎲 <span class="hide-sm">Simuler</span></button>`}
              <button class="ok sm" data-action="gw-close" data-n="${g.number}" ${live && g.stats_count > 0 ? '' : 'disabled'} title="Nécessite des notes et un coup d’envoi passé">⚙️ Calculer</button>
            </td></tr>`;
        })
        .join('') || '<tr><td colspan="6" class="empty">Aucune journée.</td></tr>';
    const form = $('#gw-new');
    const next = (gws.at(-1)?.number || 0) + 1;
    form.number.value = next;
    form.label.placeholder = `Journée ${next}`;
    if (!form.date.value && gws.length) form.date.value = toLocalInput(new Date(new Date(gws.at(-1).first_kickoff).getTime() + 7 * 86400000).toISOString());
  }
  async function loadStatsTab() {
    renderImport('stats');
    const sel = $('#stats-gw');
    if (!sel.options.length) {
      const gws = state.days.gameweeks || (state.days.gameweeks = await api('GET', '/gameweeks'));
      const now = Date.now();
      const def = [...gws].reverse().find((g) => new Date(g.first_kickoff).getTime() <= now) || gws[0];
      sel.innerHTML = gws.map((g) => `<option value="${g.number}" ${def && g.number === def.number ? 'selected' : ''}>${esc(g.label)} (${g.stats_count} notes)</option>`).join('');
    }
    if (!state.players.clubs) state.players.clubs = (await api('GET', '/players?pageSize=5')).clubs;
    if ($('#stats-club').options.length <= 1) fillClubSelect($('#stats-club'), state.players.clubs, 'Tous les clubs');
    await loadStats();
  }
  async function loadStats() {
    const f = new FormData($('#stats-filters'));
    if (!f.get('gameweek')) {
      $('#stats').innerHTML = '<tr><td colspan="10" class="empty">Crée d’abord une journée.</td></tr>';
      return;
    }
    const qs = new URLSearchParams({ gameweek: f.get('gameweek') });
    if (f.get('q')) qs.set('q', f.get('q'));
    if (f.get('club')) qs.set('club', f.get('club'));
    state.days.stats = await api('GET', `/stats?${qs}`);
    $('#stats').innerHTML =
      state.days.stats
        .map((s) => {
          const has = !!s.has_stats;
          const cell = (v) => `<td class="right">${has ? esc(v) : '<span class="faint">—</span>'}</td>`;
          return `<tr>
            <td><b>${esc(s.first_name)} ${esc(s.last_name)}</b> ${s.unavailable ? badge('🚑', 'bad') : ''}</td><td class="hide-sm">${esc(s.club)}</td><td>${badge(s.position, 'info')}</td>
            ${has ? `<td class="right">${s.minutes ? s.minutes : badge('absent', 'warn')}</td>` : cell('')}
            ${cell(s.rating)}${cell(s.tries)}
            <td class="right hide-sm">${has ? s.conversions : '—'}</td><td class="right hide-sm">${has ? s.penalties : '—'}</td><td class="right hide-sm">${has ? s.drop_goals : '—'}</td>
            <td class="actions"><button class="${has ? 'secondary' : ''} sm" data-action="stat-edit" data-id="${s.player_id}">${has ? '✏️ Modifier' : '➕ Saisir'}</button></td></tr>`;
        })
        .join('') || '<tr><td colspan="10" class="empty">Aucun joueur ne correspond (60 résultats max : affine ta recherche).</td></tr>';
  }
  function showStatForm(s) {
    if (!s) return;
    const gw = $('#stats-gw').value;
    const has = !!s.has_stats;
    const played = has ? s.minutes > 0 : true;
    const box = $('#stat-form');
    box.hidden = false;
    box.innerHTML = `
      <div class="card-head"><h2>📝 ${esc(s.first_name)} ${esc(s.last_name)} — ${esc($('#stats-gw').selectedOptions[0]?.textContent || '')}</h2><button class="ghost sm" data-action="hide" data-target="#stat-form" aria-label="Fermer le formulaire">✕</button></div>
      <form class="form-grid" data-form="stat" data-id="${s.player_id}" data-gw="${gw}">
        <label class="check wide"><input type="checkbox" name="played" ${played ? 'checked' : ''}> A joué ce week-end</label>
        <label class="field">Minutes jouées<input name="minutes" type="number" min="0" max="120" value="${has ? s.minutes : 80}"></label>
        <label class="field">Note /10<input name="rating" type="number" min="0" max="10" step="0.5" value="${has ? s.rating : 5}" required></label>
        <label class="field">Essais<input name="tries" type="number" min="0" max="20" value="${has ? s.tries : 0}"></label>
        <label class="field">Transformations<input name="conversions" type="number" min="0" max="30" value="${has ? s.conversions : 0}"></label>
        <label class="field">Pénalités<input name="penalties" type="number" min="0" max="30" value="${has ? s.penalties : 0}"></label>
        <label class="field">Drops<input name="drop_goals" type="number" min="0" max="20" value="${has ? s.drop_goals : 0}"></label>
        <div class="row wide"><button type="submit">Enregistrer</button>${has ? `<button type="button" class="danger" data-action="stat-delete" data-id="${s.player_id}" data-gw="${gw}">Effacer ces stats</button>` : ''}</div>
      </form>`;
    box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    $('input[name="rating"]', box).focus();
  }

  // ================================================================ Journal
  function renderJournalShell() {
    return `
      <div class="card">
        <div class="toolbar">
          <input type="search" id="journal-q" data-filter="journal" placeholder="Chercher une action, un pseudo, une IP…" aria-label="Chercher dans le journal">
          <span id="journal-user-chip"></span>
          <button class="secondary sm" data-action="journal-export">⬇️ Exporter la page (CSV)</button>
        </div>
        <div class="chips" id="journal-types"></div>
        <div class="table-wrap" style-top><table>
          <thead><tr><th>Date</th><th>Type</th><th>Qui</th><th>Action</th><th>Cible</th><th class="hide-sm">Détails</th><th class="hide-sm">IP</th></tr></thead>
          <tbody id="journal"></tbody>
        </table></div>
        <div class="pager" id="journal-pager"></div>
      </div>`;
  }
  async function loadJournal() {
    const qs = new URLSearchParams({ page: state.journal.page, pageSize: 50 });
    const q = $('#journal-q')?.value.trim();
    if (q) qs.set('q', q);
    if (state.journal.type) qs.set('type', state.journal.type);
    if (state.journal.userId) qs.set('userId', state.journal.userId);
    const data = await api('GET', `/journal?${qs}`);
    state.journal.rows = data.rows;
    $('#journal-types').innerHTML = [['', 'Tout']].concat(Object.entries(data.types))
      .map(([k, l]) => `<button class="chip" data-action="journal-type" data-value="${esc(k)}" aria-pressed="${state.journal.type === k}">${k ? `${JOURNAL_ICON[k] || '•'} ` : ''}${esc(l)}</button>`)
      .join('');
    $('#journal-user-chip').innerHTML = state.journal.userId ? `<button class="chip" aria-pressed="true" data-action="journal-user-clear">👤 ${esc(state.journal.userName)} ✕</button>` : '';
    $('#journal').innerHTML =
      data.rows
        .map((r) => `<tr>
          <td class="nowrap faint" title="${esc(r.created_at)}">${esc(fmtDateTime(r.created_at))}</td>
          <td class="nowrap"><span class="type-dot ${esc(r.type)}" aria-hidden="true"></span> ${esc(data.types[r.type] || r.type)}</td>
          <td>${r.actor_id && r.actor_type !== 'admin' ? `<a href="#" data-action="user-open" data-id="${r.actor_id}">${esc(r.actor_name)}</a>` : esc(r.actor_name || r.actor_type)} ${r.actor_type === 'modo' ? badge('modo', 'info') : ''}</td>
          <td><b>${esc(r.action)}</b></td>
          <td>${esc(r.target || '—')}</td>
          <td class="hide-sm"><code class="small">${esc((r.details || '').slice(0, 220))}</code></td>
          <td class="hide-sm faint small">${esc(r.ip || '')}</td></tr>`)
        .join('') || '<tr><td colspan="7" class="empty">Rien dans le journal pour ces critères.</td></tr>';
    pager($('#journal-pager'), data, (p) => { state.journal.page = p; act(loadJournal); });
  }
  function exportJournal() {
    const rows = state.journal.rows || [];
    if (!rows.length) return toast('Rien à exporter', false);
    const cols = ['created_at', 'type', 'actor_type', 'actor_name', 'action', 'target', 'details', 'ip'];
    const cell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csv = [cols.join(';'), ...rows.map((r) => cols.map((c) => cell(r[c])).join(';'))].join('\n');
    saveBlob(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }), `journal-bremus-${new Date().toISOString().slice(0, 10)}.csv`);
  }

  // ================================================================ Base de données
  function renderDbShell() {
    return `
      <div class="card">
        <div class="card-head"><h2>💾 Sauvegardes</h2>
          <button data-action="db-download">⬇️ Télécharger la base complète</button>
          <button class="secondary" data-action="backup-create">Sauvegarder sur le serveur</button></div>
        <p class="muted small">Le fichier téléchargé est une copie cohérente de la base SQLite (VACUUM INTO). Garde-le en lieu sûr : il contient tous les comptes (mots de passe chiffrés). Dossier des sauvegardes du serveur : <code id="backup-dir">…</code></p>
        <div class="table-wrap" style-top><table>
          <thead><tr><th>Fichier</th><th class="right">Taille</th><th>Date</th><th></th></tr></thead>
          <tbody id="backups"></tbody>
        </table></div>
      </div>
      <div class="db-layout">
        <div class="card"><div class="card-head"><h2>Tables</h2></div><div class="db-list" id="db-tables"></div></div>
        <div class="card">
          <div class="card-head"><h2 id="db-title">Choisis une table</h2><span class="muted" id="db-count"></span></div>
          <div class="toolbar"><input type="search" id="db-q" data-filter="db" placeholder="Chercher dans toutes les colonnes…" aria-label="Chercher dans la table"></div>
          <div class="table-wrap"><table id="db-grid"></table></div>
          <div class="pager" id="db-pager"></div>
          <p class="faint small" style-top>Lecture seule. Les mots de passe et jetons ne sont jamais affichés, et le contenu des messages privés est masqué.</p>
        </div>
      </div>`;
  }
  async function loadDb() {
    const [t, b] = await Promise.all([api('GET', '/db/tables'), api('GET', '/backups')]);
    state.db.tables = t.tables;
    $('#db-tables').innerHTML = t.tables.map((x) => `<button data-action="db-table" data-name="${esc(x.name)}" aria-current="${x.name === state.db.table}"><span>${esc(x.name)}</span><span class="n">${fmtNum(x.rows)}</span></button>`).join('');
    $('#backup-dir').textContent = b.dir;
    $('#backups').innerHTML =
      b.files
        .slice(0, 15)
        .map((f) => `<tr><td><code>${esc(f.name)}</code></td><td class="right nowrap">${esc(fmtBytes(f.size))}</td><td class="nowrap">${esc(fmtDateTime(f.modified))}</td>
          <td class="actions"><button class="secondary sm" data-action="backup-download" data-name="${esc(f.name)}">⬇️ Télécharger</button></td></tr>`)
        .join('') || '<tr><td colspan="4" class="empty">Aucune sauvegarde pour l’instant.</td></tr>';
    if (state.db.table) await loadDbRows();
  }
  async function loadDbRows() {
    const name = state.db.table;
    if (!name) return;
    for (const b of $$('#db-tables button')) b.setAttribute('aria-current', String(b.dataset.name === name));
    const qs = new URLSearchParams({ page: state.db.page, pageSize: 50, dir: state.db.dir });
    if (state.db.sort) qs.set('sort', state.db.sort);
    const q = $('#db-q')?.value.trim();
    if (q) qs.set('q', q);
    const data = await api('GET', `/db/tables/${encodeURIComponent(name)}?${qs}`);
    const cols = (state.db.tables.find((t) => t.name === name)?.columns || []).map((c) => c.name);
    if (data.rows[0]) for (const k of Object.keys(data.rows[0])) if (!cols.includes(k)) cols.push(k);
    $('#db-title').textContent = name;
    $('#db-count').textContent = plural(data.total, 'ligne');
    $('#db-grid').innerHTML = `<thead><tr>${cols.map((c) => `<th data-sort-col="${esc(c)}" class="${state.db.sort === c ? 'sorted' : ''}" data-action="db-sort" data-col="${esc(c)}">${esc(c)}${state.db.sort === c ? (state.db.dir === 'asc' ? ' ↑' : ' ↓') : ''}</th>`).join('')}</tr></thead>
      <tbody>${data.rows
        .map((r) => `<tr>${cols.map((c) => {
          const v = r[c];
          if (v === null || v === undefined) return '<td class="db-cell db-null">null</td>';
          const s = typeof v === 'object' ? JSON.stringify(v) : String(v);
          if (c === 'photo_url') return `<td><img class="thumb" src="${esc(s)}" alt="" loading="lazy"></td>`;
          return `<td class="db-cell" title="${esc(s)}">${esc(s)}</td>`;
        }).join('')}</tr>`)
        .join('') || `<tr><td colspan="${cols.length || 1}" class="empty">Aucune ligne.</td></tr>`}</tbody>`;
    pager($('#db-pager'), data, (p) => { state.db.page = p; act(loadDbRows); });
  }

  // ================================================================ Mises à jour & serveur
  function renderServerShell() {
    return `
      <div class="grid grid-2">
        <div class="card">
          <div class="card-head"><h2>⬆️ Mise à jour depuis GitHub</h2><button class="secondary sm" data-action="maj-check">🔄 Vérifier</button></div>
          <div id="maj-box"><p class="muted"><span class="spinner" aria-hidden="true"></span> Lecture de l’état…</p></div>
        </div>
        <div class="card">
          <div class="card-head"><h2>🖥️ Le serveur</h2><button class="danger sm" data-action="restart">🔁 Redémarrer Mon Brémus</button></div>
          <dl class="kv" id="health"></dl>
        </div>
      </div>
      <div class="card">
        <div class="card-head"><h2>📱 Appli Android</h2></div>
        <div id="app-box" class="muted">…</div>
      </div>
      <div class="card">
        <div class="card-head"><h2>🤖 Claude connecté au serveur (MCP)</h2><button class="secondary sm" data-action="mcp-copy">📋 Copier l’adresse</button></div>
        <div id="mcp-box" class="muted">…</div>
      </div>
      <div class="notice info">💡 Le bouton « Mettre à jour » dépose une demande que le serveur traite dans la minute (récupération du code sur GitHub, reconstruction, redémarrage). Il faut avoir installé la mise à jour automatique une fois sur le serveur :<br><code>bash scripts/maj-auto.sh --installer</code></div>`;
  }
  async function loadServer() {
    const [maj, h, mcp] = await Promise.all([api('GET', '/maj'), api('GET', '/health'), api('GET', '/mcp').catch(() => null)]);
    renderMaj(maj);
    renderHealth(h);
    renderMcp(mcp);
    if (maj.demande && !state.majTimer) pollMaj(Date.now());
  }
  function renderMaj(m, extra = '') {
    const box = $('#maj-box');
    if (!box) return;
    const s = m.serveur || {};
    const g = m.github;
    const state_ = m.aJour === true
      ? ['✅', 'Le serveur est à jour', 'Il tourne sur le dernier commit de GitHub.']
      : m.aJour === false
        ? ['⬆️', 'Une nouvelle version est disponible', g ? `« ${g.message} » — publiée ${ago(g.date)}` : '']
        : ['🤷', 'Comparaison impossible', !g ? 'GitHub n’a pas répondu (ou aucun dépôt configuré).' : 'Le serveur ne connaît pas son commit (lancé hors Docker ?).'];
    box.innerHTML = `
      <div class="status-big"><span class="emoji" aria-hidden="true">${state_[0]}</span><div><b>${esc(state_[1])}</b><div class="muted small">${esc(state_[2])}</div></div></div>
      <dl class="kv" style-top>
        <dt>En service</dt><dd>version <b>${esc(s.version)}</b> · commit <code>${esc(shortSha(s.commit))}</code></dd>
        <dt>Sur GitHub</dt><dd>${g ? `<a href="${esc(g.url)}" target="_blank" rel="noopener noreferrer"><code>${esc(shortSha(g.sha))}</code></a> ${esc(g.message)} <span class="faint">· ${esc(ago(g.date))}</span>` : '<span class="faint">inconnu</span>'}</dd>
        <dt>Demande en cours</dt><dd>${m.demande ? `<span class="spinner" aria-hidden="true"></span> ${m.enCours ? 'installation commencée' : 'déposée'} ${esc(ago(m.demande))}` : 'aucune'}</dd>
      </dl>
      ${extra}
      <div class="row" style-top><span class="grow"></span><button data-action="maj-run" ${m.demande ? 'disabled' : ''}>⬆️ Mettre à jour maintenant</button></div>
      ${m.dernierResultat ? `<details style-top ${m.demande ? '' : 'open'}><summary>Dernier résultat</summary><pre class="log">${esc(m.dernierResultat)}</pre></details>` : ''}`;
    const a = m.appli;
    const ab = $('#app-box');
    if (ab) {
      ab.innerHTML = a
        ? `<p>Dernière version publiée : <b>${esc(a.version)}</b> <span class="faint">(${esc(ago(a.publishedAt))})</span></p><div class="row">${a.apkUrl ? `<a class="btn" href="${esc(a.apkUrl)}" rel="noopener noreferrer">⬇️ Télécharger l’APK</a>` : ''}<a href="${esc(a.releaseUrl)}" target="_blank" rel="noopener noreferrer">Voir la publication sur GitHub ›</a></div>`
        : '<p class="muted">Aucune publication d’appli trouvée sur GitHub.</p>';
    }
  }
  function renderMcp(m) {
    const box = $('#mcp-box');
    if (!box) return;
    state.mcpUrl = m ? m.url : null;
    if (!m) { box.innerHTML = '<p>Indisponible pour le moment.</p>'; return; }
    const rows = m.connexions.map((c) => `<div class="access"><div><b>${esc(c.name)}</b><div class="small">connecté ${esc(ago(c.created_at))} · ${c.last_used_at ? `utilisé ${esc(ago(c.last_used_at))}` : 'jamais utilisé'}</div></div><button class="danger sm" data-action="mcp-revoke" data-id="${esc(c.id)}" data-name="${esc(c.name)}">Couper l’accès</button></div>`).join('');
    box.innerHTML = `
      <p>Suis et mets à jour le jeu en parlant à Claude. Dans Claude : <b>Réglages → Connecteurs → Ajouter un connecteur personnalisé</b>, colle cette adresse, puis tape ta clé admin sur la page qui s’ouvre.</p>
      <pre class="log" style-top style-bottom>${esc(m.url)}</pre>
      ${m.secure ? '' : '<div class="notice warn">⚠️ Claude demande une adresse en https : règle PUBLIC_URL dans le fichier .env du serveur.</div>'}
      ${rows || '<p>Aucun assistant connecté.</p>'}`;
  }
  function renderHealth(h) {
    const items = [
      ['Version', h.version],
      ['En ligne depuis', fmtDuration(h.uptimeSeconds)],
      ['Node.js', `${h.node} (${h.platform})`],
      ['Base de données', `${fmtBytes(h.dbSize)}${h.dbFileSize != null ? ` (fichier ${fmtBytes(h.dbFileSize)})` : ''}`],
      ['Emplacement', h.dbPath],
      ['Mémoire', `${fmtBytes(h.memory.rss)} (tas ${fmtBytes(h.memory.heapUsed)} / ${fmtBytes(h.memory.heapTotal)})`],
      ['Requêtes traitées', `${fmtNum(h.requests)}${h.serverErrors ? ` · ${plural(h.serverErrors, 'erreur')} serveur` : ''}`],
      ['Dernière journée calculée', h.lastClosedGameweek ? `${h.lastClosedGameweek.label} — ${fmtDateTime(h.lastClosedGameweek.closed_at)}` : 'aucune'],
      ['Sauvegardes', String(h.backups)],
      ['Heure du serveur', fmtDateTime(h.now)],
    ];
    const el = $('#health');
    if (el) el.innerHTML = items.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('');
  }
  function pollMaj(since) {
    clearTimeout(state.majTimer);
    const tick = async () => {
      let m = null;
      try {
        m = await api('GET', '/maj');
      } catch {
        m = null;
      }
      const elapsed = Date.now() - since;
      if (!m) {
        renderMajOffline();
      } else if (m.demande) {
        const late = !m.enCours && elapsed > 3 * 60 * 1000 ? '<div class="notice warn" style-top>⏳ La demande n’a pas encore été prise en charge. As-tu installé la mise à jour automatique (<code>bash scripts/maj-auto.sh --installer</code>) ?</div>' : '<div class="notice info" style-top><span class="spinner" aria-hidden="true"></span> Mise à jour en cours : le serveur va redémarrer, la page se reconnecte toute seule.</div>';
        renderMaj(m, late);
      } else {
        state.majTimer = null;
        renderMaj(m);
        toast(m.aJour === false ? 'Mise à jour terminée, mais le serveur n’est pas sur le dernier commit : regarde le résultat' : 'Mise à jour terminée ✅', m.aJour !== false);
        heartbeat();
        return;
      }
      if (elapsed > 15 * 60 * 1000) {
        state.majTimer = null;
        toast('La mise à jour prend trop de temps : vérifie le serveur', false);
        return;
      }
      state.majTimer = setTimeout(tick, 5000);
    };
    state.majTimer = setTimeout(tick, 3000);
  }
  function renderMajOffline() {
    const box = $('#maj-box');
    if (box) box.innerHTML = '<div class="status-big"><span class="spinner" aria-hidden="true"></span><div><b>Le serveur redémarre…</b><div class="muted small">Il revient dans quelques secondes avec la nouvelle version.</div></div></div>';
  }
  async function restartServer() {
    if (!(await dialog({ title: 'Redémarrer Mon Brémus ?', text: 'Le serveur s’arrête proprement puis Docker le relance. Les joueurs connectés seront coupés quelques secondes (rien n’est perdu).', ok: '🔁 Redémarrer', danger: true }))) return;
    const since = Date.now();
    const r = await act(() => api('POST', '/redemarrer'));
    if (!r) return;
    $('#overlay-title').textContent = 'Redémarrage…';
    $('#overlay-text').textContent = 'Le serveur s’arrête puis repart. Ne ferme pas la page.';
    $('#overlay').hidden = false;
    const ok = await waitForRestart(since, 120000);
    $('#overlay').hidden = true;
    if (ok) {
      toast('Serveur relancé 🍺');
      refresh();
    } else {
      toast('Le serveur ne répond toujours pas. Vérifie qu’il tourne bien dans Docker (restart: unless-stopped).', false);
    }
  }
  async function waitForRestart(since, timeout) {
    await sleep(1500);
    while (Date.now() - since < timeout) {
      try {
        const health = await fetch('/api/health', { cache: 'no-store' });
        if (health.ok) {
          const res = await fetch('/api/admin/server', { headers: { 'x-admin-key': key }, cache: 'no-store' });
          if (res.ok) {
            const s = await res.json();
            if (s.uptimeSeconds * 1000 < Date.now() - since + 2000) return true;
          }
        }
      } catch {
        // serveur pas encore revenu
      }
      $('#overlay-text').textContent = `Le serveur s’arrête puis repart… (${Math.round((Date.now() - since) / 1000)} s)`;
      await sleep(1500);
    }
    return false;
  }

  // ================================================================ Réglages
  function renderSettingsShell() {
    return `
      <div class="grid grid-2">
        <form class="card" id="maint-form" data-form="maint">
          <div class="card-head"><h2>🛠️ Mode maintenance</h2></div>
          <p class="muted small">Ferme l’appli aux joueurs (le site et cette page restent accessibles).</p>
          <label class="switch" style-top><input type="checkbox" name="active" id="maint-active"> <span id="maint-label">Désactivé</span></label>
          <label class="field" style-top>Message affiché aux joueurs<input name="message" maxlength="300" placeholder="On change les fûts, retour dans 10 minutes 🍺"></label>
          <div class="row" style-top><span class="grow"></span><button type="submit">Enregistrer</button></div>
        </form>
        <form class="card" id="ann-form" data-form="ann">
          <div class="card-head"><h2>📣 Annonce à tous</h2></div>
          <div id="ann-current"></div>
          <label class="field">Message<textarea name="message" maxlength="500" required placeholder="Ce week-end : double journée !"></textarea></label>
          <div class="form-grid" style-top>
            <label class="field">Niveau<select name="level"><option value="info">Info</option><option value="alerte">Alerte</option></select></label>
            <label class="field">Fin (facultatif)<input name="endsAt" type="datetime-local"></label>
          </div>
          <div class="row" style-top><button type="button" class="danger" data-action="ann-delete">Retirer</button><span class="grow"></span><button type="submit">Publier</button></div>
        </form>
      </div>
      <div class="card">
        <div class="card-head"><h2>🛡️ Rôles et permissions</h2></div>
        <p class="muted">Donne un rôle depuis la fiche d’un utilisateur (onglet <a href="#utilisateurs">Utilisateurs</a>). Un modo modère depuis l’appli, avec son propre compte ; l’admin (toi, avec la clé) peut tout faire ici.</p>
        <div id="perm-catalog" style-top></div>
      </div>
      <div class="card">
        <div class="card-head"><h2>🔗 Liens utiles</h2></div>
        <div class="row"><a class="btn" href="/" target="_blank" rel="noopener">Le site</a><a class="btn" href="/jouer/" target="_blank" rel="noopener">Le jeu (web)</a><a href="/cgu" target="_blank" rel="noopener">CGU</a><a href="/confidentialite" target="_blank" rel="noopener">Confidentialité</a></div>
        <p class="muted small" style-top>La clé d’administration se change dans le fichier <code>.env</code> du serveur (<code>ADMIN_KEY</code>), puis redémarre Mon Brémus.</p>
      </div>`;
  }
  async function loadSettings() {
    const a = await api('GET', '/announcement');
    const m = a.maintenance;
    const mf = $('#maint-form');
    mf.active.checked = !!m.active;
    mf.message.value = m.message || '';
    $('#maint-label').textContent = m.active ? `Activé depuis ${fmtDateTime(m.since)}` : 'Désactivé';
    const ann = a.announcement;
    $('#ann-current').innerHTML = ann
      ? `<div class="notice ${ann.level === 'alerte' ? 'bad' : 'info'}"><b>En ligne :</b> ${esc(ann.message)}<div class="muted small">Publiée ${esc(ago(ann.updatedAt))}${ann.endsAt ? ` · jusqu’au ${esc(fmtDateTime(ann.endsAt))}` : ' · sans date de fin'}</div></div>`
      : '<p class="muted">Aucune annonce en ligne.</p>';
    const af = $('#ann-form');
    if (ann && !af.message.value) {
      af.message.value = ann.message;
      af.level.value = ann.level;
      af.endsAt.value = toLocalInput(ann.endsAt);
    }
    $('#maint-pill').hidden = !m.active;
    const p = state.perms;
    $('#perm-catalog').innerHTML = p
      ? `<div class="table-wrap"><table><thead><tr><th>Permission</th><th>Ce qu’elle permet</th>${p.roles.map((r) => `<th class="right">${esc((ROLE_LABEL[r] || [r])[0])}</th>`).join('')}</tr></thead><tbody>${Object.entries(p.permissions)
          .map(([k, l]) => `<tr><td><code>${esc(k)}</code></td><td>${esc(l)}</td>${p.roles.map((r) => `<td class="right">${(p.roleDefaults[r] || []).includes(k) ? '✅' : '—'}</td>`).join('')}</tr>`)
          .join('')}</tbody></table></div>`
      : '';
  }

  // ================================================================ Actions (boutons data-action)
  const ACTIONS = {
    refresh: () => refresh(),
    menu: () => $('#sidebar').classList.toggle('open'),
    logout: async () => { if (await dialog({ title: 'Se déconnecter ?', text: 'La clé admin sera oubliée par cet onglet.', ok: 'Se déconnecter' })) logout(); },
    hide: (b) => { const t = $(b.dataset.target); if (t) t.hidden = true; },
    'goto-reports': () => { state.chat.view = 'reports'; state.chat.reportStatus = 'open'; openTab('chat'); },
    'goto-chat-settings': () => { state.chat.view = 'settings'; openTab('chat'); },
    'goto-photos': () => { openTab('joueurs'); setTimeout(() => ACTIONS['fill-start'](), 200); },

    // Utilisateurs
    'user-open': (b) => act(() => openUser(Number(b.dataset.id))),
    'drawer-close': () => closeDrawer(),
    'role-pick': (b) => {
      state.roleDraft = b.dataset.value;
      const keep = $$('#perm-grid input[name="perm"]:checked:not(:disabled)').map((i) => i.value);
      const u = { ...state.drawerData.user, extraPermissions: keep };
      $('#perm-editor').innerHTML = renderPermEditor(u);
    },
    'role-save': async (b) => {
      const id = Number(b.dataset.id);
      const role = state.roleDraft || state.drawerData.user.role;
      const inherited = new Set(state.perms.roleDefaults[role] || []);
      const permissions = $$('#perm-grid input[name="perm"]:checked').map((i) => i.value).filter((p) => !inherited.has(p));
      if (role === 'admin' && !(await dialog({ title: 'Nommer admin ?', text: 'Ce compte pourra tout modérer depuis l’appli (il n’aura pas pour autant la clé de cette page).', ok: 'Nommer admin' }))) return;
      if (await act(() => api('PATCH', `/users/${id}/role`, { role, permissions }), 'Rôle et permissions enregistrés')) reloadAfterUserChange(id);
    },
    'u-reset': async (b) => {
      if (!(await dialog({ title: 'Mot de passe provisoire', text: `Générer un mot de passe provisoire pour « ${b.dataset.name} » ?\nIl sera déconnecté de tous ses appareils et devra choisir un nouveau mot de passe à la connexion.`, ok: 'Générer' }))) return;
      const r = await act(() => api('POST', `/users/${b.dataset.id}/reset-password`));
      if (!r) return;
      await dialog({ title: `🔑 Mot de passe de ${r.username}`, text: 'Copie-le et envoie-le lui (SMS, WhatsApp…). Il ne sera plus affiché.', html: `<div class="secret">${esc(r.temporaryPassword)}</div>`, ok: 'C’est noté', cancel: false });
      reloadAfterUserChange(Number(b.dataset.id));
    },
    'u-mute': async (b) => {
      const r = await dialog({
        title: `🔇 Sourdine pour « ${b.dataset.name} »`,
        text: 'Il ne pourra plus écrire au salon général ni dans les ligues pendant la durée choisie. Il peut toujours jouer.',
        html: `<label class="field">Durée<select id="mute-minutes">${MUTE_CHOICES.map(([v, l]) => `<option value="${v}" ${v === 60 ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
               <label class="field">Motif (affiché au joueur)<input id="mute-reason" maxlength="200" placeholder="Langage, spam…"></label>`,
        ok: 'Mettre en sourdine',
        danger: true,
        read: () => ({ minutes: Number($('#mute-minutes').value), reason: $('#mute-reason').value.trim() || undefined }),
      });
      if (!r) return;
      if (await act(() => api('POST', `/users/${b.dataset.id}/mute`, r), (x) => `${x.username} en sourdine jusqu’au ${fmtDateTime(x.mutedUntil)}`)) {
        reloadAfterUserChange(Number(b.dataset.id));
        if (state.tab === 'chat') act(loadChat);
      }
    },
    'u-unmute': async (b) => {
      if (await act(() => api('DELETE', `/users/${b.dataset.id}/mute`), `Sourdine levée pour ${b.dataset.name}`)) reloadAfterUserChange(Number(b.dataset.id));
    },
    'u-suspend': async (b) => {
      const on = b.dataset.on === '1';
      const reason = on
        ? await dialog({ title: `Suspendre « ${b.dataset.name} » ?`, text: 'Il ne pourra plus se connecter (ses équipes restent dans les ligues). Tu pourras le réactiver à tout moment.', input: 'Motif (facultatif, affiché au joueur)', ok: 'Suspendre', danger: true, read: (v) => v })
        : await dialog({ title: `Réactiver « ${b.dataset.name} » ?`, text: 'Il pourra de nouveau se connecter.', ok: 'Réactiver' });
      if (reason === null) return;
      if (await act(() => api('POST', `/users/${b.dataset.id}/suspend`, { suspended: on, reason: on && reason ? reason : null }), on ? 'Compte suspendu' : 'Compte réactivé')) reloadAfterUserChange(Number(b.dataset.id));
    },
    'u-logout': async (b) => {
      if (!(await dialog({ title: `Déconnecter « ${b.dataset.name} » partout ?`, text: 'Toutes ses sessions (téléphone, navigateur…) sont fermées. Il pourra se reconnecter avec son mot de passe.', ok: 'Déconnecter' }))) return;
      if (await act(() => api('POST', `/users/${b.dataset.id}/logout`), 'Déconnecté de tous ses appareils')) reloadAfterUserChange(Number(b.dataset.id));
    },
    'u-delete': async (b) => {
      if (!(await dialog({ title: `Supprimer « ${b.dataset.name} » ?`, text: 'Suppression définitive : compte, messages, amis et messages privés. Ses équipes restent dans les ligues sous le nom « Équipe supprimée ».', requireText: 'SUPPRIMER', ok: 'Supprimer', danger: true }))) return;
      if (await act(() => api('DELETE', `/users/${b.dataset.id}`), 'Compte supprimé')) {
        closeDrawer();
        if (state.tab === 'utilisateurs') act(loadUsers);
      }
    },
    'u-chat': (b) => {
      closeDrawer();
      Object.assign(state.chat, { view: 'messages', room: 'all', page: 1, userId: Number(b.dataset.id), userName: b.dataset.name });
      openTab('chat');
    },
    'u-journal': (b) => {
      closeDrawer();
      Object.assign(state.journal, { page: 1, type: '', userId: Number(b.dataset.id), userName: b.dataset.name });
      openTab('journal');
    },
    'league-goto': (b) => { closeDrawer(); state.leagues.id = Number(b.dataset.id); openTab('ligues'); },

    // Chat
    'chat-view': (b) => { state.chat.view = b.dataset.value; act(loadChat); },
    'chat-room': (b) => { state.chat.room = b.dataset.value; state.chat.page = 1; act(loadChatMessages); },
    'chat-user-clear': () => { state.chat.userId = null; state.chat.page = 1; act(loadChatMessages); },
    'report-status': (b) => { state.chat.reportStatus = b.dataset.value; act(loadReports); },
    'msg-del-general': async (b) => {
      if (!(await dialog({ title: 'Supprimer ce message ?', text: 'Il disparaît du salon général pour tout le monde.', ok: 'Supprimer', danger: true }))) return;
      if (await act(() => api('DELETE', `/chat/messages/${b.dataset.id}`), 'Message supprimé')) afterMessageDelete();
    },
    'msg-del-league': async (b) => {
      if (!(await dialog({ title: 'Retirer ce message ?', text: 'Il disparaît du chat de la ligue pour tous ses membres.', ok: 'Retirer', danger: true }))) return;
      if (await act(() => api('DELETE', `/messages/${b.dataset.id}`), 'Message retiré')) afterMessageDelete();
    },
    'report-resolve': async (b) => {
      const mode = b.dataset.mode;
      let body = { action: mode };
      if (mode === 'delete_mute') {
        const r = await dialog({
          title: 'Supprimer et mettre en sourdine',
          html: `<label class="field">Durée de la sourdine<select id="rep-minutes">${MUTE_CHOICES.map(([v, l]) => `<option value="${v}" ${v === 1440 ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
                 <label class="field">Note (facultatif)<input id="rep-note" maxlength="200"></label>`,
          ok: 'Appliquer',
          danger: true,
          read: () => ({ minutes: Number($('#rep-minutes').value), note: $('#rep-note').value.trim() || undefined }),
        });
        if (!r) return;
        body = { ...body, ...r };
      }
      if (await act(() => api('POST', `/chat/reports/${b.dataset.id}/resolve`, body), (x) => x.resolution)) { act(loadReports); heartbeat(); }
    },
    'word-add': () => {
      const input = $('#word-add');
      const words = input.value.split(/[,;\n]/).map((w) => w.trim().toLowerCase()).filter(Boolean);
      for (const w of words) if (!state.chat.words.includes(w)) state.chat.words.push(w);
      input.value = '';
      renderWords();
      input.focus();
    },
    'word-remove': (b) => { state.chat.words.splice(Number(b.dataset.i), 1); renderWords(); },

    // Joueurs
    'player-new': () => showPlayerForm(null),
    'player-edit': (b) => showPlayerForm(state.players.rows.find((p) => p.id === Number(b.dataset.id))),
    'photo-edit': (b) => showPhotoForm(state.players.rows.find((p) => p.id === Number(b.dataset.id))),
    'photo-delete': async (b) => {
      if (!(await dialog({ title: 'Supprimer la photo ?', text: 'Le joueur retrouvera son visage dessiné dans l’appli.', ok: 'Supprimer', danger: true }))) return;
      if (await act(() => api('DELETE', `/players/${b.dataset.id}/photo`), 'Photo supprimée')) { $('#photo-form').hidden = true; loadPlayers(); }
    },
    'player-toggle': async (b) => {
      const on = b.dataset.on === '1';
      if (await act(() => api('PATCH', `/players/${b.dataset.id}`, { unavailable: on }), on ? 'Joueur marqué indisponible 🚑' : 'Joueur de nouveau disponible')) loadPlayers();
    },
    'player-delete': async (b) => {
      if (!(await dialog({ title: `Supprimer ${b.dataset.name} ?`, text: 'Le joueur disparaît de la base, avec sa photo et ses notes.', ok: 'Supprimer', danger: true }))) return;
      try {
        await api('DELETE', `/players/${b.dataset.id}`);
        toast(`${b.dataset.name} supprimé`);
      } catch (e) {
        if (!/effectif/.test(e.message)) return toast(e.message, false);
        if (!(await dialog({ title: 'Il est dans des effectifs', text: `${e.message}`, ok: 'Forcer la suppression', danger: true }))) return;
        if (!(await act(() => api('DELETE', `/players/${b.dataset.id}?force=1`), `${b.dataset.name} supprimé, managers remboursés`))) return;
      }
      loadPlayers();
    },
    'players-remove-all': async () => {
      const r = await dialog({
        title: '🗑️ Retirer TOUS les joueurs ?',
        text: 'La base des joueurs est vidée (photos et notes comprises). La mise à jour automatique des effectifs se met en pause : « Réinitialiser… » → « Recharger les vrais joueurs du Top 14 » la relance.',
        html: '<label class="check"><input type="checkbox" id="rm-force"> Forcer même si des ligues sont en cours (les effectifs sont vidés et les managers remboursés)</label>',
        requireText: 'RETIRER TOUS LES JOUEURS',
        ok: 'Tout retirer',
        danger: true,
        read: (v) => ({ confirm: v, force: $('#rm-force').checked }),
      });
      if (!r) return;
      if (await act(() => api('POST', '/players/remove-all', r), (x) => plural(x.removed, 'joueur retiré', 'joueurs retirés'))) { state.players.page = 1; loadPlayers(); }
    },
    't14-sync': async () => {
      if (await act(() => api('POST', '/top14/sync'), 'Mise à jour lancée 🏉')) setTimeout(() => { if (state.tab === 'top14') loadTop14().catch(() => {}); }, 1500);
    },
    't14-step': (b) => {
      const s = $('#t14-round');
      const i = s.selectedIndex + Number(b.dataset.d);
      if (i < 0 || i >= s.options.length) return;
      s.selectedIndex = i;
      act(loadTop14Round);
    },
    't14-edit': async (b) => {
      const m = state.top14.round.matches.find((x) => x.id === Number(b.dataset.id));
      const num = (id, label, v) => `<label class="field">${label}<input id="${id}" type="number" min="0" max="200" value="${v ?? ''}"></label>`;
      const r = await dialog({
        title: `${m.home.club} – ${m.away.club}`,
        text: 'La correction remplace les données lues sur Internet, et les notes estimées sont refaites.',
        html: `<div class="form-grid">
            <label class="field">État<select id="t14-st">${Object.entries(MATCH_STATE).map(([k, [l]]) => `<option value="${k}" ${k === m.status ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
            <label class="field">Coup d’envoi<input id="t14-ko" type="datetime-local" value="${m.kickoff ? toLocalInput(m.kickoff) : ''}"></label>
            ${num('t14-hs', `Score ${esc(m.home.club)}`, m.home.score)}${num('t14-as', `Score ${esc(m.away.club)}`, m.away.score)}
            ${num('t14-ht', `Essais ${esc(m.home.club)}`, m.home.tries)}${num('t14-at', `Essais ${esc(m.away.club)}`, m.away.tries)}
          </div>${m.edited ? '<label class="check"><input type="checkbox" id="t14-auto"> Annuler ma correction et reprendre la mise à jour automatique</label>' : ''}`,
        ok: 'Enregistrer',
        read: () => {
          if ($('#t14-auto')?.checked) return { auto: true };
          const n = (id) => ($(id).value === '' ? null : Number($(id).value));
          return { status: $('#t14-st').value, kickoff: $('#t14-ko').value ? new Date($('#t14-ko').value).toISOString() : null, home_score: n('#t14-hs'), away_score: n('#t14-as'), home_tries: n('#t14-ht'), away_tries: n('#t14-at') };
        },
      });
      if (r && (await act(() => api('PATCH', `/top14/matches/${m.id}`, r), 'Match enregistré'))) loadTop14().catch(() => {});
    },
    'players-reset': async () => {
      const r = await dialog({
        title: '🔄 Réinitialiser les joueurs',
        html: `<label class="check"><input type="radio" name="reset-mode" value="top14" checked> <span><b>Recharger les vrais joueurs du Top 14</b> (annule les corrections à la main et relance la mise à jour automatique)</span></label>
               <label class="check"><input type="radio" name="reset-mode" value="availability"> Tout le monde redevient disponible (blessures effacées)</label>
               <label class="check"><input type="radio" name="reset-mode" value="prices"> Tous les prix recalculés</label>
               <label class="check"><input type="radio" name="reset-mode" value="demo"> Joueurs fictifs de démonstration (efface tous les joueurs actuels et met la mise à jour en pause)</label>
               <label class="check"><input type="checkbox" id="reset-force"> Forcer même si des ligues sont en cours</label>`,
        ok: 'Continuer',
        read: () => ({ mode: $('input[name="reset-mode"]:checked').value, force: $('#reset-force').checked }),
      });
      if (!r) return;
      if (r.mode === 'demo') {
        const c = await dialog({ title: 'Réimporter la base de démo ?', text: 'Tous les joueurs actuels (et leurs photos) sont effacés puis remplacés par la base de démonstration.', requireText: 'REINITIALISER', ok: 'Réinitialiser', danger: true });
        if (!c) return;
        r.confirm = c;
      }
      if (r.mode === 'top14') r.confirm = 'REINITIALISER';
      if (await act(() => api('POST', '/players/reset', r), (x) => (x.mode === 'demo' ? `${x.added} joueurs de démo importés` : x.mode === 'top14' ? `Top 14 rechargé : ${plural(x.added, 'joueur ajouté', 'joueurs ajoutés')}, ${x.updated} mis à jour` : `${plural(x.updated, 'joueur')} mis à jour`))) { state.players.page = 1; refresh(); }
    },
    'fill-start': async () => {
      if (!(await dialog({ title: '📷 Remplir les photos manquantes ?', text: 'Pour chaque joueur sans photo, le serveur cherche une photo libre sur Wikipédia et Wikimedia Commons (auteur crédité). Ça se fait déjà tout seul après chaque mise à jour des effectifs ; ce bouton relance la recherche pour tout le monde. Tu peux fermer la page.', ok: 'Lancer' }))) return;
      const s = await act(() => api('POST', '/photos/fill'), 'Recherche des photos lancée 📷');
      if (s) renderFill(s);
    },
    'fill-stop': async () => { const s = await act(() => api('DELETE', '/photos/fill'), 'Arrêt demandé'); if (s) renderFill(s); },
    'import-example': (b) => { $(`[data-csv="${b.dataset.kind}"]`).value = EXAMPLES[b.dataset.kind]; },
    'import-preview': async (b) => {
      const kind = b.dataset.kind;
      const csv = $(`[data-csv="${kind}"]`).value.trim();
      if (!csv) return toast('Colle ou choisis un fichier CSV', false);
      const p = await act(() => api('POST', '/import/preview', { kind, csv }));
      if (p) { state.imports[kind] = csv; renderPreview(kind, p); }
    },
    'import-commit': async (b) => {
      const kind = b.dataset.kind;
      const csv = $(`[data-csv="${kind}"]`).value.trim();
      if (csv !== state.imports[kind]) return toast('Le CSV a changé depuis l’aperçu : relance l’aperçu', false);
      if (!(await dialog({ title: 'Valider l’import ?', text: kind === 'players' ? 'Les joueurs valides seront créés ou mis à jour.' : 'Les notes valides seront enregistrées (une note existante est remplacée).', ok: 'Importer' }))) return;
      const r = await act(() => api('POST', `/${kind}/import`, { csv }));
      if (!r) return;
      toast(plural(r.upserted, 'ligne importée', 'lignes importées') + (r.photos?.saved ? ` · ${plural(r.photos.saved, 'photo')}` : '') + (r.errors.length ? ` · ${plural(r.errors.length, 'erreur')} : ${r.errors.slice(0, 3).join(' / ')}` : ''), !r.errors.length);
      $(`[data-preview="${kind}"]`).innerHTML = '';
      b.disabled = true;
      state.imports[kind] = null;
      state.days.gameweeks = null;
      if (kind === 'players') loadPlayers();
      else { $('#stats-gw').innerHTML = ''; act(loadStatsTab); }
    },

    // Ligues
    'league-open': (b) => act(() => loadLeagueDetail(Number(b.dataset.id))).then(() => $('#league-detail')?.scrollIntoView({ behavior: 'smooth', block: 'start' })),
    'league-close': () => { state.leagues.id = null; $('#league-detail').hidden = true; renderLeagues(); },
    'league-owner': async (b) => {
      if (!(await dialog({ title: 'Transférer la présidence', text: `« ${b.dataset.name} » devient président(e) de la ligue.`, ok: 'Transférer' }))) return;
      if (await act(() => api('POST', `/leagues/${b.dataset.league}/owner`, { memberId: Number(b.dataset.id) }), 'Présidence transférée')) loadLeagues();
    },
    'league-exclude': async (b) => {
      if (!(await dialog({ title: `Exclure « ${b.dataset.name} » ?`, text: 'Son équipe est retirée de la ligue et ses joueurs redeviennent libres au mercato. Ses enchères en cours sont annulées.', requireText: 'EXCLURE', ok: 'Exclure', danger: true }))) return;
      if (await act(() => api('DELETE', `/leagues/${b.dataset.league}/members/${b.dataset.id}`), (x) => `${x.team_name} exclue · ${plural(x.freedPlayers, 'joueur libéré', 'joueurs libérés')}`)) loadLeagues();
    },
    'league-delete': async (b) => {
      if (!(await dialog({ title: `Supprimer la ligue « ${b.dataset.name} » ?`, text: 'Effectifs, matchs et messages seront effacés définitivement.', requireText: 'SUPPRIMER', ok: 'Supprimer', danger: true }))) return;
      if (await act(() => api('DELETE', `/leagues/${b.dataset.id}`), 'Ligue supprimée')) {
        state.leagues.id = null;
        $('#league-detail').hidden = true;
        loadLeagues();
      }
    },

    // Journées & notes
    'days-view': (b) => { state.days.view = b.dataset.value; act(loadDays); },
    'gw-save': async (b) => {
      const n = b.dataset.n;
      const v = $(`[data-gw-date="${n}"]`).value;
      if (!v) return toast('Date invalide', false);
      if (await act(() => api('PUT', `/gameweeks/${n}`, { firstKickoff: new Date(v).toISOString(), label: $(`[data-gw-label="${n}"]`).value.trim() || undefined }), `Journée ${n} enregistrée`)) loadGameweeks();
    },
    'gw-simulate': async (b) => {
      const n = b.dataset.n;
      if (!(await dialog({ title: `Simuler la journée ${n} ?`, text: 'Génère des notes ALÉATOIRES (à utiliser seulement pour tester).', ok: 'Simuler', danger: true }))) return;
      if (await act(() => api('POST', '/stats/simulate', { gameweek: Number(n) }), (r) => `${r.players} notes générées pour la J${n}`)) { $('#stats-gw') && ($('#stats-gw').innerHTML = ''); loadGameweeks(); }
    },
    'gw-close': async (b) => {
      const n = b.dataset.n;
      if (!(await dialog({ title: `Calculer la journée ${n} ?`, text: 'Tous les matchs de toutes les ligues seront calculés avec les notes enregistrées.', ok: 'Calculer' }))) return;
      const r = await act(() => api('POST', '/gameweeks/close', { gameweek: Number(n) }));
      if (!r) return;
      const lines = (Array.isArray(r) ? r : []).map((x) => `Ligue ${x.leagueId} : ${plural(x.fixtures, 'match')}${x.seasonFinished ? ' — saison terminée 🏆' : ''}`);
      toast(`Journée ${n} calculée\n${lines.join('\n')}`);
      loadGameweeks();
    },
    'stat-edit': (b) => showStatForm(state.days.stats.find((s) => s.player_id === Number(b.dataset.id))),
    'stat-delete': async (b) => {
      if (!(await dialog({ title: 'Effacer ces stats ?', text: 'Le joueur sera considéré comme absent de la feuille de match.', ok: 'Effacer', danger: true }))) return;
      if (await act(() => api('DELETE', `/stats/${b.dataset.id}/${b.dataset.gw}`), 'Stats effacées')) { $('#stat-form').hidden = true; loadStats(); }
    },

    // Journal
    'journal-type': (b) => { state.journal.type = b.dataset.value; state.journal.page = 1; act(loadJournal); },
    'journal-user-clear': () => { state.journal.userId = null; state.journal.page = 1; act(loadJournal); },
    'journal-export': () => exportJournal(),

    // Base de données
    'db-table': (b) => { Object.assign(state.db, { table: b.dataset.name, page: 1, sort: '', dir: 'desc' }); if ($('#db-q')) $('#db-q').value = ''; act(loadDbRows); },
    'db-sort': (b) => {
      const c = b.dataset.col;
      if (state.db.sort === c) state.db.dir = state.db.dir === 'asc' ? 'desc' : 'asc';
      else Object.assign(state.db, { sort: c, dir: 'asc' });
      state.db.page = 1;
      act(loadDbRows);
    },
    'db-download': async (b) => {
      b.disabled = true;
      await act(() => downloadFile('/db/backup', 'bremus.db'), (n) => `Sauvegarde ${n} téléchargée 💾`);
      b.disabled = false;
      if (state.tab === 'base') loadDb();
    },
    'backup-create': async (b) => {
      b.disabled = true;
      const r = await act(() => api('POST', '/backups'), (x) => `Sauvegarde ${x.name} créée (${fmtBytes(x.size)})`);
      b.disabled = false;
      if (r) loadDb();
    },
    'backup-download': (b) => act(() => downloadFile(`/backups/${encodeURIComponent(b.dataset.name)}`, b.dataset.name), 'Téléchargement lancé'),

    // Serveur
    'maj-check': async (b) => {
      b.disabled = true;
      const m = await act(() => api('GET', '/maj?rafraichir=1'));
      b.disabled = false;
      if (m) renderMaj(m);
    },
    'maj-run': async () => {
      if (!(await dialog({ title: '⬆️ Mettre à jour Mon Brémus ?', text: 'Le serveur récupère la dernière version sur GitHub, se reconstruit puis redémarre (une sauvegarde de la base est faite avant). Compte 1 à 5 minutes ; les joueurs seront coupés quelques secondes.', ok: 'Mettre à jour' }))) return;
      const r = await act(() => api('POST', '/maj'), 'Demande de mise à jour envoyée');
      if (!r) return;
      act(async () => renderMaj(await api('GET', '/maj'), '<div class="notice info" style-top><span class="spinner" aria-hidden="true"></span> En attente de prise en charge par le serveur (moins d’une minute)…</div>'));
      pollMaj(Date.now());
    },
    restart: () => restartServer(),
    'mcp-copy': async () => {
      if (!state.mcpUrl) return;
      try {
        await navigator.clipboard.writeText(state.mcpUrl);
        toast('Adresse copiée');
      } catch {
        toast('Copie impossible : sélectionne l’adresse à la main', false);
      }
    },
    'mcp-revoke': async (b) => {
      if (!(await dialog({ title: `Couper l’accès de ${b.dataset.name} ?`, text: 'L’assistant ne pourra plus rien voir ni faire sur le serveur. Tu pourras le reconnecter avec ta clé admin.', ok: 'Couper l’accès', danger: true }))) return;
      if (await act(() => api('DELETE', `/mcp/${b.dataset.id}`), 'Accès coupé')) loadServer();
    },

    // Réglages
    'ann-delete': async () => {
      if (!(await dialog({ title: 'Retirer l’annonce ?', text: 'Elle disparaîtra de l’appli.', ok: 'Retirer', danger: true }))) return;
      if (await act(() => api('DELETE', '/announcement'), 'Annonce retirée')) { $('#ann-form').reset(); loadSettings(); }
    },
  };
  function afterMessageDelete() {
    if (state.drawerId) act(() => openUser(state.drawerId));
    if (state.tab === 'chat') act(loadChat);
  }

  // ================================================================ Formulaires
  const FORMS = {
    'league-rename': async (form) => {
      if (await act(() => api('PATCH', `/leagues/${form.dataset.id}`, { name: form.name.value }), 'Ligue renommée')) loadLeagues();
    },
    player: async (form) => {
      const f = form.elements;
      const body = {
        first_name: f.first_name.value.trim(), last_name: f.last_name.value.trim(), club: f.club.value.trim(),
        position: f.position.value, price: Number(f.price.value), unavailable: f.unavailable.checked,
      };
      if (f.active) body.active = f.active.checked;
      const id = form.dataset.id;
      const r = await act(() => (id ? api('PATCH', `/players/${id}`, body) : api('POST', '/players', body)), (x) => (id ? 'Joueur modifié' : x.autoPhoto ? 'Joueur ajouté 🏉 · recherche de sa photo en cours 📷' : 'Joueur ajouté 🏉'));
      if (!r) return;
      $('#player-form').hidden = true;
      loadPlayers();
      if (!id && r.autoPhoto) setTimeout(() => { if (state.tab === 'joueurs') act(loadPlayers); }, 6000);
    },
    photo: async (form) => {
      const id = form.dataset.id;
      const file = form.elements.file.files[0];
      const credit = form.elements.credit.value.trim() || null;
      if (file) {
        if (file.size > MAX_PHOTO) return toast('Photo trop lourde (2 Mo maximum)', false);
        if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return toast('Format accepté : JPEG, PNG ou WebP', false);
        const image = await act(() => readAsDataUrl(file));
        if (!image) return;
        if (await act(() => api('PUT', `/players/${id}/photo`, { image, credit }), 'Photo enregistrée 📷')) { $('#photo-form').hidden = true; loadPlayers(); }
        return;
      }
      const p = state.players.rows.find((x) => x.id === Number(id));
      if (!p?.photo) return toast('Choisis d’abord une image', false);
      if (await act(() => api('PATCH', `/players/${id}/photo`, { credit }), 'Crédit enregistré')) { $('#photo-form').hidden = true; loadPlayers(); }
    },
    stat: async (form) => {
      const f = form.elements;
      const body = {
        playerId: Number(form.dataset.id), gameweek: Number(form.dataset.gw), played: f.played.checked,
        minutes: Number(f.minutes.value || 0), rating: Number(f.rating.value || 0), tries: Number(f.tries.value || 0),
        conversions: Number(f.conversions.value || 0), penalties: Number(f.penalties.value || 0), drop_goals: Number(f.drop_goals.value || 0),
      };
      if (await act(() => api('PUT', '/stats', body), (x) => `Stats de ${x.player} enregistrées`)) { $('#stat-form').hidden = true; loadStats(); }
    },
    'gw-new': async (form) => {
      const n = Number(form.number.value);
      if (state.days.gameweeks?.some((g) => g.number === n)) return toast(`La journée ${n} existe déjà : modifie-la dans le tableau`, false);
      if (await act(() => api('PUT', `/gameweeks/${n}`, { firstKickoff: new Date(form.date.value).toISOString(), label: form.label.value.trim() || undefined }), `Journée ${n} créée 📅`)) {
        form.reset();
        state.days.gameweeks = null;
        if ($('#stats-gw')) $('#stats-gw').innerHTML = '';
        loadGameweeks();
      }
    },
    'chat-settings': async (form) => {
      const pending = $('#word-add').value.trim();
      if (pending) ACTIONS['word-add']();
      const body = {
        generalClosed: form.generalClosed.checked,
        closedMessage: form.closedMessage.value.trim(),
        slowModeSeconds: Number(form.slowModeSeconds.value),
        filterMode: ($('input[name="filterMode"]:checked', form) || {}).value || 'mask',
        filterWords: state.chat.words,
      };
      if (body.generalClosed && !(await dialog({ title: 'Fermer le salon général ?', text: 'Plus personne ne pourra y écrire (sauf l’équipe de modération).', ok: 'Fermer le salon', danger: true }))) return;
      if (await act(() => api('PUT', '/chat/settings', body), 'Réglages du chat enregistrés')) loadChatSettings();
    },
    maint: async (form) => {
      const active = form.active.checked;
      if (active && !(await dialog({ title: 'Activer la maintenance ?', text: 'Les joueurs ne pourront plus utiliser l’appli tant que tu ne la désactives pas.', ok: 'Activer', danger: true }))) return;
      if (await act(() => api('PUT', '/maintenance', { active, message: form.message.value.trim() || undefined }), active ? 'Maintenance activée 🛠️' : 'Maintenance désactivée, l’appli est rouverte')) { loadSettings(); heartbeat(); }
    },
    ann: async (form) => {
      const body = { message: form.message.value.trim(), level: form.level.value, endsAt: form.endsAt.value ? new Date(form.endsAt.value).toISOString() : null };
      if (await act(() => api('PUT', '/announcement', body), 'Annonce publiée 📣')) loadSettings();
    },
  };

  // ================================================================ Filtres (recherche à la frappe)
  const FILTERS = {
    users: debounce(() => { state.users.page = 1; act(loadUsers); }),
    players: debounce(() => { state.players.page = 1; act(loadPlayers); }),
    stats: debounce(() => { $('#stat-form').hidden = true; act(loadStats); }),
    journal: debounce(() => { state.journal.page = 1; act(loadJournal); }),
    chat: debounce(() => { state.chat.page = 1; act(loadChatMessages); }),
    db: debounce(() => { state.db.page = 1; act(loadDbRows); }),
    leagues: () => renderLeagues(),
  };

  // ================================================================ Branchements
  function bind() {
    $('#dialog-cancel').addEventListener('click', () => $('#dialog').close('cancel'));
    $('#login-form').addEventListener('submit', (e) => { e.preventDefault(); connect($('#key').value.trim()); });
    for (const t of $$('.nav')) t.addEventListener('click', () => openTab(t.dataset.tab));
    window.addEventListener('hashchange', () => { if (key && location.hash.slice(1) && location.hash.slice(1) !== state.tab) openTab(location.hash.slice(1)); });
    $('#drawer-back').addEventListener('click', closeDrawer);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !$('#drawer').hidden && !$('#dialog').open) closeDrawer();
      if (e.key === 'Enter' && e.target.id === 'word-add') { e.preventDefault(); ACTIONS['word-add'](); }
    });
    document.addEventListener('click', (e) => {
      const b = e.target.closest('[data-action]');
      if (!b || b.disabled || !ACTIONS[b.dataset.action]) return;
      if (b.tagName === 'TR' && e.target.closest('button, a, input, select, label')) return;
      e.preventDefault();
      ACTIONS[b.dataset.action](b);
    });
    document.addEventListener('submit', (e) => {
      const form = e.target.closest('[data-form]');
      if (!form) return;
      e.preventDefault();
      FORMS[form.dataset.form](form);
    });
    const onFilter = (e) => {
      const host = e.target.closest('[data-filter]');
      if (host && FILTERS[host.dataset.filter]) FILTERS[host.dataset.filter]();
    };
    document.addEventListener('input', onFilter);
    document.addEventListener('change', (e) => {
      if (e.target.matches('select') || e.target.type === 'checkbox') onFilter(e);
      if (e.target.id === 't14-round') act(loadTop14Round);
      if (e.target.id === 'maint-active') $('#maint-label').textContent = e.target.checked ? 'Activé (pense à enregistrer)' : 'Désactivé (pense à enregistrer)';
      const input = e.target.closest('[data-file]');
      if (input?.files[0]) {
        const r = new FileReader();
        r.onload = () => { $(`[data-csv="${input.dataset.file}"]`).value = r.result; };
        r.readAsText(input.files[0], 'utf-8');
      }
    });
    document.addEventListener('submit', (e) => { if (e.target.matches('.toolbar')) e.preventDefault(); }, true);
  }

  document.addEventListener('DOMContentLoaded', () => {
    bind();
    if (key) connect(key);
    else $('#key').focus();
  });
})();
