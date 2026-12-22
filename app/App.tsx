import { TourGuideOverlay, TourGuideProvider } from '@wrack/react-native-tour-guide';
import { useURL } from 'expo-linking';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QrScanner } from './src/components/QrScanner';
import { navigationRef, RootNavigator, ScannerProvider } from './src/navigation';
import { parsePairingLink, type PairingInfo } from './src/pairing';
import { StoreProvider, useStore } from './src/store';
import { useTheme } from './src/theme';
import { Apresentacao } from './src/tutorial/Apresentacao';
import { TutorialProvider, useTutorial } from './src/tutorial/tutorial';
import { Toast, type ToastMessage } from './src/ui';

function Main() {
  const t = useTheme();
  const { ready, pairComputer } = useStore();
  const { pronto, apresentando } = useTutorial();
  const [scanning, setScanning] = useState(false);
  const [notice, setNotice] = useState<ToastMessage | null>(null);
  const url = useURL();
  const handledUrl = useRef<string | null>(null);

  const pair = useCallback(
    async (info: PairingInfo) => {
      setScanning(false);
      setNotice({ text: 'Pareando com o computador…', tone: 'info', loading: true });
      const result = await pairComputer(info);
      setNotice({ text: result.message, tone: result.ok ? 'ok' : 'error' });
      if (result.ok && navigationRef.isReady()) navigationRef.navigate('TelasTab');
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

  const openScanner = useCallback(() => setScanning(true), []);
  const hideNotice = useCallback(() => setNotice(null), []);

  if (!ready || !pronto) {
    return (
      <View style={[styles.flex, styles.center, { backgroundColor: t.colors.groupedBg }]}>
        <ActivityIndicator color={t.colors.secondary} />
      </View>
    );
  }

  return (
    <View style={[styles.flex, { backgroundColor: t.colors.groupedBg }]}>
      <View style={styles.flex} accessibilityElementsHidden={apresentando} importantForAccessibility={apresentando ? 'no-hide-descendants' : 'auto'}>
        <ScannerProvider value={openScanner}>
          <RootNavigator />
        </ScannerProvider>
      </View>
      {apresentando && <Apresentacao onParear={openScanner} />}
      <Toast message={notice} onHide={hideNotice} />
      <QrScanner visible={scanning} onClose={() => setScanning(false)} onPaired={pair} />
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <StoreProvider>
        <StatusBar style="auto" />
        <TourGuideProvider>
          <TutorialProvider>
            <Main />
          </TutorialProvider>
          <TourGuideOverlay />
        </TourGuideProvider>
      </StoreProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
});
