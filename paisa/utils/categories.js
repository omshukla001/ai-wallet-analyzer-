export const EXPENSE_CATEGORIES = [
  { id: 'food',         label: 'Food & Dining',    icon: 'restaurant',            color: '#FF6B6B' },
  { id: 'fastfood',     label: 'Fast Food',         icon: 'fast-food',             color: '#FF8C00' },
  { id: 'groceries',    label: 'Groceries',         icon: 'cart',                  color: '#4ECDC4' },
  { id: 'transport',    label: 'Transport',         icon: 'car',                   color: '#45B7D1' },
  { id: 'fuel',         label: 'Fuel',              icon: 'flame',                 color: '#FFA07A' },
  { id: 'shopping',     label: 'Shopping',          icon: 'bag-handle',            color: '#DDA0DD' },
  { id: 'entertainment',label: 'Entertainment',     icon: 'film',                  color: '#98D8C8' },
  { id: 'health',       label: 'Health',            icon: 'medkit',                color: '#FF6EB4' },
  { id: 'education',    label: 'Education',         icon: 'school',                color: '#87CEEB' },
  { id: 'utilities',    label: 'Utilities',         icon: 'flash',                 color: '#F0E68C' },
  { id: 'rent',         label: 'Rent',              icon: 'home',                  color: '#BC8F8F' },
  { id: 'subscriptions',label: 'Subscriptions',     icon: 'repeat',                color: '#9370DB' },
  { id: 'other',        label: 'Other',             icon: 'ellipsis-horizontal',   color: '#808080' },
];

export const INCOME_CATEGORIES = [
  { id: 'salary',       label: 'Salary',            icon: 'briefcase',             color: '#22d3a5' },
  { id: 'freelance',    label: 'Freelance',         icon: 'laptop',                color: '#3B82F6' },
  { id: 'business',     label: 'Business',          icon: 'trending-up',           color: '#8B5CF6' },
  { id: 'investment',   label: 'Investments',       icon: 'stats-chart',           color: '#F59E0B' },
  { id: 'gift',         label: 'Gift',              icon: 'gift',                  color: '#EC4899' },
  { id: 'refund',       label: 'Refund',            icon: 'return-down-back',      color: '#6B7280' },
  { id: 'other_income', label: 'Other',             icon: 'add-circle',            color: '#9CA3AF' },
];

export function getCategoryById(id) {
  return [...EXPENSE_CATEGORIES, ...INCOME_CATEGORIES].find(c => c.id === id);
}
