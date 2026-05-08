require('dotenv').config();
const cron  = require('node-cron');
const db    = require('./db');
const msg   = require('./messages');
const dayjs = require('dayjs');

function getSend() { return require('./server').send; }

const TO = process.env.YOUR_WHATSAPP;

// 8:00 AM daily — Morning summary
cron.schedule('0 8 * * *', async () => {
  console.log('Sending morning summary...');
  try {
    const income     = db.getMonthlyIncome();
    const summary    = db.getMonthSummary();
    const categories = db.getCategoryBreakdown();
    await getSend()(TO, msg.morningMessage(summary, categories, income));
    console.log('Morning summary sent');
  } catch (err) {
    console.error('Morning summary error:', err.message);
  }
}, { timezone: 'Asia/Kolkata' });

// 9:00 PM daily — Evening check
cron.schedule('0 21 * * *', async () => {
  console.log('Sending evening check...');
  try {
    const income    = db.getMonthlyIncome();
    const summary   = db.getMonthSummary();
    const todayTxns = db.getTodayTransactions();
    await getSend()(TO, msg.eveningAlert(todayTxns, summary, income));

    if (summary.balance < income * 0.20 && summary.balance > 0) {
      const daysLeft = dayjs().daysInMonth() - dayjs().date();
      setTimeout(() => getSend()(TO, msg.lowBalanceWarning(summary.balance, daysLeft, income)), 3000);
    }
    console.log('Evening check sent');
  } catch (err) {
    console.error('Evening check error:', err.message);
  }
}, { timezone: 'Asia/Kolkata' });

// Sunday 10:00 AM — Weekly report
cron.schedule('0 10 * * 0', async () => {
  console.log('Sending weekly report...');
  try {
    const income     = db.getMonthlyIncome();
    const summary    = db.getMonthSummary();
    const categories = db.getCategoryBreakdown();
    const weekData   = db.getWeekSummary();
    await getSend()(TO, msg.weeklyReport(weekData, summary, categories, income));
    console.log('Weekly report sent');
  } catch (err) {
    console.error('Weekly report error:', err.message);
  }
}, { timezone: 'Asia/Kolkata' });

// Every 6 hours — Overspend check
cron.schedule('0 */6 * * *', async () => {
  try {
    const income     = db.getMonthlyIncome();
    const categories = db.getCategoryBreakdown();
    const LIMITS = {
      fastfood:      income * 0.03,
      food:          income * 0.12,
      shopping:      income * 0.10,
      entertainment: income * 0.05,
      subscriptions: income * 0.02,
    };
    for (const [cat, limit] of Object.entries(LIMITS)) {
      const spent = categories.find(c => c.category === cat)?.total || 0;
      if (spent > limit * 1.2) {
        await getSend()(TO, msg.overspendWarning(cat, spent, limit, income));
        await new Promise(r => setTimeout(r, 2000));
      }
    }
  } catch (err) {
    console.error('Overspend check error:', err.message);
  }
});

// 1st of month — Monthly recap
cron.schedule('0 9 1 * *', async () => {
  try {
    const income    = db.getMonthlyIncome();
    const lastMonth = dayjs().subtract(1, 'month').format('YYYY-MM');
    const summary   = db.getMonthSummary(lastMonth);
    const savingsRate = Math.round((summary.balance / income) * 100);
    const newMonth  = dayjs().format('MMMM YYYY');

    const recap = `*New Month! ${newMonth}*

Last month recap:
Income: ${new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(summary.income)}
Spent: ${new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(summary.expenses)}
Saved: ${new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(summary.balance)} (${savingsRate}%)

This month's targets (50/30/20):
Needs: ${new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(income * 0.5)} max
Wants: ${new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(income * 0.3)} max
Save: ${new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(income * 0.2)} min

Fresh start — make it count, Boss!`;

    await getSend()(TO, recap);
  } catch (err) {
    console.error('Monthly recap error:', err.message);
  }
}, { timezone: 'Asia/Kolkata' });

console.log('Scheduled messages active:');
console.log('   8:00 AM daily — Morning summary');
console.log('   9:00 PM daily — Evening check');
console.log('   Sunday 10:00 AM — Weekly report');
console.log('   Every 6 hours — Overspend check');
console.log('   1st of month — Monthly recap');
