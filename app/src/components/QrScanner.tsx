import { CameraView, useCameraPermissions } from 'expo-camera';
import { useRef, useState } from 'react';
import { Modal, StyleSheet, Text, View } from 'react-native';
import { parsePairingLink, type PairingInfo } from '../pairing';
import { useTheme } from '../theme';
import { PrimaryButton, SecondaryButton } from '../ui';

/** Câmera em tela cheia que lê o QR code do launcher e devolve os dados de pareamento. */
export function QrScanner({ visible, onClose, onPaired }: { visible: boolean; onClose: () => void; onPaired: (info: PairingInfo) => void }) {
  const t = useTheme();
  const [permission, requestPermission] = useCameraPermissions();
  const [hint, setHint] = useState<string | null>(null);
  const handled = useRef(false);

  const onShow = () => {
    handled.current = false;
    setHint(null);
    if (permission && !permission.granted && permission.canAskAgain) requestPermission();
  };

  return (
    <Modal visible={visible} animationType="slide" onShow={onShow} onRequestClose={onClose} presentationStyle="fullScreen">
      <View style={styles.root}>
        {permission?.granted ? (
          <CameraView
            style={StyleSheet.absoluteFill}
            facing="back"
            barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={({ data }) => {
              if (handled.current) return;
              const info = parsePairingLink(data);
              if (!info) {
                setHint('Esse QR code não é do SwitchMonitor. Use o da janela "Parear celular" no computador.');
                return;
              }
              handled.current = true;
              onPaired(info);
            }}
          />
        ) : (
          <View style={styles.center}>
            <Text style={[t.type.body, styles.text]}>O app precisa da câmera para ler o QR code do computador.</Text>
            <PrimaryButton title="Permitir câmera" onPress={requestPermission} style={{ marginTop: 16 }} />
          </View>
        )}

        <View style={styles.overlay} pointerEvents="box-none">
          <Text style={[t.type.title, styles.title]}>Aponte para o QR code</Text>
          <Text style={[t.type.footnote, styles.subtitle]}>No computador: ícone do SwitchMonitor na bandeja → "Parear celular".</Text>
          {hint && <Text style={[t.type.footnote, styles.hint, { color: t.colors.orange }]}>{hint}</Text>}
          <View style={{ flex: 1 }} />
          <SecondaryButton title="Cancelar" onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}

/** A câmera é sempre escura: textos claros com sombra, nos dois temas. */
const CAMERA = { bg: 'black', text: 'white', soft: 'rgba(255,255,255,0.85)', shadow: 'rgba(0,0,0,0.8)' };

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: CAMERA.bg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 },
  text: { color: CAMERA.text, textAlign: 'center' },
  overlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, padding: 24, paddingTop: 70, paddingBottom: 48 },
  title: { color: CAMERA.text, textShadowColor: CAMERA.shadow, textShadowRadius: 6 },
  subtitle: { color: CAMERA.soft, marginTop: 6, textShadowColor: CAMERA.shadow, textShadowRadius: 6 },
  hint: { marginTop: 12, textShadowColor: CAMERA.shadow, textShadowRadius: 6 },
});
