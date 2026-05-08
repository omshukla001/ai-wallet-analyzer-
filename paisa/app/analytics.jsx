import { useState, useCallback, useEffect, useMemo } from 'react';
import { View, Text, ScrollView, StyleSheet, Dimensions, TouchableOpacity, TextInput, Modal, Alert } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { BarChart, PieChart } from 'react-native-gifted-charts';
import { theme } from '../constants/theme';
import { getMonthSummary, getLast6MonthsSummary, getDailySpending, getTransactions, getBudgets, setBudget } from '../db/database';
import { currentMonth, formatINR } from '../utils/formatters';
import { getCategoryById, EXPENSE_CATEGORIES } from '../utils/categories';
import { generateInsights } from '../utils/analytics';
import { buildBudgetRows } from '../utils/budgets';
import { detectSubscriptions, monthlyTotal } from '../utils/subscriptions';
import MonthPicker from '../components/MonthPicker';
import SegmentedControl from '../components/SegmentedControl';
import dayjs from 'dayjs';

const { width } = Dimensions.get('window');
const CARD_W = width - 32;

export default function Analytics() {
  const [month, setMonth] = useState(currentMonth());
  const [summary, setSummary] = useState(null);
  const [last6, setLast6] = useState([]);
  const [daily, setDaily] = useState([]);
  const [insights, setInsights] = useState([]);
  const [budgets, setBudgets] = useState([]);
  const [recentTxns, setRecentTxns] = useState([]); // last 120 days — for subscription detection

  const loadData = useCallback(async () => {
    const s = await getMonthSummary(month);
    const l6 = await getLast6MonthsSummary();
    const d = await getDailySpending(month);
    const b = await getBudgets();
    // For subscription detection: pull all transactions from last 4 months.
    const months = [];
    for (let i = 0; i < 4; i++) months.push(dayjs().subtract(i, 'month').format('YYYY-MM'));
    const txnLists = await Promise.all(months.map(m => getTransactions({ month: m, type: 'expense' })));
    const recent = txnLists.flat();

    setSummary(s);
    setLast6(l6);
    setDaily(d);
    setInsights(generateInsights(s));
    setBudgets(b);
    setRecentTxns(recent);
  }, [month]);

  useFocusEffect(useCallback(() => { loadData(); }, [loadData]));

  const reloadBudgets = useCallback(async () => {
    setBudgets(await getBudgets());
  }, []);

  if (!summary) return <View style={styles.container} />;

  const savingsRate = summary.totalIncome > 0
    ? Math.round(((summary.totalIncome - summary.totalExpenses) / summary.totalIncome) * 100) : 0;
  const avgDaily = daily.length > 0
    ? Math.round(daily.reduce((s, d) => s + d.total, 0) / daily.length) : 0;
  const totalExpense = summary.totalExpenses || 1;
  const highestDay = daily.reduce((max, d) => d.total > (max?.total || 0) ? d : max, null);

  // Previous month comparison
  const prevMonth = last6.length >= 2 ? last6[last6.length - 2] : null;
  const expenseChange = prevMonth && prevMonth.totalExpenses > 0
    ? Math.round(((summary.totalExpenses - prevMonth.totalExpenses) / prevMonth.totalExpenses) * 100) : 0;

  // Bar chart
  const barData = [];
  last6.forEach(m => {
    const label = dayjs(m.month + '-01').format('MMM');
    barData.push({ value: m.totalIncome / 1000, label, frontColor: theme.colors.income, spacing: 2 });
    barData.push({ value: m.totalExpenses / 1000, frontColor: theme.colors.expense, spacing: 18 });
  });

  // Pie chart
  const pieData = summary.byCategory.slice(0, 6).map(cat => {
    const info = getCategoryById(cat.category);
    return { value: cat.total, color: info?.color || '#666', text: info?.label || cat.category };
  });

  // Daily bars
  const dailyBarData = daily.map(d => ({
    value: d.total / 1000,
    label: dayjs(d.date).format('D'),
    frontColor: d === highestDay ? theme.colors.warning : theme.colors.accent + '80',
  }));

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 120 }} showsVerticalScrollIndicator={false}>
      {/* Header */}
      <View style={styles.headerBg}>
        <View style={styles.glow1} />
        <View style={styles.glow2} />
      </View>
      <View style={styles.header}>
        <Text style={styles.title}>Analytics</Text>
        <Text style={styles.subtitle}>Your money story</Text>
      </View>

      <MonthPicker month={month} onChange={setMonth} />

      {/* ── HERO SCORE CARD ─────────────────────────── */}
      <View style={styles.heroCard}>
        <View style={styles.heroRow}>
          {/* Savings ring */}
          <View style={styles.ringWrap}>
            <View style={[styles.ringOuter, {
              borderColor: savingsRate >= 20 ? theme.colors.income + '30' : theme.colors.warning + '30',
            }]}>
              <View style={[styles.ringFill, {
                borderColor: savingsRate >= 20 ? theme.colors.income : theme.colors.warning,
                borderLeftColor: 'transparent',
                borderBottomColor: savingsRate > 50 ? (savingsRate >= 20 ? theme.colors.income : theme.colors.warning) : 'transparent',
                transform: [{ rotate: `${Math.min(savingsRate, 100) * 3.6}deg` }],
              }]} />
              <View style={styles.ringInner}>
                <Text style={[styles.ringPct, {
                  color: savingsRate >= 20 ? theme.colors.income : theme.colors.warning,
                }]}>{savingsRate}%</Text>
                <Text style={styles.ringLabel}>saved</Text>
              </View>
            </View>
          </View>

          {/* Key metrics */}
          <View style={styles.heroMetrics}>
            <View style={styles.heroMetricRow}>
              <View style={[styles.metricDot, { backgroundColor: theme.colors.income }]} />
              <Text style={styles.metricLabel}>Income</Text>
              <Text style={[styles.metricValue, { color: theme.colors.income }]}>{formatINR(summary.totalIncome)}</Text>
            </View>
            <View style={styles.heroMetricRow}>
              <View style={[styles.metricDot, { backgroundColor: theme.colors.expense }]} />
              <Text style={styles.metricLabel}>Expenses</Text>
              <Text style={[styles.metricValue, { color: theme.colors.expense }]}>{formatINR(summary.totalExpenses)}</Text>
            </View>
            <View style={styles.heroMetricDivider} />
            <View style={styles.heroMetricRow}>
              <View style={[styles.metricDot, { backgroundColor: theme.colors.accent }]} />
              <Text style={styles.metricLabel}>Balance</Text>
              <Text style={[styles.metricValue, { color: theme.colors.accent }]}>{formatINR(summary.balance)}</Text>
            </View>
          </View>
        </View>

        {/* Comparison badge */}
        {prevMonth && (
          <View style={[styles.compareBadge, {
            backgroundColor: expenseChange <= 0 ? theme.colors.income + '12' : theme.colors.expense + '12',
          }]}>
            <Ionicons
              name={expenseChange <= 0 ? 'trending-down' : 'trending-up'}
              size={14}
              color={expenseChange <= 0 ? theme.colors.income : theme.colors.expense}
            />
            <Text style={[styles.compareText, {
              color: expenseChange <= 0 ? theme.colors.income : theme.colors.expense,
            }]}>
              {Math.abs(expenseChange)}% {expenseChange <= 0 ? 'less' : 'more'} than last month
            </Text>
          </View>
        )}
      </View>

      {/* ── QUICK STATS ────────────────────────────── */}
      <View style={styles.quickRow}>
        <View style={styles.quickCard}>
          <Ionicons name="wallet-outline" size={18} color={theme.colors.accent} />
          <Text style={styles.quickValue}>{formatINR(avgDaily)}</Text>
          <Text style={styles.quickLabel}>AVG / DAY</Text>
        </View>
        <View style={styles.quickCard}>
          <Ionicons name="flame-outline" size={18} color={theme.colors.warning} />
          <Text style={styles.quickValue}>{highestDay ? formatINR(highestDay.total) : '-'}</Text>
          <Text style={styles.quickLabel}>PEAK DAY</Text>
        </View>
        <View style={styles.quickCard}>
          <Ionicons name="layers-outline" size={18} color="#8B5CF6" />
          <Text style={styles.quickValue}>{summary.byCategory.length}</Text>
          <Text style={styles.quickLabel}>CATEGORIES</Text>
        </View>
      </View>

      {/* ── 6 MONTH TREND ──────────────────────────── */}
      <View style={styles.chartCard}>
        <View style={styles.chartHeader}>
          <View>
            <Text style={styles.chartTitle}>6 Month Trend</Text>
            <Text style={styles.chartSub}>Income vs expenses (in K)</Text>
          </View>
          <View style={styles.legendRow2}>
            <View style={styles.legendItem}><View style={[styles.lDot, { backgroundColor: theme.colors.income }]} /><Text style={styles.lText}>In</Text></View>
            <View style={styles.legendItem}><View style={[styles.lDot, { backgroundColor: theme.colors.expense }]} /><Text style={styles.lText}>Out</Text></View>
          </View>
        </View>
        {barData.length > 0 && (
          <BarChart
            data={barData}
            barWidth={14}
            spacing={4}
            height={170}
            noOfSections={4}
            yAxisTextStyle={{ color: theme.colors.textMuted, fontSize: 10 }}
            xAxisLabelTextStyle={{ color: theme.colors.textMuted, fontSize: 10 }}
            backgroundColor="transparent"
            rulesColor={theme.colors.border + '25'}
            yAxisColor="transparent"
            xAxisColor={theme.colors.border + '25'}
            isAnimated
            barBorderRadius={5}
          />
        )}
      </View>

      {/* ── CATEGORY DONUT ─────────────────────────── */}
      {pieData.length > 0 && (
        <View style={styles.chartCard}>
          <Text style={styles.chartTitle}>Where your money goes</Text>

          <View style={styles.donutArea}>
            <PieChart
              data={pieData}
              donut
              radius={100}
              innerRadius={65}
              innerCircleColor={theme.colors.card}
              centerLabelComponent={() => (
                <View style={{ alignItems: 'center' }}>
                  <Text style={styles.donutAmount}>{formatINR(summary.totalExpenses)}</Text>
                  <Text style={styles.donutLabel}>TOTAL</Text>
                </View>
              )}
              isAnimated
            />
          </View>

          {/* Stacked proportion bar */}
          <View style={styles.stackBar}>
            {summary.byCategory.slice(0, 6).map(cat => {
              const info = getCategoryById(cat.category);
              const pct = (cat.total / totalExpense) * 100;
              if (pct < 2) return null;
              return <View key={cat.category} style={{ flex: pct, backgroundColor: info?.color || '#666', borderRadius: 3, height: '100%' }} />;
            })}
          </View>

          {/* Category list */}
          {summary.byCategory.map((cat, i) => {
            const info = getCategoryById(cat.category);
            const pct = Math.round((cat.total / totalExpense) * 100);
            const color = info?.color || '#666';
            return (
              <View key={cat.category} style={styles.catRow}>
                <Text style={styles.catRank}>{i + 1}</Text>
                <View style={[styles.catIcon, { backgroundColor: color + '15' }]}>
                  <Ionicons name={info?.icon || 'help'} size={16} color={color} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.catName}>{info?.label || cat.category}</Text>
                  <View style={styles.catBarBg}>
                    <View style={[styles.catBarFill, { width: `${pct}%`, backgroundColor: color }]} />
                  </View>
                </View>
                <View style={styles.catRight}>
                  <Text style={styles.catAmount}>{formatINR(cat.total)}</Text>
                  <Text style={[styles.catPct, { color }]}>{pct}%</Text>
                </View>
              </View>
            );
          })}
        </View>
      )}

      {/* ── DAILY SPENDING ─────────────────────────── */}
      {dailyBarData.length > 0 && (
        <View style={styles.chartCard}>
          <View style={styles.chartHeader}>
            <View>
              <Text style={styles.chartTitle}>Daily Spending</Text>
              <Text style={styles.chartSub}>This month (in K)</Text>
            </View>
            <View style={[styles.badge, { backgroundColor: theme.colors.accent + '12' }]}>
              <Text style={[styles.badgeText, { color: theme.colors.accent }]}>avg {formatINR(avgDaily)}/day</Text>
            </View>
          </View>
          <BarChart
            data={dailyBarData}
            barWidth={Math.max(4, Math.min(10, (CARD_W - 80) / dailyBarData.length - 2))}
            spacing={2}
            height={140}
            noOfSections={3}
            yAxisTextStyle={{ color: theme.colors.textMuted, fontSize: 9 }}
            xAxisLabelTextStyle={{ color: theme.colors.textMuted, fontSize: 7 }}
            backgroundColor="transparent"
            rulesColor={theme.colors.border + '25'}
            yAxisColor="transparent"
            xAxisColor={theme.colors.border + '25'}
            isAnimated
            barBorderRadius={3}
          />
          {highestDay && (
            <View style={[styles.badge, { backgroundColor: theme.colors.warning + '12', alignSelf: 'flex-start', marginTop: 10 }]}>
              <Ionicons name="flame" size={12} color={theme.colors.warning} />
              <Text style={[styles.badgeText, { color: theme.colors.warning }]}>
                Peak: {dayjs(highestDay.date).format('ddd D MMM')} ({formatINR(highestDay.total)})
              </Text>
            </View>
          )}
        </View>
      )}

      {/* ── COMPARE MONTHS ─────────────────────────── */}
      {last6.length >= 2 && (
        <CompareCard last6={last6} month={month} setMonth={setMonth} />
      )}

      {/* ── PREDICTOR ──────────────────────────────── */}
      {last6.length >= 2 && (
        <PredictorCard last6={last6} month={month} daily={daily} summary={summary} />
      )}

      {/* ── BUDGETS ────────────────────────────────── */}
      <BudgetsCard
        summary={summary}
        budgets={budgets}
        month={month}
        onChange={reloadBudgets}
      />

      {/* ── SUBSCRIPTIONS ──────────────────────────── */}
      <SubscriptionsCard transactions={recentTxns} />


      {/* ── INSIGHTS ───────────────────────────────── */}
      {insights.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>INSIGHTS</Text>
          {insights.map((text, i) => (
            <View key={i} style={styles.insightCard}>
              <View style={[styles.insightIcon, {
                backgroundColor: i === 0 ? theme.colors.accent + '15' : theme.colors.warning + '15',
              }]}>
                <Ionicons
                  name={i === 0 ? 'bulb' : 'trending-up'}
                  size={18}
                  color={i === 0 ? theme.colors.accent : theme.colors.warning}
                />
              </View>
              <Text style={styles.insightText}>{text}</Text>
            </View>
          ))}
        </View>
      )}
    </ScrollView>
  );
}

// ─────────────────────────────────────────────────────────
// COMPARE CARD — product-grade A vs B month selection
// ─────────────────────────────────────────────────────────
const COMPARE_ACCENT_A = '#3B82F6';
const COMPARE_ACCENT_B = theme.colors.accent;

function CompareCard({ last6, month, setMonth }) {
  const months = useMemo(() => last6.map(m => m.month), [last6]);
  const byMonth = useMemo(() => {
    const map = {};
    last6.forEach(m => { map[m.month] = m; });
    return map;
  }, [last6]);

  // Default A = previous visible month, B = currently-selected month
  const currentIdx = months.indexOf(month);
  const [cmpA, setCmpA] = useState(
    currentIdx > 0 ? months[currentIdx - 1] : months[Math.max(0, months.length - 2)]
  );
  const [cmpB, setCmpB] = useState(month);
  const [metric, setMetric] = useState('total'); // total | savings | category

  // Keep B synced with the month picker (it's the user's "current focus").
  useEffect(() => { if (month !== cmpB) setCmpB(month); }, [month]);

  // Guard: if A == B after a picker change, shift A one step back.
  useEffect(() => {
    if (cmpA === cmpB) {
      const i = months.indexOf(cmpB);
      setCmpA(months[i > 0 ? i - 1 : Math.min(i + 1, months.length - 1)]);
    }
  }, [cmpA, cmpB, months]);

  const sumA = byMonth[cmpA];
  const sumB = byMonth[cmpB];
  if (!sumA || !sumB) return null;

  const swap = () => { const t = cmpA; setCmpA(cmpB); setCmpB(t); };

  const pct = (a, b) => (b === 0 ? 0 : Math.round(((a - b) / b) * 100));

  return (
    <View style={styles.compareCard}>
      <View style={styles.compareHeader}>
        <View>
          <Text style={styles.compareTitle}>Compare Months</Text>
          <Text style={styles.compareSub}>Tap a month to swap selection</Text>
        </View>
        <View style={styles.compareIconWrap}>
          <Ionicons name="git-compare" size={18} color={theme.colors.accent} />
        </View>
      </View>

      {/* Two selectors with swap */}
      <View style={styles.selectorRow}>
        <CompareSelector
          side="A" accent={COMPARE_ACCENT_A}
          value={cmpA} onChange={setCmpA}
          months={months} blocked={cmpB}
          summary={sumA}
        />
        <TouchableOpacity style={styles.swapBtn} onPress={swap} activeOpacity={0.7}>
          <Ionicons name="swap-horizontal" size={18} color={theme.colors.textSecond} />
        </TouchableOpacity>
        <CompareSelector
          side="B" accent={COMPARE_ACCENT_B}
          value={cmpB} onChange={(m) => { setCmpB(m); setMonth(m); }}
          months={months} blocked={cmpA}
          summary={sumB}
        />
      </View>

      {/* Metric segmented control */}
      <View style={{ marginTop: 16 }}>
        <SegmentedControl
          options={[
            { key: 'total', label: 'Total', icon: 'wallet-outline' },
            { key: 'savings', label: 'Savings', icon: 'trending-up-outline' },
            { key: 'category', label: 'By Category', icon: 'apps-outline' },
          ]}
          value={metric}
          onChange={setMetric}
        />
      </View>

      {/* Result body */}
      <View style={{ marginTop: 16 }}>
        {metric === 'total' && (
          <MetricDuo
            labelA={dayjs(cmpA + '-01').format('MMM YY')}
            labelB={dayjs(cmpB + '-01').format('MMM YY')}
            valueA={sumA.totalExpenses} valueB={sumB.totalExpenses}
            format={(v) => formatINR(v)}
            deltaPct={pct(sumB.totalExpenses, sumA.totalExpenses)}
            goodWhenDown
          />
        )}
        {metric === 'savings' && (() => {
          const svA = sumA.totalIncome > 0 ? Math.round(((sumA.totalIncome - sumA.totalExpenses) / sumA.totalIncome) * 100) : 0;
          const svB = sumB.totalIncome > 0 ? Math.round(((sumB.totalIncome - sumB.totalExpenses) / sumB.totalIncome) * 100) : 0;
          return (
            <MetricDuo
              labelA={dayjs(cmpA + '-01').format('MMM YY')}
              labelB={dayjs(cmpB + '-01').format('MMM YY')}
              valueA={svA} valueB={svB}
              format={(v) => `${v}%`}
              deltaPct={svB - svA}
              deltaSuffix=' pts'
              goodWhenDown={false}
            />
          );
        })()}
        {metric === 'category' && (
          <CategoryCompare sumA={sumA} sumB={sumB} labelA={dayjs(cmpA + '-01').format('MMM')} labelB={dayjs(cmpB + '-01').format('MMM')} />
        )}
      </View>
    </View>
  );
}

// Individual month selector (A or B) with inline prev/next + label
function CompareSelector({ side, accent, value, onChange, months, blocked, summary }) {
  const i = months.indexOf(value);
  const canPrev = i > 0 && months[i - 1] !== blocked;
  const canNext = i < months.length - 1 && months[i + 1] !== blocked;

  const prev = () => {
    let j = i - 1;
    while (j >= 0 && months[j] === blocked) j--;
    if (j >= 0) onChange(months[j]);
  };
  const next = () => {
    let j = i + 1;
    while (j < months.length && months[j] === blocked) j++;
    if (j < months.length) onChange(months[j]);
  };

  return (
    <View style={[styles.selectorCard, { borderColor: accent + '55' }]}>
      <View style={styles.selectorHeader}>
        <View style={[styles.sideDot, { backgroundColor: accent }]}>
          <Text style={styles.sideDotText}>{side}</Text>
        </View>
        <Text style={[styles.selectorAccent, { color: accent }]}>
          {dayjs(value + '-01').format('MMMM YY')}
        </Text>
      </View>

      <View style={styles.selectorBody}>
        <TouchableOpacity
          onPress={prev} disabled={!canPrev}
          style={[styles.selectorNav, !canPrev && styles.selectorNavDisabled]}
          hitSlop={8}
        >
          <Ionicons name="chevron-back" size={16} color={canPrev ? theme.colors.textPrimary : theme.colors.textMuted} />
        </TouchableOpacity>
        <View style={styles.selectorStats}>
          <Text style={[styles.selectorAmount, { color: accent }]}>
            {formatINR(summary.totalExpenses)}
          </Text>
          <Text style={styles.selectorHint}>spent</Text>
        </View>
        <TouchableOpacity
          onPress={next} disabled={!canNext}
          style={[styles.selectorNav, !canNext && styles.selectorNavDisabled]}
          hitSlop={8}
        >
          <Ionicons name="chevron-forward" size={16} color={canNext ? theme.colors.textPrimary : theme.colors.textMuted} />
        </TouchableOpacity>
      </View>
    </View>
  );
}

function MetricDuo({ labelA, labelB, valueA, valueB, format, deltaPct, deltaSuffix = '%', goodWhenDown }) {
  const down = deltaPct < 0;
  const up = deltaPct > 0;
  const isGood = goodWhenDown ? down : up;
  const color = deltaPct === 0 ? theme.colors.textSecond : isGood ? theme.colors.income : theme.colors.expense;
  return (
    <View>
      <View style={styles.duoRow}>
        <View style={styles.duoCell}>
          <Text style={styles.duoLabel}>{labelA}</Text>
          <Text style={[styles.duoValue, { color: COMPARE_ACCENT_A }]}>{format(valueA)}</Text>
        </View>
        <View style={styles.duoArrow}>
          <Ionicons name="arrow-forward" size={14} color={theme.colors.textMuted} />
        </View>
        <View style={styles.duoCell}>
          <Text style={styles.duoLabel}>{labelB}</Text>
          <Text style={[styles.duoValue, { color: COMPARE_ACCENT_B }]}>{format(valueB)}</Text>
        </View>
      </View>
      <View style={[styles.deltaChip, { backgroundColor: color + '15' }]}>
        <Ionicons name={down ? 'trending-down' : up ? 'trending-up' : 'remove'} size={13} color={color} />
        <Text style={[styles.deltaText, { color }]}>
          {deltaPct === 0 ? 'no change' : `${Math.abs(deltaPct)}${deltaSuffix} ${down ? 'less' : 'more'}`}
        </Text>
      </View>
    </View>
  );
}

function CategoryCompare({ sumA, sumB, labelA, labelB }) {
  const mapA = {};
  const mapB = {};
  sumA.byCategory.forEach(c => { mapA[c.category] = c.total; });
  sumB.byCategory.forEach(c => { mapB[c.category] = c.total; });
  const all = Array.from(new Set([...Object.keys(mapA), ...Object.keys(mapB)]));
  const rows = all
    .map(cat => ({
      cat,
      a: mapA[cat] || 0,
      b: mapB[cat] || 0,
      delta: (mapB[cat] || 0) - (mapA[cat] || 0),
    }))
    .sort((x, y) => Math.abs(y.delta) - Math.abs(x.delta))
    .slice(0, 6);

  if (rows.length === 0) return <Text style={styles.emptyText}>No category data</Text>;

  return (
    <View>
      <View style={styles.catHeaderRow}>
        <Text style={[styles.catColHead, { flex: 2 }]}>Category</Text>
        <Text style={[styles.catColHead, { color: COMPARE_ACCENT_A }]}>{labelA}</Text>
        <Text style={[styles.catColHead, { color: COMPARE_ACCENT_B }]}>{labelB}</Text>
        <Text style={[styles.catColHead, { width: 62, textAlign: 'right' }]}>Δ</Text>
      </View>
      {rows.map(r => {
        const info = getCategoryById(r.cat);
        const up = r.delta > 0;
        const down = r.delta < 0;
        const color = r.delta === 0 ? theme.colors.textMuted : up ? theme.colors.expense : theme.colors.income;
        return (
          <View key={r.cat} style={styles.catCmpRow}>
            <View style={{ flex: 2, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <View style={[styles.catMiniIcon, { backgroundColor: (info?.color || '#666') + '20' }]}>
                <Ionicons name={info?.icon || 'ellipse'} size={12} color={info?.color || '#666'} />
              </View>
              <Text style={styles.catCmpName} numberOfLines={1}>{info?.label || r.cat}</Text>
            </View>
            <Text style={[styles.catCmpVal, { color: COMPARE_ACCENT_A }]}>
              {r.a > 0 ? `${Math.round(r.a / 1000)}K` : '—'}
            </Text>
            <Text style={[styles.catCmpVal, { color: COMPARE_ACCENT_B }]}>
              {r.b > 0 ? `${Math.round(r.b / 1000)}K` : '—'}
            </Text>
            <View style={[styles.catDeltaChip, { backgroundColor: color + '15' }]}>
              <Ionicons name={up ? 'arrow-up' : down ? 'arrow-down' : 'remove'} size={10} color={color} />
              <Text style={[styles.catDeltaText, { color }]}>
                {r.delta === 0 ? '—' : formatINR(Math.abs(r.delta))}
              </Text>
            </View>
          </View>
        );
      })}
    </View>
  );
}

// ─────────────────────────────────────────────────────────
// PREDICTOR CARD — forecasting with horizon + category selection
// ─────────────────────────────────────────────────────────
function PredictorCard({ last6, month, daily, summary }) {
  const [horizon, setHorizon] = useState('monthEnd'); // monthEnd | nextMonth | quarter
  const [categoryFilter, setCategoryFilter] = useState('all'); // all | <categoryId>

  const isCurrentMonth = month === currentMonth();
  const daysInMonth = dayjs(month + '-01').daysInMonth();
  const today = dayjs();
  const daysElapsed = isCurrentMonth
    ? Math.max(1, Math.min(daysInMonth, today.date()))
    : daysInMonth;

  // Historical baseline: 3-month mean of expenses
  const historical = last6.slice(-3);
  const baselineMean = historical.length > 0
    ? historical.reduce((s, m) => s + m.totalExpenses, 0) / historical.length
    : summary.totalExpenses;
  const baselineLast = historical.length > 0 ? historical[historical.length - 1].totalExpenses : 0;

  // Simple linear regression on last 6 months (ordinary least squares)
  const trendSlope = useMemo(() => {
    if (last6.length < 2) return 0;
    const xs = last6.map((_, i) => i);
    const ys = last6.map(m => m.totalExpenses);
    const n = xs.length;
    const meanX = xs.reduce((a, b) => a + b, 0) / n;
    const meanY = ys.reduce((a, b) => a + b, 0) / n;
    let num = 0, den = 0;
    for (let i = 0; i < n; i++) {
      num += (xs[i] - meanX) * (ys[i] - meanY);
      den += (xs[i] - meanX) ** 2;
    }
    return den === 0 ? 0 : num / den;
  }, [last6]);
  const lastX = last6.length - 1;
  const intercept = last6.length > 0
    ? last6.reduce((s, m) => s + m.totalExpenses, 0) / last6.length - trendSlope * (lastX / 2)
    : 0;

  // Projection targets by horizon
  let projected = 0;
  let rangeLow = 0;
  let rangeHigh = 0;
  let horizonLabel = '';

  if (horizon === 'monthEnd') {
    horizonLabel = `By end of ${dayjs(month + '-01').format('MMM')}`;
    if (isCurrentMonth) {
      const mtd = summary.totalExpenses;
      const dailyRate = mtd / daysElapsed;
      projected = Math.round(dailyRate * daysInMonth);
    } else {
      projected = Math.round(summary.totalExpenses);
    }
    rangeLow = Math.round(projected * 0.9);
    rangeHigh = Math.round(projected * 1.15);
  } else if (horizon === 'nextMonth') {
    horizonLabel = `Next month (${dayjs(month + '-01').add(1, 'month').format('MMM YY')})`;
    projected = Math.round(intercept + trendSlope * (lastX + 1));
    rangeLow = Math.round(Math.min(baselineMean * 0.9, projected * 0.9));
    rangeHigh = Math.round(Math.max(baselineMean * 1.1, projected * 1.15));
  } else {
    horizonLabel = 'Next 3 months';
    const p1 = intercept + trendSlope * (lastX + 1);
    const p2 = intercept + trendSlope * (lastX + 2);
    const p3 = intercept + trendSlope * (lastX + 3);
    projected = Math.round(p1 + p2 + p3);
    rangeLow = Math.round(baselineMean * 3 * 0.9);
    rangeHigh = Math.round(baselineMean * 3 * 1.15);
  }

  const deltaVsBaseline = baselineLast > 0
    ? Math.round(((projected - baselineLast) / baselineLast) * 100)
    : 0;

  // Per-category projection for current-month-end horizon
  const categoryForecasts = useMemo(() => {
    if (horizon !== 'monthEnd' || !isCurrentMonth) {
      // Trend-based projection for non-current months
      return summary.byCategory.slice(0, 6).map(cat => ({
        category: cat.category,
        projected: Math.round(cat.total * (1 + trendSlope / (baselineMean || 1))),
        mtd: cat.total,
      }));
    }
    const dailyByCat = {};
    summary.byCategory.forEach(c => {
      dailyByCat[c.category] = c.total / daysElapsed;
    });
    return summary.byCategory
      .slice(0, 6)
      .map(c => ({
        category: c.category,
        mtd: c.total,
        projected: Math.round((dailyByCat[c.category] || 0) * daysInMonth),
      }));
  }, [summary.byCategory, daysElapsed, daysInMonth, trendSlope, baselineMean, horizon, isCurrentMonth]);

  // Percent of month elapsed (for progress ring)
  const monthProgress = isCurrentMonth && horizon === 'monthEnd'
    ? Math.round((daysElapsed / daysInMonth) * 100)
    : 100;

  // "On track" vs baseline
  const onTrack = projected <= baselineLast * 1.05;
  const statusColor = onTrack ? theme.colors.income : deltaVsBaseline > 15 ? theme.colors.expense : theme.colors.warning;
  const statusLabel = onTrack
    ? 'On track'
    : deltaVsBaseline > 15 ? 'Trending high' : 'Slightly over';

  const horizonOpts = [
    { key: 'monthEnd', label: 'Month end', icon: 'flag-outline' },
    { key: 'nextMonth', label: 'Next month', icon: 'calendar-outline' },
    { key: 'quarter', label: 'Quarter', icon: 'layers-outline' },
  ];

  return (
    <View style={styles.predictorCard}>
      <View style={styles.compareHeader}>
        <View>
          <Text style={styles.compareTitle}>Predictor</Text>
          <Text style={styles.compareSub}>Forecast based on last {last6.length} months</Text>
        </View>
        <View style={[styles.compareIconWrap, { backgroundColor: '#8B5CF615' }]}>
          <Ionicons name="sparkles" size={18} color="#8B5CF6" />
        </View>
      </View>

      <View style={{ marginTop: 14 }}>
        <SegmentedControl
          options={horizonOpts}
          value={horizon}
          onChange={setHorizon}
          accent="#8B5CF6"
        />
      </View>

      {/* Hero projection */}
      <View style={styles.predHero}>
        <View style={{ flex: 1 }}>
          <Text style={styles.predLabel}>{horizonLabel}</Text>
          <Text style={styles.predValue}>{formatINR(projected)}</Text>
          <View style={styles.predRange}>
            <Text style={styles.predRangeText}>
              range {formatINR(rangeLow)} – {formatINR(rangeHigh)}
            </Text>
          </View>
          <View style={[styles.statusChip, { backgroundColor: statusColor + '15' }]}>
            <Ionicons name={onTrack ? 'checkmark-circle' : 'alert-circle'} size={13} color={statusColor} />
            <Text style={[styles.statusChipText, { color: statusColor }]}>
              {statusLabel}{deltaVsBaseline !== 0 ? ` · ${deltaVsBaseline > 0 ? '+' : ''}${deltaVsBaseline}% vs last month` : ''}
            </Text>
          </View>
        </View>

        {horizon === 'monthEnd' && isCurrentMonth && (
          <View style={styles.predRing}>
            <View style={styles.predRingTrack} />
            <View style={[styles.predRingFill, {
              transform: [{ rotate: `${Math.min(monthProgress, 100) * 3.6}deg` }],
              borderLeftColor: 'transparent',
              borderBottomColor: monthProgress > 50 ? '#8B5CF6' : 'transparent',
            }]} />
            <View style={styles.predRingCenter}>
              <Text style={styles.predRingPct}>{monthProgress}%</Text>
              <Text style={styles.predRingLabel}>{daysElapsed}/{daysInMonth}d</Text>
            </View>
          </View>
        )}
      </View>

      {/* Per-category forecast */}
      {categoryForecasts.length > 0 && (
        <>
          <View style={styles.predCatHeader}>
            <Text style={styles.predCatTitle}>By Category</Text>
            <CategoryFilter
              value={categoryFilter}
              onChange={setCategoryFilter}
              forecasts={categoryForecasts}
            />
          </View>

          {categoryForecasts
            .filter(f => categoryFilter === 'all' || f.category === categoryFilter)
            .map(f => {
              const info = getCategoryById(f.category);
              const color = info?.color || '#666';
              const pctOfProjected = projected > 0 ? Math.round((f.projected / projected) * 100) : 0;
              return (
                <View key={f.category} style={styles.predCatRow}>
                  <View style={[styles.predCatIcon, { backgroundColor: color + '20' }]}>
                    <Ionicons name={info?.icon || 'ellipse'} size={14} color={color} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.predCatName}>{info?.label || f.category}</Text>
                    <View style={styles.predCatBarBg}>
                      <View style={[styles.predCatBarFill, { width: `${pctOfProjected}%`, backgroundColor: color }]} />
                    </View>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={styles.predCatAmt}>{formatINR(f.projected)}</Text>
                    <Text style={styles.predCatHint}>{pctOfProjected}% of total</Text>
                  </View>
                </View>
              );
            })}
        </>
      )}
    </View>
  );
}

function CategoryFilter({ value, onChange, forecasts }) {
  // Horizontal scroll of category pills + "All" pill at the start.
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
      <FilterPill label="All" selected={value === 'all'} onPress={() => onChange('all')} />
      {forecasts.map(f => {
        const info = getCategoryById(f.category);
        return (
          <FilterPill
            key={f.category}
            label={info?.label || f.category}
            icon={info?.icon}
            color={info?.color}
            selected={value === f.category}
            onPress={() => onChange(f.category)}
          />
        );
      })}
    </ScrollView>
  );
}

// ─────────────────────────────────────────────────────────
// BUDGETS CARD — set monthly limits per category, see progress
// ─────────────────────────────────────────────────────────
function BudgetsCard({ summary, budgets, month, onChange }) {
  const [editingCategory, setEditingCategory] = useState(null);
  const [limitInput, setLimitInput] = useState('');

  const daysInMonth = dayjs(month + '-01').daysInMonth();
  const isCurrentMonth = month === currentMonth();
  const daysElapsed = isCurrentMonth
    ? Math.min(daysInMonth, dayjs().date())
    : daysInMonth;

  const rows = useMemo(() =>
    buildBudgetRows({
      budgets,
      spendByCategory: summary?.byCategory || [],
      daysElapsed,
      daysInMonth,
    }),
    [budgets, summary, daysElapsed, daysInMonth]
  );

  // Merge in any categories that have spend but no budget set (so user can add one).
  const withUnset = useMemo(() => {
    const seen = new Set(rows.map(r => r.category));
    const extras = (summary?.byCategory || [])
      .filter(c => !seen.has(c.category))
      .slice(0, 4)
      .map(c => ({
        category: c.category,
        limit: 0,
        spent: c.total,
        status: 'unset',
        percent: 0,
        paceRatio: 0,
        projected: 0,
        color: '#4B5563',
      }));
    return [...rows, ...extras];
  }, [rows, summary]);

  const openEdit = (category, currentLimit) => {
    setEditingCategory(category);
    setLimitInput(currentLimit > 0 ? String(currentLimit) : '');
  };

  const saveLimit = async () => {
    const cat = editingCategory;
    const n = parseFloat(String(limitInput).replace(/,/g, ''));
    if (!cat) return;
    try {
      await setBudget(cat, Number.isFinite(n) && n > 0 ? n : 0);
      setEditingCategory(null);
      setLimitInput('');
      onChange?.();
    } catch (e) {
      Alert.alert('Could not save', e?.message || String(e));
    }
  };

  const overCount = rows.filter(r => r.status === 'over').length;
  const warningCount = rows.filter(r => r.status === 'warning').length;

  return (
    <View style={styles.compareCard}>
      <View style={styles.compareHeader}>
        <View>
          <Text style={styles.compareTitle}>Budgets</Text>
          <Text style={styles.compareSub}>
            {rows.length === 0 ? 'Tap a category to set a monthly limit' :
              overCount > 0 ? `${overCount} over · ${warningCount} trending high`
              : warningCount > 0 ? `${warningCount} trending high`
              : 'All on track'}
          </Text>
        </View>
        <View style={[styles.compareIconWrap, { backgroundColor: (overCount > 0 ? theme.colors.expense : warningCount > 0 ? theme.colors.warning : theme.colors.income) + '15' }]}>
          <Ionicons name="speedometer" size={18} color={overCount > 0 ? theme.colors.expense : warningCount > 0 ? theme.colors.warning : theme.colors.income} />
        </View>
      </View>

      {withUnset.length === 0 ? (
        <View style={{ paddingVertical: 16 }}>
          <Text style={styles.emptyText}>No expense data yet — add a few transactions to set budgets.</Text>
        </View>
      ) : (
        <View style={{ marginTop: 12 }}>
          {withUnset.map(r => {
            const info = getCategoryById(r.category);
            const pct = r.limit > 0 ? Math.min(100, r.percent) : 0;
            return (
              <TouchableOpacity
                key={r.category}
                onPress={() => openEdit(r.category, r.limit)}
                activeOpacity={0.7}
                style={styles.budgetRow}
              >
                <View style={[styles.budgetIcon, { backgroundColor: (info?.color || '#666') + '20' }]}>
                  <Ionicons name={info?.icon || 'ellipse'} size={14} color={info?.color || '#666'} />
                </View>
                <View style={{ flex: 1, marginLeft: 10 }}>
                  <View style={styles.budgetTopRow}>
                    <Text style={styles.budgetLabel}>{info?.label || r.category}</Text>
                    <Text style={[styles.budgetStatus, { color: r.color }]}>
                      {r.status === 'unset' ? 'set limit' : `${r.percent}%`}
                    </Text>
                  </View>
                  <View style={styles.budgetBarBg}>
                    <View style={[styles.budgetBarFill, {
                      width: `${pct}%`,
                      backgroundColor: r.color,
                    }]} />
                  </View>
                  <View style={styles.budgetBottomRow}>
                    <Text style={styles.budgetAmount}>
                      {formatINR(r.spent)}{r.limit > 0 ? ` / ${formatINR(r.limit)}` : ''}
                    </Text>
                    {r.status !== 'unset' && r.status !== 'excellent' && r.projected > 0 && (
                      <Text style={styles.budgetProjected}>
                        proj {formatINR(r.projected)}
                      </Text>
                    )}
                  </View>
                </View>
              </TouchableOpacity>
            );
          })}
        </View>
      )}

      {/* Simple edit modal */}
      <Modal
        visible={editingCategory !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setEditingCategory(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.budgetModal}>
            <Text style={styles.budgetModalTitle}>
              Monthly limit · {getCategoryById(editingCategory)?.label || editingCategory}
            </Text>
            <Text style={styles.budgetModalHint}>Enter amount in ₹ (leave blank to remove)</Text>
            <TextInput
              value={limitInput}
              onChangeText={setLimitInput}
              placeholder="e.g. 5000"
              placeholderTextColor={theme.colors.textMuted}
              keyboardType="numeric"
              style={styles.budgetModalInput}
              autoFocus
            />
            <View style={styles.budgetModalBtns}>
              <TouchableOpacity onPress={() => setEditingCategory(null)}>
                <Text style={styles.budgetModalCancel}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={saveLimit} style={styles.budgetModalSave}>
                <Text style={styles.budgetModalSaveText}>Save</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

// ─────────────────────────────────────────────────────────
// SUBSCRIPTIONS CARD — auto-detects recurring charges
// ─────────────────────────────────────────────────────────
function SubscriptionsCard({ transactions }) {
  const subs = useMemo(() => detectSubscriptions(transactions || [], {
    today: new Date().toISOString().slice(0, 10),
    windowDays: 120,
  }), [transactions]);
  const total = monthlyTotal(subs);

  return (
    <View style={styles.compareCard}>
      <View style={styles.compareHeader}>
        <View>
          <Text style={styles.compareTitle}>Subscriptions</Text>
          <Text style={styles.compareSub}>
            {subs.length === 0 ? 'No recurring charges detected yet' :
              `${subs.length} recurring · ${formatINR(total)}/mo total`}
          </Text>
        </View>
        <View style={[styles.compareIconWrap, { backgroundColor: '#EC489915' }]}>
          <Ionicons name="repeat" size={18} color="#EC4899" />
        </View>
      </View>

      {subs.length === 0 ? (
        <View style={{ paddingTop: 12 }}>
          <Text style={styles.emptyText}>
            Paisa looks at the last 4 months and flags merchants you pay at regular intervals (weekly / monthly / quarterly).
          </Text>
        </View>
      ) : (
        <View style={{ marginTop: 12 }}>
          {subs.slice(0, 8).map(s => {
            const info = getCategoryById(s.category);
            const dueLabel = s.daysUntilNext < 0
              ? `overdue by ${Math.abs(s.daysUntilNext)}d`
              : s.daysUntilNext === 0
              ? 'due today'
              : `in ${s.daysUntilNext}d`;
            return (
              <View key={s.key} style={styles.subRow}>
                <View style={[styles.subIcon, { backgroundColor: (info?.color || '#8B5CF6') + '20' }]}>
                  <Ionicons name={info?.icon || 'repeat'} size={14} color={info?.color || '#8B5CF6'} />
                </View>
                <View style={{ flex: 1, marginLeft: 10 }}>
                  <Text style={styles.subName} numberOfLines={1}>{s.displayName}</Text>
                  <Text style={styles.subMeta}>
                    {s.cadence} · {s.occurrences}x · next {dayjs(s.nextDue).format('D MMM')} · {dueLabel}
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={styles.subAmount}>{formatINR(s.amount)}</Text>
                  <Text style={styles.subMonthly}>
                    {s.cadence !== 'monthly' ? `≈${formatINR(s.monthlyEquivalent)}/mo` : 'per month'}
                  </Text>
                </View>
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}

function FilterPill({ label, icon, color, selected, onPress }) {
  const tone = color || theme.colors.accent;
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.7}
      style={[
        styles.filterPill,
        selected && { backgroundColor: tone + '20', borderColor: tone + '60' },
      ]}
    >
      {icon && <Ionicons name={icon} size={11} color={selected ? tone : theme.colors.textMuted} style={{ marginRight: 4 }} />}
      <Text style={[styles.filterPillText, selected && { color: tone, fontWeight: '800' }]}>
        {label}
      </Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.bg },

  headerBg: { position: 'absolute', top: 0, left: 0, right: 0, height: 200, overflow: 'hidden' },
  glow1: { position: 'absolute', top: -80, left: -40, width: 220, height: 180, borderRadius: 100, backgroundColor: '#8B5CF608' },
  glow2: { position: 'absolute', top: -40, right: -60, width: 200, height: 160, borderRadius: 100, backgroundColor: theme.colors.accent + '06' },

  header: { paddingHorizontal: 20, paddingTop: 60, paddingBottom: 4 },
  title: { color: theme.colors.textPrimary, fontSize: 32, fontWeight: '900', letterSpacing: -0.5 },
  subtitle: { color: theme.colors.textMuted, fontSize: 15, marginTop: 2 },

  // Hero card with savings ring
  heroCard: {
    backgroundColor: theme.colors.card, borderRadius: 22, padding: 20,
    marginHorizontal: 16, marginTop: 12, borderWidth: 1, borderColor: theme.colors.border + '30',
  },
  heroRow: { flexDirection: 'row', alignItems: 'center' },
  ringWrap: { marginRight: 20 },
  ringOuter: {
    width: 90, height: 90, borderRadius: 45, borderWidth: 4,
    justifyContent: 'center', alignItems: 'center',
  },
  ringFill: {
    position: 'absolute', width: 90, height: 90, borderRadius: 45, borderWidth: 4,
  },
  ringInner: {
    width: 72, height: 72, borderRadius: 36, backgroundColor: theme.colors.card,
    justifyContent: 'center', alignItems: 'center',
  },
  ringPct: { fontSize: 26, fontWeight: '900' },
  ringLabel: { color: theme.colors.textMuted, fontSize: 12, fontWeight: '700', marginTop: -2 },

  heroMetrics: { flex: 1 },
  heroMetricRow: { flexDirection: 'row', alignItems: 'center', marginVertical: 3 },
  metricDot: { width: 6, height: 6, borderRadius: 3, marginRight: 8 },
  metricLabel: { flex: 1, color: theme.colors.textSecond, fontSize: 15, fontWeight: '600' },
  metricValue: { fontSize: 16, fontWeight: '900' },
  heroMetricDivider: { height: 1, backgroundColor: theme.colors.border + '30', marginVertical: 4 },

  compareBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 6,
    borderRadius: 10, marginTop: 14,
  },
  compareText: { fontSize: 12, fontWeight: '700' },

  // Quick stats
  quickRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, marginTop: 14 },
  quickCard: {
    flex: 1, backgroundColor: theme.colors.card, borderRadius: 16,
    padding: 12, alignItems: 'center', borderWidth: 1, borderColor: theme.colors.border + '20',
  },
  quickValue: { color: theme.colors.textPrimary, fontSize: 16, fontWeight: '900', marginTop: 6 },
  quickLabel: { color: theme.colors.textMuted, fontSize: 10, fontWeight: '700', letterSpacing: 1, marginTop: 3 },

  // Charts
  chartCard: {
    backgroundColor: theme.colors.card, borderRadius: 22, padding: 20,
    marginHorizontal: 16, marginTop: 16, overflow: 'hidden',
    borderWidth: 1, borderColor: theme.colors.border + '20',
  },
  chartHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 14 },
  chartTitle: { color: theme.colors.textPrimary, fontSize: 19, fontWeight: '800' },
  chartSub: { color: theme.colors.textMuted, fontSize: 13, marginTop: 2 },
  legendRow2: { flexDirection: 'row', gap: 10 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  lDot: { width: 8, height: 8, borderRadius: 4 },
  lText: { color: theme.colors.textMuted, fontSize: 10, fontWeight: '700' },

  badge: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8,
  },
  badgeText: { fontSize: 11, fontWeight: '700' },

  // Donut
  donutArea: { alignItems: 'center', marginVertical: 16 },
  donutAmount: { color: theme.colors.textPrimary, fontWeight: '900', fontSize: 18 },
  donutLabel: { color: theme.colors.textMuted, fontSize: 9, fontWeight: '700', letterSpacing: 1.5, marginTop: 2 },

  stackBar: { flexDirection: 'row', height: 6, borderRadius: 3, overflow: 'hidden', gap: 2, marginBottom: 16 },

  // Category rows
  catRow: {
    flexDirection: 'row', alignItems: 'center', paddingVertical: 10,
    borderBottomWidth: 1, borderBottomColor: theme.colors.border + '15',
  },
  catRank: { color: theme.colors.textMuted, fontSize: 11, fontWeight: '800', width: 18, textAlign: 'center' },
  catIcon: { width: 32, height: 32, borderRadius: 10, justifyContent: 'center', alignItems: 'center', marginHorizontal: 10 },
  catName: { color: theme.colors.textPrimary, fontSize: 15, fontWeight: '700' },
  catBarBg: { height: 3, backgroundColor: theme.colors.border + '20', borderRadius: 2, marginTop: 5, width: '80%', overflow: 'hidden' },
  catBarFill: { height: '100%', borderRadius: 2 },
  catRight: { alignItems: 'flex-end', marginLeft: 8 },
  catAmount: { color: theme.colors.textSecond, fontSize: 15, fontWeight: '800' },
  catPct: { fontSize: 13, fontWeight: '900', marginTop: 2 },

  // Section containers (insights still uses this)
  section: { marginTop: 20, paddingHorizontal: 16 },
  sectionTitle: { color: theme.colors.textMuted, fontSize: 11, fontWeight: '800', letterSpacing: 2, marginBottom: 12 },

  // ── Compare card ─────────────────────────────
  compareCard: {
    backgroundColor: theme.colors.card, borderRadius: 22, padding: 20,
    marginHorizontal: 16, marginTop: 20,
    borderWidth: 1, borderColor: theme.colors.border + '20',
  },
  compareHeader: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    marginBottom: 2,
  },
  compareTitle: { color: theme.colors.textPrimary, fontSize: 19, fontWeight: '800' },
  compareSub: { color: theme.colors.textMuted, fontSize: 12, marginTop: 2 },
  compareIconWrap: {
    width: 36, height: 36, borderRadius: 12,
    backgroundColor: theme.colors.accent + '15',
    justifyContent: 'center', alignItems: 'center',
  },

  selectorRow: {
    flexDirection: 'row', alignItems: 'center',
    gap: 10, marginTop: 16,
  },
  selectorCard: {
    flex: 1,
    backgroundColor: theme.colors.cardAlt,
    borderRadius: 14,
    padding: 10,
    borderWidth: 1,
  },
  selectorHeader: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  sideDot: {
    width: 18, height: 18, borderRadius: 9,
    justifyContent: 'center', alignItems: 'center',
  },
  sideDotText: { color: '#fff', fontSize: 10, fontWeight: '900' },
  selectorAccent: { fontSize: 11, fontWeight: '800', letterSpacing: 0.3, flex: 1 },
  selectorBody: {
    flexDirection: 'row', alignItems: 'center',
    marginTop: 6, justifyContent: 'space-between',
  },
  selectorNav: {
    width: 26, height: 26, borderRadius: 8,
    backgroundColor: theme.colors.bg,
    justifyContent: 'center', alignItems: 'center',
  },
  selectorNavDisabled: { opacity: 0.3 },
  selectorStats: { alignItems: 'center', flex: 1 },
  selectorAmount: { fontSize: 15, fontWeight: '900' },
  selectorHint: { color: theme.colors.textMuted, fontSize: 9, fontWeight: '700', letterSpacing: 1, marginTop: 1 },

  swapBtn: {
    width: 32, height: 32, borderRadius: 10,
    backgroundColor: theme.colors.bg,
    justifyContent: 'center', alignItems: 'center',
    borderWidth: 1, borderColor: theme.colors.border + '40',
  },

  // Metric duo
  duoRow: { flexDirection: 'row', alignItems: 'center' },
  duoCell: { flex: 1, alignItems: 'center' },
  duoLabel: { color: theme.colors.textMuted, fontSize: 11, fontWeight: '700', letterSpacing: 0.5 },
  duoValue: { fontSize: 22, fontWeight: '900', marginTop: 4 },
  duoArrow: { paddingHorizontal: 12 },
  deltaChip: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    alignSelf: 'center', paddingHorizontal: 10, paddingVertical: 5,
    borderRadius: 10, marginTop: 12,
  },
  deltaText: { fontSize: 11, fontWeight: '800', letterSpacing: 0.3 },

  // Category compare
  catHeaderRow: {
    flexDirection: 'row', alignItems: 'center',
    paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: theme.colors.border + '20',
    marginBottom: 4,
  },
  catColHead: { color: theme.colors.textMuted, fontSize: 10, fontWeight: '800', letterSpacing: 0.8, width: 56, textAlign: 'center' },
  catCmpRow: {
    flexDirection: 'row', alignItems: 'center',
    paddingVertical: 9,
  },
  catMiniIcon: { width: 22, height: 22, borderRadius: 7, justifyContent: 'center', alignItems: 'center' },
  catCmpName: { color: theme.colors.textPrimary, fontSize: 13, fontWeight: '600' },
  catCmpVal: { fontSize: 12, fontWeight: '800', width: 56, textAlign: 'center' },
  catDeltaChip: {
    flexDirection: 'row', alignItems: 'center', gap: 2,
    width: 62, paddingVertical: 4, borderRadius: 7, justifyContent: 'center',
  },
  catDeltaText: { fontSize: 10, fontWeight: '800' },
  emptyText: { color: theme.colors.textMuted, fontSize: 13, textAlign: 'center', paddingVertical: 12 },

  // ── Predictor card ───────────────────────────
  predictorCard: {
    backgroundColor: theme.colors.card, borderRadius: 22, padding: 20,
    marginHorizontal: 16, marginTop: 16,
    borderWidth: 1, borderColor: theme.colors.border + '20',
  },
  predHero: {
    flexDirection: 'row', alignItems: 'center',
    marginTop: 16, gap: 16,
  },
  predLabel: { color: theme.colors.textMuted, fontSize: 11, fontWeight: '800', letterSpacing: 0.6 },
  predValue: { color: '#8B5CF6', fontSize: 30, fontWeight: '900', marginTop: 4, letterSpacing: -0.5 },
  predRange: { marginTop: 4 },
  predRangeText: { color: theme.colors.textSecond, fontSize: 11, fontWeight: '600' },
  statusChip: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    alignSelf: 'flex-start', paddingHorizontal: 9, paddingVertical: 5,
    borderRadius: 9, marginTop: 10,
  },
  statusChipText: { fontSize: 11, fontWeight: '800' },

  predRing: {
    width: 80, height: 80,
    justifyContent: 'center', alignItems: 'center',
  },
  predRingTrack: {
    position: 'absolute', width: 80, height: 80, borderRadius: 40,
    borderWidth: 4, borderColor: '#8B5CF620',
  },
  predRingFill: {
    position: 'absolute', width: 80, height: 80, borderRadius: 40,
    borderWidth: 4, borderColor: '#8B5CF6',
  },
  predRingCenter: {
    width: 62, height: 62, borderRadius: 31,
    backgroundColor: theme.colors.card,
    justifyContent: 'center', alignItems: 'center',
  },
  predRingPct: { color: '#8B5CF6', fontSize: 16, fontWeight: '900' },
  predRingLabel: { color: theme.colors.textMuted, fontSize: 9, fontWeight: '700' },

  predCatHeader: {
    marginTop: 18, marginBottom: 10,
    paddingTop: 14,
    borderTopWidth: 1, borderTopColor: theme.colors.border + '20',
  },
  predCatTitle: { color: theme.colors.textPrimary, fontSize: 13, fontWeight: '800', marginBottom: 10, letterSpacing: 0.3 },
  predCatRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, gap: 10 },
  predCatIcon: { width: 28, height: 28, borderRadius: 9, justifyContent: 'center', alignItems: 'center' },
  predCatName: { color: theme.colors.textPrimary, fontSize: 13, fontWeight: '700' },
  predCatBarBg: { height: 3, backgroundColor: theme.colors.border + '30', borderRadius: 2, marginTop: 4, overflow: 'hidden' },
  predCatBarFill: { height: '100%', borderRadius: 2 },
  predCatAmt: { color: theme.colors.textPrimary, fontSize: 13, fontWeight: '900' },
  predCatHint: { color: theme.colors.textMuted, fontSize: 10, fontWeight: '600', marginTop: 1 },

  filterPill: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: 10, paddingVertical: 5,
    backgroundColor: theme.colors.bg,
    borderRadius: 8,
    borderWidth: 1, borderColor: theme.colors.border + '40',
  },
  filterPillText: { color: theme.colors.textSecond, fontSize: 11, fontWeight: '700' },

  // ── Budgets ─────────────────────────────────
  budgetRow: {
    flexDirection: 'row', alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1, borderBottomColor: theme.colors.border + '15',
  },
  budgetIcon: { width: 30, height: 30, borderRadius: 9, justifyContent: 'center', alignItems: 'center' },
  budgetTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  budgetLabel: { color: theme.colors.textPrimary, fontSize: 13, fontWeight: '700' },
  budgetStatus: { fontSize: 12, fontWeight: '900' },
  budgetBarBg: {
    height: 6, backgroundColor: theme.colors.border + '30',
    borderRadius: 3, marginTop: 4, overflow: 'hidden',
  },
  budgetBarFill: { height: '100%', borderRadius: 3 },
  budgetBottomRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    marginTop: 4,
  },
  budgetAmount: { color: theme.colors.textSecond, fontSize: 11, fontWeight: '700' },
  budgetProjected: { color: theme.colors.textMuted, fontSize: 10, fontWeight: '600', fontStyle: 'italic' },

  modalBackdrop: {
    flex: 1, backgroundColor: '#000000AA',
    justifyContent: 'center', alignItems: 'center', padding: 20,
  },
  budgetModal: {
    width: '100%', maxWidth: 340,
    backgroundColor: theme.colors.card, borderRadius: 18, padding: 20,
    borderWidth: 1, borderColor: theme.colors.border + '60',
  },
  budgetModalTitle: { color: theme.colors.textPrimary, fontSize: 15, fontWeight: '800' },
  budgetModalHint: { color: theme.colors.textMuted, fontSize: 11, marginTop: 4 },
  budgetModalInput: {
    backgroundColor: theme.colors.bg, color: theme.colors.textPrimary,
    borderRadius: 10, padding: 12, fontSize: 16, fontWeight: '700',
    marginTop: 12, borderWidth: 1, borderColor: theme.colors.border,
  },
  budgetModalBtns: {
    flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center',
    gap: 16, marginTop: 14,
  },
  budgetModalCancel: { color: theme.colors.textMuted, fontSize: 13, fontWeight: '700' },
  budgetModalSave: {
    backgroundColor: theme.colors.accent,
    paddingHorizontal: 16, paddingVertical: 8, borderRadius: 10,
  },
  budgetModalSaveText: { color: '#fff', fontSize: 13, fontWeight: '800' },

  // ── Subscriptions ───────────────────────────
  subRow: {
    flexDirection: 'row', alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1, borderBottomColor: theme.colors.border + '15',
  },
  subIcon: { width: 32, height: 32, borderRadius: 10, justifyContent: 'center', alignItems: 'center' },
  subName: { color: theme.colors.textPrimary, fontSize: 13, fontWeight: '800' },
  subMeta: { color: theme.colors.textMuted, fontSize: 11, marginTop: 2 },
  subAmount: { color: theme.colors.textPrimary, fontSize: 13, fontWeight: '900' },
  subMonthly: { color: theme.colors.textMuted, fontSize: 10, fontWeight: '600', marginTop: 1 },

  // Insights
  insightCard: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: theme.colors.card, borderRadius: 16, padding: 14, marginBottom: 10,
    borderWidth: 1, borderColor: theme.colors.border + '20',
  },
  insightIcon: { width: 38, height: 38, borderRadius: 12, justifyContent: 'center', alignItems: 'center' },
  insightText: { flex: 1, color: theme.colors.textPrimary, fontSize: 13, lineHeight: 19 },
});
