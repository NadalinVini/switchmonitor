import { TourGuideOverlay, TourGuideProvider } from '@wrack/react-native-tour-guide';
import { useURL } from 'expo-linking';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QrScanner } from './src/components/QrScanner';
import { identityError } from './src/api';
import { confirmAction } from './src/confirm';
import { identify } from './src/identity';
import { navigationRef, RootNavigator, ScannerProvider } from './src/navigation';
import { compareLink, parsePairingLink, type PairingInfo } from './src/pairing';
import { StoreProvider, useStore } from './src/store';
import { useTheme } from './src/theme';
import { Apresentacao } from './src/tutorial/Apresentacao';
import { TutorialProvider, useTutorial } from './src/tutorial/tutorial';
import { Toast, type ToastMessage } from './src/ui';

function Main() {
  const t = useTheme();
  const { ready, views, pairComputer } = useStore();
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

  /**
   * Link que mudaria os pareamentos. Qualquer site ou app pode abrir um link destes, então a pessoa confirma antes; o QR
   * code lido por dentro do app não passa por aqui.
   */
  const pairFromLink = useCallback(
    async (info: PairingInfo, replaces: boolean) => {
      const who = await identify(info, 5000);
      if (who?.kind !== 'ok') {
        // O Expo Go repete a cada abertura o link do primeiro QR: um token que não vale mais não interessa a quem já pareou.
        // Sem `pair` aqui: ele perguntaria de novo ao endereço e poderia parear sem a confirmação.
        if (!replaces) setNotice({ text: identityError({ name: info.name }, who).message, tone: 'error' });
        return;
      }
      const address = info.agentUrl.replace(/^https?:\/\//, '');
      const ok = await confirmAction({
        title: `Parear com ${info.name}?`,
        message: replaces
          ? `Isto troca o acesso ao PC que já está pareado. Endereço: ${address}. Só continue se você acabou de ler o QR code no seu PC.`
          : `Endereço: ${address}. Só continue se você acabou de ler o QR code no seu PC.`,
        action: 'Parear',
      });
      if (ok) await pair(info);
    },
    [pair],
  );

  // QR code do launcher lido pela câmera do iPhone: o Expo Go abre o app com o link .../--/pair?...
  // O Expo Go guarda esse link e o repete a cada abertura, com o IP que o PC tinha no dia do QR. Para um PC já pareado
  // com o mesmo token não há o que parear: o endereço do link só é tentado em silêncio (o QR pode ser novo, depois de
  // o PC mudar de rede) e, se não responder, fica o que o app já usa.
  useEffect(() => {
    if (!ready || !url || handledUrl.current === url) return;
    const info = parsePairingLink(url);
    if (!info) return;
    handledUrl.current = url;
    const change = compareLink(info, views.map((v) => v.agent));
    if (change === 'moved') void pairComputer(info);
    else if (change !== 'same') void pairFromLink(info, change === 'replaces');
  }, [ready, url, views, pairComputer, pairFromLink]);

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
