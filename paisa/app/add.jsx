import { useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, ScrollView, StyleSheet, Alert, Platform, Dimensions,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { theme } from '../constants/theme';
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES } from '../utils/categories';
import { addTransaction } from '../db/database';
import dayjs from 'dayjs';

const { width } = Dimensions.get('window');

export default function AddTransaction() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const [type, setType] = useState(params.type || 'expense');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('');
  const [note, setNote] = useState('');
  const [date, setDate] = useState(dayjs().format('YYYY-MM-DD'));
  const [saving, setSaving] = useState(false);

  const isIncome = type === 'income';
  const accent = isIncome ? theme.colors.income : theme.colors.expense;
  const categories = isIncome ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;

  const handleSave = async () => {
    const num = parseFloat(amount.replace(/,/g, ''));
    if (!num || num <= 0) {
      Alert.alert('Invalid Amount', 'Please enter an amount greater than 0');
      return;
    }
    if (!category) {
      Alert.alert('Select Category', 'Please pick a category');
      return;
    }
    setSaving(true);
    try {
      const nowTime = new Date().toTimeString().slice(0, 8); // HH:MM:SS, local
      await addTransaction(type, num, category, note, date, nowTime);
      if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      router.back();
    } catch (err) {
      Alert.alert('Error', err.message);
    }
    setSaving(false);
  };

  const handleKeyPress = (key) => {
    if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (key === 'del') {
      const clean = amount.replace(/,/g, '');
      const newClean = clean.slice(0, -1);
      if (newClean === '') { setAmount(''); return; }
      setAmount(parseInt(newClean, 10).toLocaleString('en-IN'));
      return;
    }
    if (key === 'clear') {
      setAmount('');
      return;
    }
    const clean = amount.replace(/,/g, '') + key;
    if (clean.length > 10) return;
    setAmount(parseInt(clean, 10).toLocaleString('en-IN'));
  };

  const formatAmount = (text) => {
    const clean = text.replace(/[^0-9]/g, '');
    if (clean === '') { setAmount(''); return; }
    setAmount(parseInt(clean, 10).toLocaleString('en-IN'));
  };

  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'clear', '0', 'del'];

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={{ paddingBottom: 120 }} showsVerticalScrollIndicator={false}>
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
            <Ionicons name="arrow-back" size={22} color={theme.colors.textPrimary} />
          </TouchableOpacity>
          <Text style={styles.title}>New Transaction</Text>
          <View style={{ width: 46 }} />
        </View>

        {/* Type Toggle with sliding indicator */}
        <View style={styles.toggleWrap}>
          <View style={[styles.toggleSlider, {
            left: type === 'income' ? 4 : '50%',
            backgroundColor: accent + '25',
            borderColor: accent + '40',
          }]} />
          <TouchableOpacity
            style={styles.toggleBtn}
            onPress={() => { setType('income'); setCategory(''); }}
          >
            <View style={[styles.toggleIconWrap, type === 'income' && { backgroundColor: theme.colors.income + '20' }]}>
              <Ionicons name="arrow-up-circle" size={18} color={type === 'income' ? theme.colors.income : theme.colors.textMuted} />
            </View>
            <Text style={[styles.toggleText, type === 'income' && { color: theme.colors.income }]}>INCOME</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.toggleBtn}
            onPress={() => { setType('expense'); setCategory(''); }}
          >
            <View style={[styles.toggleIconWrap, type === 'expense' && { backgroundColor: theme.colors.expense + '20' }]}>
              <Ionicons name="arrow-down-circle" size={18} color={type === 'expense' ? theme.colors.expense : theme.colors.textMuted} />
            </View>
            <Text style={[styles.toggleText, type === 'expense' && { color: theme.colors.expense }]}>EXPENSE</Text>
          </TouchableOpacity>
        </View>

        {/* Amount Display - Extra large */}
        <View style={styles.amountCard}>
          <View style={styles.amountGlow} />
          <Text style={styles.amountLabel}>ENTER AMOUNT</Text>
          <View style={styles.amountRow}>
            <Text style={[styles.rupee, { color: accent }]}>₹</Text>
            <Text style={[styles.amountDisplay, { color: amount ? accent : theme.colors.textMuted }]}>
              {amount || '0'}
            </Text>
          </View>
          <View style={[styles.amountUnderline, { backgroundColor: accent + '30' }]} />
        </View>

        {/* Calculator Keypad */}
        <View style={styles.keypadWrap}>
          <View style={styles.keypadGrid}>
            {keys.map((key) => {
              const isAction = key === 'del' || key === 'clear';
              return (
                <TouchableOpacity
                  key={key}
                  style={[
                    styles.keyBtn,
                    isAction && styles.keyBtnAction,
                    key === 'del' && { backgroundColor: theme.colors.expense + '15' },
                    key === 'clear' && { backgroundColor: theme.colors.warning + '15' },
                  ]}
                  onPress={() => handleKeyPress(key)}
                  activeOpacity={0.6}
                >
                  {key === 'del' ? (
                    <Ionicons name="backspace-outline" size={24} color={theme.colors.expense} />
                  ) : key === 'clear' ? (
                    <Text style={[styles.keyText, { color: theme.colors.warning, fontSize: 14 }]}>CLR</Text>
                  ) : (
                    <Text style={styles.keyText}>{key}</Text>
                  )}
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* Category - 3 column grid */}
        <Text style={styles.label}>CATEGORY</Text>
        <View style={styles.catGrid}>
          {categories.map(cat => {
            const selected = category === cat.id;
            return (
              <TouchableOpacity
                key={cat.id}
                style={[
                  styles.catBtn,
                  selected && {
                    borderColor: cat.color + '60',
                    backgroundColor: cat.color + '12',
                    transform: [{ scale: 1.02 }],
                    shadowColor: cat.color,
                    shadowOffset: { width: 0, height: 4 },
                    shadowOpacity: 0.2,
                    shadowRadius: 8,
                  },
                ]}
                onPress={() => setCategory(cat.id)}
                activeOpacity={0.7}
              >
                <View style={[styles.catIconCircle, { backgroundColor: cat.color + '20' }, selected && { backgroundColor: cat.color + '30' }]}>
                  <Ionicons name={cat.icon} size={22} color={cat.color} />
                </View>
                <Text style={[styles.catLabel, selected && { color: cat.color, fontWeight: '800' }]} numberOfLines={1}>
                  {cat.label}
                </Text>
                {selected && (
                  <View style={[styles.catCheck, { backgroundColor: cat.color }]}>
                    <Ionicons name="checkmark" size={10} color="#fff" />
                  </View>
                )}
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Date & Note */}
        <Text style={styles.label}>DATE</Text>
        <View style={styles.inputWrap}>
          <View style={styles.inputIconWrap}>
            <Ionicons name="calendar-outline" size={18} color={theme.colors.accent} />
          </View>
          <TextInput style={styles.input} value={date} onChangeText={setDate} placeholder="YYYY-MM-DD" placeholderTextColor={theme.colors.textMuted} />
        </View>

        <Text style={styles.label}>NOTE</Text>
        <View style={styles.inputWrap}>
          <View style={styles.inputIconWrap}>
            <Ionicons name="create-outline" size={18} color={theme.colors.accent} />
          </View>
          <TextInput style={styles.input} value={note} onChangeText={setNote} placeholder="What was this for?" placeholderTextColor={theme.colors.textMuted} />
        </View>

        {/* Save */}
        <TouchableOpacity
          style={[styles.saveBtn, { backgroundColor: accent }]}
          onPress={handleSave}
          disabled={saving}
          activeOpacity={0.8}
        >
          <View style={styles.saveBtnGlow} />
          <Ionicons name="checkmark-circle" size={24} color="#fff" />
          <Text style={styles.saveText}>{saving ? 'Saving...' : 'Save Transaction'}</Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.bg },
  header: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 20, paddingTop: 60, paddingBottom: 12,
  },
  backBtn: {
    width: 46, height: 46, borderRadius: 16, backgroundColor: theme.colors.card,
    justifyContent: 'center', alignItems: 'center',
    borderWidth: 1, borderColor: theme.colors.border + '60',
  },
  title: { color: theme.colors.textPrimary, fontSize: 20, fontWeight: '900' },

  // Toggle
  toggleWrap: {
    flexDirection: 'row', marginHorizontal: 20, borderRadius: 18,
    backgroundColor: theme.colors.card, padding: 4, gap: 4,
    position: 'relative', borderWidth: 1, borderColor: theme.colors.border + '40',
  },
  toggleSlider: {
    position: 'absolute', top: 4, bottom: 4,
    width: '48%', borderRadius: 14,
    borderWidth: 1,
  },
  toggleBtn: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    paddingVertical: 14, borderRadius: 14, gap: 8, zIndex: 1,
  },
  toggleIconWrap: {
    width: 28, height: 28, borderRadius: 8,
    justifyContent: 'center', alignItems: 'center',
  },
  toggleText: { color: theme.colors.textMuted, fontWeight: '800', fontSize: 13, letterSpacing: 1 },

  // Amount
  amountCard: {
    backgroundColor: theme.colors.card, borderRadius: 24, padding: 28,
    marginHorizontal: 20, marginTop: 24, alignItems: 'center',
    borderWidth: 1, borderColor: theme.colors.border + '40',
    overflow: 'hidden',
  },
  amountGlow: {
    position: 'absolute', top: -30, right: -20,
    width: 120, height: 100, borderRadius: 60,
    backgroundColor: theme.colors.accent + '06',
  },
  amountLabel: {
    color: theme.colors.textMuted, fontSize: 11, fontWeight: '700',
    letterSpacing: 2.5,
  },
  amountRow: { flexDirection: 'row', alignItems: 'center', marginTop: 12 },
  rupee: { fontSize: 38, fontWeight: '800', marginRight: 4 },
  amountDisplay: {
    fontSize: 52, fontWeight: '900', letterSpacing: -1,
    minWidth: 60, textAlign: 'center',
  },
  amountUnderline: {
    height: 3, width: '80%', borderRadius: 2, marginTop: 12,
  },

  // Keypad
  keypadWrap: {
    marginHorizontal: 20, marginTop: 20,
  },
  keypadGrid: {
    flexDirection: 'row', flexWrap: 'wrap', gap: 10,
    justifyContent: 'center',
  },
  keyBtn: {
    width: (width - 80) / 3,
    height: 56,
    borderRadius: 16,
    backgroundColor: theme.colors.card,
    justifyContent: 'center', alignItems: 'center',
    borderWidth: 1, borderColor: theme.colors.border + '40',
  },
  keyBtnAction: {},
  keyText: {
    color: theme.colors.textPrimary, fontSize: 22, fontWeight: '800',
  },

  // Labels
  label: {
    color: theme.colors.textSecond, fontSize: 11, fontWeight: '800',
    marginHorizontal: 20, marginTop: 28, marginBottom: 12,
    letterSpacing: 2,
  },

  // Category grid - 3 columns
  catGrid: {
    flexDirection: 'row', flexWrap: 'wrap',
    paddingHorizontal: 16, gap: 10,
  },
  catBtn: {
    width: (width - 52) / 3, alignItems: 'center', paddingVertical: 16,
    backgroundColor: theme.colors.card, borderRadius: 18,
    borderWidth: 2, borderColor: 'transparent',
    position: 'relative',
  },
  catIconCircle: {
    width: 46, height: 46, borderRadius: 14,
    justifyContent: 'center', alignItems: 'center',
  },
  catLabel: {
    color: theme.colors.textSecond, fontSize: 11, marginTop: 8,
    textAlign: 'center', fontWeight: '700',
  },
  catCheck: {
    position: 'absolute', top: 8, right: 8,
    width: 18, height: 18, borderRadius: 9,
    justifyContent: 'center', alignItems: 'center',
  },

  // Inputs
  inputWrap: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: theme.colors.card, borderRadius: 18,
    paddingHorizontal: 16, paddingVertical: 16, marginHorizontal: 20,
    borderWidth: 1, borderColor: theme.colors.border + '40',
  },
  inputIconWrap: {
    width: 32, height: 32, borderRadius: 10,
    backgroundColor: theme.colors.accent + '12',
    justifyContent: 'center', alignItems: 'center',
  },
  input: { flex: 1, color: theme.colors.textPrimary, fontSize: 15, fontWeight: '500' },

  // Save
  saveBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10,
    marginHorizontal: 20, marginTop: 36, paddingVertical: 20, borderRadius: 20,
    overflow: 'hidden',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.3,
    shadowRadius: 12,
  },
  saveBtnGlow: {
    position: 'absolute', top: -10, left: '20%',
    width: 100, height: 40, borderRadius: 20,
    backgroundColor: '#ffffff10',
  },
  saveText: { color: '#fff', fontSize: 17, fontWeight: '900', letterSpacing: 0.5 },
});
