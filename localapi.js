'use strict';
// Lokales Backend für die Version auf GitHub Pages: ersetzt api.php, alle Daten liegen im Browser (localStorage).
// Die Regeln sind dieselben wie in api.php: Kassenbuch nur anhängen, Bestand nie unter null (auch rückdatiert),
// keine Buchung vor dem letzten Kassensturz, doppelte IDs werden nur einmal gebucht, Beträge in ganzen Cent.
// Die Tests in tests/local.test.js laufen mit einem Ersatz für localStorage und einer festen Uhr.
(function (root) {
  const KEY = 'tally_local_v1';
  const CATS = { in: ['Einlage'], out: ['Ausgabe', 'Entnahme'] };
  const MAX_CENTS = 99999999999;
  const { parseAmount } = typeof require === 'function' ? require('./betrag.js') : root.Betrag;

  class ApiError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
  const fail = (msg, status = 400) => { throw new ApiError(status, msg); };

  const pad = n => String(n).padStart(2, '0');
  const dateStr = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const stamp = d => dateStr(d) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
  const dmy = s => s.slice(8, 10) + '.' + s.slice(5, 7) + '.' + s.slice(0, 4);
  const validDate = s => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s); if (!m) return false; const d = new Date(+m[1], +m[2] - 1, +m[3]); return dateStr(d) === s; };
  const sum = (rows, pred) => rows.reduce((a, e) => a + (pred(e) ? e.amount_cents : 0), 0);
  const len = s => [...s].length;

  function createBackend(storage, clock) {
    clock = clock || (() => new Date());
    const now = () => clock();
    let db = null, corrupt = false;
    const empty = () => ({ app: 'tally-local', v: 1, name: 'Ich', entries: [], closings: [], comments: [], tasks: [], last_seen: null, last_backup: null, seq: { entry: 0, closing: 0, task: 0, comment: 0 } });

    // Jeder Aufruf liest frisch aus dem Speicher (zwei Tabs sehen dieselben Daten)
    function load() {
      let raw = null;
      try { raw = storage.getItem(KEY); } catch (e) { raw = null; }
      if (!raw) { db = empty(); corrupt = false; return; }
      try { db = JSON.parse(raw); corrupt = !(db && db.app === 'tally-local' && Array.isArray(db.entries)); } catch (e) { corrupt = true; }
      if (corrupt) {
        try { if (!storage.getItem(KEY + '_defekt')) storage.setItem(KEY + '_defekt', raw); } catch (e) { /* nichts zu tun */ }
        fail('Die gespeicherten Daten sind beschädigt. Es wird nichts überschrieben, eine Kopie liegt unter „' + KEY + '_defekt“. Bitte melden.', 500);
      }
    }
    function save() {
      try { storage.setItem(KEY, JSON.stringify(db)); } catch (e) { fail('Speichern im Browser nicht möglich (Speicher voll oder gesperrt). Es wurde nichts gebucht.', 422); }
    }
    // Änderung atomar: scheitert etwas, bleibt der alte Stand
    function commit(fn) {
      const snap = JSON.stringify(db);
      try { const r = fn(); save(); return r; } catch (e) { db = JSON.parse(snap); throw e; }
    }

    const balance = () => db.entries.reduce((a, e) => a + e.amount_cents, 0);
    const byId = id => db.entries.find(e => e.id === id);
    const entryView = e => {
      const c = e.corrects_id ? byId(e.corrects_id) : null;
      return { id: e.id, lfd_nr: e.lfd_nr, booking_date: e.booking_date, beleg_nr: e.beleg_nr, category: e.category, text: e.text, amount_cents: e.amount_cents,
        corrects_id: e.corrects_id, corrects_lfd: c ? c.lfd_nr : null, created_at: e.created_at, created_by: e.created_by, created_by_role: null };
    };
    function backupInfo() {
      const last = db.last_backup, days = last ? Math.floor((now() - new Date(last.replace(' ', 'T'))) / 864e5) : null;
      return { count: db.entries.length, last_backup: last, days, warn: db.entries.length > 0 && (!last || days >= 7) };
    }

    // ---------- Endpunkte (wie api.php) ----------
    const H = {};
    H['GET me'] = () => ({ user: { name: db.name, role: null, mode: 'gleich', can_set_rights: false, rights_fixed: true, rights_admin: db.name }, demo: false, local: true });
    H['POST logout'] = () => ({ ok: true });

    H['POST profile'] = body => {
      const name = String(body.name == null ? '' : body.name).trim();
      if (!name) fail('Bitte einen Namen eingeben.');
      if (len(name) > 40) fail('Der Name ist zu lang.');
      commit(() => { db.name = name; });
      return { ok: true, name };
    };

    H['GET entries'] = () => {
      const rows = db.entries.slice().sort((a, b) => b.lfd_nr - a.lfd_nr).slice(0, 300).map(entryView);
      const lc = db.closings.length ? db.closings[db.closings.length - 1] : null;
      return { balance_cents: balance(), entries: rows, last_closing: lc ? { closing_date: lc.closing_date, diff_cents: lc.diff_cents, created_at: lc.created_at } : null, local: backupInfo() };
    };

    H['GET book'] = (body, q) => {
      const months = [...new Set(db.entries.map(e => e.booking_date.slice(0, 7)))].sort().reverse();
      let m = String(q.month || '');
      if (!/^\d{4}-\d{2}$/.test(m)) m = months[0] || dateStr(now()).slice(0, 7);
      const from = m + '-01', y = +m.slice(0, 4), mo = +m.slice(5, 7), to = dateStr(new Date(y, mo, 1));
      const open = sum(db.entries, e => e.booking_date < from);
      const rows = db.entries.filter(e => e.booking_date >= from && e.booking_date < to)
        .sort((a, b) => a.booking_date < b.booking_date ? -1 : a.booking_date > b.booking_date ? 1 : a.lfd_nr - b.lfd_nr);
      let bal = open, inc = 0, outc = 0;
      const out = rows.map(e => {
        bal += e.amount_cents; if (e.amount_cents > 0) inc += e.amount_cents; else outc += e.amount_cents;
        const c = e.corrects_id ? byId(e.corrects_id) : null;
        return { ...entryView(e), corrects_cat: c ? c.category : null, balance_cents: bal };
      });
      const cl = db.closings.filter(c => c.closing_date >= from && c.closing_date < to)
        .map(c => ({ closing_date: c.closing_date, soll_cents: c.soll_cents, ist_cents: c.ist_cents, diff_cents: c.diff_cents, created_at: c.created_at }));
      return { month: m, months, closings: cl, opening_cents: open, closing_cents: bal, in_cents: inc, out_cents: outc, entries: out };
    };

    function amountFrom(body) {
      if (body.amount_cents !== undefined) {
        const c = body.amount_cents;
        if (!Number.isInteger(c) || Math.abs(c) > MAX_CENTS) fail('Ungültiger Betrag.');
        return c;
      }
      const c = parseAmount(body.amount == null ? '' : body.amount);
      if (c === null) fail('Ungültiger Betrag.');
      return c;
    }

    H['POST entry'] = body => {
      const uuid = String(body.uuid == null ? '' : body.uuid);
      if (!/^[a-f0-9-]{16,40}$/i.test(uuid)) fail('Fehlende Eintrags-ID.');
      const dup = db.entries.find(e => e.uuid === uuid);
      if (dup) return { ok: true, id: dup.id, duplicate: true };

      const amount = amountFrom(body);
      let text = String(body.text == null ? '' : body.text).trim();
      const today = dateStr(now());
      const date = String(body.booking_date == null ? today : body.booking_date);
      const corrects = body.corrects_id != null ? (parseInt(body.corrects_id, 10) || 0) : 0;
      if (amount === 0) fail('Betrag darf nicht 0 sein.');
      if (text === '' && !corrects) fail('Bitte einen Text eingeben.');
      if (!validDate(date) || date > today) fail('Ungültiges Datum.');
      if (len(text) > 200) fail('Text ist zu lang.');
      let cat = String(body.category == null ? '' : body.category);
      if (corrects) cat = 'Korrektur';
      else if (!CATS[amount > 0 ? 'in' : 'out'].includes(cat)) fail('Bitte eine gültige Kategorie wählen.');

      return commit(() => {
        if (corrects) {
          const orig = byId(corrects);
          if (!orig) fail('Zu korrigierender Eintrag nicht gefunden.', 422);
          if (text === '') text = 'Korrektur zu Nr. ' + orig.lfd_nr + ' (' + orig.text + ')';
        }
        // Keine Buchungen vor dem letzten Kassensturz. Am Tag des Kassensturzes selbst nur, wenn das heute ist.
        const lc = db.closings.reduce((a, c) => (c.closing_date > a ? c.closing_date : a), '');
        if (lc && (date < lc || (date === lc && date < today)))
          fail('Buchung abgelehnt: Am ' + dmy(lc) + ' wurde ein Kassensturz gemacht. Bis zu diesem Tag kann nicht mehr gebucht werden. Bitte mit heutigem Datum buchen und im Text vermerken, wofür die Buchung nachgetragen wird.', 422);
        // Bestand darf ab diesem Tag an keinem Tag unter null fallen
        const days = [...new Set([date, ...db.entries.filter(e => e.booking_date >= date).map(e => e.booking_date)])].sort();
        for (const dt of days) {
          if (sum(db.entries, e => e.booking_date <= dt) + amount < 0) fail('Buchung abgelehnt: Der Kassenbestand würde am ' + dmy(dt) + ' unter null fallen.', 422);
        }
        if (balance() + amount < 0) fail('Buchung abgelehnt: Der Kassenbestand würde unter null fallen.', 422);
        const next = db.entries.reduce((a, e) => Math.max(a, e.lfd_nr), 0) + 1;
        const id = ++db.seq.entry;
        db.entries.push({ id, uuid, lfd_nr: next, booking_date: date, beleg_nr: String(body.beleg_nr == null ? '' : body.beleg_nr).trim(), category: cat, text,
          amount_cents: amount, corrects_id: corrects || null, created_at: stamp(now()), created_by: db.name });
        return { ok: true, id, balance_cents: balance() };
      });
    };

    H['POST closing'] = body => {
      const ist = amountFrom({ amount: body.counted });
      if (ist < 0) fail('Gezählter Bestand kann nicht negativ sein.');
      const note = String(body.note == null ? '' : body.note).trim();
      const soll = balance(), diff = ist - soll;
      if (diff !== 0 && note === '') fail('Bei einer Differenz ist eine Notiz Pflicht.');
      commit(() => { db.closings.push({ id: ++db.seq.closing, closing_date: dateStr(now()), soll_cents: soll, ist_cents: ist, diff_cents: diff, note, created_at: stamp(now()), created_by: db.name }); });
      return { ok: true, soll_cents: soll, diff_cents: diff };
    };

    H['GET closings'] = () => ({
      closings: db.closings.slice().reverse().slice(0, 60).map(k => ({ ...k, created_by_name: k.created_by,
        comments: db.comments.filter(c => c.closing_id === k.id).map(c => ({ text: c.text, created_at: c.created_at, created_by_name: c.created_by })) }))
    });

    H['POST closing_comment'] = body => {
      const id = parseInt(body.closing_id, 10) || 0;
      const text = String(body.text == null ? '' : body.text).trim();
      if (text === '') fail('Bitte einen Kommentar eingeben.');
      if (len(text) > 500) fail('Kommentar ist zu lang.');
      if (!db.closings.some(c => c.id === id)) fail('Kassensturz nicht gefunden.', 404);
      commit(() => { db.comments.push({ id: ++db.seq.comment, closing_id: id, text, created_at: stamp(now()), created_by: db.name }); });
      return { ok: true };
    };

    H['GET tasks'] = () => {
      const rows = db.tasks.slice().sort((a, b) => {
        const ra = a.status === 'erledigt' ? 1 : 0, rb = b.status === 'erledigt' ? 1 : 0;
        if (ra !== rb) return ra - rb;
        const da = a.due_at || '9999', dbb = b.due_at || '9999';
        if (da !== dbb) return da < dbb ? -1 : 1;
        return b.id - a.id;
      }).slice(0, 300).map(t => ({ ...t, created_by_name: t.created_by, updated_by_name: t.updated_by }));
      // Einzelnutzer: "neu seit dem letzten Besuch" gibt es erst, wenn mehrere Personen mitarbeiten (mit der Datenbank)
      return { tasks: rows, news: [], since: db.last_seen, now: stamp(now()) };
    };
    H['POST seen'] = () => { commit(() => { db.last_seen = stamp(now()); }); return { ok: true }; };

    H['POST task'] = body => {
      const title = String(body.title == null ? '' : body.title).trim();
      if (title === '') fail('Bitte einen Titel eingeben.');
      const due = String(body.due_at == null ? '' : body.due_at).trim();
      if (due !== '' && !/^\d{4}-\d{2}-\d{2}( \d{2}:\d{2})?$/.test(due)) fail('Ungültige Frist.');
      commit(() => { db.tasks.push({ id: ++db.seq.task, title, description: String(body.description == null ? '' : body.description).trim(), due_at: due || null,
        status: 'offen', note: '', created_at: stamp(now()), created_by: db.name, updated_at: null, updated_by: null }); });
      return { ok: true };
    };

    H['POST task_status'] = body => {
      const status = String(body.status == null ? '' : body.status);
      const note = String(body.note == null ? '' : body.note).trim();
      if (!['offen', 'erledigt', 'problem'].includes(status)) fail('Ungültiger Status.');
      if (status === 'problem' && note === '') fail('Bei einem Problem ist eine Notiz Pflicht.');
      const t = db.tasks.find(x => x.id === (parseInt(body.id, 10) || 0));
      if (!t) fail('Aufgabe nicht gefunden.', 404);
      commit(() => { t.status = status; t.note = note; t.updated_at = stamp(now()); t.updated_by = db.name; });
      return { ok: true };
    };

    // ---------- Sicherung, Wiederherstellung, CSV ----------
    function backup() {
      load();
      commit(() => { db.last_backup = stamp(now()); });
      return { filename: 'tally-sicherung-' + dateStr(now()) + '.json', text: JSON.stringify({ ...db }, null, 1) };
    }
    // Prüft eine Sicherung gründlich, bevor sie den Stand ersetzt
    function restore(text) {
      let d;
      try { d = JSON.parse(text); } catch (e) { fail('Das ist keine gültige Sicherungsdatei.'); }
      if (!d || d.app !== 'tally-local' || d.v !== 1) fail('Das ist keine Tally-Sicherung.');
      for (const k of ['entries', 'closings', 'comments', 'tasks']) if (!Array.isArray(d[k])) fail('Die Sicherung ist unvollständig (' + k + ').');
      if (!d.seq || typeof d.seq !== 'object') fail('Die Sicherung ist unvollständig (seq).');
      const ids = new Set(), lfd = new Set(), uuids = new Set();
      for (const e of d.entries) {
        if (!Number.isInteger(e.id) || !Number.isInteger(e.lfd_nr) || !Number.isInteger(e.amount_cents) || e.amount_cents === 0 || Math.abs(e.amount_cents) > MAX_CENTS
          || !validDate(e.booking_date) || typeof e.text !== 'string' || typeof e.uuid !== 'string' || !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(e.created_at || ''))
          fail('Die Sicherung enthält eine ungültige Buchung.');
        if (ids.has(e.id) || lfd.has(e.lfd_nr) || uuids.has(e.uuid)) fail('Die Sicherung enthält doppelte Buchungen.');
        ids.add(e.id); lfd.add(e.lfd_nr); uuids.add(e.uuid);
      }
      for (const e of d.entries) if (e.corrects_id && !ids.has(e.corrects_id)) fail('Die Sicherung enthält eine Korrektur ohne ursprüngliche Buchung.');
      const days = [...new Set(d.entries.map(e => e.booking_date))].sort();
      for (const dt of days) if (d.entries.reduce((a, e) => a + (e.booking_date <= dt ? e.amount_cents : 0), 0) < 0) fail('Die Sicherung ist nicht stimmig: Der Bestand fällt am ' + dmy(dt) + ' unter null.');
      for (const c of d.closings) if (!Number.isInteger(c.id) || !validDate(c.closing_date) || !Number.isInteger(c.soll_cents) || !Number.isInteger(c.ist_cents) || !Number.isInteger(c.diff_cents)) fail('Die Sicherung enthält einen ungültigen Kassensturz.');
      const fresh = empty();
      const next = { ...fresh, ...d, name: String(d.name || 'Ich').slice(0, 40), last_backup: stamp(now()), seq: {
        entry: Math.max(+d.seq.entry || 0, ...d.entries.map(e => e.id), 0), closing: Math.max(+d.seq.closing || 0, ...d.closings.map(c => c.id), 0),
        task: Math.max(+d.seq.task || 0, ...d.tasks.map(t => t.id), 0), comment: Math.max(+d.seq.comment || 0, ...d.comments.map(c => c.id), 0) } };
      // Den bisherigen Stand vorher beiseitelegen, damit ein Versehen beim Einspielen nie Daten kostet
      try { const old = storage.getItem(KEY); if (old) storage.setItem(KEY + '_vorher', old); } catch (e) { /* Platz knapp, dann eben ohne */ }
      const before = db; db = next;
      try { save(); } catch (e) { db = before; throw e; }
      return { ok: true, entries: next.entries.length };
    }

    const csvCell = v => { v = String(v == null ? '' : v); return /[;"\n\r\t ]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    const money = c => (Math.abs(c) / 100).toFixed(2).replace('.', ',');
    function exportCsv(query) {
      load();
      const q = Object.fromEntries(new URLSearchParams(query || ''));
      let from = q.from || '0000-01-01', to = q.to || '9999-12-31';
      if (/^\d{4}-\d{2}$/.test(q.month || '')) { from = q.month + '-01'; to = dateStr(new Date(+q.month.slice(0, 4), +q.month.slice(5, 7), 0)); }
      const kind = ['Einlage', 'Ausgabe', 'Entnahme'].includes(q.kind) ? q.kind : '';
      const head = ['Lfd. Nr.', 'Datum', 'Beleg-Nr.', 'Kategorie', 'Text', 'Eingang', 'Ausgang', 'Korrektur zu Nr.', 'Erfasst am', 'Erfasst von'];
      const lines = [head.map(csvCell).join(';')];
      db.entries.filter(e => e.booking_date >= from && e.booking_date <= to).sort((a, b) => a.lfd_nr - b.lfd_nr).forEach(e => {
        const c = e.corrects_id ? byId(e.corrects_id) : null;
        if (kind && (c ? c.category : e.category) !== kind) return;
        const a = e.amount_cents;
        lines.push([e.lfd_nr, dmy(e.booking_date), e.beleg_nr, e.category, e.text, a > 0 ? money(a) : '', a < 0 ? money(a) : '', c ? c.lfd_nr : '', e.created_at, e.created_by].map(csvCell).join(';'));
      });
      return { filename: 'kassenbuch-' + (q.month || dateStr(now())) + (kind ? '-' + kind.toLowerCase() : '') + '.csv', text: '﻿' + lines.join('\r\n') + '\r\n' };
    }

    return {
      call(action, body, method) {
        const parts = String(action).split('&'), act = parts.shift();
        const q = Object.fromEntries(parts.map(p => { const i = p.indexOf('='); return i < 0 ? [p, ''] : [p.slice(0, i), decodeURIComponent(p.slice(i + 1))]; }));
        const key = (method || (body ? 'POST' : 'GET')).toUpperCase() + ' ' + act;
        if (!H[key]) fail('Unbekannte Aktion.', 404);
        load();
        return H[key](body || {}, q);
      },
      backup, restore, exportCsv,
      raw: () => storage.getItem(KEY)
    };
  }

  const api = { createBackend, ApiError, KEY };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }

  // Im Browser: Speicher des Browsers benutzen. Ist er gesperrt, wird nie "gebucht" gemeldet.
  let storage;
  try { storage = root.localStorage; storage.getItem(KEY); } catch (e) { storage = { getItem: () => null, setItem: () => { throw new Error('gesperrt'); } }; }
  root.TallyLocal = createBackend(storage);
  // Den Browser bitten, die Daten nicht von selbst zu löschen
  try { if (root.navigator && root.navigator.storage && root.navigator.storage.persist) root.navigator.storage.persist(); } catch (e) { /* kein Problem */ }
})(typeof self !== 'undefined' ? self : this);
