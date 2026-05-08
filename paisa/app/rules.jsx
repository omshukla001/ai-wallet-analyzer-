import { useState, useCallback } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity, TextInput, StyleSheet,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../constants/theme';
import { getMonthSummary, getSetting, setSetting } from '../db/database';
import { currentMonth, formatINR } from '../utils/formatters';
import {
  RULES, calculate_50_30_20, calculate_70_20_10, calculate_rent_rule,
  calculate_emergency_fund, calculate_zero_based, calculate_pay_yourself,
} from '../utils/financeRules';

export default function Rules() {
  const [income, setIncome] = useState('0');
  const [summary, setSummary] = useState(null);
  const [expanded, setExpanded] = useState({});

  const loadData = useCallback(async () => {
    const s = await getMonthSummary(currentMonth());
    setSummary(s);
    const savedIncome = await getSetting('monthly_budget');
    if (savedIncome) setIncome(savedIncome);
    else if (s.totalIncome > 0) setIncome(String(s.totalIncome));
  }, []);

  useFocusEffect(useCallback(() => { loadData(); }, [loadData]));

  const monthlyIncome = parseFloat(income.replace(/,/g, '')) || 0;
  const totalExpenses = summary?.totalExpenses || 0;
  const byCategory = summary?.byCategory || [];
  const savings = monthlyIncome - totalExpenses;

  const toggle = (id) => setExpanded(e => ({ ...e, [id]: !e[id] }));

  const updateIncome = async () => {
    const val = income.replace(/,/g, '');
    await setSetting('monthly_budget', val);
  };

  const r503020   = calculate_50_30_20(monthlyIncome, byCategory, totalExpenses);
  const r702010   = calculate_70_20_10(monthlyIncome, byCategory, totalExpenses);
  const rRent     = calculate_rent_rule(monthlyIncome, byCategory);
  const rEmergency = calculate_emergency_fund(totalExpenses);
  const rZero     = calculate_zero_based(monthlyIncome, totalExpenses, savings);
  const rPay      = calculate_pay_yourself(monthlyIncome);

  function statusBadge(status) {
    if (status === 'good') return { text: 'ON TRACK', color: theme.ruleStatus.good, icon: 'checkmark-circle' };
    if (status === 'over') return { text: 'OVER BUDGET', color: theme.ruleStatus.over, icon: 'close-circle' };
    if (status === 'under' || status === 'unassigned') return { text: 'REVIEW', color: theme.ruleStatus.warn, icon: 'alert-circle' };
    return { text: 'INFO', color: theme.ruleStatus.info, icon: 'information-circle' };
  }

  function getOverallStatus(ruleId) {
    if (ruleId === '50_30_20') return r503020.overallStatus;
    if (ruleId === '70_20_10') {
      return r702010.buckets[0].status === 'good' && r702010.buckets[1].status === 'good' ? 'good' : 'over';
    }
    if (ruleId === '30_rent') return rRent.status;
    if (ruleId === 'zero_based') return rZero.status;
    if (ruleId === 'emergency_fund') return 'info';
    if (ruleId === 'pay_yourself') return 'info';
    return 'info';
  }

  function ProgressBar({ actual, target, color }) {
    const pct = target > 0 ? Math.min(100, (actual / target) * 100) : 0;
    return (
      <View style={styles.progressBg}>
        <View style={[styles.progressFill, { width: `${pct}%`, backgroundColor: color }]} />
      </View>
    );
  }

  function BucketRow({ bucket }) {
    const badge = statusBadge(bucket.status);
    return (
      <View style={styles.bucketRow}>
        <View style={styles.bucketHeader}>
          <Text style={styles.bucketLabel}>{bucket.label} ({bucket.targetPct}%)</Text>
          <Text style={{ color: badge.color, fontSize: 12, fontWeight: '700' }}>{badge.text}</Text>
        </View>
        <Text style={styles.bucketSub}>{bucket.subtitle}</Text>
        <ProgressBar actual={bucket.actual} target={bucket.target} color={badge.color} />
        <View style={styles.bucketNums}>
          <Text style={styles.bucketActual}>Actual: {formatINR(bucket.actual)} ({bucket.actualPct}%)</Text>
          <Text style={styles.bucketTarget}>Target: {formatINR(bucket.target)}</Text>
        </View>
        <Text style={styles.bucketTip}>{bucket.tip}</Text>
      </View>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 100 }}>
      <View style={styles.header}>
        <Text style={styles.title}>Finance Rules</Text>
        <Text style={styles.subtitle}>Based on your income</Text>
      </View>

      {/* Income Input */}
      <View style={styles.incomeCard}>
        <Text style={styles.incomeLabel}>Monthly Take-Home Income</Text>
        <View style={styles.incomeRow}>
          <Text style={styles.rupee}>₹</Text>
          <TextInput
            style={styles.incomeInput}
            value={income}
            onChangeText={setIncome}
            keyboardType="number-pad"
          />
          <TouchableOpacity style={styles.updateBtn} onPress={updateIncome}>
            <Text style={styles.updateText}>Update</Text>
          </TouchableOpacity>
        </View>
        <Text style={styles.incomeHint}>This is your salary after tax</Text>
      </View>

      {/* Rule Cards */}
      {RULES.map(rule => {
        const isExpanded = expanded[rule.id];
        const overall = getOverallStatus(rule.id);
        const badge = statusBadge(overall);

        return (
          <TouchableOpacity
            key={rule.id}
            style={[styles.ruleCard, { borderLeftColor: rule.color }]}
            onPress={() => toggle(rule.id)}
            activeOpacity={0.8}
          >
            <View style={styles.ruleHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.ruleName}>{rule.name}</Text>
                <Text style={styles.ruleAuthor}>{rule.author}</Text>
                <Text style={styles.ruleTagline}>{rule.tagline}</Text>
              </View>
              <View style={[styles.statusBadge, { backgroundColor: badge.color + '20' }]}>
                <Ionicons name={badge.icon} size={14} color={badge.color} />
                <Text style={[styles.statusText, { color: badge.color }]}>{badge.text}</Text>
              </View>
            </View>

            {isExpanded && (
              <View style={styles.ruleBody}>
                <Text style={styles.ruleDesc}>{rule.description}</Text>

                {rule.id === '50_30_20' && r503020.buckets.map(b => (
                  <BucketRow key={b.label} bucket={b} />
                ))}

                {rule.id === '70_20_10' && r702010.buckets.map(b => (
                  <BucketRow key={b.label} bucket={b} />
                ))}

                {rule.id === '30_rent' && (
                  <View style={styles.ruleInfo}>
                    <Text style={styles.ruleInfoText}>{rRent.message}</Text>
                    {rRent.actual > 0 && (
                      <>
                        <ProgressBar actual={rRent.actual} target={rRent.target} color={rRent.status === 'good' ? theme.ruleStatus.good : theme.ruleStatus.over} />
                        <Text style={styles.bucketActual}>
                          Rent: {formatINR(rRent.actual)} ({rRent.actualPct}%) / Target: {formatINR(rRent.target)} (30%)
                        </Text>
                      </>
                    )}
                  </View>
                )}

                {rule.id === 'emergency_fund' && (
                  <View style={styles.ruleInfo}>
                    <Text style={styles.ruleInfoText}>Your monthly expenses: {formatINR(totalExpenses)}</Text>
                    <Text style={styles.ruleInfoText}>Minimum fund needed: {formatINR(rEmergency.months3)} (3 months)</Text>
                    <Text style={styles.ruleInfoText}>Recommended fund: {formatINR(rEmergency.months6)} (6 months)</Text>
                    <Text style={[styles.ruleInfoText, { marginTop: 8 }]}>Where to keep it:</Text>
                    <Text style={styles.ruleInfoText}>  - Liquid mutual fund (best returns, instant withdrawal)</Text>
                    <Text style={styles.ruleInfoText}>  - High-yield savings account</Text>
                    <Text style={styles.ruleInfoText}>  - NOT a current account (0% interest)</Text>
                  </View>
                )}

                {rule.id === 'zero_based' && (
                  <View style={styles.ruleInfo}>
                    <Text style={styles.ruleInfoText}>Income: {formatINR(rZero.income)}</Text>
                    <Text style={styles.ruleInfoText}>Expenses: {formatINR(rZero.expenses)}</Text>
                    <Text style={styles.ruleInfoText}>Savings: {formatINR(rZero.savings)}</Text>
                    <Text style={styles.ruleInfoText}>Assigned: {formatINR(rZero.assigned)}</Text>
                    <Text style={[styles.ruleInfoText, { fontWeight: '700', color: rZero.status === 'good' ? theme.ruleStatus.good : theme.ruleStatus.warn }]}>
                      Unassigned: {formatINR(rZero.unassigned)}
                    </Text>
                    <Text style={styles.bucketTip}>{rZero.message}</Text>
                  </View>
                )}

                {rule.id === 'pay_yourself' && (
                  <View style={styles.ruleInfo}>
                    <Text style={styles.ruleInfoText}>Your salary: {formatINR(monthlyIncome)}</Text>
                    <Text style={styles.ruleInfoText}>Transfer on Day 1: {formatINR(rPay.save20)} (20%)</Text>
                    <Text style={styles.ruleInfoText}>Spendable budget: {formatINR(monthlyIncome - rPay.save20)}</Text>
                    <Text style={[styles.ruleInfoText, { marginTop: 8 }]}>How to automate:</Text>
                    <Text style={styles.ruleInfoText}>  - {rPay.step1}</Text>
                    <Text style={styles.ruleInfoText}>  - {rPay.step2}</Text>
                  </View>
                )}
              </View>
            )}

            <View style={{ alignItems: 'center', paddingTop: 4 }}>
              <Ionicons
                name={isExpanded ? 'chevron-up' : 'chevron-down'}
                size={18}
                color={theme.colors.textMuted}
              />
            </View>
          </TouchableOpacity>
        );
      })}

      {/* Comparison Table */}
      <View style={styles.tableCard}>
        <Text style={styles.chartTitle}>Quick Comparison</Text>
        <View style={styles.tableHeader}>
          <Text style={[styles.tableCell, styles.tableCellHeader, { flex: 2 }]}>Rule</Text>
          <Text style={[styles.tableCell, styles.tableCellHeader]}>Save</Text>
          <Text style={[styles.tableCell, styles.tableCellHeader]}>Spend</Text>
          <Text style={[styles.tableCell, styles.tableCellHeader, { flex: 2 }]}>Best For</Text>
        </View>
        {[
          { rule: '50/30/20', save: '20%', spend: '80%', best: 'Beginners, stable salary' },
          { rule: '70/20/10', save: '20%', spend: '70%', best: 'Conservative, debt-heavy' },
          { rule: 'Pay First', save: '20%+', spend: 'Rest', best: 'High earners, disciplined' },
          { rule: 'Zero-Based', save: 'Custom', spend: 'Custom', best: 'Detail-oriented planners' },
        ].map((r, i) => (
          <View key={i} style={styles.tableRow}>
            <Text style={[styles.tableCell, { flex: 2, color: theme.colors.textPrimary }]}>{r.rule}</Text>
            <Text style={styles.tableCell}>{r.save}</Text>
            <Text style={styles.tableCell}>{r.spend}</Text>
            <Text style={[styles.tableCell, { flex: 2 }]}>{r.best}</Text>
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.bg },
  header: { paddingHorizontal: 16, paddingTop: 56, paddingBottom: 8 },
  title: { color: theme.colors.textPrimary, fontSize: theme.font.xxl, fontWeight: '800' },
  subtitle: { color: theme.colors.textSecond, fontSize: theme.font.md, marginTop: 2 },
  incomeCard: {
    backgroundColor: theme.colors.card, borderRadius: theme.radius.md,
    padding: 16, marginHorizontal: 16, marginTop: 12,
  },
  incomeLabel: { color: theme.colors.textPrimary, fontSize: theme.font.lg, fontWeight: '700' },
  incomeRow: { flexDirection: 'row', alignItems: 'center', marginTop: 12 },
  rupee: { color: theme.colors.accent, fontSize: 24, fontWeight: '700', marginRight: 4 },
  incomeInput: {
    flex: 1, color: theme.colors.textPrimary, fontSize: 24, fontWeight: '700',
    borderBottomWidth: 2, borderBottomColor: theme.colors.accent, paddingBottom: 4,
  },
  updateBtn: {
    backgroundColor: theme.colors.accent, borderRadius: 8,
    paddingHorizontal: 16, paddingVertical: 8, marginLeft: 12,
  },
  updateText: { color: '#fff', fontWeight: '700' },
  incomeHint: { color: theme.colors.textMuted, fontSize: theme.font.sm, marginTop: 8 },
  ruleCard: {
    backgroundColor: theme.colors.card, borderRadius: theme.radius.md,
    padding: 16, marginHorizontal: 16, marginTop: 12,
    borderLeftWidth: 4,
  },
  ruleHeader: { flexDirection: 'row', alignItems: 'flex-start' },
  ruleName: { color: theme.colors.textPrimary, fontSize: theme.font.lg, fontWeight: '700' },
  ruleAuthor: { color: theme.colors.textMuted, fontSize: theme.font.sm, marginTop: 2 },
  ruleTagline: { color: theme.colors.textSecond, fontSize: theme.font.md, marginTop: 4 },
  statusBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingHorizontal: 8, paddingVertical: 4, borderRadius: 12,
  },
  statusText: { fontSize: 10, fontWeight: '800' },
  ruleBody: { marginTop: 12 },
  ruleDesc: { color: theme.colors.textSecond, fontSize: theme.font.md, marginBottom: 12 },
  bucketRow: { marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: theme.colors.border },
  bucketHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  bucketLabel: { color: theme.colors.textPrimary, fontSize: theme.font.md, fontWeight: '700' },
  bucketSub: { color: theme.colors.textMuted, fontSize: theme.font.sm, marginTop: 2 },
  progressBg: {
    height: 8, backgroundColor: theme.colors.border, borderRadius: 4, marginTop: 8, overflow: 'hidden',
  },
  progressFill: { height: '100%', borderRadius: 4 },
  bucketNums: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 },
  bucketActual: { color: theme.colors.textSecond, fontSize: theme.font.sm },
  bucketTarget: { color: theme.colors.textMuted, fontSize: theme.font.sm },
  bucketTip: { color: theme.colors.warning, fontSize: theme.font.sm, marginTop: 6, fontStyle: 'italic' },
  ruleInfo: { marginTop: 8 },
  ruleInfoText: { color: theme.colors.textSecond, fontSize: theme.font.md, lineHeight: 22 },
  tableCard: {
    backgroundColor: theme.colors.card, borderRadius: theme.radius.md,
    padding: 16, marginHorizontal: 16, marginTop: 16,
  },
  chartTitle: { color: theme.colors.textPrimary, fontSize: theme.font.lg, fontWeight: '700', marginBottom: 12 },
  tableHeader: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: theme.colors.border, paddingBottom: 8 },
  tableCellHeader: { color: theme.colors.textSecond, fontWeight: '700' },
  tableRow: { flexDirection: 'row', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: theme.colors.border },
  tableCell: { flex: 1, color: theme.colors.textSecond, fontSize: theme.font.sm },
});
