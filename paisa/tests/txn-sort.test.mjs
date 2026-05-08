// ─────────────────────────────────────────────────────────
// Transaction sort regression test
//
// Verifies the sort comparator used by getTransactions() /
// getRecentTransactions() / WebDB.getAllAsync() in db/database.js
// orders rows by (date DESC, time DESC, created_at DESC).
//
// Also double-checks by reading the raw ORDER BY strings straight
// out of db/database.js — so if anyone deletes the `time` column
// from the SQL again, this test fails loudly.
// ─────────────────────────────────────────────────────────

import { readFileSync } from 'node:fs';
import dayjs from 'dayjs';

// ── The fix: reproduce the exact comparator used inside database.js ────────
function txnSort(a, b) {
  return (
    b.date.localeCompare(a.date)
    || (b.time || '').localeCompare(a.time || '')
    || (b.created_at || '').localeCompare(a.created_at || '')
  );
}

let failures = 0;
function assert(cond, label, detail) {
  if (cond) {
    console.log(`✓ ${label}`);
  } else {
    console.log(`✗ ${label}`);
    if (detail) console.log('  ', detail);
    failures++;
  }
}

// ── Test 1: out-of-order rows get sorted newest→oldest by (date, time) ────
const rows = [
  { id: 1, note: 'A', date: '2026-04-19', time: '09:15:00', created_at: '2026-04-23T11:00:00.000Z' },
  { id: 2, note: 'B', date: '2026-04-19', time: '22:30:00', created_at: '2026-04-23T11:00:01.000Z' },
  { id: 3, note: 'C', date: '2026-04-20', time: '08:00:00', created_at: '2026-04-23T11:00:02.000Z' },
  { id: 4, note: 'D', date: '2026-04-19', time: '13:00:00', created_at: '2026-04-23T11:00:03.000Z' },
  { id: 5, note: 'E', date: '2026-04-21', time: '10:00:00', created_at: '2026-04-23T11:00:04.000Z' },
  { id: 6, note: 'F', date: '2026-04-18', time: '12:00:00', created_at: '2026-04-23T11:00:05.000Z' },
];
// Shuffle, then sort.
const shuffled = [...rows].sort(() => Math.random() - 0.5);
const sorted = [...shuffled].sort(txnSort);
const sortedNotes = sorted.map(r => r.note);
// Expected: 21 Apr, 20 Apr, 19 Apr @22:30, 19 Apr @13:00, 19 Apr @09:15, 18 Apr
assert(
  JSON.stringify(sortedNotes) === JSON.stringify(['E', 'C', 'B', 'D', 'A', 'F']),
  'multi-day sort: date DESC, time DESC',
  `got ${sortedNotes.join(',')}`,
);

// ── Test 2: same-day rows sort by time, NOT by created_at ─────────────────
// This is the critical case: if you scan an old SMS today, it keeps its
// actual time slot, not a "just-saved" position.
const sameDay = [
  { id: 10, note: 'morning', date: '2026-04-19', time: '09:00:00', created_at: '2026-04-23T10:00:00.000Z' }, // saved LAST
  { id: 11, note: 'noon',    date: '2026-04-19', time: '12:00:00', created_at: '2026-04-23T09:00:00.000Z' },
  { id: 12, note: 'evening', date: '2026-04-19', time: '20:00:00', created_at: '2026-04-23T08:00:00.000Z' }, // saved FIRST
];
const sameDaySorted = [...sameDay].sort(txnSort).map(r => r.note);
assert(
  JSON.stringify(sameDaySorted) === JSON.stringify(['evening', 'noon', 'morning']),
  'same-day rows use time, not insert order',
  `got ${sameDaySorted.join(',')}`,
);

// ── Test 3: created_at only breaks ties when both date AND time match ─────
const tied = [
  { id: 20, note: 'second', date: '2026-04-19', time: '12:00:00', created_at: '2026-04-23T11:00:02.000Z' },
  { id: 21, note: 'first',  date: '2026-04-19', time: '12:00:00', created_at: '2026-04-23T11:00:05.000Z' },
];
const tiedSorted = [...tied].sort(txnSort).map(r => r.note);
assert(
  JSON.stringify(tiedSorted) === JSON.stringify(['first', 'second']),
  'exact date+time ties break by created_at',
  `got ${tiedSorted.join(',')}`,
);

// ── Test 4: missing time on some rows doesn't crash ───────────────────────
const mixed = [
  { id: 30, note: 'has-time',  date: '2026-04-19', time: '14:00:00', created_at: '2026-04-23T11:00:00.000Z' },
  { id: 31, note: 'null-time', date: '2026-04-19', time: null,       created_at: '2026-04-23T11:00:01.000Z' },
];
const mixedSorted = [...mixed].sort(txnSort).map(r => r.note);
assert(
  JSON.stringify(mixedSorted) === JSON.stringify(['has-time', 'null-time']),
  'null time sorts last within a day',
  `got ${mixedSorted.join(',')}`,
);

// ── Test 5: "top 5 most recent" returns correct slice ─────────────────────
const top5 = [...rows].sort(txnSort).slice(0, 5).map(r => r.note);
assert(
  JSON.stringify(top5) === JSON.stringify(['E', 'C', 'B', 'D', 'A']),
  'getRecentTransactions(5) picks the right top 5',
  `got ${top5.join(',')}`,
);

// ── Test 6: transaction-list SQL in database.js keeps `time` in ORDER BY ──
// Only inspects queries that return full transaction rows (`SELECT *`
// or the dynamic `getTransactions` query); aggregate queries like
// GROUP BY category / GROUP BY date are intentionally excluded.
const dbSrc = readFileSync(new URL('../db/database.js', import.meta.url), 'utf8');
const txnListQueries = [
  // getTransactions() dynamic query
  /query \+= " ORDER BY[^"]+"/.exec(dbSrc)?.[0],
  // getRecentTransactions() native path
  /"SELECT \* FROM transactions ORDER BY[^"]+"/.exec(dbSrc)?.[0],
].filter(Boolean);

const missingTime = txnListQueries.filter(q => !/time/i.test(q));
assert(
  txnListQueries.length >= 2 && missingTime.length === 0,
  `every transaction-list ORDER BY includes time (checked ${txnListQueries.length} queries)`,
  missingTime.length ? `these are missing "time": ${missingTime.join(' | ')}` : '',
);

// ── Test 7: same check for the WhatsApp bot's today query ─────────────────
const botSrc = readFileSync(new URL('../whatsapp-bot/db.js', import.meta.url), 'utf8');
assert(
  /SELECT \* FROM transactions WHERE date = \?\s*ORDER BY[^`]*time/i.test(botSrc),
  'whatsapp-bot getTodayTransactions orders by time',
);

// ── Test 8: getTimeAgo behaviour (reproduced from app/index.jsx) ──────────
function getTimeAgo(date, time) {
  const d = dayjs(time ? `${date} ${time}` : date);
  const now = dayjs();
  const diffMin = now.diff(d, 'minute');
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHours = now.diff(d, 'hour');
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffHours < 48) return time ? `Yesterday · ${d.format('h:mm A')}` : 'Yesterday';
  return time ? `${d.format('D MMM')} · ${d.format('h:mm A')}` : d.format('D MMM');
}
const fiveMin = dayjs().subtract(5, 'minute');
const label5 = getTimeAgo(fiveMin.format('YYYY-MM-DD'), fiveMin.format('HH:mm:ss'));
assert(/^[4-6]m ago$/.test(label5), `getTimeAgo 5-min-old → "${label5}"`);

const justNow = dayjs().subtract(10, 'second');
const labelNow = getTimeAgo(justNow.format('YYYY-MM-DD'), justNow.format('HH:mm:ss'));
assert(labelNow === 'Just now', `getTimeAgo 10-sec-old → "${labelNow}"`);

// Old-dated txn at 2:30 PM should NOT show as "Just now" just because it
// was saved today — the label must reflect the txn's own date + time.
const oldTxn = getTimeAgo('2025-04-19', '14:30:00');
assert(
  !/Just now|h ago|m ago/.test(oldTxn) && /Apr.*2:30 PM/.test(oldTxn),
  `getTimeAgo old txn shows real date+time → "${oldTxn}"`,
);

// ── Test 9: auto-accept is ON by default (no confirmation for known merchants) ──
const scanSrc = readFileSync(new URL('../app/scan.jsx', import.meta.url), 'utf8');
assert(
  /useState\(autoAcceptEnabled\)|setAutoAcceptEnabled\] = useState\(true\)/i.test(scanSrc)
    || /autoAcceptEnabled, setAutoAcceptEnabled\] = useState\(true\)/.test(scanSrc),
  'autoAcceptEnabled defaults to true (known merchants save without review)',
);

// ── Test 10: only explicit '0' disables auto-accept (null/undefined → on) ──
assert(
  /paisa\.autoaccept[^}]*aa === '0'[^}]*setAutoAcceptEnabled\(false\)/s.test(scanSrc),
  'auto-accept only flips off on explicit "0" (first-time users get it on)',
);

// ── Test 11: auto-accept routes ONLY exact matches (fuzzy still goes to review) ──
assert(
  /matchedBy !== 'fuzzy'/.test(scanSrc),
  'splitByAutoAccept rejects fuzzy matches (prevents typo-similar mis-categorisation)',
);

// ── Test 12: auto-accept gate requires confidence >= 85 ──
assert(
  /AUTO_ACCEPT_MIN_CONFIDENCE\s*=\s*85/.test(scanSrc)
    && /confidence.*<\s*AUTO_ACCEPT_MIN_CONFIDENCE/.test(scanSrc),
  'auto-accept requires parser confidence >= 85',
);

// ── Test 13: scan.jsx and AutoDetectCard use receivedAt as date fallback ──
const cardSrc = readFileSync(new URL('../components/AutoDetectCard.jsx', import.meta.url), 'utf8');
const scanHasFallback = /parsed\.receivedAt \? dayjs\(parsed\.receivedAt\) : dayjs\(\)/.test(scanSrc);
const cardHasFallback = (cardSrc.match(/transaction\.receivedAt \? dayjs\(transaction\.receivedAt\) : dayjs\(\)/g) || []).length >= 2;
assert(
  scanHasFallback && cardHasFallback,
  'date falls back to SMS inbox arrival time when body has no date',
  `scan: ${scanHasFallback}, card (both paths): ${cardHasFallback}`,
);

// ── Verdict ──
console.log('');
if (failures === 0) {
  console.log('ALL TESTS PASSED ✅');
  process.exit(0);
} else {
  console.log(`${failures} TEST(S) FAILED ❌`);
  process.exit(1);
}
