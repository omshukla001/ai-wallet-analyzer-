// Deprecated — kept only for back-compat with any lingering imports.
// Groq has been removed. New code should import from utils/ai.js and utils/financeCoach.js.
export { setKey as setApiKey } from './ai.js';
export { chatWithCoach as askFinanceQuestion, getInvestmentPlan as getMoneyStrategy } from './financeCoach.js';
