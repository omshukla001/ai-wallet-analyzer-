export const RULES = [
  {
    id: '50_30_20',
    name: '50/30/20 Rule',
    author: 'Elizabeth Warren',
    tagline: 'The most popular budgeting rule',
    description: 'Split your take-home income into Needs (50%), Wants (30%), and Savings (20%). Simple and proven.',
    color: '#22d3a5',
  },
  {
    id: '70_20_10',
    name: '70/20/10 Rule',
    author: 'Classic personal finance',
    tagline: 'Conservative and savings-heavy',
    description: '70% for all living expenses, 20% for savings and investments, 10% for debt repayment or giving.',
    color: '#3B82F6',
  },
  {
    id: '30_rent',
    name: '30% Rent Rule',
    author: 'Standard housing guideline',
    tagline: 'Keep housing affordable',
    description: 'Your rent or housing cost should never exceed 30% of your monthly take-home income.',
    color: '#F59E0B',
  },
  {
    id: 'emergency_fund',
    name: 'Emergency Fund Rule',
    author: 'Dave Ramsey / Standard advice',
    tagline: 'Your financial safety net',
    description: 'Keep 3 to 6 months of your monthly expenses saved as an emergency fund before investing.',
    color: '#EF4444',
  },
  {
    id: 'zero_based',
    name: 'Zero-Based Budget',
    author: 'Dave Ramsey',
    tagline: 'Every rupee has a job',
    description: 'Assign every rupee of income to a category — expenses + savings must equal your total income. Nothing unaccounted for.',
    color: '#8B5CF6',
  },
  {
    id: 'pay_yourself',
    name: 'Pay Yourself First',
    author: 'George Clason',
    tagline: 'Save before you spend',
    description: 'Transfer your savings target the moment your salary arrives. Spend only what remains. Automate this.',
    color: '#EC4899',
  },
];

const NEEDS_CATEGORIES = ['rent', 'utilities', 'groceries', 'health', 'education', 'fuel', 'transport'];
const WANTS_CATEGORIES = ['food', 'fastfood', 'shopping', 'entertainment', 'subscriptions', 'other'];

function sum(arr) { return arr.reduce((a, b) => a + b, 0); }

function getCategoryTotal(byCategory, ids) {
  return sum(ids.map(id => {
    const found = byCategory.find(c => c.category === id);
    return found ? found.total : 0;
  }));
}

export function calculate_50_30_20(monthlyIncome, byCategory, totalExpenses) {
  const target = {
    needs:   monthlyIncome * 0.50,
    wants:   monthlyIncome * 0.30,
    savings: monthlyIncome * 0.20,
  };
  const actual = {
    needs:   getCategoryTotal(byCategory, NEEDS_CATEGORIES),
    wants:   getCategoryTotal(byCategory, WANTS_CATEGORIES),
    savings: monthlyIncome - totalExpenses,
  };
  const buckets = [
    {
      label: 'Needs',
      subtitle: 'Rent, groceries, transport, health',
      targetPct: 50,
      target: target.needs,
      actual: actual.needs,
      actualPct: monthlyIncome > 0 ? Math.round((actual.needs / monthlyIncome) * 100) : 0,
      color: '#22d3a5',
      status: actual.needs <= target.needs ? 'good' : 'over',
      tip: actual.needs > target.needs
        ? `You're over by ₹${Math.round(actual.needs - target.needs).toLocaleString('en-IN')}. Review rent or groceries.`
        : `On track. ₹${Math.round(target.needs - actual.needs).toLocaleString('en-IN')} headroom left.`,
    },
    {
      label: 'Wants',
      subtitle: 'Food, entertainment, shopping',
      targetPct: 30,
      target: target.wants,
      actual: actual.wants,
      actualPct: monthlyIncome > 0 ? Math.round((actual.wants / monthlyIncome) * 100) : 0,
      color: '#F59E0B',
      status: actual.wants <= target.wants ? 'good' : 'over',
      tip: actual.wants > target.wants
        ? `Over by ₹${Math.round(actual.wants - target.wants).toLocaleString('en-IN')}. Cut dining out or subscriptions.`
        : `Well within limit. ₹${Math.round(target.wants - actual.wants).toLocaleString('en-IN')} still available.`,
    },
    {
      label: 'Savings',
      subtitle: 'Investments, emergency fund, goals',
      targetPct: 20,
      target: target.savings,
      actual: Math.max(0, actual.savings),
      actualPct: monthlyIncome > 0 ? Math.max(0, Math.round((actual.savings / monthlyIncome) * 100)) : 0,
      color: '#3B82F6',
      status: actual.savings >= target.savings ? 'good' : 'under',
      tip: actual.savings < target.savings
        ? `Saving ₹${Math.round(Math.max(0, actual.savings)).toLocaleString('en-IN')} but target is ₹${Math.round(target.savings).toLocaleString('en-IN')}. Reduce wants.`
        : `Great! You're saving more than 20%.`,
    },
  ];
  const overallStatus = buckets.every(b => b.status === 'good') ? 'good'
    : buckets.filter(b => b.status !== 'good').length === 1 ? 'fair' : 'poor';
  return { buckets, target, actual, overallStatus };
}

export function calculate_70_20_10(monthlyIncome, byCategory, totalExpenses) {
  const target = {
    living:  monthlyIncome * 0.70,
    savings: monthlyIncome * 0.20,
    debt:    monthlyIncome * 0.10,
  };
  const actualLiving  = totalExpenses;
  const actualSavings = Math.max(0, monthlyIncome - totalExpenses);
  const buckets = [
    {
      label: 'Living Expenses',
      subtitle: 'Everything you spend',
      targetPct: 70,
      target: target.living,
      actual: actualLiving,
      actualPct: monthlyIncome > 0 ? Math.round((actualLiving / monthlyIncome) * 100) : 0,
      color: '#22d3a5',
      status: actualLiving <= target.living ? 'good' : 'over',
      tip: actualLiving > target.living
        ? `₹${Math.round(actualLiving - target.living).toLocaleString('en-IN')} over the 70% limit. Trim discretionary spending.`
        : `Living expenses in check.`,
    },
    {
      label: 'Savings & Investments',
      subtitle: 'SIPs, FDs, emergency fund',
      targetPct: 20,
      target: target.savings,
      actual: actualSavings,
      actualPct: monthlyIncome > 0 ? Math.round((actualSavings / monthlyIncome) * 100) : 0,
      color: '#3B82F6',
      status: actualSavings >= target.savings ? 'good' : 'under',
      tip: actualSavings < target.savings
        ? `Target savings: ₹${Math.round(target.savings).toLocaleString('en-IN')}/month. You're at ₹${Math.round(actualSavings).toLocaleString('en-IN')}.`
        : `Savings target met. Consider SIP or index fund.`,
    },
    {
      label: 'Debt / Giving',
      subtitle: 'EMIs, donations, family support',
      targetPct: 10,
      target: target.debt,
      actual: target.debt,
      actualPct: 10,
      color: '#F59E0B',
      status: 'info',
      tip: `Set aside ₹${Math.round(target.debt).toLocaleString('en-IN')}/month for EMIs, donations, or family.`,
    },
  ];
  return { buckets, target };
}

export function calculate_rent_rule(monthlyIncome, byCategory) {
  const rentSpend  = getCategoryTotal(byCategory, ['rent']);
  const rentTarget = monthlyIncome * 0.30;
  const rentPct    = monthlyIncome > 0 ? Math.round((rentSpend / monthlyIncome) * 100) : 0;
  return {
    target:    rentTarget,
    actual:    rentSpend,
    actualPct: rentPct,
    status:    rentSpend <= rentTarget ? 'good' : 'over',
    message:   rentSpend === 0
      ? 'No rent recorded. Add your rent in transactions.'
      : rentSpend > rentTarget
        ? `Rent is ${rentPct}% of income — ${rentPct - 30}% over the 30% guideline. Consider a cheaper place or housemate.`
        : `Rent is ${rentPct}% of income — within the 30% rule. Good.`,
  };
}

export function calculate_emergency_fund(monthlyExpenses) {
  const min3 = monthlyExpenses * 3;
  const min6 = monthlyExpenses * 6;
  return {
    months3: min3,
    months6: min6,
    message: `You need ₹${Math.round(min3).toLocaleString('en-IN')} to ₹${Math.round(min6).toLocaleString('en-IN')} in an emergency fund (3-6 months of expenses). Keep this in a high-yield savings account or liquid fund, not a current account.`,
  };
}

export function calculate_zero_based(monthlyIncome, totalExpenses, savings) {
  const assigned   = totalExpenses + Math.max(0, savings);
  const unassigned = monthlyIncome - assigned;
  return {
    income:     monthlyIncome,
    expenses:   totalExpenses,
    savings:    Math.max(0, savings),
    assigned,
    unassigned,
    status:     Math.abs(unassigned) < 500 ? 'good' : unassigned > 0 ? 'unassigned' : 'overspent',
    message:    Math.abs(unassigned) < 500
      ? 'Every rupee is accounted for.'
      : unassigned > 0
        ? `₹${Math.round(unassigned).toLocaleString('en-IN')} is unaccounted for — assign it to a savings goal.`
        : `You've overspent by ₹${Math.round(Math.abs(unassigned)).toLocaleString('en-IN')}.`,
  };
}

export function calculate_pay_yourself(monthlyIncome) {
  const recommended20 = monthlyIncome * 0.20;
  return {
    save20: recommended20,
    save25: monthlyIncome * 0.25,
    message: `Transfer ₹${Math.round(recommended20).toLocaleString('en-IN')} to savings the day your salary arrives. Spend only the remaining ₹${Math.round(monthlyIncome - recommended20).toLocaleString('en-IN')}.`,
    step1: `Set a standing instruction for ₹${Math.round(recommended20).toLocaleString('en-IN')} to auto-transfer to a separate savings account on salary day.`,
    step2: `Never touch that account unless it is a real emergency.`,
  };
}
