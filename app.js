'use strict';
const $app = document.getElementById('app'), $nav = document.getElementById('nav');
const S = { user: null, view: 'kasse', data: null, tasks: null, filter: 'alle', taskId: null, entryForm: null, corrects: null };
const QKEY = 'kasse_queue';
// Darstellung: automatisch (nach Gerät), hell oder dunkel. Die Wahl liegt nur auf diesem Gerät.
// Fünf Farbwelten. Die Farben stehen in style.css (data-palette am html-Element), hier nur die Vorschau-Punkte: Akzent und die Stufen 1 bis 5.
const PALETTE_KEY = 'tally_palette';
const PALETTES = {
  klar: ['Klar', ['#2a62f0', '#3b82f6', '#22a55b', '#f5b301', '#f97316', '#e5252a']],
  wald: ['Wald', ['#12915f', '#2f8fd0', '#2eae4f', '#e0b000', '#ea6a10', '#d62d20']],
  glut: ['Glut', ['#e0560f', '#3b82d8', '#38a832', '#f0b400', '#f26a0f', '#d9231f']],
  beere: ['Beere', ['#a22dc0', '#4f6df0', '#1fa97a', '#eeb30b', '#f5701c', '#d81b5b']],
  schiefer: ['Schiefer', ['#3d5a80', '#4b83c4', '#2f9d86', '#e0ae1c', '#e57a2a', '#cf3a35']],
  kontrast: ['Kontrast', ['#0b4fcf', '#1559c9', '#0a7a30', '#8f6a00', '#b84a00', '#b3001b']]
};
function palettePref() { try { const v = localStorage.getItem(PALETTE_KEY); return PALETTES[v] ? v : 'klar'; } catch (e) { return 'klar'; } }
function paletteCard() {
  const cur = palettePref();
  return `<div class="card"><div class="lbl">Farbwelt</div>
    <div class="palgrid" role="radiogroup" aria-label="Farbwelt">${Object.entries(PALETTES).map(([k, [n, c]]) => `<button type="button" role="radio" aria-checked="${k === cur}" data-palette="${k}" class="pal ${k === cur ? 'on' : ''}">
      <span class="palacc" style="background:${c[0]}"></span><span class="paldots">${c.slice(1).map(x => `<i style="background:${x}"></i>`).join('')}</span><span class="palname">${n}</span></button>`).join('')}</div>
    <div class="s">Bestimmt die Hauptfarbe, die fünf Wichtigkeits-Farben und die Personenfarben. „Kontrast“ ist die Farbwelt mit der besten Lesbarkeit. Die Wahl gilt nur auf diesem Gerät.</div></div>`;
}
const THEME_KEY = 'tally_theme';
function themePref() { try { const v = localStorage.getItem(THEME_KEY); return v === 'hell' || v === 'dunkel' ? v : 'auto'; } catch (e) { return 'auto'; } }
function applyTheme() {
  const p = themePref(), r = document.documentElement;
  if (p === 'auto') r.removeAttribute('data-theme'); else r.setAttribute('data-theme', p === 'dunkel' ? 'dark' : 'light');
  const dark = p === 'dunkel' || (p === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  const pk = palettePref(); if (pk === 'klar') r.removeAttribute('data-palette'); else r.setAttribute('data-palette', pk);
  const m = document.querySelector('meta[name=theme-color]'); if (m) m.setAttribute('content', dark ? '#0e131a' : (PALETTES[pk] ? PALETTES[pk][1][0] : '#2563eb'));
}
applyTheme();
try { matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme); } catch (e) { /* ältere Browser */ }
// Drei Betriebsarten, je nachdem, welche Skripte die Seite lädt:
//   Cloud  (Website auf GitHub Pages): cloud.js + Datenbank bei Supabase, Anmeldung mit Benutzername und Passwort
//   Lokal  (nur zum Ausprobieren, nicht veröffentlicht): localapi.js, alles im Browser
//   PHP    (eigener Webspace): weder noch, dort läuft api.php
const CLOUD = typeof TallyCloud !== 'undefined';
const LOCAL = !CLOUD && typeof TallyLocal !== 'undefined';
const BACKEND = CLOUD ? TallyCloud : LOCAL ? TallyLocal : null;
const online = () => LOCAL || navigator.onLine;
function download(name, text, mime) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: mime || 'text/plain' })); a.download = name;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
if (BACKEND) document.addEventListener('click', async e => { // CSV-Links brauchen keinen api.php
  const a = e.target.closest && e.target.closest('a[href^="api.php?action=export"]'); if (!a) return;
  e.preventDefault();
  try { const f = await BACKEND.exportCsv(a.getAttribute('href').split('?')[1]); await saveFile(f.filename, f.text, 'text/csv;charset=utf-8'); }
  catch (err) { toast(err.message, true); }
});

// ---------- Hilfen ----------
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// Beträge: Parsing und Anzeige stehen in betrag.js (ganze Cent, gleiche Regeln wie am Server)
const { parseAmount, parseCents, entryCents, eur, signed, plain } = Betrag;
const dDay = s => s ? s.slice(8, 10) + '.' + s.slice(5, 7) + '.' + s.slice(0, 4) : '';
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
const dDate = d => d ? new Date(d.replace(' ', 'T')).toLocaleDateString('de-AT', {weekday: 'short', day: '2-digit', month: '2-digit'}) : '';
const dTime = d => d ? d.slice(11, 16) : '';
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : ([1e7]+-1e3+-4e3+-8e3+-1e11).replace(/[018]/g, c => (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16)));
// Rechte: im Modus „gleich“ (Standard) dürfen beide alles, nur bei „getrennt“ gelten die alten Rollen
const sep = () => S.user && S.user.mode === 'getrennt';
const isChef = () => sep() && S.user.role === 'chef';        // nur bei getrennten Rechten relevant
const isStaff = () => sep() && S.user.role !== 'chef';
function toast(msg, err) { const t = document.getElementById('toast'); t.textContent = msg; t.className = 'toast' + (err ? ' err' : ''); clearTimeout(t._h); t._h = setTimeout(() => t.className = 'toast hidden', 3500); }

async function api(action, body, method) {
  if (BACKEND) {
    try { return await BACKEND.call(action, body, method); }
    catch (e) {
      if (CLOUD && e.status === 401 && action !== 'me') { S.user = null; render(); } // Sitzung abgelaufen: zur Anmeldung
      // Admin hat das Konto inzwischen gesperrt (oder es wartet wieder): zur Wartemeldung, nicht nur eine Fehlerzeile
      else if (CLOUD && e.status === 403 && action !== 'me' && /gesperrt|wartet auf die Freigabe/.test(e.message) && !inactive()) setTimeout(boot, 0);
      throw e;
    }
  }
  const opt = { method: method || (body ? 'POST' : 'GET'), credentials: 'same-origin', headers: { 'X-Kasse': '1' } };
  if (body) { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
  const r = await fetch('api.php?action=' + action, opt);
  let j = {}; try { j = await r.json(); } catch (e) {}
  if (r.status === 401 && action !== 'login') { S.user = null; render(); }
  if (!r.ok) { const e = new Error(j.error || 'Fehler ' + r.status); e.status = r.status; throw e; }
  return j;
}

// ---------- Offline-Warteschlange für Kassenbuchungen ----------
const queue = () => JSON.parse(localStorage.getItem(QKEY) || '[]');
const setQueue = q => { localStorage.setItem(QKEY, JSON.stringify(q)); banner(); };
function banner() {
  const b = document.getElementById('offline'), n = queue().filter(x => !x.rejected).length;
  if (!online()) { b.textContent = 'Offline – Buchungen werden gespeichert und automatisch nachgesendet' + (n ? ` (${n} wartend)` : ''); b.className = 'banner'; }
  else if (n) { b.textContent = `${n} Buchung(en) werden gerade nachgesendet …`; b.className = 'banner'; }
  else b.className = 'banner hidden';
}
let flushing = false;
async function flush() {
  if (flushing || !online() || !S.user || (S.user.status && S.user.status !== 'aktiv')) return;
  flushing = true;
  try {
    // Mit geteilten Büchern kann das aktive Buch auf einem anderen Gerät gewechselt worden sein. Eine wartende Buchung
    // darf nie in ein anderes Kassenbuch gehen als in das, in dem sie angelegt wurde.
    let nowBook = null;
    if (CLOUD && queue().some(x => !x.rejected && x.book)) {
      try { nowBook = (await api('me')).user.book_id; } catch (err) { return; } // kein Netz: später erneut
    }
    for (const e of queue().filter(x => !x.rejected)) {
      if (nowBook && e.book && e.book !== nowBook) {
        setQueue(queue().map(x => x.uuid === e.uuid ? { ...x, rejected: 'Gehört zu einem anderen Kassenbuch als dem, das gerade aktiv ist. Wechsle unter „Profil“ dorthin und sende sie noch einmal, oder verwirf sie.' } : x));
        continue;
      }
      try { const { book, rejected, ...body } = e; await api('entry', body); setQueue(queue().filter(x => x.uuid !== e.uuid)); }
      catch (err) {
        if (err.status === 422 || err.status === 400 || err.status === 403) { // vom Server abgelehnt: sichtbar stehen lassen, bis jemand es bearbeitet
          setQueue(queue().map(x => x.uuid === e.uuid ? { ...x, rejected: err.message } : x));
          toast(`Buchung „${e.text || 'Korrektur'}“ abgelehnt: ${err.message}`, true);
        } else break; // Netzproblem: später erneut
      }
    }
  } finally { flushing = false; banner(); if (S.view === 'kasse') loadKasse(); }
}
// Aufgaben frisch halten, damit die rote Zahl stimmt: beim Zurückkehren in die App und jede Minute, solange sie sichtbar ist
document.addEventListener('visibilitychange', () => { if (!document.hidden && CLOUD && S.user && !inactive() && online()) loadTasks().catch(() => {}); });
setInterval(() => { if (!document.hidden && CLOUD && S.user && !inactive() && online()) loadTasks().catch(() => {}); }, 60000);
addEventListener('online', flush); addEventListener('offline', banner);
setInterval(flush, 20000);

// Frühestes Buchungsdatum: nach dem letzten Kassensturz (am Tag des Kassensturzes nur, wenn das heute ist)
function minBookDate() { const lc = S.data && S.data.last_closing && S.data.last_closing.closing_date; if (!lc) return ''; if (lc >= today()) return today();
  const d = new Date(lc + 'T12:00'); d.setDate(d.getDate() + 1); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
// ---------- Navigation ----------
function go(view, extra) { Object.assign(S, { view }, extra || {}); render(); $app.scrollTop = 0; }
const NAV_ICONS = {
  kasse: '<rect x="3" y="5.5" width="18" height="13" rx="3.2"/><path d="M3 10h18M7 14.6h3.2"/>',
  todos: '<rect x="3.5" y="3.5" width="17" height="17" rx="4.2"/><path d="m8 12.3 2.9 2.9 5.4-5.6"/>',
  sturz: '<path d="M6 18.5V10M10.5 18.5V5M15 18.5v-6M19.5 18.5v-3"/><path d="M3.5 20.5h17"/>',
  uebersicht: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.4"/><path d="M12 7.7v.1"/>',
  mehr: '<circle cx="12" cy="8.5" r="3.6"/><path d="M4.8 20c.6-3.6 3.5-5.8 7.2-5.8s6.6 2.2 7.2 5.8"/>'
};
const navIcon = v => '<svg class="ni" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (NAV_ICONS[v] || '') + '</svg>';
// Ungelesene Aufgaben: rote Zahl am Reiter "To-dos" und, wo das Gerät es kann, am App-Symbol auf dem Home-Bildschirm.
// iPhone: nur in der installierten App und nur, wenn Benachrichtigungen erlaubt sind (Apple koppelt die Zahl daran).
// Zahl = UNGELESENE offene Aufgaben (neu oder geändert, nicht von mir). "Als gelesen markieren" setzt sie auf 0, die Aufgaben bleiben offen.
const badgeCount = () => typeof S.unread === 'number' ? S.unread : (S.tasks || []).filter(t => t.status !== 'erledigt').length;
function updateBadge() {
  try {
    if (!('setAppBadge' in navigator)) return;
    const n = CLOUD && S.user && !inactive() ? badgeCount() : 0;
    (n > 0 ? navigator.setAppBadge(n) : navigator.clearAppBadge()).catch(() => {});
  } catch (e) { /* Gerät kann das nicht */ }
}
function renderNav() {
  document.getElementById('brand').classList.toggle('hidden', !S.user);
  // Bei einem geteilten Buch steht sein Name im Kopf, damit man immer sieht, in welchem Buch man gerade arbeitet
  if (S.user) {
    const nm = S.user.name || '', av = document.getElementById('hav');
    av.textContent = personInitials(nm); av.style.setProperty('--ph', personHue(nm)); av.dataset.pn = nm;
    if (CLOUD && S._avFor !== S.user.id) { S._avFor = S.user.id; loadAvatars(); }
    document.getElementById('hname').textContent = nm;
    document.getElementById('hbook').textContent = S.user.book_name && (S.user.book_role === 'mitglied' || S.user.book_members > 1) ? S.user.book_name : (S.user.is_admin ? 'Admin' : '');
  }
  if (!S.user) { $nav.className = 'nav hidden'; return; }
  const chef = isChef();
  // Gleiche Rechte: dieselbe Navigation für beide. Getrennt: wie bisher je Rolle.
  const adminDot = S.user.is_admin && S.user.admin_pending ? S.user.admin_pending : 0;   // wartende Konten, Zahl am Reiter "Profil"
  const inf = CLOUD ? [['info', 'Notizen']] : [];
  const items = chef ? [['uebersicht', 'Übersicht'], ['kasse', 'Kasse'], ...inf, ['todos', 'To-dos'], ['mehr', 'Profil']]
                     : [['todos', 'To-dos'], ['kasse', 'Kasse'], ...inf, ['sturz', 'Kassensturz'], ['mehr', 'Profil']];
  const vmap = { buch: 'kasse', entry: 'kasse', task: 'todos', newtask: 'todos', infoedit: 'info', verlauf: chef ? 'kasse' : 'sturz', sturz: chef ? 'kasse' : 'sturz', admin: 'mehr' };
  const cur = vmap[S.view] || S.view, dotOn = chef ? 'uebersicht' : (sep() ? '' : 'todos');
  $nav.className = 'nav';
  $nav.innerHTML = items.map(([v, l]) => `<button data-go="${v}" class="${cur === v ? 'on' : ''}"${cur === v ? ' aria-current="page"' : ''}>${navIcon(v)}<span>${l}</span>${(v === 'todos' && !sep() ? badgeCount() : v === dotOn ? S.newsCount : 0) ? `<span class="dot">${v === 'todos' && !sep() ? badgeCount() : S.newsCount}</span>` : v === 'mehr' && adminDot ? `<span class="dot">${adminDot}</span>` : ''}</button>`).join('');
}
// Abmelden. Bei der Website zuerst nachfragen, wenn noch Buchungen warten (sie gehören zu diesem Konto und würden sonst verloren gehen)
async function doLogout() {
  const n = queue().filter(x => !x.rejected).length;
  if (CLOUD && n && !confirm(`Es warten noch ${n} Buchung(en) auf das Senden. Wenn du dich jetzt abmeldest, gehen sie verloren. Trotzdem abmelden?`)) return;
  if (CLOUD && pushApi()) { try { const s = await pushSub(); if (s) await api('push_unsubscribe', { endpoint: s.endpoint }); } catch (e) {} } // dieses Gerät bekommt danach nichts mehr für dieses Konto
  try { await api('logout', {}); } catch (e) {}
  try { if ('clearAppBadge' in navigator) navigator.clearAppBadge().catch(() => {}); } catch (e) { /* egal */ }
  if (CLOUD) { setQueue([]); localStorage.removeItem('kasse_user'); localStorage.removeItem('kasse_queue_uid'); }
  S.user = null; S.data = null; S.tasks = null; S.lastCode = null; S.loginMode = 'in'; S.loginName = ''; S.loginEmail = ''; render(); // nach dem Abmelden immer zuerst die Anmeldung, nie 'Registrieren'
}
document.getElementById('hid').onclick = () => { if (S.user) go('mehr'); };
$nav.onclick = e => { const b = e.target.closest('[data-go]'); if (b) { go(b.dataset.go); if (b.dataset.go === 'kasse') loadKasseTasks(); } };

function render() {
  $app.dataset.view = S.view; if (S._fx) { S._fx(); S._fx = null; } if (!['info', 'infoedit'].includes(S.view)) freeThumbs(); renderNav(); banner();
  if (CLOUD && S.commonsV) return viewCommonsCode();   // Anmelden oder Verbinden mit Commons: Code eintippen oder bei Commons erlauben
  if (!S.user) return CLOUD ? viewCloudLogin() : viewLogin();
  if (CLOUD && S.user.status && S.user.status !== 'aktiv') return viewPending();   // wartet auf Freigabe oder gesperrt
  if (isChef() && S.view === 'sturz') S.view = 'verlauf'; // bei getrennten Rechten: Tag abschließen nur Mitarbeiter
  if (!isChef() && S.view === 'uebersicht') S.view = 'todos';
  ({ kasse: viewKasse, entry: viewEntry, sturz: viewSturz, verlauf: viewVerlauf, buch: viewBuch, todos: viewTodos, task: viewTask, newtask: viewNewTask, info: viewInfo, infoedit: viewInfoEdit, uebersicht: viewUebersicht, mehr: viewMehr, admin: viewAdmin }[S.view] || viewKasse)();
}

// ---------- Login (jede Person mit eigenem Konto) ----------
async function viewLogin() {
  if (S.demo && !S.demoUsers) { try { S.demoUsers = (await api('demo_users')).users; } catch (e) { S.demoUsers = []; } }
  $app.innerHTML = `<form class="login" id="f">
    <img src="icons/tally-wortmarke.svg" alt="Tally" style="height:60px;display:block;margin-bottom:10px">
    <div class="s" style="font-size:16px;margin-bottom:28px">Bitte melde dich an</div>
    <input name="username" placeholder="Benutzername" autocomplete="username" autocapitalize="off" required>
    <input name="password" type="password" placeholder="Passwort" autocomplete="current-password" required>
    <button class="btn" style="margin-top:10px">Anmelden</button>
    ${S.demo ? `<div class="card" style="margin:26px 0 0;border:2px dashed var(--blue)"><div class="lbl">Testvorschau – ohne Passwort ausprobieren</div>
      <div class="two" style="margin:0">${(S.demoUsers || []).map(u => `<button type="button" class="btn small" data-demo="${u.id}">Als ${esc(u.name)}</button>`).join('')}</div></div>` : ''}</form>`;
  $app.querySelectorAll('[data-demo]').forEach(b => b.onclick = async () => { try { await api('demo_login', { id: +b.dataset.demo }); await boot(); } catch (e) { toast(e.message, true); } });
  document.getElementById('f').onsubmit = async ev => {
    ev.preventDefault(); const f = new FormData(ev.target);
    try { await api('login', { username: f.get('username'), password: f.get('password') }); await boot(); }
    catch (e) { toast(e.message, true); }
  };
}

// ---------- Anmeldung der Website: Benutzername und Passwort, keine E-Mail nötig ----------
// Vier Ansichten: anmelden, registrieren, "Passwort vergessen" und neues Passwort (Link aus der E-Mail)
function viewCloudLogin() {
  const mode = S.loginMode || 'in', reg = mode === 'up', forgot = mode === 'forgot', reset = mode === 'reset';
  const showpw = `<label style="display:flex;gap:10px;align-items:center;font-size:15px;margin:-4px 0 14px"><input type="checkbox" id="showpw" ${reg || reset ? 'checked' : ''}> Passwort anzeigen</label>`;
  const pwType = reg || reset ? 'text' : 'password';
  $app.innerHTML = `<form class="login" id="f" novalidate>
    <img src="icons/tally-wortmarke.svg" alt="Tally" style="height:60px;display:block;margin-bottom:10px">
    <div class="s" style="font-size:16px;margin-bottom:20px">${reg ? 'Lege dein Konto an' : forgot ? 'Passwort vergessen' : reset ? 'Neues Passwort festlegen' : 'Bitte melde dich an'}</div>
    ${forgot || reset ? '' : `<div class="filt" style="margin:0 0 16px"><button type="button" data-mode="in" class="${reg ? '' : 'on'}">Anmelden</button><button type="button" data-mode="up" class="${reg ? 'on' : ''}">Registrieren</button></div>`}
    ${reset ? `<div class="card" style="margin:0 0 16px"><div class="lbl">Für den Benutzernamen</div><b>${esc(S.reset.name)}</b></div>` : `
    <label class="lbl" for="lu">Benutzername</label>
    <input id="lu" name="username" value="${esc(S.loginName || '')}" placeholder="z. B. anna" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" maxlength="30" required>`}
    ${forgot ? `<div class="s" style="margin-bottom:14px">Wir schicken einen Link an die E-Mail-Adresse, die du für dieses Konto eingetragen hast. Der Link gilt eine Stunde. Wer keine Adresse eingetragen hat, kann das Passwort nicht zurücksetzen.</div>` : `
    <label class="lbl" for="lp">${reset ? 'Neues Passwort' : 'Passwort'}</label>
    <input id="lp" name="password" type="${pwType}" placeholder="${reg || reset ? 'mindestens 8 Zeichen' : 'Passwort'}" autocomplete="${reg || reset ? 'new-password' : 'current-password'}" autocapitalize="none" autocorrect="off" spellcheck="false" required>
    ${showpw}`}
    ${reg ? `<label class="lbl" for="le">E-Mail (freiwillig)</label>
    <input id="le" name="email" type="email" value="${esc(S.loginEmail || '')}" placeholder="deine@adresse.de" autocomplete="email" autocapitalize="none" autocorrect="off" spellcheck="false" maxlength="254">
    <div class="s" style="margin-bottom:14px">Nur für „Passwort vergessen“. Sie wird nicht überprüft, tippe sie bitte genau ein. Sie gilt dafür erst 24 Stunden nach dem Eintragen. Du kannst sie später unter „Profil“ ändern oder entfernen.</div>` : ''}
    ${reg ? '<div class="s" style="margin-bottom:14px"><b>Neue Konten gibt der Admin frei.</b> Nach dem Anlegen siehst du eine Wartemeldung, bis es soweit ist.</div>' : ''}
    <div class="s" style="margin-bottom:14px">${reg ? 'Der Benutzername hat 3 bis 30 Zeichen: Kleinbuchstaben, Ziffern, Punkt, Minus oder Unterstrich. Ohne E-Mail-Adresse gibt es kein „Passwort vergessen“, merke dir das Passwort dann gut.' : mode === 'in' ? 'Auf diesem Gerät bleibst du angemeldet, bis du dich abmeldest.' : ''}</div>
    <div class="late" id="lerr" role="alert" style="margin-bottom:12px;font-size:15px"></div>
    <div class="s" id="lok" role="status" style="margin-bottom:12px;font-size:15px;color:var(--green);font-weight:700"></div>
    <button class="btn" id="lgo">${reg ? 'Konto anlegen' : forgot ? 'Link senden' : reset ? 'Passwort speichern' : 'Anmelden'}</button>
    ${mode === 'in' ? '<div style="text-align:center;margin-top:14px"><button type="button" class="link" id="forgotlink">Passwort vergessen?</button></div>' : ''}
    ${mode === 'in' ? '<button type="button" class="atrlink" id="lcommons">Commons</button>' : ''}
    ${forgot || reset ? '<div style="text-align:center;margin-top:14px"><button type="button" class="link" id="backlink">‹ Zurück zur Anmeldung</button></div>' : ''}</form>`;
  const f = document.getElementById('f'), err = document.getElementById('lerr'), ok = document.getElementById('lok');
  err.textContent = S.bootError || S.loginNote || ''; S.bootError = ''; S.loginNote = '';
  const sp = document.getElementById('showpw'); if (sp) sp.onchange = () => { f.password.type = sp.checked ? 'text' : 'password'; };
  const keep = () => { if (f.username) S.loginName = f.username.value; if (f.email) S.loginEmail = f.email.value; };
  $app.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => { keep(); S.loginMode = b.dataset.mode; viewCloudLogin(); });
  const la = document.getElementById('lcommons');
  if (la) la.onclick = async () => { err.textContent = ''; la.disabled = true; try { location.href = await TallyCloud.commonsAnmeldeUrl(appAdresse()); } catch (e) { err.textContent = e.message; la.disabled = false; } };
  const fl = document.getElementById('forgotlink'); if (fl) fl.onclick = () => { keep(); S.loginMode = 'forgot'; viewCloudLogin(); };
  const bl = document.getElementById('backlink');
  if (bl) bl.onclick = () => { keep(); if (reset) { history.replaceState(null, '', location.pathname + location.search); S.reset = null; } S.loginMode = 'in'; viewCloudLogin(); };
  f.onsubmit = async ev => {
    ev.preventDefault(); err.textContent = ''; ok.textContent = '';
    const btn = document.getElementById('lgo'); btn.disabled = true;
    try {
      if (forgot) {
        await TallyCloud.forgot(f.username.value);
        ok.textContent = 'Wenn für „' + TallyCloud.normalizeUsername(f.username.value) + '“ eine E-Mail-Adresse eingetragen ist, ist ein Link unterwegs. Das kann ein paar Minuten dauern, schau bitte auch im Spam-Ordner nach.';
        btn.disabled = false; return;
      }
      if (reset) {
        const r = await TallyCloud.resetPassword(S.reset.name, S.reset.token, f.password.value);
        history.replaceState(null, '', location.pathname + location.search);
        const name = S.reset.name; S.reset = null; S.loginMode = 'in'; S.loginName = name;
        if (r.angemeldet) { await boot(); toast('Passwort geändert, du bist angemeldet.'); }
        else { S.loginNote = ''; viewCloudLogin(); document.getElementById('lok').textContent = 'Passwort geändert. Bitte melde dich jetzt an.'; }
        return;
      }
      let r;
      if (reg) r = await TallyCloud.signUp(f.username.value, f.password.value, f.email.value); else r = await TallyCloud.signIn(f.username.value, f.password.value);
      S.loginName = ''; S.loginEmail = ''; S.loginMode = 'in';
      await boot();
      if (r && r.emailFehler) toast('Konto angelegt. Die E-Mail-Adresse konnte nicht gespeichert werden: ' + r.emailFehler + ' Du kannst sie unter „Profil“ nachtragen.', true);
    } catch (e) { err.textContent = e.message; btn.disabled = false; }
  };
}
// ---------- Beleg-Fotos (nur Website) ----------
const rcBtn = r => r.receipt_path ? ` <button type="button" class="link rcpt" data-rcpt="${esc(r.receipt_path)}" aria-label="Beleg-Foto ansehen">📎</button>` : '';
function bindReceipts() { $app.querySelectorAll('[data-rcpt]').forEach(b => b.onclick = ev => { ev.stopPropagation(); showReceipt(b.dataset.rcpt); }); }
// Foto anzeigen: wird nur mit Anmeldung geladen und nach dem Schließen wieder freigegeben
async function showReceipt(path) {
  const ov = document.createElement('div'); ov.className = 'overlay'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', 'Beleg-Foto');
  ov.innerHTML = '<div class="s" id="rload" style="color:#fff;font-size:15px">Foto wird geladen …</div><img id="rimg" alt="Beleg-Foto" class="hidden"><button type="button" class="btn small" id="rclose" style="max-width:320px;margin-top:14px">Schließen</button>';
  document.body.appendChild(ov);
  let url = null;
  const onKey = e => { if (e.key === 'Escape') close(); };
  const close = () => { if (url) URL.revokeObjectURL(url); document.removeEventListener('keydown', onKey); ov.remove(); };
  document.addEventListener('keydown', onKey);
  ov.querySelector('#rclose').onclick = close; ov.onclick = e => { if (e.target === ov) close(); };
  ov.querySelector('#rclose').focus();
  try { url = await TallyCloud.receiptBlobUrl(path); const img = ov.querySelector('#rimg'); img.src = url; img.classList.remove('hidden'); ov.querySelector('#rload').remove(); }
  catch (e) { const l = ov.querySelector('#rload'); if (l) l.textContent = e.message; }
}
// Foto verkleinern (längste Seite 1600 Pixel) und als JPEG neu speichern. Das spart Datenvolumen und entfernt
// versteckte Angaben wie den Aufnahmeort.
async function preparePhoto(file, maxSide = 1600) {
  if (!/^image\//.test(file.type) && !/\.(jpe?g|png|webp|heic|heif)$/i.test(file.name || '')) throw new Error('Das ist kein Bild.');
  let bmp;
  try { bmp = await createImageBitmap(file); }
  catch (e) {
    bmp = await new Promise((res, rej) => { const i = new Image(), u = URL.createObjectURL(file); i.onload = () => { URL.revokeObjectURL(u); res(i); };
      i.onerror = () => { URL.revokeObjectURL(u); rej(new Error('Dieses Bild konnte nicht gelesen werden. Bitte als JPEG oder PNG aufnehmen.')); }; i.src = u; });
  }
  const k = Math.min(1, maxSide / Math.max(bmp.width, bmp.height)), w = Math.max(1, Math.round(bmp.width * k)), h = Math.max(1, Math.round(bmp.height * k));
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); ctx.drawImage(bmp, 0, 0, w, h);
  if (bmp.close) bmp.close();
  const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.82));
  if (!blob) throw new Error('Das Foto konnte nicht verkleinert werden.');
  return blob;
}

// ---------- Installieren als App ----------
let installEvt = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; if (S.view === 'mehr' && S.user) viewMehr(); else if (S.view === 'kasse' && S.user && !inactive()) viewKasse(); });
addEventListener('appinstalled', () => { installEvt = null; if (S.view === 'mehr' && S.user) viewMehr(); });
const isStandalone = () => (matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
function installCard() {
  if (isStandalone()) return '';   // schon installiert: nichts anzuzeigen
  if (!installEvt && !isIos()) return '';   // Browser ohne Installieren-Knopf: keine Karte, die nichts tut
  if (installEvt) return '<div class="card"><div class="lbl">App</div><div class="s" style="margin-bottom:10px">Tally wie eine App auf dem Startbildschirm, ohne Browserleiste und auch bei schlechtem Netz.</div><button class="btn small" id="install">Als App installieren</button></div>';
  return `<div class="card"><div class="lbl">Als App installieren</div><div class="s">${isIos() ? 'Öffne diese Seite in Safari, tippe unten auf „Teilen“ (Quadrat mit Pfeil nach oben), dann auf „Zum Home-Bildschirm“. Öffne Tally danach vom Home-Bildschirm und melde dich dort einmal an: die App hat auf dem iPhone ihren eigenen Speicher, getrennt von Safari.' : 'Öffne das Browser-Menü (drei Punkte) und wähle „App installieren“ oder „Zum Startbildschirm hinzufügen“.'}</div></div>`;
}

// ---------- Foto-Box: Kamera, Galerie, mehrere Fotos mit Vorschau (Aufgaben, Kassensturz) ----------
function photoBoxHtml(id, label) {
  return `<div id="${id}"><label class="lbl">${label}</label>
    <div class="two" style="margin:0 0 8px"><button type="button" class="btn ghost small" data-pb="cam">📷 Foto aufnehmen</button><button type="button" class="btn ghost small" data-pb="gal">🖼 Aus Galerie</button></div>
    <input type="file" accept="image/*" capture="environment" class="hidden" data-pb="camin" aria-label="Foto aufnehmen">
    <input type="file" accept="image/*" multiple class="hidden" data-pb="galin" aria-label="Fotos aus der Galerie wählen">
    <div data-pb="thumbs" style="display:flex;flex-wrap:wrap;gap:10px;margin-bottom:12px"></div></div>`;
}
function photoBoxInit(id, onAdd) {
  const root = document.getElementById(id), items = [], thumbs = root.querySelector('[data-pb=thumbs]');
  const draw = () => {
    thumbs.innerHTML = items.map((x, i) => `<div style="position:relative"><img src="${x.url}" alt="Foto ${i + 1}" style="width:84px;height:84px;object-fit:cover;border-radius:12px;border:1px solid var(--line)"><button type="button" data-rm="${i}" aria-label="Foto ${i + 1} entfernen" style="position:absolute;top:-8px;right:-8px;background:#fff;border:1px solid var(--line);border-radius:999px;width:28px;height:28px;padding:0;font-size:14px;cursor:pointer">✕</button></div>`).join('');
    thumbs.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { const x = items.splice(+b.dataset.rm, 1)[0]; URL.revokeObjectURL(x.url); draw(); });
  };
  const add = async list => {
    for (const f of list) {
      if (items.length >= 10) { toast('Höchstens 10 Fotos.', true); break; }
      try { const blob = await preparePhoto(f); items.push({ blob, url: URL.createObjectURL(blob) }); } catch (e) { toast(e.message, true); }
    }
    draw(); if (onAdd && items.length) onAdd();
  };
  root.querySelector('[data-pb=cam]').onclick = () => root.querySelector('[data-pb=camin]').click();
  root.querySelector('[data-pb=gal]').onclick = () => root.querySelector('[data-pb=galin]').click();
  for (const k of ['camin', 'galin']) { const el = root.querySelector('[data-pb=' + k + ']'); el.onchange = () => { const fl = [...el.files]; el.value = ''; add(fl); }; }
  return { count: () => items.length, blobs: () => items.map(x => x.blob), clear: () => { items.forEach(x => URL.revokeObjectURL(x.url)); items.length = 0; draw(); } };
}
// Alle Fotos der Box nacheinander hochladen und die Pfade zurückgeben (zeigt den Fortschritt am Knopf)
async function uploadPhotos(box, btn) {
  const bl = box.blobs(), paths = [], label = btn && btn.textContent;
  try { for (let i = 0; i < bl.length; i++) { if (btn) btn.textContent = `Foto ${i + 1} von ${bl.length} wird hochgeladen …`; paths.push(await TallyCloud.uploadReceipt(bl[i])); } }
  finally { if (btn) btn.textContent = label; }
  return paths;
}
const photoButtons = (paths, prefix) => (paths || []).map((p, i) => `<button type="button" class="link rcpt" data-rcpt="${esc(p)}" aria-label="Foto ${i + 1} ansehen">${prefix || '📷'} ${i + 1}</button>`).join(' ');

// ---------- Gemeinsame Hilfen: Fenster von unten, Personenwahl, Tabellen-Download ----------
function openSheet(html, onMount) {
  const bg = document.createElement('div'); bg.className = 'sheet-bg';
  bg.innerHTML = `<div class="sheet" role="dialog" aria-modal="true"><div class="sheet-grab" aria-hidden="true"></div>${html}</div>`;
  document.body.appendChild(bg);
  requestAnimationFrame(() => bg.classList.add('on'));
  const onKey = e => { if (e.key === 'Escape') close(); };
  const close = () => { document.removeEventListener('keydown', onKey); bg.classList.remove('on'); setTimeout(() => bg.remove(), 220); };
  document.addEventListener('keydown', onKey);
  bg.onclick = e => { if (e.target === bg) close(); };
  if (onMount) onMount(bg.querySelector('.sheet'), close);
  return close;
}
// Tabelle als CSV (Semikolon, mit Umlauten für Excel und Google Tabellen) herunterladen. Zellen, die mit = + - @ beginnen, werden entschärft.
function downloadCsv(name, rows) {
  const cell = v => { let s = String(v == null ? '' : v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
  const text = '﻿' + rows.map(r => r.map(cell).join(';')).join('\r\n') + '\r\n';
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
const fileDate = () => ymd(new Date());
// ---------- Notizen (wie Apple Notizen): alle im Team sehen und ändern alle Notizen (nur Website) ----------
const IC_SEARCH = '<svg class="ic" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.6-3.6"/></svg>';
const IC_LINK = '<svg class="ic" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1.2 1.2"/><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1.2-1.2"/></svg>';
const IC_TRASH = '<svg class="ic" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M9 7V4.5h6V7M6.5 7l.8 12.5h9.4L17.5 7M10 11v5M14 11v5"/></svg>';
const IC_COMPOSE = '<svg class="ic" viewBox="0 0 24 24" width="25" height="25" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4.5H7.5a3 3 0 0 0-3 3v9a3 3 0 0 0 3 3h9a3 3 0 0 0 3-3V12"/><path d="m17.2 3.8 3 3-8.1 8.1-3.6.6.6-3.6z"/></svg>';
const ymd = d => new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const WEEKDAYS = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
const infoState = () => S.info || (S.info = { q: '', type: 'alle', items: [], more: false, next: 0, busy: false, seq: 0, error: '' });
const infoQuery = (st, offset) => { const p = { type: st.type, limit: 60 }; if (st.q.trim()) p.q = st.q.trim(); if (offset) p.offset = offset; return p; };
// Links: nur http und https werden zu Verweisen
const safeUrl = u => { try { const x = new URL(u); return x.protocol === 'http:' || x.protocol === 'https:' ? x.href : ''; } catch (e) { return ''; } };
const domainOf = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return u; } };
const URL_RE = /(?:https?:\/\/|www\.)[^\s<>"']+/gi;
const urlsOf = text => { const out = []; let m; URL_RE.lastIndex = 0; while ((m = URL_RE.exec(text || ''))) { const u = m[0].replace(/[.,;:!?)\]}]+$/, ''), h = safeUrl(/^www\./i.test(u) ? 'https://' + u : u); if (h && !out.includes(h) && out.length < 10) out.push(h); } return out; };
// Text sicher ausgeben, Suchbegriff markiert
function hlText(raw, q) {
  if (!raw) return '';
  if (!q) return esc(raw);
  const re = new RegExp('(' + q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'gi');
  return raw.split(re).map((s, i) => i % 2 ? '<mark>' + esc(s) + '</mark>' : esc(s)).join('');
}
const infoTime = s => { const d = String(s).slice(0, 10), t = String(s).slice(11, 16); return (d === today() ? 'Heute' : d === ymd(new Date(Date.now() - 864e5)) ? 'Gestern' : dDate(d)) + ', ' + t; };
const linkRow = (l, extra) => { const href = safeUrl(l); if (!href) return ''; return `<a class="ilink" href="${esc(href)}" target="_blank" rel="noopener noreferrer nofollow">${IC_LINK}<span class="ilt"><b>${esc(domainOf(l))}</b><small>${esc(l.replace(/^https?:\/\/(www\.)?/i, '').slice(0, 80))}</small>${extra || ''}</span></a>`; };
// Fotos erst laden, wenn sie ins Bild kommen (sie sind privat und brauchen die Anmeldung)
const thumbs = new Map();
let thumbObs = null;
function freeThumbs() { for (const u of thumbs.values()) { try { URL.revokeObjectURL(u); } catch (e) { /* egal */ } } thumbs.clear(); }
async function loadThumb(el) {
  const path = el.dataset.th; if (!path || el.dataset.ok) return;
  try {
    let u = thumbs.get(path); if (!u) { u = await TallyCloud.receiptBlobUrl(path); thumbs.set(path, u); }
    if (!el.isConnected) return;
    const img = document.createElement('img'); img.alt = el.dataset.alt || 'Foto'; img.src = u; el.prepend(img); el.dataset.ok = '1';
  } catch (e) { if (el.isConnected) el.classList.add('err'); }
}
function bindThumbs(root) {
  const els = [...root.querySelectorAll('[data-th]')];
  if (!('IntersectionObserver' in window)) return els.forEach(loadThumb);
  if (!thumbObs) thumbObs = new IntersectionObserver(es => es.forEach(en => { if (en.isIntersecting) { thumbObs.unobserve(en.target); loadThumb(en.target); } }), { rootMargin: '240px' });
  els.forEach(el => thumbObs.observe(el));
}
// Tage zählen (Datum als Text 'JJJJ-MM-TT', Zeitzone egal)
const dayNum = s => { const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return Math.floor(Date.UTC(y, m - 1, d) / 864e5); };
const dayDiff = it => dayNum(today()) - dayNum(it.updated_at);
// Abschnitte wie bei Apple Notizen: Heute, Gestern, Vorherige 7 Tage, Vorherige 30 Tage, dann je Monat (dieses Jahr) und je Jahr
function noteSection(it) {
  const d = dayDiff(it);
  if (d <= 0) return 'Heute'; if (d === 1) return 'Gestern'; if (d <= 7) return 'Vorherige 7 Tage'; if (d <= 30) return 'Vorherige 30 Tage';
  const y = +it.updated_at.slice(0, 4), m = +it.updated_at.slice(5, 7);
  return y === +today().slice(0, 4) ? MONTHS[m - 1] : String(y);
}
// Datum in der Zeile: heute die Uhrzeit, gestern "Gestern", diese Woche der Wochentag, sonst das Datum
function noteDateLabel(it) {
  const d = dayDiff(it);
  if (d <= 0) return it.updated_at.slice(11, 16); if (d === 1) return 'Gestern';
  const [y, m, dd] = it.updated_at.slice(0, 10).split('-').map(Number);
  if (d <= 7) return WEEKDAYS[new Date(Date.UTC(y, m - 1, dd)).getUTCDay()];
  return String(dd).padStart(2, '0') + '.' + String(m).padStart(2, '0') + '.' + String(y).slice(2);
}
const longDateTime = s => { const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return `${d}. ${MONTHS[m - 1]} ${y} um ${String(s).slice(11, 16)}`; };
// Titel = erste Zeile, Vorschau = der Rest in einer Zeile
function noteLines(it) {
  const lines = String(it.body || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean), np = (it.photos || []).length;
  return { title: lines[0] || (np ? (np === 1 ? 'Foto' : np + ' Fotos') : 'Neue Notiz'), rest: lines.slice(1).join(' ') };
}
function snippet(rest, q) {
  if (!q) return rest.slice(0, 140);
  const i = rest.toLowerCase().indexOf(q.toLowerCase()); if (i < 0) return rest.slice(0, 140);
  const s = Math.max(0, i - 25); return (s ? '…' : '') + rest.slice(s, s + 140);
}
function noteRow(it, q) {
  const { title, rest } = noteLines(it), th = (it.photos || [])[0];
  return `<button type="button" class="nrow" data-note="${it.id}"><span class="nmain"><b class="nt">${hlText(title.slice(0, 120), q)}</b><span class="nsub"><span class="nd">${esc(noteDateLabel(it))}${it.mine && (!it.updated_by || it.updated_by === it.by) ? '' : ' · ' + esc(it.updated_by || it.by)}</span><span class="np">${hlText(snippet(rest, q), q)}</span></span></span>${th ? `<span class="nth" data-th="${esc(th)}" data-alt="Foto"></span>` : ''}</button>`;
}
function drawInfoList() {
  const st = infoState(), box = document.getElementById('ilist'); if (!box) return;
  const q = st.q.trim();
  let html = '';
  if (st.error) html = `<div class="card"><div class="late" role="alert">${esc(st.error)}</div><button type="button" class="btn ghost small" id="iretry" style="margin-top:10px">Noch einmal versuchen</button></div>`;
  else if (st.busy && !st.items.length) html = '<div class="s" style="padding:22px 20px;text-align:center">Wird geladen …</div>';
  else if (!st.items.length) html = `<div class="nempty"><b>${q || st.type !== 'alle' ? 'Keine Treffer' : 'Keine Notizen'}</b><span>${q || st.type !== 'alle' ? 'Dazu gibt es keine Notiz.' : 'Tippe unten auf das Stift-Symbol und schreibe die erste Notiz. Alle im Team sehen und ändern sie.'}</span></div>`;
  else if (st.type === 'links') html = `<div class="ilist links">${st.items.flatMap(it => (it.links || []).map(l => linkRow(l, `<small class="iby">${esc(it.by)} · ${esc(infoTime(it.updated_at))}</small>`))).join('')}</div>`;
  else if (st.type === 'fotos') html = `<div class="igrid big">${st.items.flatMap(it => (it.photos || []).map(p => `<button type="button" class="ith" data-th="${esc(p)}" data-rcpt="${esc(p)}" aria-label="Foto von ${esc(it.by)} ansehen"><span class="ith-by">${esc(personInitials(it.by))}</span></button>`)).join('')}</div>`;
  else {
    const groups = []; let cur = null;
    st.items.forEach(it => { const s = noteSection(it); if (!cur || cur.s !== s) groups.push(cur = { s, rows: [] }); cur.rows.push(noteRow(it, q)); });
    html = groups.map(g => `<section class="nsect"><h2 class="nsec">${esc(g.s)}</h2><div class="ngroup">${g.rows.join('')}</div></section>`).join('');
  }
  if (st.more && !st.error) html += `<button type="button" class="btn ghost small imore" id="imore" ${st.busy ? 'disabled' : ''}>${st.busy ? 'Wird geladen …' : 'Mehr laden'}</button>`;
  box.innerHTML = html;
  const cnt = document.getElementById('ncount'); if (cnt) cnt.textContent = st.items.length ? `${st.items.length}${st.more ? '+' : ''} ${st.items.length === 1 && !st.more ? 'Notiz' : 'Notizen'}` : '';
  bindReceipts(); bindThumbs(box);
  box.querySelectorAll('[data-note]').forEach(b => b.onclick = () => { const it = st.items.find(x => x.id === +b.dataset.note); go('infoedit', { noteId: +b.dataset.note, noteSeed: it || null }); });
  const more = document.getElementById('imore'); if (more) more.onclick = () => loadInfo(false);
  const rt = document.getElementById('iretry'); if (rt) rt.onclick = () => loadInfo(true);
}
async function loadInfo(reset, soft) {
  const st = infoState(); if (st.busy && !reset) return;
  const my = ++st.seq; st.busy = true; st.error = '';
  if (reset && !soft) { st.items = []; st.more = false; st.next = 0; }
  drawInfoList();
  try {
    if (!online()) throw new Error('Die Notizen brauchen Internet.');
    const r = await api('info_list', infoQuery(st, reset ? 0 : st.next));
    if (my !== st.seq) return;
    st.items = reset ? r.items : st.items.concat(r.items); st.more = !!r.more; st.next = r.next || 0;
  } catch (e) { if (my === st.seq) st.error = e.message; }
  finally { if (my === st.seq) { st.busy = false; drawInfoList(); } }
}
function viewInfo() {
  const st = infoState();
  $app.innerHTML = `
    <div class="nhead"><h1>Notizen</h1></div>
    <div class="isearch">${IC_SEARCH}<input id="iq" type="search" inputmode="search" enterkeyhint="search" maxlength="100" placeholder="Suchen" autocomplete="off" autocapitalize="none" aria-label="Notizen durchsuchen" value="${esc(st.q)}"><button type="button" class="iclear ${st.q ? '' : 'hidden'}" id="iclear" aria-label="Suche leeren">✕</button></div>
    <div class="nchips" role="tablist" aria-label="Art">${[['alle', 'Alle'], ['fotos', 'Fotos'], ['links', 'Links']].map(([k, l]) => `<button type="button" role="tab" data-it="${k}" aria-selected="${st.type === k}" class="${st.type === k ? 'on' : ''}">${l}</button>`).join('')}</div>
    <div id="ilist"></div>
    <div class="nbar"><span id="ncount" class="ncount"></span><button type="button" id="add" class="ncomp" aria-label="Neue Notiz">${IC_COMPOSE}</button></div>`;
  const reload = () => loadInfo(true);
  const iq = document.getElementById('iq'), clr = document.getElementById('iclear'); let tm = null;
  iq.oninput = () => { clr.classList.toggle('hidden', !iq.value); clearTimeout(tm); tm = setTimeout(() => { if (st.q !== iq.value) { st.q = iq.value; reload(); } }, 350); };
  iq.onkeydown = e => { if (e.key === 'Enter') { clearTimeout(tm); st.q = iq.value; reload(); iq.blur(); } };
  clr.onclick = () => { iq.value = ''; clr.classList.add('hidden'); clearTimeout(tm); st.q = ''; reload(); iq.focus(); };
  $app.querySelectorAll('[data-it]').forEach(b => b.onclick = () => { st.type = b.dataset.it; $app.querySelectorAll('[data-it]').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-selected', String(x === b)); }); reload(); });
  document.getElementById('add').onclick = () => go('infoedit', { noteId: 0, noteSeed: null });
  loadInfo(true, !!st.items.length);
}
async function fetchNote(id) { const r = await api('info_list', { id }); return (r.items || [])[0] || null; }

// ===== Eine Notiz öffnen, schreiben und ändern (speichert von selbst) =====
async function viewInfoEdit() {
  const id = S.noteId || 0, seed = S.noteSeed && S.noteSeed.id === id ? S.noteSeed : null; S.noteSeed = null;
  let cur = seed ? { ...seed } : { id: 0, body: '', updated_at: '', by: S.user.name, updated_by: '', mine: true, can_delete: true, photos: [], links: [] };
  if (id && !seed) {
    $app.innerHTML = '<div class="top"><button class="back" id="nback0">‹ Notizen</button></div><div class="s" style="padding:22px 20px;text-align:center">Wird geladen …</div>';
    document.getElementById('nback0').onclick = () => go('info');
    try { const f = await fetchNote(id); if (!f) { toast('Diese Notiz gibt es nicht mehr.', true); return go('info'); } cur = f; } catch (e) { toast(e.message, true); return go('info'); }
    if (S.view !== 'infoedit') return;
  }
  const split = b => { const i = String(b || '').indexOf('\n'); return i < 0 ? [b || '', ''] : [b.slice(0, i), b.slice(i + 1)]; };
  $app.innerHTML = `
    <div class="top nedtop"><button class="back" id="nback">‹ Notizen</button><span class="nact">${id ? `<button type="button" class="nic" id="ndel" aria-label="Notiz löschen" ${cur.can_delete ? '' : 'hidden'}>${IC_TRASH}</button>` : ''}<button type="button" class="link nfin" id="ndone">Fertig</button></span></div>
    <div class="ned">
      <div class="ndatel" id="ndatel"></div>
      <input id="ntitle" class="ntitle-in" maxlength="200" placeholder="Titel" enterkeyhint="next" autocomplete="off" aria-label="Titel">
      <textarea id="nbody" class="nbody-in" maxlength="3790" placeholder="Notiz schreiben …" rows="3" aria-label="Text" data-mic></textarea>
      <div id="nmedia"></div>
      ${photoBoxHtml('pbnote', 'Fotos hinzufügen')}
      <div class="s nstat" id="nstat" role="status"></div>
    </div>`;
  const ti = document.getElementById('ntitle'), bo = document.getElementById('nbody'), stat = (t, bad) => { const e = document.getElementById('nstat'); if (e) { e.textContent = t; e.classList.toggle('late', !!bad); } };
  const join = () => { const t = ti.value.replace(/\s+$/, ''), b = bo.value.replace(/\s+$/, ''); return b ? t + '\n' + b : t; };
  const grow = () => { bo.style.height = 'auto'; bo.style.height = Math.max(bo.scrollHeight, 120) + 'px'; };
  const head = () => {
    const e = document.getElementById('ndatel'); if (!e) return;
    e.innerHTML = cur.updated_at ? `${esc(longDateTime(cur.updated_at))}${cur.by || cur.updated_by ? `<small>${cur.updated_by && cur.updated_by !== cur.by ? `Von ${esc(cur.by)}, zuletzt geändert von ${esc(cur.updated_by)}` : `Von ${esc(cur.by)}`}</small>` : ''}` : `${esc(longDateTime(today() + ' ' + new Date().toTimeString().slice(0, 5)))}<small>Neue Notiz von ${esc(S.user.name)}</small>`;
  };
  let mediaSig = '';
  const media = () => {
    const el = document.getElementById('nmedia'); if (!el) return;
    const ls = urlsOf(join()), ph = cur.photos || [];
    const h = (ls.length ? `<div class="ilinks">${ls.map(l => linkRow(l)).join('')}</div>` : '') + (ph.length ? `<div class="igrid n${Math.min(ph.length, 3)}">${ph.map(p => `<button type="button" class="ith" data-th="${esc(p)}" data-rcpt="${esc(p)}" aria-label="Foto ansehen"></button>`).join('')}</div>` : '');
    if (h === mediaSig) return; mediaSig = h; el.innerHTML = h;
    bindReceipts(); bindThumbs(el);
  };
  const fill = () => { const [t, b] = split(cur.body); ti.value = t; bo.value = b; grow(); head(); media(); };
  fill();
  let last = join(), timer = null, saving = false, dirty = false, gone = false;
  const box = photoBoxInit('pbnote', () => save(true));
  async function conflict() {
    let f = null; try { f = await fetchNote(cur.id); } catch (e) { /* unten */ }
    if (!f) { toast('Diese Notiz gibt es nicht mehr.', true); gone = true; return go('info'); }
    stat('Jemand hat diese Notiz inzwischen geändert.', true);
    openSheet(`<h3>${esc(f.updated_by || 'Jemand')} hat diese Notiz gerade geändert</h3><div class="s" style="margin-bottom:14px">Möchtest du deine Version behalten (die andere wird überschrieben) oder die andere Version laden (deine Änderungen gehen verloren)?</div>
      <button class="btn" id="cmine">Meine Version behalten</button><button class="btn ghost" id="cthe" style="margin-top:10px">Die andere Version laden</button>`, (sh, close) => {
      sh.querySelector('#cmine').onclick = () => { cur.updated_at = f.updated_at; close(); save(true); };
      sh.querySelector('#cthe').onclick = () => { cur = { ...cur, ...f }; fill(); last = join(); close(); stat(''); };
    });
  }
  async function save(force) {
    clearTimeout(timer);
    if (saving) { dirty = true; return false; }
    const text = join(), pics = box.count();
    if (!force && text === last && !pics) return true;
    if (!text.trim() && !pics && !(cur.photos || []).length) return true;
    if (!online()) { stat('Du bist offline. Die Notiz ist noch nicht gespeichert.', true); return false; }
    saving = true; stat('Wird gespeichert …'); let ok = false;
    try {
      const req = { body: text }; if (pics) req.photos = await uploadPhotos(box);
      let r;
      if (cur.id) { req.id = cur.id; if (cur.updated_at) req.expect = cur.updated_at; r = await api('info_update', req); }
      else { r = await api('info_add', req); cur.id = r.id; }
      cur.updated_at = r.updated_at; cur.updated_by = S.user.name; cur.body = text; last = text; ok = true;
      if (pics) { box.clear(); const f = await fetchNote(cur.id); if (f) cur = { ...cur, ...f }; }
      if (S.view === 'infoedit') { head(); media(); stat('Gespeichert'); const d = document.getElementById('ndel'); if (d) d.hidden = !cur.can_delete; }
    } catch (e) {
      if (e.status === 409) await conflict(); else { stat(e.message, true); toast(e.message, true); }
    } finally { saving = false; if (dirty && !gone) { dirty = false; save(); } }
    return ok;
  }
  const queue = () => { clearTimeout(timer); stat(''); timer = setTimeout(() => save(), 1200); };
  ti.oninput = () => { queue(); media(); };
  bo.oninput = () => { grow(); queue(); media(); };
  ti.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); bo.focus(); } };
  const onHide = () => { if (document.visibilityState === 'hidden' && S.view === 'infoedit') save(); };
  document.addEventListener('visibilitychange', onHide);
  const off = () => document.removeEventListener('visibilitychange', onHide);
  async function leave() {
    clearTimeout(timer);
    const text = join();
    if (cur.id && !text.trim() && !(cur.photos || []).length && !box.count()) {
      if (cur.can_delete) { try { await api('info_delete', { id: cur.id }); } catch (e) { /* bleibt */ } }
      off(); return go('info');
    }
    const ok = await save();
    if (!ok && join() !== last && !confirm('Die Notiz ist noch nicht gespeichert. Trotzdem schließen?')) return;
    off(); go('info');
  }
  document.getElementById('nback').onclick = leave;
  document.getElementById('ndone').onclick = leave;
  const del = document.getElementById('ndel');
  if (del) del.onclick = async () => {
    if (!confirm('Diese Notiz für alle löschen? Das kann nicht rückgängig gemacht werden.')) return;
    try { clearTimeout(timer); gone = true; await api('info_delete', { id: cur.id }); off(); toast('Notiz gelöscht.'); go('info'); } catch (e) { gone = false; toast(e.message, true); }
  };
  if (!id) ti.focus();
  // Geöffnet aus der Liste: still die neueste Fassung holen, solange noch nichts getippt wurde
  if (id && seed) fetchNote(id).then(f => { if (f && S.view === 'infoedit' && f.updated_at !== cur.updated_at && join() === last) { cur = f; fill(); last = join(); } }).catch(() => {});
}

// ---------- Diktieren (Sprache zu Text) ----------
// Der Browser hört zu und schreibt mit (Chrome und Android über Google, iPhone über Apple). Tally speichert keine Sprache.
// Wo der Browser das nicht kann (zum Beispiel in der installierten iPhone-App), hilft die Mikrofon-Taste der Tastatur.
const speechCtor = () => window.SpeechRecognition || window.webkitSpeechRecognition;
let dictating = null;
function dictate(el, btn) {
  if (dictating) { const d = dictating; dictating = null; d.stop(); return; }
  const SR = speechCtor();
  if (!SR) return toast(isIos() ? 'Tippe auf der Tastatur auf das Mikrofon und sprich. Das geht in jedem Textfeld.' : 'Dieser Browser kann nicht mitschreiben. Nutze die Diktierfunktion deiner Tastatur.', true);
  const rec = new SR(); dictating = rec; rec.lang = 'de-DE'; rec.interimResults = false; rec.continuous = false; rec.maxAlternatives = 1;
  const stop = () => { btn.classList.remove('on'); btn.setAttribute('aria-pressed', 'false'); if (dictating === rec) dictating = null; };
  rec.onresult = ev => {
    let text = ''; for (const r of ev.results) if (r.isFinal) text += r[0].transcript;
    text = text.trim(); if (!text) return;
    if (!el.value.trim()) text = text.charAt(0).toUpperCase() + text.slice(1);
    el.value = (el.value ? el.value.replace(/\s+$/, '') + ' ' : '') + text; el.dispatchEvent(new Event('input', { bubbles: true }));
  };
  rec.onerror = ev => {
    const m = { 'not-allowed': 'Das Mikrofon ist nicht erlaubt. Erlaube es in den Einstellungen des Browsers.', 'service-not-allowed': 'Hier ist Diktieren nicht erlaubt. Nutze die Mikrofon-Taste der Tastatur.',
      'no-speech': 'Ich habe nichts gehört. Tippe noch einmal und sprich dann.', 'audio-capture': 'Kein Mikrofon gefunden.', 'network': 'Für das Diktieren braucht der Browser Internet.' }[ev.error];
    if (m && ev.error !== 'aborted') toast(m, true);
  };
  rec.onend = stop;
  try { rec.start(); btn.classList.add('on'); btn.setAttribute('aria-pressed', 'true'); } catch (e) { stop(); toast('Diktieren konnte nicht starten.', true); }
}
// Felder mit data-mic bekommen ein Mikrofon-Knöpfchen (auch wenn die Seite neu gezeichnet wird)
function addMics() {
  $app.querySelectorAll('[data-mic]:not([data-mic-done])').forEach(el => {
    el.setAttribute('data-mic-done', '1');
    const b = document.createElement('button'); b.type = 'button'; b.className = 'mic'; b.textContent = '🎤'; b.setAttribute('aria-label', 'Diktieren, Sprache zu Text'); b.setAttribute('aria-pressed', 'false');
    b.onclick = () => dictate(el, b); el.after(b);
  });
}
if (BACKEND) new MutationObserver(addMics).observe($app, { childList: true, subtree: true });

// Datei sichern: auf dem iPhone über das Teilen-Menü ("In Dateien sichern"), sonst als Download
async function saveFile(name, text, mime) {
  try {
    const file = new File([text], name, { type: mime });
    if (isIos() && navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: name }); return; }
  } catch (e) { if (e && e.name === 'AbortError') return; }
  download(name, text, mime);
}

// ---------- Kasse ----------
async function loadKasse() { try { S.data = await api('entries'); if (S.view === 'kasse') viewKasse(); } catch (e) { if (!online()) viewKasse(); } }
async function loadKasseTasks() { try { await loadTasks(); if (S.view === 'kasse') viewKasse(); } catch (e) {} }
const todayStr = () => new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
const dueNow = () => (S.tasks || []).filter(t => t.status !== 'erledigt' && t.due_at && t.due_at.slice(0, 10) <= todayStr()).sort((a, b) => a.due_at < b.due_at ? -1 : 1);
// ---------- Hinweis auf der Startseite: installieren, Benachrichtigungen einschalten (nur Website, 7 Tage ausblendbar) ----------
const ONB_KEY = 'tally_onboard_later';
function onboardKind() {
  if (!CLOUD || inactive()) return '';
  try { const t = +localStorage.getItem(ONB_KEY); if (t && Date.now() - t < 7 * 864e5) return ''; } catch (e) { /* ohne Speicher immer zeigen */ }
  if (!isStandalone() && (isIos() || installEvt)) return 'install';
  if (pushApi() && Notification.permission === 'default') return 'push';
  return '';
}
function onboardHtml() {
  const k = onboardKind(); if (!k) return '';
  const later = '<button class="btn ghost small" data-onb="later" type="button">Später</button>';
  return k === 'install'
    ? `<div class="card onb"><div class="lbl">Tally auf den Home-Bildschirm</div>
        <div class="s" style="margin-bottom:12px">${isIos() ? 'Tippe in Safari unten auf „Teilen“, dann auf „Zum Home-Bildschirm“. Öffne Tally danach <b>vom Home-Bildschirm</b> und melde dich dort an. Nur so gehen Benachrichtigungen auf dem iPhone.' : 'Wie eine App auf dem Startbildschirm, auch bei schlechtem Netz, und mit Benachrichtigungen.'}</div>
        <div class="two">${isIos() ? '<button class="btn small" data-onb="go" type="button">Mehr dazu</button>' : '<button class="btn small" data-onb="install" type="button">Installieren</button>'}${later}</div></div>`
    : `<div class="card onb"><div class="lbl">Benachrichtigungen</div>
        <div class="s" style="margin-bottom:12px">Bekomme eine Nachricht aufs Handy, wenn jemand anderes eine Aufgabe erledigt, ein Problem meldet oder einen Kassensturz macht.</div>
        <div class="two"><button class="btn small" data-onb="go" type="button">Einschalten</button>${later}</div></div>`;
}
function bindOnboard() {
  $app.querySelectorAll('[data-onb]').forEach(b => b.onclick = async () => {
    const w = b.dataset.onb;
    if (w === 'later') { try { localStorage.setItem(ONB_KEY, String(Date.now())); } catch (e) { /* egal */ } viewKasse(); }
    else if (w === 'go') go('mehr');
    else if (w === 'install') { const ev = installEvt; installEvt = null; if (!ev) return viewKasse(); ev.prompt(); try { await ev.userChoice; } catch (e) { /* egal */ } viewKasse(); }
  });
}

function viewKasse() {
  const d = S.data, q = queue().filter(x => !x.rejected), rej = queue().filter(x => x.rejected), due = dueNow();
  const pendingSum = q.reduce((a, e) => a + entryCents(e), 0);
  const bal = d ? d.balance_cents + pendingSum : null;
  const rows = [
    ...q.slice().reverse().map(e => ({ pending: true, text: e.text || 'Korrektur', category: e.category, beleg_nr: e.beleg_nr, amount_cents: entryCents(e), booking_date: e.booking_date })),
    ...(d ? d.entries : [])
  ];
  $app.innerHTML = `
    <div class="dgrid"><div class="dcol-a">
    <div class="top"><b>Kasse</b>${isChef() ? '<span class="tag"><button class="link" id="sturzlist">Kassenstürze ›</button></span>' : ''}</div>
    ${onboardHtml()}
    ${LOCAL && d && d.local && d.local.warn ? `<div class="card overdue"><div style="font-weight:700;color:var(--red)">Noch nicht gesichert</div><div class="s" style="margin-top:4px">Deine Buchungen liegen nur in diesem Browser. ${d.local.last_backup ? 'Letzte Sicherung vor ' + d.local.days + ' Tagen.' : 'Es gibt noch keine Sicherung.'} Unter „Profil“ kannst du sie herunterladen.</div></div>` : ''}
    <div class="card"><div class="lbl">Aktueller Bestand</div><div class="big">€ ${bal === null ? '…' : eur(bal)}</div>
      ${d && d.last_closing ? `<div class="s" style="margin-top:6px">Letzter Kassensturz: ${dDate(d.last_closing.created_at)} ${dTime(d.last_closing.created_at)}${d.last_closing.diff_cents ? ` · Differenz ${signed(d.last_closing.diff_cents)} €` : ' · ohne Differenz'}</div>` : ''}</div>
    ${rej.length ? `<div class="card overdue"><h3 style="color:var(--red);font-size:15px;margin-bottom:6px">⚠ Abgelehnte Buchungen (${rej.length})</h3>
      <div class="s" style="margin-bottom:8px">Das Geld hat sich bewegt, die Buchung wurde aber nicht gespeichert. Bitte prüfen.</div>
      ${rej.map(e => `<div class="item" style="cursor:default"><div>${esc(e.text || 'Korrektur')} · ${esc(e.category || '')}<div class="s" style="color:var(--red)">${esc(e.rejected)}</div>
        <div style="margin-top:6px"><button class="link" data-retry="${esc(e.uuid)}">Erneut senden</button> · <button class="link" data-edit="${esc(e.uuid)}">Neu erfassen</button> · <button class="link" style="color:var(--muted)" data-drop="${esc(e.uuid)}">Verwerfen</button></div></div>
        <b class="${entryCents(e) > 0 ? 'plus' : 'minus'}">${signed(entryCents(e))}</b></div>`).join('')}</div>` : ''}
    <div class="two"><button class="btn green" data-new="1">+ Einlage</button><button class="btn red" data-new="-1">− ${isChef() ? 'Entnahme' : 'Ausgabe'}</button></div>
    ${due.length ? `<div class="card duec ${due.some(t => t.due_at.slice(0, 10) < todayStr()) ? 'hasover' : ''}"><div class="dueh"><b>Fällige To-dos · ${due.length}</b><button class="link" id="dueall">Alle ›</button></div>
      ${due.slice(0, 3).map(t => { const o = isOverdue(t); return `<div class="duer" data-task="${t.id}"><div><div class="tt ${o ? 'late' : ''}">${esc(t.title)}</div><div class="s">von ${esc(t.created_by_name || '')}</div></div><span class="dchip ${o ? 'o' : 't'}">${o ? 'Überfällig' : 'Heute'}</span></div>`; }).join('')}</div>` : ''}
    </div><div class="dcol-b">
    <div class="card" style="padding:6px 18px">
      ${rows.length ? rows.map(r => `<div class="item" ${r.id && (!isChef() || r.created_by === S.user.name) ? `data-entry="${r.id}"` : 'style="cursor:default"'}>
          <div>${esc(r.text)}${rcBtn(r)}<div class="s">${r.category ? esc(r.category) + ' · ' : ''}${r.lfd_nr ? 'Nr. ' + r.lfd_nr + ' · ' : ''}${r.beleg_nr ? 'Beleg ' + esc(r.beleg_nr) + ' · ' : ''}${esc(dDay(r.booking_date))}${r.created_at ? ' · ' + dTime(r.created_at) : ''}</div>
          ${r.pending ? '<div class="pending">⏳ wird nachgesendet</div>' : ''}</div>
          <div style="text-align:right"><b class="${r.corrects_id ? 'korr' : r.amount_cents > 0 ? 'plus' : 'minus'}">${signed(r.amount_cents)}</b>${r.created_by ? `<div class="s">${sep() && r.created_by_role === 'chef' ? '👤 ' : ''}${esc(r.created_by)}</div>` : ''}</div></div>`).join('')
        : `<div class="s" style="padding:14px 0">Noch keine Buchungen.</div>`}
    </div>
    <button class="card alllink" id="tobuch">Alle Buchungen ›</button>
    </div></div>
    ${isChef() ? `<div class="pad" style="margin-bottom:20px"><a class="btn ghost small" href="api.php?action=export" style="text-decoration:none">Kassenbuch als CSV exportieren</a></div>` : ''}`;
  $app.querySelectorAll('[data-new]').forEach(b => b.onclick = () => go('entry', { entryForm: { sign: +b.dataset.new }, corrects: null }));
  bindReceipts();
  $app.querySelectorAll('[data-entry]').forEach(el => el.onclick = () => {
    const e = S.data.entries.find(x => x.id == el.dataset.entry);
    go('entry', { corrects: e, entryForm: { sign: e.amount_cents > 0 ? -1 : 1 } });
  });
  bindOnboard();
  $app.querySelectorAll('[data-retry]').forEach(b => b.onclick = () => { setQueue(queue().map(x => x.uuid === b.dataset.retry ? { ...x, rejected: undefined } : x)); flush(); });
  $app.querySelectorAll('[data-drop]').forEach(b => b.onclick = () => { if (confirm('Abgelehnte Buchung wirklich verwerfen?')) { setQueue(queue().filter(x => x.uuid !== b.dataset.drop)); viewKasse(); } });
  $app.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => { const e = queue().find(x => x.uuid === b.dataset.edit); setQueue(queue().filter(x => x.uuid !== e.uuid)); go('entry', { entryForm: { sign: entryCents(e) > 0 ? 1 : -1, prefill: e }, corrects: null }); });
  const sl = document.getElementById('sturzlist'); if (sl) sl.onclick = () => go('verlauf');
  $app.querySelectorAll('[data-task]').forEach(el => el.onclick = () => go('task', { taskId: +el.dataset.task }));
  const da = document.getElementById('dueall'); if (da) da.onclick = () => go('todos');
  document.getElementById('tobuch').onclick = () => go('buch', { buchFrom: 'kasse', buchMonth: null, buchKind: '' });
}

function viewEntry() {
  const c = S.corrects, sign = S.entryForm.sign;
  // Kategorien: gleich = Einlage | Ausgabe/Entnahme für beide; getrennt = alte Rollenregeln
  const cats = c ? [] : sign > 0 ? ['Einlage'] : isChef() ? ['Entnahme'] : isStaff() ? ['Ausgabe'] : ['Ausgabe', 'Entnahme'];
  const verb = { Einlage: 'einlegen', Ausgabe: 'ausgeben', Entnahme: 'entnehmen' };
  $app.innerHTML = `
    <div class="top"><button class="back" id="back">‹ ${c ? 'Korrektur buchen' : sign > 0 ? 'Einlage' : cats.length > 1 ? 'Ausgabe / Entnahme' : cats[0]}</button></div>
    ${c ? `<div class="card"><div class="lbl">Eintrag Nr. ${c.lfd_nr} (bleibt unverändert)</div><b>${esc(c.text)}</b> <b class="${c.amount_cents > 0 ? 'plus' : 'minus'}" style="float:right">${signed(c.amount_cents)}</b>
      <div class="s" style="margin-top:8px">Einträge können nicht geändert oder gelöscht werden. Eine Korrektur wird als eigene Zeile gebucht.</div></div>` : ''}
    <form class="pad" id="f">
      ${c ? `<div class="sign"><button type="button" data-s="1" class="p">+ Plus</button><button type="button" data-s="-1" class="m">− Minus</button></div>` : ''}
      ${c ? '' : `<label class="lbl">Kategorie</label><div class="filt" style="margin:0 0 14px" id="cats">${cats.map((k, i) => `<button type="button" data-cat="${k}" class="${i ? '' : 'on'}">${k}</button>`).join('')}</div>`}
      <label class="lbl">Betrag in €</label><input name="amount" class="amount" inputmode="decimal" placeholder="0,00" aria-label="Betrag in Euro" required autofocus autocomplete="off">
      ${c ? '' : `<div class="filt" style="margin:0 0 16px" id="quick">${[50, 100, 500, 1000].map(v => `<button type="button" data-q="${v}">${v === 1000 ? '1.000' : v} €</button>`).join('')}</div>`}
      <label class="lbl">Text</label><input name="text" placeholder="${c ? 'Grund der Korrektur' : sign > 0 ? 'z. B. Bargeld in die Kasse' : 'z. B. Tankstelle oder Bargeld zur Bank'}" ${c ? '' : 'required'} maxlength="200" data-mic>
      <div class="two" style="margin:0"><div><label class="lbl">Beleg-Nr.</label><input name="beleg_nr" placeholder="optional"></div>
      <div><label class="lbl">Datum</label><input name="booking_date" type="date" value="${today()}" min="${minBookDate()}" max="${today()}" required></div></div>
      ${CLOUD ? `<label class="lbl" style="margin-top:14px">Beleg-Foto (optional)</label>
        <div class="two" style="margin:0 0 8px"><button type="button" class="btn ghost small" id="cam">📷 Foto aufnehmen</button><button type="button" class="btn ghost small" id="gal">🖼 Aus Galerie</button></div>
        <input type="file" id="camin" accept="image/*" capture="environment" class="hidden" aria-label="Foto aufnehmen">
        <input type="file" id="galin" accept="image/*" class="hidden" aria-label="Foto aus der Galerie wählen">
        <div id="prev" class="hidden" style="margin-bottom:14px"><img id="previmg" alt="Vorschau des Beleg-Fotos" style="width:100%;max-height:260px;object-fit:contain;border-radius:14px;background:#fff;border:1px solid var(--line)"><button type="button" class="link" id="rmphoto" style="margin-top:6px">Foto entfernen</button></div>` : ''}
      ${!c ? `<div class="card" style="margin:0 0 14px;padding:14px"><div class="s">Wird gebucht als <b>${esc(S.user.name)}</b>, mit Datum und Uhrzeit. Bestand danach: <b id="after">${S.data ? '€ ' + eur(S.data.balance_cents) : '…'}</b></div></div>` : ''}
      <button class="btn ${sign > 0 ? 'green' : 'red'}" id="save"></button></form>`;
  const f = document.getElementById('f'), fa = f.amount, sv = document.getElementById('save'), af = document.getElementById('after');
  const cat = () => { const b = $app.querySelector('[data-cat].on'); return b ? b.dataset.cat : null; };
  // Button zeigt den Betrag: „+ 100,00 € einlegen“ / „− 100,00 € ausgeben“ / „− 100,00 € entnehmen“
  const upd = () => {
    const v = parseCents(fa.value), s = S.entryForm.sign, k = cat();
    $app.querySelectorAll('[data-q]').forEach(x => x.classList.toggle('on', +x.dataset.q * 100 === v));
    if (c) sv.textContent = v ? `${s > 0 ? '+' : '−'} ${eur(v)} € korrigieren` : 'Korrektur speichern';
    else sv.textContent = v ? `${s > 0 ? '+' : '−'} ${eur(v)} € ${verb[k]}` : `${s > 0 ? '+' : '−'} ${k} buchen`;
    const neg = !c && S.data && online() && S.data.balance_cents + s * v < 0;
    if (af && S.data) af.textContent = neg ? 'unter null, nicht möglich' : '€ ' + eur(S.data.balance_cents + s * v);
    sv.disabled = !!neg; if (neg) sv.textContent = 'Zu wenig Bargeld in der Kasse';
  };
  const setSign = s => { S.entryForm.sign = s; $app.querySelectorAll('[data-s]').forEach(b => b.classList.toggle('on', +b.dataset.s === s)); sv.className = 'btn ' + (s > 0 ? 'green' : 'red'); upd(); };
  $app.querySelectorAll('[data-s]').forEach(b => b.onclick = () => setSign(+b.dataset.s));
  if (c) setSign(sign);
  const pf = S.entryForm.prefill; if (pf) { fa.value = eur(Math.abs(entryCents(pf))); f.text.value = pf.text; f.beleg_nr.value = pf.beleg_nr; f.booking_date.value = pf.booking_date;
    if (cats.includes(pf.category)) $app.querySelectorAll('[data-cat]').forEach(x => x.classList.toggle('on', x.dataset.cat === pf.category)); S.entryForm.prefill = null; }
  $app.querySelectorAll('[data-cat]').forEach(b => b.onclick = () => { $app.querySelectorAll('[data-cat]').forEach(x => x.classList.toggle('on', x === b)); upd(); });
  $app.querySelectorAll('[data-q]').forEach(b => b.onclick = () => { fa.value = eur(+b.dataset.q * 100); upd(); });
  fa.addEventListener('input', upd); upd();
  // Beleg-Foto: Kamera oder Galerie, wird vor dem Hochladen verkleinert
  let photo = null, prevUrl = null, busy = false;
  const dropPreview = () => { if (prevUrl) URL.revokeObjectURL(prevUrl); prevUrl = null; };
  if (CLOUD) {
    const prev = document.getElementById('prev'), pimg = document.getElementById('previmg');
    const setPhoto = async file => {
      if (!file) return;
      try { photo = await preparePhoto(file); } catch (err) { photo = null; return toast(err.message, true); }
      dropPreview(); prevUrl = URL.createObjectURL(photo); pimg.src = prevUrl; prev.classList.remove('hidden');
    };
    document.getElementById('cam').onclick = () => document.getElementById('camin').click();
    document.getElementById('gal').onclick = () => document.getElementById('galin').click();
    ['camin', 'galin'].forEach(id => { const el = document.getElementById(id); el.onchange = () => { const fl = el.files[0]; el.value = ''; setPhoto(fl); }; });
    document.getElementById('rmphoto').onclick = () => { photo = null; dropPreview(); pimg.removeAttribute('src'); prev.classList.add('hidden'); };
  }
  document.getElementById('back').onclick = () => { dropPreview(); go('kasse'); };
  f.onsubmit = async ev => {
    ev.preventDefault(); if (busy) return; const fd = new FormData(ev.target);
    const cents = parseCents(fd.get('amount'));
    if (cents <= 0) return toast('Bitte einen gültigen Betrag eingeben.', true);
    const e = { uuid: uuid(), amount_cents: S.entryForm.sign * cents, text: String(fd.get('text')).trim(),
      beleg_nr: String(fd.get('beleg_nr')).trim(), booking_date: fd.get('booking_date') };
    if (CLOUD && S.user.book_id) e.book = S.user.book_id;   // zu welchem Kassenbuch die Buchung gehört (geht nie an den Server)
    if (c) e.corrects_id = c.id; else e.category = cat();
    if (S.data && S.data.balance_cents + (S.entryForm.sign * cents) < 0 && online()) return toast('Zu wenig Bargeld in der Kasse.', true);
    if (photo) { // erst das Foto hochladen, dann mit dem Pfad buchen (Fotos brauchen Internet)
      if (!online()) return toast('Für ein Foto brauchst du Internet. Ohne Foto kannst du auch offline buchen.', true);
      busy = true; sv.disabled = true; sv.textContent = 'Foto wird hochgeladen …';
      try { e.receipt_path = await TallyCloud.uploadReceipt(photo); }
      catch (err) { busy = false; sv.disabled = false; upd(); return toast(err.message, true); }
    }
    dropPreview();
    setQueue([...queue(), e]); // zuerst lokal sichern, dann senden
    go('kasse');
    if (!online()) return toast('Offline gespeichert, wird nachgesendet.');
    await flush();
    // "Gebucht." nur, wenn die Buchung wirklich den Server erreicht hat und dort angenommen wurde
    const rest = queue().find(x => x.uuid === e.uuid);
    if (!rest) toast('Gebucht.');
    else if (!rest.rejected) toast('Gespeichert, wird nachgesendet.');
    // abgelehnt: flush() hat den Grund schon gemeldet, die Buchung steht oben unter "Abgelehnte Buchungen"
  };
}

// ---------- Kassensturz ----------
async function viewSturz() {
  if (!S.data) { try { S.data = await api('entries'); } catch (e) {} }
  const soll = S.data ? S.data.balance_cents : null, q = queue().length;
  $app.innerHTML = `
    <div class="top"><b>Kassensturz</b><button class="link" id="hist">Verlauf</button></div>
    ${q ? `<div class="card s" style="color:#b45309">Es warten noch ${q} Buchung(en) auf das Nachsenden. Bitte erst online gehen.</div>` : ''}
    <div class="card"><div class="lbl">Soll laut Kassenbuch</div><div style="font-size:30px;font-weight:800">€ ${soll === null ? '…' : eur(soll)}</div></div>
    <div class="card"><label class="lbl">Gezählter Bargeldbestand in €</label><input id="ist" inputmode="decimal" placeholder="0,00" style="font-size:28px;font-weight:800;margin:6px 0 0"></div>
    <div id="diff"></div>
    <div class="pad"><textarea id="note" placeholder="Notiz zur Differenz …" class="hidden" data-mic></textarea>
    ${CLOUD ? photoBoxHtml('pbsturz', 'Foto vom gezählten Geld (optional)') : ''}
    <button class="btn" id="close" disabled>Tag abschließen</button></div>`;
  const box = CLOUD ? photoBoxInit('pbsturz') : null;
  const ist = document.getElementById('ist'), note = document.getElementById('note'), btn = document.getElementById('close'), dv = document.getElementById('diff');
  const upd = () => {
    const c = parseAmount(ist.value);
    if (c === null || c < 0 || soll === null) { dv.innerHTML = ''; note.classList.add('hidden'); btn.disabled = true; return; }
    const diff = c - soll;
    dv.innerHTML = diff ? `<div class="diff bad">Differenz: ${signed(diff)} €<div style="font-size:14px;font-weight:500;margin-top:4px">Bitte Grund angeben, bevor du abschließt.</div></div>`
                        : `<div class="diff ok">✓ Keine Differenz</div>`;
    note.classList.toggle('hidden', !diff);
    btn.disabled = q > 0 || (diff !== 0 && note.value.trim() === '');
  };
  ist.oninput = upd; note.oninput = upd;
  document.getElementById('hist').onclick = () => go('verlauf');
  btn.onclick = async () => {
    if (btn.dataset.busy) return;
    try {
      const body = { counted: plain(parseAmount(ist.value)), note: note.value };
      if (box && box.count()) {
        if (!online()) return toast('Für Fotos brauchst du Internet.', true);
        btn.dataset.busy = '1'; btn.disabled = true; body.photos = await uploadPhotos(box, btn);
      }
      const r = await api('closing', body); S.data = null; if (box) box.clear(); toast(r.diff_cents ? 'Tag mit Differenz abgeschlossen.' : 'Tag abgeschlossen, keine Differenz.'); go('kasse'); loadKasse(); }
    catch (e) { toast(e.message, true); }
    finally { delete btn.dataset.busy; btn.disabled = false; if (document.body.contains(btn)) upd(); }
  };
}
// ---------- Alle Buchungen (Verlauf der Buchungen) ----------
const monthName = m => new Date(m + '-01T12:00').toLocaleDateString('de-AT', { month: 'long', year: 'numeric' });
const dayHead = d => new Date(d + 'T12:00').toLocaleDateString('de-AT', { weekday: 'short' }).replace('.', '').toUpperCase() + ', ' + d.slice(8, 10).replace(/^0/, '') + '.' + d.slice(5, 7).replace(/^0/, '') + '.';
const effCat = r => r.corrects_id ? r.corrects_cat : r.category;
async function viewBuch() {
  const back = S.buchFrom === 'mehr' ? 'mehr' : 'kasse', kind = S.buchKind || '';
  $app.innerHTML = `<div class="top"><b>Buchungen</b><span class="tag"><button class="link" id="back">‹ ${back === 'mehr' ? 'Profil' : 'Kasse'}</button></span></div><div id="bk"><div class="card"><div class="s">Lädt …</div></div></div>`;
  document.getElementById('back').onclick = () => go(back);
  let b; try { b = await api('book' + (S.buchMonth ? '&month=' + S.buchMonth : '')); } catch (e) { document.getElementById('bk').innerHTML = `<div class="card"><div class="s">${online() ? esc(e.message) : 'Die Buchungen sind offline nicht verfügbar.'}</div></div>`; return; }
  if (S.view !== 'buch') return;
  const i = b.months.indexOf(b.month), older = b.months[i + 1], newer = i > 0 ? b.months[i - 1] : null;
  const byId = {}; b.entries.forEach(e => byId[e.id] = e);
  const kids = {}; b.entries.forEach(e => { if (e.corrects_id && byId[e.corrects_id]) (kids[e.corrects_id] = kids[e.corrects_id] || []).push(e); });
  const dayBal = {}; b.entries.forEach(e => dayBal[e.booking_date] = e.balance_cents);
  const shown = b.entries.filter(e => !kind || effCat(e) === kind);
  const days = {}; shown.slice().reverse().forEach(e => { if (e.corrects_id && byId[e.corrects_id]) return; (days[e.booking_date] = days[e.booking_date] || []).push(e); });
  const line = r => `<div class="bitem"><div>${esc(r.category)}${rcBtn(r)}<div class="s">${r.beleg_nr ? esc(r.beleg_nr) + ' · ' : 'Nr. ' + r.lfd_nr + ' · '}${esc(r.text)}${r.created_at ? ' · ' + dTime(r.created_at) : ''}</div></div>
      <div style="text-align:right"><b class="${r.amount_cents > 0 ? 'plus' : 'minus'}">${signed(r.amount_cents)} €</b><div class="s">${esc(r.created_by)}</div></div></div>
    ${(kids[r.id] || []).filter(k => !kind || effCat(k) === kind).map(k => `<div class="bkorr"><div>Korrektur zu ${esc(r.beleg_nr || 'Nr. ' + r.lfd_nr)}<div class="s">${esc(k.text)}${k.booking_date !== r.booking_date ? ' · ' + dDay(k.booking_date) : ''}${k.created_at ? ' · ' + dTime(k.created_at) : ''}</div></div><div style="text-align:right;white-space:nowrap">${signed(k.amount_cents)} €<div class="s">${esc(k.created_by)}</div></div></div>`).join('')}`;
  const sturz = d => { const c = (b.closings || []).filter(x => x.closing_date === d).pop();
    return !c ? (d === todayStr() ? '<div class="bst open">Kassensturz noch offen</div>' : '<div class="bst open">Kein Kassensturz</div>') : c.diff_cents ? `<div class="bst bad">⚠ Differenz ${signed(c.diff_cents)} € · ${dTime(c.created_at)}</div>` : `<div class="bst ok">✓ stimmt · ${dTime(c.created_at)}</div>`; };
  const csv = 'api.php?action=export&month=' + b.month + (kind ? '&kind=' + kind : '');
  document.getElementById('bk').innerHTML = `
    <div class="mnav"><button class="link" id="mold" ${older ? '' : 'disabled'} aria-label="Vormonat">‹</button><b>${esc(monthName(b.month))}</b><button class="link" id="mnew" ${newer ? '' : 'disabled'} aria-label="Nächster Monat">›</button></div>
    <div class="bfilt">${[['', 'Alle'], ['Einlage', 'Einlage'], ['Ausgabe', 'Ausgabe'], ['Entnahme', 'Entnahme']].map(([k, l]) => `<button class="${k === kind ? 'on' : ''}" data-kind="${k}">${l}</button>`).join('')}</div>
    ${!sep() || isChef() ? `<div class="bcsv"><a href="${csv}" id="csv">CSV ⇩</a></div>` : ''}
    ${Object.keys(days).length ? Object.keys(days).map(d => `<div class="dayh"><span>${esc(dayHead(d))}</span></div>
      <div class="card bday">${days[d].map(line).join('')}<div class="bfoot">${sturz(d)}<b>Bestand ${eur(dayBal[d])} €</b></div></div>`).join('')
      : `<div class="card"><div class="s">${kind ? 'Keine Buchungen dieser Art in diesem Monat.' : 'Keine Buchungen in diesem Monat.'}</div></div>`}
    <div class="s" style="text-align:center;padding:4px 20px 20px">Buchungen werden nie gelöscht. Korrekturen stehen grau unter der Original-Buchung.</div>`;
  bindReceipts();
  const mo = document.getElementById('mold'), mn = document.getElementById('mnew');
  if (older) mo.onclick = () => { S.buchMonth = older; viewBuch(); $app.scrollTop = 0; };
  if (newer) mn.onclick = () => { S.buchMonth = newer; viewBuch(); $app.scrollTop = 0; };
  $app.querySelectorAll('[data-kind]').forEach(x => x.onclick = () => { S.buchKind = x.dataset.kind; S.buchMonth = b.month; viewBuch(); });
}

async function viewVerlauf() {
  const chef = isChef(), mayComment = !sep() || chef;
  $app.innerHTML = `<div class="top"><button class="back" id="back">‹ Kassenstürze</button></div><div class="card" id="l" style="padding:6px 18px"><div class="s" style="padding:14px 0">Lädt …</div></div>`;
  document.getElementById('back').onclick = () => go(chef ? 'kasse' : 'sturz');
  try {
    const { closings } = await api('closings');
    document.getElementById('l').innerHTML = closings.length ? closings.map(k => `<div class="item" style="cursor:default"><div>${dDate(k.created_at)} · ${dTime(k.created_at)}
      <div class="s">Soll ${eur(k.soll_cents)} · Ist ${eur(k.ist_cents)} · ${esc(k.created_by_name)}</div>${k.note ? `<div class="s">„${esc(k.note)}“</div>` : ''}${k.photos && k.photos.length ? `<div style="margin-top:4px">${photoButtons(k.photos)}</div>` : ''}${(k.comments || []).map(c => `<div class="s" style="color:var(--blue)">💬 ${esc(c.created_by_name)}: ${esc(c.text)}</div>`).join('')}
      ${mayComment && k.diff_cents ? `<div style="margin-top:6px"><button class="link" data-com="${k.id}">Kommentieren</button></div>` : ''}</div>
      <b class="${k.diff_cents ? 'minus' : 'plus'}">${k.diff_cents ? '⚠ ' + signed(k.diff_cents) : '✓ stimmt'}</b></div>`).join('') : '<div class="s" style="padding:14px 0">Noch kein Kassensturz.</div>';
    bindReceipts();
    $app.querySelectorAll('[data-com]').forEach(b => b.onclick = async () => {
      const t = prompt('Kommentar zur Differenz:'); if (!t || !t.trim()) return;
      try { await api('closing_comment', { closing_id: +b.dataset.com, text: t.trim() }); toast('Kommentar gespeichert.'); viewVerlauf(); } catch (e) { toast(e.message, true); }
    });
  } catch (e) { toast(e.message, true); }
}

// ---------- To-dos ----------
// Frist als Zeitpunkt (nur Datum = 09:00 Uhr, wie in der Datenbank)
const dueTs = t => { if (!t.due_at) return null; const x = new Date(t.due_at.length === 10 ? t.due_at + 'T09:00' : t.due_at.replace(' ', 'T')); return isNaN(x) ? null : x.getTime(); };
const isOverdue = t => t.status !== 'erledigt' && dueTs(t) !== null && dueTs(t) < Date.now();
const dueLabel = t => !t.due_at ? '' : (isOverdue(t) ? '⏰ ' : '📅 ') + dDate(t.due_at) + (t.due_at.length > 10 ? ', ' + t.due_at.slice(11, 16) : '');
// Wichtigkeit 1 bis 5 mit fünf Farben (Farben in style.css: --w1 bis --w5)
const IMP = { 1: 'Kann warten', 2: 'Normal', 3: 'Wichtig', 4: 'Dringend', 5: 'Sofort' };
const impBadge = n => `<span class="imp i${n}" title="Wichtigkeit ${n}: ${IMP[n]}">${n}</span>`;
// Wichtigkeit als fünf Balken: 1 = ein grüner Balken, 5 = alle fünf, rot (Farben --m1 bis --m5 in style.css)
const impBars = n => `<span class="mbars m${n}" role="img" aria-label="Wichtigkeit ${n} von 5: ${IMP[n]}">${[1, 2, 3, 4, 5].map(i => `<i${i <= n ? ' class="on"' : ''}></i>`).join('')}</span>`;
const PIN = '<svg class="pin" viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path d="M15 3.2l5.8 5.8-2.3.8-3.2 3.2.5 4.3-1.7 1.7-3.4-3.4-5.6 5.6-1.4-1.4 5.6-5.6-3.4-3.4L8.6 9l4.3.5 3.2-3.2z" fill="currentColor"/></svg>';
const isPinned = t => !!t.pinned && t.status !== 'erledigt';
const pinBtn = (t, cls) => typeof t.pinned !== 'boolean' ? '' : `<button type="button" class="pinbtn ${cls || ''} ${isPinned(t) ? 'on' : ''}" data-pin="${t.id}" aria-pressed="${isPinned(t)}" aria-label="${isPinned(t) ? 'Pin lösen' : 'Anpinnen'}" title="${isPinned(t) ? 'Pin lösen' : 'Oben anpinnen'}">${PIN}</button>`;
const impPicker = (id, cur) => `<div class="impsel" id="${id}" role="radiogroup" aria-label="Wichtigkeit">${[1, 2, 3, 4, 5].map(n => `<button type="button" role="radio" aria-checked="${n === cur}" data-imp="${n}" class="imp i${n} ${n === cur ? 'on' : ''}">${n}</button>`).join('')}</div>`;
// Team-Liste fürs Zuteilen (einmal laden)
async function ensureMembers() { if (!S.members) { const r = await api('members'); S.members = r.members; } return S.members; }
const memberOptions = (ms, cur, withNone) => (withNone ? `<option value="">Niemand bestimmtes</option>` : '') + ms.map(m => `<option value="${esc(m.user_id)}" ${m.user_id === cur ? 'selected' : ''}>${esc(m.name)}${m.you ? ' (ich)' : ''}</option>`).join('');
// Jede Person hat ihre eigene feste Farbe (aus dem Namen berechnet), damit man auf einen Blick sieht, um wen es geht
const PERSON_HUES = [212, 282, 24, 334, 46, 100, 258, 8];   // ohne Türkis (zu grell)
const personHue = name => { let h = 0; for (const ch of String(name || '')) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return PERSON_HUES[h % PERSON_HUES.length]; };
const personInitials = name => (String(name || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('') || '?').toUpperCase();
// ===== Profilbilder (privat im Speicher, nur für Angemeldete im Team) =====
// Elemente mit data-pn="Name" bekommen das Bild der Person, sobald es bekannt ist (Buchstaben bleiben darunter als Ersatz).
const avatarUrls = new Map();
const avatarOf = name => (S.avatars && S.avatars[name]) || '';
async function paintAvatars(root) {
  for (const el of (root || document).querySelectorAll('[data-pn]')) {
    const path = avatarOf(el.dataset.pn);
    if ((el.dataset.avp || '') === path) continue;
    el.dataset.avp = path;
    if (!path) { el.classList.remove('hasav'); el.style.backgroundImage = ''; continue; }
    try {
      let p = avatarUrls.get(path); if (!p) { p = TallyCloud.receiptBlobUrl(path); avatarUrls.set(path, p); p.catch(() => avatarUrls.delete(path)); }
      const u = await p;
      if (el.dataset.avp !== path) continue;
      el.style.backgroundImage = `url("${u}")`; el.classList.add('hasav');
    } catch (e) { el.dataset.avp = ''; }
  }
}
async function loadAvatars() {
  if (!CLOUD || !S.user) return;
  try { const r = await api('members'); S.members = r.members; const m = {}; for (const x of r.members) if (x.avatar) m[x.name] = x.avatar; S.avatars = m; paintAvatars(); } catch (e) { /* das Bild ist nur Zierde */ }
}
if (CLOUD) { let raf = 0; new MutationObserver(() => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; paintAvatars(); }); }).observe(document.body, { childList: true, subtree: true }); }
const whoChip = (name, label) => `<span class="who" style="--ph:${personHue(name)}"><i data-pn="${esc(name)}" aria-hidden="true">${esc(personInitials(name))}</i>${esc(label || name)}</span>`;
const chip = s => `<span class="chip ${s}">${{ offen: '○ Offen', erledigt: '✓ Erledigt', problem: '⚠ Problem' }[s]}</span>`;
// Eine Aufgabe in der Liste. Ist sie jemandem zugeteilt, ist die Zeile in der Farbe der Person umrandet (für mich: "Für dich").
// Wichtigkeit 5 fällt besonders auf (rote Fläche, dicker Streifen, "SOFORT"). Wer sie erledigt hat, steht dabei.
const taskRow = t => {
  const imp = t.importance || 3, mine = CLOUD && S.user && t.assigned_to && t.assigned_to === S.user.id, open = t.status !== 'erledigt';
  const who = t.assigned_to_name ? (mine ? whoChip(t.assigned_to_name, 'Für dich') : whoChip(t.assigned_to_name)) : '';
  const by = t.status === 'erledigt' && t.updated_by_name ? `<span class="by">✓ erledigt von ${whoChip(t.updated_by_name)}</span>`
           : t.status === 'problem' && t.updated_by_name ? `<span class="by">⚠ gemeldet von ${whoChip(t.updated_by_name)}</span>` : '';
  return `<div class="task w${imp}${open ? '' : ' done'}${t.assigned_to_name && open ? ' asg' : ''}${mine && open ? ' mine' : ''}" data-task="${t.id}"${t.assigned_to_name ? ` style="--ph:${personHue(t.assigned_to_name)}"` : ''}>
    ${imp === 5 && open ? '<div class="sofort">🔥 SOFORT</div>' : ''}
    <div class="tt ${t.status === 'erledigt' ? 'strike' : ''}">${t.unread ? '<span class="newdot" role="img" aria-label="neu"></span>' : ''}${esc(t.title)}</div>
    <div class="meta"><span class="s ${isOverdue(t) ? 'late' : ''}">${[dueLabel(t) + (t.photos && t.photos.length ? ` 📷 ${t.photos.length}` : '')].filter(x => x.trim()).join('')}</span><span class="rowr">${impBadge(imp)}${chip(t.status)}</span></div>
    ${who || by ? `<div class="peopleline">${who}${by}</div>` : ''}</div>`;
};
async function loadTasks() { const r = await api('tasks'); S.tasks = r.tasks; S.news = r.news; S.since = r.since; S.newsCount = r.news.length; S.unread = typeof r.unread === 'number' ? r.unread : null; renderNav(); updateBadge(); return r; }
// ---------- To-dos als Fokus-Karte (nur Website): die dringendste Aufgabe groß oben, der Rest ruhig darunter ----------
const durTxt = ms => { const m = Math.max(1, Math.round(ms / 6e4)); if (m < 60) return m + ' Min.'; const h = Math.round(m / 60); if (h < 24) return h + ' Std.'; const d = Math.round(h / 24); return d + (d === 1 ? ' Tag' : ' Tagen'); };
const dueText = t => !t.due_at ? '' : dDate(t.due_at).replace(/^(\S+),/, '$1') + (t.due_at.length > 10 ? ', ' + t.due_at.slice(11, 16) : '');
function relDue(t) {
  const ts = dueTs(t); if (ts === null) return '';
  const ms = ts - Date.now(); if (ms < 0) return 'überfällig';
  const day0 = d => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(), dd = Math.round((day0(new Date(ts)) - day0(new Date())) / 864e5);
  if (dd === 0) return ms < 36e5 ? 'in ' + durTxt(ms) : 'heute';
  if (dd === 1) return 'morgen';
  if (dd < 7) return 'in ' + dd + ' Tagen';
  return dDay(t.due_at).slice(0, 6);
}
const ppChip = (name, label) => `<span class="pp"><i data-pn="${esc(name)}" style="--ph:${personHue(name)}" aria-hidden="true">${esc(personInitials(name))}</i>${esc(label || name)}</span>`;
const whoOf = t => t.assigned_to_name ? ppChip(t.assigned_to_name, CLOUD && S.user && t.assigned_to === S.user.id ? 'Für dich' : '') : '';
// Reihenfolge: Angepinntes ganz oben, dann Überfälliges, dann nach Wichtigkeit (5, 4, 3 ...), dann nach Frist
const ranked = list => list.slice().sort((a, b) => (isPinned(b) - isPinned(a)) || (isOverdue(b) - isOverdue(a)) || ((b.importance || 3) - (a.importance || 3)) || ((dueTs(a) ?? Infinity) - (dueTs(b) ?? Infinity)) || b.id - a.id);
function undoToast(msg, undo) {
  const t = document.getElementById('toast'); t.className = 'toast'; t.innerHTML = `<span class="tmsg"><i class="tck">${ICO.check}</i>${esc(msg)}</span><button type="button" class="undo">Rückgängig</button>`;
  clearTimeout(t._h); t._h = setTimeout(() => t.className = 'toast hidden', 7000);
  t.querySelector('.undo').onclick = async () => { t.className = 'toast hidden'; try { await undo(); } catch (e) { toast(e.message, true); } };
}
// ---- Karten wie in der Vorlage "Variante E": große Hauptkarte, darunter rote und gelbe Karten, dann die ruhige Liste ----
const SVG = (p, fill) => `<svg class="ic" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" ${fill ? 'fill="currentColor"' : 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"'}>${p}</svg>`;
const ICO = {
  warn: SVG('<path d="M12 3.6 21.4 20H2.6z"/><path d="M12 10v4.4M12 17.3v.2"/>'),
  clock: SVG('<circle cx="12" cy="12" r="9"/><path d="M12 7v5.2l3.2 2"/>'),
  bolt: SVG('<path d="M13.4 2.5 4.6 13.8h6.2l-1 7.7 8.8-11.4h-6.2z"/>', true),
  check: SVG('<path d="m5 12.8 4.4 4.4L19 7.4"/>')
};
const STATUS_TXT = { offen: 'Offen', problem: 'Problem', erledigt: 'Erledigt' };
const mineTask = t => !!(CLOUD && S.user && t.assigned_to && t.assigned_to === S.user.id);
const cardWho = t => t.assigned_to_name ? `<span class="cwho${mineTask(t) ? ' me' : ''}"><i data-pn="${esc(t.assigned_to_name)}" style="--ph:${personHue(t.assigned_to_name)}" aria-hidden="true">${esc(personInitials(t.assigned_to_name))}</i>${esc(mineTask(t) ? 'Für dich' : t.assigned_to_name)}</span>` : '';
const cardMeta = t => { const imp = t.importance || 3; return `<div class="cmeta"><span class="cst"><i class="sdot"></i>${STATUS_TXT[t.status] || ''}</span><span class="cdiv"></span>${impBars(imp)}<b class="cp p${imp}">P${imp}</b>${cardWho(t)}</div>`; };
const dateChip = t => t.due_at ? `<div class="dchip ${isOverdue(t) ? 'late' : ''}">${isOverdue(t) ? ICO.warn : ICO.clock}${esc(dueText(t))}</div>` : '';
const cardKind = t => { const imp = t.importance || 3; return imp >= 5 ? 'red' : imp === 4 ? 'orange' : isOverdue(t) ? 'amber' : 'blue'; };
// Marke rechts oben: SOFORT / DRINGEND, sonst ÜBERFÄLLIG oder ANGEPINNT (die Hauptkarte nennt das schon im Kopf)
const pillOf = (t, hero) => { const imp = t.importance || 3; return imp >= 4 ? `<span class="cpill">${ICO.bolt}${IMP[imp].toUpperCase()}</span>` : hero ? '' : isOverdue(t) ? '<span class="cpill late">ÜBERFÄLLIG</span>' : isPinned(t) ? `<span class="cpill pin">${PIN}ANGEPINNT</span>` : ''; };
const secHead = (kind, label, n) => `<div class="sech s-${kind}"><span class="sico">${kind === 'pin' ? PIN : ICO.clock}</span><b>${label}</b><span class="sbadge">${n}</span><span class="sline"></span></div>`;
function heroHtml(t) {
  const over = isOverdue(t), ts = dueTs(t), pin = isPinned(t);
  const st = over ? `seit ${durTxt(Date.now() - ts)} überfällig` : ts !== null ? `fällig ${relDue(t)}` : 'wichtigste Aufgabe';
  const state = pin ? 'angepinnt' + (over ? ' · ' + st : '') : st;
  return `<div class="hero2 k-${cardKind(t)}">
    <div class="htop"><span class="hstate"><i class="hring">${pin ? PIN : '<b></b>'}</i>${state}</span><span class="hright">${pillOf(t, true)}${pinBtn(t, 'hpinbtn')}</span></div>
    <div class="htitle">${t.unread ? '<span class="newdot" role="img" aria-label="neu"></span>' : ''}${esc(t.title)}</div>
    ${dateChip(t)}${cardMeta(t)}
    <div class="hbtns"><button type="button" class="hbtn main" data-done="${t.id}">${ICO.check}Erledigt</button><button type="button" class="hbtn" data-task="${t.id}">Öffnen</button></div></div>`;
}
function cardHtml(t) {
  const pin = isPinned(t);
  return `<div class="ccard k-${cardKind(t)}${pin ? ' pinned' : ''}" data-task="${t.id}">
    <div class="ctop"><div class="ctitle">${t.unread ? '<span class="newdot" role="img" aria-label="neu"></span>' : ''}${esc(t.title)}</div>${pillOf(t)}</div>
    ${dateChip(t)}${cardMeta(t)}</div>`;
}
function trowHtml(t) {
  const imp = t.importance || 3, done = t.status === 'erledigt', rel = done ? '' : relDue(t);
  const soon = rel === 'heute' || rel === 'morgen' || /^in \d+ (Min|Std)/.test(rel) || rel === 'überfällig';
  return `<div class="trow ${done ? 'done' : 'w' + imp}" data-task="${t.id}">
    <button type="button" class="tcheck w${imp} ${done ? 'on' : ''}" ${done ? 'disabled' : `data-done="${t.id}"`} aria-label="${done ? 'Erledigt' : 'Als erledigt markieren'}">${done ? '✓' : ''}</button>
    <div class="tmain"><div class="ttitle">${t.unread ? '<span class="newdot" role="img" aria-label="neu"></span>' : ''}${esc(t.title)}</div>
      <div class="tmeta">${[dueText(t)].filter(Boolean).join('')}${dueText(t) ? ' · ' : ''}${impBars(imp)}<b class="pt p${imp}">P${imp}</b>${done && t.updated_by_name ? ` · <span class="nm">✓ ${esc(t.updated_by_name)}</span>` : t.assigned_to_name ? ` · <span class="nm${CLOUD && S.user && t.assigned_to === S.user.id ? ' me' : ''}">${esc(CLOUD && S.user && t.assigned_to === S.user.id ? 'Für dich' : t.assigned_to_name)}</span>` : ''}</div></div>
    <div class="tright">${t.status === 'problem' ? '<span class="tprob">⚠ Problem</span>' : ''}${rel ? `<span class="trel ${soon ? 'soon' : ''}">${rel}</span>` : ''}</div>
    ${CLOUD && !done ? pinBtn(t, 'rowpin') : ''}</div>`;
}
// Anpinnen oder lösen (je Person), danach die Ansicht neu zeichnen
async function togglePin(id, redraw) {
  const t = (S.tasks || []).find(x => x.id === id); if (!t) return;
  const on = !isPinned(t);
  try { await api('task_pin', { id, pinned: on }); await loadTasks(); redraw(); toast(on ? 'Angepinnt. Die Aufgabe steht jetzt ganz oben.' : 'Pin gelöst.'); }
  catch (e) { toast(e.message, true); }
}
async function viewTodosFocus() {
  try { await loadTasks(); } catch (e) { if (!S.tasks) { $app.innerHTML = '<div class="card">To-dos sind offline nicht verfügbar.</div>'; return; } }
  const me = S.user.id, all = S.tasks, open = ranked(all.filter(t => t.status !== 'erledigt')), doneL = all.filter(t => t.status === 'erledigt');
  const f = S.filter || 'alle';
  const cnt = { alle: open.length, meine: open.filter(t => t.assigned_to === me).length, offen: open.filter(t => t.status === 'offen').length, problem: open.filter(t => t.status === 'problem').length, erledigt: doneL.length };
  const pick = { alle: open, meine: open.filter(t => t.assigned_to === me), offen: open.filter(t => t.status === 'offen'), problem: open.filter(t => t.status === 'problem'), erledigt: doneL }[f] || open;
  const cand = f === 'alle' ? open.filter(t => isPinned(t) || isOverdue(t)) : [];
  const top = cand.slice(0, 6), hero = f === 'alle' ? (top[0] || open[0]) : null;
  const pinTop = top.filter(isPinned), overTop = top.filter(t => !isPinned(t));
  const pinN = open.filter(isPinned).length, overN = open.filter(t => isOverdue(t) && !isPinned(t)).length;
  const cardOf = t => t === hero ? heroHtml(t) : cardHtml(t);
  const shown = new Set([hero, ...top].filter(Boolean).map(t => t.id)), rest = pick.filter(t => !shown.has(t.id));
  $app.innerHTML = `
    <div class="dgrid"><div class="dcol-a">
    <div class="top"><b>Aufgaben</b><span class="tag"><b>${cnt.alle}</b> offen</span></div>
    ${!sep() && S.unread ? `<div class="ubar"><span><i class="newdot"></i><b>${S.unread} neu</b> seit deinem letzten Besuch</span><button type="button" class="link" id="seenbar">Als gelesen markieren</button></div>` : ''}
    ${!cand.length && hero ? heroHtml(hero) : ''}${f === 'alle' && !hero ? '<div class="card allok"><b>Alles erledigt ✓</b><div class="s">Keine offene Aufgabe.</div></div>' : ''}
    ${pinTop.length ? secHead('pin', 'Angepinnt', pinN) + `<div class="cstack">${pinTop.map(cardOf).join('')}</div>` : ''}
    ${overTop.length ? secHead('over', 'Überfällig', overN) + `<div class="cstack">${overTop.map(cardOf).join('')}</div>` : ''}
    </div><div class="dcol-b">
    <div class="filt">${[['alle', 'Alle'], ['meine', 'Für mich'], ['offen', 'Offen'], ['problem', 'Problem'], ['erledigt', 'Erledigt']].map(([k, l]) => `<button data-f="${k}" class="${f === k ? 'on' : ''}">${l}${k === 'alle' && cnt[k] ? ` <small>${cnt[k]}</small>` : ''}</button>`).join('')}</div>
    <div class="tlist">${rest.length ? rest.map(trowHtml).join('') : hero ? '' : '<div class="s" style="padding:18px 4px">Keine Aufgaben.</div>'}</div>
    </div></div>
    <button class="fab" id="add" aria-label="Neue Aufgabe">+</button>`;
  $app.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { S.filter = b.dataset.f; viewTodosFocus(); });
  $app.querySelectorAll('[data-task]').forEach(el => el.onclick = e => { if (e.target.closest('[data-done],[data-pin]')) return; go('task', { taskId: +el.dataset.task }); });
  $app.querySelectorAll('[data-pin]').forEach(b => b.onclick = e => { e.stopPropagation(); togglePin(+b.dataset.pin, () => viewTodosFocus()); });
  const finish = async id => {
    const t = all.find(x => x.id === id); if (!t) return;
    try {
      await api('task_status', { id, status: 'erledigt', note: t.note || '' }); await loadTasks(); viewTodosFocus();
      undoToast(`„${t.title}“ erledigt`, async () => { await api('task_status', { id, status: t.status, note: t.note || '' }); await loadTasks(); viewTodosFocus(); });
    } catch (e) { toast(e.message, true); }
  };
  $app.querySelectorAll('[data-done]').forEach(b => b.onclick = e => { e.stopPropagation(); finish(+b.dataset.done); });
  const add = document.getElementById('add'); if (add) add.onclick = () => go('newtask');
  const sb = document.getElementById('seenbar'); if (sb) sb.onclick = async () => { try { await api('seen', {}); S.newsCount = 0; await loadTasks(); toast('Als gelesen markiert. Die Aufgaben bleiben offen.'); viewTodosFocus(); } catch (e) { toast(e.message, true); } };
}
async function viewTodos() {
  if (CLOUD && !sep()) return viewTodosFocus();
  try { await loadTasks(); } catch (e) { if (!S.tasks) { $app.innerHTML = '<div class="card">To-dos sind offline nicht verfügbar.</div>'; return; } }
  const f = S.filter, all = S.tasks.filter(t => f === 'alle' || (f === 'meine' ? t.assigned_to === S.user.id && t.status !== 'erledigt' : t.status === f));
  const over = all.filter(isOverdue), rest = all.filter(t => !isOverdue(t));
  const open = S.tasks.filter(t => t.status !== 'erledigt').length;
  $app.innerHTML = `
    <div class="top"><b>${isStaff() ? 'Meine Aufgaben' : 'Aufgaben'}</b><span class="tag">${open} offen</span></div>
    ${over.length ? `<div class="card overdue tasklist" style="padding:12px 18px 4px"><h3>⏰ Überfällig (${over.length})</h3>${over.map(taskRow).join('')}</div>` : ''}
    ${!sep() && S.unread ? `<div class="card unreadbar"><div><b>${S.unread} neu</b><div class="s">Neu oder geändert seit deinem letzten Besuch. Die Aufgaben bleiben offen.</div></div><button class="btn small" id="seenbar" type="button">Als gelesen markieren</button></div>` : ''}
    ${!sep() && S.news && S.news.length ? `<div class="card" style="border:2px solid var(--blue)"><div class="lbl">Neu seit deinem letzten Besuch</div>
      ${S.news.map(t => `<div class="task" data-task="${t.id}"><div class="tt">${esc(t.title)}</div>
        <div class="meta"><span class="s">${esc(t.updated_by_name || '')} · ${dDate(t.updated_at)}, ${dTime(t.updated_at)}</span>${chip(t.status)}</div>
        ${t.note ? `<div class="s" style="margin-top:6px">„${esc(t.note)}“</div>` : ''}</div>`).join('')}
      <button class="btn ghost small" id="seen" style="margin-top:8px">Als gelesen markieren</button></div>` : ''}
    <div class="filt">${[['alle', 'Alle'], ['meine', 'Für mich'], ['offen', 'Offen'], ['problem', 'Problem'], ['erledigt', 'Erledigt']].map(([k, l]) => `<button data-f="${k}" class="${f === k ? 'on' : ''}">${l}</button>`).join('')}</div>
    ${rest.length ? `<div class="card tasklist" style="padding:4px 18px">${rest.map(taskRow).join('')}</div>` : over.length ? '' : '<div class="card" style="padding:4px 18px"><div class="s" style="padding:14px 0">Keine Aufgaben.</div></div>'}
    ${!isStaff() ? '<button class="fab" id="add" aria-label="Neue Aufgabe">+</button>' : ''}`;
  $app.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { S.filter = b.dataset.f; viewTodos(); });
  $app.querySelectorAll('[data-task]').forEach(el => el.onclick = () => go('task', { taskId: +el.dataset.task }));
  const add = document.getElementById('add'); if (add) add.onclick = () => go('newtask');
  const markRead = async () => { try { await api('seen', {}); S.newsCount = 0; await loadTasks(); toast('Als gelesen markiert. Die Aufgaben bleiben offen.'); viewTodos(); } catch (e) { toast(e.message, true); } };
  ['seen', 'seenbar'].forEach(id => { const el = document.getElementById(id); if (el) el.onclick = markRead; });
}
function viewTask() {
  const t = (S.tasks || []).find(x => x.id === S.taskId); if (!t) return go('todos');
  $app.innerHTML = `
    <div class="top"><button class="back" id="back">‹ Aufgabe</button><span class="topr">${CLOUD && t.status !== 'erledigt' && typeof t.pinned === 'boolean' ? `<button type="button" class="pinbtn big ${isPinned(t) ? 'on' : ''}" id="pin" aria-pressed="${isPinned(t)}">${PIN}<span>${isPinned(t) ? 'Angepinnt' : 'Anpinnen'}</span></button>` : ''}${chip(t.status)}</span></div>
    <div class="card"><div style="font-size:22px;font-weight:800;margin-bottom:10px">${esc(t.title)}</div>
      ${t.description ? `<div class="s" style="font-size:15px;line-height:1.5;white-space:pre-wrap">${esc(t.description)}</div>` : ''}
      ${t.due_at ? `<div style="margin-top:14px;font-size:15px;font-weight:700" class="${isOverdue(t) ? 'late' : ''}">${dueLabel(t).replace(/^(⏰|📅) /, '$1 Frist: ')}</div>` : ''}
      <div class="peopleline big"><span class="s">Von</span>${whoChip(t.created_by_name)}${t.assigned_to_name ? `<span class="s">für</span>${whoChip(t.assigned_to_name, CLOUD && S.user && t.assigned_to === S.user.id ? 'Für dich' : '')}` : ''}</div>
      <div class="s" style="margin-top:6px">erstellt ${dDate(t.created_at)}, ${dTime(t.created_at)}</div>
      ${t.status === 'erledigt' && t.updated_at ? `<div class="peopleline big"><span class="s">✓ Erledigt von</span>${whoChip(t.updated_by_name)}<span class="s">${dDate(t.updated_at)}, ${dTime(t.updated_at)}</span></div>` : t.updated_at ? `<div class="s" style="margin-top:4px">Zuletzt: ${esc(t.updated_by_name)} · ${dDate(t.updated_at)}, ${dTime(t.updated_at)}</div>` : ''}</div>
    ${CLOUD ? `<div class="card"><div class="lbl">Wichtigkeit</div>${impPicker('impsel', t.importance || 3)}<div class="implabelrow">${impBars(t.importance || 3)}<span class="s" id="implabel">${IMP[t.importance || 3]}</span></div>
      <div class="lbl" style="margin-top:14px">Zugeteilt an</div><select id="asg" disabled aria-label="Zugeteilt an"><option>${esc(t.assigned_to_name || 'Niemand bestimmtes')}</option></select></div>` : ''}
    ${CLOUD && t.can_remind ? `<div class="card remindcard"><div class="lbl">Erinnern</div>
      <button class="btn remindbtn" id="remind" type="button">🔔 ${esc(t.assigned_to_name || 'Person')} erinnern</button>
      <div class="s" style="margin-top:8px">${t.nudge_count ? `Zuletzt erinnert: ${dDate(t.nudged_at)}, ${dTime(t.nudged_at)} (${t.nudge_count}×)` : 'Noch nicht erinnert.'} Die Person bekommt eine Benachrichtigung, auch wenn die Frist noch läuft.</div></div>` : ''}
    ${CLOUD && t.photos && t.photos.length ? `<div class="card"><div class="lbl">Fotos (${t.photos.length})</div>${photoButtons(t.photos)}</div>` : ''}
    <div class="pad"><label class="lbl">Notiz</label><textarea id="note" placeholder="z. B. „2 Kartons fehlen“ …" data-mic>${esc(t.note)}</textarea>
    ${CLOUD ? photoBoxHtml('pbtask', 'Foto hinzufügen (optional)') + '<button type="button" class="btn ghost small" id="savephotos" style="margin-bottom:14px">Fotos speichern</button>' : ''}</div>
    <div class="two"><button class="btn green" data-st="erledigt">✓ Erledigt</button><button class="btn red" data-st="problem" id="prob">⚠ Problem</button></div>
    ${t.status !== 'offen' ? '<div class="pad"><button class="btn ghost small" data-st="offen">Wieder auf offen setzen</button></div>' : ''}`;
  const note = document.getElementById('note'), prob = document.getElementById('prob'), box = CLOUD ? photoBoxInit('pbtask') : null;
  const upd = () => prob.disabled = note.value.trim() === ''; note.oninput = upd; upd();
  document.getElementById('back').onclick = () => go('todos');
  bindReceipts();
  let busy = false;
  if (CLOUD) {
    const save = async fields => { try { await api('task_update', { id: t.id, ...fields }); await loadTasks(); toast('Gespeichert.'); viewTask(); } catch (e) { toast(e.message, true); } };
    $app.querySelectorAll('#impsel [data-imp]').forEach(b => b.onclick = () => { if (+b.dataset.imp !== (t.importance || 3)) save({ importance: +b.dataset.imp }); });
    const pb = document.getElementById('pin'); if (pb) pb.onclick = () => togglePin(t.id, () => viewTask());
    const rem = document.getElementById('remind');
    if (rem) rem.onclick = async () => {
      if (rem.disabled) return; rem.disabled = true;
      try {
        const r = await api('task_remind', { id: t.id });
        toast(r.pushed ? `${r.name || 'Die Person'} wurde erinnert.` : `Erinnert. ${r.name || 'Die Person'} hat keine Benachrichtigungen an, sieht die Aufgabe aber in der App.`);
        await loadTasks(); viewTask();
      } catch (e) { toast(e.message, true); rem.disabled = false; }
    };
    const asg = document.getElementById('asg');
    ensureMembers().then(ms => { asg.innerHTML = memberOptions(ms, t.assigned_to, true); asg.disabled = false; asg.onchange = () => save({ assigned_to: asg.value }); }).catch(() => {});
  }
  // Neue Fotos hochladen (einzeln speichern oder zusammen mit dem Status)
  const photoPaths = async btn => { if (!box || !box.count()) return []; if (!online()) throw new Error('Für Fotos brauchst du Internet.'); return uploadPhotos(box, btn); };
  const sp = document.getElementById('savephotos');
  if (sp) sp.onclick = async () => {
    if (busy) return; if (!box.count()) return toast('Bitte zuerst ein Foto aufnehmen oder auswählen.', true);
    busy = true; sp.disabled = true;
    try { const paths = await photoPaths(sp); for (const p of paths) await api('attach', { kind: 'task', ref_id: t.id, path: p }); box.clear(); toast('Fotos gespeichert.'); await loadTasks(); viewTask(); }
    catch (e) { toast(e.message, true); } finally { busy = false; sp.disabled = false; }
  };
  $app.querySelectorAll('[data-st]').forEach(b => b.onclick = async () => {
    if (busy) return; busy = true;
    try { const body = { id: t.id, status: b.dataset.st, note: note.value }; const paths = await photoPaths(b); if (paths.length) body.photos = paths; await api('task_status', body); if (box) box.clear(); toast('Gespeichert.'); go('todos'); }
    catch (e) { toast(e.message, true); } finally { busy = false; }
  });
}
function viewNewTask() {
  const d = n => { const x = new Date(); x.setDate(x.getDate() + n); return new Date(x - x.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
  const fri = (() => { const x = new Date(); const add = (5 - x.getDay() + 7) % 7; return d(add); })();
  $app.innerHTML = `
    <div class="top"><button class="back" id="back">‹ Neue Aufgabe</button><span class="tag">${esc(S.user.name)}</span></div>
    <form class="pad" id="f">
      <label class="lbl">Titel</label><input name="title" required maxlength="150" data-mic>
      <label class="lbl">Beschreibung (optional)</label><textarea name="description" placeholder="Was genau ist zu tun?" data-mic></textarea>
      ${CLOUD ? `<label class="lbl">Wichtigkeit</label>${impPicker('impnew', 3)}<div class="s" id="implabel" style="margin:6px 0 14px">${IMP[3]}</div><input type="hidden" name="importance" value="3">
      <label class="lbl" for="asgnew">Zuteilen an</label><select id="asgnew" name="assigned_to" disabled><option value="">Niemand bestimmtes</option></select>` : ''}
      ${CLOUD ? photoBoxHtml('pbnew', 'Fotos (optional)') : ''}
      <label class="lbl">Frist</label>
      <div class="two" style="margin:0"><input name="date" type="date" id="date" min="${today()}"><input name="time" type="time" value="12:00"></div>
      <label class="lbl">Schnellwahl</label>
      <div class="filt" style="margin:0 0 20px"><button type="button" data-d="${d(0)}">Heute</button><button type="button" data-d="${d(1)}">Morgen</button><button type="button" data-d="${fri}">Diese Woche</button></div>
      <button class="btn">Aufgabe speichern</button></form>`;
  document.getElementById('back').onclick = () => go('todos');
  $app.querySelectorAll('[data-d]').forEach(b => b.onclick = () => { document.getElementById('date').value = b.dataset.d; $app.querySelectorAll('[data-d]').forEach(x => x.classList.toggle('on', x === b)); });
  const box = CLOUD ? photoBoxInit('pbnew') : null; let busy = false;
  if (CLOUD) {
    const hid = document.querySelector('#f [name=importance]');
    $app.querySelectorAll('#impnew [data-imp]').forEach(b => b.onclick = () => { hid.value = b.dataset.imp; $app.querySelectorAll('#impnew [data-imp]').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', String(x === b)); }); document.getElementById('implabel').textContent = IMP[+b.dataset.imp]; });
    ensureMembers().then(ms => { const s = document.getElementById('asgnew'); if (s) { s.innerHTML = memberOptions(ms, '', true); s.disabled = false; } }).catch(() => {});
  }
  document.getElementById('f').onsubmit = async ev => {
    ev.preventDefault(); if (busy) return; const f = new FormData(ev.target), sv = ev.target.querySelector('button.btn:not([type])');
    const due = f.get('date') ? f.get('date') + (f.get('time') ? ' ' + f.get('time') : '') : '';
    busy = true; sv.disabled = true;
    try {
      const body = { title: f.get('title'), description: f.get('description'), due_at: due };
      if (CLOUD) { body.importance = +f.get('importance') || 3; if (f.get('assigned_to')) body.assigned_to = f.get('assigned_to'); }
      if (box && box.count()) { if (!online()) throw new Error('Für Fotos brauchst du Internet.'); body.photos = await uploadPhotos(box, sv); }
      await api('task', body); if (box) box.clear(); toast('Aufgabe angelegt.'); go('todos');
    } catch (e) { toast(e.message, true); } finally { busy = false; sv.disabled = false; }
  };
}
async function viewUebersicht() {
  try { await loadTasks(); } catch (e) { toast(e.message, true); return; }
  const probs = S.tasks.filter(t => t.status === 'problem'), over = S.tasks.filter(isOverdue);
  $app.innerHTML = `
    <div class="top"><b>Übersicht</b><span class="tag">${S.since ? 'seit ' + dDate(S.since) + ', ' + dTime(S.since) : 'erster Besuch'}</span></div>
    <div class="card"><div class="lbl">Neu seit deinem letzten Besuch</div>
      ${S.news.length ? S.news.map(t => `<div class="task" data-task="${t.id}"><div class="tt">${esc(t.title)}</div>
        <div class="meta"><span class="s">${esc(t.updated_by_name || '')} · ${dDate(t.updated_at)}, ${dTime(t.updated_at)}</span>${chip(t.status)}</div>
        ${t.note ? `<div class="s" style="margin-top:6px">„${esc(t.note)}“</div>` : ''}</div>`).join('') : '<div class="s">Nichts Neues.</div>'}</div>
    <div class="card"><div class="lbl">Offene Probleme (${probs.length})</div>${probs.length ? probs.map(taskRow).join('') : '<div class="s">Keine.</div>'}</div>
    <div class="card ${over.length ? 'overdue' : ''}"><div class="lbl">Überfällig (${over.length})</div>${over.length ? over.map(taskRow).join('') : '<div class="s">Keine.</div>'}</div>
    <div class="pad"><button class="btn" id="seen">Als gesehen markieren</button></div>`;
  $app.querySelectorAll('[data-task]').forEach(el => el.onclick = () => go('task', { taskId: +el.dataset.task }));
  document.getElementById('seen').onclick = async () => { await api('seen', {}); S.newsCount = 0; toast('Alles als gesehen markiert.'); viewUebersicht(); };
}

// ---------- Benachrichtigungen (Web-Push, nur Website mit Datenbank) ----------
const pushApi = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const b64uToBytes = s => { const b = atob((s + '='.repeat((4 - s.length % 4) % 4)).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(b, c => c.charCodeAt(0)); };
// "ready" kommt nie, wenn der Service Worker nicht läuft (zum Beispiel beim ersten Besuch ohne https): dann nach 4 Sekunden aufgeben
const swReady = () => Promise.race([navigator.serviceWorker.ready, new Promise(r => setTimeout(() => r(null), 4000))]);
async function pushSub() { try { const reg = await swReady(); return reg ? await reg.pushManager.getSubscription() : null; } catch (e) { return null; } }
// Meldet das Gerät beim Start still neu an (Adressen können wechseln, und ein Gerät gehört immer dem gerade angemeldeten Konto)
async function syncPush() {
  if (!CLOUD || !pushApi() || Notification.permission !== 'granted' || inactive()) return;
  try { const s = await pushSub(); if (s) { const j = s.toJSON(); await api('push_subscribe', { endpoint: j.endpoint, keys: j.keys, ua: navigator.userAgent.slice(0, 150) }); } } catch (e) { /* nicht eingerichtet oder offline */ }
}
async function loadPush() {
  const box = document.getElementById('pushbox'); if (!box) return;
  const head = '<div class="lbl">Benachrichtigungen</div>', set = h => { if (box.isConnected) box.innerHTML = head + h; };
  if (!pushApi()) {
    if (isIos() && !isStandalone()) set('<div class="s">Auf dem iPhone gehen Benachrichtigungen nur in der <b>installierten App</b> (iOS 16.4 oder neuer): In Safari unten auf „Teilen“, „Zum Home-Bildschirm“, dann Tally <b>vom Home-Bildschirm</b> öffnen, dort anmelden und hier einschalten.</div>');
    else box.remove();   // Browser kann es nicht: keine leere Karte
    return;
  }
  const sub = await pushSub(); let info;
  try { info = await api('push_info', { endpoint: sub ? sub.endpoint : '' }); } catch (e) { set(`<div class="s">${esc(e.message)}</div>`); return; }
  if (!info.configured) { box.remove(); return; }   // noch nicht eingerichtet: nichts anzuzeigen (der Admin sieht den Knopf im Admin-Bereich)
  const what = 'Du bekommst eine Nachricht, wenn jemand anderes eine <b>Aufgabe erledigt</b>, ein <b>Problem meldet</b> oder einen <b>Kassensturz</b> macht. Nie für das, was du selbst tust. Am App-Symbol auf dem Home-Bildschirm erscheint dazu die rote Zahl der offenen Aufgaben.';
  const denied = Notification.permission === 'denied', on = !!(sub && info.subscribed);
  set(denied ? '<div class="s">Du hast Benachrichtigungen für Tally blockiert. Ändere das in den Einstellungen deines Geräts (iPhone: Einstellungen, Mitteilungen, Tally; Chrome: Schloss in der Adresszeile).</div>'
    : on ? `<div class="s" style="margin-bottom:10px">✅ <b>An</b> auf diesem Gerät (${info.devices} ${info.devices === 1 ? 'Gerät' : 'Geräte'} insgesamt). ${what}</div>
        <div class="two" style="margin:0"><button class="btn small" id="pushtest">Testnachricht senden</button><button class="btn ghost small" id="pushoff">Ausschalten</button></div>`
    : `<div class="s" style="margin-bottom:10px">${what} Nur auf diesem Gerät, jedes Gerät schaltest du selbst ein.</div><button class="btn small" id="pushon">Benachrichtigungen einschalten</button>`);
  const on1 = (id, fn) => { const el = box.querySelector('#' + id); if (el) el.onclick = fn; };
  on1('pushon', async () => {
    try {
      const perm = await Notification.requestPermission();   // muss direkt beim Tippen aufgerufen werden, sonst verweigert das iPhone es
      if (perm !== 'granted') { toast('Ohne Erlaubnis geht es nicht.', true); return loadPush(); }
      const reg = await swReady(); if (!reg) { toast('Die App ist noch nicht bereit. Bitte die Seite neu laden und es noch einmal versuchen.', true); return loadPush(); }
      let s = await reg.pushManager.getSubscription();
      if (!s) s = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64uToBytes(info.vapid_public) });
      const j = s.toJSON(); await api('push_subscribe', { endpoint: j.endpoint, keys: j.keys, ua: navigator.userAgent.slice(0, 150) });
      toast('Benachrichtigungen sind an.'); loadPush();
    } catch (e) { toast(e.message || 'Das hat nicht geklappt.', true); loadPush(); }
  });
  on1('pushoff', async () => {
    try { const s = await pushSub(); if (s) { const ep = s.endpoint; await s.unsubscribe(); await api('push_unsubscribe', { endpoint: ep }); } toast('Benachrichtigungen sind aus.'); loadPush(); } catch (e) { toast(e.message, true); }
  });
  on1('pushtest', async () => {
    try { await api('push_test', {}); toast('Testnachricht ist unterwegs. Sie kommt in wenigen Sekunden.'); } catch (e) { toast(e.message, true); }
  });
}

// ---------- Freigabe und Admin (nur Website mit Datenbank) ----------
const inactive = () => CLOUD && S.user && S.user.status && S.user.status !== 'aktiv';
function claimBoxHtml() {
  return `<details style="margin-top:18px"><summary class="s" style="cursor:pointer">Ich habe einen Admin-Code</summary>
    <div class="two" style="margin:10px 0 0"><input id="acode" placeholder="Admin-Code" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" maxlength="40" aria-label="Admin-Code"><button class="btn small" id="aclaim" type="button">Einlösen</button></div>
    <div class="s" style="margin-top:8px">Den Code gibt es nur einmal, für den Betreiber. Er macht dieses Konto zum Admin und gilt danach nicht mehr.</div></details>`;
}
function bindClaim() {
  const b = document.getElementById('aclaim'); if (!b) return;
  b.onclick = async () => {
    const v = document.getElementById('acode').value.trim(); if (!v) return toast('Bitte den Code eintippen.', true);
    try { await api('claim_admin', { code: v }); await boot(); toast('Du bist jetzt Admin.'); } catch (e) { toast(e.message, true); }
  };
}
function viewPending() {
  $nav.className = 'nav hidden';
  const banned = S.user.status === 'gesperrt';
  $app.innerHTML = `<div class="login">
    <img src="icons/tally-wortmarke.svg" alt="Tally" style="height:60px;display:block;margin-bottom:10px">
    <div class="card" style="margin:0 0 16px"><div class="lbl">${banned ? 'Konto gesperrt' : 'Warte auf Freigabe'}</div>
      <div class="s" style="font-size:15px">${banned ? 'Dein Konto wurde vom Admin gesperrt. Bitte frag den Admin.' : `Hallo <b>${esc(S.user.name)}</b>, dein Konto ist angelegt. Der Admin muss es noch freigeben, erst dann siehst du das gemeinsame Kassenbuch. Diese Seite prüft alle 30 Sekunden selbst nach.`}</div></div>
    <button class="btn" id="recheck">Jetzt prüfen</button>
    <div style="text-align:center;margin-top:14px"><button type="button" class="link" id="pout">Abmelden</button></div>
    ${banned ? '' : claimBoxHtml()}</div>`;
  document.getElementById('pout').onclick = doLogout;
  document.getElementById('recheck').onclick = async () => { await boot(); if (inactive()) toast(S.user.status === 'gesperrt' ? 'Das Konto ist gesperrt.' : 'Noch nicht freigegeben.', true); };
  bindClaim();
  clearTimeout(S.pendTimer);
  if (!banned) S.pendTimer = setTimeout(() => { if (inactive() && S.user.status === 'wartet') boot(); }, 30000);
}
async function refreshMe() { const m = await api('me'); S.user = m.user; localStorage.setItem('kasse_user', JSON.stringify(S.user)); renderNav(); }
// ---------- Admin: Benachrichtigungen einrichten (Schlüssel entstehen nur im Browser, gehen nirgends hin) ----------
const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function makePushKeys() {
  const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const pj = await crypto.subtle.exportKey('jwk', kp.publicKey), sj = await crypto.subtle.exportKey('jwk', kp.privateKey);
  const dec = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - s.length % 4) % 4)), c => c.charCodeAt(0));
  const pub = new Uint8Array(65); pub[0] = 4; pub.set(dec(pj.x), 1); pub.set(dec(pj.y), 33);
  const secret = b64u(crypto.getRandomValues(new Uint8Array(32)));
  return { pub: b64u(pub), priv: sj.d, secret };
}
async function loadPushSetup() {
  const box = document.getElementById('pushsetup'); if (!box) return;
  let info; try { info = await api('push_info', {}); } catch (e) { if (box.isConnected) box.innerHTML = '<div class="lbl">Benachrichtigungen</div><div class="s">' + esc(e.message) + '</div>'; return; }
  if (!box.isConnected) return;
  if (info.configured) { box.remove(); return; }   // eingerichtet: nichts mehr zu tun
  box.innerHTML = `<div class="lbl">Benachrichtigungen einschalten</div>
    <div class="s" style="margin-bottom:12px">Einmal tippen, dann können alle im Team Nachrichten aufs Handy bekommen (es werden keine E-Mails verschickt). Die Schlüssel entstehen in deinem Browser und liegen danach nur im geschützten Speicher der Datenbank, nie in der App.</div>
    <button class="btn small" id="pkgen" type="button">Benachrichtigungen einschalten</button>`;
  document.getElementById('pkgen').onclick = async () => {
    const btn = document.getElementById('pkgen'); btn.disabled = true;
    try {
      const k = await makePushKeys(), ref = new URL(self.TALLY_CONFIG.url).hostname.split('.')[0];
      await api('push_setup', { pub: k.pub, priv: k.priv, subject: location.origin + location.pathname, url: 'https://' + ref + '.supabase.co/functions/v1/tally-push' });
      toast('Benachrichtigungen sind eingerichtet. Jetzt unter „Profil“ einschalten.'); loadPushSetup();
    } catch (e) { btn.disabled = false; toast(e.message || 'Das hat nicht geklappt.', true); }
  };
}

// ---------- Admin: Statistik (nur für den Admin sichtbar) ----------
const IMPCOL = { 1: 'var(--w1)', 2: 'var(--w2)', 3: 'var(--w3)', 4: 'var(--w4)', 5: 'var(--w5)' };
const euro = c => '€ ' + eur(c);
const barOf = (v, max, col) => `<div class="bar"><i style="width:${max ? Math.max(v > 0 ? 3 : 0, Math.round(v / max * 100)) : 0}%;background:${col}"></i></div>`;
function sparkline(pts) {
  const v = pts.map(p => p.bestand_cents), lo = Math.min(...v), hi = Math.max(...v), W = 300, H = 64, sx = i => (i / Math.max(1, v.length - 1)) * W, sy = x => hi === lo ? H / 2 : H - 4 - ((x - lo) / (hi - lo)) * (H - 8);
  return `<svg class="spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Bestand der letzten 30 Tage"><polyline points="${v.map((x, i) => sx(i).toFixed(1) + ',' + sy(x).toFixed(1)).join(' ')}" fill="none" stroke="var(--blue)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg>`;
}
function statsHtml(s) {
  const k = s.kasse, st = s.kassensturz, au = s.aufgaben, mx = Math.max(1, ...k.monate.map(m => Math.max(m.einlagen_cents, m.ausgaben_cents)));
  const wmax = Math.max(1, ...Object.values(au.nach_wichtigkeit));
  const mon = m => new Date(m + '-01T12:00').toLocaleDateString('de-AT', { month: 'short' });
  const sturzCol = 'var(--gelb)';
  return `<div class="sec">Statistik</div>
    <div class="legend"><span><i style="background:var(--green)"></i>Plus (Einlagen)</span><span><i style="background:var(--red)"></i>Minus (Ausgaben)</span><span><i style="background:var(--gelb)"></i>Kassendifferenz</span></div>
    <div class="card"><div class="lbl">Kassenbestand</div><div class="big">${euro(k.bestand_cents)}</div>${sparkline(k.verlauf)}
      <div class="s">Letzte 30 Tage · ${k.buchungen_gesamt} Buchungen${k.letzte_buchung ? ' · zuletzt ' + dDay(k.letzte_buchung.slice(0, 10)) : ''}</div></div>
    <div class="card"><div class="lbl">Plus und Minus pro Monat</div>
      ${k.monate.map(m => `<div class="mrow"><span class="mn">${mon(m.monat)}</span><div class="mb">${barOf(m.einlagen_cents, mx, 'var(--green)')}${barOf(m.ausgaben_cents, mx, 'var(--red)')}</div><span class="mv"><b class="plus">+${eur(m.einlagen_cents)}</b><br><b class="minus">−${eur(m.ausgaben_cents)}</b></span></div>`).join('')}
      <div class="s" style="margin-top:8px">Gesamt: <b class="plus">+${eur(k.einlagen_gesamt_cents)}</b> · <b class="minus">−${eur(k.ausgaben_gesamt_cents)}</b></div></div>
    <div class="card"><div class="lbl">Kassendifferenzen</div>
      <div class="two" style="margin:0"><div><div class="big" style="font-size:28px;color:${sturzCol}">${st.anzahl}</div><div class="s">Kassenstürze</div></div>
        <div><div class="big" style="font-size:28px;color:${sturzCol}">${st.mit_differenz}</div><div class="s">davon mit Differenz</div></div></div>
      <div class="s" style="margin-top:10px">Summe der Differenzen: <b style="color:${sturzCol}">${signed(st.summe_differenz_cents)}</b>${st.letzter ? ` · letzter Kassensturz ${dDay(st.letzter.datum)}: ${st.letzter.differenz_cents ? signed(st.letzter.differenz_cents) : 'stimmt'}` : ''}</div></div>
    <div class="card"><div class="lbl">Aufgaben</div>
      <div class="two" style="margin:0 0 10px"><div><div class="big" style="font-size:28px">${au.offen + au.problem}</div><div class="s">offen (${au.problem} Problem)</div></div>
        <div><div class="big" style="font-size:28px;color:${au.ueberfaellig ? 'var(--red)' : 'inherit'}">${au.ueberfaellig}</div><div class="s">überfällig</div></div></div>
      ${[5, 4, 3, 2, 1].map(n => `<div class="mrow"><span class="mn">${impBadge(n)}</span><div class="mb">${barOf(au.nach_wichtigkeit[n] || 0, wmax, IMPCOL[n])}</div><span class="mv"><b>${au.nach_wichtigkeit[n] || 0}</b></span></div>`).join('')}
      <div class="s" style="margin-top:6px">Offene Aufgaben nach Wichtigkeit · ${au.erledigt} erledigt insgesamt</div></div>
    <div class="card"><div class="lbl">Wer macht was (30 Tage)</div>
      ${au.je_person.map(p => `<div class="prow"><b>${esc(p.name)}</b><span class="s">${p.offen_zugeteilt} offen zugeteilt · ${p.erledigt_30_tage} erledigt · ${p.buchungen_30_tage} Buchungen</span></div>`).join('') || '<div class="s">Keine Personen.</div>'}
      <div class="s" style="margin-top:8px">Team: ${s.team.aktiv} aktiv${s.team.wartet ? ', ' + s.team.wartet + ' wartend' : ''}${s.team.gesperrt ? ', ' + s.team.gesperrt + ' gesperrt' : ''}</div></div>`;
}
async function loadAdminStats() {
  const box = document.getElementById('adminstats'); if (!box) return;
  try { const s = await api('admin_stats'); if (box.isConnected) box.innerHTML = statsHtml(s); }
  catch (e) { if (box.isConnected) box.innerHTML = '<div class="card"><div class="lbl">Statistik</div><div class="s">' + esc(e.message) + '</div></div>'; }
}
async function loadCommons() {
  const box = document.getElementById('commonsbox'); if (!box) return;
  let l; try { l = await api('commons_list'); } catch (e) { box.innerHTML = '<div class="lbl">Commons-Zugang</div><div class="s">' + esc(e.message) + '</div>'; return; }
  if (!box.isConnected) return;
  const url = self.TALLY_CONFIG.url + '/rest/v1/rpc/tally_commons_stats';
  const lines = l.zugaenge.map(z => `<div class="item" style="cursor:default"><span><b>${esc(z.label)}</b><span class="s"> · ${z.revoked ? 'widerrufen' : z.last_used ? 'zuletzt benutzt ' + dDay(z.last_used.slice(0, 10)) : 'noch nie benutzt'}</span></span>${z.revoked ? '' : `<button class="btn ghost small" data-rev="${z.id}" style="width:auto;min-height:0;height:auto;padding:8px 14px" type="button">Widerrufen</button>`}</div>`).join('');
  box.innerHTML = `<div class="lbl">Commons-Zugang</div>
    <div class="s" style="margin-bottom:12px">Mit einem Zugang kann Commons die Kennzahlen dieser Statistik lesen (Bestand, Plus und Minus, Differenzen, Aufgaben), nur lesend, ohne einzelne Buchungen, Texte oder Fotos. Der Schlüssel wird nur einmal angezeigt und lässt sich jederzeit widerrufen. Anmelden bei Tally über Commons ist noch nicht gebaut.</div>
    <div class="two" style="margin:0"><input id="atlabel" placeholder="Name, zum Beispiel Commons" maxlength="60" aria-label="Name des Zugangs"><button class="btn small" id="atnew" type="button">Zugang erstellen</button></div>
    <div id="atout"></div>${lines ? `<div style="margin-top:12px">${lines}</div>` : ''}`;
  document.getElementById('atnew').onclick = async () => {
    try {
      const r = await api('commons_create', { label: document.getElementById('atlabel').value });
      document.getElementById('atout').innerHTML = `<div style="margin-top:14px"><b>Dein Schlüssel</b> <span class="s">(nur jetzt sichtbar, bitte in Commons eintragen)</span>
        <textarea id="attok" readonly rows="2" class="monoarea">${esc(r.token)}</textarea>
        <button class="btn small" id="atcopy" type="button">Kopieren</button>
        <div class="s" style="margin-top:10px">Abruf (POST): <b>${esc(url)}</b> mit dem Inhalt {"p_token": "Schlüssel"} und dem öffentlichen Projektschlüssel im Kopf <b>apikey</b>.</div></div>`;
      document.getElementById('atcopy').onclick = async () => { const t = document.getElementById('attok'); t.select(); toast(await copyText(t.value) ? 'Kopiert.' : 'Markiert. Bitte lange tippen und Kopieren wählen.'); };
    } catch (e) { toast(e.message, true); }
  };
  box.querySelectorAll('[data-rev]').forEach(b => b.onclick = async () => {
    if (!confirm('Diesen Zugang widerrufen? Commons kann danach nichts mehr lesen.')) return;
    try { await api('commons_revoke', { id: +b.dataset.rev }); toast('Widerrufen.'); loadCommons(); } catch (e) { toast(e.message, true); }
  });
}

async function viewAdmin() {
  $app.innerHTML = `<div class="top"><button class="back" id="aback">‹ Profil</button><span class="tag">Admin</span></div><div class="card"><div class="s">Wird geladen …</div></div>`;
  document.getElementById('aback').onclick = () => go('mehr');
  let r; try { r = await api('admin_users'); await refreshMe(); } catch (e) { toast(e.message, true); return; }
  if (S.view !== 'admin') return;
  const wait = r.users.filter(u => u.status === 'wartet').length;
  const lab = { wartet: 'wartet auf Freigabe', aktiv: 'aktiv', gesperrt: 'gesperrt' };
  const btn = (act, u, text, cls) => `<button class="btn ${cls || 'ghost'} small" data-act="${act}" data-id="${esc(u.user_id)}" data-name="${esc(u.username)}" style="width:auto;padding:8px 14px">${text}</button>`;
  $app.innerHTML = `<div class="top"><button class="back" id="aback">‹ Profil</button><span class="tag">Admin</span></div>
    <div class="card"><div class="lbl">Konten (${r.users.length})${wait ? `, <b>${wait === 1 ? '1 wartet' : wait + ' warten'} auf Freigabe</b>` : ''}</div>
      <div class="s">Neue Registrierungen sehen nichts, bis du sie freigibst. Gesperrte kommen nicht mehr hinein. Löschen entfernt das Konto, schon gebuchte Zeilen bleiben stehen.</div></div>
    <div class="card" id="pushsetup"><div class="lbl">Benachrichtigungen</div><div class="s">Wird geprüft …</div></div>
    <div id="adminstats"><div class="card"><div class="lbl">Statistik</div><div class="s">Wird geladen …</div></div></div>
    <div class="card" id="commonsbox"><div class="lbl">Commons-Zugang</div><div class="s">Wird geladen …</div></div>
    ${r.users.map(u => `<div class="card" style="margin:0 0 10px"><div class="item" style="cursor:default;border:0;padding:0 0 6px"><span><b>${esc(u.username)}</b>${u.name !== u.username ? `<span class="s"> · ${esc(u.name)}</span>` : ''}${u.you ? ' (du)' : ''}</span><span class="tag">${u.is_admin ? 'Admin' : lab[u.status]}</span></div>
      <div class="s" style="margin-bottom:8px">Angelegt ${dDay(u.created_at.slice(0, 10))}${u.last_seen ? `, zuletzt gesehen ${dDay(u.last_seen.slice(0, 10))}` : ', noch nie gesehen'}${u.has_email ? ', mit E-Mail' : ''}</div>
      ${u.is_admin ? '' : `<div style="display:flex;gap:8px;flex-wrap:wrap">${u.status === 'wartet' ? btn('ok', u, 'Freigeben', 'primary') + btn('del', u, 'Ablehnen und löschen')
        : (u.status === 'gesperrt' ? btn('ok', u, 'Entsperren') : btn('ban', u, 'Sperren')) + btn('pw', u, 'Passwort setzen') + btn('del', u, 'Löschen')}</div>`}</div>`).join('')}`;
  document.getElementById('aback').onclick = () => go('mehr');
  loadPushSetup(); loadAdminStats(); loadCommons();
  $app.querySelectorAll('[data-act]').forEach(b => b.onclick = async () => {
    const id = b.dataset.id, name = b.dataset.name, act = b.dataset.act;
    try {
      if (act === 'ok') { await api('admin_status', { user_id: id, status: 'aktiv' }); toast(`„${name}“ ist freigegeben.`); }
      else if (act === 'ban') { if (!confirm(`„${name}“ sperren? Die Person wird sofort abgemeldet und kommt nicht mehr hinein, bis du entsperrst.`)) return; await api('admin_status', { user_id: id, status: 'gesperrt' }); toast('Gesperrt.'); }
      else if (act === 'del') { if (!confirm(`Konto „${name}“ wirklich löschen? Das lässt sich nicht rückgängig machen. Schon gebuchte Zeilen bleiben stehen.`)) return; await api('admin_delete', { user_id: id }); toast('Gelöscht.'); }
      else if (act === 'pw') {
        const pw = prompt(`Neues Passwort für „${name}“ (mindestens 8 Zeichen). Gib es der Person danach weiter, sie kann es unter „Profil“ ändern:`); if (pw === null) return;
        await api('admin_reset_pw', { user_id: id, password: pw }); toast('Passwort gesetzt. Die Person ist überall abgemeldet.');
      }
      viewAdmin();
    } catch (e) { toast(e.message, true); }
  });
}

// ---------- Kassenbuch teilen (nur Website mit Datenbank) ----------
// Nach Beitreten, Wechseln oder Verlassen gehört alles auf dem Bildschirm zu einem anderen Buch: Stand neu laden.
async function afterBookChange(msg) {
  const m = await api('me'); S.user = m.user; localStorage.setItem('kasse_user', JSON.stringify(S.user));
  S.data = null; S.tasks = null; S.newsCount = 0; S.entryForm = null; S.corrects = null; S.taskId = null; S.lastCode = null;
  toast(msg); renderNav(); viewMehr(); loadKasse(); loadKasseTasks();
}
// Wartende Buchungen gehören zum alten Buch. Erst senden, sonst nicht wechseln.
async function canSwitchBook() {
  if (queue().length && online()) await flush();
  if (queue().length) { toast('Es warten noch Buchungen im bisherigen Kassenbuch. Bitte zuerst senden (mit Internet) oder unter „Kasse“ verwerfen.', true); return false; }
  return true;
}
async function copyText(t) { try { await navigator.clipboard.writeText(t); return true; } catch (e) { return false; } }
async function loadShare() {
  const box = document.getElementById('sharebox'); if (!box) return;
  let books, info;
  try { books = await api('books'); info = await api('share_info', { book_id: books.active }); }
  catch (e) { if (box.isConnected) box.innerHTML = `<div class="lbl">Kassenbuch teilen</div><div class="s">${esc(e.message)}</div>`; return; }
  if (!box.isConnected) return;
  const mine = info.book.role === 'inhaber', full = info.members.length >= info.max_members, id = info.book.id;
  if (S.user && S.user.book_members !== info.members.length) { S.user = { ...S.user, book_members: info.members.length }; renderNav(); } // Kopfzeile: Buchname erscheint, sobald jemand dazukommt
  const code = S.lastCode && S.lastCode.book === id ? S.lastCode : null;
  box.innerHTML = `<div class="lbl">Kassenbuch teilen</div>
    <div class="s" style="margin-bottom:6px">Aktiv: <b>${esc(info.book.name)}</b> (${mine ? 'du bist Inhaber' : 'du bist Mitglied'}). Alles, was du buchst, fotografierst oder anlegst, landet in diesem Buch.</div>
    ${books.books.length > 1 ? `<div style="margin:8px 0">${books.books.map(b => `<div class="item" ${b.active ? 'style="cursor:default"' : `data-switch="${esc(b.id)}"`}><span>${esc(b.name)}<span class="s"> · ${b.role === 'inhaber' ? 'Inhaber' : 'Mitglied'}, ${b.members} ${b.members === 1 ? 'Person' : 'Personen'}</span></span><b>${b.active ? 'aktiv' : 'Öffnen ›'}</b></div>`).join('')}</div>` : ''}
    <div class="lbl" style="margin-top:12px">Personen in diesem Buch</div>
    ${info.members.map(m => `<div class="item" style="cursor:default"><span>${esc(m.name)}${m.you ? ' (du)' : ''}</span><span style="display:flex;gap:8px;align-items:center"><span class="tag">${m.role === 'inhaber' ? 'Inhaber' : 'Mitglied'}</span>${mine && !m.you && m.role !== 'inhaber' ? `<button class="btn ghost small" data-remove="${esc(m.user_id)}" data-rname="${esc(m.name)}" style="width:auto;padding:6px 12px">Entfernen</button>` : ''}</span></div>`).join('')}
    ${mine ? `<div class="two" style="margin:12px 0 0"><input id="bname2" value="${esc(info.book.name)}" maxlength="60" aria-label="Name des Kassenbuchs"><button class="btn small" id="brename">Umbenennen</button></div>
      <div style="margin-top:12px"><button class="btn small" id="invite" ${full ? 'disabled' : ''}>${code ? 'Neuen Code erzeugen' : 'Einladungscode erzeugen'}</button></div>
      ${full ? `<div class="s" style="margin-top:8px">Das Buch hat schon ${info.max_members} Personen, mehr gehen nicht.</div>` : ''}
      ${code ? `<div class="codebig" id="codeshow" aria-label="Einladungscode">${esc(code.code)}</div>
        <div class="two" style="margin:0"><button class="btn small" id="codecopy">Kopieren</button>${navigator.share ? '<button class="btn small" id="codeshare">Senden</button>' : ''}</div>
        <div class="s" style="margin-top:8px">Gilt bis ${dDay(code.expires.slice(0, 10))} ${dTime(code.expires)} Uhr und nur einmal. Er wird nur jetzt angezeigt: geht er verloren, einfach einen neuen erzeugen (der alte gilt dann nicht mehr).</div>`
        : info.invite_expires_at ? `<div class="s" style="margin-top:8px">Ein Code ist noch offen (bis ${dDay(info.invite_expires_at.slice(0, 10))} ${dTime(info.invite_expires_at)} Uhr). Aus Sicherheitsgründen zeigt die App ihn nicht noch einmal an. Du kannst einen neuen erzeugen.</div>` : ''}
      <div class="s" style="margin-top:8px">Wer den Code eingibt, sieht ab dann <b>alle Buchungen, Fotos, Kassenstürze und Aufgaben</b> dieses Kassenbuchs, auch die alten, und kann selbst buchen. Gib den Code nur Menschen, denen du das erlaubst. Bis zu ${info.max_members} Personen.</div>`
      : `<div style="margin-top:12px"><button class="btn ghost small" id="leave">Dieses Kassenbuch verlassen</button></div>
      <div class="s" style="margin-top:8px">Schon gebuchte Zeilen bleiben im Buch und behalten deinen Namen. Danach siehst du das Buch nicht mehr. Dein eigenes Buch bleibt unberührt.</div>`}
    <div class="lbl" style="margin-top:16px">Mit einem Code beitreten</div>
    <div class="two" style="margin:0"><input id="jcode" placeholder="XXXXX-XXXXX" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" maxlength="14" aria-label="Einladungscode"><button class="btn small" id="join">Beitreten</button></div>
    <div class="s" style="margin-top:8px">Du wechselst dann in das Kassenbuch der anderen Person. Dein eigenes Buch bleibt bestehen, du kannst jederzeit zurückwechseln.</div>`;
  const on = (sel, fn) => { const el = box.querySelector(sel); if (el) el.onclick = fn; };
  box.querySelectorAll('[data-switch]').forEach(el => el.onclick = async () => {
    if (!(await canSwitchBook())) return;
    try { await api('switch', { book_id: el.dataset.switch }); await afterBookChange('Kassenbuch gewechselt.'); } catch (e) { toast(e.message, true); }
  });
  box.querySelectorAll('[data-remove]').forEach(el => el.onclick = async () => {
    if (!confirm(`${el.dataset.rname} aus dem Kassenbuch entfernen? Schon gebuchte Zeilen bleiben stehen.`)) return;
    try { await api('remove_member', { book_id: id, user_id: el.dataset.remove }); toast('Entfernt.'); loadShare(); } catch (e) { toast(e.message, true); }
  });
  on('#brename', async () => {
    try { const r = await api('book_rename', { book_id: id, name: document.getElementById('bname2').value }); const m = await api('me'); S.user = m.user; localStorage.setItem('kasse_user', JSON.stringify(S.user)); toast('Umbenannt.'); renderNav(); loadShare(); } catch (e) { toast(e.message, true); }
  });
  on('#invite', async () => {
    try { const r = await api('invite', { book_id: id }); S.lastCode = { book: id, code: r.code, expires: r.expires_at }; loadShare(); } catch (e) { toast(e.message, true); }
  });
  on('#codecopy', async () => { toast(await copyText(code.code) ? 'Code kopiert.' : 'Kopieren geht hier nicht. Tippe lange auf den Code und wähle Kopieren.', false); });
  on('#codeshare', async () => {
    try { await navigator.share({ title: 'Tally Einladung', text: `Einladung in mein Tally-Kassenbuch. Unter „Profil“ bei „Mit einem Code beitreten“ eingeben: ${code.code} (gilt 24 Stunden, einmal benutzbar).`, url: location.origin + location.pathname }); }
    catch (e) { if (!e || e.name !== 'AbortError') toast('Teilen hat nicht geklappt. Kopiere den Code stattdessen.', true); }
  });
  on('#leave', async () => {
    if (!confirm(`„${info.book.name}“ wirklich verlassen? Du siehst dieses Buch danach nicht mehr, bis dich jemand neu einlädt.`)) return;
    if (!(await canSwitchBook())) return;
    try { await api('leave', { book_id: id }); await afterBookChange('Du hast das Kassenbuch verlassen. Du bist wieder in deinem eigenen.'); } catch (e) { toast(e.message, true); }
  });
  on('#join', async () => {
    const v = document.getElementById('jcode').value.trim(); if (!v) return toast('Bitte den Code eintippen.', true);
    if (!(await canSwitchBook())) return;
    try { const r = await api('join', { code: v }); await afterBookChange(`Du bist jetzt im Kassenbuch „${r.name}“.`); } catch (e) { toast(e.message, true); }
  });
}

// ---------- Mehr / Einstellungen ----------
function themeCard() {
  const p = themePref(), b = (v, l) => `<button type="button" data-theme="${v}" class="${p === v ? 'on' : ''}">${l}</button>`;
  return `<div class="card"><div class="lbl">Darstellung</div><div class="filt" style="margin:6px 0 8px">${b('auto', 'Automatisch')}${b('hell', 'Hell')}${b('dunkel', 'Dunkel')}</div>
    <div class="s">„Automatisch“ folgt der Einstellung deines Geräts. Die Wahl gilt nur auf diesem Gerät.</div></div>`;
}
function viewMehr() {
  const u = S.user, g = !sep();
  const nameCard = `<div class="card"><div class="lbl">Dein Name</div>
      <div class="two" style="margin:6px 0 0"><input id="lname" value="${esc(u.name)}" maxlength="40" aria-label="Dein Name"><button class="btn small" id="lsave">Speichern</button></div>
      <div class="s" style="margin-top:8px">Er steht bei neuen Buchungen. Schon gebuchte Zeilen bleiben unverändert.${CLOUD && u.username ? ` Dein Benutzername zum Anmelden ist <b>${esc(u.username)}</b>.` : ''}</div></div>`;
  const adminCard = u.is_admin
    ? `<div class="card"><div class="lbl">Admin</div><div class="s" style="margin-bottom:10px">Du bist der Admin: neue Konten freigeben, sperren, Passwörter zurücksetzen, löschen.${u.admin_pending ? ` <b>${u.admin_pending === 1 ? '1 Konto wartet' : u.admin_pending + ' Konten warten'} auf Freigabe.</b>` : ''}</div><button class="btn small" id="gotoadmin">Admin-Bereich öffnen</button></div>`
    : `<div class="card" style="padding-top:6px">${claimBoxHtml()}</div>`;
  const mailActive = u.contact_email_active_at && new Date(u.contact_email_active_at.replace(' ', 'T')) > new Date()
    ? `Sie gilt für „Passwort vergessen“ ab ${dDay(u.contact_email_active_at.slice(0, 10))} ${dTime(u.contact_email_active_at)} Uhr (24 Stunden nach dem Eintragen).` : 'Sie gilt für „Passwort vergessen“.';
  const mailCard = `<div class="card"><div class="lbl">E-Mail für „Passwort vergessen“ (freiwillig)</div>
      <div class="s" style="margin-bottom:10px">${u.contact_email_masked ? `Eingetragen: <b>${esc(u.contact_email_masked)}</b>. ${mailActive}` : 'Noch keine eingetragen. Ohne Adresse lässt sich ein vergessenes Passwort nicht zurücksetzen.'}</div>
      <input id="cmail" type="email" autocomplete="email" placeholder="${u.contact_email_masked ? 'Neue Adresse eintippen' : 'deine@adresse.de'}" aria-label="E-Mail-Adresse" autocapitalize="none" autocorrect="off" spellcheck="false" maxlength="254" style="margin:0 0 10px">
      <div class="two" style="margin:0"><button class="btn small" id="cmsave">Speichern</button><button class="btn ghost small" id="cmdel" ${u.contact_email_masked ? '' : 'disabled'}>Entfernen</button></div>
      <div class="s" style="margin-top:8px">Die Adresse wird nicht überprüft. Tippe sie bitte genau ein: Wer sie hat, kann damit das Passwort zurücksetzen. Die volle Adresse zeigt die App nie wieder an.</div></div>`;
  const pwCard = `<div class="card"><div class="lbl">Passwort ändern</div>
      <input id="npw" type="password" autocomplete="new-password" placeholder="Neues Passwort" aria-label="Neues Passwort" style="margin:6px 0 10px" autocapitalize="none" autocorrect="off" spellcheck="false">
      <label style="display:flex;gap:10px;align-items:center;font-size:15px;margin:0 0 12px"><input type="checkbox" id="npwshow" style="width:22px;height:22px;margin:0"> Passwort anzeigen</label>
      <button class="btn small" id="npwsave">Passwort speichern</button>
      <div class="s" style="margin-top:8px">Mindestens ${CLOUD ? TallyCloud.MIN_PW : 8} Zeichen. Wer keine E-Mail-Adresse eingetragen hat und das Passwort verliert, kommt nicht mehr ins Konto.</div></div>`;
  const backupCard = `<div class="card"><div class="lbl">Sicherung</div>
      <div class="s" style="margin-bottom:10px">Lädt alle Buchungen, Kassenstürze und Aufgaben als Datei herunter (ohne die Foto-Dateien). Das Gratis-Konto bei Supabase hat keine eigene Tagessicherung, darum bitte regelmäßig sichern.</div>
      <button class="btn small" id="cbackup">Sicherung herunterladen</button></div>`;
  const localCard = `<div class="card"><div class="lbl">Daten nur in diesem Browser</div>
      <div class="s" style="margin-bottom:10px">Diese Version hat noch keine Anmeldung und keinen Server. Alles liegt nur in diesem Browser auf diesem Gerät. Wer den Browserverlauf samt Website-Daten löscht, verliert das Kassenbuch. Darum regelmäßig eine Sicherung herunterladen.</div>
      <button class="btn small" id="lbackup">Sicherung herunterladen</button>
      <div style="margin-top:8px"><button class="btn ghost small" id="lrestore">Sicherung einspielen</button><input type="file" id="lfile" accept=".json,application/json" class="hidden"></div></div>`;
  const rightsCard = `<div class="card"><div class="lbl">Rechte</div>
      <div class="sign" style="margin:4px 0 8px"><button type="button" data-mode="gleich" class="p ${g ? 'on' : ''}" ${u.can_set_rights ? '' : 'disabled'}>Beide dürfen alles</button>
        <button type="button" data-mode="getrennt" class="m ${g ? '' : 'on'}" ${u.can_set_rights ? '' : 'disabled'}>Getrennte Rechte</button></div>
      <div class="s">${g ? 'Beide dürfen alles: buchen, Kassensturz machen, kommentieren und Aufgaben anlegen und erledigen.' : 'Getrennte Rechte: Jede Person darf nur ihre festgelegten Aufgaben.'}
        ${u.rights_fixed ? ' Diese Einstellung ist auf dem Server fest vorgegeben.' : u.can_set_rights ? ' Umstellen ist jederzeit möglich.' : ` Umstellen kann ${esc(u.rights_admin)}.`}</div></div>`;
  const sec = t => `<div class="sec">${t}</div>`;
  const initials = (String(u.name || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('') || '?').toUpperCase();
  const hero = `<div class="hero">${CLOUD ? `<button type="button" class="avatar avbtn" id="avbtn" data-pn="${esc(u.name)}" aria-label="Profilbild ändern">${esc(initials)}<span class="avcam" aria-hidden="true">📷</span></button>` : `<div class="avatar" aria-hidden="true">${esc(initials)}</div>`}<div class="hname">${esc(u.name)}</div>
      ${CLOUD && u.username ? `<div class="hsub">@${esc(u.username)}</div>` : ''}
      ${CLOUD ? `<div class="avact"><button type="button" class="link" id="avpick">${u.avatar ? 'Profilbild ändern' : 'Profilbild hinzufügen'}</button>${u.avatar ? '<button type="button" class="link red" id="avrm">Entfernen</button>' : ''}<input type="file" accept="image/*" class="hidden" id="avfile" aria-label="Profilbild wählen"></div>` : ''}
      <div class="chips">${u.is_admin ? '<span class="chip admin">Admin</span>' : ''}${CLOUD && u.team ? `<span class="chip">Team${u.book_members ? ' · ' + u.book_members + ' ' + (u.book_members === 1 ? 'Person' : 'Personen') : ''}</span>` : ''}</div></div>`;
  const pushBox = '<div class="card" id="pushbox"><div class="lbl">Benachrichtigungen</div><div class="s">Wird geladen …</div></div>';
  const shareBox = '<div class="card" id="sharebox"><div class="lbl">Kassenbuch teilen</div><div class="s">Wird geladen …</div></div>';
  const body = CLOUD
    ? sec('Konto') + nameCard + mailCard + pwCard
      + (u.is_admin ? sec('Team') + adminCard + '<div class="card" id="commonsbox"><div class="lbl">Commons</div><div class="s">Wird geladen …</div></div>' : '') + (u.team ? '' : (u.is_admin ? '' : sec('Team')) + shareBox)
      + sec('Dieses Gerät') + pushBox + themeCard() + paletteCard() + installCard() + backupCard
    : LOCAL ? sec('Konto') + nameCard + sec('Dieses Gerät') + localCard + themeCard() + paletteCard() + installCard()
    : sec('Rechte') + rightsCard + sec('Dieses Gerät') + themeCard() + paletteCard() + installCard();
  $app.innerHTML = `
    <div class="top"><b>Profil</b></div>
    <div class="profil">
    ${hero}
    ${body}
    ${sec('Kassenbuch')}
    <div class="card" style="padding:6px 18px">
      <div class="item" id="buch2">Alle Buchungen <b>›</b></div>
      <div class="item" id="hist2">Kassenstürze ansehen <b>›</b></div>
      ${g || isChef() ? `<a class="item" href="api.php?action=export" style="color:inherit;text-decoration:none">Kassenbuch als CSV exportieren <b>›</b></a>` : ''}
    </div>
    ${LOCAL ? '' : '<div class="pad"><button class="btn ghost small" id="out2">Abmelden</button></div>'}
    </div>`;
  $app.querySelectorAll('[data-theme]').forEach(b => b.onclick = () => { try { localStorage.setItem(THEME_KEY, b.dataset.theme); } catch (e) {} applyTheme(); viewMehr(); });
  $app.querySelectorAll('[data-palette]').forEach(b => b.onclick = () => { try { localStorage.setItem(PALETTE_KEY, b.dataset.palette); } catch (e) {} applyTheme(); viewMehr(); });
  const inst = document.getElementById('install');
  if (inst) inst.onclick = async () => { const ev = installEvt; installEvt = null; if (!ev) return; ev.prompt(); try { await ev.userChoice; } catch (e) {} viewMehr(); };
  if (BACKEND) {
    document.getElementById('lsave').onclick = async () => { try { const r = await api('profile', { name: document.getElementById('lname').value }); S.user = { ...S.user, name: r.name }; localStorage.setItem('kasse_user', JSON.stringify(S.user)); toast('Name gespeichert.'); renderNav(); viewMehr(); } catch (e) { toast(e.message, true); } };
  }
  if (CLOUD) {
    loadShare(); bindClaim(); loadPush();
    const ga = document.getElementById('gotoadmin'); if (ga) ga.onclick = () => go('admin');
    const npw = document.getElementById('npw');
    const saveMail = async value => {
      const err = TallyCloud.validateEmail(value); if (err) return toast(err, true);
      try {
        await api('contact_email', { email: value });
        const m = await api('me'); S.user = m.user; localStorage.setItem('kasse_user', JSON.stringify(S.user));
        toast(value ? 'Adresse gespeichert.' : 'Adresse entfernt.'); viewMehr();
      } catch (e) { toast(e.message, true); }
    };
    document.getElementById('cmsave').onclick = () => { const v = document.getElementById('cmail').value; if (!TallyCloud.normalizeEmail(v)) return toast('Bitte eine Adresse eintippen.', true); saveMail(TallyCloud.normalizeEmail(v)); };
    document.getElementById('cmdel').onclick = () => { if (confirm('Die Adresse entfernen? Danach lässt sich ein vergessenes Passwort nicht mehr zurücksetzen.')) saveMail(''); };
    document.getElementById('npwshow').onchange = ev => { npw.type = ev.target.checked ? 'text' : 'password'; };
    document.getElementById('npwsave').onclick = async () => {
      const err = TallyCloud.validatePassword(npw.value, u.username); if (err) return toast(err, true);
      try { await TallyCloud.changePassword(npw.value); npw.value = ''; toast('Passwort geändert. Es gilt ab jetzt auf allen Geräten.'); } catch (e) { toast(e.message, true); }
    };
    document.getElementById('cbackup').onclick = async () => {
      try { const f = await TallyCloud.backup(); await saveFile(f.filename, f.text, 'application/json'); toast('Sicherung gespeichert. Bitte an einem sicheren Ort ablegen.'); } catch (e) { toast(e.message, true); }
    };
  }
  if (LOCAL) {
    document.getElementById('lbackup').onclick = async () => {
      const f = TallyLocal.backup(); download(f.filename, f.text, 'application/json');
      try { S.data = await api('entries'); } catch (e) { S.data = null; } // Kasse zeigt sonst noch die Warnung "nicht gesichert"
      toast('Sicherung heruntergeladen. Bitte an einem sicheren Ort ablegen.');
    };
    const file = document.getElementById('lfile');
    document.getElementById('lrestore').onclick = () => file.click();
    file.onchange = async () => {
      const f = file.files[0]; file.value = ''; if (!f) return;
      if (!confirm('Die Sicherung ersetzt alles, was jetzt in diesem Browser steht. Wirklich einspielen?')) return;
      try { const r = TallyLocal.restore(await f.text()); S.data = null; toast(`Sicherung eingespielt (${r.entries} Buchungen).`); go('kasse'); loadKasse(); } catch (e) { toast(e.message, true); }
    };
  }
  $app.querySelectorAll('[data-mode]').forEach(b => b.onclick = async () => { // nur auf dem Server-Webspace vorhanden
    if (b.dataset.mode === u.mode) return;
    if (!confirm(b.dataset.mode === 'getrennt' ? 'Auf getrennte Rechte umstellen?' : 'Beide dürfen alles – umstellen?')) return;
    try { await api('settings', { rights_mode: b.dataset.mode }); await boot(); go('mehr'); toast('Rechte umgestellt.'); } catch (e) { toast(e.message, true); }
  });
  document.getElementById('hist2').onclick = () => go('verlauf');
  document.getElementById('buch2').onclick = () => go('buch', { buchFrom: 'mehr', buchMonth: null, buchKind: '' });
  if (CLOUD && u.is_admin) (async function drawCommons() {
    const box = document.getElementById('commonsbox'); if (!box) return;
    try {
      const st = await TallyCloud.commonsStatus();
      box.innerHTML = '<div class="lbl">Commons</div>' + (st.verbunden
        ? '<div class="s" style="margin-bottom:10px"><b>Verbunden.</b> Dieser Account ist mit Commons verbunden. Tally liefert jetzt Daten an Commons, nur lesend und nur an Admin-Konten: Kassenbestand, Einlagen, Ausgaben, Kassendifferenz, Kartenguthaben und Aufgaben, dazu die Listen Buchungen, Kassenstürze, Karten und Aufgaben. Notizen, Anbieter, PINs und IBANs gehen nie hinaus. Anmelden mit Commons geht über den kleinen Link „Commons“ unten links auf der Anmeldeseite.</div><button type="button" class="btn ghost small red" id="atrx">Verbindung trennen</button>'
        : '<div class="s" style="margin-bottom:10px">Verbinde dein Konto mit Commons: Anmelden mit Commons und die Zahlen von Tally in Commons sehen. Das geht nur für Admins.</div><button type="button" class="btn small" id="atrv">Mit Commons verbinden</button>');
      const v = document.getElementById('atrv');
      if (v) v.onclick = async () => { v.disabled = true; try { location.href = await TallyCloud.commonsVerbindenUrl(appAdresse()); } catch (e) { toast(e.message, true); v.disabled = false; } };
      const x = document.getElementById('atrx');
      if (x) x.onclick = async () => { if (!confirm('Verbindung zu Commons trennen? Dann geht das Anmelden mit Commons nicht mehr, und Commons bekommt keine Zahlen von Tally.')) return; try { await TallyCloud.commonsTrennen(); toast('Verbindung getrennt.'); drawCommons(); } catch (e) { toast(e.message, true); } };
    } catch (e) { box.innerHTML = '<div class="lbl">Commons</div><div class="s">Der Stand ist gerade nicht abrufbar.</div>'; }
  })();
  if (CLOUD) {
    const setAv = async path => {
      await api('profile_avatar', { avatar: path });
      S.user = { ...S.user, avatar: path || null }; localStorage.setItem('kasse_user', JSON.stringify(S.user));
      await loadAvatars(); viewMehr();
    };
    const file = document.getElementById('avfile');
    const pick = () => file.click();
    document.getElementById('avbtn').onclick = pick; document.getElementById('avpick').onclick = pick;
    file.onchange = async ev => {
      const fl = ev.target.files[0]; ev.target.value = ''; if (!fl) return;
      try { toast('Bild wird hochgeladen …'); const path = await TallyCloud.uploadReceipt(await preparePhoto(fl, 320)); await setAv(path); toast('Profilbild gespeichert.'); } catch (e) { toast(e.message, true); }
    };
    const rm = document.getElementById('avrm');
    if (rm) rm.onclick = async () => { try { await setAv(''); toast('Profilbild entfernt.'); } catch (e) { toast(e.message, true); } };
  }
  const o2 = document.getElementById('out2'); if (o2) o2.onclick = doLogout;
}
// ---------- Start ----------
// Die Seite, auf die die Brücke führt (?commons_v=...): Commons-Adresse eintippen, Code anfordern, Code eintippen. Oder bei Commons erlauben. Ein Ticket von "Öffnen" in Commons löst sich von selbst ein.
function viewCommonsCode() {
  const v = S.commonsV, ticket = S.commonsTicket || '';
  $app.innerHTML = `<form class="login" id="f" novalidate>
    <img src="icons/tally-wortmarke.svg" alt="Tally" style="height:60px;display:block;margin-bottom:10px">
    <div class="s" style="font-size:16px;margin-bottom:20px">${ticket ? 'Du wirst mit Commons angemeldet …' : 'Mit Commons'}</div>
    ${ticket ? '' : `<label class="lbl" for="aa">Deine Commons-Adresse</label>
    <input id="aa" name="adresse" placeholder="name@commons.post" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" maxlength="80">
    <button type="button" class="btn ghost" id="areq" style="margin-bottom:16px">Code anfordern</button>
    <label class="lbl" for="ac">Anmelde-Code aus deinem Commons-Posteingang</label>
    <input id="ac" name="code" placeholder="ABCD-2345" autocomplete="one-time-code" autocapitalize="characters" autocorrect="off" spellcheck="false" maxlength="12">`}
    <div class="late" id="aerr" role="alert" style="margin:10px 0;font-size:15px"></div>
    <div class="s" id="aok" role="status" style="margin:10px 0;font-size:15px;color:var(--green);font-weight:700"></div>
    ${ticket ? '' : '<button class="btn" id="ago">Weiter</button><div style="text-align:center;margin-top:14px"><button type="button" class="link" id="aerl">Direkt bei Commons erlauben</button></div>'}
    <div style="text-align:center;margin-top:10px"><button type="button" class="link" id="aback">‹ Abbrechen</button></div></form>`;
  const f = document.getElementById('f'), err = document.getElementById('aerr'), ok = document.getElementById('aok');
  const fehler = e => { err.textContent = e.message + (e.status === 410 ? ' Tippe auf „Abbrechen“ und fang noch einmal an.' : ''); };
  document.getElementById('aback').onclick = () => { S.commonsV = null; S.commonsTicket = ''; try { localStorage.removeItem('tally_commons_pkce'); } catch (e) { /* egal */ } render(); };
  const weiter = async eingabe => { const r = await TallyCloud.commonsCode(v, eingabe); location.href = r.weiter; };
  if (ticket) { weiter({ ticket }).catch(fehler); S.commonsTicket = ''; return; }
  const aerl = document.getElementById('aerl'); if (aerl) aerl.onclick = () => { location.href = TallyCloud.commonsErlaubenUrl(v); };
  document.getElementById('areq').onclick = async ev => {
    err.textContent = ''; ok.textContent = ''; const b = ev.currentTarget; b.disabled = true;
    try { const r = await TallyCloud.commonsAnfordern(v, f.adresse.value); ok.textContent = r.hinweis || 'Der Code ist unterwegs.'; } catch (e) { fehler(e); }
    b.disabled = false;
  };
  f.onsubmit = async ev => {
    ev.preventDefault(); err.textContent = ''; ok.textContent = ''; const b = document.getElementById('ago'); b.disabled = true;
    try { await weiter(f.code.value); } catch (e) { fehler(e); b.disabled = false; }
  };
}
// Adresse der App ohne Parameter (dorthin kommt man von Commons zurück; sie steht in der Liste der erlaubten Adressen bei Supabase Auth)
const appAdresse = () => location.origin + location.pathname.replace(/index\.html$/, '');
// Rückkehr von Commons (Anmelden oder Verbinden): Code gegen Sitzung tauschen, Adresse aufräumen, Ergebnis merken
async function commonsRueckkehr() {
  const abgelaufen = /[?&]commons=abgelaufen/.test(location.search);
  try {
    const r = await TallyCloud.commonsFertig(location.search, location.hash);
    if (r && r.modus === 'verbinden') S.commonsNote = { text: 'Dein Konto ist jetzt mit Commons verbunden.', fehler: false };
    else if (!r && abgelaufen) S.commonsNote = { text: 'Die Anmeldung mit Commons ist abgelaufen. Bitte noch einmal.', fehler: true };
  } catch (e) { S.commonsNote = { text: e.message, fehler: true }; S.loginNote = e.message; }
  history.replaceState(null, '', location.pathname);
  if (S.commonsNote) setTimeout(() => { const n = S.commonsNote; S.commonsNote = null; if (n) toast(n.text, n.fehler); }, 700);
}
async function boot() {
  // Von der Brücke zurück (?commons_v=...) oder aus Commons mit einem Ticket (?commons=...): zuerst das behandeln
  if (CLOUD) {
    const q = new URLSearchParams(location.search), av = q.get('commons_v'), tk = q.get('commons');
    if (av) {
      S.commonsV = av;
      try { S.commonsTicket = sessionStorage.getItem('tally_commons_ticket') || ''; sessionStorage.removeItem('tally_commons_ticket'); } catch (e) { S.commonsTicket = ''; }
      history.replaceState(null, '', location.pathname);
    } else if (tk && tk.length > 60) {
      history.replaceState(null, '', location.pathname);
      if (!TallyCloud.hasSession()) {
        try { sessionStorage.setItem('tally_commons_ticket', tk); location.href = await TallyCloud.commonsAnmeldeUrl(appAdresse()); return; }
        catch (e) { S.loginNote = e.message; }
      }
    }
  }
  if (CLOUD && (/[?&](code|error|error_description|commons)=/.test(location.search) || /error_description=/.test(location.hash))) await commonsRueckkehr();
  // Link aus der E-Mail (#reset=name:schluessel): zuerst das neue Passwort abfragen, auch wenn hier schon jemand angemeldet ist
  if (CLOUD) { const rs = TallyCloud.parseResetHash(location.hash); if (rs) { S.reset = rs; S.loginMode = 'reset'; S.user = null; render(); return; } }
  try { const m = await api('me'); S.user = m.user; S.demo = m.demo; }
  catch (e) {
    const cached = JSON.parse(localStorage.getItem('kasse_user') || 'null');
    if (CLOUD) { // nur ohne Netz oder bei Serverproblemen den letzten Stand zeigen, und nur mit gespeicherter Sitzung
      S.user = (e.status === 0 || e.status === 503) && TallyCloud.hasSession() ? cached : null;
      if (!S.user && e.status !== 401) S.bootError = e.message;
    } else S.user = cached; // offline: letzten Stand anzeigen
  }
  if (CLOUD && S.user && S.user.id) { // wartende Buchungen gehören immer zu genau einem Konto
    const owner = localStorage.getItem('kasse_queue_uid');
    if (owner !== S.user.id && queue().length) setQueue([]);
    localStorage.setItem('kasse_queue_uid', S.user.id);
  }
  if (S.user) { localStorage.setItem('kasse_user', JSON.stringify(S.user)); S.view = isChef() ? 'uebersicht' : 'todos'; render(); if (!inactive()) { loadKasse(); flush(); loadKasseTasks(); syncPush(); } }
  else { localStorage.removeItem('kasse_user'); render(); }
}
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
boot();
