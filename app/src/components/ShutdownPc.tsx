import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useStore } from '../store';
import type { Computer } from '../types';
import { Button, colors, Muted } from '../ui';

/**
 * "Desligar o PC" com confirmação na tela (Alert.alert não faz nada na web). O PC passa a mesa para o Mac antes, se a
 * regra "Ao desligar o PC" estiver ligada, e desliga uns 5 s depois de responder.
 */
export function ShutdownPc({ computer, disabled }: { computer: Computer; disabled?: boolean }) {
  const { shutdownComputer } = useStore();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

  if (result?.ok) return <Text style={[styles.result, { color: colors.ok }]}>{result.message}</Text>;

  return (
    <View style={{ marginTop: 6 }}>
      {confirm ? (
        <>
          <Muted>Desligar o PC agora? Programas abertos serão fechados.</Muted>
          <View style={styles.row}>
            <Button title="Cancelar" onPress={() => setConfirm(false)} disabled={busy} style={{ flex: 1 }} />
            <Button
              title="Desligar"
              variant="danger"
              loading={busy}
              onPress={async () => {
                setBusy(true);
                setResult(await shutdownComputer(computer.id));
                setBusy(false);
                setConfirm(false);
              }}
              style={{ flex: 1 }}
            />
          </View>
        </>
      ) : (
        <Button title="Desligar o PC" variant="danger" disabled={disabled} onPress={() => setConfirm(true)} />
      )}
      {result && !result.ok && <Text style={[styles.result, { color: colors.danger }]}>{result.message}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 10, marginTop: 10 },
  result: { fontSize: 13, marginTop: 10 },
});
