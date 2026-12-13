import { CameraView, useCameraPermissions } from 'expo-camera';
import { useRef, useState } from 'react';
import { Modal, StyleSheet, Text, View } from 'react-native';
import { parsePairingLink, type PairingInfo } from '../pairing';
import { Button, colors } from '../ui';

/** Câmera em tela cheia que lê o QR code do launcher e devolve os dados de pareamento. */
export function QrScanner({ visible, onClose, onPaired }: { visible: boolean; onClose: () => void; onPaired: (info: PairingInfo) => void }) {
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
            <Text style={styles.text}>O app precisa da câmera para ler o QR code do computador.</Text>
            <Button title="Permitir câmera" variant="primary" onPress={requestPermission} style={{ marginTop: 16 }} />
          </View>
        )}

        <View style={styles.overlay} pointerEvents="box-none">
          <Text style={styles.title}>Aponte para o QR code</Text>
          <Text style={styles.subtitle}>No computador: ícone do SwitchMonitor na bandeja → "Parear celular".</Text>
          {hint && <Text style={styles.hint}>{hint}</Text>}
          <View style={{ flex: 1 }} />
          <Button title="Cancelar" onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 },
  text: { color: colors.text, fontSize: 16, textAlign: 'center' },
  overlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, padding: 24, paddingTop: 70, paddingBottom: 48 },
  title: { color: '#fff', fontSize: 24, fontWeight: '700', textShadowColor: '#000', textShadowRadius: 6 },
  subtitle: { color: '#ddd', fontSize: 14, marginTop: 6, textShadowColor: '#000', textShadowRadius: 6 },
  hint: { color: colors.warn, fontSize: 14, marginTop: 12, textShadowColor: '#000', textShadowRadius: 6 },
});
