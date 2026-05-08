import { useState, useCallback, useRef, useEffect } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity, TextInput, StyleSheet,
  ActivityIndicator, KeyboardAvoidingView, Platform,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../constants/theme';
import { getLast3MonthsSummary, getMonthSummary } from '../db/database';
import { currentMonth, formatINR } from '../utils/formatters';
import { chatWithCoach, getInvestmentPlan } from '../utils/financeCoach';
import { setKey, getModel, setModel, MODELS, DEFAULT_CHAT_MODEL } from '../utils/ai';
import { getCategoryById } from '../utils/categories';
import SegmentedControl from '../components/SegmentedControl';

export default function Strategy() {
  const scrollRef = useRef(null);
  const [loading, setLoading] = useState(false);
  const [keyInput, setKeyInput] = useState('');
  const [showKeySetup, setShowKeySetup] = useState(false);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [context, setContext] = useState(null);
  const [modelId, setModelId] = useState(DEFAULT_CHAT_MODEL);

  useFocusEffect(useCallback(() => { loadAll(); }, []));

  const loadAll = async () => {
    const [last3, current, m] = await Promise.all([
      getLast3MonthsSummary(),
      getMonthSummary(currentMonth()),
      getModel(),
    ]);
    setModelId(m);

    const monthlyIncome = last3.length > 0
      ? last3.reduce((s, x) => s + x.totalIncome, 0) / last3.length
      : current.totalIncome;
    const monthlyExpenses = last3.length > 0
      ? last3.reduce((s, x) => s + x.totalExpenses, 0) / last3.length
      : current.totalExpenses;

    const catAgg = {};
    last3.forEach(m => m.byCategory.forEach(c => {
      catAgg[c.category] = (catAgg[c.category] || 0) + c.total;
    }));
    const topCategories = Object.entries(catAgg)
      .map(([category, total]) => {
        const info = getCategoryById(category);
        return { category, label: info?.label || category, total: total / Math.max(1, last3.length) };
      })
      .sort((a, b) => b.total - a.total)
      .slice(0, 6);

    const balance = Math.max(0, current.balance || (current.totalIncome - current.totalExpenses));

    setContext({
      balance,
      monthlyIncome,
      monthlyExpenses,
      topCategories,
      last3Months: last3,
      currentMonthLabel: currentMonth(),
    });

    if (messages.length === 0 && (current.totalIncome > 0 || current.totalExpenses > 0)) {
      const savings = current.totalIncome - current.totalExpenses;
      const sr = current.totalIncome > 0 ? Math.round((savings / current.totalIncome) * 100) : 0;
      setMessages([{
        role: 'assistant',
        text:
`Hey — I'm your personal finance coach, powered by Cerebras (Llama + Qwen) at wafer-scale speed.

Your current snapshot:
• Income: ${formatINR(current.totalIncome)}
• Expenses: ${formatINR(current.totalExpenses)}
• Net this month: ${formatINR(Math.max(0, savings))} (${Math.max(0, sr)}%)

Ask me anything — or tap "Investment Plan" to get a personalised SIP + tax-saving blueprint based on your real numbers.`,
      }]);
    }
  };

  const saveKey = async () => {
    if (!keyInput.trim()) return;
    await setKey(keyInput.trim());
    setShowKeySetup(false);
    setKeyInput('');
    setMessages(prev => [...prev, {
      role: 'assistant',
      text: 'API key saved. Ready to go — ask me anything.',
    }]);
  };

  const switchModel = async (id) => {
    setModelId(id);
    await setModel(id);
  };

  const runInvestmentPlan = async () => {
    if (!context) return;
    setLoading(true);
    setMessages(prev => [...prev, { role: 'user', text: 'Build me a personalised investment plan' }]);
    try {
      const plan = await getInvestmentPlan(context);
      setMessages(prev => [...prev, {
        role: 'assistant',
        plan,
        text: plan.summary,
      }]);
    } catch (err) {
      setMessages(prev => [...prev, { role: 'assistant', text: friendlyError(err), isError: true }]);
    }
    setLoading(false);
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 120);
  };

  const sendMessage = async () => {
    if (!input.trim() || loading) return;
    const userMsg = input.trim();
    setInput('');
    setMessages(prev => [...prev, { role: 'user', text: userMsg }]);
    setLoading(true);
    try {
      const response = await chatWithCoach(userMsg, context, { modelOverride: modelId });
      setMessages(prev => [...prev, { role: 'assistant', text: response }]);
    } catch (err) {
      setMessages(prev => [...prev, { role: 'assistant', text: friendlyError(err), isError: true }]);
    }
    setLoading(false);
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 120);
  };

  const quickQuestions = [
    { icon: 'trending-up', text: 'Where should I invest ₹20K/month?', color: '#10B981' },
    { icon: 'shield-checkmark', text: 'How much emergency fund do I need?', color: '#3B82F6' },
    { icon: 'receipt', text: 'How do I save ₹1.5L tax this year?', color: '#F59E0B' },
    { icon: 'home', text: 'Can I afford a ₹50L home loan?', color: '#EC4899' },
    { icon: 'fast-food', text: 'Where am I leaking the most money?', color: '#FF6B6B' },
    { icon: 'rocket', text: 'How fast can I reach ₹1 crore?', color: '#8B5CF6' },
  ];

  const modelOpts = MODELS.map(m => ({ key: m.id, label: m.label.split(' ')[0] }));

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={80}>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>AI Money Coach</Text>
          <Text style={styles.subtitle}>Expert guidance on your real numbers</Text>
        </View>
        <TouchableOpacity style={styles.planBtn} onPress={runInvestmentPlan} disabled={loading || !context}>
          <Ionicons name="sparkles" size={16} color="#fff" />
          <Text style={styles.planBtnText}>Investment Plan</Text>
        </TouchableOpacity>
      </View>

      {/* Model picker + settings row */}
      <View style={styles.modelRow}>
        <View style={{ flex: 1 }}>
          <SegmentedControl
            options={modelOpts}
            value={modelId}
            onChange={switchModel}
            compact
            accent="#8B5CF6"
          />
        </View>
        <TouchableOpacity style={styles.keyBtn} onPress={() => setShowKeySetup(v => !v)} hitSlop={8}>
          <Ionicons name="key-outline" size={16} color={theme.colors.textSecond} />
        </TouchableOpacity>
      </View>

      {showKeySetup && (
        <View style={styles.keyCard}>
          <View style={styles.keyHeader}>
            <Ionicons name="key" size={18} color={theme.colors.accent} />
            <Text style={styles.keyTitle}>Google AI Studio key</Text>
          </View>
          <Text style={styles.keyHint}>
            Get one free at aistudio.google.com → API keys. Stored only on this device.
          </Text>
          <TextInput
            style={styles.keyInput}
            value={keyInput}
            onChangeText={setKeyInput}
            placeholder="AIza..."
            placeholderTextColor={theme.colors.textMuted}
            autoCapitalize="none"
            autoCorrect={false}
          />
          <View style={styles.keyBtns}>
            <TouchableOpacity style={styles.keySaveBtn} onPress={saveKey}>
              <Text style={styles.keySaveText}>Save Key</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setShowKeySetup(false)}>
              <Text style={styles.keyCancelText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      <ScrollView
        ref={scrollRef}
        style={styles.chatArea}
        contentContainerStyle={{ paddingBottom: 16 }}
        showsVerticalScrollIndicator={false}
        onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}
      >
        {messages.map((msg, i) => (
          <MessageBubble key={i} msg={msg} />
        ))}

        {loading && (
          <View style={styles.aiBubbleWrap}>
            <View style={styles.aiAvatar}>
              <Ionicons name="sparkles" size={14} color={theme.colors.accent} />
            </View>
            <View style={styles.aiBubble}>
              <ActivityIndicator size="small" color={theme.colors.accent} />
              <Text style={styles.thinkingText}>Thinking...</Text>
            </View>
          </View>
        )}

        {messages.length <= 1 && !loading && (
          <View style={styles.quickSection}>
            <Text style={styles.quickTitle}>Try a question</Text>
            <View style={styles.quickGrid}>
              {quickQuestions.map((q, i) => (
                <TouchableOpacity
                  key={i}
                  style={styles.quickCard}
                  onPress={() => setInput(q.text)}
                  activeOpacity={0.7}
                >
                  <View style={[styles.quickIcon, { backgroundColor: q.color + '15' }]}>
                    <Ionicons name={q.icon} size={18} color={q.color} />
                  </View>
                  <Text style={styles.quickText} numberOfLines={2}>{q.text}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        )}
      </ScrollView>

      <View style={styles.inputBar}>
        <TextInput
          style={styles.chatInput}
          value={input}
          onChangeText={setInput}
          placeholder="Ask about investments, tax, goals..."
          placeholderTextColor={theme.colors.textMuted}
          multiline
          maxLength={500}
          onSubmitEditing={sendMessage}
          returnKeyType="send"
        />
        <TouchableOpacity
          style={[styles.sendBtn, (!input.trim() || loading) && styles.sendBtnDisabled]}
          onPress={sendMessage}
          disabled={!input.trim() || loading}
        >
          <Ionicons name="send" size={20} color={input.trim() && !loading ? '#fff' : theme.colors.textMuted} />
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

// ── Message bubble with optional investment-plan card ──
function MessageBubble({ msg }) {
  const isUser = msg.role === 'user';
  return (
    <View style={isUser ? styles.userBubbleWrap : styles.aiBubbleWrap}>
      {!isUser && (
        <View style={styles.aiAvatar}>
          <Ionicons name="sparkles" size={14} color={theme.colors.accent} />
        </View>
      )}
      <View style={[
        isUser ? styles.userBubble : styles.aiBubble,
        msg.isError && styles.errorBubble,
      ]}>
        <Text style={[styles.msgText, isUser && styles.userMsgText]}>
          {msg.text}
        </Text>
        {msg.plan && <InvestmentPlanCard plan={msg.plan} />}
      </View>
    </View>
  );
}

// ── Investment plan rendering ──
function InvestmentPlanCard({ plan }) {
  const ef = plan.readiness?.emergencyFund;
  const ins = plan.readiness?.insurance;
  const alloc = plan.assetAllocation;

  return (
    <View style={styles.planCard}>
      {/* Readiness */}
      {ef && (
        <Section title="Readiness" icon="shield-checkmark">
          <Kv label="Emergency fund" value={`${formatINR(ef.currentINR)} / ${formatINR(ef.targetINR)}`} status={ef.status} />
          <Kv label="Months covered" value={`${ef.monthsCovered}x`} />
          <Kv label="Term insurance" value={ins?.termPresent ? 'yes' : 'missing'} status={ins?.termPresent ? 'adequate' : 'missing'} />
          <Kv label="Health insurance" value={ins?.healthPresent ? 'yes' : 'missing'} status={ins?.healthPresent ? 'adequate' : 'missing'} />
        </Section>
      )}

      {/* Asset allocation bar */}
      {alloc && (
        <Section title="Asset allocation" icon="pie-chart">
          <View style={styles.allocBar}>
            <View style={[styles.allocSeg, { flex: alloc.equityPct || 0, backgroundColor: '#3B82F6' }]} />
            <View style={[styles.allocSeg, { flex: alloc.debtPct || 0, backgroundColor: theme.colors.income }]} />
            <View style={[styles.allocSeg, { flex: alloc.goldPct || 0, backgroundColor: theme.colors.warning }]} />
          </View>
          <View style={styles.allocLegend}>
            <LegendDot color="#3B82F6" label={`Equity ${alloc.equityPct}%`} />
            <LegendDot color={theme.colors.income} label={`Debt ${alloc.debtPct}%`} />
            <LegendDot color={theme.colors.warning} label={`Gold ${alloc.goldPct}%`} />
          </View>
          {alloc.reasoning ? <Text style={styles.reasoning}>{alloc.reasoning}</Text> : null}
        </Section>
      )}

      {/* Monthly SIPs */}
      {plan.monthlySIPs?.length > 0 && (
        <Section title="Monthly SIP plan" icon="arrow-up-circle">
          {plan.monthlySIPs.map((s, i) => (
            <View key={i} style={styles.sipRow}>
              <View style={styles.sipPriority}>
                <Text style={styles.sipPriorityText}>#{s.priority}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.sipVehicle}>{s.vehicle}</Text>
                <Text style={styles.sipWhy}>{s.why}</Text>
              </View>
              <Text style={styles.sipAmount}>{formatINR(s.amountINR)}</Text>
            </View>
          ))}
          <View style={styles.totalRow}>
            <Text style={styles.totalLabel}>Total / month</Text>
            <Text style={styles.totalValue}>
              {formatINR(plan.monthlySIPs.reduce((s, x) => s + (x.amountINR || 0), 0))}
            </Text>
          </View>
        </Section>
      )}

      {/* Tax saving */}
      {plan.taxSaving?.length > 0 && (
        <Section title="Tax saving" icon="receipt">
          {plan.taxSaving.map((t, i) => (
            <View key={i} style={styles.taxRow}>
              <View style={styles.taxSection}>
                <Text style={styles.taxSectionText}>{t.section}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.taxInstrument}>{t.instrument}</Text>
                <Text style={styles.taxHint}>invest {formatINR(t.amountINR)} · save {formatINR(t.deductionINR)}</Text>
              </View>
            </View>
          ))}
        </Section>
      )}

      {/* Projections */}
      {plan.projections && (
        <Section title={`Projected wealth @ ${plan.projections.assumedCAGR}% CAGR`} icon="trending-up">
          <View style={styles.projRow}>
            <ProjCell years={5} value={plan.projections.in5YearsINR} />
            <ProjCell years={10} value={plan.projections.in10YearsINR} />
            <ProjCell years={20} value={plan.projections.in20YearsINR} />
          </View>
        </Section>
      )}

      {/* Red flags */}
      {plan.redFlags?.length > 0 && (
        <Section title="Red flags" icon="warning" tone="expense">
          {plan.redFlags.map((f, i) => (
            <View key={i} style={styles.flagRow}>
              <Ionicons name="alert-circle" size={13} color={theme.colors.expense} />
              <Text style={styles.flagText}>{f}</Text>
            </View>
          ))}
        </Section>
      )}

      {/* Next 30 days */}
      {plan.next30Days?.length > 0 && (
        <Section title="Next 30 days" icon="calendar" tone="accent">
          {plan.next30Days.map((a, i) => (
            <View key={i} style={styles.actionRow}>
              <View style={styles.actionIdx}>
                <Text style={styles.actionIdxText}>{i + 1}</Text>
              </View>
              <Text style={styles.actionText}>{a}</Text>
            </View>
          ))}
        </Section>
      )}
    </View>
  );
}

function Section({ title, icon, tone = 'default', children }) {
  const color = tone === 'expense' ? theme.colors.expense
    : tone === 'accent' ? theme.colors.accent
    : theme.colors.textSecond;
  return (
    <View style={styles.section}>
      <View style={styles.sectionHead}>
        <Ionicons name={icon} size={13} color={color} />
        <Text style={[styles.sectionTitle, { color }]}>{title}</Text>
      </View>
      {children}
    </View>
  );
}

function Kv({ label, value, status }) {
  const color = status === 'adequate' ? theme.colors.income
    : status === 'building' ? theme.colors.warning
    : status === 'missing' ? theme.colors.expense
    : theme.colors.textPrimary;
  return (
    <View style={styles.kvRow}>
      <Text style={styles.kvLabel}>{label}</Text>
      <Text style={[styles.kvValue, { color }]}>{value}</Text>
    </View>
  );
}

function LegendDot({ color, label }) {
  return (
    <View style={styles.legendItem}>
      <View style={[styles.legendDot, { backgroundColor: color }]} />
      <Text style={styles.legendText}>{label}</Text>
    </View>
  );
}

function ProjCell({ years, value }) {
  return (
    <View style={styles.projCell}>
      <Text style={styles.projYears}>{years}y</Text>
      <Text style={styles.projValue}>{formatINR(value)}</Text>
    </View>
  );
}

function friendlyError(err) {
  const msg = err?.message || String(err);
  if (/401|403|API key/i.test(msg)) return 'API key invalid or unauthorized. Tap the key icon to set a valid Google AI Studio key.';
  if (/429/i.test(msg)) return 'Rate limit hit. Wait a moment and try again — the free tier has per-minute limits.';
  if (/blocked/i.test(msg)) return 'That response was blocked by the model. Try rephrasing your question.';
  if (/network|fetch/i.test(msg)) return 'Network error. Check your internet connection and try again.';
  return `Something went wrong: ${msg.slice(0, 200)}`;
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.bg },

  header: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingHorizontal: 16, paddingTop: 56, paddingBottom: 12,
    borderBottomWidth: 1, borderBottomColor: theme.colors.border + '30',
  },
  title: { color: theme.colors.textPrimary, fontSize: 22, fontWeight: '900', letterSpacing: -0.3 },
  subtitle: { color: theme.colors.textMuted, fontSize: 12, marginTop: 1 },
  planBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: '#8B5CF6', paddingHorizontal: 12, paddingVertical: 9, borderRadius: 12,
  },
  planBtnText: { color: '#fff', fontSize: 12, fontWeight: '800' },

  modelRow: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    paddingHorizontal: 16, paddingTop: 10, paddingBottom: 6,
  },
  keyBtn: {
    width: 36, height: 36, borderRadius: 10,
    backgroundColor: theme.colors.cardAlt,
    justifyContent: 'center', alignItems: 'center',
  },

  keyCard: {
    backgroundColor: theme.colors.card, borderRadius: 14, padding: 14,
    marginHorizontal: 16, marginVertical: 8,
    borderWidth: 1, borderColor: theme.colors.border + '40',
  },
  keyHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 },
  keyTitle: { color: theme.colors.textPrimary, fontSize: 13, fontWeight: '800' },
  keyHint: { color: theme.colors.textMuted, fontSize: 11, lineHeight: 15, marginBottom: 10 },
  keyInput: {
    backgroundColor: theme.colors.bg, color: theme.colors.textPrimary,
    borderRadius: 10, padding: 10, fontSize: 12,
    borderWidth: 1, borderColor: theme.colors.border,
    fontFamily: Platform.OS === 'web' ? 'monospace' : undefined,
  },
  keyBtns: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 10 },
  keySaveBtn: { backgroundColor: theme.colors.accent, paddingHorizontal: 16, paddingVertical: 8, borderRadius: 10 },
  keySaveText: { color: '#fff', fontSize: 12, fontWeight: '800' },
  keyCancelText: { color: theme.colors.textMuted, fontSize: 12, fontWeight: '700' },

  chatArea: { flex: 1, paddingHorizontal: 16, paddingTop: 8 },
  userBubbleWrap: { alignItems: 'flex-end', marginTop: 10 },
  aiBubbleWrap: { flexDirection: 'row', alignItems: 'flex-start', marginTop: 10, gap: 8 },
  aiAvatar: {
    width: 28, height: 28, borderRadius: 14,
    backgroundColor: theme.colors.accent + '15',
    justifyContent: 'center', alignItems: 'center',
    marginTop: 4,
  },
  userBubble: {
    backgroundColor: theme.colors.accent,
    paddingHorizontal: 14, paddingVertical: 10, borderRadius: 16, borderBottomRightRadius: 4,
    maxWidth: '85%',
  },
  aiBubble: {
    flex: 1,
    backgroundColor: theme.colors.card,
    paddingHorizontal: 14, paddingVertical: 11, borderRadius: 16, borderBottomLeftRadius: 4,
    borderWidth: 1, borderColor: theme.colors.border + '30',
  },
  errorBubble: { borderColor: theme.colors.expense + '40', backgroundColor: theme.colors.expense + '10' },
  msgText: { color: theme.colors.textPrimary, fontSize: 14, lineHeight: 20 },
  userMsgText: { color: '#fff', fontWeight: '600' },
  thinkingText: { color: theme.colors.textMuted, fontSize: 12, marginLeft: 6, fontStyle: 'italic' },

  quickSection: { marginTop: 20, marginBottom: 8 },
  quickTitle: { color: theme.colors.textMuted, fontSize: 11, fontWeight: '800', letterSpacing: 1.5, marginBottom: 10 },
  quickGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  quickCard: {
    width: '48%',
    flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: theme.colors.card, borderRadius: 14, padding: 12,
    borderWidth: 1, borderColor: theme.colors.border + '30',
  },
  quickIcon: { width: 36, height: 36, borderRadius: 10, justifyContent: 'center', alignItems: 'center' },
  quickText: { flex: 1, color: theme.colors.textPrimary, fontSize: 12, fontWeight: '600', lineHeight: 16 },

  inputBar: {
    flexDirection: 'row', alignItems: 'flex-end', gap: 8,
    paddingHorizontal: 14, paddingTop: 8, paddingBottom: 12,
    borderTopWidth: 1, borderTopColor: theme.colors.border + '30',
    backgroundColor: theme.colors.bg,
  },
  chatInput: {
    flex: 1, color: theme.colors.textPrimary, fontSize: 14,
    backgroundColor: theme.colors.card, borderRadius: 18,
    paddingHorizontal: 16, paddingVertical: 10,
    maxHeight: 100,
    borderWidth: 1, borderColor: theme.colors.border + '40',
  },
  sendBtn: {
    width: 42, height: 42, borderRadius: 21,
    backgroundColor: theme.colors.accent,
    justifyContent: 'center', alignItems: 'center',
  },
  sendBtnDisabled: { backgroundColor: theme.colors.cardAlt },

  // Plan card
  planCard: {
    marginTop: 12,
    backgroundColor: theme.colors.bg,
    borderRadius: 14, padding: 12,
    borderWidth: 1, borderColor: theme.colors.border + '30',
  },
  section: { marginBottom: 14 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 8 },
  sectionTitle: { fontSize: 11, fontWeight: '800', letterSpacing: 0.8 },

  kvRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 3 },
  kvLabel: { color: theme.colors.textSecond, fontSize: 12, fontWeight: '600' },
  kvValue: { fontSize: 12, fontWeight: '800' },

  allocBar: {
    flexDirection: 'row', height: 10, borderRadius: 5, overflow: 'hidden', gap: 2,
  },
  allocSeg: { height: '100%' },
  allocLegend: { flexDirection: 'row', gap: 10, marginTop: 8, flexWrap: 'wrap' },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  legendText: { color: theme.colors.textSecond, fontSize: 11, fontWeight: '700' },
  reasoning: { color: theme.colors.textMuted, fontSize: 11, marginTop: 8, lineHeight: 15, fontStyle: 'italic' },

  sipRow: {
    flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6,
  },
  sipPriority: {
    width: 22, height: 22, borderRadius: 7,
    backgroundColor: '#8B5CF620',
    justifyContent: 'center', alignItems: 'center',
  },
  sipPriorityText: { color: '#8B5CF6', fontSize: 10, fontWeight: '900' },
  sipVehicle: { color: theme.colors.textPrimary, fontSize: 13, fontWeight: '800' },
  sipWhy: { color: theme.colors.textMuted, fontSize: 11, marginTop: 1 },
  sipAmount: { color: theme.colors.accent, fontSize: 13, fontWeight: '900' },
  totalRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    marginTop: 6, paddingTop: 8,
    borderTopWidth: 1, borderTopColor: theme.colors.border + '40',
  },
  totalLabel: { color: theme.colors.textSecond, fontSize: 11, fontWeight: '700', letterSpacing: 0.5 },
  totalValue: { color: theme.colors.textPrimary, fontSize: 14, fontWeight: '900' },

  taxRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 5 },
  taxSection: {
    paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6,
    backgroundColor: theme.colors.warning + '20',
  },
  taxSectionText: { color: theme.colors.warning, fontSize: 10, fontWeight: '900' },
  taxInstrument: { color: theme.colors.textPrimary, fontSize: 12, fontWeight: '700' },
  taxHint: { color: theme.colors.textMuted, fontSize: 10, marginTop: 1 },

  projRow: { flexDirection: 'row', gap: 6 },
  projCell: {
    flex: 1, alignItems: 'center',
    backgroundColor: theme.colors.cardAlt,
    borderRadius: 10, padding: 8,
  },
  projYears: { color: theme.colors.textMuted, fontSize: 10, fontWeight: '700', letterSpacing: 0.5 },
  projValue: { color: theme.colors.income, fontSize: 12, fontWeight: '900', marginTop: 3 },

  flagRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, paddingVertical: 3 },
  flagText: { flex: 1, color: theme.colors.textPrimary, fontSize: 12, lineHeight: 16 },

  actionRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingVertical: 4 },
  actionIdx: {
    width: 18, height: 18, borderRadius: 9,
    backgroundColor: theme.colors.accent + '25',
    justifyContent: 'center', alignItems: 'center', marginTop: 1,
  },
  actionIdxText: { color: theme.colors.accent, fontSize: 9, fontWeight: '900' },
  actionText: { flex: 1, color: theme.colors.textPrimary, fontSize: 12, lineHeight: 16 },
});
