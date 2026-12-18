'use strict';
// First open: fill the cash book with invented entries so there is something to look at.
(function () {
  var KEY = 'tally_local_v1';
  var api = self.TallyLocal;
  if (!api) return;
  try { if (localStorage.getItem(KEY)) return; } catch (e) { return; }
  var n = 0;
  function id() { n += 1; return 'd3ad' + String(n).padStart(4, '0') + 'a1b2c3d4e5f6'; }
  function ago(d) { var t = new Date(); t.setDate(t.getDate() - d); return t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0'); }
  var rows = [
    [38, 'Einlage', 150000, 'Opening float', 'R-001'],
    [34, 'Ausgabe', -4290, 'Printer paper and toner', 'R-002'],
    [31, 'Ausgabe', -1850, 'Courier, signed invoices', 'R-003'],
    [27, 'Einlage', 48000, 'Customer payment, invoice 2026-101', 'R-004'],
    [24, 'Ausgabe', -12600, 'Team lunch, quarterly review', 'R-005'],
    [20, 'Ausgabe', -3300, 'Parking and travel', 'R-006'],
    [17, 'Einlage', 72000, 'Customer payment, invoice 2026-104', 'R-007'],
    [13, 'Ausgabe', -9990, 'Software subscription', 'R-008'],
    [9, 'Entnahme', -50000, 'Transfer to bank', 'R-009'],
    [6, 'Ausgabe', -2175, 'Cleaning supplies', 'R-010'],
    [3, 'Einlage', 31500, 'Customer payment, invoice 2026-112', 'R-011'],
    [1, 'Ausgabe', -1480, 'Postage', 'R-012']
  ];
  try {
    api.call('profile', { name: 'Maya' });
  } catch (e) { /* optional */ }
  rows.forEach(function (r) {
    try { api.call('entry', { uuid: id(), text: r[3], beleg_nr: r[4], booking_date: ago(r[0]), amount_cents: r[2], category: r[1] }); } catch (e) { /* skip */ }
  });
})();
