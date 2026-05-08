const dayjs = require('dayjs');

function fmt(n) {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency', currency: 'INR', maximumFractionDigits: 0,
  }).format(n);
}

function pct(part, whole) {
  return whole > 0 ? Math.round((part / whole) * 100) : 0;
}

function capitalize(str) {
  return str ? str.charAt(0).toUpperCase() + str.slice(1).replace(/_/g, ' ') : str;
}

function daysLeftMessage(balance) {
  const days = dayjs().daysInMonth() - dayjs().date();
  if (balance <= 0) return 'Month is in deficit — time to cut spending.';
  return `${fmt(Math.round(balance / Math.max(1, days)))} per day for ${days} more days`;
}

function scoreEmoji(score) {
  if (score >= 80) return '\u{1F31F}';
  if (score >= 60) return '\u{1F44D}';
  if (score >= 40) return '\u26A0\uFE0F';
  return '\u{1F198}';
}

function morningMessage(summary, categories, income) {
  const daysLeft    = dayjs().daysInMonth() - dayjs().date();
  const dailyBudget = summary.balance > 0 ? Math.round(summary.balance / Math.max(1, daysLeft)) : 0;
  const savingsRate = pct(summary.balance, income);
  const topSpend = categories.slice(0, 3)
    .map(c => `  \u2022 ${capitalize(c.category)}: ${fmt(c.total)}`)
    .join('\n');
  const status = summary.expenses > income * 0.8 ? '\u{1F534} Over Budget'
    : summary.expenses > income * 0.6 ? '\u{1F7E1} On Watch' : '\u{1F7E2} On Track';

  return `\u{1F305} *Good morning, Boss!*
Here's your Paisa summary for ${dayjs().format('MMMM YYYY')}:

\u{1F4B0} *Balance:* ${fmt(summary.balance)}
\u{1F4C8} *Income:* ${fmt(summary.income)}
\u{1F4C9} *Spent:* ${fmt(summary.expenses)} (${pct(summary.expenses, income)}% of income)
\u{1F4BE} *Savings rate:* ${savingsRate}%

\u{1F3C6} *Top spending this month:*
${topSpend}

\u{1F4C5} *Days left:* ${daysLeft} days
\u{1F4B5} *Daily budget left:* ${fmt(dailyBudget)}/day

Status: ${status}

_Reply *help* to see what I can do_`;
}

function eveningAlert(todayTxns, monthSummary, income) {
  if (todayTxns.length === 0) {
    return `\u{1F319} *Evening check-in*\n\nNo transactions recorded today.\n\nMonthly balance: ${fmt(monthSummary.balance)}\n\n_Tap the Paisa app to log today's expenses_`;
  }
  const todaySpend = todayTxns.filter(t => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
  const todayIncome = todayTxns.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0);
  const txnList = todayTxns.slice(0, 5)
    .map(t => `  ${t.type === 'income' ? '\u{1F4C8}' : '\u{1F4C9}'} ${capitalize(t.category)}: ${fmt(t.amount)}${t.note ? ` (${t.note})` : ''}`)
    .join('\n');

  return `\u{1F319} *Evening Report \u2014 ${dayjs().format('D MMM')}*

Today's activity:
${txnList}

\u{1F4C9} Spent today: ${fmt(todaySpend)}
${todayIncome > 0 ? `\u{1F4C8} Earned today: ${fmt(todayIncome)}\n` : ''}
\u{1F4CA} Monthly balance: ${fmt(monthSummary.balance)}
_${daysLeftMessage(monthSummary.balance)}_`;
}

function weeklyReport(weekData, monthSummary, categories, income) {
  const weeklyBudget = Math.round(income / 4.33);
  const budgetStatus = weekData.expenses > weeklyBudget
    ? `\u{1F534} Over weekly budget by ${fmt(weekData.expenses - weeklyBudget)}`
    : `\u{1F7E2} ${fmt(weeklyBudget - weekData.expenses)} under weekly budget`;
  const topCats = categories.slice(0, 5)
    .map((c, i) => `  ${i + 1}. ${capitalize(c.category)}: ${fmt(c.total)} (${pct(c.total, monthSummary.expenses)}%)`)
    .join('\n');

  return `\u{1F4CA} *Weekly Paisa Report*
${dayjs(weekData.start).format('D MMM')} \u2013 ${dayjs(weekData.end).format('D MMM YYYY')}

*This week:*
\u{1F4C9} Spent: ${fmt(weekData.expenses)}
${weekData.income > 0 ? `\u{1F4C8} Earned: ${fmt(weekData.income)}\n` : ''}${budgetStatus}

*Month so far:*
Balance: ${fmt(monthSummary.balance)}
Savings rate: ${pct(monthSummary.balance, income)}%

*Top categories this month:*
${topCats}

_Reply *analyse* for AI money advice_`;
}

function overspendWarning(category, amount, limit, income) {
  const tips = {
    fastfood:      'Cook at home 3 days this week. Save \u20B9500\u2013800 easily.',
    food:          'Try meal prepping on Sundays. Cuts food spend by 30%.',
    shopping:      'Wait 48 hours before any purchase over \u20B9500.',
    entertainment: 'Check which OTT subscriptions you actually use this month.',
    transport:     'Try carpooling or monthly metro pass.',
  };
  const tip = tips[category] || 'Review this category and set a monthly cap.';
  return `\u26A0\uFE0F *Spending Alert, Boss!*

You've spent *${fmt(amount)}* on *${capitalize(category)}* this month.
That's *${pct(amount, income)}%* of your income on one category.

\u{1F4CC} Healthy limit: ${fmt(limit)} (${pct(limit, income)}% of income)
\u{1F4CC} You're over by: ${fmt(amount - limit)}

\u{1F4A1} *Quick fix:* ${tip}

_Reply *rules* to see your 50/30/20 breakdown_`;
}

function lowBalanceWarning(balance, daysLeft, income) {
  const dailyLeft = daysLeft > 0 ? Math.round(balance / daysLeft) : 0;
  return `\u{1F6A8} *Low Balance Warning, Boss!*

Only *${fmt(balance)}* left this month.
*${daysLeft} days* remaining \u2192 *${fmt(dailyLeft)}/day* to survive.

You've used *${pct(income - balance, income)}%* of your income.
Target: keep expenses under 80% (${fmt(income * 0.80)}).

\u{1F4A1} *Emergency mode:*
  \u2022 Pause all non-essential subscriptions
  \u2022 Cook all meals at home
  \u2022 Use public transport only
  \u2022 No shopping until next month

_Reply *strategy* for a personalised recovery plan_`;
}

function aiStrategyMessage(analysis) {
  const problems = analysis.problem_areas.slice(0, 3)
    .map(p => `  \u26A0\uFE0F *${p.category}:* ${p.issue}\n     \u{1F4A1} ${p.suggestion}`)
    .join('\n\n');
  const steps = analysis.action_plan.slice(0, 3)
    .map(s => `  ${s.step}. ${s.action}`)
    .join('\n');

  return `\u{1F916} *Paisa AI Analysis*

*Financial Health Score: ${analysis.health_score}/100* ${scoreEmoji(analysis.health_score)}

*Problem Areas:*
${problems}

*Your 3-Step Action Plan:*
${steps}

*Monthly Savings Target:*
${fmt(analysis.savings_goal.recommended_monthly)}/month
_${analysis.savings_goal.reasoning}_

_Reply *rules* to check your 50/30/20 status_`;
}

function rulesSnapshot(income, expenses, needsAmt, wantsAmt, savingsAmt) {
  const needsPct   = pct(needsAmt, income);
  const wantsPct   = pct(wantsAmt, income);
  const savingsPct = pct(savingsAmt, income);
  const daysLeft   = dayjs().daysInMonth() - dayjs().date();

  function bar(actual, target) {
    const filled = Math.min(10, Math.round((actual / target) * 10));
    return '\u2588'.repeat(filled) + '\u2591'.repeat(10 - filled);
  }

  return `\u{1F4D0} *50/30/20 Rule Check*
Income: ${fmt(income)}

*Needs (target: 50% = ${fmt(income * 0.5)})*
[${bar(needsAmt, income * 0.5)}] ${needsPct}% ${needsPct <= 50 ? '\u2705' : '\u{1F534} OVER'}
Actual: ${fmt(needsAmt)}

*Wants (target: 30% = ${fmt(income * 0.3)})*
[${bar(wantsAmt, income * 0.3)}] ${wantsPct}% ${wantsPct <= 30 ? '\u2705' : '\u{1F534} OVER'}
Actual: ${fmt(wantsAmt)}

*Savings (target: 20% = ${fmt(income * 0.2)})*
[${bar(savingsAmt, income * 0.2)}] ${savingsPct}% ${savingsPct >= 20 ? '\u2705' : '\u26A0\uFE0F LOW'}
Actual: ${fmt(Math.max(0, savingsAmt))}

*Emergency Fund needed:* ${fmt(expenses * 3)} \u2013 ${fmt(expenses * 6)}

_${daysLeft} days left this month_`;
}

function helpMessage() {
  return `\u{1F916} *Paisa Bot Commands*

*\u{1F4CA} Reports:*
  *summary* \u2014 today's balance + spending
  *today* \u2014 today's transactions
  *week* \u2014 this week's report
  *month* \u2014 full month breakdown

*\u{1F4D0} Finance Rules:*
  *rules* \u2014 50/30/20 check
  *fund* \u2014 emergency fund status
  *budget* \u2014 daily budget left

*\u{1F916} AI:*
  *analyse* / *analyze* \u2014 AI money strategy
  *strategy* \u2014 spending improvement plan

*\u26A1 Quick:*
  *balance* \u2014 just the balance number
  *left* \u2014 how much left to spend today
  *top* \u2014 top 5 spending categories

_Scheduled messages: 8am daily + 9pm evening + Sunday weekly_`;
}

module.exports = {
  morningMessage, eveningAlert, weeklyReport,
  overspendWarning, lowBalanceWarning, aiStrategyMessage,
  rulesSnapshot, helpMessage,
};
