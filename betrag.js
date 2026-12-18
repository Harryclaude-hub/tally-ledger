'use strict';
// Betragslogik ohne Browser-Abhängigkeit. Die App lädt sie vor app.js, die Tests laden sie mit require().
// Alle Beträge sind ganze Cent (Integer). Der Server liest nach denselben Regeln (lib.php, parse_cents).
(function (root) {
  // Erlaubt: 12,50 | 12.50 | 1.250,50 | 1.250 (Tausenderpunkt) | 1250 | -12,5. Alles andere ist ungültig.
  // Ein Punkt mit genau drei Ziffern danach gilt als Tausenderpunkt, mit ein oder zwei Ziffern als Dezimalpunkt.
  const RE = /^([+-]?)(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:,\d{1,2})?|\d+\.\d{1,2})$/;

  // Eingabe -> Cent mit Vorzeichen, oder null, wenn die Eingabe kein gültiger Betrag ist
  function parseAmount(v) {
    const m = RE.exec(String(v == null ? '' : v).replace(/[\s €]/g, ''));
    if (!m) return null;
    const body = m[2];
    let euro, frac = '';
    if (body.includes(',')) { [euro, frac] = body.split(','); euro = euro.replace(/\./g, ''); }
    else if (/^\d+\.\d{1,2}$/.test(body)) [euro, frac] = body.split('.');
    else euro = body.replace(/\./g, '');
    if (euro.length > 9) return null;
    const c = Number(euro) * 100 + Number(frac.padEnd(2, '0'));
    return c === 0 ? 0 : (m[1] === '-' ? -c : c);
  }
  // Eingabefeld: Betrag ohne Vorzeichen (das Vorzeichen kommt vom Knopf), 0 bei ungültiger Eingabe
  const parseCents = v => { const c = parseAmount(v); return c === null ? 0 : Math.abs(c); };
  // Betrag einer Buchung in der Warteschlange. Ältere Einträge haben noch "amount" als Text ("12.50").
  const entryCents = e => Number.isInteger(e.amount_cents) ? e.amount_cents : (parseAmount(e.amount) ?? 0);
  const eur = c => { const v = Math.abs(Math.round(c)); return (c < 0 ? '− ' : '') + String(Math.floor(v / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ',' + String(v % 100).padStart(2, '0'); };
  const signed = c => (c > 0 ? '+ ' : '') + eur(c);
  // Cent -> Text mit Dezimalpunkt für den Server ("1250" -> "12.50"), nur mit Ganzzahl-Rechnung
  const plain = c => (c < 0 ? '-' : '') + Math.floor(Math.abs(c) / 100) + '.' + String(Math.abs(c) % 100).padStart(2, '0');

  const api = { parseAmount, parseCents, entryCents, eur, signed, plain };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Betrag = api;
})(typeof self !== 'undefined' ? self : this);
