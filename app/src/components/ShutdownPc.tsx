import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { error as hapticError, success, warning } from '../feedback';
import { useStore } from '../store';
import { useTheme } from '../theme';
import type { Computer } from '../types';
import { DestructiveButton, SecondaryButton } from '../ui';

/**
 * "Desligar o PC" com confirmação na tela (Alert.alert não faz nada na web). O PC passa a mesa para o Mac antes, se a
 * regra "Ao desligar o PC" estiver ligada, e desliga uns 5 s depois de responder.
 */
export function ShutdownPc({ computer, disabled }: { computer: Computer; disabled?: boolean }) {
  const t = useTheme();
  const { shutdownComputer } = useStore();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

  if (result?.ok) return <Text style={[t.type.footnote, styles.result, { color: t.colors.green }]}>{result.message}</Text>;

  return (
    <View>
      {confirm ? (
        <>
          <Text style={[t.type.footnote, { color: t.colors.secondary }]}>Desligar o PC agora? Programas abertos serão fechados.</Text>
          <View style={styles.row}>
            <SecondaryButton title="Cancelar" onPress={() => setConfirm(false)} disabled={busy} style={{ flex: 1 }} />
            <DestructiveButton
              title="Desligar"
              loading={busy}
              onPress={async () => {
                setBusy(true);
                const r = await shutdownComputer(computer.id);
                if (r.ok) success();
                else hapticError();
                setResult(r);
                setBusy(false);
                setConfirm(false);
              }}
              style={{ flex: 1 }}
            />
          </View>
        </>
      ) : (
        <DestructiveButton
          title="Desligar o PC"
          icon="power"
          disabled={disabled}
          onPress={() => {
            warning();
            setConfirm(true);
          }}
        />
      )}
      {result && !result.ok && <Text style={[t.type.footnote, styles.result, { color: t.colors.red }]}>{result.message}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 12, marginTop: 12 },
  result: { marginTop: 10 },
});
