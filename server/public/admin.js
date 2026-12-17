// Mon Brémus — console d'administration (page /admin).
// JavaScript sans dépendance, chargé depuis le serveur (CSP stricte : aucun script ni style inline).
'use strict';

(() => {
  const KEY_STORAGE = 'bremus.admin';
  const STATUS = { mercato: ['Mercato', 'warn'], season: ['Saison en cours', 'info'], finished: ['Terminée', 'ok'] };
  const EXAMPLES = {
    players: 'prenom;nom;club;poste;prix\nJean;Dupont;Stade Toulousain;DM;35\nPierre;Martin;Union Bordeaux-Bègles;AIL;28',
    stats: 'journee;prenom;nom;club;minutes;note;essais;transformations;penalites;drops\n1;Jean;Dupont;Stade Toulousain;80;7.5;1;0;0;0\n1;Pierre;Martin;Union Bordeaux-Bègles;65;6;0;0;0;0',
  };
  const IMPORT_INFO = {
    players: {
      title: '📥 Importer des joueurs (CSV)',
      help: 'Colonnes : <code>prenom;nom;club;poste;prix</code> (+ facultatives <code>photo</code> = adresse http(s) d’une image que tu as le droit d’utiliser, et <code>credit_photo</code>). Postes : PIL, TAL, 2L, 3L, DM, DO, CEN, AIL, ARR (ou « pilier », « ailier »…). Un joueur existant (même prénom + nom + club) est mis à jour. Séparateur <code>;</code> ou <code>,</code> (export Excel OK).',
      cols: ['prenom', 'nom', 'club', 'poste', 'prix'],
    },
    stats: {
      title: '📥 Importer les notes d\'une journée (CSV)',
      help: 'Colonnes : <code>journee;prenom;nom;club;minutes;note;essais;transformations;penalites;drops</code>. Un joueur absent du fichier = n\'a pas joué. Note sur 10.',
      cols: ['journee', 'prenom', 'nom', 'club', 'minutes', 'note', 'essais', 'transformations', 'penalites', 'drops'],
    },
  };

  let key = sessionStorage.getItem(KEY_STORAGE) || '';
  const state = {
    tab: 'tableau',
    overview: null,
    positions: [],
    users: { page: 1 },
    players: { page: 1, rows: [] },
    audit: { page: 1 },
    leagueId: null,
    messages: [],
    stats: [],
    imports: { players: null, stats: null },
  };

  // ---------------------------------------------------------------- Utilitaires
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const fmtDate = (iso) => (iso ? new Date(iso).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');
  const fmtDateTime = (iso) => (iso ? new Date(iso).toLocaleString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');
  const fmtBytes = (n) => (n == null ? '—' : n < 1024 ? `${n} o` : n < 1048576 ? `${(n / 1024).toFixed(1)} Ko` : n < 1073741824 ? `${(n / 1048576).toFixed(1)} Mo` : `${(n / 1073741824).toFixed(2)} Go`);
  const plural = (n, word) => `${n} ${word}${n > 1 ? 's' : ''}`;
  function fmtDuration(s) {
    const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
    return d ? `${d} j ${h} h` : h ? `${h} h ${m} min` : `${m} min ${s % 60} s`;
  }
  function ago(iso) {
    if (!iso) return 'jamais';
    const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
    if (s < 60) return 'à l\'instant';
    if (s < 3600) return `il y a ${Math.floor(s / 60)} min`;
    if (s < 86400) return `il y a ${Math.floor(s / 3600)} h`;
    if (s < 30 * 86400) return `il y a ${Math.floor(s / 86400)} j`;
    return fmtDate(iso);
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

  function toast(msg, ok = true) {
    const t = $('#toast');
    t.textContent = msg;
    t.className = ok ? 'ok' : 'bad';
    t.hidden = false;
    clearTimeout(t._h);
    t._h = setTimeout(() => (t.hidden = true), ok ? 3500 : 8000);
  }

  /**
   * Boîte de dialogue (remplace confirm/prompt). Options : title, text, ok, danger, input (placeholder),
   * value, requireText (texte à recopier pour confirmer), html (contenu en plus), cancel (false = pas d'annulation).
   * Renvoie la valeur saisie (ou true) si confirmé, null sinon.
   */
  function dialog(opts) {
    const d = $('#dialog');
    $('#dialog-title').textContent = opts.title || 'Confirmer';
    $('#dialog-text').textContent = opts.text || '';
    $('#dialog-extra').innerHTML = opts.html || '';
    const input = $('#dialog-input');
    const okBtn = $('#dialog-ok');
    const cancelBtn = $('#dialog-cancel');
    input.hidden = !(opts.input || opts.requireText);
    input.value = opts.value || '';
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
        resolve(opts.input || opts.requireText ? input.value.trim() : true);
      };
      d.returnValue = '';
      d.showModal();
      (input.hidden ? (opts.cancel === false ? okBtn : cancelBtn) : input).focus();
    });
  }

  async function api(method, path, body) {
    const res = await fetch('/api/admin' + path, {
      method,
      headers: { 'x-admin-key': key, ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const json = await res.json().catch(() => ({}));
    if (res.status === 401 && path !== '/dashboard') {
      logout();
      throw new Error('Clé admin refusée : reconnecte-toi');
    }
    if (!res.ok) throw new Error(json.error || `Erreur ${res.status}`);
    return json;
  }

  /** Lance une action avec message de succès / erreur. */
  async function act(fn, success) {
    try {
      const r = await fn();
      if (success) toast(typeof success === 'function' ? success(r) : success);
      return r;
    } catch (e) {
      toast(e.message, false);
      return undefined;
    }
  }

  function pager(el, data, onPage) {
    const pages = Math.max(1, Math.ceil(data.total / data.pageSize));
    el.innerHTML = `<span>${plural(data.total, 'résultat')} · page ${data.page}/${pages}</span>
      <button class="secondary sm" data-page="${data.page - 1}" ${data.page <= 1 ? 'disabled' : ''} aria-label="Page précédente">‹</button>
      <button class="secondary sm" data-page="${data.page + 1}" ${data.page >= pages ? 'disabled' : ''} aria-label="Page suivante">›</button>`;
    el.onclick = (e) => {
      const b = e.target.closest('[data-page]');
      if (b && !b.disabled) onPage(Number(b.dataset.page));
    };
  }

  // ---------------------------------------------------------------- Connexion
  async function connect(k) {
    key = k;
    try {
      const res = await fetch('/api/admin/dashboard', { headers: { 'x-admin-key': key } });
      if (!res.ok) throw new Error(res.status === 401 ? 'Clé admin invalide' : `Erreur ${res.status}`);
      sessionStorage.setItem(KEY_STORAGE, key);
      $('#login').hidden = true;
      $('#app').hidden = false;
      await loadCommon();
      openTab(location.hash.slice(1) || 'tableau');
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
    $('#app').hidden = true;
    $('#login').hidden = false;
    $('#key').value = '';
    $('#key').focus();
  }

  async function loadCommon() {
    const [rules, health] = await Promise.all([
      fetch('/api/rules').then((r) => r.json()).catch(() => ({ positions: [] })),
      fetch('/api/health').then((r) => r.json()).catch(() => ({ version: '?' })),
    ]);
    state.positions = rules.positions || [];
    $('#version').textContent = `version ${health.version}`;
    const posOptions = state.positions.map((p) => `<option value="${esc(p.id)}">${esc(p.id)} — ${esc(p.label)}</option>`).join('');
    if ($('#players-position').options.length <= 1) $('#players-position').insertAdjacentHTML('beforeend', posOptions);
  }

  // ---------------------------------------------------------------- Onglets
  const LOADERS = {
    tableau: loadDashboard,
    comptes: loadUsers,
    ligues: loadLeagues,
    joueurs: loadPlayers,
    journees: loadGameweeks,
    stats: loadStatsTab,
    comptoir: loadMessages,
    sauvegardes: loadBackups,
    serveur: loadServer,
    journal: loadAudit,
  };
  function openTab(name) {
    if (!LOADERS[name]) name = 'tableau';
    state.tab = name;
    if (location.hash.slice(1) !== name) history.replaceState(null, '', `#${name}`);
    for (const b of $$('.tab')) b.setAttribute('aria-selected', String(b.dataset.tab === name));
    for (const p of $$('.panel')) p.hidden = p.id !== `tab-${name}`;
    refresh();
  }
  function refresh() {
    act(() => LOADERS[state.tab]());
    updateMaintenancePill();
  }
  async function updateMaintenancePill() {
    const r = await fetch('/api/announcement').then((x) => x.json()).catch(() => null);
    $('#maint-pill').hidden = !r?.maintenance;
  }

  // ---------------------------------------------------------------- Tableau de bord
  async function loadDashboard() {
    const d = await api('GET', '/dashboard');
    const gw = d.currentGameweek;
    const kpis = [
      ['🧑‍🤝‍🧑', 'Comptes', d.users, d.newUsers7d ? `+${d.newUsers7d} cette semaine` : 'aucune inscription cette semaine', d.newUsers7d ? 'up' : ''],
      ['🏆', 'Ligues', d.leagues, `${d.leaguesByStatus.mercato || 0} au mercato · ${d.leaguesByStatus.season || 0} en saison`],
      ['🔥', 'Managers actifs (7 j)', d.activeManagers7d, d.users ? `${Math.round((100 * d.activeManagers7d) / d.users)} % des comptes` : ''],
      ['🍺', 'Messages', d.messages, `${d.messages7d} ces 7 derniers jours`],
      ['🏉', 'Joueurs réels', d.players, d.unavailablePlayers ? `${d.unavailablePlayers} indisponible(s)` : 'tous disponibles'],
    ];
    $('#dash-kpis').innerHTML =
      kpis.map(([icon, label, value, sub, cls]) => `<div class="kpi"><div class="label"><span aria-hidden="true">${icon}</span>${esc(label)}</div><div class="value">${esc(value)}</div><div class="sub ${cls || ''}">${esc(sub)}</div></div>`).join('') +
      `<div class="kpi"><div class="label"><span aria-hidden="true">📅</span>Journée en cours</div><div class="value text">${gw ? esc(gw.label) : 'Aucune à venir'}</div><div class="sub">${gw ? `compos verrouillées le ${esc(fmtDateTime(gw.first_kickoff))}` : 'ajoute des journées dans l’onglet Journées'}</div></div>` +
      `<div class="kpi"><div class="label"><span aria-hidden="true">✅</span>Dernière journée calculée</div><div class="value text">${d.lastClosedGameweek ? esc(d.lastClosedGameweek.label) : '—'}</div><div class="sub">${d.lastClosedGameweek ? esc(ago(d.lastClosedGameweek.closed_at)) : 'pas encore de journée calculée'}</div></div>`;
    const notices = [];
    if (d.maintenance?.active) notices.push(`<div class="notice warn">🛠️ <b>Mode maintenance actif</b> depuis ${esc(fmtDateTime(d.maintenance.since))} : l'appli est bloquée pour les joueurs. <a href="#serveur">Le désactiver</a></div>`);
    if (d.announcement) notices.push(`<div class="notice ${d.announcement.level === 'alerte' ? 'bad' : 'info'}">📣 Annonce en ligne : « ${esc(d.announcement.message)} »${d.announcement.endsAt ? ` (jusqu'au ${esc(fmtDateTime(d.announcement.endsAt))})` : ''}</div>`);
    if (d.suspended) notices.push(`<div class="notice">⛔ ${plural(d.suspended, 'compte suspendu')}.</div>`);
    $('#dash-notices').innerHTML = notices.join('');
    barChart($('#chart-signups'), d.signupsPerDay, '#38bdf8', 'inscription');
    barChart($('#chart-messages'), d.messagesPerDay, '#22c55e', 'message');
    $('#chart-signups-total').innerHTML = `<b>${d.signupsPerDay.reduce((s, x) => s + x.n, 0)}</b> sur 30 jours`;
    $('#chart-messages-total').innerHTML = `<b>${d.messagesPerDay.reduce((s, x) => s + x.n, 0)}</b> sur 30 jours`;
  }

  /** Histogramme SVG (30 barres) dessiné à la main, sans bibliothèque. */
  function barChart(container, data, color, unit) {
    const NS = 'http://www.w3.org/2000/svg';
    const W = 600, H = 170, top = 14, bottom = 22, left = 28, right = 6;
    const max = Math.max(1, ...data.map((x) => x.n));
    const niceMax = max <= 4 ? max : Math.ceil(max / 4) * 4;
    const plotH = H - top - bottom;
    const step = (W - left - right) / data.length;
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.setAttribute('class', 'chart');
    svg.setAttribute('role', 'img');
    const total = data.reduce((s, x) => s + x.n, 0);
    svg.setAttribute('aria-label', `${total} ${unit}(s) sur les 30 derniers jours`);
    const el = (name, attrs, text) => {
      const n = document.createElementNS(NS, name);
      for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
      if (text != null) n.textContent = text;
      svg.appendChild(n);
      return n;
    };
    // Grille horizontale (0, moitié, max)
    for (const v of [0, niceMax / 2, niceMax]) {
      const y = top + plotH - (v / niceMax) * plotH;
      el('line', { x1: left, x2: W - right, y1: y, y2: y, stroke: '#334155', 'stroke-width': 1, 'stroke-dasharray': v === 0 ? '' : '3 4' });
      el('text', { x: left - 6, y: y + 4, 'text-anchor': 'end', fill: '#94a3b8', 'font-size': 11 }, Number.isInteger(v) ? v : v.toFixed(1));
    }
    data.forEach((x, i) => {
      const h = (x.n / niceMax) * plotH;
      const bw = Math.max(2, step - 4);
      const bx = left + i * step + (step - bw) / 2;
      const rect = el('rect', { class: 'bar', x: bx, y: top + plotH - Math.max(h, x.n ? 2 : 0), width: bw, height: Math.max(h, x.n ? 2 : 0), rx: 2, fill: color });
      const title = document.createElementNS(NS, 'title');
      title.textContent = `${new Date(x.day).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })} : ${x.n} ${unit}${x.n > 1 ? 's' : ''}`;
      rect.appendChild(title);
      // Zone de survol pleine hauteur pour les jours à 0
      const hit = el('rect', { x: left + i * step, y: top, width: step, height: plotH, fill: 'transparent' });
      hit.appendChild(title.cloneNode(true));
    });
    const label = (i, anchor) => el('text', { x: left + i * step + step / 2, y: H - 6, 'text-anchor': anchor, fill: '#94a3b8', 'font-size': 11 }, new Date(data[i].day).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }));
    label(0, 'start');
    label(Math.floor(data.length / 2), 'middle');
    label(data.length - 1, 'end');
    container.replaceChildren(svg);
  }

  // ---------------------------------------------------------------- Comptes
  function userFilters() {
    const f = new FormData($('#users-filters'));
    return { q: f.get('q') || '', filter: f.get('filter'), sort: f.get('sort'), dir: f.get('dir') };
  }
  async function loadUsers() {
    const f = userFilters();
    const qs = new URLSearchParams({ ...f, page: state.users.page, pageSize: 25 });
    const data = await api('GET', `/accounts?${qs}`);
    $('#users-count').textContent = plural(data.total, 'compte');
    for (const th of $$('#tab-comptes th[data-sort]')) th.classList.toggle('sorted', th.dataset.sort === f.sort);
    $('#users').innerHTML =
      data.rows
        .map((u) => {
          const states = [
            u.suspended ? badge('⛔ Suspendu', 'bad') : badge('Actif', 'ok'),
            u.must_change_password ? badge('🔑 MDP provisoire', 'warn') : '',
          ].join(' ');
          const reason = u.suspended && u.suspended_reason ? `<div class="muted small">Motif : ${esc(u.suspended_reason)}</div>` : '';
          return `<tr>
            <td><b>${esc(u.username)}</b> <span class="muted small">#${u.id}</span></td>
            <td>${states}${reason}</td>
            <td>${u.leagues}</td>
            <td class="hide-sm nowrap">${esc(fmtDate(u.created_at))}</td>
            <td class="hide-sm nowrap" title="${esc(fmtDateTime(u.last_seen_at))}">${esc(ago(u.last_seen_at))}</td>
            <td class="actions">
              <button class="secondary sm" data-action="user-reset" data-id="${u.id}" data-name="${esc(u.username)}">🔑 <span class="hide-sm">Mot de passe provisoire</span></button>
              ${u.suspended
                ? `<button class="ok sm" data-action="user-suspend" data-on="0" data-id="${u.id}" data-name="${esc(u.username)}">Réactiver</button>`
                : `<button class="warn sm" data-action="user-suspend" data-on="1" data-id="${u.id}" data-name="${esc(u.username)}">Suspendre</button>`}
              <button class="danger sm icon" data-action="user-delete" data-id="${u.id}" data-name="${esc(u.username)}" aria-label="Supprimer le compte ${esc(u.username)}" title="Supprimer le compte">🗑️</button>
            </td></tr>`;
        })
        .join('') || '<tr><td colspan="6" class="empty">Aucun compte ne correspond.</td></tr>';
    pager($('#users-pager'), data, (p) => { state.users.page = p; act(loadUsers); });
  }

  // ---------------------------------------------------------------- Ligues
  async function loadLeagues() {
    state.overview = await api('GET', '/overview');
    renderLeagues();
    if (state.leagueId) await loadLeagueDetail(state.leagueId);
  }
  function renderLeagues() {
    const q = $('#leagues-search').value.trim().toLowerCase();
    const rows = state.overview.leagues.filter((l) => !q || l.name.toLowerCase().includes(q) || l.invite_code.toLowerCase().includes(q));
    $('#leagues').innerHTML =
      rows
        .map((l) => {
          const [label, kind] = STATUS[l.status] || [l.status, ''];
          return `<tr class="${l.id === state.leagueId ? 'selected' : ''}">
            <td class="muted">${l.id}</td><td><b>${esc(l.name)}</b></td><td>${badge(label, kind)}</td><td>${l.members}</td>
            <td class="hide-sm"><code>${esc(l.invite_code)}</code></td><td class="hide-sm">${l.status === 'mercato' ? l.mercato_round : '—'}</td>
            <td class="actions"><button class="secondary sm" data-action="league-open" data-id="${l.id}">Gérer</button></td></tr>`;
        })
        .join('') || '<tr><td colspan="7" class="empty">Aucune ligue pour l’instant.</td></tr>';
  }
  async function loadLeagueDetail(id) {
    state.leagueId = id;
    const l = await api('GET', `/leagues/${id}`);
    const [label, kind] = STATUS[l.status] || [l.status, ''];
    const mercato = l.status === 'mercato';
    const box = $('#league-detail');
    box.hidden = false;
    box.innerHTML = `
      <div class="card-head"><h2>🏆 ${esc(l.name)} ${badge(label, kind)}</h2><button class="ghost sm" data-action="league-close" aria-label="Fermer la fiche">✕ Fermer</button></div>
      <p class="muted">Code <code>${esc(l.invite_code)}</code> · créée le ${esc(fmtDate(l.created_at))} · président(e) : <b>${esc(l.owner_username || 'personne')}</b> · budget ${l.budget} M€</p>
      <form class="row" data-form="league-rename" data-id="${l.id}">
        <label class="field grow">Nom de la ligue<input name="name" value="${esc(l.name)}" minlength="3" maxlength="40" required></label>
        <button type="submit">Renommer</button>
      </form>
      <h3>Managers (${l.members.length}/${l.max_members})</h3>
      ${mercato ? '' : '<p class="muted small">L’exclusion n’est possible que pendant le mercato (avant le début de la saison).</p>'}
      <div class="table-wrap"><table>
        <thead><tr><th>Équipe</th><th>Compte</th><th class="right">Effectif</th><th class="right hide-sm">Budget restant</th><th class="hide-sm">Arrivé le</th><th></th></tr></thead>
        <tbody>${l.members
          .map((m) => `<tr>
            <td><b>${esc(m.team_name)}</b> ${m.is_owner ? badge('👑 Président', 'gold') : ''}</td>
            <td>${m.username ? esc(m.username) : '<span class="muted">compte supprimé</span>'} ${m.suspended ? badge('Suspendu', 'bad') : ''}</td>
            <td class="right">${m.roster_size}</td><td class="right hide-sm">${m.budget_remaining} M€</td>
            <td class="hide-sm">${esc(fmtDate(m.joined_at))}</td>
            <td class="actions">
              ${!m.is_owner && m.user_id ? `<button class="secondary sm" data-action="league-owner" data-league="${l.id}" data-id="${m.id}" data-name="${esc(m.team_name)}">👑 <span class="hide-sm">Nommer président</span></button>` : ''}
              ${!m.is_owner ? `<button class="danger sm" data-action="league-exclude" data-league="${l.id}" data-id="${m.id}" data-name="${esc(m.team_name)}" ${mercato ? '' : 'disabled title="Seulement pendant le mercato"'}>Exclure</button>` : ''}
            </td></tr>`)
          .join('')}</tbody>
      </table></div>
      <div class="row" ><span class="grow"></span><button class="danger" data-action="league-delete" data-id="${l.id}" data-name="${esc(l.name)}">🗑️ Supprimer la ligue</button></div>`;
    renderLeagues();
  }

  // ---------------------------------------------------------------- Joueurs
  function playerFilters() {
    const f = new FormData($('#players-filters'));
    return { q: f.get('q') || '', club: f.get('club') || '', position: f.get('position') || '', status: f.get('status') };
  }
  async function loadPlayers() {
    const f = playerFilters();
    const qs = new URLSearchParams({ page: state.players.page, pageSize: 30 });
    for (const [k, v] of Object.entries(f)) if (v) qs.set(k, v);
    const data = await api('GET', `/players?${qs}`);
    state.players.rows = data.rows;
    state.players.clubs = data.clubs;
    fillClubSelect($('#players-club'), data.clubs);
    $('#players').innerHTML =
      data.rows
        .map((p) => {
          const st = !p.active ? badge('Retiré', '') : p.unavailable ? badge('🚑 Indisponible', 'bad') : badge('Disponible', 'ok');
          return `<tr>
            <td>${thumb(p)}</td>
            <td><b>${esc(p.first_name)} ${esc(p.last_name)}</b></td><td>${esc(p.club)}</td><td>${badge(p.position, 'info')}</td>
            <td class="right"><b>${p.price}</b> M€</td><td>${st}</td>
            <td class="hide-sm right">${p.owned_in}</td><td class="hide-sm right">${p.matches}</td>
            <td class="actions">
              <button class="secondary sm" data-action="player-edit" data-id="${p.id}">✏️ <span class="hide-sm">Modifier</span></button>
              <button class="secondary sm" data-action="photo-edit" data-id="${p.id}">📷 <span class="hide-sm">Photo</span></button>
              <button class="${p.unavailable ? 'ok' : 'warn'} sm" data-action="player-toggle" data-id="${p.id}" data-on="${p.unavailable ? 0 : 1}">${p.unavailable ? 'Remettre dispo' : 'Indispo'}</button>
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

  // ---------------------------------------------------------------- Photos des joueurs
  const MAX_PHOTO = 2 * 1024 * 1024;
  function showPhotoForm(p) {
    if (!p) return;
    $('#player-form').hidden = true;
    const box = $('#photo-form');
    box.hidden = false;
    box.dataset.id = p.id;
    const source = p.photo_source && /^https?:\/\//.test(p.photo_source) ? `<a href="${esc(p.photo_source)}" target="_blank" rel="noopener noreferrer">${esc(p.photo_source)}</a>` : esc(p.photo_source || '');
    box.innerHTML = `
      <div class="card-head"><h3>📷 Photo de ${esc(p.first_name)} ${esc(p.last_name)}</h3><button class="ghost sm" data-action="photo-form-close" aria-label="Fermer">✕</button></div>
      <div class="photo-panel">
        ${thumb(p, true)}
        <form data-form="photo" data-id="${p.id}">
          <label class="field">Image (JPEG, PNG ou WebP, 2 Mo max — idéalement un carré d’environ 256 px)<input type="file" name="file" accept="image/jpeg,image/png,image/webp"></label>
          <label class="field">Crédit / licence (facultatif)<input name="credit" maxlength="300" value="${esc(p.photo_credit)}" placeholder="Photo : Prénom Nom — CC BY-SA 4.0"></label>
          ${source ? `<p class="muted small">Source : ${source}</p>` : ''}
          <p class="muted small">⚠️ N’utilise que des photos dont tu as le droit : les photos des clubs et de la LNR sont protégées par le droit d’auteur.</p>
          <div class="row">
            <button type="submit">${p.photo ? 'Remplacer / enregistrer' : 'Envoyer la photo'}</button>
            ${p.photo ? `<button type="button" class="danger" data-action="photo-delete" data-id="${p.id}">🗑️ Supprimer la photo</button>` : ''}
          </div>
        </form>
      </div>`;
    box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
  function readAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = () => reject(new Error('Lecture du fichier impossible'));
      r.readAsDataURL(file);
    });
  }
  async function wikimediaSearch(button) {
    if (!(await dialog({
      title: '📷 Chercher des photos libres ?',
      text: 'Pour chaque joueur sans photo, le serveur cherche sur Wikidata un joueur de rugby à XV portant exactement ce nom, puis télécharge sa photo depuis Wikimedia Commons (licence libre, avec l’auteur en crédit). Les homonymes sont ignorés. Ça peut prendre quelques minutes (le serveur doit avoir accès à Internet).',
      ok: 'Lancer la recherche',
    }))) return;
    const box = $('#photo-results');
    const total = { checked: 0, found: [], notFound: [], ambiguous: [], errors: [] };
    let afterId = 0;
    button.disabled = true;
    box.hidden = false;
    const render = (done, remaining) => {
      const list = (title, items) => (items.length ? `<details><summary>${esc(title)} (${items.length})</summary><ul>${items.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></details>` : '');
      box.innerHTML = `
        <div class="card-head"><h3>📷 Photos Wikimedia ${done ? '— terminé' : '— en cours…'}</h3>${done ? '<button class="ghost sm" data-action="photo-results-close" aria-label="Fermer">✕</button>' : ''}</div>
        <div class="photo-results">
          <p>${badge(`${total.checked} joueur(s) examiné(s)`)} ${badge(`✅ ${total.found.length} trouvée(s)`, 'ok')} ${badge(`🤷 ${total.notFound.length} introuvable(s)`)} ${badge(`👯 ${total.ambiguous.length} ambiguë(s)`, 'warn')} ${total.errors.length ? badge(`❌ ${total.errors.length} erreur(s)`, 'bad') : ''}${!done ? ` <span class="muted">· encore ${remaining} à examiner</span>` : ''}</p>
          ${list('Trouvées', total.found.map((f) => `${f.player} — ${f.credit}`))}
          ${list('Ambiguës (plusieurs joueurs du même nom : à faire à la main)', total.ambiguous)}
          ${list('Introuvables', total.notFound)}
          ${list('Erreurs', total.errors)}
          <p class="muted small">Vérifie quand même chaque photo trouvée : en cas d’erreur, supprime-la avec le bouton 📷 du joueur.</p>
        </div>`;
    };
    render(false, '…');
    try {
      for (;;) {
        const r = await api('POST', '/photos/wikimedia', { afterId, limit: 20 });
        total.checked += r.checked;
        total.found.push(...r.found);
        total.notFound.push(...r.notFound);
        total.ambiguous.push(...r.ambiguous);
        total.errors.push(...r.errors);
        afterId = r.nextAfterId;
        if (!r.checked || !r.remaining) break;
        render(false, r.remaining);
      }
      render(true, 0);
      toast(`${total.found.length} photo(s) trouvée(s) sur Wikimedia 📷`);
    } catch (e) {
      render(true, 0);
      toast(e.message, false);
    } finally {
      button.disabled = false;
      loadPlayers();
    }
  }

  function fillClubSelect(select, clubs) {
    const cur = select.value;
    select.innerHTML = '<option value="">Tous les clubs</option>' + clubs.map((c) => `<option ${c === cur ? 'selected' : ''}>${esc(c)}</option>`).join('');
  }
  function showPlayerForm(p) {
    const box = $('#player-form');
    box.hidden = false;
    const pos = state.positions.map((x) => `<option value="${esc(x.id)}" ${p && p.position === x.id ? 'selected' : ''}>${esc(x.id)} — ${esc(x.label)}</option>`).join('');
    box.innerHTML = `
      <div class="card-head"><h3>${p ? `✏️ ${esc(p.first_name)} ${esc(p.last_name)}` : '➕ Nouveau joueur'}</h3><button class="ghost sm" data-action="player-form-close" aria-label="Fermer le formulaire">✕</button></div>
      <form class="form-grid" data-form="player" data-id="${p ? p.id : ''}">
        <label class="field">Prénom<input name="first_name" value="${esc(p?.first_name)}" required maxlength="60"></label>
        <label class="field">Nom<input name="last_name" value="${esc(p?.last_name)}" required maxlength="60"></label>
        <label class="field">Club<input name="club" value="${esc(p?.club)}" required maxlength="60" list="clubs-list"></label>
        <label class="field">Poste<select name="position" required>${pos}</select></label>
        <label class="field">Prix (M€)<input name="price" type="number" min="1" max="500" value="${p ? p.price : 5}" required></label>
        <label class="check"><input type="checkbox" name="unavailable" ${p?.unavailable ? 'checked' : ''}> Indisponible (blessé, suspendu…)</label>
        ${p ? `<label class="check"><input type="checkbox" name="active" ${p.active ? 'checked' : ''}> Présent dans la base</label>` : ''}
        <div class="row wide"><button type="submit">${p ? 'Enregistrer' : 'Ajouter le joueur'}</button></div>
      </form>
      <datalist id="clubs-list">${(state.players.clubs || []).map((c) => `<option value="${esc(c)}">`).join('')}</datalist>`;
    box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    $('input', box).focus();
  }

  // ---------------------------------------------------------------- Import CSV avec aperçu
  function renderImport(kind) {
    const box = $(`[data-import="${kind}"]`);
    if (box.dataset.ready) return;
    box.dataset.ready = '1';
    const info = IMPORT_INFO[kind];
    box.innerHTML = `
      <h2>${info.title}</h2>
      <p class="muted">${info.help}</p>
      <div class="row"><input type="file" accept=".csv,text/csv" data-file="${kind}" aria-label="Choisir un fichier CSV"><button class="secondary sm" data-action="import-example" data-kind="${kind}">Exemple</button></div>
      <textarea data-csv="${kind}" placeholder="${info.cols.join(';')}" aria-label="Contenu CSV"></textarea>
      <div class="row"><button class="secondary" data-action="import-preview" data-kind="${kind}">👀 Aperçu</button>
      <button data-action="import-commit" data-kind="${kind}" disabled>✅ Valider l'import</button></div>
      <div data-preview="${kind}"></div>`;
  }
  function renderPreview(kind, p) {
    const info = IMPORT_INFO[kind];
    const box = $(`[data-preview="${kind}"]`);
    const cols = info.cols;
    box.innerHTML = `
      <div class="preview-summary">${badge(`${p.total} ligne(s)`, '')} ${badge(`✅ ${p.valid} valide(s)`, 'ok')} ${p.invalid ? badge(`❌ ${p.invalid} erreur(s)`, 'bad') : ''}</div>
      ${p.invalid ? '<p class="muted">Les lignes en erreur seront ignorées. Corrige-les dans le CSV puis relance l’aperçu si besoin.</p>' : ''}
      <div class="table-wrap"><table>
        <thead><tr><th>Ligne</th>${cols.map((c) => `<th>${esc(c)}</th>`).join('')}<th>Résultat</th></tr></thead>
        <tbody>${p.rows
          .map((r) => `<tr class="${r.ok ? 'row-ok' : 'row-error'}"><td>${r.line}</td>${cols.map((c) => `<td>${esc(r.data[c])}</td>`).join('')}<td>${r.ok ? badge(r.action, r.action === 'création' ? 'info' : '') : esc(r.error)}</td></tr>`)
          .join('') || `<tr><td colspan="${cols.length + 2}" class="empty">Aucune ligne lue : vérifie la ligne d’en-têtes.</td></tr>`}</tbody>
      </table></div>
      ${p.total > p.rows.length ? `<p class="muted small">Aperçu limité aux ${p.rows.length} premières lignes.</p>` : ''}`;
    $(`[data-action="import-commit"][data-kind="${kind}"]`).disabled = p.valid === 0;
  }

  // ---------------------------------------------------------------- Journées
  async function loadGameweeks() {
    const gws = await api('GET', '/gameweeks');
    state.gameweeks = gws;
    const now = Date.now();
    $('#gameweeks').innerHTML =
      gws
        .map((g) => {
          const live = new Date(g.first_kickoff).getTime() <= now;
          const st = g.closed_at ? badge('Calculée', 'ok') : live ? badge('Commencée', 'warn') : badge('À venir');
          return `<tr>
            <td><b>${g.number}</b></td>
            <td><input data-gw-label="${g.number}" value="${esc(g.label)}" maxlength="60" class="input-md" aria-label="Libellé de la journée ${g.number}"></td>
            <td class="nowrap"><input data-gw-date="${g.number}" type="datetime-local" value="${toLocalInput(g.first_kickoff)}" aria-label="Coup d'envoi de la journée ${g.number}">
              <button class="secondary sm icon" data-action="gw-save" data-n="${g.number}" aria-label="Enregistrer la journée ${g.number}" title="Enregistrer">💾</button></td>
            <td class="right">${g.stats_count}</td>
            <td>${st}</td>
            <td class="actions">
              <button class="secondary sm" data-action="gw-simulate" data-n="${g.number}" title="Génère des notes aléatoires (tests uniquement)">🎲 <span class="hide-sm">Simuler</span></button>
              <button class="ok sm" data-action="gw-close" data-n="${g.number}" ${live && g.stats_count > 0 ? '' : 'disabled'} title="Nécessite des notes et un coup d'envoi passé">⚙️ Calculer</button>
            </td></tr>`;
        })
        .join('') || '<tr><td colspan="6" class="empty">Aucune journée.</td></tr>';
    const form = $('#gw-new');
    const next = (gws.at(-1)?.number || 0) + 1;
    form.number.value = next;
    form.label.placeholder = `Journée ${next}`;
    if (!form.date.value && gws.length) {
      const d = new Date(new Date(gws.at(-1).first_kickoff).getTime() + 7 * 86400000);
      form.date.value = toLocalInput(d.toISOString());
    }
  }

  // ---------------------------------------------------------------- Stats
  async function loadStatsTab() {
    renderImport('stats');
    const sel = $('#stats-gw');
    if (!state.gameweeks || !sel.options.length) {
      state.gameweeks = await api('GET', '/gameweeks');
      const now = Date.now();
      const def = [...state.gameweeks].reverse().find((g) => new Date(g.first_kickoff).getTime() <= now) || state.gameweeks[0];
      sel.innerHTML = state.gameweeks.map((g) => `<option value="${g.number}" ${def && g.number === def.number ? 'selected' : ''}>${esc(g.label)} (${g.stats_count} notes)</option>`).join('');
    }
    if (!state.players.clubs) state.players.clubs = (await api('GET', '/players?pageSize=5')).clubs;
    fillClubSelect($('#stats-club'), state.players.clubs);
    await loadStats();
  }
  async function loadStats() {
    const f = new FormData($('#stats-filters'));
    if (!f.get('gameweek')) return;
    const qs = new URLSearchParams({ gameweek: f.get('gameweek') });
    if (f.get('q')) qs.set('q', f.get('q'));
    if (f.get('club')) qs.set('club', f.get('club'));
    state.stats = await api('GET', `/stats?${qs}`);
    $('#stats').innerHTML =
      state.stats
        .map((s) => {
          const has = !!s.has_stats;
          const cell = (v) => `<td class="right">${has ? esc(v) : '<span class="muted">—</span>'}</td>`;
          return `<tr>
            <td><b>${esc(s.first_name)} ${esc(s.last_name)}</b> ${s.unavailable ? badge('🚑', 'bad') : ''}</td><td class="hide-sm">${esc(s.club)}</td><td>${badge(s.position, 'info')}</td>
            ${has ? `<td class="right">${s.minutes ? s.minutes : badge('n’a pas joué', 'warn')}</td>` : cell('')}
            ${cell(s.rating)}${cell(s.tries)}
            <td class="right hide-sm">${has ? s.conversions : '—'}</td><td class="right hide-sm">${has ? s.penalties : '—'}</td><td class="right hide-sm">${has ? s.drop_goals : '—'}</td>
            <td class="actions"><button class="${has ? 'secondary' : ''} sm" data-action="stat-edit" data-id="${s.player_id}">${has ? '✏️ Modifier' : '➕ Saisir'}</button></td></tr>`;
        })
        .join('') || '<tr><td colspan="10" class="empty">Aucun joueur ne correspond (60 résultats max : affine ta recherche).</td></tr>';
  }
  function showStatForm(s) {
    const gw = $('#stats-gw').value;
    const has = !!s.has_stats;
    const played = has ? s.minutes > 0 : true;
    const box = $('#stat-form');
    box.hidden = false;
    box.innerHTML = `
      <div class="card-head"><h3>📝 ${esc(s.first_name)} ${esc(s.last_name)} — ${esc($('#stats-gw').selectedOptions[0]?.textContent || '')}</h3><button class="ghost sm" data-action="stat-form-close" aria-label="Fermer le formulaire">✕</button></div>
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

  // ---------------------------------------------------------------- Comptoir
  async function loadMessages() {
    state.messages = await api('GET', '/messages');
    renderMessages();
  }
  function renderMessages() {
    const q = $('#messages-search').value.trim().toLowerCase();
    const rows = state.messages.filter((m) => !q || [m.body, m.league_name, m.team_name, m.username].some((x) => String(x ?? '').toLowerCase().includes(q)));
    $('#messages').innerHTML =
      rows
        .map((m) => `<tr>
          <td class="muted nowrap">${esc(fmtDateTime(m.created_at))}</td><td>${esc(m.league_name)}</td>
          <td>${esc(m.team_name)}${m.username ? `<br><span class="muted small">${esc(m.username)}</span>` : ''}</td>
          <td class="msg">${esc(m.body)}</td>
          <td class="actions"><button class="danger sm icon" data-action="msg-delete" data-id="${m.id}" aria-label="Retirer ce message" title="Retirer ce message">🗑️</button></td></tr>`)
        .join('') || '<tr><td colspan="5" class="empty">Aucun message.</td></tr>';
  }

  // ---------------------------------------------------------------- Sauvegardes
  async function loadBackups() {
    const b = await api('GET', '/backups');
    $('#backup-dir').textContent = b.dir;
    $('#backups').innerHTML =
      b.files
        .map((f) => `<tr><td><code>${esc(f.name)}</code></td><td class="right nowrap">${esc(fmtBytes(f.size))}</td><td class="nowrap">${esc(fmtDateTime(f.modified))}</td>
          <td class="actions"><button class="secondary sm" data-action="backup-download" data-name="${esc(f.name)}">⬇️ Télécharger</button></td></tr>`)
        .join('') || '<tr><td colspan="4" class="empty">Aucune sauvegarde pour l’instant. Clique sur « Sauvegarder maintenant ».</td></tr>';
  }
  async function downloadBackup(name) {
    const res = await fetch(`/api/admin/backups/${encodeURIComponent(name)}`, { headers: { 'x-admin-key': key } });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `Erreur ${res.status}`);
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  // ---------------------------------------------------------------- Serveur (santé, maintenance, annonce)
  async function loadServer() {
    const [h, a] = await Promise.all([api('GET', '/health'), api('GET', '/announcement')]);
    const items = [
      ['Version', h.version],
      ['Node.js', `${h.node} (${h.platform})`],
      ['En ligne depuis', fmtDuration(h.uptimeSeconds)],
      ['Base de données', `${fmtBytes(h.dbSize)}${h.dbFileSize != null ? ` (fichier ${fmtBytes(h.dbFileSize)})` : ''}`],
      ['Emplacement', h.dbPath],
      ['Mémoire', `${fmtBytes(h.memory.rss)} (tas ${fmtBytes(h.memory.heapUsed)} / ${fmtBytes(h.memory.heapTotal)})`],
      ['Requêtes traitées', `${h.requests.toLocaleString('fr-FR')}${h.serverErrors ? ` · ${h.serverErrors} erreur(s) serveur` : ''}`],
      ['Dernière journée calculée', h.lastClosedGameweek ? `${h.lastClosedGameweek.label} — ${fmtDateTime(h.lastClosedGameweek.closed_at)}` : 'aucune'],
      ['Sauvegardes', String(h.backups)],
      ['Heure du serveur', fmtDateTime(h.now)],
    ];
    $('#health').innerHTML = items.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('');
    const m = a.maintenance;
    const mf = $('#maint-form');
    mf.active.checked = !!m.active;
    mf.message.value = m.message || '';
    $('#maint-label').textContent = m.active ? `Activé depuis ${fmtDateTime(m.since)}` : 'Désactivé';
    const ann = a.announcement;
    $('#ann-current').innerHTML = ann
      ? `<div class="notice ${ann.level === 'alerte' ? 'bad' : 'info'}"><b>En ligne :</b> ${esc(ann.message)}<div class="muted small">Publiée ${esc(ago(ann.updatedAt))}${ann.endsAt ? ` · jusqu'au ${esc(fmtDateTime(ann.endsAt))}` : ' · sans date de fin'}</div></div>`
      : '<p class="muted">Aucune annonce en ligne.</p>';
    const af = $('#ann-form');
    if (ann && !af.message.value) {
      af.message.value = ann.message;
      af.level.value = ann.level;
      af.endsAt.value = toLocalInput(ann.endsAt);
    }
    $('#maint-pill').hidden = !m.active;
  }

  // ---------------------------------------------------------------- Journal
  async function loadAudit() {
    const qs = new URLSearchParams({ page: state.audit.page, pageSize: 50 });
    const q = $('#audit-search').value.trim();
    if (q) qs.set('q', q);
    const data = await api('GET', `/audit?${qs}`);
    $('#audit').innerHTML =
      data.rows
        .map((r) => `<tr><td class="nowrap muted">${esc(fmtDateTime(r.created_at))}</td><td><b>${esc(r.action)}</b></td><td>${esc(r.target || '—')}</td>
          <td class="hide-sm"><code class="small">${esc(r.details || '')}</code></td><td class="hide-sm muted small">${esc(r.ip || '')}</td></tr>`)
        .join('') || '<tr><td colspan="5" class="empty">Aucune action enregistrée.</td></tr>';
    pager($('#audit-pager'), data, (p) => { state.audit.page = p; act(loadAudit); });
  }

  // ---------------------------------------------------------------- Actions (boutons data-action)
  const ACTIONS = {
    refresh: () => refresh(),
    logout: async () => { if (await dialog({ title: 'Se déconnecter ?', text: 'La clé admin sera oubliée par cet onglet.', ok: 'Se déconnecter' })) logout(); },

    'user-reset': async (b) => {
      if (!(await dialog({ title: 'Mot de passe provisoire', text: `Générer un mot de passe provisoire pour « ${b.dataset.name} » ?\nLe compte sera déconnecté de tous ses appareils et devra choisir un nouveau mot de passe à la connexion.`, ok: 'Générer' }))) return;
      const r = await act(() => api('POST', `/users/${b.dataset.id}/reset-password`));
      if (!r) return;
      await dialog({ title: `🔑 Mot de passe de ${r.username}`, text: 'Copie-le et envoie-le lui (SMS, WhatsApp…). Il ne sera plus affiché.', html: `<div class="secret">${esc(r.temporaryPassword)}</div>`, ok: 'C’est noté', cancel: false });
      loadUsers();
    },
    'user-suspend': async (b) => {
      const on = b.dataset.on === '1';
      const reason = on
        ? await dialog({ title: `Suspendre « ${b.dataset.name} » ?`, text: 'Il ne pourra plus se connecter ni utiliser l’appli (ses équipes restent dans les ligues). Tu pourras le réactiver à tout moment.', input: 'Motif (facultatif, affiché au joueur)', ok: 'Suspendre', danger: true })
        : await dialog({ title: `Réactiver « ${b.dataset.name} » ?`, text: 'Il pourra de nouveau se connecter.', ok: 'Réactiver' });
      if (reason === null) return;
      await act(() => api('POST', `/users/${b.dataset.id}/suspend`, { suspended: on, reason: on && reason !== true ? reason : null }), on ? 'Compte suspendu' : 'Compte réactivé');
      loadUsers();
    },
    'user-delete': async (b) => {
      if (!(await dialog({ title: `Supprimer « ${b.dataset.name} » ?`, text: 'Suppression définitive. Ses équipes restent dans les ligues sous le nom « Équipe supprimée » (matchs joués conservés).', requireText: 'SUPPRIMER', ok: 'Supprimer', danger: true }))) return;
      await act(() => api('DELETE', `/users/${b.dataset.id}`), 'Compte supprimé');
      loadUsers();
    },

    'league-open': (b) => act(() => loadLeagueDetail(Number(b.dataset.id))).then(() => $('#league-detail').scrollIntoView({ behavior: 'smooth', block: 'start' })),
    'league-close': () => { state.leagueId = null; $('#league-detail').hidden = true; renderLeagues(); },
    'league-owner': async (b) => {
      if (!(await dialog({ title: 'Transférer la présidence', text: `« ${b.dataset.name} » devient président(e) de la ligue (lancement de la saison, calcul des journées…).`, ok: 'Transférer' }))) return;
      if (await act(() => api('POST', `/leagues/${b.dataset.league}/owner`, { memberId: Number(b.dataset.id) }), 'Présidence transférée')) loadLeagues();
    },
    'league-exclude': async (b) => {
      if (!(await dialog({ title: `Exclure « ${b.dataset.name} » ?`, text: 'Son équipe est retirée de la ligue et tous ses joueurs redeviennent libres au mercato. Ses enchères en cours sont annulées.', requireText: 'EXCLURE', ok: 'Exclure', danger: true }))) return;
      const r = await act(() => api('DELETE', `/leagues/${b.dataset.league}/members/${b.dataset.id}`), (x) => `${x.team_name} exclue · ${x.freedPlayers} joueur(s) libéré(s)`);
      if (r) loadLeagues();
    },
    'league-delete': async (b) => {
      if (!(await dialog({ title: `Supprimer la ligue « ${b.dataset.name} » ?`, text: 'Effectifs, matchs et messages seront effacés définitivement.', requireText: 'SUPPRIMER', ok: 'Supprimer', danger: true }))) return;
      if (await act(() => api('DELETE', `/leagues/${b.dataset.id}`), 'Ligue supprimée')) {
        state.leagueId = null;
        $('#league-detail').hidden = true;
        loadLeagues();
      }
    },

    'player-new': () => { $('#photo-form').hidden = true; showPlayerForm(null); },
    'player-edit': (b) => showPlayerForm(state.players.rows.find((p) => p.id === Number(b.dataset.id))),
    'player-form-close': () => ($('#player-form').hidden = true),
    'photo-edit': (b) => showPhotoForm(state.players.rows.find((p) => p.id === Number(b.dataset.id))),
    'photo-form-close': () => ($('#photo-form').hidden = true),
    'photo-results-close': () => ($('#photo-results').hidden = true),
    'photo-delete': async (b) => {
      if (!(await dialog({ title: 'Supprimer la photo ?', text: 'Le joueur retrouvera ses initiales dans l’appli.', ok: 'Supprimer', danger: true }))) return;
      if (await act(() => api('DELETE', `/players/${b.dataset.id}/photo`), 'Photo supprimée')) { $('#photo-form').hidden = true; loadPlayers(); }
    },
    'photo-wikimedia': (b) => wikimediaSearch(b),
    'player-toggle': async (b) => {
      const on = b.dataset.on === '1';
      if (await act(() => api('PATCH', `/players/${b.dataset.id}`, { unavailable: on }), on ? 'Joueur marqué indisponible 🚑' : 'Joueur de nouveau disponible')) loadPlayers();
    },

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
      toast(`${r.upserted} ligne(s) importée(s)` + (r.photos?.saved ? ` · ${r.photos.saved} photo(s)` : '') + (r.errors.length ? ` · ${r.errors.length} erreur(s) : ${r.errors.slice(0, 3).join(' / ')}` : ''), !r.errors.length);
      $(`[data-preview="${kind}"]`).innerHTML = '';
      b.disabled = true;
      state.imports[kind] = null;
      state.gameweeks = null;
      if (kind === 'players') loadPlayers();
      else { $('#stats-gw').innerHTML = ''; loadStatsTab(); }
    },

    'gw-save': async (b) => {
      const n = b.dataset.n;
      const v = $(`[data-gw-date="${n}"]`).value;
      if (!v) return toast('Date invalide', false);
      if (await act(() => api('PUT', `/gameweeks/${n}`, { firstKickoff: new Date(v).toISOString(), label: $(`[data-gw-label="${n}"]`).value.trim() || undefined }), `Journée ${n} enregistrée`)) loadGameweeks();
    },
    'gw-simulate': async (b) => {
      const n = b.dataset.n;
      if (!(await dialog({ title: `Simuler la journée ${n} ?`, text: 'Génère des notes ALÉATOIRES (à utiliser seulement pour tester).', ok: 'Simuler', danger: true }))) return;
      if (await act(() => api('POST', '/stats/simulate', { gameweek: Number(n) }), (r) => `${r.players} notes générées pour la J${n}`)) loadGameweeks();
    },
    'gw-close': async (b) => {
      const n = b.dataset.n;
      if (!(await dialog({ title: `Calculer la journée ${n} ?`, text: 'Tous les matchs de toutes les ligues seront calculés avec les notes enregistrées.', ok: 'Calculer' }))) return;
      const r = await act(() => api('POST', '/gameweeks/close', { gameweek: Number(n) }));
      if (!r) return;
      const lines = (Array.isArray(r) ? r : []).map((x) => `Ligue ${x.leagueId} : ${x.fixtures} match(s)${x.seasonFinished ? ' — saison terminée 🏆' : ''}`);
      toast(`Journée ${n} calculée\n${lines.join('\n')}`);
      loadGameweeks();
    },

    'stat-edit': (b) => showStatForm(state.stats.find((s) => s.player_id === Number(b.dataset.id))),
    'stat-form-close': () => ($('#stat-form').hidden = true),
    'stat-delete': async (b) => {
      if (!(await dialog({ title: 'Effacer ces stats ?', text: 'Le joueur sera considéré comme absent de la feuille de match.', ok: 'Effacer', danger: true }))) return;
      if (await act(() => api('DELETE', `/stats/${b.dataset.id}/${b.dataset.gw}`), 'Stats effacées')) { $('#stat-form').hidden = true; loadStats(); }
    },

    'msg-delete': async (b) => {
      if (!(await dialog({ title: 'Retirer ce message ?', text: 'Il disparaîtra du Comptoir pour tous les membres de la ligue.', ok: 'Retirer', danger: true }))) return;
      if (await act(() => api('DELETE', `/messages/${b.dataset.id}`), 'Message retiré')) loadMessages();
    },

    'backup-create': async (b) => {
      b.disabled = true;
      const r = await act(() => api('POST', '/backups'), (x) => `Sauvegarde ${x.name} créée (${fmtBytes(x.size)})`);
      b.disabled = false;
      if (r) loadBackups();
    },
    'backup-download': (b) => act(() => downloadBackup(b.dataset.name), 'Téléchargement lancé'),

    'ann-delete': async () => {
      if (!(await dialog({ title: 'Retirer l’annonce ?', text: 'Elle disparaîtra de l’appli.', ok: 'Retirer', danger: true }))) return;
      if (await act(() => api('DELETE', '/announcement'), 'Annonce retirée')) { $('#ann-form').reset(); loadServer(); }
    },
  };

  // ---------------------------------------------------------------- Formulaires (data-form et id)
  const FORMS = {
    'league-rename': async (form) => {
      await act(() => api('PATCH', `/leagues/${form.dataset.id}`, { name: form.name.value }), 'Ligue renommée');
      loadLeagues();
    },
    player: async (form) => {
      const f = form.elements;
      const body = {
        first_name: f.first_name.value.trim(), last_name: f.last_name.value.trim(), club: f.club.value.trim(),
        position: f.position.value, price: Number(f.price.value), unavailable: f.unavailable.checked,
      };
      if (f.active) body.active = f.active.checked;
      const id = form.dataset.id;
      const r = await act(() => (id ? api('PATCH', `/players/${id}`, body) : api('POST', '/players', body)), id ? 'Joueur modifié' : 'Joueur ajouté 🏉');
      if (r) { $('#player-form').hidden = true; loadPlayers(); }
    },
    photo: async (form) => {
      const id = form.dataset.id;
      const file = form.elements.file.files[0];
      const credit = form.elements.credit.value.trim() || null;
      if (file) {
        if (file.size > MAX_PHOTO) return toast('Photo trop lourde (2 Mo maximum) : réduis-la avant de l’envoyer', false);
        if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return toast('Format accepté : JPEG, PNG ou WebP', false);
        const image = await act(() => readAsDataUrl(file));
        if (!image) return;
        const r = await act(() => api('PUT', `/players/${id}/photo`, { image, credit }), 'Photo enregistrée 📷');
        if (r) { $('#photo-form').hidden = true; loadPlayers(); }
        return;
      }
      const p = state.players.rows.find((x) => x.id === Number(id));
      if (!p?.photo) return toast('Choisis d’abord une image', false);
      const r = await act(() => api('PATCH', `/players/${id}/photo`, { credit }), 'Crédit enregistré');
      if (r) { $('#photo-form').hidden = true; loadPlayers(); }
    },
    stat: async (form) => {
      const f = form.elements;
      const body = {
        playerId: Number(form.dataset.id), gameweek: Number(form.dataset.gw), played: f.played.checked,
        minutes: Number(f.minutes.value || 0), rating: Number(f.rating.value || 0), tries: Number(f.tries.value || 0),
        conversions: Number(f.conversions.value || 0), penalties: Number(f.penalties.value || 0), drop_goals: Number(f.drop_goals.value || 0),
      };
      const r = await act(() => api('PUT', '/stats', body), (x) => `Stats de ${x.player} enregistrées`);
      if (r) { $('#stat-form').hidden = true; loadStats(); }
    },
  };

  function bind() {
    $('#dialog-cancel').addEventListener('click', () => $('#dialog').close('cancel'));
    $('#login-form').addEventListener('submit', (e) => { e.preventDefault(); connect($('#key').value.trim()); });
    for (const t of $$('.tab')) t.addEventListener('click', () => openTab(t.dataset.tab));
    window.addEventListener('hashchange', () => { if (key && location.hash.slice(1) !== state.tab) openTab(location.hash.slice(1)); });

    document.addEventListener('click', (e) => {
      const b = e.target.closest('[data-action]');
      if (!b || b.disabled || !ACTIONS[b.dataset.action]) return;
      e.preventDefault();
      ACTIONS[b.dataset.action](b);
    });
    document.addEventListener('submit', (e) => {
      const form = e.target.closest('[data-form]');
      if (!form) return;
      e.preventDefault();
      FORMS[form.dataset.form](form);
    });
    document.addEventListener('change', (e) => {
      const input = e.target.closest('[data-file]');
      if (!input || !input.files[0]) return;
      const r = new FileReader();
      r.onload = () => { $(`[data-csv="${input.dataset.file}"]`).value = r.result; };
      r.readAsText(input.files[0], 'utf-8');
    });

    // Filtres (recherche à la frappe, listes au changement)
    const usersReload = debounce(() => { state.users.page = 1; act(loadUsers); });
    $('#users-filters').addEventListener('input', usersReload);
    $('#users-filters').addEventListener('submit', (e) => e.preventDefault());
    for (const th of $$('#tab-comptes th[data-sort]')) {
      th.addEventListener('click', () => {
        const f = $('#users-filters');
        if (f.sort.value === th.dataset.sort) f.dir.value = f.dir.value === 'asc' ? 'desc' : 'asc';
        else { f.sort.value = th.dataset.sort; f.dir.value = th.dataset.sort === 'username' ? 'asc' : 'desc'; }
        usersReload();
      });
    }
    const playersReload = debounce(() => { state.players.page = 1; act(loadPlayers); });
    $('#players-filters').addEventListener('input', playersReload);
    $('#players-filters').addEventListener('submit', (e) => e.preventDefault());
    $('#stats-filters').addEventListener('input', debounce(() => { $('#stat-form').hidden = true; act(loadStats); }));
    $('#stats-filters').addEventListener('submit', (e) => e.preventDefault());
    $('#leagues-search').addEventListener('input', () => state.overview && renderLeagues());
    $('#messages-search').addEventListener('input', renderMessages);
    $('#audit-search').addEventListener('input', debounce(() => { state.audit.page = 1; act(loadAudit); }));

    $('#gw-new').addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = e.target;
      const n = Number(f.number.value);
      if (state.gameweeks?.some((g) => g.number === n)) return toast(`La journée ${n} existe déjà : modifie-la dans le tableau`, false);
      const r = await act(() => api('PUT', `/gameweeks/${n}`, { firstKickoff: new Date(f.date.value).toISOString(), label: f.label.value.trim() || undefined }), `Journée ${n} créée 📅`);
      if (r) { f.reset(); state.gameweeks = null; $('#stats-gw').innerHTML = ''; loadGameweeks(); }
    });

    $('#maint-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = e.target;
      const active = f.active.checked;
      if (active && !(await dialog({ title: 'Activer la maintenance ?', text: 'Les joueurs ne pourront plus utiliser l’appli tant que tu ne la désactives pas.', ok: 'Activer', danger: true }))) return;
      if (await act(() => api('PUT', '/maintenance', { active, message: f.message.value.trim() || undefined }), active ? 'Maintenance activée 🛠️' : 'Maintenance désactivée, l’appli est rouverte')) loadServer();
    });
    $('#maint-active').addEventListener('change', (e) => { $('#maint-label').textContent = e.target.checked ? 'Activé (pense à enregistrer)' : 'Désactivé (pense à enregistrer)'; });

    $('#ann-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = e.target;
      const body = { message: f.message.value.trim(), level: f.level.value, endsAt: f.endsAt.value ? new Date(f.endsAt.value).toISOString() : null };
      if (await act(() => api('PUT', '/announcement', body), 'Annonce publiée 📣')) loadServer();
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    bind();
    if (key) connect(key);
    else $('#key').focus();
  });
})();
