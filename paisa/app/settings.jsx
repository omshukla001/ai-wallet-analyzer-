import { useState, useCallback } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, ScrollView, Alert, StyleSheet, Platform,
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../constants/theme';
import { getSetting, setSetting, getDB } from '../db/database';
import { setApiKey } from '../utils/claude';

export default function Settings() {
  const router = useRouter();
  const [apiKey, setApiKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [budget, setBudget] = useState('');

  useFocusEffect(useCallback(() => {
    if (Platform.OS === 'web') {
      const k = localStorage.getItem('claude_api_key');
      if (k) setApiKey(k);
    } else {
      const AS = require('@react-native-async-storage/async-storage').default;
      AS.getItem('claude_api_key').then(k => k && setApiKey(k));
    }
    getSetting('monthly_budget').then(b => b && setBudget(b));
  }, []));

  const saveApiKeyFn = async () => {
    await setApiKey(apiKey);
    Alert.alert('Saved', 'API key saved successfully');
  };

  const saveBudget = async () => {
    await setSetting('monthly_budget', budget.replace(/,/g, ''));
    Alert.alert('Saved', 'Monthly budget updated');
  };

  const exportCSV = async () => {
    try {
      const db = getDB();
      const rows = await db.getAllAsync('SELECT * FROM transactions ORDER BY date DESC');
      let csv = 'Date,Type,Category,Amount,Note\n';
      rows.forEach(r => {
        csv += `${r.date},${r.type},${r.category},${r.amount},"${r.note}"\n`;
      });

      if (Platform.OS === 'web') {
        const blob = new Blob([csv], { type: 'text/csv' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'paisa-transactions.csv';
        a.click();
      } else {
        const FileSystem = require('expo-file-system');
        const Sharing = require('expo-sharing');
        const path = FileSystem.documentDirectory + 'paisa-transactions.csv';
        await FileSystem.writeAsStringAsync(path, csv);
        await Sharing.shareAsync(path);
      }
    } catch (err) {
      Alert.alert('Error', err.message);
    }
  };

  const clearData = () => {
    Alert.alert(
      'Clear All Data',
      'This will permanently delete all transactions. Are you sure?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete Everything',
          style: 'destructive',
          onPress: async () => {
            const db = getDB();
            await db.execAsync('DELETE FROM transactions; DELETE FROM settings;');
            Alert.alert('Done', 'All data cleared');
          },
        },
      ]
    );
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 100 }}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={24} color={theme.colors.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.title}>Settings</Text>
        <View style={{ width: 24 }} />
      </View>

      {/* API Key */}
      <View style={styles.card}>
        <Text style={styles.label}>Claude API Key</Text>
        <View style={styles.keyRow}>
          <TextInput
            style={styles.input}
            value={apiKey}
            onChangeText={setApiKey}
            secureTextEntry={!showKey}
            placeholder="sk-ant-..."
            placeholderTextColor={theme.colors.textMuted}
          />
          <TouchableOpacity onPress={() => setShowKey(!showKey)} style={styles.eyeBtn}>
            <Ionicons name={showKey ? 'eye-off' : 'eye'} size={20} color={theme.colors.textSecond} />
          </TouchableOpacity>
        </View>
        <TouchableOpacity style={styles.saveBtn} onPress={saveApiKeyFn}>
          <Text style={styles.saveBtnText}>Save Key</Text>
        </TouchableOpacity>
      </View>

      {/* Monthly Budget */}
      <View style={styles.card}>
        <Text style={styles.label}>Monthly Budget / Income</Text>
        <View style={styles.budgetRow}>
          <Text style={styles.rupee}>₹</Text>
          <TextInput
            style={styles.input}
            value={budget}
            onChangeText={setBudget}
            keyboardType="number-pad"
          />
        </View>
        <TouchableOpacity style={styles.saveBtn} onPress={saveBudget}>
          <Text style={styles.saveBtnText}>Update Budget</Text>
        </TouchableOpacity>
      </View>

      {/* Currency */}
      <View style={styles.card}>
        <Text style={styles.label}>Currency</Text>
        <Text style={styles.locked}>INR (Indian Rupee)</Text>
      </View>

      {/* Export */}
      <TouchableOpacity style={styles.exportBtn} onPress={exportCSV}>
        <Ionicons name="download" size={20} color={theme.colors.accent} />
        <Text style={styles.exportText}>Export Data as CSV</Text>
      </TouchableOpacity>

      {/* Clear */}
      <TouchableOpacity style={styles.clearBtn} onPress={clearData}>
        <Ionicons name="trash" size={20} color={theme.colors.expense} />
        <Text style={styles.clearText}>Clear All Data</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.bg },
  header: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 16, paddingTop: 56, paddingBottom: 12,
  },
  title: { color: theme.colors.textPrimary, fontSize: theme.font.xl, fontWeight: '700' },
  card: {
    backgroundColor: theme.colors.card, borderRadius: theme.radius.md,
    padding: 16, marginHorizontal: 16, marginTop: 16,
  },
  label: { color: theme.colors.textPrimary, fontSize: theme.font.md, fontWeight: '700', marginBottom: 8 },
  keyRow: { flexDirection: 'row', alignItems: 'center' },
  input: {
    flex: 1, backgroundColor: theme.colors.bg, color: theme.colors.textPrimary,
    borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, fontSize: theme.font.md,
  },
  eyeBtn: { marginLeft: 8, padding: 8 },
  saveBtn: {
    backgroundColor: theme.colors.accent, borderRadius: 8,
    paddingVertical: 10, alignItems: 'center', marginTop: 12,
  },
  saveBtnText: { color: '#fff', fontWeight: '700', fontSize: theme.font.md },
  budgetRow: { flexDirection: 'row', alignItems: 'center' },
  rupee: { color: theme.colors.accent, fontSize: 20, fontWeight: '700', marginRight: 8 },
  locked: { color: theme.colors.textMuted, fontSize: theme.font.md },
  exportBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    backgroundColor: theme.colors.card, borderRadius: theme.radius.md,
    paddingVertical: 14, marginHorizontal: 16, marginTop: 16,
    borderWidth: 1, borderColor: theme.colors.accent,
  },
  exportText: { color: theme.colors.accent, fontWeight: '700', fontSize: theme.font.md },
  clearBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    backgroundColor: theme.colors.expense + '15', borderRadius: theme.radius.md,
    paddingVertical: 14, marginHorizontal: 16, marginTop: 16,
    borderWidth: 1, borderColor: theme.colors.expense,
  },
  clearText: { color: theme.colors.expense, fontWeight: '700', fontSize: theme.font.md },
});
