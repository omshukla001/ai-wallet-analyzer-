import { useState, useCallback } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity, RefreshControl, StyleSheet, Dimensions,
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../constants/theme';
import { getMonthSummary, getRecentTransactions, getSetting } from '../db/database';
import { currentMonth, formatINR, formatDate } from '../utils/formatters';
import { getCategoryById, EXPENSE_CATEGORIES } from '../utils/categories';
import { generateWarnings } from '../utils/analytics';
import { calculate_50_30_20 } from '../utils/financeRules';
import BalanceCard from '../components/BalanceCard';
import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';

dayjs.extend(relativeTime);

const { width } = Dimensions.get('window');

function getTimeAgo(date, time) {
  const d = dayjs(time ? `${date} ${time}` : date);
  const now = dayjs();
  const diffMin = now.diff(d, 'minute');
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHours = now.diff(d, 'hour');
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffHours < 48) return time ? `Yesterday · ${d.format('h:mm A')}` : 'Yesterday';
  return time ? `${d.format('D MMM')} · ${d.format('h:mm A')}` : d.format('D MMM');
}

export default function Dashboard() {
  const router = useRouter();
  const [summary, setSummary] = useState(null);
  const [recent, setRecent] = useState([]);
  const [warnings, setWarnings] = useState([]);
  const [dismissed, setDismissed] = useState({});
  const [refreshing, setRefreshing] = useState(false);
  const [rulesData, setRulesData] = useState(null);
  const [monthlyIncome, setMonthlyIncome] = useState(0);

  const loadData = useCallback(async () => {
    const month = currentMonth();
    const s = await getMonthSummary(month);
    const r = await getRecentTransactions(5);
    const budgetStr = await getSetting('monthly_budget');
    const budget = budgetStr ? parseFloat(budgetStr) : 0;
    setMonthlyIncome(budget);
    setSummary(s);
    setRecent(r);
    setWarnings(generateWarnings(s, budget));
    if (budget > 0) {
      setRulesData(calculate_50_30_20(budget, s.byCategory, s.totalExpenses));
    }
  }, []);

  useFocusEffect(useCallback(() => { loadData(); }, [loadData]));

  const onRefresh = async () => {
    setRefreshing(true);
    await loadData();
    setRefreshing(false);
  };

  if (!summary) {
    return (
      <View style={styles.container}>
        <View style={styles.skeletonHeader}>
          <View style={styles.skeletonLine} />
          <View style={[styles.skeletonLine, { width: 80 }]} />
        </View>
        <View style={styles.skeletonCard} />
        <View style={[styles.skeletonCard, { height: 80 }]} />
        <View style={[styles.skeletonCard, { height: 60 }]} />
      </View>
    );
  }

  const budgetPct = monthlyIncome > 0
    ? Math.min(100, Math.round((summary.totalExpenses / monthlyIncome) * 100))
    : 0;

  const savingsRate = monthlyIncome > 0
    ? Math.max(0, Math.round(((monthlyIncome - summary.totalExpenses) / monthlyIncome) * 100))
    : 0;

  const daysLeft = dayjs().daysInMonth() - dayjs().date();
  const dailyBudget = summary.balance > 0 && daysLeft > 0
    ? Math.round(summary.balance / daysLeft) : 0;

  const budgetColor = budgetPct > 90 ? theme.colors.expense
    : budgetPct > 70 ? theme.colors.warning
    : theme.colors.accent;

  // Gauge calculations for spending meter
  const gaugeAngle = (budgetPct / 100) * 240; // 240 degrees arc

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={{ paddingBottom: 120 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.colors.accent} />}
      showsVerticalScrollIndicator={false}
    >
      {/* Gradient-like Header Area */}
      <View style={styles.headerBg}>
        <View style={styles.headerGlow1} />
        <View style={styles.headerGlow2} />
        <View style={styles.headerGlow3} />
      </View>

      {/* Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.greeting}>Good {getTimeOfDay()}</Text>
          <Text style={styles.logo}>Paisa</Text>
        </View>
        <TouchableOpacity onPress={() => router.push('/settings')} style={styles.settingsBtn}>
          <Ionicons name="settings-outline" size={22} color={theme.colors.textSecond} />
        </TouchableOpacity>
      </View>

      {/* Balance Card */}
      <BalanceCard balance={summary.balance} income={summary.totalIncome} expenses={summary.totalExpenses} />

      {/* Quick Stats - Glass morphism */}
      <View style={styles.quickStats}>
        <View style={styles.quickStat}>
          <View style={[styles.quickStatIconWrap, { backgroundColor: theme.colors.income + '15' }]}>
            <Ionicons name="shield-checkmark" size={16} color={theme.colors.income} />
          </View>
          <Text style={styles.quickStatValue}>{savingsRate}%</Text>
          <Text style={styles.quickStatLabel}>SAVED</Text>
        </View>
        <View style={styles.quickStatDivider} />
        <View style={styles.quickStat}>
          <View style={[styles.quickStatIconWrap, { backgroundColor: theme.colors.accent + '15' }]}>
            <Ionicons name="wallet" size={16} color={theme.colors.accent} />
          </View>
          <Text style={styles.quickStatValue}>{formatINR(dailyBudget)}</Text>
          <Text style={styles.quickStatLabel}>DAILY BUDGET</Text>
        </View>
        <View style={styles.quickStatDivider} />
        <View style={styles.quickStat}>
          <View style={[styles.quickStatIconWrap, { backgroundColor: theme.colors.warning + '15' }]}>
            <Ionicons name="time" size={16} color={theme.colors.warning} />
          </View>
          <Text style={styles.quickStatValue}>{daysLeft}</Text>
          <Text style={styles.quickStatLabel}>DAYS LEFT</Text>
        </View>
      </View>

      {/* Smart Spending Meter */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>SPENDING METER</Text>
        <View style={styles.gaugeCard}>
          <View style={styles.gaugeWrap}>
            {/* Gauge background arc */}
            <View style={styles.gaugeOuter}>
              <View style={[styles.gaugeArcBg]} />
              <View style={[styles.gaugeFillTrack, {
                borderColor: budgetColor,
                borderLeftColor: 'transparent',
                borderBottomColor: gaugeAngle > 180 ? budgetColor : 'transparent',
                transform: [{ rotate: `${Math.min(gaugeAngle, 180)}deg` }],
              }]} />
              <View style={styles.gaugeInner}>
                <Text style={[styles.gaugePct, { color: budgetColor }]}>{budgetPct}%</Text>
                <Text style={styles.gaugeLabel}>used</Text>
              </View>
            </View>
          </View>
          <View style={styles.gaugeInfo}>
            <View style={styles.gaugeInfoRow}>
              <Text style={styles.gaugeInfoLabel}>Spent</Text>
              <Text style={styles.gaugeInfoValue}>{formatINR(summary.totalExpenses)}</Text>
            </View>
            <View style={styles.gaugeInfoDivider} />
            <View style={styles.gaugeInfoRow}>
              <Text style={styles.gaugeInfoLabel}>Budget</Text>
              <Text style={styles.gaugeInfoValue}>{formatINR(monthlyIncome)}</Text>
            </View>
            <View style={styles.gaugeInfoDivider} />
            <View style={styles.gaugeInfoRow}>
              <Text style={styles.gaugeInfoLabel}>Remaining</Text>
              <Text style={[styles.gaugeInfoValue, { color: budgetColor }]}>
                {formatINR(Math.max(0, monthlyIncome - summary.totalExpenses))}
              </Text>
            </View>
          </View>
        </View>
      </View>

      {/* Warnings */}
      {warnings.filter(w => !dismissed[w.id]).slice(0, 2).map(w => (
        <View key={w.id} style={[styles.warningCard, w.type === 'danger' && styles.warningDanger]}>
          <View style={[styles.warningIcon, w.type === 'danger' && { backgroundColor: theme.colors.expense + '20' }]}>
            <Ionicons
              name={w.type === 'danger' ? 'warning' : 'alert-circle'}
              size={18}
              color={w.type === 'danger' ? theme.colors.expense : theme.colors.warning}
            />
          </View>
          <Text style={[styles.warningText, w.type === 'danger' && { color: '#fca5a5' }]}>{w.message}</Text>
          <TouchableOpacity onPress={() => setDismissed(d => ({ ...d, [w.id]: true }))} hitSlop={8}>
            <Ionicons name="close-circle" size={20} color={theme.colors.textMuted} />
          </TouchableOpacity>
        </View>
      ))}

      {/* Category Spending - 2x2 Grid with circular progress */}
      {summary.byCategory.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>TOP SPENDING</Text>
          <View style={styles.categoryGrid}>
            {summary.byCategory.slice(0, 4).map(cat => {
              const catInfo = getCategoryById(cat.category);
              if (!catInfo) return null;
              const pct = summary.totalExpenses > 0
                ? Math.round((cat.total / summary.totalExpenses) * 100) : 0;
              const circumference = 2 * Math.PI * 28;
              return (
                <View key={cat.category} style={styles.catCard}>
                  {/* Circular progress indicator */}
                  <View style={styles.catCircleWrap}>
                    <View style={[styles.catCircleBg, { borderColor: catInfo.color + '20' }]}>
                      <View style={[styles.catCircleProgress, {
                        borderColor: catInfo.color,
                        borderLeftColor: 'transparent',
                        borderBottomColor: pct > 50 ? catInfo.color : 'transparent',
                        transform: [{ rotate: `${(pct / 100) * 360}deg` }],
                      }]} />
                      <View style={[styles.catCircleInner, { backgroundColor: theme.colors.card }]}>
                        <Ionicons name={catInfo.icon} size={24} color={catInfo.color} />
                      </View>
                    </View>
                  </View>
                  <Text style={styles.catName} numberOfLines={1}>{catInfo.label}</Text>
                  <Text style={styles.catAmount}>{formatINR(cat.total)}</Text>
                  <View style={[styles.catPctBadge, { backgroundColor: catInfo.color + '18' }]}>
                    <Text style={[styles.catPctText, { color: catInfo.color }]}>{pct}%</Text>
                  </View>
                </View>
              );
            })}
          </View>
        </View>
      )}

      {/* Finance Rules Snapshot */}
      {rulesData && (
        <TouchableOpacity style={styles.rulesCard} onPress={() => router.push('/rules')} activeOpacity={0.8}>
          <View style={styles.rowBetween}>
            <View style={styles.rulesHeaderLeft}>
              <View style={styles.rulesIconWrap}>
                <Ionicons name="shield-checkmark" size={18} color={theme.colors.accent} />
              </View>
              <Text style={styles.rulesTitle}>50/30/20 Health</Text>
            </View>
            <View style={styles.seeRulesBtn}>
              <Text style={styles.seeRulesText}>Details</Text>
              <Ionicons name="chevron-forward" size={14} color={theme.colors.accent} />
            </View>
          </View>
          {rulesData.buckets.map(b => {
            const statusColor = b.status === 'good' ? theme.ruleStatus.good
              : b.status === 'over' ? theme.ruleStatus.over : theme.ruleStatus.warn;
            const pctFill = Math.min(100, (b.actual / b.target) * 100);
            return (
              <View key={b.label} style={styles.ruleRow}>
                <View style={styles.ruleLabelWrap}>
                  <View style={[styles.ruleStatusDot, { backgroundColor: statusColor }]} />
                  <Text style={styles.ruleLabel}>{b.label}</Text>
                </View>
                <View style={styles.ruleBarWrap}>
                  <View style={styles.ruleBar}>
                    <View style={[styles.ruleBarFill, { width: `${pctFill}%`, backgroundColor: statusColor }]} />
                  </View>
                </View>
                <Text style={[styles.rulePctText, { color: statusColor }]}>{b.actualPct}%</Text>
                <Ionicons
                  name={b.status === 'good' ? 'checkmark-circle' : b.status === 'over' ? 'close-circle' : 'alert-circle'}
                  size={16}
                  color={statusColor}
                />
              </View>
            );
          })}
        </TouchableOpacity>
      )}

      {/* Floating Gradient Action Buttons */}
      <View style={styles.actions}>
        <TouchableOpacity
          style={styles.actionBtnIncome}
          onPress={() => router.push({ pathname: '/add', params: { type: 'income' } })}
          activeOpacity={0.8}
        >
          <View style={styles.actionGlowIncome} />
          <View style={styles.actionIconIncome}>
            <Ionicons name="trending-up" size={20} color="#fff" />
          </View>
          <View>
            <Text style={styles.actionTextIncome}>Add Income</Text>
            <Text style={styles.actionSubtext}>Record earnings</Text>
          </View>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.actionBtnExpense}
          onPress={() => router.push({ pathname: '/add', params: { type: 'expense' } })}
          activeOpacity={0.8}
        >
          <View style={styles.actionGlowExpense} />
          <View style={styles.actionIconExpense}>
            <Ionicons name="trending-down" size={20} color="#fff" />
          </View>
          <View>
            <Text style={styles.actionTextExpense}>Add Expense</Text>
            <Text style={styles.actionSubtext}>Track spending</Text>
          </View>
        </TouchableOpacity>
      </View>

      {/* Auto Detect SMS Banner */}
      <TouchableOpacity style={styles.scanBanner} onPress={() => router.push('/scan')} activeOpacity={0.8}>
        <View style={styles.scanIconWrap}>
          <Ionicons name="scan" size={22} color="#fff" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.scanTitle}>Auto Detect Transactions</Text>
          <Text style={styles.scanDesc}>Paste bank SMS or PhonePe messages</Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={theme.colors.accent} />
      </TouchableOpacity>

      {/* Recent Transactions */}
      <View style={styles.section}>
        <View style={styles.rowBetween}>
          <Text style={styles.sectionTitle}>RECENT ACTIVITY</Text>
          <TouchableOpacity onPress={() => router.push('/transactions')} style={styles.seeAllBtn}>
            <Text style={styles.seeAll}>See all</Text>
            <Ionicons name="arrow-forward" size={14} color={theme.colors.accent} />
          </TouchableOpacity>
        </View>
        {recent.length === 0 ? (
          <View style={styles.empty}>
            <View style={styles.emptyIconWrap}>
              <View style={styles.emptyIconGlow} />
              <Ionicons name="wallet-outline" size={40} color={theme.colors.textMuted} />
            </View>
            <Text style={styles.emptyTitle}>No transactions yet</Text>
            <Text style={styles.emptyText}>Tap + to add your first transaction</Text>
          </View>
        ) : (
          <View style={styles.txnList}>
            {recent.map((t, i) => {
              const cat = getCategoryById(t.category);
              const isIncome = t.type === 'income';
              const catColor = cat?.color || '#666';
              return (
                <View key={t.id} style={styles.txnRow}>
                  {/* Left accent */}
                  <View style={[styles.txnAccent, { backgroundColor: catColor }]} />
                  <View style={[styles.txnIcon, { backgroundColor: catColor + '15' }]}>
                    <Ionicons name={cat?.icon || 'help'} size={20} color={catColor} />
                  </View>
                  <View style={styles.txnInfo}>
                    <Text style={styles.txnCategory}>{cat?.label || t.category}</Text>
                    {t.note ? <Text style={styles.txnNote} numberOfLines={1}>{t.note}</Text> : null}
                  </View>
                  <View style={styles.txnRight}>
                    <Text style={[styles.txnAmount, { color: isIncome ? theme.colors.income : theme.colors.expense }]}>
                      {isIncome ? '+' : '-'}{formatINR(t.amount)}
                    </Text>
                    <Text style={styles.txnDate}>{getTimeAgo(t.date, t.time)}</Text>
                  </View>
                </View>
              );
            })}
          </View>
        )}
      </View>

      {/* AI Strategy CTA - Premium gradient card */}
      <TouchableOpacity style={styles.aiCard} onPress={() => router.push('/strategy')} activeOpacity={0.8}>
        <View style={styles.aiGlow1} />
        <View style={styles.aiGlow2} />
        <View style={styles.aiBorderTop} />
        <View style={styles.aiContent}>
          <View style={styles.aiIconWrap}>
            <Ionicons name="sparkles" size={24} color="#fff" />
          </View>
          <View style={styles.aiInfo}>
            <Text style={styles.aiTitle}>AI Money Coach</Text>
            <Text style={styles.aiSub}>Get personalised spending strategies</Text>
          </View>
          <View style={styles.aiArrowWrap}>
            <Ionicons name="chevron-forward" size={18} color={theme.colors.accent} />
          </View>
        </View>
      </TouchableOpacity>
    </ScrollView>
  );
}

function getTimeOfDay() {
  const h = new Date().getHours();
  if (h < 12) return 'Morning';
  if (h < 17) return 'Afternoon';
  return 'Evening';
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.bg },

  // Skeleton loading
  skeletonHeader: {
    flexDirection: 'row', justifyContent: 'space-between',
    paddingHorizontal: 20, paddingTop: 64,
  },
  skeletonLine: {
    height: 20, width: 120, borderRadius: 10,
    backgroundColor: theme.colors.card, opacity: 0.5,
  },
  skeletonCard: {
    height: 200, margin: 16, borderRadius: 28,
    backgroundColor: theme.colors.card, opacity: 0.3,
  },

  // Header background glow
  headerBg: {
    position: 'absolute', top: 0, left: 0, right: 0, height: 200,
    overflow: 'hidden',
  },
  headerGlow1: {
    position: 'absolute', top: -60, left: -40,
    width: 200, height: 200, borderRadius: 100,
    backgroundColor: theme.colors.accent + '06',
  },
  headerGlow2: {
    position: 'absolute', top: -40, right: -60,
    width: 240, height: 180, borderRadius: 120,
    backgroundColor: '#3B82F604',
  },
  headerGlow3: {
    position: 'absolute', top: 40, left: '30%',
    width: 160, height: 120, borderRadius: 80,
    backgroundColor: theme.colors.accent + '04',
  },

  // Header
  header: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 20, paddingTop: 60, paddingBottom: 8,
  },
  greeting: {
    color: theme.colors.textSecond, fontSize: 14, fontWeight: '600',
    letterSpacing: 0.5,
  },
  logo: {
    color: theme.colors.accent, fontSize: 34, fontWeight: '900', letterSpacing: -1.5,
    marginTop: 2,
  },
  settingsBtn: {
    width: 46, height: 46, borderRadius: 23,
    backgroundColor: theme.colors.card + 'cc',
    justifyContent: 'center', alignItems: 'center',
    borderWidth: 1, borderColor: theme.colors.border + '60',
  },

  // Quick Stats - Glass morphism
  quickStats: {
    flexDirection: 'row', marginHorizontal: 16, marginTop: 20,
    backgroundColor: theme.colors.card + 'aa',
    borderRadius: 20, padding: 18,
    borderWidth: 1, borderColor: theme.colors.border + '50',
  },
  quickStat: { flex: 1, alignItems: 'center' },
  quickStatIconWrap: {
    width: 32, height: 32, borderRadius: 10,
    justifyContent: 'center', alignItems: 'center', marginBottom: 8,
  },
  quickStatValue: { color: theme.colors.textPrimary, fontSize: 18, fontWeight: '900' },
  quickStatLabel: {
    color: theme.colors.textMuted, fontSize: 9, marginTop: 4,
    fontWeight: '700', letterSpacing: 1.5,
  },
  quickStatDivider: { width: 1, backgroundColor: theme.colors.border + '40', marginVertical: 8 },

  // Sections
  section: { marginTop: 28, paddingHorizontal: 16 },
  sectionTitle: {
    color: theme.colors.textSecond, fontSize: 12, fontWeight: '800',
    marginBottom: 14, letterSpacing: 2, textTransform: 'uppercase',
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },

  // Spending Meter / Gauge
  gaugeCard: {
    backgroundColor: theme.colors.card, borderRadius: 24, padding: 24,
    borderWidth: 1, borderColor: theme.colors.border + '40',
    alignItems: 'center',
  },
  gaugeWrap: {
    alignItems: 'center', marginBottom: 20,
  },
  gaugeOuter: {
    width: 120, height: 120, borderRadius: 60,
    justifyContent: 'center', alignItems: 'center',
  },
  gaugeArcBg: {
    position: 'absolute', width: 120, height: 120, borderRadius: 60,
    borderWidth: 8, borderColor: theme.colors.border + '30',
  },
  gaugeFillTrack: {
    position: 'absolute', width: 120, height: 120, borderRadius: 60,
    borderWidth: 8,
  },
  gaugeInner: {
    width: 88, height: 88, borderRadius: 44,
    backgroundColor: theme.colors.card,
    justifyContent: 'center', alignItems: 'center',
    borderWidth: 1, borderColor: theme.colors.border + '30',
  },
  gaugePct: { fontSize: 28, fontWeight: '900' },
  gaugeLabel: { color: theme.colors.textMuted, fontSize: 11, fontWeight: '600', marginTop: -2 },
  gaugeInfo: {
    width: '100%',
  },
  gaugeInfoRow: {
    flexDirection: 'row', justifyContent: 'space-between',
    paddingVertical: 8,
  },
  gaugeInfoLabel: { color: theme.colors.textMuted, fontSize: 13, fontWeight: '600' },
  gaugeInfoValue: { color: theme.colors.textPrimary, fontSize: 14, fontWeight: '800' },
  gaugeInfoDivider: { height: 1, backgroundColor: theme.colors.border + '30' },

  // Warnings
  warningCard: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: '#422006' + 'cc', borderRadius: 18,
    marginHorizontal: 16, marginTop: 12, padding: 16,
    borderWidth: 1, borderColor: '#854d0e30',
  },
  warningDanger: {
    backgroundColor: '#450a0a' + 'cc',
    borderColor: '#7f1d1d40',
  },
  warningIcon: {
    width: 36, height: 36, borderRadius: 12,
    backgroundColor: '#854d0e25', justifyContent: 'center', alignItems: 'center',
  },
  warningText: { flex: 1, color: '#fbbf24', fontSize: 13, lineHeight: 19, fontWeight: '500' },

  // Categories - 2x2 Grid
  categoryGrid: {
    flexDirection: 'row', flexWrap: 'wrap', gap: 12,
  },
  catCard: {
    width: (width - 44) / 2, backgroundColor: theme.colors.card,
    borderRadius: 20, padding: 18, alignItems: 'center',
    borderWidth: 1, borderColor: theme.colors.border + '40',
  },
  catCircleWrap: {
    marginBottom: 10,
  },
  catCircleBg: {
    width: 64, height: 64, borderRadius: 32,
    borderWidth: 3, justifyContent: 'center', alignItems: 'center',
  },
  catCircleProgress: {
    position: 'absolute', width: 64, height: 64, borderRadius: 32, borderWidth: 3,
  },
  catCircleInner: {
    width: 48, height: 48, borderRadius: 24,
    justifyContent: 'center', alignItems: 'center',
  },
  catName: {
    color: theme.colors.textSecond, fontSize: 13, fontWeight: '700',
    textAlign: 'center',
  },
  catAmount: {
    color: theme.colors.textPrimary, fontSize: 16, fontWeight: '900', marginTop: 4,
  },
  catPctBadge: {
    paddingHorizontal: 10, paddingVertical: 3, borderRadius: 10, marginTop: 8,
  },
  catPctText: {
    fontSize: 11, fontWeight: '800',
  },

  // Rules snapshot
  rulesCard: {
    backgroundColor: theme.colors.card, borderRadius: 22, padding: 20,
    marginHorizontal: 16, marginTop: 24,
    borderWidth: 1.5, borderColor: theme.colors.accent + '18',
  },
  rulesHeaderLeft: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  rulesIconWrap: {
    width: 34, height: 34, borderRadius: 10,
    backgroundColor: theme.colors.accent + '15',
    justifyContent: 'center', alignItems: 'center',
  },
  rulesTitle: { color: theme.colors.textPrimary, fontSize: 17, fontWeight: '800' },
  seeRulesBtn: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  seeRulesText: { color: theme.colors.accent, fontSize: 13, fontWeight: '700' },
  ruleRow: { flexDirection: 'row', alignItems: 'center', marginTop: 14, gap: 8 },
  ruleLabelWrap: { flexDirection: 'row', alignItems: 'center', width: 68, gap: 6 },
  ruleStatusDot: { width: 5, height: 5, borderRadius: 2.5 },
  ruleLabel: { color: theme.colors.textSecond, fontSize: 13, fontWeight: '600' },
  ruleBarWrap: { flex: 1 },
  ruleBar: { height: 7, backgroundColor: '#1e293b', borderRadius: 4, overflow: 'hidden' },
  ruleBarFill: { height: '100%', borderRadius: 4 },
  rulePctText: { fontSize: 13, fontWeight: '900', width: 36, textAlign: 'right' },

  // Action Buttons - Gradient style
  actions: { flexDirection: 'row', gap: 12, paddingHorizontal: 16, marginTop: 28 },
  actionBtnIncome: {
    flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: '#052e1620', borderRadius: 20, paddingVertical: 18, paddingHorizontal: 16,
    borderWidth: 1.5, borderColor: theme.colors.income + '30',
    overflow: 'hidden',
  },
  actionBtnExpense: {
    flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: '#2a0a0a20', borderRadius: 20, paddingVertical: 18, paddingHorizontal: 16,
    borderWidth: 1.5, borderColor: theme.colors.expense + '30',
    overflow: 'hidden',
  },
  actionGlowIncome: {
    position: 'absolute', top: -20, right: -20,
    width: 80, height: 80, borderRadius: 40,
    backgroundColor: theme.colors.income + '10',
  },
  actionGlowExpense: {
    position: 'absolute', top: -20, right: -20,
    width: 80, height: 80, borderRadius: 40,
    backgroundColor: theme.colors.expense + '10',
  },
  actionIconIncome: {
    width: 38, height: 38, borderRadius: 12,
    backgroundColor: theme.colors.income,
    justifyContent: 'center', alignItems: 'center',
    shadowColor: theme.colors.income,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
  },
  actionIconExpense: {
    width: 38, height: 38, borderRadius: 12,
    backgroundColor: theme.colors.expense,
    justifyContent: 'center', alignItems: 'center',
    shadowColor: theme.colors.expense,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
  },
  actionTextIncome: { color: theme.colors.income, fontSize: 14, fontWeight: '800' },
  actionTextExpense: { color: theme.colors.expense, fontSize: 14, fontWeight: '800' },
  actionSubtext: { color: theme.colors.textMuted, fontSize: 10, fontWeight: '600', marginTop: 2 },

  // Transactions
  seeAllBtn: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  seeAll: { color: theme.colors.accent, fontSize: 13, fontWeight: '700' },
  txnList: {
    backgroundColor: theme.colors.card, borderRadius: 20,
    overflow: 'hidden', borderWidth: 1, borderColor: theme.colors.border + '40',
  },
  txnRow: {
    flexDirection: 'row', alignItems: 'center', padding: 16,
    borderBottomWidth: 1, borderBottomColor: theme.colors.border + '30',
  },
  txnAccent: {
    width: 3, height: 28, borderRadius: 2, marginRight: 12,
  },
  txnIcon: { width: 44, height: 44, borderRadius: 14, justifyContent: 'center', alignItems: 'center' },
  txnInfo: { flex: 1, marginLeft: 12 },
  txnCategory: { color: theme.colors.textPrimary, fontSize: 15, fontWeight: '700' },
  txnNote: { color: theme.colors.textMuted, fontSize: 12, marginTop: 3 },
  txnRight: { alignItems: 'flex-end' },
  txnAmount: { fontSize: 16, fontWeight: '900' },
  txnDate: { color: theme.colors.textMuted, fontSize: 11, marginTop: 3, fontWeight: '500' },

  // Empty
  empty: { alignItems: 'center', paddingVertical: 44 },
  emptyIconWrap: {
    width: 80, height: 80, borderRadius: 40,
    backgroundColor: theme.colors.card,
    justifyContent: 'center', alignItems: 'center', marginBottom: 16,
    borderWidth: 1, borderColor: theme.colors.border + '40',
  },
  emptyIconGlow: {
    position: 'absolute', width: 80, height: 80, borderRadius: 40,
    backgroundColor: theme.colors.accent + '08',
  },
  emptyTitle: { color: theme.colors.textPrimary, fontSize: 17, fontWeight: '800' },
  emptyText: { color: theme.colors.textMuted, fontSize: 13, marginTop: 6 },

  // AI Card - Premium
  aiCard: {
    marginHorizontal: 16, marginTop: 28,
    borderRadius: 22, overflow: 'hidden',
    backgroundColor: '#0c1629',
    borderWidth: 1.5, borderColor: theme.colors.accent + '25',
  },
  aiBorderTop: {
    height: 2,
    backgroundColor: theme.colors.accent + '30',
  },
  aiGlow1: {
    position: 'absolute', top: -30, right: -20,
    width: 120, height: 100, borderRadius: 60,
    backgroundColor: theme.colors.accent + '08',
  },
  aiGlow2: {
    position: 'absolute', bottom: -20, left: -20,
    width: 100, height: 80, borderRadius: 50,
    backgroundColor: '#3B82F606',
  },
  aiContent: {
    flexDirection: 'row', alignItems: 'center', gap: 14,
    padding: 20,
  },
  aiIconWrap: {
    width: 50, height: 50, borderRadius: 16,
    backgroundColor: theme.colors.accent,
    justifyContent: 'center', alignItems: 'center',
    shadowColor: theme.colors.accent,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 10,
  },
  aiInfo: { flex: 1 },
  aiTitle: { color: theme.colors.textPrimary, fontSize: 17, fontWeight: '800' },
  aiSub: { color: theme.colors.textSecond, fontSize: 12, marginTop: 4, lineHeight: 17 },
  aiArrowWrap: {
    width: 32, height: 32, borderRadius: 10,
    backgroundColor: theme.colors.accent + '15',
    justifyContent: 'center', alignItems: 'center',
  },

  // Scan banner
  scanBanner: {
    flexDirection: 'row', alignItems: 'center', gap: 14,
    backgroundColor: '#0f172a', borderRadius: 18, padding: 16,
    marginHorizontal: 16, marginTop: 20,
    borderWidth: 1, borderColor: '#3B82F630',
    overflow: 'hidden',
  },
  scanIconWrap: {
    width: 44, height: 44, borderRadius: 14, backgroundColor: '#3B82F6',
    justifyContent: 'center', alignItems: 'center',
  },
  scanTitle: { color: theme.colors.textPrimary, fontSize: 15, fontWeight: '800' },
  scanDesc: { color: theme.colors.textMuted, fontSize: 12, marginTop: 2 },
});
