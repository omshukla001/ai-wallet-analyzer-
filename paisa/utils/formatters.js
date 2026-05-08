import dayjs from 'dayjs';

export function formatINR(amount) {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatDate(dateStr) {
  const d = dayjs(dateStr);
  const today = dayjs();
  if (d.isSame(today, 'day')) return 'Today';
  if (d.isSame(today.subtract(1, 'day'), 'day')) return 'Yesterday';
  return d.format('D MMM YYYY');
}

export function formatMonth(dateStr) {
  return dayjs(dateStr).format('MMMM YYYY');
}

export function currentMonth() {
  return dayjs().format('YYYY-MM');
}
