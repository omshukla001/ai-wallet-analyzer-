import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../constants/theme';
import dayjs from 'dayjs';

export default function MonthPicker({ month, onChange }) {
  const current = dayjs(month + '-01');

  const prev = () => {
    onChange(current.subtract(1, 'month').format('YYYY-MM'));
  };

  const next = () => {
    const nextMonth = current.add(1, 'month');
    if (nextMonth.isAfter(dayjs(), 'month')) return;
    onChange(nextMonth.format('YYYY-MM'));
  };

  return (
    <View style={styles.container}>
      <TouchableOpacity onPress={prev} style={styles.btn}>
        <Ionicons name="chevron-back" size={22} color={theme.colors.textPrimary} />
      </TouchableOpacity>
      <Text style={styles.label}>{current.format('MMMM YYYY')}</Text>
      <TouchableOpacity onPress={next} style={styles.btn}>
        <Ionicons name="chevron-forward" size={22} color={theme.colors.textPrimary} />
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
  },
  btn: {
    padding: 8,
  },
  label: {
    color: theme.colors.textPrimary,
    fontSize: theme.font.xl,
    fontWeight: '700',
    marginHorizontal: 16,
  },
});
