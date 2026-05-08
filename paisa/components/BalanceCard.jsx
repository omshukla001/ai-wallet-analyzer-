import { View, Text, StyleSheet, Dimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../constants/theme';
import { formatINR } from '../utils/formatters';

const { width } = Dimensions.get('window');

export default function BalanceCard({ balance, income, expenses }) {
  const balanceColor = balance >= 0 ? theme.colors.income : theme.colors.expense;
  const total = income + expenses;
  const incomeRatio = total > 0 ? income / total : 0.5;
  const expenseRatio = total > 0 ? expenses / total : 0.5;

  // Health indicator
  const healthColor = balance > 0
    ? (expenses > income * 0.8 ? theme.colors.warning : theme.colors.income)
    : theme.colors.expense;

  return (
    <View style={styles.card}>
      {/* Decorative glows */}
      <View style={styles.glowTopLeft} />
      <View style={styles.glowTopRight} />
      <View style={styles.glowBottomCenter} />

      {/* Balance label with health dot */}
      <View style={styles.labelRow}>
        <Text style={styles.label}>AVAILABLE BALANCE</Text>
        <View style={[styles.healthDot, { backgroundColor: healthColor }]} />
      </View>

      {/* Main balance with glow ring effect */}
      <View style={styles.balanceWrap}>
        <View style={[styles.balanceGlowRing, { borderColor: balanceColor + '12' }]}>
          <View style={[styles.balanceGlowRingInner, { borderColor: balanceColor + '20' }]}>
            <Text style={[styles.amount, { color: balanceColor }]}>
              {formatINR(balance)}
            </Text>
          </View>
        </View>
      </View>

      {/* Circular stat indicators */}
      <View style={styles.statsRow}>
        {/* Income circle */}
        <View style={styles.statCircleWrap}>
          <View style={[styles.statCircleOuter, { borderColor: theme.colors.income + '30' }]}>
            <View style={[styles.statCircleFill, {
              borderColor: theme.colors.income,
              borderLeftColor: 'transparent',
              borderBottomColor: incomeRatio > 0.5 ? theme.colors.income : 'transparent',
              transform: [{ rotate: `${incomeRatio * 360}deg` }],
            }]} />
            <View style={styles.statCircleInner}>
              <Ionicons name="arrow-up" size={18} color={theme.colors.income} />
            </View>
          </View>
          <Text style={styles.statCircleLabel}>Income</Text>
          <Text style={[styles.statCircleAmount, { color: theme.colors.income }]}>
            {formatINR(income)}
          </Text>
        </View>

        {/* Divider with VS */}
        <View style={styles.vsDivider}>
          <View style={styles.vsLine} />
          <View style={styles.vsBadge}>
            <Text style={styles.vsText}>VS</Text>
          </View>
          <View style={styles.vsLine} />
        </View>

        {/* Expense circle */}
        <View style={styles.statCircleWrap}>
          <View style={[styles.statCircleOuter, { borderColor: theme.colors.expense + '30' }]}>
            <View style={[styles.statCircleFill, {
              borderColor: theme.colors.expense,
              borderLeftColor: 'transparent',
              borderBottomColor: expenseRatio > 0.5 ? theme.colors.expense : 'transparent',
              transform: [{ rotate: `${expenseRatio * 360}deg` }],
            }]} />
            <View style={styles.statCircleInner}>
              <Ionicons name="arrow-down" size={18} color={theme.colors.expense} />
            </View>
          </View>
          <Text style={styles.statCircleLabel}>Expenses</Text>
          <Text style={[styles.statCircleAmount, { color: theme.colors.expense }]}>
            {formatINR(expenses)}
          </Text>
        </View>
      </View>

      {/* Ratio bar */}
      <View style={styles.ratioBarWrap}>
        <View style={[styles.ratioBarIncome, { flex: incomeRatio || 0.01 }]} />
        <View style={[styles.ratioBarExpense, { flex: expenseRatio || 0.01 }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#0c1425',
    borderRadius: 28,
    padding: 28,
    marginHorizontal: 16,
    marginTop: 8,
    borderWidth: 1,
    borderColor: theme.colors.accent + '15',
    overflow: 'hidden',
  },
  glowTopLeft: {
    position: 'absolute', top: -40, left: -20,
    width: 140, height: 120, borderRadius: 70,
    backgroundColor: theme.colors.accent + '08',
  },
  glowTopRight: {
    position: 'absolute', top: -30, right: -30,
    width: 120, height: 100, borderRadius: 60,
    backgroundColor: '#3B82F608',
  },
  glowBottomCenter: {
    position: 'absolute', bottom: -50, left: '35%',
    width: 160, height: 100, borderRadius: 80,
    backgroundColor: theme.colors.accent + '06',
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  label: {
    color: theme.colors.textMuted,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 2.5,
    textAlign: 'center',
  },
  healthDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.8,
    shadowRadius: 4,
  },
  balanceWrap: {
    alignItems: 'center',
    marginVertical: 12,
  },
  balanceGlowRing: {
    borderWidth: 2,
    borderRadius: 60,
    padding: 6,
  },
  balanceGlowRingInner: {
    borderWidth: 1,
    borderRadius: 50,
    paddingHorizontal: 24,
    paddingVertical: 4,
  },
  amount: {
    fontSize: 48,
    fontWeight: '900',
    textAlign: 'center',
    letterSpacing: -1.5,
  },
  statsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 20,
    paddingHorizontal: 4,
  },
  statCircleWrap: {
    alignItems: 'center',
    flex: 1,
  },
  statCircleOuter: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 3,
    justifyContent: 'center',
    alignItems: 'center',
  },
  statCircleFill: {
    position: 'absolute',
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 3,
  },
  statCircleInner: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#1a2235',
    justifyContent: 'center',
    alignItems: 'center',
  },
  statCircleLabel: {
    color: theme.colors.textMuted,
    fontSize: 10,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginTop: 8,
  },
  statCircleAmount: {
    fontSize: 15,
    fontWeight: '900',
    marginTop: 3,
  },
  vsDivider: {
    alignItems: 'center',
    gap: 4,
    width: 40,
  },
  vsLine: {
    width: 1,
    height: 16,
    backgroundColor: theme.colors.border,
  },
  vsBadge: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: theme.colors.border + '60',
    justifyContent: 'center',
    alignItems: 'center',
  },
  vsText: {
    color: theme.colors.textMuted,
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 1,
  },
  ratioBarWrap: {
    flexDirection: 'row',
    height: 4,
    borderRadius: 2,
    overflow: 'hidden',
    marginTop: 20,
    gap: 3,
  },
  ratioBarIncome: {
    backgroundColor: theme.colors.income,
    borderRadius: 2,
    height: '100%',
  },
  ratioBarExpense: {
    backgroundColor: theme.colors.expense,
    borderRadius: 2,
    height: '100%',
  },
});
