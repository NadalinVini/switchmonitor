import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { ComputersScreen } from './src/screens/ComputersScreen';
import { MonitorsScreen } from './src/screens/MonitorsScreen';
import { SwitchScreen } from './src/screens/SwitchScreen';
import { StoreProvider, useStore } from './src/store';
import { colors } from './src/ui';

type Tab = 'switch' | 'computers' | 'monitors';

const TABS: { key: Tab; label: string }[] = [
  { key: 'switch', label: 'Trocar' },
  { key: 'computers', label: 'Computadores' },
  { key: 'monitors', label: 'Monitores' },
];

function Main() {
  const { ready } = useStore();
  const [tab, setTab] = useState<Tab>('switch');

  if (!ready) {
    return (
      <View style={[styles.flex, styles.center]}>
        <ActivityIndicator color={colors.text} />
      </View>
    );
  }

  return (
    <View style={styles.flex}>
      <View style={styles.flex}>
        {tab === 'switch' && <SwitchScreen onGoToSetup={() => setTab('computers')} />}
        {tab === 'computers' && <ComputersScreen />}
        {tab === 'monitors' && <MonitorsScreen />}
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
});
