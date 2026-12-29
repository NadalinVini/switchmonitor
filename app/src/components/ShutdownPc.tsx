import { useState } from 'react';
import { View } from 'react-native';
import { confirmDestructive } from '../confirm';
import { error as hapticError, success, warning } from '../feedback';
import { useStore } from '../store';
import type { Computer } from '../types';
import { DestructiveButton, Note } from '../ui';

/**
 * "Desligar o PC" com confirmação. O PC passa a mesa para o Mac antes, se a regra "Ao desligar o PC" estiver ligada,
 * e desliga uns 5 s depois de responder.
 */
export function ShutdownPc({ computer, disabled }: { computer: Computer; disabled?: boolean }) {
  const { shutdownComputer } = useStore();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

  if (result?.ok) return <Note tone="green" style={{ marginTop: 10 }}>{result.message}</Note>;

  const run = async () => {
    warning();
    if (!(await confirmDestructive({ title: 'Desligar o PC agora?', message: 'Os programas fecham sem salvar. Salve antes o que estiver aberto.', action: 'Desligar' }))) return;
    setBusy(true);
    const r = await shutdownComputer(computer.id);
    if (r.ok) success();
    else hapticError();
    setResult(r);
    setBusy(false);
  };

  return (
    <View>
      <DestructiveButton title="Desligar o PC" icon="power" loading={busy} disabled={disabled} onPress={() => void run()} />
      {result && <Note tone="red" style={{ marginTop: 10 }}>{result.message}</Note>}
    </View>
  );
}
