import { getCategoryById } from './categories';
import { formatINR } from './formatters';

export function generateWarnings(monthSummary, monthlyIncome) {
  const warnings = [];
  const { totalIncome, totalExpenses, byCategory } = monthSummary;
  const income = monthlyIncome || totalIncome;

  // 1. Fast Food > 2000
  const fastfood = byCategory.find(c => c.category === 'fastfood');
  if (fastfood && fastfood.total > 2000) {
    const orders = Math.round(fastfood.total / 250);
    warnings.push({
      id: 'fastfood',
      type: 'warning',
      message: `You've spent ${formatINR(fastfood.total)} on Fast Food this month. That's ~${orders} orders. Try cooking at home 3x this week.`,
    });
  }

  // 2. Any category > 40% of total expenses
  byCategory.forEach(cat => {
    if (totalExpenses > 0) {
      const pct = (cat.total / totalExpenses) * 100;
      if (pct > 40) {
        const label = getCategoryById(cat.category)?.label || cat.category;
        warnings.push({
          id: `high_${cat.category}`,
          type: 'warning',
          message: `${label} is eating ${Math.round(pct)}% of your budget this month. Consider setting a limit.`,
        });
      }
    }
  });

  // 3. Total expenses > 90% of income
  if (income > 0 && totalExpenses > income * 0.9) {
    const pct = Math.round((totalExpenses / income) * 100);
    const left = income - totalExpenses;
    warnings.push({
      id: 'high_spend',
      type: 'danger',
      message: `Heads up — you've spent ${pct}% of your income this month. Only ${formatINR(Math.max(0, left))} left.`,
    });
  }

  // 4. Subscriptions > 1500
  const subs = byCategory.find(c => c.category === 'subscriptions');
  if (subs && subs.total > 1500) {
    warnings.push({
      id: 'subscriptions',
      type: 'warning',
      message: `You're spending ${formatINR(subs.total)} on subscriptions. Review which ones you actually use.`,
    });
  }

  // 5. Savings rate < 10%
  if (income > 0) {
    const savings = income - totalExpenses;
    const savingsPct = Math.round((savings / income) * 100);
    if (savingsPct < 10) {
      warnings.push({
        id: 'low_savings',
        type: 'danger',
        message: `You're only saving ${savingsPct}% of income this month. The 50/30/20 rule says save 20% (${formatINR(income * 0.2)}).`,
      });
    }
  }

  // 6. Wants > 30%
  const wantsCats = ['food', 'fastfood', 'shopping', 'entertainment', 'subscriptions', 'other'];
  const wantsTotal = byCategory
    .filter(c => wantsCats.includes(c.category))
    .reduce((sum, c) => sum + c.total, 0);
  if (income > 0 && wantsTotal > income * 0.3) {
    const wantsPct = Math.round((wantsTotal / income) * 100);
    warnings.push({
      id: 'wants_over',
      type: 'warning',
      message: `Discretionary spending hit ${wantsPct}% of income — over the 30% target by ${formatINR(wantsTotal - income * 0.3)}.`,
    });
  }

  return warnings;
}

export function generateInsights(monthSummary) {
  const insights = [];
  const { totalIncome, totalExpenses, byCategory } = monthSummary;

  if (byCategory.length > 0 && totalExpenses > 0) {
    const top = byCategory[0];
    const label = getCategoryById(top.category)?.label || top.category;
    const pct = Math.round((top.total / totalExpenses) * 100);
    insights.push(`You spent ${formatINR(top.total)} on ${label} — ${pct}% of your total expenses`);
  }

  if (totalIncome > 0) {
    const saved = totalIncome - totalExpenses;
    const pct = Math.round((saved / totalIncome) * 100);
    insights.push(`You saved ${formatINR(Math.max(0, saved))} this month (${Math.max(0, pct)}% of income)`);
  }

  return insights;
}
