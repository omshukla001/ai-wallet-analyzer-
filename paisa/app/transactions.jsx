import { useState, useCallback } from 'react';
import {
  View, Text, ScrollView, TextInput, TouchableOpacity, Alert,
  RefreshControl, StyleSheet, Dimensions,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../constants/theme';
import { getTransactions, getMonthSummary, deleteTransaction } from '../db/database';
import { currentMonth, formatINR, formatDate } from '../utils/formatters';
import { getCategoryById } from '../utils/categories';
import TransactionCard from '../components/TransactionCard';
import MonthPicker from '../components/MonthPicker';
import { shareTransactionsCSV } from '../utils/exportCsv';
import dayjs from 'dayjs';

const { width } = Dimensions.get('window');

export default function Transactions() {
  const [month, setMonth] = useState(currentMonth());
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [transactions, setTransactions] = useState([]);
  const [summary, setSummary] = useState(null);
  const [refreshing, setRefreshing] = useState(false);

  const loadData = useCallback(async () => {
    const txns = await getTransactions({ month, type: filter, search });
    const sum = await getMonthSummary(month);
    setTransactions(txns);
    setSummary(sum);
  }, [month, filter, search]);

  useFocusEffect(useCallback(() => { loadData(); }, [loadData]));

  const onRefresh = async () => {
    setRefreshing(true);
    await loadData();
    setRefreshing(false);
  };

  const handleDelete = (txn) => {
    Alert.alert(
      'Delete Transaction',
      `Delete this ${txn.type} of ${formatINR(txn.amount)}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: async () => { await deleteTransaction(txn.id); loadData(); } },
      ]
    );
  };

  // Group by date
  const grouped = {};
  transactions.forEach(t => {
    const key = t.date;
    if (!grouped[key]) grouped[key] = { txns: [], income: 0, expense: 0 };
    grouped[key].txns.push(t);
    if (t.type === 'income') grouped[key].income += t.amount;
    else grouped[key].expense += t.amount;
  });

  const savingsRate = summary && summary.totalIncome > 0
    ? Math.round(((summary.totalIncome - summary.totalExpenses) / summary.totalIncome) * 100) : 0;

  const topCategory = summary?.byCategory?.[0];
  const topCatInfo = topCategory ? getCategoryById(topCategory.category) : null;

  const filters = [
    { key: 'all', label: 'All', icon: 'layers-outline', color: theme.colors.accent },
    { key: 'income', label: 'Income', icon: 'arrow-up-circle-outline', color: theme.colors.income },
    { key: 'expense', label: 'Expense', icon: 'arrow-down-circle-outline', color: theme.colors.expense },
  ];

  return (
    <View style={styles.container}>
      {/* Header with gradient background */}
      <View style={styles.headerBg}>
        <View style={styles.headerGlow1} />
        <View style={styles.headerGlow2} />
      </View>

      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Transactions</Text>
          <Text style={styles.subtitle}>{dayjs(month + '-01').format('MMMM YYYY')}</Text>
        </View>
        <TouchableOpacity
          onPress={async () => {
            if (!transactions || transactions.length === 0) {
              Alert.alert('Nothing to export', 'No transactions for this view.');
              return;
            }
            try {
              const filename = `paisa-${month}.csv`;
              await shareTransactionsCSV(transactions, { filename });
            } catch (e) {
              Alert.alert('Export failed', e?.message || String(e));
            }
          }}
          style={styles.exportBtn}
          hitSlop={8}
        >
          <Ionicons name="share-outline" size={18} color={theme.colors.accent} />
        </TouchableOpacity>
      </View>

      {/* Summary Cards */}
      {summary && (
        <View style={styles.summaryRow}>
          <View style={[styles.summaryCard, { borderColor: theme.colors.income + '25' }]}>
            <View style={[styles.summaryIconWrap, { backgroundColor: theme.colors.income + '15' }]}>
              <Ionicons name="trending-up" size={16} color={theme.colors.income} />
            </View>
            <Text style={styles.summaryLabel}>INCOME</Text>
            <Text style={[styles.summaryAmount, { color: theme.colors.income }]}>
              {formatINR(summary.totalIncome)}
            </Text>
          </View>
          <View style={[styles.summaryCard, { borderColor: theme.colors.expense + '25' }]}>
            <View style={[styles.summaryIconWrap, { backgroundColor: theme.colors.expense + '15' }]}>
              <Ionicons name="trending-down" size={16} color={theme.colors.expense} />
            </View>
            <Text style={styles.summaryLabel}>SPENT</Text>
            <Text style={[styles.summaryAmount, { color: theme.colors.expense }]}>
              {formatINR(summary.totalExpenses)}
            </Text>
          </View>
          <View style={[styles.summaryCard, { borderColor: theme.colors.accent + '25' }]}>
            <View style={[styles.summaryIconWrap, { backgroundColor: theme.colors.accent + '15' }]}>
              <Ionicons name="shield-checkmark" size={16} color={theme.colors.accent} />
            </View>
            <Text style={styles.summaryLabel}>SAVED</Text>
            <Text style={[styles.summaryAmount, { color: theme.colors.accent }]}>
              {savingsRate}%
            </Text>
          </View>
        </View>
      )}

      {/* Top spending category chip */}
      {topCatInfo && topCategory && (
        <View style={styles.topCatWrap}>
          <View style={[styles.topCatChip, { backgroundColor: topCatInfo.color + '12', borderColor: topCatInfo.color + '25' }]}>
            <Ionicons name={topCatInfo.icon} size={14} color={topCatInfo.color} />
            <Text style={[styles.topCatText, { color: topCatInfo.color }]}>
              Top: {topCatInfo.label} ({formatINR(topCategory.total)})
            </Text>
          </View>
        </View>
      )}

      <MonthPicker month={month} onChange={setMonth} />

      {/* Filters */}
      <View style={styles.filtersRow}>
        {filters.map(f => {
          const active = filter === f.key;
          const count = f.key === 'all' ? transactions.length
            : transactions.filter(t => t.type === f.key).length;
          return (
            <TouchableOpacity
              key={f.key}
              style={[styles.filterBtn, active && { backgroundColor: f.color + '15', borderColor: f.color + '40' }]}
              onPress={() => setFilter(f.key)}
            >
              <Ionicons name={active ? f.icon.replace('-outline', '') : f.icon} size={16} color={active ? f.color : theme.colors.textMuted} />
              <Text style={[styles.filterText, active && { color: f.color }]}>{f.label}</Text>
              <View style={[styles.filterCount, active && { backgroundColor: f.color + '25' }]}>
                <Text style={[styles.filterCountText, active && { color: f.color }]}>{count}</Text>
              </View>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Search */}
      <View style={styles.searchWrap}>
        <Ionicons name="search" size={18} color={theme.colors.textMuted} />
        <TextInput
          style={styles.searchInput}
          value={search}
          onChangeText={setSearch}
          placeholder="Search by name, note, category..."
          placeholderTextColor={theme.colors.textMuted}
        />
        {search.length > 0 && (
          <TouchableOpacity onPress={() => setSearch('')}>
            <Ionicons name="close-circle" size={20} color={theme.colors.textMuted} />
          </TouchableOpacity>
        )}
      </View>

      {/* Transaction List */}
      <ScrollView
        style={{ flex: 1 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.colors.accent} />}
        showsVerticalScrollIndicator={false}
      >
        {transactions.length === 0 ? (
          <View style={styles.empty}>
            <View style={styles.emptyCircle}>
              <View style={styles.emptyGlow} />
              <Ionicons name="wallet-outline" size={44} color={theme.colors.textMuted} />
            </View>
            <Text style={styles.emptyTitle}>
              {search ? 'No results found' : 'No transactions yet'}
            </Text>
            <Text style={styles.emptyText}>
              {search ? `Nothing matches "${search}"` : 'Tap the + button to add your first one'}
            </Text>
          </View>
        ) : (
          Object.entries(grouped).map(([date, group]) => {
            const dayTotal = group.expense;
            return (
              <View key={date}>
                {/* Date header */}
                <View style={styles.dateHeader}>
                  <View style={styles.dateLeft}>
                    <View style={styles.dateDot} />
                    <View style={styles.dateLine} />
                  </View>
                  <View style={styles.dateInfo}>
                    <Text style={styles.dateText}>{formatDate(date)}</Text>
                    <Text style={styles.dateCount}>
                      {group.txns.length} txn{group.txns.length > 1 ? 's' : ''}
                    </Text>
                  </View>
                  {dayTotal > 0 && (
                    <View style={styles.dayTotalWrap}>
                      <Text style={styles.dayTotalText}>-{formatINR(dayTotal)}</Text>
                    </View>
                  )}
                </View>

                {/* Transactions for this date */}
                {group.txns.map(t => (
                  <TransactionCard key={t.id} transaction={t} onDelete={handleDelete} />
                ))}
              </View>
            );
          })
        )}
        <View style={{ height: 100 }} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.bg },

  // Header gradient
  headerBg: {
    position: 'absolute', top: 0, left: 0, right: 0, height: 200,
    overflow: 'hidden',
  },
  headerGlow1: {
    position: 'absolute', top: -80, left: -40,
    width: 220, height: 180, borderRadius: 100,
    backgroundColor: theme.colors.accent + '06',
  },
  headerGlow2: {
    position: 'absolute', top: -40, right: -60,
    width: 200, height: 160, borderRadius: 100,
    backgroundColor: '#3B82F606',
  },

  header: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: 20, paddingTop: 60, paddingBottom: 4,
  },
  title: { color: theme.colors.textPrimary, fontSize: 30, fontWeight: '900', letterSpacing: -0.5 },
  subtitle: { color: theme.colors.textMuted, fontSize: 13, fontWeight: '600', marginTop: 2 },
  exportBtn: {
    width: 40, height: 40, borderRadius: 12,
    backgroundColor: theme.colors.accent + '18',
    justifyContent: 'center', alignItems: 'center',
  },

  // Summary cards
  summaryRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, marginTop: 16 },
  summaryCard: {
    flex: 1, backgroundColor: theme.colors.card, borderRadius: 16,
    padding: 12, alignItems: 'center', borderWidth: 1,
  },
  summaryIconWrap: {
    width: 32, height: 32, borderRadius: 10,
    justifyContent: 'center', alignItems: 'center', marginBottom: 6,
  },
  summaryLabel: { color: theme.colors.textMuted, fontSize: 9, fontWeight: '800', letterSpacing: 1.5 },
  summaryAmount: { fontSize: 16, fontWeight: '900', marginTop: 4 },

  // Top category
  topCatWrap: { paddingHorizontal: 16, marginTop: 10 },
  topCatChip: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    alignSelf: 'flex-start', paddingHorizontal: 12, paddingVertical: 6,
    borderRadius: 10, borderWidth: 1,
  },
  topCatText: { fontSize: 12, fontWeight: '700' },

  // Filters
  filtersRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, marginBottom: 10 },
  filterBtn: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 5, paddingVertical: 10, borderRadius: 12,
    backgroundColor: theme.colors.card, borderWidth: 1, borderColor: theme.colors.border + '30',
  },
  filterText: { color: theme.colors.textMuted, fontSize: 12, fontWeight: '800' },
  filterCount: {
    backgroundColor: theme.colors.border + '50', borderRadius: 6,
    paddingHorizontal: 5, paddingVertical: 1,
  },
  filterCountText: { color: theme.colors.textMuted, fontSize: 10, fontWeight: '900' },

  // Search
  searchWrap: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: theme.colors.card, borderRadius: 14,
    marginHorizontal: 16, paddingHorizontal: 14, paddingVertical: 11, marginBottom: 6,
    borderWidth: 1, borderColor: theme.colors.border + '20',
  },
  searchInput: { flex: 1, color: theme.colors.textPrimary, fontSize: 14 },

  // Date headers - timeline style
  dateHeader: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: 20, paddingTop: 18, paddingBottom: 8,
  },
  dateLeft: { alignItems: 'center', width: 20 },
  dateDot: {
    width: 10, height: 10, borderRadius: 5,
    backgroundColor: theme.colors.accent,
    borderWidth: 2, borderColor: theme.colors.accent + '40',
  },
  dateLine: {
    width: 2, height: 16, backgroundColor: theme.colors.border + '30', marginTop: 2,
  },
  dateInfo: { marginLeft: 12, flex: 1 },
  dateText: { color: theme.colors.textPrimary, fontSize: 16, fontWeight: '800' },
  dateCount: { color: theme.colors.textMuted, fontSize: 13, marginTop: 1 },
  dayTotalWrap: {
    backgroundColor: theme.colors.expense + '10', borderRadius: 8,
    paddingHorizontal: 8, paddingVertical: 4,
  },
  dayTotalText: { color: theme.colors.expense, fontSize: 12, fontWeight: '800' },

  // Empty
  empty: { alignItems: 'center', paddingVertical: 60 },
  emptyCircle: {
    width: 90, height: 90, borderRadius: 45,
    backgroundColor: theme.colors.card, justifyContent: 'center', alignItems: 'center',
    marginBottom: 20, borderWidth: 1, borderColor: theme.colors.border + '30',
  },
  emptyGlow: {
    position: 'absolute', width: 90, height: 90, borderRadius: 45,
    backgroundColor: theme.colors.accent + '06',
  },
  emptyTitle: { color: theme.colors.textPrimary, fontSize: 18, fontWeight: '800' },
  emptyText: { color: theme.colors.textMuted, fontSize: 13, marginTop: 6, textAlign: 'center', paddingHorizontal: 40 },
});
