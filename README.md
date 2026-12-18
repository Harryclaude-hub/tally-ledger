# Tally

A small cash book that runs entirely in the browser. Deposits, expenses, receipt numbers, cash counts (Kassensturz) and a to-do list for the team. Nothing leaves the device.

Entries can only be appended, never edited. A mistake is fixed with a correcting entry. The balance can never go below zero, not even for back-dated entries, and amounts are whole cents.

## Try it

Open the page. It starts with twelve invented entries so there is something to look at. Book a deposit or an expense, count the cash, export the book as CSV or download a backup under "Profil". The interface is in German.

Data stays in the browser's local storage.

## Run it locally

```
python -m http.server 8000
```

Then open http://localhost:8000/. Tests need Node 18 or newer:

```
node --test tests/
```

## What is where

| File | What |
|---|---|
| `app.js` | The interface, plain JavaScript |
| `localapi.js` | The rules: append-only book, balance never below zero, cash counts, tasks, backup and restore |
| `betrag.js` | Amount parsing ("12,50", "1.234,50", "-12.5") |
| `demo.js` | Sample entries on first open |
| `tests/` | 25 tests for the rules and the amount parser |

Built by Karam. MIT licensed.
