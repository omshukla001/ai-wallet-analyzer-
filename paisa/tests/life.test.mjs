// ─────────────────────────────────────────────────────────
// Unit tests for day-to-day life features:
//   - utils/budgets.js   (category budget status + pace)
//   - utils/subscriptions.js (recurring-charge detection)
//   - utils/exportCsv.js (CSV round-trip, escaping)
// ─────────────────────────────────────────────────────────

const { getBudgetStatus, buildBudgetRows, summariseBudgets } = await import('../utils/budgets.js');
const { detectSubscriptions, merchantKey, monthlyTotal } = await import('../utils/subscriptions.js');
const { transactionsToCSV, parseCSV } = await import('../utils/exportCsv.js');

let passed = 0, failed = 0;
const failures = [];
function check(name, cond, detail = '') {
  if (cond) passed++;
  else { failed++; failures.push(`${name}${detail ? ': ' + detail : ''}`); }
}

// ═══════════════════════════════════════════════════════════
//   1. BUDGETS
// ═══════════════════════════════════════════════════════════
console.log('── BUDGETS ──');

// Basic status transitions
check('budget-unset-no-limit', getBudgetStatus({ limit: 0, spent: 500, daysElapsed: 15, daysInMonth: 30 }).status === 'unset');
check('budget-unset-neg-limit', getBudgetStatus({ limit: -100, spent: 500, daysElapsed: 15, daysInMonth: 30 }).status === 'unset');
check('budget-excellent',   getBudgetStatus({ limit: 10000, spent: 2000, daysElapsed: 15, daysInMonth: 30 }).status === 'excellent');
check('budget-on-track',    getBudgetStatus({ limit: 10000, spent: 4500, daysElapsed: 15, daysInMonth: 30 }).status === 'on-track');
check('budget-warning',     getBudgetStatus({ limit: 10000, spent: 7000, daysElapsed: 15, daysInMonth: 30 }).status === 'warning');
check('budget-over-exact',  getBudgetStatus({ limit: 10000, spent: 10000, daysElapsed: 15, daysInMonth: 30 }).status === 'over');
check('budget-over-plus',   getBudgetStatus({ limit: 10000, spent: 15000, daysElapsed: 15, daysInMonth: 30 }).status === 'over');

// Pace: end-of-month sanity
const endStatus = getBudgetStatus({ limit: 10000, spent: 9999, daysElapsed: 30, daysInMonth: 30 });
check('budget-endmonth-just-under', endStatus.status === 'on-track' || endStatus.status === 'warning', `got ${endStatus.status}`);

// Percent + projection
const s = getBudgetStatus({ limit: 10000, spent: 3000, daysElapsed: 10, daysInMonth: 30 });
check('budget-percent-30', s.percent === 30);
check('budget-projected-9000', s.projected === 9000, `got ${s.projected}`);
check('budget-paceRatio-0.9', s.paceRatio === 0.9, `got ${s.paceRatio}`);

// Day-0 safeguards
const edge = getBudgetStatus({ limit: 1000, spent: 50, daysElapsed: 0, daysInMonth: 30 });
check('budget-day-0-safe', Number.isFinite(edge.percent) && Number.isFinite(edge.paceRatio));

// Row builder + sorting
const rows = buildBudgetRows({
  budgets: [
    { category: 'food',      monthly_limit: 5000 },
    { category: 'transport', monthly_limit: 3000 },
    { category: 'rent',      monthly_limit: 20000 },
  ],
  spendByCategory: [
    { category: 'food',      total: 5200 },  // over
    { category: 'transport', total: 500 },   // excellent
    { category: 'rent',      total: 15000 }, // on-track / warning? pace 15/20=0.75 at day 20/30=0.67 → 1.125 → on-track
  ],
  daysElapsed: 20,
  daysInMonth: 30,
});
check('rows-length-3', rows.length === 3);
check('rows-sorted-over-first', rows[0].status === 'over' && rows[0].category === 'food');
check('rows-excellent-last', rows[rows.length - 1].status === 'excellent');

// Summary line
const summary = summariseBudgets(rows);
check('summary-has-over', summary.includes('1 over budget'));
check('summary-has-healthy', summary.includes('healthy'));

// Large-scale random budget status checks (100 cases)
function rng(seed) { let s = seed | 0; return () => { s = (s * 1664525 + 1013904223) | 0; return ((s >>> 0) / 0xffffffff); }; }
const rb = rng(123);
for (let i = 0; i < 100; i++) {
  const limit = Math.round(rb() * 50000) + 100;
  const spent = Math.round(rb() * limit * 1.5);
  const daysInMonth = 30;
  const daysElapsed = Math.round(rb() * daysInMonth);
  const st = getBudgetStatus({ limit, spent, daysElapsed, daysInMonth });
  check(`budget-rand[${i}]-status-valid`,
    ['over','warning','on-track','excellent','unset'].includes(st.status));
  check(`budget-rand[${i}]-percent-nonneg`, st.percent >= 0);
  check(`budget-rand[${i}]-color-hex`, /^#[0-9A-Fa-f]{6}$/.test(st.color));
}

// ═══════════════════════════════════════════════════════════
//   2. SUBSCRIPTIONS
// ═══════════════════════════════════════════════════════════
console.log('── SUBSCRIPTIONS ──');

// Merchant key normalisation
check('mkey-basic', merchantKey({ personName: 'Netflix' }) === 'netflix');
check('mkey-from-note', merchantKey({ note: 'Swiggy Delivery | UPI: swiggy@ybl' }) === 'swiggy delivery');
check('mkey-strips-noise',
  ['netflix', 'netflix  ', 'netflix ent ', ''].some(x => merchantKey({ personName: 'NETFLIX ENTERTAINMENT SERVICES PRIVATE LIMITED' }).includes('netflix')),
  `got '${merchantKey({ personName: 'NETFLIX ENTERTAINMENT SERVICES PRIVATE LIMITED' })}'`);
check('mkey-empty-safe', merchantKey({}) === '');
check('mkey-null-safe', merchantKey(null) === '');

// Build a synthetic transaction corpus for detection tests.
function mkTxn({ date, amount, type = 'expense', personName, note, category = 'shopping' }) {
  return { date, amount, type, personName, note: note || '', category };
}

// Monthly subscription (Netflix @ ₹499, 5 months)
const netflix = [];
for (let i = 0; i < 5; i++) {
  const d = new Date(Date.UTC(2026, 0, 15));
  d.setUTCDate(d.getUTCDate() + i * 30);
  netflix.push(mkTxn({ date: d.toISOString().slice(0, 10), amount: 499, personName: 'Netflix' }));
}

// Weekly grocery subscription (Zepto @ ₹850 every 7 days, 8 occurrences)
const zepto = [];
for (let i = 0; i < 8; i++) {
  const d = new Date(Date.UTC(2026, 2, 1));
  d.setUTCDate(d.getUTCDate() + i * 7);
  zepto.push(mkTxn({ date: d.toISOString().slice(0, 10), amount: 850 + (i % 2 === 0 ? 20 : -15), personName: 'Zepto' }));
}

// Random noise: 20 one-off transactions
const noise = [];
const rng2 = rng(5);
for (let i = 0; i < 20; i++) {
  const d = new Date(Date.UTC(2026, 3, Math.floor(rng2() * 30) + 1));
  noise.push(mkTxn({
    date: d.toISOString().slice(0, 10),
    amount: Math.round(rng2() * 2000) + 50,
    personName: ['Local Shop', 'Random Merchant', 'One Off', 'Street Vendor', 'Corner Store'][Math.floor(rng2() * 5)],
  }));
}

const corpus = [...netflix, ...zepto, ...noise];
const subs = detectSubscriptions(corpus, { today: '2026-05-20', windowDays: 180 });

check('subs-finds-at-least-2', subs.length >= 2, `found ${subs.length}`);
const netflixSub = subs.find(s => s.key.includes('netflix'));
const zeptoSub = subs.find(s => s.key.includes('zepto'));

check('subs-netflix-found', !!netflixSub);
if (netflixSub) {
  check('subs-netflix-monthly', netflixSub.cadence === 'monthly');
  check('subs-netflix-amount-499', netflixSub.amount === 499);
  check('subs-netflix-monthly-eq', netflixSub.monthlyEquivalent >= 480 && netflixSub.monthlyEquivalent <= 520, `got ${netflixSub.monthlyEquivalent}`);
  check('subs-netflix-has-next-due', /^\d{4}-\d{2}-\d{2}$/.test(netflixSub.nextDue));
}

check('subs-zepto-found', !!zeptoSub);
if (zeptoSub) {
  check('subs-zepto-weekly', zeptoSub.cadence === 'weekly');
  check('subs-zepto-amount-near-850', Math.abs(zeptoSub.amount - 850) <= 25);
  // weekly: monthly equivalent should be ~ 850 * 30/7 ≈ 3643
  check('subs-zepto-monthly-eq', zeptoSub.monthlyEquivalent >= 3400 && zeptoSub.monthlyEquivalent <= 3900,
    `got ${zeptoSub.monthlyEquivalent}`);
}

// Amount instability → should NOT be detected
const unstable = [];
for (let i = 0; i < 4; i++) {
  const d = new Date(Date.UTC(2026, 0, 1));
  d.setUTCDate(d.getUTCDate() + i * 30);
  unstable.push(mkTxn({ date: d.toISOString().slice(0, 10), amount: 100 + i * 200, personName: 'RandomShop' }));
}
const uSubs = detectSubscriptions(unstable, { today: '2026-05-20' });
check('subs-unstable-rejected', uSubs.find(s => s.key.includes('randomshop')) === undefined);

// Too few occurrences (only 1) → rejected
const singleShot = [mkTxn({ date: '2026-04-01', amount: 500, personName: 'One Buy' })];
check('subs-single-occurrence-rejected', detectSubscriptions(singleShot).length === 0);

// Outside window → rejected
const ancient = [
  mkTxn({ date: '2020-01-01', amount: 499, personName: 'Old Netflix' }),
  mkTxn({ date: '2020-02-01', amount: 499, personName: 'Old Netflix' }),
];
check('subs-outside-window-rejected', detectSubscriptions(ancient, { today: '2026-05-01', windowDays: 60 }).length === 0);

// Non-expense rejected
const incomes = [];
for (let i = 0; i < 5; i++) {
  incomes.push(mkTxn({ date: `2026-0${i + 1}-01`, amount: 50000, type: 'income', personName: 'Salary' }));
}
check('subs-income-ignored', detectSubscriptions(incomes, { today: '2026-05-20' }).length === 0);

// Irregular cadence → rejected
const irregular = [
  mkTxn({ date: '2026-01-01', amount: 500, personName: 'Random' }),
  mkTxn({ date: '2026-01-05', amount: 500, personName: 'Random' }),
  mkTxn({ date: '2026-03-15', amount: 500, personName: 'Random' }),
];
check('subs-irregular-rejected', detectSubscriptions(irregular, { today: '2026-05-20' }).find(s => s.key.includes('random')) === undefined);

// monthlyTotal helper
const mt = monthlyTotal(subs);
check('subs-monthlyTotal-nonneg', mt >= 0);
check('subs-monthlyTotal-includes-parts', mt >= (netflixSub?.monthlyEquivalent || 0));

// Quarterly subscription
const quarterly = [];
for (let i = 0; i < 3; i++) {
  const d = new Date(Date.UTC(2025, 6, 1));
  d.setUTCDate(d.getUTCDate() + i * 90);
  quarterly.push(mkTxn({ date: d.toISOString().slice(0, 10), amount: 1499, personName: 'Audible Pro' }));
}
const qSubs = detectSubscriptions(quarterly, { today: '2026-05-01', windowDays: 365 });
const aud = qSubs.find(s => s.key.includes('audible'));
check('subs-quarterly-found', !!aud && aud.cadence === 'quarterly', `cadence=${aud?.cadence}`);

// Fortnightly subscription
const fortnight = [];
for (let i = 0; i < 5; i++) {
  const d = new Date(Date.UTC(2026, 2, 1));
  d.setUTCDate(d.getUTCDate() + i * 14);
  fortnight.push(mkTxn({ date: d.toISOString().slice(0, 10), amount: 250, personName: 'Laundry Pro' }));
}
const fSubs = detectSubscriptions(fortnight, { today: '2026-05-20' });
const laundry = fSubs.find(s => s.key.includes('laundry'));
check('subs-fortnightly-found', !!laundry && laundry.cadence === 'fortnightly');

// Empty + garbage inputs
check('subs-empty-array', detectSubscriptions([]).length === 0);
check('subs-null-safe', detectSubscriptions(null).length === 0);
check('subs-undefined-safe', detectSubscriptions(undefined).length === 0);

// ═══════════════════════════════════════════════════════════
//   3. CSV EXPORT
// ═══════════════════════════════════════════════════════════
console.log('── CSV EXPORT ──');

const sample = [
  { date: '2026-04-20', time: '14:30:00', type: 'expense', category: 'food',      amount: 250,    note: 'Swiggy' },
  { date: '2026-04-21', time: '09:15:00', type: 'expense', category: 'transport', amount: 120,    note: 'Uber to office' },
  { date: '2026-04-22', time: '18:00:00', type: 'income',  category: 'salary',    amount: 62000,  note: 'Acme, Inc. "April payout"' },
  { date: '2026-04-23', time: '',         type: 'expense', category: 'shopping',  amount: 1250,   note: 'Big\nBasket, 3 items' },
];

const csv = transactionsToCSV(sample);
const lines = csv.split('\r\n');
check('csv-has-header', lines[0].startsWith('Date,Time,Type'));
check('csv-row-count', lines.length === 1 + sample.length);
check('csv-quotes-escaped', csv.includes('""April payout""'));
check('csv-newline-in-note-quoted', csv.includes('"Big\nBasket, 3 items"'));
check('csv-comma-in-note-quoted', /"Acme, Inc\./.test(csv));
check('csv-plain-fields-no-quote', csv.includes('Swiggy') && !csv.includes('"Swiggy"'));
check('csv-rfc4180-line-ending', csv.includes('\r\n'));

// Round-trip
const roundtrip = parseCSV(csv);
check('csv-roundtrip-count', roundtrip.length === sample.length, `got ${roundtrip.length}`);
check('csv-roundtrip-date', roundtrip[0].date === '2026-04-20');
check('csv-roundtrip-amount-numeric', roundtrip[0].amount === 250);
check('csv-roundtrip-note-preserved', roundtrip[2].note === 'Acme, Inc. "April payout"');
check('csv-roundtrip-newline-preserved', roundtrip[3].note === 'Big\nBasket, 3 items');

// Edge cases
check('csv-empty-array', transactionsToCSV([]).startsWith('Date,Time,Type'));
check('csv-null-amount', !transactionsToCSV([{ date: '2026-01-01', amount: null, note: 'x' }]).includes('null'));
check('csv-undefined-fields', !transactionsToCSV([{ date: '2026-01-01' }]).includes('undefined'));

// Parse handles CRLF and LF
const lfOnly = 'Date,Amount\n2026-01-01,500\n2026-01-02,600';
const lfRows = parseCSV(lfOnly);
check('csv-parse-lf-only', lfRows.length === 2 && lfRows[0].amount === 500);

// Parse handles quoted field with embedded comma/newline
const tricky = 'Date,Note\r\n2026-01-01,"Hello, world"\r\n2026-01-02,"Line 1\nLine 2"';
const trickyRows = parseCSV(tricky);
check('csv-parse-quoted-comma', trickyRows[0].note === 'Hello, world');
check('csv-parse-quoted-newline', trickyRows[1].note === 'Line 1\nLine 2');

// 100 randomised round-trip tests
const rnd = rng(7);
for (let i = 0; i < 100; i++) {
  const txns = [];
  const count = Math.floor(rnd() * 10) + 1;
  for (let j = 0; j < count; j++) {
    txns.push({
      date: `2026-${String(Math.floor(rnd() * 12) + 1).padStart(2, '0')}-${String(Math.floor(rnd() * 28) + 1).padStart(2, '0')}`,
      time: `${String(Math.floor(rnd() * 24)).padStart(2, '0')}:${String(Math.floor(rnd() * 60)).padStart(2, '0')}:00`,
      type: rnd() > 0.5 ? 'expense' : 'income',
      category: ['food', 'rent', 'travel'][Math.floor(rnd() * 3)],
      amount: Math.round(rnd() * 10000),
      note: rnd() > 0.5
        ? `Note with "quotes" and, commas`
        : `Plain note ${j}`,
    });
  }
  const c = transactionsToCSV(txns);
  const back = parseCSV(c);
  check(`csv-random-roundtrip[${i}]`,
    back.length === txns.length &&
    back.every((r, k) => r.date === txns[k].date && r.amount === txns[k].amount && r.note === txns[k].note));
}

// ═══════════════════════════════════════════════════════════
//   SUMMARY
// ═══════════════════════════════════════════════════════════
console.log('\n── SUMMARY ──');
console.log(`Total: ${passed} passed, ${failed} failed`);
if (failures.length > 0) {
  console.log('\nFailures:');
  failures.slice(0, 20).forEach(f => console.log('  ✗', f));
  if (failures.length > 20) console.log(`  ... and ${failures.length - 20} more`);
}
process.exit(failed === 0 ? 0 : 1);
