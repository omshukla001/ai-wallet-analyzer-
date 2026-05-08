import { View, Text, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../constants/theme';
import { formatINR } from '../utils/formatters';

export default function CategoryBadge({ category, amount }) {
  return (
    <View style={[styles.badge, { borderColor: category.color + '40' }]}>
      <Ionicons name={category.icon} size={16} color={category.color} />
      <Text style={styles.label} numberOfLines={1}>{category.label}</Text>
      {amount !== undefined && (
        <Text style={styles.amount}>{formatINR(amount)}</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.cardAlt,
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginRight: 8,
    borderWidth: 1,
  },
  label: {
    color: theme.colors.textPrimary,
    fontSize: theme.font.sm,
    marginLeft: 6,
    fontWeight: '500',
  },
  amount: {
    color: theme.colors.textSecond,
    fontSize: theme.font.sm,
    marginLeft: 6,
  },
});
