// ─────────────────────────────────────────────────────────
// Subscription detector — finds recurring charges in transaction history.
//
// Algorithm:
//   1. Take expense transactions from the last N days (default 120).
//   2. Group by "merchant key" — normalised from note / category / UPI ID.
//   3. For each group with ≥ 2 entries:
//      a. Check amount stability — all within ±10% of the median.
//      b. Check cadence — gaps between consecutive dates cluster around
//         7 (weekly), 14 (fortnightly), 30 (monthly), or 90 (quarterly) days.
//      c. If both stable → it's a subscription.
//   4. Compute next expected charge date and monthly-equivalent cost.
// ─────────────────────────────────────────────────────────

const DAY = 86_400_000;
const CADENCES = [
  { label: 'weekly',       days: 7,  tolerance: 2 },
  { label: 'fortnightly',  days: 14, tolerance: 3 },
  { label: 'monthly',      days: 30, tolerance: 6 },
  { label: 'quarterly',    days: 90, tolerance: 12 },
  { label: 'annual',       days: 365, tolerance: 30 },
];

// Extract a merchant key from a transaction. Looks at note (first part before |),
// then personName, category. Normalises case + strips common noise.
export function merchantKey(t) {
  if (!t) return '';
  const raw =
    (t.personName && String(t.personName)) ||
    (t.note && String(t.note).split('|')[0]) ||
    (t.shopName && String(t.shopName)) ||
    (t.upiId && String(t.upiId)) ||
    '';
  return normaliseMerchant(raw);
}

function normaliseMerchant(s) {
  if (!s) return '';
  return s
    .toLowerCase()
    .replace(/upi|ref|private|limited|ltd|pvt|tech(nologies)?|services?/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .slice(0, 3)
    .join(' ');
}

function median(arr) {
  const s = [...arr].sort((a, b) => a - b);
  const n = s.length;
  if (n === 0) return 0;
  return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
}

function matchCadence(gaps) {
  if (gaps.length === 0) return null;
  const m = median(gaps);
  for (const c of CADENCES) {
    if (Math.abs(m - c.days) <= c.tolerance) return c;
  }
  return null;
}

// Monthly-equivalent cost from cadence + amount.
function toMonthly(amount, cadenceDays) {
  const perDay = amount / cadenceDays;
  return Math.round(perDay * 30);
}

// Main entry. `transactions` is an array with shape
//   { type, amount, category, note, date, time, personName?, upiId? }
// `today` is optional ISO date (defaults to now).
export function detectSubscriptions(transactions, {
  windowDays = 120,
  today = null,
  minOccurrences = 2,
  amountTolerance = 0.10,
} = {}) {
  if (!Array.isArray(transactions)) return [];

  const end = today ? new Date(today).getTime() : Date.now();
  const start = end - windowDays * DAY;

  const expenses = transactions.filter(t => {
    if (t.type !== 'expense') return false;
    const ts = new Date(t.date).getTime();
    return Number.isFinite(ts) && ts >= start && ts <= end;
  });

  // Group by merchant key
  const groups = new Map();
  for (const t of expenses) {
    const key = merchantKey(t);
    if (!key || key.length < 2) continue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(t);
  }

  const subs = [];
  for (const [key, list] of groups) {
    if (list.length < minOccurrences) continue;

    // Sort by date ascending
    const sorted = [...list].sort((a, b) => new Date(a.date) - new Date(b.date));

    // Amount stability — within ±tolerance of median
    const amounts = sorted.map(x => x.amount);
    const medAmt = median(amounts);
    if (medAmt <= 0) continue;
    const allClose = amounts.every(a => Math.abs(a - medAmt) / medAmt <= amountTolerance);
    if (!allClose) continue;

    // Cadence stability from gaps
    const gaps = [];
    for (let i = 1; i < sorted.length; i++) {
      gaps.push((new Date(sorted[i].date) - new Date(sorted[i - 1].date)) / DAY);
    }
    const cadence = matchCadence(gaps);
    if (!cadence) continue;

    const last = sorted[sorted.length - 1];
    const lastDate = new Date(last.date);
    const nextDue = new Date(lastDate.getTime() + cadence.days * DAY);
    const daysUntilNext = Math.round((nextDue - end) / DAY);

    subs.push({
      key,
      displayName: titleCase(list[0].personName || list[0].note?.split('|')[0] || key),
      category: list[0].category,
      cadence: cadence.label,
      cadenceDays: cadence.days,
      amount: Math.round(medAmt),
      monthlyEquivalent: toMonthly(medAmt, cadence.days),
      occurrences: sorted.length,
      lastCharged: last.date,
      nextDue: nextDue.toISOString().slice(0, 10),
      daysUntilNext,
      samples: sorted.map(x => ({ date: x.date, amount: x.amount })),
    });
  }

  // Sort by monthly equivalent descending
  subs.sort((a, b) => b.monthlyEquivalent - a.monthlyEquivalent);
  return subs;
}

function titleCase(s) {
  return String(s || '')
    .toLowerCase()
    .split(' ')
    .filter(Boolean)
    .map(w => w[0].toUpperCase() + w.slice(1))
    .join(' ');
}

// Monthly-equivalent total across all detected subs.
export function monthlyTotal(subs) {
  return (subs || []).reduce((sum, s) => sum + (s.monthlyEquivalent || 0), 0);
}
