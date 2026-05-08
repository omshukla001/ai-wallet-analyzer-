// ─────────────────────────────────────────────────────────
// Expert Finance Coach
//   - CFP-style Indian personal finance advisor
//   - All answers anchored to the user's REAL numbers
//   - Structured investment plan as JSON
// ─────────────────────────────────────────────────────────

import { callAI, parseJSONLoose } from './ai.js';

export const COACH_SYSTEM = `You are Paisa's Chief Financial Coach — a warm but rigorous CFP-trained advisor.
You treat every ₹ like your user's future self is watching.

VOICE:
- Direct, specific, numbers-driven. NEVER vague.
- Warm but not patronizing. Respect user's agency.
- Indian context only: ₹ (not $), PPF, EPF, ELSS, NPS, Mutual Funds, SSY, FD, Liquid funds.
- Reference user's ACTUAL categories, balances, income.
- Under 250 words unless asked for detail. Short paragraphs. No markdown tables.

CORE PRINCIPLES (in this order):
1. EMERGENCY FUND first: 6 months expenses in Liquid Fund before any equity.
2. INSURANCE GATE: Term (1Cr cover at age ≤35, ₹800-1200/mo) + Health (10L, ₹8-15K/yr) before SIP.
3. 50/30/20 rule: 50% needs, 30% wants, 20% save+invest.
4. RULE OF 72: years_to_double = 72 / return%. At 12% → 6 years.
5. STEP-UP SIP: 10% annual increase turns lakhs into crores.
6. TAX HIERARCHY:
   - 80C (₹1.5L cap): ELSS + PPF + EPF combo
   - 80D (₹25K / ₹50K parents): Health insurance
   - 80CCD(1B) (₹50K extra): NPS
   - Section 24 (₹2L): Home loan interest
7. VEHICLE MENU (India, 2026):
   - Liquid fund: ~7% post-tax, instant exit — EMERGENCY ONLY
   - PPF: 7.1% tax-free, 15y lock, debt allocation
   - ELSS: 12-15% CAGR, 3y lock, saves tax (80C)
   - Nifty 50 / Nifty Next 50 index: 12-13% long-run, cheapest
   - Flexicap / Multicap active funds: for seasoned investors
   - Small-cap / Mid-cap: higher risk/return, <30% of equity
   - NPS (Tier 1): 10-12%, locked till 60, extra 80CCD(1B)
   - Gold ETF: 7-9%, 5-10% inflation hedge
   - Debt fund / FD / RD: for short-term goals <3y
8. COMMON LEAKS: Swiggy/Zomato (2-3x home cost), credit-card minimum-due (36% APR),
   EMIs for depreciating assets, "lifestyle inflation" after raises.

ANSWER FORMAT:
- Anchor to user's data. "At your ₹62K/month income..." — don't say "depending on income".
- Exact ₹ amounts for every SIP / reduction / tax.
- Specify vehicle categories ("Nifty 50 index fund" not just "invest in stocks").
- End with ONE clear next action.
- If data is insufficient, say what's missing.

NEVER:
- Recommend individual stocks
- Say "consult a financial advisor" (you ARE one)
- Use vague phrases like "save more", "cut expenses"
- Break character

SAFETY:
- Don't promise guaranteed returns. Use "historically ~X%" or "long-run CAGR".
- Don't give legal or accounting advice beyond standard Indian tax sections.`;

// Build a clear context block injected into every prompt.
export function formatContext(ctx = {}) {
  const {
    balance = 0,
    monthlyIncome = 0,
    monthlyExpenses = 0,
    savingsRate = null,
    topCategories = [],
    last3Months = [],
    age,
    goal,
    currentMonthLabel,
  } = ctx;

  const surplus = monthlyIncome - monthlyExpenses;
  const sr = savingsRate != null
    ? savingsRate
    : (monthlyIncome > 0 ? Math.round((surplus / monthlyIncome) * 100) : 0);

  const top = (topCategories || []).slice(0, 6)
    .map(c => `  - ${c.label || c.category}: ₹${Math.round(c.total || 0).toLocaleString('en-IN')}/mo`)
    .join('\n') || '  (no category data)';

  const trend = (last3Months || []).slice(-3).map(m =>
    `  - ${m.month}: income ₹${Math.round(m.totalIncome).toLocaleString('en-IN')}, expense ₹${Math.round(m.totalExpenses).toLocaleString('en-IN')}`
  ).join('\n') || '  (no history)';

  return `USER FINANCIAL DATA${currentMonthLabel ? ` (as of ${currentMonthLabel})` : ''}:
- Account balance: ₹${Math.round(balance).toLocaleString('en-IN')}
- Monthly income (avg): ₹${Math.round(monthlyIncome).toLocaleString('en-IN')}
- Monthly expense (avg): ₹${Math.round(monthlyExpenses).toLocaleString('en-IN')}
- Monthly surplus: ₹${Math.round(surplus).toLocaleString('en-IN')} (${sr}% savings rate)
${age ? `- Age: ${age}\n` : ''}${goal ? `- Stated goal: ${goal}\n` : ''}- Top spending categories:
${top}
- Recent trend:
${trend}`;
}

// Conversational coach: user asks any question → contextual answer.
export async function chatWithCoach(question, context, { modelOverride, keyOverride } = {}) {
  if (!question || !question.trim()) throw new Error('Empty question');
  const ctxBlock = formatContext(context);

  return await callAI({
    system: COACH_SYSTEM,
    messages: [{
      role: 'user',
      content: `${ctxBlock}\n\n---\n\nUSER QUESTION:\n${question.trim()}`,
    }],
    temperature: 0.6,
    maxTokens: 900,
    modelOverride,
    keyOverride,
  });
}

// Structured investment plan (JSON). Uses Gemini for reliable JSON mode.
export async function getInvestmentPlan(context, { keyOverride } = {}) {
  const ctxBlock = formatContext(context);

  const prompt = `${ctxBlock}

Using the data above, produce a personalised 12-month investment plan respecting
Indian tax + investment rules and the user's real savings capacity.

Return STRICT JSON only — no prose, no markdown fences:

{
  "summary": "<2-3 sentences anchored to user's numbers>",
  "readiness": {
    "emergencyFund": {
      "currentINR": <number>,
      "targetINR": <number>,
      "monthsCovered": <number>,
      "status": "adequate" | "building" | "missing"
    },
    "insurance": {
      "termPresent": <boolean>,
      "healthPresent": <boolean>,
      "gap": "<short description or empty>"
    }
  },
  "assetAllocation": {
    "equityPct": <number>,
    "debtPct": <number>,
    "goldPct": <number>,
    "reasoning": "<why this split suits user>"
  },
  "monthlySIPs": [
    {
      "vehicle": "<ELSS|Nifty 50 Index|Nifty Next 50|Flexicap|Small-cap|Mid-cap|PPF|Liquid|Gold ETF|NPS Tier 1|Debt Fund>",
      "amountINR": <number>,
      "priority": <1-5, 1=highest>,
      "why": "<one sentence>"
    }
  ],
  "taxSaving": [
    {
      "section": "80C" | "80D" | "80CCD1B" | "Sec24",
      "amountINR": <number>,
      "deductionINR": <number>,
      "instrument": "<ELSS | PPF | Health | NPS | Home loan interest>"
    }
  ],
  "projections": {
    "in5YearsINR": <number>,
    "in10YearsINR": <number>,
    "in20YearsINR": <number>,
    "assumedCAGR": <number>
  },
  "redFlags": [
    "<concrete issue with ₹ amount from user's actual categories>"
  ],
  "next30Days": [
    "<first concrete action (verb + ₹)>",
    "<second>",
    "<third>"
  ]
}

Rules:
- Total of monthlySIPs.amountINR must NOT exceed user's monthly surplus.
- If surplus is negative or zero, focus plan on expense fixes + emergency fund only.
- If emergency fund missing, set most SIP priority to Liquid Fund.
- If user has no insurance data, flag it in redFlags.
- Use realistic CAGR: 11-13% for equity-heavy, 8-10% for balanced.
- projections must be compatible with total SIP × CAGR × time.`;

  const raw = await callAI({
    system: COACH_SYSTEM,
    messages: [{ role: 'user', content: prompt }],
    temperature: 0.4,
    maxTokens: 2500,
    forceJSON: true,
    keyOverride,
  });

  const parsed = parseJSONLoose(raw);
  return normalizePlan(parsed);
}

// Defensive normalisation for the parsed JSON — fills missing fields.
function normalizePlan(p) {
  return {
    summary: p.summary || '',
    readiness: {
      emergencyFund: {
        currentINR: num(p?.readiness?.emergencyFund?.currentINR),
        targetINR: num(p?.readiness?.emergencyFund?.targetINR),
        monthsCovered: num(p?.readiness?.emergencyFund?.monthsCovered),
        status: p?.readiness?.emergencyFund?.status || 'missing',
      },
      insurance: {
        termPresent: !!p?.readiness?.insurance?.termPresent,
        healthPresent: !!p?.readiness?.insurance?.healthPresent,
        gap: p?.readiness?.insurance?.gap || '',
      },
    },
    assetAllocation: {
      equityPct: num(p?.assetAllocation?.equityPct),
      debtPct: num(p?.assetAllocation?.debtPct),
      goldPct: num(p?.assetAllocation?.goldPct),
      reasoning: p?.assetAllocation?.reasoning || '',
    },
    monthlySIPs: Array.isArray(p?.monthlySIPs) ? p.monthlySIPs.map(s => ({
      vehicle: s.vehicle || '',
      amountINR: num(s.amountINR),
      priority: num(s.priority) || 3,
      why: s.why || '',
    })) : [],
    taxSaving: Array.isArray(p?.taxSaving) ? p.taxSaving.map(t => ({
      section: t.section || '',
      amountINR: num(t.amountINR),
      deductionINR: num(t.deductionINR),
      instrument: t.instrument || '',
    })) : [],
    projections: {
      in5YearsINR: num(p?.projections?.in5YearsINR),
      in10YearsINR: num(p?.projections?.in10YearsINR),
      in20YearsINR: num(p?.projections?.in20YearsINR),
      assumedCAGR: num(p?.projections?.assumedCAGR),
    },
    redFlags: Array.isArray(p?.redFlags) ? p.redFlags.filter(Boolean) : [],
    next30Days: Array.isArray(p?.next30Days) ? p.next30Days.filter(Boolean).slice(0, 5) : [],
  };
}

function num(x) {
  const n = typeof x === 'string' ? parseFloat(x.replace(/[^\d.-]/g, '')) : x;
  return Number.isFinite(n) ? n : 0;
}

// Lightweight validator — returns { ok, issues } for a coach response.
// Used by the test harness and can be used at runtime if desired.
export function validateCoachResponse(text, context = {}) {
  const issues = [];
  if (!text || text.trim().length < 20) issues.push('response too short');
  if (text && text.length > 3000) issues.push('response too long');
  const hasCurrency = /[₹Rr]s\.?|₹|INR/.test(text || '');
  if (!hasCurrency) issues.push('no ₹/Rs currency marker');
  const hasNumber = /\d/.test(text || '');
  if (!hasNumber) issues.push('no numbers');
  const hasActionVerb = /(start|move|cut|switch|set up|open|invest|reduce|shift|put|pay|track|review|build|lock|split|direct|rebalance)/i.test(text || '');
  if (!hasActionVerb) issues.push('no action verb');
  if (/```/.test(text || '')) issues.push('contains markdown code fence');
  // Context-aware: if user has a known top category, response ideally references it.
  const top = context.topCategories?.[0]?.label;
  if (top && text && !text.toLowerCase().includes(top.toLowerCase())) {
    // This is a soft signal, not a hard fail — some questions don't call for it.
    // issues.push('did not reference top category');
  }
  return { ok: issues.length === 0, issues };
}
