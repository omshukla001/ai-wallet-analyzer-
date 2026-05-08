require('dotenv').config();
const express = require('express');
const twilio  = require('twilio');
const db      = require('./db');
const msg     = require('./messages');
const { getWhatsAppStrategy } = require('./claude');
require('./scheduler');

const app    = express();
const client = twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN);

app.use(express.urlencoded({ extended: false }));
app.use(express.json());

async function send(to, body) {
  return client.messages.create({
    from: process.env.TWILIO_WHATSAPP_FROM,
    to,
    body,
  });
}

module.exports = { send };

app.post('/webhook', async (req, res) => {
  const incomingMsg = (req.body.Body || '').toLowerCase().trim();
  const from        = req.body.From;

  console.log(`Message from ${from}: "${incomingMsg}"`);

  try {
    const income     = db.getMonthlyIncome();
    const summary    = db.getMonthSummary();
    const categories = db.getCategoryBreakdown();
    let response     = '';

    if (['hi', 'hey', 'hello', 'start'].includes(incomingMsg)) {
      response = msg.morningMessage(summary, categories, income);
    } else if (['summary', 'status', 'stats'].includes(incomingMsg)) {
      response = msg.morningMessage(summary, categories, income);
    } else if (incomingMsg === 'today') {
      response = msg.eveningAlert(db.getTodayTransactions(), summary, income);
    } else if (incomingMsg === 'week') {
      response = msg.weeklyReport(db.getWeekSummary(), summary, categories, income);
    } else if (['month', 'monthly'].includes(incomingMsg)) {
      const topCats = categories.slice(0, 8)
        .map((c, i) => `  ${i + 1}. ${c.category}: ${new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(c.total)}`)
        .join('\n');
      response = `*${summary.month} Summary*\n\nIncome: ${new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(summary.income)}\nExpenses: ${new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(summary.expenses)}\nBalance: ${new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(summary.balance)}\n\n*All categories:*\n${topCats}`;
    } else if (['balance', 'bal'].includes(incomingMsg)) {
      response = `*Current Balance:* ${new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(summary.balance)}`;
    } else if (['left', 'remaining', 'daily'].includes(incomingMsg)) {
      const daysLeft  = require('dayjs')().daysInMonth() - require('dayjs')().date();
      const dailyLeft = daysLeft > 0 ? Math.round(summary.balance / daysLeft) : 0;
      response = `*${daysLeft} days left this month*\n\nBalance remaining: ${new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(summary.balance)}\nDaily budget: ${new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(dailyLeft)}/day`;
    } else if (['rules', 'rule', '502030', '50/30/20'].includes(incomingMsg)) {
      const needsCats  = ['rent', 'utilities', 'groceries', 'health', 'education', 'fuel', 'transport'];
      const wantsCats  = ['food', 'fastfood', 'shopping', 'entertainment', 'subscriptions', 'other'];
      const needsAmt   = categories.filter(c => needsCats.includes(c.category)).reduce((s, c) => s + c.total, 0);
      const wantsAmt   = categories.filter(c => wantsCats.includes(c.category)).reduce((s, c) => s + c.total, 0);
      response = msg.rulesSnapshot(income, summary.expenses, needsAmt, wantsAmt, summary.balance);
    } else if (['fund', 'emergency'].includes(incomingMsg)) {
      const m3 = summary.expenses * 3;
      const m6 = summary.expenses * 6;
      response = `*Emergency Fund Check*\n\nMonthly expenses: ${new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(summary.expenses)}\n\nMinimum (3 months): ${new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(m3)}\nRecommended (6 months): ${new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(m6)}`;
    } else if (['top', 'categories', 'spending'].includes(incomingMsg)) {
      const topCats = categories.slice(0, 5)
        .map((c, i) => `  ${i + 1}. ${c.category}: ${new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(c.total)}`)
        .join('\n');
      response = `*Top Spending Categories*\n\n${topCats}`;
    } else if (['analyse', 'analyze', 'ai', 'strategy'].includes(incomingMsg)) {
      await send(from, 'Analysing your finances... give me a moment, Boss.');
      try {
        const analysis = await getWhatsAppStrategy(db.getLast3Months(), income);
        response = msg.aiStrategyMessage(analysis);
      } catch (err) {
        response = `AI analysis failed: ${err.message}`;
      }
    } else if (['budget'].includes(incomingMsg)) {
      const weeklyBudget = Math.round(income / 4.33);
      const week = db.getWeekSummary();
      response = `*Budget Snapshot*\n\nMonthly income: ${new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(income)}\nWeekly budget: ${new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(weeklyBudget)}\nSpent this week: ${new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(week.expenses)}`;
    } else if (['help', '?', 'commands'].includes(incomingMsg)) {
      response = msg.helpMessage();
    } else {
      response = `I didn't understand "*${incomingMsg}*"\n\nReply *help* to see all commands.`;
    }

    await send(from, response);
  } catch (err) {
    console.error('Webhook error:', err);
    await send(from, `Error: ${err.message}`);
  }

  res.status(200).send('<Response></Response>');
});

app.get('/health', (req, res) => {
  res.json({ status: 'Paisa bot online', time: new Date().toISOString() });
});

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => {
  console.log(`Paisa WhatsApp Bot running on port ${PORT}`);
  console.log(`Webhook URL: http://localhost:${PORT}/webhook`);
  console.log(`Set this as your Twilio webhook after running ngrok`);
});
