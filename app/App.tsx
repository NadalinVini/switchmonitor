import { useURL } from 'expo-linking';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { QrScanner } from './src/components/QrScanner';
import { parsePairingLink, type PairingInfo } from './src/pairing';
import { ComputersScreen } from './src/screens/ComputersScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { SwitchScreen } from './src/screens/SwitchScreen';
import { StoreProvider, useStore } from './src/store';
import { colors } from './src/ui';

type Tab = 'switch' | 'computers' | 'settings';

const TABS: { key: Tab; label: string }[] = [
  { key: 'switch', label: 'Trocar' },
  { key: 'computers', label: 'Computadores' },
  { key: 'settings', label: 'Configurações' },
];

function Main() {
  const { ready, pairComputer } = useStore();
  const [tab, setTab] = useState<Tab>('switch');
  const [scanning, setScanning] = useState(false);
  const [pairing, setPairing] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const url = useURL();
  const handledUrl = useRef<string | null>(null);

  const pair = useCallback(
    async (info: PairingInfo) => {
      setScanning(false);
      setPairing(true);
      const result = await pairComputer(info);
      setPairing(false);
      setNotice({ ok: result.ok, text: result.message });
      if (result.ok) setTab('switch');
    },
    [pairComputer],
  );

  // QR code do launcher lido pela câmera do iPhone: o Expo Go abre o app com o link .../--/pair?... e já pareia.
  useEffect(() => {
    if (!ready || !url || handledUrl.current === url) return;
    const info = parsePairingLink(url);
    if (!info) return;
    handledUrl.current = url;
    pair(info);
  }, [ready, url, pair]);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 5000);
    return () => clearTimeout(t);
  }, [notice]);

  if (!ready) {
    return (
      <View style={[styles.flex, styles.center]}>
        <ActivityIndicator color={colors.text} />
      </View>
    );
  }

  return (
    <View style={styles.flex}>
      {(pairing || notice) && (
        <View style={[styles.banner, { borderColor: pairing ? colors.accent : notice?.ok ? colors.ok : colors.danger }]}>
          {pairing && <ActivityIndicator color={colors.text} style={{ marginRight: 10 }} />}
          <Text style={styles.bannerText}>{pairing ? 'Pareando com o computador…' : notice?.text}</Text>
        </View>
      )}
      <View style={styles.flex}>
        {tab === 'switch' && <SwitchScreen onGoToSetup={() => setScanning(true)} />}
        {tab === 'computers' && <ComputersScreen onScan={() => setScanning(true)} />}
        {tab === 'settings' && <SettingsScreen />}
      </View>
      <View style={styles.tabBar}>
        {TABS.map((t) => (
          <Pressable
            key={t.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === t.key }}
            onPress={() => setTab(t.key)}
            style={styles.tab}
          >
            <Text style={[styles.tabText, tab === t.key && styles.tabTextActive]}>{t.label}</Text>
          </Pressable>
        ))}
      </View>
      <QrScanner visible={scanning} onClose={() => setScanning(false)} onPaired={pair} />
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <StoreProvider>
        <SafeAreaView style={[styles.flex, { backgroundColor: colors.bg }]} edges={['top', 'bottom']}>
          <StatusBar style="light" />
          <Main />
        </SafeAreaView>
      </StoreProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.bg },
  center: { alignItems: 'center', justifyContent: 'center' },
  tabBar: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: colors.cardBorder, backgroundColor: colors.card },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 14 },
  tabText: { color: colors.muted, fontSize: 13, fontWeight: '600' },
  tabTextActive: { color: colors.accent },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    margin: 12,
    marginBottom: 0,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    backgroundColor: colors.card,
  },
  bannerText: { color: colors.text, fontSize: 14, flexShrink: 1 },
});
