import { TourGuideOverlay, TourGuideProvider } from '@wrack/react-native-tour-guide';
import { useURL } from 'expo-linking';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QrScanner } from './src/components/QrScanner';
import { identityError } from './src/api';
import { confirmAction } from './src/confirm';
import { DemoProvider, useDemo } from './src/demo/demo';
import { MontarMesa } from './src/demo/MontarMesa';
import { identify } from './src/identity';
import { isDeskPosition } from './src/modes';
import { navigationRef, RootNavigator, ScannerProvider } from './src/navigation';
import { compareLink, parsePairingLink, type PairingInfo } from './src/pairing';
import { loadState } from './src/storage';
import { StoreProvider, useStore } from './src/store';
import { instalarVigia, LimiteDeErro, Vigia } from './src/suporte/Vigia';
import { useTheme } from './src/theme';
import { Apresentacao } from './src/tutorial/Apresentacao';
import { TutorialProvider, useTutorial } from './src/tutorial/tutorial';
import { Toast, type ToastMessage } from './src/ui';

/** O link que já foi tratado. Fica fora do componente porque ele é montado de novo ao entrar e sair da demonstração. */
let handledUrl: string | null = null;
/** Link que chegou com a demonstração aberta. Sair dela monta o app de novo, e o link novo não volta a ser anunciado. */
let pendingUrl: string | null = null;

instalarVigia();

function Main() {
  const t = useTheme();
  const demo = useDemo();
  const { ready, views, pairComputer } = useStore();
  const { pronto, apresentando } = useTutorial();
  const [scanning, setScanning] = useState(false);
  const [notice, setNotice] = useState<ToastMessage | null>(null);
  /** PC que acabou de ser pareado, à espera do convite para criar os primeiros modos. */
  const [invited, setInvited] = useState<string | null>(null);
  const announced = useURL();
  const url = pendingUrl ?? announced;

  const pair = useCallback(
    async (info: PairingInfo) => {
      setScanning(false);
      setNotice({ text: 'Pareando com o computador…', tone: 'info', loading: true });
      const result = await pairComputer(info);
      setNotice({ text: result.message, tone: result.ok ? 'ok' : 'error' });
      if (result.ok && navigationRef.isReady()) navigationRef.navigate('TelasTab');
      if (result.newAgentId) setInvited(result.newAgentId);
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
    if (!ready || !url || handledUrl === url) return;
    const info = parsePairingLink(url);
    if (!info) return;
    handledUrl = url;
    if (demo.open) {
      // Parear é com o PC de verdade: sai da demonstração, e o link é tratado quando o app normal abrir. Mas o Expo Go repete a cada
      // abertura o link do primeiro QR: um PC já pareado, ou um link que não vale mais, não pode fechar a demonstração.
      void (async () => {
        if (compareLink(info, (await loadState()).agents) === 'same') return;
        if ((await identify(info, 5000))?.kind !== 'ok') return;
        pendingUrl = url;
        handledUrl = null;
        demo.exit();
      })();
      return;
    }
    pendingUrl = null;
    const change = compareLink(info, views.map((v) => v.agent));
    if (change === 'moved') void pairComputer(info);
    else if (change !== 'same') void pairFromLink(info, change === 'replaces');
  }, [ready, url, views, pairComputer, pairFromLink, demo]);

  // Primeiro pareamento: com uma demonstração guardada, oferece trazer os modos dela; sem ela e sem modos no PC, os prontos.
  const invitedView = invited ? views.find((v) => v.agent.id === invited) : undefined;
  useEffect(() => {
    if (apresentando || !invitedView?.setup || !invitedView.status) return;
    setInvited(null);
    const { setup } = invitedView;
    const source = demo.saved ? 'demo' : setup.monitors.length > 0 && setup.modes.every((m) => isDeskPosition(m, setup)) ? 'pronto' : null;
    if (source && navigationRef.isReady()) navigationRef.navigate('AjustesTab', { screen: 'Trazer', params: { agentId: invitedView.agent.id, source }, initial: false });
  }, [apresentando, invitedView, demo.saved]);

  const openScanner = useCallback(() => (demo.open ? demo.exit(true) : setScanning(true)), [demo]);
  useEffect(() => {
    if (ready && pronto && !demo.open && demo.takeScan()) setScanning(true);
  }, [ready, pronto, demo]);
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
      {apresentando && <Apresentacao onParear={openScanner} onExperimentar={demo.build} />}
      {demo.building && <MontarMesa />}
      <Toast message={notice} onHide={hideNotice} />
      <QrScanner visible={scanning} onClose={() => setScanning(false)} onPaired={pair} />
    </View>
  );
}

// TODO(publicar): a assinatura entra aqui, entre a demonstração (aberta a todos) e o app com o PC de verdade. O trial de 7 dias é a
// oferta introdutória dela no App Store Connect. Ver docs/antes-de-publicar.md.
/** A `key` monta tudo de novo ao entrar e sair da demonstração: nenhum estado de um lado passa para o outro. */
function Root() {
  const { ready, open, session } = useDemo();
  if (!ready) return null;
  return (
    <StoreProvider key={open ? `demo:${session}` : 'real'} demo={open}>
      <TourGuideProvider>
        <TutorialProvider>
          <Main />
          <Vigia />
        </TutorialProvider>
        <TourGuideOverlay />
      </TourGuideProvider>
    </StoreProvider>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar style="auto" />
      <DemoProvider>
        <LimiteDeErro>
          <Root />
        </LimiteDeErro>
      </DemoProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
});
