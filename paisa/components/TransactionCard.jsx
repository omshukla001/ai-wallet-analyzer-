import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../constants/theme';
import { getCategoryById } from '../utils/categories';
import { formatINR } from '../utils/formatters';
import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';

dayjs.extend(relativeTime);

function getTimeLabel(date, time) {
  const d = dayjs(time ? `${date} ${time}` : date);
  const now = dayjs();
  const diffH = now.diff(d, 'hour');
  const clock = time ? d.format('h:mm A') : '';
  if (diffH < 1) return clock ? `Just now · ${clock}` : 'Just now';
  if (diffH < 24) return clock ? `${diffH}h ago · ${clock}` : `${diffH}h ago`;
  if (diffH < 48) return clock ? `Yesterday · ${clock}` : 'Yesterday';
  if (diffH < 168) return clock ? `${d.format('ddd')} · ${clock}` : d.format('dddd');
  return clock ? `${d.format('D MMM')} · ${clock}` : d.format('D MMM');
}

export default function TransactionCard({ transaction, onDelete }) {
  const cat = getCategoryById(transaction.category);
  const isIncome = transaction.type === 'income';
  const amountColor = isIncome ? theme.colors.income : theme.colors.expense;
  const catColor = cat?.color || '#666';

  return (
    <TouchableOpacity
      activeOpacity={0.7}
      onLongPress={() => onDelete?.(transaction)}
      style={styles.card}
    >
      {/* Category icon with colored background */}
      <View style={[styles.iconOuter, { backgroundColor: catColor + '12' }]}>
        <View style={[styles.iconInner, { backgroundColor: catColor + '20' }]}>
          <Ionicons name={cat?.icon || 'help'} size={22} color={catColor} />
        </View>
        {/* Type indicator dot */}
        <View style={[styles.typeDot, { backgroundColor: amountColor }]} />
      </View>

      {/* Info */}
      <View style={styles.info}>
        <Text style={styles.categoryName}>{cat?.label || transaction.category}</Text>
        {transaction.note ? (
          <Text style={styles.note} numberOfLines={1}>{transaction.note}</Text>
        ) : null}
        <View style={styles.metaRow}>
          <Ionicons name="time-outline" size={11} color={theme.colors.textMuted} />
          <Text style={styles.timeText}>{getTimeLabel(transaction.date, transaction.time)}</Text>
        </View>
      </View>

      {/* Amount */}
      <View style={styles.amountWrap}>
        <Text style={[styles.amount, { color: amountColor }]}>
          {isIncome ? '+' : '-'}{formatINR(transaction.amount)}
        </Text>
        <View style={[styles.typePill, { backgroundColor: amountColor + '12' }]}>
          <Ionicons
            name={isIncome ? 'arrow-up' : 'arrow-down'}
            size={10}
            color={amountColor}
          />
          <Text style={[styles.typeLabel, { color: amountColor }]}>
            {isIncome ? 'IN' : 'OUT'}
          </Text>
        </View>
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 16,
    marginHorizontal: 16,
    marginBottom: 8,
    backgroundColor: theme.colors.card,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: theme.colors.border + '30',
  },
  iconOuter: {
    width: 52,
    height: 52,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
  },
  iconInner: {
    width: 44,
    height: 44,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },
  typeDot: {
    position: 'absolute',
    top: 0,
    right: 0,
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 2,
    borderColor: theme.colors.card,
  },
  info: {
    flex: 1,
    marginLeft: 14,
  },
  categoryName: {
    color: theme.colors.textPrimary,
    fontSize: 17,
    fontWeight: '800',
  },
  note: {
    color: theme.colors.textSecond,
    fontSize: 14,
    marginTop: 2,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 4,
  },
  timeText: {
    color: theme.colors.textMuted,
    fontSize: 11,
    fontWeight: '600',
  },
  amountWrap: {
    alignItems: 'flex-end',
    marginLeft: 8,
  },
  amount: {
    fontSize: 18,
    fontWeight: '900',
    letterSpacing: -0.3,
  },
  typePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    marginTop: 4,
  },
  typeLabel: {
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
});
