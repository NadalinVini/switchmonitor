import { useState } from 'react';
import { View } from 'react-native';
import { error as hapticError, success } from '../feedback';
import { useStore } from '../store';
import type { Computer } from '../types';
import { ButtonRow, DestructiveButton, Note, SecondaryButton } from '../ui';

/**
 * "Reiniciar o PC" com confirmação. Para quando o vídeo do PC trava: em 2026-12-15 o driver da NVIDIA travou,
 * as telas apagaram, o agente continuou no ar e o PC só voltou no botão de energia.
 */
export function RestartPc({ computer, compact }: { computer: Computer; compact?: boolean }) {
  const { restartComputer } = useStore();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

  if (result?.ok) return <Note tone="green" style={{ marginTop: 10 }}>{result.message}</Note>;

  return (
    <View style={{ marginTop: compact ? 0 : 12 }}>
      {confirm ? (
        <>
          <Note tone="label">
            Reinicia {computer.name} agora. Programas abertos (inclusive jogos) são fechados sem salvar. Use quando as telas não voltam.
          </Note>
          <ButtonRow>
            <SecondaryButton title="Cancelar" onPress={() => setConfirm(false)} style={{ flex: 1 }} />
            <DestructiveButton
              title="Reiniciar"
              loading={busy}
              onPress={async () => {
                setBusy(true);
                const r = await restartComputer(computer.id);
                if (r.ok) success();
                else hapticError();
                setResult(r);
                setBusy(false);
                setConfirm(false);
              }}
              style={{ flex: 1 }}
            />
          </ButtonRow>
        </>
      ) : (
        <DestructiveButton title={`Reiniciar ${computer.name}`} icon="refresh" onPress={() => setConfirm(true)} />
      )}
      {result && !result.ok && <Note tone="red" style={{ marginTop: 10 }}>{result.message}</Note>}
    </View>
  );
}
