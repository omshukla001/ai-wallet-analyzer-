// ─────────────────────────────────────────────────────────
// Category budget logic — pure, testable.
//
// A budget has a monthly_limit (₹). Given actual spend so far
// and where we are in the month, we classify status:
//
//   excellent   → spent ≤ 50% of what pace allows
//   on-track    → spent ≤ pace (spending evenly through the month)
//   warning     → spending faster than pace but < limit
//   over        → spent ≥ limit
// ─────────────────────────────────────────────────────────

export function getBudgetStatus({ limit, spent, daysElapsed, daysInMonth }) {
  if (!limit || limit <= 0) {
    return { status: 'unset', percent: 0, paceRatio: 0, projected: 0, color: '#4B5563' };
  }
  const percent = Math.round((spent / limit) * 100);
  const monthFrac = Math.max(0.0001, Math.min(1, (daysElapsed || 0) / Math.max(1, daysInMonth || 30)));
  const spendFrac = spent / limit;
  // paceRatio > 1 means we're spending faster than time allows.
  const paceRatio = spendFrac / monthFrac;
  const projected = Math.round(spent / monthFrac);

  let status;
  if (spent >= limit) status = 'over';
  else if (paceRatio >= 1.15) status = 'warning';
  else if (paceRatio <= 0.6) status = 'excellent';
  else status = 'on-track';

  const color = colorFor(status);
  return { status, percent, paceRatio: Number(paceRatio.toFixed(2)), projected, color };
}

function colorFor(status) {
  switch (status) {
    case 'over':       return '#EF4444';
    case 'warning':    return '#F59E0B';
    case 'excellent':  return '#10B981';
    case 'on-track':   return '#22d3a5';
    default:           return '#4B5563';
  }
}

// Convenience: map a list of (category, limit) + spend-by-category into rows.
// Returns array sorted by status severity (over → warning → on-track → excellent → unset).
export function buildBudgetRows({ budgets, spendByCategory, daysElapsed, daysInMonth }) {
  const spendMap = new Map();
  for (const s of spendByCategory || []) spendMap.set(s.category, s.total || 0);

  const rows = (budgets || []).map(b => {
    const spent = spendMap.get(b.category) || 0;
    const status = getBudgetStatus({
      limit: b.monthly_limit ?? b.limit,
      spent,
      daysElapsed,
      daysInMonth,
    });
    return {
      category: b.category,
      limit: b.monthly_limit ?? b.limit,
      spent,
      ...status,
    };
  });

  const order = { over: 0, warning: 1, 'on-track': 2, excellent: 3, unset: 4 };
  rows.sort((a, b) => (order[a.status] ?? 99) - (order[b.status] ?? 99));
  return rows;
}

// Summary line for a dashboard banner: "2 over, 1 warning, 4 on track"
export function summariseBudgets(rows) {
  const counts = rows.reduce((acc, r) => {
    acc[r.status] = (acc[r.status] || 0) + 1;
    return acc;
  }, {});
  const parts = [];
  if (counts.over) parts.push(`${counts.over} over budget`);
  if (counts.warning) parts.push(`${counts.warning} trending high`);
  if (counts['on-track']) parts.push(`${counts['on-track']} on track`);
  if (counts.excellent) parts.push(`${counts.excellent} healthy`);
  return parts.join(' · ');
}
