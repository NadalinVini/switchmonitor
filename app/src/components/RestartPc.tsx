import { useState } from 'react';
import { confirmDestructive } from '../confirm';
import { error as hapticError, success, warning } from '../feedback';
import { useStore } from '../store';
import type { Computer } from '../types';
import { Cell, Note, Row } from '../ui';

/**
 * Linha "Reiniciar o PC", com confirmação, para dentro de um `Group`. Para quando o vídeo do PC trava: o driver de vídeo para,
 * as telas apagam e o agente continua no ar, então dá para reiniciar sem o botão de energia.
 */
export function RestartPc({ computer }: { computer: Computer }) {
  const { restartComputer } = useStore();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

  if (result?.ok) return <Cell><Note tone="green" style={{ marginTop: 0 }}>{result.message}</Note></Cell>;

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
