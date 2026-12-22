import { useState } from 'react';
import { View } from 'react-native';
import { confirmDestructive } from '../confirm';
import { error as hapticError, success, warning } from '../feedback';
import { useStore } from '../store';
import type { Computer } from '../types';
import { Cell, DestructiveButton, Note, Row } from '../ui';

/**
 * "Reiniciar o PC" com confirmação. Para quando o vídeo do PC trava: em 2026-12-15 o driver da NVIDIA travou,
 * as telas apagaram, o agente continuou no ar e o PC só voltou no botão de energia.
 */
export function RestartPc({ computer, compact, row }: { computer: Computer; compact?: boolean; /** Linha de lista, para dentro de um `Group`. */ row?: boolean }) {
  const { restartComputer } = useStore();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

  if (result?.ok && row) return <Cell><Note tone="green" style={{ marginTop: 0 }}>{result.message}</Note></Cell>;
  if (result?.ok) return <Note tone="green" style={{ marginTop: 10 }}>{result.message}</Note>;

  const run = async () => {
    warning();
    const yes = await confirmDestructive({
      title: `Reiniciar ${computer.name} agora?`,
      message: 'Programas abertos, inclusive jogos, são fechados sem salvar. Use quando as telas não voltam.',
      action: 'Reiniciar',
    });
    if (!yes) return;
    setBusy(true);
    const r = await restartComputer(computer.id);
    if (r.ok) success();
    else hapticError();
    setResult(r);
    setBusy(false);
  };

  if (row) {
    return (
      <Row
        icon="refresh"
        title={busy ? 'Reiniciando…' : 'Reiniciar o PC'}
        subtitle={result?.message ?? 'Quando as telas não voltam'}
        disabled={busy}
        accessory="none"
        onPress={() => void run()}
      />
    );
  }

  return (
    <View style={{ marginTop: compact ? 0 : 12 }}>
      <DestructiveButton title={`Reiniciar ${computer.name}`} icon="refresh" loading={busy} onPress={() => void run()} />
      {result && <Note tone="red" style={{ marginTop: 10 }}>{result.message}</Note>}
    </View>
  );
}
