/* Al-Mushaf — lecteur du Coran page par page, hors ligne. */
'use strict';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = {
  get(k, d) { try { const v = localStorage.getItem('qa.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('qa.' + k, JSON.stringify(v)); } catch { /* stockage indisponible */ } }
};
const abs = u => new URL(u, location.href).href;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const mo = b => (b / 1048576).toFixed(b > 10485760 ? 0 : 1).replace('.', ',') + ' Mo';

const TAFSIRS = [
  { id: 'mukhtasar', name: 'Al-Mukhtasar', sub: 'en français · Markaz Tafsîr', lang: 'fr', core: true },
  { id: 'saadi', name: 'As-Saʿdî', sub: 'Taysîr al-Karîm ar-Rahmân', lang: 'ar', core: true },
  { id: 'muyassar', name: 'Al-Muyassar', sub: 'At-Tafsîr al-Muyassar', lang: 'ar', core: true },
  { id: 'ibnkathir', name: 'Ibn Kathîr', sub: 'Tafsîr al-Qur\'ân al-ʿAdhîm', lang: 'ar' },
  { id: 'baghawi', name: 'Al-Baghawî', sub: 'Maʿâlim at-Tanzîl', lang: 'ar' },
  { id: 'tabari', name: 'At-Tabarî', sub: 'Jâmiʿ al-Bayân', lang: 'ar' },
  { id: 'adwa', name: 'Adwâ\' al-Bayân', sub: 'Ach-Chinqîtî', lang: 'ar' }
];
const TRADS = [
  { id: 'rashid', name: 'Rachid Maach', src: 'Traduction de Rachid Maach — QuranEnc.com' }
];
const COLORS = ['#c0392b', '#d68910', '#1f8a5c', '#2471a3', '#7d3c98'];
const COLOR_NAMES = { '#c0392b': 'Rouge', '#d68910': 'Orange', '#1f8a5c': 'Vert', '#2471a3': 'Bleu', '#7d3c98': 'Violet' };

const S = Object.assign({ theme: 'auto', double: true, trad: 'rashid', tafsir: 'mukhtasar', fs: 17, wake: true, autoTaf: true }, store.get('settings', {}));
// L'écran reste allumé par défaut, y compris pour ceux qui avaient l'ancien réglage (désactivé d'office)
if (!store.get('wakeOn1', false)) { S.wake = true; store.set('wakeOn1', true); store.set('settings', S); }
const saveS = () => store.set('settings', S);
// Traduction choisie qui n'existe plus : on revient à la première ; les fichiers de traduction retirés sont effacés du cache
if (!TRADS.some(t => t.id === S.trad)) { S.trad = TRADS[0].id; saveS(); }
try { caches.keys().then(ks => ks.forEach(k => caches.open(k).then(c => c.keys().then(rs => rs.forEach(r => { const m = r.url.match(/\/trad\/([a-z]+)\.json/); if (m && !TRADS.some(t => t.id === m[1])) c.delete(r); }))))); } catch { /* */ }

let META, PAGES, VOFF = [0], WORDS, VERSES = null;
const TR = {}, TAFC = new Map();

/* ───────── Utilitaires de données ───────── */
async function getJSON(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}
const vIndex = (s, a) => VOFF[s - 1] + a - 1;
function vFromIndex(i) {
  let s = 1;
  while (s < 114 && VOFF[s] <= i) s++;
  return [s, i - VOFF[s - 1] + 1];
}
const surah = s => META.surahs[s - 1];

function buildWords() {
  WORDS = new Map();
  PAGES.forEach((lines, pi) => lines.forEach(L => {
    if (L.t !== 'l') return;
    for (const [loc, g, ar, fr, c] of L.w) {
      const k = loc.slice(0, loc.lastIndexOf(':'));
      if (!WORDS.has(k)) WORDS.set(k, []);
      WORDS.get(k).push({ g, ar, fr, c, p: pi + 1, i: +loc.slice(loc.lastIndexOf(':') + 1) });
    }
  }));
}
function firstVerseOfPage(p) {
  for (const L of PAGES[p - 1]) if (L.t === 'l') { const [s, a] = L.w[0][0].split(':'); return [+s, +a]; }
  return [1, 1];
}
function juzOf(s, a) {
  const i = vIndex(s, a); let j = 1;
  for (const J of META.juz) if (vIndex(J.s, J.a) <= i) j = J.n;
  return j;
}
function quarterOf(s, a) {
  const i = vIndex(s, a); let q = 1;
  for (const H of META.hizb) if (vIndex(H.s, H.a) <= i) q = H.q;
  return q;
}
function hizbLabel(q) {
  const h = Math.ceil(q / 4), r = (q - 1) % 4;
  return 'Hizb ' + h + (r ? ' ' + ['', '¼', '½', '¾'][r] : '');
}
const TASHKIL = /[ؐ-ًؚ-ٰٟۖ-ۭ࣓-ࣿ]/g;
function plainAr(t) {
  return t.replace(TASHKIL, '').replace(/ٱ/g, 'ا').replace(/ـ/g, '').replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي').replace(/\s+/g, ' ').trim();
}
const plainFr = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[ʿʾ'’`\-]/g, ' ').toLowerCase();
const compactFr = t => plainFr(t).replace(/\s+/g, '');

/* ───────── Polices des pages ───────── */
const FONTS = new Map();
// Polices du Mushaf de Médine 1441 H (QCF4, calligraphie d'Uthman Taha, Complexe du Roi Fahd).
// Elles ne sont pas copiées dans l'appli : elles viennent du CDN public du paquet quran-qcf4
// et restent ensuite enregistrées sur l'appareil (lecture hors ligne).
// Deux CDN publics qui servent le même paquet npm (version figée) : si le premier ne répond pas, le second prend le relais.
// Version APK personnelle (Capacitor) : tout est dans l'application, polices comprises
const APK = !!window.Capacitor?.isNativePlatform?.();
// APK publique : les polices ne sont pas incluses (licence) ; téléchargées une fois depuis le CDN puis gardées dans l'appli
const APK_CDN = APK && window.APK_VERSION?.fonts === 'cdn';
const QCF4_MIRRORS = [...(APK && !APK_CDN ? ['fonts/qcf4/'] : []), store.get('cdn', 'https://cdn.jsdelivr.net/npm/quran-qcf4@1.1.0/fonts-woff2/'),
  'https://unpkg.com/quran-qcf4@1.1.0/fonts-woff2/'];
const QCF4_CDN = QCF4_MIRRORS[0];
const QBSML = 'QCF4_QBSML';
const fontFile = name => name + (name === QBSML ? '.woff2' : '_W.woff2');
const fontUrl = name => QCF4_CDN + fontFile(name);
const fontAlts = u => { const f = u.split('/').pop(); return QCF4_MIRRORS.slice(1).map(m => m + f); };
const fam = p => META.ff[p - 1];
const FONT_CACHE = 'qa-fonts-apk';
// APK publique : police lue dans le stockage de l'appli, sinon téléchargée (CDN puis secours) et enregistrée
async function fontBuffer(name) {
  const key = QCF4_CDN + fontFile(name);
  const c = await caches.open(FONT_CACHE);
  let r = await c.match(key);
  if (!r) {
    for (const m of QCF4_MIRRORS) { try { const x = await fetch(m + fontFile(name)); if (x.ok) { r = x; break; } } catch { /* réseau absent */ } }
    if (!r) throw new Error('police indisponible');
    await c.put(key, r.clone());
  }
  return r.arrayBuffer();
}
function loadFont(name) {
  if (!FONTS.has(name)) {
    const pr = (APK_CDN ? fontBuffer(name).then(buf => new FontFace(name, buf, { display: 'block' }).load())
      : new FontFace(name, QCF4_MIRRORS.map(m => `url(${m + fontFile(name)}) format('woff2')`).join(', '), { display: 'block' }).load()).then(ff => { document.fonts.add(ff); pr.done = true; return ff; })
      .catch(e => { FONTS.delete(name); throw e; });
    FONTS.set(name, pr);
  }
  return FONTS.get(name);
}
const fontsReady = p => FONTS.get(fam(p))?.done && FONTS.get(QBSML)?.done && (PAGES[p - 1] || []).every(L => L.t !== 'b' || FONTS.get(L.f)?.done);
function pageFont(p) {
  if (!META) return Promise.resolve();
  const extra = (PAGES?.[(p || 1) - 1] || []).filter(L => L.t === 'b').map(L => loadFont(L.f));
  return Promise.all([loadFont(fam(p || 1)), loadFont(QBSML), ...extra]);
}

/* ───────── Thème ───────── */
function applyTheme() {
  document.documentElement.dataset.theme = S.theme;
  document.documentElement.style.setProperty('--fs', S.fs + 'px');
  const dark = S.theme === 'dark' || (S.theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  $('meta[name=theme-color]').content = dark ? '#141719' : S.theme === 'sepia' ? '#f4e9d3' : '#fbf8f1';
}
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applyTheme);

/* ───────── Toast ───────── */
let toastT;
function toast(msg, ms = 2200) {
  const t = $('#toast'); t.textContent = msg; t.className = 'show';
  clearTimeout(toastT); if (ms) toastT = setTimeout(() => t.className = '', ms);
}

/* ═════════ Lecteur ═════════ */
const R = { mode: 1, cur: 1, W: 0, H: 0, pw: 0, ph: 0, sizeKey: '' };
const PCACHE = new Map();
const maxUnit = () => R.mode === 2 ? 302 : 604;
const unitOf = p => R.mode === 2 ? Math.ceil(p / 2) : p;
const pagesOf = u => R.mode === 2 ? [2 * u - 1, 2 * u] : [u];
const curPages = () => pagesOf(R.cur);

function measure() {
  const rd = $('#reader'); const W = rd.clientWidth, H = rd.clientHeight;
  const probe = document.createElement('div');
  // mêmes marges que la zone de lecture (.slot) : dans l'APK elles valent 0, la page prend tout l'écran
  probe.style.cssText = 'position:absolute;visibility:hidden;padding-top:var(--rsat, var(--sat));padding-bottom:var(--rsab, var(--sab))';
  document.body.appendChild(probe);
  const ps = getComputedStyle(probe);
  const padV = 8 + (parseFloat(ps.paddingTop) || 0) + (parseFloat(ps.paddingBottom) || 0);
  probe.remove();
  const avH = H - padV;
  R.mode = (S.double && W >= 900 && W / H >= 1.2) ? 2 : 1;
  if (R.mode === 2) { R.pw = Math.min(W / 2, avH * 0.66); R.ph = avH; }
  else if (W <= avH * 0.75) { R.pw = W; R.ph = avH; }
  // Écran tactile à l'horizontale (téléphone tourné) : comme Ayah, la page prend toute la largeur et défile verticalement
  else if (matchMedia('(pointer: coarse)').matches) { R.pw = W; R.ph = Math.max(avH, W / 0.66); }
  else { R.pw = Math.min(W, Math.max(avH * 0.66, 480)); R.ph = Math.max(avH, R.pw / 0.66); }
  R.W = W; R.H = H;
  const key = R.mode + ':' + Math.round(R.pw) + 'x' + Math.round(R.ph);
  if (key !== R.sizeKey) { R.sizeKey = key; PCACHE.clear(); }
}

const toAr = n => String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);
const quarterMark = q => ['', '¼ ', '½ ', '¾ '][(q - 1) % 4];
const JUZ_AR = ['الجزء الأول','الجزء الثاني','الجزء الثالث','الجزء الرابع','الجزء الخامس','الجزء السادس','الجزء السابع','الجزء الثامن','الجزء التاسع','الجزء العاشر',
  'الجزء الحادي عشر','الجزء الثاني عشر','الجزء الثالث عشر','الجزء الرابع عشر','الجزء الخامس عشر','الجزء السادس عشر','الجزء السابع عشر','الجزء الثامن عشر','الجزء التاسع عشر','الجزء العشرون',
  'الجزء الحادي والعشرون','الجزء الثاني والعشرون','الجزء الثالث والعشرون','الجزء الرابع والعشرون','الجزء الخامس والعشرون','الجزء السادس والعشرون','الجزء السابع والعشرون','الجزء الثامن والعشرون','الجزء التاسع والعشرون','الجزء الثلاثون'];
function buildPage(p) {
  const el = document.createElement('div');
  el.className = 'page' + (p <= 2 ? ' opening' : '');
  el.dataset.p = p;
  const [fs, fa] = firstVerseOfPage(p);
  const q = quarterOf(fs, fa);
  let h = `<div class="pmeta"><span class="ar">${JUZ_AR[juzOf(fs, fa) - 1]}</span><span class="ar">${esc(surah(fs).ar)}</span></div><div class="lines" style="font-family:${fam(p)}">`;
  for (const L of PAGES[p - 1]) {
    if (L.t === 'h') h += `<div class="sh"><span style="font-family:${QBSML}">${esc(L.g)}</span></div>`;
    else if (L.t === 'b') h += `<div class="basmala" style="font-family:${L.f}">${esc(L.g)}</div>`;
    else {
      h += '<div class="line">';
      for (const [loc, g, , , c] of L.w) {
        const k = loc.slice(0, loc.lastIndexOf(':'));
        // Séparateur de verset (avant le mot, ordre des glyphes inversé) et signe de quart (après) en couleur
        let inner = esc(g);
        const i = c ? g.indexOf(c) : -1;
        if (c && g !== c && i >= 0) inner = (i === 2 ? `<i class="ve">${esc(g[0])}</i><i class="ve sj">${esc(g[1])}</i>` : i ? `<i class="ve">${esc(g.slice(0, i))}</i>` : '') + esc(c) + (i + c.length < g.length ? `<i class="ve rq">${esc(g.slice(i + c.length))}</i>` : '');
        h += `<span class="w" data-k="${k}" data-i="${loc.slice(loc.lastIndexOf(':') + 1)}">${inner}</span>`;
      }
      h += '</div>';
    }
  }
  h += `</div><div class="pfoot${p % 2 ? ' odd' : ''}"><span class="pill ar">${toAr(p)}</span></div>`;
  el.innerHTML = h;
  el.style.width = R.pw + 'px'; el.style.height = R.ph + 'px';
  return el;
}

// Taille du texte identique sur toutes les pages : largeur de référence 16,6 em : les lignes QCF4 font toutes environ 16 em, elles remplissent la page comme dans le Mushaf imprimé.
// Une ligne plus courte est justifiée par l'espacement des mots ; une ligne plus longue est légèrement resserrée.
const REF_EM = 16.6;
// Mise en page instantanée : la taille du texte est calculée sans attendre la police (largeurs pré-mesurées),
// puis la page apparaît en fondu dès que sa police est prête — plus de saut ni de texte qui se réarrange.
function fitPage(el) {
  const p = +el.dataset.p;
  const lines = el.querySelector('.lines');
  if (!el.dataset.sized) {
    const rows = [...lines.children];
    const lw = META.lw[p - 1] || [];
    const cw = lines.clientWidth, ch = lines.clientHeight;
    const opening = p <= 2;
    let F;
    if (opening) F = Math.min(cw * 0.86 / Math.max(...META.lw[0], ...META.lw[1]), el.clientHeight * 0.8 / (rows.length * 2.1));
    else F = Math.min(cw * 0.985 / REF_EM, ch / (Math.max(rows.length, 15) * 1.62));
    lines.style.fontSize = F + 'px';
    const avail = cw * 0.965 / F;     // largeur disponible en em (petite marge de sécurité)
    rows.forEach((r, i) => {
      const w = lw[i]; if (!w || !r.classList.contains('line')) return;
      if (opening || w < REF_EM * 0.9) r.classList.add('short');   // ligne incomplète (fin de sourate) : centrée, espacement normal, comme Ayah
      else if (w > avail) {
        // resserrement horizontal limité à 12 % ; au-delà, la ligne est aussi un peu réduite
        const k = avail / w, sx = Math.max(k, 0.88), fz = k / sx;
        r.classList.add('tight'); r.style.transform = `scaleX(${sx.toFixed(4)})`;
        if (fz < 0.999) r.style.fontSize = fz.toFixed(4) + 'em';
      }
    });
    el.dataset.sized = '1';
  }
  const show = () => { el.classList.add('ready'); el.dataset.fit = '1'; requestAnimationFrame(repaint); };
  if (fontsReady(p)) { show(); return; }
  pageFont(p).then(show).catch(() => { lines.innerHTML = '<p class="loading">Page non disponible hors ligne pour le moment.</p>'; });
}

function getPageEl(p) {
  let el = PCACHE.get(p);
  if (!el) {
    el = buildPage(p); PCACHE.set(p, el);
    if (PCACHE.size > 14) { const k = PCACHE.keys().next().value; if (!curPages().includes(k)) PCACHE.delete(k); }
  }
  return el;
}

function renderSlots() {
  const track = $('#track');
  track.innerHTML = '';
  const fits = [];
  for (const d of [-1, 0, 1]) {
    const u = R.cur + d;
    if (u < 1 || u > maxUnit()) continue;
    const slot = document.createElement('div');
    slot.className = 'slot'; slot.style.transform = `translateX(${-d * 100}%)`;
    const ps = pagesOf(u);
    let box;
    if (ps.length === 2) { box = document.createElement('div'); box.className = 'spread'; ps.forEach(p => box.appendChild(getPageEl(p))); }
    else box = getPageEl(ps[0]);
    slot.appendChild(box);
    track.appendChild(slot);
    ps.forEach(p => { const el = PCACHE.get(p); if (!el.classList.contains('ready')) fits.push(el); });
  }
  fits.forEach(el => fitPage(el));
  paintMarks();
  if (V.key) highlight(V.key);
  updateBars();
  const ps = curPages();
  [ps[0] - 3, ps[0] - 2, ps[ps.length - 1] + 2, ps[ps.length - 1] + 3].forEach(p => { if (p >= 1 && p <= 604) pageFont(p).catch(() => {}); });
}

function updateBars() {
  const ps = curPages();
  const [s, a] = firstVerseOfPage(ps[0]);
  const su = surah(s);
  $('#tSurah').textContent = `${su.n}. ${su.tr}`;
  $('#tSub').textContent = `${su.fr} · ${hizbLabel(quarterOf(s, a))}`;
  $('#bPage').textContent = ps.length === 2 ? `Pages ${ps[0]}–${ps[1]}` : `Page ${ps[0]}`;
  $('#bJuz').textContent = `Juz' ${juzOf(s, a)}`;
  $('#slider').value = ps[0];
  const here = store.get('vbm', []).find(b => { const w = WORDS.get(b.k); return w && ps.includes(w[0].p); });
  const bb = $('#btnBookmark'); bb.classList.toggle('on', !!here); bb.style.color = here ? here.c : '';
  store.set('last', ps[0]);
  trackKhatma(ps[ps.length - 1]);
}

function goPage(p, opts = {}) {
  p = Math.max(1, Math.min(604, p | 0));
  R.cur = unitOf(p);
  renderSlots();
  if (opts.flash) requestAnimationFrame(() => setTimeout(() => {
    $$(`#track .w[data-k="${opts.flash}"]`).forEach(w => { w.classList.remove('flash'); void w.offsetWidth; w.classList.add('flash'); });
  }, 120));
}
function goVerse(s, a, open) {
  const k = s + ':' + a;
  const w = WORDS.get(k);
  goPage(w ? w[0].p : surah(s).p, { flash: k });
  if (open) openVerse(s, a);
}

let animating = false;
function step(dir) {
  if (animating) return;
  const nu = R.cur + dir;
  if (nu < 1 || nu > maxUnit()) { bounce(dir); return; }
  animating = true;
  const t = $('#track');
  t.classList.add('anim');
  t.style.transform = `translateX(${dir * R.W}px)`;
  setTimeout(() => {
    t.classList.remove('anim'); t.style.transform = '';
    closeMenu(); R.cur = nu; renderSlots(); animating = false;
    document.body.classList.add('chrome-off');
  }, 290);
}
function bounce(dir) {
  const t = $('#track'); t.classList.add('anim'); t.style.transform = `translateX(${dir * 40}px)`;
  setTimeout(() => { t.style.transform = ''; setTimeout(() => t.classList.remove('anim'), 300); }, 160);
}

/* Gestes : glisser vers la droite = page suivante (sens de lecture arabe) */
function setupGestures() {
  const rd = $('#reader'), t = $('#track');
  let st = null, drag = false, lp = null, longDone = false, pressed = false, hl0 = null;
  // Pendant l'appui : le verset prend directement sa bande continue (la même qu'une fois le menu ouvert)
  const unpress = () => { if (pressed) { pressed = false; highlight(hl0); } };
  const cancelLong = () => { clearTimeout(lp); lp = null; unpress(); };
  rd.addEventListener('pointerdown', e => {
    if (e.button > 0 || animating) return;
    st = { x: e.clientX, y: e.clientY, t: Date.now(), id: e.pointerId }; drag = false; longDone = false;
    const w = e.target.closest?.('.w');
    if (w) {
      // Appui long sur un verset : ouvre le panneau (marque-page, traduction, tafsir…)
      const k = w.dataset.k;
      setTimeout(() => { if (st && !drag && lp) { hl0 = V._hl; pressed = true; document.body.classList.add('pressing'); highlight(k); setTimeout(() => document.body.classList.remove('pressing'), 400); } }, 140);
      lp = setTimeout(() => {
        lp = null; pressed = false;
        if (!st || drag) { highlight(hl0); return; }
        longDone = true;
        try { navigator.vibrate?.(12); } catch { /* */ }
        const [s, a] = k.split(':').map(Number);
        openMenu(s, a, +w.dataset.i);
      }, 450);
    }
  });
  rd.addEventListener('contextmenu', e => e.preventDefault());
  // Empêche « Toucher pour rechercher » de Chrome (fenêtre Google en bas) : zone focusable + gestionnaire de clic
  rd.tabIndex = -1;
  rd.setAttribute('role', 'application');
  rd.addEventListener('click', e => e.preventDefault());
  // Le geste « toucher » natif est annulé sur les pages : Chrome n'a plus rien à rechercher
  rd.addEventListener('touchend', e => { if (!drag && e.cancelable) e.preventDefault(); }, { passive: false });
  rd.addEventListener('pointermove', e => {
    if (!st || e.pointerId !== st.id) return;
    // Souris relâchée hors de la page (sur le menu, par ex.) : le geste est terminé
    if (e.pointerType === 'mouse' && !e.buttons) { cancelLong(); st = null; drag = false; longDone = false; t.style.transform = ''; return; }
    if (longDone) return;   // après l'appui long, le menu est ouvert : la page ne suit plus le pointeur
    const dx = e.clientX - st.x, dy = e.clientY - st.y;
    if (lp && (Math.abs(dx) > 10 || Math.abs(dy) > 10)) cancelLong();
    if (!drag && Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.2) { drag = true; try { rd.setPointerCapture(st.id); } catch { /* */ } }
    if (drag) {
      const nu = R.cur + (dx > 0 ? 1 : -1);
      const k = (nu < 1 || nu > maxUnit()) ? 0.25 : 1;
      t.style.transform = `translateX(${dx * k}px)`;
    }
  });
  const end = e => {
    if (!st || e.pointerId !== st.id) return;
    const dx = e.clientX - st.x, dy = e.clientY - st.y, dt = Date.now() - st.t;
    cancelLong();
    if (longDone) { st = null; drag = false; longDone = false; return; }
    if (drag) {
      const fast = Math.abs(dx) / dt > 0.5;
      if (Math.abs(dx) > R.W * 0.18 || (fast && Math.abs(dx) > 30)) step(dx > 0 ? 1 : -1);
      else { t.classList.add('anim'); t.style.transform = ''; setTimeout(() => t.classList.remove('anim'), 300); }
    } else if (e.type === 'pointerup' && Math.abs(dx) < 10 && Math.abs(dy) < 10 && dt < 600) {
      tapOrDouble(e);
    }
    st = null; drag = false;
  };
  window.addEventListener('pointerup', end);   // aussi quand le bouton est relâché au-dessus du menu
  rd.addEventListener('pointercancel', e => {
    cancelLong();
    if (st && drag) { t.classList.add('anim'); t.style.transform = ''; setTimeout(() => t.classList.remove('anim'), 300); }
    st = null; drag = false;
  });
  document.addEventListener('keydown', e => {
    // Échap ferme aussi la fenêtre de dialogue et le panneau (réglages, index, marque-pages, recherche)
    if (e.key === 'Escape' && !$('#dialog').hidden) { $('#dialog').hidden = true; $('#dialogBack').hidden = true; ovClosed(); return; }
    if (e.key === 'Escape' && !$('#panel').hidden) { closePanel(); return; }
    if (e.target.closest('input,textarea') || !$('#panel').hidden || !$('#dialog').hidden) return;
    if (e.key === 'ArrowLeft') step(1);
    else if (e.key === 'ArrowRight') step(-1);
    else if (e.key === 'Escape') { closeMenu(); closeSheet(); }
  });
  let wheelT = 0;
  rd.addEventListener('wheel', e => {
    const now = Date.now(); if (now - wheelT < 450) return;
    if (Math.abs(e.deltaX) > 30 && Math.abs(e.deltaX) > Math.abs(e.deltaY)) { wheelT = now; step(e.deltaX < 0 ? 1 : -1); return; }
    const slot = e.target.closest('.slot');
    if (Math.abs(e.deltaY) > 30 && slot && slot.scrollHeight <= slot.clientHeight + 2) { wheelT = now; step(e.deltaY > 0 ? 1 : -1); }
  }, { passive: true });
}
/* Double appui sur un verset : marque-page rapide avec la dernière couleur (nouveau double appui : retiré) */
let tapT = null, tapK = null, tapAt = 0;
function tapOrDouble(e) {
  const w = e.target.closest?.('.w'), k = w?.dataset.k;
  if (k && k === tapK && Date.now() - tapAt < 320) {
    clearTimeout(tapT); tapT = null; tapK = null;
    if (!$('#vmenu').hidden || !$('#sheet').hidden) return;
    const cur = store.get('vbm', []).find(x => x.k === k);
    try { navigator.vibrate?.(10); } catch { /* */ }
    setVerseMark(k, cur ? null : store.get('lastColor', COLORS[0]));
    return;
  }
  clearTimeout(tapT);
  if (!k) { tapK = null; tap(e); return; }
  tapK = k; tapAt = Date.now();
  tapT = setTimeout(() => { tapT = null; tapK = null; tap(e); }, 300);   // attend un éventuel second appui
}
// Toucher court : affiche ou masque la barre du haut (et ferme le panneau du verset s'il est ouvert)
function tap() {
  if (!$('#vmenu').hidden) closeMenu();
  else if (!$('#sheet').hidden) closeSheet();
  else document.body.classList.toggle('chrome-off');
}
// Colorie le verset entier en bandes continues (espaces entre les mots compris), ligne par ligne
function bands(cls, colorOf) {
  const touched = [];
  $$('#track .page[data-fit] .line').forEach(line => {
    const old = $$('.mk.' + cls, line); if (old.length) touched.push(line);
    old.forEach(x => x.remove());
    const lr = line.getBoundingClientRect(); if (!lr.width) return;
    const k = lr.width / (line.offsetWidth || lr.width);   // ligne resserrée (scaleX)
    let run = null;
    const flush = () => {
      if (!run) return;
      const d = document.createElement('div');
      d.className = 'mk ' + cls;
      // légère marge de chaque côté (0,08 em) pour que la bande déborde un peu des lettres, à gauche comme à droite
      d.style.left = `calc(${(run.l - lr.left) / k}px - .08em)`; d.style.width = `calc(${(run.r - run.l) / k}px + .16em)`;
      if (run.c) d.style.background = run.c;
      line.insertBefore(d, line.firstChild); if (touched[touched.length - 1] !== line) touched.push(line);
      run = null;
    };
    for (const w of line.children) {
      if (!w.classList.contains('w')) continue;
      const c = colorOf(w.dataset.k);
      if (!c) { flush(); continue; }
      const r = w.getBoundingClientRect();
      if (run && run.k === w.dataset.k) { run.l = Math.min(run.l, r.left); run.r = Math.max(run.r, r.right); }
      else { flush(); run = { k: w.dataset.k, c: c === true ? '' : c, l: r.left, r: r.right }; }
    }
    flush();
  });
  refreshLines(touched);
}
// Un seul marque-page par couleur (comme dans Ayah) : poser une couleur sur un verset la retire de l'ancien verset
function setVerseMark(k, c) {
  const old = store.get('vbm', []);
  const moved = c && old.find(x => x.c === c && x.k !== k);
  const all = old.filter(x => x.k !== k && x.c !== c);
  if (c) { all.unshift({ k, c, t: Date.now() }); store.set('lastColor', c); }
  store.set('vbm', all);
  paintMarks(); if (V.key) highlight(V.key); updateBars();
  if (!c) toast('Marque-page retiré');
  else toast(`Marque-page ${COLOR_NAMES[c].toLowerCase()} ${moved ? 'déplacé ici' : 'posé'}`);
}
function paintMarks() {
  const m = new Map(store.get('vbm', []).map(b => [b.k, `color-mix(in srgb, ${b.c} 48%, transparent)`]));
  bands('bmk', k => m.get(k));
}
function highlight(k) {
  V._hl = k;
  // Marque-page : teinte soutenue (48 %) ; à la sélection, on la fonce encore un peu (pas de doré par-dessus, qui salissait la teinte)
  const mk = k && store.get('vbm', []).find(b => b.k === k);
  const sel = mk ? `color-mix(in srgb, ${mk.c} 22%, transparent)` : true;
  bands('selk', x => k && x === k ? sel : null);
}
function repaint() { paintMarks(); highlight(V._hl); }
/* Sur certains Android, l'affichage ne se redessinait pas entièrement après l'ajout des bandes colorées :
   on fait redessiner uniquement les lignes concernées (jamais le reste de la page, ni les cadres des sourates) */
function refreshLines(lines) {
  if (!lines.length) return;
  requestAnimationFrame(() => {
    lines.forEach(l => l.classList.add('rp'));
    requestAnimationFrame(() => lines.forEach(l => l.classList.remove('rp')));
  });
}

/* Bouton « retour » du téléphone : ferme le menu / panneau ouvert au lieu de quitter l'appli */
let OV = false, OV_EXPECT = 0;
const anyOpen = () => !$('#dialog').hidden || !$('#vmenu').hidden || !$('#panel').hidden || !$('#sheet').hidden;
function ovOpen() { if (!OV) { OV = true; try { history.pushState({ ov: 1 }, ''); } catch { /* */ } } }
function ovClosed() {
  setTimeout(() => { if (OV && !anyOpen()) { OV = false; if (history.state && history.state.ov) { OV_EXPECT++; history.back(); } } }, 0);
}
window.addEventListener('popstate', () => {
  if (OV_EXPECT) { OV_EXPECT--; if (OV && !history.state?.ov) { try { history.pushState({ ov: 1 }, ''); } catch { /* */ } } return; }
  if (!OV) return;
  OV = false;
  if (!$('#dialog').hidden) { $('#dialog').hidden = true; $('#dialogBack').hidden = true; }
  if (!$('#vmenu').hidden) closeMenu();
  if (!$('#panel').hidden) closePanel();
  if (!$('#sheet').hidden) closeSheet();
});

/* ═════════ Panneau du verset ═════════ */
const V = { key: null, s: 0, a: 0, wi: 0, tab: 'mots' };

function openVerse(s, a, wi = 0) {
  Object.assign(V, { key: s + ':' + a, s, a, wi });
  const su = surah(s);
  $('#vTitle').textContent = `${su.n}. ${su.tr} · ${a}`;
  $('#vSub').textContent = `${su.fr} · verset ${a}/${su.v}`;
  $('#vStar').classList.toggle('on', store.get('stars', []).some(x => x.k === V.key));
  markChip();
  $('#sheet').hidden = false; ovOpen();
  if (innerWidth >= 900 && !document.body.classList.contains('side-open')) {
    document.body.classList.add('side-open'); const p0 = curPages()[0]; measure(); goPage(p0);
  }
  highlight(V.key);
  // Si le verset est sur une autre page que celle affichée, on y va
  const w = WORDS.get(V.key);
  if (w && !curPages().includes(w[0].p) && !curPages().includes(w[w.length - 1].p)) goPage(w[0].p);
  renderTab();
}
/* Menu du verset (appui long), comme dans Ayah : sur smartphone il monte du bas de l'écran, à portée du pouce */
const BM_ICON = c => `<svg class="bmi" viewBox="0 0 24 24" style="color:${c}"><path d="M6 3h12v18l-6-4.5L6 21z" fill="currentColor"/></svg>`;
function markWhere(b) {
  const [s, a] = b.k.split(':').map(Number);
  const w = WORDS.get(b.k);
  return `${surah(s).tr} ${a} · page ${w ? w[0].p : surah(s).p}`;
}
function openMenu(s, a, wi = 0) {
  Object.assign(V, { key: s + ':' + a, s, a, wi });
  highlight(V.key);
  const su = surah(s), m = $('#vmenu');
  const all = store.get('vbm', []);
  const b = all.find(x => x.k === V.key);
  const star = store.get('stars', []).some(x => x.k === V.key);
  // Ligne principale : la couleur du verset s'il est marqué, sinon la dernière couleur utilisée
  const c0 = b ? b.c : store.get('lastColor', COLORS[2]);
  const other = all.find(x => x.c === c0 && x.k !== V.key);
  const main = b
    ? `<button class="vm-row" data-mc=""> ${BM_ICON(c0)}<span><b>Marque-page ${COLOR_NAMES[c0].toLowerCase()}</b><small>Sur ce verset · toucher pour le retirer</small></span></button>`
    : `<button class="vm-row" data-mc="${c0}"> ${BM_ICON(c0)}<span><b>Marque-page ${COLOR_NAMES[c0].toLowerCase()}</b><small>${other ? esc(markWhere(other)) + ' → ici' : 'Libre'}</small></span></button>`;
  m.innerHTML = `<div class="vm-head"><div><b>${esc(su.tr)} : ${a}</b><small>${esc(su.fr)} · ${s}:${a}</small></div>
      <button class="ib ${star ? 'on' : ''}" data-ma="star" aria-label="Favori"><svg viewBox="0 0 24 24"><path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8-5.2-2.8-5.2 2.8 1-5.8L3.5 9.7l5.9-.8z"/></svg></button>
      <button class="ib" data-ma="share" aria-label="Partager"><svg viewBox="0 0 24 24"><path d="M12 15V3M7 8l5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/></svg></button></div>
    <div class="vm-card">${main}
      <button class="vm-row" data-more><svg class="bmi" viewBox="0 0 24 24"><path d="M6 3h12v18l-6-4.5L6 21z"/></svg><span><b>Autre marque-page…</b></span></button>
      <div class="vm-colors" hidden>${COLORS.filter(c => c !== c0).map(c => { const o = all.find(x => x.c === c); return `<button data-mc="${c}" style="background:${c}" aria-label="Marque-page ${COLOR_NAMES[c]}"${o ? ` title="${esc(markWhere(o))}"` : ''}></button>`; }).join('')}</div></div>
    <div class="vm-card">
      <button class="vm-row" data-mt="mots"><svg viewBox="0 0 24 24"><path d="M4 6h7M4 12h7M4 18h7M14 6h6M14 12h6M14 18h6"/></svg><span><b>Mot à mot</b></span></button>
      <button class="vm-row" data-mt="trad"><svg viewBox="0 0 24 24"><path d="M4 5h9M8.5 3v2M6 5c1 4 4 7 7 8M11 5c-1 4-4 7-7 8M13 21l4-10 4 10M14.5 17h5"/></svg><span><b>Traduction</b></span></button>
      <button class="vm-row" data-mt="tafsir"><svg viewBox="0 0 24 24"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5zM4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5"/></svg><span><b>Tafsir</b></span></button>
      <button class="vm-row" data-ma="copy"><svg viewBox="0 0 24 24"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/></svg><span><b>Copier</b></span></button>
    </div>`;
  m.hidden = false; ovOpen();
  placeMenu();
}
// Smartphone et tablette (écran tactile) : menu en bas de l'écran ; ordinateur (souris) : menu à côté du verset
const phoneMenu = () => innerWidth < 600 || matchMedia('(pointer: coarse)').matches;
function placeMenu() {
  const m = $('#vmenu'); if (m.hidden) return;
  m.classList.toggle('bottom', phoneMenu());
  if (phoneMenu()) { m.style.width = m.style.left = m.style.top = ''; return; }
  const ws = $$(`#track .w[data-k="${V.key}"]`).map(w => w.getBoundingClientRect()).filter(r => r.right > 0 && r.left < innerWidth && r.width);
  const mw = Math.min(innerWidth - 16, 380); m.style.width = mw + 'px';
  const mh = m.offsetHeight;
  let top = innerHeight / 2 - mh / 2, left = (innerWidth - mw) / 2;
  if (ws.length) {
    const t = Math.min(...ws.map(r => r.top)), bt = Math.max(...ws.map(r => r.bottom));
    const cx = (Math.min(...ws.map(r => r.left)) + Math.max(...ws.map(r => r.right))) / 2;
    left = Math.max(8, Math.min(innerWidth - mw - 8, cx - mw / 2));
    if (bt + 8 + mh < innerHeight - 8) top = bt + 8;
    else if (t - 8 - mh > 8) top = t - 8 - mh;
    else top = Math.max(8, innerHeight - mh - 8);
  }
  m.style.top = top + 'px'; m.style.left = left + 'px';
}
function closeMenu(keepSel) {
  $('#vmenu').hidden = true;
  if (!keepSel) { V.key = null; highlight(null); }
  ovClosed();
}
function setupMenu() {
  $('#vmenu').addEventListener('click', async e => {
    const b = e.target.closest('button,[data-mt]'); if (!b) return;
    const { s, a, wi } = V;
    if (b.dataset.more !== undefined) { const c = $('.vm-colors', $('#vmenu')); c.hidden = !c.hidden; placeMenu(); return; }
    if (b.dataset.mc !== undefined) {
      setVerseMark(V.key, b.dataset.mc || null);
      closeMenu();
      return;
    }
    if (b.dataset.mt) { closeMenu(true); V.tab = b.dataset.mt; openVerse(s, a, wi); return; }
    if (b.dataset.ma === 'star') {
      let st = store.get('stars', []);
      if (st.some(x => x.k === V.key)) { st = st.filter(x => x.k !== V.key); toast('Retiré des favoris'); }
      else { st.unshift({ k: V.key, t: Date.now() }); toast('Ajouté aux favoris'); }
      store.set('stars', st); closeMenu(); return;
    }
    if (b.dataset.ma === 'copy') { await copyText(await verseText()); closeMenu(); return; }
    if (b.dataset.ma === 'share') {
      const t = await verseText();
      shareText(t);
      closeMenu();
    }
  });
  window.addEventListener('resize', placeMenu);
}
function markChip() {
  const b = store.get('vbm', []).find(x => x.k === V.key);
  const chip = $('#vMark');
  chip.classList.toggle('on', !!b);
  chip.style.background = b ? b.c : ''; chip.style.borderColor = b ? b.c : '';
  chip.style.color = b ? '#fff' : '';
  $('span', chip).textContent = b ? COLOR_NAMES[b.c] || 'Marqué' : 'Marque-page';
}
function verseMarkDialog() {
  let all = store.get('vbm', []);
  const ex = all.find(b => b.k === V.key);
  let c = ex ? ex.c : (store.get('lastColor', COLORS[0]));
  const su = surah(V.s);
  dialog(`<h3>${ex ? 'Modifier le marque-page' : 'Marquer le verset'}</h3>
    <p class="src" style="margin:0">${esc(su.tr)} ${V.s}:${V.a}</p>
    <div class="colors">${COLORS.map(x => `<button data-c="${x}" style="background:${x}" class="${x === c ? 'on' : ''}" aria-label="${COLOR_NAMES[x]}"></button>`).join('')}</div>
    <div class="acts">${ex ? '<button class="btn ghost" data-a="del">Retirer</button>' : ''}<button class="btn ghost" data-a="close">Annuler</button><button class="btn" data-a="ok">Enregistrer</button></div>`,
    a => {
      if (a === 'ok') setVerseMark(V.key, c);
      if (a === 'del') setVerseMark(V.key, null);
      markChip();
      return true;
    },
    d => { $('.colors', d).onclick = e => { const b = e.target.closest('button'); if (!b) return; c = b.dataset.c; $$('.colors button', d).forEach(x => x.classList.toggle('on', x === b)); }; });
}
function closeSheet() {
  $('#sheet').hidden = true; $('#sheetBack').hidden = true;
  if (document.body.classList.contains('side-open')) {
    document.body.classList.remove('side-open'); const p0 = curPages()[0]; measure(); goPage(p0);
  }
  V.key = null; highlight(null);
  ovClosed();
}
function moveVerse(d) {
  let i = vIndex(V.s, V.a) + d;
  if (i < 0 || i > 6235) return;
  const [s, a] = vFromIndex(i);
  openVerse(s, a);
}

async function renderTab() {
  $$('#sheet .tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === V.tab));
  const body = $('#sbody'); const key = V.key, tab = V.tab;
  body.scrollTop = 0;
  if (tab === 'mots') await renderWords(body);
  else if (tab === 'trad') await renderTrad(body);
  else await renderTafsir(body);
  if (key !== V.key || tab !== V.tab) return;
}

async function renderWords(body) {
  const key = V.key;
  const ws = WORDS.get(key) || [];
  const pages = [...new Set(ws.map(w => w.p))];
  await Promise.all(pages.map(p => pageFont(p).catch(() => {})));
  if (key !== V.key) return;
  const full = ws.map(w => `<span style="font-family:${fam(w.p)}">${esc(w.g)}</span>`).join('');
  let h = `<div class="verse-ar">${full}</div><div class="wbw">`;
  for (const w of ws) {
    const g = w.c ? `<div class="g" style="font-family:${fam(w.p)}">${esc(w.c)}</div>` : `<div class="g ar">${esc(w.ar)}</div>`;
    h += `<div class="wc">${g}<div class="f">${esc(w.fr)}</div></div>`;
  }
  h += `</div>`;
  body.innerHTML = h;
}

async function loadTrad(id) {
  if (!TR[id]) TR[id] = getJSON(`data/trad/${id}.json`).catch(e => { delete TR[id]; throw e; });
  return TR[id];
}
async function renderTrad(body) {
  const key = V.key;
  let h = TRADS.length > 1 ? '<div class="seg">' + TRADS.map(t => `<button class="chip${t.id === S.trad ? ' on' : ''}" data-trad="${t.id}">${esc(t.name)}</button>`).join('') + '</div>' : '';
  try {
    const tr = await loadTrad(S.trad);
    if (key !== V.key) return;
    const t = TRADS.find(x => x.id === S.trad);
    h += `<div class="trtext">${esc(tr[vIndex(V.s, V.a)])}</div><p class="src">${esc(t.src)}</p>`;
  } catch { h += '<div class="note">Traduction indisponible hors ligne : lancez le téléchargement dans Réglages.</div>'; }
  body.innerHTML = h;
}

async function getTafsir(id, s) {
  const k = id + '/' + s;
  if (!TAFC.has(k)) {
    TAFC.set(k, getJSON(`data/tafsir/${id}/${s}.json`).catch(e => { TAFC.delete(k); throw e; }));
    if (TAFC.size > 40) TAFC.delete(TAFC.keys().next().value);
  }
  return TAFC.get(k);
}
function fmtTafsir(t) {
  let h = esc(t)
    .replace(/\[\[(.+?)\]\]/g, '<span class="fn">[$1]</span>')
    .replace(/\{([^{}\n]{1,600})\}/g, '<span class="q">{$1}</span>')
    .replace(/﴿([^﴾\n]{1,600})﴾/g, '<span class="q">﴿$1﴾</span>');
  return h.split(/\n+/).filter(x => x.trim()).map(x => `<p>${x}</p>`).join('');
}
async function renderTafsir(body) {
  const key = V.key, id = S.tafsir;
  const T = TAFSIRS.find(x => x.id === id) || TAFSIRS[0];
  const dl = store.get('dl', {});
  let h = '<div class="seg">' + TAFSIRS.map(t => `<button class="chip${t.id === T.id ? ' on' : ''}" data-taf="${t.id}">${esc(t.name)}</button>`).join('') + '</div>';
  body.innerHTML = h + '<p class="loading">Chargement…</p>';
  try {
    const d = await getTafsir(T.id, V.s);
    if (key !== V.key || id !== S.tafsir) return;
    let txt = d[V.a], note = '';
    if (!txt && T.id !== 'adwa') {
      // Verset expliqué avec le(s) précédent(s) : on remonte au commentaire commun
      let a0 = V.a - 1;
      while (a0 > 0 && V.a - a0 <= 12 && !d[a0]) a0--;
      if (a0 > 0 && d[a0]) {
        const base = d[a0].startsWith('=') ? +d[a0].slice(1) : a0;
        note = `<div class="note">${esc(T.name)} explique ce verset avec ${base === V.a - 1 ? 'le verset ' + base : 'les versets ' + base + ' à ' + (V.a - 1)}.</div>`;
        txt = d[base];
      }
    }
    if (txt && txt.startsWith('=')) {
      const a0 = +txt.slice(1); let a1 = V.a;
      while (d[a1 + 1] === '=' + a0) a1++;
      note = `<div class="note">${esc(T.name)} commente ensemble les versets ${a0} à ${a1}.</div>`;
      txt = d[a0];
    } else if (txt && d[V.a + 1] === '=' + V.a) {
      let a1 = V.a; while (d[a1 + 1] === '=' + V.a) a1++;
      note = `<div class="note">${esc(T.name)} commente ensemble les versets ${V.a} à ${a1}.</div>`;
    }
    if (!txt) h += `<div class="note">Pas de commentaire pour ce verset dans ${esc(T.name)}.</div>`;
    else h += note + `<div class="${T.lang === 'ar' ? 'taf ar' : 'trtext tfr'}">${fmtTafsir(txt)}</div>`;
    if (!APK && !T.core && !dl[T.id]) h += `<div class="note">Ce tafsir n'est pas encore enregistré sur l'appareil. <button class="btn ghost" data-dltaf="${T.id}" style="margin-top:8px">Le télécharger pour le hors-ligne</button></div>`;
    h += `<p class="src">${esc(T.name)} — ${esc(T.sub)}</p>`;
  } catch {
    if (key !== V.key) return;
    h += `<div class="note">${esc(T.name)} n'est pas disponible sans connexion. Téléchargez-le une fois (Réglages → Hors ligne) pour le lire partout.</div>`;
    if (!T.core) h += `<button class="btn" data-dltaf="${T.id}">Télécharger ${esc(T.name)}</button>`;
  }
  body.innerHTML = h;
}

async function verseText() {
  if (!VERSES) VERSES = await getJSON('data/versets.json');
  const su = surah(V.s), i = vIndex(V.s, V.a);
  let t = `${VERSES[i][0]} ﴿${V.a}﴾`;
  try { const tr = await loadTrad(S.trad); t += '\n\n' + tr[i]; } catch { /* */ }
  return t + `\n\n(Sourate ${su.tr} ${V.s}:${V.a})`;
}
// Partager : feuille de partage d'Android dans l'APK, du navigateur sinon, copie en dernier recours
async function shareText(t) {
  if (APK && window.Capacitor?.nativePromise) { try { await window.Capacitor.nativePromise('SystemUi', 'share', { text: t }); return; } catch { /* */ } }
  if (navigator.share) { try { await navigator.share({ text: t }); } catch { /* annulé */ } return; }
  copyText(t);
}
async function copyText(t) {
  try { await navigator.clipboard.writeText(t); toast('Copié'); }
  catch {
    const ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); toast('Copié'); } catch { toast('Copie impossible'); }
    ta.remove();
  }
}

function setupSheet() {
  $('#vClose').onclick = closeSheet;
  $('#sheetBack').onclick = closeSheet;
  $('#vPrev').onclick = () => moveVerse(-1);
  $('#vNext').onclick = () => moveVerse(1);
  $$('#sheet .tabs button').forEach(b => b.onclick = () => { V.tab = b.dataset.tab; renderTab(); });
  $('#vStar').onclick = () => {
    let st = store.get('stars', []);
    if (st.some(x => x.k === V.key)) { st = st.filter(x => x.k !== V.key); toast('Retiré des favoris'); }
    else { st.unshift({ k: V.key, t: Date.now() }); toast('Ajouté aux favoris'); }
    store.set('stars', st); $('#vStar').classList.toggle('on');
  };
  $('#vMark').onclick = verseMarkDialog;
  $('#vCopy').onclick = async () => copyText(await verseText());
  $('#vShare').onclick = async () => {
    const t = await verseText();
    shareText(t);
  };
  $('#sbody').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.trad) { S.trad = b.dataset.trad; saveS(); renderTab(); }
    if (b.dataset.taf) { S.tafsir = b.dataset.taf; saveS(); renderTab(); }
    if (b.dataset.dltaf) downloadTafsir(b.dataset.dltaf).then(() => renderTab());
  });
  // Glisser vers le bas pour fermer (mobile)
  let y0 = null;
  $('.grab').addEventListener('pointerdown', e => { y0 = e.clientY; });
  window.addEventListener('pointerup', e => { if (y0 != null && e.clientY - y0 > 60) closeSheet(); y0 = null; });
}

/* ═════════ Panneaux ═════════ */
function openPanel(title, tabs, active, render) {
  $('#pTitle').textContent = title;
  const pt = $('#pTabs');
  pt.innerHTML = tabs.map(([id, l]) => `<button data-t="${id}" class="${id === active ? 'on' : ''}">${esc(l)}</button>`).join('');
  pt.hidden = tabs.length < 2;
  const show = id => { $$('#pTabs button').forEach(b => b.classList.toggle('on', b.dataset.t === id)); $('#pBody').scrollTop = 0; render(id, $('#pBody')); };
  pt.onclick = e => { const b = e.target.closest('button'); if (b) show(b.dataset.t); };
  $('#panel').hidden = false; $('#panelBack').hidden = false; ovOpen();
  show(active);
}
function closePanel() { $('#panel').hidden = true; $('#panelBack').hidden = true; $('#pBody').innerHTML = ''; ovClosed(); }

/* Sommaire */
function openIndex(tab = 'sourates') {
  openPanel('Sommaire', [['sourates', 'Sourates'], ['juz', 'Juz\''], ['marques', 'Marque-pages'], ['favoris', 'Favoris'], ['khatma', 'Khatma']], tab, renderIndex);
}
function surahRow(su) {
  return `<button class="row" data-go="${su.p}"><span class="num"><span>${su.n}</span></span>
    <span class="rmain"><b>${esc(su.tr)}</b><small>${esc(su.fr)} · ${su.v} versets · ${su.m ? 'mecquoise' : 'médinoise'}</small></span>
    <span class="rside"><span class="ar">${esc(su.ar)}</span><small>page ${su.p}</small></span></button>`;
}
function renderIndex(tab, body) {
  if (tab === 'sourates') {
    body.innerHTML = `<div class="search"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg><input id="sFilter" placeholder="Nom ou numéro de sourate" autocomplete="off"></div><div class="list" id="sList"></div>`;
    const draw = q => {
      const n = compactFr(q.trim());
      const res = META.surahs.filter(su => !n || String(su.n) === n || compactFr(su.tr + ' ' + su.fr).includes(n) || plainAr(su.ar).includes(plainAr(q.trim())));
      $('#sList').innerHTML = res.map(surahRow).join('') || '<p class="empty">Aucune sourate trouvée.</p>';
    };
    draw('');
    $('#sFilter').oninput = e => draw(e.target.value);
  } else if (tab === 'juz') {
    let h = '<div class="list">';
    for (const J of META.juz) {
      const su = surah(J.s);
      h += `<button class="row" data-go="${J.p}"><span class="num"><span>${J.n}</span></span><span class="rmain"><b>Juz' ${J.n}</b><small>${esc(su.tr)} ${J.s}:${J.a}</small></span><span class="rside"><small>page ${J.p}</small></span></button>`;
      for (const H of META.hizb.filter(x => juzOf(x.s, x.a) === J.n && (x.q - 1) % 4 === 0)) {
        h += `<button class="row" data-go="${H.p}" style="padding-left:52px"><span class="rmain"><b style="font-weight:500">${hizbLabel(H.q)}</b><small>${esc(surah(H.s).tr)} ${H.s}:${H.a}</small></span><span class="rside"><small>page ${H.p}</small></span></button>`;
      }
    }
    body.innerHTML = h + '</div>';
  } else if (tab === 'marques') {
    renderMarks(body);
  } else if (tab === 'favoris') {
    const st = store.get('stars', []);
    if (!st.length) { body.innerHTML = '<p class="empty">Aucun verset favori.<br>Touchez un verset, puis « Favori ».</p>'; return; }
    body.innerHTML = '<div class="list" id="favList"></div>';
    loadTrad(S.trad).then(tr => {
      $('#favList').innerHTML = st.map(x => {
        const [s, a] = x.k.split(':').map(Number);
        return `<div class="row"><button class="rmain" data-verse="${x.k}" style="text-align:left"><b>${esc(surah(s).tr)} ${x.k}</b><div class="snip">${esc((tr[vIndex(s, a)] || '').slice(0, 180))}</div></button><button class="ib" data-delstar="${x.k}" aria-label="Retirer"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>`;
      }).join('');
    }).catch(() => {
      $('#favList').innerHTML = st.map(x => `<button class="row" data-verse="${x.k}"><span class="rmain"><b>${esc(surah(+x.k.split(':')[0]).tr)} ${x.k}</b></span></button>`).join('');
    });
  } else if (tab === 'khatma') renderKhatma(body);
}

function renderMarks(body) {
  const vb = store.get('vbm', []);
  const p0 = curPages()[0];
  let h = '<p class="src" style="margin:0 4px 6px">Un marque-page par couleur. Pour en poser un, restez appuyé sur un verset et choisissez sa couleur, ou touchez « Ici » pour le placer au début de la page ouverte.</p><div class="list">';
  for (const c of COLORS) {
    const b = vb.find(x => x.c === c);
    if (b) {
      const [s, a] = b.k.split(':').map(Number);
      const w = WORDS.get(b.k);
      h += `<div class="row"><span class="dot" style="background:${c}"></span>
        <button class="rmain" data-verse="${b.k}" style="text-align:left"><b>${esc(surah(s).tr)} ${b.k}</b><small>${COLOR_NAMES[c]} · page ${w ? w[0].p : surah(s).p}</small><div class="snip vbm-ar" data-snip="${b.k}"></div></button>
        <button class="chip" data-here="${c}">Ici</button><button class="ib" data-delvbm="${b.k}" aria-label="Retirer"><svg viewBox="0 0 24 24"><path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/></svg></button></div>`;
    } else {
      h += `<div class="row"><span class="dot" style="background:${c};opacity:.35"></span>
        <span class="rmain"><b style="color:var(--muted);font-weight:500">${COLOR_NAMES[c]}</b><small>Libre</small></span>
        <button class="chip" data-here="${c}">Ici (page ${p0})</button></div>`;
    }
  }
  body.innerHTML = h + '</div>';
  // Texte arabe du verset, avec la police du Mushaf
  pageFont().catch(() => {});
  $$('[data-snip]', body).forEach(el => {
    const ws = WORDS.get(el.dataset.snip) || [];
    [...new Set(ws.map(w => w.p))].forEach(p => pageFont(p).catch(() => {}));
    el.innerHTML = ws.map(w => `<span style="font-family:${fam(w.p)}">${esc(w.g)}</span>`).join('');
  });
  $$('[data-here]', body).forEach(bt => bt.onclick = () => {
    const [s, a] = firstVerseOfPage(curPages()[0]);
    setVerseMark(s + ':' + a, bt.dataset.here); renderMarks(body);
  });
}
function openMarks() { openPanel('Marque-pages', [], 'm', (_, body) => renderMarks(body)); }

/* Khatma */
function trackKhatma(p) {
  const k = store.get('khatma', null);
  if (!k || k.done) return;
  if (p > k.reached && p <= k.reached + 4) {
    k.reached = p;
    if (p >= 604) { k.done = Date.now(); toast('Khatma terminée. Qu\'Allah l\'accepte de vous.', 5000); }
    store.set('khatma', k);
  }
}
function renderKhatma(body) {
  const k = store.get('khatma', null);
  if (!k) {
    body.innerHTML = `<p class="about">Fixez une durée pour terminer la lecture du Coran. L'appli calcule chaque jour la page à atteindre et suit votre progression quand vous lisez les pages dans l'ordre.</p>
      <div class="sect">Terminer en</div><div class="seg2" id="kDays">${[7, 10, 15, 20, 30, 40, 60].map(d => `<button data-d="${d}" class="${d === 30 ? 'on' : ''}">${d} j</button>`).join('')}</div>
      <div class="sect">Commencer</div><div class="seg2" id="kFrom"><button data-f="1" class="on">Page 1</button><button data-f="${curPages()[0]}">Page actuelle (${curPages()[0]})</button></div>
      <p style="margin-top:20px"><button class="btn" id="kStart">Commencer la khatma</button></p>`;
    let days = 30, from = 1;
    $('#kDays').onclick = e => { const b = e.target.closest('button'); if (!b) return; days = +b.dataset.d; $$('#kDays button').forEach(x => x.classList.toggle('on', x === b)); };
    $('#kFrom').onclick = e => { const b = e.target.closest('button'); if (!b) return; from = +b.dataset.f; $$('#kFrom button').forEach(x => x.classList.toggle('on', x === b)); };
    $('#kStart').onclick = () => { store.set('khatma', { start: Date.now(), days, reached: from - 1 }); renderKhatma(body); };
    return;
  }
  const dayMs = 864e5;
  const elapsed = Math.floor((Date.now() - k.start) / dayMs);
  const left = Math.max(1, k.days - elapsed);
  const rest = 604 - k.reached;
  const goal = Math.min(604, k.reached + Math.ceil(rest / left));
  const pct = Math.round(k.reached / 604 * 100);
  body.innerHTML = k.done
    ? `<p class="about"><b>Khatma terminée</b> le ${new Date(k.done).toLocaleDateString('fr-FR')}. Qu'Allah l'accepte de vous.</p><p><button class="btn" id="kReset">Nouvelle khatma</button></p>`
    : `<div class="set"><div><b>${pct} % — page ${k.reached} sur 604</b><small>Jour ${elapsed + 1} sur ${k.days} · ${left} jour${left > 1 ? 's' : ''} restant${left > 1 ? 's' : ''}</small><div class="bar-p"><i style="width:${pct}%"></i></div></div></div>
       <div class="note" style="margin-top:14px">Objectif du jour : lire jusqu'à la <b>page ${goal}</b> (${goal - k.reached} page${goal - k.reached > 1 ? 's' : ''}).</div>
       <p style="display:flex;gap:10px;flex-wrap:wrap"><button class="btn" data-go="${Math.min(604, k.reached + 1)}">Continuer à la page ${Math.min(604, k.reached + 1)}</button>
       <button class="btn ghost" id="kHere">J'en suis à la page ${curPages().slice(-1)[0]}</button></p>
       <p><button class="btn ghost" id="kReset">Arrêter la khatma</button></p>`;
  const r = $('#kReset', body); if (r) r.onclick = () => { if (k.done || confirm('Arrêter la khatma en cours ?')) { store.set('khatma', null); renderKhatma(body); } };
  const hb = $('#kHere', body); if (hb) hb.onclick = () => { k.reached = curPages().slice(-1)[0]; store.set('khatma', k); renderKhatma(body); };
}

/* Recherche */
function openSearch() {
  openPanel('Rechercher', [], 'r', (_, body) => {
    body.innerHTML = `<div class="search"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg><input id="q" placeholder="2:255, page, sourate, mot arabe ou français" autocomplete="off" enterkeyhint="search"></div><div id="res" class="list"><p class="empty">Exemples : <b>2:255</b> · <b>page 300</b> · <b>Maryam</b> · <b>الرحمن</b> · <b>miséricorde</b></p></div>`;
    let t; const q = $('#q');
    q.oninput = () => { clearTimeout(t); t = setTimeout(() => runSearch(q.value), 250); };
    setTimeout(() => q.focus(), 50);
  });
}
async function runSearch(raw) {
  const res = $('#res'); if (!res) return;
  const q = raw.trim();
  if (!q) { res.innerHTML = ''; return; }
  let h = '';
  const mv = q.match(/^(\d{1,3})\s*[:.,\s]\s*(\d{1,3})$/);
  if (mv) {
    const s = +mv[1], a = +mv[2];
    if (s >= 1 && s <= 114 && a >= 1 && a <= surah(s).v) h += `<button class="row" data-verse="${s}:${a}"><span class="rmain"><b>${esc(surah(s).tr)}, verset ${a}</b><small>Aller au verset ${s}:${a}</small></span></button>`;
  }
  const mp = q.match(/^(?:p(?:age)?\.?\s*)?(\d{1,3})$/i);
  if (mp && +mp[1] >= 1 && +mp[1] <= 604) h += `<button class="row" data-go="${+mp[1]}"><span class="rmain"><b>Page ${+mp[1]}</b><small>Ouvrir la page</small></span></button>`;
  const n = plainFr(q);
  const isAr = /[؀-ۿ]/.test(q);
  const cn = compactFr(q);
  const sus = META.surahs.filter(su => (!isAr && cn.length >= 2 && compactFr(su.tr + ' ' + su.fr).includes(cn)) || (isAr && plainAr(su.ar).includes(plainAr(q))) || (/^\d+$/.test(q) && su.n === +q));
  h += sus.slice(0, 6).map(surahRow).join('');
  res.innerHTML = h + '<p class="empty">Recherche dans le texte…</p>';
  let hits = [], label = '';
  try {
    if (isAr) {
      if (!VERSES) VERSES = await getJSON('data/versets.json');
      const pq = plainAr(q);
      if (pq.length >= 2) VERSES.forEach((v, i) => { if (hits.length < 300 && v[1].includes(pq)) hits.push([i, v[0]]); });
      label = 'dans le texte arabe';
    } else if (n.length >= 3 && !mv && !mp) {
      const tr = await loadTrad(S.trad);
      tr.forEach((t, i) => { if (hits.length < 300 && plainFr(t).includes(n)) hits.push([i, t]); });
      label = 'dans la traduction';
    }
  } catch { /* données pas encore disponibles */ }
  if ($('#q')?.value.trim() !== q) return;
  if (hits.length) {
    h += `<div class="sect">${hits.length >= 300 ? '300+' : hits.length} résultat${hits.length > 1 ? 's' : ''} ${label}</div>`;
    h += hits.map(([i, t]) => {
      const [s, a] = vFromIndex(i);
      let snip = esc(t.length > 220 ? t.slice(0, 220) + '…' : t);
      if (!isAr) {
        const pos = plainFr(t).indexOf(n);
        if (pos >= 0 && pos + n.length <= 220) snip = esc(t.slice(0, pos)) + '<mark>' + esc(t.slice(pos, pos + n.length)) + '</mark>' + esc(t.slice(pos + n.length, 220)) + (t.length > 220 ? '…' : '');
      }
      return `<button class="row" data-verse="${s}:${a}"><span class="rmain"><b>${esc(surah(s).tr)} ${s}:${a}</b><div class="snip${isAr ? ' ar' : ''}">${snip}</div></span></button>`;
    }).join('');
  } else if (!h) h = '<p class="empty">Aucun résultat.</p>';
  res.innerHTML = h;
}

/* Dialogue générique */
function dialog(html, onAction, onOpen) {
  const d = $('#dialog'); d.innerHTML = html; d.hidden = false; $('#dialogBack').hidden = false; ovOpen();
  const close = () => { d.hidden = true; $('#dialogBack').hidden = true; ovClosed(); };
  d.onclick = e => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    if (b.dataset.a === 'close') return close();
    if (onAction(b.dataset.a, d) !== false) close();
  };
  $('#dialogBack').onclick = close;
  onOpen?.(d);
}

/* ═════════ Hors ligne ═════════ */
const DATA_CACHE = 'qa-data-v4';
const tafCache = id => 'qa-taf-' + id;
let SIZES = null;
const DL = { running: false, done: 0, total: 0, bytes: 0 };

function coreList() {
  const L = ['data/meta.json', 'data/mushaf.json', 'data/versets.json', 'data/trad/rashid.json',
    'data/tafsir/tailles.json', 'fonts/ui/naskh.woff2', 'fonts/ui/naskh-bold.woff2'];
  for (const n of new Set([...META.ff, QBSML])) L.push(fontUrl(n));
  return L;
}
const tafList = id => Array.from({ length: 114 }, (_, i) => `data/tafsir/${id}/${i + 1}.json`);

async function fetchAll(cacheName, urls, onStep) {
  const c = await caches.open(cacheName);
  let i = 0, failed = 0;
  const worker = async () => {
    while (i < urls.length) {
      const u = abs(urls[i++]);
      try {
        if (!(await c.match(u))) {
          let r;
          for (let k = 0; k < 3; k++) { try { r = await fetch(u, { cache: 'no-cache' }); if (r.ok) break; } catch { r = null; } await sleep(800 * (k + 1)); }
          if ((!r || !r.ok) && u.includes('/QCF4_')) {
            for (const alt of fontAlts(u)) { try { r = await fetch(alt); if (r.ok) break; } catch { r = null; } }
          }
          if (!r || !r.ok) throw new Error('échec');
          await c.put(u, r);
        }
      } catch { failed++; }
      onStep?.();
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  return failed;
}

async function downloadCore() {
  if (DL.running || !('caches' in window)) return;
  DL.running = true; store.set('core4Started', true);
  try { await navigator.storage?.persist?.(); } catch { /* */ }
  const core = coreList(), tafs = TAFSIRS.filter(t => t.core);
  DL.total = core.length + tafs.length * 114; DL.done = 0;
  const prog = () => {
    DL.done++;
    const pct = Math.floor(DL.done / DL.total * 100);
    const t = $('#toast'); t.textContent = `Préparation hors ligne… ${pct} %`; t.className = 'show progress';
    const bar = $('#coreBar'); if (bar) { bar.style.width = pct + '%'; $('#coreTxt').textContent = `Téléchargement… ${pct} %`; }
  };
  let failed = await fetchAll(DATA_CACHE, core, prog);
  for (const t of tafs) failed += await fetchAll(tafCache(t.id), tafList(t.id), prog);
  DL.running = false;
  if (failed) { store.set('core4', false); toast(`Téléchargement incomplet (${failed} fichier${failed > 1 ? 's' : ''}). Il reprendra à la prochaine connexion.`, 5000); }
  else { store.set('core4', true); toast('Le Coran est disponible hors ligne ✓', 4000); }
  if (!$('#panel').hidden && $('#offBox')) renderOffline($('#offBox'));
}

async function downloadTafsir(id, quiet = false) {
  const T = TAFSIRS.find(t => t.id === id);
  if (!('caches' in window)) return;
  if (!navigator.onLine) { if (!quiet) toast('Connexion nécessaire pour télécharger'); return; }
  if (!quiet) { const na = store.get('noauto', []); store.set('noauto', na.filter(x => x !== id)); }
  let done = 0;
  const box = $(`[data-tafrow="${id}"] small`);
  const failed = await fetchAll(tafCache(id), tafList(id), () => {
    done++; const pct = Math.floor(done / 114 * 100);
    if (!quiet) { toast(`${T.name} : ${pct} %`, 0); $('#toast').className = 'show progress'; }
    if (box) box.textContent = `Téléchargement… ${pct} %`;
  });
  const dl = store.get('dl', {});
  if (failed) { delete dl[id]; if (!quiet) toast(`${T.name} : téléchargement incomplet, réessayez.`, 4000); }
  else { dl[id] = true; if (!quiet) toast(`${T.name} est disponible hors ligne ✓`, 3000); }
  store.set('dl', dl);
  if ($('#offBox')) renderOffline($('#offBox'));
}
async function deleteTafsir(id) {
  await caches.delete(tafCache(id));
  store.set('noauto', [...new Set([...store.get('noauto', []), id])]);
  const dl = store.get('dl', {}); delete dl[id]; store.set('dl', dl);
  [...TAFC.keys()].filter(k => k.startsWith(id + '/')).forEach(k => TAFC.delete(k));
  if ($('#offBox')) renderOffline($('#offBox'));
}

async function renderOffline(box) {
  if (APK_CDN) {
    const n = await apkFontsCount(), all = apkFontNames().length, ok = n >= all;
    box.innerHTML = `<div class="set"><div><b>Polices du Mushaf ${ok ? '<span class="ok">· hors ligne ✓</span>' : ''}</b><small>${ok ? `Les ${all} polices sont enregistrées. Avec le texte, le mot à mot, la traduction et les sept tafsirs inclus dans l'application, tout fonctionne sans connexion.` : `${n} sur ${all} enregistrées. Elles se téléchargent une seule fois (environ 36 Mo) dès qu'il y a du réseau ; ensuite tout fonctionne sans connexion.`}</small></div></div>`;
    return;
  }
  if (APK) { box.innerHTML = `<div class="set"><div><b>Tout est dans l'application <span class="ok">· hors ligne ✓</span></b><small>Les 604 pages et leurs polices, le mot à mot, la traduction et les sept tafsirs sont inclus dans l'application. Aucune connexion n'est jamais nécessaire.</small></div></div>`; return; }
  if (!SIZES) { try { SIZES = await getJSON('data/tafsir/tailles.json'); } catch { SIZES = {}; } }
  const core = store.get('core4', false), dl = store.get('dl', {});
  let est = '';
  try { const e = await navigator.storage.estimate(); est = `Espace utilisé par l'appli : ${mo(e.usage || 0)}`; } catch { /* */ }
  let h = `<div class="set"><div><b>Coran complet ${core ? '<span class="ok">· hors ligne ✓</span>' : ''}</b>
    <small id="coreTxt">${core ? 'Les 604 pages, le mot à mot, la traduction et les tafsirs Al-Mukhtasar, As-Saʿdî et Al-Muyassar sont enregistrés sur l\'appareil.' : DL.running ? 'Téléchargement en cours…' : 'Environ 55 Mo : les 604 pages, le mot à mot, la traduction et trois tafsirs. Le téléchargement se fait tout seul dès qu\'il y a du réseau.'}</small>
    ${!core ? `<div class="bar-p"><i id="coreBar" style="width:${DL.total ? Math.floor(DL.done / DL.total * 100) : 0}%"></i></div>` : ''}</div>
    ${!core ? `<button class="btn" id="coreBtn" ${DL.running ? 'disabled' : ''}>Télécharger</button>` : ''}</div>`;
  h += '<div class="sect">Tafsirs supplémentaires</div>';
  for (const T of TAFSIRS.filter(t => !t.core)) {
    const sz = SIZES[T.id] ? mo(SIZES[T.id]) : '';
    h += `<div class="set" data-tafrow="${T.id}"><div><b>${esc(T.name)}</b><small>${esc(T.sub)} · ${sz}${dl[T.id] ? ' · <span class="ok">hors ligne ✓</span>' : ''}</small></div>
      ${dl[T.id] ? `<button class="btn ghost" data-deltaf="${T.id}">Supprimer</button>` : `<button class="btn" data-gettaf="${T.id}">Télécharger</button>`}</div>`;
  }
  h += `<p class="src">${esc(est)}</p>`;
  box.innerHTML = h;
  const cb = $('#coreBtn', box); if (cb) cb.onclick = () => { if (!navigator.onLine) return toast('Connexion nécessaire'); downloadCore(); renderOffline(box); };
  box.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.gettaf) { b.disabled = true; downloadTafsir(b.dataset.gettaf); }
    if (b.dataset.deltaf) deleteTafsir(b.dataset.deltaf);
  };
}

/* Motivation : hadiths authentiques et paroles de savants sur le mérite de la lecture du Coran.
   Chaque texte : titre, texte arabe, traduction française, source. Les paroles des savants sont reproduites telles que publiées. */
const SAW = '(que la prière d\'Allah et Son salut soient sur lui)';
const MOTIV = [
  { sect: 'Hadiths du Prophète ﷺ' },
  { t: 'Le Coran intercédera pour ses compagnons',
    ar: 'عَنْ أَبِي أُمَامَةَ الْبَاهِلِيِّ رَضِيَ اللَّهُ عَنْهُ قَالَ: سَمِعْتُ رَسُولَ اللَّهِ صَلَّى اللَّهُ عَلَيْهِ وَسَلَّمَ يَقُولُ: «اقْرَءُوا الْقُرْآنَ فَإِنَّهُ يَأْتِي يَوْمَ الْقِيَامَةِ شَفِيعًا لِأَصْحَابِهِ».',
    fr: `D'après Abû Umâmah Al-Bâhilî (qu'Allah l'agrée) : j'ai entendu le Messager d'Allah ${SAW} dire : « Lisez le Coran, car il viendra le Jour de la Résurrection en intercesseur pour ses compagnons. »`,
    src: 'Sahîh Muslim (n° 804).' },
  { t: 'Avec les nobles scribes, ou une double récompense',
    ar: 'عَنْ عَائِشَةَ رَضِيَ اللَّهُ عَنْهَا عَنِ النَّبِيِّ صَلَّى اللَّهُ عَلَيْهِ وَسَلَّمَ قَالَ: «مَثَلُ الَّذِي يَقْرَأُ الْقُرْآنَ وَهُوَ حَافِظٌ لَهُ مَعَ السَّفَرَةِ الْكِرَامِ الْبَرَرَةِ، وَمَثَلُ الَّذِي يَقْرَأُ وَهُوَ يَتَعَاهَدُهُ وَهُوَ عَلَيْهِ شَدِيدٌ فَلَهُ أَجْرَانِ».',
    fr: `D'après ʿÂ'ishah (qu'Allah l'agrée), le Prophète ${SAW} a dit : « Celui qui lit le Coran en le connaissant par cœur sera avec les scribes nobles et pieux (les anges). Et celui qui le lit en s'y appliquant avec persévérance alors que cela lui est difficile aura deux récompenses. »`,
    src: 'Sahîh Al-Bukhârî (n° 4937) ; Sahîh Muslim (n° 798), avec une formulation proche.' },
  { t: 'Dix bonnes actions pour chaque lettre',
    ar: 'عَنْ عَبْدِ اللَّهِ بْنِ مَسْعُودٍ رَضِيَ اللَّهُ عَنْهُ قَالَ: قَالَ رَسُولُ اللَّهِ صَلَّى اللَّهُ عَلَيْهِ وَسَلَّمَ: «مَنْ قَرَأَ حَرْفًا مِنْ كِتَابِ اللَّهِ فَلَهُ بِهِ حَسَنَةٌ، وَالْحَسَنَةُ بِعَشْرِ أَمْثَالِهَا، لَا أَقُولُ: الم حَرْفٌ، وَلَكِنْ أَلِفٌ حَرْفٌ، وَلَامٌ حَرْفٌ، وَمِيمٌ حَرْفٌ».',
    fr: `D'après ʿAbdullâh ibn Masʿûd (qu'Allah l'agrée), le Messager d'Allah ${SAW} a dit : « Quiconque lit une lettre du Livre d'Allah obtient par elle une bonne action, et la bonne action vaut dix fois son équivalent. Je ne dis pas que "Alif-Lâm-Mîm" est une lettre ; mais "Alif" est une lettre, "Lâm" est une lettre et "Mîm" est une lettre. »`,
    src: 'Sunan At-Tirmidhî (n° 2910), qui l\'a jugé hasan sahîh gharîb ; authentifié par Al-Albânî (Sahîh Sunan At-Tirmidhî).' },
  { t: 'Le meilleur d\'entre vous',
    ar: 'عَنْ عُثْمَانَ رَضِيَ اللَّهُ عَنْهُ عَنِ النَّبِيِّ صَلَّى اللَّهُ عَلَيْهِ وَسَلَّمَ قَالَ: «خَيْرُكُمْ مَنْ تَعَلَّمَ الْقُرْآنَ وَعَلَّمَهُ».',
    fr: `D'après ʿUthmân (qu'Allah l'agrée), le Prophète ${SAW} a dit : « Le meilleur d'entre vous est celui qui apprend le Coran et l'enseigne. »`,
    src: 'Sahîh Al-Bukhârî (n° 5027).' },
  { t: 'Lis et élève-toi',
    ar: 'عَنْ عَبْدِ اللَّهِ بْنِ عَمْرٍو رَضِيَ اللَّهُ عَنْهُمَا قَالَ: قَالَ رَسُولُ اللَّهِ صَلَّى اللَّهُ عَلَيْهِ وَسَلَّمَ: «يُقَالُ لِصَاحِبِ الْقُرْآنِ: اقْرَأْ وَارْتَقِ، وَرَتِّلْ كَمَا كُنْتَ تُرَتِّلُ فِي الدُّنْيَا، فَإِنَّ مَنْزِلَكَ عِنْدَ آخِرِ آيَةٍ تَقْرَؤُهَا».',
    fr: `D'après ʿAbdullâh ibn ʿAmr (qu'Allah les agrée tous deux), le Messager d'Allah ${SAW} a dit : « On dira au compagnon du Coran : "Lis, élève-toi et psalmodie comme tu psalmodiais dans le bas monde, car ta demeure se trouve au dernier verset que tu liras." »`,
    src: 'Sunan Abî Dâwûd (n° 1464) ; Sunan At-Tirmidhî (n° 2914), qui l\'a jugé hasan sahîh ; jugé hasan sahîh par Al-Albânî.' },
  { t: 'Le croyant qui lit le Coran',
    ar: 'عَنْ أَبِي مُوسَى الْأَشْعَرِيِّ رَضِيَ اللَّهُ عَنْهُ قَالَ: قَالَ رَسُولُ اللَّهِ صَلَّى اللَّهُ عَلَيْهِ وَسَلَّمَ: «مَثَلُ الْمُؤْمِنِ الَّذِي يَقْرَأُ الْقُرْآنَ مَثَلُ الْأُتْرُجَّةِ، رِيحُهَا طَيِّبٌ وَطَعْمُهَا طَيِّبٌ».',
    fr: `D'après Abû Mûsâ Al-Ashʿarî (qu'Allah l'agrée), le Messager d'Allah ${SAW} a dit : « Le croyant qui lit le Coran est comme le cédrat : son parfum est agréable et son goût est agréable. »`,
    src: 'Sahîh Muslim (n° 797), début du hadith ; Sahîh Al-Bukhârî (n° 5020), avec une formulation proche.' },
  { t: 'La sérénité, la miséricorde et les anges',
    ar: 'عَنْ أَبِي هُرَيْرَةَ رَضِيَ اللَّهُ عَنْهُ قَالَ: قَالَ رَسُولُ اللَّهِ صَلَّى اللَّهُ عَلَيْهِ وَسَلَّمَ: «وَمَا اجْتَمَعَ قَوْمٌ فِي بَيْتٍ مِنْ بُيُوتِ اللَّهِ يَتْلُونَ كِتَابَ اللَّهِ وَيَتَدَارَسُونَهُ بَيْنَهُمْ إِلَّا نَزَلَتْ عَلَيْهِمُ السَّكِينَةُ، وَغَشِيَتْهُمُ الرَّحْمَةُ، وَحَفَّتْهُمُ الْمَلَائِكَةُ، وَذَكَرَهُمُ اللَّهُ فِيمَنْ عِنْدَهُ».',
    fr: `D'après Abû Hurayrah (qu'Allah l'agrée), le Messager d'Allah ${SAW} a dit : « Aucun groupe ne se réunit dans l'une des maisons d'Allah pour réciter le Livre d'Allah et l'étudier ensemble sans que la sérénité ne descende sur eux, que la miséricorde ne les recouvre, que les anges ne les entourent et qu'Allah ne les mentionne auprès de ceux qui sont auprès de Lui. »`,
    src: 'Sahîh Muslim (n° 2699), extrait d\'un hadith plus long.' },
  { t: 'Élevés par ce Livre',
    ar: 'عَنْ عُمَرَ بْنِ الْخَطَّابِ رَضِيَ اللَّهُ عَنْهُ أَنَّ النَّبِيَّ صَلَّى اللَّهُ عَلَيْهِ وَسَلَّمَ قَالَ: «إِنَّ اللَّهَ يَرْفَعُ بِهَذَا الْكِتَابِ أَقْوَامًا، وَيَضَعُ بِهِ آخَرِينَ».',
    fr: `D'après ʿUmar ibn Al-Khattâb (qu'Allah l'agrée), le Prophète ${SAW} a dit : « Certes, Allah élève par ce Livre des gens et en abaisse d'autres. »`,
    src: 'Sahîh Muslim (n° 817).' },
  { sect: 'Paroles des savants' },
  { t: 'Cheikh ʿAbdul-ʿAzîz ibn Bâz — Parmi les meilleurs actes',
    ar: 'قال الشيخ عبد العزيز بن باز رحمه الله: «قراءة القرآن من أفضل الأعمال، ومن أفضل القربات».',
    fr: 'Cheikh ʿAbdul-ʿAzîz ibn Bâz (qu\'Allah lui fasse miséricorde) a dit : « La lecture du Coran fait partie des meilleures œuvres et des meilleurs actes par lesquels on se rapproche d\'Allah. »',
    src: 'Nûr ʿalâ ad-Darb, fatwa « Quel est le mérite de la lecture du Coran et de son apprentissage ? » (site officiel binbaz.org.sa).' },
  { t: 'Cheikh Ibn Bâz — Celui qui écoute est associé à la récompense',
    ar: 'قال الشيخ عبد العزيز بن باز رحمه الله: «فأنت على خير عظيم، والمستمع شريك للقارئ بكل حرف حسنة، والحسنة بعشر أمثالها».',
    fr: 'Cheikh Ibn Bâz (qu\'Allah lui fasse miséricorde), répondant à une personne qui écoute la récitation du Coran, a dit : « Tu es dans un bien immense ; celui qui écoute est l\'associé de celui qui lit : pour chaque lettre une bonne action, et la bonne action vaut dix fois son équivalent. »',
    src: 'Nûr ʿalâ ad-Darb, fatwa « Le mérite de l\'écoute du Noble Coran » (site officiel binbaz.org.sa).' },
  { t: 'Cheikh Ibn Bâz — Le but de la lecture',
    ar: 'قال الشيخ عبد العزيز بن باز رحمه الله: «الأفضل أن يعمل بما هو أصلح لقلبه وأكثر تأثيرًا فيه من القراءة أو الاستماع؛ لأن المقصود من القراءة هو التدبر والفهم للمعنى، والعمل بما يدل عليه كتاب الله».',
    fr: 'Cheikh Ibn Bâz (qu\'Allah lui fasse miséricorde) a dit : « Le mieux est que chacun fasse, entre la lecture et l\'écoute, ce qui est le plus bénéfique pour son cœur et ce qui l\'influence le plus ; car le but de la lecture est la méditation, la compréhension du sens et la mise en pratique de ce qu\'indique le Livre d\'Allah. »',
    src: 'Majmûʿ Fatâwâ wa Maqâlât Ibn Bâz (11/364).' },
  { t: 'Cheikh Muhammad ibn Sâlih Al-ʿUthaymîn — Récompensé, même sans comprendre',
    ar: 'قال الشيخ محمد بن صالح العثيمين رحمه الله: «فالإنسان مأجور على قراءته سواء أفهم معناه أم لم يفهم .. ولكن لا ينبغي للمؤمن أن يقرأ دون أن يسعى لأن يفهم معناه».',
    fr: 'Cheikh Muhammad ibn Sâlih Al-ʿUthaymîn (qu\'Allah lui fasse miséricorde) a dit : « L\'homme est récompensé pour sa lecture, qu\'il en comprenne le sens ou non… Mais le croyant ne doit pas lire sans chercher à en comprendre le sens. »',
    src: 'Liqâ\' al-Bâb al-Maftûh.' },
  { t: 'Cheikh Al-ʿUthaymîn — Dix bonnes actions par lettre',
    ar: 'قال الشيخ محمد بن صالح العثيمين رحمه الله: «أيها الناس: اتقوا الله تعالى، وأكثروا من قراءة القرآن في هذا الشهر يعظم الله لكم بذلك الأجر؛ لأن في كل حرف من القرآن عشر حسنات».',
    fr: 'Cheikh Al-ʿUthaymîn (qu\'Allah lui fasse miséricorde) a dit dans un sermon de Ramadan : « Ô gens ! Craignez Allah — exalté soit-Il — et lisez abondamment le Coran durant ce mois : Allah augmentera ainsi votre récompense, car pour chaque lettre du Coran il y a dix bonnes actions. »',
    src: 'Sermon « Fadl qirâ\'at al-Qur\'ân » (Le mérite de la lecture du Coran).' },
  { t: 'Cheikh Sâlih Al-Fawzân — Ramadan, le mois du Coran',
    ar: 'قال الشيخ صالح بن فوزان الفوزان حفظه الله: «فاختصاص إنزاله في هذا الشهر يقتضي اختصاصه بفضل التلاوة فيه، ولهذا كان النبي صلى الله عليه وسلم يخص هذا الشهر بمزيد من تلاوة القرآن».',
    fr: `Cheikh Sâlih Al-Fawzân (qu'Allah le préserve) a dit : « Le fait que le Coran ait été révélé précisément en ce mois implique que sa récitation y ait un mérite particulier ; c'est pourquoi le Prophète ${SAW} réservait à ce mois davantage de récitation du Coran. »`,
    src: 'Sermon sur l\'effort durant les dix dernières nuits de Ramadan.' }
];
const nbsp = s => s.replace(/ ([:;?!»])/g, '\u00a0$1').replace(/« /g, '«\u00a0');
function renderMotiv(body) {
  const items = MOTIV.filter(x => x.t);
  const card = (m, cls = '') => `<div class="mot ${cls}"><b class="mt">${esc(m.t)}</b><p class="mar" dir="rtl" lang="ar">${esc(m.ar)}</p><p class="mfr">${esc(nbsp(m.fr))}</p><small class="msrc">Source : ${esc(m.src)}</small></div>`;
  let i = Math.floor(Math.random() * items.length);
  let h = `<div class="sect">Rappel</div><div id="motOne">${card(items[i], 'one')}</div><div class="mot-btn"><button class="btn ghost" id="motNext">Un autre rappel</button></div>`;
  // ﷺ : la police de l'interface ne l'a pas, on l'affiche avec la police arabe
  for (const m of MOTIV) h += m.sect ? `<div class="sect">${esc(m.sect).replace('ﷺ', '<span class="saw">ﷺ</span>')}</div>` : card(m);
  body.innerHTML = h;
  $('#motNext', body).onclick = () => { i = (i + 1 + Math.floor(Math.random() * (items.length - 1))) % items.length; $('#motOne', body).innerHTML = card(items[i], 'one'); };
}

/* Réglages */
function openSettings(tab = 'affichage') {
  openPanel('Réglages', [['affichage', 'Affichage'], ['motiv', 'Motivation'], ['offline', 'Hors ligne'], ['apropos', 'Sources']], tab, (t, body) => {
    settingsTab(t, body);
    body.insertAdjacentHTML('beforeend', versionLine());   // version et date, en bas de chaque onglet
  });
}
/* Version : celle de l'APK dans l'APK, celle de l'appli web sinon */
function versionLine() {
  const V = (APK && window.APK_VERSION) || window.APP_VERSION;
  if (!V) return '';
  const d = new Date(V.date + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
  return `<p class="ver">${APK ? 'Application Android' : 'Application web'} · version ${esc(V.n)} · <span style="white-space:nowrap">mise à jour du ${d}</span></p>`;
}
function settingsTab(t, body) {
  {
    if (t === 'motiv') { renderMotiv(body); return; }
    if (t === 'offline') { body.innerHTML = '<div id="offBox"></div>'; renderOffline($('#offBox')); return; }
    if (t === 'apropos') { body.innerHTML = ABOUT; return; }
    const seg = (id, opts, val) => `<div class="seg2" data-set="${id}">${opts.map(([v, l]) => `<button data-v="${v}" class="${String(v) === String(val) ? 'on' : ''}">${l}</button>`).join('')}</div>`;
    body.innerHTML = `
      <div class="set"><div><b>Thème</b></div>${seg('theme', [['auto', 'Auto'], ['light', 'Clair'], ['sepia', 'Sépia'], ['dark', 'Sombre']], S.theme)}</div>
      <div class="set"><div><b>Double page</b><small>Sur tablette en paysage et ordinateur, afficher deux pages côte à côte.</small></div><button class="switch${S.double ? ' on' : ''}" data-sw="double" aria-label="Double page"></button></div>
      <div class="set"><div><b>Taille du texte</b><small>Traductions et tafsirs.</small></div>${seg('fs', [[15, 'A−'], [17, 'A'], [19, 'A+'], [22, 'A++']], S.fs)}</div>
      <div class="set"><div><b>Garder l'écran allumé</b><small>Pendant la lecture.</small></div><button class="switch${S.wake ? ' on' : ''}" data-sw="wake" aria-label="Écran allumé"></button></div>
      ${APK ? '' : `<div class="set"><div><b>Installer l'application</b><small>Sur l'écran d'accueil d'Android, iPhone, iPad ou ordinateur.</small></div><button class="btn" id="setInstall">${isStandalone() ? 'Installée ✓' : 'Installer'}</button></div>`}
      ${APK ? '' : `<div class="set"><div><b>Tous les tafsirs hors ligne</b><small>Télécharge automatiquement Ibn Kathîr, al-Baghawî, at-Tabarî et Adwâ' al-Bayân dès qu'il y a du réseau (environ 90 Mo).</small></div><button class="switch${S.autoTaf ? ' on' : ''}" data-sw="autoTaf" aria-label="Tafsirs automatiques"></button></div>`}
      <div class="sect">Par défaut</div>
      ${TRADS.length > 1 ? `<div class="set"><div><b>Traduction</b></div>${seg('trad', TRADS.map(t => [t.id, t.name]), S.trad)}</div>` : ''}
      <div class="set"><div><b>Tafsir</b></div></div>${seg('tafsir', TAFSIRS.map(t => [t.id, t.name]), S.tafsir)}`;
    body.onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.id === 'setInstall') { installApp(); return; }
      const sg = b.closest('[data-set]');
      if (sg) {
        const k = sg.dataset.set; S[k] = k === 'fs' ? +b.dataset.v : b.dataset.v; saveS();
        $$('button', sg).forEach(x => x.classList.toggle('on', x === b));
        if (k === 'theme' || k === 'fs') applyTheme();
      }
      if (b.dataset.sw) {
        const k = b.dataset.sw; S[k] = !S[k]; saveS(); b.classList.toggle('on', S[k]);
        if (k === 'double') { const p = curPages()[0]; measure(); goPage(p); }
        if (k === 'wake') wake();
        if (k === 'autoTaf' && S.autoTaf) { store.set('noauto', []); syncOffline(true); }
      }
    };
  }
}
const ABOUT = `<div class="about">
  <p>Al-Mushaf affiche le Coran page par page selon le Mushaf de Médine, fonctionne sans connexion une fois le téléchargement terminé, et ne contient aucune récitation.</p>
  <div class="sect">Sources</div>
  <ul>
    <li><b>Texte du Coran</b> : Mushaf de Médine, édition de 1441 H, calligraphie d'Uthman Taha — polices QCF4 du Complexe du Roi Fahd pour l'impression du Noble Coran (version de police préparée par Ahmad ElGharib), chargées depuis le paquet public <i>quran-qcf4</i> de Mohamad Hajj Rabee, dont viennent aussi les données des pages (licence MIT).</li>
    <li><b>Mot à mot</b> : Dr Usama Nonnenmacher, « La première traduction mot à mot du Saint Coran en langue française », reproduite sans modification.</li>
    <li><b>Traduction du sens</b> : Rachid Maach — QuranEnc.com.</li>
    <li><b>Al-Mukhtasar fî Tafsîr al-Qur'ân al-Karîm</b> (Markaz Tafsîr lil-Dirâsât al-Qur'âniyya), traduction française — QuranEnc.com.</li>
    <li><b>Tafsirs en arabe</b> : As-Saʿdî, Ibn Kathîr, Al-Muyassar, Al-Baghawî, At-Tabarî, Adwâ' al-Bayân (ach-Chinqîtî) — textes de Quran.com / QUL, via le jeu de données ouvert <i>tafsir_api</i>.</li>
  </ul>
  <p class="src">Les textes sont reproduits sans modification. Toute remarque sur une traduction peut être signalée à QuranEnc.com.</p>
</div>`;

/* Écran allumé */
let wakeLock = null;
async function wake() {
  // APK : l'appli Android garde l'écran allumé elle-même
  if (APK) { try { await window.Capacitor?.nativePromise?.('SystemUi', 'keepAwake', { on: !!S.wake }); } catch { /* */ } return; }
  try {
    if (S.wake && wakeLock && !wakeLock.released) return;
    if (S.wake && 'wakeLock' in navigator && document.visibilityState === 'visible') wakeLock = await navigator.wakeLock.request('screen');
    else if (!S.wake && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch { /* non pris en charge */ }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && S.wake) wake(); });
// Certains navigateurs refusent tant qu'on n'a pas touché l'écran : on redemande au premier contact
document.addEventListener('pointerdown', () => { if (S.wake && !APK && (!wakeLock || wakeLock.released)) wake(); }, { passive: true });

/* ═════════ Démarrage ═════════ */
function blockTouchToSearch() {
  document.addEventListener('click', e => {
    if (!e.target.closest('button, a, input, select, textarea, label, [data-go], [data-verse], [data-mt], [data-ma], [data-mc]')) e.preventDefault();
  });
  ['#sbody', '#pBody', '#vmenu', '#dialog'].forEach(sel => { const el = $(sel); if (el) el.tabIndex = -1; });
}
function setupUI() {
  blockTouchToSearch();
  $('#btnIndex').onclick = () => openIndex();
  $('#titleBtn').onclick = () => openIndex('sourates');
  $('#btnSearch').onclick = openSearch;
  $('#btnSettings').onclick = () => openSettings();
  $('#btnBookmark').onclick = openMarks;
  $('#pClose').onclick = closePanel;
  $('#panelBack').onclick = closePanel;
  $('#pBody').addEventListener('click', e => {
    const g = e.target.closest('[data-go]'), v = e.target.closest('[data-verse]');
    const db = e.target.closest('[data-delbm]'), ds = e.target.closest('[data-delstar]');
    if (db) { const bm = store.get('bookmarks', []); bm.splice(+db.dataset.delbm, 1); store.set('bookmarks', bm); renderIndex('marques', $('#pBody')); updateBars(); return; }
    const dv = e.target.closest('[data-delvbm]');
    if (dv) { setVerseMark(dv.dataset.delvbm, null); renderMarks($('#pBody')); return; }
    if (ds) { store.set('stars', store.get('stars', []).filter(x => x.k !== ds.dataset.delstar)); renderIndex('favoris', $('#pBody')); return; }
    if (g) { closePanel(); closeSheet(); goPage(+g.dataset.go); }
    if (v) { closePanel(); const [s, a] = v.dataset.verse.split(':').map(Number); goVerse(s, a, true); }
  });
  const sl = $('#slider');
  sl.oninput = () => { $('#bPage').textContent = 'Page ' + sl.value; };
  sl.onchange = () => goPage(+sl.value);
  let rt;
  window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { const p = curPages()[0]; measure(); goPage(p); }, 150); });
  window.addEventListener('online', () => syncOffline(true));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') syncOffline(); });
  setInterval(() => syncOffline(), 3 * 3600e3);
  $('#btnInstall').onclick = installApp;
  updateInstallUI();
}

/* ═════════ Synchronisation automatique ═════════
   Dès qu'il y a du réseau : enregistre le Coran, puis les tafsirs, et applique les mises à jour, sans rien demander. */
let syncing = false, lastSync = 0;
const apkFontNames = () => [...new Set([...(META?.ff || []), QBSML, 'QCF4_Hafs_01'])];
async function apkFontsCount() {
  try { const c = await caches.open(FONT_CACHE); const ks = new Set((await c.keys()).map(r => r.url)); return apkFontNames().filter(n => ks.has(QCF4_CDN + fontFile(n))).length; } catch { return 0; }
}
let apkSyncing = false;
async function apkFontsSync() {
  if (apkSyncing || !META) return;
  const names = apkFontNames();
  if (await apkFontsCount() >= names.length) return;
  if (!navigator.onLine) { toast('Connectez-vous une fois à internet : les polices du Mushaf (36 Mo) se téléchargent puis restent dans l\'appli.', 6000); return; }
  apkSyncing = true;
  try {
    let done = 0;
    const queue = [...names];
    const worker = async () => { while (queue.length) { const n = queue.shift(); try { await fontBuffer(n); } catch { /* réessai plus tard */ } done++; if (done % 6 === 0) toast(`Téléchargement des polices… ${done}/${names.length}`, 0); } };
    await Promise.all([worker(), worker(), worker()]);
    toast(await apkFontsCount() >= names.length ? 'Le Coran est disponible hors ligne ✓' : 'Polices incomplètes : nouvel essai au prochain réseau', 3000);
  } finally { apkSyncing = false; }
}
async function syncOffline(force) {
  if (APK) { if (APK_CDN) apkFontsSync(); return; }
  if (syncing || !navigator.onLine || !('caches' in window)) return;
  if (!force && Date.now() - lastSync < 30 * 60e3) return;
  syncing = true; lastSync = Date.now();
  try {
    navigator.serviceWorker?.getRegistration().then(r => { r?.update?.().catch(() => {}); navigator.serviceWorker.controller?.postMessage('refresh'); }).catch(() => {});
    if (!store.get('core4', false)) await downloadCore();
    if (store.get('core4', false) && S.autoTaf && !navigator.connection?.saveData) {
      const dl = store.get('dl', {}), no = store.get('noauto', []);
      for (const T of TAFSIRS.filter(t => !t.core && !dl[t.id] && !no.includes(t.id))) {
        if (!navigator.onLine) break;
        await downloadTafsir(T.id, true);
      }
      if ($('#offBox')) renderOffline($('#offBox'));
    }
  } finally { syncing = false; }
}

/* ═════════ Installation sur l'écran d'accueil ═════════ */
let installEvt = null;
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; updateInstallUI(); });
window.addEventListener('appinstalled', () => { installEvt = null; updateInstallUI(); toast('Application installée ✓', 3000); });
function updateInstallUI() { $('#btnInstall').hidden = APK || isStandalone(); }
async function installApp() {
  if (isStandalone()) { toast('L\'application est déjà installée'); return; }
  if (installEvt) {
    installEvt.prompt();
    try { await installEvt.userChoice; } catch { /* */ }
    installEvt = null; updateInstallUI(); return;
  }
  const ios = isIOS();
  const share = '<svg viewBox="0 0 24 24" style="width:18px;height:18px;vertical-align:-3px"><path d="M12 15V3M7 8l5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/></svg>';
  dialog(`<h3>Installer Al-Mushaf</h3>
    ${ios ? `<p><b>Sur iPhone et iPad</b> (Safari) :</p>
      <p>1. Touchez le bouton <b>Partager</b> ${share} en bas de l'écran.<br>2. Choisissez <b>« Sur l'écran d'accueil »</b>.<br>3. Touchez <b>Ajouter</b>.</p>
      <p class="src">Si vous utilisez Chrome sur iPhone, le bouton Partager se trouve en haut à droite.</p>`
    : `<p><b>Sur Android</b> (Chrome, Samsung Internet, Edge…) :</p>
      <p>1. Ouvrez le menu <b>⋮</b> du navigateur.<br>2. Choisissez <b>« Installer l'application »</b> ou <b>« Ajouter à l'écran d'accueil »</b>.<br>3. Confirmez.</p>
      <p><b>Sur ordinateur</b> (Chrome, Edge) : cliquez sur l'icône d'installation à droite de la barre d'adresse.</p>`}
    <p class="src">Une fois installée, l'appli s'ouvre comme une vraie application, sans barre de navigateur, et fonctionne sans internet.</p>
    <div class="acts"><button class="btn" data-a="close">Compris</button></div>`, () => true);
}

function firstRunOffer() {
  if (store.get('core4', false) || !('caches' in window)) return;
  // Ancienne version déjà enregistrée : mise à jour silencieuse des pages
  syncOffline(true);
}

/* APK : barres d'Android (heure, réseau… en haut ; boutons en bas) masquées pendant la lecture,
   affichées en même temps que les barres de l'appli */
function apkSystemBars() {
  if (!APK || !window.Capacitor?.nativePromise) return;
  // La page de lecture occupe tout l'écran ; les barres d'Android passent par-dessus quand elles s'affichent
  document.documentElement.style.setProperty('--rsat', '0px');
  document.documentElement.style.setProperty('--rsab', '0px');
  let last = null;
  const sync = () => {
    const vis = !document.body.classList.contains('chrome-off');
    const light = $('meta[name=theme-color]').content !== '#141719';   // icônes sombres sur fond clair
    if (vis + '' + light === last) return; last = vis + '' + light;
    window.Capacitor.nativePromise('SystemUi', 'setVisible', { visible: vis, light })
    .then(r => { if (r) { document.documentElement.style.setProperty('--sat', (r.top || 0) + 'px'); document.documentElement.style.setProperty('--sab', (r.bottom || 0) + 'px'); } })
    .catch(() => {});
  };
  new MutationObserver(sync).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  new MutationObserver(sync).observe($('meta[name=theme-color]'), { attributes: true });
  sync();
}
async function init() {
  applyTheme();
  apkSystemBars();
  if (!APK && 'serviceWorker' in navigator) {
    const hadSW = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('sw.js').then(async r => {
      r.update?.().catch(() => {});
      try {
        if ('periodicSync' in r && (await navigator.permissions.query({ name: 'periodic-background-sync' })).state === 'granted')
          await r.periodicSync.register('maj-coran', { minInterval: 24 * 3600e3 });
      } catch { /* non pris en charge */ }
    }).catch(() => {});
    let reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadSW || reloading) return;
      reloading = true;
      if (anyOpen()) toast('Nouvelle version installée : elle s\'appliquera à la prochaine ouverture.', 4000);
      else location.reload();
    });
  }
  // On lance tout de suite le chargement des polices de la page où l'on reprend la lecture
  {
    const hm = location.hash.match(/^#(\d{1,3}):/);
    const last = store.get('last', 1);
    if (!hm) loadFont(QBSML).catch(() => {});
  }
  try {
    [META, PAGES] = await Promise.all([getJSON('data/meta.json'), getJSON('data/mushaf.json')]);
  } catch {
    $('#track').innerHTML = '<div class="slot"><p class="empty">Impossible de charger le Coran.<br>Connectez-vous une première fois à Internet pour installer l\'appli.</p></div>';
    return;
  }
  META.surahs.forEach((su, i) => { VOFF[i + 1] = VOFF[i] + su.v; });
  { const last = store.get('last', 1); [last, last + 2].forEach(p => { if (p >= 1 && p <= 604) pageFont(p).catch(() => {}); }); }
  buildWords();
  {
    let vb = store.get('vbm', []).sort((x, y) => y.t - x.t);
    for (const b of store.get('bookmarks', [])) {
      if (vb.some(x => x.c === b.c)) continue;
      const [s, a] = firstVerseOfPage(b.p); vb.push({ k: s + ':' + a, c: b.c, t: b.t });
    }
    const seen = new Set(); vb = vb.filter(x => !seen.has(x.c) && seen.add(x.c));
    store.set('vbm', vb); store.set('bookmarks', []);
  }
  setupUI(); setupSheet(); setupMenu(); setupGestures();
  measure();
  const hash = location.hash.match(/^#(\d{1,3}):(\d{1,3})$/);
  if (hash) goVerse(+hash[1], +hash[2]);
  else goPage(store.get('last', 1));
  if (S.wake) wake();
  setTimeout(firstRunOffer, 800);
  setTimeout(() => { if ($('#dialog').hidden && $('#panel').hidden) document.body.classList.add('chrome-off'); }, 3500);
}
init();
