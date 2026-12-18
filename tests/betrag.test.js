'use strict';
// Läuft mit:  node --test tests/
const test = require('node:test');
const assert = require('node:assert/strict');
const B = require('../betrag.js');
const V = require('./betrag-vektoren.json');

test('parseAmount: gemeinsame Testfälle', () => {
  for (const [eingabe, soll] of V.faelle) assert.equal(B.parseAmount(eingabe), soll, `"${eingabe}"`);
});

test('Fehler 1: "12.50" ist 12,50 Euro und nicht 1.250,00 Euro', () => {
  assert.equal(B.parseAmount('12.50'), 1250);
  assert.equal(B.parseCents('12.50'), 1250);
});

test('Fehler 2: Warteschlange rechnet Cent richtig, alt (Text) und neu (Integer)', () => {
  for (const [text, soll] of V.legacy_warteschlange) assert.equal(B.entryCents({ amount: text }), soll, text);
  assert.equal(B.entryCents({ amount_cents: -1250 }), -1250);
  assert.equal(B.entryCents({ amount_cents: 0, amount: '99.00' }), 0);
  assert.equal(B.entryCents({}), 0);
  // Summe wie in viewKasse: Bestand plus wartende Buchungen
  const q = [{ amount: '12.50' }, { amount_cents: -250 }, { amount: '-1.00' }];
  assert.equal(q.reduce((a, e) => a + B.entryCents(e), 0), 900);
});

test('parseCents: Vorzeichen wird ignoriert, ungültig ergibt 0', () => {
  assert.equal(B.parseCents('-5,00'), 500);
  assert.equal(B.parseCents('abc'), 0);
  assert.equal(B.parseCents(''), 0);
  assert.equal(B.parseCents(undefined), 0);
  assert.equal(B.parseCents(null), 0);
});

test('Hin und zurück: eur() liefert Text, den parseAmount wieder genauso liest', () => {
  for (const c of [0, 1, 5, 99, 100, 1250, 99999, 100000, 123456789, 99999999999]) {
    assert.equal(B.parseAmount(B.eur(c)), c, B.eur(c));
    if (c) assert.equal(B.parseAmount(B.eur(-c).replace('− ', '-')), -c);
  }
});

test('Cent-Rechnung ohne Fließkommafehler', () => {
  // 0,29 * 100 ist in Fließkomma 28,999..., hier muss genau 29 herauskommen
  for (let c = 0; c < 10000; c++) {
    const s = (c / 100).toFixed(2);
    assert.equal(B.parseAmount(s), c, s);
  }
});

test('plain: Cent als Text für den Server, liest sich wieder gleich zurück', () => {
  assert.equal(B.plain(1250), '12.50');
  assert.equal(B.plain(-5), '-0.05');
  assert.equal(B.plain(0), '0.00');
  assert.equal(B.plain(99999999999), '999999999.99');
  for (const c of [0, 1, 29, 100, 1250, 125000, -1250, -29]) assert.equal(B.parseAmount(B.plain(c)), c);
});

test('eur und signed', () => {
  assert.equal(B.eur(0), '0,00');
  assert.equal(B.eur(125000), '1.250,00');
  assert.equal(B.eur(-5), '− 0,05');
  assert.equal(B.signed(1250), '+ 12,50');
  assert.equal(B.signed(-1250), '− 12,50');
  assert.equal(B.signed(0), '0,00');
});
