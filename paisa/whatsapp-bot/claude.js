const Anthropic = require('@anthropic-ai/sdk');

async function getWhatsAppStrategy(last3Months, income) {
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

  const prompt = `You are a sharp personal finance advisor for someone in Bengaluru, India.

Last 3 months spending data:
${last3Months.map(m => `
${m.month}: Income ₹${m.income.toLocaleString('en-IN')}, Expenses ₹${m.expenses.toLocaleString('en-IN')}
Categories: ${m.byCategory.map(c => `${c.category} ₹${c.total.toLocaleString('en-IN')}`).join(', ')}
`).join('')}

Monthly income: ₹${income.toLocaleString('en-IN')}

Respond ONLY with JSON (no markdown):
{
  "health_score": <0-100>,
  "problem_areas": [
    { "category": "name", "issue": "specific issue with amount", "suggestion": "exact action" }
  ],
  "action_plan": [
    { "step": 1, "action": "specific action with target" }
  ],
  "savings_goal": {
    "recommended_monthly": <number>,
    "reasoning": "one sentence"
  }
}`;

  const msg = await client.messages.create({
    model: 'claude-haiku-4-5-20251001',
    max_tokens: 1000,
    messages: [{ role: 'user', content: prompt }],
  });

  return JSON.parse(msg.content[0].text.replace(/```json|```/g, '').trim());
}

module.exports = { getWhatsAppStrategy };
