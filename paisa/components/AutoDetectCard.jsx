import { useState, useEffect, memo } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet, Modal, ScrollView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../constants/theme';
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES, getCategoryById } from '../utils/categories';
import { formatINR } from '../utils/formatters';
import { lookupMerchant, saveMerchant, suggestCategory, updateMerchantAmount } from '../utils/merchantMemory';
import { addTransaction } from '../db/database';
import { markSeen, hashTransaction } from '../utils/dedupe';
import dayjs from 'dayjs';

function AutoDetectCard({ transaction, onSaved, onDismiss }) {
  const [shopName, setShopName] = useState('');
  const [category, setCategory] = useState('');
  const [showCategoryPicker, setShowCategoryPicker] = useState(false);
  const [isKnownMerchant, setIsKnownMerchant] = useState(false);
  const [matchedMerchant, setMatchedMerchant] = useState(null);
  const [saving, setSaving] = useState(false);

  const isIncome = transaction.type === 'income';
  const categories = isIncome ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
  const accent = isIncome ? theme.colors.income : theme.colors.expense;

  useEffect(() => {
    checkMerchant();
  }, [transaction]);

  const checkMerchant = async () => {
    const found = await lookupMerchant(transaction.upiId, transaction.personName);
    if (found) {
      setMatchedMerchant(found);
      setShopName(found.shopName);
      setCategory(found.category);
      setIsKnownMerchant(true);
    } else {
      // Try auto-suggest
      const suggested = suggestCategory(
        transaction.personName, transaction.personName, transaction.upiId
      );
      if (suggested) setCategory(suggested);
      if (transaction.personName) setShopName(transaction.personName);
    }
  };

  const handleSave = async () => {
    if (!shopName.trim()) return;
    if (!category) { setShowCategoryPicker(true); return; }

    setSaving(true);
    try {
      const parsed = transaction.date
        ? dayjs(transaction.date, [
            'DD-MM-YYYY', 'DD/MM/YYYY', 'DD-MM-YY', 'DD/MM/YY',
            'D MMM YYYY', 'D MMM YY', 'D-MMM-YY', 'D-MMM-YYYY',
            'DDMMMYY', 'DDMMMYYYY',
          ], true)
        : (transaction.receivedAt ? dayjs(transaction.receivedAt) : dayjs());
      const date = (parsed && parsed.isValid() ? parsed : dayjs()).format('YYYY-MM-DD');

      // Resolve time: parsed-from-SMS → SMS receivedAt (Android inbox) → now.
      const time = transaction.time
        || (transaction.receivedAt ? dayjs(transaction.receivedAt).format('HH:mm:ss') : null)
        || dayjs().format('HH:mm:ss');

      const note = [
        shopName.trim(),
        transaction.upiId ? `UPI: ${transaction.upiId}` : '',
        transaction.refId ? `Ref: ${transaction.refId}` : '',
        transaction.bank || '',
      ].filter(Boolean).join(' | ');

      await addTransaction(transaction.type, transaction.amount, category, note, date, time);

      // Save merchant for future auto-detection
      await saveMerchant(transaction.upiId, transaction.personName, shopName.trim(), category);
      await updateMerchantAmount(transaction.upiId, transaction.personName, transaction.amount);

      await markSeen(transaction.__hash || hashTransaction(transaction));

      onSaved?.();
    } catch (err) {
      console.error('Save error:', err);
    }
    setSaving(false);
  };

  const handleQuickSave = async () => {
    // Known merchant — save directly with just category confirmation
    if (isKnownMerchant && matchedMerchant && category) {
      setSaving(true);
      try {
        const parsed = transaction.date
          ? dayjs(transaction.date, [
              'DD-MM-YYYY', 'DD/MM/YYYY', 'DD-MM-YY', 'DD/MM/YY',
              'D MMM YYYY', 'D MMM YY', 'D-MMM-YY', 'D-MMM-YYYY',
              'DDMMMYY', 'DDMMMYYYY',
            ], true)
          : (transaction.receivedAt ? dayjs(transaction.receivedAt) : dayjs());
        const date = (parsed && parsed.isValid() ? parsed : dayjs()).format('YYYY-MM-DD');
        const time = transaction.time
          || (transaction.receivedAt ? dayjs(transaction.receivedAt).format('HH:mm:ss') : null)
          || dayjs().format('HH:mm:ss');

        const note = [
          matchedMerchant.shopName,
          transaction.upiId ? `UPI: ${transaction.upiId}` : '',
          transaction.refId ? `Ref: ${transaction.refId}` : '',
        ].filter(Boolean).join(' | ');

        await addTransaction(transaction.type, transaction.amount, category, note, date, time);
        await updateMerchantAmount(transaction.upiId, transaction.personName, transaction.amount);
        await markSeen(transaction.__hash || hashTransaction(transaction));
        onSaved?.();
      } catch (err) {
        console.error('Quick save error:', err);
      }
      setSaving(false);
    }
  };

  const handleDismiss = async () => {
    try { await markSeen(transaction.__hash || hashTransaction(transaction)); } catch {}
    onDismiss?.();
  };

  const selectedCat = getCategoryById(category);

  return (
    <View style={styles.card}>
      {/* Header */}
      <View style={styles.headerRow}>
        <View style={[styles.typeBadge, { backgroundColor: accent + '20' }]}>
          <Ionicons name={isIncome ? 'arrow-down-circle' : 'arrow-up-circle'} size={16} color={accent} />
          <Text style={[styles.typeText, { color: accent }]}>
            {transaction.source === 'phonepe' ? 'PhonePe' : transaction.bank || 'UPI'} {isIncome ? 'Received' : 'Payment'}
          </Text>
        </View>
        <TouchableOpacity onPress={handleDismiss} hitSlop={12}>
          <Ionicons name="close" size={20} color={theme.colors.textMuted} />
        </TouchableOpacity>
      </View>

      {/* Amount */}
      <Text style={[styles.amount, { color: accent }]}>
        {isIncome ? '+' : '-'}{formatINR(transaction.amount)}
      </Text>

      {/* Person/UPI info */}
      {(transaction.personName || transaction.upiId) && (
        <View style={styles.personRow}>
          <Ionicons name="person-circle" size={18} color={theme.colors.textSecond} />
          <Text style={styles.personText}>
            {transaction.personName || transaction.upiId}
          </Text>
          {isKnownMerchant && (
            <View style={styles.knownBadge}>
              <Ionicons name="checkmark-circle" size={12} color={theme.colors.income} />
              <Text style={styles.knownText}>Known</Text>
            </View>
          )}
        </View>
      )}

      {/* Known merchant — quick save */}
      {isKnownMerchant && matchedMerchant ? (
        <View style={styles.knownSection}>
          <View style={styles.knownInfo}>
            <View style={styles.knownRow}>
              <Ionicons name="storefront" size={16} color={theme.colors.accent} />
              <Text style={styles.knownShopName}>{matchedMerchant.shopName}</Text>
            </View>
            {selectedCat && (
              <View style={[styles.catPill, { backgroundColor: selectedCat.color + '20' }]}>
                <Ionicons name={selectedCat.icon} size={14} color={selectedCat.color} />
                <Text style={[styles.catPillText, { color: selectedCat.color }]}>{selectedCat.label}</Text>
              </View>
            )}
            <Text style={styles.knownCount}>
              Matched {matchedMerchant.count}x before
            </Text>
          </View>

          <View style={styles.btnRow}>
            <TouchableOpacity
              style={[styles.quickSaveBtn, { backgroundColor: accent }]}
              onPress={handleQuickSave}
              disabled={saving}
            >
              <Ionicons name="checkmark" size={20} color="#fff" />
              <Text style={styles.quickSaveText}>{saving ? 'Saving...' : 'Confirm'}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.editBtn}
              onPress={() => setIsKnownMerchant(false)}
            >
              <Ionicons name="create-outline" size={16} color={theme.colors.textSecond} />
              <Text style={styles.editBtnText}>Edit</Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : (
        /* New merchant — ask for details */
        <View style={styles.newSection}>
          {/* Shop Name */}
          <Text style={styles.fieldLabel}>SHOP / PERSON NAME</Text>
          <View style={styles.inputWrap}>
            <Ionicons name="storefront-outline" size={18} color={theme.colors.textMuted} />
            <TextInput
              style={styles.input}
              value={shopName}
              onChangeText={setShopName}
              placeholder="e.g. Swiggy, DMart, Rahul..."
              placeholderTextColor={theme.colors.textMuted}
            />
          </View>

          {/* Category */}
          <Text style={styles.fieldLabel}>EXPENSE TYPE</Text>
          <TouchableOpacity
            style={styles.catSelector}
            onPress={() => setShowCategoryPicker(true)}
          >
            {selectedCat ? (
              <View style={styles.selectedCatRow}>
                <View style={[styles.catIconSmall, { backgroundColor: selectedCat.color + '20' }]}>
                  <Ionicons name={selectedCat.icon} size={16} color={selectedCat.color} />
                </View>
                <Text style={[styles.selectedCatText, { color: selectedCat.color }]}>
                  {selectedCat.label}
                </Text>
              </View>
            ) : (
              <Text style={styles.catPlaceholder}>Select category...</Text>
            )}
            <Ionicons name="chevron-down" size={18} color={theme.colors.textMuted} />
          </TouchableOpacity>

          {/* Save button */}
          <TouchableOpacity
            style={[styles.saveBtn, { backgroundColor: accent }, (!shopName.trim() || !category) && { opacity: 0.5 }]}
            onPress={handleSave}
            disabled={!shopName.trim() || !category || saving}
          >
            <Ionicons name="checkmark-circle" size={20} color="#fff" />
            <Text style={styles.saveBtnText}>{saving ? 'Saving...' : 'Save & Remember'}</Text>
          </TouchableOpacity>
          <Text style={styles.rememberHint}>
            Next time this person pays, I'll auto-fill the shop name
          </Text>
        </View>
      )}

      {/* Category Picker Modal */}
      <Modal visible={showCategoryPicker} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Select Category</Text>
              <TouchableOpacity onPress={() => setShowCategoryPicker(false)}>
                <Ionicons name="close-circle" size={24} color={theme.colors.textMuted} />
              </TouchableOpacity>
            </View>
            <ScrollView style={styles.modalScroll}>
              <View style={styles.modalGrid}>
                {categories.map(cat => (
                  <TouchableOpacity
                    key={cat.id}
                    style={[
                      styles.modalCatBtn,
                      category === cat.id && { borderColor: cat.color, backgroundColor: cat.color + '15' },
                    ]}
                    onPress={() => {
                      setCategory(cat.id);
                      setShowCategoryPicker(false);
                    }}
                  >
                    <View style={[styles.modalCatIcon, { backgroundColor: cat.color + '20' }]}>
                      <Ionicons name={cat.icon} size={22} color={cat.color} />
                    </View>
                    <Text style={[styles.modalCatLabel, category === cat.id && { color: cat.color }]}>
                      {cat.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: theme.colors.card, borderRadius: 20, padding: 20,
    marginHorizontal: 16, marginTop: 12,
    borderWidth: 1, borderColor: theme.colors.accent + '30',
    shadowColor: theme.colors.accent, shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1, shadowRadius: 12, elevation: 6,
  },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  typeBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10,
  },
  typeText: { fontSize: 12, fontWeight: '800' },

  amount: { fontSize: 32, fontWeight: '900', marginTop: 12, letterSpacing: -1 },

  personRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 },
  personText: { color: theme.colors.textSecond, fontSize: 14, flex: 1 },
  knownBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 3,
    backgroundColor: theme.colors.income + '15', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8,
  },
  knownText: { color: theme.colors.income, fontSize: 10, fontWeight: '800' },

  // Known merchant section
  knownSection: { marginTop: 16 },
  knownInfo: { marginBottom: 12 },
  knownRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  knownShopName: { color: theme.colors.textPrimary, fontSize: 18, fontWeight: '800' },
  catPill: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 5,
    borderRadius: 10, marginTop: 8,
  },
  catPillText: { fontSize: 12, fontWeight: '700' },
  knownCount: { color: theme.colors.textMuted, fontSize: 11, marginTop: 6 },

  btnRow: { flexDirection: 'row', gap: 10 },
  quickSaveBtn: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 6, paddingVertical: 14, borderRadius: 14,
  },
  quickSaveText: { color: '#fff', fontSize: 15, fontWeight: '900' },
  editBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingHorizontal: 16, paddingVertical: 14, borderRadius: 14,
    backgroundColor: theme.colors.cardAlt,
  },
  editBtnText: { color: theme.colors.textSecond, fontSize: 13, fontWeight: '700' },

  // New merchant section
  newSection: { marginTop: 16 },
  fieldLabel: {
    color: theme.colors.textMuted, fontSize: 11, fontWeight: '700',
    letterSpacing: 1.5, marginBottom: 6, marginTop: 12,
  },
  inputWrap: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: theme.colors.bg, borderRadius: 12,
    paddingHorizontal: 14, paddingVertical: 12,
    borderWidth: 1, borderColor: theme.colors.border,
  },
  input: { flex: 1, color: theme.colors.textPrimary, fontSize: 15 },

  catSelector: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: theme.colors.bg, borderRadius: 12,
    paddingHorizontal: 14, paddingVertical: 12,
    borderWidth: 1, borderColor: theme.colors.border,
  },
  selectedCatRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  catIconSmall: { width: 28, height: 28, borderRadius: 8, justifyContent: 'center', alignItems: 'center' },
  selectedCatText: { fontSize: 14, fontWeight: '700' },
  catPlaceholder: { color: theme.colors.textMuted, fontSize: 14 },

  saveBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    paddingVertical: 16, borderRadius: 14, marginTop: 16,
  },
  saveBtnText: { color: '#fff', fontSize: 16, fontWeight: '900' },
  rememberHint: { color: theme.colors.textMuted, fontSize: 11, textAlign: 'center', marginTop: 8 },

  // Modal
  modalOverlay: {
    flex: 1, backgroundColor: 'rgba(0,0,0,0.7)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: theme.colors.card, borderTopLeftRadius: 24, borderTopRightRadius: 24,
    paddingTop: 20, maxHeight: '70%',
  },
  modalHeader: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 20, marginBottom: 16,
  },
  modalTitle: { color: theme.colors.textPrimary, fontSize: 18, fontWeight: '800' },
  modalScroll: { paddingHorizontal: 16 },
  modalGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingBottom: 40 },
  modalCatBtn: {
    width: '30%', alignItems: 'center', paddingVertical: 14,
    backgroundColor: theme.colors.bg, borderRadius: 14,
    borderWidth: 2, borderColor: 'transparent',
  },
  modalCatIcon: { width: 40, height: 40, borderRadius: 12, justifyContent: 'center', alignItems: 'center' },
  modalCatLabel: { color: theme.colors.textSecond, fontSize: 11, marginTop: 6, textAlign: 'center', fontWeight: '600' },
});

// Re-render only when the underlying transaction changes — callback identity alone
// shouldn't trigger a re-render (scan screen recreates them each render).
export default memo(AutoDetectCard, (prev, next) => {
  return prev.transaction === next.transaction;
});
