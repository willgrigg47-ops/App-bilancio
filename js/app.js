/* Bilancio — app per il bilancio mensile (PWA, dati salvati solo sul dispositivo). */
(function () {
  'use strict';

  const STORAGE_KEY = 'bilancio.data.v1';
  const DATA_VERSION = 1;
  const APP_VERSION = '1.1.0';

  /* =========================================================
   * Utilità
   * ======================================================= */
  const pad = (n) => String(n).padStart(2, '0');
  const toISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseISO = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const addDays = (s, n) => { const d = parseISO(s); d.setDate(d.getDate() + n); return toISO(d); };
  const daysBetween = (a, b) => Math.round((parseISO(b) - parseISO(a)) / 86400000);
  const todayISO = () => toISO(new Date());
  const round2 = (v) => Math.round((v + Number.EPSILON) * 100) / 100;
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
  const sum = (arr, f) => arr.reduce((s, x) => s + (f ? f(x) : x), 0);

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  /** Converte testo come "1.234,50" / "12,5" / "12.5" in numero. */
  function parseAmount(v) {
    if (typeof v === 'number') return v;
    let s = String(v || '').trim().replace(/\s|€|\$|£/g, '');
    if (!s) return NaN;
    if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
    else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
    const n = parseFloat(s);
    return isFinite(n) ? n : NaN;
  }
  const amountToInput = (n) => (n ? String(round2(n)).replace('.', ',') : '');

  const MONTHS = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];
  const MONTHS_LONG = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
  const WEEKDAYS = ['dom', 'lun', 'mar', 'mer', 'gio', 'ven', 'sab'];
  const WEEKDAYS_LONG = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'];

  const fmtShort = (iso) => { const d = parseISO(iso); return `${d.getDate()} ${MONTHS[d.getMonth()]}`; };
  const fmtDay = (iso) => { const d = parseISO(iso); return `${WEEKDAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`; };
  const fmtFull = (iso) => { const d = parseISO(iso); return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`; };

  const CURRENCIES = [
    { code: 'EUR', label: 'Euro (€)' },
    { code: 'CHF', label: 'Franco svizzero (CHF)' },
    { code: 'USD', label: 'Dollaro (US$)' },
    { code: 'GBP', label: 'Sterlina (£)' },
  ];
  const fmtCache = {}; // mantenuto per compatibilità
  const CUR_SYMBOL = { EUR: '€', USD: 'US$', GBP: '£', CHF: 'CHF' };
  /** Formato italiano sempre con separatore delle migliaia: 1.234,56 € */
  function money(v, opts) {
    const cur = (state && state.settings.currency) || 'EUR';
    const n = round2(v || 0);
    const [int, dec] = Math.abs(n).toFixed(2).split('.');
    const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    const sign = n < 0 ? '−' : (opts && opts.sign && n > 0 ? '+' : '');
    return `${sign}${grouped},${dec} ${CUR_SYMBOL[cur] || cur}`;
  }
  const pct = (v) => (isFinite(v) ? Math.round(v * 100) + '%' : '—');

  const COLORS = ['#7cc47f', '#dcc9a3', '#e0876a', '#6fb3c9', '#b48ad6', '#e3b85c', '#8fa36b', '#d17d9a', '#5f9c8f', '#c9a06a', '#8b9bd6', '#9aa39a'];
  const EMOJIS = ['🛒', '🍕', '🍔', '☕', '🍺', '🚬', '🎉', '🎮', '🎬', '🎵', '🚗', '⛽', '🚌', '✈️', '🏠', '💡', '📱', '💻', '💊', '🏥', '👕', '🛍️', '💇', '🏋️', '🎁', '🐶', '👶', '📚', '🔧', '🧾', '⚠️', '📆', '💳', '🏦', '💼', '➕', '🔁', '💰', '🐐', '🎯', '❓'];

  /* =========================================================
   * Dati predefiniti
   * ======================================================= */
  function defaultCategories() {
    return {
      out: [
        { id: 'o-food', name: 'Spesa / cibo', icon: '🛒', color: '#7cc47f', budget: 0 },
        { id: 'o-eatout', name: 'Cibo fuori', icon: '🍕', color: '#e0876a', budget: 0 },
        { id: 'o-smoke', name: 'Fumo', icon: '🚬', color: '#9aa39a', budget: 0 },
        { id: 'o-fun', name: 'Svago', icon: '🎉', color: '#b48ad6', budget: 0 },
        { id: 'o-transport', name: 'Trasporti / carburante', icon: '🚗', color: '#6fb3c9', budget: 0 },
        { id: 'o-home', name: 'Casa / affitto', icon: '🏠', color: '#c9a06a', budget: 0 },
        { id: 'o-bills', name: 'Bollette', icon: '💡', color: '#e3b85c', budget: 0 },
        { id: 'o-subs', name: 'Abbonamenti', icon: '📱', color: '#8b9bd6', budget: 0 },
        { id: 'o-health', name: 'Salute', icon: '💊', color: '#5f9c8f', budget: 0 },
        { id: 'o-clothes', name: 'Abbigliamento', icon: '👕', color: '#d17d9a', budget: 0 },
        { id: 'o-gifts', name: 'Regali', icon: '🎁', color: '#dcc9a3', budget: 0 },
        { id: 'o-extra', name: 'Straordinarie', icon: '⚠️', color: '#e0876a', budget: 0 },
        { id: 'o-multi', name: 'Servizi pluri-mensili', icon: '📆', color: '#8fa36b', budget: 0 },
        { id: 'o-other', name: 'Altro', icon: '❓', color: '#9aa39a', budget: 0, locked: true },
      ],
      in: [
        { id: 'i-salary', name: 'Stipendio', icon: '💼', color: '#7cc47f', locked: true },
        { id: 'i-extra', name: 'Extra / straordinari', icon: '➕', color: '#8fa36b' },
        { id: 'i-refund', name: 'Rimborsi', icon: '🔁', color: '#6fb3c9' },
        { id: 'i-gifts', name: 'Regali ricevuti', icon: '🎁', color: '#dcc9a3' },
        { id: 'i-sales', name: 'Vendite', icon: '💰', color: '#e3b85c' },
        { id: 'i-other', name: 'Altro', icon: '❓', color: '#9aa39a', locked: true },
      ],
    };
  }

  function defaultState() {
    return {
      version: DATA_VERSION,
      onboarded: false,
      settings: {
        name: '',
        currency: 'EUR',
        salary: { amount: 0, payday: 27, mode: 'manual' },
        extras: [],
        vouchers: { enabled: false, mode: 'fixed', count: 20, value: 8, rollover: true },
        carryBalance: false,
        budgetAlerts: true,
      },
      categories: defaultCategories(),
      periods: [],
      tx: [],
      meta: { lastBackup: null, backupSnooze: null, createdAt: todayISO() },
    };
  }

  /* =========================================================
   * Salvataggio
   * ======================================================= */
  let storageOK = true;
  let memoryStore = null;
  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      return migrate(JSON.parse(raw));
    } catch (e) {
      storageOK = false;
      return memoryStore ? migrate(memoryStore) : defaultState();
    }
  }
  function migrate(d) {
    const base = defaultState();
    const out = Object.assign(base, d);
    out.settings = Object.assign(defaultState().settings, d.settings || {});
    out.settings.salary = Object.assign({ amount: 0, payday: 27, mode: 'auto' }, (d.settings && d.settings.salary) || {});
    out.settings.vouchers = Object.assign({ enabled: false, mode: 'fixed', count: 20, value: 8, rollover: true }, out.settings.vouchers || {});
    out.settings.extras = Array.isArray(out.settings.extras) ? out.settings.extras : [];
    out.categories = d.categories && Array.isArray(d.categories.out) && Array.isArray(d.categories.in) ? d.categories : defaultCategories();
    out.periods = Array.isArray(d.periods) ? d.periods : [];
    out.tx = Array.isArray(d.tx) ? d.tx : [];
    out.meta = Object.assign(defaultState().meta, d.meta || {});
    // Versioni precedenti: le rate future erano datate in anticipo; ora restano "in attesa" fino al nuovo periodo.
    if (out.periods.length) {
      const lastStart = out.periods[out.periods.length - 1].start;
      out.tx.forEach((t) => { if (t.group && !t.deferred && t.group.i > 0 && t.date > lastStart && t.date > todayISO()) { t.deferred = true; t.date = ''; } });
    }
    out.version = DATA_VERSION;
    return out;
  }
  function save() {
    calcCache = null;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      storageOK = false;
      memoryStore = JSON.parse(JSON.stringify(state));
    }
  }

  let state = load();

  /* =========================================================
   * Periodi (da stipendio a stipendio)
   * ======================================================= */
  function paydayDate(y, m, payday) {
    const first = new Date(y, m, 1);
    const yy = first.getFullYear(), mm = first.getMonth();
    const last = new Date(yy, mm + 1, 0).getDate();
    return toISO(new Date(yy, mm, Math.min(payday, last)));
  }
  function periodStartFor(iso, payday) {
    const d = parseISO(iso);
    let s = paydayDate(d.getFullYear(), d.getMonth(), payday);
    if (iso < s) s = paydayDate(d.getFullYear(), d.getMonth() - 1, payday);
    return s;
  }
  function computeNextStart(startISO) {
    const d = parseISO(startISO);
    return paydayDate(d.getFullYear(), d.getMonth() + 1, state.settings.salary.payday);
  }
  const isManual = () => state.settings.salary.mode === 'manual';
  /** Stima del prossimo stipendio: in manuale stesso giorno del mese dopo, in automatico il giorno fisso. */
  function estimatedNextStart(startISO) {
    if (!isManual()) return computeNextStart(startISO);
    const d = parseISO(startISO);
    return paydayDate(d.getFullYear(), d.getMonth() + 1, d.getDate());
  }
  function periodNextStart(i) {
    return state.periods[i + 1] ? state.periods[i + 1].start : estimatedNextStart(state.periods[i].start);
  }
  /** Il periodo in corso in modalità manuale non ha una fine certa: dura fino al prossimo stipendio registrato. */
  const isOpenEnded = (i) => isManual() && i === state.periods.length - 1;
  function periodEnd(i) { return addDays(periodNextStart(i), -1); }
  /** Fine da mostrare: se lo stipendio è in ritardo il periodo in corso si allunga fino a oggi. */
  function periodEndShown(i) {
    const e = periodEnd(i), today = todayISO();
    return isOpenEnded(i) && today > e ? today : e;
  }
  function currentIdx() { return state.periods.length - 1; }
  function periodIndexOf(iso) {
    const ps = state.periods;
    if (!ps.length || iso < ps[0].start) return -1;
    for (let i = ps.length - 1; i >= 0; i--) {
      if (iso >= ps[i].start) return (isOpenEnded(i) || iso < periodNextStart(i)) ? i : -2; // -2 = futuro
    }
    return -1;
  }
  function periodLabel(i) {
    const s = state.periods[i].start, e = periodEnd(i);
    if (isOpenEnded(i)) return `dal ${fmtFull(s)} · fine stimata ${fmtShort(e)}`;
    const ys = parseISO(s).getFullYear(), ye = parseISO(e).getFullYear();
    return `${fmtShort(s)}${ys !== ye ? ' ' + ys : ''} – ${fmtShort(e)} ${ye}`;
  }
  function periodShortName(i) {
    // Nome del mese "di competenza": il mese in cui cade la maggior parte del periodo.
    const s = parseISO(state.periods[i].start);
    const mid = new Date(s.getFullYear(), s.getMonth(), s.getDate() + 15);
    return MONTHS[mid.getMonth()];
  }

  function addTx(t) {
    const tx = Object.assign({ id: uid(), type: 'out', amount: 0, vouchers: 0, vValue: 0, catId: 'o-other', date: todayISO(), note: '', createdAt: Date.now() }, t);
    state.tx.push(tx);
    return tx;
  }

  function createPeriod(start, opts) {
    opts = opts || {};
    const s = state.settings;
    const p = { start, opening: null, vCount: 0, vValue: s.vouchers.value, vAdjust: 0, vPending: false, notice: null };
    if (opts.opening != null) {
      p.opening = opts.opening;
    } else if (opts.salaryAmount != null) {
      // stipendio registrato a mano: apre il periodo
      if (opts.salaryAmount > 0) addTx({ type: 'in', amount: opts.salaryAmount, catId: 'i-salary', date: start, note: opts.note || 'Stipendio', opensPeriod: true });
    } else if (!isManual()) {
      if (s.salary.amount > 0) addTx({ type: 'in', amount: s.salary.amount, catId: 'i-salary', date: start, note: 'Stipendio', auto: 'salary' });
      const month = parseISO(start).getMonth() + 1;
      s.extras.filter((e) => Number(e.month) === month && e.amount > 0).forEach((e) => {
        addTx({ type: 'in', amount: e.amount, catId: 'i-salary', date: start, note: e.label || 'Mensilità aggiuntiva', auto: 'extra' });
      });
    }
    if (s.vouchers.enabled) {
      if (opts.vouchersNow != null) p.vCount = opts.vouchersNow;
      else if (s.vouchers.mode === 'fixed') p.vCount = s.vouchers.count;
      else if (s.vouchers.mode === 'default') { p.vCount = s.vouchers.count; p.vPending = true; }
      else { p.vCount = 0; p.vPending = true; }
    }
    if (opts.auto) p.notice = 'new';
    if (state.periods.length) state.periods[state.periods.length - 1].notice = null;
    state.periods.push(p);
    assignDeferredInstallments(start);
    return p;
  }

  /** A ogni nuovo periodo scala la rata successiva di ogni spesa divisa su più mesi. */
  function assignDeferredInstallments(start) {
    const next = {};
    state.tx.forEach((t) => {
      if (!t.deferred || !t.group) return;
      const cur = next[t.group.id];
      if (!cur || t.group.i < cur.group.i) next[t.group.id] = t;
    });
    Object.values(next).forEach((t) => { t.deferred = false; t.wasDeferred = true; t.date = start; });
  }
  function unassignInstallments(start) {
    state.tx.forEach((t) => { if (t.wasDeferred && t.date === start) { t.deferred = true; t.wasDeferred = false; t.date = ''; } });
  }

  function ensurePeriods() {
    if (!state.onboarded || !state.periods.length || isManual()) return false;
    const today = todayISO();
    let changed = false, guard = 0;
    while (guard++ < 36) {
      const last = state.periods[state.periods.length - 1];
      const next = computeNextStart(last.start);
      if (today >= next) {
        // chiude le notifiche del periodo precedente
        last.notice = null;
        createPeriod(next, { auto: true });
        changed = true;
      } else break;
    }
    if (changed) save();
    return changed;
  }

  /* =========================================================
   * Calcoli
   * ======================================================= */
  let calcCache = null;
  function catById(id) {
    return state.categories.out.find((c) => c.id === id) || state.categories.in.find((c) => c.id === id) ||
      { id, name: 'Senza categoria', icon: '❓', color: '#9aa39a' };
  }
  const txVoucherValue = (t) => (t.vouchers || 0) * (t.vValue || 0);
  const txTotal = (t) => (t.amount || 0) + (t.type === 'out' ? txVoucherValue(t) : 0);

  function calc() {
    if (calcCache) return calcCache;
    const ps = state.periods;
    const byPeriod = ps.map(() => []);
    const future = [];
    const before = [];
    state.tx.forEach((t) => {
      if (t.deferred) { future.push(t); return; }
      const i = periodIndexOf(t.date);
      if (i >= 0) byPeriod[i].push(t);
      else if (i === -2) future.push(t);
      else before.push(t);
    });
    const sorter = (a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (b.createdAt || 0) - (a.createdAt || 0));
    byPeriod.forEach((l) => l.sort(sorter));
    const per = [];
    ps.forEach((p, i) => {
      const txs = byPeriod[i];
      const inc = sum(txs.filter((t) => t.type === 'in'), (t) => t.amount);
      const out = sum(txs.filter((t) => t.type === 'out'), (t) => t.amount);
      const vUsed = sum(txs.filter((t) => t.type === 'out'), txVoucherValue);
      const carry = state.settings.carryBalance && i > 0 ? per[i - 1].balance : 0;
      const opening = p.opening || 0;
      const balance = round2(opening + carry + inc - out);
      const vStart = round2((p.vCount || 0) * (p.vValue || 0));
      const vCarry = state.settings.vouchers.rollover && i > 0 ? Math.max(0, per[i - 1].vResidual) : 0;
      const vResidual = round2(vStart + vCarry + (p.vAdjust || 0) - vUsed);
      per.push({ i, txs, inc: round2(inc), out: round2(out), vUsed: round2(vUsed), carry, opening, balance, available: round2(opening + carry + inc), vStart, vCarry, vResidual, start: p.start, end: periodEndShown(i) });
    });
    calcCache = { per, future, before };
    return calcCache;
  }

  function voucherCountLabel(euro, value) {
    if (!value) return '';
    const n = euro / value;
    const whole = Math.floor(n + 1e-9);
    if (Math.abs(n - whole) < 0.01) return `${whole} ${whole === 1 ? 'buono' : 'buoni'}`;
    return `≈ ${n.toFixed(1).replace('.', ',')} buoni`;
  }

  function budgetStatus(pi) {
    const c = calc().per[pi];
    if (!c) return [];
    return state.categories.out.filter((cat) => cat.budget > 0).map((cat) => {
      const spent = sum(c.txs.filter((t) => t.type === 'out' && t.catId === cat.id), (t) => t.amount);
      return { cat, spent: round2(spent), ratio: spent / cat.budget };
    });
  }

  /* =========================================================
   * Stato interfaccia
   * ======================================================= */
  const ui = {
    view: 'home',
    periodIdx: null,
    an: { range: 'period', idx: null },
    onb: { step: 0, d: null },
  };
  const app = document.getElementById('app');

  const ICONS = {
    chart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 5-6"/></svg>',
    gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.6 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.6a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>',
    back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>',
    left: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>',
    right: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18l6-6-6-6"/></svg>',
    close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg>',
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
    minus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M5 12h14"/></svg>',
    chev: '<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18l6-6-6-6"/></svg>',
  };

  const iconBg = (color) => `background:${color}30`;

  /* =========================================================
   * Navigazione, fogli (bottom sheet), dialoghi, toast
   * ======================================================= */
  let sheetOpen = false, ignorePop = false, sheetEl = null;

  function navigate(view) {
    if (view === ui.view) return;
    if (view !== 'home') history.pushState({ v: view }, '');
    ui.view = view;
    render();
    window.scrollTo(0, 0);
  }
  function goHome() {
    if (history.state && history.state.v) history.back();
    else { ui.view = 'home'; render(); }
  }
  window.addEventListener('popstate', () => {
    if (ignorePop) { ignorePop = false; return; }
    if (sheetOpen) { removeSheet(); return; }
    if (ui.view !== 'home') { ui.view = 'home'; render(); }
  });

  function openSheet(html, onMount) {
    if (!sheetOpen) {
      history.pushState({ s: 1 }, '');
      sheetOpen = true;
      sheetEl = document.createElement('div');
      sheetEl.className = 'sheet-backdrop';
      sheetEl.addEventListener('click', (e) => { if (e.target === sheetEl) closeSheet(); });
      document.body.appendChild(sheetEl);
      document.body.style.overflow = 'hidden';
    }
    sheetEl.innerHTML = `<div class="sheet" role="dialog" aria-modal="true"><div class="grabber"></div>${html}</div>`;
    if (onMount) onMount(sheetEl.firstChild);
  }
  function removeSheet() {
    sheetOpen = false;
    if (sheetEl) sheetEl.remove();
    sheetEl = null;
    document.body.style.overflow = '';
  }
  function closeSheet() {
    if (!sheetOpen) return;
    removeSheet();
    if (history.state && history.state.s) { ignorePop = true; history.back(); }
  }
  function sheetHead(title) {
    return `<div class="sheet-head"><h3>${title}</h3><button class="icon-btn" data-action="close-sheet" aria-label="Chiudi">${ICONS.close}</button></div>`;
  }

  function dialog(opts) {
    return new Promise((resolve) => {
      const el = document.createElement('div');
      el.className = 'sheet-backdrop';
      el.style.zIndex = 80;
      el.style.alignItems = 'center';
      el.innerHTML = `<div class="sheet" style="border-radius:22px;max-width:420px;margin:16px;border-bottom:1px solid var(--border);padding-bottom:18px">
        <h3 style="margin:6px 0 8px;font-size:18px">${esc(opts.title)}</h3>
        ${opts.message ? `<p class="muted" style="margin:0 0 16px;font-size:14px">${esc(opts.message)}</p>` : ''}
        <div style="display:flex;flex-direction:column;gap:8px">
          ${opts.buttons.map((b, i) => `<button class="btn block ${b.cls || ''}" data-i="${i}">${esc(b.label)}</button>`).join('')}
        </div></div>`;
      el.addEventListener('click', (e) => {
        const b = e.target.closest('[data-i]');
        if (b) { el.remove(); resolve(opts.buttons[+b.dataset.i].value); }
        else if (e.target === el) { el.remove(); resolve(null); }
      });
      document.body.appendChild(el);
    });
  }
  const confirmDlg = (title, message, okLabel, danger) =>
    dialog({ title, message, buttons: [{ label: okLabel || 'Conferma', value: true, cls: danger ? 'danger' : 'primary' }, { label: 'Annulla', value: false, cls: 'ghost' }] });

  let toastTimer = null;
  function toast(msg) {
    let el = document.querySelector('.toast');
    if (!el) { el = document.createElement('div'); el.className = 'toast'; document.body.appendChild(el); }
    el.textContent = msg;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.remove(), 2200);
  }

  /* =========================================================
   * Render principale
   * ======================================================= */
  function render() {
    if (!state.onboarded) { app.innerHTML = renderOnboarding(); return; }
    ensurePeriods();
    if (ui.periodIdx == null || ui.periodIdx > currentIdx()) ui.periodIdx = currentIdx();
    if (ui.view === 'analysis') app.innerHTML = renderAnalysis();
    else if (ui.view === 'settings') app.innerHTML = renderSettings();
    else app.innerHTML = renderHome();
  }

  /* ---------------- HOME ---------------- */
  function renderHome() {
    const i = ui.periodIdx;
    const c = calc().per[i];
    const p = state.periods[i];
    const isCurrent = i === currentIdx();
    const today = todayISO();
    const s = state.settings;
    const hello = s.name ? `Ciao ${esc(s.name)}` : 'Il tuo mese';

    let html = `<header class="topbar">
      <div class="title"><h1>Bilancio</h1><span class="subtitle">${hello}</span></div>
      <div class="top-actions">
        <button class="icon-btn" data-action="nav" data-view="analysis" aria-label="Analisi">${ICONS.chart}</button>
        <button class="icon-btn" data-action="nav" data-view="settings" aria-label="Impostazioni">${ICONS.gear}</button>
      </div></header>`;

    html += `<div class="period-nav">
      <button data-action="period" data-dir="-1" ${i === 0 ? 'disabled' : ''} aria-label="Periodo precedente">${ICONS.left}</button>
      <div class="label"><strong>${isCurrent ? 'Periodo in corso' : 'Periodo passato'}</strong>${periodLabel(i)}</div>
      <button data-action="period" data-dir="1" ${isCurrent ? 'disabled' : ''} aria-label="Periodo successivo">${ICONS.right}</button>
    </div>`;

    if (!storageOK) html += `<div class="banner danger"><div class="b-icon">⚠️</div><div class="b-body">Il salvataggio non è disponibile in questa modalità del browser: i dati andranno persi alla chiusura. Apri l'app normalmente (non in incognito).</div></div>`;

    // Banner
    if (isCurrent && p.notice === 'new') {
      const salTx = c.txs.find((t) => t.auto === 'salary');
      html += `<div class="banner green"><div class="b-icon">🎉</div><div class="b-body"><strong>Nuovo periodo iniziato!</strong><br>
        ${salTx ? `Stipendio di <strong>${money(salTx.amount)}</strong> aggiunto. Se questo mese è diverso, modificalo.` : 'Aggiungi lo stipendio di questo mese con il tasto IN.'}
        <div class="b-actions">${salTx ? `<button class="btn sm primary" data-action="edit-tx" data-id="${salTx.id}">Modifica importo</button>` : ''}
        <button class="btn sm" data-action="dismiss-notice">OK</button></div></div></div>`;
    }
    if (isCurrent && isManual() && today >= periodNextStart(i)) {
      html += `<div class="banner green"><div class="b-icon">💼</div><div class="b-body"><strong>Stipendio in arrivo?</strong><br>
        Era previsto intorno al ${fmtShort(periodNextStart(i))}. Quando arriva registralo: si apre il nuovo periodo.
        <div class="b-actions"><button class="btn sm primary" data-action="salary">Registra stipendio</button></div></div></div>`;
    }
    if (s.vouchers.enabled && p.vPending) {
      html += `<div class="banner beige"><div class="b-icon">🍽️</div><div class="b-body"><strong>Buoni pasto del periodo</strong><br>
        ${s.vouchers.mode === 'default' ? `Hai ricevuto ${p.vCount} buoni come al solito? Conferma o modifica.` : 'Quanti buoni pasto hai ricevuto in questo periodo?'}
        <div class="b-actions">${s.vouchers.mode === 'default' ? `<button class="btn sm beige" data-action="confirm-vouchers">Sì, ${p.vCount} buoni</button>` : ''}
        <button class="btn sm" data-action="open-vouchers">${s.vouchers.mode === 'default' ? 'Modifica' : 'Inserisci'}</button></div></div></div>`;
    }
    if (s.budgetAlerts) {
      const alerts = budgetStatus(i).filter((b) => b.ratio >= 0.8).sort((a, b) => b.ratio - a.ratio);
      if (alerts.length) {
        const over = alerts.some((b) => b.ratio >= 1);
        html += `<div class="banner ${over ? 'danger' : 'warn'}"><div class="b-icon">${over ? '🚨' : '⚠️'}</div><div class="b-body"><strong>Budget ${over ? 'superato' : 'quasi esaurito'}</strong><br>
          ${alerts.map((b) => `${b.cat.icon} ${esc(b.cat.name)}: ${money(b.spent)} di ${money(b.cat.budget)} (${pct(b.ratio)})`).join('<br>')}</div></div>`;
      }
    }
    if (isCurrent && needsBackupReminder()) {
      html += `<div class="banner"><div class="b-icon">💾</div><div class="b-body"><strong>Fai un backup</strong><br>I dati sono salvati solo su questo telefono. Esporta un backup ogni tanto per non perderli.
        <div class="b-actions"><button class="btn sm primary" data-action="export-json">Esporta backup</button><button class="btn sm" data-action="snooze-backup">Più tardi</button></div></div></div>`;
    }

    // Buoni pasto
    if (s.vouchers.enabled) {
      html += `<button class="voucher-card" data-action="open-vouchers">
        <div><div class="v-label">🍽️ Buoni pasto</div><div class="v-value num">${money(c.vResidual)}</div></div>
        <div class="v-count"><strong class="num">${voucherCountLabel(c.vResidual, p.vValue)}</strong>da ${money(p.vValue)} l'uno</div>
      </button>`;
    }

    // Saldo
    const balClass = c.balance < 0 ? 'neg' : '';
    let daily = '';
    if (isCurrent) {
      const daysLeft = daysBetween(today, c.end) + 1;
      const est = isOpenEnded(i) ? '~' : '';
      if (isOpenEnded(i) && today >= periodNextStart(i)) daily = `Stipendio previsto intorno al ${fmtShort(periodNextStart(i))}: registralo quando arriva`;
      else if (c.balance > 0 && daysLeft > 0) daily = `Puoi spendere circa <strong>${money(c.balance / daysLeft)}</strong> al giorno · ${est}${daysLeft} ${daysLeft === 1 ? 'giorno rimasto' : 'giorni rimasti'}`;
      else if (c.balance <= 0) daily = `Puoi spendere circa <strong>${money(c.balance / daysLeft)}</strong> al giorno · ${daysLeft} ${daysLeft === 1 ? 'giorno rimasto' : 'giorni rimasti'}`;
      else if (c.balance <= 0) daily = `<span class="neg">Sei in rosso di ${money(-c.balance)}</span> · ${daysLeft} giorni alla fine`;
    } else {
      daily = `Periodo chiuso · ${c.balance >= 0 ? 'avanzati' : 'mancati'} ${money(Math.abs(c.balance))}`;
    }
    const spentRatio = c.available > 0 ? c.out / c.available : (c.out > 0 ? 1 : 0);
    const totalDays = daysBetween(c.start, c.end) + 1;
    const dayNum = isCurrent ? clamp(daysBetween(c.start, today) + 1, 1, totalDays) : totalDays;
    html += `<section class="balance-card">
      <div class="b-label">Saldo</div>
      <div class="b-value num ${balClass}">${money(c.balance)}</div>
      <div class="b-daily">${daily}</div>
      <div class="b-row">
        <div><small>Entrate</small><span class="num pos">+${money(c.inc + c.opening + Math.max(c.carry, 0))}</span></div>
        <div><small>Uscite</small><span class="num" style="color:var(--beige)">−${money(c.out + Math.max(-c.carry, 0))}</span></div>
      </div>
      <div class="progress ${spentRatio >= 1 ? 'over' : spentRatio >= 0.85 ? 'warn' : ''}"><i style="width:${clamp(spentRatio * 100, 0, 100)}%"></i></div>
      <div class="b-progress-label"><span>Speso ${pct(spentRatio)}</span><span>Giorno ${isCurrent ? daysBetween(c.start, today) + 1 : dayNum} di ${isOpenEnded(i) ? '~' : ''}${totalDays}</span></div>
    </section>`;

    html += `<div class="io-buttons">
      <button class="io-btn in" data-action="new-tx" data-type="in">${ICONS.plus} IN</button>
      <button class="io-btn out" data-action="new-tx" data-type="out">${ICONS.minus} OUT</button>
    </div>`;
    if (isCurrent && isManual()) {
      html += `<button class="btn block salary-btn" data-action="salary">💼 È arrivato lo stipendio? <span class="faint">Registralo</span></button>`;
    }

    // Movimenti
    html += `<div class="list-header"><h2>Movimenti</h2><span class="muted" style="font-size:13px">${c.txs.length} ${c.txs.length === 1 ? 'movimento' : 'movimenti'}</span></div>`;
    const extraRows = [];
    if (c.opening) extraRows.push(`<div class="tx" style="cursor:default"><div class="t-icon" style="${iconBg('#7cc47f')}">🏁</div><div class="t-main"><div class="t-cat">Saldo iniziale</div><div class="t-note">Punto di partenza del periodo</div></div><div class="t-amount num pos">+${money(c.opening)}</div></div>`);
    if (c.carry) extraRows.push(`<div class="tx" style="cursor:default"><div class="t-icon" style="${iconBg('#dcc9a3')}">↪️</div><div class="t-main"><div class="t-cat">Riporto dal periodo precedente</div><div class="t-note">Avanzo del saldo</div></div><div class="t-amount num ${c.carry >= 0 ? 'pos' : 'neg'}">${money(c.carry, { sign: true })}</div></div>`);
    if (!c.txs.length && !extraRows.length) {
      html += `<div class="tx-list"><div class="empty"><div class="e-icon">🧾</div>Nessun movimento in questo periodo.<br>Usa <strong>IN</strong> per le entrate e <strong>OUT</strong> per le spese.</div></div>`;
    } else {
      const groups = [];
      c.txs.forEach((t) => {
        let g = groups[groups.length - 1];
        if (!g || g.date !== t.date) { g = { date: t.date, items: [] }; groups.push(g); }
        g.items.push(t);
      });
      groups.forEach((g) => {
        const dayNet = sum(g.items, (t) => (t.type === 'in' ? t.amount : -t.amount));
        const label = g.date === today ? 'Oggi' : g.date === addDays(today, -1) ? 'Ieri' : fmtDay(g.date);
        html += `<div class="day-group"><div class="day-label"><span>${label}</span><span class="num">${money(dayNet, { sign: true })}</span></div><div class="tx-list">${g.items.map(txRow).join('')}</div></div>`;
      });
      if (extraRows.length) html += `<div class="day-group"><div class="day-label"><span>Inizio periodo</span></div><div class="tx-list">${extraRows.join('')}</div></div>`;
    }
    return html;
  }

  function txRow(t) {
    const cat = catById(t.catId);
    const tags = [];
    if (t.group) tags.push(`<span class="tag green">rata ${t.group.i + 1}/${t.group.n}</span>`);
    if (t.vouchers) tags.push(`<span class="tag beige">🍽️ ${t.vouchers}</span>`);
    const note = t.note ? esc(t.note) : (t.type === 'in' ? 'Entrata' : 'Uscita');
    const amt = t.type === 'in'
      ? `<span class="pos">+${money(t.amount)}</span>`
      : `${t.amount ? '−' + money(t.amount) : '<span class="muted">0,00</span>'}${t.vouchers ? `<small>+ ${money(txVoucherValue(t))} buoni</small>` : ''}`;
    return `<button class="tx" data-action="edit-tx" data-id="${t.id}">
      <div class="t-icon" style="${iconBg(cat.color)}">${cat.icon}</div>
      <div class="t-main"><div class="t-cat">${esc(cat.name)}${tags.join('')}</div><div class="t-note">${note}</div></div>
      <div class="t-amount num">${amt}</div></button>`;
  }

  function needsBackupReminder() {
    const m = state.meta;
    if (state.tx.length < 25) return false;
    const today = todayISO();
    if (m.backupSnooze && today < m.backupSnooze) return false;
    if (!m.lastBackup) return true;
    return daysBetween(m.lastBackup, today) >= 30;
  }

  /* ---------------- MODULO MOVIMENTO ---------------- */
  let form = null;

  function defaultDateForPeriod(i) {
    return i === currentIdx() ? todayISO() : periodEnd(i);
  }

  function openTxForm(opts) {
    const t = opts.id ? state.tx.find((x) => x.id === opts.id) : null;
    if (opts.id && !t) return;
    const type = t ? t.type : (opts.salary ? 'in' : opts.type);
    form = {
      id: t ? t.id : null,
      type,
      amountStr: t ? amountToInput(t.amount) : (opts.salary ? amountToInput(state.settings.salary.amount) : ''),
      catId: t ? t.catId : (opts.salary ? 'i-salary' : (opts.catId || defaultCat(type))),
      date: t ? t.date : (opts.salary ? todayISO() : defaultDateForPeriod(ui.periodIdx)),
      newPeriod: true,
      note: t ? t.note : '',
      useV: t ? !!t.vouchers : !!opts.useV,
      vCount: t && t.vouchers ? t.vouchers : 1,
      split: false,
      months: 12,
      group: t ? t.group : null,
      error: '',
    };
    if (!catExists(form.catId, type)) form.catId = type === 'in' ? 'i-other' : 'o-other';
    renderTxForm(true);
  }
  const catExists = (id, type) => state.categories[type].some((c) => c.id === id);
  /** In modalità manuale l'entrata generica non parte da "Stipendio" (che ha il suo pulsante). */
  function defaultCat(type) {
    if (type === 'out') return 'o-food';
    if (!isManual()) return 'i-salary';
    const c = state.categories.in.find((x) => x.id !== 'i-salary');
    return c ? c.id : 'i-salary';
  }
  /** Il modulo è quello di "stipendio arrivato" (apre un nuovo periodo). */
  const isSalaryForm = (f) => isManual() && !f.id && f.type === 'in' && f.catId === 'i-salary';

  function voucherValueForDate(iso) {
    const i = periodIndexOf(iso);
    if (i >= 0) return state.periods[i].vValue || state.settings.vouchers.value;
    return state.settings.vouchers.value;
  }

  function syncForm() {
    if (!form || !sheetEl) return;
    const q = (sel) => sheetEl.querySelector(sel);
    if (q('#f-amount')) form.amountStr = q('#f-amount').value;
    if (q('#f-date')) form.date = q('#f-date').value || form.date;
    if (q('#f-note')) form.note = q('#f-note').value;
    if (q('#f-months')) form.months = clamp(parseInt(q('#f-months').value, 10) || 2, 2, 60);
  }

  function renderTxForm(focus) {
    const f = form;
    const isOut = f.type === 'out';
    const s = state.settings;
    const cats = state.categories[f.type];
    const vValue = voucherValueForDate(f.date || todayISO());
    const editing = !!f.id;
    const amount = parseAmount(f.amountStr);
    const salaryForm = isSalaryForm(f);
    let html = sheetHead(editing ? 'Modifica movimento' : salaryForm ? '💼 Stipendio arrivato' : (isOut ? 'Nuova uscita' : 'Nuova entrata'));

    if (!editing) {
      html += `<div class="seg io"><button class="in ${!isOut ? 'active' : ''}" data-action="f-type" data-type="in">IN · Entrata</button><button class="out ${isOut ? 'active' : ''}" data-action="f-type" data-type="out">OUT · Uscita</button></div>`;
    }
    html += `<div class="field"><label for="f-amount">${isOut && f.useV ? 'Parte pagata in euro (oltre ai buoni)' : f.split ? 'Importo totale' : 'Importo'}</label>
      <input id="f-amount" class="input amount num" inputmode="decimal" autocomplete="off" placeholder="0,00" value="${esc(f.amountStr)}"></div>`;

    if (salaryForm) {
      const cur = state.periods[currentIdx()];
      const today = todayISO();
      html += `<div class="field"><label for="f-date">📅 Giorno in cui è arrivato</label>
        <input id="f-date" class="input date-big" type="date" max="${today}" value="${esc(f.date)}">
        <div class="quick-dates">${[[0, 'Oggi'], [1, 'Ieri'], [2, "L'altro ieri"]].map(([n, l]) => `<button class="chip ${f.date === addDays(today, -n) ? 'active' : ''}" data-action="f-quickdate" data-v="${addDays(today, -n)}">${l}</button>`).join('')}</div></div>`;
      html += `<div class="toggle-row"><div class="tr-text"><strong>Inizia un nuovo periodo da questo giorno</strong><span>Il periodo in corso (dal ${fmtShort(cur.start)}) si chiude il giorno prima</span></div>
        <label class="switch"><input type="checkbox" data-action="f-newperiod" ${f.newPeriod ? 'checked' : ''}><span class="slider"></span></label></div>`;
      if (!f.newPeriod) html += `<div class="hint" style="margin:-6px 0 12px">Verrà aggiunto come entrata nel periodo della data scelta (es. tredicesima o un arretrato).</div>`;
    }

    if (isOut && s.vouchers.enabled && !f.split) {
      html += `<div class="toggle-row"><div class="tr-text"><strong>🍽️ Pagato con buoni pasto</strong><span>Anche in parte: il resto in euro</span></div>
        <label class="switch"><input type="checkbox" data-action="f-usev" ${f.useV ? 'checked' : ''}><span class="slider"></span></label></div>`;
      if (f.useV) {
        html += `<div class="sub-box"><div class="field-label">Numero di buoni usati</div>
          <div class="stepper"><button data-action="f-vstep" data-d="-1" aria-label="Meno">−</button><span class="s-val num">${f.vCount}</span><button data-action="f-vstep" data-d="1" aria-label="Più">+</button>
          <span class="muted" style="margin-left:auto;font-size:14px">= <strong style="color:var(--beige)">${money(f.vCount * vValue)}</strong></span></div>
          <div class="hint">Valore del singolo buono: ${money(vValue)}. Totale spesa: ${money(f.vCount * vValue + (isFinite(amount) ? amount : 0))}</div></div>`;
      }
    }
    if (isOut && !editing && !f.useV) {
      html += `<div class="toggle-row"><div class="tr-text"><strong>📆 Dividi su più mesi</strong><span>Per servizi pagati una volta ma che coprono più mesi</span></div>
        <label class="switch"><input type="checkbox" data-action="f-split" ${f.split ? 'checked' : ''}><span class="slider"></span></label></div>`;
      if (f.split) {
        const per = isFinite(amount) && amount > 0 ? amount / f.months : 0;
        html += `<div class="sub-box"><div class="input-row" style="align-items:center"><div><div class="field-label">Numero di mesi</div>
          <input id="f-months" class="input num" type="number" inputmode="numeric" min="2" max="60" value="${f.months}"></div>
          <div style="text-align:right"><div class="field-label">Rata mensile</div><strong id="f-per" class="num" style="font-size:20px">${money(per)}</strong></div></div>
          <div class="hint">Verrà scalata una rata in questo periodo e una all'inizio di ciascuno dei ${f.months - 1} periodi successivi.</div></div>`;
      }
    }
    if (f.group) {
      html += `<div class="sub-box"><strong>📆 Rata ${f.group.i + 1} di ${f.group.n}</strong><div class="hint">Spesa totale ${money(f.group.total)} divisa su ${f.group.n} mesi. Qui modifichi solo questa rata.</div></div>`;
    }

    html += `<div class="field"><span class="field-label">Categoria</span><div class="chips">
      ${cats.map((c) => `<button class="chip ${c.id === f.catId ? 'active' : ''}" style="--chip-color:${c.color}" data-action="f-cat" data-id="${c.id}">${c.icon} ${esc(c.name)}</button>`).join('')}
      <button class="chip" data-action="new-cat" data-type="${f.type}">＋ Nuova</button></div></div>`;
    if (!salaryForm) html += `<div class="input-row"><div class="field"><label for="f-date">Data</label><input id="f-date" class="input" type="date" value="${esc(f.date)}"></div></div>`;
    html += `<div class="field"><label for="f-note">Nota (facoltativa)</label><input id="f-note" class="input" maxlength="80" placeholder="${isOut ? 'Es. pizza con amici' : 'Es. rimborso spese'}" value="${esc(f.note)}"></div>`;
    if (f.error) html += `<div class="error" style="margin-bottom:10px">${esc(f.error)}</div>`;
    html += `<div class="form-actions">${editing ? `<button class="btn danger" data-action="f-delete">Elimina</button>` : ''}<button class="btn ${isOut ? 'beige' : 'primary'}" data-action="f-save">${editing ? 'Salva' : salaryForm && f.newPeriod ? 'Registra e inizia il periodo' : 'Aggiungi'}</button></div>`;

    openSheet(html, (el) => {
      const amt = el.querySelector('#f-amount');
      if (focus && amt && !editing) setTimeout(() => amt.focus(), 60);
      const months = el.querySelector('#f-months');
      const updatePer = () => {
        syncForm();
        const a = parseAmount(form.amountStr);
        const perEl = el.querySelector('#f-per');
        if (perEl) perEl.textContent = money(isFinite(a) && a > 0 ? a / form.months : 0);
      };
      if (months) months.addEventListener('input', updatePer);
      if (amt) amt.addEventListener('input', () => { if (form.split) updatePer(); });
      const date = el.querySelector('#f-date');
      if (date) date.addEventListener('change', () => { syncForm(); if (form.useV || isSalaryForm(form)) renderTxForm(); });
    });
  }

  function saveTxForm() {
    syncForm();
    const f = form;
    let amount = parseAmount(f.amountStr);
    if (!isFinite(amount)) amount = 0;
    amount = round2(amount);
    if (amount < 0) { f.error = 'L\'importo non può essere negativo.'; return renderTxForm(); }
    if (!f.date) { f.error = 'Inserisci una data.'; return renderTxForm(); }
    const useV = f.type === 'out' && f.useV && state.settings.vouchers.enabled;
    if (!(amount > 0) && !(useV && f.vCount > 0)) { f.error = 'Inserisci un importo.'; return renderTxForm(); }
    if (isSalaryForm(f) && f.newPeriod) {
      const cur = state.periods[currentIdx()];
      if (f.date > todayISO()) { f.error = 'La data non può essere nel futuro.'; return renderTxForm(); }
      if (f.date < cur.start) {
        f.error = `Il periodo in corso è iniziato il ${fmtFull(cur.start)}. Per aggiungere uno stipendio a un periodo passato disattiva "Inizia un nuovo periodo".`;
        return renderTxForm();
      }
      if (f.date > cur.start) {
        if (!(amount > 0)) { f.error = 'Inserisci l\'importo dello stipendio.'; return renderTxForm(); }
        createPeriod(f.date, { salaryAmount: amount, note: f.note.trim() || 'Stipendio' });
        state.settings.salary.amount = amount;
        save(); closeSheet(); ui.periodIdx = currentIdx(); render();
        toast('Nuovo periodo iniziato 🎉');
        return;
      }
      // stessa data d'inizio del periodo in corso: si aggiunge come entrata normale
    }
    if (state.periods.length && f.date < state.periods[0].start) {
      f.error = `La data è precedente all'inizio del primo periodo (${fmtFull(state.periods[0].start)}).`;
      return renderTxForm();
    }
    const base = {
      type: f.type, amount, catId: f.catId, date: f.date, note: f.note.trim(),
      vouchers: useV ? f.vCount : 0, vValue: useV ? voucherValueForDate(f.date) : 0,
    };
    if (f.id) {
      const t = state.tx.find((x) => x.id === f.id);
      if (t.opensPeriod && f.date !== t.date) {
        const pi = state.periods.findIndex((pp) => pp.start === t.date);
        if (pi >= 0) {
          const prev = state.periods[pi - 1], next = state.periods[pi + 1];
          if ((prev && f.date <= prev.start) || (next && f.date >= next.start) || f.date > todayISO()) {
            f.error = 'Con questa data il periodo si sovrapporrebbe a un altro. Scegli una data tra ' + (prev ? fmtShort(addDays(prev.start, 1)) : 'l\'inizio') + ' e ' + (next ? fmtShort(addDays(next.start, -1)) : 'oggi') + '.';
            return renderTxForm();
          }
          state.tx.forEach((x) => { if (x.wasDeferred && x.date === t.date) x.date = f.date; });
          state.periods[pi].start = f.date;
        }
      }
      if (t.opensPeriod && base.amount > 0 && t === lastSalaryTx()) state.settings.salary.amount = base.amount;
      Object.assign(t, base);
      save(); closeSheet(); render(); toast('Movimento aggiornato');
      return;
    }
    if (f.type === 'out' && f.split && !useV) {
      const n = f.months;
      const per = Math.floor((amount / n) * 100) / 100;
      const gid = uid();
      const pi = periodIndexOf(f.date);
      for (let k = 0; k < n; k++) {
        const value = k === n - 1 ? round2(amount - per * (n - 1)) : per;
        const extra = { amount: value, group: { id: gid, i: k, n, total: amount }, createdAt: Date.now() + k };
        if (k === 0) extra.date = f.date;
        else if (pi >= 0 && state.periods[pi + k]) { extra.date = state.periods[pi + k].start; extra.wasDeferred = true; }
        else { extra.date = ''; extra.deferred = true; }
        addTx(Object.assign({}, base, extra));
      }
      save(); closeSheet(); jumpToDate(f.date); render(); toast(`Divisa in ${n} rate da ${money(per)}`);
      return;
    }
    addTx(base);
    save(); closeSheet(); jumpToDate(f.date); render();
    toast(f.type === 'in' ? 'Entrata aggiunta' : 'Uscita aggiunta');
  }

  function lastSalaryTx() {
    return state.tx.filter((x) => x.opensPeriod).sort((a, b) => (a.date < b.date ? 1 : -1))[0];
  }

  function jumpToDate(iso) {
    const i = periodIndexOf(iso);
    if (i >= 0) ui.periodIdx = i;
  }

  async function deleteTxForm() {
    const t = state.tx.find((x) => x.id === form.id);
    if (!t) return;
    if (t.group) {
      const res = await dialog({
        title: 'Eliminare la spesa divisa?',
        message: `Questa è la rata ${t.group.i + 1} di ${t.group.n}.`,
        buttons: [
          { label: 'Elimina tutte le rate', value: 'all', cls: 'danger' },
          { label: 'Elimina solo questa rata', value: 'one', cls: '' },
          { label: 'Annulla', value: null, cls: 'ghost' },
        ],
      });
      if (!res) return;
      if (res === 'all') state.tx = state.tx.filter((x) => !(x.group && x.group.id === t.group.id));
      else state.tx = state.tx.filter((x) => x.id !== t.id);
    } else if (t.opensPeriod && state.periods.findIndex((pp) => pp.start === t.date) > 0) {
      const pi = state.periods.findIndex((pp) => pp.start === t.date);
      const res = await dialog({
        title: 'Eliminare lo stipendio?',
        message: `Questo stipendio ha aperto il periodo dal ${fmtFull(t.date)}.`,
        buttons: [
          { label: 'Elimina e annulla il nuovo periodo', value: 'merge', cls: 'danger' },
          { label: 'Elimina solo il movimento', value: 'one', cls: '' },
          { label: 'Annulla', value: null, cls: 'ghost' },
        ],
      });
      if (!res) return;
      if (res === 'merge') {
        unassignInstallments(t.date);
        state.periods.splice(pi, 1);
        ui.periodIdx = Math.min(ui.periodIdx, currentIdx());
      }
      state.tx = state.tx.filter((x) => x.id !== t.id);
    } else {
      const ok = await confirmDlg('Eliminare il movimento?', `${catById(t.catId).name} · ${money(txTotal(t))}`, 'Elimina', true);
      if (!ok) return;
      state.tx = state.tx.filter((x) => x.id !== t.id);
    }
    save(); closeSheet(); render(); toast('Movimento eliminato');
  }

  /* ---------------- BUONI PASTO ---------------- */
  function openVoucherSheet() {
    const i = ui.periodIdx;
    const p = state.periods[i];
    const c = calc().per[i];
    const used = c.txs.filter((t) => t.type === 'out' && t.vouchers);
    let html = sheetHead('🍽️ Buoni pasto');
    html += `<div class="kpis">
      <div class="kpi"><small>Residuo</small><strong class="num" style="color:var(--beige)">${money(c.vResidual)}</strong><div class="k-sub">${voucherCountLabel(c.vResidual, p.vValue)}</div></div>
      <div class="kpi"><small>Usati nel periodo</small><strong class="num">${money(c.vUsed)}</strong><div class="k-sub">${sum(used, (t) => t.vouchers)} buoni</div></div>
    </div>`;
    html += `<div class="sub-box" style="font-size:14px">
      <div style="display:flex;justify-content:space-between"><span class="muted">Ricevuti nel periodo</span><span class="num">${p.vCount || 0} × ${money(p.vValue)} = ${money(c.vStart)}</span></div>
      ${c.vCarry ? `<div style="display:flex;justify-content:space-between;margin-top:4px"><span class="muted">Avanzati dal periodo prima</span><span class="num">+${money(c.vCarry)}</span></div>` : ''}
      ${p.vAdjust ? `<div style="display:flex;justify-content:space-between;margin-top:4px"><span class="muted">Correzione manuale</span><span class="num">${money(p.vAdjust, { sign: true })}</span></div>` : ''}
      <div style="display:flex;justify-content:space-between;margin-top:4px"><span class="muted">Utilizzati</span><span class="num">−${money(c.vUsed)}</span></div>
    </div>`;
    html += `<button class="btn beige block" data-action="use-vouchers" style="margin-bottom:16px;height:50px">Usa buoni pasto</button>`;
    html += `<div class="section-title">Buoni ricevuti in questo periodo</div>
      <div class="input-row"><div class="field"><label for="v-count">Numero di buoni</label><input id="v-count" class="input num" type="number" inputmode="numeric" min="0" value="${p.vCount || 0}"></div>
      <div class="field"><label for="v-value">Valore singolo</label><input id="v-value" class="input num" inputmode="decimal" value="${amountToInput(p.vValue)}"></div></div>
      <div class="field"><label for="v-real">Correggi residuo (facoltativo)</label><input id="v-real" class="input num" inputmode="decimal" placeholder="Valore reale che ti risulta, es. ${amountToInput(c.vResidual) || '0'}">
      <div class="hint">Se il saldo della tua card dei buoni è diverso, scrivi qui il valore reale e l'app si allinea.</div></div>
      <button class="btn primary block" data-action="save-vouchers" style="height:48px">Salva</button>`;
    if (used.length) {
      html += `<div class="section-title" style="margin-top:18px">Utilizzi del periodo</div><div class="tx-list">${used.map(txRow).join('')}</div>`;
    }
    openSheet(html);
  }

  function saveVoucherSheet() {
    const p = state.periods[ui.periodIdx];
    const count = parseInt(sheetEl.querySelector('#v-count').value, 10);
    const value = parseAmount(sheetEl.querySelector('#v-value').value);
    const realStr = sheetEl.querySelector('#v-real').value.trim();
    if (!(count >= 0) || !(value >= 0)) { toast('Controlla i valori inseriti'); return; }
    p.vCount = count;
    p.vValue = round2(value);
    p.vPending = false;
    save();
    if (realStr) {
      const real = parseAmount(realStr);
      if (isFinite(real)) {
        const c = calc().per[ui.periodIdx];
        p.vAdjust = round2((p.vAdjust || 0) + (real - c.vResidual));
        save();
      }
    }
    closeSheet(); render(); toast('Buoni pasto aggiornati');
  }

  /* ---------------- ANALISI ---------------- */
  function analysisRange() {
    const end = ui.an.idx == null ? currentIdx() : Math.min(ui.an.idx, currentIdx());
    const r = ui.an.range;
    const n = r === 'period' ? 1 : r === 'all' ? end + 1 : Math.min(Number(r), end + 1);
    const idxs = [];
    for (let k = end - n + 1; k <= end; k++) idxs.push(k);
    return { end, idxs };
  }

  function renderAnalysis() {
    const { end, idxs } = analysisRange();
    const per = calc().per;
    const sel = idxs.map((k) => per[k]);
    const txs = sel.flatMap((c) => c.txs);
    const single = idxs.length === 1;
    const today = todayISO();
    const ins = txs.filter((t) => t.type === 'in');
    const outs = txs.filter((t) => t.type === 'out');
    const inc = sum(sel, (c) => c.inc);
    const out = sum(sel, (c) => c.out);
    const vUsed = sum(sel, (c) => c.vUsed);
    const net = inc - out;
    const rate = inc > 0 ? net / inc : NaN;
    const firstDay = sel[0].start;
    const lastDay = idxs[idxs.length - 1] === currentIdx() ? (today < sel[sel.length - 1].end ? today : sel[sel.length - 1].end) : sel[sel.length - 1].end;
    const daysElapsed = Math.max(1, daysBetween(firstDay, lastDay) + 1);

    let html = `<header class="topbar"><button class="icon-btn" data-action="go-home" aria-label="Indietro">${ICONS.back}</button>
      <div class="title" style="flex:1;text-align:center"><h1>Analisi</h1></div><span style="width:42px"></span></header>`;
    const ranges = [['period', 'Periodo'], ['3', '3 mesi'], ['6', '6 mesi'], ['12', '12 mesi'], ['all', 'Tutto']];
    html += `<div class="seg">${ranges.map(([v, l]) => `<button class="${String(ui.an.range) === v ? 'active' : ''}" data-action="an-range" data-v="${v}">${l}</button>`).join('')}</div>`;
    html += `<div class="period-nav">
      <button data-action="an-period" data-dir="-1" ${end === 0 ? 'disabled' : ''} aria-label="Indietro">${ICONS.left}</button>
      <div class="label"><strong>${single ? (end === currentIdx() ? 'Periodo in corso' : 'Periodo') : `${idxs.length} periodi`}</strong>${single ? periodLabel(end) : `${fmtShort(sel[0].start)} ${parseISO(sel[0].start).getFullYear()} – ${fmtFull(sel[sel.length - 1].end)}`}</div>
      <button data-action="an-period" data-dir="1" ${end === currentIdx() ? 'disabled' : ''} aria-label="Avanti">${ICONS.right}</button></div>`;

    // KPI
    html += `<div class="kpis">
      <div class="kpi"><small>Entrate</small><strong class="num pos">${money(inc)}</strong><div class="k-sub">${ins.length} movimenti</div></div>
      <div class="kpi"><small>Uscite</small><strong class="num" style="color:var(--beige)">${money(out)}</strong><div class="k-sub">${vUsed ? `+ ${money(vUsed)} in buoni` : `${outs.length} movimenti`}</div></div>
      <div class="kpi"><small>Risparmio netto</small><strong class="num ${net < 0 ? 'neg' : ''}">${money(net, { sign: true })}</strong><div class="k-sub">entrate − uscite</div></div>
      <div class="kpi"><small>Tasso di risparmio</small><strong class="num ${rate < 0 ? 'neg' : ''}">${isFinite(rate) ? pct(rate) : '—'}</strong><div class="k-sub">delle entrate</div></div>
    </div>`;

    // Uscite per categoria
    const outByCat = groupByCat(outs, 'out');
    const outTotal = sum(outByCat, (g) => g.total);
    html += `<section class="card"><h2>Uscite per categoria <small>${money(outTotal)}</small></h2>`;
    if (!outByCat.length) html += `<div class="empty">Nessuna uscita nel periodo selezionato.</div>`;
    else {
      html += `<div class="donut-wrap chart">${Charts.donut(outByCat.map((g) => ({ value: g.total, color: g.cat.color })), Charts.compact(outTotal) + ' ' + currencySymbol(), 'uscite totali')}</div>`;
      html += outByCat.map((g) => rankRow(g, outTotal, idxs.length, 'out')).join('');
      if (vUsed) html += `<div class="hint">I totali per categoria includono la parte pagata con i buoni pasto.</div>`;
    }
    html += `</section>`;

    // Entrate per categoria
    const inByCat = groupByCat(ins, 'in');
    const inTotal = sum(inByCat, (g) => g.total);
    html += `<section class="card"><h2>Entrate per tipo <small>${money(inTotal)}</small></h2>`;
    if (!inByCat.length) html += `<div class="empty">Nessuna entrata nel periodo selezionato.</div>`;
    else html += inByCat.map((g) => rankRow(g, inTotal, idxs.length, 'in')).join('');
    html += `</section>`;

    // Andamento del saldo (solo periodo singolo)
    if (single) {
      const c = sel[0];
      const totalDays = daysBetween(c.start, c.end) + 1;
      const upto = Math.min(totalDays - 1, daysBetween(c.start, lastDay));
      const pts = [];
      let bal = c.opening + c.carry;
      const byDay = {};
      c.txs.forEach((t) => { const d = daysBetween(c.start, t.date); byDay[d] = (byDay[d] || 0) + (t.type === 'in' ? t.amount : -t.amount); });
      for (let d = 0; d <= upto; d++) { bal += byDay[d] || 0; pts.push({ x: d, y: round2(bal) }); }
      const b0 = pts.length ? pts[0].y : 0;
      const ideal = b0 > 0 ? [{ x: 0, y: b0 }, { x: totalDays - 1, y: 0 }] : [];
      const mid = Math.floor((totalDays - 1) / 2);
      html += `<section class="card"><h2>Andamento del saldo</h2><div class="chart">${Charts.line(pts, totalDays, {
        ideal, labels: [{ x: 0, text: fmtShort(c.start) }, { x: mid, text: fmtShort(addDays(c.start, mid)) }, { x: totalDays - 1, text: fmtShort(c.end) }],
      })}</div><div class="legend"><span><i style="background:var(--green)"></i>Saldo</span>${ideal.length ? '<span><i style="background:var(--beige)"></i>Ritmo ideale per arrivare a fine periodo</span>' : ''}</div>`;
      if (end === currentIdx() && pts.length) {
        const last = pts[pts.length - 1].y;
        const idealNow = ideal.length ? b0 - (b0 / (totalDays - 1 || 1)) * (pts.length - 1) : null;
        if (idealNow != null) {
          const diff = last - idealNow;
          html += `<div class="hint" style="font-size:13px">${diff >= 0 ? `👍 Sei avanti di <strong class="pos">${money(diff)}</strong> rispetto al ritmo ideale.` : `👀 Sei indietro di <strong class="neg">${money(-diff)}</strong> rispetto al ritmo ideale.`}</div>`;
        }
      }
      html += `</section>`;
    }

    // Confronto periodi
    const cmpIdxs = single ? idxRange(Math.max(0, end - 5), end) : idxs.slice(-12);
    if (cmpIdxs.length >= 2) {
      const groups = cmpIdxs.map((k) => ({ label: periodShortName(k), values: [per[k].inc, per[k].out] }));
      const avgOut = sum(cmpIdxs, (k) => per[k].out) / cmpIdxs.length;
      const avgIn = sum(cmpIdxs, (k) => per[k].inc) / cmpIdxs.length;
      html += `<section class="card"><h2>Confronto tra periodi</h2><div class="chart">${Charts.bars(groups, [{ name: 'Entrate', color: '#7cc47f' }, { name: 'Uscite', color: '#dcc9a3' }], { fmt: money })}</div>
        <div class="legend"><span><i style="background:#7cc47f"></i>Entrate</span><span><i style="background:#dcc9a3"></i>Uscite</span></div>
        <div class="stat-list" style="margin-top:12px"><div class="stat"><small>Entrate medie</small><strong class="num">${money(avgIn)}</strong></div><div class="stat"><small>Uscite medie</small><strong class="num">${money(avgOut)}</strong></div></div></section>`;
    }

    // Budget
    if (single) {
      const bs = budgetStatus(end);
      if (bs.length) {
        html += `<section class="card"><h2>Budget per categoria</h2>${bs.map((b) => `<div style="margin-bottom:12px">
          <div style="display:flex;justify-content:space-between;font-size:14px"><span>${b.cat.icon} ${esc(b.cat.name)}</span><span class="num ${b.ratio >= 1 ? 'neg' : ''}">${money(b.spent)} / ${money(b.cat.budget)}</span></div>
          <div class="progress ${b.ratio >= 1 ? 'over' : b.ratio >= 0.8 ? 'warn' : ''}" style="margin-top:6px"><i style="width:${clamp(b.ratio * 100, 0, 100)}%"></i></div>
          <div class="hint">${b.ratio >= 1 ? `Superato di ${money(b.spent - b.cat.budget)}` : `Restano ${money(b.cat.budget - b.spent)}`}</div></div>`).join('')}</section>`;
      }
    }

    // Variazioni rispetto alla media (periodo singolo)
    if (single && end >= 1) {
      const prev = idxRange(Math.max(0, end - 6), end - 1);
      const rows = state.categories.out.map((cat) => {
        const cur = sum(outs.filter((t) => t.catId === cat.id), txTotal);
        const avg = sum(prev, (k) => sum(per[k].txs.filter((t) => t.type === 'out' && t.catId === cat.id), txTotal)) / prev.length;
        return { cat, cur, avg, diff: cur - avg };
      }).filter((r) => r.cur > 0 || r.avg > 0).sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff)).slice(0, 6);
      if (rows.length) {
        html += `<section class="card"><h2>Rispetto alla tua media <small>ultimi ${prev.length} ${prev.length === 1 ? 'periodo' : 'periodi'}</small></h2>
          ${rows.map((r) => {
            const up = r.diff > 0.005, down = r.diff < -0.005;
            const p = r.avg > 0 ? r.diff / r.avg : null;
            return `<div class="rank-row"><div class="r-icon" style="${iconBg(r.cat.color)}">${r.cat.icon}</div><div class="r-main"><div class="r-top"><strong>${esc(r.cat.name)}</strong>
              <span class="num ${up ? 'neg' : down ? 'pos' : 'muted'}">${up ? '▲' : down ? '▼' : '='} ${money(Math.abs(r.diff))}${p != null ? ` (${p > 0 ? '+' : ''}${Math.round(p * 100)}%)` : ''}</span></div>
              <div class="r-sub"><span>Ora ${money(r.cur)}</span><span>Media ${money(r.avg)}</span></div></div></div>`;
          }).join('')}</section>`;
      }
    }

    // Giorno della settimana
    if (outs.length) {
      const wd = [0, 0, 0, 0, 0, 0, 0];
      outs.forEach((t) => { wd[(parseISO(t.date).getDay() + 6) % 7] += txTotal(t); });
      const names = ['lun', 'mar', 'mer', 'gio', 'ven', 'sab', 'dom'];
      const maxI = wd.indexOf(Math.max(...wd));
      html += `<section class="card"><h2>Spese per giorno della settimana</h2><div class="chart">${Charts.bars(names.map((n, k) => ({ label: n, values: [wd[k]], colors: [k === maxI ? '#e0876a' : '#dcc9a3'] })), [{ name: 'Uscite', color: '#dcc9a3' }], { height: 150, fmt: money })}</div>
        <div class="hint" style="font-size:13px">Il giorno in cui spendi di più è il <strong>${['lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato', 'domenica'][maxI]}</strong>.</div></section>`;
    }

    // Statistiche
    const outTotalAll = sum(outs, txTotal);
    const biggest = outs.slice().sort((a, b) => txTotal(b) - txTotal(a))[0];
    const byDate = {};
    outs.forEach((t) => { byDate[t.date] = (byDate[t.date] || 0) + txTotal(t); });
    const topDay = Object.entries(byDate).sort((a, b) => b[1] - a[1])[0];
    const daysWithSpend = Object.keys(byDate).length;
    html += `<section class="card"><h2>Statistiche</h2><div class="stat-list">
      <div class="stat"><small>Spesa media al giorno</small><strong class="num">${money(outTotalAll / daysElapsed)}</strong><div class="s-sub">su ${daysElapsed} giorni</div></div>
      <div class="stat"><small>Giorni senza spese</small><strong class="num">${Math.max(0, daysElapsed - daysWithSpend)}</strong><div class="s-sub">su ${daysElapsed}</div></div>
      <div class="stat"><small>Spesa più alta</small><strong class="num">${biggest ? money(txTotal(biggest)) : '—'}</strong><div class="s-sub">${biggest ? `${catById(biggest.catId).icon} ${esc(biggest.note || catById(biggest.catId).name)}` : ''}</div></div>
      <div class="stat"><small>Giorno più costoso</small><strong class="num">${topDay ? money(topDay[1]) : '—'}</strong><div class="s-sub">${topDay ? fmtDay(topDay[0]) : ''}</div></div>
      <div class="stat"><small>Spesa media per uscita</small><strong class="num">${outs.length ? money(outTotalAll / outs.length) : '—'}</strong><div class="s-sub">${outs.length} uscite</div></div>
      ${single && end === currentIdx() ? forecastStat(sel[0], outs, daysElapsed) : `<div class="stat"><small>${single ? 'Saldo finale' : 'Media uscite / periodo'}</small><strong class="num">${single ? money(sel[0].balance) : money(out / idxs.length)}</strong><div class="s-sub">${single ? 'a fine periodo' : 'solo parte in euro'}</div></div>`}
    </div></section>`;

    // Buoni pasto
    if (state.settings.vouchers.enabled || sum(sel, (c) => c.vStart + c.vUsed) > 0) {
      const received = sum(sel, (c) => c.vStart);
      const lastC = sel[sel.length - 1];
      const usage = received > 0 ? vUsed / received : NaN;
      let lost = 0;
      if (!state.settings.vouchers.rollover) idxs.forEach((k) => { if (k < currentIdx()) lost += Math.max(0, per[k].vResidual); });
      html += `<section class="card"><h2>Buoni pasto</h2><div class="stat-list">
        <div class="stat"><small>Ricevuti</small><strong class="num">${money(received)}</strong><div class="s-sub">${sum(idxs, (k) => state.periods[k].vCount || 0)} buoni</div></div>
        <div class="stat"><small>Utilizzati</small><strong class="num">${money(vUsed)}</strong><div class="s-sub">${sum(outs, (t) => t.vouchers || 0)} buoni · ${isFinite(usage) ? pct(usage) : '—'}</div></div>
        <div class="stat"><small>Residuo a fine selezione</small><strong class="num" style="color:var(--beige)">${money(lastC.vResidual)}</strong><div class="s-sub">${voucherCountLabel(lastC.vResidual, state.periods[idxs[idxs.length - 1]].vValue)}</div></div>
        <div class="stat"><small>${state.settings.vouchers.rollover ? 'Media usata / periodo' : 'Non usati (persi)'}</small><strong class="num">${state.settings.vouchers.rollover ? money(vUsed / idxs.length) : money(lost)}</strong></div>
      </div></section>`;
    }

    // Spese divise su più mesi
    html += renderSplits();
    return html;
  }

  function forecastStat(c, outs, daysElapsed) {
    const totalDays = daysBetween(c.start, c.end) + 1;
    const left = totalDays - daysElapsed;
    // stima: ritmo medio di spesa (esclusi movimenti divisi in rate) applicato ai giorni rimanenti
    const variable = sum(outs.filter((t) => !t.group), (t) => t.amount);
    const forecast = c.balance - (variable / daysElapsed) * left;
    return `<div class="stat"><small>Previsione fine periodo</small><strong class="num ${forecast < 0 ? 'neg' : 'pos'}">${money(forecast)}</strong><div class="s-sub">al ritmo attuale di spesa</div></div>`;
  }

  function renderSplits() {
    const groups = {};
    state.tx.forEach((t) => {
      if (!t.group) return;
      (groups[t.group.id] = groups[t.group.id] || []).push(t);
    });
    const today = todayISO();
    const active = Object.values(groups).map((items) => {
      items.sort((a, b) => a.group.i - b.group.i);
      const remaining = items.filter((t) => t.deferred || t.date > today);
      return { items, remaining, first: items[0] };
    }).filter((g) => g.remaining.length > 0);
    if (!active.length) return '';
    return `<section class="card"><h2>Servizi divisi su più mesi <small>${active.length} ${active.length === 1 ? 'attivo' : 'attivi'}</small></h2>${active.map((g) => {
      const cat = catById(g.first.catId);
      const done = g.items.length - g.remaining.length;
      const n = g.first.group.n;
      return `<button class="rank-row" data-action="edit-tx" data-id="${g.first.id}"><div class="r-icon" style="${iconBg(cat.color)}">${cat.icon}</div><div class="r-main">
        <div class="r-top"><strong>${esc(g.first.note || cat.name)}</strong><span class="num">${money(g.first.amount)}/mese</span></div>
        <div class="r-bar"><i style="width:${(done / n) * 100}%;background:${cat.color}"></i></div>
        <div class="r-sub"><span>${done} di ${n} rate pagate</span><span>Restano ${money(sum(g.remaining, (t) => t.amount))} · ${g.remaining.length} ${g.remaining.length === 1 ? 'rata' : 'rate'}</span></div></div></button>`;
    }).join('')}</section>`;
  }

  const idxRange = (a, b) => { const r = []; for (let k = a; k <= b; k++) r.push(k); return r; };
  function currencySymbol() {
    const cur = state.settings.currency;
    return { EUR: '€', USD: '$', GBP: '£', CHF: 'CHF' }[cur] || cur;
  }

  function groupByCat(txs, type) {
    const map = {};
    txs.forEach((t) => {
      const g = map[t.catId] || (map[t.catId] = { cat: catById(t.catId), total: 0, vouchers: 0, count: 0 });
      g.total += txTotal(t);
      g.vouchers += type === 'out' ? txVoucherValue(t) : 0;
      g.count++;
    });
    return Object.values(map).sort((a, b) => b.total - a.total);
  }

  function rankRow(g, total, nPeriods, type) {
    const share = total > 0 ? g.total / total : 0;
    const sub = [`${g.count} ${g.count === 1 ? 'movimento' : 'movimenti'}`];
    if (nPeriods > 1) sub.push(`media ${money(g.total / nPeriods)}/periodo`);
    if (g.vouchers) sub.push(`di cui ${money(g.vouchers)} in buoni`);
    return `<button class="rank-row" data-action="cat-detail" data-id="${g.cat.id}" data-type="${type}">
      <div class="r-icon" style="${iconBg(g.cat.color)}">${g.cat.icon}</div>
      <div class="r-main"><div class="r-top"><strong>${esc(g.cat.name)}</strong><span class="num">${money(g.total)}</span></div>
      <div class="r-bar"><i style="width:${share * 100}%;background:${g.cat.color}"></i></div>
      <div class="r-sub"><span>${sub.join(' · ')}</span><span>${pct(share)}</span></div></div></button>`;
  }

  function openCatDetail(catId) {
    const cat = catById(catId);
    const { end, idxs } = analysisRange();
    const per = calc().per;
    const txs = idxs.flatMap((k) => per[k].txs).filter((t) => t.catId === catId);
    const total = sum(txs, txTotal);
    const trendIdxs = idxRange(Math.max(0, end - 11), end);
    let html = sheetHead(`${cat.icon} ${esc(cat.name)}`);
    html += `<div class="kpis"><div class="kpi"><small>Totale nella selezione</small><strong class="num">${money(total)}</strong></div>
      <div class="kpi"><small>Movimenti</small><strong class="num">${txs.length}</strong><div class="k-sub">media ${txs.length ? money(total / txs.length) : '—'}</div></div></div>`;
    if (trendIdxs.length >= 2) {
      const groups = trendIdxs.map((k) => ({ label: periodShortName(k), values: [sum(per[k].txs.filter((t) => t.catId === catId), txTotal)] }));
      html += `<div class="section-title">Andamento per periodo</div><div class="chart" style="margin-bottom:16px">${Charts.bars(groups, [{ name: cat.name, color: cat.color }], { height: 150, fmt: money })}</div>`;
    }
    if (cat.budget > 0) html += `<div class="hint" style="margin-bottom:12px">Budget mensile: ${money(cat.budget)}</div>`;
    html += txs.length ? `<div class="tx-list">${txs.map(txRow).join('')}</div>` : '<div class="empty">Nessun movimento.</div>';
    openSheet(html);
  }

  /* ---------------- IMPOSTAZIONI ---------------- */
  function renderSettings() {
    const s = state.settings;
    const v = s.vouchers;
    let html = `<header class="topbar"><button class="icon-btn" data-action="go-home" aria-label="Indietro">${ICONS.back}</button>
      <div class="title" style="flex:1;text-align:center"><h1>Impostazioni</h1></div><span style="width:42px"></span></header>`;

    html += `<div class="group-title">Generale</div><div class="settings-group" style="padding:14px 16px">
      <div class="field"><label for="s-name">Il tuo nome (facoltativo)</label><input id="s-name" class="input" data-setting="name" maxlength="30" value="${esc(s.name)}" placeholder="Per il saluto in home"></div>
      <div class="field" style="margin-bottom:0"><label for="s-currency">Valuta</label><select id="s-currency" class="input" data-setting="currency">${CURRENCIES.map((c) => `<option value="${c.code}" ${c.code === s.currency ? 'selected' : ''}>${c.label}</option>`).join('')}</select></div></div>`;

    const salaryModes = [['manual', 'Lo inserisco io quando arriva', 'Giorno variabile: scegli la data dal calendario e si apre il nuovo periodo'], ['auto', 'Giorno fisso, in automatico', 'Lo stipendio viene aggiunto da solo ogni mese nel giorno scelto']];
    html += `<div class="group-title">Stipendio</div><div class="settings-group" style="padding:14px 16px">
      <div class="field"><span class="field-label">Come arriva lo stipendio</span>${salaryModes.map(([val, t, d]) => `<button class="choice ${s.salary.mode === val ? 'active' : ''}" data-action="salary-mode" data-v="${val}"><strong>${t}</strong><span>${d}</span></button>`).join('')}</div>`;
    if (s.salary.mode === 'manual') {
      html += `<div class="field"><label for="s-salary">Importo abituale</label><input id="s-salary" class="input num" data-setting="salary" inputmode="decimal" value="${amountToInput(s.salary.amount)}" placeholder="0,00">
        <div class="hint">Viene proposto quando registri lo stipendio, e puoi cambiarlo ogni volta. Si aggiorna da solo con l'ultimo importo registrato.</div></div>
      <div class="hint">Il periodo va dal giorno in cui registri lo stipendio fino al giorno prima del successivo. Tredicesima o premi: registrali come stipendio disattivando "Inizia un nuovo periodo", oppure come entrata Extra.</div></div>`;
    } else {
      html += `<div class="input-row"><div class="field"><label for="s-salary">Stipendio netto predefinito</label><input id="s-salary" class="input num" data-setting="salary" inputmode="decimal" value="${amountToInput(s.salary.amount)}" placeholder="0,00"></div>
      <div class="field"><label for="s-payday">Giorno di accredito</label><select id="s-payday" class="input" data-setting="payday">${idxRange(1, 31).map((d) => `<option value="${d}" ${d === s.salary.payday ? 'selected' : ''}>${d}</option>`).join('')}</select></div></div>
      <div class="hint" style="margin-top:-6px">Il periodo va dal giorno di accredito al giorno prima dell'accredito successivo. Lo stipendio viene aggiunto in automatico a ogni nuovo periodo e puoi modificarlo di volta in volta. Le modifiche valgono dal prossimo periodo.</div>
      <div class="toggle-row" style="padding-bottom:0"><div class="tr-text"><strong>Mensilità aggiuntive</strong><span>Tredicesima, quattordicesima, premi fissi</span></div><button class="btn sm" data-action="add-extra">＋ Aggiungi</button></div>
      ${s.extras.length ? `<div style="margin-top:8px">${s.extras.map((e, k) => `<button class="s-row" style="padding:10px 0" data-action="edit-extra" data-k="${k}"><div class="s-main"><strong>${esc(e.label)}</strong><span>${MONTHS_LONG[e.month - 1]}</span></div><div class="s-value num">${money(e.amount)}</div>${ICONS.chev}</button>`).join('')}</div>` : ''}
    </div>`;
    }

    html += `<div class="group-title">Buoni pasto</div><div class="settings-group" style="padding:4px 16px 14px">
      <div class="toggle-row"><div class="tr-text"><strong>Uso i buoni pasto</strong><span>Mostra il contatore dei buoni in home</span></div><label class="switch"><input type="checkbox" data-setting="vEnabled" ${v.enabled ? 'checked' : ''}><span class="slider"></span></label></div>
      ${v.enabled ? `
      <div class="field"><span class="field-label">Come ricevi i buoni</span>
        ${[['fixed', 'Numero fisso ogni mese', 'Caricati in automatico a ogni periodo'], ['default', 'Numero abituale da confermare', 'Ti chiede conferma a ogni periodo, puoi correggerlo'], ['ask', 'Numero variabile', 'Ti chiede quanti ne hai ricevuti (es. in base ai giorni lavorati)']]
          .map(([val, t, d]) => `<button class="choice ${v.mode === val ? 'active' : ''}" data-action="v-mode" data-v="${val}"><strong>${t}</strong><span>${d}</span></button>`).join('')}</div>
      <div class="input-row"><div class="field"><label for="s-vcount">${v.mode === 'ask' ? 'Numero tipico' : 'Buoni al mese'}</label><input id="s-vcount" class="input num" type="number" inputmode="numeric" min="0" data-setting="vCount" value="${v.count}"></div>
      <div class="field"><label for="s-vvalue">Valore di un buono</label><input id="s-vvalue" class="input num" inputmode="decimal" data-setting="vValue" value="${amountToInput(v.value)}"></div></div>
      <div class="hint" style="margin-top:-6px">Valore mensile: ${v.count} × ${money(v.value)} = <strong>${money(v.count * v.value)}</strong>. Vale dal prossimo periodo; per quello in corso tocca il riquadro buoni in home.</div>
      <div class="toggle-row"><div class="tr-text"><strong>Riporta i buoni avanzati</strong><span>I buoni non usati si sommano a quelli del mese dopo</span></div><label class="switch"><input type="checkbox" data-setting="vRollover" ${v.rollover ? 'checked' : ''}><span class="slider"></span></label></div>` : ''}
    </div>`;

    html += `<div class="group-title">Saldo</div><div class="settings-group" style="padding:4px 16px">
      <div class="toggle-row"><div class="tr-text"><strong>Riporta l'avanzo al periodo dopo</strong><span>Il saldo rimasto (o il rosso) passa al periodo successivo</span></div><label class="switch"><input type="checkbox" data-setting="carryBalance" ${s.carryBalance ? 'checked' : ''}><span class="slider"></span></label></div>
      <div class="toggle-row" style="border-top:1px solid var(--border)"><div class="tr-text"><strong>Avvisi sui budget</strong><span>Avviso in home quando superi l'80% del budget di una categoria</span></div><label class="switch"><input type="checkbox" data-setting="budgetAlerts" ${s.budgetAlerts ? 'checked' : ''}><span class="slider"></span></label></div>
    </div>`;

    ['out', 'in'].forEach((type) => {
      html += `<div class="group-title"><span>Categorie ${type === 'out' ? 'uscite' : 'entrate'}</span><button class="link" data-action="new-cat" data-type="${type}">＋ Aggiungi</button></div><div class="settings-group">
        ${state.categories[type].map((c) => `<button class="s-row" data-action="edit-cat" data-id="${c.id}" data-type="${type}"><div class="t-icon" style="${iconBg(c.color)}">${c.icon}</div>
          <div class="s-main"><strong>${esc(c.name)}</strong>${type === 'out' ? `<span>${c.budget > 0 ? 'Budget ' + money(c.budget) + ' al mese' : 'Nessun budget'}</span>` : ''}</div>${ICONS.chev}</button>`).join('')}</div>`;
    });

    html += `<div class="group-title">Dati e backup</div><div class="settings-group">
      <button class="s-row" data-action="export-json"><div class="s-main"><strong>💾 Esporta backup</strong><span>${state.meta.lastBackup ? 'Ultimo: ' + fmtFull(state.meta.lastBackup) : 'Mai eseguito'}</span></div>${ICONS.chev}</button>
      <button class="s-row" data-action="import-json"><div class="s-main"><strong>📂 Ripristina da backup</strong><span>Sostituisce i dati attuali con quelli del file</span></div>${ICONS.chev}</button>
      <button class="s-row" data-action="export-csv"><div class="s-main"><strong>📊 Esporta movimenti (CSV)</strong><span>Da aprire con Excel o Fogli Google</span></div>${ICONS.chev}</button>
      <button class="s-row" data-action="reset"><div class="s-main"><strong class="neg">🗑️ Cancella tutti i dati</strong><span>Riparte dalla configurazione iniziale</span></div>${ICONS.chev}</button>
    </div>`;
    html += `<p class="faint" style="text-align:center;font-size:12px;margin:20px 0 8px">Bilancio v${APP_VERSION} · I dati sono salvati solo su questo dispositivo.</p>`;
    html += `<input type="file" id="import-file" accept="application/json,.json" class="hidden">`;
    return html;
  }

  function applySetting(el) {
    const s = state.settings;
    const key = el.dataset.setting;
    const val = el.type === 'checkbox' ? el.checked : el.value;
    let rerender = false;
    switch (key) {
      case 'name': s.name = String(val).trim().slice(0, 30); break;
      case 'currency': s.currency = val; Object.keys(fmtCache).forEach((k) => delete fmtCache[k]); rerender = true; break;
      case 'salary': { const n = parseAmount(val); s.salary.amount = isFinite(n) && n >= 0 ? round2(n) : 0; break; }
      case 'payday': s.salary.payday = clamp(parseInt(val, 10) || 1, 1, 31); break;
      case 'vEnabled':
        s.vouchers.enabled = !!val;
        if (val && state.periods.length) {
          const p = state.periods[currentIdx()];
          if (!p.vCount && !p.vPending) { p.vValue = s.vouchers.value; p.vPending = true; }
        }
        rerender = true; break;
      case 'vCount': s.vouchers.count = Math.max(0, parseInt(val, 10) || 0); rerender = true; break;
      case 'vValue': { const n = parseAmount(val); s.vouchers.value = isFinite(n) && n >= 0 ? round2(n) : 0; rerender = true; break; }
      case 'vRollover': s.vouchers.rollover = !!val; break;
      case 'carryBalance': s.carryBalance = !!val; break;
      case 'budgetAlerts': s.budgetAlerts = !!val; break;
      default: return;
    }
    save();
    if (rerender) { const y = window.scrollY; render(); window.scrollTo(0, y); }
    toast('Salvato');
  }

  /* --- Categorie --- */
  let catForm = null;
  function openCatForm(type, id, fromTxForm) {
    const c = id ? state.categories[type].find((x) => x.id === id) : null;
    catForm = { type, id: c ? c.id : null, name: c ? c.name : '', icon: c ? c.icon : (type === 'out' ? '🛍️' : '💰'), color: c ? c.color : COLORS[state.categories[type].length % COLORS.length], budget: c ? c.budget || 0 : 0, locked: c && c.locked, fromTxForm: !!fromTxForm };
    renderCatForm();
  }
  function syncCatForm() {
    if (!sheetEl || !catForm) return;
    const n = sheetEl.querySelector('#c-name'); if (n) catForm.name = n.value;
    const b = sheetEl.querySelector('#c-budget'); if (b) { const v = parseAmount(b.value); catForm.budget = isFinite(v) && v > 0 ? round2(v) : 0; }
    const ic = sheetEl.querySelector('#c-icon'); if (ic && ic.value.trim()) catForm.icon = Array.from(ic.value.trim()).slice(0, 2).join('');
  }
  function renderCatForm() {
    const f = catForm;
    let html = sheetHead(f.id ? 'Modifica categoria' : `Nuova categoria ${f.type === 'out' ? 'uscita' : 'entrata'}`);
    html += `<div class="field"><label for="c-name">Nome</label><input id="c-name" class="input" maxlength="30" value="${esc(f.name)}" placeholder="Es. Palestra"></div>`;
    html += `<div class="field"><span class="field-label">Icona</span><div class="input-row" style="align-items:center"><div class="t-icon" style="width:48px;height:48px;flex:0 0 48px;border-radius:12px;display:flex;align-items:center;justify-content:center;font-size:24px;${iconBg(f.color)}">${f.icon}</div>
      <input id="c-icon" class="input" maxlength="4" placeholder="Oppure scrivi un'emoji" value=""></div>
      <div class="emoji-grid">${EMOJIS.map((e) => `<button class="${e === f.icon ? 'active' : ''}" data-action="c-icon" data-v="${e}">${e}</button>`).join('')}</div></div>`;
    html += `<div class="field"><span class="field-label">Colore</span><div class="swatches">${COLORS.map((col) => `<button class="swatch ${col === f.color ? 'active' : ''}" style="background:${col}" data-action="c-color" data-v="${col}" aria-label="Colore ${col}"></button>`).join('')}</div></div>`;
    if (f.type === 'out') html += `<div class="field"><label for="c-budget">Budget mensile (facoltativo)</label><input id="c-budget" class="input num" inputmode="decimal" placeholder="Nessun limite" value="${amountToInput(f.budget)}"><div class="hint">Conta la parte pagata in euro. Ricevi un avviso all'80% e al 100%.</div></div>`;
    html += `<div class="form-actions">${f.id && !f.locked ? '<button class="btn danger" data-action="c-delete">Elimina</button>' : ''}<button class="btn primary" data-action="c-save">Salva</button></div>`;
    if (f.locked) html += `<div class="hint" style="text-align:center">Questa categoria è necessaria all'app: puoi rinominarla ma non eliminarla.</div>`;
    openSheet(html);
  }
  function saveCatForm() {
    syncCatForm();
    const f = catForm;
    const name = f.name.trim();
    if (!name) { toast('Inserisci un nome'); return; }
    const list = state.categories[f.type];
    let id = f.id;
    if (f.id) {
      Object.assign(list.find((c) => c.id === f.id), { name, icon: f.icon, color: f.color, budget: f.type === 'out' ? f.budget : undefined });
    } else {
      id = (f.type === 'out' ? 'o-' : 'i-') + uid();
      // inserisce prima di "Altro"
      const otherIdx = list.findIndex((c) => c.id === (f.type === 'out' ? 'o-other' : 'i-other'));
      const cat = { id, name, icon: f.icon, color: f.color };
      if (f.type === 'out') cat.budget = f.budget;
      if (otherIdx >= 0) list.splice(otherIdx, 0, cat); else list.push(cat);
    }
    save();
    if (f.fromTxForm && form) { form.catId = id; renderTxForm(); return; }
    closeSheet(); render(); toast('Categoria salvata');
  }
  async function deleteCat() {
    const f = catForm;
    const used = state.tx.filter((t) => t.catId === f.id).length;
    const ok = await confirmDlg('Eliminare la categoria?', used ? `${used} movimenti verranno spostati in "Altro".` : 'Non ci sono movimenti in questa categoria.', 'Elimina', true);
    if (!ok) return;
    const other = f.type === 'out' ? 'o-other' : 'i-other';
    state.tx.forEach((t) => { if (t.catId === f.id) t.catId = other; });
    state.categories[f.type] = state.categories[f.type].filter((c) => c.id !== f.id);
    save(); closeSheet(); render(); toast('Categoria eliminata');
  }

  /* --- Mensilità aggiuntive --- */
  function openExtraForm(k) {
    const e = k != null ? state.settings.extras[k] : { label: 'Tredicesima', month: 12, amount: state.settings.salary.amount };
    let html = sheetHead(k != null ? 'Modifica mensilità' : 'Nuova mensilità aggiuntiva');
    html += `<div class="field"><label for="e-label">Nome</label><input id="e-label" class="input" maxlength="30" value="${esc(e.label)}"></div>
      <div class="input-row"><div class="field"><label for="e-month">Mese di accredito</label><select id="e-month" class="input">${MONTHS_LONG.map((m, i) => `<option value="${i + 1}" ${i + 1 === Number(e.month) ? 'selected' : ''}>${m}</option>`).join('')}</select></div>
      <div class="field"><label for="e-amount">Importo</label><input id="e-amount" class="input num" inputmode="decimal" value="${amountToInput(e.amount)}"></div></div>
      <div class="hint" style="margin-top:-6px;margin-bottom:12px">Viene aggiunta in automatico insieme allo stipendio del periodo che inizia in quel mese. Puoi modificarla come ogni altro movimento.</div>
      <div class="form-actions">${k != null ? `<button class="btn danger" data-action="extra-delete" data-k="${k}">Elimina</button>` : ''}<button class="btn primary" data-action="extra-save" data-k="${k != null ? k : ''}">Salva</button></div>`;
    openSheet(html);
  }
  function saveExtra(k) {
    const label = sheetEl.querySelector('#e-label').value.trim() || 'Mensilità aggiuntiva';
    const month = parseInt(sheetEl.querySelector('#e-month').value, 10);
    const amount = parseAmount(sheetEl.querySelector('#e-amount').value);
    if (!isFinite(amount) || amount <= 0) { toast('Inserisci un importo valido'); return; }
    const e = { label, month, amount: round2(amount) };
    if (k === '' || k == null) state.settings.extras.push(e); else state.settings.extras[+k] = e;
    save(); closeSheet(); render(); toast('Salvato');
  }

  /* --- Backup --- */
  function download(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
  async function exportJSON() {
    const name = `bilancio-backup-${todayISO()}.json`;
    const content = JSON.stringify(state, null, 2);
    state.meta.lastBackup = todayISO();
    save();
    try {
      const file = new File([content], name, { type: 'application/json' });
      if (navigator.canShare && navigator.canShare({ files: [file] }) && /iPhone|iPad|Android/i.test(navigator.userAgent)) {
        await navigator.share({ files: [file], title: 'Backup Bilancio' });
        render(); return;
      }
    } catch (e) { if (e && e.name === 'AbortError') { render(); return; } }
    download(name, content, 'application/json');
    render();
    toast('Backup esportato');
  }
  function exportCSV() {
    const rows = [['Data', 'Tipo', 'Categoria', 'Importo euro', 'Buoni usati', 'Valore buoni', 'Totale', 'Nota', 'Rata']];
    state.tx.slice().sort((a, b) => ((a.date || '9999') < (b.date || '9999') ? -1 : 1)).forEach((t) => {
      const n = (v) => String(round2(v)).replace('.', ',');
      rows.push([t.deferred ? 'rata futura' : t.date, t.type === 'in' ? 'Entrata' : 'Uscita', catById(t.catId).name, n(t.type === 'in' ? t.amount : -t.amount), t.vouchers || 0, n(txVoucherValue(t)), n(t.type === 'in' ? t.amount : -txTotal(t)), t.note || '', t.group ? `${t.group.i + 1}/${t.group.n}` : '']);
    });
    const csv = '﻿' + rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(';')).join('\r\n');
    download(`bilancio-movimenti-${todayISO()}.csv`, csv, 'text/csv;charset=utf-8');
    toast('CSV esportato');
  }
  function importJSON(file) {
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const data = JSON.parse(reader.result);
        if (!data || !data.settings || !Array.isArray(data.tx) || !Array.isArray(data.periods)) throw new Error('formato');
        const ok = await confirmDlg('Ripristinare il backup?', `Il file contiene ${data.tx.length} movimenti. I dati attuali verranno sostituiti.`, 'Ripristina', true);
        if (!ok) return;
        state = migrate(data);
        Object.keys(fmtCache).forEach((k) => delete fmtCache[k]);
        save();
        ui.periodIdx = null; ui.view = 'home';
        render(); toast('Backup ripristinato');
      } catch (e) {
        toast('File non valido');
      }
    };
    reader.readAsText(file);
  }
  async function resetAll() {
    const ok = await confirmDlg('Cancellare tutti i dati?', 'Movimenti, impostazioni e categorie verranno eliminati da questo dispositivo. Ti consigliamo di esportare prima un backup.', 'Cancella tutto', true);
    if (!ok) return;
    const ok2 = await confirmDlg('Sei sicuro?', 'L\'operazione non si può annullare.', 'Sì, cancella', true);
    if (!ok2) return;
    state = defaultState();
    save();
    ui.view = 'home'; ui.periodIdx = null; ui.onb = { step: 0, d: null };
    render();
  }

  /* ---------------- ONBOARDING ---------------- */
  function onbData() {
    if (!ui.onb.d) ui.onb.d = { name: '', salary: '', salMode: 'manual', salDate: todayISO(), payday: 27, currency: 'EUR', vEnabled: true, vMode: 'fixed', vCount: 20, vValue: '8', vRollover: true, start: 'fresh', balance: '', vNow: '' };
    return ui.onb.d;
  }
  function renderOnboarding() {
    const d = onbData();
    const step = ui.onb.step;
    const total = 4;
    const dots = `<div class="o-dots">${idxRange(1, total).map((k) => `<i class="${k <= step ? 'on' : ''}"></i>`).join('')}</div>`;
    let html = '<div class="onb">';
    if (step === 0) {
      html += `<div class="hero">💶</div><h1>Benvenuto in Bilancio</h1><p class="lead">Tieni sotto controllo entrate e uscite del mese, da stipendio a stipendio.</p>
        <ul class="feature-list">
          <li><span>➕</span><span><strong>IN / OUT in un tocco</strong><br><span class="muted">Il saldo si aggiorna subito</span></span></li>
          <li><span>🏷️</span><span><strong>Categorie personalizzabili</strong><br><span class="muted">Cibo, fumo, svago, servizi divisi su più mesi…</span></span></li>
          <li><span>🍽️</span><span><strong>Contatore dei buoni pasto</strong><br><span class="muted">Separato dal saldo in euro</span></span></li>
          <li><span>📊</span><span><strong>Analisi dettagliate</strong><br><span class="muted">Categorie, andamento, confronto tra mesi</span></span></li>
          <li><span>🔒</span><span><strong>Dati solo sul tuo telefono</strong><br><span class="muted">Nessun account, funziona offline</span></span></li>
        </ul>
        <button class="btn primary block" style="height:54px" data-action="onb-next">Iniziamo</button>
        <button class="btn ghost block" style="margin-top:8px" data-action="import-json">Ho già un backup da ripristinare</button>
        <input type="file" id="import-file" accept="application/json,.json" class="hidden">`;
    } else if (step === 1) {
      html += dots + `<div class="o-step">Passo 1 di ${total}</div><h1>Il tuo stipendio</h1><p class="lead">Serve per calcolare il saldo di ogni periodo. Potrai cambiarlo in qualsiasi momento.</p>
        <div class="field"><label for="o-name">Come ti chiami? (facoltativo)</label><input id="o-name" class="input" maxlength="30" value="${esc(d.name)}"></div>
        <div class="field"><span class="field-label">Come arriva lo stipendio?</span>
          <button class="choice ${d.salMode === 'manual' ? 'active' : ''}" data-action="onb-salmode" data-v="manual"><strong>In giorni diversi: lo inserisco io</strong><span>Quando arriva lo registri scegliendo il giorno dal calendario</span></button>
          <button class="choice ${d.salMode === 'auto' ? 'active' : ''}" data-action="onb-salmode" data-v="auto"><strong>Sempre lo stesso giorno</strong><span>Viene aggiunto in automatico ogni mese</span></button></div>
        <div class="field"><label for="o-salary">${d.salMode === 'manual' ? 'Ultimo stipendio ricevuto (netto)' : 'Stipendio netto mensile'}</label><input id="o-salary" class="input amount num" inputmode="decimal" placeholder="0,00" value="${esc(d.salary)}"></div>
        ${d.salMode === 'manual'
          ? `<div class="field"><label for="o-saldate">📅 Giorno in cui è arrivato</label><input id="o-saldate" class="input date-big" type="date" max="${todayISO()}" value="${esc(d.salDate)}"></div>`
          : `<div class="field"><label for="o-payday">Giorno di accredito</label><select id="o-payday" class="input">${idxRange(1, 31).map((x) => `<option value="${x}" ${x === Number(d.payday) ? 'selected' : ''}>${x}</option>`).join('')}</select></div>`}
        <div class="field"><label for="o-currency">Valuta</label><select id="o-currency" class="input">${CURRENCIES.map((c) => `<option value="${c.code}" ${c.code === d.currency ? 'selected' : ''}>${c.label}</option>`).join('')}</select></div>
        <div class="hint" style="margin-top:-6px;margin-bottom:18px">Il periodo va dall'arrivo dello stipendio fino al giorno prima del prossimo.</div>`;
    } else if (step === 2) {
      html += dots + `<div class="o-step">Passo 2 di ${total}</div><h1>Buoni pasto</h1><p class="lead">Hanno un contatore separato dal saldo in euro.</p>
        <div class="toggle-row"><div class="tr-text"><strong>Ricevo buoni pasto</strong></div><label class="switch"><input type="checkbox" id="o-venabled" data-action="onb-vtoggle" ${d.vEnabled ? 'checked' : ''}><span class="slider"></span></label></div>`;
      if (d.vEnabled) {
        html += `<div class="field"><span class="field-label">Come li ricevi</span>
          ${[['fixed', 'Numero fisso ogni mese', 'Caricati in automatico'], ['default', 'Numero abituale da confermare', 'Ti chiede conferma ogni mese'], ['ask', 'Numero variabile', 'Ti chiede ogni mese quanti ne hai ricevuti']]
            .map(([val, t, desc]) => `<button class="choice ${d.vMode === val ? 'active' : ''}" data-action="onb-vmode" data-v="${val}"><strong>${t}</strong><span>${desc}</span></button>`).join('')}</div>
          <div class="input-row"><div class="field"><label for="o-vcount">${d.vMode === 'ask' ? 'Numero tipico' : 'Buoni al mese'}</label><input id="o-vcount" class="input num" type="number" inputmode="numeric" min="0" value="${esc(d.vCount)}"></div>
          <div class="field"><label for="o-vvalue">Valore di un buono</label><input id="o-vvalue" class="input num" inputmode="decimal" value="${esc(d.vValue)}"></div></div>
          <div class="toggle-row"><div class="tr-text"><strong>Riporta i buoni avanzati</strong><span>Si sommano a quelli del mese dopo</span></div><label class="switch"><input type="checkbox" id="o-vrollover" ${d.vRollover ? 'checked' : ''}><span class="slider"></span></label></div>`;
      }
    } else if (step === 3) {
      const start = onbStart(d);
      const end = d.salMode === 'manual' ? null : addDays(paydayDate(parseISO(start).getFullYear(), parseISO(start).getMonth() + 1, Number(d.payday)), -1);
      html += dots + `<div class="o-step">Passo 3 di ${total}</div><h1>Punto di partenza</h1><p class="lead">${end ? `Il periodo in corso va dal <strong>${fmtFull(start)}</strong> al <strong>${fmtFull(end)}</strong>.` : `Il periodo in corso è iniziato il <strong>${fmtFull(start)}</strong>, con l'arrivo dello stipendio, e finirà quando registrerai il prossimo.`}</p>
        <button class="choice ${d.start === 'fresh' ? 'active' : ''}" data-action="onb-start" data-v="fresh"><strong>Parto dallo stipendio intero</strong><span>Inserirò io le spese già fatte in questo periodo</span></button>
        <button class="choice ${d.start === 'mid' ? 'active' : ''}" data-action="onb-start" data-v="mid"><strong>Parto da quello che mi resta adesso</strong><span>Inserisco il saldo attuale e conto solo le spese da oggi</span></button>`;
      if (d.start === 'mid') {
        html += `<div class="field" style="margin-top:12px"><label for="o-balance">Quanto ti resta adesso?</label><input id="o-balance" class="input amount num" inputmode="decimal" placeholder="0,00" value="${esc(d.balance)}"></div>`;
        if (d.vEnabled) html += `<div class="field"><label for="o-vnow">Quanti buoni pasto ti restano?</label><input id="o-vnow" class="input num" type="number" inputmode="numeric" min="0" value="${esc(d.vNow)}" placeholder="${esc(d.vCount)}"></div>`;
      }
    } else if (step === 4) {
      const sal = parseAmount(d.salary);
      html += dots + `<div class="hero">✅</div><h1>Tutto pronto!</h1><p class="lead">Ecco il riepilogo. Puoi cambiare tutto quando vuoi dalle Impostazioni ⚙️, comprese le categorie.</p>
        <div class="settings-group">
          <div class="s-row"><div class="s-main"><strong>Stipendio</strong><span>${d.salMode === 'manual' ? `Inserito da te · ultimo il ${fmtShort(d.salDate)}` : `Accredito il giorno ${d.payday}`}</span></div><div class="s-value num">${isFinite(sal) ? money(sal) : '—'}</div></div>
          <div class="s-row"><div class="s-main"><strong>Buoni pasto</strong><span>${d.vEnabled ? `${d.vCount} × ${money(parseAmount(d.vValue) || 0)}` : 'Non attivi'}</span></div><div class="s-value num">${d.vEnabled ? money((parseInt(d.vCount, 10) || 0) * (parseAmount(d.vValue) || 0)) : ''}</div></div>
          <div class="s-row"><div class="s-main"><strong>Partenza</strong><span>${d.start === 'mid' ? 'Dal saldo attuale' : 'Dallo stipendio intero'}</span></div><div class="s-value num">${d.start === 'mid' ? money(parseAmount(d.balance) || 0) : ''}</div></div>
        </div>
        <p class="muted" style="font-size:14px">💡 Suggerimento: aggiungi l'app alla schermata Home dal menu del browser (su iPhone: Condividi → "Aggiungi alla schermata Home").</p>`;
    }
    if (step > 0) {
      html += `<div class="form-actions" style="margin-top:22px"><button class="btn" data-action="onb-back">Indietro</button><button class="btn primary" data-action="${step === total ? 'onb-finish' : 'onb-next'}">${step === total ? 'Inizia a usare Bilancio' : 'Avanti'}</button></div>`;
    }
    html += '<div id="onb-error" class="error"></div></div>';
    return html;
  }
  function onbStart(d) {
    return d.salMode === 'manual' ? (d.salDate || todayISO()) : periodStartFor(todayISO(), Number(d.payday));
  }
  function syncOnb() {
    const d = onbData();
    const v = (id) => { const el = document.getElementById(id); return el ? (el.type === 'checkbox' ? el.checked : el.value) : undefined; };
    const set = (k, id) => { const x = v(id); if (x !== undefined) d[k] = x; };
    set('name', 'o-name'); set('salary', 'o-salary'); set('payday', 'o-payday'); set('currency', 'o-currency'); set('salDate', 'o-saldate');
    set('vCount', 'o-vcount'); set('vValue', 'o-vvalue'); set('vRollover', 'o-vrollover');
    set('balance', 'o-balance'); set('vNow', 'o-vnow');
    if (d.currency !== state.settings.currency) { state.settings.currency = d.currency; Object.keys(fmtCache).forEach((k) => delete fmtCache[k]); }
  }
  function onbError(msg) { const el = document.getElementById('onb-error'); if (el) el.textContent = msg; }
  function onbValidate() {
    const d = onbData();
    if (ui.onb.step === 1) {
      const s = parseAmount(d.salary);
      if (d.salary && (!isFinite(s) || s < 0)) return 'Lo stipendio non è valido.';
      if (d.salMode === 'manual' && (!d.salDate || d.salDate > todayISO())) return 'Scegli il giorno in cui è arrivato lo stipendio (non nel futuro).';
    }
    if (ui.onb.step === 2 && d.vEnabled) {
      if (!(parseInt(d.vCount, 10) >= 0)) return 'Numero di buoni non valido.';
      const vv = parseAmount(d.vValue);
      if (!isFinite(vv) || vv <= 0) return 'Inserisci il valore di un buono.';
    }
    if (ui.onb.step === 3 && d.start === 'mid') {
      if (!isFinite(parseAmount(d.balance))) return 'Inserisci quanto ti resta adesso.';
    }
    return '';
  }
  function finishOnboarding() {
    const d = onbData();
    const st = defaultState();
    st.settings.name = String(d.name || '').trim();
    st.settings.currency = d.currency;
    const sal = parseAmount(d.salary);
    const manual = d.salMode === 'manual';
    st.settings.salary = { amount: isFinite(sal) && sal > 0 ? round2(sal) : 0, payday: manual ? parseISO(d.salDate).getDate() : Number(d.payday), mode: manual ? 'manual' : 'auto' };
    st.settings.vouchers = { enabled: !!d.vEnabled, mode: d.vMode, count: parseInt(d.vCount, 10) || 0, value: round2(parseAmount(d.vValue) || 0), rollover: !!d.vRollover };
    st.onboarded = true;
    state = st;
    const start = onbStart(d);
    if (d.start === 'mid') {
      const vNow = d.vNow === '' || d.vNow == null ? null : parseInt(d.vNow, 10);
      const p = createPeriod(start, { opening: round2(parseAmount(d.balance)), vouchersNow: vNow != null && vNow >= 0 ? vNow : undefined });
      if (vNow != null && vNow >= 0) p.vPending = false;
    } else {
      createPeriod(start, manual ? { salaryAmount: st.settings.salary.amount } : {});
    }
    save();
    ui.periodIdx = null; ui.view = 'home';
    render();
    toast('Benvenuto in Bilancio!');
  }

  /* =========================================================
   * Eventi
   * ======================================================= */
  const actions = {
    'nav': (el) => { if (el.dataset.view === 'analysis') ui.an.idx = ui.periodIdx; navigate(el.dataset.view); },
    'go-home': () => goHome(),
    'period': (el) => { ui.periodIdx = clamp(ui.periodIdx + Number(el.dataset.dir), 0, currentIdx()); render(); },
    'dismiss-notice': () => { state.periods[currentIdx()].notice = null; save(); render(); },
    'confirm-vouchers': () => { state.periods[ui.periodIdx].vPending = false; save(); render(); toast('Buoni confermati'); },
    'open-vouchers': () => openVoucherSheet(),
    'use-vouchers': () => openTxForm({ type: 'out', useV: true, catId: 'o-food' }),
    'save-vouchers': () => saveVoucherSheet(),
    'snooze-backup': () => { state.meta.backupSnooze = addDays(todayISO(), 14); save(); render(); },
    'new-tx': (el) => openTxForm({ type: el.dataset.type }),
    'edit-tx': (el) => openTxForm({ id: el.dataset.id }),
    'close-sheet': () => closeSheet(),
    'salary': () => openTxForm({ salary: true }),
    'f-quickdate': (el) => { syncForm(); form.date = el.dataset.v; renderTxForm(); },
    'f-type': (el) => { syncForm(); form.type = el.dataset.type; form.catId = defaultCat(el.dataset.type); form.split = false; form.useV = false; form.error = ''; renderTxForm(); },
    'f-cat': (el) => { syncForm(); const was = isSalaryForm(form); form.catId = el.dataset.id; form.catTouched = true; if (was !== isSalaryForm(form)) { if (isSalaryForm(form) && !form.amountStr) form.amountStr = amountToInput(state.settings.salary.amount); return renderTxForm(); } sheetEl.querySelectorAll('[data-action="f-cat"]').forEach((b) => b.classList.toggle('active', b === el)); },
    'f-vstep': (el) => { syncForm(); form.vCount = clamp(form.vCount + Number(el.dataset.d), 1, 99); renderTxForm(); },
    'f-save': () => saveTxForm(),
    'f-delete': () => deleteTxForm(),
    'an-range': (el) => { ui.an.range = el.dataset.v; render(); },
    'an-period': (el) => {
      const cur = ui.an.idx == null ? currentIdx() : ui.an.idx;
      ui.an.idx = clamp(cur + Number(el.dataset.dir), 0, currentIdx());
      render();
    },
    'cat-detail': (el) => openCatDetail(el.dataset.id),
    'new-cat': (el) => { const fromTx = !!(sheetOpen && sheetEl && sheetEl.querySelector('#f-amount')); if (fromTx) syncForm(); openCatForm(el.dataset.type, null, fromTx); },
    'edit-cat': (el) => openCatForm(el.dataset.type, el.dataset.id, false),
    'c-icon': (el) => { syncCatForm(); catForm.icon = el.dataset.v; renderCatForm(); },
    'c-color': (el) => { syncCatForm(); catForm.color = el.dataset.v; renderCatForm(); },
    'c-save': () => saveCatForm(),
    'c-delete': () => deleteCat(),
    'salary-mode': async (el) => {
      const mode = el.dataset.v;
      const sal = state.settings.salary;
      if (mode === sal.mode) return;
      if (mode === 'auto' && state.periods.length) {
        const ok = await confirmDlg('Passare al giorno fisso?', `Lo stipendio verrà aggiunto in automatico ogni mese nel giorno ${parseISO(state.periods[currentIdx()].start).getDate()} (puoi cambiarlo subito sotto).`, 'Conferma');
        if (!ok) return;
        sal.payday = parseISO(state.periods[currentIdx()].start).getDate();
      }
      sal.mode = mode;
      save(); const y = window.scrollY; render(); window.scrollTo(0, y); toast('Salvato');
    },
    'v-mode': (el) => { state.settings.vouchers.mode = el.dataset.v; save(); const y = window.scrollY; render(); window.scrollTo(0, y); },
    'add-extra': () => openExtraForm(null),
    'edit-extra': (el) => openExtraForm(+el.dataset.k),
    'extra-save': (el) => saveExtra(el.dataset.k),
    'extra-delete': async (el) => {
      const ok = await confirmDlg('Eliminare la mensilità?', '', 'Elimina', true);
      if (!ok) return;
      state.settings.extras.splice(+el.dataset.k, 1); save(); closeSheet(); render();
    },
    'export-json': () => exportJSON(),
    'export-csv': () => exportCSV(),
    'import-json': () => { const inp = document.getElementById('import-file'); if (inp) inp.click(); },
    'reset': () => resetAll(),
    'onb-next': () => { syncOnb(); const err = onbValidate(); if (err) return onbError(err); ui.onb.step++; render(); window.scrollTo(0, 0); },
    'onb-back': () => { syncOnb(); ui.onb.step = Math.max(0, ui.onb.step - 1); render(); window.scrollTo(0, 0); },
    'onb-vmode': (el) => { syncOnb(); onbData().vMode = el.dataset.v; render(); },
    'onb-salmode': (el) => { syncOnb(); onbData().salMode = el.dataset.v; render(); },
    'onb-start': (el) => { syncOnb(); onbData().start = el.dataset.v; render(); },
    'onb-finish': () => finishOnboarding(),
  };

  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-action]');
    if (!el) return;
    const fn = actions[el.dataset.action];
    if (!fn) return;
    if (el.tagName === 'INPUT') return; // gestiti da 'change'
    e.preventDefault();
    fn(el, e);
  });

  document.addEventListener('change', (e) => {
    const el = e.target;
    if (el.dataset && el.dataset.setting) return applySetting(el);
    if (el.id === 'import-file' && el.files && el.files[0]) { importJSON(el.files[0]); el.value = ''; return; }
    const a = el.dataset && el.dataset.action;
    if (a === 'f-newperiod') { syncForm(); form.newPeriod = el.checked; form.error = ''; renderTxForm(); }
    else if (a === 'f-usev') { syncForm(); form.useV = el.checked; form.error = ''; renderTxForm(); }
    else if (a === 'f-split') {
      syncForm(); form.split = el.checked; form.error = '';
      if (form.split && !form.catTouched && catExists('o-multi', 'out')) form.catId = 'o-multi';
      renderTxForm();
    }
    else if (a === 'onb-vtoggle') { syncOnb(); onbData().vEnabled = el.checked; render(); }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && sheetOpen && form && e.target && (e.target.id === 'f-amount' || e.target.id === 'f-note')) {
      e.preventDefault(); saveTxForm();
    }
    if (e.key === 'Escape' && sheetOpen) closeSheet();
  });

  // Aggiorna quando l'app torna in primo piano (es. il giorno dopo, nuovo periodo)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && !sheetOpen && state.onboarded) {
      calcCache = null;
      if (ensurePeriods()) ui.periodIdx = currentIdx();
      render();
    }
  });

  render();

  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
  }

  // Per i test
  window.__bilancio = { get state() { return state; }, calc: () => { calcCache = null; return calc(); } };
})();
