import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useStore } from '../store';
import type { Computer } from '../types';
import { Button, colors, Muted } from '../ui';

/**
 * "Reiniciar o PC" com confirmação. Para quando o vídeo do PC trava: em 2026-12-15 o driver da NVIDIA travou,
 * as telas apagaram, o agente continuou no ar e o PC só voltou no botão de energia.
 */
export function RestartPc({ computer, compact }: { computer: Computer; compact?: boolean }) {
  const { restartComputer } = useStore();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

  if (result?.ok) return <Text style={[styles.result, { color: colors.ok }]}>{result.message}</Text>;

  return (
    <View style={{ marginTop: compact ? 10 : 14 }}>
      {confirm ? (
        <>
          <Muted>
            Reinicia {computer.name} agora. Programas abertos (inclusive jogos) são fechados sem salvar. Use quando as telas não voltam.
          </Muted>
          <View style={styles.row}>
            <Button title="Cancelar" onPress={() => setConfirm(false)} style={{ flex: 1 }} />
            <Button
              title="Reiniciar"
              variant="danger"
              loading={busy}
              onPress={async () => {
                setBusy(true);
                setResult(await restartComputer(computer.id));
                setBusy(false);
                setConfirm(false);
              }}
              style={{ flex: 1 }}
            />
          </View>
        </>
      ) : (
        <Button title={`Reiniciar ${computer.name}`} variant="danger" onPress={() => setConfirm(true)} />
      )}
      {result && !result.ok && <Text style={[styles.result, { color: colors.danger }]}>{result.message}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 10, marginTop: 10 },
  result: { fontSize: 13, marginTop: 10 },
});
