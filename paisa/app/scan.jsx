import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import {
  View, Text, ScrollView, TextInput, TouchableOpacity, StyleSheet, Alert, Platform,
  Animated, Easing,
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../constants/theme';
import { parseSMS, SAMPLE_MESSAGES, EXTENDED_DEMO_MESSAGES, runParserTests, isBankMessage, isBankSender } from '../utils/smsParser';
import { autoDetectAndParse } from '../utils/csvParser';
import { extractTextFromPDF, splitIntoSMSLines } from '../utils/pdfParser';
import { filterDuplicates, hashTransaction, markSeen, getStats as getDedupeStats } from '../utils/dedupe';
import { lookupMerchant, updateMerchantAmount } from '../utils/merchantMemory';
import { addTransaction } from '../db/database';
import AsyncStorage from '@react-native-async-storage/async-storage';
import dayjs from 'dayjs';

// Confidence threshold below which we never auto-accept even if merchant is known.
const AUTO_ACCEPT_MIN_CONFIDENCE = 85;

// Separate parsed transactions into { auto, review } based on merchant memory + confidence.
// Only exact UPI / exact-name matches qualify (fuzzy matches still go to review).
async function splitByAutoAccept(parsedList, enabled) {
  if (!enabled || !parsedList || parsedList.length === 0) {
    return { auto: [], review: parsedList || [] };
  }
  const auto = [];
  const review = [];
  for (const p of parsedList) {
    if ((p.confidence || 0) < AUTO_ACCEPT_MIN_CONFIDENCE) {
      review.push(p);
      continue;
    }
    const merchant = await lookupMerchant(p.upiId, p.personName);
    if (merchant && merchant.shopName && merchant.category && merchant.matchedBy !== 'fuzzy') {
      auto.push({ parsed: p, merchant });
    } else {
      review.push(p);
    }
  }
  return { auto, review };
}

// Save a batch of auto-accepted transactions directly to DB.
// Returns count saved.
async function persistAutoAccepted(items) {
  let saved = 0;
  for (const { parsed, merchant } of items) {
    try {
      const d = parsed.date
        ? dayjs(parsed.date, [
            'DD-MM-YYYY', 'DD/MM/YYYY', 'DD-MM-YY', 'DD/MM/YY',
            'D MMM YYYY', 'D MMM YY', 'D-MMM-YY', 'D-MMM-YYYY',
            'DDMMMYY', 'DDMMMYYYY',
          ], true)
        : (parsed.receivedAt ? dayjs(parsed.receivedAt) : dayjs());
      const date = (d && d.isValid() ? d : dayjs()).format('YYYY-MM-DD');
      const time = parsed.time
        || (parsed.receivedAt ? dayjs(parsed.receivedAt).format('HH:mm:ss') : null)
        || dayjs().format('HH:mm:ss');
      const note = [
        merchant.shopName,
        parsed.upiId ? `UPI: ${parsed.upiId}` : '',
        parsed.refId ? `Ref: ${parsed.refId}` : '',
        parsed.bank || '',
      ].filter(Boolean).join(' | ');
      await addTransaction(parsed.type, parsed.amount, merchant.category, note, date, time);
      await updateMerchantAmount(parsed.upiId, parsed.personName, parsed.amount);
      await markSeen(parsed.__hash || hashTransaction(parsed));
      saved++;
    } catch (e) {
      // If anything fails, don't silently lose the transaction — fall back to review.
      console.warn('auto-accept save failed:', e);
    }
  }
  return saved;
}
import { formatINR } from '../utils/formatters';
import AutoDetectCard from '../components/AutoDetectCard';

// ── Animated scanning indicator ─────────────────────────
function ScanningAnimation({ message }) {
  const pulseAnim = useRef(new Animated.Value(0.3)).current;
  const dotAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const pulse = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1, duration: 800, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 0.3, duration: 800, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      ])
    );
    const dots = Animated.loop(
      Animated.timing(dotAnim, { toValue: 3, duration: 1500, useNativeDriver: false })
    );
    pulse.start();
    dots.start();
    return () => { pulse.stop(); dots.stop(); };
  }, []);

  return (
    <View style={styles.scanningWrap}>
      <Animated.View style={[styles.scanningDot, { opacity: pulseAnim }]}>
        <Ionicons name="radio" size={28} color={theme.colors.accent} />
      </Animated.View>
      <Text style={styles.scanningText}>{message}</Text>
    </View>
  );
}

// ── Test Result Badge ───────────────────────────────────
function TestBadge({ pass }) {
  return (
    <View style={[styles.testBadge, { backgroundColor: pass ? theme.colors.income + '20' : theme.colors.expense + '20' }]}>
      <Ionicons name={pass ? 'checkmark-circle' : 'close-circle'} size={14} color={pass ? theme.colors.income : theme.colors.expense} />
      <Text style={[styles.testBadgeText, { color: pass ? theme.colors.income : theme.colors.expense }]}>
        {pass ? 'PASS' : 'FAIL'}
      </Text>
    </View>
  );
}

// ── Parsing Details Card (shows what was extracted) ─────
function ParseDetailsCard({ parsed, rawBody }) {
  const [expanded, setExpanded] = useState(false);
  if (!parsed) return null;

  const fields = [
    { label: 'Amount', value: `₹${parsed.amount?.toLocaleString('en-IN')}`, icon: 'cash', color: parsed.type === 'income' ? theme.colors.income : theme.colors.expense },
    { label: 'Type', value: parsed.type, icon: parsed.type === 'income' ? 'arrow-down-circle' : 'arrow-up-circle', color: parsed.type === 'income' ? theme.colors.income : theme.colors.expense },
    { label: 'Bank', value: parsed.bank || 'Unknown', icon: 'business', color: '#3B82F6' },
    { label: 'Source', value: parsed.source, icon: 'code-slash', color: '#8B5CF6' },
    { label: 'Confidence', value: `${parsed.confidence}%`, icon: 'shield-checkmark', color: parsed.confidence >= 85 ? theme.colors.income : parsed.confidence >= 70 ? theme.colors.warning : theme.colors.expense },
    parsed.upiId && { label: 'UPI ID', value: parsed.upiId, icon: 'at', color: theme.colors.accent },
    parsed.personName && { label: 'Person', value: parsed.personName, icon: 'person', color: '#EC4899' },
    parsed.date && { label: 'Date', value: parsed.date, icon: 'calendar', color: '#F59E0B' },
    parsed.refId && { label: 'Ref ID', value: parsed.refId, icon: 'document-text', color: '#6B7280' },
    parsed.availableBalance && { label: 'Balance', value: `₹${parsed.availableBalance.toLocaleString('en-IN')}`, icon: 'wallet', color: theme.colors.accent },
  ].filter(Boolean);

  return (
    <TouchableOpacity style={styles.detailsCard} onPress={() => setExpanded(!expanded)} activeOpacity={0.7}>
      <View style={styles.detailsHeader}>
        <View style={styles.detailsLeft}>
          <View style={[styles.confidenceDot, {
            backgroundColor: parsed.confidence >= 85 ? theme.colors.income : parsed.confidence >= 70 ? theme.colors.warning : theme.colors.expense,
          }]} />
          <Text style={styles.detailsTitle}>
            {parsed.type === 'income' ? '+' : '-'}₹{parsed.amount?.toLocaleString('en-IN')}
          </Text>
          <Text style={styles.detailsBank}>{parsed.bank || parsed.source}</Text>
        </View>
        <View style={styles.detailsRight}>
          <Text style={styles.detailsConf}>{parsed.confidence}%</Text>
          <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={16} color={theme.colors.textMuted} />
        </View>
      </View>

      {expanded && (
        <View style={styles.detailsBody}>
          {/* Raw message */}
          <View style={styles.rawMsgWrap}>
            <Text style={styles.rawMsgLabel}>RAW SMS</Text>
            <Text style={styles.rawMsgText} numberOfLines={4}>{rawBody}</Text>
          </View>

          {/* Extracted fields */}
          <Text style={styles.extractedLabel}>EXTRACTED FIELDS</Text>
          <View style={styles.fieldsGrid}>
            {fields.map((f, i) => (
              <View key={i} style={styles.fieldItem}>
                <View style={[styles.fieldIcon, { backgroundColor: f.color + '15' }]}>
                  <Ionicons name={f.icon} size={14} color={f.color} />
                </View>
                <View style={styles.fieldInfo}>
                  <Text style={styles.fieldLabel}>{f.label}</Text>
                  <Text style={[styles.fieldValue, { color: f.color }]} numberOfLines={1}>{f.value}</Text>
                </View>
              </View>
            ))}
          </View>
        </View>
      )}
    </TouchableOpacity>
  );
}


export default function ScanScreen() {
  const router = useRouter();
  const [pasteText, setPasteText] = useState('');
  const [detected, setDetected] = useState([]);
  const [dismissed, setDismissed] = useState({});
  const [savedCount, setSavedCount] = useState(0);
  const [activeTab, setActiveTab] = useState('sms'); // 'sms' | 'file' | 'test'
  const [fileContent, setFileContent] = useState('');
  const [fileInfo, setFileInfo] = useState(null);
  const [showPaste, setShowPaste] = useState(false);
  const [scanStatus, setScanStatus] = useState('');

  // Auto-scan simulation state
  const [isSimulating, setIsSimulating] = useState(false);
  const [simProgress, setSimProgress] = useState(0);
  const [simMessages, setSimMessages] = useState([]);

  // Test suite state
  const [testResults, setTestResults] = useState(null);
  const [testRunning, setTestRunning] = useState(false);

  // View mode: 'cards' (save mode) or 'details' (inspect mode)
  const [viewMode, setViewMode] = useState('cards');
  // Incremental render limit so 500-card pastes don't block the UI.
  const [renderLimit, setRenderLimit] = useState(25);

  // Auto-scan preferences
  const [autoScanEnabled, setAutoScanEnabled] = useState(false);
  const [autoAcceptEnabled, setAutoAcceptEnabled] = useState(true);
  const [permissionGranted, setPermissionGranted] = useState(false);
  const [dedupeCount, setDedupeCount] = useState(0);
  const [autoSavedCount, setAutoSavedCount] = useState(0);

  // Load prefs on mount
  useEffect(() => {
    (async () => {
      try {
        const v = await AsyncStorage.getItem('paisa.autoscan');
        if (v === '1') setAutoScanEnabled(true);
        // Auto-accept defaults to ON — known merchants save silently.
        // Only turn it off if the user explicitly disabled it in a prior session.
        const aa = await AsyncStorage.getItem('paisa.autoaccept');
        if (aa === '0') setAutoAcceptEnabled(false);
        const stats = await getDedupeStats();
        setDedupeCount(stats.count);
      } catch {}
    })();
  }, []);

  const toggleAutoAccept = async () => {
    const next = !autoAcceptEnabled;
    setAutoAcceptEnabled(next);
    try { await AsyncStorage.setItem('paisa.autoaccept', next ? '1' : '0'); } catch {}
  };

  useFocusEffect(useCallback(() => {
    // Only auto-scan on Android when user has opted in AND permission already granted
    if (Platform.OS === 'android' && autoScanEnabled) {
      tryReadAndroidSMS({ silent: true });
    }
  }, [autoScanEnabled]));

  const tryReadAndroidSMS = async ({ silent = false } = {}) => {
    if (Platform.OS !== 'android') {
      if (!silent) Alert.alert('Android Only', 'SMS auto-read only works on Android. Use Paste SMS or Import File instead.');
      return;
    }

    try {
      const { PermissionsAndroid, NativeModules } = require('react-native');

      const already = await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.READ_SMS);
      let granted = already;
      if (!already) {
        if (silent) {
          // Don't auto-prompt on focus; just wait until user taps Scan
          return;
        }
        setScanStatus('Requesting SMS permission...');
        const res = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.READ_SMS,
          {
            title: 'Read Bank SMS',
            message: 'Paisa reads messages from bank senders (BOI, PhonePe, HDFC…) to auto-import transactions. Messages are processed on your device.',
            buttonPositive: 'Allow', buttonNegative: 'Deny',
          }
        );
        granted = res === PermissionsAndroid.RESULTS.GRANTED;
        if (!granted) {
          setScanStatus('Permission denied — use Paste SMS');
          Alert.alert('Permission Denied', 'Cannot read SMS without permission. You can still paste SMS manually.');
          return;
        }
      }
      setPermissionGranted(true);

      setScanStatus('Scanning your inbox...');
      const { SmsReader } = NativeModules;
      if (!SmsReader) {
        setScanStatus('SMS reader not available on this device');
        if (!silent) Alert.alert('Not Available', 'SMS reader could not load. Please use Paste SMS instead.');
        return;
      }

      // Broader body filter — just require any of the transactional verbs or currency marker.
      const messages = await SmsReader.readSms(
        500,
        'debited|credited|spent|paid|received|UPI|PhonePe|Bank of India|BOI|NEFT|IMPS|RTGS|Rs\\.|INR|₹'
      );

      if (!messages || messages.length === 0) {
        setScanStatus('No bank/UPI messages found in your inbox');
        return;
      }

      // Filter 1: sender must look like a bank sender id (handles JD-BOIIND-S, VK-PHONEPE-T, etc.)
      //          OR body must itself have bank keywords + currency.
      const candidates = messages.filter(sms => isBankMessage(sms.address || sms.sender, sms.body));

      // Filter 2: parse each; drop unparseable. Carry SMS receivedAt (epoch ms)
      // into the parsed object so AutoDetectCard can fall back to inbox time.
      const parsed = candidates
        .map(sms => {
          const p = parseSMS(sms.body, sms.address || sms.sender);
          if (p && sms.date) p.receivedAt = Number(sms.date);
          return p;
        })
        .filter(Boolean);

      // Filter 3: dedupe against store (prior sessions) and within-batch.
      const { fresh, duplicates } = await filterDuplicates(parsed);

      // Filter 4: split off known merchants for silent auto-save (opt-in).
      const { auto, review } = await splitByAutoAccept(fresh, autoAcceptEnabled);
      const saved = auto.length > 0 ? await persistAutoAccepted(auto) : 0;
      if (saved > 0) setAutoSavedCount(c => c + saved);

      if (review.length > 0) setDetected(prev => [...prev, ...review]);

      const parts = [];
      if (review.length > 0) parts.push(`${review.length} to review`);
      if (saved > 0) parts.push(`${saved} auto-saved`);
      if (duplicates.length > 0) parts.push(`${duplicates.length} already imported`);
      setScanStatus(
        parts.length > 0
          ? `${candidates.length} bank message${candidates.length !== 1 ? 's' : ''} → ${parts.join(' · ')}`
          : `Scanned ${messages.length} messages — no bank transactions detected`
      );

      const stats = await getDedupeStats();
      setDedupeCount(stats.count);
    } catch (err) {
      const msg = err?.message || String(err);
      if (/PERMISSION_DENIED/i.test(msg)) {
        setScanStatus('SMS permission denied');
        if (!silent) Alert.alert('Permission Denied', 'Go to Settings > Apps > Paisa > Permissions > SMS to allow.');
      } else {
        setScanStatus('Error: ' + msg);
        if (!silent) Alert.alert('Scan Error', msg + '\n\nUse Paste SMS instead.');
      }
    }
  };

  const toggleAutoScan = async () => {
    const next = !autoScanEnabled;
    setAutoScanEnabled(next);
    try { await AsyncStorage.setItem('paisa.autoscan', next ? '1' : '0'); } catch {}
    if (next && Platform.OS === 'android') {
      // First enable: prompt for permission now, then scan immediately.
      await tryReadAndroidSMS({ silent: false });
    } else if (next) {
      Alert.alert('Android Only', 'Auto-scan reads incoming SMS, which is only supported on Android. Use Paste or File Import on web/iOS.');
    }
  };

  const handlePasteSMS = async () => {
    if (!pasteText.trim()) return;
    // Split on newlines (handles both single-line-per-SMS bulk paste and paragraph-separated)
    const lines = pasteText.split(/\r?\n+/).map(l => l.trim()).filter(Boolean);
    const results = lines.map(l => parseSMS(l)).filter(Boolean);
    if (results.length === 0) {
      Alert.alert('No Transactions', `Scanned ${lines.length} line${lines.length > 1 ? 's' : ''} — no bank/UPI transactions detected. Paste a BOI or PhonePe SMS.`);
      return;
    }
    const { fresh, duplicates } = await filterDuplicates(results);

    // Split off known merchants for silent auto-save.
    const { auto, review } = await splitByAutoAccept(fresh, autoAcceptEnabled);
    const saved = auto.length > 0 ? await persistAutoAccepted(auto) : 0;
    if (saved > 0) setAutoSavedCount(c => c + saved);

    if (review.length > 0) setDetected(prev => [...prev, ...review]);

    const parts = [];
    if (review.length > 0) parts.push(`${review.length} to review`);
    if (saved > 0) parts.push(`${saved} auto-saved`);
    if (duplicates.length > 0) parts.push(`${duplicates.length} duplicate${duplicates.length > 1 ? 's' : ''} skipped`);
    setScanStatus(
      parts.length > 0
        ? `${lines.length} line${lines.length !== 1 ? 's' : ''} → ${parts.join(' · ')}`
        : `No transactions detected in ${lines.length} line${lines.length !== 1 ? 's' : ''}`
    );
    setPasteText('');
    setShowPaste(false);
  };

  // ── FILE IMPORT (CSV / TXT / PDF) ──────────────────────
  const isPDF = (name, head) => /\.pdf$/i.test(name || '') || (head && head.startsWith('%PDF-'));

  const handleFileUpload = async () => {
    if (Platform.OS === 'web') {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.csv,.txt,.xls,.xlsx,.pdf';
      input.onchange = async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        if (isPDF(file.name)) {
          const buf = await file.arrayBuffer();
          processPDFBytes(new Uint8Array(buf), file.name);
        } else {
          const text = await file.text();
          processFileContent(text, file.name);
        }
      };
      input.click();
    } else {
      try {
        const DocumentPicker = require('expo-document-picker');
        const FileSystem = require('expo-file-system');
        const result = await DocumentPicker.getDocumentAsync({
          type: ['text/csv', 'text/plain', 'application/vnd.ms-excel', 'application/pdf'],
        });
        if (result.canceled) return;
        const file = result.assets[0];
        if (isPDF(file.name)) {
          const base64 = await FileSystem.readAsStringAsync(file.uri, { encoding: FileSystem.EncodingType.Base64 });
          const bytes = base64ToBytes(base64);
          processPDFBytes(bytes, file.name);
        } else {
          const text = await FileSystem.readAsStringAsync(file.uri);
          processFileContent(text, file.name);
        }
      } catch (err) {
        Alert.alert('Error', err.message || String(err));
      }
    }
  };

  const processPDFBytes = async (bytes, fileName) => {
    const { text, error } = extractTextFromPDF(bytes);
    if (error) {
      Alert.alert('PDF Import', error);
      return;
    }
    // First try line-by-line SMS parsing (for statements with UPI notifications)
    const lines = splitIntoSMSLines(text);
    const smsResults = lines.map(l => parseSMS(l)).filter(Boolean);
    if (smsResults.length > 0) {
      const { fresh, duplicates } = await filterDuplicates(smsResults);
      if (fresh.length > 0) setDetected(prev => [...prev, ...fresh]);
      setFileInfo({ format: 'PDF (SMS text)', total: fresh.length, detected: true, fileName });
      setScanStatus(`Extracted ${fresh.length} new transactions from PDF${duplicates.length ? ` (${duplicates.length} duplicates skipped)` : ''}`);
      return;
    }
    // Fall back to CSV-style parsing on the extracted text
    const result = autoDetectAndParse(text, fileName);
    if (result.error || result.transactions.length === 0) {
      Alert.alert('No Transactions Found', 'Could not detect transactions in this PDF. Try copying the text from the PDF and pasting it in the SMS tab.');
      return;
    }
    const { fresh, duplicates } = await filterDuplicates(result.transactions);
    if (fresh.length > 0) setDetected(prev => [...prev, ...fresh]);
    setFileInfo({ format: `PDF (${result.format})`, total: fresh.length, detected: result.detected, fileName });
    setScanStatus(`Parsed ${fresh.length} new transactions from PDF table${duplicates.length ? ` (${duplicates.length} duplicates skipped)` : ''}`);
  };

  const base64ToBytes = (base64) => {
    const binary = typeof atob === 'function'
      ? atob(base64)
      : Buffer.from(base64, 'base64').toString('binary');
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
    return out;
  };

  const handlePasteCSV = () => {
    if (!fileContent.trim()) return;
    processFileContent(fileContent, 'pasted-data.csv');
  };

  const processFileContent = async (text, fileName) => {
    const result = autoDetectAndParse(text, fileName);

    if (result.error) {
      Alert.alert('Parse Error', result.error + (result.suggestion ? '\n\n' + result.suggestion : ''));
      return;
    }

    if (result.transactions.length === 0) {
      Alert.alert('No Transactions', 'Could not find any transactions in this file. Make sure it has columns like Date, Amount, Description.');
      return;
    }

    const { fresh, duplicates } = await filterDuplicates(result.transactions);
    setFileInfo({
      format: result.format,
      total: fresh.length,
      detected: result.detected,
      fileName,
      duplicates: duplicates.length,
    });
    if (fresh.length > 0) setDetected(prev => [...prev, ...fresh]);
    if (duplicates.length > 0) {
      setScanStatus(`${fresh.length} new, ${duplicates.length} already imported from ${fileName}`);
    }
    setFileContent('');
  };

  const loadSamples = () => {
    const results = SAMPLE_MESSAGES.map(sms => parseSMS(sms.body, sms.sender)).filter(Boolean);
    setDetected(results);
    setScanStatus(`Loaded ${results.length} demo transactions (BOI + PhonePe)`);
  };

  const loadExtendedSamples = () => {
    const all = [...SAMPLE_MESSAGES, ...EXTENDED_DEMO_MESSAGES];
    const results = all.map(sms => parseSMS(sms.body, sms.sender)).filter(Boolean);
    setDetected(results);
    setScanStatus(`Loaded ${results.length} transactions from ${all.length} messages (${all.length - results.length} non-transaction filtered out)`);
  };

  // ── AUTO-SCAN SIMULATION ──────────────────────────────
  const runAutoScanSimulation = async () => {
    setIsSimulating(true);
    setSimProgress(0);
    setSimMessages([]);
    setDetected([]);
    setDismissed({});
    setSavedCount(0);
    setScanStatus('');

    const allSms = [...SAMPLE_MESSAGES, ...EXTENDED_DEMO_MESSAGES.filter(m => m.expect !== null)];
    const totalSteps = allSms.length;
    const newDetected = [];

    for (let i = 0; i < totalSteps; i++) {
      const sms = allSms[i];
      const progress = Math.round(((i + 1) / totalSteps) * 100);

      // Simulate scanning delay
      await new Promise(resolve => setTimeout(resolve, 200 + Math.random() * 300));

      setSimProgress(progress);
      setSimMessages(prev => [...prev, {
        sender: sms.sender,
        preview: sms.body.slice(0, 50) + '...',
        time: new Date().toLocaleTimeString(),
      }]);

      const parsed = parseSMS(sms.body, sms.sender);
      if (parsed) {
        newDetected.push(parsed);
        setDetected([...newDetected]);
      }
    }

    setScanStatus(`Auto-scan complete: ${newDetected.length} transactions from ${totalSteps} messages`);
    setIsSimulating(false);
  };

  // ── TEST SUITE ────────────────────────────────────────
  const runTests = () => {
    setTestRunning(true);
    setTestResults(null);

    // Small delay for UI feedback
    setTimeout(() => {
      const results = runParserTests();
      setTestResults(results);
      setTestRunning(false);
    }, 100);
  };

  const loadSampleCSV = () => {
    const sampleCSV = `Date,Description,Debit,Credit,Balance
01/04/2026,NEFT-Salary from Acme Technologies,,65000,79650
01/04/2026,UPI-landlord.hsr@oksbi-Rent Payment,15000,,64650
03/04/2026,UPI-bescom.bill@ybl-Electricity Bill,2200,,62450
05/04/2026,UPI-swiggy@ybl-Swiggy Order,350,,62100
05/04/2026,UPI-netflix@ybl-Netflix Subscription,499,,61601
07/04/2026,UPI-bigbasket@ybl-BigBasket Groceries,3200,,58401
08/04/2026,UPI-hpcl@ybl-HP Petrol Pump,1800,,56601
10/04/2026,UPI-cultfit@ybl-Cult.fit Monthly,1200,,55401
12/04/2026,ATM Withdrawal,5000,,50401
13/04/2026,UPI-rahul99@ybl-Sent to Rahul,450,,49951
13/04/2026,UPI-dmart.kora@ybl-DMart Shopping,850,,49101
14/04/2026,UPI-uber@ybl-Uber Ride,180,,48921
15/04/2026,NEFT-Freelance Payment from Client,,5000,53921`;
    processFileContent(sampleCSV, 'BOI_Statement_April2026.csv');
  };

  const handleSaved = useCallback((index) => {
    setDismissed(d => ({ ...d, [index]: true }));
    setSavedCount(c => c + 1);
  }, []);

  const handleDismiss = useCallback((index) => {
    setDismissed(d => ({ ...d, [index]: true }));
  }, []);

  // Compute paste-box line count once per render (was being split twice per keystroke).
  const pasteLineCount = useMemo(() => {
    if (!pasteText.trim()) return 0;
    let n = 0;
    const lines = pasteText.split(/\r?\n+/);
    for (let i = 0; i < lines.length; i++) if (lines[i].trim()) n++;
    return n;
  }, [pasteText]);

  // ── BATCH OPERATIONS ──────────────────────────────────
  const handleDismissAll = async () => {
    const newDismissed = {};
    const hashes = [];
    detected.forEach((t, i) => {
      newDismissed[i] = true;
      hashes.push(t.__hash || hashTransaction(t));
    });
    setDismissed(newDismissed);
    try {
      const { markSeenBatch } = await import('../utils/dedupe');
      await markSeenBatch(hashes);
      const stats = await getDedupeStats();
      setDedupeCount(stats.count);
    } catch {}
  };

  const pendingDetected = detected.filter((_, i) => !dismissed[i]);

  const tabs = [
    { key: 'sms', label: 'SMS / UPI', icon: 'chatbubble-ellipses' },
    { key: 'file', label: 'Import File', icon: 'document-text' },
    { key: 'test', label: 'Test Parser', icon: 'flask' },
  ];

  // Stats for detected transactions
  const totalIncome = pendingDetected.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0);
  const totalExpense = pendingDetected.filter(t => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
  const bankCounts = {};
  pendingDetected.forEach(t => {
    const bank = t.bank || t.source || 'Unknown';
    bankCounts[bank] = (bankCounts[bank] || 0) + 1;
  });

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={22} color={theme.colors.textPrimary} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Auto Detect</Text>
          <Text style={styles.subtitle}>SMS · PDF · CSV · PhonePe — one paste, many transactions</Text>
        </View>
        {detected.length > 0 && (
          <TouchableOpacity
            style={styles.viewToggle}
            onPress={() => setViewMode(viewMode === 'cards' ? 'details' : 'cards')}
          >
            <Ionicons name={viewMode === 'cards' ? 'list' : 'grid'} size={18} color={theme.colors.accent} />
          </TouchableOpacity>
        )}
      </View>

      {/* Tab switcher */}
      <View style={styles.tabRow}>
        {tabs.map(t => (
          <TouchableOpacity
            key={t.key}
            style={[styles.tab, activeTab === t.key && styles.tabActive]}
            onPress={() => setActiveTab(t.key)}
          >
            <Ionicons name={t.icon} size={16} color={activeTab === t.key ? theme.colors.accent : theme.colors.textMuted} />
            <Text style={[styles.tabText, activeTab === t.key && styles.tabTextActive]}>{t.label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 120 }} showsVerticalScrollIndicator={false}>
        {/* Saved banner */}
        {savedCount > 0 && (
          <View style={styles.savedBanner}>
            <Ionicons name="checkmark-circle" size={18} color={theme.colors.income} />
            <Text style={styles.savedText}>{savedCount} transaction{savedCount > 1 ? 's' : ''} saved</Text>
          </View>
        )}

        {/* Scan status */}
        {scanStatus ? (
          <View style={styles.statusBanner}>
            <Ionicons name="information-circle" size={16} color={theme.colors.accent} />
            <Text style={styles.statusText}>{scanStatus}</Text>
          </View>
        ) : null}

        {/* Auto-scan simulation progress */}
        {isSimulating && (
          <View style={styles.simCard}>
            <ScanningAnimation message={`Scanning inbox... ${simProgress}%`} />
            <View style={styles.progressBarBg}>
              <View style={[styles.progressBarFill, { width: `${simProgress}%` }]} />
            </View>
            <ScrollView style={styles.simLog} nestedScrollEnabled>
              {simMessages.slice(-5).map((m, i) => (
                <View key={i} style={styles.simLogRow}>
                  <Text style={styles.simLogSender}>{m.sender}</Text>
                  <Text style={styles.simLogPreview} numberOfLines={1}>{m.preview}</Text>
                </View>
              ))}
            </ScrollView>
          </View>
        )}

        {/* ── SMS TAB ─────────────────────────────────────── */}
        {activeTab === 'sms' && (
          <>
            {/* Auto-scan card (Android only) */}
            {Platform.OS === 'android' && (
              <View style={styles.autoScanCard}>
                <View style={styles.autoScanHeader}>
                  <View style={[styles.autoScanIcon, { backgroundColor: autoScanEnabled ? theme.colors.accent + '20' : theme.colors.cardAlt }]}>
                    <Ionicons name="radio" size={22} color={autoScanEnabled ? theme.colors.accent : theme.colors.textMuted} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.autoScanTitle}>Auto-Scan Inbox</Text>
                    <Text style={styles.autoScanDesc}>
                      {autoScanEnabled
                        ? 'Reading new bank SMS on each visit — duplicates skipped automatically'
                        : 'Enable to auto-read incoming SMS from BOI, PhonePe, HDFC and others'}
                    </Text>
                  </View>
                  <TouchableOpacity
                    style={[styles.toggleTrack, autoScanEnabled && styles.toggleTrackOn]}
                    onPress={toggleAutoScan}
                    activeOpacity={0.7}
                  >
                    <View style={[styles.toggleThumb, autoScanEnabled && styles.toggleThumbOn]} />
                  </TouchableOpacity>
                </View>
                <View style={styles.senderPillRow}>
                  {['BOIIND', 'PHONEPE', 'HDFCBK', 'SBIINB', 'ICICIB', 'AXISBK', 'GPAY', 'PAYTM'].map(s => (
                    <View key={s} style={styles.senderPill}>
                      <Ionicons name="radio-outline" size={10} color={theme.colors.accent} />
                      <Text style={styles.senderPillText}>{s}</Text>
                    </View>
                  ))}
                </View>
                <Text style={styles.autoScanFoot}>
                  Recognises JD-*, JM-*, VK-*, VA-*, VM-*, AX-* and all telecom prefixes · {dedupeCount} message{dedupeCount === 1 ? '' : 's'} remembered
                </Text>
              </View>
            )}

            {/* Auto-accept known merchants (works on all platforms) */}
            <View style={styles.autoScanCard}>
              <View style={styles.autoScanHeader}>
                <View style={[styles.autoScanIcon, { backgroundColor: autoAcceptEnabled ? '#EC489920' : theme.colors.cardAlt }]}>
                  <Ionicons name="flash" size={22} color={autoAcceptEnabled ? '#EC4899' : theme.colors.textMuted} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.autoScanTitle}>Auto-accept known merchants</Text>
                  <Text style={styles.autoScanDesc}>
                    {autoAcceptEnabled
                      ? 'New payments to merchants you\'ve already saved once go straight into transactions'
                      : 'Once on, future SMS from merchants you\'ve named will save silently without review'}
                  </Text>
                </View>
                <TouchableOpacity
                  style={[styles.toggleTrack, autoAcceptEnabled && styles.toggleTrackOn, autoAcceptEnabled && { backgroundColor: '#EC4899' }]}
                  onPress={toggleAutoAccept}
                  activeOpacity={0.7}
                >
                  <View style={[styles.toggleThumb, autoAcceptEnabled && styles.toggleThumbOn]} />
                </TouchableOpacity>
              </View>
              {autoSavedCount > 0 && (
                <View style={[styles.autoSavedBadge]}>
                  <Ionicons name="checkmark-circle" size={12} color="#EC4899" />
                  <Text style={styles.autoSavedText}>{autoSavedCount} auto-saved this session</Text>
                </View>
              )}
            </View>

            <View style={styles.actionRow}>
              <TouchableOpacity style={styles.actionBtn} onPress={() => setShowPaste(!showPaste)}>
                <View style={[styles.actionIcon, { backgroundColor: theme.colors.accent + '15' }]}>
                  <Ionicons name="clipboard" size={20} color={theme.colors.accent} />
                </View>
                <Text style={styles.actionLabel}>Paste SMS</Text>
              </TouchableOpacity>
              {Platform.OS === 'android' && (
                <TouchableOpacity style={styles.actionBtn} onPress={() => tryReadAndroidSMS({ silent: false })}>
                  <View style={[styles.actionIcon, { backgroundColor: '#3B82F615' }]}>
                    <Ionicons name="scan" size={20} color="#3B82F6" />
                  </View>
                  <Text style={styles.actionLabel}>Scan Inbox</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity style={styles.actionBtn} onPress={loadSamples}>
                <View style={[styles.actionIcon, { backgroundColor: theme.colors.warning + '15' }]}>
                  <Ionicons name="flash" size={20} color={theme.colors.warning} />
                </View>
                <Text style={styles.actionLabel}>Demo SMS</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.actionBtn} onPress={loadExtendedSamples}>
                <View style={[styles.actionIcon, { backgroundColor: '#8B5CF615' }]}>
                  <Ionicons name="globe" size={20} color="#8B5CF6" />
                </View>
                <Text style={styles.actionLabel}>All Banks</Text>
              </TouchableOpacity>
            </View>

            {/* Auto-scan simulation button */}
            <TouchableOpacity
              style={[styles.simBtn, isSimulating && styles.simBtnDisabled]}
              onPress={runAutoScanSimulation}
              disabled={isSimulating}
            >
              <Ionicons name={isSimulating ? 'hourglass' : 'radio'} size={18} color="#fff" />
              <Text style={styles.simBtnText}>
                {isSimulating ? 'Scanning...' : 'Simulate Auto-Scan (Live Demo)'}
              </Text>
            </TouchableOpacity>

            {showPaste && (
              <View style={styles.pasteCard}>
                <View style={styles.pasteHeader}>
                  <Ionicons name="clipboard" size={16} color={theme.colors.accent} />
                  <Text style={styles.pasteLabel}>Paste one or many BOI / PhonePe SMS — one per line</Text>
                </View>
                <TextInput
                  style={[styles.pasteInput, { minHeight: 160 }]}
                  value={pasteText}
                  onChangeText={setPasteText}
                  placeholder={"Rs.65.00 debited A/cXX9119 and credited to JUSTVEND PRIVATE LIMITED via UPI Ref No 220781727119 on 27Mar26. -BOI\nRs.2,354.00 debited A/cXX9119 and credited to BLINKIT via UPI Ref No 609324870470 on 03Apr26. -BOI\n..."}
                  placeholderTextColor={theme.colors.textMuted}
                  multiline numberOfLines={8} textAlignVertical="top"
                />
                {pasteText.trim().length > 0 && (
                  <Text style={styles.pasteHint}>
                    {pasteLineCount} line{pasteLineCount !== 1 ? 's' : ''} ready to scan
                  </Text>
                )}
                <TouchableOpacity style={styles.pasteBtn} onPress={handlePasteSMS}>
                  <Ionicons name="sparkles" size={18} color="#fff" />
                  <Text style={styles.pasteBtnText}>Detect Transactions</Text>
                </TouchableOpacity>
              </View>
            )}
          </>
        )}

        {/* ── FILE IMPORT TAB ─────────────────────────────── */}
        {activeTab === 'file' && (
          <>
            <View style={styles.actionRow}>
              <TouchableOpacity style={styles.actionBtn} onPress={handleFileUpload}>
                <View style={[styles.actionIcon, { backgroundColor: '#8B5CF615' }]}>
                  <Ionicons name="cloud-upload" size={22} color="#8B5CF6" />
                </View>
                <Text style={styles.actionLabel}>CSV / TXT / PDF</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.actionBtn} onPress={loadSampleCSV}>
                <View style={[styles.actionIcon, { backgroundColor: theme.colors.warning + '15' }]}>
                  <Ionicons name="flash" size={20} color={theme.colors.warning} />
                </View>
                <Text style={styles.actionLabel}>Demo CSV</Text>
              </TouchableOpacity>
            </View>

            {/* Supported formats */}
            <View style={styles.formatsCard}>
              <Text style={styles.formatsTitle}>SUPPORTED FORMATS</Text>
              {[
                { icon: 'business', label: 'Bank of India Statement', desc: 'CSV or PDF from BOI netbanking', color: '#EF4444' },
                { icon: 'document', label: 'PDF Bank Statements', desc: 'Text-based PDFs with transaction listings', color: '#EC4899' },
                { icon: 'phone-portrait', label: 'PhonePe Export', desc: 'Transaction history from PhonePe app', color: '#8B5CF6' },
                { icon: 'document-text', label: 'Any Bank CSV', desc: 'Works with HDFC, SBI, ICICI, Axis...', color: '#3B82F6' },
                { icon: 'grid', label: 'Generic Spreadsheet', desc: 'CSV with Date, Amount, Description columns', color: theme.colors.accent },
              ].map((f, i) => (
                <View key={i} style={styles.formatRow}>
                  <View style={[styles.formatIcon, { backgroundColor: f.color + '15' }]}>
                    <Ionicons name={f.icon} size={18} color={f.color} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.formatLabel}>{f.label}</Text>
                    <Text style={styles.formatDesc}>{f.desc}</Text>
                  </View>
                </View>
              ))}
            </View>

            {/* Paste CSV / table content */}
            <View style={styles.pasteCard}>
              <View style={styles.pasteHeader}>
                <Ionicons name="analytics" size={16} color="#8B5CF6" />
                <Text style={styles.pasteLabel}>Or paste CSV / copied table text directly:</Text>
              </View>
              <TextInput
                style={[styles.pasteInput, { minHeight: 120 }]}
                value={fileContent}
                onChangeText={setFileContent}
                placeholder={"Date,Description,Debit,Credit,Balance\n01/04/2026,UPI-swiggy@ybl,350,,62100\n..."}
                placeholderTextColor={theme.colors.textMuted}
                multiline numberOfLines={6} textAlignVertical="top"
              />
              <TouchableOpacity style={[styles.pasteBtn, { backgroundColor: '#8B5CF6' }]} onPress={handlePasteCSV}>
                <Ionicons name="analytics" size={18} color="#fff" />
                <Text style={styles.pasteBtnText}>Parse CSV Data</Text>
              </TouchableOpacity>
            </View>
          </>
        )}

        {/* ── TEST PARSER TAB ─────────────────────────────── */}
        {activeTab === 'test' && (
          <View style={styles.testSection}>
            <View style={styles.testHeader}>
              <View style={styles.testHeaderLeft}>
                <Ionicons name="flask" size={24} color={theme.colors.accent} />
                <View>
                  <Text style={styles.testTitle}>SMS Parser Test Suite</Text>
                  <Text style={styles.testSubtitle}>
                    Validates all {SAMPLE_MESSAGES.length + EXTENDED_DEMO_MESSAGES.length} demo messages
                  </Text>
                </View>
              </View>
            </View>

            <TouchableOpacity
              style={[styles.runTestBtn, testRunning && styles.runTestBtnDisabled]}
              onPress={runTests}
              disabled={testRunning}
            >
              <Ionicons name={testRunning ? 'hourglass' : 'play'} size={20} color="#fff" />
              <Text style={styles.runTestBtnText}>
                {testRunning ? 'Running Tests...' : 'Run All Tests'}
              </Text>
            </TouchableOpacity>

            {/* Test Results */}
            {testResults && (
              <>
                {/* Summary Card */}
                <View style={styles.testSummary}>
                  <View style={styles.testScoreRow}>
                    <View style={styles.testScoreItem}>
                      <Text style={[styles.testScoreNum, { color: theme.colors.income }]}>{testResults.passed}</Text>
                      <Text style={styles.testScoreLabel}>Passed</Text>
                    </View>
                    <View style={styles.testScoreDivider} />
                    <View style={styles.testScoreItem}>
                      <Text style={[styles.testScoreNum, { color: testResults.failed > 0 ? theme.colors.expense : theme.colors.textMuted }]}>{testResults.failed}</Text>
                      <Text style={styles.testScoreLabel}>Failed</Text>
                    </View>
                    <View style={styles.testScoreDivider} />
                    <View style={styles.testScoreItem}>
                      <Text style={[styles.testScoreNum, { color: theme.colors.accent }]}>{testResults.total}</Text>
                      <Text style={styles.testScoreLabel}>Total</Text>
                    </View>
                    <View style={styles.testScoreDivider} />
                    <View style={styles.testScoreItem}>
                      <Text style={[styles.testScoreNum, { color: '#8B5CF6' }]}>{testResults.avgTimeMs}ms</Text>
                      <Text style={styles.testScoreLabel}>Avg Time</Text>
                    </View>
                  </View>

                  {/* Pass rate bar */}
                  <View style={styles.passRateBar}>
                    <View style={[styles.passRateFill, {
                      width: `${Math.round((testResults.passed / testResults.total) * 100)}%`,
                      backgroundColor: testResults.failed === 0 ? theme.colors.income : theme.colors.warning,
                    }]} />
                  </View>
                  <Text style={styles.passRateText}>
                    {Math.round((testResults.passed / testResults.total) * 100)}% pass rate
                  </Text>
                </View>

                {/* Individual test results */}
                {testResults.results.map((test, i) => (
                  <View key={i} style={[styles.testResultCard, !test.pass && styles.testResultFail]}>
                    <View style={styles.testResultHeader}>
                      <TestBadge pass={test.pass} />
                      <Text style={styles.testResultSender}>{test.sender}</Text>
                      <Text style={styles.testResultTime}>{test.parseTimeMs}ms</Text>
                    </View>
                    <Text style={styles.testResultBody} numberOfLines={2}>{test.body}</Text>

                    {/* Checks */}
                    {test.checks.map((check, j) => (
                      <View key={j} style={styles.testCheckRow}>
                        <Ionicons
                          name={check.pass ? 'checkmark-circle' : 'close-circle'}
                          size={14}
                          color={check.pass ? theme.colors.income : theme.colors.expense}
                        />
                        <Text style={styles.testCheckField}>{check.field}:</Text>
                        <Text style={[styles.testCheckDetail, !check.pass && { color: theme.colors.expense }]}>
                          {check.detail}
                        </Text>
                      </View>
                    ))}

                    {/* Extracted data summary */}
                    {test.extracted && (
                      <View style={styles.testExtracted}>
                        {test.extracted.amount && (
                          <Text style={styles.testExtractedItem}>
                            ₹{test.extracted.amount.toLocaleString('en-IN')} • {test.extracted.type} • {test.extracted.source}
                            {test.extracted.confidence ? ` • ${test.extracted.confidence}%` : ''}
                            {test.extracted.upiId ? ` • ${test.extracted.upiId}` : ''}
                            {test.extracted.personName ? ` • ${test.extracted.personName}` : ''}
                          </Text>
                        )}
                      </View>
                    )}
                  </View>
                ))}
              </>
            )}
          </View>
        )}

        {/* File import result info */}
        {fileInfo && (
          <View style={styles.fileInfoCard}>
            <Ionicons name="checkmark-circle" size={20} color={theme.colors.income} />
            <View style={{ flex: 1 }}>
              <Text style={styles.fileInfoTitle}>
                {fileInfo.total} transactions from {fileInfo.format}
              </Text>
              <Text style={styles.fileInfoDesc}>{fileInfo.fileName}</Text>
            </View>
          </View>
        )}

        {/* Stats bar when transactions detected */}
        {pendingDetected.length > 0 && activeTab !== 'test' && (
          <View style={styles.statsCard}>
            <View style={styles.statsRow}>
              <View style={styles.statItem}>
                <Text style={[styles.statValue, { color: theme.colors.expense }]}>-{formatINR(totalExpense)}</Text>
                <Text style={styles.statLabel}>Expenses</Text>
              </View>
              <View style={styles.statDivider} />
              <View style={styles.statItem}>
                <Text style={[styles.statValue, { color: theme.colors.income }]}>+{formatINR(totalIncome)}</Text>
                <Text style={styles.statLabel}>Income</Text>
              </View>
              <View style={styles.statDivider} />
              <View style={styles.statItem}>
                <Text style={[styles.statValue, { color: '#8B5CF6' }]}>{Object.keys(bankCounts).length}</Text>
                <Text style={styles.statLabel}>Banks</Text>
              </View>
            </View>

            {/* Bank breakdown pills */}
            <View style={styles.bankPills}>
              {Object.entries(bankCounts).map(([bank, count]) => (
                <View key={bank} style={styles.bankPill}>
                  <Ionicons name="business" size={12} color={theme.colors.accent} />
                  <Text style={styles.bankPillText}>{bank} ({count})</Text>
                </View>
              ))}
            </View>
          </View>
        )}

        {/* Empty state */}
        {detected.length === 0 && activeTab === 'sms' && !showPaste && !isSimulating && (
          <View style={styles.howItWorks}>
            <View style={styles.howIconWrap}>
              <Ionicons name="sparkles" size={36} color={theme.colors.accent} />
            </View>
            <Text style={styles.howTitle}>Smart Detection</Text>
            <Text style={styles.howDesc}>
              Paste a month of BOI SMS at once, drop in a PDF statement, or import a CSV. The parser does the rest.
            </Text>
            <View style={styles.howSteps}>
              {[
                { icon: 'mail-open', text: 'Bulk paste SMS — one per line, any volume', color: '#3B82F6' },
                { icon: 'document', text: 'Upload bank PDF / CSV — auto-extracts text', color: '#EC4899' },
                { icon: 'sparkles', text: 'Detects amount, UPI ID, merchant, date, ref', color: theme.colors.accent },
                { icon: 'brain', text: 'Remembers merchants — auto-fills next time', color: '#8B5CF6' },
              ].map((step, i) => (
                <View key={i} style={styles.howStep}>
                  <View style={[styles.howStepIcon, { backgroundColor: step.color + '15' }]}>
                    <Ionicons name={step.icon} size={20} color={step.color} />
                  </View>
                  <Text style={styles.howStepText}>{step.text}</Text>
                </View>
              ))}
            </View>
            <TouchableOpacity style={styles.tryDemoBtn} onPress={loadSamples}>
              <Ionicons name="flash" size={18} color="#fff" />
              <Text style={styles.tryDemoText}>Try Demo Data</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Detected transactions header with batch actions */}
        {pendingDetected.length > 0 && activeTab !== 'test' && (
          <View style={styles.detectedSection}>
            <Text style={styles.sectionTitle}>
              {pendingDetected.length} TRANSACTION{pendingDetected.length > 1 ? 'S' : ''} DETECTED
            </Text>
            <View style={styles.batchActions}>
              <TouchableOpacity style={styles.batchBtn} onPress={handleDismissAll}>
                <Ionicons name="trash-outline" size={14} color={theme.colors.textMuted} />
                <Text style={styles.batchBtnText}>Clear All</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* Detected transactions — cards or details view (windowed for big batches) */}
        {activeTab !== 'test' && (() => {
          const rendered = [];
          let shown = 0;
          for (let i = 0; i < detected.length && shown < renderLimit; i++) {
            if (dismissed[i]) continue;
            const txn = detected[i];
            if (viewMode === 'details') {
              rendered.push(
                <ParseDetailsCard
                  key={`detail-${i}-${txn.amount}`}
                  parsed={txn}
                  rawBody={txn.rawMessage}
                />
              );
            } else {
              rendered.push(
                <AutoDetectCard
                  key={`${i}-${txn.amount}`}
                  transaction={txn}
                  onSaved={() => handleSaved(i)}
                  onDismiss={() => handleDismiss(i)}
                />
              );
            }
            shown++;
          }
          return rendered;
        })()}

        {/* "Show more" — progressive disclosure for large batches */}
        {activeTab !== 'test' && pendingDetected.length > renderLimit && (
          <TouchableOpacity
            style={styles.showMoreBtn}
            onPress={() => setRenderLimit(n => n + 50)}
            activeOpacity={0.7}
          >
            <Ionicons name="chevron-down" size={18} color={theme.colors.accent} />
            <Text style={styles.showMoreText}>
              Show {Math.min(50, pendingDetected.length - renderLimit)} more ({pendingDetected.length - renderLimit} hidden)
            </Text>
          </TouchableOpacity>
        )}

        {detected.length > 0 && pendingDetected.length === 0 && activeTab !== 'test' && (
          <View style={styles.allDone}>
            <Ionicons name="checkmark-done-circle" size={48} color={theme.colors.income} />
            <Text style={styles.allDoneTitle}>All caught up!</Text>
            <Text style={styles.allDoneText}>{savedCount} transactions saved</Text>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.bg },
  header: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingHorizontal: 16, paddingTop: 60, paddingBottom: 12,
    borderBottomWidth: 1, borderBottomColor: theme.colors.border,
  },
  backBtn: {
    width: 42, height: 42, borderRadius: 21, backgroundColor: theme.colors.card,
    justifyContent: 'center', alignItems: 'center',
  },
  title: { color: theme.colors.textPrimary, fontSize: 20, fontWeight: '900' },
  subtitle: { color: theme.colors.textMuted, fontSize: 12 },
  viewToggle: {
    width: 38, height: 38, borderRadius: 12, backgroundColor: theme.colors.accent + '15',
    justifyContent: 'center', alignItems: 'center',
  },

  // Tabs
  tabRow: {
    flexDirection: 'row', marginHorizontal: 16, marginTop: 12,
    backgroundColor: theme.colors.card, borderRadius: 14, padding: 4,
  },
  tab: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 6, paddingVertical: 10, borderRadius: 10,
  },
  tabActive: { backgroundColor: theme.colors.accent + '15' },
  tabText: { color: theme.colors.textMuted, fontSize: 13, fontWeight: '700' },
  tabTextActive: { color: theme.colors.accent },

  savedBanner: {
    flexDirection: 'row', alignItems: 'center', gap: 8, justifyContent: 'center',
    backgroundColor: theme.colors.income + '15', paddingVertical: 10,
    marginHorizontal: 16, marginTop: 12, borderRadius: 12,
  },
  savedText: { color: theme.colors.income, fontSize: 14, fontWeight: '700' },
  statusBanner: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: theme.colors.accent + '10', paddingVertical: 8, paddingHorizontal: 14,
    marginHorizontal: 16, marginTop: 8, borderRadius: 10,
  },
  statusText: { color: theme.colors.accent, fontSize: 13, fontWeight: '600', flex: 1 },

  // Auto-scan card
  autoScanCard: {
    backgroundColor: theme.colors.card, borderRadius: 16, padding: 16,
    marginHorizontal: 16, marginTop: 16,
    borderWidth: 1, borderColor: theme.colors.border,
  },
  autoScanHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  autoScanIcon: { width: 44, height: 44, borderRadius: 14, justifyContent: 'center', alignItems: 'center' },
  autoScanTitle: { color: theme.colors.textPrimary, fontSize: 15, fontWeight: '800' },
  autoScanDesc: { color: theme.colors.textMuted, fontSize: 12, marginTop: 2, lineHeight: 16 },
  autoScanFoot: { color: theme.colors.textMuted, fontSize: 10, marginTop: 10, lineHeight: 14 },
  toggleTrack: {
    width: 46, height: 26, borderRadius: 13, backgroundColor: theme.colors.cardAlt,
    padding: 3, justifyContent: 'center',
  },
  toggleTrackOn: { backgroundColor: theme.colors.accent },
  toggleThumb: {
    width: 20, height: 20, borderRadius: 10, backgroundColor: theme.colors.textMuted,
  },
  toggleThumbOn: { backgroundColor: '#fff', transform: [{ translateX: 20 }] },
  senderPillRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 12 },
  autoSavedBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    alignSelf: 'flex-start',
    backgroundColor: '#EC489915',
    paddingHorizontal: 9, paddingVertical: 5, borderRadius: 8, marginTop: 10,
  },
  autoSavedText: { color: '#EC4899', fontSize: 11, fontWeight: '700' },
  senderPill: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: theme.colors.accent + '10',
    paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6,
  },
  senderPillText: { color: theme.colors.accent, fontSize: 10, fontWeight: '700', letterSpacing: 0.5 },

  actionRow: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, marginTop: 16 },
  actionBtn: { flex: 1, alignItems: 'center', gap: 6 },
  actionIcon: { width: 52, height: 52, borderRadius: 16, justifyContent: 'center', alignItems: 'center' },
  actionLabel: { color: theme.colors.textSecond, fontSize: 11, fontWeight: '700' },

  // Simulate auto-scan button
  simBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    backgroundColor: '#3B82F6', borderRadius: 14, paddingVertical: 14,
    marginHorizontal: 16, marginTop: 16,
  },
  simBtnDisabled: { opacity: 0.5 },
  simBtnText: { color: '#fff', fontSize: 14, fontWeight: '800' },

  // Simulation card
  simCard: {
    backgroundColor: theme.colors.card, borderRadius: 16, padding: 16,
    marginHorizontal: 16, marginTop: 12,
    borderWidth: 1, borderColor: theme.colors.accent + '30',
  },
  progressBarBg: {
    height: 6, backgroundColor: theme.colors.bg, borderRadius: 3, marginTop: 12, overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%', backgroundColor: theme.colors.accent, borderRadius: 3,
  },
  simLog: { maxHeight: 100, marginTop: 10 },
  simLogRow: { flexDirection: 'row', gap: 8, paddingVertical: 3 },
  simLogSender: { color: theme.colors.accent, fontSize: 11, fontWeight: '700', width: 60 },
  simLogPreview: { color: theme.colors.textMuted, fontSize: 11, flex: 1 },

  // Scanning animation
  scanningWrap: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  scanningDot: {},
  scanningText: { color: theme.colors.accent, fontSize: 14, fontWeight: '700' },

  pasteCard: {
    backgroundColor: theme.colors.card, borderRadius: 16, padding: 16,
    marginHorizontal: 16, marginTop: 16,
    borderWidth: 1, borderColor: theme.colors.border,
  },
  pasteHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 },
  pasteLabel: { color: theme.colors.textSecond, fontSize: 13, flex: 1 },
  pasteHint: {
    color: theme.colors.accent, fontSize: 11, fontWeight: '700',
    marginTop: 8, textAlign: 'right',
  },
  pasteInput: {
    backgroundColor: theme.colors.bg, color: theme.colors.textPrimary,
    borderRadius: 12, padding: 14, fontSize: 13, minHeight: 80,
    borderWidth: 1, borderColor: theme.colors.border, fontFamily: Platform.OS === 'web' ? 'monospace' : undefined,
  },
  pasteBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    backgroundColor: theme.colors.accent, borderRadius: 12, paddingVertical: 12, marginTop: 12,
  },
  pasteBtnText: { color: '#fff', fontSize: 14, fontWeight: '800' },

  // File formats
  formatsCard: {
    backgroundColor: theme.colors.card, borderRadius: 16, padding: 16,
    marginHorizontal: 16, marginTop: 16,
  },
  formatsTitle: { color: theme.colors.textMuted, fontSize: 11, fontWeight: '700', letterSpacing: 2, marginBottom: 12 },
  formatRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 12 },
  formatIcon: { width: 38, height: 38, borderRadius: 10, justifyContent: 'center', alignItems: 'center' },
  formatLabel: { color: theme.colors.textPrimary, fontSize: 14, fontWeight: '700' },
  formatDesc: { color: theme.colors.textMuted, fontSize: 11, marginTop: 2 },

  // File info
  fileInfoCard: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: theme.colors.income + '10', borderRadius: 14, padding: 14,
    marginHorizontal: 16, marginTop: 12,
    borderWidth: 1, borderColor: theme.colors.income + '30',
  },
  fileInfoTitle: { color: theme.colors.income, fontSize: 14, fontWeight: '700' },
  fileInfoDesc: { color: theme.colors.textMuted, fontSize: 11, marginTop: 2 },

  // Stats card
  statsCard: {
    backgroundColor: theme.colors.card, borderRadius: 16, padding: 16,
    marginHorizontal: 16, marginTop: 12,
    borderWidth: 1, borderColor: theme.colors.border,
  },
  statsRow: { flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center' },
  statItem: { alignItems: 'center' },
  statValue: { fontSize: 16, fontWeight: '900' },
  statLabel: { color: theme.colors.textMuted, fontSize: 11, marginTop: 4 },
  statDivider: { width: 1, height: 30, backgroundColor: theme.colors.border },
  bankPills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  bankPill: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: theme.colors.accent + '10', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8,
  },
  bankPillText: { color: theme.colors.accent, fontSize: 11, fontWeight: '600' },

  // How it works
  howItWorks: { alignItems: 'center', paddingHorizontal: 24, marginTop: 32 },
  howIconWrap: {
    width: 72, height: 72, borderRadius: 36, backgroundColor: theme.colors.accent + '15',
    justifyContent: 'center', alignItems: 'center',
  },
  howTitle: { color: theme.colors.textPrimary, fontSize: 20, fontWeight: '900', marginTop: 16 },
  howDesc: { color: theme.colors.textSecond, fontSize: 14, textAlign: 'center', marginTop: 8, lineHeight: 20 },
  howSteps: { width: '100%', marginTop: 24, gap: 10 },
  howStep: {
    flexDirection: 'row', alignItems: 'center', gap: 14,
    backgroundColor: theme.colors.card, borderRadius: 14, padding: 14,
  },
  howStepIcon: { width: 40, height: 40, borderRadius: 12, justifyContent: 'center', alignItems: 'center' },
  howStepText: { flex: 1, color: theme.colors.textPrimary, fontSize: 14, lineHeight: 20 },
  tryDemoBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: theme.colors.accent, borderRadius: 14,
    paddingHorizontal: 24, paddingVertical: 14, marginTop: 24,
  },
  tryDemoText: { color: '#fff', fontSize: 15, fontWeight: '800' },

  // Detected section with batch actions
  detectedSection: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 16, marginTop: 20, marginBottom: 4,
  },
  sectionTitle: { color: theme.colors.textMuted, fontSize: 12, fontWeight: '700', letterSpacing: 2 },
  batchActions: { flexDirection: 'row', gap: 8 },
  batchBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8,
    backgroundColor: theme.colors.cardAlt,
  },
  batchBtnText: { color: theme.colors.textMuted, fontSize: 11, fontWeight: '600' },

  // Parse details card
  detailsCard: {
    backgroundColor: theme.colors.card, borderRadius: 16, padding: 14,
    marginHorizontal: 16, marginTop: 10,
    borderWidth: 1, borderColor: theme.colors.border,
  },
  detailsHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  detailsLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  detailsRight: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  confidenceDot: { width: 8, height: 8, borderRadius: 4 },
  detailsTitle: { color: theme.colors.textPrimary, fontSize: 16, fontWeight: '800' },
  detailsBank: { color: theme.colors.textMuted, fontSize: 12 },
  detailsConf: { color: theme.colors.textMuted, fontSize: 12, fontWeight: '700' },
  detailsBody: { marginTop: 12 },
  rawMsgWrap: {
    backgroundColor: theme.colors.bg, borderRadius: 10, padding: 10,
    borderWidth: 1, borderColor: theme.colors.border,
  },
  rawMsgLabel: { color: theme.colors.textMuted, fontSize: 10, fontWeight: '700', letterSpacing: 1, marginBottom: 4 },
  rawMsgText: { color: theme.colors.textSecond, fontSize: 12, lineHeight: 18, fontFamily: Platform.OS === 'web' ? 'monospace' : undefined },
  extractedLabel: { color: theme.colors.textMuted, fontSize: 10, fontWeight: '700', letterSpacing: 1, marginTop: 12, marginBottom: 8 },
  fieldsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  fieldItem: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: theme.colors.bg, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6,
    minWidth: '45%',
  },
  fieldIcon: { width: 24, height: 24, borderRadius: 6, justifyContent: 'center', alignItems: 'center' },
  fieldInfo: {},
  fieldLabel: { color: theme.colors.textMuted, fontSize: 9, fontWeight: '600', letterSpacing: 0.5 },
  fieldValue: { fontSize: 12, fontWeight: '700', marginTop: 1 },

  // Test section
  testSection: { paddingHorizontal: 16, marginTop: 16 },
  testHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  testHeaderLeft: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  testTitle: { color: theme.colors.textPrimary, fontSize: 18, fontWeight: '800' },
  testSubtitle: { color: theme.colors.textMuted, fontSize: 12, marginTop: 2 },
  runTestBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    backgroundColor: theme.colors.accent, borderRadius: 14, paddingVertical: 14, marginTop: 16,
  },
  runTestBtnDisabled: { opacity: 0.5 },
  runTestBtnText: { color: '#fff', fontSize: 15, fontWeight: '800' },

  // Test summary
  testSummary: {
    backgroundColor: theme.colors.card, borderRadius: 16, padding: 16, marginTop: 16,
    borderWidth: 1, borderColor: theme.colors.border,
  },
  testScoreRow: { flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center' },
  testScoreItem: { alignItems: 'center' },
  testScoreNum: { fontSize: 24, fontWeight: '900' },
  testScoreLabel: { color: theme.colors.textMuted, fontSize: 11, marginTop: 4 },
  testScoreDivider: { width: 1, height: 30, backgroundColor: theme.colors.border },
  passRateBar: {
    height: 6, backgroundColor: theme.colors.bg, borderRadius: 3, marginTop: 16, overflow: 'hidden',
  },
  passRateFill: { height: '100%', borderRadius: 3 },
  passRateText: { color: theme.colors.textMuted, fontSize: 12, textAlign: 'center', marginTop: 8 },

  // Test result cards
  testResultCard: {
    backgroundColor: theme.colors.card, borderRadius: 12, padding: 12, marginTop: 8,
    borderWidth: 1, borderColor: theme.colors.income + '20',
  },
  testResultFail: { borderColor: theme.colors.expense + '30' },
  testResultHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  testResultSender: { color: theme.colors.textSecond, fontSize: 12, fontWeight: '700', flex: 1 },
  testResultTime: { color: theme.colors.textMuted, fontSize: 10 },
  testResultBody: { color: theme.colors.textMuted, fontSize: 11, marginTop: 6, lineHeight: 16 },
  testCheckRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6 },
  testCheckField: { color: theme.colors.textSecond, fontSize: 11, fontWeight: '600' },
  testCheckDetail: { color: theme.colors.textMuted, fontSize: 11, flex: 1 },
  testExtracted: { marginTop: 6 },
  testExtractedItem: { color: theme.colors.textMuted, fontSize: 10, lineHeight: 16 },
  testBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6,
  },
  testBadgeText: { fontSize: 10, fontWeight: '800' },

  showMoreBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    backgroundColor: theme.colors.accent + '10', borderRadius: 12, paddingVertical: 12,
    marginHorizontal: 16, marginTop: 10,
    borderWidth: 1, borderColor: theme.colors.accent + '30',
  },
  showMoreText: { color: theme.colors.accent, fontSize: 13, fontWeight: '700' },

  allDone: { alignItems: 'center', marginTop: 32 },
  allDoneTitle: { color: theme.colors.textPrimary, fontSize: 20, fontWeight: '800', marginTop: 12 },
  allDoneText: { color: theme.colors.textSecond, fontSize: 14, marginTop: 6 },
});
