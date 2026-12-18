'use strict';
// Tests für das lokale Backend der Pages-Version. Laufen mit:  node --test tests/local.test.js
// Dieselben Regeln wie tests/api_test.php (Server), damit beide Versionen gleich rechnen.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createBackend, KEY } = require('../localapi.js');

function memStorage() {
  const m = new Map(); const s = { fail: false,
    getItem: k => (m.has(k) ? m.get(k) : null),
    setItem(k, v) { if (s.fail) throw new Error('voll'); m.set(k, String(v)); }, map: m };
  return s;
}
// feste Uhr: 3.11.2026, 12:00
function setup(start = '2026-11-03T12:00:00') {
  const st = memStorage(); let t = new Date(start);
  const api = createBackend(st, () => new Date(t));
  const uid = (() => { let i = 0; return () => 'a'.repeat(8) + String(++i).padStart(12, '0'); })();
  const day = back => { const d = new Date(t); d.setDate(d.getDate() - back); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const book = (f) => api.call('entry', { uuid: uid(), text: 'Test', beleg_nr: '', booking_date: day(0), ...f });
  const bal = () => api.call('entries').balance_cents;
  const err = (fn) => { try { fn(); } catch (e) { return e; } assert.fail('Fehler erwartet'); };
  return { st, api, book, bal, day, err, setTime: s => { t = new Date(s); }, uid };
}

test('Beträge: "12.50" und "12,50" sind 12,50 Euro, Tausenderpunkt wird erkannt', () => {
  const { book, bal } = setup();
  book({ amount_cents: 10000, category: 'Einlage' });
  book({ amount: '-12.50', category: 'Ausgabe' }); assert.equal(bal(), 8750);
  book({ amount: '-12,50', category: 'Ausgabe' }); assert.equal(bal(), 7500);
  book({ amount: '1.250,00', category: 'Einlage' }); assert.equal(bal(), 132500);
});

test('ungültige Beträge werden abgelehnt (400) und ändern nichts', () => {
  const { book, bal, err } = setup();
  book({ amount_cents: 1000, category: 'Einlage' });
  for (const f of [{ amount: 'abc' }, { amount_cents: 1.5 }, { amount_cents: '100' }, { amount_cents: 0 }, { amount_cents: 99999999999999 }, { amount: '' }]) {
    const e = err(() => book({ category: 'Einlage', ...f })); assert.equal(e.status, 400, JSON.stringify(f));
  }
  assert.equal(err(() => book({ amount_cents: 100, category: 'Quatsch' })).status, 400);
  assert.equal(err(() => book({ amount_cents: 100, category: 'Einlage', booking_date: '2026-11-05' })).status, 400, 'Zukunft');
  assert.equal(err(() => book({ amount_cents: 100, category: 'Einlage', booking_date: '2026-02-30' })).status, 400, 'Datum gibt es nicht');
  assert.equal(err(() => book({ amount_cents: 100, category: 'Einlage', text: '' })).status, 400, 'Text fehlt');
  assert.equal(err(() => book({ amount_cents: 100, category: 'Einlage', text: 'x'.repeat(201) })).status, 400, 'Text zu lang');
  assert.equal(err(() => book({ amount_cents: 100, category: 'Einlage', uuid: 'zu-kurz' })).status, 400);
  assert.equal(bal(), 1000);
});

test('Bestand nie unter null, genau null ist erlaubt', () => {
  const { book, bal, err } = setup();
  book({ amount_cents: 132500, category: 'Einlage' });
  const e = err(() => book({ amount_cents: -200000, category: 'Ausgabe' }));
  assert.equal(e.status, 422); assert.match(e.message, /unter null/);
  assert.equal(bal(), 132500);
  book({ amount_cents: -132500, category: 'Ausgabe' }); assert.equal(bal(), 0);
  assert.equal(err(() => book({ amount_cents: -1, category: 'Ausgabe' })).status, 422);
});

test('doppelt gesendet: nur einmal gebucht, zweite Antwort ist "duplicate"', () => {
  const { api, bal } = setup();
  const u = 'b'.repeat(8) + '0'.repeat(12);
  const a = api.call('entry', { uuid: u, amount_cents: 5000, category: 'Einlage', text: 't', booking_date: '2026-11-03' });
  const b = api.call('entry', { uuid: u, amount_cents: 5000, category: 'Einlage', text: 't', booking_date: '2026-11-03' });
  assert.equal(b.duplicate, true); assert.equal(b.id, a.id);
  assert.equal(api.call('entries').entries.length, 1); assert.equal(bal(), 5000);
});

test('Rückdatierung: Bestand darf an keinem späteren Tag unter null fallen', () => {
  const { book, bal, err, day } = setup();
  book({ amount_cents: 10000, category: 'Einlage', booking_date: day(3) });
  book({ amount_cents: -8000, category: 'Ausgabe', booking_date: day(2) });
  const e = err(() => book({ amount_cents: -5000, category: 'Ausgabe', booking_date: day(3) }));
  assert.equal(e.status, 422); assert.match(e.message, new RegExp(day(2).slice(8, 10) + '\\.' + day(2).slice(5, 7)));
  book({ amount_cents: -1500, category: 'Ausgabe', booking_date: day(3) });
  assert.equal(err(() => book({ amount_cents: -600, category: 'Ausgabe', booking_date: day(3) })).status, 422);
  assert.equal(bal(), 500);
  book({ amount_cents: -500, category: 'Ausgabe' }); assert.equal(bal(), 0);
});

test('Kassensturz: Differenz nur mit Notiz, danach keine Buchung davor', () => {
  const { api, book, err, day } = setup();
  book({ amount_cents: 10000, category: 'Einlage', booking_date: day(2) });
  assert.equal(err(() => api.call('closing', { counted: '80,00' })).status, 400, 'Differenz ohne Notiz');
  assert.equal(err(() => api.call('closing', { counted: '-5' })).status, 400, 'negativ');
  assert.equal(err(() => api.call('closing', { counted: 'abc' })).status, 400, 'kein Betrag');
  const r = api.call('closing', { counted: '100.00' }); assert.equal(r.diff_cents, 0);
  assert.equal(err(() => book({ amount_cents: 100, category: 'Einlage', booking_date: day(1) })).status, 422, 'vor dem Kassensturz');
  book({ amount_cents: 100, category: 'Einlage' }); // heute geht
  const r2 = api.call('closing', { counted: '90,00', note: 'Münzen fehlen' });
  assert.equal(r2.diff_cents, -1100); assert.equal(r2.soll_cents, 10100);
  const list = api.call('closings').closings; assert.equal(list.length, 2); assert.equal(list[0].note, 'Münzen fehlen');
  api.call('closing_comment', { closing_id: list[0].id, text: 'Gesehen' });
  assert.equal(api.call('closings').closings[0].comments[0].text, 'Gesehen');
  assert.equal(err(() => api.call('closing_comment', { closing_id: 999, text: 'x' })).status, 404);
  assert.equal(err(() => api.call('closing_comment', { closing_id: list[0].id, text: ' ' })).status, 400);
});

test('Korrektur: eigene Zeile mit Text, Kategorie Korrektur, Verweis auf Original', () => {
  const { api, book, err } = setup();
  const a = book({ amount_cents: 5000, category: 'Einlage', text: 'Start' });
  book({ amount_cents: -1000, category: 'Ausgabe', corrects_id: a.id, text: '' });
  const rows = api.call('entries').entries;
  assert.equal(rows[0].category, 'Korrektur'); assert.equal(rows[0].corrects_lfd, 1); assert.match(rows[0].text, /Korrektur zu Nr\. 1 \(Start\)/);
  assert.equal(err(() => book({ amount_cents: -1, category: 'Ausgabe', corrects_id: 999 })).status, 422);
});

test('Buchungsverlauf: Monate, laufender Bestand, Summen', () => {
  const { api, book } = setup();
  book({ amount_cents: 10000, category: 'Einlage', booking_date: '2026-10-05' });
  book({ amount_cents: -2500, category: 'Ausgabe', booking_date: '2026-10-20' });
  book({ amount_cents: 3000, category: 'Einlage', booking_date: '2026-11-01' });
  const nov = api.call('book'); assert.equal(nov.month, '2026-11'); assert.deepEqual(nov.months, ['2026-11', '2026-10']);
  assert.equal(nov.opening_cents, 7500); assert.equal(nov.closing_cents, 10500); assert.equal(nov.entries[0].balance_cents, 10500);
  const okt = api.call('book&month=2026-10'); assert.equal(okt.in_cents, 10000); assert.equal(okt.out_cents, -2500); assert.equal(okt.closing_cents, 7500);
  assert.equal(okt.entries.length, 2);
});

test('Aufgaben: anlegen, Status, Problem nur mit Notiz', () => {
  const { api, err } = setup();
  assert.equal(err(() => api.call('task', { title: ' ' })).status, 400);
  assert.equal(err(() => api.call('task', { title: 'a', due_at: 'morgen' })).status, 400);
  api.call('task', { title: 'Kasse zählen', due_at: '2026-11-03 18:00' });
  api.call('task', { title: 'Ohne Frist' });
  let t = api.call('tasks').tasks; assert.equal(t[0].title, 'Kasse zählen'); assert.equal(t[1].title, 'Ohne Frist');
  assert.equal(err(() => api.call('task_status', { id: t[0].id, status: 'problem', note: '' })).status, 400);
  assert.equal(err(() => api.call('task_status', { id: 999, status: 'erledigt' })).status, 404);
  assert.equal(err(() => api.call('task_status', { id: t[0].id, status: 'kaputt' })).status, 400);
  api.call('task_status', { id: t[0].id, status: 'erledigt', note: 'ok' });
  t = api.call('tasks').tasks; assert.equal(t[t.length - 1].title, 'Kasse zählen', 'Erledigtes steht unten'); assert.equal(t[t.length - 1].status, 'erledigt');
});

test('Name ändern wirkt nur auf neue Buchungen', () => {
  const { api, book, err } = setup();
  book({ amount_cents: 1000, category: 'Einlage' });
  assert.equal(api.call('profile', { name: '  Anna ' }).name, 'Anna');
  book({ amount_cents: 1000, category: 'Einlage' });
  const rows = api.call('entries').entries; assert.equal(rows[0].created_by, 'Anna'); assert.equal(rows[1].created_by, 'Ich');
  assert.equal(api.call('me').user.name, 'Anna');
  assert.equal(err(() => api.call('profile', { name: ' ' })).status, 400);
});

test('Speicher voll oder gesperrt: Fehler 422 und es wurde nichts gebucht', () => {
  const { st, api, book, bal, err } = setup();
  book({ amount_cents: 1000, category: 'Einlage' });
  st.fail = true;
  const e = err(() => book({ amount_cents: 500, category: 'Einlage' }));
  assert.equal(e.status, 422); assert.match(e.message, /nichts gebucht/);
  st.fail = false; assert.equal(bal(), 1000); assert.equal(api.call('entries').entries.length, 1);
  book({ amount_cents: 500, category: 'Einlage' }); assert.equal(bal(), 1500);
});

test('beschädigte Daten werden nie überschrieben', () => {
  const { st, api, err } = setup();
  st.setItem(KEY, '{kaputt');
  assert.equal(err(() => api.call('entries')).status, 500);
  assert.equal(err(() => api.call('entry', { uuid: 'c'.repeat(20), amount_cents: 100, category: 'Einlage', text: 't' })).status, 500);
  assert.equal(st.getItem(KEY), '{kaputt'); assert.equal(st.getItem(KEY + '_defekt'), '{kaputt');
});

test('zwei Tabs: jeder Aufruf liest frisch aus dem Speicher', () => {
  const st = memStorage(); const clock = () => new Date('2026-11-03T12:00:00');
  const a = createBackend(st, clock), b = createBackend(st, clock);
  a.call('entry', { uuid: 'd'.repeat(20), amount_cents: 1000, category: 'Einlage', text: 't', booking_date: '2026-11-03' });
  assert.equal(b.call('entries').balance_cents, 1000);
  b.call('entry', { uuid: 'e'.repeat(20), amount_cents: -400, category: 'Ausgabe', text: 't', booking_date: '2026-11-03' });
  assert.equal(a.call('entries').balance_cents, 600);
  const rows = a.call('entries').entries; assert.deepEqual(rows.map(r => r.lfd_nr), [2, 1]);
});

test('Sicherung: Rundlauf, Warnung nach 7 Tagen, Wiederherstellung', () => {
  const { api, book, bal, setTime } = setup();
  assert.equal(api.call('entries').local.warn, false, 'leeres Buch warnt nicht');
  book({ amount_cents: 5000, category: 'Einlage' });
  assert.equal(api.call('entries').local.warn, true, 'ohne Sicherung warnt es');
  const f = api.backup(); assert.match(f.filename, /^tally-sicherung-2026-11-03\.json$/);
  assert.equal(api.call('entries').local.warn, false);
  setTime('2026-11-11T12:00:00'); assert.equal(api.call('entries').local.warn, true, 'nach 8 Tagen wieder');
  // neuer Browser, leer, Sicherung einspielen
  const n = setup();
  const r = n.api.restore(f.text); assert.equal(r.entries, 1); assert.equal(n.bal(), 5000);
  n.book({ uuid: 'c'.repeat(20), amount_cents: 100, category: 'Einlage' }); assert.equal(n.bal(), 5100);
  // dieselbe ID wie eine eingespielte Buchung zählt als doppelt, nichts wird zweimal gebucht
  assert.equal(n.book({ uuid: 'aaaaaaaa000000000001', amount_cents: 100, category: 'Einlage' }).duplicate, true); assert.equal(n.bal(), 5100);
  const nr = n.api.call('entries').entries; assert.deepEqual(nr.map(x => x.lfd_nr), [2, 1], 'Nummern laufen weiter');
  assert.ok(n.st.getItem(KEY + '_vorher') === null || typeof n.st.getItem(KEY + '_vorher') === 'string');
  assert.equal(bal(), 5000);
});

test('Wiederherstellung prüft die Datei und ersetzt bei Fehlern nichts', () => {
  const { api, book, bal, err } = setup();
  book({ amount_cents: 5000, category: 'Einlage' });
  const good = JSON.parse(api.backup().text);
  const bad = (mut) => { const d = JSON.parse(JSON.stringify(good)); mut(d); return JSON.stringify(d); };
  const cases = {
    'kein JSON': '{x',
    'fremde Datei': JSON.stringify({ app: 'anders' }),
    'Betrag Kommazahl': bad(d => { d.entries[0].amount_cents = 1.5; }),
    'Betrag 0': bad(d => { d.entries[0].amount_cents = 0; }),
    'Datum kaputt': bad(d => { d.entries[0].booking_date = '2026-13-01'; }),
    'doppelte Nummer': bad(d => { d.entries.push({ ...d.entries[0], id: 99, uuid: 'f'.repeat(20) }); }),
    'doppelte UUID': bad(d => { d.entries.push({ ...d.entries[0], id: 99, lfd_nr: 99 }); }),
    'Bestand unter null': bad(d => { d.entries.push({ ...d.entries[0], id: 5, lfd_nr: 5, uuid: 'f'.repeat(20), amount_cents: -9000 }); }),
    'Korrektur ohne Original': bad(d => { d.entries[0].corrects_id = 77; }),
    'Liste fehlt': bad(d => { delete d.closings; }),
  };
  for (const [name, text] of Object.entries(cases)) { const e = err(() => api.restore(text)); assert.equal(e.status, 400, name); }
  assert.equal(bal(), 5000, 'nichts ersetzt');
});

test('CSV-Export: Kopfzeile, Spalten, Filter, Korrektur zählt zur Art des Originals', () => {
  const { api, book } = setup();
  const a = book({ amount_cents: 125000, category: 'Einlage', text: 'Start mit Leerzeichen', beleg_nr: 'B1' });
  const ausg = book({ amount_cents: -1250, category: 'Ausgabe', text: 'Tanken' });
  book({ amount_cents: 200, category: 'Einlage', corrects_id: ausg.id, text: 'Rückgabe' });
  const all = api.exportCsv('action=export').text.split('\r\n');
  // Anführungszeichen bei Leerzeichen, Semikolon, Tab: genau wie fputcsv in PHP (mit echtem PHP gegengeprüft)
  assert.equal(all[0].replace('﻿', ''), '"Lfd. Nr.";Datum;Beleg-Nr.;Kategorie;Text;Eingang;Ausgang;"Korrektur zu Nr.";"Erfasst am";"Erfasst von"');
  assert.ok(all[1].startsWith('1;03.11.2026;B1;Einlage;"Start mit Leerzeichen";1250,00;;;'));
  assert.ok(all[2].startsWith('2;03.11.2026;;Ausgabe;Tanken;;12,50;;'));
  assert.ok(all[3].startsWith('3;03.11.2026;;Korrektur;Rückgabe;2,00;;2;'));
  const ausgaben = api.exportCsv('action=export&kind=Ausgabe');
  assert.equal(ausgaben.text.split('\r\n').filter(Boolean).length, 3, 'Kopf + Ausgabe + Korrektur dazu');
  assert.equal(ausgaben.filename, 'kassenbuch-2026-11-03-ausgabe.csv');
  assert.equal(api.exportCsv('action=export&month=2026-11').filename, 'kassenbuch-2026-11.csv');
  assert.equal(api.exportCsv('action=export&month=2026-10').text.split('\r\n').filter(Boolean).length, 1, 'nur Kopfzeile');
  void a;
});

test('unbekannte Aktion: 404, Anmeldung gibt es lokal nicht', () => {
  const { api, err } = setup();
  assert.equal(err(() => api.call('gibtsnicht')).status, 404);
  assert.equal(err(() => api.call('login', { username: 'a', password: 'b' })).status, 404);
  assert.equal(api.call('me').user.role, null);
  assert.deepEqual(api.call('logout', {}), { ok: true });
});
