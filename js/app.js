import { createClient } from '../vendor/supabase.js';
import { SUPABASE_URL, SUPABASE_KEY, KATEGORIEN, UMKREIS } from './config.js?v=14';
import { renderImpressum, renderDatenschutz, renderAgb } from './legal.js?v=14';

const sb = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});

const app = document.getElementById('app');
const nav = document.getElementById('nav');
const modal = document.getElementById('modal');

const state = { user: null, profile: null, admin: false, unread: 0, channels: [], recovery: false };

/* ---------- Hilfsfunktionen ---------- */

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const fmtPreis = (cents) => {
  if (cents === null || cents === undefined) return 'Preis auf Anfrage';
  if (cents === 0) return 'Zu verschenken';
  return (cents / 100).toLocaleString('de-AT', { style: 'currency', currency: 'EUR' });
};

const fmtDatum = (iso) => new Date(iso).toLocaleDateString('de-AT', { day: '2-digit', month: '2-digit', year: 'numeric' });
const fmtWann = (iso) => {
  const d = new Date(iso); const jetzt = new Date();
  const tage = Math.floor((new Date(jetzt.toDateString()) - new Date(d.toDateString())) / 86400000);
  const uhr = d.toLocaleTimeString('de-AT', { hour: '2-digit', minute: '2-digit' });
  if (tage === 0) return `Heute, ${uhr}`;
  if (tage === 1) return `Gestern, ${uhr}`;
  return d.toLocaleDateString('de-AT', { day: '2-digit', month: '2-digit', year: 'numeric' });
};
const tageBis = (iso) => Math.ceil((new Date(iso) - new Date()) / 86400000);
const ablaufText = (l) => {
  const t = tageBis(l.expires_at);
  if (t <= 0) return 'Abgelaufen – nicht mehr sichtbar';
  if (t === 1) return 'Läuft morgen ab';
  return t <= 14 ? `Läuft in ${t} Tagen ab` : `Online bis ${fmtDatum(l.expires_at)}`;
};
async function verlaengern(id) {
  const { error } = await sb.rpc('verlaengern', { p_id: id });
  if (error) { fehler(error); return false; }
  toast('Anzeige um 60 Tage verlängert.');
  return true;
}
const fmtZeit = (iso) => new Date(iso).toLocaleString('de-AT', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

const fotoUrl = (path) => sb.storage.from('fotos').getPublicUrl(path).data.publicUrl;

const optionen = (list, selected, leer) =>
  (leer ? `<option value="">${esc(leer)}</option>` : '') +
  list.map((o) => {
    const value = typeof o === 'string' ? o : o.value;
    const label = typeof o === 'string' ? o : o.label;
    return `<option value="${esc(value)}"${value === selected ? ' selected' : ''}>${esc(label)}</option>`;
  }).join('');

let toastTimer;
function toast(text, art = 'ok') {
  const el = document.getElementById('toast');
  el.textContent = text;
  el.className = `show ${art}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = ''; }, 4000);
}

function fehler(err, fallback = 'Das hat nicht geklappt. Bitte versuch es noch einmal.') {
  console.error(err);
  const msg = err?.message || '';
  const code = err?.code || '';
  if (state.profile?.gesperrt && (code === '42501' || /row-level security|gesperrt/i.test(msg))) {
    toast('Dein Konto ist gesperrt. Bei Fragen schreib an die Kontaktadresse im Impressum.', 'error');
    return;
  }
  const nachCode = {
    over_email_send_rate_limit: 'Gerade wurden zu viele Bestätigungs-Mails verschickt. Bitte versuch es in einer Stunde noch einmal.',
    over_request_rate_limit: 'Zu viele Versuche. Bitte warte ein paar Minuten.',
    email_address_invalid: 'Diese E-Mail-Adresse wird nicht akzeptiert. Bitte verwende eine echte Adresse.',
    weak_password: 'Das Passwort ist zu schwach. Nimm mindestens 8 Zeichen.',
    user_already_exists: 'Mit dieser E-Mail gibt es schon ein Konto. Melde dich an.',
    email_exists: 'Mit dieser E-Mail gibt es schon ein Konto. Melde dich an.',
    invalid_credentials: 'E-Mail oder Passwort stimmt nicht.',
    email_not_confirmed: 'Bitte bestätige zuerst deine E-Mail-Adresse über den Link im Postfach.',
  };
  const bekannt = {
    'Invalid login credentials': 'E-Mail oder Passwort stimmt nicht.',
    'Email not confirmed': 'Bitte bestätige zuerst deine E-Mail-Adresse über den Link im Postfach.',
    'User already registered': 'Mit dieser E-Mail gibt es schon ein Konto. Melde dich an.',
  };
  const text = nachCode[code] || bekannt[msg]
    || (/rate limit/i.test(msg) ? nachCode.over_email_send_rate_limit : '')
    || (msg.startsWith('Password should') ? 'Das Passwort muss mindestens 8 Zeichen haben.' : '')
    || fallback;
  toast(text, 'error');
}

function render(html) {
  app.innerHTML = html;
  app.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

function busy(button, an) {
  if (!button) return;
  button.disabled = an;
  if (an) { button.dataset.text = button.textContent; button.textContent = 'Einen Moment …'; }
  else if (button.dataset.text) button.textContent = button.dataset.text;
}

function brauchtLogin() {
  if (state.user) return false;
  sessionStorage.setItem('nach_login', location.hash);
  location.hash = '#/login';
  return true;
}

function plzGueltig(plz) { return /^[0-9]{4,5}$/.test(plz); }

function meinePlz() { try { return localStorage.getItem('plz') || ''; } catch { return ''; } }
function merkePlz(plz) { try { if (plzGueltig(plz)) localStorage.setItem('plz', plz); } catch { /* egal */ } }

/* ---------- Symbole ---------- */

const ICON = {
  'Fliesen & Naturstein': '<rect x="3" y="3" width="8" height="8"/><rect x="13" y="3" width="8" height="8"/><rect x="3" y="13" width="8" height="8"/><rect x="13" y="13" width="8" height="8"/>',
  'Parkett & Laminat': '<path d="M3 6h18M3 12h18M3 18h18M9 6v6M15 12v6M6 18v3M17 3v3"/>',
  'Vinyl & Teppich': '<path d="M4 5h12a4 4 0 0 1 0 8H8a4 4 0 0 0 0 8h12"/>',
  'Farben & Lacke': '<path d="M5 4h11v5H5zM16 6h3v6h-8v3"/><path d="M10 15h2v6h-2z"/>',
  'Tapeten': '<path d="M4 4h12v16H4zM16 6h4M8 8l4 4M8 14l4-4"/>',
  'Holz & Platten': '<path d="M3 8l9-4 9 4-9 4zM3 8v8l9 4 9-4V8"/>',
  'Dämmung & Trockenbau': '<path d="M3 5h18v14H3zM3 9.5c3 0 3 2 6 2s3-2 6-2 3 2 6 2M3 14.5c3 0 3 2 6 2s3-2 6-2 3 2 6 2"/>',
  'Sanitär': '<path d="M7 3v5a5 5 0 0 0 10 0V3M12 13v4M8 21h8"/>',
  'Elektro & Licht': '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.8.8 1 1.5 1 2.5h6c0-1 .2-1.7 1-2.5A6 6 0 0 0 12 3z"/>',
  'Fenster & Türen': '<path d="M5 3h14v18H5zM12 3v18M5 12h14"/>',
  'Sonstiges': '<circle cx="6" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="18" cy="12" r="1.5"/>',
  alle: '<path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z"/>',
};
const icon = (name, cls = 'ico') => `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[name] || ICON.Sonstiges}</svg>`;
const HERZ = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7-4.4-9-8.6C1.7 8.4 3.6 5 7 5c2 0 3.3 1.1 5 3 1.7-1.9 3-3 5-3 3.4 0 5.3 3.4 4 6.4-2 4.2-9 8.6-9 8.6z"/></svg>';

const merkliste = {
  laden() { try { return JSON.parse(localStorage.getItem('merkliste') || '[]'); } catch { return []; } },
  hat(id) { return this.laden().includes(id); },
  umschalten(id) {
    const liste = this.laden();
    const neu = liste.includes(id) ? liste.filter((x) => x !== id) : [id, ...liste].slice(0, 200);
    try { localStorage.setItem('merkliste', JSON.stringify(neu)); } catch { /* egal */ }
    return neu.includes(id);
  },
};

document.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-merken]');
  if (!btn) return;
  e.preventDefault();
  e.stopPropagation();
  const an = merkliste.umschalten(btn.dataset.merken);
  document.querySelectorAll(`[data-merken="${CSS.escape(btn.dataset.merken)}"]`).forEach((b) => {
    b.classList.toggle('an', an);
    b.setAttribute('aria-pressed', String(an));
    const t = b.querySelector('.merken-text'); if (t) t.textContent = an ? 'Gemerkt' : 'Merken';
  });
  toast(an ? 'Zur Merkliste hinzugefügt.' : 'Von der Merkliste entfernt.');
  renderNav();
});

/* ---------- Bilder: verkleinern und Metadaten (GPS) entfernen ---------- */

async function bildVerarbeiten(file, maxSeite = 1600, qualitaet = 0.82) {
  if (!file.type.startsWith('image/')) throw new Error('Bitte nur Bilder hochladen.');
  let quelle;
  try {
    quelle = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    // Fallback für ältere Browser: über ein <img>-Element laden
    const url = URL.createObjectURL(file);
    quelle = await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Dieses Bildformat wird nicht unterstützt. Bitte JPG oder PNG verwenden.'));
      img.src = url;
    }).finally(() => setTimeout(() => URL.revokeObjectURL(url), 0));
  }
  const breite = quelle.naturalWidth || quelle.width;
  const hoehe = quelle.naturalHeight || quelle.height;
  const faktor = Math.min(1, maxSeite / Math.max(breite, hoehe));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(breite * faktor);
  canvas.height = Math.round(hoehe * faktor);
  canvas.getContext('2d').drawImage(quelle, 0, 0, canvas.width, canvas.height);
  quelle.close?.();
  // Ein neu gezeichnetes Canvas enthält keine EXIF-Daten mehr (kein GPS, keine Kameradaten).
  return new Promise((resolve, reject) => canvas.toBlob(
    (b) => (b ? resolve(b) : reject(new Error('Bild konnte nicht verarbeitet werden.'))), 'image/jpeg', qualitaet));
}

const blobZuBase64 = (blob) => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(String(r.result).split(',')[1]);
  r.onerror = reject;
  r.readAsDataURL(blob);
});

/* ---------- Navigation ---------- */

function renderNav() {
  const route = location.hash || '#/';
  const aktiv = (href) => (href === '#/' ? /^#\/?(\?.*)?$/.test(route) : route.startsWith(href));
  const link = (href, text, extra = '') => `<a href="${href}"${aktiv(href) ? ' aria-current="page"' : ''}>${text}${extra}</a>`;
  const zahl = merkliste.laden().length;
  const merkBadge = zahl ? ` <span class="badge grau">${zahl}</span>` : '';
  const badge = state.unread ? ` <span class="badge" aria-label="${state.unread} neue Treffer">${state.unread}</span>` : '';
  nav.innerHTML = state.user ? `
    ${link('#/merkliste', 'Merkliste', merkBadge)}
    ${link('#/suchauftraege', 'Suchaufträge', badge)}
    ${link('#/nachrichten', 'Nachrichten')}
    ${link('#/meine', 'Meine Anzeigen')}
    ${link('#/konto', 'Konto')}
    ${state.admin ? link('#/admin', 'Admin') : ''}
    <a href="#/neu" class="btn btn-small btn-aufgeben">+ Anzeige aufgeben</a>`
    : `${link('#/merkliste', 'Merkliste', merkBadge)}<a href="#/login">Einloggen</a><a href="#/neu" class="btn btn-small btn-aufgeben">+ Anzeige aufgeben</a>`;
  const unten = document.getElementById('unten');
  if (unten) {
    const u = (href, text, svg, extra = '') => `<a href="${href}"${aktiv(href) ? ' aria-current="page"' : ''}>${svg}<span>${text}</span>${extra}</a>`;
    const svg = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
    unten.innerHTML = `
      ${u('#/', 'Suchen', svg('<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>'))}
      ${u('#/merkliste', 'Merkliste', svg('<path d="M12 20s-7-4.4-9-8.6C1.7 8.4 3.6 5 7 5c2 0 3.3 1.1 5 3 1.7-1.9 3-3 5-3 3.4 0 5.3 3.4 4 6.4-2 4.2-9 8.6-9 8.6z"/>'))}
      <a href="#/neu" class="unten-plus" aria-label="Anzeige aufgeben">${svg('<path d="M12 5v14M5 12h14"/>')}</a>
      ${u('#/nachrichten', 'Nachrichten', svg('<path d="M4 5h16v11H8l-4 4z"/>'))}
      ${u(state.user ? '#/konto' : '#/login', state.user ? 'Konto' : 'Login', svg('<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4.5-6 8-6s7 2 8 6"/>'), badge)}`;
  }
}

async function ladeUnread() {
  if (!state.user) { state.unread = 0; return; }
  const { count } = await sb.from('notifications').select('id', { count: 'exact', head: true }).eq('read', false);
  state.unread = count || 0;
}

function abonniereTreffer() {
  state.channels.forEach((c) => sb.removeChannel(c));
  state.channels = [];
  if (!state.user) return;
  const ch = sb.channel('treffer')
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${state.user.id}` },
      async () => { await ladeUnread(); renderNav(); toast('Neuer Treffer für einen deiner Suchaufträge!'); })
    .subscribe();
  state.channels.push(ch);
}

/* ---------- Karten ---------- */

function inseratKarte(l) {
  const bild = l.photo_paths?.[0]
    ? `<img src="${esc(fotoUrl(l.photo_paths[0]))}" alt="" loading="lazy">`
    : '<div class="kein-bild" aria-hidden="true">Kein Foto</div>';
  const status = l.status !== 'aktiv' ? `<span class="tag tag-${esc(l.status)}">${l.status === 'reserviert' ? 'Reserviert' : 'Verkauft'}</span>` : '';
  const details = [l.manufacturer, l.dimensions, l.quantity].filter(Boolean).join(', ');
  return `
    <a class="karte" href="#/inserat/${esc(l.id)}">
      <div class="karte-bild">${bild}${status}
        <button type="button" class="herz${merkliste.hat(l.id) ? ' an' : ''}" data-merken="${esc(l.id)}" aria-pressed="${merkliste.hat(l.id)}" aria-label="Merken">${HERZ}</button>${l.photo_paths?.length > 1 ? `<span class="anzahl">${l.photo_paths.length} Fotos</span>` : ''}</div>
      <div class="karte-text">
        <p class="preis">${esc(fmtPreis(l.price_cents))}</p>
        <h3>${esc(l.title)}</h3>
        ${details ? `<p class="details">${esc(details)}</p>` : ''}
        <p class="ort">${esc(l.plz)}<span>${esc(fmtWann(l.created_at))}</span></p>
      </div>
    </a>`;
}

/* ---------- Seiten ---------- */

async function seiteStart() {
  const p = new URLSearchParams(location.hash.split('?')[1] || '');
  const q = p.get('q') || '';
  const kat = p.get('kat') || '';
  const plz = p.get('plz') || meinePlz();
  const umkreis = p.get('umkreis') || (plz ? 'region' : 'alle');

  render(`
    <section class="suchband">
      <div class="suchband-text">
        <h1>Baumaterial-Reste finden und verkaufen</h1>
        <p>Fliesen, Böden, Farben und mehr – von Privat und Handwerk aus deiner Umgebung.</p>
      </div>
      <form id="suche" class="suchleiste" role="search">
        <label class="sr" for="q">Suchbegriff</label>
        <input id="q" name="q" type="search" placeholder="Was suchst du? z. B. Marazzi Fliese grau" value="${esc(q)}">
        <label class="sr" for="kat">Kategorie</label>
        <select id="kat" name="kat">${optionen(KATEGORIEN, kat, 'Alle Kategorien')}</select>
        <label class="sr" for="plz">Postleitzahl</label>
        <input id="plz" name="plz" inputmode="numeric" maxlength="5" placeholder="PLZ" value="${esc(plz)}">
        <label class="sr" for="umkreis">Umkreis</label>
        <select id="umkreis" name="umkreis">${optionen(UMKREIS, umkreis)}</select>
        <button class="btn btn-suchen" type="submit">Suchen</button>
      </form>
      <div class="foto-suche">
        <label class="foto-btn" for="fotoSuche">Mit Foto suchen</label>
        <input id="fotoSuche" type="file" accept="image/*" hidden>
        <span>Foto vom Etikett oder Karton – Hersteller und Format werden gelesen.</span>
      </div>
    </section>
    <nav class="kategorien" aria-label="Kategorien">
      <a href="#/" class="${!kat ? 'aktiv' : ''}">${icon('alle')}<span>Alle</span></a>
      ${KATEGORIEN.map((k) => `<a href="#/?kat=${encodeURIComponent(k)}" class="${k === kat ? 'aktiv' : ''}">${icon(k)}<span>${esc(k)}</span></a>`).join('')}
    </nav>
    ${!q && !kat ? `<section class="so-gehts" aria-labelledby="so-gehts-titel">
      <h2 id="so-gehts-titel">So funktioniert Resterl</h2>
      <ol>
        <li><b>Foto machen</b><span>Fotografiere Etikett oder Karton. Hersteller, Format und Farbe werden automatisch gelesen – kostenlos, direkt auf deinem Gerät.</span></li>
        <li><b>Suchen oder inserieren</b><span>Finde genau dein Material nach – oder stell deine Reste kostenlos online.</span></li>
        <li><b>Benachrichtigt werden</b><span>Nichts dabei? Speichere einen Suchauftrag und wir melden uns, sobald es auftaucht.</span></li>
      </ol>
      <a class="btn" href="#/neu">Kostenlos Anzeige aufgeben</a>
    </section>` : ''}
    <section class="liste">
      <div class="liste-kopf">
        <h2>${q || kat ? `Ergebnisse${kat && !q ? ` in ${esc(kat)}` : ''}` : 'Neueste Anzeigen'}<span id="anzahl" class="anzahl-text"></span></h2>
        <div class="filter">
          <label class="check klein"><input type="checkbox" id="gratis" ${p.get('gratis') ? 'checked' : ''}> Nur zu verschenken</label>
          <label class="sr" for="sort">Sortieren</label>
          <select id="sort">${optionen([{ value: 'neu', label: 'Neueste zuerst' }, { value: 'preis_auf', label: 'Preis aufsteigend' }, { value: 'preis_ab', label: 'Preis absteigend' }], p.get('sort') || 'neu')}</select>
          ${q ? '<button class="btn btn-ghost btn-small" id="alsSuchauftrag">Suchauftrag speichern</button>' : ''}
        </div>
      </div>
      <div id="ergebnisse" class="raster"><p class="loading">Lädt …</p></div>
    </section>`);

  const setzeParam = (key, value) => {
    const neu = new URLSearchParams(location.hash.split('?')[1] || '');
    if (value) neu.set(key, value); else neu.delete(key);
    location.hash = `#/?${neu.toString()}`;
  };
  document.getElementById('sort').addEventListener('change', (e) => setzeParam('sort', e.target.value === 'neu' ? '' : e.target.value));
  document.getElementById('gratis').addEventListener('change', (e) => setzeParam('gratis', e.target.checked ? '1' : ''));

  document.getElementById('suche').addEventListener('submit', (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const neu = new URLSearchParams();
    for (const k of ['q', 'kat', 'plz', 'umkreis']) { const v = String(f.get(k) || '').trim(); if (v) neu.set(k, v); }
    for (const k of ['sort', 'gratis']) if (p.get(k)) neu.set(k, p.get(k));
    const plzWert = neu.get('plz');
    if (plzWert && !plzGueltig(plzWert)) { toast('Die Postleitzahl braucht 4 oder 5 Ziffern.', 'error'); return; }
    if (plzWert) merkePlz(plzWert);
    location.hash = `#/?${neu.toString()}`;
  });

  document.getElementById('fotoSuche').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const label = document.querySelector('label[for="fotoSuche"]');
    label.textContent = 'Foto wird erkannt …';
    label.classList.add('laedt');
    try {
      const daten = await erkenne(file, (txt) => { label.textContent = txt; });
      if (daten.lokal && !daten.manufacturer && !daten.dimensions) {
        throw new Error('Auf dem Foto wurde kein lesbares Etikett gefunden. Fotografiere am besten Karton oder Etikett mit Hersteller und Format.');
      }
      const begriffe = daten.lokal
        ? [daten.manufacturer, daten.dimensions].filter(Boolean).join(' ')
        : ([daten.manufacturer, daten.series, daten.color, daten.dimensions].filter(Boolean).join(' ') || daten.title);
      const neu = new URLSearchParams({ q: begriffe });
      if (daten.category && daten.category !== 'Sonstiges') neu.set('kat', daten.category);
      const plzWert = document.getElementById('plz').value.trim();
      if (plzGueltig(plzWert)) { neu.set('plz', plzWert); neu.set('umkreis', document.getElementById('umkreis').value); }
      location.hash = `#/?${neu.toString()}`;
    } catch (err) { fehler(err, err.message); }
    label.textContent = 'Mit Foto suchen';
    label.classList.remove('laedt');
    e.target.value = '';
  });

  document.getElementById('alsSuchauftrag')?.addEventListener('click', () => {
    if (brauchtLogin()) return;
    sucheSpeichernDialog({ query: q, category: kat, plz, scope: umkreis });
  });

  const { data, error } = await sb.rpc('search_listings', {
    q: q || null,
    p_plz: plzGueltig(plz) && (q || kat || p.get('plz')) ? plz : null,
    p_scope: umkreis,
    p_category: kat || null,
  });
  const box = document.getElementById('ergebnisse');
  if (!box) return;
  if (error) { box.innerHTML = '<p class="leer">Die Suche hat nicht geklappt. Bitte lade die Seite neu.</p>'; console.error(error); return; }
  let liste = data;
  if (p.get('gratis')) liste = liste.filter((l) => l.price_cents === 0);
  const preis = (l) => (l.price_cents === null ? Infinity : l.price_cents);
  if (p.get('sort') === 'preis_auf') liste = [...liste].sort((a, b) => preis(a) - preis(b));
  if (p.get('sort') === 'preis_ab') liste = [...liste].sort((a, b) => (b.price_cents ?? -1) - (a.price_cents ?? -1));
  if (!liste.length) {
    box.innerHTML = `<div class="leer">
      <div class="leer-bild" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
      <p><b>${q ? 'Dazu gibt es gerade kein Angebot.' : kat ? `In „${esc(kat)}“ gibt es noch keine Anzeigen.` : 'Noch keine Anzeigen – sei die oder der Erste!'}</b></p>
      <p>${q ? 'Lass dich benachrichtigen, sobald jemand dieses Material einstellt.' : 'Hast du Fliesen, Farbe oder Boden übrig? Stell sie in 2 Minuten online.'}</p>
      <div class="aktionen mitte">${q ? '<button class="btn" id="leerSuchauftrag">Suchauftrag speichern</button>' : '<a class="btn" href="#/neu">Anzeige aufgeben</a>'}</div>
    </div>`;
    document.getElementById('leerSuchauftrag')?.addEventListener('click', () => {
      if (brauchtLogin()) return;
      sucheSpeichernDialog({ query: q, category: kat, plz, scope: umkreis });
    });
    return;
  }
  box.innerHTML = liste.map(inseratKarte).join('');
  const zahl = document.getElementById('anzahl');
  if (zahl) zahl.textContent = ` (${liste.length})`;
}

const STATUS_TEXT = {
  'loading tesseract core': 'Texterkennung wird geladen (nur beim ersten Mal) …',
  'initializing tesseract': 'Texterkennung wird gestartet …',
  'loading language traineddata': 'Sprachdaten werden geladen …',
  'initializing api': 'Texterkennung wird gestartet …',
  'recognizing text': 'Text auf dem Foto wird gelesen …',
};

// Erst den Server fragen (falls dort eine KI eingerichtet ist), sonst kostenlos im Browser erkennen.
async function erkenne(file, onStatus = () => {}) {
  const blob = await bildVerarbeiten(file, 1024, 0.8);
  const { data: { session } } = await sb.auth.getSession();
  if (session) {
    onStatus('Foto wird erkannt …');
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 20000);
    try {
      const res = await fetch(`${SUPABASE_URL}/functions/v1/erkennen`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}`, apikey: SUPABASE_KEY },
        body: JSON.stringify({ image: await blobZuBase64(blob), mediaType: 'image/jpeg' }),
        signal: ctrl.signal,
      });
      if (res.ok) return await res.json();
    } catch { /* Server-KI nicht erreichbar – weiter mit der Browser-Erkennung */ } finally { clearTimeout(timer); }
  }
  const { lokalErkennen } = await import('./ocr.js?v=14');
  return lokalErkennen(blob, (status, prog) => {
    const text = STATUS_TEXT[status];
    if (text) onStatus(prog && status === 'recognizing text' ? `${text} ${Math.round(prog * 100)} %` : text);
  });
}

function sucheSpeichernDialog(vorlage = {}) {
  modal.innerHTML = `
    <form method="dialog" id="suchForm" class="dialog">
      <h2>Suchauftrag speichern</h2>
      <p class="hinweis">Sobald jemand passendes Material einstellt, bekommst du einen Treffer.</p>
      <label>Was suchst du?<input name="query" required minlength="2" maxlength="200" value="${esc(vorlage.query || '')}" placeholder="z. B. Marazzi Mystone grau"></label>
      <label>Kategorie<select name="category">${optionen(KATEGORIEN, vorlage.category || '', 'Egal')}</select></label>
      <div class="zwei">
        <label>Deine PLZ<input name="plz" required inputmode="numeric" pattern="[0-9]{4,5}" maxlength="5" value="${esc(vorlage.plz || meinePlz())}"></label>
        <label>Umkreis<select name="scope">${optionen(UMKREIS, vorlage.scope || 'region')}</select></label>
      </div>
      <div class="aktionen">
        <button type="button" class="btn btn-ghost" value="cancel" id="abbrechen">Abbrechen</button>
        <button class="btn" type="submit">Speichern</button>
      </div>
    </form>`;
  modal.showModal();
  document.getElementById('abbrechen').onclick = () => modal.close();
  document.getElementById('suchForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const plz = String(f.get('plz')).trim();
    if (!plzGueltig(plz)) { toast('Die Postleitzahl braucht 4 oder 5 Ziffern.', 'error'); return; }
    const btn = e.target.querySelector('[type=submit]');
    busy(btn, true);
    const { error } = await sb.from('searches').insert({
      user_id: state.user.id,
      query: String(f.get('query')).trim(),
      category: f.get('category') || null,
      plz,
      scope: f.get('scope'),
    });
    busy(btn, false);
    if (error) return fehler(error);
    merkePlz(plz);
    modal.close();
    toast('Suchauftrag gespeichert.');
    if (location.hash.startsWith('#/suchauftraege')) router();
  });
}

async function seiteInserat(id) {
  const { data: l, error } = await sb.from('listings').select('*, profiles(display_name)').eq('id', id).maybeSingle();
  if (error || !l) { render('<p class="leer">Dieses Inserat gibt es nicht mehr.</p>'); return; }
  const meins = state.user?.id === l.user_id;
  const fotos = l.photo_paths.length
    ? `<img id="hauptbild" src="${esc(fotoUrl(l.photo_paths[0]))}" alt="Foto 1 von ${esc(l.title)}">
       ${l.photo_paths.length > 1 ? `<div class="thumbs">${l.photo_paths.map((p, i) => `<button type="button" data-bild="${esc(fotoUrl(p))}" class="${i === 0 ? 'aktiv' : ''}" aria-label="Foto ${i + 1} anzeigen"><img src="${esc(fotoUrl(p))}" alt=""></button>`).join('')}</div>` : ''}`
    : '<div class="kein-bild gross">Kein Foto</div>';
  const gemerkt = merkliste.hat(l.id);
  const zeile = (k, v) => (v ? `<tr><th>${k}</th><td>${esc(v)}</td></tr>` : '');

  render(`
    <nav class="krumen" aria-label="Brotkrümel"><a href="#/">Startseite</a><span>›</span><a href="#/?kat=${encodeURIComponent(l.category)}">${esc(l.category)}</a><span>›</span><span>${esc(l.title)}</span></nav>
    <article class="detail">
      <div class="galerie">${fotos}</div>
      <div class="detail-info">
        <p class="kat">${esc(l.category)}</p>
        ${l.status !== 'aktiv' ? `<span class="tag tag-${esc(l.status)}">${esc(l.status)}</span>` : ''}
        <h1>${esc(l.title)}</h1>
        <div class="mini-aktionen">
          <button type="button" class="link-btn merken${gemerkt ? ' an' : ''}" data-merken="${esc(l.id)}" aria-pressed="${gemerkt}">${HERZ}<span class="merken-text">${gemerkt ? 'Gemerkt' : 'Merken'}</span></button>
          <button type="button" class="link-btn" id="teilen">Teilen</button>
        </div>
        <p class="preis gross">${esc(fmtPreis(l.price_cents))}</p>
        <table class="daten">
          ${zeile('Hersteller', l.manufacturer)}${zeile('Serie', l.series)}${zeile('Farbe', l.color)}
          ${zeile('Format', l.dimensions)}${zeile('Menge', l.quantity)}${zeile('Abholung', `PLZ ${l.plz}`)}
        </table>
        ${l.description ? `<p class="beschreibung">${esc(l.description)}</p>` : ''}
        <div class="anbieter-box">
          <span class="avatar" aria-hidden="true">${esc((l.profiles?.display_name || 'N').trim().charAt(0).toUpperCase())}</span>
          <div><b>${esc(l.profiles?.display_name || 'Nutzer')}</b>
          <span class="meta">${l.seller_type === 'gewerblich' ? 'Gewerblicher Anbieter' : 'Privatperson'} · Anzeige vom ${esc(fmtDatum(l.created_at))}</span></div>
        </div>
        <p class="hinweis">${l.seller_type === 'gewerblich'
          ? 'Gewerblicher Anbieter: Es gelten die Verbraucherrechte, z. B. das Rücktrittsrecht bei Fernabsatz.'
          : 'Privatverkauf: Kein gesetzliches Rücktrittsrecht, in der Regel ohne Gewährleistung.'}</p>
        <div class="aktionen">
          ${meins ? `
            <p class="ablauf-info${tageBis(l.expires_at) <= 14 ? ' bald' : ''}">${esc(ablaufText(l))}
              <button type="button" class="link-btn" id="verlaengern">Verlängern</button></p>
            <a class="btn" href="#/bearbeiten/${esc(l.id)}">Bearbeiten</a>
            <select id="status" aria-label="Status ändern">${optionen([
              { value: 'aktiv', label: 'Aktiv' }, { value: 'reserviert', label: 'Reserviert' }, { value: 'verkauft', label: 'Verkauft' }], l.status)}</select>
            <button class="btn btn-danger" id="loeschen">Löschen</button>`
          : `
            <button class="btn" id="kontakt" ${l.status === 'verkauft' ? 'disabled' : ''}>Nachricht schreiben</button>
            <button class="btn btn-ghost" id="kaufen" ${l.status !== 'aktiv' ? 'disabled' : ''}>Kaufanfrage senden</button>
            <button class="btn btn-ghost btn-small" id="melden">Anzeige melden</button>`}
        </div>
      </div>
    </article>`);

  document.querySelector('.thumbs')?.addEventListener('click', (e) => {
    const b = e.target.closest('[data-bild]');
    if (!b) return;
    document.getElementById('hauptbild').src = b.dataset.bild;
    document.querySelectorAll('.thumbs button').forEach((x) => x.classList.toggle('aktiv', x === b));
  });
  document.getElementById('teilen').addEventListener('click', async () => {
    const url = location.href;
    try {
      if (navigator.share) await navigator.share({ title: l.title, url });
      else { await navigator.clipboard.writeText(url); toast('Link kopiert.'); }
    } catch { /* abgebrochen */ }
  });

  if (meins) {
    document.getElementById('verlaengern').addEventListener('click', async () => { if (await verlaengern(l.id)) router(); });
    document.getElementById('status').addEventListener('change', async (e) => {
      const { error: err } = await sb.from('listings').update({ status: e.target.value }).eq('id', l.id);
      if (err) return fehler(err);
      toast('Status geändert.');
    });
    document.getElementById('loeschen').addEventListener('click', async () => {
      if (!confirm('Inserat wirklich löschen? Das lässt sich nicht rückgängig machen.')) return;
      const echte = l.photo_paths;
      if (echte.length) await sb.storage.from('fotos').remove(echte);
      const { error: err } = await sb.from('listings').delete().eq('id', l.id);
      if (err) return fehler(err);
      toast('Inserat gelöscht.');
      location.hash = '#/meine';
    });
  } else {
    const zumChat = async (mitAngebot) => {
      if (brauchtLogin()) return;
      const { data: vorhanden } = await sb.from('conversations').select('id')
        .eq('listing_id', l.id).eq('buyer_id', state.user.id).maybeSingle();
      let cid = vorhanden?.id;
      if (!cid) {
        const { data: neu, error: err } = await sb.from('conversations')
          .insert({ listing_id: l.id, buyer_id: state.user.id, seller_id: l.user_id }).select('id').single();
        if (err) return fehler(err);
        cid = neu.id;
      }
      if (mitAngebot) sessionStorage.setItem('angebotOeffnen', cid);
      location.hash = `#/chat/${cid}`;
    };
    document.getElementById('kaufen').addEventListener('click', () => zumChat(true));
    document.getElementById('kontakt').addEventListener('click', async () => {
      if (brauchtLogin()) return;
      const { data: vorhanden } = await sb.from('conversations').select('id')
        .eq('listing_id', l.id).eq('buyer_id', state.user.id).maybeSingle();
      if (vorhanden) { location.hash = `#/chat/${vorhanden.id}`; return; }
      const { data: neu, error: err } = await sb.from('conversations')
        .insert({ listing_id: l.id, buyer_id: state.user.id, seller_id: l.user_id }).select('id').single();
      if (err) return fehler(err);
      location.hash = `#/chat/${neu.id}`;
    });
    document.getElementById('melden').addEventListener('click', () => {
      if (brauchtLogin()) return;
      meldenDialog(l.id);
    });
  }
}

function meldenDialog(listingId) {
  modal.innerHTML = `
    <form id="meldeForm" class="dialog">
      <h2>Inserat melden</h2>
      <p class="hinweis">Wir prüfen jede Meldung und entfernen rechtswidrige Inserate.</p>
      <label>Grund<select name="reason" required>
        <option value="rechtswidrig">Rechtswidriges Angebot</option>
        <option value="gefaehrlich">Gefährlicher Stoff (z. B. Asbest)</option>
        <option value="betrug">Verdacht auf Betrug</option>
        <option value="falsche_angaben">Falsche Angaben</option>
        <option value="sonstiges">Sonstiges</option>
      </select></label>
      <label>Details (freiwillig)<textarea name="details" maxlength="1000" rows="4"></textarea></label>
      <div class="aktionen">
        <button type="button" class="btn btn-ghost" id="abbrechen">Abbrechen</button>
        <button class="btn" type="submit">Meldung senden</button>
      </div>
    </form>`;
  modal.showModal();
  document.getElementById('abbrechen').onclick = () => modal.close();
  document.getElementById('meldeForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const { error } = await sb.from('reports').insert({
      listing_id: listingId, reporter_id: state.user.id,
      reason: f.get('reason'), details: String(f.get('details') || '').trim() || null,
    });
    modal.close();
    if (error?.code === '23505') return toast('Du hast dieses Inserat schon gemeldet.');
    if (error) return fehler(error);
    toast('Danke! Deine Meldung ist eingegangen.');
  });
}

async function seiteFormular(id) {
  if (brauchtLogin()) return;
  let l = { title: '', category: '', manufacturer: '', series: '', color: '', dimensions: '', quantity: '',
    price_cents: null, description: '', plz: meinePlz(), seller_type: 'privat', photo_paths: [] };
  if (id) {
    const { data, error } = await sb.from('listings').select('*').eq('id', id).maybeSingle();
    if (error || !data || data.user_id !== state.user.id) { render('<p class="leer">Dieses Inserat kannst du nicht bearbeiten.</p>'); return; }
    l = data;
  }
  const preisText = l.price_cents === null ? '' : (l.price_cents / 100).toFixed(2).replace('.', ',');
  // vorhandene Fotos (Pfade) und neue Fotos (Blobs)
  const fotos = l.photo_paths.map((p) => ({ path: p }));
  const entfernt = [];

  render(`
    <section class="formular">
      <h1>${id ? 'Anzeige bearbeiten' : 'Anzeige aufgeben'}</h1>
      <form id="inserat" novalidate>
        <fieldset>
          <legend>Fotos (bis zu 5)</legend>
          <p class="hinweis">Am besten mit Etikett oder Packung im Bild. Standortdaten werden beim Hochladen entfernt.
            Achte darauf, dass keine Personen oder Adressen zu sehen sind.</p>
          <div id="fotoliste" class="fotoliste"></div>
          <label class="btn btn-ghost" for="fotoInput">Foto hinzufügen</label>
          <input id="fotoInput" type="file" accept="image/*" multiple hidden>
          <button type="button" class="btn btn-ghost" id="kiBtn" hidden>Angaben aus Foto übernehmen</button>
          <p id="kiStatus" class="hinweis" aria-live="polite"></p>
        </fieldset>
        <label>Titel *<input name="title" required minlength="3" maxlength="120" value="${esc(l.title)}" placeholder="z. B. Feinsteinzeug 60 × 60 grau matt"></label>
        <div class="zwei">
          <label>Kategorie *<select name="category" required>${optionen(KATEGORIEN, l.category, 'Bitte wählen')}</select></label>
          <label>Hersteller<input name="manufacturer" maxlength="80" value="${esc(l.manufacturer)}"></label>
        </div>
        <div class="zwei">
          <label>Serie / Produktname<input name="series" maxlength="80" value="${esc(l.series)}"></label>
          <label>Farbe / Farbton<input name="color" maxlength="80" value="${esc(l.color)}"></label>
        </div>
        <div class="zwei">
          <label>Format / Maße<input name="dimensions" maxlength="80" value="${esc(l.dimensions)}" placeholder="z. B. 60 x 60 cm"></label>
          <label>Menge *<input name="quantity" required maxlength="80" value="${esc(l.quantity)}" placeholder="z. B. 3 Pakete, 4,3 m²"></label>
        </div>
        <div class="zwei">
          <label>Preis in €<input name="price" inputmode="decimal" value="${esc(preisText)}" placeholder="leer = auf Anfrage, 0 = verschenken"></label>
          <label>Abhol-PLZ *<input name="plz" required inputmode="numeric" maxlength="5" value="${esc(l.plz)}"></label>
        </div>
        <label>Beschreibung<textarea name="description" maxlength="2000" rows="4" placeholder="Zustand, Charge, Abholzeiten …">${esc(l.description)}</textarea></label>
        <fieldset class="radios">
          <legend>Du verkaufst als</legend>
          <label><input type="radio" name="seller_type" value="privat" ${l.seller_type === 'privat' ? 'checked' : ''}> Privatperson</label>
          <label><input type="radio" name="seller_type" value="gewerblich" ${l.seller_type === 'gewerblich' ? 'checked' : ''}> Unternehmen</label>
        </fieldset>
        <label class="check"><input type="checkbox" name="erlaubt" required ${id ? 'checked' : ''}>
          Das Material ist frei von verbotenen oder gefährlichen Stoffen (z. B. Asbest) und ich darf es verkaufen.</label>
        <div class="aktionen">
          <a class="btn btn-ghost" href="${id ? `#/inserat/${esc(id)}` : '#/'}">Abbrechen</a>
          <button class="btn" type="submit">${id ? 'Speichern' : 'Anzeige veröffentlichen'}</button>
        </div>
      </form>
    </section>`);

  const liste = document.getElementById('fotoliste');
  const kiBtn = document.getElementById('kiBtn');
  const zeigeFotos = () => {
    liste.innerHTML = fotos.map((f, i) => `
      <figure><img src="${esc(f.path ? fotoUrl(f.path) : f.url)}" alt="Foto ${i + 1}">
      <button type="button" class="weg" data-i="${i}" aria-label="Foto ${i + 1} entfernen">✕</button></figure>`).join('');
    kiBtn.hidden = !fotos.some((f) => f.blob);
  };
  zeigeFotos();
  liste.addEventListener('click', (e) => {
    const i = e.target.dataset?.i;
    if (i === undefined) return;
    const [weg] = fotos.splice(Number(i), 1);
    if (weg.path) entfernt.push(weg.path);
    if (weg.url) URL.revokeObjectURL(weg.url);
    zeigeFotos();
  });

  document.getElementById('fotoInput').addEventListener('change', async (e) => {
    const dateien = [...(e.target.files || [])];
    e.target.value = '';
    for (const file of dateien) {
      if (fotos.length >= 5) { toast('Maximal 5 Fotos.', 'error'); break; }
      try {
        const blob = await bildVerarbeiten(file);
        fotos.push({ blob, url: URL.createObjectURL(blob), original: file });
      } catch (err) { fehler(err, err.message); }
    }
    zeigeFotos();
  });

  kiBtn.addEventListener('click', async () => {
    const erstes = fotos.find((f) => f.blob);
    if (!erstes) return;
    const status = document.getElementById('kiStatus');
    busy(kiBtn, true);
    status.textContent = 'Foto wird erkannt …';
    try {
      const d = await erkenne(erstes.original || erstes.blob, (txt) => { status.textContent = txt; });
      const form = document.getElementById('inserat');
      for (const k of ['title', 'manufacturer', 'series', 'color', 'dimensions']) {
        if (d[k] && !form.elements[k].value.trim()) form.elements[k].value = d[k];
      }
      if (d.category && !form.elements.category.value && (!d.lokal || d.category !== 'Sonstiges')) form.elements.category.value = d.category;
      if (d.menge && !form.elements.quantity.value.trim()) form.elements.quantity.value = d.menge;
      status.textContent = d.lokal
        ? (d.manufacturer || d.dimensions
          ? 'Vom Etikett übernommen. Bitte prüfe und ergänze die Angaben.'
          : 'Kein lesbares Etikett gefunden – nur die Farbe wurde übernommen. Bitte trag die übrigen Angaben von Hand ein.')
        : `Erkannt (Sicherheit: ${d.confidence}). Bitte prüfe die Angaben.`;
    } catch (err) {
      status.textContent = err.message;
    }
    busy(kiBtn, false);
  });

  document.getElementById('inserat').addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.target;
    const f = new FormData(form);
    const wert = (k) => String(f.get(k) || '').trim();
    if (!form.checkValidity()) { form.reportValidity(); return; }
    const plz = wert('plz');
    if (!plzGueltig(plz)) { toast('Die Postleitzahl braucht 4 oder 5 Ziffern.', 'error'); return; }
    let price_cents = null;
    if (wert('price') !== '') {
      const zahl = Number(wert('price').replace(/\s|€/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'));
      if (!Number.isFinite(zahl) || zahl < 0 || zahl > 100000) { toast('Bitte einen gültigen Preis eingeben.', 'error'); return; }
      price_cents = Math.round(zahl * 100);
    }
    const btn = form.querySelector('[type=submit]');
    busy(btn, true);
    try {
      const pfade = [];
      for (const foto of fotos) {
        if (foto.path) { pfade.push(foto.path); continue; }
        const path = `${state.user.id}/${crypto.randomUUID()}.jpg`;
        const { error } = await sb.storage.from('fotos').upload(path, foto.blob, { contentType: 'image/jpeg' });
        if (error) throw error;
        pfade.push(path);
      }
      const daten = {
        title: wert('title'), category: wert('category'), manufacturer: wert('manufacturer') || null,
        series: wert('series') || null, color: wert('color') || null, dimensions: wert('dimensions') || null,
        quantity: wert('quantity'), price_cents, description: wert('description') || null, plz,
        seller_type: wert('seller_type') || 'privat', photo_paths: pfade,
      };
      let ergebnis;
      if (id) ergebnis = await sb.from('listings').update(daten).eq('id', id).select('id').single();
      else ergebnis = await sb.from('listings').insert({ ...daten, user_id: state.user.id }).select('id').single();
      if (ergebnis.error) throw ergebnis.error;
      const zuLoeschen = entfernt;
      if (zuLoeschen.length) await sb.storage.from('fotos').remove(zuLoeschen);
      merkePlz(plz);
      toast(id ? 'Gespeichert.' : 'Dein Inserat ist online.');
      location.hash = `#/inserat/${ergebnis.data.id}`;
    } catch (err) {
      fehler(err);
      busy(btn, false);
    }
  });
}

async function seiteAdmin() {
  if (brauchtLogin()) return;
  if (!state.admin) { render('<p class="leer">Dieser Bereich ist nur für Administratoren.</p>'); return; }
  render(`
    <h1>Admin</h1>
    <h2>Gemeldete Anzeigen</h2>
    <div id="meldungen"><p class="loading">Lädt …</p></div>
    <h2>Gesperrte Nutzer</h2>
    <div id="gesperrte"><p class="loading">Lädt …</p></div>`);

  const grundText = { rechtswidrig: 'Rechtswidriges Angebot', gefaehrlich: 'Gefährlicher Stoff', betrug: 'Verdacht auf Betrug', falsche_angaben: 'Falsche Angaben', sonstiges: 'Sonstiges' };
  const [{ data: reports, error }, { data: gesperrte }] = await Promise.all([
    sb.from('reports').select('id, reason, details, created_at, listing_id, listings(id, title, user_id, photo_paths, profiles(display_name, gesperrt))').order('created_at', { ascending: false }),
    sb.rpc('admin_gesperrte'),
  ]);
  const mBox = document.getElementById('meldungen');
  const gBox = document.getElementById('gesperrte');
  if (!mBox) return;
  if (error) { mBox.innerHTML = '<p class="leer">Meldungen konnten nicht geladen werden.</p>'; console.error(error); return; }

  const gruppen = new Map();
  for (const r of reports || []) {
    if (!r.listings) continue;
    if (!gruppen.has(r.listing_id)) gruppen.set(r.listing_id, { listing: r.listings, meldungen: [] });
    gruppen.get(r.listing_id).meldungen.push(r);
  }
  mBox.innerHTML = gruppen.size ? `<ul class="admin-liste">${[...gruppen.values()].map(({ listing: l, meldungen }) => `
    <li>
      <div class="admin-kopf">
        ${l.photo_paths?.[0] ? `<img src="${esc(fotoUrl(l.photo_paths[0]))}" alt="">` : '<span class="kein-bild klein"></span>'}
        <div><a href="#/inserat/${esc(l.id)}"><b>${esc(l.title)}</b></a>
          <span class="meta">von ${esc(l.profiles?.display_name || 'Nutzer')}${l.profiles?.gesperrt ? ' (gesperrt)' : ''} · ${meldungen.length} Meldung${meldungen.length > 1 ? 'en' : ''}</span></div>
      </div>
      <ul class="gruende">${meldungen.map((m) => `<li><b>${esc(grundText[m.reason] || m.reason)}</b> <span class="meta">${esc(fmtZeit(m.created_at))}</span>${m.details ? `<p>${esc(m.details)}</p>` : ''}</li>`).join('')}</ul>
      <div class="aktionen">
        <button class="btn btn-danger btn-small" data-entfernen="${esc(l.id)}" data-titel="${esc(l.title)}">Anzeige entfernen</button>
        <button class="btn btn-ghost btn-small" data-verwerfen="${esc(l.id)}">Meldungen verwerfen</button>
        ${l.profiles?.gesperrt ? '' : `<button class="btn btn-ghost btn-small" data-sperren="${esc(l.user_id)}">Anbieter sperren</button>`}
      </div>
    </li>`).join('')}</ul>` : '<p class="leer">Keine offenen Meldungen.</p>';

  gBox.innerHTML = gesperrte?.length ? `<ul class="suchliste">${gesperrte.map((g) => `
    <li><div><b>${esc(g.display_name)}</b><span class="meta">Mitglied seit ${esc(fmtDatum(g.created_at))}</span></div>
    <button class="btn btn-ghost btn-small" data-entsperren="${esc(g.id)}">Entsperren</button></li>`).join('')}</ul>`
    : '<p class="leer">Niemand ist gesperrt.</p>';

  const klick = async (e) => {
    const t = e.target;
    if (t.dataset.entfernen) {
      modal.innerHTML = `<form id="entfernenForm" class="dialog">
        <h2>Anzeige entfernen</h2>
        <p><b>${esc(t.dataset.titel)}</b></p>
        <label>Begründung (bekommt der Anbieter zu sehen)
          <textarea name="grund" required maxlength="1000" rows="4" placeholder="z. B. Das Angebot enthält Asbest und darf nicht verkauft werden (Punkt 3 der Nutzungsbedingungen)."></textarea></label>
        <div class="aktionen"><button type="button" class="btn btn-ghost" id="abbrechen">Abbrechen</button><button class="btn btn-danger" type="submit">Endgültig entfernen</button></div>
      </form>`;
      modal.showModal();
      document.getElementById('abbrechen').onclick = () => modal.close();
      document.getElementById('entfernenForm').addEventListener('submit', async (ev) => {
        ev.preventDefault();
        const grund = String(new FormData(ev.target).get('grund')).trim();
        const { error: err } = await sb.rpc('admin_anzeige_entfernen', { p_id: t.dataset.entfernen, p_grund: grund });
        if (err) return fehler(err);
        modal.close(); toast('Anzeige entfernt, Anbieter wurde informiert.'); router();
      });
    } else if (t.dataset.verwerfen) {
      if (!confirm('Alle Meldungen zu dieser Anzeige verwerfen? Die Anzeige bleibt online.')) return;
      const { error: err } = await sb.from('reports').delete().eq('listing_id', t.dataset.verwerfen);
      if (err) return fehler(err);
      toast('Meldungen verworfen.'); router();
    } else if (t.dataset.sperren || t.dataset.entsperren) {
      const sperren = Boolean(t.dataset.sperren);
      if (sperren && !confirm('Anbieter sperren? Er kann dann keine Anzeigen mehr aufgeben und keine Nachrichten senden.')) return;
      const { error: err } = await sb.rpc('admin_sperren', { p_user: t.dataset.sperren || t.dataset.entsperren, p_sperren: sperren });
      if (err) return fehler(err);
      toast(sperren ? 'Nutzer gesperrt.' : 'Nutzer entsperrt.'); router();
    }
  };
  app.addEventListener('click', klick);
  aufraeumen = () => app.removeEventListener('click', klick);
}

async function seiteMerkliste() {
  const ids = merkliste.laden();
  render('<h1>Merkliste</h1><div id="liste" class="raster"><p class="loading">Lädt …</p></div>');
  const box = document.getElementById('liste');
  if (!ids.length) {
    box.innerHTML = '<div class="leer"><p><b>Noch nichts gemerkt.</b></p><p>Tippe bei einer Anzeige auf das Herz, um sie hier zu sammeln.</p><a class="btn" href="#/">Anzeigen ansehen</a></div>';
    return;
  }
  const { data, error } = await sb.from('listings').select('*').in('id', ids);
  if (error) { box.innerHTML = '<p class="leer">Konnte nicht geladen werden.</p>'; return; }
  const sortiert = ids.map((id) => data.find((l) => l.id === id)).filter(Boolean);
  box.innerHTML = sortiert.length ? sortiert.map(inseratKarte).join('')
    : '<div class="leer"><p>Die gemerkten Anzeigen gibt es nicht mehr.</p></div>';
}

async function seiteMeine() {
  if (brauchtLogin()) return;
  render(`<div class="liste-kopf"><h1>Meine Anzeigen</h1><a class="btn" href="#/neu">+ Anzeige aufgeben</a></div>
    <p class="hinweis">Anzeigen sind 60 Tage online. Danach verschwinden sie automatisch aus der Suche – mit „Verlängern“ holst du sie zurück.</p>
    <div id="liste" class="raster"><p class="loading">Lädt …</p></div>`);
  const { data, error } = await sb.from('listings').select('*').eq('user_id', state.user.id).order('created_at', { ascending: false });
  const box = document.getElementById('liste');
  if (error) { box.innerHTML = '<p class="leer">Konnte nicht geladen werden.</p>'; return; }
  if (!data.length) {
    box.innerHTML = '<div class="leer"><p><b>Du hast noch keine Anzeigen.</b></p><a class="btn" href="#/neu">Erste Anzeige aufgeben</a></div>';
    return;
  }
  box.innerHTML = data.map((l) => {
    const t = tageBis(l.expires_at);
    const klasse = t <= 0 ? 'ablauf abgelaufen' : t <= 14 ? 'ablauf bald' : 'ablauf';
    return `<div class="meine${t <= 0 ? ' ist-abgelaufen' : ''}">${inseratKarte(l)}
      <div class="${klasse}"><span>${esc(ablaufText(l))}</span>
      ${t <= 14 ? `<button type="button" class="btn btn-small" data-verlaengern="${esc(l.id)}">Verlängern</button>` : ''}</div></div>`;
  }).join('');
  box.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-verlaengern]');
    if (!b) return;
    busy(b, true);
    if (await verlaengern(b.dataset.verlaengern)) router(); else busy(b, false);
  });
}

async function seiteSuchauftraege() {
  if (brauchtLogin()) return;
  render(`
    <div class="liste-kopf"><h1>Suchaufträge</h1><button class="btn" id="neuSuche">Suchauftrag anlegen</button></div>
    <h2>Treffer</h2><div id="treffer" class="raster"><p class="loading">Lädt …</p></div>
    <h2>Deine Suchaufträge</h2><div id="suchen"><p class="loading">Lädt …</p></div>`);
  document.getElementById('neuSuche').onclick = () => sucheSpeichernDialog();

  const [{ data: treffer }, { data: suchen }] = await Promise.all([
    sb.from('notifications').select('id, read, created_at, listings(*)').order('created_at', { ascending: false }).limit(60),
    sb.from('searches').select('*').order('created_at', { ascending: false }),
  ]);
  const tBox = document.getElementById('treffer');
  const sBox = document.getElementById('suchen');
  if (!tBox) return;
  const gueltig = (treffer || []).filter((t) => t.listings);
  tBox.innerHTML = gueltig.length
    ? gueltig.map((t) => `<div class="treffer${t.read ? '' : ' neu'}">${!t.read ? '<span class="neu-label">Neu</span>' : ''}${inseratKarte(t.listings)}</div>`).join('')
    : '<p class="leer">Noch keine Treffer. Wir melden uns, sobald jemand passendes Material einstellt.</p>';
  const umkreisLabel = (v) => UMKREIS.find((u) => u.value === v)?.label || v;
  sBox.innerHTML = (suchen || []).length ? `<ul class="suchliste">${suchen.map((s) => `
      <li>
        <div><b>${esc(s.query)}</b><span class="meta">${esc(s.category || 'Alle Kategorien')}, ${esc(umkreisLabel(s.scope))} um ${esc(s.plz)}</span></div>
        <div class="aktionen">
          <a class="btn btn-ghost btn-small" href="#/?q=${encodeURIComponent(s.query)}&plz=${esc(s.plz)}&umkreis=${esc(s.scope)}${s.category ? `&kat=${encodeURIComponent(s.category)}` : ''}">Jetzt suchen</a>
          <label class="schalter"><input type="checkbox" data-aktiv="${esc(s.id)}" ${s.active ? 'checked' : ''}> aktiv</label>
          <button class="btn btn-ghost btn-small" data-weg="${esc(s.id)}">Löschen</button>
        </div>
      </li>`).join('')}</ul>`
    : '<p class="leer">Du hast noch keinen Suchauftrag.</p>';

  sBox.addEventListener('change', async (e) => {
    const sid = e.target.dataset.aktiv;
    if (!sid) return;
    const { error } = await sb.from('searches').update({ active: e.target.checked }).eq('id', sid);
    if (error) fehler(error); else toast(e.target.checked ? 'Suchauftrag aktiv.' : 'Suchauftrag pausiert.');
  });
  sBox.addEventListener('click', async (e) => {
    const sid = e.target.dataset.weg;
    if (!sid || !confirm('Suchauftrag löschen?')) return;
    const { error } = await sb.from('searches').delete().eq('id', sid);
    if (error) return fehler(error);
    router();
  });

  if (gueltig.some((t) => !t.read)) {
    await sb.from('notifications').update({ read: true }).eq('read', false);
    state.unread = 0;
    renderNav();
  }
}

async function seiteNachrichten() {
  if (brauchtLogin()) return;
  render('<h1>Nachrichten</h1><div id="chats"><p class="loading">Lädt …</p></div>');
  const [{ data, error }, { data: offene }] = await Promise.all([
    sb.from('conversations')
      .select('id, last_message_at, buyer_id, seller_id, listings(title, photo_paths), buyer:profiles!conversations_buyer_id_fkey(display_name), seller:profiles!conversations_seller_id_fkey(display_name)')
      .order('last_message_at', { ascending: false }),
    sb.from('offers').select('conversation_id, seller_id').eq('status', 'offen'),
  ]);
  const anfrageFuerMich = new Set((offene || []).filter((o) => o.seller_id === state.user.id).map((o) => o.conversation_id));
  const box = document.getElementById('chats');
  if (error) { box.innerHTML = '<p class="leer">Konnte nicht geladen werden.</p>'; console.error(error); return; }
  box.innerHTML = data.length ? `<ul class="chatliste">${data.map((c) => {
    const ichKaufe = c.buyer_id === state.user.id;
    const partner = ichKaufe ? c.seller?.display_name : c.buyer?.display_name;
    const bild = c.listings?.photo_paths?.[0] ? `<img src="${esc(fotoUrl(c.listings.photo_paths[0]))}" alt="">` : '<span class="kein-bild klein"></span>';
    return `<li><a href="#/chat/${esc(c.id)}">${bild}<span class="chat-info"><span><b>${esc(c.listings?.title || 'Inserat')}</b>
      <span class="meta">${esc(partner || 'Nutzer')}, ${ichKaufe ? 'Anbieter' : 'Interessent'}${anfrageFuerMich.has(c.id) ? ' <span class="tag tag-anfrage">Kaufanfrage offen</span>' : ''}</span></span><time class="meta">${esc(fmtZeit(c.last_message_at))}</time></span></a></li>`;
  }).join('')}</ul>` : '<p class="leer">Noch keine Nachrichten. Schreib einem Anbieter direkt im Inserat.</p>';
}

async function seiteChat(id) {
  if (brauchtLogin()) return;
  const { data: c, error } = await sb.from('conversations')
    .select('id, listing_id, buyer_id, seller_id, listings(title, price_cents, status, photo_paths), buyer:profiles!conversations_buyer_id_fkey(display_name), seller:profiles!conversations_seller_id_fkey(display_name)')
    .eq('id', id).maybeSingle();
  if (error || !c) { render('<p class="leer">Diesen Chat gibt es nicht.</p>'); return; }
  const ichKaufe = c.buyer_id === state.user.id;
  const partner = ichKaufe ? c.seller?.display_name : c.buyer?.display_name;
  const l = c.listings || {};
  const bild = l.photo_paths?.[0] ? `<img src="${esc(fotoUrl(l.photo_paths[0]))}" alt="">` : '<span class="kein-bild klein"></span>';

  render(`
    <section class="chat">
      <div class="chat-kopf">
        <a href="#/nachrichten" class="zurueck">Alle Nachrichten</a>
        <h1>${esc(partner || 'Nutzer')}</h1>
      </div>
      <a class="chat-anzeige" href="#/inserat/${esc(c.listing_id)}">${bild}
        <span><b>${esc(l.title || 'Anzeige')}</b><span class="meta">${esc(fmtPreis(l.price_cents))}${l.status && l.status !== 'aktiv' ? ` · ${l.status === 'reserviert' ? 'Reserviert' : 'Verkauft'}` : ''}</span></span></a>
      <p class="hinweis">Teile deine genaue Adresse erst, wenn ihr euch einig seid. Bezahle nie im Voraus an Unbekannte.</p>
      <ol id="verlauf" class="verlauf"><li class="loading">Lädt …</li></ol>
      <form id="senden" class="senden">
        ${ichKaufe ? '<button type="button" class="btn btn-ghost" id="kaufanfrage" title="Kaufanfrage senden">Kaufanfrage</button>' : ''}
        <label class="sr" for="text">Nachricht</label>
        <textarea id="text" name="text" rows="2" maxlength="2000" required placeholder="Nachricht schreiben …"></textarea>
        <button class="btn" type="submit">Senden</button>
      </form>
    </section>`);

  const verlauf = document.getElementById('verlauf');
  const gezeigt = new Set();
  const STATUS = {
    offen: ['Offen', 'Wartet auf Antwort'],
    angenommen: ['Angenommen', ichKaufe ? 'Die Anzeige ist jetzt für dich reserviert. Vereinbart Abholung und Bezahlung im Chat.' : 'Die Anzeige ist jetzt reserviert. Vereinbart Abholung und Bezahlung im Chat.'],
    abgelehnt: ['Abgelehnt', ichKaufe ? 'Du kannst eine neue Kaufanfrage mit anderem Betrag senden.' : ''],
    zurueckgezogen: ['Zurückgezogen', ''],
  };
  const angebotHtml = (o) => {
    const vonMir = o.buyer_id === state.user.id;
    const [titel, info] = STATUS[o.status];
    const knoepfe = o.status !== 'offen' ? ''
      : vonMir ? `<button class="btn btn-ghost btn-small" data-zurueck="${esc(o.id)}">Zurückziehen</button>`
      : `<button class="btn btn-small btn-gruen" data-annehmen="${esc(o.id)}">Annehmen</button><button class="btn btn-ghost btn-small" data-ablehnen="${esc(o.id)}">Ablehnen</button>`;
    return `<div class="angebot-karte status-${esc(o.status)}">
        <div class="angebot-kopf"><span>${vonMir ? 'Deine Kaufanfrage' : `Kaufanfrage von ${esc(partner || 'Nutzer')}`}</span><span class="angebot-status">${titel}</span></div>
        <p class="angebot-betrag">${esc(fmtPreis(o.betrag_cents).replace('Zu verschenken', 'Gratis'))}</p>
        ${o.nachricht ? `<p class="angebot-text">${esc(o.nachricht)}</p>` : ''}
        ${info ? `<p class="angebot-info">${esc(info)}</p>` : ''}
        ${knoepfe ? `<div class="aktionen">${knoepfe}</div>` : ''}
        <time>${esc(fmtZeit(o.created_at))}</time>
      </div>`;
  };
  const zeige = (eintrag) => {
    const key = `${eintrag.art}-${eintrag.id}`;
    const vorhanden = verlauf.querySelector(`[data-key="${key}"]`);
    if (eintrag.art === 'o' && vorhanden) { vorhanden.innerHTML = angebotHtml(eintrag); return; }
    if (gezeigt.has(key)) return;
    gezeigt.add(key);
    verlauf.querySelector('.loading')?.remove();
    verlauf.querySelector('.leer')?.remove();
    const li = document.createElement('li');
    li.dataset.key = key;
    if (eintrag.art === 'o') {
      li.className = `angebot ${eintrag.buyer_id === state.user.id ? 'ich' : 'du'}`;
      li.innerHTML = angebotHtml(eintrag);
    } else {
      li.className = eintrag.sender_id === state.user.id ? 'ich' : 'du';
      li.innerHTML = `<p>${esc(eintrag.body)}</p><time>${esc(fmtZeit(eintrag.created_at))}</time>`;
    }
    verlauf.appendChild(li);
    li.scrollIntoView({ block: 'end' });
  };

  const [{ data: msgs }, { data: offers }] = await Promise.all([
    sb.from('messages').select('*').eq('conversation_id', id).order('created_at'),
    sb.from('offers').select('*').eq('conversation_id', id).order('created_at'),
  ]);
  const alles = [...(msgs || []).map((m) => ({ ...m, art: 'm' })), ...(offers || []).map((o) => ({ ...o, art: 'o' }))]
    .sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
  verlauf.innerHTML = alles.length ? '' : `<li class="leer">${ichKaufe ? 'Schreib die erste Nachricht oder schick direkt eine Kaufanfrage.' : 'Noch keine Nachrichten.'}</li>`;
  alles.forEach(zeige);

  const ch = sb.channel(`chat-${id}`)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `conversation_id=eq.${id}` },
      (payload) => zeige({ ...payload.new, art: 'm' }))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'offers', filter: `conversation_id=eq.${id}` },
      (payload) => {
        if (!payload.new?.id) return;
        zeige({ ...payload.new, art: 'o' });
        if (payload.eventType === 'UPDATE' && payload.new.seller_id !== state.user.id) {
          if (payload.new.status === 'angenommen') toast('Deine Kaufanfrage wurde angenommen!');
          if (payload.new.status === 'abgelehnt') toast('Deine Kaufanfrage wurde abgelehnt.');
        }
      })
    .subscribe();
  aufraeumen = () => sb.removeChannel(ch);

  verlauf.addEventListener('click', async (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    let res;
    busy(t, true);
    if (t.dataset.annehmen) {
      if (!confirm('Kaufanfrage annehmen? Die Anzeige wird dann für diesen Käufer reserviert und andere offene Anfragen werden abgelehnt.')) { busy(t, false); return; }
      res = await sb.rpc('angebot_antworten', { p_id: t.dataset.annehmen, p_annehmen: true });
    } else if (t.dataset.ablehnen) {
      res = await sb.rpc('angebot_antworten', { p_id: t.dataset.ablehnen, p_annehmen: false });
    } else if (t.dataset.zurueck) {
      res = await sb.rpc('angebot_zurueckziehen', { p_id: t.dataset.zurueck });
    } else { busy(t, false); return; }
    if (res.error) { busy(t, false); return fehler(res.error, res.error.message); }
    const { data: neu } = await sb.from('offers').select('*').eq('id', t.dataset.annehmen || t.dataset.ablehnen || t.dataset.zurueck).single();
    if (neu) zeige({ ...neu, art: 'o' });
    toast(t.dataset.annehmen ? 'Angenommen. Die Anzeige ist jetzt reserviert.' : t.dataset.ablehnen ? 'Kaufanfrage abgelehnt.' : 'Kaufanfrage zurückgezogen.');
  });

  const kaufDialog = () => {
    const offen = verlauf.querySelector('.angebot-karte.status-offen');
    if (offen && verlauf.querySelector('.angebot.ich .status-offen')) { toast('Du hast schon eine offene Kaufanfrage. Warte auf die Antwort oder zieh sie zurück.', 'error'); return; }
    const vorschlag = l.price_cents === null || l.price_cents === undefined ? '' : (l.price_cents / 100).toFixed(2).replace('.', ',');
    modal.innerHTML = `
      <form id="angebotForm" class="dialog">
        <h2>Kaufanfrage senden</h2>
        <p class="hinweis">${esc(l.title || '')}${l.price_cents ? ` · Preis laut Anzeige: ${esc(fmtPreis(l.price_cents))}` : ''}</p>
        <label>Dein Angebot in €<input name="betrag" inputmode="decimal" required value="${esc(vorschlag)}" placeholder="z. B. 30"></label>
        <label>Nachricht (freiwillig)<textarea name="nachricht" maxlength="500" rows="3" placeholder="z. B. Ich könnte am Samstag abholen."></textarea></label>
        <p class="hinweis">Die Anfrage ist erst verbindlich, wenn ${esc(partner || 'der Verkäufer')} annimmt. Bezahlung und Übergabe vereinbart ihr selbst – Resterl wickelt kein Geld ab.</p>
        <div class="aktionen"><button type="button" class="btn btn-ghost" id="abbrechen">Abbrechen</button><button class="btn" type="submit">Kaufanfrage senden</button></div>
      </form>`;
    modal.showModal();
    document.getElementById('abbrechen').onclick = () => modal.close();
    document.getElementById('angebotForm').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const f = new FormData(ev.target);
      const zahl = Number(String(f.get('betrag')).replace(/\s|€/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'));
      if (!Number.isFinite(zahl) || zahl < 0 || zahl > 100000) { toast('Bitte einen gültigen Betrag eingeben.', 'error'); return; }
      const btn = ev.target.querySelector('[type=submit]');
      busy(btn, true);
      const { data, error: err } = await sb.from('offers').insert({
        conversation_id: id, listing_id: c.listing_id, buyer_id: c.buyer_id, seller_id: c.seller_id,
        betrag_cents: Math.round(zahl * 100), nachricht: String(f.get('nachricht') || '').trim() || null,
      }).select('*').single();
      busy(btn, false);
      if (err?.code === '23505') { toast('Du hast schon eine offene Kaufanfrage in diesem Chat.', 'error'); return; }
      if (err) return fehler(err, 'Die Kaufanfrage konnte nicht gesendet werden. Ist die Anzeige noch verfügbar?');
      modal.close();
      zeige({ ...data, art: 'o' });
      toast('Kaufanfrage gesendet.');
    });
  };
  document.getElementById('kaufanfrage')?.addEventListener('click', kaufDialog);
  if (ichKaufe && sessionStorage.getItem('angebotOeffnen') === id) {
    sessionStorage.removeItem('angebotOeffnen');
    kaufDialog();
  }

  const form = document.getElementById('senden');
  const text = document.getElementById('text');
  text.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); form.requestSubmit(); }
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const body = text.value.trim();
    if (!body) return;
    const btn = form.querySelector('[type=submit]');
    busy(btn, true);
    const { data, error: err } = await sb.from('messages')
      .insert({ conversation_id: id, sender_id: state.user.id, body }).select('*').single();
    busy(btn, false);
    if (err) return fehler(err);
    text.value = '';
    zeige({ ...data, art: 'm' });
    text.focus();
  });
}

function seiteLogin() {
  if (state.user && !state.recovery) { location.hash = '#/'; return; }
  if (state.recovery) {
    render(`
      <section class="formular schmal">
        <h1>Neues Passwort festlegen</h1>
        <form id="neuesPw">
          <label>Neues Passwort<input name="pw" type="password" required minlength="8" autocomplete="new-password"></label>
          <button class="btn" type="submit">Speichern</button>
        </form>
      </section>`);
    document.getElementById('neuesPw').addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = e.target.querySelector('button');
      busy(btn, true);
      const { error } = await sb.auth.updateUser({ password: new FormData(e.target).get('pw') });
      busy(btn, false);
      if (error) return fehler(error);
      state.recovery = false;
      toast('Passwort geändert.');
      location.hash = '#/';
    });
    return;
  }

  render(`
    <section class="formular schmal login">
      <div class="login-kopf"><span class="logo-mark gross" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
        <h1>Willkommen bei Resterl</h1><p class="hinweis">Melde dich an, um Anzeigen aufzugeben, Suchaufträge zu speichern und Nachrichten zu schreiben.</p></div>
      <div class="tabs" role="tablist">
        <button role="tab" aria-selected="true" data-tab="login">Anmelden</button>
        <button role="tab" aria-selected="false" data-tab="registrieren">Registrieren</button>
      </div>
      <form id="login">
        <label>E-Mail<input name="email" type="email" required autocomplete="email"></label>
        <label>Passwort<input name="pw" type="password" required autocomplete="current-password"></label>
        <button class="btn" type="submit">Anmelden</button>
        <button class="link" type="button" id="vergessen">Passwort vergessen?</button>
      </form>
      <form id="registrieren" hidden>
        <label>Anzeigename<input name="name" required maxlength="40" placeholder="So sehen dich andere"></label>
        <label>E-Mail<input name="email" type="email" required autocomplete="email"></label>
        <label>Passwort (mind. 8 Zeichen)<input name="pw" type="password" required minlength="8" autocomplete="new-password"></label>
        <label class="check"><input type="checkbox" required> Ich bin mindestens 18 Jahre alt und akzeptiere die
          <a href="#/agb" target="_blank">Nutzungsbedingungen</a>. Die <a href="#/datenschutz" target="_blank">Datenschutzerklärung</a> habe ich gelesen.</label>
        <button class="btn" type="submit">Konto erstellen</button>
      </form>
    </section>`);

  const tabs = app.querySelectorAll('[data-tab]');
  tabs.forEach((t) => t.addEventListener('click', () => {
    tabs.forEach((x) => x.setAttribute('aria-selected', String(x === t)));
    document.getElementById('login').hidden = t.dataset.tab !== 'login';
    document.getElementById('registrieren').hidden = t.dataset.tab !== 'registrieren';
  }));

  const redirect = location.origin + location.pathname;

  document.getElementById('login').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const btn = e.target.querySelector('[type=submit]');
    busy(btn, true);
    const { error } = await sb.auth.signInWithPassword({ email: String(f.get('email')).trim(), password: String(f.get('pw')) });
    busy(btn, false);
    if (error) return fehler(error);
    toast('Willkommen zurück!');
    location.hash = sessionStorage.getItem('nach_login') || '#/';
    sessionStorage.removeItem('nach_login');
  });

  document.getElementById('vergessen').addEventListener('click', async () => {
    const email = document.querySelector('#login [name=email]').value.trim();
    if (!email) { toast('Trag zuerst deine E-Mail-Adresse ein.', 'error'); return; }
    const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: redirect });
    if (error) return fehler(error);
    toast('Falls es ein Konto gibt, ist ein Link zum Zurücksetzen unterwegs.');
  });

  document.getElementById('registrieren').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const btn = e.target.querySelector('[type=submit]');
    busy(btn, true);
    const { data, error } = await sb.auth.signUp({
      email: String(f.get('email')).trim(),
      password: String(f.get('pw')),
      options: { data: { display_name: String(f.get('name')).trim() }, emailRedirectTo: redirect },
    });
    busy(btn, false);
    if (error) return fehler(error);
    if (data.session) { toast('Konto erstellt. Willkommen!'); location.hash = '#/'; return; }
    render(`<section class="formular schmal"><h1>Fast geschafft!</h1>
      <p>Wir haben dir eine E-Mail geschickt. Klick auf den Link darin, um dein Konto zu bestätigen.</p></section>`);
  });
}

async function seiteKonto() {
  if (brauchtLogin()) return;
  render(`
    <section class="formular schmal">
      <h1>Dein Konto</h1>
      <p class="meta">Angemeldet als ${esc(state.user.email)}</p>
      ${state.profile?.gesperrt ? '<p class="warnung">Dein Konto ist gesperrt. Du kannst keine Anzeigen aufgeben und keine Nachrichten senden. Bei Fragen schreib an die Kontaktadresse im <a href="#/impressum">Impressum</a>.</p>' : ''}
      <div id="hinweise"></div>
      <form id="profil">
        <label>Anzeigename<input name="name" required maxlength="40" value="${esc(state.profile?.display_name || '')}"></label>
        <button class="btn" type="submit">Speichern</button>
      </form>
      <h2>Deine Daten</h2>
      <p>Du kannst jederzeit eine Kopie aller Daten herunterladen, die wir über dich speichern, oder dein Konto vollständig löschen.</p>
      <div class="aktionen">
        <button class="btn btn-ghost" id="export">Meine Daten herunterladen</button>
        <button class="btn btn-ghost" id="abmelden">Abmelden</button>
      </div>
      <div class="gefahr">
        <h2>Konto löschen</h2>
        <p>Löscht dein Konto, alle Inserate, Fotos, Suchaufträge und Nachrichten endgültig.</p>
        <button class="btn btn-danger" id="loeschen">Konto endgültig löschen</button>
      </div>
    </section>`);

  sb.from('moderation').select('*').eq('user_id', state.user.id).order('created_at', { ascending: false }).then(({ data }) => {
    const box = document.getElementById('hinweise');
    if (!box || !data?.length) return;
    box.innerHTML = `<h2>Entfernte Anzeigen</h2><ul class="moderation">${data.map((m) => `
      <li><b>${esc(m.titel)}</b><span class="meta">Entfernt am ${esc(fmtDatum(m.created_at))}</span><p>Begründung: ${esc(m.grund)}</p></li>`).join('')}</ul>
      <p class="hinweis">Wenn du mit einer Entscheidung nicht einverstanden bist, schreib an die Kontaktadresse im Impressum.</p>`;
  });

  document.getElementById('profil').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = String(new FormData(e.target).get('name')).trim();
    const { error } = await sb.from('profiles').update({ display_name: name }).eq('id', state.user.id);
    if (error) return fehler(error);
    state.profile = { ...state.profile, display_name: name };
    toast('Gespeichert.');
  });

  document.getElementById('export').addEventListener('click', async () => {
    const [profil, inserate, suchen, treffer, chats, nachrichten] = await Promise.all([
      sb.from('profiles').select('*').eq('id', state.user.id).single(),
      sb.from('listings').select('*').eq('user_id', state.user.id),
      sb.from('searches').select('*'),
      sb.from('notifications').select('*'),
      sb.from('conversations').select('*'),
      sb.from('messages').select('*'),
    ]);
    const daten = {
      exportiert_am: new Date().toISOString(),
      konto: { id: state.user.id, email: state.user.email, erstellt: state.user.created_at },
      profil: profil.data, inserate: inserate.data, suchauftraege: suchen.data,
      treffer: treffer.data, chats: chats.data, nachrichten: nachrichten.data,
    };
    const url = URL.createObjectURL(new Blob([JSON.stringify(daten, null, 2)], { type: 'application/json' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: 'resterl-meine-daten.json' });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  document.getElementById('abmelden').addEventListener('click', async () => {
    await sb.auth.signOut();
    location.hash = '#/';
  });

  document.getElementById('loeschen').addEventListener('click', async () => {
    const eingabe = prompt('Zum Bestätigen bitte LÖSCHEN eintippen:');
    if (eingabe?.trim().toUpperCase() !== 'LÖSCHEN') return;
    const btn = document.getElementById('loeschen');
    busy(btn, true);
    try {
      const { data: meine } = await sb.from('listings').select('photo_paths').eq('user_id', state.user.id);
      const pfade = (meine || []).flatMap((l) => l.photo_paths);
      if (pfade.length) await sb.storage.from('fotos').remove(pfade);
      const { error } = await sb.rpc('delete_my_account');
      if (error) throw error;
      await sb.auth.signOut();
      toast('Dein Konto wurde gelöscht.');
      location.hash = '#/';
    } catch (err) { fehler(err); busy(btn, false); }
  });
}

/* ---------- Router ---------- */

let aufraeumen = null;

const routen = [
  [/^#\/?(\?.*)?$/, seiteStart],
  [/^#\/inserat\/([\w-]+)$/, seiteInserat],
  [/^#\/neu$/, () => seiteFormular(null)],
  [/^#\/bearbeiten\/([\w-]+)$/, seiteFormular],
  [/^#\/meine$/, seiteMeine],
  [/^#\/merkliste$/, seiteMerkliste],
  [/^#\/admin$/, seiteAdmin],
  [/^#\/suchauftraege$/, seiteSuchauftraege],
  [/^#\/nachrichten$/, seiteNachrichten],
  [/^#\/chat\/([\w-]+)$/, seiteChat],
  [/^#\/login$/, seiteLogin],
  [/^#\/konto$/, seiteKonto],
  [/^#\/impressum$/, () => render(renderImpressum())],
  [/^#\/datenschutz$/, () => render(renderDatenschutz())],
  [/^#\/agb$/, () => render(renderAgb())],
];

async function router() {
  if (aufraeumen) { aufraeumen(); aufraeumen = null; }
  if (modal.open) modal.close();
  const hash = location.hash || '#/';
  renderNav();
  for (const [muster, seite] of routen) {
    const m = hash.match(muster);
    if (m) {
      try { await seite(m[1]); } catch (err) { console.error(err); render('<p class="leer">Da ist etwas schiefgelaufen. Bitte lade die Seite neu.</p>'); }
      return;
    }
  }
  render('<p class="leer">Diese Seite gibt es nicht. <a href="#/">Zur Startseite</a></p>');
}

async function setzeUser(session) {
  state.user = session?.user || null;
  if (state.user) {
    const { data } = await sb.from('profiles').select('*').eq('id', state.user.id).maybeSingle();
    state.profile = data;
    const { data: admin } = await sb.rpc('is_admin');
    state.admin = admin === true;
  } else { state.profile = null; state.admin = false; }
  await ladeUnread();
  abonniereTreffer();
}

(async () => {
  // Links aus Bestätigungs- und Passwort-Mails bringen Tokens in der URL mit.
  const istRecovery = /type=recovery/.test(location.hash);
  const hatTokens = /access_token|error_description/.test(location.hash);
  const linkFehler = /error_description/.test(location.hash);
  let gestartet = false;

  sb.auth.onAuthStateChange((event, s) => {
    setTimeout(async () => {
      if (event === 'PASSWORD_RECOVERY') state.recovery = true;
      if (!gestartet) return;
      if (event === 'PASSWORD_RECOVERY') { await setzeUser(s); location.hash = '#/login'; router(); return; }
      if (event === 'SIGNED_IN' || event === 'SIGNED_OUT' || event === 'USER_UPDATED') {
        const vorher = state.user?.id;
        await setzeUser(s);
        if (vorher !== state.user?.id) router();
      }
    }, 0);
  });

  const { data: { session } } = await sb.auth.getSession();
  if (istRecovery) state.recovery = true;
  await setzeUser(session);
  if (hatTokens || istRecovery) {
    if (linkFehler) toast('Der Link ist abgelaufen oder ungültig.', 'error');
    else if (!state.recovery && state.user) toast('E-Mail bestätigt. Willkommen!');
    history.replaceState(null, '', location.pathname + (state.recovery ? '#/login' : '#/'));
  }
  gestartet = true;
  window.addEventListener('hashchange', router);
  router();
})();
